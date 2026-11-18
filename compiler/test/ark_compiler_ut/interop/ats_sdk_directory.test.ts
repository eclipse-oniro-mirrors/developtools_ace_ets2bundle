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

import { expect } from 'chai';
import fs from 'fs';
import mocha from 'mocha';
import os from 'os';
import path from 'path';

const proxyquire = require('proxyquire').noCallThru();
const ENV_KEYS = ['staticInteroSDKBasePath', 'externalApiPaths', 'isFaMode'];

function toUnixPath(value: string): string {
  return value.replace(/\\/g, '/');
}

function loadManager(): any {
  return proxyquire('../../../lib/fast_build/ark_compiler/interop/interop_manager', {
    '../../../../main': { sdkConfigs: [], projectConfig: { entryObj: {} } },
    '../../../utils': { toUnixPath },
    '../utils': { isSubPathOf: (file, base) => file.startsWith(base + '/') },
    '../logger': {},
    '../error_code': {},
    '../../../compile_info': { logger: { debug: () => {} } },
    './utils': { isStaticSourceFile: () => false }
  });
}

const {
  collectSDKInfo,
  getStaticInteropSDKBasePath
} = loadManager();

function declarationPaths(basePath: string): string[] {
  return ['kits', 'api', 'arkts'].map(name =>
    toUnixPath(path.resolve(basePath, 'declaration', name)));
}

function bridgePaths(basePath: string): string[] {
  return ['kits', 'api', 'arkts'].map(name =>
    toUnixPath(path.resolve(basePath, 'bridge', name)));
}

function loadDeclfileProductor(selectedBasePath: string): any {
  class Traverser {}
  class TransformationStage {}
  const stages = { Traverser, TransformationStage };
  const sys = { useCaseSensitiveFileNames: true };
  const stubs = {
    './interop_manager': {
      FileManager: class {},
      getStaticInteropSDKBasePath: () => selectedBasePath
    },
    '../../../ets_checker': {},
    '../../../utils': { toUnixPath },
    '../../system_api/api_check_utils': {},
    '../../../process_interop_ui': { HandleUIImports: class {} },
    './run_interop_context': {},
    '../../../compile_info': { logger: {} },
    '../utils': {},
    'declgen': { stages },
    'typescript': { sys }
  };
  const standalone = proxyquire(
    '../../../lib/fast_build/ark_compiler/interop/run_declgen_standalone', stubs);
  return standalone.DeclfileProductor;
}

