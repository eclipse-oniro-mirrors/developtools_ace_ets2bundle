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
  isReferredToRetentionPolicy(node: ts.ImportSpecifier): boolean;
  isReferredToSourceRetentionAnnotationOrRetentionAnnotation(node: ts.ImportSpecifier): boolean | undefined;
  isReferredToAnnotation(node: ts.ImportSpecifier | ts.ExportSpecifier | ts.ExportAssignment): boolean | undefined;
  setAnnotationsOfNode?(owner: ts.Node): void;
}

type CheckerWithEmitResolver = ts.TypeChecker & { getEmitResolver(file: ts.SourceFile): Queries };

interface FileAnswers {
  imports: WeakMap<ts.Node, { alias: boolean; referenced: boolean }>;
  exports: WeakMap<ts.Node, boolean>;
  constants: WeakMap<ts.Node, Constant>;
  annotationImports?: WeakMap<ts.Node, {
    policy: boolean; sourceRetention: boolean | undefined; annotation: boolean | undefined;
  }>;
}

// The inner key is the published UI snapshot. Releasing it also releases these answers.
const programs = new WeakMap<ts.Program, WeakMap<object, FileAnswers>>();

function isConstantNode(node: ts.Node): node is ConstantNode {
  return ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isEnumMember(node);
}

function needsAnnotationResolver(node: ts.Node, getResolver: () => Queries): boolean {
  if (ts.isAnnotationDeclaration(node)) {
    return true;
  }
  const { illegalDecorators } = node as ts.Node & { illegalDecorators?: readonly ts.Node[] };
  const decorator = node.kind === ts.SyntaxKind.Decorator;
  if (!decorator && !illegalDecorators?.length) {
    return false;
  }
  const owner = decorator ? node.parent : node;
  if (!owner || node.pos < 0) {
    return true;
  }
  const resolver = getResolver();
  if (!resolver.setAnnotationsOfNode) {
    return true;
  }
  // Use the checker's own classification, including aliases and namespace-qualified names.
  resolver.setAnnotationsOfNode(owner);
  return decorator ? ts.isAnnotation(node) : !!illegalDecorators?.some(ts.isAnnotation);
}

interface ResolverAnswerCollector {
  visit(node: ts.Node): void;
  publish(snapshot: object): void;
}

function isResolverSnapshotCandidate(node: ts.Node, collectAnnotationImports: boolean): boolean {
  if (ts.isImportSpecifier(node)) {
    return !node.isTypeOnly || collectAnnotationImports;
  }
  if (ts.isImportClause(node) || ts.isExportSpecifier(node) ||
    (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference))) {
    return !node.isTypeOnly;
  }
  return ts.isNamespaceImport(node) || isConstantNode(node);
}

function recordResolverAnswer(node: ts.Node, resolver: Queries, answers: FileAnswers,
  collectAnnotationImports: boolean): void {
  if (collectAnnotationImports && ts.isImportSpecifier(node)) {
    if (!answers.annotationImports) {
      answers.annotationImports = new WeakMap();
    }
    answers.annotationImports.set(node, { policy: resolver.isReferredToRetentionPolicy(node),
      sourceRetention: resolver.isReferredToSourceRetentionAnnotationOrRetentionAnnotation(node),
      annotation: resolver.isReferredToAnnotation(node) });
  }
  if (ts.isExportSpecifier(node)) {
    answers.exports.set(node, resolver.isValueAliasDeclaration(node));
  } else if (isConstantNode(node)) {
    answers.constants.set(node, resolver.getConstantValue(node));
  } else if (!ts.isImportSpecifier(node) || !node.isTypeOnly) {
    answers.imports.set(node, { alias: resolver.isReferencedAliasDeclaration(node), referenced: resolver.isReferenced(node) });
  }
}

function publishResolverAnswers(program: ts.Program, snapshot: object, answers: FileAnswers,
  pending: ts.Node[] | undefined, record: (node: ts.Node) => void): void {
  if (pending) {
    pending.forEach(record);
    pending.length = 0;
  }
  let files = programs.get(program);
  if (!files) {
    files = new WeakMap();
    programs.set(program, files);
  }
  files.set(snapshot, answers);
}

