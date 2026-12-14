/*
 * Copyright (c) 2024 Huawei Device Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use rollupObject file except in compliance with the License.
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

import mocha from 'mocha';
import fs from 'fs';
import os from 'os';
import sinon from 'sinon';
import { expect } from 'chai';
import path from "path";

import { getEtsSdkDirPathFromEnv, setEntryArrayForObf, projectConfig, setStartupPagesForObf } from '../../main';
import { getEtsSdkDirPath } from '../../lib/utils';

mocha.describe('test main file api', function () {
    mocha.it('1-1: test setEntryArrayForObf', function () {
        const entryFile1 = 'pages/mainPage';
        const entryFile2 = 'worker';
        const entryFile3 = 'Worker';
        const entryFile4 = 'index';
        const entryFile5 = '';
        projectConfig.entryArrayForObf = [];
        setEntryArrayForObf(entryFile1);
        setEntryArrayForObf(entryFile2, entryFile3);
        setEntryArrayForObf(entryFile4);
        setEntryArrayForObf(entryFile5);
        expect(projectConfig.entryArrayForObf[0]).to.equal('pages/mainPage');
        expect(projectConfig.entryArrayForObf[1]).to.equal('worker/Worker');
        expect(projectConfig.entryArrayForObf[2]).to.equal('index');
        expect(projectConfig.entryArrayForObf[3]).to.equal('');
    });

    mocha.it('1-2: test setStartupPagesForObf withTask', function () {
        projectConfig.aceModuleJsonPath = path.join(__dirname, '../../test/ark_compiler_ut/testdata/obfuscation/collectEntryFile/ark_module.json');
        projectConfig.aceProfilePath =  path.join(__dirname, '../../test/ark_compiler_ut/testdata/obfuscation/collectEntryFile');
        projectConfig.entryArrayForObf = [];
        setStartupPagesForObf(projectConfig);
        expect(projectConfig.entryArrayForObf[0]).to.equal('pages/mainPage');
        expect(projectConfig.entryArrayForObf[1]).to.equal('pages/test0');
        expect(projectConfig.entryArrayForObf[2]).to.equal('pages/test1');
        expect(projectConfig.entryArrayForObf[3]).to.equal('pages/test2');
    });

    mocha.it('1-2: test setStartupPagesForObf noTask', function () {
        projectConfig.aceModuleJsonPath = path.join(__dirname, '../../test/ark_compiler_ut/testdata/obfuscation/collectEntryFile/ark_module_noTask.json');
        projectConfig.aceProfilePath =  path.join(__dirname, '../../test/ark_compiler_ut/testdata/obfuscation/collectEntryFile_noTask');
        projectConfig.entryArrayForObf = [];
        setStartupPagesForObf(projectConfig);
        expect(projectConfig.entryArrayForObf.includes('pages/mainPage')).be.false;
        expect(projectConfig.entryArrayForObf.includes('pages/test0')).be.false;
        expect(projectConfig.entryArrayForObf.includes('pages/test1')).be.false;
        expect(projectConfig.entryArrayForObf.includes('pages/test2')).be.false;
    });
});

mocha.describe('ArkUI-X ETS SDK directory selection', function () {
    const loaderEtsRoot = path.resolve(path.dirname(require.resolve('../../main')), '../..');
    let sdkRoot: string;
    let arkUIXEtsRoot: string;
    let envStub: sinon.SinonStub;

    mocha.beforeEach(function () {
        sdkRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arkui-x-sdk-'));
        arkUIXEtsRoot = path.join(sdkRoot, 'openharmony', 'ets');
        envStub = sinon.stub(process, 'env').value({
            ...process.env,
            isCrossplatform: 'true',
            arkUIXSdkRootPath: sdkRoot
        });
    });

    mocha.afterEach(function () {
        envStub.restore();
        fs.rmSync(sdkRoot, { recursive: true, force: true });
    });

    function expectSdkDirectories(expectedEtsRoot: string): void {
        const config = {
            isCrossplatform: process.env.isCrossplatform === 'true',
            arkUIXSdkRootPath: process.env.arkUIXSdkRootPath
        };
        for (const subDir of ['api', 'arkts', 'kits']) {
            const expected = path.join(expectedEtsRoot, subDir);
            expect(getEtsSdkDirPathFromEnv(subDir)).to.equal(expected);
            expect(getEtsSdkDirPath(subDir, config, '../../../')).to.equal(expected);
        }
    }

    mocha.it('2-1: uses the loader SDK for an older ArkUI-X SDK without openharmony/ets', function () {
        expectSdkDirectories(loaderEtsRoot);
    });

    mocha.it('2-2: uses the ArkUI-X SDK for every subdirectory when openharmony/ets exists', function () {
        fs.mkdirSync(path.join(arkUIXEtsRoot, 'api'), { recursive: true });
        expectSdkDirectories(arkUIXEtsRoot);
    });

    mocha.it('2-3: uses the loader SDK when openharmony/ets is a regular file', function () {
        fs.mkdirSync(path.dirname(arkUIXEtsRoot));
        fs.writeFileSync(arkUIXEtsRoot, '');
        expectSdkDirectories(loaderEtsRoot);
    });

    mocha.it('2-4: uses the loader SDK for a non-cross-platform build', function () {
        fs.mkdirSync(arkUIXEtsRoot, { recursive: true });
        process.env.isCrossplatform = 'false';
        expectSdkDirectories(loaderEtsRoot);
    });
});
