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

// HAR/Shared and widget service-level convergence tests for the ohpm rotation read-side view (gap D). For HAR the
// early filesBuildInfo read bypasses the readFile hook, so applyRotationAfterDetection clears and re-reads it through
// readMapped; assert filesBuildInfo and the buildinfo converge to the current root. For widget builds the buildinfo
// variant is .tsbuildinfo_widget; assert it is translated and converges. Fork typescript (CI).

import mocha from 'mocha';
import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';

import RollUpPluginMock from './mock/rollup_mock/rollup_plugin_mock';
import { projectConfig } from '../../main';
import { serviceChecker, rotationMap, compilerOptions, filesBuildInfo } from '../../lib/ets_checker';
import { TS_BUILD_INFO_SUFFIX } from '../../lib/pre_define';

function layout(root: string, biPath: string, oldEntry: string, newEntry: string): string {
  const store = path.join(root, 'oh_modules', '.ohpm');
  const pkgRoot = path.join(store, newEntry, 'oh_modules', 'lib1');
  fs.mkdirSync(pkgRoot, { recursive: true });
  fs.writeFileSync(path.join(pkgRoot, 'oh-package.json5'), JSON.stringify({ name: 'lib1', version: '1.0.0', main: 'Index.ets' }));
  fs.writeFileSync(path.join(pkgRoot, 'Index.ets'), 'export class Pkg { public val(): number { return 1; } }\n');
  fs.symlinkSync(pkgRoot, path.join(root, 'oh_modules/lib1'), 'dir');

  const buildInfoDir = path.dirname(biPath);
  fs.mkdirSync(buildInfoDir, { recursive: true });
  const fileNames = [path.relative(buildInfoDir, path.join(root, 'oh_modules/.ohpm', oldEntry, 'oh_modules/lib1/Index.ets'))];
  fs.writeFileSync(biPath, JSON.stringify({ program: { fileNames, fileInfos: ['v1'] } }));

  const srcDir = path.join(root, 'entry/src/main/ets');
  fs.mkdirSync(srcDir, { recursive: true });
  const rootFile = path.join(srcDir, 'Index.ets');
  fs.writeFileSync(rootFile, "import { Pkg as P0 } from 'lib1';\nexport class Use { public t(): number { return new P0().val(); } }\n");
  return rootFile;
}

function config(rollup: RollUpPluginMock, root: string): void {
  rollup.build();
  Object.assign(projectConfig, rollup.share.projectConfig);
  projectConfig.projectRootPath = root;
  projectConfig.projectPath = path.join(root, 'entry/src');
  projectConfig.cachePath = path.join(root, 'entry/build/cache');
  projectConfig.packageDir = 'oh_modules';
  fs.mkdirSync(projectConfig.cachePath, { recursive: true });
}

mocha.describe('test ets_checker ohpm rotation HAR and widget convergence', function () {
  let rollup: RollUpPluginMock;
  let root: string;

  mocha.before(function () {
    rollup = new RollUpPluginMock();
  });

  mocha.beforeEach(function () {
    rotationMap.clear();
    filesBuildInfo.clear();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'rot-har-'));
  });

  mocha.afterEach(function () {
    rotationMap.clear();
    filesBuildInfo.clear();
    fs.rmSync(root, { recursive: true, force: true });
  });

  mocha.it('HAR build: filesBuildInfo re-read mapped and buildinfo converges', function () {
    this.timeout(40000);
    config(rollup, root);
    projectConfig.compileHar = true;
    projectConfig.compileShared = false;
    projectConfig.byteCodeHar = false;
    const biPath = path.resolve(projectConfig.cachePath, '..', TS_BUILD_INFO_SUFFIX);
    compilerOptions.tsBuildInfoFile = biPath;
    const rootFile = layout(root, biPath, 'lib1@old=', 'lib1@new=');
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    const converged = fs.readFileSync(biPath, 'utf-8');
    expect(converged).to.contain('lib1@new=');
    expect(converged).to.not.contain('lib1@old=');
    // filesBuildInfo (HAR incremental state) was re-read through readMapped: keys point at the current root.
    const keys = Array.from(filesBuildInfo.keys());
    expect(keys.some((k: string) => k.includes('lib1@new='))).to.equal(true);
    expect(keys.some((k: string) => k.toLowerCase().includes('lib1@old='))).to.equal(false);
  });

  mocha.it('widget build: .tsbuildinfo_widget variant converges', function () {
    this.timeout(40000);
    config(rollup, root);
    projectConfig.compileHar = false;
    projectConfig.compileShared = false;
    projectConfig.widgetCompile = 'true';
    const biPath = path.resolve(projectConfig.cachePath, '..', TS_BUILD_INFO_SUFFIX + '_widget');
    compilerOptions.tsBuildInfoFile = biPath;
    const rootFile = layout(root, biPath, 'lib1@old=', 'lib1@new=');
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    expect(fs.existsSync(biPath)).to.equal(true);
    const converged = fs.readFileSync(biPath, 'utf-8');
    expect(converged).to.contain('lib1@new=');
    expect(converged).to.not.contain('lib1@old=');
  });
});