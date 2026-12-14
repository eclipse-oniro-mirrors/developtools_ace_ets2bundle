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

import ts from 'typescript';
import { LogInfo, LogType } from './utils';
import { BUILDER_DECORATOR_OPTION_IS_PLACEHOLDER } from './pre_define';


export const COMPONENT_BUILDER_DECORATOR_NAME: string = 'Builder';

export function validateBuilderDecorator(
    node: ts.Identifier,
    sourceFileNode: ts.SourceFile,
    log: LogInfo[],
    decoratorName: string
): void {
    if (decoratorName !== COMPONENT_BUILDER_DECORATOR_NAME) {
        return;
    }
    const InterfaceAncestor: ts.InterfaceDeclaration | undefined = ts.findAncestor(node, ts.isInterfaceDeclaration);
    if (!InterfaceAncestor) {
        return;
    }
    validateBuilderInInterfaceDecl(node, sourceFileNode, log);
}

function validateBuilderInInterfaceDecl(
    node: ts.Identifier,
    sourceFileNode: ts.SourceFile,
    log: LogInfo[]
): void {
    const message: string = `'@Builder' decorator cannot be used with InterfaceDeclaration.`;
    log.push({
        type: LogType.WARN,
        message: message,
        pos: node.getStart(),
        fileName: sourceFileNode.fileName
    });
}

export function validateBuilderOptionsKeys(
    decoratorNode: ts.Decorator | undefined,
    log: LogInfo[]
): void {
    if (!decoratorNode || !ts.isCallExpression(decoratorNode.expression)) {
        return;
    }
    const args: readonly ts.Expression[] = decoratorNode.expression.arguments;
    if (args.length === 0 || !ts.isObjectLiteralExpression(args[0])) {
        return;
    }
    const argProperties: ts.NodeArray<ts.ObjectLiteralElementLike> = args[0].properties;
    let isPlaceholderNums: number = 0;
    let propertyName: string | undefined;
    argProperties.forEach(argProperty => {
        if (!ts.isPropertyAssignment(argProperty)) {
            return;
        }
        propertyName = ts.isIdentifier(argProperty.name) || ts.isStringLiteral(argProperty.name) ?
            argProperty.name.text : undefined;
        (propertyName === BUILDER_DECORATOR_OPTION_IS_PLACEHOLDER) && isPlaceholderNums++;
    });
    (isPlaceholderNums > 1) && validateDuplicatePlaceholderKeys(args[0], log);
}

function validateDuplicatePlaceholderKeys(
    node: ts.ObjectLiteralExpression,
    log: LogInfo[]
): void {
    log.push({
        type: LogType.ERROR,
        message: `An object literal cannot have multiple properties with the same name.`,
        pos: node.getStart(),
        code: '10905392'
    });
}
