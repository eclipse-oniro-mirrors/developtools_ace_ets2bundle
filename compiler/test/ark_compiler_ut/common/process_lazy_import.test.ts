/*
 * Copyright (c) 2025 Huawei Device Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use rollupObject file except in compliance with the License.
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

import mocha from 'mocha';
import path from 'path';
import * as ts from 'typescript';
import { expect } from 'chai';

import { processKitImport } from '../../../lib/process_kit_import';
import {
  processJsCodeLazyImport,
  reExportNoCheckMode,
  reExportCheckLog,
  resetReExportCheckLog,
  processLazyImport,
  transformLazyImport
} from '../../../lib/process_lazy_import';
import {
  createSourceFileReturnTransformers,
  collectModuleSourceFile
} from '../../../lib/process_module_source_file';
import {
  getCheckerlessLazyImportResolver,
  initCheckerlessImportPreprocess,
  preprocessSourceFileForCheckerlessImport,
  resetCheckerlessImportTransform
} from '../../../lib/checkerless_import_transform';
import '../../../lib/fast_build/ets_ui/rollup-plugin-ets-typescript';
import { RELEASE } from '../../../lib/fast_build/ark_compiler/common/ark_define';
import { ModuleSourceFile } from '../../../lib/fast_build/ark_compiler/module/module_source_file';
import { projectConfig } from '../../../main';
import { createErrInfo } from '../utils/utils';
import RollUpPluginMock from './../mock/rollup_mock/rollup_plugin_mock';

function processImports(id: string, metaInfo: Object, lazyImportOptions: Object): Function[] {
  const [captureSourceFile, restoreSourceFile] = createSourceFileReturnTransformers();
  return [
    captureSourceFile,
    processKitImport(id, metaInfo, undefined),
    processLazyImport(metaInfo, undefined, lazyImportOptions),
    collectModuleSourceFile(id, metaInfo, undefined),
    restoreSourceFile
  ];
}

const TRANSFORM_LAZY_IMPORT_CODE: string =
`
  import { test } from "./test";
  import { test1 as t } from "./test1";
  import { Ability } from "@kit.AbilityKit";
  import { featureAbility as k } from "@kit.AbilityKit";
  import { AbilityConstant, abilityAccessCtrl } from "@kit.AbilityKit";
  import test2 from "./test2";
  import type { testType } from "./testType";
  import * as ns3 from "./test3";
  import test4, { test5 } from "./test4";
  import test6, * as ns6 from "./test6";
  import type dt from "./test7";
  import testJson from "./testJson.json";
  let a: testType = test + t + test2 + testType + ns3.b + test4 + test5 + test6 + ns6.b + dt;
  let localAbility = new Ability();
  let localFeatureAbility = new k();
  let localAbilityConstant = new AbilityConstant();
  let localAbilityAccessCtrl = new abilityAccessCtrl();
  let newTestJson = testJson;
`

const TRANSFORM_LAZY_IMPORT_CODE_EXPECT: string =
'import lazy { test } from "./test";\n' +
'import lazy { test1 as t } from "./test1";\n' +
'import lazy Ability from "@ohos.app.ability.Ability";\n' +
'import lazy k from "@ohos.ability.featureAbility";\n' +
'import lazy AbilityConstant from "@ohos.app.ability.AbilityConstant";\n' +
'import lazy abilityAccessCtrl from "@ohos.abilityAccessCtrl";\n' +
'import lazy test2 from "./test2";\n' +
'import type { testType } from "./testType";\n' +
'import * as ns3 from "./test3";\n' +
'import lazy test4, { test5 } from "./test4";\n' +
'import test6, * as ns6 from "./test6";\n' +
'import type dt from "./test7";\n' +
'import testJson from "./testJson.json";\n' +
'let a: testType = test + t + test2 + testType + ns3.b + test4 + test5 + test6 + ns6.b + dt;\n' +
'let localAbility = new Ability();\n' +
'let localFeatureAbility = new k();\n' +
'let localAbilityConstant = new AbilityConstant();\n' +
'let localAbilityAccessCtrl = new abilityAccessCtrl();\n' +
'let newTestJson = testJson;\n';

const LAZY_IMPORT_RE_EXPORT_ERROR_TS: string =
'import lazy { e1 } from "./test1";\n' +
'import lazy { e2, e3 as a3 } from "./test1";\n' +
'import lazy d1 from "./test1";\n' +
'import lazy d2, { e4 as a4, e5 } from "./test2";\n' +
'import lazy { componentUtils } from "@kit.ArkUI";\n' +
'import lazy { dragController as k1, uiObserver } from "@kit.ArkUI";\n' +
'import lazy { lazy } from "./test3"\n' +
'import lazy { e6, type type1 } from "./testType1"\n' +
'import lazy d3, { type type2 } from "./testType2"\n' +
'export { e1 };\n' +
'export { e2, a3 };\n' +
'export { d1, d2, a4, e5, componentUtils, k1, uiObserver, lazy, e6, type1, d3, type2 };';

const LAZY_IMPORT_RE_EXPORT_ERROR_JS: string =
'import lazy { e1 } from "./test1";\n' +
'import lazy { e2, e3 as a3 } from "./test1";\n' +
'import lazy d1 from "./test1";\n' +
'import lazy d2, { e4 as a4, e5 } from "./test3";\n' +
'import lazy { componentUtils } from "@kit.ArkUI";\n' +
'import lazy { dragController as k1, uiObserver } from "@kit.ArkUI";\n' +
'import lazy { lazy } from "./test3"\n' +
'export { e1 };\n' +
'export { e2, a3 };\n' +
'export { d1, d2, a4, e5, componentUtils, k1, uiObserver, lazy };';

const TRANSFORM_LAZY_IMPORT_CODE_INCLUDE_LIST =
`
  import { test } from "./test";
  import { test1 as t } from "./test1";
  import { Ability } from "@kit.AbilityKit";
  import { featureAbility as k } from "@kit.AbilityKit";
  import { AbilityConstant, abilityAccessCtrl } from "@kit.AbilityKit";
  import test2 from "./test2";
  import type { testType } from "./testType";
  import * as ns3 from "./test3";
  import test4, { test5 } from "./test4";
  import test6, * as ns6 from "./test6";
  import type dt from "./test7";
  import testJson from "./testJson.json";
  let a: testType = test + t + test2 + testType + ns3.b + test4 + test5 + test6 + ns6.b + dt;
  let localAbility = new Ability();
  let localFeatureAbility = new k();
  let localAbilityConstant = new AbilityConstant();
  let localAbilityAccessCtrl = new abilityAccessCtrl();
  let newTestJson = testJson;
`

const TRANSFORM_LAZY_IMPORT_CODE_INCLUDE_LIST_EXPECT: string =
'import lazy { test } from "./test";\n' +
'import lazy { test1 as t } from "./test1";\n' +
'import lazy Ability from "@ohos.app.ability.Ability";\n' +
'import lazy k from "@ohos.ability.featureAbility";\n' +
'import lazy AbilityConstant from "@ohos.app.ability.AbilityConstant";\n' +
'import lazy abilityAccessCtrl from "@ohos.abilityAccessCtrl";\n' +
'import lazy test2 from "./test2";\n' +
'import type { testType } from "./testType";\n' +
'import * as ns3 from "./test3";\n' +
'import lazy test4, { test5 } from "./test4";\n' +
'import test6, * as ns6 from "./test6";\n' +
'import type dt from "./test7";\n' +
'import testJson from "./testJson.json";\n' +
'let a: testType = test + t + test2 + testType + ns3.b + test4 + test5 + test6 + ns6.b + dt;\n' +
'let localAbility = new Ability();\n' +
'let localFeatureAbility = new k();\n' +
'let localAbilityConstant = new AbilityConstant();\n' +
'let localAbilityAccessCtrl = new abilityAccessCtrl();\n' +
'let newTestJson = testJson;\n';

const TRANSFORM_LAZY_IMPORT_CODE_EXCLUDE_LIST =
`
  import { test } from "./test";
  import { test1 as t } from "./test1";
  import { Ability } from "@kit.AbilityKit";
  import { featureAbility as k } from "@kit.AbilityKit";
  import { AbilityConstant, abilityAccessCtrl } from "@kit.AbilityKit";
  import test2 from "./test2";
  import type { testType } from "./testType";
  import * as ns3 from "./test3";
  import test4, { test5 } from "./test4";
  import test6, * as ns6 from "./test6";
  import type dt from "./test7";
  import testJson from "./testJson.json";
  let a: testType = test + t + test2 + testType + ns3.b + test4 + test5 + test6 + ns6.b + dt;
  let localAbility = new Ability();
  let localFeatureAbility = new k();
  let localAbilityConstant = new AbilityConstant();
  let localAbilityAccessCtrl = new abilityAccessCtrl();
  let newTestJson = testJson;
`

const TRANSFORM_LAZY_IMPORT_CODE_EXCLUDE_LIST_EXPECT: string =
'import { test } from "./test";\n' +
'import { test1 as t } from "./test1";\n' +
'import Ability from "@ohos.app.ability.Ability";\n' +
'import k from "@ohos.ability.featureAbility";\n' +
'import AbilityConstant from "@ohos.app.ability.AbilityConstant";\n' +
'import abilityAccessCtrl from "@ohos.abilityAccessCtrl";\n' +
'import test2 from "./test2";\n' +
'import type { testType } from "./testType";\n' +
'import * as ns3 from "./test3";\n' +
'import test4, { test5 } from "./test4";\n' +
'import test6, * as ns6 from "./test6";\n' +
'import type dt from "./test7";\n' +
'import testJson from "./testJson.json";\n' +
'let a: testType = test + t + test2 + testType + ns3.b + test4 + test5 + test6 + ns6.b + dt;\n' +
'let localAbility = new Ability();\n' +
'let localFeatureAbility = new k();\n' +
'let localAbilityConstant = new AbilityConstant();\n' +
'let localAbilityAccessCtrl = new abilityAccessCtrl();\n' +
'let newTestJson = testJson;\n';

const compilerOptions = ts.readConfigFile(
  path.resolve(__dirname, '../../../tsconfig.json'), ts.sys.readFile).config.compilerOptions;
compilerOptions['moduleResolution'] = 'nodenext';
compilerOptions['module'] = 'es2020';

mocha.describe('process Lazy Imports tests', function () {
  mocha.before(function () {
    this.rollup = new RollUpPluginMock();
  });

  mocha.after(() => {
    delete this.rollup;
  });

  mocha.it('1-1: test transformLazyImport (ts.sourceFile): perform lazy conversion', function () {
    projectConfig.processTs = true;
    ts.transpileModule(TRANSFORM_LAZY_IMPORT_CODE, {
      compilerOptions: compilerOptions,
      fileName: 'test.ets',
      transformers: {
        before: [
          ...processImports('test.ets', undefined,
            { autoLazyImport: true, reExportCheckMode: reExportNoCheckMode, autoLazyFilter: {} })
        ]
      }
    });
    const sourceFile: ts.SourceFile = ModuleSourceFile.getSourceFiles().find(element => element.moduleId === 'test.ets');
    const printer: ts.Printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });
    // @ts-ignore
    const writer: ts.EmitTextWriter = ts.createTextWriter(
      // @ts-ignore
      ts.getNewLineCharacter({ newLine: ts.NewLineKind.LineFeed, removeComments: false }));
    printer.writeFile(sourceFile.source, writer, undefined);
    expect(writer.getText() === TRANSFORM_LAZY_IMPORT_CODE_EXPECT).to.be.true;
    projectConfig.processTs = false;
  });

  mocha.it('1-2: test transformLazyImport (ts.sourceFile): no lazy conversion', function () {
    const code: string = `
    import lazy { test } from "./test";
    import lazy { test1 as t } from "./test1";
    import test2 from "./test2";
    import * as test3 from "./test3";
    import test4, { test5 } from "./test4";
    import type { testType } from "./testType";
    import "test6";
    let a: testType = test + t + test2 + test3.b + test4 + test5;
    `;
    projectConfig.processTs = true;
    ts.transpileModule(code, {
      compilerOptions: compilerOptions,
      fileName: 'no.ets',
      transformers: {
        before: [
          ...processImports('no.ets', undefined,
            { autoLazyImport: false, reExportCheckMode: reExportNoCheckMode, autoLazyFilter: {} })
        ]
      }
    });
    const sourceFile: ts.SourceFile = ModuleSourceFile.getSourceFiles().find(element => element.moduleId === 'no.ets');
    const printer: ts.Printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });
    // @ts-ignore
    const writer: ts.EmitTextWriter = ts.createTextWriter(
      // @ts-ignore
      ts.getNewLineCharacter({ newLine: ts.NewLineKind.LineFeed, removeComments: false }));
    printer.writeFile(sourceFile.source, writer, undefined);
    const expectCode: string = 'import lazy { test } from "./test";\n' +
    'import lazy { test1 as t } from "./test1";\n' +
    'import test2 from "./test2";\n' +
    'import * as test3 from "./test3";\n' +
    'import test4, { test5 } from "./test4";\n' +
    'import type { testType } from "./testType";\n' +
    'import "test6";\n' +
    'let a: testType = test + t + test2 + test3.b + test4 + test5;\n';
    expect(writer.getText() === expectCode).to.be.true;
  });

  mocha.it('1-2-1: collectModuleSourceFile restores the source file marked for emit', function () {
    projectConfig.processTs = true;
    let sourceFileBeforeKit: ts.SourceFile;
    let sourceFileAfterFinalize: ts.SourceFile;
    const precedingTransformer: ts.TransformerFactory<ts.SourceFile> = () => node => {
      sourceFileBeforeKit = ts.factory.updateSourceFile(node, [
        ...node.statements,
        ts.factory.createExpressionStatement(ts.factory.createStringLiteral('before kit'))
      ]);
      return sourceFileBeforeKit;
    };
    const followingTransformer: ts.TransformerFactory<ts.SourceFile> = () => node => {
      sourceFileAfterFinalize = node;
      return node;
    };
    const [captureSourceFile, restoreSourceFile] = createSourceFileReturnTransformers();
    ts.transpileModule('import { Ability } from "@kit.AbilityKit";', {
      compilerOptions: compilerOptions,
      fileName: 'pipeline.ets',
      transformers: {
        before: [
          precedingTransformer,
          captureSourceFile,
          processKitImport('pipeline.ets', undefined, undefined),
          processLazyImport(undefined, undefined,
            { autoLazyImport: false, reExportCheckMode: reExportNoCheckMode, autoLazyFilter: {} },
            undefined),
          collectModuleSourceFile('pipeline.ets', undefined, undefined),
          restoreSourceFile,
          followingTransformer
        ]
      }
    });

    expect(sourceFileAfterFinalize).to.equal(sourceFileBeforeKit);
    projectConfig.processTs = false;
  });

  mocha.it('1-3: test transformLazyImport (js code): perform lazy conversion', function () {
    const code: string = `
    import { test } from "./test";
    import { test1 as t } from "./test1";
    import test2 from "./test2";
    import * as test3 from "./test3";
    import test4, { test5 } from "./test4";
    import "test6";
    const a = "a" + test + t + test2 + test3.b + test4 + test5;
    `;
    const expectCode: string = 'import lazy { test } from "./test";\n' +
    'import lazy { test1 as t } from "./test1";\n' +
    'import lazy test2 from "./test2";\n' +
    'import * as test3 from "./test3";\n' +
    'import lazy test4, { test5 } from "./test4";\n' +
    'import "test6";\n' +
    'const a = "a" + test + t + test2 + test3.b + test4 + test5;\n';
    const result: string = processJsCodeLazyImport('index.js', code, true, reExportNoCheckMode);
    expect(result === expectCode).to.be.true;
  });

  mocha.it('1-4: test transformLazyImport (js code): no lazy conversion', function () {
    const code: string = 'import lazy { test } from "./test";\n' +
    'import lazy { test1 as t } from "./test1";\n' +
    'import { t } from "./t";\n' +
    'import { t1 as t0 } from "./t1";\n' +
    'import test2 from "./test2";\n' +
    'import * as test3 from "./test3";\n' +
    'import test4, { test5 } from "./test4";\n' +
    'import "test6";\n';
    const expectCode: string = 'import lazy { test } from "./test";\n' +
    'import lazy { test1 as t } from "./test1";\n' +
    'import { t } from "./t";\n' +
    'import { t1 as t0 } from "./t1";\n' +
    'import test2 from "./test2";\n' +
    'import * as test3 from "./test3";\n' +
    'import test4, { test5 } from "./test4";\n' +
    'import "test6";\n';
    const result: string = processJsCodeLazyImport('index.js', code, false, reExportNoCheckMode);
    expect(result === expectCode).to.be.true;
  });

  mocha.it('2-1: the error message of lazy-import re-export (ts.sourceFile)', function () {
    projectConfig.processTs = true;
    ts.transpileModule(LAZY_IMPORT_RE_EXPORT_ERROR_TS, {
      compilerOptions: compilerOptions,
      fileName: "kitTest.ts",
      transformers: {
        before: [
          ...processImports('kitTest.ts', undefined,
            { autoLazyImport: false, reExportCheckMode: 'strict', autoLazyFilter: {} })
        ]
      }
    });
    const errorKeys = [
      'e1', 'e2', 'a3', 'd1', 'd2', 'a4', 'e5',
      'componentUtils', 'k1', 'uiObserver', 'lazy',
      'e6', 'type1', 'd3', 'type2'
    ];
    for (const key of errorKeys) {
      const errInfo = createErrInfo(key);
      const hasError = reExportCheckLog.errors.some(error =>
        error.message.includes(errInfo.toString())
      );
      expect(hasError).to.be.true;
    }
    resetReExportCheckLog();
    projectConfig.processTs = false;
  });

  mocha.it('2-2: the error message of lazy-import re-export with the name lazy (ts.sourceFile)', function () {
    projectConfig.processTs = true;
    const code: string = `
    import lazy lazy from "./test";
    export { lazy };
    `;
    ts.transpileModule(code, {
      compilerOptions: compilerOptions,
      fileName: "kitTest.ts",
      transformers: {
        before: [
          ...processImports('kitTest.ts', undefined,
            { autoLazyImport: false, reExportCheckMode: 'strict', autoLazyFilter: {} })
        ]
      }
    });
    const errInfo = createErrInfo('lazy');
    const hasError = reExportCheckLog.errors.some(error =>
      error.message.includes(errInfo.toString())
    );
    expect(hasError).to.be.true;
    resetReExportCheckLog();
    projectConfig.processTs = false;
  });

  mocha.it('2-3: the warn message of lazy-import re-export (ts.sourceFile)', function () {
    projectConfig.processTs = true;
    const code: string = `
    import lazy { y1 } from "./test";
    export { y1 };
    `;
    ts.transpileModule(code, {
      compilerOptions: compilerOptions,
      fileName: "kitTest.ts",
      transformers: {
        before: [
          ...processImports('kitTest.ts', undefined,
            { autoLazyImport: false, reExportCheckMode: 'compatible', autoLazyFilter: {} })
        ]
      }
    });
    const errInfo = createErrInfo('y1');
    const hasError = reExportCheckLog.errors.some(error =>
      error.message.includes(errInfo.toString())
    );
    expect(hasError).to.be.true;
    resetReExportCheckLog();
    projectConfig.processTs = false;
  });

  mocha.it('2-4: the error message of lazy-import re-export when the autoLazyImport is true (ts.sourceFile)', function () {
    projectConfig.processTs = true;
    const code: string = `
    import { a } from "./test";
    export { a };
    `;
    ts.transpileModule(code, {
      compilerOptions: compilerOptions,
      fileName: "kitTest.ts",
      transformers: {
        before: [
          ...processImports('kitTest.ts', undefined,
            { autoLazyImport: true, reExportCheckMode: 'compatible', autoLazyFilter: {} })
        ]
      }
    });
    const errInfo = createErrInfo('a');
    const hasError = reExportCheckLog.errors.some(error =>
      error.message.includes(errInfo.toString())
    );
    expect(hasError).to.be.true;
    resetReExportCheckLog();
    projectConfig.processTs = false;
  });

  mocha.it('2-5 test the error message of lazy-import re-export (js code)', function () {
    this.rollup.build(RELEASE);
    processJsCodeLazyImport('test.js', LAZY_IMPORT_RE_EXPORT_ERROR_JS, false, 'strict');
    const errorKeys = [
      'e1', 'e2', 'a3', 'd1', 'd2', 'a4', 'e5',
      'componentUtils', 'k1', 'uiObserver', 'lazy'
    ];
    errorKeys.forEach(key => {
      const errInfo = createErrInfo(key);
      const hasError = reExportCheckLog.errors.some(error =>
        error.message.includes(errInfo.toString())
      );
      expect(hasError).to.be.true;
    });
    resetReExportCheckLog();
  });

  mocha.it('2-6: test the error message of lazy-import re-export with the name lazy (js code)', function () {
    this.rollup.build(RELEASE);
    const code: string = `
    import lazy lazy from "./test";
    export { lazy };
    `;
    processJsCodeLazyImport('test.js', code, false, 'strict');
    const errInfo = createErrInfo('lazy');
    const hasError = reExportCheckLog.errors.some(error =>
      error.message.includes(errInfo.toString())
    );
    expect(hasError).to.be.true;
    resetReExportCheckLog();
  });

  mocha.it('2-7: test the warn message of lazy-import re-export (js code)', function () {
    this.rollup.build(RELEASE);
    const code: string = `
    import lazy { y1 } from "./test";
    export { y1 };
    `;
    processJsCodeLazyImport('test.js', code, false, 'compatible');
    const errInfo = createErrInfo('y1');
    const hasError = reExportCheckLog.errors.some(error =>
      error.message.includes(errInfo.toString())
    );
    expect(hasError).to.be.true;
    resetReExportCheckLog();
  });

  mocha.it('2-8: test the error message of lazy-import re-export when the autoLazyImport is true (js code)', function () {
    this.rollup.build(RELEASE);
    const code: string = `
    import { a } from "./test";
    export { a };
    `;
    processJsCodeLazyImport('test.js', code, true, 'strict');
    const errInfo = createErrInfo('a');
    const hasError = reExportCheckLog.errors.some(error =>
      error.message.includes(errInfo.toString())
    );
    expect(hasError).to.be.true;
    resetReExportCheckLog();
  });

  mocha.it('2-9: test processJsCodeLazyImport(autoLazyImport is false and reExportCheckMode is strict): no re-export', function () {
    const code: string = 'import lazy { y1 } from "./test";';
    const expectCode: string = 'import lazy { y1 } from "./test";';
    const result: string = processJsCodeLazyImport('index.js', code, false, 'strict');
    expect(result === expectCode).to.be.true;
  });

  mocha.it('2-10: test processJsCodeLazyImport(autoLazyImport is true and reExportCheckMode is strict): no re-export', function () {
    const code: string = 'import { y1 } from "./test";';
    const expectCode: string = 'import lazy { y1 } from "./test";\n';
    const result: string = processJsCodeLazyImport('index.js', code, true, 'strict');
    expect(result === expectCode).to.be.true;
  });

  mocha.it('3-1: test transformLazyImport: the symbol exist after conversion', function () {
    const files: Record<string, string> = {
      'main.ts': `
        import { foo } from './lib';
        console.log(foo);
      `,
      'lib.ts': `
        export const foo = 42;
      `
    };

    const fileNames = Object.keys(files);
    const metaInfo: Object = {
      pkgName: 'test',
    };

    const compilerHost = ts.createCompilerHost({}, true);
    const getFileKey = (filePath: string) => path.basename(filePath);

    compilerHost.getSourceFile = (filePath, languageVersion) => {
      const key = getFileKey(filePath);
      const sourceText = files[key];
      return sourceText !== undefined
        ? ts.createSourceFile(filePath, sourceText, languageVersion, true)
        : undefined;
    };

    compilerHost.readFile = (filePath) => {
      const key = getFileKey(filePath);
      return files[key];
    };

    compilerHost.fileExists = (filePath) => {
      const key = getFileKey(filePath);
      return key in files;
    };

    compilerHost.getCanonicalFileName = fileName =>
      ts.sys.useCaseSensitiveFileNames ? fileName : fileName.toLowerCase();

    const program = ts.createProgram(['main.ts'], {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext
    }, compilerHost);

    const checker = program.getTypeChecker();

    const originalSource = program.getSourceFile('main.ts')!;
    const libSource = program.getSourceFile('lib.ts')!;

    const libFooSymbol = (() => {
      for (const stmt of libSource.statements) {
        if (ts.isVariableStatement(stmt)) {
          const decl = stmt.declarationList.declarations[0];
          if (ts.isIdentifier(decl.name) && decl.name.text === 'foo') {
            return checker.getSymbolAtLocation(decl.name)!;
          }
        }
      }
    })();
    const mockResolver = {
      isReferencedAliasDeclaration() {
        return true;
      }
    };

    const transformed = transformLazyImport(metaInfo, originalSource, {}, mockResolver);

    const importDecl = transformed.statements.find(ts.isImportDeclaration)!;
    const specifiers = (importDecl.importClause!.namedBindings as ts.NamedImports).elements;

    for (const spec of specifiers) {
      const transformedSymbol = checker.getSymbolAtLocation(spec.name);
      expect(transformedSymbol).to.exist;
    }
  });

  mocha.it('3-2: test type-only bindings do not generate empty lazy import', function () {
    const sourceFile: ts.SourceFile = ts.createSourceFile(
      'type_only.ts',
      'import { type TypeA, type TypeB } from "./mod";',
      ts.ScriptTarget.ESNext,
      true,
      ts.ScriptKind.TS
    );
    const mockResolver = {
      isReferencedAliasDeclaration() {
        return false;
      }
    };

    const transformed: ts.SourceFile = transformLazyImport({}, sourceFile, {}, mockResolver);
    const result: string = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(transformed);

    expect(result).to.equal('import { type TypeA, type TypeB } from "./mod";\n');
    expect(result).not.to.include('import lazy {}');
  });

  mocha.it('3-3: test type and value bindings are split into separate imports', function () {
    const sourceFile: ts.SourceFile = ts.createSourceFile(
      'mixed.ts',
      'import { type TypeA, valueA, origin as local } from "./mod";',
      ts.ScriptTarget.ESNext,
      true,
      ts.ScriptKind.TS
    );
    const mockResolver = {
      isReferencedAliasDeclaration(element: ts.ImportSpecifier) {
        return element.name.text !== 'TypeA';
      }
    };

    const transformed: ts.SourceFile = transformLazyImport({}, sourceFile, {}, mockResolver);
    const result: string = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(transformed);

    expect(result).to.equal(
      'import lazy { valueA, origin as local } from "./mod";\n' +
      'import { type TypeA } from "./mod";\n'
    );
  });

  mocha.it('3-4: test default import with type-only named bindings', function () {
    const sourceFile: ts.SourceFile = ts.createSourceFile(
      'default_with_type.ts',
      'import DefaultValue, { type TypeA } from "./mod";',
      ts.ScriptTarget.ESNext,
      true,
      ts.ScriptKind.TS
    );
    const mockResolver = {
      isReferencedAliasDeclaration() {
        return false;
      }
    };

    const transformed: ts.SourceFile = transformLazyImport({}, sourceFile, {}, mockResolver);
    const result: string = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(transformed);

    expect(result).to.equal(
      'import lazy DefaultValue from "./mod";\n' +
      'import { type TypeA } from "./mod";\n'
    );
    expect(result).not.to.include(', {}');
  });

  mocha.it('3-5: test type-only alias is preserved', function () {
    const sourceFile: ts.SourceFile = ts.createSourceFile(
      'type_alias.ts',
      'import { type OriginType as LocalType } from "./mod";',
      ts.ScriptTarget.ESNext,
      true,
      ts.ScriptKind.TS
    );
    const mockResolver = {
      isReferencedAliasDeclaration() {
        return false;
      }
    };

    const transformed: ts.SourceFile = transformLazyImport({}, sourceFile, {}, mockResolver);
    const result: string = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(transformed);

    expect(result).to.equal('import { type OriginType as LocalType } from "./mod";\n');
  });

  mocha.it('4-1: test autoLazyImport supports exclude list and include list: include list', function () {
    projectConfig.processTs = true;
    const metaInfo: Object = {
      pkgName: 'entry',
    };
    ts.transpileModule(TRANSFORM_LAZY_IMPORT_CODE_INCLUDE_LIST, {
      compilerOptions: compilerOptions,
      fileName: 'entry_test.ets',
      transformers: {
        before: [
          ...processImports('entry_test.ets', metaInfo,
            { autoLazyImport: true, reExportCheckMode: reExportNoCheckMode, autoLazyFilter: { include: ['entry'] } })
        ]
      }
    });
    const sourceFile: ts.SourceFile = ModuleSourceFile.getSourceFiles().find(element => element.moduleId === 'entry_test.ets');
    const printer: ts.Printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });
    // @ts-ignore
    const writer: ts.EmitTextWriter = ts.createTextWriter(
      // @ts-ignore
      ts.getNewLineCharacter({ newLine: ts.NewLineKind.LineFeed, removeComments: false }));
    printer.writeFile(sourceFile.source, writer, undefined);
    expect(writer.getText() === TRANSFORM_LAZY_IMPORT_CODE_INCLUDE_LIST_EXPECT).to.be.true;
    projectConfig.processTs = false;
  });

  mocha.it('4-2: test autoLazyImport supports exclude list and include list: exclude list', function () {
    projectConfig.processTs = true;
    const metaInfo: Object = {
      pkgName: 'lib',
    };
    ts.transpileModule(TRANSFORM_LAZY_IMPORT_CODE_EXCLUDE_LIST, {
      compilerOptions: compilerOptions,
      fileName: 'lib_test.ets',
      transformers: {
        before: [
          ...processImports('lib_test.ets', metaInfo,
            { autoLazyImport: true, reExportCheckMode: reExportNoCheckMode, autoLazyFilter: { exclude: ['lib'] } })
        ]
      }
    });
    const sourceFile: ts.SourceFile = ModuleSourceFile.getSourceFiles().find(element => element.moduleId === 'lib_test.ets');
    const printer: ts.Printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });
    // @ts-ignore
    const writer: ts.EmitTextWriter = ts.createTextWriter(
      // @ts-ignore
      ts.getNewLineCharacter({ newLine: ts.NewLineKind.LineFeed, removeComments: false }));
    printer.writeFile(sourceFile.source, writer, undefined);
    expect(writer.getText() === TRANSFORM_LAZY_IMPORT_CODE_EXCLUDE_LIST_EXPECT).to.be.true;
    projectConfig.processTs = false;
  });

  const LAZY_PREPROCESS_FILES: Record<string, string> = {
    'main.ts': `
      import { foo, bar } from './lib';
      import { type typeOnly } from './lib';
      console.log(foo);
      let x: bar;
    `,
    'lib.ts': `
      export const foo = 42;
      export type bar = number;
      export type typeOnly = string;
    `
  };

  const LAZY_PREPROCESS_EXPECT: string =
    "import lazy { foo } from './lib';\n" +
    "import { type typeOnly } from './lib';\n" +
    'console.log(foo);\n' +
    'let x: bar;\n';

  function createLazyPreprocessProgram(): {
    program: ts.Program, sourceFile: ts.SourceFile, elements: ts.ImportSpecifier[]
  } {
    const compilerHost = ts.createCompilerHost({}, true);
    const getFileKey = (filePath: string) => path.basename(filePath);
    compilerHost.getSourceFile = (filePath, languageVersion) => {
      const key = getFileKey(filePath);
      const sourceText = LAZY_PREPROCESS_FILES[key];
      return sourceText !== undefined
        ? ts.createSourceFile(filePath, sourceText, languageVersion, true)
        : undefined;
    };
    compilerHost.readFile = (filePath) => {
      const key = getFileKey(filePath);
      return LAZY_PREPROCESS_FILES[key];
    };
    compilerHost.fileExists = (filePath) => {
      const key = getFileKey(filePath);
      return key in LAZY_PREPROCESS_FILES;
    };
    compilerHost.getCanonicalFileName = fileName =>
      ts.sys.useCaseSensitiveFileNames ? fileName : fileName.toLowerCase();
    const program = ts.createProgram(['main.ts'], {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext
    }, compilerHost);
    const sourceFile = program.getSourceFile('main.ts')!;
    const importDecl = sourceFile.statements.find(ts.isImportDeclaration)!;
    const elements = (importDecl.importClause!.namedBindings as ts.NamedImports).elements;
    return { program, sourceFile, elements };
  }

  mocha.it('5-1: lazy import preprocess answers match the live resolver', function () {
    const { program, sourceFile, elements } = createLazyPreprocessProgram();
    const checker = program.getTypeChecker();
    const liveResolver = checker.getEmitResolver(sourceFile, undefined);

    projectConfig.earlyReleaseChecker = false;
    expect(getCheckerlessLazyImportResolver()).to.be.undefined;

    projectConfig.earlyReleaseChecker = true;
    initCheckerlessImportPreprocess({ share: { projectConfig: { earlyReleaseChecker: true, autoLazyImport: true } } }, true);
    program.getSourceFiles().forEach(sourceFileInProgram => {
      preprocessSourceFileForCheckerlessImport(program, sourceFileInProgram);
    });
    const preprocessResolver = getCheckerlessLazyImportResolver();
    expect(preprocessResolver).to.exist;
    // foo is value-referenced, bar is only referenced as a type.
    expect(preprocessResolver.isReferencedAliasDeclaration(elements[0]))
      .to.equal(liveResolver.isReferencedAliasDeclaration(elements[0])).and.to.be.true;
    expect(preprocessResolver.isReferencedAliasDeclaration(elements[1]))
      .to.equal(liveResolver.isReferencedAliasDeclaration(elements[1])).and.to.be.false;
    // Nodes that are not part of the parse tree fall back to the patched resolver default (true).
    const syntheticElement = ts.factory.createImportSpecifier(false, undefined,
      ts.factory.createIdentifier('foo'));
    expect(preprocessResolver.isReferencedAliasDeclaration(syntheticElement)).to.be.true;

    projectConfig.earlyReleaseChecker = false;
    resetCheckerlessImportTransform();
  });

  mocha.it('5-2: transformLazyImport output is identical with the preprocess resolver', function () {
    const { program, sourceFile } = createLazyPreprocessProgram();
    const liveResolver = program.getTypeChecker().getEmitResolver(sourceFile, undefined);
    const liveTransformed: ts.SourceFile = transformLazyImport({}, sourceFile, {}, liveResolver);
    const liveOutput: string = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(liveTransformed);
    expect(liveOutput).to.equal(LAZY_PREPROCESS_EXPECT);

    initCheckerlessImportPreprocess({ share: { projectConfig: { earlyReleaseChecker: true, autoLazyImport: true } } }, true);
    program.getSourceFiles().forEach(sourceFileInProgram => {
      preprocessSourceFileForCheckerlessImport(program, sourceFileInProgram);
    });
    projectConfig.earlyReleaseChecker = true;
    const preprocessResolver = getCheckerlessLazyImportResolver();
    expect(preprocessResolver).to.exist;
    const preprocessTransformed: ts.SourceFile = transformLazyImport({}, sourceFile, {}, preprocessResolver);
    const preprocessOutput: string =
      ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(preprocessTransformed);
    expect(preprocessOutput).to.equal(liveOutput);

    projectConfig.earlyReleaseChecker = false;
    resetCheckerlessImportTransform();
  });

  mocha.it('5-3: startLazyImportPreprocess is skipped when autoLazyImport is off', function () {
    const { program } = createLazyPreprocessProgram();
    projectConfig.earlyReleaseChecker = true;
    initCheckerlessImportPreprocess({ share: { projectConfig: { earlyReleaseChecker: true, autoLazyImport: false } } }, true);
    program.getSourceFiles().forEach(sourceFileInProgram => {
      preprocessSourceFileForCheckerlessImport(program, sourceFileInProgram);
    });
    expect(getCheckerlessLazyImportResolver()).to.be.undefined;

    projectConfig.earlyReleaseChecker = false;
    resetCheckerlessImportTransform();
  });
});
