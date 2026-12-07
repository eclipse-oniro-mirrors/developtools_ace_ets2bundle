/*
 * Copyright (c) 2026 Huawei Device Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import ts from 'typescript';
import { appendTwoWayComputedDiagnostics, FileUISemantics, uiNodeKey } from './snapshot_store';
import { useUISemanticSnapshots, isUIResourceFile, CurrentProcessFile, LogInfo } from '../utils';
import { getDecoratorNameFromAst } from '../process_struct_componentV2';
import {
  COMPONENT_OBJECT_LINK_DECORATOR
} from '../pre_define';
import logMessageCollection from '../log_message_collection';
import { resolveUIBuilderReceiver, prepareUIExpressionNode, setUIExpressionFact, UIExpressionFact } from './collect_expression_facts';
import { resolveUISimpleStateType, resolveUIObjectLinkType, simpleTypes } from '../process_component_member';
import { resolveForbiddenAssignToComponentV2 } from '../process_custom_component';

function prepareStateTypes(node: ts.PropertyDeclaration, checker: ts.TypeChecker, snapshot: FileUISemantics): void {
  if (!node.type) {
    return;
  }
  const decorators: readonly ts.Decorator[] = ts.getAllDecorators(node) || [];
  if (decorators.some(item =>
    getDecoratorNameFromAst(item) === COMPONENT_OBJECT_LINK_DECORATOR)) {
    snapshot.objectLinkTypes.set(uiNodeKey(node.type), resolveUIObjectLinkType(node.type, checker));
  }
  if (!simpleTypes.has(node.type.kind) && node.type.kind !== ts.SyntaxKind.AnyKeyword &&
    (node.parent && ts.isStructDeclaration(node.parent) || decorators.length > 0)) {
    snapshot.simpleStateTypes.set(uiNodeKey(node.type), resolveUISimpleStateType(node.type, checker));
  }
}

export const uiValidationFacts = { visitNode: collectUIValidationNode };

function collectUIValidationNode(node: ts.Node, checker: ts.TypeChecker, snapshot: FileUISemantics): void {
  prepareUIExpressionNode(node, checker, snapshot);
  if (ts.isPropertyAssignment(node) && ts.isPropertyAccessExpression(node.initializer) &&
    node.initializer.expression.kind === ts.SyntaxKind.ThisKeyword &&
    resolveForbiddenAssignToComponentV2(node.initializer, checker)) {
    setUIExpressionFact(snapshot, node.initializer, UIExpressionFact.ForbiddenV2);
  }
  if (ts.isPropertyDeclaration(node)) {
    prepareStateTypes(node, checker, snapshot);
  }
  if (ts.isPropertyAccessExpression(node) && node.name.text === 'builder') {
    snapshot.builderReceivers.set(uiNodeKey(node), resolveUIBuilderReceiver(node, checker));
  }
  if (ts.isPropertyAssignment(node)) {
    prepareTwoWayComputed(node.initializer, checker, snapshot);
  }
}

export function prepareUIValidation(source: ts.SourceFile, checker: ts.TypeChecker, snapshot: FileUISemantics): void {
  if (isUIResourceFile(source.fileName)) {
    snapshot.validationPrepared = true;
    return;
  }
  const visit = (node: ts.Node): void => {
    collectUIValidationNode(node, checker, snapshot);
    ts.forEachChild(node, visit);
  };
  visit(source);
  snapshot.validationPrepared = true;
}

function prepareTwoWayComputed(initializer: ts.Expression, checker: ts.TypeChecker, snapshot: FileUISemantics): void {
  if (!ts.isNonNullExpression(initializer) || !ts.isNonNullExpression(initializer.expression)) {
    return;
  }
  const target = initializer.expression.expression;
  if (ts.isPropertyAccessExpression(target) && target.expression.kind === ts.SyntaxKind.ThisKeyword) {
    const diagnostics: LogInfo[] = [];
    logMessageCollection.checkTwoWayComputed(target, checker?.getSymbolAtLocation(target), diagnostics);
    if (diagnostics.length) {
      snapshot.validations.set(uiNodeKey(target), { twoWayComputed: diagnostics });
    }
  }
}

export function consumeTwoWayComputedDiagnostics(node: ts.PropertyAccessExpression, log: LogInfo[]): void {
  if (node.expression.kind !== ts.SyntaxKind.ThisKeyword) {
    return;
  }
  if (useUISemanticSnapshots()) {
    appendTwoWayComputedDiagnostics(node, log);
    return;
  }
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (checker) {
    logMessageCollection.checkTwoWayComputed(node, checker.getSymbolAtLocation(node), log);
  }
}
