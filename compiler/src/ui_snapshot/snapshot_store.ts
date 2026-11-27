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
import path from 'path';
import type { UISyntaxSnapshot } from './syntax_validation_snapshot';
import type { LogInfo } from '../utils';

export interface FileUISemantics {
  syntaxValidation?: UISyntaxSnapshot;
  fileName: string;
  identity: number;
  validationPrepared: boolean;
  expressionFacts: Map<string, number>;
  parameterReferences: Map<string, { fileName: string; key: string }>;
  builderArguments: Map<string, boolean | null>;
  builderReceivers: Map<string, UIBuilderReceiverKind>;
  simpleStateTypes: Map<string, boolean>;
  objectLinkTypes: Map<string, boolean>;
  validations: Map<string, { twoWayComputed?: LogInfo[] }>;
}

const files: Map<string, FileUISemantics> = new Map();
let identities: WeakMap<ts.SourceFile, number> = new WeakMap();

export function uiNodeKey(node: ts.Node): string {
  const original: ts.Node = ts.getOriginalNode(node);
  return `${original.kind}:${original.pos}:${original.end}`;
}

export function resetUISemantics(): void {
  files.clear();
  identities = new WeakMap();
}

export function deleteUISemantics(fileName: string): void {
  files.delete(path.resolve(fileName));
}

export interface UISnapshotStoreStats {
  files: number; validations: number; builderFacts: number;
  stateTypes: number;
  expressionFacts: number; parameterReferences: number;
}

export function getUISnapshotStoreStats(): UISnapshotStoreStats {
  let validations: number = 0;
  let builderFacts: number = 0;
  let stateTypes: number = 0;
  let expressionFacts: number = 0;
  let parameterReferences: number = 0;
  files.forEach(snapshot => {
    validations += snapshot.validations.size;
    builderFacts += snapshot.builderArguments.size + snapshot.builderReceivers.size;
    stateTypes += snapshot.simpleStateTypes.size + snapshot.objectLinkTypes.size;
    expressionFacts += snapshot.expressionFacts.size;
    parameterReferences += snapshot.parameterReferences.size;
  });
  return { files: files.size, validations, builderFacts, stateTypes,
    expressionFacts, parameterReferences };
}

export function getUISemantics(node: ts.Node): FileUISemantics | undefined {
  const source: ts.SourceFile = ts.getOriginalNode(node).getSourceFile();
  const snapshot: FileUISemantics | undefined = source && files.get(path.resolve(source.fileName));
  return snapshot && identities.get(source) === snapshot.identity ? snapshot : undefined;
}

export function publishUISemantics(source: ts.SourceFile, snapshot: FileUISemantics): FileUISemantics {
  files.set(snapshot.fileName, snapshot);
  identities.set(source, snapshot.identity);
  return snapshot;
}

export const UIExpressionFact = {
  Const: 1, Enum: 2, SimpleProperty: 4, BuilderType: 8, StorageParameter: 16,
  UnresolvedDollar: 32, ForbiddenV2: 64
} as const;

export function getUIExpressionFacts(node: ts.Node): number {
  const snapshot = getUISemantics(node);
  if (!snapshot?.validationPrepared || ts.getOriginalNode(node).pos < 0) {
    throw new Error('UI expression semantics were not prepared: ' + node.getSourceFile()?.fileName + ':' + node.pos);
  }
  return snapshot.expressionFacts.get(uiNodeKey(node)) || 0;
}

export function setUIExpressionFact(snapshot: FileUISemantics, node: ts.Node, fact: number): void {
  const key = uiNodeKey(node);
  snapshot.expressionFacts.set(key, (snapshot.expressionFacts.get(key) || 0) | fact);
}

export function hasDollarReference(expression: ts.Expression): boolean {
  if (ts.isPropertyAccessExpression(expression)) {
    expression = expression.name;
  }
  return ts.isIdentifier(expression) && expression.getText().startsWith('$');
}

export function isUIParameterReference(node: ts.Identifier, parameter: ts.ParameterDeclaration): boolean {
  getUIExpressionFacts(node);
  const reference = getUISemantics(node).parameterReferences.get(uiNodeKey(node));
  return !!reference && reference.key === uiNodeKey(parameter) &&
    reference.fileName === ts.getOriginalNode(parameter).getSourceFile().fileName;
}

export const UIBuilderReceiver = { Other: 0, Wrapped: 1, Mutable: 2 } as const;
export type UIBuilderReceiverKind = typeof UIBuilderReceiver[keyof typeof UIBuilderReceiver];

export function getUIBuilderReceiver(node: ts.PropertyAccessExpression): UIBuilderReceiverKind {
  const result: UIBuilderReceiverKind | undefined = getUISemantics(node)?.builderReceivers.get(uiNodeKey(node));
  if (result === undefined) {
    throw new Error('UI Builder receiver was not prepared: ' + node.getSourceFile()?.fileName + ':' + node.pos);
  }
  return result;
}

export function appendTwoWayComputedDiagnostics(node: ts.PropertyAccessExpression, log: LogInfo[]): void {
  if (node.expression.kind !== ts.SyntaxKind.ThisKeyword) {
    return;
  }
  const snapshot: FileUISemantics | undefined = getUISemantics(node);
  if (!snapshot?.validationPrepared) {
    throw new Error('UI two-way Computed validation was not prepared: ' + node.getSourceFile().fileName);
  }
  const diagnostics: LogInfo[] = snapshot.validations.get(uiNodeKey(node))?.twoWayComputed || [];
  log.push(...diagnostics.map(item => ({ ...item })));
}
