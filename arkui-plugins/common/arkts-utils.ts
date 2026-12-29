/*
 * Copyright (c) 2025 Huawei Device Co., Ltd.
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
import * as fs from 'fs';
import * as path from 'path';
import JSON5 from 'json5';
import { DeclarationCollector } from './declaration-collector';
import {
    APPLICATION_MAIN_BASE_RESOURCE_PATH,
    APPLICATION_MAIN_ETS_PATH,
    ARKUI_IMPORT_PREFIX_NAMES,
    DecoratorNames,
    LIB_UI_COMPONENTS_PATH,
    PREVIEWER_RESOURCE_SKIP_PREFIX_NAMES,
    PREVIEWER_RESOURCE_PATH,
    APIComparison,
    APIVersions,
    ARKTS_FILE_EXTENSION_LIST,
    ARKTS_SOURCE_EXTENSIONS,
    ETSGLOBAL,
} from './predefines';
import {
    ApplicationMainPages,
    ApplicationModuleConfig,
    ComponentJson,
    ConsistentResourceInfo,
    ConsistentResourceMap,
    ProjectConfig,
    UIComponents,
} from './plugin-context';
import { MetaDataCollector } from './metadata-collector';

export function expectNameInDeclarationAstNode(node: arkts.AstNode): string | undefined {
    if (arkts.isIdentifier(node)) {
        return node.name;
    }
    if (arkts.isClassDefinition(node)) {
        return node.ident?.name;
    }
    if (arkts.isClassDeclaration(node)) {
        return node.definition.ident?.name;
    }
    if (arkts.isETSStructDeclaration(node)) {
        return node.definition.ident?.name;
    }
    if (arkts.isETSModule(node)) {
        return node.ident?.name;
    }
    if (arkts.isFunctionDeclaration(node)) {
        return node.function?.id?.name;
    }
    if (arkts.isVariableDeclarator(node)) {
        const id = node.id;
        return !!id && arkts.isIdentifier(id) ? id.name : undefined;
    }
    if (arkts.isTSEnumDeclaration(node)) {
        return node.key?.name;
    }
    if (arkts.isTSInterfaceDeclaration(node)) {
        return node.id?.name;
    }
    if (arkts.isTSTypeAliasDeclaration(node)) {
        return node.id?.name;
    }
    return undefined;
}

export function isExported(program: arkts.Program | undefined, node: arkts.AstNode): boolean {
    const isSelfExported = node.isExport || node.isDefaultExport || node.hasExportAlias;
    if (!!isSelfExported) {
        return true;
    }
    const expectedName: string | undefined = expectNameInDeclarationAstNode(node);
    return !!expectedName && arkts.programLocalNameIsExported(program, expectedName);
}

export function isNamespace(node: arkts.ETSModule | arkts.ClassDeclaration): boolean {
    if (arkts.isETSModule(node)) {
        return node.isNamespace;
    }
    return !!node.definition?.isNamespaceTransformed;
}

export function isETSGlobalClass(node: arkts.ClassDefinition | undefined): boolean {
    return node?.ident?.name === ETSGLOBAL;
}

export function removeRelativePathSuffix(str: string, suffixes: string[] = ARKTS_FILE_EXTENSION_LIST): string {
    for (const suffix of suffixes) {
        if (str.endsWith(suffix)) {
            return str.slice(0, -suffix.length);
        }
    }
    return str;
}

export function expectNameInTypeReference(node: arkts.TypeNode | undefined): arkts.Identifier | undefined {
    if (!node || !arkts.isETSTypeReference(node)) {
        return undefined;
    }
    const part = node.part;
    if (!part || !arkts.isETSTypeReferencePart(part)) {
        return undefined;
    }
    const nameNode = part.name;
    if (!nameNode || !arkts.isIdentifier(nameNode)) {
        return undefined;
    }
    return nameNode;
}

/**
 * Visit base method and all its overloads with visitor.
 * 
 * @param method base method AstNode
 * @param visitor rewrite visitor for each method AstNode
 * @returns new base method AstNode with new overloads
 */
export function flatVisitMethodWithOverloads(
    method: arkts.MethodDefinition,
    visitor: (node: arkts.MethodDefinition) => arkts.MethodDefinition
): arkts.MethodDefinition {
    const newOverloads: readonly arkts.MethodDefinition[] = method.overloads.map(visitor);
    const newNode = visitor(method);
    newNode.setOverloads(newOverloads);
    newOverloads.forEach((it): void => {
        it.setBaseOverloadMethod(newNode);
        it.parent = newNode;
    });
    return newNode;
}

export function coerceToAstNode<T extends arkts.AstNode>(node: arkts.AstNode): T {
    return node as T;
}

