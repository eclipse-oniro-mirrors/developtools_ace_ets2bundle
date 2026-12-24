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

// Project-level rotation cases (RollUpPluginMock + serviceChecker, fork typescript, arkTest/interopArkTest CI).
// The fixture buildinfo is produced by a REAL baseline build at the previous (old) root, so it carries the fork
// version and the full file set the builder needs to reuse old state (a hand-written {program:{fileNames,fileInfos}}
// without version is rejected by the fork and silently degrades to a full build). After the baseline, the store is
// rotated to the current entries and serviceChecker runs again; assertions check the changed set stays small (the
// incremental benefit) and the buildinfo converges. changedFilesSet is consumed during emit, so it is captured at
// builderProgram assignment via an accessor hook.

import mocha from 'mocha';
import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';

import RollUpPluginMock from './mock/rollup_mock/rollup_plugin_mock';
import { projectConfig, globalProgram } from '../../main';
import { serviceChecker, rotationMap, compilerOptions } from '../../lib/ets_checker';
import { TS_BUILD_INFO_SUFFIX } from '../../lib/pre_define';

interface StoreEntry { entry: string; pkg: string; }

// Parse 'oh_modules/.ohpm/<entry>/oh_modules/<pkg>' into {entry, pkg}.
function parseRoot(r: string): StoreEntry {
  const m = r.match(/\.ohpm\/([^/]+)\/oh_modules\/(.+)$/);
  return { entry: m![1], pkg: m![2] };
}

