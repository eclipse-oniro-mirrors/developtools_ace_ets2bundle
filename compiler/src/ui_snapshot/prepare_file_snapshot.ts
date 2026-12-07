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
import type { UISyntaxSnapshot } from './syntax_validation_snapshot';
import path from 'path';
import { clearSnapshotGrowth, initializeSnapshotGrowth, trySnapshotGrowth } from '../cache_relate_utils';
import { COMPONENT_BUILDER_DECORATOR, WRAPBUILDER_FUNCTION, MUTABLEBUILDER_FUNCTION } from '../pre_define';
import { collectTsResolverAnswers } from './ts_resolver_snapshot';
import { getShouldEmitJs, isUIResourceFile, hasDecorator } from '../utils';
import { detachUISnapshotData } from './detach_snapshot_data';
import { FileUISemantics, deleteUISemantics, publishUISemantics, resetUISemantics, uiNodeKey } from './snapshot_store';
export type { FileUISemantics, UISnapshotStoreStats } from './snapshot_store';
export { deleteUISemantics, getUISemantics, getUISnapshotStoreStats, resetUISemantics, uiNodeKey } from './snapshot_store';

export interface UIDeclarationLocation {
  fileName: string;
  pos: number;
  end: number;
  kind: ts.SyntaxKind;
}

let nextIdentity: number = 0;

function internParameterReferences(snapshot: FileUISemantics): void {
  const parameters: Map<string, { fileName: string; key: string }> = new Map();
  snapshot.parameterReferences.forEach((reference, nodeKey) => {
    const key: string = JSON.stringify([reference.fileName, reference.key]);
    const existing = parameters.get(key);
    if (existing) {
      snapshot.parameterReferences.set(nodeKey, existing);
    } else {
      parameters.set(key, reference);
    }
  });
}

export function findUIDeclaration(program: ts.Program, target: UIDeclarationLocation): ts.Node {
  const source: ts.SourceFile | undefined = program.getSourceFile(target.fileName);
  let found: ts.Node;
  const visit = (node: ts.Node): void => {
    if (found || node.pos > target.pos || node.end < target.end) {
      return;
    }
    if (node.pos === target.pos && node.end === target.end && node.kind === target.kind) {
      found = node;
      return;
    }
    ts.forEachChild(node, visit);
  };
  if (source) {
    visit(source);
  }
  if (!found) {
    throw new Error(`UI semantic snapshot declaration is stale: ${target.fileName}:${target.pos}`);
  }
  return found;
}

export function resolveUIBuilderArgument(argument: ts.PropertyAccessExpression, checker: ts.TypeChecker): boolean | null {
  let symbol: ts.Symbol | undefined = checker?.getSymbolAtLocation(argument.name);
  if (!symbol) {
    return null;
  }
  if (symbol.flags & ts.SymbolFlags.Alias) {
    symbol = checker.getAliasedSymbol(symbol);
  }
  return (symbol.declarations || []).some(declaration => ts.isFunctionDeclaration(declaration) &&
    hasDecorator(declaration, COMPONENT_BUILDER_DECORATOR));
}

type PrepareSyntax = (source: ts.SourceFile, visitTsNode?: (node: ts.Node) => void) => UISyntaxSnapshot | undefined;

type ValidationFacts =
  | ((source: ts.SourceFile, checker: ts.TypeChecker, snapshot: FileUISemantics) => void)
  | { visitNode(node: ts.Node, checker: ts.TypeChecker, snapshot: FileUISemantics): void };

export function prepareUISemantics(source: ts.SourceFile, checker: ts.TypeChecker,
  prepareValidation?: ValidationFacts,
  prepareSyntax?: PrepareSyntax, program?: ts.Program): FileUISemantics {
  deleteUISemantics(source.fileName);
  const snapshot: FileUISemantics = {
    fileName: path.resolve(source.fileName), identity: ++nextIdentity, validationPrepared: false,
    builderArguments: new Map(), builderReceivers: new Map(), simpleStateTypes: new Map(),
    objectLinkTypes: new Map(), validations: new Map(),
    expressionFacts: new Map(), parameterReferences: new Map()
  };
  const resolver = program && prepareSyntax && !getShouldEmitJs(source) ?
    collectTsResolverAnswers(program, source, checker) : undefined;
  const visitValidation = typeof prepareValidation === 'object' ? prepareValidation.visitNode : undefined;
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) &&
      [WRAPBUILDER_FUNCTION, MUTABLEBUILDER_FUNCTION].includes(node.expression.text)) {
      const argument: ts.Expression | undefined = node.arguments[0];
      if (argument && ts.isPropertyAccessExpression(argument) && argument.expression.kind !== ts.SyntaxKind.ThisKeyword) {
        snapshot.builderArguments.set(uiNodeKey(argument), resolveUIBuilderArgument(argument, checker));
      }
    }
    resolver?.visit(node);
    visitValidation?.(node, checker, snapshot);
    ts.forEachChild(node, visit);
  };
  if (!isUIResourceFile(source.fileName)) {
    visit(source);
  }
  if (typeof prepareValidation === 'function') {
    prepareValidation(source, checker, snapshot);
  } else if (visitValidation) {
    snapshot.validationPrepared = true;
  }
  internParameterReferences(snapshot);
  const detached: FileUISemantics = detachUISnapshotData(snapshot);
  publishUISemantics(source, detached);
  if (prepareSyntax) {
    try {
      const syntaxValidation = prepareSyntax(source, resolver?.visit);
      const published = publishUISemantics(source, Object.freeze({ ...detached, syntaxValidation }));
      resolver?.publish(published);
      return published;
    } catch (error) {
      deleteUISemantics(source.fileName);
      throw error;
    }
  }
  return detached;
}

export function prepareProgramUISemantics(program: ts.Program,
  prepareValidation?: ValidationFacts,
  prepareSyntax?: PrepareSyntax): void {
  resetUISemantics();
  const heapUsed = process.memoryUsage().heapUsed;
  ts.MemoryUtils.updateBaseMemory(heapUsed);
  initializeSnapshotGrowth(program, heapUsed);
  try {
    for (const source of program.getSourceFiles()) {
      if (!source.isDeclarationFile && /\.(ets|ts)$/.test(source.fileName)) {
        const checker: ts.TypeChecker = /\.ets$/.test(source.fileName) ?
          program.getLinterTypeChecker() : program.getTypeChecker();
        prepareUISemantics(source, checker, prepareValidation, prepareSyntax, program);
        trySnapshotGrowth(program);
      }
    }
  } catch (error) {
    resetUISemantics();
    throw error;
  } finally {
    clearSnapshotGrowth(program);
  }
}
