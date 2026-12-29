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

const {
    getStaticSdkDirectory, getDynamicSdkDirectory, getInteropApiDirectory, getStaticDriverPath, getStaticDriverTools
} = require('../../../test/sdk_paths');
const { parseSdkConfig, staticSdk, workspace } = require('../sdk_config');

describe('SDK directory selection', () => {
    it('selects the static SDK by its build-tools directory, preferring the new layout', () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arkui-sdk-'));
        const ets = path.join(root, 'ets');
        const ats = path.join(root, 'ats');
        const legacyStatic = path.join(ets, 'static');
        try {
            expect(getStaticSdkDirectory(root)).toBe(ats);

            fs.mkdirSync(path.join(legacyStatic, 'build-tools'), { recursive: true });
            fs.mkdirSync(path.join(ats, 'api'), { recursive: true });
            expect(getStaticSdkDirectory(root)).toBe(legacyStatic);

            fs.mkdirSync(path.join(ats, 'build-tools'));
            expect(getStaticSdkDirectory(root)).toBe(ats);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it('selects the driver and disassembler together and accepts a standalone legacy driver', () => {
        const home = fs.mkdtempSync(path.join(os.tmpdir(), 'arkui-driver-'));
        const root = path.join(home, 'default/openharmony');
        const preferred = path.join(root, 'ats/build-tools');
        const legacy = path.join(root, 'ets/static/build-tools');
        const driver = 'driver/build-system/dist/entry.js';
        const disassembler = 'ets2panda/bin/ark_disasm';
        function createFile(file: string): void {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, '');
        }
        try {
            fs.mkdirSync(preferred, { recursive: true });
            createFile(path.join(legacy, driver));
            expect(getStaticDriverPath(home)).toBe(path.join(legacy, driver));

            createFile(path.join(legacy, disassembler));
            createFile(path.join(preferred, driver));
            expect(getStaticDriverTools(home)).toEqual({
                driver: path.join(legacy, driver), disassembler: path.join(legacy, disassembler)
            });
            createFile(path.join(preferred, disassembler));
            expect(getStaticDriverTools(home)).toEqual({
                driver: path.join(preferred, driver), disassembler: path.join(preferred, disassembler)
            });
        } finally {
            fs.rmSync(home, { recursive: true, force: true });
        }
    });

    it('prefers the legacy interop loader over a dynamic-only loader', () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arkui-loader-'));
        const ets = path.join(root, 'ets');
        const legacyDynamic = path.join(ets, 'dynamic');
        const loader = 'build-tools/ets-loader';
        const manager = 'lib/fast_build/ark_compiler/interop/interop_manager.js';
        try {
            expect(getDynamicSdkDirectory(root)).toBe(ets);
            for (const sdk of [ets, legacyDynamic]) {
                fs.mkdirSync(path.dirname(path.join(sdk, loader, manager)), { recursive: true });
                fs.writeFileSync(path.join(sdk, loader, 'compile_plugin.js'), '');
            }
            fs.writeFileSync(path.join(legacyDynamic, loader, manager), '');
            expect(getDynamicSdkDirectory(root)).toBe(legacyDynamic);

            fs.writeFileSync(path.join(ets, loader, manager), '');
            expect(getDynamicSdkDirectory(root)).toBe(ets);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it.each(['workspace/xts', 'staticSdk/xts', 'interopSdk/xts', '/custom/xts'])(
        'preserves XTS source paths under %s while resolving the SDK fields', (root) => {
            const project = `${root}/case_static`;
            const moduleRootPath = `${project}/entry/src/main/ets`;
            const entry = `${moduleRootPath}/entryability/EntryAbility.ets`;
            const source = {
                compileFiles: [entry], entryFiles: [entry], projectRootPath: project,
                moduleRootPath, codeRootPath: moduleRootPath
            };
            const config = parseSdkConfig(JSON.stringify({ ...source, buildSdkPath: 'staticSdk/' }));
            expect(config).toEqual({ ...source, buildSdkPath: staticSdk });
        }
    );

    it('resolves compiler options and declaration output paths in the local templates', () => {
        const options = parseSdkConfig(fs.readFileSync(
            path.resolve(__dirname, '../arktsconfig_template.json'), 'utf8')).compilerOptions;
        expect(options.baseUrl).toBe(path.join(workspace, 'developtools/ace_ets2bundle/arkui-plugins/test/dist/cache/'));
        expect(options.paths.std).toEqual([path.join(staticSdk, 'build-tools/ets2panda/lib/stdlib/std')]);
        const decl = parseSdkConfig(fs.readFileSync(
            path.resolve(__dirname, '../demo/localtest/build_decl_config_template.json'), 'utf8'));
        expect(decl.declgenV1OutPath).toBe(path.resolve(__dirname, '../demo/hello_world/declgenV1OutPath'));
    });

    it('uses one static SDK for the compiler, plugins and declarations without changing source paths', () => {
        const template = path.resolve(__dirname, '../demo/localtest/build_config_template.json');
        const data = fs.readFileSync(template, 'utf8');
        const config = parseSdkConfig(data);
        expect(config.buildSdkPath).toBe(staticSdk);
        expect(config.pandaSdkPath).toBe(path.join(staticSdk, 'build-tools/ets2panda'));
        expect(config.plugins.ui_plugin).toBe(path.join(staticSdk, 'build-tools/ui-plugins/lib/ui-plugins/index'));
        expect(config.externalApiPaths).toContain(path.join(staticSdk, 'build-tools/ets-loader/runtimeapi/api'));
        expect(config.compileFiles).toEqual(JSON.parse(data).compileFiles);
    });
});

describe('interop API paths', () => {
    const sdkRoot = path.join(workspace, 'out/sdk/ohos-sdk/linux');
    const ats = path.join(sdkRoot, 'ats');

    it('selects interop independently of the dynamic build-tools directory', () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arkui-interop-'));
        const preferred = path.join(root, 'ets/build-tools/interop');
        const legacy = path.join(root, 'ets/dynamic/build-tools/interop');
        try {
            fs.mkdirSync(path.dirname(preferred), { recursive: true });
            expect(getInteropApiDirectory(root)).toBe(preferred);

            fs.mkdirSync(path.join(legacy, 'api'), { recursive: true });
            expect(getInteropApiDirectory(root)).toBe(legacy);

            fs.mkdirSync(preferred);
            expect(getInteropApiDirectory(root)).toBe(legacy);

            fs.mkdirSync(path.join(preferred, 'api'));
            expect(getInteropApiDirectory(root)).toBe(preferred);

            fs.rmdirSync(path.join(legacy, 'api'));
            expect(getInteropApiDirectory(root)).toBe(preferred);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it.each(['arkts', 'kits', 'component'])('preserves a legacy root containing only %s', (dir) => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arkui-interop-'));
        const preferred = path.join(root, 'ets/build-tools/interop');
        const legacy = path.join(root, 'ets/dynamic/build-tools/interop');
        try {
            fs.mkdirSync(path.join(legacy, dir), { recursive: true });
            expect(getInteropApiDirectory(root)).toBe(legacy);
            fs.mkdirSync(path.join(preferred, 'api'), { recursive: true });
            expect(getInteropApiDirectory(root)).toBe(legacy);
            fs.mkdirSync(path.join(preferred, dir));
            expect(getInteropApiDirectory(root)).toBe(preferred);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it('keeps a complete legacy declaration root until the new root provides the same directories', () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arkui-interop-'));
        const preferred = path.join(root, 'ets/build-tools/interop');
        const legacy = path.join(root, 'ets/dynamic/build-tools/interop');
        try {
            for (const dir of ['api', 'arkts', 'kits', 'component']) {
                fs.mkdirSync(path.join(legacy, dir), { recursive: true });
            }
            for (const dir of ['api', 'arkts', 'kits']) {
                fs.mkdirSync(path.join(preferred, dir), { recursive: true });
                expect(getInteropApiDirectory(root)).toBe(legacy);
            }
            fs.mkdirSync(path.join(preferred, 'component'));
            expect(getInteropApiDirectory(root)).toBe(preferred);

            fs.rmdirSync(path.join(legacy, 'component'));
            fs.rmdirSync(path.join(preferred, 'component'));
            expect(getInteropApiDirectory(root)).toBe(preferred);
            fs.rmdirSync(path.join(preferred, 'kits'));
            expect(getInteropApiDirectory(root)).toBe(legacy);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it.each(['build', 'build_decl', 'unit'])('resolves the interop path in the %s template', (name) => {
        const template = path.resolve(__dirname, '../demo/localtest', name + '_config_template.json');
        const data = fs.readFileSync(template, 'utf8');
        expect(JSON.parse(data).interopApiPaths).toEqual(['interopSdk/']);
        expect(parseSdkConfig(data).interopApiPaths).toEqual([getInteropApiDirectory(sdkRoot)]);
    });

    it('resolves interop subdirectories alongside custom paths', () => {
        const config = parseSdkConfig('{"interopApiPaths":["interopSdk/api","/custom/interop"]}');
        expect(config.interopApiPaths).toEqual([path.join(getInteropApiDirectory(sdkRoot), 'api'), '/custom/interop']);
    });

    it('preserves explicit interop API paths for the split SDK', () => {
        const interopApiPaths = ['/custom/interop', '/external/interop'];
        const config = parseSdkConfig(JSON.stringify({ buildSdkPath: ats, interopApiPaths }));
        expect(config.interopApiPaths).toEqual(interopApiPaths);
    });

    it('does not add interop paths when the template omits them', () => {
        const config = parseSdkConfig('{"buildSdkPath":"staticSdk/"}');
        expect(config).not.toHaveProperty('interopApiPaths');
    });
});
