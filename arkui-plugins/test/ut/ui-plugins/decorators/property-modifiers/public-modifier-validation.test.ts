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

/**
 * Public-modifier validation for storage/consume decorators (check-property-modifiers).
 *
 * Migrated from entry_localstorage_check fixtures: '@LocalStoragePropRef', '@StoragePropRef' and
 * '@Consume' together with 'public' must be reported, matching Dynamic ArkTS FORBIDDEN_PUBLIC_ACCESS
 * and the ArkTS-Sta access restriction rules. @State with public and non-public storage decorators
 * must not be reported.
 */

import * as path from 'path';
import * as arkts from '@koalaui/libarkts';
import { PluginTester } from '../../../../utils/plugin-tester';
import { runCheckedLinterCapture } from '../../../../utils/checked-linter-capture';
import { mockBuildConfig, mockProjectConfig } from '../../../../utils/artkts-config';
import { getRootPath, MOCK_ENTRY_DIR_PATH } from '../../../../utils/path-config';
import { BuildConfig, PluginTestContext } from '../../../../utils/shared-types';
import { ProjectConfig, PluginContext, Plugins } from '../../../../../common/plugin-context';
import { LogInfo } from '../../../../../common/log-collector';
import { LogType } from '../../../../../common/predefines';
import { uiTransform } from '../../../../../ui-plugins';

const PROPERTY_MODIFIERS_DIR_PATH: string = 'decorators/property-modifiers';

const buildConfig: BuildConfig = mockBuildConfig();
buildConfig.compileFiles = [
    path.resolve(getRootPath(), MOCK_ENTRY_DIR_PATH, PROPERTY_MODIFIERS_DIR_PATH, 'public-modifier-validation.ets'),
];

const projectConfig: ProjectConfig = mockProjectConfig();
projectConfig.compatibleSdkVersion = 26;

const pluginTester = new PluginTester(
    'test public modifier with storage/consume decorators (Collector + validators)',
    buildConfig,
    projectConfig
);

const parsedTransform: Plugins = {
    name: 'parsedTrans',
    parsed: uiTransform().parsed
};

// Expected reports from checkPropertyModifiers for the five public storage/consume properties.
const EXPECTED_PUBLIC_MESSAGES: string[] = [
    "Property 'localPropRefValue' can not be decorated with both '@LocalStoragePropRef' and public.",
    "Property 'localStorageLinkValue' can not be decorated with both '@LocalStorageLink' and public.",
    "Property 'storagePropRefValue' can not be decorated with both '@StoragePropRef' and public.",
    "Property 'storageLinkValue' can not be decorated with both '@StorageLink' and public.",
    "Property 'consumeValue' can not be decorated with both '@Consume' and public.",
];

let capturedMessages: Array<{ message: string; level: LogType }> = [];

// Deliberately matches every "decorated with both '...' and public" report (any decorator),
// so a missing decorator in noPublicDecorators or a false positive is caught here.
function isPublicModifierReport(logItem: LogInfo): boolean {
    return logItem.message.includes('and public');
}

function capturePublicModifierReport(logItem: LogInfo): void {
    capturedMessages.push({ message: logItem.message, level: logItem.level });
}

// Runs the ui-syntax linter flow at the checked state while capturing public-modifier
// reports instead of emitting them as es2panda diagnostics.
const propertyModifiersTransform: Plugins = {
    name: 'property-modifiers-validation',
    checked(this: PluginContext): arkts.ETSModule | undefined {
        capturedMessages = [];
        return runCheckedLinterCapture(
            propertyModifiersTransform.name,
            this,
            isPublicModifierReport,
            capturePublicModifierReport
        );
    },
};

function testPublicModifierValidation(this: PluginTestContext): void {
    // Exactly the five public storage/consume properties are reported; @State with public and
    // the non-public storage properties must not be reported.
    expect(capturedMessages).toHaveLength(EXPECTED_PUBLIC_MESSAGES.length);
    expect(capturedMessages.map((item) => item.message).sort())
        .toEqual([...EXPECTED_PUBLIC_MESSAGES].sort());
    capturedMessages.forEach((item) => {
        expect(item.level).toBe(LogType.WARN);
    });
}

pluginTester.run(
    'test public modifier with storage/consume decorators (Collector + validators)',
    [parsedTransform, propertyModifiersTransform],
    {
        checked: [testPublicModifierValidation],
    },
    {
        stopAfter: 'checked',
    }
);