export function isNumeric(str: string): boolean {
    return /^\d+$/.test(str);
}

export function annotation(name: string): arkts.AnnotationUsage {
    const ident: arkts.Identifier = arkts.factory.createIdentifier(name).setAnnotationUsage();
    const annotation: arkts.AnnotationUsage = arkts.factory.createAnnotationUsage(ident, []);

    annotation.modifierFlags = arkts.Es2pandaModifierFlags.MODIFIER_FLAGS_ANNOTATION_USAGE;
    ident.parent = annotation;

    return annotation;
}

export function isAnnotation(node: arkts.AnnotationUsage, annoName: string) {
    return node.expr !== undefined && arkts.isIdentifier(node.expr) && node.expr.name === annoName;
}

export function isDecoratorAnnotation(
    anno: arkts.AnnotationUsage,
    decoratorName: DecoratorNames | string,
    ignoreDecl?: boolean
): boolean {
    if (!(!!anno.expr && arkts.isIdentifier(anno.expr) && anno.expr.name === decoratorName)) {
        return false;
    }
    if (!ignoreDecl) {
        const decl = arkts.getPeerIdentifierDecl(anno.expr.peer);
        if (!decl) {
            return false;
        }
        const moduleName = arkts.getProgramFromAstNode(decl)?.moduleName;
        if (!moduleName || !matchPrefix(ARKUI_IMPORT_PREFIX_NAMES, moduleName)) {
            return false;
        }
        DeclarationCollector.getInstance().collect(decl);
    }
    return true;
}

export function removeAnnotationByName(
    annotations: readonly arkts.AnnotationUsage[],
    annoName: string
): arkts.AnnotationUsage[] {
    return annotations.filter((it) => !isAnnotation(it, annoName));
}

export function expectName(node: arkts.AstNode | undefined): string {
    if (!node) {
        throw new Error('Expected an identifier, got empty node');
    }
    if (!arkts.isIdentifier(node)) {
        throw new Error('Expected an identifier, got: ' + arkts.nodeType(node).toString());
    }
    return node.name;
}

export function mangle(value: string): string {
    return `__${value}`;
}

export function backingField(originalName: string): string {
    return mangle(`backing_${originalName}`);
}

export function filterDefined<T>(value: (T | undefined)[]): T[] {
    return value.filter((it: T | undefined): it is T => it != undefined);
}

export function collect<T>(...value: (ReadonlyArray<T> | T | undefined)[]): T[] {
    const empty: (T | undefined)[] = [];
    return filterDefined(empty.concat(...value));
}

export function matchPrefix(prefixCollection: (string | RegExp)[], name: string): boolean {
    for (const prefix of prefixCollection) {
        let regex: RegExp;

        if (typeof prefix === 'string') {
            regex = new RegExp('^' + prefix);
        } else {
            regex = new RegExp('^' + prefix.source);
        }

        if (regex.test(name)) {
            return true;
        }
    }
    return false;
}

export function moveToFront<T>(arr: T[], idx: number): T[] {
    if (idx < 0 || idx >= arr.length) {
        throw new Error(`Index ${idx} is out of bounds for array of length ${arr.length}`);
    }

    const copy = [...arr];
    const [item] = copy.splice(idx, 1);
    return [item, ...copy];
}

/**
 * Performs the specified action for each argument in a `arkts.CallExpression`'s arguments array
 * paired with corresponding parameter from the function declaration node.
 *
 * @param args An arguments array from a `arkts.CallExpression` node.
 * @param params A parameters array from a function declaration node.
 * @param callbackFn A function that accepts up to three arguments. forEach calls the callbackfn function one time for each element in the array.
 * @param options Additional options field that accepts special conditions of calls and function, used for pairing arguments with parameters.
 */
export function forEachArgWithParam(
    args: readonly arkts.Expression[],
    params: readonly arkts.Expression[],
    callbackFn: (arg: arkts.Expression | undefined, param: arkts.Expression, index?: number) => void,
    options?: { isTrailingCall?: boolean; hasReceiver?: boolean; hasRestParameter?: boolean }
): void {
    const argLen: number = args.length;
    const paramLen: number = params.length;
    if (paramLen === 0) {
        return;
    }
    const hasRestParam: boolean = !!options?.hasRestParameter;
    const isTrailingCall: boolean = !!options?.isTrailingCall;
    const maxLen = hasRestParam ? argLen : paramLen;
    let index: number = 0;
    while (index < maxLen - 1) {
        const param = params[index] ?? params[paramLen - 1]!;
        const argument = isTrailingCall && index >= argLen - 1 ? undefined : args[index];
        callbackFn(argument, param, index);
        index++;
    }
    const lastParam = params[paramLen - 1]!;
    const lastIndex = isTrailingCall ? argLen - 1 : maxLen - 1;
    const lastArg = args[lastIndex];
    callbackFn(lastArg, lastParam, maxLen - 1);
}

