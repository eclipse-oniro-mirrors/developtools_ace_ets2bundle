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

const { parseSdkConfig } = require('./sdk_config');

// JSON 文件路径
const jsonFilePath = path.join(__dirname, 'arktsconfig_template.json');
const outJsonFilePath = path.join(__dirname, 'dist/cache/arktsconfig.json');

try {
    // 读取 JSON 文件内容
    const data = fs.readFileSync(jsonFilePath, 'utf8');
    const jsonData = parseSdkConfig(data);
    const paths = jsonData.compilerOptions.paths || {};
    for (const key of Object.keys(paths)) {
        if (key.startsWith('@ohos.arkui.')) {
            paths[key] = paths[key].map(() => path.join(process.cwd(), 'dist/cache', key));
        }
    }

    // 将修改后的内容写回 JSON 文件
    fs.writeFileSync(outJsonFilePath, JSON.stringify(jsonData, null, 2), 'utf8');
} catch (error) {
    console.error('处理 JSON 文件时出错:', error);
}