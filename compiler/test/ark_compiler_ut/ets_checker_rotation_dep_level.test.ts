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

// Dependency-declaration-level cases (fork typescript, arkTest CI). Rotation operates on resolved store paths in the
// single project-root store, independent of whether a package is declared at project level (root oh-package.json5,
// symlink at root oh_modules) or module level (entry/oh-package.json5, symlink at entry/oh_modules). Both resolve to
// the same store path form and appear in the module buildinfo as store paths, so detection/mapping/convergence work the
// same. Each case builds a real versioned baseline at the new root, rewrites it to the old root, then rotates.

import mocha from 'mocha';
import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';

import RollUpPluginMock from './mock/rollup_mock/rollup_plugin_mock';
import { serviceChecker } from '../../lib/ets_checker';
import { configProject, writePkg, writeRootFile, buildInfoPath, installChangedCapture, rotationMap } from './rotation_fixture';

mocha.describe('test ets_checker ohpm rotation dependency declaration level', function () {
  let rollup: RollUpPluginMock;
  let root: string;
  let capture: { get: () => number; restore: () => void };

  mocha.before(function () {
    rollup = new RollUpPluginMock();
  });

  mocha.beforeEach(function () {
    rotationMap.clear();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'rot-deplevel-'));
    capture = installChangedCapture();
  });

  mocha.afterEach(function () {
    rotationMap.clear();
    capture.restore();
    fs.rmSync(root, { recursive: true, force: true });
  });

  // Baseline build at the new root with the package symlinked under linkBase (root oh_modules for project-level,
  // entry/oh_modules for module-level), then rewrite the buildinfo to the old root so the rotation build sees it vanish.
  function setup(linkBase: string): string {
    configProject(rollup, root);
    writePkg(root, { entry: 'lib1@new=', pkg: 'lib1' });
    const linkPath = path.join(linkBase, 'lib1');
    fs.mkdirSync(path.dirname(linkPath), { recursive: true });
    fs.symlinkSync(path.join(root, 'oh_modules/.ohpm/lib1@new=/oh_modules/lib1'), linkPath, 'dir');
    const rootFile = writeRootFile(root, ['lib1']);
    serviceChecker([rootFile], null, null, null, rollup.share);
    const biPath = buildInfoPath();
    const content = fs.readFileSync(biPath, 'utf-8').split('lib1@new=').join('lib1@old=');
    fs.writeFileSync(biPath, content);
    return rootFile;
  }

  function assertRotated(): void {
    expect(rotationMap.size).to.be.greaterThan(0);
    expect(capture.get()).to.be.lessThan(20);
    const converged = fs.readFileSync(buildInfoPath(), 'utf-8');
    expect(converged).to.contain('lib1@new=');
    expect(converged).to.not.contain('lib1@old=');
  }

  mocha.it('module-level dependency (entry/oh-package.json5 + entry/oh_modules link) rotates and converges', function () {
    this.timeout(40000);
    const rootFile = setup(path.join(root, 'entry/oh_modules'));
    fs.writeFileSync(path.join(root, 'oh-package.json5'), JSON.stringify({ name: 'app', version: '1.0.0', dependencies: {} }));
    fs.writeFileSync(path.join(root, 'entry/oh-package.json5'), JSON.stringify({ name: 'entry', version: '1.0.0', dependencies: { lib1: '1.0.0' } }));
    serviceChecker([rootFile], null, null, null, rollup.share);
    assertRotated();
  });

  mocha.it('project-level dependency (root oh-package.json5 + root oh_modules link) rotates and converges', function () {
    this.timeout(40000);
    const rootFile = setup(path.join(root, 'oh_modules'));
    fs.writeFileSync(path.join(root, 'oh-package.json5'), JSON.stringify({ name: 'app', version: '1.0.0', dependencies: { lib1: '1.0.0' } }));
    fs.mkdirSync(path.join(root, 'entry'), { recursive: true });
    fs.writeFileSync(path.join(root, 'entry/oh-package.json5'), JSON.stringify({ name: 'entry', version: '1.0.0', dependencies: {} }));
    serviceChecker([rootFile], null, null, null, rollup.share);
    assertRotated();
  });
});