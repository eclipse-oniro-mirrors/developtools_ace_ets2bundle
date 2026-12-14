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

import * as arkts from '@koalaui/libarkts';
import * as path from 'path';
import { PluginContext, Plugins } from '../../../../common/plugin-context';
import { mockBuildConfig } from '../../../utils/artkts-config';
import { getRootPath, MOCK_ENTRY_DIR_PATH } from '../../../utils/path-config';
import { PluginTester } from '../../../utils/plugin-tester';
import { structToComponent } from '../../../utils/plugins/struct-to-component';
import { PluginTestContext } from '../../../utils/shared-types';

function collectComponents(module: arkts.BlockStatement): arkts.ClassDeclaration[] {
    const components: arkts.ClassDeclaration[] = [];
    for (const node of module.statements) {
        if (arkts.isETSModule(node)) {
            components.push(...collectComponents(node));
        } else if (arkts.isETSStructDeclaration(node) || arkts.isClassDeclaration(node)) {
            const name = node.definition.ident?.name;
            if (name === 'RootView' || name === 'NestedView') {
                components.push(node);
            }
        }
    }
    return components;
}

// Native nodes are valid only while the compiler context is alive.
function snapshotComponents(program: arkts.Program) {
    return collectComponents(program.ast).map((node) => ({
        name: node.definition.ident?.name,
        type: node.astNodeType,
        definition: node.definition.peer,
        members: node.definition.body.map((member) => member.peer),
    }));
}

export function testAbcSource(isFromABC: boolean, checkOutput: (script: string) => void): void {
    const config = mockBuildConfig();
    const file = path.resolve(getRootPath(), MOCK_ENTRY_DIR_PATH, 'component', 'abc-source-skip.ets');
    config.compileFiles = [file];
    const tester = new PluginTester(`component transformation with isFromABC=${isFromABC}`, config);
    let queries = 0;
    let before: ReturnType<typeof snapshotComponents>;
    let after: ReturnType<typeof snapshotComponents>;

    const plugin: Plugins = {
        name: structToComponent.name,
        parsed(this: PluginContext): void {
            const root = arkts.getOrUpdateGlobalContext(this.getContextPtr()!).program;
            const target = root.getExternalSources().flatMap((source) => source.programs)
                .find((program) => program.absoluteName === file);
            if (!target || typeof structToComponent.parsed !== 'function') {
                throw new Error('Cannot run the parsed component transformer on the ABC fixture');
            }

            before = snapshotComponents(target);
            const native = arkts.arktsGlobal.generatedEs2panda;
            const original = native._ProgramIsFromABC.bind(native);
            const query = jest.spyOn(native, '_ProgramIsFromABC').mockImplementation((context, program) => {
                if (program !== target.peer) {
                    return original(context, program);
                }
                queries++;
                return Number(isFromABC);
            });
            try {
                structToComponent.parsed.call(this);
                after = snapshotComponents(target);
            } finally {
                query.mockRestore();
            }
        },
    };

    function check(this: PluginTestContext): void {
        expect(queries).toBe(1);
        expect(before.map((node) => node.name)).toEqual(['RootView', 'NestedView']);
        expect(after.map((node) => node.name)).toEqual(['RootView', 'NestedView']);
        before.forEach((node, index) => {
            expect(node.type).toBe(arkts.Es2pandaAstNodeType.AST_NODE_TYPE_STRUCT_DECLARATION);
            expect(after[index].type).toBe(arkts.Es2pandaAstNodeType.AST_NODE_TYPE_CLASS_DECLARATION);
            if (isFromABC) {
                expect(after[index].definition).toBe(node.definition);
                expect(after[index].members).toEqual(node.members);
            }
        });
        checkOutput(this.scriptSnapshot ?? '');
    }

    tester.run('query once for the root and its namespace', [plugin], { checked: [check] }, { stopAfter: 'checked' });
}
