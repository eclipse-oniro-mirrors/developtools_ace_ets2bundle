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

// Differential consistency tests (gap A). For the same on-disk state, a clean build (no buildinfo, full check) and a
// rotation incremental build (REAL versioned buildinfo referencing the vanished old root, mapped to the current root)
// must produce the SAME diagnostics, buildinfo file set and package content versions. The rotation side uses a real
// baseline buildinfo (rotation_fixture) so it genuinely runs the incremental path, not a degraded full build.
// Fork typescript (arkTest / interopArkTest CI).

import mocha from 'mocha';
import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';

import RollUpPluginMock from './mock/rollup_mock/rollup_plugin_mock';
import { globalProgram } from '../../main';
import { serviceChecker } from '../../lib/ets_checker';
import {
  StoreEntry, configProject, writePkg, link, writeRootFile, setupRotatedBuildinfo, rotationMap, buildInfoPath
} from './rotation_fixture';

interface Artifacts { diagnostics: string[]; fileNames: string[]; packageVersions: Record<string, any>; }

function collect(): Artifacts {
  // Match processBuildHap: querying Program directly would bypass reusable diagnostics and hide cache errors.
  const builder = globalProgram.builderProgram;
  const diagnostics = [...builder.getSyntacticDiagnostics(), ...builder.getSemanticDiagnostics()]
    .map((d: any) => typeof d.messageText === 'string' ? d.messageText : d.messageText.messageText)
    .sort();
  const biPath = buildInfoPath();
  const converged = fs.existsSync(biPath) ? JSON.parse(fs.readFileSync(biPath, 'utf-8')) : { program: { fileNames: [] } };
  const fileNames = (converged.program.fileNames || []).slice().sort();
  const fileInfos = converged.program.fileInfos || [];
  const packageVersions: Record<string, any> = {};
  (converged.program.fileNames || []).forEach((f: string, i: number) => {
    const at = f.indexOf('lib1@');
    if (at >= 0) {
      const info = fileInfos[i];
      packageVersions[f.substring(at)] = typeof info === 'string' ? info : (info && info.version);
    }
  });
  return { diagnostics, fileNames, packageVersions };
}

// Clean build: no buildinfo, full check against the current root.
function buildClean(rollup: RollUpPluginMock, root: string, pkgBody?: string): Artifacts {
  configProject(rollup, root);
  const se: StoreEntry = { entry: 'lib1@new=', pkg: 'lib1' };
  writePkg(root, se, pkgBody);
  link(root, 'lib1', se);
  const rootFile = writeRootFile(root, ['lib1']);
  serviceChecker([rootFile], null, null, null, rollup.share);
  return collect();
}

// Rotation incremental build: real versioned buildinfo at the old root, mapped to the current root.
function buildRotation(rollup: RollUpPluginMock, root: string, pkgBody?: string): Artifacts {
  const store: StoreEntry[] = [{ entry: 'lib1@new=', pkg: 'lib1' }];
  const rootFile = setupRotatedBuildinfo(rollup, root, {
    biRoots: ['oh_modules/.ohpm/lib1@old=/oh_modules/lib1'], storeEntries: store, importPkgs: ['lib1'], pkgBody
  });
  serviceChecker([rootFile], null, null, null, rollup.share);
  return collect();
}

function packageFileNames(fileNames: string[], entry: string): string[] {
  return fileNames.filter((f: string) => f.includes(entry)).map((f: string) => f.substring(f.indexOf(entry)));
}

mocha.describe('test ets_checker ohpm rotation differential consistency', function () {
  let rollup: RollUpPluginMock;
  let cleanRoot: string;
  let rotRoot: string;

  mocha.before(function () {
    rollup = new RollUpPluginMock();
  });

  mocha.beforeEach(function () {
    rotationMap.clear();
    cleanRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rot-diff-clean-'));
    rotRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rot-diff-rot-'));
  });

  mocha.afterEach(function () {
    rotationMap.clear();
    fs.rmSync(cleanRoot, { recursive: true, force: true });
    fs.rmSync(rotRoot, { recursive: true, force: true });
  });

  mocha.it('equivalent rotation: incremental artifacts equal a clean build', function () {
    this.timeout(50000);
    const clean = buildClean(rollup, cleanRoot);
    const rot = buildRotation(rollup, rotRoot);
    expect(rotationMap.size).to.be.greaterThan(0);
    expect(rot.diagnostics).to.deep.equal(clean.diagnostics);
    expect(packageFileNames(rot.fileNames, 'lib1@new=')).to.deep.equal(packageFileNames(clean.fileNames, 'lib1@new='));
    expect(rot.packageVersions).to.deep.equal(clean.packageVersions);
    expect(rot.fileNames.some((f: string) => f.includes('lib1@old='))).to.equal(false);
  });

  mocha.it('content-change rotation: importer diagnostics equal a clean build', function () {
    this.timeout(50000);
    const oldBody = 'export class Pkg { public val(): number { return 1; } }\n';
    const newBody = 'export class Pkg { public label(): string { return \'x\'; } }\n';
    // Clean reference: full build against the NEW (changed) content.
    const clean = buildClean(rollup, cleanRoot, newBody);
    // Warm rotation: the baseline Program holds the OLD root with the OLD content; the store then rotates to a NEW
    // root whose API changed (val removed). The old root vanishes, so the rotation build maps it and rechecks the
    // importer — genuinely exercising content change, not a same-content path rewrite.
    configProject(rollup, rotRoot);
    const oldSe: StoreEntry = { entry: 'lib1@old=', pkg: 'lib1' };
    const newSe: StoreEntry = { entry: 'lib1@new=', pkg: 'lib1' };
    writePkg(rotRoot, oldSe, oldBody);
    link(rotRoot, 'lib1', oldSe);
    const rootFile = writeRootFile(rotRoot, ['lib1']);
    serviceChecker([rootFile], null, null, null, rollup.share); // baseline: Program at old root, old content
    fs.rmSync(path.join(rotRoot, 'oh_modules/.ohpm/lib1@old='), { recursive: true, force: true });
    writePkg(rotRoot, newSe, newBody);
    link(rotRoot, 'lib1', newSe);
    serviceChecker([rootFile], null, null, null, rollup.share); // rotation build
    const rot = collect();
    expect(rotationMap.size).to.be.greaterThan(0);
    expect(clean.diagnostics.some((m: string) => /val/.test(m))).to.equal(true);
    expect(rot.diagnostics).to.deep.equal(clean.diagnostics);
    expect(packageFileNames(rot.fileNames, 'lib1@new=')).to.deep.equal(packageFileNames(clean.fileNames, 'lib1@new='));
  });
});
