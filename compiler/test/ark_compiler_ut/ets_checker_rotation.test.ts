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

import fs from 'fs';
import os from 'os';
import path from 'path';
import { expect } from 'chai';
import * as ts from 'typescript';

import {
  rotationMap,
  storeEntryOf,
  restoreActualCase,
  readMapped,
  readPackageName,
  findUniqueCurrentRoot,
  detectRotation,
  collectPreviousPackageRoots,
  applyRotationAfterDetection,
  buildInfoWriteFile,
  filesBuildInfo,
  fileExistsCache,
  dirExistsCache,
  fileCache,
  cache,
  compilerOptions
} from '../../lib/ets_checker';
import { projectConfig } from '../../main';

const OLD_ROOT_REL = '../oh_modules/.ohpm/lib1@old=/oh_modules/lib1';

describe('ets_checker ohpm rotation read-side view', () => {
  let tmp: string;
  let savedBuildInfo: string | undefined;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rot-test-'));
    rotationMap.clear();
    savedBuildInfo = compilerOptions.tsBuildInfoFile;
  });

  afterEach(() => {
    compilerOptions.tsBuildInfoFile = savedBuildInfo;
    rotationMap.clear();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  describe('storeEntryOf', () => {
    it('extracts the store entry from an ohpm package root', () => {
      expect(storeEntryOf('/p/oh_modules/.ohpm/lib1@abc=/oh_modules/lib1')).to.equal('lib1@abc=');
    });
    it('extracts a scoped package entry', () => {
      expect(storeEntryOf('/p/oh_modules/.ohpm/@ohos+protobufjs@2.0.1/oh_modules/@ohos/protobufjs'))
        .to.equal('@ohos+protobufjs@2.0.1');
    });
    it('returns undefined when there is no .ohpm segment', () => {
      expect(storeEntryOf('/p/oh_modules/lib1')).to.equal(undefined);
    });
  });

  describe('restoreActualCase', () => {
    it('returns an existing path unchanged', () => {
      const d = path.join(tmp, 'lower');
      fs.mkdirSync(d);
      expect(restoreActualCase(d)).to.equal(d);
    });
    it('restores mixed-case segments on a case-sensitive filesystem', () => {
      const actual = path.join(tmp, 'OhModules', '.ohpm', 'Lib1@v', 'oh_modules', 'Lib1');
      fs.mkdirSync(actual, { recursive: true });
      const lower = path.join(tmp, 'ohmodules', '.ohpm', 'lib1@v', 'oh_modules', 'lib1');
      const restored = restoreActualCase(lower);
      // On case-insensitive filesystems the lower path already exists and is returned as-is.
      expect(restored === actual || restored === lower).to.equal(true);
      if (restored !== lower) {
        expect(fs.existsSync(restored)).to.equal(true);
      }
    });
    it('returns undefined when the path is absent', () => {
      expect(restoreActualCase(path.join(tmp, 'nope', 'lib1'))).to.equal(undefined);
    });
  });

  describe('readMapped', () => {
    const suffix = 'oh_modules/.ohpm/lib1@old=/oh_modules/lib1';
    const root = (base: string, entry: string): string =>
      path.join(base, suffix.replace('lib1@old=', entry)).split(path.sep).join('/');
    const oldRoot = (): string => root(tmp, 'lib1@old=');
    const newRoot = (): string => root(tmp, 'lib1@new=');
    const bi = (fileNames: string[], extra?: object): string =>
      JSON.stringify({ program: { fileNames, fileInfos: fileNames.map(() => 'v1'), ...(extra || {}) } });

    it('passes content through when the mapping is empty', () => {
      const f = path.join(tmp, 'x.tsbuildinfo');
      fs.writeFileSync(f, 'content');
      expect(readMapped(f)).to.equal('content');
    });
    it('returns invalid or program-less buildinfo as-is when the mapping is non-empty', () => {
      rotationMap.set(oldRoot(), newRoot());
      const f = path.join(tmp, 'x.tsbuildinfo');
      const bad = 'not-json{{';
      fs.writeFileSync(f, bad);
      expect(readMapped(f)).to.equal(bad);
      const noProgram = '{"foo":1}';
      fs.writeFileSync(f, noProgram);
      expect(readMapped(f)).to.equal(noProgram);
    });
    it('does not translate non-buildinfo files', () => {
      rotationMap.set(oldRoot(), newRoot());
      const f = path.join(tmp, 'source.ets');
      fs.writeFileSync(f, '/.ohpm/lib1@old=/x');
      expect(readMapped(f)).to.equal('/.ohpm/lib1@old=/x');
    });
    it('translates relative buildinfo paths', () => {
      rotationMap.set(oldRoot(), newRoot());
      const cacheDir = path.join(tmp, 'a', 'b', 'c');
      fs.mkdirSync(cacheDir, { recursive: true });
      const f = path.join(cacheDir, 'x.tsbuildinfo');
      fs.writeFileSync(f, bi(['../../../oh_modules/.ohpm/lib1@old=/oh_modules/lib1/Index.ets']));
      expect(readMapped(f)).to.contain('.ohpm/lib1@new=/oh_modules/lib1/Index.ets');
    });
    it('translates ./-prefixed buildinfo paths', () => {
      rotationMap.set(oldRoot(), newRoot());
      const f = path.join(tmp, 'x.tsbuildinfo');
      fs.writeFileSync(f, bi(['./oh_modules/.ohpm/lib1@old=/oh_modules/lib1/Index.ets']));
      expect(readMapped(f)).to.contain('.ohpm/lib1@new=');
    });
    it('translates the .linter variant', () => {
      rotationMap.set(oldRoot(), newRoot());
      const f = path.join(tmp, 'x.tsbuildinfo.linter');
      fs.writeFileSync(f, bi([oldRoot() + '/Index.ets']));
      expect(readMapped(f)).to.contain('.ohpm/lib1@new=');
    });
    it('translates the _widget variant and its .linter', () => {
      rotationMap.set(oldRoot(), newRoot());
      const widget = path.join(tmp, 'x.tsbuildinfo_widget');
      fs.writeFileSync(widget, bi([oldRoot() + '/Index.ets']));
      expect(readMapped(widget)).to.contain('.ohpm/lib1@new=');
      const widgetLinter = path.join(tmp, 'x.tsbuildinfo_widget.linter');
      fs.writeFileSync(widgetLinter, bi([oldRoot() + '/Index.ets']));
      expect(readMapped(widgetLinter)).to.contain('.ohpm/lib1@new=');
    });
    it('only replaces files beneath the exact package root, not the same entry in a different store', () => {
      rotationMap.set(oldRoot(), newRoot());
      const f = path.join(tmp, 'x.tsbuildinfo');
      const unrelated = `./another/${suffix}/Index.ets`;
      const sibling = `./${suffix}-extra/Index.ets`;
      fs.writeFileSync(f, bi([`./${suffix}/Index.ets`, unrelated, sibling, 'lib1@old= bare token']));
      const out = JSON.parse(readMapped(f)!).program.fileNames;
      expect(out).to.deep.equal([`./${suffix.replace('lib1@old=', 'lib1@new=')}/Index.ets`, unrelated, sibling,
        'lib1@old= bare token']);
    });
    it('applies multiple mappings', () => {
      rotationMap.set(oldRoot(), newRoot());
      const otherOld = root(path.join(tmp, 'another'), 'lib1@old=');
      const otherNew = root(path.join(tmp, 'another'), 'lib1@other=');
      rotationMap.set(otherOld, otherNew);
      const f = path.join(tmp, 'x.tsbuildinfo');
      fs.writeFileSync(f, bi([oldRoot() + '/A.ets', otherOld + '/B.ets']));
      expect(JSON.parse(readMapped(f)!).program.fileNames).to.deep.equal([newRoot() + '/A.ets', otherNew + '/B.ets']);
    });
    it('translates nested package paths and diagnostics with their mapped ancestor', () => {
      rotationMap.set(oldRoot(), newRoot());
      const nested = '/oh_modules/.ohpm/@scope+inner@v/oh_modules/@scope/inner/Index.ets';
      const oldFile = oldRoot() + nested;
      const newFile = newRoot() + nested;
      const relativeOld = `./${suffix}${nested}`;
      const relativeNew = `./${suffix.replace('lib1@old=', 'lib1@new=')}${nested}`;
      const untouched = [`./another/${suffix}${nested}`, `./${suffix}-extra${nested}`];
      const diagnostic = { file: oldFile, messageText: oldFile, relatedInformation: [{ file: relativeOld }] };
      const expected = { ...diagnostic, file: newFile, relatedInformation: [{ file: relativeNew }] };
      for (const variant of ['.tsbuildinfo', '.tsbuildinfo.linter', '.tsbuildinfo_widget', '.tsbuildinfo_widget.linter']) {
        const f = path.join(tmp, 'x' + variant);
        const info = bi([oldFile, relativeOld, ...untouched], {
          semanticDiagnosticsPerFile: [[1, [diagnostic]]],
          arktsLinterDiagnosticsPerFile: [[1, [diagnostic]]]
        });
        fs.writeFileSync(f, info);
        const out = JSON.parse(readMapped(f)!).program;
        expect(out.fileNames).to.deep.equal([newFile, relativeNew, ...untouched]);
        expect(out.semanticDiagnosticsPerFile).to.deep.equal([[1, [expected]]]);
        expect(out.arktsLinterDiagnosticsPerFile).to.deep.equal([[1, [expected]]]);
        expect(fs.readFileSync(f, 'utf8')).to.equal(info);
      }
    });
    it('prefers the nearest mapped ancestor without chaining mappings', () => {
      const nestedRoot = oldRoot() + '/oh_modules/.ohpm/inner@old/oh_modules/inner';
      const nestedTarget = newRoot() + '/oh_modules/.ohpm/inner@new/oh_modules/inner';
      rotationMap.set(oldRoot(), newRoot());
      rotationMap.set(nestedRoot, nestedTarget);
      rotationMap.set(nestedTarget, nestedTarget + '-other');
      const f = path.join(tmp, 'x.tsbuildinfo');
      fs.writeFileSync(f, bi([nestedRoot + '/A.ets', oldRoot() + '/B.ets']));
      expect(JSON.parse(readMapped(f)!).program.fileNames).to.deep.equal([
        nestedTarget + '/A.ets', newRoot() + '/B.ets'
      ]);
    });
    it('translates diagnostic and related file paths while preserving message text and offsets', () => {
      rotationMap.set(oldRoot(), newRoot());
      const f = path.join(tmp, 'x.tsbuildinfo');
      const oldFile = oldRoot() + '/Index.ets';
      const newFile = newRoot() + '/Index.ets';
      const diagText = `Property 'val' does not exist (see ${oldFile})`;
      const diagnostic = { file: oldFile, start: 12, messageText: diagText, relatedInformation: [{ file: oldFile }] };
      const info = bi([oldFile], {
        semanticDiagnosticsPerFile: [[1, [diagnostic]]],
        arktsLinterDiagnosticsPerFile: [[1, [diagnostic]]]
      });
      fs.writeFileSync(f, info);
      const out = JSON.parse(readMapped(f)!).program;
      const expected = { ...diagnostic, file: newFile, relatedInformation: [{ file: newFile }] };
      expect(out.fileNames).to.deep.equal([newFile]);
      expect(out.semanticDiagnosticsPerFile).to.deep.equal([[1, [expected]]]);
      expect(out.arktsLinterDiagnosticsPerFile).to.deep.equal([[1, [expected]]]);
      expect(fs.readFileSync(f, 'utf8')).to.equal(info);
    });
  });

  describe('readPackageName', () => {
    it('reads the name from oh-package.json5', () => {
      const root = path.join(tmp, 'lib1');
      fs.mkdirSync(root);
      fs.writeFileSync(path.join(root, 'oh-package.json5'), '{"name":"lib1","version":"1.0.0"}');
      expect(readPackageName(root)).to.equal('lib1');
    });
    it('returns undefined when no manifest exists', () => {
      const root = path.join(tmp, 'empty');
      fs.mkdirSync(root);
      expect(readPackageName(root)).to.equal(undefined);
    });
  });

  describe('findUniqueCurrentRoot', () => {
    it('returns the single existing candidate', () => {
      const store = path.join(tmp, '.ohpm');
      const cand = path.join(store, 'lib1@new', 'oh_modules', 'lib1');
      fs.mkdirSync(cand, { recursive: true });
      expect(findUniqueCurrentRoot(store, 'lib1@old=', '/oh_modules/lib1', 'lib1')).to.equal(cand);
    });
    it('rejects when multiple candidates exist', () => {
      const store = path.join(tmp, '.ohpm');
      fs.mkdirSync(path.join(store, 'lib1@new1', 'oh_modules', 'lib1'), { recursive: true });
      fs.mkdirSync(path.join(store, 'lib1@new2', 'oh_modules', 'lib1'), { recursive: true });
      expect(findUniqueCurrentRoot(store, 'lib1@old=', '/oh_modules/lib1', 'lib1')).to.equal(undefined);
    });
    it('rejects when no candidate exists', () => {
      const store = path.join(tmp, '.ohpm');
      fs.mkdirSync(store);
      expect(findUniqueCurrentRoot(store, 'lib1@old=', '/oh_modules/lib1', 'lib1')).to.equal(undefined);
    });
    it('ignores entries of a different package identity', () => {
      const store = path.join(tmp, '.ohpm');
      fs.mkdirSync(path.join(store, 'lib2@new', 'oh_modules', 'lib2'), { recursive: true });
      expect(findUniqueCurrentRoot(store, 'lib1@old=', '/oh_modules/lib1', 'lib1')).to.equal(undefined);
    });
  });

  describe('detectRotation admission', () => {
    function setupStore(newEntry: string | null, newName: string): string {
      const buildDir = path.join(tmp, 'build');
      fs.mkdirSync(buildDir);
      const store = path.join(tmp, 'oh_modules', '.ohpm');
      fs.mkdirSync(store, { recursive: true });
      if (newEntry) {
        const root = path.join(store, newEntry, 'oh_modules', 'lib1');
        fs.mkdirSync(root, { recursive: true });
        fs.writeFileSync(path.join(root, 'oh-package.json5'), JSON.stringify({ name: newName, version: '1.0.0' }));
      }
      const bi = path.join(buildDir, 'x.tsbuildinfo');
      fs.writeFileSync(bi, JSON.stringify({ program: { fileNames: [OLD_ROOT_REL + '/Index.ets'] } }));
      compilerOptions.tsBuildInfoFile = bi;
      return store;
    }

    it('maps a vanished root to a unique same-name candidate', () => {
      setupStore('lib1@new=', 'lib1');
      detectRotation();
      expect(rotationMap.size).to.equal(1);
      const [oldRoot, newRoot] = Array.from(rotationMap.entries())[0];
      expect(oldRoot).to.contain('.ohpm/lib1@old=/oh_modules/lib1');
      expect(newRoot).to.contain('.ohpm/lib1@new=/oh_modules/lib1');
    });
    it('maps nested files when their old store vanished with the outer package', () => {
      const store = setupStore('lib1@new=', 'lib1');
      const nested = '/oh_modules/.ohpm/inner@v/oh_modules/inner/Index.ets';
      const nestedFile = path.join(store, 'lib1@new=', 'oh_modules', 'lib1') + nested;
      fs.mkdirSync(path.dirname(nestedFile), { recursive: true });
      fs.writeFileSync(nestedFile, 'export interface Value {}');
      const bi = compilerOptions.tsBuildInfoFile!;
      fs.writeFileSync(bi, JSON.stringify({ program: { fileNames: [
        OLD_ROOT_REL + '/Index.ets', OLD_ROOT_REL + nested
      ] } }));
      detectRotation();
      expect(rotationMap.size).to.equal(1);
      expect(JSON.parse(readMapped(bi)!).program.fileNames).to.deep.equal([
        OLD_ROOT_REL.replace('lib1@old=', 'lib1@new=') + '/Index.ets',
        OLD_ROOT_REL.replace('lib1@old=', 'lib1@new=') + nested
      ]);
    });
    for (const variant of ['', '.linter']) {
      for (const targetFirst of [false, true]) {
        it(`rejects nested path collisions in ${variant || 'main'} with targetFirst=${targetFirst}`, () => {
          const store = setupStore('lib1@new=', 'lib1');
          const nested = '/oh_modules/.ohpm/inner@v/oh_modules/inner/Index.ets';
          const nestedFile = path.join(store, 'lib1@new=', 'oh_modules', 'lib1') + nested;
          fs.mkdirSync(path.dirname(nestedFile), { recursive: true });
          fs.writeFileSync(nestedFile, 'export interface Value {}');
          const bi = compilerOptions.tsBuildInfoFile!;
          const names = [OLD_ROOT_REL + nested, OLD_ROOT_REL.replace('lib1@old=', 'lib1@new=') + nested];
          if (targetFirst) {
            names.reverse();
          }
          const info = JSON.stringify({ program: { fileNames: [OLD_ROOT_REL + '/Index.ets', ...names] } });
          fs.writeFileSync(bi + variant, info);
          detectRotation();
          expect(rotationMap.size).to.equal(0);
          expect(readMapped(bi + variant)).to.equal(info);
        });
      }
    }
    it('does not map when the old root is still present', () => {
      const store = setupStore('lib1@new=', 'lib1');
      fs.mkdirSync(path.join(store, 'lib1@old=', 'oh_modules', 'lib1'), { recursive: true });
      detectRotation();
      expect(rotationMap.size).to.equal(0);
    });
    it('does not map when the candidate is not unique', () => {
      const store = setupStore('lib1@new1=', 'lib1');
      fs.mkdirSync(path.join(store, 'lib1@new2=', 'oh_modules', 'lib1'), { recursive: true });
      fs.writeFileSync(path.join(store, 'lib1@new2=', 'oh_modules', 'lib1', 'oh-package.json5'),
        JSON.stringify({ name: 'lib1', version: '1.0.0' }));
      detectRotation();
      expect(rotationMap.size).to.equal(0);
    });
    it('does not map when the candidate package name differs', () => {
      setupStore('lib1@new=', 'another');
      detectRotation();
      expect(rotationMap.size).to.equal(0);
    });
    it('does not map when there is no candidate', () => {
      setupStore(null, 'lib1');
      detectRotation();
      expect(rotationMap.size).to.equal(0);
    });
    it('abandons many-to-one mappings (two old versions collapse onto one new root)', () => {
      const buildDir = path.join(tmp, 'build');
      fs.mkdirSync(buildDir);
      const store = path.join(tmp, 'oh_modules', '.ohpm');
      const newRoot = path.join(store, 'lib1@new=', 'oh_modules', 'lib1');
      fs.mkdirSync(newRoot, { recursive: true });
      fs.writeFileSync(path.join(newRoot, 'oh-package.json5'), JSON.stringify({ name: 'lib1', version: '1.0.0' }));
      const bi = path.join(buildDir, 'x.tsbuildinfo');
      fs.writeFileSync(bi, JSON.stringify({ program: { fileNames: [
        '../oh_modules/.ohpm/lib1@old1=/oh_modules/lib1/Index.ets',
        '../oh_modules/.ohpm/lib1@old2=/oh_modules/lib1/Index.ets'
      ] } }));
      compilerOptions.tsBuildInfoFile = bi;
      detectRotation();
      // Both vanished old roots would map to the same lib1@new=, duplicating file identity in the buildinfo;
      // the conflicting mappings are abandoned so the builder falls back to invalidation.
      expect(rotationMap.size).to.equal(0);
    });
    it('rejects only the mapping that collides with an existing .linter file path', () => {
      const store = setupStore('lib1@new=', 'lib1');
      const otherRoot = path.join(store, 'lib2@new=', 'oh_modules', 'lib2');
      fs.mkdirSync(otherRoot, { recursive: true });
      fs.writeFileSync(path.join(otherRoot, 'oh-package.json5'), JSON.stringify({ name: 'lib2' }));
      const bi = compilerOptions.tsBuildInfoFile!;
      fs.writeFileSync(bi, JSON.stringify({ program: { fileNames: [
        OLD_ROOT_REL + '/Index.ets',
        '../oh_modules/.ohpm/lib2@old=/oh_modules/lib2/Index.ets'
      ] } }));
      fs.writeFileSync(bi + '.linter', JSON.stringify({ program: { fileNames: [
        OLD_ROOT_REL + '/Index.ets',
        OLD_ROOT_REL.replace('lib1@old=', 'lib1@new=') + '/Index.ets'
      ] } }));
      detectRotation();
      expect(rotationMap.size).to.equal(1);
      expect(Array.from(rotationMap.values())[0]).to.contain('lib2@new=');
    });
    it('emits decision events and detection dotting for map, skip and abandon', () => {
      const messages: string[] = [];
      const dots: string[] = [];
      const makeEvent = (name: string): any => {
        messages.push(name);
        return { createEvent: (n: string) => makeEvent(n), start: () => {}, stop: () => {}, setTotalTime: () => {} };
      };
      const parentEvent: any = {
        createEvent: (n: string) => makeEvent(n), start: () => {}, stop: () => {}, setTotalTime: () => {}
      };
      // PerformanceDotting is a getter-only export; stub its methods on the namespace object instead.
      const dotting = (ts as any).PerformanceDotting;
      const savedStart = dotting.startAdvanced;
      const savedStop = dotting.stopAdvanced;
      dotting.startAdvanced = (n: string) => dots.push('start:' + n);
      dotting.stopAdvanced = (n: string) => dots.push('stop:' + n);
      try {
        const store = setupStore('lib1@new=', 'lib1');
        // Vanished root paired with the unique candidate: check/vanished/map/summary events + dotting pair.
        detectRotation(parentEvent);
        expect(messages).to.include('ohpm rotation check: 1 previous root(s)');
        expect(messages).to.include('ohpm rotation: lib1@old= vanished on disk');
        expect(messages).to.include('ohpm rotation map: lib1@old= -> lib1@new=');
        expect(messages).to.include('ohpm rotation: 1 root(s) mapped');
        expect(dots).to.deep.equal(['start:ohpmRotationDetection', 'stop:ohpmRotationDetection']);
        // A second candidate makes the pairing ambiguous: skip event, no mapping.
        messages.length = 0;
        dots.length = 0;
        fs.mkdirSync(path.join(store, 'lib1@new2=', 'oh_modules', 'lib1'), { recursive: true });
        fs.writeFileSync(path.join(store, 'lib1@new2=', 'oh_modules', 'lib1', 'oh-package.json5'),
          JSON.stringify({ name: 'lib1', version: '1.0.0' }));
        detectRotation(parentEvent);
        expect(messages).to.include('ohpm rotation skip: lib1@old= no unique candidate');
        expect(messages).to.include('ohpm rotation: 0 root(s) mapped');
        // Many-to-one collapse: both conflicting mappings abandoned with collision events.
        messages.length = 0;
        dots.length = 0;
        fs.rmSync(path.join(store, 'lib1@new2='), { recursive: true, force: true });
        const bi = compilerOptions.tsBuildInfoFile!;
        fs.writeFileSync(bi, JSON.stringify({ program: { fileNames: [
          '../oh_modules/.ohpm/lib1@old1=/oh_modules/lib1/Index.ets',
          '../oh_modules/.ohpm/lib1@old2=/oh_modules/lib1/Index.ets'
        ] } }));
        detectRotation(parentEvent);
        const abandons = messages.filter((m: string) => m.startsWith('ohpm rotation abandon:'));
        expect(abandons).to.have.lengthOf(2);
        expect(abandons.every((m: string) => m.includes('buildinfo path collision'))).to.equal(true);
        expect(messages).to.include('ohpm rotation: 0 root(s) mapped');
      } finally {
        dotting.startAdvanced = savedStart;
        dotting.stopAdvanced = savedStop;
      }
    });
    it('does nothing without a buildinfo file', () => {
      compilerOptions.tsBuildInfoFile = path.join(tmp, 'absent.tsbuildinfo');
      detectRotation();
      expect(rotationMap.size).to.equal(0);
    });
  });

  describe('collectPreviousPackageRoots', () => {
    it('extracts and dedups package roots from buildinfo fileNames', () => {
      const buildDir = path.join(tmp, 'build');
      fs.mkdirSync(buildDir);
      const bi = path.join(buildDir, 'x.tsbuildinfo');
      fs.writeFileSync(bi, JSON.stringify({ program: { fileNames: [
        '../oh_modules/.ohpm/lib1@v/oh_modules/lib1/A.ets',
        '../oh_modules/.ohpm/lib1@v/oh_modules/lib1/B.ets',
        './Gen0.ets'
      ] } }));
      compilerOptions.tsBuildInfoFile = bi;
      const roots = collectPreviousPackageRoots();
      expect(roots.size).to.equal(1);
      expect(Array.from(roots)[0]).to.contain('.ohpm/lib1@v/oh_modules/lib1');
    });
    it('returns an empty set without a buildinfo file', () => {
      compilerOptions.tsBuildInfoFile = path.join(tmp, 'absent.tsbuildinfo');
      expect(collectPreviousPackageRoots().size).to.equal(0);
    });
    it('handles scoped and nested .ohpm roots', () => {
      const buildDir = path.join(tmp, 'build');
      fs.mkdirSync(buildDir);
      const bi = path.join(buildDir, 'x.tsbuildinfo');
      fs.writeFileSync(bi, JSON.stringify({ program: { fileNames: [
        '../oh_modules/.ohpm/@ohos+lib@1.0.0/oh_modules/@ohos/lib/Index.ets',
        '../oh_modules/.ohpm/outer@v/oh_modules/outer/oh_modules/.ohpm/inner@v/oh_modules/inner/X.ets'
      ] } }));
      compilerOptions.tsBuildInfoFile = bi;
      const roots = Array.from(collectPreviousPackageRoots());
      expect(roots.some((r: string) => r.includes('@ohos+lib@1.0.0'))).to.equal(true);
      expect(roots.some((r: string) => r.includes('inner@v'))).to.equal(true);
    });
    it('memoizes roots by (path, mtime, size) and returns the cached set on a hit', () => {
      const buildDir = path.join(tmp, 'build');
      fs.mkdirSync(buildDir);
      const bi = path.join(buildDir, 'x.tsbuildinfo');
      fs.writeFileSync(bi, JSON.stringify({ program: { fileNames: [
        '../oh_modules/.ohpm/lib1@v/oh_modules/lib1/A.ets'
      ] } }));
      compilerOptions.tsBuildInfoFile = bi;
      const first = collectPreviousPackageRoots();
      const second = collectPreviousPackageRoots();
      // A memo hit returns the very same Set reference (no re-read/re-parse).
      expect(second).to.equal(first);
      expect(second.size).to.equal(1);
    });
    it('invalidates the memo and recomputes when the buildinfo content changes', () => {
      const buildDir = path.join(tmp, 'build');
      fs.mkdirSync(buildDir);
      const bi = path.join(buildDir, 'x.tsbuildinfo');
      fs.writeFileSync(bi, JSON.stringify({ program: { fileNames: [
        '../oh_modules/.ohpm/lib1@v/oh_modules/lib1/A.ets'
      ] } }));
      compilerOptions.tsBuildInfoFile = bi;
      const first = collectPreviousPackageRoots();
      expect(first.size).to.equal(1);
      // Rewrite with different content (different size/mtime) so the memo key changes.
      fs.writeFileSync(bi, JSON.stringify({ program: { fileNames: [
        '../oh_modules/.ohpm/lib1@v/oh_modules/lib1/A.ets',
        '../oh_modules/.ohpm/lib2@v/oh_modules/lib2/B.ets'
      ] } }));
      const second = collectPreviousPackageRoots();
      expect(second).to.not.equal(first);
      expect(second.size).to.equal(2);
    });
  });

  describe('applyRotationAfterDetection', () => {
    const oldRoot = '/p/oh_modules/.ohpm/lib1@old=/oh_modules/lib1';
    const newRoot = '/p/oh_modules/.ohpm/lib1@new=/oh_modules/lib1';
    // Clear the module-global caches before each case so absolute-size assertions are closed even when this
    // suite shares the process with others (the afterEach alone leaves the first case inheriting prior state).
    beforeEach(() => {
      filesBuildInfo.clear();
      fileCache.clear();
      fileExistsCache.clear();
      dirExistsCache.clear();
    });
    afterEach(() => {
      projectConfig.compileHar = false;
      projectConfig.compileShared = false;
      filesBuildInfo.clear();
      fileCache.clear();
      fileExistsCache.clear();
      dirExistsCache.clear();
    });

    it('does nothing when the mapping is empty', () => {
      fileCache.set('a', 'b');
      fileExistsCache.set('a', true);
      dirExistsCache.set('a', true);
      applyRotationAfterDetection();
      expect(fileCache.size).to.equal(1);
      expect(fileExistsCache.size).to.equal(1);
      expect(dirExistsCache.size).to.equal(1);
    });
    it('clears file/existence caches and prunes old-root reference entries', () => {
      rotationMap.set(oldRoot, newRoot);
      fileCache.set('a', 'b');
      fileExistsCache.set('a', true);
      dirExistsCache.set('a', true);
      cache[oldRoot + '/A.ets'] = { mtimeMs: 0, children: [], parent: [], error: false };
      cache['/proj/Gen0.ets'] = { mtimeMs: 0, children: [], parent: [], error: false };
      applyRotationAfterDetection();
      expect(fileCache.size).to.equal(0);
      expect(fileExistsCache.size).to.equal(0);
      expect(dirExistsCache.size).to.equal(0);
      expect(cache[oldRoot + '/A.ets']).to.equal(undefined);
      expect(cache['/proj/Gen0.ets']).to.not.equal(undefined);
      delete cache['/proj/Gen0.ets'];
    });
    it('prunes only the rotated package, not prefix-sharing sibling packages', () => {
      const root = '/p/oh_modules/.ohpm/lib1@v/oh_modules/lib1';
      rotationMap.set(root, '/p/oh_modules/.ohpm/lib1@new/oh_modules/lib1');
      cache[root + '/A.ets'] = { mtimeMs: 0, children: [], parent: [], error: false };
      cache[root + '-extra/B.ets'] = { mtimeMs: 0, children: [], parent: [], error: false };
      cache[root + '0/C.ets'] = { mtimeMs: 0, children: [], parent: [], error: false };
      applyRotationAfterDetection();
      expect(cache[root + '/A.ets']).to.equal(undefined);
      expect(cache[root + '-extra/B.ets']).to.not.equal(undefined);
      expect(cache[root + '0/C.ets']).to.not.equal(undefined);
      delete cache[root + '-extra/B.ets'];
      delete cache[root + '0/C.ets'];
    });
    it('re-reads HAR filesBuildInfo when compileHar is set', () => {
      rotationMap.set(oldRoot, newRoot);
      projectConfig.compileHar = true;
      const buildDir = path.join(tmp, 'build');
      fs.mkdirSync(buildDir);
      const bi = path.join(buildDir, 'x.tsbuildinfo');
      fs.writeFileSync(bi, JSON.stringify({ program: { fileNames: ['./A.ets'], fileInfos: ['v1'] } }));
      compilerOptions.tsBuildInfoFile = bi;
      filesBuildInfo.set('stale', 'old');
      applyRotationAfterDetection();
      expect(filesBuildInfo.has('stale')).to.equal(false);
      expect(filesBuildInfo.size).to.be.greaterThan(0);
    });
  });

  describe('buildInfoWriteFile atomic write', () => {
    it('writes buildinfo via temp+rename with no leftover temp file', () => {
      const f = path.join(tmp, 'out.tsbuildinfo');
      buildInfoWriteFile(f, 'payload', false);
      expect(fs.readFileSync(f, 'utf-8')).to.equal('payload');
      const leftovers = fs.readdirSync(tmp).filter((n: string) => n.endsWith('.tmp'));
      expect(leftovers.length).to.equal(0);
    });
  });
});
