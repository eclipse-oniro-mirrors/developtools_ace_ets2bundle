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
import { projectConfig } from '../../main';

let snapshotsEnabled: boolean = false;

export function isBalanceMode(executionMode: string | undefined, shouldEmitJs: boolean | undefined): boolean {
  // Missing shouldEmitJs defaults to JS.
  return executionMode === 'balance' && shouldEmitJs === false && projectConfig.processTs === true &&
    (!projectConfig.complieHar || !!projectConfig.UseTsHar || !!projectConfig.byteCodeHar);
}

export function initializeUISnapshotMode(executionMode: string | undefined, shouldEmitJs: boolean | undefined): boolean {
  snapshotsEnabled = isBalanceMode(executionMode, shouldEmitJs) && projectConfig.compileMode === 'esmodule' &&
    process.env.compileTool === 'rollup' && process.env.watchMode !== 'true' &&
    !projectConfig.isPreview && !projectConfig.hotReload && !projectConfig.coldReload && !projectConfig.useArkoala;
  return snapshotsEnabled;
}

export function useUISemanticSnapshots(): boolean {
  return snapshotsEnabled;
}

export function resetUISnapshotMode(): void {
  snapshotsEnabled = false;
}