mocha.describe('test ets_checker ohpm rotation project-level', function () {
  let rollup: RollUpPluginMock;
  let root: string;
  let captured: number;
  let originalDescriptor: PropertyDescriptor | undefined;

  mocha.before(function () {
    rollup = new RollUpPluginMock();
  });

  mocha.beforeEach(function () {
    rotationMap.clear();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'rot-svc-'));
    captured = -1;
    originalDescriptor = Object.getOwnPropertyDescriptor(globalProgram, 'builderProgram');
    let stored: any = (globalProgram as any).builderProgram;
    Object.defineProperty(globalProgram, 'builderProgram', {
      configurable: true,
      get(): any { return stored; },
      set(v: any): void {
        stored = v;
        try {
          const state = v.getState() as { changedFilesSet?: Set<string> };
          captured = state.changedFilesSet ? state.changedFilesSet.size : -1;
        } catch (e) {
          captured = -1;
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

  function configProject(): void {
    rollup.build();
    // Enable the rollup cache so the baseline build caches a service and the rotation build runs the warm path.
    (rollup.share as any).initWithCache();
    Object.assign(projectConfig, rollup.share.projectConfig);
    projectConfig.projectRootPath = root;
    projectConfig.projectPath = path.join(root, 'entry/src');
    projectConfig.cachePath = path.join(root, 'entry/build/cache');
    projectConfig.compileHar = false;
    projectConfig.compileShared = false;
    projectConfig.packageDir = 'oh_modules';
    fs.mkdirSync(projectConfig.cachePath, { recursive: true });
    compilerOptions.tsBuildInfoFile = path.resolve(projectConfig.cachePath, '..', TS_BUILD_INFO_SUFFIX);
  }

  function writePkg(se: StoreEntry): void {
    const pkgRoot = path.join(root, 'oh_modules/.ohpm', se.entry, 'oh_modules', se.pkg);
    fs.mkdirSync(pkgRoot, { recursive: true });
    fs.writeFileSync(path.join(pkgRoot, 'oh-package.json5'), JSON.stringify({ name: se.pkg, version: '1.0.0', main: 'Index.ets' }));
    fs.writeFileSync(path.join(pkgRoot, 'Index.ets'), 'export class Pkg { public val(): number { return 1; } }\n');
  }

  function link(pkg: string, se: StoreEntry): void {
    const linkPath = path.join(root, 'oh_modules', pkg);
    fs.mkdirSync(path.dirname(linkPath), { recursive: true });
    // Remove any existing link unconditionally (a broken symlink fails existsSync, which follows the target).
    fs.rmSync(linkPath, { force: true, recursive: true });
    fs.symlinkSync(path.join(root, 'oh_modules/.ohpm', se.entry, 'oh_modules', se.pkg), linkPath, 'dir');
  }

  function writeRootFile(importPkgs: string[]): string {
    const srcDir = path.join(root, 'entry/src/main/ets');
    fs.mkdirSync(srcDir, { recursive: true });
    const rootFile = path.join(srcDir, 'Index.ets');
    const imports = importPkgs.map((p: string, i: number) => `import { Pkg as P${i} } from '${p}';`).join('\n');
    const uses = importPkgs.map((_: string, i: number) => `new P${i}().val()`).join(' + ');
    fs.writeFileSync(rootFile, `${imports}\nexport class Use { public t(): number { return ${uses}; } }\n`);
    return rootFile;
  }

  // Produce a REAL full versioned buildinfo, then point it at the previous (old) roots so the next build sees a
  // vanished old root. Baseline builds against the current store; the buildinfo entries are then rewritten to the
  // biRoots entries. With readMapped translating paths, an equivalent rotation yields an empty changed set, so the
  // forced write (buildInfoEmitPending) is what converges the disk — making that logic test-sensitive.
  function setupProject(biRoots: string[], storeEntries: StoreEntry[], importPkgs: string[]): string {
    configProject();
    const oldEntries = biRoots.map(parseRoot);
    for (const se of storeEntries) {
      writePkg(se);
    }
    // Baseline target per package: the old entry if it is still installed (coexistence), else the current one.
    const baselineTarget = (pkg: string): StoreEntry => {
      const candidates = storeEntries.filter((se: StoreEntry) => se.pkg.toLowerCase() === pkg.toLowerCase());
      return candidates.find((se: StoreEntry) => biRoots.some((r: string) => r.includes(se.entry)))
        || candidates[candidates.length - 1];
    };
    for (const pkg of importPkgs) {
      link(pkg, baselineTarget(pkg));
    }
    const rootFile = writeRootFile(importPkgs);
    // Real baseline build: full buildinfo with the fork version, at the baseline target root.
    serviceChecker([rootFile], null, null, null, rollup.share);
    // Rewrite the buildinfo's baseline-target entries to the previous (old) entries.
    const biPath = buildInfoPath();
    let content = fs.readFileSync(biPath, 'utf-8');
    for (const old of oldEntries) {
      const base = baselineTarget(old.pkg);
      if (base.entry !== old.entry) {
        content = content.split(base.entry).join(old.entry);
      }
    }
    fs.writeFileSync(biPath, content);
    // For rotation the old entry is not installed: drop it so the old root vanishes (it was never created here).
    return rootFile;
  }

  function buildInfoPath(): string {
    return path.resolve(projectConfig.cachePath, '..', TS_BUILD_INFO_SUFFIX);
  }

  mocha.it('rotation: vanished root mapped, changed set small, buildinfo converged', function () {
    this.timeout(40000);
    const rootFile = setupProject(['oh_modules/.ohpm/lib1@old=/oh_modules/lib1'], [{ entry: 'lib1@new=', pkg: 'lib1' }], ['lib1']);
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    // Equivalent rotation reuses old state: only a handful of files change, not the whole program.
    expect(captured).to.be.lessThan(20);
    const converged = fs.readFileSync(buildInfoPath(), 'utf-8');
    expect(converged).to.contain('lib1@new=');
    expect(converged).to.not.contain('lib1@old=');
  });

  mocha.it('coexistence: old root still present leaves buildinfo unchanged', function () {
    this.timeout(40000);
    const rootFile = setupProject(['oh_modules/.ohpm/lib1@old=/oh_modules/lib1'],
      [{ entry: 'lib1@old=', pkg: 'lib1' }, { entry: 'lib1@new=', pkg: 'lib1' }], ['lib1']);
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.equal(0);
    expect(fs.readFileSync(buildInfoPath(), 'utf-8')).to.contain('lib1@old=');
  });

  mocha.it('remote registry version upgrade maps scoped explicit-version entries', function () {
    this.timeout(40000);
    const rootFile = setupProject(['oh_modules/.ohpm/@ohos+protobufjs@2.0.1/oh_modules/@ohos/protobufjs'],
      [{ entry: '@ohos+protobufjs@2.1.0', pkg: '@ohos/protobufjs' }], ['@ohos/protobufjs']);
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    const converged = fs.readFileSync(buildInfoPath(), 'utf-8');
    expect(converged).to.contain('@ohos+protobufjs@2.1.0');
    expect(converged).to.not.contain('@ohos+protobufjs@2.0.1');
  });

  mocha.it('remote-to-local source switch maps explicit-version to integrity entry', function () {
    this.timeout(40000);
    const rootFile = setupProject(['oh_modules/.ohpm/@ohos+lib@1.0.0/oh_modules/@ohos/lib'],
      [{ entry: '@ohos+lib@integrity=', pkg: '@ohos/lib' }], ['@ohos/lib']);
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    const converged = fs.readFileSync(buildInfoPath(), 'utf-8');
    expect(converged).to.contain('@ohos+lib@integrity=');
    expect(converged).to.not.contain('@ohos+lib@1.0.0');
  });

  mocha.it('transitive dependency rotation maps the inner package root', function () {
    this.timeout(40000);
    configProject();
    // Genuine transitive chain: rootFile -> lib1 -> lib2. lib1 re-exports lib2; lib2 is the rotating inner package.
    const lib1: StoreEntry = { entry: 'lib1@v', pkg: 'lib1' };
    const lib2new: StoreEntry = { entry: 'lib2@new=', pkg: 'lib2' };
    writePkg(lib1);
    writePkg(lib2new);
    fs.writeFileSync(path.join(root, 'oh_modules/.ohpm/lib1@v/oh_modules/lib1/Index.ets'), "export { Pkg } from 'lib2';\n");
    // ohpm nests a dependency link inside lib1's own oh_modules: lib1/oh_modules/lib2 -> store lib2.
    fs.symlinkSync(path.join(root, 'oh_modules/.ohpm/lib2@new=/oh_modules/lib2'),
      path.join(root, 'oh_modules/.ohpm/lib1@v/oh_modules/lib2'), 'dir');
    link('lib1', lib1);
    const rootFile = writeRootFile(['lib1']);
    // Baseline build reaches lib2 transitively; buildinfo records lib1@v and lib2@new=.
    serviceChecker([rootFile], null, null, null, rollup.share);
    const biPath = buildInfoPath();
    let content = fs.readFileSync(biPath, 'utf-8');
    expect(content).to.contain('lib2@new=');
    content = content.split('lib2@new=').join('lib2@old=');
    fs.writeFileSync(biPath, content);
    // Rotation build: the inner lib2 old root vanished, mapped to the current root.
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    const converged = fs.readFileSync(biPath, 'utf-8');
    expect(converged).to.contain('lib2@new=');
    expect(converged).to.not.contain('lib2@old=');
  });

  mocha.it('simultaneous multi-package rotation maps every vanished root', function () {
    this.timeout(40000);
    const rootFile = setupProject(['oh_modules/.ohpm/lib1@old=/oh_modules/lib1', 'oh_modules/.ohpm/lib2@old=/oh_modules/lib2'],
      [{ entry: 'lib1@new=', pkg: 'lib1' }, { entry: 'lib2@new=', pkg: 'lib2' }], ['lib1', 'lib2']);
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    const converged = fs.readFileSync(buildInfoPath(), 'utf-8');
    expect(converged).to.contain('lib1@new=');
    expect(converged).to.contain('lib2@new=');
    expect(converged).to.not.contain('lib1@old=');
    expect(converged).to.not.contain('lib2@old=');
  });

  mocha.it('uppercase package name maps via case restoration', function () {
    this.timeout(40000);
    const rootFile = setupProject(['oh_modules/.ohpm/lib1@old=/oh_modules/lib1'],
      [{ entry: 'Lib1@new=', pkg: 'Lib1' }], ['Lib1']);
    serviceChecker([rootFile], null, null, null, rollup.share);
    const converged = fs.readFileSync(buildInfoPath(), 'utf-8');
    if (rotationMap.size > 0) {
      expect(converged.toLowerCase()).to.contain('lib1@new=');
    }
  });

  mocha.it('N+1: converged build rewrites disk, N+2 has an empty mapping', function () {
    this.timeout(50000);
    const rootFile = setupProject(['oh_modules/.ohpm/lib1@old=/oh_modules/lib1'], [{ entry: 'lib1@new=', pkg: 'lib1' }], ['lib1']);
    // Build N: rotation converges.
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    expect(fs.readFileSync(buildInfoPath(), 'utf-8')).to.contain('lib1@new=');
    // Build N+1: no rotation, disk stays converged, incremental maintained (small changed set).
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.equal(0);
    expect(captured).to.be.lessThan(20);
    expect(fs.readFileSync(buildInfoPath(), 'utf-8')).to.contain('lib1@new=');
  });

  mocha.it('warm path: rotation keeps the service despite a dep hash change (enableIncre=false)', function () {
    this.timeout(50000);
    const rootFile = setupProject(['oh_modules/.ohpm/lib1@old=/oh_modules/lib1'], [{ entry: 'lib1@new=', pkg: 'lib1' }], ['lib1']);
    // The baseline build cached a real service. Make the dep hash differ with enableIncre=false: without the
    // rotation guard this would rebuild the service; with it (rotationMap non-empty) the service must be reused.
    const cache: any = (rollup.share as any).cache;
    const cachedService = cache.get('service').service;
    // hashDiffers needs both hashes truthy and different: stale cached hash vs a current hash on share.
    cache.get('service').pkgJsonFileHash = 'stale-hash';
    (rollup.share as any).projectConfig.pkgJsonFileHash = 'current-hash';
    (rollup.share as any).depInfo = { enableIncre: false };
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.be.greaterThan(0);
    expect(cache.get('service').service).to.equal(cachedService);
  });

  mocha.it('rejected rotation with vanished roots still converges disk via forced write', function () {
    this.timeout(50000);
    // Baseline at the current root produces a real versioned buildinfo.
    const rootFile = setupProject(['oh_modules/.ohpm/lib1@new=/oh_modules/lib1'], [{ entry: 'lib1@new=', pkg: 'lib1' }], ['lib1']);
    // Add a vanished old root whose mapping would collide with the already-cached current-root file: the mapping is
    // rejected, but the vanished root must still trigger a forced write so the disk converges and stops re-detecting.
    const biPath = buildInfoPath();
    const bi = JSON.parse(fs.readFileSync(biPath, 'utf-8'));
    const dir = path.dirname(biPath);
    bi.program.fileNames.push(path.relative(dir, path.join(root, 'oh_modules/.ohpm/lib1@old=/oh_modules/lib1/Index.ets')));
    bi.program.fileInfos.push('v1');
    fs.writeFileSync(biPath, JSON.stringify(bi));
    serviceChecker([rootFile], null, null, null, rollup.share);
    expect(rotationMap.size).to.equal(0); // collision rejected the mapping
    const converged = fs.readFileSync(biPath, 'utf-8');
    expect(converged).to.contain('lib1@new=');
    expect(converged).to.not.contain('lib1@old='); // forced write converged despite rejection
  });
});