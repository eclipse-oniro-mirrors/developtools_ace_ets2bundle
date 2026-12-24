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

// Incremental-benefit tests (gap B), on a REAL versioned buildinfo (see rotation_fixture). Assert a content change
// registers changed files, an equivalent rotation keeps the changed set empty, and after convergence the next build
// has an empty mapping and a small changed set (N+1). Fork typescript (arkTest / interopArkTest CI).

import mocha from 'mocha';
import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';

import RollUpPluginMock from './mock/rollup_mock/rollup_plugin_mock';
import { serviceChecker } from '../../lib/ets_checker';
import {
  StoreEntry, setupRotatedBuildinfo, installChangedCapture, rotationMap, buildInfoPath
} from './rotation_fixture';

mocha.describe('test ets_checker ohpm rotation incremental benefit', function () {
  let rollup: RollUpPluginMock;
  let root: string;
  let capture: { get: () => number; restore: () => void };

  mocha.before(function () {
    rollup = new RollUpPluginMock();
  });

  mocha.beforeEach(function () {
    rotationMap.clear();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'rot-incr-'));
    capture = installChangedCapture();
  });

  mocha.afterEach(function () {
    rotationMap.clear();
    capture.restore();
    fs.rmSync(root, { recursive: true, force: true });
  });

  mocha.it('equivalent rotation keeps the changed set empty', function () {
    this.timeout(40000);
    const store: StoreEntry[] = [{ entry: 'lib1@new=', pkg: 'lib1' }];
    const rootFile = setupRotatedBuildinfo(rollup, root, {
      biRoots: ['oh_modules/.ohpm/lib1@old=/oh_modules/lib1'], storeEntries: store, importPkgs: ['lib1']
    });
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    expect(capture.get()).to.equal(0);
  });

  mocha.it('content-change rotation registers changed files', function () {
    this.timeout(40000);
    const store: StoreEntry[] = [{ entry: 'lib1@new=', pkg: 'lib1' }];
    // Baseline at the old root with the original (val) content.
    const rootFile = setupRotatedBuildinfo(rollup, root, {
      biRoots: ['oh_modules/.ohpm/lib1@old=/oh_modules/lib1'], storeEntries: store, importPkgs: ['lib1']
    });
    // The current package version drops val(): the package file content changes relative to the baseline.
    fs.writeFileSync(path.join(root, 'oh_modules/.ohpm/lib1@new=/oh_modules/lib1/Index.ets'),
      'export class Pkg { public label(): string { return \'x\'; } }\n');
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    expect(capture.get()).to.be.greaterThan(0);
  });

  mocha.it('after convergence the next build has an empty mapping and small changed set (N+1)', function () {
    this.timeout(50000);
    const store: StoreEntry[] = [{ entry: 'lib1@new=', pkg: 'lib1' }];
    const rootFile = setupRotatedBuildinfo(rollup, root, {
      biRoots: ['oh_modules/.ohpm/lib1@old=/oh_modules/lib1'], storeEntries: store, importPkgs: ['lib1']
    });
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.equal(0);
    expect(capture.get()).to.be.lessThan(20);
    expect(fs.readFileSync(buildInfoPath(), 'utf-8')).to.contain('lib1@new=');
  });
});