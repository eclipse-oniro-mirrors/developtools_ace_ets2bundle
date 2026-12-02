/**
 * Copyright (c) 2023-2026 Huawei Device Co., Ltd.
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

import RollUpPluginMock from '../mock/rollup_mock/rollup_plugin_mock';
import { ModuleHotfixMode } from '../../../lib/fast_build/ark_compiler/module/module_hotfix_mode';
import { RELEASE } from '../../../lib/fast_build/ark_compiler/common/ark_define';
import {
  ES2ABC_PATH,
  DEBUG_INFO,
  BUILD_INFO,
  BUILD_NPM,
  MODULES_ABC,
  ENABLE_RELEASE_COLUMN,
  ENABLE_CALLABLE_NAME,
  ENTRY_LIST,
  OUTPUT,
  FILE_THREADS,
  MERGE_ABC,
  TARGET_API_VERSION
} from '../mock/rollup_mock/path_config';
import { cpus } from '../utils/utils';

function checkCmdArgs(cmdArgs: Array<object>, compatibleSdkVersion: string) : void {
  const fileThreads: number = cpus();

  expect(cmdArgs[0].indexOf(BUILD_INFO) > 0).to.be.true;
  expect(cmdArgs[1] === ENTRY_LIST).to.be.true;
  expect(cmdArgs[2].indexOf(BUILD_NPM) > 0).to.be.true;
  expect(cmdArgs[3] === OUTPUT).to.be.true;
  expect(cmdArgs[4].indexOf(MODULES_ABC) > 0).to.be.true;
  expect(cmdArgs[5] === FILE_THREADS).to.be.true;
  expect(cmdArgs[6] === `\"${fileThreads}\"`).to.be.true;
  expect(cmdArgs[7].indexOf(compatibleSdkVersion) > 0).to.be.true;
  expect(cmdArgs[8] === ENABLE_RELEASE_COLUMN).to.be.true;
  expect(cmdArgs[9] === ENABLE_CALLABLE_NAME).to.be.true;
  expect(cmdArgs[10] === MERGE_ABC).to.be.true;
}

mocha.describe('test module_hotfix_mode file api', function () {
  mocha.beforeEach(function () {
    this.rollup = new RollUpPluginMock();
  });

  mocha.afterEach(() => {
    delete this.rollup;
  });

  mocha.it('1-1: test generateEs2AbcCmdForHotfix under hot fix debug', function () {
    this.rollup.build();
    const moduleMode = new ModuleHotfixMode(this.rollup);
    moduleMode.generateEs2AbcCmdForHotfix();
    const compatibleSdkVersion = `${TARGET_API_VERSION}${this.rollup.share.projectConfig.compatibleSdkVersion}`;
    expect(moduleMode.cmdArgs[0].indexOf(ES2ABC_PATH) > 0).to.be.true;
    moduleMode.cmdArgs.shift();
    expect(moduleMode.cmdArgs[0] === DEBUG_INFO).to.be.true;
    moduleMode.cmdArgs.shift();
    checkCmdArgs(moduleMode.cmdArgs,compatibleSdkVersion);
  });

  mocha.it('1-2: test generateEs2AbcCmdForHotfix under hot fix release', function () {
    this.rollup.build(RELEASE);
    const moduleMode = new ModuleHotfixMode(this.rollup);
    moduleMode.generateEs2AbcCmdForHotfix();
    const compatibleSdkVersion = `${TARGET_API_VERSION}${this.rollup.share.projectConfig.compatibleSdkVersion}`;
    expect(moduleMode.cmdArgs[0].indexOf(ES2ABC_PATH) > 0).to.be.true;
    moduleMode.cmdArgs.shift();
    expect(moduleMode.cmdArgs[0] === DEBUG_INFO).to.be.false;
    checkCmdArgs(moduleMode.cmdArgs,compatibleSdkVersion);
  });

  mocha.it('1-3: test generateEs2AbcCmdForHotfix enable column under hot fix release', function () {
    this.rollup.build(RELEASE);
    this.rollup.share.projectConfig.enableColumnNum = true;
    const moduleMode = new ModuleHotfixMode(this.rollup);
    moduleMode.generateEs2AbcCmdForHotfix();
    expect(moduleMode.cmdArgs.includes('--enable-release-column')).to.be.true;
  });

  mocha.it('1-4: test generateEs2AbcCmdForHotfix disable column under hot fix release', function () {
    this.rollup.build(RELEASE);
    this.rollup.share.projectConfig.enableColumnNum = false;
    const moduleMode = new ModuleHotfixMode(this.rollup);
    moduleMode.generateEs2AbcCmdForHotfix();
    expect(moduleMode.cmdArgs.includes('--enable-release-column')).to.be.false;
  });

  mocha.it('1-5: test generateEs2AbcCmdForHotfix enable callable name by default', function () {
    this.rollup.build(RELEASE);
    this.rollup.share.projectConfig.enableCallableName = true;
    const moduleMode = new ModuleHotfixMode(this.rollup);
    moduleMode.generateEs2AbcCmdForHotfix();
    expect(moduleMode.cmdArgs.includes('--enable-callable-name')).to.be.true;
  });

  mocha.it('1-6: test generateEs2AbcCmdForHotfix disable callable name', function () {
    this.rollup.build(RELEASE);
    this.rollup.share.projectConfig.enableCallableName = false;
    const moduleMode = new ModuleHotfixMode(this.rollup);
    moduleMode.generateEs2AbcCmdForHotfix();
    expect(moduleMode.cmdArgs.includes('--enable-callable-name')).to.be.false;
  });

  mocha.it('1-7: test generateEs2AbcCmdForHotfix with valid originCompatibleSdkVersion', function () {
    this.rollup.build();
    this.rollup.share.projectConfig.compatibleSdkVersion = 26;
    this.rollup.share.projectConfig.originCompatibleSdkVersion = '26.0.1';
    const moduleMode = new ModuleHotfixMode(this.rollup);
    moduleMode.generateEs2AbcCmdForHotfix();
    const targetApiVersion = `${TARGET_API_VERSION}26.0.1`;
    expect(moduleMode.cmdArgs[0].indexOf(ES2ABC_PATH) > 0).to.be.true;
    moduleMode.cmdArgs.shift();
    expect(moduleMode.cmdArgs[0] === DEBUG_INFO).to.be.true;
    moduleMode.cmdArgs.shift();
    checkCmdArgs(moduleMode.cmdArgs, targetApiVersion);
  });

  mocha.it('1-8: test generateEs2AbcCmdForHotfix with invalid originCompatibleSdkVersion falls back', function () {
    this.rollup.build();
    this.rollup.share.projectConfig.originCompatibleSdkVersion = 'invalid';
    const moduleMode = new ModuleHotfixMode(this.rollup);
    moduleMode.generateEs2AbcCmdForHotfix();
    const compatibleSdkVersion = `${TARGET_API_VERSION}${this.rollup.share.projectConfig.compatibleSdkVersion}`;
    expect(moduleMode.cmdArgs[0].indexOf(ES2ABC_PATH) > 0).to.be.true;
    moduleMode.cmdArgs.shift();
    expect(moduleMode.cmdArgs[0] === DEBUG_INFO).to.be.true;
    moduleMode.cmdArgs.shift();
    checkCmdArgs(moduleMode.cmdArgs, compatibleSdkVersion);
  });

  mocha.it('1-9: test generateEs2AbcCmdForHotfix with release version origin falls back', function () {
    this.rollup.build();
    this.rollup.share.projectConfig.compatibleSdkVersion = 21;
    this.rollup.share.projectConfig.originCompatibleSdkVersion = '6.0.1';
    const moduleMode = new ModuleHotfixMode(this.rollup);
    moduleMode.generateEs2AbcCmdForHotfix();
    const compatibleSdkVersion = `${TARGET_API_VERSION}${this.rollup.share.projectConfig.compatibleSdkVersion}`;
    expect(moduleMode.cmdArgs[0].indexOf(ES2ABC_PATH) > 0).to.be.true;
    moduleMode.cmdArgs.shift();
    expect(moduleMode.cmdArgs[0] === DEBUG_INFO).to.be.true;
    moduleMode.cmdArgs.shift();
    checkCmdArgs(moduleMode.cmdArgs, compatibleSdkVersion);
    expect(moduleMode.cmdArgs.includes(`${TARGET_API_VERSION}6.0.1`)).to.be.false;
  });

  mocha.it('1-10: test generateEs2AbcCmdForHotfix with legacy release version form falls back', function () {
    this.rollup.build();
    this.rollup.share.projectConfig.compatibleSdkVersion = 24;
    this.rollup.share.projectConfig.originCompatibleSdkVersion = '6.1.1(24)';
    const moduleMode = new ModuleHotfixMode(this.rollup);
    moduleMode.generateEs2AbcCmdForHotfix();
    const compatibleSdkVersion = `${TARGET_API_VERSION}${this.rollup.share.projectConfig.compatibleSdkVersion}`;
    expect(moduleMode.cmdArgs[0].indexOf(ES2ABC_PATH) > 0).to.be.true;
    moduleMode.cmdArgs.shift();
    expect(moduleMode.cmdArgs[0] === DEBUG_INFO).to.be.true;
    moduleMode.cmdArgs.shift();
    checkCmdArgs(moduleMode.cmdArgs, compatibleSdkVersion);
    expect(moduleMode.cmdArgs.includes(`${TARGET_API_VERSION}6.1.1(24)`)).to.be.false;
  });

  mocha.it('1-11: test generateEs2AbcCmdForHotfix with single-digit major dotted origin falls back', function () {
    this.rollup.build();
    this.rollup.share.projectConfig.compatibleSdkVersion = 26;
    this.rollup.share.projectConfig.originCompatibleSdkVersion = '7.0.0';
    const moduleMode = new ModuleHotfixMode(this.rollup);
    moduleMode.generateEs2AbcCmdForHotfix();
    const compatibleSdkVersion = `${TARGET_API_VERSION}${this.rollup.share.projectConfig.compatibleSdkVersion}`;
    expect(moduleMode.cmdArgs[0].indexOf(ES2ABC_PATH) > 0).to.be.true;
    moduleMode.cmdArgs.shift();
    expect(moduleMode.cmdArgs[0] === DEBUG_INFO).to.be.true;
    moduleMode.cmdArgs.shift();
    checkCmdArgs(moduleMode.cmdArgs, compatibleSdkVersion);
    expect(moduleMode.cmdArgs.includes(`${TARGET_API_VERSION}7.0.0`)).to.be.false;
  });
});