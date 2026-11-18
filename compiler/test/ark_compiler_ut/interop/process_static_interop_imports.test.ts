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

import fs from 'fs';
import os from 'os';
import path from 'path';
import mocha from 'mocha';
import * as ts from 'typescript';
import { expect } from 'chai';

import { FileManager } from '../../../lib/fast_build/ark_compiler/interop/interop_manager';
import { projectConfig } from '../../../main';
import { ARKTS_HYBRID } from '../../../lib/fast_build/ark_compiler/interop/pre_define';
import { arkTSHybridModuleMap } from '../../../lib/fast_build/ark_compiler/interop/process_arkts_evolution';

const etsChecker = require('../../../lib/ets_checker');

mocha.describe('process static interop imports tests', function() {
  const projectRootPath: string = fs.mkdtempSync(path.join(os.tmpdir(), 'static-interop-imports-'));
  const pagesPath: string = path.join(projectRootPath, 'entry/src/main/ets/pages');
  const importerId: string = path.join(pagesPath, 'index.ets');
  const atsFiles: string[] = ['source.ats', 'declaration.d.ats', 'sourcePkg/Index.ats', 'declarationPkg/Index.d.ats']
    .map(name => path.join(pagesPath, name));
  let originalResolveModuleName: Function;

  mocha.before(function() {
    fs.mkdirSync(pagesPath, { recursive: true });
    fs.writeFileSync(importerId, '');
    const testStaticFilePath: string = path.join(pagesPath, 'teststatic.ets');
    const customFilePath: string = path.join(pagesPath, 'custom.ets');
    const otherFilePath: string = path.join(pagesPath, 'other.ets');
    fs.writeFileSync(testStaticFilePath, 'export const test = 1;');
    fs.writeFileSync(customFilePath, 'export default function value() {}');
    fs.writeFileSync(otherFilePath, 'export const test = 1;');
    atsFiles.forEach(file => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, 'export declare class Foo {}');
    });
    const metadataPath: string = path.join(projectRootPath, 'staticInteropMetadata.json');
    fs.writeFileSync(metadataPath, JSON.stringify({
      files: {
        ...Object.fromEntries(atsFiles.map(file => [file.replace(/\\/g, '/'), {
          root: { Foo: { kind: 'class', name: 'Foo', runtimeName: 'Lstatic/Foo;' } }
        }])),
        [testStaticFilePath.replace(/\\/g, '/')]: {
          root: {
            test: {
              kind: 'namespace',
              name: 'test',
              children: {
                aa: { kind: 'function', name: 'aa', runtimeName: 'Lentry/src/main/ets/pages/teststatic/ETSGLOBAL;' },
                message: { kind: 'property', name: 'message', runtimeName: 'Lentry/src/main/ets/pages/teststatic/ETSGLOBAL;' },
                bb: { kind: 'class', name: 'bb', runtimeName: 'Lentry/src/main/ets/pages/teststatic/ETSGLOBAL;' }
              }
            }
          }
        },
        [customFilePath.replace(/\\/g, '/')]: {
          root: {
            default: {
              kind: 'function',
              name: 'default',
              localName: 'value',
              runtimeName: 'Lentry/src/main/ets/pages/custom/ETSGLOBAL;'
            }
          }
        }
      }
    }), 'utf-8');
    const dependentModuleMap = new Map();
    dependentModuleMap.set('staticTest', {
      language: ARKTS_HYBRID,
      packageName: 'staticTest',
      moduleName: 'staticTest',
      modulePath: projectRootPath,
      dynamicFiles: [otherFilePath],
      staticFiles: [testStaticFilePath, customFilePath, ...atsFiles],
      cachePath: path.join(projectRootPath, 'cache'),
      byteCodeHarInfo: {}
    });
    FileManager.cleanFileManagerObject();
    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, projectRootPath);
    FileManager.initStaticInteropMetadata({
      projectConfig: {
        declgenBridgeConfigPath: metadataPath
      }
    } as any);
    originalResolveModuleName = etsChecker.resolveModuleName;
    etsChecker.resolveModuleName = resolveModuleNameForTest;
  });

  mocha.after(function() {
    etsChecker.resolveModuleName = originalResolveModuleName;
    FileManager.cleanFileManagerObject();
    fs.rmSync(projectRootPath, { recursive: true, force: true });
  });

  function resolveModuleNameForTest(moduleName: string): ts.ResolvedModuleWithFailedLookupLocations {
    const resolvedPaths: Map<string, string> = new Map([
      ['./teststatic', path.join(pagesPath, 'teststatic.ets')],
      ['./custom.ets', path.join(pagesPath, 'custom.ets')],
      ['./other', path.join(pagesPath, 'other.ets')],
      ['@static/test', path.join(pagesPath, 'teststatic.ets')]
    ]);
    const resolvedFileName: string | undefined = resolvedPaths.get(moduleName);
    return {
      resolvedModule: resolvedFileName ? {
        resolvedFileName,
        extension: ts.Extension.Ets,
        isExternalLibraryImport: false
      } as ts.ResolvedModuleFull : undefined
    } as ts.ResolvedModuleWithFailedLookupLocations;
  }

  function transform(code: string, containingFile: string = importerId): string {
    const { processStaticInteropImports } = require(
      '../../../lib/fast_build/ark_compiler/interop/process_static_interop_imports');
    const sourceFile: ts.SourceFile = ts.createSourceFile(
      containingFile, code, ts.ScriptTarget.ES2021, true, ts.ScriptKind.ETS);
    const transformer: ts.TransformerFactory<ts.SourceFile> = context => node =>
      processStaticInteropImports(node, containingFile, context);
    const result: ts.TransformationResult<ts.SourceFile> = ts.transform(sourceFile, [transformer]);
    return ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(result.transformed[0]);
  }

  function transformWithSyntheticGlobals(code: string, syntheticPatterns: RegExp[]): string {
    const { processStaticInteropImports } = require(
      '../../../lib/fast_build/ark_compiler/interop/process_static_interop_imports');
    const sourceFile: ts.SourceFile = ts.createSourceFile(
      importerId, code, ts.ScriptTarget.ES2021, true, ts.ScriptKind.ETS);
    const modifiedStatements: ts.Statement[] = sourceFile.statements.map((stmt: ts.Statement) => {
      const text: string = stmt.getText(sourceFile);
      if (syntheticPatterns.some(pattern => pattern.test(text))) {
        return ts.setTextRange(stmt, { pos: -1, end: -1 });
      }
      return stmt;
    });
    const syntheticSourceFile: ts.SourceFile = ts.factory.updateSourceFile(sourceFile, modifiedStatements);
    const transformer: ts.TransformerFactory<ts.SourceFile> = context => node =>
      processStaticInteropImports(node, importerId, context);
    const result: ts.TransformationResult<ts.SourceFile> = ts.transform(syntheticSourceFile, [transformer]);
    return ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(result.transformed[0]);
  }

  mocha.it('removes an import that resolves to the configured file', function() {
    const result: string = transform('import { test } from "./teststatic";\nconst value = 1;\n');
    expect(result).not.to.include('import { test } from "./teststatic";');
    expect(result).to.include('function __createLazy__<T>(loader: () => T, label?: string): T');
    expect(result).to.include('Panda.getFunction(\'Lentry/src/main/ets/pages/teststatic/ETSGLOBAL;\'');
    expect(result).to.include(
      'Panda.getClass(\'Lentry/src/main/ets/pages/teststatic/ETSGLOBAL;\')[\'message\']');
    expect(result).to.include('function __createUnsupportedObject__(reason: unknown, label = \'object\'): any');
    expect(result).to.include('export const aa = __createLazy__(');
    expect(result).to.include('export const message = __createLazy__(');
    expect(result).to.include('export const bb = __createLazy__(');
    expect(result).to.include('const value = 1;');
  });

  mocha.it('checks lazy re-exports after static imports have been replaced', function() {
    const { processLazyImport, reExportCheckLog, resetReExportCheckLog } =
      require('../../../lib/process_lazy_import');
    const sourceFile: ts.SourceFile = ts.createSourceFile(importerId, [
      'import value from "./custom.ets";',
      'import other from "./other";',
      'export { value, other };'
    ].join('\n'), ts.ScriptTarget.ES2021, true, ts.ScriptKind.ETS);
    const originalProcessTs: boolean = projectConfig.processTs;
    const originalMixCompile: string | undefined = process.env.mixCompile;
    projectConfig.processTs = true;
    process.env.mixCompile = 'true';
    resetReExportCheckLog();
    try {
      const result: ts.TransformationResult<ts.SourceFile> = ts.transform(sourceFile, [
        processLazyImport({}, undefined, {
          autoLazyImport: true,
          reExportCheckMode: 'strict',
          autoLazyFilter: {}
        }, undefined, importerId)
      ]);
      const output: string = ts.createPrinter().printFile(result.transformed[0]);
      result.dispose();
      expect(output).to.include('Panda.getFunction');
      expect(output).to.include('import lazy other from "./other";');
      expect(reExportCheckLog.errors).to.have.lengthOf(1);
      expect(reExportCheckLog.errors[0].message).to.include("'other' of lazy-import is re-export");
    } finally {
      projectConfig.processTs = originalProcessTs;
      if (originalMixCompile === undefined) {
        delete process.env.mixCompile;
      } else {
        process.env.mixCompile = originalMixCompile;
      }
      resetReExportCheckLog();
    }
  });

  mocha.it('supports a configurable target file', function() {
    const result: string = transform('import value from "./custom.ets";\nvalue();\n');
    expect(result).not.to.include('import value from "./custom.ets";');
    expect(result).to.include('function __createLazy__<T>');
    expect(result).to.include('custom/ETSGLOBAL');
    expect(result).to.include('value();');
  });

  mocha.it('uses the localName for the runtime lookup when localName is present', function() {
    const result: string = transform('import value from "./custom.ets";\nvalue();\n');
    expect(result).to.include("Panda.getFunction('Lentry/src/main/ets/pages/custom/ETSGLOBAL;', 'value')");
    expect(result).not.to.include("Panda.getFunction('Lentry/src/main/ets/pages/custom/ETSGLOBAL;', 'default')");
  });

  mocha.it('does not match text outside an import declaration', function() {
    expect(transform('const value = "./teststatic";\n')).to.equal('const value = "./teststatic";\n');
  });

  mocha.it('keeps imports that resolve to another file', function() {
    expect(transform('import { test } from "./other";\n')).to.equal('import { test } from "./other";\n');
  });

  mocha.it('matches a package alias by its resolved reference path', function() {
    const result: string = transform('import { test } from "@static/test";\nconst value = 1;\n');
    expect(result).not.to.include('import { test } from "@static/test";');
    expect(result).to.include('function __createLazy__<T>');
    expect(result).to.include('const value = 1;');
  });

  mocha.it('drops type-only imports that resolve to a static target', function() {
    const result: string = transform('import type { test } from "./teststatic";\nconst value = 1;\n');
    expect(result).not.to.include('import type { test } from "./teststatic";');
    expect(result).not.to.include('function __createLazy__<T>');
    expect(result).to.include('const value = 1;');
  });

  mocha.it('drops named type-only imports that resolve to a static target', function() {
    const result: string = transform('import { type test } from "./teststatic";\nconst value = 1;\n');
    expect(result).not.to.include('import { type test } from "./teststatic";');
    expect(result).not.to.include('function __createLazy__<T>');
    expect(result).to.include('const value = 1;');
  });

  mocha.it('keeps type-only imports that do not resolve to a static target', function() {
    expect(transform('import type { test } from "./other";\n'))
      .to.equal('import type { test } from "./other";\n');
  });

  mocha.it('adds the replacement only once when multiple imports resolve to the target', function() {
    const result: string = transform(
      'import { test } from "./teststatic";\nimport { test as alias } from "@static/test";\n');
    expect(result).not.to.include('import ');
    expect(result.match(/function __createLazy__<T>/g)).to.have.lengthOf(1);
  });

  mocha.it('keeps unresolved imports even when their text resembles the target path', function() {
    expect(transform('import value from "entry/src/main/ets/pages/teststatic.ets";\n'))
      .to.equal('import value from "entry/src/main/ets/pages/teststatic.ets";\n');
  });

  mocha.it('does not replace dynamic import from a static target', function() {
    const code: string = 'async function load() { return await import("./teststatic"); }\n';
    expect(transform(code)).to.equal(code);
  });

  mocha.it('does not replace dynamic import from a dynamic target', function() {
    const code: string = 'async function load() { return await import("./other"); }\n';
    expect(transform(code)).to.equal(code);
  });

  mocha.it('does not process concurrent usage when the file has no static import', function() {
    FileManager.setStaticInteropConcurrentImport(importerId);
    expect(transform('function task() { "use concurrent"; localValue(); }\n'))
      .to.equal('function task() {\n    "use concurrent";\n    localValue();\n}\n');
  });

  mocha.it('does not create a self import when Concurrent does not use a static binding', function() {
    FileManager.setStaticInteropConcurrentImport(importerId);
    const code: string =
      'import { test } from "./teststatic";\nfunction task() { "use concurrent"; localValue(); }\n';
    const result: string = transform(code);
    expect(result).not.to.include('from "./index"');
    expect(result).not.to.include('__staticInteropConcurrent_test');
  });

  mocha.it('creates a self import when Concurrent uses a static binding', function() {
    FileManager.setStaticInteropConcurrentImport(importerId);
    const code: string =
      'import { test } from "./teststatic";\nfunction task() { "use concurrent"; test.aa(); }\n';
    const result: string = transform(code);
    expect(result).to.include('import { __staticInteropConcurrent_test as test } from "./index";');
    expect(result).to.include('export namespace __staticInteropConcurrent_test');
  });

  mocha.it('creates a self import for a Concurrent static function binding', function() {
    FileManager.setStaticInteropConcurrentImport(importerId);
    const code: string =
      'import custom from "./custom.ets";\nfunction task() { "use concurrent"; custom(); }\n';
    const result: string = transform(code);
    expect(result).to.include('import { __staticInteropConcurrent_custom as custom } from "./index";');
    expect(result).to.include('export const __staticInteropConcurrent_custom');
  });

  mocha.it('reports an error for a re-export from a static target', function() {
    const { staticInteropTransformLog, resetStaticInteropTransformLog } = require(
      '../../../lib/fast_build/ark_compiler/interop/process_static_interop_imports');
    resetStaticInteropTransformLog();
    const code: string = 'export { test } from "./teststatic";\n';
    const result: string = transform(code);
    expect(result).to.equal(code);
    expect(staticInteropTransformLog.errors).to.have.lengthOf(1);
    expect(staticInteropTransformLog.errors[0].type).to.equal('ERROR');
    expect(staticInteropTransformLog.errors[0].code).to.equal('10310026');
    expect(staticInteropTransformLog.errors[0].description).to.equal('ArkTS: ERROR');
    expect(staticInteropTransformLog.errors[0].message).to.include('Re-exporting from static interop file');
    expect(staticInteropTransformLog.errors[0].message).to.include('teststatic.ets');
    expect(staticInteropTransformLog.errors[0].pos).to.equal(0);
    resetStaticInteropTransformLog();
  });

  mocha.it('reports an error for a star re-export from a static target', function() {
    const { staticInteropTransformLog, resetStaticInteropTransformLog } = require(
      '../../../lib/fast_build/ark_compiler/interop/process_static_interop_imports');
    resetStaticInteropTransformLog();
    const code: string = 'export * from "@static/test";\n';
    const result: string = transform(code);
    expect(result).to.equal(code);
    expect(staticInteropTransformLog.errors).to.have.lengthOf(1);
    expect(staticInteropTransformLog.errors[0].code).to.equal('10310026');
    expect(staticInteropTransformLog.errors[0].description).to.equal('ArkTS: ERROR');
    expect(staticInteropTransformLog.errors[0].message).to.include('Re-exporting from static interop file');
    resetStaticInteropTransformLog();
  });

  mocha.it('does not report an error for a re-export from a non-static target', function() {
    const { staticInteropTransformLog, resetStaticInteropTransformLog } = require(
      '../../../lib/fast_build/ark_compiler/interop/process_static_interop_imports');
    resetStaticInteropTransformLog();
    expect(transform('export { test } from "./other";\n')).to.equal('export { test } from "./other";\n');
    expect(staticInteropTransformLog.errors).to.be.empty;
  });

  mocha.it('does not report an error for a local re-export without a module specifier', function() {
    const { staticInteropTransformLog, resetStaticInteropTransformLog } = require(
      '../../../lib/fast_build/ark_compiler/interop/process_static_interop_imports');
    resetStaticInteropTransformLog();
    const code: string = 'import { test } from "./teststatic";\nexport { test };\n';
    const result: string = transform(code);
    expect(result).to.include('export { test };');
    expect(staticInteropTransformLog.errors).to.be.empty;
  });

  mocha.it('bridges tmpClass when used in a Concurrent function IIFE', function() {
    FileManager.setStaticInteropConcurrentImport(importerId);
    const code: string =
      'let tmpClass = globalThis.Panda.getClass("Ltest/Class;");\n' +
      'function task() {\n  "use concurrent";\n' +
      '  let a = (() => { let tmpObj = new tmpClass(); tmpObj.a = 1; return tmpObj; })();\n}\n';
    const result: string = transformWithSyntheticGlobals(code, [/^let tmpClass = globalThis\.Panda\.getClass/]);
    expect(result).to.include('import { __staticInteropConcurrent_tmpClass as tmpClass } from "./index";');
    expect(result).to.include('export let __staticInteropConcurrent_tmpClass');
    expect(result).to.include('new tmpClass()');
  });

  mocha.it('bridges tmpRecord when used in a Concurrent function comma expression', function() {
    FileManager.setStaticInteropConcurrentImport(importerId);
    const code: string =
      'let tmpRecord = globalThis.Panda.getInstance("Lstd/core/Record;");\n' +
      'function task() {\n  "use concurrent";\n' +
      '  foo((tmpRecord["a"] = 1, tmpRecord));\n}\n';
    const result: string = transformWithSyntheticGlobals(code, [/^let tmpRecord = globalThis\.Panda\.getInstance/]);
    expect(result).to.include('import { __staticInteropConcurrent_tmpRecord as tmpRecord } from "./index";');
    expect(result).to.include('export let __staticInteropConcurrent_tmpRecord');
  });

  mocha.it('does not bridge tmpObj declaration without initializer', function() {
    FileManager.setStaticInteropConcurrentImport(importerId);
    const code: string =
      'let tmpObj;\n' +
      'function task() {\n  "use concurrent";\n  tmpObj;\n}\n';
    const result: string = transformWithSyntheticGlobals(code, [/^let tmpObj;/]);
    expect(result).not.to.include('__staticInteropConcurrent_tmpObj');
  });

  mocha.it('does not bridge tmpClass when not used in a Concurrent function', function() {
    FileManager.setStaticInteropConcurrentImport(importerId);
    const code: string =
      'let tmpClass = globalThis.Panda.getClass("Ltest/Class;");\n' +
      'function task() {\n  "use concurrent";\n  localValue();\n}\n' +
      'let a = new tmpClass();\n';
    const result: string = transformWithSyntheticGlobals(code, [/^let tmpClass = globalThis\.Panda\.getClass/]);
    expect(result).not.to.include('__staticInteropConcurrent_tmpClass');
  });

  mocha.it('bridges tmpClass without any static import replacement', function() {
    FileManager.setStaticInteropConcurrentImport(importerId);
    const code: string =
      'let tmpClass = globalThis.Panda.getClass("Ltest/Class;");\n' +
      'function task() {\n  "use concurrent";\n' +
      '  let a = new tmpClass();\n}\n';
    const result: string = transformWithSyntheticGlobals(code, [/^let tmpClass = globalThis\.Panda\.getClass/]);
    expect(result).to.include('import { __staticInteropConcurrent_tmpClass as tmpClass } from "./index";');
    expect(result).not.to.include('__createLazy__');
  });

  mocha.describe('ATS imports with the TSC resolver', function() {
    mocha.before(function() {
      etsChecker.resolveModuleName = (moduleName: string, containingFile: string) =>
        ts.resolveModuleName(moduleName, containingFile, { moduleResolution: ts.ModuleResolutionKind.NodeJs }, ts.sys);
      const declgenV1OutPath: string = path.join(projectRootPath, 'declgenV1');
      fs.mkdirSync(declgenV1OutPath, { recursive: true });
      for (const name of ['source', 'declaration']) {
        fs.writeFileSync(path.join(declgenV1OutPath, name + '.d.ets'), 'export declare class Foo {}');
      }
      arkTSHybridModuleMap.set('pkg', {
        language: ARKTS_HYBRID, packageName: 'pkg', moduleName: 'pkg', modulePath: pagesPath,
        declgenV1OutPath, staticFiles: atsFiles, dynamicFiles: []
      });
    });

    mocha.after(function() {
      etsChecker.resolveModuleName = resolveModuleNameForTest;
      arkTSHybridModuleMap.delete('pkg');
    });

    for (const [name, suffix] of [['source', '.ats'], ['declaration', '.d.ats']]) {
      mocha.it(`bridges a package root import of Index${suffix} using source metadata`, function() {
        const modulePath: string = path.join(pagesPath, name + 'Pkg');
        const declgenV1OutPath: string = path.join(projectRootPath, 'declgenV1', name + 'Pkg');
        fs.mkdirSync(declgenV1OutPath, { recursive: true });
        fs.writeFileSync(path.join(declgenV1OutPath, 'Index.d.ets'), 'export declare class Foo {}');
        for (const request of [name + '-pkg', '@scope/' + name + '-pkg']) {
          arkTSHybridModuleMap.set(request, {
            language: ARKTS_HYBRID, packageName: request, moduleName: request, modulePath,
            declgenV1OutPath, staticFiles: [path.join(modulePath, 'Index' + suffix)], dynamicFiles: []
          });
          try {
            expect(etsChecker.resolveModuleName(request, importerId).resolvedModule).to.equal(undefined);
            const result: string = transform(`import { Foo } from "${request}";\nnew Foo();\n`);
            expect(result).not.to.include('import { Foo }');
            expect(result).to.include("Panda.getClass('Lstatic/Foo;')");
            expect(result).to.include('new Foo();');
          } finally {
            arkTSHybridModuleMap.delete(request);
          }
        }
      });

      mocha.it(`bridges an extensionless package import of ${suffix} using source metadata`, function() {
        const request: string = 'pkg/' + name;
        expect(etsChecker.resolveModuleName(request, importerId).resolvedModule).to.equal(undefined);
        const result: string = transform(`import { Foo } from "${request}";\nnew Foo();\n`);
        expect(result).not.to.include('import { Foo }');
        expect(result).to.include("Panda.getClass('Lstatic/Foo;')");
        expect(result).to.include('new Foo();');
      });

      mocha.it(`bridges relative ${suffix} value imports using source metadata`, function() {
        for (const prefix of ['./', '../pages/']) {
          for (const extension of ['', suffix]) {
            const request: string = prefix + name + extension;
            const result: string = transform(`import { Foo } from "${request}";\nnew Foo();\n`);
            expect(result).not.to.include('import { Foo }');
            expect(result).to.include("Panda.getClass('Lstatic/Foo;')");
            expect(result).to.include('new Foo();');
          }
        }
      });
    }

    mocha.it('preserves legacy ETS bridging and TSC resolution precedence', function() {
      const result: string = transform('import { test } from "./teststatic";\ntest.aa();\n');
      expect(result).to.include("Panda.getFunction('Lentry/src/main/ets/pages/teststatic/ETSGLOBAL;'");
      const sibling: string = path.join(pagesPath, 'source.ets');
      fs.writeFileSync(sibling, 'export class Foo {}');
      try {
        const code: string = 'import { Foo } from "./source";\nnew Foo();\n';
        expect(transform(code)).to.equal(code);
      } finally {
        fs.unlinkSync(sibling);
      }
    });

    mocha.it('leaves unsupported requests and non-source ETS importers unchanged', function() {
      for (const request of ['source', './missing', 'pkg/missing', 'pkg/source.ats', 'pkg/declaration.d.ats']) {
        const code: string = `import { Foo } from "${request}";\nnew Foo();\n`;
        expect(transform(code)).to.equal(code);
      }
      const code: string = 'import { Foo } from "./source";\nnew Foo();\n';
      for (const suffix of ['.ts', '.js', '.d.ets', '.ats', '.d.ats']) {
        expect(transform(code, path.join(pagesPath, 'index' + suffix))).to.equal(code);
        const packageCode: string = 'import { Foo } from "pkg/source";\nnew Foo();\n';
        expect(transform(packageCode, path.join(pagesPath, 'index' + suffix))).to.equal(packageCode);
      }
    });
  });
});
