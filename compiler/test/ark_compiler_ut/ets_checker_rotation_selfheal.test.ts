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

// Self-heal test for the ohpm rotation read-side view (gap C). When the forced buildinfo write does not land
// (buildInfoEmitPending stays true, or a variant file is missing), serviceChecker drops this variant's buildinfo
// (main + .linter) so the next build starts cold instead of re-mapping forever. Simulate a failed write by stubbing
// builderProgram.emitBuildInfo to a no-op, then assert both variant files are removed. Fork typescript (CI).

import mocha from 'mocha';
import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';

import RollUpPluginMock from './mock/rollup_mock/rollup_plugin_mock';
import { projectConfig, globalProgram } from '../../main';
import { serviceChecker, rotationMap, compilerOptions } from '../../lib/ets_checker';
import { TS_BUILD_INFO_SUFFIX } from '../../lib/pre_define';

mocha.describe('test ets_checker ohpm rotation self-heal', function () {
  let rollup: RollUpPluginMock;
  let root: string;
  let originalDescriptor: PropertyDescriptor | undefined;

  mocha.before(function () {
    rollup = new RollUpPluginMock();
  });

  mocha.beforeEach(function () {
    rotationMap.clear();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'rot-heal-'));
    originalDescriptor = Object.getOwnPropertyDescriptor(globalProgram, 'builderProgram');
    let stored: any = (globalProgram as any).builderProgram;
    Object.defineProperty(globalProgram, 'builderProgram', {
      configurable: true,
      get(): any { return stored; },
      set(v: any): void {
        stored = v;
        // Simulate the forced write failing to land: emit becomes a no-op, so buildInfoEmitPending stays true.
        if (v && typeof v.emitBuildInfo === 'function') {
          v.emitBuildInfo = (): void => { /* write failed */ };
        }
      }
    });
  });

  mocha.afterEach(function () {
    rotationMap.clear();
    const currentValue = (globalProgram as any).builderProgram;
    delete (globalProgram as any).builderProgram;
    if (originalDescriptor) {
      Object.defineProperty(globalProgram, 'builderProgram', originalDescriptor);
    }
    (globalProgram as any).builderProgram = currentValue;
    fs.rmSync(root, { recursive: true, force: true });
  });

  mocha.it('failed forced write drops both buildinfo variants so the next build is cold', function () {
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
    // A stale .linter variant present before the build; the self-heal must remove it too.
    fs.writeFileSync(biPath + '.linter', JSON.stringify({ program: { fileNames, fileInfos: ['v1'] } }));
    compilerOptions.tsBuildInfoFile = biPath;

    const srcDir = path.join(root, 'entry/src/main/ets');
    fs.mkdirSync(srcDir, { recursive: true });
    const rootFile = path.join(srcDir, 'Index.ets');
    fs.writeFileSync(rootFile, "import { Pkg as P0 } from 'lib1';\nexport class Use { public t(): number { return new P0().val(); } }\n");

    serviceChecker([rootFile], null, null, null, rollup.share);

    expect(rotationMap.size).to.be.greaterThan(0);
    // Forced write failed -> convergence check deletes both variants.
    expect(fs.existsSync(biPath)).to.equal(false);
    expect(fs.existsSync(biPath + '.linter')).to.equal(false);
  });
});