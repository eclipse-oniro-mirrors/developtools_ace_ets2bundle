/* eslint-disable max-lines-per-function */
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

type ConstantNode = ts.EnumMember | ts.PropertyAccessExpression | ts.ElementAccessExpression;
type Constant = string | number | undefined;

interface Queries {
  isReferencedAliasDeclaration(node: ts.Node, checkChildren?: boolean): boolean;
  isReferenced(node: ts.Node): boolean;
  isValueAliasDeclaration(node: ts.Node): boolean;
  getConstantValue(node: ConstantNode): Constant;
}

interface FileAnswers {
  imports: WeakMap<ts.Node, { alias: boolean; referenced: boolean }>;
  exports: WeakMap<ts.Node, boolean>;
  constants: WeakMap<ts.Node, Constant>;
}

// The inner key is the published UI snapshot. Releasing it also releases these answers.
const programs = new WeakMap<ts.Program, WeakMap<object, FileAnswers>>();

function isConstantNode(node: ts.Node): node is ConstantNode {
  return ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isEnumMember(node);
}

function mayReadAnnotationLinks(node: ts.Node): boolean {
  const { illegalDecorators } = node as ts.Node & { illegalDecorators?: readonly ts.Node[] };
  return node.kind === ts.SyntaxKind.Decorator || ts.isAnnotationDeclaration(node) || !!illegalDecorators?.length;
}

export function collectTsResolverAnswers(program: ts.Program, source: ts.SourceFile, checker: ts.TypeChecker) {
  const options = program.getCompilerOptions();
  if (options.out || options.outFile || source.isDeclarationFile) {
    return undefined;
  }
  const answers: FileAnswers = { imports: new WeakMap(), exports: new WeakMap(), constants: new WeakMap() };
  let visitedSource = false;
  let needsEagerResolver = false;
  let resolver: Queries | undefined;
  function getResolver(): Queries {
    // A UI preparation checker can be fresh after release. Its alias flags require file diagnostics.
    return resolver ??= (checker as ts.TypeChecker & {
      getEmitResolver(file: ts.SourceFile): Queries;
    }).getEmitResolver(source);
  }
  return {
    visit(node: ts.Node): void {
      if (node === source) {
        visitedSource = true;
      }
      // Annotation conversion reads declaration links directly, even before its first resolver call.
      if (options.etsAnnotationsEnable && mayReadAnnotationLinks(node)) {
        needsEagerResolver = true;
      }
      if (needsEagerResolver) {
        return;
      }
      if (ts.isNamespaceImport(node) || ((ts.isImportClause(node) || ts.isImportSpecifier(node) ||
        (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference))) && !node.isTypeOnly)) {
        answers.imports.set(node, { alias: getResolver().isReferencedAliasDeclaration(node),
          referenced: getResolver().isReferenced(node) });
      } else if (ts.isExportSpecifier(node) && !node.isTypeOnly) {
        answers.exports.set(node, getResolver().isValueAliasDeclaration(node));
      } else if (isConstantNode(node)) {
        answers.constants.set(node, getResolver().getConstantValue(node));
      }
    },
    publish(snapshot: object): void {
      if (!visitedSource || needsEagerResolver) {
        return;
      }
      let files = programs.get(program);
      if (!files) {
        files = new WeakMap();
        programs.set(program, files);
      }
      files.set(snapshot, answers);
    }
  };
}

export function getTsTransformResolver<R extends Queries>(program: ts.Program, snapshot: object | undefined,
  loadResolver: () => R): R {
  const answers = snapshot && programs.get(program)?.get(snapshot);
  if (!answers || program.getCompilerOptions().outFile || program.getCompilerOptions().out) {
    return loadResolver();
  }
  let real: R | undefined;
  const load = (): R => real ??= loadResolver();
  const cached: Queries = {
    isReferencedAliasDeclaration(node, checkChildren) {
      const original = ts.getParseTreeNode(node);
      if (!original) {
        return true;
      }
      const hit = !checkChildren ? answers.imports.get(original) : undefined;
      return hit ? hit.alias : load().isReferencedAliasDeclaration(node, checkChildren);
    },
    isReferenced(node) {
      const original = ts.getParseTreeNode(node);
      if (!original) {
        return false;
      }
      return answers.imports.get(original)?.referenced ?? load().isReferenced(node);
    },
    isValueAliasDeclaration(node) {
      const original = ts.getParseTreeNode(node);
      if (!original) {
        return true;
      }
      return answers.exports.get(original) ?? load().isValueAliasDeclaration(node);
    },
    getConstantValue(node) {
      const original = ts.getParseTreeNode(node);
      if (!original) {
        return undefined;
      }
      // A recorded undefined is a complete answer, as are zero and the empty string.
      return answers.constants.has(original) ? answers.constants.get(original) : load().getConstantValue(node);
    }
  };
  // The fork exposes additional resolver methods. Let the SDK handle every unsupported request.
  return new Proxy(cached as R, {
    has(_target, key) {
      return Object.prototype.hasOwnProperty.call(cached, key) || key in load();
    },
    ownKeys() {
      return Reflect.ownKeys(load());
    },
    getOwnPropertyDescriptor(_target, key) {
      const descriptor = Object.getOwnPropertyDescriptor(load(), key);
      return descriptor && { ...descriptor, configurable: true };
    },
    get(target, key) {
      if (!real && Object.prototype.hasOwnProperty.call(target, key)) {
        return Reflect.get(target, key);
      }
      const resolver = load();
      const value = Reflect.get(resolver, key);
      return typeof value === 'function' ? value.bind(resolver) : value;
    }
  });
}
