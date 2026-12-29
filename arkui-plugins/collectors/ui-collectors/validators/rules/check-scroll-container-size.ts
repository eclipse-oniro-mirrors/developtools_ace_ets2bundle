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

import * as arkts from '@koalaui/libarkts';
import { getPerfName, performanceLog } from '../../../../common/debug';
import { LogType } from '../../../../common/predefines';
import { ChainingCallDataSource } from '../../chaining-call-data-source';
import { CallInfo } from '../../records';
import { findRootCallee } from '../../utils';
import { BaseValidator } from '../base';

export const checkScrollContainerSize = performanceLog(
    _checkScrollContainerSize,
    getPerfName([0, 0, 0, 0, 0], 'checkScrollContainerSize')
);

enum Direction {
    Vertical,
    Horizontal,
    Unknown,
}

type Attributes = Map<string, arkts.CallExpression>;
const COMPONENTS = new Set(['List', 'Grid', 'WaterFlow']);

function _checkScrollContainerSize(
    this: BaseValidator<arkts.CallExpression, CallInfo>,
    node: arkts.CallExpression
): void {
    const chain = ChainingCallDataSource.getInstance();
    if (!chain.isComplete || chain.chainingCalls[chain.chainingCalls.length - 1]?.peer !== node.peer) {
        return;
    }
    // A bare component has no parent call and therefore no metadata.rootCallInfo.
    const root = this.context?.rootCallInfo ?? this.context;
    if (!root?.annotationInfo?.hasComponentBuilder || root.structDeclInfo) {
        return;
    }
    const name = root.declName;
    if (!name || !COMPONENTS.has(name)) {
        return;
    }
    const call = chain.rootCallInfo?.call;
    if (!call || call.peer !== root.ptr) {
        return;
    }
    const identifier = findRootCallee(call.callee);
    if (!identifier || hasEffectiveSize(name, collectAttributes(chain))) {
        return;
    }
    this.report({
        node: identifier,
        position: identifier.endPosition,
        level: LogType.WARN,
        message: `You are advised to initialize the width and height attributes of the ${name} component.`,
    });
}

function collectAttributes(chain: ChainingCallDataSource): Attributes {
    const attrs: Attributes = new Map();
    // Index zero is the component. Later calls override earlier calls of the same name.
    for (let i = 1; i < chain.chainingCalls.length; i++) {
        const call = chain.chainingCalls[i];
        const info = chain.chainingCallInfos[i];
        if (info.hasReceiver) {
            collectReceiverAttributes(call, attrs);
        } else if (info.callName) {
            attrs.set(info.callName, call);
        }
    }
    return attrs;
}

function collectReceiverAttributes(call: arkts.CallExpression, attrs: Attributes): void {
    const callee = findRootCallee(call.callee);
    const decl = callee && arkts.getPeerIdentifierDecl(callee.peer);
    if (!decl || !arkts.isMethodDefinition(decl)) {
        return;
    }
    const body = decl.function.body;
    if (!body || !arkts.isBlockStatement(body)) {
        return;
    }
    // Only unconditional statements on this receiver contribute attributes.
    // Do not descend into callbacks, branches or other extension functions.
    for (const statement of body.statements) {
        if (arkts.isExpressionStatement(statement)) {
            collectThisChain(statement.expression, attrs);
        } else if (arkts.isReturnStatement(statement)) {
            collectThisChain(statement.argument, attrs);
            break;
        }
    }
}

function collectThisChain(expr: arkts.AstNode | undefined, attrs: Attributes): void {
    const calls: [string, arkts.CallExpression][] = [];
    let current = expr;
    while (current && arkts.isCallExpression(current)) {
        const member: arkts.Expression | undefined = current.callee;
        if (!member || !arkts.isMemberExpression(member) || !member.property || !arkts.isIdentifier(member.property)) {
            return;
        }
        calls.push([member.property.name, current]);
        current = member.object;
    }
    if (!current || (!arkts.isThisExpression(current) && !(arkts.isIdentifier(current) && current.isReceiver))) {
        return;
    }
    for (const [name, call] of calls.reverse()) {
        attrs.set(name, call);
    }
}

function resolveDirection(name: string, attrs: Attributes): Direction {
    const isList = name === 'List';
    const arg = attrs.get(isList ? 'listDirection' : 'layoutDirection')?.arguments[0];
    if (!arg) {
        return Direction.Vertical;
    }
    if (arkts.isNumberLiteral(arg)) {
        const value = Number(arg.value);
        const horizontal = isList ? value === 1 : value === 0 || value === 2;
        return horizontal ? Direction.Horizontal : Direction.Vertical;
    }
    if (!arkts.isMemberExpression(arg) || !arg.object || !arkts.isIdentifier(arg.object) ||
        !arg.property || !arkts.isIdentifier(arg.property)) {
        return Direction.Unknown;
    }
    const enumName = isList ? 'Axis' : name === 'Grid' ? 'GridDirection' : 'FlexDirection';
    if (arg.object.name !== enumName) {
        return Direction.Unknown;
    }
    const key = arg.property.name;
    if (isList) {
        if (key === 'Horizontal') {
            return Direction.Horizontal;
        }
        return key === 'Vertical' ? Direction.Vertical : Direction.Unknown;
    }
    if (key === 'Column' || key === 'ColumnReverse') {
        return Direction.Vertical;
    }
    return key === 'Row' || key === 'RowReverse' ? Direction.Horizontal : Direction.Unknown;
}

function hasLiteralKey(call: arkts.CallExpression | undefined, key: string): boolean {
    const arg = call?.arguments[0];
    return !!arg && arkts.isObjectExpression(arg) && !!arg.properties && arg.properties.some((prop) =>
        arkts.isProperty(prop) && !!prop.key && arkts.isIdentifier(prop.key) && prop.key.name === key
    );
}

function hasDimension(attrs: Attributes, dimension: 'width' | 'height'): boolean {
    return attrs.has(dimension) || hasLiteralKey(attrs.get('size'), dimension) ||
        hasLiteralKey(attrs.get('constraintSize'), dimension === 'height' ? 'maxHeight' : 'maxWidth');
}

function hasEffectiveSize(name: string, attrs: Attributes): boolean {
    if (attrs.has('layoutWeight')) {
        return true;
    }
    const width = hasDimension(attrs, 'width');
    const height = hasDimension(attrs, 'height');
    if (attrs.has('aspectRatio') && (width || height)) {
        return true;
    }
    const direction = resolveDirection(name, attrs);
    if (direction === Direction.Unknown) {
        return width && height;
    }
    return direction === Direction.Vertical ? height : width;
}
