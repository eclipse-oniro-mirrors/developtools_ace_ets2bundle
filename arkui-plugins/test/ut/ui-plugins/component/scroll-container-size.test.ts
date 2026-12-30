/*
 * Copyright (c) 2026 Huawei Device Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import * as fs from 'fs';
import * as path from 'path';
import { PluginContext, Plugins } from '../../../../common/plugin-context';
import { LogType } from '../../../../common/predefines';
import { uiTransform } from '../../../../ui-plugins';
import { mockBuildConfig } from '../../../utils/artkts-config';
import { runCheckedLinterCapture } from '../../../utils/checked-linter-capture';
import { getRootPath, MOCK_ENTRY_DIR_PATH } from '../../../utils/path-config';
import { PluginTester } from '../../../utils/plugin-tester';

const file = path.resolve(getRootPath(), MOCK_ENTRY_DIR_PATH, 'component', 'scroll-container-size.ets');
const config = mockBuildConfig();
config.compileFiles = [file];
const tester = new PluginTester('scroll container size', config);
const prefix = 'You are advised to initialize the width and height attributes of the ';
const reports: { message: string; level: LogType; offset: number }[] = [];

const capture: Plugins = {
    name: 'scroll-container-size',
    parsed: uiTransform().parsed,
    checked(this: PluginContext) {
        reports.length = 0;
        return runCheckedLinterCapture(
            capture.name,
            this,
            (log) => log.message.startsWith(prefix),
            (log) => reports.push({
                message: log.message,
                level: log.level,
                offset: (log.position ?? log.node.startPosition).getIndex(),
            })
        );
    },
};

function checkReports(): void {
    // The fixture is ASCII. Mark only expected warnings, at the end of each component identifier.
    const source = fs.readFileSync(file, 'utf8');
    const expected = Array.from(source.matchAll(/\b(List|Grid|WaterFlow)\(.*\/\/ warn/g), (match) => ({
        message: `${prefix}${match[1]} component.`,
        level: LogType.WARN,
        offset: match.index! + match[1].length,
    }));
    expect(expected.length).toBeGreaterThan(0);
    expect(reports.sort((a, b) => a.offset - b.offset)).toEqual(expected);
}

tester.run('check complete attribute chains', [capture], { checked: [checkReports] }, { stopAfter: 'checked' });