export interface APIVersionCondition {
    /** The version to compare against */
    version: APIVersions;
    /** The comparison operator (default: 'eq') */
    compare?: APIComparison;
}

export type APIVersionCallback = (sdkVersion: APIVersions) => void;

export interface WithAPIVersionOptions {
    ignoreCompare?: boolean;
}

/**
 * Creates a version-gated callback wrapper.
 * The callback will only execute if the SDK version matches the condition.
 * 
 * @param condition - The version condition to check
 * @param callback - The callback to execute if condition is met
 * @returns A wrapped function that checks the condition before executing
 */
export function withAPIVersion(
  condition: APIVersionCondition,
  callbackFn: APIVersionCallback,
  options?: WithAPIVersionOptions
): void {
    const projectConfig = MetaDataCollector.getInstance().projectConfig;
    const compatibleSdkVersion = projectConfig?.compatibleSdkVersion;
    const sdkVersion: number = compatibleSdkVersion ?? APIVersions.API_20;
    const { version, compare = APIComparison.EQUAL } = condition;
    let shouldExecute = false;
    switch (compare) {
        case APIComparison.LESS_THAN: {
            shouldExecute = sdkVersion < version;
            break;
        }
        case APIComparison.LESS_THAN_OR_EQUAL: {
            shouldExecute = sdkVersion <= version;
            break;
        }
        case APIComparison.GREATER_THAN: {
            shouldExecute = sdkVersion > version;
            break;
        }
        case APIComparison.GREATER_THAN_OR_EQUAL: {
            shouldExecute = sdkVersion >= version;
            break;
        }
        case APIComparison.EQUAL: {
            shouldExecute = sdkVersion === version;
            break;
        }
        case APIComparison.NON_EQUAL: {
            shouldExecute = sdkVersion !== version;
            break;
        }
    }

    if (options?.ignoreCompare || shouldExecute) {
        callbackFn(sdkVersion);
    }
}

/**
 * find the last property element in array.
 *
 * @param arr array.
 * @param filter selected condition.
 */
export function findLastPropertyElement<T>(arr: Array<T>, filter: (item: T) => boolean): T | undefined {
    if (arr.length <= 0) {
        return undefined;
    }
    for (let index = arr.length - 1; index >= 0; index--) {
        const item: T = arr[index];
        if (filter(item)) {
            return item;
        }
    }
    return undefined;
}

export function readJSON<T>(path: string): T | null {
    if (!fs.existsSync(path)) {
        return null;
    }
    const content = fs.readFileSync(path).toString();
    if (!content) {
        return null;
    }
    return JSON5.parse(content) as T;
}

const EXTERNAL_COMPONENT_PATH_EDIT    = 'build-tools/ets-loader/components';
const EXTERNAL_COMPONENT_PATH_COMPILE = '../build-tools/ets-loader/components';

export function getUIComponents(
    projectConfig: ProjectConfig | undefined,
    isCoding: boolean,
    uiComponentPath: string = LIB_UI_COMPONENTS_PATH
): UIComponents | undefined {
    const uiComponentFiles = fs.existsSync(uiComponentPath) ? fs.readdirSync(uiComponentPath) : [];
    const externalComponentPath = getExternalComponentPath(projectConfig, isCoding);
    const externalComponentFiles = fs.existsSync(externalComponentPath) ? fs.readdirSync(externalComponentPath) : [];

    let builtInAttributes: string[] = [];
    let containerComponents: string[] = [];
    let atomicComponents: string[] = [];
    let singleChildComponents: string[] = [];
    let validParentComponent: Map<string, string[]> = new Map();
    let validChildComponent: Map<string, string[]> = new Map();
    const componentsInfo: UIComponents = {
        builtInAttributes,
        containerComponents,
        atomicComponents,
        singleChildComponents,
        validParentComponent,
        validChildComponent,
    };

    extractComponentInfo(componentsInfo, uiComponentPath, uiComponentFiles);
    extractComponentInfo(componentsInfo, externalComponentPath, externalComponentFiles);
    return componentsInfo;
}

