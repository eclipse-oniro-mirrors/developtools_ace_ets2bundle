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
const path = require('path');
const { getStaticSdkDirectory, getInteropApiDirectory, hasDirectory, hasFile } = require('../../test/sdk_paths');

const workspace = path.resolve(__dirname, '../../../..');
const sdkRoot = path.join(workspace, 'out/sdk/ohos-sdk/linux');
const staticSdk = getArkuiSdkDirectory(sdkRoot);
const buildTools = path.join(staticSdk, 'build-tools');

// XTS and Advanced UI use the same driver, plugins and runtime declarations.
function hasArkuiTools(root) {
  const tools = path.join(root, 'build-tools');
  return hasFile(tools, 'driver/build-system/dist/entry.js') &&
    hasDirectory(tools, 'ets2panda/lib') &&
    ['es2panda', 'ark_link', 'dependency_analyzer'].every(tool => hasFile(tools, `ets2panda/bin/${tool}`)) &&
    ['ui-syntax-plugins', 'ui-plugins', 'memo-plugins'].every(plugin =>
      hasFile(tools, `ui-plugins/lib/${plugin}/index.js`)) &&
    ['api', 'kits', 'arkts'].every(dir => hasDirectory(tools, `ets-loader/runtimeapi/${dir}`));
}

function getArkuiSdkDirectory(root) {
  const selected = getStaticSdkDirectory(root, hasArkuiTools);
  // Plugin installation also uses this module before all plugin entries exist.
  return hasDirectory(selected, 'build-tools') ? selected : getStaticSdkDirectory(root);
}

function resolveTemplatePath(value) {
  if (Array.isArray(value)) {
    return value.map(resolveTemplatePath);
  }
  if (typeof value !== 'string') {
    return value;
  }
  if (value.startsWith('staticSdk/')) {
    return path.join(staticSdk, value.slice('staticSdk/'.length));
  }
  if (value.startsWith('interopSdk/')) {
    return path.join(getInteropApiDirectory(sdkRoot), value.slice('interopSdk/'.length));
  }
  if (value.startsWith('workspace/')) {
    return path.join(workspace, value.slice('workspace/'.length));
  }
  return value;
}

function resolveFields(config, fields) {
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(config, field)) {
      config[field] = resolveTemplatePath(config[field]);
    }
  }
}

// XTS source paths may start with a literal workspace/ directory.
function parseSdkConfig(data) {
  const config = JSON.parse(data);
  resolveFields(config, [
    'buildSdkPath', 'pandaSdkPath', 'abcLinkerPath', 'dependencyAnalyzerPath',
    'externalApiPaths', 'interopApiPaths', 'declgenV1OutPath'
  ]);
  if (config.plugins) {
    resolveFields(config.plugins, Object.keys(config.plugins));
  }
  if (config.compilerOptions) {
    resolveFields(config.compilerOptions, ['baseUrl']);
    const paths = config.compilerOptions.paths;
    if (paths) {
      resolveFields(paths, Object.keys(paths));
    }
  }
  return config;
}

if (require.main === module) {
  process.stdout.write(buildTools);
}

module.exports = { workspace, staticSdk, buildTools, parseSdkConfig };