mocha.describe('ATS SDK directory adaptation', function () {
  let tempDir: string;
  let originalEnv: Record<string, string | undefined>;

  mocha.before(function () {
    originalEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  });

  mocha.beforeEach(function () {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ats-sdk-layout-'));
    ENV_KEYS.forEach(key => delete process.env[key]);
  });

  mocha.afterEach(function () {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  mocha.after(function () {
    ENV_KEYS.forEach(key => {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    });
  });

  function makeDir(...parts: string[]): string {
    const directory = path.join(tempDir, ...parts);
    fs.mkdirSync(directory, { recursive: true });
    return directory;
  }

  function mainBasePath(layout: 'ats' | 'static'): string {
    return path.join(tempDir, 'ets', layout, 'build-tools', 'interop');
  }

  function externalBasePath(layout: 'ats' | 'static'): string {
    return path.join(tempDir, 'external', layout, 'build-tools', 'interop');
  }

  function collect() {
    return collectSDKInfo({
      projectConfig: {
        etsLoaderPath: path.join(tempDir, 'ets', 'dynamic', 'build-tools', 'ets-loader')
      }
    });
  }

  mocha.describe('getStaticInteropSDKBasePath', function () {
    mocha.it('uses the ATS layout when its interop directory exists', function () {
      const atsBasePath = makeDir('sdk', 'ats', 'build-tools', 'interop');
      expect(getStaticInteropSDKBasePath(path.join(tempDir, 'sdk'))).to.equal(atsBasePath);
    });

    mocha.it('falls back to the legacy layout when only static exists', function () {
      makeDir('sdk', 'static', 'build-tools', 'interop');
      const sdkRoot = path.join(tempDir, 'sdk');
      expect(getStaticInteropSDKBasePath(sdkRoot))
        .to.equal(path.join(sdkRoot, 'static', 'build-tools', 'interop'));
    });

    mocha.it('keeps the legacy default when neither layout exists', function () {
      const sdkRoot = path.join(tempDir, 'missing-sdk');
      expect(getStaticInteropSDKBasePath(sdkRoot))
        .to.equal(path.join(sdkRoot, 'static', 'build-tools', 'interop'));
    });

    mocha.it('prefers ATS when both layouts exist', function () {
      const atsBasePath = makeDir('sdk', 'ats', 'build-tools', 'interop');
      makeDir('sdk', 'static', 'build-tools', 'interop');
      expect(getStaticInteropSDKBasePath(path.join(tempDir, 'sdk'))).to.equal(atsBasePath);
    });
  });

  mocha.describe('collectSDKInfo', function () {
    mocha.it('collects declarations and glue code from the ATS layout', function () {
      const atsBasePath = makeDir('ets', 'ats', 'build-tools', 'interop');
      const result = collect();
      expect([...result.staticSDKInteropDecl]).to.deep.equal(declarationPaths(atsBasePath));
      expect([...result.staticSDKGlueCodePath]).to.deep.equal(bridgePaths(atsBasePath));
    });

    mocha.it('collects declarations and glue code from the legacy layout', function () {
      const staticBasePath = makeDir('ets', 'static', 'build-tools', 'interop');
      const result = collect();
      expect([...result.staticSDKInteropDecl]).to.deep.equal(declarationPaths(staticBasePath));
      expect([...result.staticSDKGlueCodePath]).to.deep.equal(bridgePaths(staticBasePath));
    });

    mocha.it('honors an explicit static interop SDK override', function () {
      makeDir('ets', 'ats', 'build-tools', 'interop');
      const override = makeDir('custom-interop');
      process.env.staticInteroSDKBasePath = override;
      const result = collect();
      expect([...result.staticSDKInteropDecl]).to.deep.equal(declarationPaths(override));
      expect([...result.staticSDKGlueCodePath]).to.deep.equal(bridgePaths(override));
    });

    mocha.it('uses the ATS layout for external API declarations and glue code', function () {
      const mainBase = makeDir('ets', 'static', 'build-tools', 'interop');
      const externalBase = makeDir('external', 'ats', 'build-tools', 'interop');
      process.env.externalApiPaths = path.join(tempDir, 'external', 'ets');
      const result = collect();
      expect([...result.staticSDKInteropDecl]).to.have.deep.members(
        declarationPaths(mainBase).concat([toUnixPath(path.resolve(externalBase, 'declaration', 'api'))]));
      expect([...result.staticSDKGlueCodePath]).to.have.deep.members(
        bridgePaths(mainBase).concat([toUnixPath(path.resolve(externalBase, 'bridge', 'api'))]));
    });

    mocha.it('falls back to the legacy layout for external APIs', function () {
      const mainBase = makeDir('ets', 'ats', 'build-tools', 'interop');
      const externalBase = externalBasePath('static');
      process.env.externalApiPaths = path.join(tempDir, 'external', 'ets');
      const result = collect();
      expect(result.staticSDKInteropDecl.has(toUnixPath(path.resolve(externalBase, 'declaration', 'api')))).to.be.true;
      expect(result.staticSDKGlueCodePath.has(toUnixPath(path.resolve(externalBase, 'bridge', 'api')))).to.be.true;
      expect(result.staticSDKInteropDecl.has(toUnixPath(path.resolve(externalBasePath('ats'), 'declaration', 'api'))))
        .to.be.false;
      expect([...result.staticSDKInteropDecl]).to.include.members(declarationPaths(mainBase));
    });

    mocha.it('does not add external paths when externalApiPaths is unset', function () {
      makeDir('ets', 'ats', 'build-tools', 'interop');
      const result = collect();
      expect([...result.staticSDKInteropDecl]).to.have.length(3);
      expect([...result.staticSDKGlueCodePath]).to.have.length(3);
      expect([...result.staticSDKInteropDecl].every(item => !item.includes('/external/'))).to.be.true;
    });
  });

  mocha.describe('DeclfileProductor interop SDK initialization', function () {
    mocha.it('uses the selected ATS base for API, ArkTS and kit declarations', function () {
      const atsBasePath = mainBasePath('ats');
      const productor = loadDeclfileProductor(atsBasePath);
      delete process.env.isFaMode;
      productor.initInteropSdkConfig();
      const expectedPaths = [
        path.resolve(atsBasePath, 'declaration', 'api'),
        path.resolve(atsBasePath, 'declaration', 'arkts'),
        path.resolve(atsBasePath, 'declaration', 'kits')
      ];
      expect(productor.defaultSdkConfigs.map(config => config.apiPath)).to.deep.equal([
        expectedPaths, expectedPaths, expectedPaths
      ]);
      expect(productor.interopSdkConfigs).to.deep.equal(productor.defaultSdkConfigs);
    });

    mocha.it('keeps FA mode limited to the selected API declaration directory', function () {
      const staticBasePath = mainBasePath('static');
      const productor = loadDeclfileProductor(staticBasePath);
      process.env.isFaMode = 'true';
      productor.initInteropSdkConfig();
      const expectedPaths = [path.resolve(staticBasePath, 'declaration', 'api')];
      expect(productor.defaultSdkConfigs.map(config => config.apiPath)).to.deep.equal([
        expectedPaths, expectedPaths, expectedPaths
      ]);
    });
  });
});
