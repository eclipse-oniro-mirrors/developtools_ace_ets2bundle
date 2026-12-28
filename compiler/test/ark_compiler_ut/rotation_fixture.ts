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

// Shared fixture for the rotation service-level tests. Produces a REAL, full, versioned buildinfo via a baseline
// serviceChecker build, then rewrites its entries to the previous (old) roots so the next build sees a vanished old
// root and exercises the incremental rotation path. A hand-written {program:{fileNames,fileInfos}} without the fork
// version is rejected by readBuilderProgram and silently degrades to a full build, so it cannot protect the core
// rotation logic; this helper avoids that trap.

import fs from 'fs';
import path from 'path';
import RollUpPluginMock from './mock/rollup_mock/rollup_plugin_mock';
import { projectConfig, globalProgram } from '../../main';
import { serviceChecker, rotationMap, compilerOptions } from '../../lib/ets_checker';
import { TS_BUILD_INFO_SUFFIX } from '../../lib/pre_define';

export interface StoreEntry { entry: string; pkg: string; }

export function parseRoot(r: string): StoreEntry {
  const m = r.match(/\.ohpm\/([^/]+)\/oh_modules\/(.+)$/);
  return { entry: m![1], pkg: m![2] };
}

export function configProject(rollup: RollUpPluginMock, root: string): void {
  rollup.build();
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

export function buildInfoPath(): string {
  return path.resolve(projectConfig.cachePath, '..', TS_BUILD_INFO_SUFFIX);
}

export function writePkg(root: string, se: StoreEntry, body?: string): void {
  const pkgRoot = path.join(root, 'oh_modules/.ohpm', se.entry, 'oh_modules', se.pkg);
  fs.mkdirSync(pkgRoot, { recursive: true });
  fs.writeFileSync(path.join(pkgRoot, 'oh-package.json5'), JSON.stringify({ name: se.pkg, version: '1.0.0', main: 'Index.ets' }));
  fs.writeFileSync(path.join(pkgRoot, 'Index.ets'), body || 'export class Pkg { public val(): number { return 1; } }\n');
}

export function link(root: string, pkg: string, se: StoreEntry): void {
  const linkPath = path.join(root, 'oh_modules', pkg);
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  fs.rmSync(linkPath, { force: true, recursive: true });
  fs.symlinkSync(path.join(root, 'oh_modules/.ohpm', se.entry, 'oh_modules', se.pkg), linkPath, 'dir');
}

export function writeRootFile(root: string, importPkgs: string[]): string {
  const srcDir = path.join(root, 'entry/src/main/ets');
  fs.mkdirSync(srcDir, { recursive: true });
  const rootFile = path.join(srcDir, 'Index.ets');
  const imports = importPkgs.map((p: string, i: number) => `import { Pkg as P${i} } from '${p}';`).join('\n');
  const uses = importPkgs.map((_: string, i: number) => `new P${i}().val()`).join(' + ');
  fs.writeFileSync(rootFile, `${imports}\nexport class Use { public t(): number { return ${uses}; } }\n`);
  return rootFile;
}

// Baseline build against the current store, then rewrite the buildinfo entries to the previous (old) roots.
// Returns the root file; the caller runs the rotation build. Equivalent rotation then yields an empty changed set.
export function setupRotatedBuildinfo(rollup: RollUpPluginMock, root: string, opts: {
  biRoots: string[]; storeEntries: StoreEntry[]; importPkgs: string[]; pkgBody?: string;
}): string {
  configProject(rollup, root);
  const oldEntries = opts.biRoots.map(parseRoot);
  for (const se of opts.storeEntries) {
    writePkg(root, se, opts.pkgBody);
  }
  const baselineTarget = (pkg: string): StoreEntry => {
    const candidates = opts.storeEntries.filter((se: StoreEntry) => se.pkg.toLowerCase() === pkg.toLowerCase());
    return candidates.find((se: StoreEntry) => opts.biRoots.some((r: string) => r.includes(se.entry)))
      || candidates[candidates.length - 1];
  };
  for (const pkg of opts.importPkgs) {
    link(root, pkg, baselineTarget(pkg));
  }
  const rootFile = writeRootFile(root, opts.importPkgs);
  serviceChecker([rootFile], null, null, null, rollup.share);
  const biPath = buildInfoPath();
  let content = fs.readFileSync(biPath, 'utf-8');
  for (const old of oldEntries) {
    const base = baselineTarget(old.pkg);
    if (base.entry !== old.entry) {
      content = content.split(base.entry).join(old.entry);
    }
  }
  fs.writeFileSync(biPath, content);
  return rootFile;
}

// changedFilesSet is consumed during emit; capture its size at builderProgram assignment (pre-emit).
export function installChangedCapture(): { get: () => number; restore: () => void } {
  let captured = -1;
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalProgram, 'builderProgram');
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
  return {
    get: (): number => captured,
    restore: (): void => {
      const currentValue = (globalProgram as any).builderProgram;
      delete (globalProgram as any).builderProgram;
      if (originalDescriptor) {
        Object.defineProperty(globalProgram, 'builderProgram', originalDescriptor);
      }
      (globalProgram as any).builderProgram = currentValue;
    }
  };
}

export { rotationMap };