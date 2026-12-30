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

'use strict';
const fs = require('fs');
const path = require('path');

// Default to the new layout when neither candidate is available.
function selectDirectory(preferred, legacy, available) {
  return available(preferred) || !available(legacy) ? preferred : legacy;
}

// Node versions before 14.17 ignore the throwIfNoEntry option.
function getFileStat(file) {
  try {
    return fs.statSync(file);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      return undefined;
    }
    throw error;
  }
}

function hasDirectory(root, subdir) {
  return getFileStat(path.join(root, subdir))?.isDirectory();
}

function hasFile(root, file) {
  return getFileStat(path.join(root, file))?.isFile();
}

// Select each toolchain as a whole so individual tools cannot mix SDK versions.
function getStaticSdkDirectory(sdkRoot, available = root => hasDirectory(root, 'build-tools')) {
  return selectDirectory(path.resolve(sdkRoot, 'ats'), path.resolve(sdkRoot, 'ets', 'static'), available);
}

function getCompilePluginPath(dynamicRoot) {
  return path.join(dynamicRoot, 'build-tools/ets-loader/compile_plugin.js');
}

function getInteropManagerPath(dynamicRoot) {
  return path.join(dynamicRoot, 'build-tools/ets-loader/lib/fast_build/ark_compiler/interop/interop_manager.js');
}

// Both loader variants ship compile_plugin.js. Only the interop variant ships the manager.
function getDynamicSdkDirectory(sdkRoot) {
  const ets = path.resolve(sdkRoot, 'ets');
  return selectDirectory(ets, path.join(ets, 'dynamic'),
    root => getFileStat(getCompilePluginPath(root))?.isFile() && getFileStat(getInteropManagerPath(root))?.isFile());
}

// The dynamic loader may be installed before the interop declarations migrate.
function getInteropApiDirectory(sdkRoot) {
  const ets = path.resolve(sdkRoot, 'ets');
  const preferred = path.join(ets, 'build-tools/interop');
  const legacy = path.join(ets, 'dynamic/build-tools/interop');
  const directories = ['api', 'arkts', 'kits', 'component'];
  const missing = directories.some(dir => hasDirectory(legacy, dir) && !hasDirectory(preferred, dir));
  return missing ? legacy : preferred;
}

function getStaticDriverTools(sdkHome) {
  const sdkRoot = path.join(sdkHome, 'default', 'openharmony');
  const driver = 'build-tools/driver/build-system/dist/entry.js';
  const disassembler = 'build-tools/ets2panda/bin/ark_disasm';
  const hasDriver = root => hasFile(root, driver);
  // Prefer a complete pair. Driver-only callers may supply their own disassembler.
  let root = getStaticSdkDirectory(sdkRoot, dir => hasDriver(dir) && hasFile(dir, disassembler));
  if (!hasDriver(root)) {
    root = getStaticSdkDirectory(sdkRoot, hasDriver);
  }
  return { driver: path.join(root, driver), disassembler: path.join(root, disassembler) };
}

function getStaticDriverPath(sdkHome) {
  return getStaticDriverTools(sdkHome).driver;
}

module.exports = {
  hasDirectory,
  hasFile,
  getStaticSdkDirectory,
  getDynamicSdkDirectory,
  getCompilePluginPath,
  getInteropManagerPath,
  getInteropApiDirectory,
  getStaticDriverTools,
  getStaticDriverPath
};
