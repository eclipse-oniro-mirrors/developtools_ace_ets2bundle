/*
 * Copyright (c) 2025-2026 Huawei Device Co., Ltd.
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

import { expect } from 'chai';
import mocha from 'mocha';
import path from "path";
import * as ts from 'typescript';

import fs from 'fs';
import os from 'os';

import {
  FileManager,
  collectSDKInfo,
  addEntriesFromInteropConfig,
  isMixCompile,
  initConfigForInterop,
  destroyInterop,
  transformModuleNameToRelativePath,
  processAbilityPagesFullPath,
  getOverrideDeclPath,
  redirectToOverrideDeclFile
} from '../../../lib/fast_build/ark_compiler/interop/interop_manager';
import { ARKTS_1_1, ARKTS_1_2, ARKTS_HYBRID } from '../../../lib/fast_build/ark_compiler/interop/pre_define';
import { sdkConfigs, projectConfig as mainProjectConfig } from '../../../main';
import { toUnixPath } from '../../../lib/utils';
import RollUpPluginMock from '../mock/rollup_mock/rollup_plugin_mock';

export interface ArkTSEvolutionModule {
  language: string;
  packageName: string;
  moduleName: string;
  modulePath: string;
  declgenV1OutPath?: string;
  declgenV2OutPath?: string;
  declFilesPath?: string;
  dynamicFiles: string[];
  staticFiles: string[];
  cachePath: string;
  byteCodeHarInfo?: Object;
}

mocha.describe('test interop_manager file api', function () {
  mocha.before(function () {
    process.env.externalApiPaths = '/hms/ets';
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    const dynamicSDKPath: Set<string> = new Set([
      '/sdk/default/openharmony/ets/dynamic/api',
      '/sdk/default/openharmony/ets/dynamic/arkts',
      '/sdk/default/openharmony/ets/dynamic/kits',
      '/sdk/default/openharmony/ets/dynamic/build-tools/ets-loader/declarations',
      '/sdk/default/openharmony/ets/dynamic/build-tools/ets-loader/component',
      '/sdk/default/openharmony/ets/dynamic/build-tools/components'
    ]);
    const staticSDKDeclPath: Set<string> = new Set([
      '/sdk/default/openharmony/ets/static-interop/declarations/kit',
      '/sdk/default/openharmony/ets/static-interop/declarations/api',
      '/sdk/default/openharmony/ets/static-interop/declarations/arkts'
    ]);
    const staticSDKGlueCodePath: Set<string> = new Set([
      '/sdk/default/openharmony/ets/static-interop/bridge/kit',
      '/sdk/default/openharmony/ets/static-interop/bridge/api',
      '/sdk/default/openharmony/ets/static-interop/bridge/arkts'
    ]);
    dependentModuleMap.set('application', {
      language: ARKTS_1_1,
      packageName: 'application',
      moduleName: 'application',
      modulePath: '/MyApplication16/application',
      declgenV1OutPath: '/MyApplication16/application/build/default/intermediates/declgen/default/declgenV1',
      declgenV2OutPath: '/MyApplication16/application/build/default/intermediates/declgen/default/declgenV2',
      declFilesPath: '/MyApplication16/application/build/default/intermediates/declgen/default/decl-fileInfo.json',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/MyApplication16/application/build/cache',
      byteCodeHarInfo: {}
    });

    dependentModuleMap.set('harv2', {
      language: ARKTS_1_2,
      packageName: 'harv2',
      moduleName: 'harv2',
      modulePath: '/MyApplication16/harv2',
      declgenV1OutPath: '/MyApplication16/harv2/build/default/intermediates/declgen/default/declgenV1',
      declgenV2OutPath: '/MyApplication16/harv2/build/default/intermediates/declgen/default/declgenV2',
      declFilesPath: '/MyApplication16/harv2/build/default/intermediates/declgen/default/decl-fileInfo.json',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/MyApplication16/harv2/build/cache',
      byteCodeHarInfo: {}
    });

    dependentModuleMap.set('dynamic1', {
      language: ARKTS_1_1,
      packageName: 'dynamic1',
      moduleName: 'dynamic1',
      modulePath: '/MyApplication16/dynamic1',
      declgenV1OutPath: '/MyApplication16/dynamic1/build/default/intermediates/declgen/default/declgenV1',
      declgenV2OutPath: '/MyApplication16/dynamic1/build/default/intermediates/declgen/default/declgenV2',
      declFilesPath: '/MyApplication16/dynamic1/build/default/intermediates/declgen/default/decl-fileInfo.json',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/MyApplication16/dynamic1/build/cache',
      byteCodeHarInfo: {}
    });

    dependentModuleMap.set('hybrid', {
      language: ARKTS_HYBRID,
      packageName: 'hybrid',
      moduleName: 'hybrid',
      modulePath: '/MyApplication16/hybrid',
      declgenV1OutPath: '/MyApplication16/hybrid/build/default/intermediates/declgen/default/declgenV1',
      declgenV2OutPath: '/MyApplication16/hybrid/build/default/intermediates/declgen/default/declgenV2',
      declFilesPath: '/MyApplication16/hybrid/build/default/intermediates/declgen/default/decl-fileInfo.json',
      dynamicFiles: ['/MyApplication16/hybrid/fileV1.ets'],
      staticFiles: ['/MyApplication16/hybrid/fileV2.ets'],
      cachePath: '/MyApplication16/hybrid/build/cache',
      byteCodeHarInfo: {}
    });

    dependentModuleMap.set('remoteHar', {
      language: ARKTS_1_2,
      packageName: 'remoteHar',
      moduleName: 'remoteHar',
      modulePath: '/MyApplication16/oh_modules/.ohpm/har2@asdf==/oh_modules/remoteHar',
      declgenV1OutPath: '/MyApplication16/build/declgen/remoteHar/declgenV1',
      declgenV2OutPath: '/MyApplication16/build/declgen/remoteHar/declgenV2',
      declFilesPath: undefined,
      dynamicFiles: [],
      staticFiles: ['/MyApplication16/oh_modules/.ohpm/har2@asdf==/oh_modules/remoteHar/Index.d.ets'],
      cachePath: '/MyApplication16/build/declgen/remoteHar/cache',
      byteCodeHarInfo: {}
    });

    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      dynamicSDKPath,
      staticSDKDeclPath,
      staticSDKGlueCodePath,
      '/MyApplication16'
    );
  });

  mocha.after(() => {
    process.env.externalApiPaths = undefined;
    FileManager.cleanFileManagerObject();
  });

  mocha.it('1-1: test SDK path', function() {
    const filePath = '/sdk/default/openharmony/ets/dynamic/api/TestAPI.ets';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_1);
    expect(result?.pkgName).to.equal('SDK');
  });

  mocha.it('1-2: test ets-loader/declarations path', function() {
    const filePath = '/sdk/default/openharmony/ets/dynamic/build-tools/ets-loader/declarations/TestAPI.ets';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_1);
    expect(result?.pkgName).to.equal('SDK');
  });
  
  mocha.it('1-3: test ets-loader/component path', function() {
    const filePath = '/sdk/default/openharmony/ets/dynamic/build-tools/ets-loader/component/TestAPI.d.ts';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_1);
    expect(result?.pkgName).to.equal('SDK');
  });
  
  mocha.it('1-4: test SDK glue code path', function() {
    const filePath = '/sdk/default/openharmony/ets/static-interop/bridge/arkts/TestAPI.d.ts';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_2);
    expect(result?.pkgName).to.equal('SDK');
  });

  mocha.it('1-5: test SDK interop decl path', function() {
    const filePath = '/sdk/default/openharmony/ets/static-interop/declarations/kit/TestAPI.d.ts';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_2);
    expect(result?.pkgName).to.equal('SDK');
  });

  mocha.it('1-6: test source code from 1.1 module', function() {
    const filePath = '/MyApplication16/application/sourceCode.ets';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_1);
    expect(result?.pkgName).to.equal('application');
  });

  mocha.it('1-7: test glue code file from 1.2 module', function() {
    const filePath = '/MyApplication16/harv2/src/main/ets/sourceCode.ets';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_2);
    expect(result?.pkgName).to.equal('harv2');
  });

  mocha.it('1-8: test decl file from 1.2 module', function() {
    const filePath = '/MyApplication16/harv2/build/default/intermediates/declgen/default/declgenV1/sourceCode.ets';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_2);
    expect(result?.pkgName).to.equal('harv2');
  });

  mocha.it('1-9: test source code file from hybrid module', function() {
    const filePath = '/MyApplication16/hybrid/fileV1.ets';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_1);
    expect(result?.pkgName).to.equal('hybrid');
  });

  mocha.it('1-10: test source code file from hybrid module', function() {
    const filePath = '/MyApplication16/hybrid/build/default/intermediates/declgen/default/declgenV1/file1.d.ets';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_2);
    expect(result?.pkgName).to.equal('hybrid');
  });

  mocha.it('1-11: test remote har declaration file from remoteHar module', function() {
    const filePath = '/MyApplication16/build/declgen/remoteHar/declgenV1/remoteHar/Index.d.ets';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_2);
    expect(result?.pkgName).to.equal('remoteHar');
  });

  mocha.it('2-1: test matchModulePath api with 1.1 module', function() {
    const filePath = '/MyApplication16/dynamic1/sourceCode.ets';
    const moduleInfo = FileManager.matchModulePath(filePath);
    expect(moduleInfo?.languageVersion).to.equal(ARKTS_1_1);
    expect(moduleInfo?.pkgName).to.equal('dynamic1');
  })

  mocha.it('2-2: test matchModulePath api with 1.2 module', function() {
    const filePath = '/MyApplication16/harv2/sourceCode.ets';
    const moduleInfo = FileManager.matchModulePath(filePath);
    expect(moduleInfo?.languageVersion).to.equal(ARKTS_1_2);
    expect(moduleInfo?.pkgName).to.equal('harv2');
  })

  mocha.it('2-3: test matchModulePath api with isHybrid module', function() {
    const dymanicFilePath = '/MyApplication16/hybrid/fileV1.ets';
    const staticFilePath = '/MyApplication16/hybrid/fileV2.ets';

    const moduleInfoV1 = FileManager.matchModulePath(dymanicFilePath);
    expect(moduleInfoV1?.languageVersion).to.equal(ARKTS_1_1);
    expect(moduleInfoV1?.pkgName).to.equal('hybrid');

    const moduleInfoV2 = FileManager.matchModulePath(staticFilePath);
    expect(moduleInfoV2?.languageVersion).to.equal(ARKTS_1_2);
    expect(moduleInfoV2?.pkgName).to.equal('hybrid');
  })

  mocha.it('2-4: test matchModulePath api with remote har module', function() {
    const filePath = '/MyApplication16/build/declgen/remoteHar/declgenV1/remoteHar/Index.d.ets';
    const moduleInfo = FileManager.matchModulePath(filePath);
    expect(moduleInfo?.pkgName).to.equal('remoteHar');
    expect(moduleInfo?.languageVersion).to.equal(ARKTS_1_2);
  });

  mocha.it('2-4-1: test matchModulePathByDeclgenPath api with remote har module', function() {
    const filePath = '/MyApplication16/build/declgen/remoteHar/declgenV1/remoteHar/Index.d.ets';
    const moduleInfo = FileManager.matchModulePathByDeclgenPath(filePath);
    expect(moduleInfo?.language).to.equal(ARKTS_1_2);
    expect(moduleInfo?.packageName).to.equal('remoteHar');
  });

  mocha.it('3-1: test init SDK', function () {
    const share = {
      projectConfig: {
        etsLoaderPath: '/mock/ets-loader',
      }
    };

    const result = collectSDKInfo(share);
    const expectedDynamicSDKPath = new Set([
      '/mock/ets-loader/declarations',
      '/mock/ets-loader/components',
      '/component',
      '/mock/ets-loader'
    ]);
    sdkConfigs.forEach(({ apiPath }) => {
      apiPath.forEach(path => {
        expectedDynamicSDKPath.add(toUnixPath(path));
      });
    });
    const expectedStaticInteropDecl = new Set([
      '/static/build-tools/interop/declaration/kits',
      '/static/build-tools/interop/declaration/api',
      '/static/build-tools/interop/declaration/arkts'
    ]);

    const expectedStaticGlueCode = new Set([
      '/static/build-tools/interop/bridge/kits',
      '/static/build-tools/interop/bridge/api',
      '/static/build-tools/interop/bridge/arkts'
    ]);

    if (process.env.externalApiPaths) {
      expectedStaticGlueCode.add('/hms/static/build-tools/interop/bridge/api');
      expectedStaticInteropDecl.add('/hms/static/build-tools/interop/declaration/api');
    }

    expect([...result.dynamicSDKPath]).to.have.deep.members([...expectedDynamicSDKPath]);
    expect([...result.staticSDKInteropDecl]).to.have.deep.members([...expectedStaticInteropDecl]);
    expect([...result.staticSDKGlueCodePath]).to.have.deep.members([...expectedStaticGlueCode]);
  });
});

mocha.describe('test mixCompile', function () {
  mocha.it('1-1 test mixCompile is false', function () {
    expect(isMixCompile()).to.be.false;
  })

  mocha.it('1-2 test mixCompile is true', function () {
    this.rollup = new RollUpPluginMock();
    this.rollup.build();
    this.rollup.share.projectConfig.mixCompile = true;
    initConfigForInterop(this.rollup.share);
    expect(isMixCompile()).to.be.true;
  })

  mocha.it('1-3 test mixCompile is false when destroy interop', function () {
    this.rollup = new RollUpPluginMock();
    this.rollup.build();
    this.rollup.share.projectConfig.mixCompile = true;
    initConfigForInterop(this.rollup.share);
    destroyInterop()
    expect(isMixCompile()).to.be.false;
  })
})

mocha.describe('test transformModuleNameToRelativePath api', function () {
  mocha.before(function () {
    this.rollup = new RollUpPluginMock();
    this.rollup.build();
    this.rollup.share.projectConfig.mixCompile = true;
    initConfigForInterop(this.rollup.share);
  });

  mocha.it('1-1 test transformModuleNameToRelativePath when compile common module', function () {
    this.rollup.share.projectConfig.isOhosTest = false;

    const moduleName = '/a/b/c/src/main/ets/module/file.ets';
    const result = transformModuleNameToRelativePath(moduleName);

    expect(result).to.equal('./ets/module/file.ets');
  });

  mocha.it('1-2 test transformModuleNameToRelativePath when compile ohostest', function () {
    this.rollup.share.projectConfig.isOhosTest = true;
    initConfigForInterop(this.rollup.share);
    const moduleName = '/a/b/c/src/ohosTest/ets/module/testfile.ets';
    const result = transformModuleNameToRelativePath(moduleName);

    expect(result).to.equal('./ets/module/testfile.ets');
  });

  mocha.it('1-3 test transformModuleNameToRelativePath throws when sourceRoot not in path', function () {
    this.rollup.share.projectConfig.isOhosTest = false;

    const invalidModuleName = '/a/b/c/invalidroot/ets/module/file.ets';

    expect(() => transformModuleNameToRelativePath(invalidModuleName)).to.throw(Error);
  });

  mocha.after(() => {
    delete this.rollup;
  });
})

mocha.describe('test queryOriginApiName api', function () {
  mocha.before(function () {
    let baseUrl;
    this.rollup = new RollUpPluginMock();
    this.rollup.build();
    baseUrl = path.join(this.rollup.share.projectConfig.projectRootPath, './interop_sdk');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    const aliasConfig: Map<string, string> = new Map();
    aliasConfig.set('application', path.join(baseUrl, './configs/alias.json'));
    dependentModuleMap.set('application', {
      language: ARKTS_1_1,
      packageName: 'application',
      moduleName: 'application',
      modulePath: '/MyApplication16/application',
      declgenV1OutPath: '/MyApplication16/application/build/default/intermediates/declgen/default/declgenV1',
      declgenV2OutPath: '/MyApplication16/application/build/default/intermediates/declgen/default/declgenV2',
      declFilesPath: '/MyApplication16/application/build/default/intermediates/declgen/default/decl-fileInfo.json',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/MyApplication16/application/build/cache',
      byteCodeHarInfo: {}
    });
    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      aliasConfig,
      undefined,
      undefined,
      undefined);
    FileManager.setMixCompile(true);
  });

  mocha.after(() => {
    FileManager.cleanFileManagerObject();
  });

  mocha.it('1-1: should return alias config from alias.json', function () {
    const result = FileManager.getInstance().queryOriginApiName(
      'static.@ohos.util.HashSet', 
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    console.log(result);
    expect(result).to.not.be.undefined;
    expect(result?.originalAPIName).to.equal('@ohos.util.HashSet');
    expect(result?.isStatic).to.be.true;
  });

  mocha.it('1-2: should parse static@ prefix directly', function () {
    const result = FileManager.getInstance().queryOriginApiName(
      'static@ohos.util.HashSet', 
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    console.log(result);
    expect(result).to.not.be.undefined;
    expect(result?.originalAPIName).to.equal('@ohos.util.HashSet');
    expect(result?.isStatic).to.be.true;
  });

  mocha.it('1-3: should return undefined when mixCompile is false', function () {
    FileManager.setMixCompile(false);
    const result = FileManager.getInstance().queryOriginApiName(
      'static.@ohos.util.HashSet', 
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    expect(result).to.be.undefined;
  });

  mocha.it('1-4: should return undefined for non-existent alias', function () {
    const result = FileManager.getInstance().queryOriginApiName(
      'static.@ohos.nonexistent', 
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    expect(result).to.be.undefined;
  });

  mocha.it('1-5: should return undefined when containing file is not in any module', function () {
    const result = FileManager.getInstance().queryOriginApiName(
      'static.@ohos.util.HashSet',
      '/unknown/path/file.ets'
    );
    expect(result).to.be.undefined;
  });
});

mocha.describe('test queryOriginApiName api - isInteropSDKEnabled disabled', function () {
  mocha.before(function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('application', {
      language: ARKTS_1_1,
      packageName: 'application',
      moduleName: 'application',
      modulePath: '/MyApplication16/application',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/MyApplication16/application/build/cache',
      byteCodeHarInfo: {}
    });
    FileManager.cleanFileManagerObject();
    // Provide non-existent static SDK paths so hasExistingPaths returns false,
    // making isInteropSDKEnabled=false.
    // initForTest passes checkFileExist=false so it won't early-return.
    const nonExistentStaticSDKDeclPath: Set<string> = new Set(['/nonexistent/static-decl']);
    const nonExistentStaticSDKGlueCodePath: Set<string> = new Set(['/nonexistent/static-glue']);
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      undefined,
      nonExistentStaticSDKDeclPath,
      nonExistentStaticSDKGlueCodePath,
      '/MyApplication16'
    );
    FileManager.setMixCompile(true);
  });

  mocha.after(() => {
    FileManager.cleanFileManagerObject();
  });

  mocha.it('2-1: should return undefined when isInteropSDKEnabled is false', function () {
    expect(FileManager.isInteropSDKEnabled).to.be.false;
    const result = FileManager.getInstance().queryOriginApiName(
      'static@ohos.util.HashSet',
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    expect(result).to.be.undefined;
  });
});

mocha.describe('test queryOriginApiName api - no alias for package', function () {
  mocha.before(function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('application', {
      language: ARKTS_1_1,
      packageName: 'application',
      moduleName: 'application',
      modulePath: '/MyApplication16/application',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/MyApplication16/application/build/cache',
      byteCodeHarInfo: {}
    });
    FileManager.cleanFileManagerObject();
    // Provide empty aliasConfig so the alias map is initialized but has no entries for 'application'
    const aliasConfig: Map<string, string> = new Map();
    FileManager.initForTest(
      dependentModuleMap,
      aliasConfig,
      undefined,
      undefined,
      undefined,
      '/MyApplication16'
    );
    FileManager.setMixCompile(true);
  });

  mocha.after(() => {
    FileManager.cleanFileManagerObject();
  });

  mocha.it('3-1: should return undefined when aliasConfig has no entry for the package', function () {
    const result = FileManager.getInstance().queryOriginApiName(
      'some.module.name',
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    expect(result).to.be.undefined;
  });
});

mocha.describe('test parseStaticAlias edge cases via queryOriginApiName', function () {
  let tempDir: string;

  mocha.before(function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('application', {
      language: ARKTS_1_1,
      packageName: 'application',
      moduleName: 'application',
      modulePath: '/MyApplication16/application',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/MyApplication16/application/build/cache',
      byteCodeHarInfo: {}
    });

    // Create real temp dirs so hasExistingPaths returns true -> isInteropSDKEnabled=true
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'parse-static-test-'));
    const declDir = path.join(tempDir, 'decl');
    const glueDir = path.join(tempDir, 'glue');
    fs.mkdirSync(declDir, { recursive: true });
    fs.mkdirSync(glueDir, { recursive: true });

    FileManager.cleanFileManagerObject();
    const dynamicSDKPath: Set<string> = new Set([path.join(tempDir, 'dynamic')]);
    fs.mkdirSync(path.join(tempDir, 'dynamic'), { recursive: true });
    const staticSDKDeclPath: Set<string> = new Set([declDir]);
    const staticSDKGlueCodePath: Set<string> = new Set([glueDir]);
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      dynamicSDKPath,
      staticSDKDeclPath,
      staticSDKGlueCodePath,
      '/MyApplication16'
    );
    FileManager.setMixCompile(true);
  });

  mocha.after(() => {
    FileManager.cleanFileManagerObject();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  mocha.it('4-1: should parse static@ with @ prefix correctly', function () {
    const result = FileManager.getInstance().queryOriginApiName(
      'static@ohos.util.HashSet',
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    expect(result).to.not.be.undefined;
    expect(result?.originalAPIName).to.equal('@ohos.util.HashSet');
    expect(result?.isStatic).to.be.true;
  });

  mocha.it('4-2: should return alias with @ for static@ with only @ suffix', function () {
    const result = FileManager.getInstance().queryOriginApiName(
      'static@',
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    expect(result).to.not.be.undefined;
    expect(result?.originalAPIName).to.equal('@');
    expect(result?.isStatic).to.be.true;
  });

  mocha.it('4-3: should return alias for static@ with whitespace after @', function () {
    const result = FileManager.getInstance().queryOriginApiName(
      'static@   ',
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    expect(result).to.not.be.undefined;
    expect(result?.originalAPIName).to.equal('@   ');
    expect(result?.isStatic).to.be.true;
  });

  mocha.it('4-4: should parse static@ with slash path', function () {
    const result = FileManager.getInstance().queryOriginApiName(
      'static@ohos/util/HashSet',
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    expect(result).to.not.be.undefined;
    expect(result?.originalAPIName).to.equal('@ohos/util/HashSet');
    expect(result?.isStatic).to.be.true;
  });
});

mocha.describe('test getGlueCodePathByModuleRequest api', function () {
  let tempDir: string;

  mocha.before(function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('application', {
      language: ARKTS_1_1,
      packageName: 'application',
      moduleName: 'application',
      modulePath: '/MyApplication16/application',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/MyApplication16/application/build/cache',
      byteCodeHarInfo: {}
    });

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gluecode-test-'));
    const bridgeDir = path.join(tempDir, 'bridge');
    fs.mkdirSync(bridgeDir, { recursive: true });
    // Create a .ts glue code file
    fs.writeFileSync(path.join(bridgeDir, '@ohos.util.HashSet.ts'), '// glue code', 'utf-8');

    const staticSDKGlueCodePath: Set<string> = new Set([bridgeDir]);

    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      undefined,
      undefined,
      staticSDKGlueCodePath,
      '/MyApplication16'
    );
  });

  mocha.after(() => {
    FileManager.cleanFileManagerObject();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  mocha.it('5-1: should return path when glue code .ts file exists', function () {
    const result = FileManager.getInstance().getGlueCodePathByModuleRequest('@ohos.util.HashSet');
    expect(result).to.not.be.undefined;
    expect(result?.fullPath).to.include('@ohos.util.HashSet.ts');
    expect(result?.basePath).to.include('bridge');
  });

  mocha.it('5-2: should return undefined when no glue code file exists', function () {
    const result = FileManager.getInstance().getGlueCodePathByModuleRequest('@ohos.nonexistent.Module');
    expect(result).to.be.undefined;
  });
});

mocha.describe('test getGlueCodePathByModuleRequest with .ets extension', function () {
  let tempDir: string;

  mocha.before(function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('application', {
      language: ARKTS_1_1,
      packageName: 'application',
      moduleName: 'application',
      modulePath: '/MyApplication16/application',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/MyApplication16/application/build/cache',
      byteCodeHarInfo: {}
    });

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gluecode-ets-test-'));
    const bridgeDir = path.join(tempDir, 'bridge');
    fs.mkdirSync(bridgeDir, { recursive: true });
    // Create a .ets glue code file
    fs.writeFileSync(path.join(bridgeDir, '@ohos.util.List.ets'), '// glue code ets', 'utf-8');

    const staticSDKGlueCodePath: Set<string> = new Set([bridgeDir]);

    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      undefined,
      undefined,
      staticSDKGlueCodePath,
      '/MyApplication16'
    );
  });

  mocha.after(() => {
    FileManager.cleanFileManagerObject();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  mocha.it('6-1: should return path when glue code .ets file exists', function () {
    const result = FileManager.getInstance().getGlueCodePathByModuleRequest('@ohos.util.List');
    expect(result).to.not.be.undefined;
    expect(result?.fullPath).to.include('@ohos.util.List.ets');
    expect(result?.basePath).to.include('bridge');
  });
});

mocha.describe('test processAbilityPagesFullPath api', function () {
  let tempDir: string;

  mocha.before(function () {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ability-pages-test-'));
  });

  mocha.after(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
    destroyInterop();
  });

  mocha.it('8-1: should not modify set when mixCompile is false', function () {
    destroyInterop();
    const pages = new Set<string>(['/some/page.ets']);
    processAbilityPagesFullPath(pages);
    expect(pages.size).to.equal(1);
    expect(pages.has('/some/page.ets')).to.be.true;
  });

  mocha.it('8-2: should remove page with use static directive', function () {
    const rollup = new RollUpPluginMock();
    rollup.build();
    rollup.share.projectConfig.mixCompile = true;
    initConfigForInterop(rollup.share);

    const staticPagePath = path.join(tempDir, 'StaticPage.ets');
    fs.writeFileSync(staticPagePath, '"use static";\n// rest of code', 'utf-8');

    const pages = new Set<string>([staticPagePath]);
    processAbilityPagesFullPath(pages);
    expect(pages.size).to.equal(0);

    destroyInterop();
  });

  mocha.it('8-3: should keep page without use static directive', function () {
    const rollup = new RollUpPluginMock();
    rollup.build();
    rollup.share.projectConfig.mixCompile = true;
    initConfigForInterop(rollup.share);

    const normalPagePath = path.join(tempDir, 'NormalPageKeep.ets');
    fs.writeFileSync(normalPagePath, 'import something from "module";\n// normal code', 'utf-8');

    const pages = new Set<string>([normalPagePath]);
    processAbilityPagesFullPath(pages);
    expect(pages.size).to.equal(1);
    expect(pages.has(normalPagePath)).to.be.true;

    destroyInterop();
  });

  mocha.it('8-4: should skip page when file does not exist', function () {
    const rollup = new RollUpPluginMock();
    rollup.build();
    rollup.share.projectConfig.mixCompile = true;
    initConfigForInterop(rollup.share);

    const nonExistentPath = path.join(tempDir, 'NonExistentPage.ets');
    const pages = new Set<string>([nonExistentPath]);
    processAbilityPagesFullPath(pages);
    // File doesn't exist, so it stays in the set (can't read first line)
    expect(pages.size).to.equal(1);
    expect(pages.has(nonExistentPath)).to.be.true;

    destroyInterop();
  });

  mocha.it('8-5: should handle file without extension by appending .ets', function () {
    const rollup = new RollUpPluginMock();
    rollup.build();
    rollup.share.projectConfig.mixCompile = true;
    initConfigForInterop(rollup.share);

    const pagePathNoExt = path.join(tempDir, 'PageNoExt');
    fs.writeFileSync(pagePathNoExt + '.ets', '"use static";\n// static page', 'utf-8');

    const pages = new Set<string>([pagePathNoExt]);
    processAbilityPagesFullPath(pages);
    expect(pages.size).to.equal(0);

    destroyInterop();
  });

  mocha.it('8-6: should handle file without extension by appending .ts', function () {
    const rollup = new RollUpPluginMock();
    rollup.build();
    rollup.share.projectConfig.mixCompile = true;
    initConfigForInterop(rollup.share);

    const pagePathNoExt = path.join(tempDir, 'TsPageNoExt');
    fs.writeFileSync(pagePathNoExt + '.ts', '"use static";\n// static ts page', 'utf-8');

    const pages = new Set<string>([pagePathNoExt]);
    processAbilityPagesFullPath(pages);
    expect(pages.size).to.equal(0);

    destroyInterop();
  });
});

mocha.describe('test initSDK with checkFileExist=false', function () {
  mocha.it('9-1: should set paths even when files do not exist if checkFileExist is false', function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('test', {
      language: ARKTS_1_1,
      packageName: 'test',
      moduleName: 'test',
      modulePath: '/test',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/test/cache',
      byteCodeHarInfo: {}
    });
    // These paths don't exist on disk, but checkFileExist=false via initForTest
    const dynamicSDKPath = new Set(['/nonexistent/dynamic']);
    const staticSDKDeclPath = new Set(['/nonexistent/static-decl']);
    const staticSDKGlueCodePath = new Set(['/nonexistent/static-glue']);

    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      dynamicSDKPath,
      staticSDKDeclPath,
      staticSDKGlueCodePath,
      '/test'
    );

    expect(FileManager.dynamicLibPath.has('/nonexistent/dynamic')).to.be.true;
    expect(FileManager.staticSDKDeclPath.has('/nonexistent/static-decl')).to.be.true;
    expect(FileManager.staticSDKGlueCodePath.has('/nonexistent/static-glue')).to.be.true;
    // isInteropSDKEnabled should be false since paths don't exist
    expect(FileManager.isInteropSDKEnabled).to.be.false;

    FileManager.cleanFileManagerObject();
  });
});

mocha.describe('test FileManager init and clean lifecycle', function () {
  mocha.it('10-1: should only init once (singleton pattern)', function () {
    const dependentModuleMap1: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap1.set('first', {
      language: ARKTS_1_1,
      packageName: 'first',
      moduleName: 'first',
      modulePath: '/first',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/first/cache',
      byteCodeHarInfo: {}
    });
    const dependentModuleMap2: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap2.set('second', {
      language: ARKTS_1_2,
      packageName: 'second',
      moduleName: 'second',
      modulePath: '/second',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/second/cache',
      byteCodeHarInfo: {}
    });

    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap1,
      undefined,
      undefined,
      undefined,
      undefined,
      '/test'
    );

    // Second init should be ignored since instance is already set
    FileManager.initForTest(
      dependentModuleMap2,
      undefined,
      undefined,
      undefined,
      undefined,
      '/test'
    );

    // Should still have 'first' module
    expect(FileManager.arkTSModuleMap.has('first')).to.be.true;
    // Should NOT have 'second' module
    expect(FileManager.arkTSModuleMap.has('second')).to.be.false;

    FileManager.cleanFileManagerObject();
  });

  mocha.it('10-2: cleanFileManagerObject should reset all static members', function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('test', {
      language: ARKTS_1_1,
      packageName: 'test',
      moduleName: 'test',
      modulePath: '/test',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/test/cache',
      byteCodeHarInfo: {}
    });

    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      new Set(['/dynamic']),
      new Set(['/static-decl']),
      new Set(['/static-glue']),
      '/test'
    );
    FileManager.setMixCompile(true);

    expect(FileManager.arkTSModuleMap.size).to.be.greaterThan(0);
    expect(FileManager.mixCompile).to.be.true;

    FileManager.cleanFileManagerObject();

    expect(FileManager.arkTSModuleMap.size).to.equal(0);
    expect(FileManager.dynamicLibPath.size).to.equal(0);
    expect(FileManager.staticSDKDeclPath.size).to.equal(0);
    expect(FileManager.staticSDKGlueCodePath.size).to.equal(0);
    expect(FileManager.aliasConfig.size).to.equal(0);
    expect(FileManager.mixCompile).to.be.false;
  });
});

mocha.describe('test getLanguageVersionByFilePath edge cases', function () {
  mocha.before(function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('application', {
      language: ARKTS_1_1,
      packageName: 'application',
      moduleName: 'application',
      modulePath: '/MyApplication16/application',
      declgenV1OutPath: '/MyApplication16/application/build/default/intermediates/declgen/default/declgenV1',
      declgenV2OutPath: '/MyApplication16/application/build/default/intermediates/declgen/default/declgenV2',
      declFilesPath: '/MyApplication16/application/build/default/intermediates/declgen/default/decl-fileInfo.json',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/MyApplication16/application/build/cache',
      byteCodeHarInfo: {}
    });
    const dynamicSDKPath: Set<string> = new Set(['/sdk/dynamic/api']);
    const staticSDKDeclPath: Set<string> = new Set(['/sdk/static/decl']);
    const staticSDKGlueCodePath: Set<string> = new Set(['/sdk/static/bridge']);

    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      dynamicSDKPath,
      staticSDKDeclPath,
      staticSDKGlueCodePath,
      '/MyApplication16'
    );
  });

  mocha.after(() => {
    FileManager.cleanFileManagerObject();
  });

  mocha.it('11-1: should match dynamic SDK path', function () {
    const filePath = '/sdk/dynamic/api/some/API.ets';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_1);
    expect(result?.pkgName).to.equal('SDK');
  });

  mocha.it('11-2: should match static SDK declaration path', function () {
    const filePath = '/sdk/static/decl/some/API.d.ts';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_2);
    expect(result?.pkgName).to.equal('SDK');
  });

  mocha.it('11-3: should match static SDK glue code path', function () {
    const filePath = '/sdk/static/bridge/some/API.ts';
    const result = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
    expect(result?.languageVersion).to.equal(ARKTS_1_2);
    expect(result?.pkgName).to.equal('SDK');
  });

  mocha.it('11-4: should return undefined for file not in any module or SDK path when hybrid has no match', function () {
    // File in a hybrid module but not in dynamicFiles or staticFiles
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('hybridTest', {
      language: ARKTS_HYBRID,
      packageName: 'hybridTest',
      moduleName: 'hybridTest',
      modulePath: '/hybridTest',
      dynamicFiles: ['/hybridTest/knownDynamic.ets'],
      staticFiles: ['/hybridTest/knownStatic.ets'],
      cachePath: '/hybridTest/cache',
      byteCodeHarInfo: {}
    });
    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      undefined,
      undefined,
      undefined,
      '/test'
    );

    // File is under hybridTest modulePath but not in dynamicFiles or staticFiles
    // matchModulePathByPrefix matches but isHybrid=true, and file not in dynamic/static lists
    const result = FileManager.matchModulePath('/hybridTest/unknown.ets');
    expect(result).to.be.undefined;

    FileManager.cleanFileManagerObject();
  });
});

mocha.describe('test addEntriesFromInteropConfig api', function () {
  let tempDir: string;
  let originalEntryObj: Object;

  mocha.beforeEach(function () {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'interop-config-test-'));
    originalEntryObj = mainProjectConfig.entryObj;
    mainProjectConfig.entryObj = {};
    FileManager.cleanFileManagerObject();
  });

  mocha.afterEach(function () {
    mainProjectConfig.entryObj = originalEntryObj;
    FileManager.cleanFileManagerObject();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  mocha.it('9-1: should add dependency package dynamic files by package name', function () {
    const appRoot = path.join(tempDir, 'app');
    const staRoot = path.join(tempDir, 'staticModule');
    const dynRoot = path.join(tempDir, 'dynamicModule');
    const excludedRoot = path.join(tempDir, 'excludedModule');
    fs.mkdirSync(appRoot, { recursive: true });
    fs.mkdirSync(staRoot, { recursive: true });
    fs.mkdirSync(dynRoot, { recursive: true });
    fs.mkdirSync(excludedRoot, { recursive: true });

    const dynEntry = path.join(dynRoot, 'src/main/ets/ArrayBar.ets');
    const dynNestedEntry = path.join(dynRoot, 'src/main/ets/nested/Other.ets');
    const excludedEntry = path.join(excludedRoot, 'src/main/ets/Excluded.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('appPkg', {
      language: ARKTS_1_1,
      packageName: 'appPkg',
      moduleName: 'appModule',
      modulePath: appRoot,
      interopConfigPath: path.join(appRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(appRoot, 'build/cache'),
      byteCodeHarInfo: {}
    });
    dependentModuleMap.set('sta', {
      language: ARKTS_1_2,
      packageName: 'sta',
      moduleName: 'staticModule',
      modulePath: staRoot,
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(staRoot, 'build/cache'),
      byteCodeHarInfo: {}
    });
    dependentModuleMap.set('dynpkg', {
      language: ARKTS_HYBRID,
      packageName: 'dynpkg',
      moduleName: 'dynamicModule',
      modulePath: dynRoot,
      dynamicFiles: [dynEntry, dynNestedEntry],
      staticFiles: [],
      cachePath: path.join(dynRoot, 'build/cache'),
      byteCodeHarInfo: {}
    });
    dependentModuleMap.set('excludedPkg', {
      language: ARKTS_HYBRID,
      packageName: 'excludedPkg',
      moduleName: 'excludedModule',
      modulePath: excludedRoot,
      dynamicFiles: [excludedEntry],
      staticFiles: [],
      cachePath: path.join(excludedRoot, 'build/cache'),
      byteCodeHarInfo: {}
    });

    fs.writeFileSync(path.join(appRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dynamic: ['src/main/ets/pages/local.ets'],
        dependency: {
          source: {
            sta: {
              static: [],
              dynamic: ['src/main/ets/staDyn.ets']
            },
            excludedPkg: {
              dynamic: ['src/main/ets/ExcludedSource.ets']
            }
          },
          package: ['dynpkg', 'excludedPkg']
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        pkgContextInfo: {
          appPkg: {},
          sta: {},
          dynpkg: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['appModule/pages/local']).to.equal(path.resolve(appRoot, 'src/main/ets/pages/local.ets'));
    expect(mainProjectConfig.entryObj['staticModule/staDyn']).to.equal(path.resolve(staRoot, 'src/main/ets/staDyn.ets'));
    expect(mainProjectConfig.entryObj['dynamicModule/ArrayBar']).to.equal(path.resolve(dynEntry));
    expect(mainProjectConfig.entryObj['dynamicModule/nested/Other']).to.equal(path.resolve(dynNestedEntry));
    expect(mainProjectConfig.entryObj['excludedModule/Excluded']).to.be.undefined;
    expect(mainProjectConfig.entryObj['excludedModule/ExcludedSource']).to.be.undefined;
  });

  mocha.it('9-2: should process entry shared module and skip shared dependencies', function () {
    const appRoot = path.join(tempDir, 'app');
    const sharedCurrentRoot = path.join(tempDir, 'sharedCurrent');
    const sourceRoot = path.join(tempDir, 'sourceModule');
    const packageRoot = path.join(tempDir, 'packageModule');
    fs.mkdirSync(appRoot, { recursive: true });
    fs.mkdirSync(sharedCurrentRoot, { recursive: true });
    fs.mkdirSync(sourceRoot, { recursive: true });
    fs.mkdirSync(packageRoot, { recursive: true });

    const currentPackageDynamicEntry = path.join(sharedCurrentRoot, 'src/main/ets/PackageSelf.ets');
    const packageDynamicEntry = path.join(packageRoot, 'src/main/ets/PackageDyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('appPkg', {
      language: ARKTS_1_1,
      packageName: 'appPkg',
      moduleName: 'appModule',
      modulePath: appRoot,
      interopConfigPath: path.join(appRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(appRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'entry'
    });
    dependentModuleMap.set('sharedCurrent', {
      language: ARKTS_1_1,
      packageName: 'sharedCurrent',
      moduleName: 'sharedCurrentModule',
      modulePath: sharedCurrentRoot,
      interopConfigPath: path.join(sharedCurrentRoot, 'interopConfig.json5'),
      dynamicFiles: [currentPackageDynamicEntry],
      staticFiles: [],
      cachePath: path.join(sharedCurrentRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });
    dependentModuleMap.set('sharedSource', {
      language: ARKTS_1_2,
      packageName: 'sharedSource',
      moduleName: 'sharedSourceModule',
      modulePath: sourceRoot,
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(sourceRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });
    dependentModuleMap.set('sharedPackage', {
      language: ARKTS_HYBRID,
      packageName: 'sharedPackage',
      moduleName: 'sharedPackageModule',
      modulePath: packageRoot,
      dynamicFiles: [packageDynamicEntry],
      staticFiles: [],
      cachePath: path.join(packageRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });

    fs.writeFileSync(path.join(appRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dynamic: ['src/main/ets/pages/local.ets'],
        dependency: {
          source: {
            sharedCurrent: {
              dynamic: ['src/main/ets/SourceSelf.ets']
            },
            sharedSource: {
              dynamic: ['src/main/ets/SourceDyn.ets']
            }
          },
          package: ['sharedCurrent', 'sharedPackage']
        }
      }
    }`, 'utf-8');
    fs.writeFileSync(path.join(sharedCurrentRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dynamic: ['src/main/ets/pages/sharedLocal.ets']
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'sharedCurrent',
        pkgContextInfo: {
          appPkg: {},
          sharedCurrent: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['appModule/pages/local']).to.equal(path.resolve(appRoot, 'src/main/ets/pages/local.ets'));
    expect(mainProjectConfig.entryObj['sharedCurrentModule/pages/sharedLocal']).to.equal(
      path.resolve(path.join(sharedCurrentRoot, 'src/main/ets/pages/sharedLocal.ets'))
    );
    expect(mainProjectConfig.entryObj['sharedCurrentModule/SourceSelf']).to.equal(
      path.resolve(path.join(sharedCurrentRoot, 'src/main/ets/SourceSelf.ets'))
    );
    expect(mainProjectConfig.entryObj['sharedCurrentModule/PackageSelf']).to.equal(path.resolve(currentPackageDynamicEntry));
    expect(mainProjectConfig.entryObj['sharedSourceModule/SourceDyn']).to.be.undefined;
    expect(mainProjectConfig.entryObj['sharedPackageModule/PackageDyn']).to.be.undefined;
  });

  mocha.it('9-3: should skip parsing interop config for packages that do not participate in compilation', function () {
    const appRoot = path.join(tempDir, 'app');
    const excludedRoot = path.join(tempDir, 'excludedModule');
    fs.mkdirSync(appRoot, { recursive: true });
    fs.mkdirSync(excludedRoot, { recursive: true });

    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('appPkg', {
      language: ARKTS_1_1,
      packageName: 'appPkg',
      moduleName: 'appModule',
      modulePath: appRoot,
      interopConfigPath: path.join(appRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(appRoot, 'build/cache'),
      byteCodeHarInfo: {}
    });
    dependentModuleMap.set('excludedPkg', {
      language: ARKTS_1_1,
      packageName: 'excludedPkg',
      moduleName: 'excludedModule',
      modulePath: excludedRoot,
      interopConfigPath: path.join(excludedRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(excludedRoot, 'build/cache'),
      byteCodeHarInfo: {}
    });

    fs.writeFileSync(path.join(appRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dynamic: ['src/main/ets/pages/direct.ets']
      }
    }`, 'utf-8');
    fs.writeFileSync(path.join(excludedRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dynamic: ['src/main/ets/pages/excluded.ets']
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        pkgContextInfo: {
          appPkg: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['appModule/pages/direct']).to.equal(
      path.resolve(appRoot, 'src/main/ets/pages/direct.ets')
    );
    expect(mainProjectConfig.entryObj['excludedModule/pages/excluded']).to.be.undefined;
  });

  mocha.it('9-4: should not compile har dependency dynamic entries when current module is har', function () {
    const harCurrentRoot = path.join(tempDir, 'harCurrent');
    const harDepRoot = path.join(tempDir, 'harDep');
    fs.mkdirSync(harCurrentRoot, { recursive: true });
    fs.mkdirSync(harDepRoot, { recursive: true });

    const harDepDynamicEntry = path.join(harDepRoot, 'src/main/ets/HarDepDyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('harCurrent', {
      language: ARKTS_HYBRID,
      packageName: 'harCurrent',
      moduleName: 'harCurrentModule',
      modulePath: harCurrentRoot,
      interopConfigPath: path.join(harCurrentRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(harCurrentRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'har'
    });
    dependentModuleMap.set('harDep', {
      language: ARKTS_HYBRID,
      packageName: 'harDep',
      moduleName: 'harDepModule',
      modulePath: harDepRoot,
      dynamicFiles: [harDepDynamicEntry],
      staticFiles: [],
      cachePath: path.join(harDepRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'har'
    });

    fs.writeFileSync(path.join(harCurrentRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          package: ['harDep']
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'harCurrent',
        pkgContextInfo: {
          harCurrent: {},
          harDep: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['harDepModule/HarDepDyn']).to.be.undefined;
  });

  mocha.it('9-5: should compile har dependency dynamic entries when current module is shared', function () {
    const sharedCurrentRoot = path.join(tempDir, 'sharedCurrent');
    const harDepRoot = path.join(tempDir, 'harDep');
    fs.mkdirSync(sharedCurrentRoot, { recursive: true });
    fs.mkdirSync(harDepRoot, { recursive: true });

    const harDepDynamicEntry = path.join(harDepRoot, 'src/main/ets/HarDepDyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('sharedCurrent', {
      language: ARKTS_HYBRID,
      packageName: 'sharedCurrent',
      moduleName: 'sharedCurrentModule',
      modulePath: sharedCurrentRoot,
      interopConfigPath: path.join(sharedCurrentRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(sharedCurrentRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });
    dependentModuleMap.set('harDep', {
      language: ARKTS_HYBRID,
      packageName: 'harDep',
      moduleName: 'harDepModule',
      modulePath: harDepRoot,
      dynamicFiles: [harDepDynamicEntry],
      staticFiles: [],
      cachePath: path.join(harDepRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'har'
    });

    fs.writeFileSync(path.join(sharedCurrentRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          package: ['harDep']
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'sharedCurrent',
        pkgContextInfo: {
          sharedCurrent: {},
          harDep: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['harDepModule/HarDepDyn']).to.equal(path.resolve(harDepDynamicEntry));
  });

  mocha.it('9-6: should not compile shared dependency dynamic entries when current module is shared', function () {
    const sharedCurrentRoot = path.join(tempDir, 'sharedCurrent');
    const sharedDepRoot = path.join(tempDir, 'sharedDep');
    fs.mkdirSync(sharedCurrentRoot, { recursive: true });
    fs.mkdirSync(sharedDepRoot, { recursive: true });

    const sharedDepDynamicEntry = path.join(sharedDepRoot, 'src/main/ets/SharedDepDyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('sharedCurrent', {
      language: ARKTS_HYBRID,
      packageName: 'sharedCurrent',
      moduleName: 'sharedCurrentModule',
      modulePath: sharedCurrentRoot,
      interopConfigPath: path.join(sharedCurrentRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(sharedCurrentRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });
    dependentModuleMap.set('sharedDep', {
      language: ARKTS_HYBRID,
      packageName: 'sharedDep',
      moduleName: 'sharedDepModule',
      modulePath: sharedDepRoot,
      dynamicFiles: [sharedDepDynamicEntry],
      staticFiles: [],
      cachePath: path.join(sharedDepRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });

    fs.writeFileSync(path.join(sharedCurrentRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          package: ['sharedDep']
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'sharedCurrent',
        pkgContextInfo: {
          sharedCurrent: {},
          sharedDep: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['sharedDepModule/SharedDepDyn']).to.be.undefined;
  });

  mocha.it('9-7: should not compile har dependency source dynamic entries when current module is har', function () {
    const harCurrentRoot = path.join(tempDir, 'harSourceCurrent');
    const harDepRoot = path.join(tempDir, 'harSourceDep');
    fs.mkdirSync(harCurrentRoot, { recursive: true });
    fs.mkdirSync(harDepRoot, { recursive: true });

    const harDepDynamicEntry = path.join(harDepRoot, 'src/main/ets/HarSourceDepDyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('harSourceCurrent', {
      language: ARKTS_HYBRID,
      packageName: 'harSourceCurrent',
      moduleName: 'harSourceCurrentModule',
      modulePath: harCurrentRoot,
      interopConfigPath: path.join(harCurrentRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(harCurrentRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'har'
    });
    dependentModuleMap.set('harSourceDep', {
      language: ARKTS_HYBRID,
      packageName: 'harSourceDep',
      moduleName: 'harSourceDepModule',
      modulePath: harDepRoot,
      dynamicFiles: [harDepDynamicEntry],
      staticFiles: [],
      cachePath: path.join(harDepRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'har'
    });

    fs.writeFileSync(path.join(harCurrentRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          source: {
            harSourceDep: {
              dynamic: ['src/main/ets/HarSourceDepDyn.ets']
            }
          }
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'harSourceCurrent',
        pkgContextInfo: {
          harSourceCurrent: {},
          harSourceDep: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['harSourceDepModule/HarSourceDepDyn']).to.be.undefined;
  });

  mocha.it('9-8: should compile har dependency source dynamic entries when current module is shared', function () {
    const sharedCurrentRoot = path.join(tempDir, 'sharedSourceCurrent');
    const harDepRoot = path.join(tempDir, 'harSourceDep');
    fs.mkdirSync(sharedCurrentRoot, { recursive: true });
    fs.mkdirSync(harDepRoot, { recursive: true });

    const harDepDynamicEntry = path.join(harDepRoot, 'src/main/ets/HarSourceDepDyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('sharedSourceCurrent', {
      language: ARKTS_HYBRID,
      packageName: 'sharedSourceCurrent',
      moduleName: 'sharedSourceCurrentModule',
      modulePath: sharedCurrentRoot,
      interopConfigPath: path.join(sharedCurrentRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(sharedCurrentRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });
    dependentModuleMap.set('harSourceDep', {
      language: ARKTS_HYBRID,
      packageName: 'harSourceDep',
      moduleName: 'harSourceDepModule',
      modulePath: harDepRoot,
      dynamicFiles: [harDepDynamicEntry],
      staticFiles: [],
      cachePath: path.join(harDepRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'har'
    });

    fs.writeFileSync(path.join(sharedCurrentRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          source: {
            harSourceDep: {
              dynamic: ['src/main/ets/HarSourceDepDyn.ets']
            }
          }
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'sharedSourceCurrent',
        pkgContextInfo: {
          sharedSourceCurrent: {},
          harSourceDep: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['harSourceDepModule/HarSourceDepDyn']).to.equal(path.resolve(harDepDynamicEntry));
  });

  mocha.it('9-9: should not compile shared dependency source dynamic entries when current module is shared', function () {
    const sharedCurrentRoot = path.join(tempDir, 'sharedSourceCurrent');
    const sharedDepRoot = path.join(tempDir, 'sharedSourceDep');
    fs.mkdirSync(sharedCurrentRoot, { recursive: true });
    fs.mkdirSync(sharedDepRoot, { recursive: true });

    const sharedDepDynamicEntry = path.join(sharedDepRoot, 'src/main/ets/SharedSourceDepDyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('sharedSourceCurrent', {
      language: ARKTS_HYBRID,
      packageName: 'sharedSourceCurrent',
      moduleName: 'sharedSourceCurrentModule',
      modulePath: sharedCurrentRoot,
      interopConfigPath: path.join(sharedCurrentRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(sharedCurrentRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });
    dependentModuleMap.set('sharedSourceDep', {
      language: ARKTS_HYBRID,
      packageName: 'sharedSourceDep',
      moduleName: 'sharedSourceDepModule',
      modulePath: sharedDepRoot,
      dynamicFiles: [sharedDepDynamicEntry],
      staticFiles: [],
      cachePath: path.join(sharedDepRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });

    fs.writeFileSync(path.join(sharedCurrentRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          source: {
            sharedSourceDep: {
              dynamic: ['src/main/ets/SharedSourceDepDyn.ets']
            }
          }
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'sharedSourceCurrent',
        pkgContextInfo: {
          sharedSourceCurrent: {},
          sharedSourceDep: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['sharedSourceDepModule/SharedSourceDepDyn']).to.be.undefined;
  });

  mocha.it('9-10-1: should not compile hsp dependency dynamic entries when current module is feature hap', function () {
    const featureHapRoot = path.join(tempDir, 'featureHap');
    const sharedDepRoot = path.join(tempDir, 'sharedHspDep');
    fs.mkdirSync(featureHapRoot, { recursive: true });
    fs.mkdirSync(sharedDepRoot, { recursive: true });

    const sharedDepDynamicEntry = path.join(sharedDepRoot, 'src/main/ets/SharedHspDepDyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('featureHap', {
      language: ARKTS_HYBRID,
      packageName: 'featureHap',
      moduleName: 'featureHapModule',
      modulePath: featureHapRoot,
      interopConfigPath: path.join(featureHapRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(featureHapRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'feature'
    });
    dependentModuleMap.set('sharedHspDep', {
      language: ARKTS_HYBRID,
      packageName: 'sharedHspDep',
      moduleName: 'sharedHspDepModule',
      modulePath: sharedDepRoot,
      dynamicFiles: [sharedDepDynamicEntry],
      staticFiles: [],
      cachePath: path.join(sharedDepRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });

    fs.writeFileSync(path.join(featureHapRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          package: ['sharedHspDep']
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'featureHap',
        pkgContextInfo: {
          featureHap: {},
          sharedHspDep: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['sharedHspDepModule/SharedHspDepDyn']).to.be.undefined;
  });

  mocha.it('9-10-2: should compile har dependency dynamic entries when current module is feature hap', function () {
    const featureHapRoot = path.join(tempDir, 'featureHapHar');
    const harDepRoot = path.join(tempDir, 'featureHapHarDep');
    fs.mkdirSync(featureHapRoot, { recursive: true });
    fs.mkdirSync(harDepRoot, { recursive: true });

    const harDepDynamicEntry = path.join(harDepRoot, 'src/main/ets/FeatureHapHarDepDyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('featureHapHar', {
      language: ARKTS_HYBRID,
      packageName: 'featureHapHar',
      moduleName: 'featureHapHarModule',
      modulePath: featureHapRoot,
      interopConfigPath: path.join(featureHapRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(featureHapRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'feature'
    });
    dependentModuleMap.set('featureHapHarDep', {
      language: ARKTS_HYBRID,
      packageName: 'featureHapHarDep',
      moduleName: 'featureHapHarDepModule',
      modulePath: harDepRoot,
      dynamicFiles: [harDepDynamicEntry],
      staticFiles: [],
      cachePath: path.join(harDepRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'har'
    });

    fs.writeFileSync(path.join(featureHapRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          package: ['featureHapHarDep']
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'featureHapHar',
        pkgContextInfo: {
          featureHapHar: {},
          featureHapHarDep: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['featureHapHarDepModule/FeatureHapHarDepDyn']).to.equal(path.resolve(harDepDynamicEntry));
  });

  mocha.it('9-10-3: should not compile hsp dependency source dynamic entries when current module is feature hap', function () {
    const featureHapRoot = path.join(tempDir, 'featureHapSource');
    const sharedDepRoot = path.join(tempDir, 'featureHapSharedSourceDep');
    fs.mkdirSync(featureHapRoot, { recursive: true });
    fs.mkdirSync(sharedDepRoot, { recursive: true });

    const sharedDepDynamicEntry = path.join(sharedDepRoot, 'src/main/ets/FeatureHapSharedSourceDepDyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('featureHapSource', {
      language: ARKTS_HYBRID,
      packageName: 'featureHapSource',
      moduleName: 'featureHapSourceModule',
      modulePath: featureHapRoot,
      interopConfigPath: path.join(featureHapRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(featureHapRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'feature'
    });
    dependentModuleMap.set('featureHapSharedSourceDep', {
      language: ARKTS_HYBRID,
      packageName: 'featureHapSharedSourceDep',
      moduleName: 'featureHapSharedSourceDepModule',
      modulePath: sharedDepRoot,
      dynamicFiles: [sharedDepDynamicEntry],
      staticFiles: [],
      cachePath: path.join(sharedDepRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });

    fs.writeFileSync(path.join(featureHapRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          source: {
            featureHapSharedSourceDep: {
              dynamic: ['src/main/ets/FeatureHapSharedSourceDepDyn.ets']
            }
          }
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'featureHapSource',
        pkgContextInfo: {
          featureHapSource: {},
          featureHapSharedSourceDep: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['featureHapSharedSourceDepModule/FeatureHapSharedSourceDepDyn']).to.be.undefined;
  });

  mocha.it('9-10-4: should compile har dependency of a har dependency when target is hap', function () {
    // entry -> har1 -> har2: both har1 and har2 participate in the entry compilation.
    const entryRoot = path.join(tempDir, 'chainEntry');
    const har1Root = path.join(tempDir, 'chainHar1');
    const har2Root = path.join(tempDir, 'chainHar2');
    fs.mkdirSync(entryRoot, { recursive: true });
    fs.mkdirSync(har1Root, { recursive: true });
    fs.mkdirSync(har2Root, { recursive: true });

    const har1DynamicEntry = path.join(har1Root, 'src/main/ets/ChainHar1Dyn.ets');
    const har2DynamicEntry = path.join(har2Root, 'src/main/ets/ChainHar2Dyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('chainEntry', {
      language: ARKTS_HYBRID,
      packageName: 'chainEntry',
      moduleName: 'chainEntryModule',
      modulePath: entryRoot,
      interopConfigPath: path.join(entryRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(entryRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'entry'
    });
    dependentModuleMap.set('chainHar1', {
      language: ARKTS_HYBRID,
      packageName: 'chainHar1',
      moduleName: 'chainHar1Module',
      modulePath: har1Root,
      interopConfigPath: path.join(har1Root, 'interopConfig.json5'),
      dynamicFiles: [har1DynamicEntry],
      staticFiles: [],
      cachePath: path.join(har1Root, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'har'
    });
    dependentModuleMap.set('chainHar2', {
      language: ARKTS_HYBRID,
      packageName: 'chainHar2',
      moduleName: 'chainHar2Module',
      modulePath: har2Root,
      dynamicFiles: [har2DynamicEntry],
      staticFiles: [],
      cachePath: path.join(har2Root, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'har'
    });

    fs.writeFileSync(path.join(entryRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          package: ['chainHar1']
        }
      }
    }`, 'utf-8');
    fs.writeFileSync(path.join(har1Root, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          package: ['chainHar2']
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'chainEntry',
        pkgContextInfo: {
          chainEntry: {},
          chainHar1: {},
          chainHar2: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['chainHar1Module/ChainHar1Dyn']).to.equal(path.resolve(har1DynamicEntry));
    expect(mainProjectConfig.entryObj['chainHar2Module/ChainHar2Dyn']).to.equal(path.resolve(har2DynamicEntry));
  });

  mocha.it('9-10-5: should not compile har dependency of an hsp when target is hap', function () {
    // entry -> hsp -> har: the har only participates in the hsp compilation,
    // never in the entry compilation.
    const entryRoot = path.join(tempDir, 'leakEntry');
    const hspRoot = path.join(tempDir, 'leakHsp');
    const harRoot = path.join(tempDir, 'leakHar');
    fs.mkdirSync(entryRoot, { recursive: true });
    fs.mkdirSync(hspRoot, { recursive: true });
    fs.mkdirSync(harRoot, { recursive: true });

    const harDynamicEntry = path.join(harRoot, 'src/main/ets/LeakHarDyn.ets');
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('leakEntry', {
      language: ARKTS_HYBRID,
      packageName: 'leakEntry',
      moduleName: 'leakEntryModule',
      modulePath: entryRoot,
      interopConfigPath: path.join(entryRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(entryRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'entry'
    });
    dependentModuleMap.set('leakHsp', {
      language: ARKTS_HYBRID,
      packageName: 'leakHsp',
      moduleName: 'leakHspModule',
      modulePath: hspRoot,
      interopConfigPath: path.join(hspRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(hspRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'shared'
    });
    dependentModuleMap.set('leakHar', {
      language: ARKTS_HYBRID,
      packageName: 'leakHar',
      moduleName: 'leakHarModule',
      modulePath: harRoot,
      dynamicFiles: [harDynamicEntry],
      staticFiles: [],
      cachePath: path.join(harRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'har'
    });

    fs.writeFileSync(path.join(entryRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          package: ['leakHsp']
        }
      }
    }`, 'utf-8');
    fs.writeFileSync(path.join(hspRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          package: ['leakHar']
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'leakEntry',
        pkgContextInfo: {
          leakEntry: {},
          leakHsp: {},
          leakHar: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    expect(mainProjectConfig.entryObj['leakHarModule/LeakHarDyn']).to.be.undefined;
  });

  mocha.it('9-10: should use dependency packageVersion when adding byteCodeHar declaration entries', function () {
    // Scenario: a byteCodeHar dependency declares a version. The declaration entry
    // must follow the dependency's real packageVersion instead of the legacy "1.0.0".
    // Expectation: cached declaration entries contain `${ohmUrl}2.3.4` and never `${ohmUrl}1.0.0`.
    const appRoot = path.join(tempDir, 'app');
    const depRoot = path.join(tempDir, 'byteCodeHarDep');
    fs.mkdirSync(appRoot, { recursive: true });
    fs.mkdirSync(depRoot, { recursive: true });

    const ohmUrl = '@bundle:com.example.byteCodeHarDep/Index&';
    const declFilesPath = path.join(depRoot, 'decl-fileInfo.json');
    fs.writeFileSync(declFilesPath, JSON.stringify({
      packageName: 'byteCodeHarDep',
      files: {
        'Index': {
          ohmUrl,
          declPath: path.join(depRoot, 'Index.d.ets')
        }
      }
    }), 'utf-8');

    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    // Current module: must be an entry (non-shared), non-byteCodeHar so that it is
    // not skipped and its dependency package is compiled.
    dependentModuleMap.set('appPkg', {
      language: ARKTS_1_1,
      packageName: 'appPkg',
      moduleName: 'appModule',
      modulePath: appRoot,
      interopConfigPath: path.join(appRoot, 'interopConfig.json5'),
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(appRoot, 'build/cache'),
      byteCodeHarInfo: {},
      moduleType: 'entry'
    });
    // Dependency module: byteCodeHar with a non-default packageVersion.
    dependentModuleMap.set('byteCodeHarDep', {
      language: ARKTS_1_2,
      packageName: 'byteCodeHarDep',
      moduleName: 'byteCodeHarDepModule',
      modulePath: depRoot,
      declFilesPath,
      dynamicFiles: [],
      staticFiles: [],
      cachePath: path.join(depRoot, 'build/cache'),
      byteCodeHar: true,
      byteCodeHarInfo: {},
      packageVersion: '2.3.4',
      moduleType: 'har'
    });

    fs.writeFileSync(path.join(appRoot, 'interopConfig.json5'), `{
      interopEntries: {
        dependency: {
          package: ['byteCodeHarDep']
        }
      }
    }`, 'utf-8');

    FileManager.initForTest(dependentModuleMap, undefined, undefined, undefined, undefined, tempDir);
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        dependentModuleMap,
        entryPackageName: 'appPkg',
        pkgContextInfo: {
          appPkg: {},
          byteCodeHarDep: {}
        }
      }
    });

    addEntriesFromInteropConfig();

    const declarationEntries = FileManager.getInstance().getByteCodeHarDeclarationEntries();
    expect(declarationEntries).to.include(`${ohmUrl}2.3.4`);
    expect(declarationEntries).to.not.include(`${ohmUrl}1.0.0`);
  });
});

mocha.describe('test matchModulePathByDeclgenPath edge cases', function () {
  mocha.it('12-1: should return undefined when interopConfig is not set', function () {
    FileManager.cleanFileManagerObject();
    // getInstance creates new instance without interopConfig
    const result = FileManager.matchModulePathByDeclgenPath('/some/path');
    expect(result).to.be.undefined;
    FileManager.cleanFileManagerObject();
  });

  mocha.it('12-2: should return undefined when path is not under declgen directory', function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('testpkg', {
      language: ARKTS_1_2,
      packageName: 'testpkg',
      moduleName: 'testpkg',
      modulePath: '/testpkg',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/testpkg/cache',
      byteCodeHarInfo: {}
    });
    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      undefined,
      undefined,
      undefined,
      '/project'
    );

    // Path is not under /project/build/declgen
    const result = FileManager.matchModulePathByDeclgenPath('/other/path/file.ets');
    expect(result).to.be.undefined;
    FileManager.cleanFileManagerObject();
  });

  mocha.it('12-3: should return undefined when harName does not match any module', function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('testpkg', {
      language: ARKTS_1_2,
      packageName: 'testpkg',
      moduleName: 'testpkg',
      modulePath: '/testpkg',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/testpkg/cache',
      byteCodeHarInfo: {}
    });
    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      undefined,
      undefined,
      undefined,
      '/project'
    );

    // Path under /project/build/declgen but with unknown package name
    const result = FileManager.matchModulePathByDeclgenPath('/project/build/declgen/unknownPkg/declgenV1/file.ets');
    expect(result).to.be.undefined;
    FileManager.cleanFileManagerObject();
  });

  mocha.it('12-4: should match declgen path under custom cache directory', function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('remoteHar', {
      language: ARKTS_1_2,
      packageName: 'remoteHar',
      moduleName: 'remoteHar',
      modulePath: '/MyApplication16/oh_modules/.ohpm/har2@asdf==/oh_modules/remoteHar',
      declgenV1OutPath: '/test/MyApplication16/application/build/declgen/remoteHar/declgenV1',
      declgenV2OutPath: '/test/MyApplication16/application/build/declgen/remoteHar/declgenV2',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/test/MyApplication16/application/build/declgen/remoteHar/cache',
      byteCodeHarInfo: {}
    });
    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      undefined,
      undefined,
      undefined,
      '/MyApplication16'
    );

    const filePath = '/test/MyApplication16/application/build/declgen/remoteHar/declgenV1/remoteHar/Index.d.ets';
    const moduleInfo = FileManager.matchModulePathByDeclgenPath(filePath);
    expect(moduleInfo?.language).to.equal(ARKTS_1_2);
    expect(moduleInfo?.packageName).to.equal('remoteHar');
    FileManager.cleanFileManagerObject();
  });

  mocha.it('12-5: should match fallback declgen path by custom buildDir', function () {
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('remoteHar', {
      language: ARKTS_1_2,
      packageName: 'remoteHar',
      moduleName: 'remoteHar',
      modulePath: '/MyApplication16/oh_modules/.ohpm/har2@asdf==/oh_modules/remoteHar',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/test/MyApplication16/application/build/declgen/remoteHar/cache',
      byteCodeHarInfo: {}
    });
    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      undefined,
      undefined,
      undefined,
      undefined,
      '/MyApplication16'
    );
    FileManager.getInstance().setInteropConfig({
      interopModuleInfo: new Map(),
      projectConfig: {
        projectTopDir: '/MyApplication16',
        buildDir: '/test/MyApplication16/application/build'
      }
    });

    const filePath = '/test/MyApplication16/application/build/declgen/remoteHar/declgenV1/remoteHar/Index.d.ets';
    const moduleInfo = FileManager.matchModulePathByDeclgenPath(filePath);
    expect(moduleInfo?.language).to.equal(ARKTS_1_2);
    expect(moduleInfo?.packageName).to.equal('remoteHar');

    const separateHvigorFilePath = '/test/MyApplication16/application/interop-declaration/remoteHar/Index.d.ets';
    const separateHvigorModuleInfo = FileManager.matchModulePathByDeclgenPath(separateHvigorFilePath);
    expect(separateHvigorModuleInfo?.language).to.equal(ARKTS_1_2);
    expect(separateHvigorModuleInfo?.packageName).to.equal('remoteHar');
    FileManager.cleanFileManagerObject();
  });
});

mocha.describe('test queryOriginApiName - non-static alias via aliasConfig', function () {
  let tempDir: string;

  mocha.before(function () {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alias-test-'));
    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('application', {
      language: ARKTS_1_1,
      packageName: 'application',
      moduleName: 'application',
      modulePath: '/MyApplication16/application',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/MyApplication16/application/build/cache',
      byteCodeHarInfo: {}
    });

    // Create alias config with a non-static entry
    const aliasJson = {
      'ohos.util.List': {
        originalAPIName: '@ohos.util.List',
        isStatic: false
      }
    };
    const aliasFilePath = path.join(tempDir, 'alias.json');
    fs.writeFileSync(aliasFilePath, JSON.stringify(aliasJson), 'utf-8');

    const aliasConfig: Map<string, string> = new Map();
    aliasConfig.set('application', aliasFilePath);

    // Create real temp dirs so hasExistingPaths returns true -> isInteropSDKEnabled=true
    const dynamicSDKPath: Set<string> = new Set([path.join(tempDir, 'dynamic')]);
    const staticSDKDeclPath: Set<string> = new Set([path.join(tempDir, 'static-decl')]);
    const staticSDKGlueCodePath: Set<string> = new Set([path.join(tempDir, 'static-glue')]);
    fs.mkdirSync(path.join(tempDir, 'dynamic'), { recursive: true });
    fs.mkdirSync(path.join(tempDir, 'static-decl'), { recursive: true });
    fs.mkdirSync(path.join(tempDir, 'static-glue'), { recursive: true });

    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      aliasConfig,
      dynamicSDKPath,
      staticSDKDeclPath,
      staticSDKGlueCodePath,
      '/MyApplication16'
    );
    FileManager.setMixCompile(true);
  });

  mocha.after(() => {
    FileManager.cleanFileManagerObject();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  mocha.it('13-1: should return non-static alias config from alias.json', function () {
    const result = FileManager.getInstance().queryOriginApiName(
      'ohos.util.List',
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    expect(result).to.not.be.undefined;
    expect(result?.originalAPIName).to.equal('@ohos.util.List');
    expect(result?.isStatic).to.be.false;
  });

  mocha.it('13-2: should return undefined for module not in alias map', function () {
    const result = FileManager.getInstance().queryOriginApiName(
      'ohos.util.NonExistent',
      '/MyApplication16/application/src/main/ets/test.ets'
    );
    expect(result).to.be.undefined;
  });
});

mocha.describe('test parseAliasJson with invalid config', function () {
  let tempDir: string;
  let originalConsoleError: typeof console.error;
  let errorOutput: string[];

  mocha.before(function () {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'invalid-alias-test-'));
    originalConsoleError = console.error;
    errorOutput = [];
    console.error = (...args: any[]) => {
      errorOutput.push(args.join(' '));
    };
  });

  mocha.after(() => {
    console.error = originalConsoleError;
    FileManager.cleanFileManagerObject();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  mocha.it('14-1: should log error for invalid alias config and still create map', function () {
    const aliasJson = {
      'invalid.alias': {
        // Missing originalAPIName and isStatic
        wrongField: 'value'
      },
      'valid.alias': {
        originalAPIName: '@ohos.Valid',
        isStatic: true
      }
    };
    const aliasFilePath = path.join(tempDir, 'invalid_alias.json');
    fs.writeFileSync(aliasFilePath, JSON.stringify(aliasJson), 'utf-8');

    const dependentModuleMap: Map<string, ArkTSEvolutionModule> = new Map();
    dependentModuleMap.set('testpkg', {
      language: ARKTS_1_1,
      packageName: 'testpkg',
      moduleName: 'testpkg',
      modulePath: '/testpkg',
      dynamicFiles: [],
      staticFiles: [],
      cachePath: '/testpkg/cache',
      byteCodeHarInfo: {}
    });

    const aliasConfig: Map<string, string> = new Map();
    aliasConfig.set('testpkg', aliasFilePath);

    FileManager.cleanFileManagerObject();
    FileManager.initForTest(
      dependentModuleMap,
      aliasConfig,
      undefined,
      undefined,
      undefined,
      '/test'
    );

    // Should have logged an error for the invalid config
    expect(errorOutput.length).to.be.greaterThan(0);

    // But the valid entry should still work
    FileManager.getInstance().queryOriginApiName(
      'valid.alias',
      '/testpkg/src/main/ets/test.ets'
    );
    FileManager.setMixCompile(true);
    const resultWithMix = FileManager.getInstance().queryOriginApiName(
      'valid.alias',
      '/testpkg/src/main/ets/test.ets'
    );
    expect(resultWithMix).to.not.be.undefined;
    expect(resultWithMix?.originalAPIName).to.equal('@ohos.Valid');
    expect(resultWithMix?.isStatic).to.be.true;
  });
});

mocha.describe('test glue code file info cache', function () {
  let tempDir: string;

  mocha.beforeEach(function () {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'glue-code-file-info-'));
    FileManager.cleanFileManagerObject();
  });

  mocha.afterEach(function () {
    FileManager.cleanFileManagerObject();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  mocha.it('15-1: should persist and restore glue code file infos', function () {
    const fileInfo = {
      recordName: '@bundle:com.example/entry/ets/sdk',
      baseUrl: '/sdk/bridge',
      abstractPath: '/sdk/bridge/sdk.ts'
    };
    FileManager.initGlueCodeFileInfos(tempDir);
    FileManager.setGlueCodeFileInfo('@ohos.sdk', fileInfo);
    FileManager.persistGlueCodeFileInfos();

    FileManager.cleanFileManagerObject();
    FileManager.initGlueCodeFileInfos(tempDir);

    expect(FileManager.getGlueCodeFileInfos().get('@ohos.sdk')).to.deep.equal(fileInfo);
  });

  mocha.it('15-2: should throw for an invalid glue code file info cache', function () {
    fs.writeFileSync(path.join(tempDir, 'gluesdk_filesinfo.json'), '{invalid json', 'utf-8');

    expect(() => FileManager.initGlueCodeFileInfos(tempDir)).to.throw(SyntaxError);
    expect(FileManager.getGlueCodeFileInfos()).to.be.empty;
  });

  mocha.it('15-3: should clear cached glue code file infos when cache path is empty', function () {
    FileManager.initGlueCodeFileInfos(tempDir);
    FileManager.setGlueCodeFileInfo('@ohos.sdk', {
      recordName: 'recordName',
      baseUrl: '/sdk/bridge',
      abstractPath: '/sdk/bridge/sdk.ts'
    });

    FileManager.initGlueCodeFileInfos('');
    FileManager.persistGlueCodeFileInfos();

    expect(FileManager.getGlueCodeFileInfos()).to.be.empty;
    expect(fs.existsSync(path.join(tempDir, 'gluesdk_filesinfo.json'))).to.be.false;
  });

  mocha.it('15-4: should throw when glue code file infos cannot be persisted', function () {
    const invalidCachePath = path.join(tempDir, 'cache-file');
    fs.writeFileSync(invalidCachePath, '', 'utf-8');
    FileManager.initGlueCodeFileInfos(invalidCachePath);

    expect(() => FileManager.persistGlueCodeFileInfos()).to.throw();
  });
});

mocha.describe('test getOverrideDeclPath api', function () {
  let tempDir: string;

  mocha.beforeEach(function () {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'override-decl-path-'));
  });

  mocha.afterEach(function () {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  mocha.it('16-1: should return the override path when the override declaration file exists', function () {
    const declDir = path.join(tempDir, 'decl');
    fs.mkdirSync(declDir, { recursive: true });
    const declPath = path.join(declDir, 'a.d.ets');
    fs.writeFileSync(declPath, 'export declare const a: number;\n', 'utf-8');
    const overrideDeclPath = path.join(declDir, 'a.override.d.ets');
    fs.writeFileSync(overrideDeclPath, 'export declare const a: number;\n', 'utf-8');

    expect(getOverrideDeclPath(declPath)).to.equal(overrideDeclPath);
  });

  mocha.it('16-2: should keep the original decl path when no override file exists', function () {
    const declDir = path.join(tempDir, 'decl');
    fs.mkdirSync(declDir, { recursive: true });
    const declPath = path.join(declDir, 'b.d.ets');
    fs.writeFileSync(declPath, 'export declare const b: number;\n', 'utf-8');

    expect(getOverrideDeclPath(declPath)).to.equal(declPath);
  });

  mocha.it('16-3: should only replace the trailing .d.ets extension', function () {
    // A directory name containing .d.ets must not confuse the suffix replacement.
    const declDir = path.join(tempDir, 'pkg.d.ets');
    fs.mkdirSync(declDir, { recursive: true });
    const declPath = path.join(declDir, 'c.d.ets');
    fs.writeFileSync(declPath, 'export declare const c: number;\n', 'utf-8');
    const overrideDeclPath = path.join(declDir, 'c.override.d.ets');
    fs.writeFileSync(overrideDeclPath, 'export declare const c: number;\n', 'utf-8');

    expect(getOverrideDeclPath(declPath)).to.equal(overrideDeclPath);
    // The candidate for a non-declaration path inside the same directory stays untouched.
    expect(getOverrideDeclPath(path.join(declDir, 'c.ets'))).to.equal(path.join(declDir, 'c.ets'));
  });

  mocha.it('16-4: should keep the original path when the candidate override file does not exist', function () {
    const declDir = path.join(tempDir, 'decl');
    fs.mkdirSync(declDir, { recursive: true });
    // A .d.ts file does not end with the expected generated declaration layout; the
    // computed candidate must not exist, so the original path is returned.
    const dtsPath = path.join(declDir, 'model.d.ts');
    fs.writeFileSync(dtsPath, 'export declare const model: number;\n', 'utf-8');

    expect(getOverrideDeclPath(dtsPath)).to.equal(dtsPath);
  });
});

mocha.describe('test redirectToOverrideDeclFile api', function () {
  let tempDir: string;
  let declDir: string;
  let declPath: string;
  let overrideDeclPath: string;

  mocha.beforeEach(function () {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'redirect-override-decl-'));
    declDir = path.join(tempDir, 'decl');
    fs.mkdirSync(declDir, { recursive: true });
    declPath = path.join(declDir, 'a.d.ets');
    fs.writeFileSync(declPath, 'export declare const a: number;\n', 'utf-8');
    overrideDeclPath = path.join(declDir, 'a.override.d.ets');
  });

  mocha.afterEach(function () {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function buildModuleItem(resolvedFileName: string): ts.ResolvedModuleFull {
    return {
      resolvedFileName,
      extension: ts.Extension.Dets,
      isExternalLibraryImport: false
    };
  }

  mocha.it('17-1: should return the module item unchanged when it is null or undefined', function () {
    expect(redirectToOverrideDeclFile(null)).to.be.null;
    expect(redirectToOverrideDeclFile(undefined)).to.be.undefined;
  });

  mocha.it('17-2: should return the module item unchanged when resolvedFileName is missing', function () {
    const moduleItemWithoutFileName = { extension: ts.Extension.Dets } as ts.ResolvedModuleFull;
    expect(redirectToOverrideDeclFile(moduleItemWithoutFileName)).to.equal(moduleItemWithoutFileName);
  });

  mocha.it('17-3: should not redirect a module whose file does not end with .d.ets', function () {
    const sourceModuleItem = buildModuleItem(path.join(declDir, 'a.ets'));
    expect(redirectToOverrideDeclFile(sourceModuleItem)).to.equal(sourceModuleItem);

    const dtsModuleItem = buildModuleItem(path.join(declDir, 'a.d.ts'));
    expect(redirectToOverrideDeclFile(dtsModuleItem)).to.equal(dtsModuleItem);
  });

  mocha.it('17-4: should keep the same module item object when no override file exists', function () {
    const moduleItem = buildModuleItem(declPath);
    const result = redirectToOverrideDeclFile(moduleItem);
    expect(result).to.equal(moduleItem);
    expect(result?.resolvedFileName).to.equal(declPath);
  });

  mocha.it('17-5: should redirect to the override file and preserve the other fields', function () {
    fs.writeFileSync(overrideDeclPath, 'export declare const a: number;\n', 'utf-8');
    const moduleItem: ts.ResolvedModuleFull = {
      resolvedFileName: declPath,
      extension: ts.Extension.Dets,
      isExternalLibraryImport: true
    };

    const result = redirectToOverrideDeclFile(moduleItem);

    expect(result).to.not.equal(moduleItem);
    expect(result?.resolvedFileName).to.equal(overrideDeclPath);
    expect(result?.extension).to.equal(ts.Extension.Dets);
    expect(result?.isExternalLibraryImport).to.be.true;
  });

  mocha.it('17-6: should not mutate the input module item when redirecting', function () {
    fs.writeFileSync(overrideDeclPath, 'export declare const a: number;\n', 'utf-8');
    const moduleItem = buildModuleItem(declPath);

    const result = redirectToOverrideDeclFile(moduleItem);

    expect(result?.resolvedFileName).to.equal(overrideDeclPath);
    expect(moduleItem.resolvedFileName).to.equal(declPath);
  });
});