function extractComponentInfo(componentsInfo: UIComponents, componentPath: string, files: string[]): void {
    if (files.length === 0) {
        return;
    }
    files.forEach((file) => {
        if (path.extname(file) === '.json') {
            const filePath = path.join(componentPath, file);
            const fileContent = fs.readFileSync(filePath, 'utf-8');
            let componentJson: ComponentJson;
            try {
                componentJson = JSON5.parse(fileContent);
            } catch (error) {
                console.error(`Invalid JSON: ${filePath}`, (error as Error).message);
                return;
            }
            
            // Record the container component name
            if ((!componentJson.atomic || componentJson.atomic !== true) && componentJson.name) {
                componentsInfo.containerComponents.push(componentJson.name);
            }
            // Record the atomic component name
            if (componentJson.atomic && componentJson.atomic === true && componentJson.name) {
                componentsInfo.atomicComponents.push(componentJson.name);
            }
            // Record the name of a single subcomponent component name
            if (componentJson.single && componentJson.single === true && componentJson.name) {
                componentsInfo.singleChildComponents.push(componentJson.name);
            }
            // Record a valid parent component name
            if (componentJson.parents && componentJson.name) {
                componentsInfo.validParentComponent.set(componentJson.name, componentJson.parents);
            }
            // Record a valid children component name
            if (componentJson.children && componentJson.name) {
                componentsInfo.validChildComponent.set(componentJson.name, componentJson.children);
            }
            // Document all built-in attributes
            componentJson.attrs
                ?.filter((attr) => !componentsInfo.builtInAttributes.includes(attr))
                .forEach((attr) => componentsInfo.builtInAttributes.push(attr));
        }
    });
}

function getExternalComponentPath(projectConfig: ProjectConfig | undefined, isCoding: boolean): string {
    if (!projectConfig) {
        return '';
    }
    const externalComponentPaths = isCoding
        ? (projectConfig.externalApiPath ? [projectConfig.externalApiPath] : [])
        : (projectConfig.externalApiPaths ?? []);
    const subPath = isCoding ? EXTERNAL_COMPONENT_PATH_EDIT : EXTERNAL_COMPONENT_PATH_COMPILE;
    for (const sdkPath of externalComponentPaths) {
        const fullPath = path.resolve(sdkPath, subPath);
        if (fs.existsSync(fullPath)) {
            return fullPath;
        }
    }
    return '';
}

export function getMainPages(projectConfig?: ProjectConfig): string[] {
    if (!projectConfig) {
        return [];
    }

    const { moduleRootPath, aceModuleJsonPath } = projectConfig;
    if (!aceModuleJsonPath) {
        return [];
    }
    const moduleConfig = readJSON<ApplicationModuleConfig>(aceModuleJsonPath);
    if (!moduleConfig) {
        return [];
    }
    if (!moduleConfig.module || !moduleConfig.module.pages) {
        return [];
    }
    const pagesPath = moduleConfig.module.pages;
    const matcher = /\$(?<directory>[_A-Za-z]+):(?<filename>[_A-Za-z]+)/.exec(pagesPath);
    if (matcher && matcher.groups) {
        const { directory, filename } = matcher.groups;
        const mainPagesPath = path.resolve(
            moduleRootPath,
            APPLICATION_MAIN_BASE_RESOURCE_PATH,
            directory,
            `${filename}.json`
        );
        const mainPages = readJSON<ApplicationMainPages>(mainPagesPath);
        if (!mainPages) {
            return [];
        }
        if (!mainPages.src || !Array.isArray(mainPages.src)) {
            return [];
        }
        const pagePaths: string[] = [];
        for (const page of mainPages.src) {
            for (const extension of ARKTS_SOURCE_EXTENSIONS) {
                pagePaths.push(path.resolve(moduleRootPath, APPLICATION_MAIN_ETS_PATH, `${page}${extension}`));
            }
        }
        return pagePaths;
    } else {
        return [];
    }
}

export function getConsistentResourceMap(): ConsistentResourceMap {
    const resultMap = new Map<string, ConsistentResourceInfo[]>();
    let resourceText: string = '';
    try {
        // The contents of the file are read synchronously
        resourceText = fs.readFileSync(PREVIEWER_RESOURCE_PATH, 'utf-8');
    } catch (error: unknown) {
        return resultMap;
    }
    // Split text by line
    const lines = resourceText.split('\n');
    for (const line of lines) {
        // Skip blank lines
        if (!line.trim()) {
            continue;
        }
        const match = line.match(/id:(\d+),\s*'([^']+)'\s*'([^']+)'/);
        if (match && match.length === 4) {
            const id = match[1];
            const value = match[2];
            const resourceName = match[3];
            if (matchPrefix(PREVIEWER_RESOURCE_SKIP_PREFIX_NAMES, resourceName)) {
                continue;
            }
            let entries = resultMap.get(value);
            if (!entries) {
                entries = [];
                resultMap.set(value, entries);
            }
            entries.push({
                id: id,
                resourceName: resourceName,
            });
        }
    }
    return resultMap;
}