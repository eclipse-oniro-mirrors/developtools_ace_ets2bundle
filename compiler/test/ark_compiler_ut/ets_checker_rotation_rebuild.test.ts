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

// Option-change rebuild test for the ohpm rotation read-side view (gap E). Rotation only suppresses the dependency
// rebuild reason (shouldRebuildForDepDiffers); other reasons must still rebuild the service. Prime the service cache
// with a stale targetESVersion and a present service, run a rotation build, and assert the service is recreated
// (ts.createLanguageService called) even though the mapping is non-empty. Fork typescript (CI).

import mocha from 'mocha';
import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as ts from 'typescript';

import RollUpPluginMock from './mock/rollup_mock/rollup_plugin_mock';
import { projectConfig } from '../../main';
import { serviceChecker, rotationMap, compilerOptions } from '../../lib/ets_checker';
import { TS_BUILD_INFO_SUFFIX } from '../../lib/pre_define';

mocha.describe('test ets_checker ohpm rotation option-change rebuild', function () {
  let rollup: RollUpPluginMock;
  let root: string;

  mocha.before(function () {
    rollup = new RollUpPluginMock();
  });

  mocha.beforeEach(function () {
    rotationMap.clear();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'rot-rebuild-'));
  });

  mocha.afterEach(function () {
    rotationMap.clear();
    fs.rmSync(root, { recursive: true, force: true });
  });

  mocha.it('rotation does not suppress a target-change service rebuild', function () {
    this.timeout(40000);
    rollup.build();
    Object.assign(projectConfig, rollup.share.projectConfig);
    projectConfig.projectRootPath = root;
    projectConfig.projectPath = path.join(root, 'entry/src');
    projectConfig.cachePath = path.join(root, 'entry/build/cache');
    projectConfig.compileHar = false;
    projectConfig.compileShared = false;
    projectConfig.packageDir = 'oh_modules';
    fs.mkdirSync(projectConfig.cachePath, { recursive: true });

    const store = path.join(root, 'oh_modules', '.ohpm');
    const pkgRoot = path.join(store, 'lib1@new=', 'oh_modules', 'lib1');
    fs.mkdirSync(pkgRoot, { recursive: true });
    fs.writeFileSync(path.join(pkgRoot, 'oh-package.json5'), JSON.stringify({ name: 'lib1', version: '1.0.0', main: 'Index.ets' }));
    fs.writeFileSync(path.join(pkgRoot, 'Index.ets'), 'export class Pkg { public val(): number { return 1; } }\n');
    fs.symlinkSync(pkgRoot, path.join(root, 'oh_modules/lib1'), 'dir');

    const buildInfoDir = path.dirname(path.resolve(projectConfig.cachePath, '..', TS_BUILD_INFO_SUFFIX));
    fs.mkdirSync(buildInfoDir, { recursive: true });
    const biPath = path.resolve(projectConfig.cachePath, '..', TS_BUILD_INFO_SUFFIX);
    const fileNames = [path.relative(buildInfoDir, path.join(root, 'oh_modules/.ohpm/lib1@old=/oh_modules/lib1/Index.ets'))];
    fs.writeFileSync(biPath, JSON.stringify({ program: { fileNames, fileInfos: ['v1'] } }));
    compilerOptions.tsBuildInfoFile = biPath;

    const srcDir = path.join(root, 'entry/src/main/ets');
    fs.mkdirSync(srcDir, { recursive: true });
    const rootFile = path.join(srcDir, 'Index.ets');
    fs.writeFileSync(rootFile, "import { Pkg as P0 } from 'lib1';\nexport class Use { public t(): number { return new P0().val(); } }\n");

    // A cached service exists, but its targetESVersion is stale relative to the current compilerOptions.target.
    // getRollupCache/setRollupCache use rollupShareObject.cache.get/set; a plain Map allows the 'service' key
    // (the mock Cache only updates pre-existing keys).
    const cacheMap = new Map<string, any>();
    (rollup.share as any).cache = cacheMap;
    const dummyService = {};
    cacheMap.set('service', { service: dummyService, targetESVersion: ts.ScriptTarget.ES2015 });

    serviceChecker([rootFile], null, null, null, rollup.share);

    // Rotation is active (dep reason suppressed) yet the target change still forces a service rebuild:
    // the cached service is replaced by a freshly created one (not the dummy).
    expect(rotationMap.size).to.be.greaterThan(0);
    const newCache: any = cacheMap.get('service');
    expect(newCache.service).to.not.equal(dummyService);
  });
});