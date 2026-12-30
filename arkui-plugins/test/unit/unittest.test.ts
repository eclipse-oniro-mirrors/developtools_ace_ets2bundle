/*
 * Copyright (C) 2025 Huawei Device Co., Ltd.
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

const fs = require('fs');
const path = require('path');
const { parseSdkConfig } = require('../sdk_config');
import * as m from './model';
import {extractErrorWarningBlocks, LookingFor} from '../utils/parse-string';

function changePathToAbsPath(p) {
    return path.resolve(p);
}

// JSON 文件路径
const jsonFilePath = path.join(__dirname, '../demo/localtest/unit_config_template.json');
const unitPath = path.join(__dirname, '../demo/localtest/entry/src/main/ets/unit');
const mainPagesPath = path.resolve(__dirname, '../demo/localtest/entry/src/main/resources/base/profile/main_pages.json');
const testEtsPage = path.join(__dirname, '../demo/localtest/entry/src/main/ets/unit/main_pages_entry_check');
const configFile = './test_config_all.json';
const mainPagesName = 'main_pages_entry_check';

let TEST_DATA = {};
let mainPagesContent = { src: [] };
const TIMEOUT_MS = 100000;
const JEST_TIMEOUT_MS = 1000000;

try {
    // 读取 JSON 文件内容
    const data = fs.readFileSync(jsonFilePath, 'utf8');
    const jsonData = parseSdkConfig(data);

    // moduleRootPath
    if (jsonData.moduleRootPath) {
        jsonData.moduleRootPath = changePathToAbsPath(jsonData.moduleRootPath);
    }

    // sourceRoots
    if (jsonData.sourceRoots) {
        jsonData.sourceRoots = jsonData.sourceRoots.map((file) => changePathToAbsPath(file));
    }

    // loaderOutPath
    if (jsonData.loaderOutPath) {
        jsonData.loaderOutPath = changePathToAbsPath(jsonData.loaderOutPath);
    }

    // cachePath
    if (jsonData.cachePath) {
        jsonData.cachePath = changePathToAbsPath(jsonData.cachePath);
    }

    // appModuleJsonPath
    if (jsonData.aceModuleJsonPath) {
        jsonData.aceModuleJsonPath = changePathToAbsPath(jsonData.aceModuleJsonPath);
    }

    // codeRootPath
    if (jsonData.codeRootPath) {
        jsonData.codeRootPath = changePathToAbsPath(jsonData.codeRootPath);
    }

    TEST_DATA = jsonData;
}
catch (error) {
    console.error('处理 JSON 文件时出错:', error);
}

const BUILDER_SCRIPT = process.env['BUILDER_SCRIPT'];
const { exec } = require('child_process');

/**
 * Runs a Node.js script and captures its output logs.
 * @param {string} scriptPath - Path to the script file to execute
 * @param {number} [timeoutMs=10000] - Maximum execution time in milliseconds
 * @returns {Promise<{logs: string}>} Promise that resolves with combined stdout/stderr logs
 * @throws {Error} Throws if process times out or encounters an error
 */
function getMainPages(etsPath: string, fileName: string) {
    if (!fs.existsSync(etsPath)) {
        return [];
    }
    const parent = path.basename(path.dirname(etsPath));
    const folder = path.basename(etsPath);
    return fs.readdirSync(etsPath)
        .filter(file => file.endsWith('.ets') && file.startsWith(`${fileName}_`))
        .map(file => {
            const fileNoExt = file.replace(/\.ets$/, "");
            return `${parent}/${folder}/${fileNoExt}`;
        });
}

function runScriptAndCheckLogs(scriptPath: string, timeoutMs: number = TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
        const process = exec(`node ${scriptPath}`, { timeout: timeoutMs }, (error, stdout, stderr) => {
            if (error && error.killed){
                return reject(new Error('Process timed out'));
            }
            const logs = (stdout + stderr).toString();
            resolve({ logs });
        });
        process.on('error', reject);
    });
}

function collectTestUnits(unitBasePath: string): Map<string, m.TestUnit> {
    const rules = new Map<string, m.TestUnit>();
    const folders = fs.readdirSync(unitBasePath, { withFileTypes: true })
        .filter(dirent => dirent.isDirectory())
        .map(dirent => dirent.name);

    for (const folderName of folders) {
        const rulePath = path.join(unitBasePath, folderName);
        const etsFiles = fs.readdirSync(rulePath)
            .filter(file => file.endsWith('.ets') && file.startsWith(`${folderName}_`))
            .map(file => path.join(rulePath, file));

        const jsonFile = path.join(rulePath, `${folderName}.json`);
        if (!fs.existsSync(jsonFile) || etsFiles.length === 0) {
            continue;
        }
        const messageData = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
        const testUnit: m.TestUnit = {
            folderName: folderName,
            etsPaths: etsFiles,
            jsonPath: jsonFile,
            demo: messageData,
        };
        rules.set(folderName, testUnit);
    }
    return rules;
}

const testUnits = collectTestUnits(unitPath);
jest.setTimeout(JEST_TIMEOUT_MS);

describe('All validation rules check', () => {
    let globalLogs = '';
    beforeAll(async () => {
        const allEtsPaths = Array.from(testUnits.values())
            .flatMap(u => u.etsPaths)
            .map(p => path.resolve(__dirname, p));

        const originMainContent = fs.readFileSync(mainPagesPath, 'utf8')
        mainPagesContent = JSON.parse(originMainContent);
        const mainPagesList: string[] = getMainPages(testEtsPage, mainPagesName);

        if (mainPagesList.length > 0) {
            const pages = mainPagesList.filter(PagesItem => !mainPagesContent.src.includes(PagesItem));
            if (pages.length > 0) {
                mainPagesContent.src.push(...pages);
                fs.writeFileSync(mainPagesPath, JSON.stringify(mainPagesContent, null, 2), 'utf8');
            }
        }

        TEST_DATA.compileFiles = allEtsPaths;
        TEST_DATA.entryFiles = allEtsPaths;
        fs.writeFileSync(configFile, JSON.stringify(TEST_DATA, null, 2), 'utf8');
        const result = await runScriptAndCheckLogs(`${BUILDER_SCRIPT} ${configFile}`);
        fs.writeFileSync(mainPagesPath, originMainContent, 'utf8');
        globalLogs = result.logs;
    });

    for (const [ folderName, test] of testUnits) {
        for (const etsPath of test.etsPaths) {
            const etsFileName = path.basename(etsPath,'.ets');
            const demo = test.demo[etsFileName];

            if (!demo) {
                throw new Error(`${folderName}: in JSON '${etsFileName}' not found`);
            }

            it(`${folderName} - ${etsFileName} should match`, () => {
                const pluginErrorLines = extractErrorWarningBlocks(globalLogs, LookingFor.ERROR);
                const pluginWarningLines = extractErrorWarningBlocks(globalLogs, LookingFor.WARNING);
                const missing: string[] = [];

                for (const { message, position } of demo.messages) {
                    const positionInfo = `${position.line}:${position.column}`;
                    const found =
                        pluginErrorLines.some(line => line.includes(message) && line.includes(positionInfo)) ||
                        pluginWarningLines.some(line => line.includes(message) && line.includes(positionInfo))
                    if (!found) {
                        missing.push(`${folderName}/${etsFileName}: ${message} ${positionInfo}`);
                    }
                }
                expect(missing).toEqual([]);
            });
        }
    }
    afterAll(() => {
        if (fs.existsSync(configFile)) fs.unlinkSync(configFile);
    });
});