export function collectTsResolverAnswers(program: ts.Program, source: ts.SourceFile,
  checker: ts.TypeChecker): ResolverAnswerCollector | undefined {
  const options = program.getCompilerOptions();
  if (options.out || options.outFile || source.isDeclarationFile) {
    return undefined;
  }
  const answers: FileAnswers = { imports: new WeakMap(), exports: new WeakMap(), constants: new WeakMap() };
  const collectAnnotationImports = !!options.etsAnnotationsEnable && source.fileName.endsWith('.ets');
  let visitedSource = false;
  let needsEagerResolver = false;
  const pending: ts.Node[] | undefined = options.etsAnnotationsEnable ? [] : undefined;
  let resolver: Queries | undefined;
  function getResolver(): Queries {
    // A UI preparation checker can be fresh after release. Its alias flags require file diagnostics.
    if (!resolver) {
      resolver = (checker as CheckerWithEmitResolver).getEmitResolver(source);
    }
    return resolver;
  }
  const record = (node: ts.Node): void => recordResolverAnswer(node, getResolver(), answers, collectAnnotationImports);
  return {
    visit(node: ts.Node): void {
      if (node === source) {
        visitedSource = true;
      }
      if (needsEagerResolver) {
        return;
      }
      if (pending && needsAnnotationResolver(node, getResolver)) {
        needsEagerResolver = true;
        pending.length = 0;
        return;
      }
      if (!isResolverSnapshotCandidate(node, collectAnnotationImports)) {
        return;
      }
      if (pending) {
        pending.push(node);
      } else {
        record(node);
      }
    },
    publish(snapshot: object): void {
      if (!visitedSource || needsEagerResolver) {
        return;
      }
      publishResolverAnswers(program, snapshot, answers, pending, record);
    }
  };
}

function createCachedQueries(answers: FileAnswers, load: () => Queries): Queries {
  return {
    isReferredToRetentionPolicy(node): boolean {
      const hit = answers.annotationImports?.get(node);
      return hit ? hit.policy : load().isReferredToRetentionPolicy(node);
    },
    isReferredToSourceRetentionAnnotationOrRetentionAnnotation(node): boolean | undefined {
      const hit = answers.annotationImports?.get(node);
      return hit ? hit.sourceRetention : load().isReferredToSourceRetentionAnnotationOrRetentionAnnotation(node);
    },
    isReferredToAnnotation(node): boolean | undefined {
      const hit = answers.annotationImports?.get(node);
      return hit ? hit.annotation : load().isReferredToAnnotation(node);
    },
    isReferencedAliasDeclaration(node, checkChildren): boolean {
      const original = ts.getParseTreeNode(node);
      if (!original) {
        return true;
      }
      const hit = !checkChildren ? answers.imports.get(original) : undefined;
      return hit ? hit.alias : load().isReferencedAliasDeclaration(node, checkChildren);
    },
    isReferenced(node): boolean {
      const original = ts.getParseTreeNode(node);
      if (!original) {
        return false;
      }
      return answers.imports.get(original)?.referenced ?? load().isReferenced(node);
    },
    isValueAliasDeclaration(node): boolean {
      const original = ts.getParseTreeNode(node);
      if (!original) {
        return true;
      }
      return answers.exports.get(original) ?? load().isValueAliasDeclaration(node);
    },
    getConstantValue(node): Constant {
      const original = ts.getParseTreeNode(node);
      if (!original) {
        return undefined;
      }
      // A recorded undefined is a complete answer, as are zero and the empty string.
      return answers.constants.has(original) ? answers.constants.get(original) : load().getConstantValue(node);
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
  const load = (): R => {
    if (!real) {
      real = loadResolver();
    }
    return real;
  };
  const cached = createCachedQueries(answers, load);
  // The fork exposes additional resolver methods. Let the SDK handle every unsupported request.
  return new Proxy(cached as R, {
    has(_target, key): boolean {
      return Object.prototype.hasOwnProperty.call(cached, key) || key in load();
    },
    ownKeys(): (string | symbol)[] {
      return Reflect.ownKeys(load());
    },
    getOwnPropertyDescriptor(_target, key): PropertyDescriptor | undefined {
      const descriptor = Object.getOwnPropertyDescriptor(load(), key);
      return descriptor && { ...descriptor, configurable: true };
    },
    get(target, key): unknown {
      if (!real && Object.prototype.hasOwnProperty.call(target, key)) {
        return Reflect.get(target, key);
      }
      const resolver = load();
      const value = Reflect.get(resolver, key);
      return typeof value === 'function' ? value.bind(resolver) : value;
    }
  });
}
