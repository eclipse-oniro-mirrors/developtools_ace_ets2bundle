/*
 * Copyright (c) 2021 Huawei Device Co., Ltd.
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
import path from 'path';
import fs from 'fs';

import {
  INNER_COMPONENT_DECORATORS,
  COMPONENT_DECORATOR_ENTRY,
  COMPONENT_DECORATOR_PREVIEW,
  COMPONENT_DECORATOR_COMPONENT,
  COMPONENT_DECORATOR_CUSTOM_DIALOG,
  NATIVE_MODULE,
  SYSTEM_PLUGIN,
  OHOS_PLUGIN,
  INNER_COMPONENT_MEMBER_DECORATORS,
  COMPONENT_FOREACH,
  COMPONENT_LAZYFOREACH,
  COMPONENT_STATE_DECORATOR,
  COMPONENT_LINK_DECORATOR,
  COMPONENT_PROP_DECORATOR,
  COMPONENT_STORAGE_PROP_DECORATOR,
  COMPONENT_STORAGE_LINK_DECORATOR,
  COMPONENT_PROVIDE_DECORATOR,
  COMPONENT_CONSUME_DECORATOR,
  COMPONENT_OBJECT_LINK_DECORATOR,
  COMPONENT_OBSERVED_DECORATOR,
  COMPONENT_LOCAL_STORAGE_LINK_DECORATOR,
  COMPONENT_LOCAL_STORAGE_PROP_DECORATOR,
  COMPONENT_CONCURRENT_DECORATOR,
  CHECK_EXTEND_DECORATORS,
  COMPONENT_STYLES_DECORATOR,
  RESOURCE_NAME_TYPE,
  COMPONENT_BUTTON,
  COMPONENT_TOGGLE,
  COMPONENT_BUILDERPARAM_DECORATOR,
  ESMODULE,
  CARD_ENABLE_DECORATORS,
  CARD_LOG_TYPE_DECORATORS,
  JSBUNDLE,
  COMPONENT_DECORATOR_REUSEABLE,
  STRUCT_DECORATORS,
  STRUCT_CONTEXT_METHOD_DECORATORS,
  CHECK_COMPONENT_EXTEND_DECORATOR,
  CHECK_COMPONENT_ANIMATABLE_EXTEND_DECORATOR,
  CLASS_TRACK_DECORATOR,
  COMPONENT_REQUIRE_DECORATOR,
  COMPONENT_SENDABLE_DECORATOR,
  CLASS_MIN_TRACK_DECORATOR,
  MIN_OBSERVED,
  COMPONENT_NON_DECORATOR,
  COMPONENT_DECORATOR_COMPONENT_V2,
  OBSERVED,
  SENDABLE,
  TYPE,
  COMPONENT_BUILDER_DECORATOR,
  COMPONENT_LOCAL_BUILDER_DECORATOR,
  COMPONENT_DECORATOR_REUSABLE_V2,
  MAIN_COMPONENT_DECORATORS,
  COMPONENT_ENV_DECORATOR,
  COMPONENT_CUSTOM_ENV_DECORATOR,
  NON_FUNCTION_TYPE_WITH_V1_DECORATORS,
  COMPONENTV2_LOCAL_DECORATOR,
  COMPONENTV2_PARAM_DECORATOR,
  COMPONENTV2_PROVIDER_DECORATOR,
  COMPONENTV2_CONSUMER_DECORATOR,
  COMPONENTV2_ONCE_DECORATOR,
  ENABLEWILDCARD,
  ERROR_CODE_BUILDER_DECORATOR_ONLY_GLOBAL,
  ERROR_CODE_BUILDER_DECORATOR_LITERAL_ONLY,
  ERROR_CODE_BUILDER_PLACEHOLDER_BOOL_ONLY,
  ERROR_CODE_BUILDER_PLACEHOLDER_NO_PARAM
} from './pre_define';
import {
  INNER_COMPONENT_NAMES,
  AUTOMIC_COMPONENT,
  SINGLE_CHILD_COMPONENT,
  SPECIFIC_CHILD_COMPONENT,
  BUILDIN_STYLE_NAMES,
  COMPONENT_SYSTEMAPI_NAMES,
  EXTEND_ATTRIBUTE,
  GLOBAL_STYLE_FUNCTION,
  STYLES_ATTRIBUTE,
  CUSTOM_BUILDER_METHOD,
  GLOBAL_CUSTOM_BUILDER_METHOD,
  INNER_CUSTOM_BUILDER_METHOD,
  INNER_STYLE_FUNCTION,
  INNER_CUSTOM_LOCALBUILDER_METHOD,
  COMPONENT_MAP,
  COMMON_ATTRS,
  GESTURE_ATTRS,
  TRANSITION_COMMON_ATTRS,
  FOREACH_ATTRIBUTE,
  GLOBAL_STYLE_VERSION,
  INNER_STYLE_VERSION
} from './component_map';
import {
  LogType,
  LogInfo,
  componentInfo,
  addLog,
  hasDecorator,
  storedFileInfo,
  ExtendResult,
  CurrentProcessFile,
  getOriginPropertyType,
  isIdentifierConst,
  isArrayEqualIgnoreOrder,
  findBuilderDecorator as findBuilderDecoratorOf,
  parseBuilderDecoratorOptions,
  BuilderDecoratorOptions
} from './utils';
import { globalProgram, projectConfig, abilityPagesFullPath, processedAvailableNodes } from '../main';
import {
  collectExtend,
  isExtendFunction,
  transformLog,
  validatorCard
} from './process_ui_syntax';
import {
  isBuilderOrLocalBuilder,
  builderConditionType
} from './process_component_class';
import { stateObjectCollection } from './process_component_member';
import { collectSharedModule } from './fast_build/ark_compiler/check_shared_module';
import constantDefine from './constant_define';
import processStructComponentV2, { StructInfo, getDecoratorName } from './process_struct_componentV2';
import logMessageCollection from './log_message_collection';
import { FileManager, isMixCompile } from './fast_build/ark_compiler/interop/interop_manager';
import { ARKTS_1_2 } from './fast_build/ark_compiler/interop/pre_define';
import { ISdkApiValues, fetchStylesDecoratorVersionCondition } from './ui_utils';
import { checkScrollContainerSize } from './scroll_container_size_check';
import { validateBuilderDecorator, validateBuilderOptionsKeys } from './parse_builder_optimize';
import { createHelperFunctionDeclaration, isPointVersion, processAvailableStatement } from './process_available_statement';
import {
  checkTypeReference,
  validateModuleSpecifier,
  isApiAvailableStatement
} from './fast_build/system_api/api_check_utils';

export class ComponentCollection {
  localStorageName: string = null;
  localStorageNode: ts.Identifier | ts.ObjectLiteralExpression = null;
  localSharedStorage: ts.Node = null;
  entryComponentPos: number = null;
  entryComponent: string = null;
  previewComponent: Array<string> = [];
  customDialogs: Set<string> = new Set([]);
  customComponents: Set<string> = new Set([]);
  arkoalaComponents: Map<string, [string, string]> = new Map();
  currentClassName: string = null;
}

export class IComponentSet {
  properties: Set<string> = new Set();
  regulars: Set<string> = new Set();
  states: Set<string> = new Set();
  links: Set<string> = new Set();
  props: Set<string> = new Set();
  storageProps: Set<string> = new Set();
  storageLinks: Set<string> = new Set();
  provides: Set<string> = new Set();
  consumes: Set<string> = new Set();
  objectLinks: Set<string> = new Set();
  localStorageLink: Map<string, Set<string>> = new Map();
  localStorageProp: Map<string, Set<string>> = new Map();
  builderParams: Set<string> = new Set();
  builderParamData: Set<string> = new Set();
  propData: Set<string> = new Set();
  regularInit: Set<string> = new Set();
  stateInit: Set<string> = new Set();
  provideInit: Set<string> = new Set();
  privateCollection: Set<string> = new Set();
  regularStaticCollection: Set<string> = new Set();
  envs: Set<string> = new Set();
  customEnvs: Set<string> = new Set();
}

export let componentCollection: ComponentCollection = new ComponentCollection();

export const observedClassCollection: Set<string> = new Set();
export const enumCollection: Set<string> = new Set();
export const classMethodCollection: Map<string, Map<string, Set<string>>> = new Map();
export const dollarCollection: Set<string> = new Set();

export const propertyCollection: Map<string, Set<string>> = new Map();
export const stateCollection: Map<string, Set<string>> = new Map();
export const linkCollection: Map<string, Set<string>> = new Map();
export const propCollection: Map<string, Set<string>> = new Map();
export const regularCollection: Map<string, Set<string>> = new Map();
export const storagePropCollection: Map<string, Set<string>> = new Map();
export const storageLinkCollection: Map<string, Set<string>> = new Map();
export const provideCollection: Map<string, Set<string>> = new Map();
export const consumeCollection: Map<string, Set<string>> = new Map();
export const objectLinkCollection: Map<string, Set<string>> = new Map();
export const builderParamObjectCollection: Map<string, Set<string>> = new Map();
export const localStorageLinkCollection: Map<string, Map<string, Set<string>>> = new Map();
export const localStoragePropCollection: Map<string, Map<string, Set<string>>> = new Map();
export const builderParamInitialization: Map<string, Set<string>> = new Map();
export const propInitialization: Map<string, Set<string>> = new Map();
export const regularInitialization: Map<string, Set<string>> = new Map();
export const stateInitialization: Map<string, Set<string>> = new Map();
export const provideInitialization: Map<string, Set<string>> = new Map();
export const privateCollection: Map<string, Set<string>> = new Map();
export const regularStaticCollection: Map<string, Set<string>> = new Map();
export const envCollection: Map<string, Set<string>> = new Map();
export const customEnvCollection: Map<string, Set<string>> = new Map();

export const isStaticViewCollection: Map<string, boolean> = new Map();

export const useOSFiles: Set<string> = new Set();
export const sourcemapNamesCollection: Map<string, Map<string, string>> = new Map();
export const originalImportNamesMap: Map<string, string> = new Map();

const classTraceVariables: Map<string, string[]> = new Map();
const classVariables: Map<string, string[]> = new Map();
const classGetters: Map<string, string[]> = new Map();
const classComputedGetters: Map<string, string[]> = new Map();

const envSupportClass: string = 'WindowSizeLayoutBreakpointInfo';
const sizeInVPClass: string = 'SizeInVP';
const sizeClass: string = 'Size';
const uiEnvWindowAvoidAreaInfoPXClass: string = 'UIEnvWindowAvoidAreaInfoPX';
const uiEnvWindowAvoidAreaInfoVPClass: string = 'UIEnvWindowAvoidAreaInfoVP';
const envPrimitiveNumberType: string = 'number';
const envPrimitiveBooleanType: string = 'boolean';

export let stmgmtWhiteList: Set<string> = new Set();

const SYSTEM_PROPERTIES: string = 'SystemProperties';
const WRITABLE_SYSTEMENV: string = 'WritableEnvKey';
const READONLY_SYSTEMENV: string = 'ReadonlyEnvKey';

const envSupportArg: string = 'SystemProperties.BREAK_POINT';
const envWindowAvoidArea: string = 'SystemProperties.WINDOW_AVOID_AREA';
const envWindowAvoidAreaPx: string = 'SystemProperties.WINDOW_AVOID_AREA_PX';
const envWindowSize: string = 'SystemProperties.WINDOW_SIZE';
const envWindowSizePx: string = 'SystemProperties.WINDOW_SIZE_PX';

const envIsFocused: string = 'SystemProperties.WINDOW_IS_FOCUSED';
const envIsHighlighted: string = 'SystemProperties.WINDOW_IS_HIGHLIGHTED';
const systemDensity: string = 'SystemProperties.WINDOW_SYSTEM_DENSITY';
const systemDisplayId: string = 'SystemProperties.WINDOW_DISPLAY_ID';

const envAllowTypesAndArgs: Map<string, Array<string>> = new Map([
  [envSupportClass, [envSupportArg]],
  [uiEnvWindowAvoidAreaInfoVPClass, [envWindowAvoidArea]],
  [uiEnvWindowAvoidAreaInfoPXClass, [envWindowAvoidAreaPx]],
  [sizeInVPClass, [envWindowSize]],
  [sizeClass, [envWindowSizePx]],
  [envPrimitiveNumberType, [systemDisplayId, systemDensity]],
  [envPrimitiveBooleanType, [envIsFocused, envIsHighlighted]]
]);

const CUSTOM_ENV_KEY: string = 'CustomEnvKey';
const CREATE: string = 'create';

export function validateUISyntax(source: string, content: string, filePath: string,
  fileQuery: string, sourceFile: ts.SourceFile = null,
  useCheckerlessImportTransform: boolean = false): LogInfo[] {
  let log: LogInfo[] = [];
  if (process.env.compileMode === 'moduleJson' ||
    path.resolve(filePath) !== path.resolve(projectConfig.projectPath || '', 'app.ets')) {
    componentCollection = new ComponentCollection();
    readStmgmtWhiteList();
    const res: LogInfo[] = checkComponentDecorator(source, filePath, fileQuery, sourceFile);
    if (res) {
      log = log.concat(res);
    }
    const allComponentNames: Set<string> =
      new Set([...INNER_COMPONENT_NAMES, ...componentCollection.customComponents]);
    checkUISyntax(filePath, allComponentNames, content, log, sourceFile, fileQuery, useCheckerlessImportTransform);
    componentCollection.customComponents.forEach(item => componentInfo.componentNames.add(item));
  }

  if (projectConfig.compileMode === ESMODULE) {
    collectSharedModule(source, filePath, sourceFile);
  }

  return log;
}

function checkComponentDecorator(source: string, filePath: string,
  fileQuery: string, sourceFile: ts.SourceFile | null): LogInfo[] | null {
  const log: LogInfo[] = [];
  if (!sourceFile) {
    sourceFile = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.ETS);
  }
  if (sourceFile && sourceFile.statements && sourceFile.statements.length) {
    const result: DecoratorResult = {
      entryCount: 0,
      previewCount: 0
    };
    sourceFile.statements.forEach((item, index, arr) => {
      if (isObservedClass(item)) {
        // @ts-ignore
        observedClassCollection.add(item.name.getText());
      }
      if (ts.isEnumDeclaration(item) && item.name) {
        enumCollection.add(item.name.getText());
      }
      if (ts.isStructDeclaration(item)) {
        validateStructSpec(item, result, log, sourceFile);
      }
      if (ts.isMissingDeclaration(item)) {
        const decorators = ts.getAllDecorators(item);
        for (let i = 0; i < decorators.length; i++) {
          if (decorators[i] && /struct/.test(decorators[i].getText())) {
            const message: string = `Please use a valid decorator.`;
            addLog(LogType.ERROR, message, item.getStart(), log, sourceFile, { code: '10905234' });
            break;
          }
        }
      }
    });
    if (process.env.compileTool === 'rollup') {
      if (result.entryCount > 0) {
        storedFileInfo.wholeFileInfo[filePath].hasEntry = true;
      } else {
        storedFileInfo.wholeFileInfo[filePath].hasEntry = false;
      }
    }
    validateEntryAndPreviewCount(result, fileQuery, sourceFile.fileName, projectConfig.isPreview,
      !!projectConfig.checkEntry, log);
  }

  return log.length ? log : null;
}

function validateStructSpec(item: ts.StructDeclaration, result: DecoratorResult, log: LogInfo[],
  sourceFile: ts.SourceFile | null): void {
  if (item.name && ts.isIdentifier(item.name)) {
    const componentName: string = item.name.getText();
    componentCollection.customComponents.add(componentName);
    const decorators: readonly ts.Decorator[] = ts.getAllDecorators(item);
    if (decorators && decorators.length) {
      checkDecorators(decorators, result, item.name, log, sourceFile, item);
    } else {
      const message: string = `Decorator '@Component', '@ComponentV2', or '@CustomDialog' is missing for struct '${componentName}'.`;
      addLog(LogType.ERROR, message, item.getStart(), log, sourceFile, { code: '10905233' });
    }
  } else {
    const message: string = `A struct must have a name.`;
    addLog(LogType.ERROR, message, item.getStart(), log, sourceFile, { code: '10905232' });
  }
}

function validateEntryAndPreviewCount(result: DecoratorResult, fileQuery: string,
  fileName: string, isPreview: boolean, checkEntry: boolean, log: LogInfo[]): void {
  if (result.previewCount > 10 && (fileQuery === '?entry' || process.env.watchMode === 'true')) {
    log.push({
      type: LogType.ERROR,
      message: `A page can contain at most 10 '@Preview' decorators.`,
      fileName: fileName,
      code: '10905404'
    });
  }
  if (result.entryCount > 1 && fileQuery === '?entry') {
    log.push({
      type: LogType.ERROR,
      message: `A page can't contain more than one '@Entry' decorator.`,
      fileName: fileName,
      code: '10905231'
    });
  }
  if (isPreview && !checkEntry && result.previewCount < 1 && result.entryCount !== 1 &&
    fileQuery === '?entry') {
    log.push({
      type: LogType.ERROR,
      message: `A page which is being previewed must have one and only one '@Entry' ` +
        `decorator, or at least one '@Preview' decorator.`,
      fileName: fileName,
      code: '10905403'
    });
  } else if ((!isPreview || isPreview && checkEntry) && result.entryCount !== 1 && fileQuery === '?entry' &&
    !abilityPagesFullPath.has(path.resolve(fileName).toLowerCase())) {
    log.push({
      type: LogType.ERROR,
      message: `A page configured in '${projectConfig.pagesJsonFileName} or build-profile.json5' must have one and only one '@Entry' decorator.`,
      fileName: fileName,
      code: '10905402',
      solutions: [`Please make sure that the splash page has one and only one '@Entry' decorator.`]
    });
  }
}

export function isObservedClass(node: ts.Node): boolean {
  if (ts.isClassDeclaration(node) && hasDecorator(node, COMPONENT_OBSERVED_DECORATOR)) {
    return true;
  }
  return false;
}

export function isCustomDialogClass(node: ts.Node): boolean {
  if (ts.isStructDeclaration(node) && hasDecorator(node, COMPONENT_DECORATOR_CUSTOM_DIALOG)) {
    return true;
  }
  return false;
}

interface DecoratorResult {
  entryCount: number;
  previewCount: number;
}

function checkDecorators(decorators: readonly ts.Decorator[], result: DecoratorResult,
  component: ts.Identifier, log: LogInfo[], sourceFile: ts.SourceFile, node: ts.StructDeclaration): void {
  const componentName: string = component.getText();
  const structInfo: StructInfo = processStructComponentV2.getOrCreateStructInfo(componentName);
  let hasInnerComponentDecorator: boolean = false;
  let hasComponentDecorator: boolean = false;
  decorators.forEach((element) => {
    let name: string = element.getText().replace(/\([^\(\)]*\)/, '').trim();
    if (element.expression && element.expression.expression && ts.isIdentifier(element.expression.expression)) {
      name = '@' + element.expression.expression.getText();
    }
    if (MAIN_COMPONENT_DECORATORS.has(name)) {
      hasComponentDecorator = true;
    }
    if (INNER_COMPONENT_DECORATORS.has(name)) {
      hasInnerComponentDecorator = true;
      switch (name) {
        case COMPONENT_DECORATOR_ENTRY:
          checkEntryComponent(node, log, sourceFile);
          result.entryCount++;
          componentCollection.entryComponent = componentName;
          componentCollection.entryComponentPos = node.getStart();
          collectLocalStorageName(element);
          break;
        case COMPONENT_DECORATOR_PREVIEW:
          result.previewCount++;
          componentCollection.previewComponent.push(componentName);
          break;
        case COMPONENT_DECORATOR_COMPONENT_V2:
          structInfo.isComponentV2 = true;
          break;
        case COMPONENT_DECORATOR_COMPONENT:
          structInfo.isComponentV1 = true;
          break;
        case COMPONENT_DECORATOR_CUSTOM_DIALOG:
          componentCollection.customDialogs.add(componentName);
          structInfo.isCustomDialog = true;
          break;
        case COMPONENT_DECORATOR_REUSEABLE:
          storedFileInfo.getCurrentArkTsFile().recycleComponents.add(componentName);
          structInfo.isReusable = true;
          break;
        case COMPONENT_DECORATOR_REUSABLE_V2:
          storedFileInfo.getCurrentArkTsFile().reuseComponentsV2.add(componentName);
          structInfo.isReusableV2 = true;
          break;
      }
    } else {
      validateInvalidStructDecorator(element, componentName, log, sourceFile);
    }
  });
  validateStruct(hasInnerComponentDecorator, componentName, component, log, sourceFile, structInfo);
  validateComponentDecorator(hasComponentDecorator, componentName, component, log, sourceFile);
}

function validateInvalidStructDecorator(element: ts.Decorator, componentName: string, log: LogInfo[],
  sourceFile: ts.SourceFile): void {
  const pos: number = element.expression ? element.expression.pos : element.pos;
  const message: string = `The struct '${componentName}' use invalid decorator.`;
  addLog(LogType.WARN, message, pos, log, sourceFile);
}

function validateComponentDecorator(hasComponentDecorator: boolean, componentName: string, component: ts.Identifier,
  log: LogInfo[], sourceFile: ts.SourceFile): void {
  if (!hasComponentDecorator) {
    const message: string = `Decorator '@Component', '@ComponentV2', or '@CustomDialog' is missing for struct '${componentName}'.`;
    addLog(LogType.WARN, message, component.pos, log, sourceFile);
  }
}

function validateStruct(hasInnerComponentDecorator: boolean, componentName: string, component: ts.Identifier,
  log: LogInfo[], sourceFile: ts.SourceFile, structInfo: StructInfo): void {
  if (!hasInnerComponentDecorator) {
    const message: string = `Decorator '@Component', '@ComponentV2', or '@CustomDialog' is missing for struct '${componentName}'.`;
    addLog(LogType.ERROR, message, component.pos, log, sourceFile, { code: '10905230' });
  } else if (structInfo.isComponentV2 && (structInfo.isComponentV1 || structInfo.isReusable || structInfo.isCustomDialog) ) {
    const message: string = `The struct '${componentName}' can not be decorated with '@ComponentV2' ` +
      `and '@Component', '@Reusable', '@CustomDialog' at the same time.`;
    addLog(LogType.ERROR, message, component.pos, log, sourceFile, { code: '10905229' });
  } else if (structInfo.isReusableV2 && !structInfo.isComponentV2) {
    const message: string = `'@ReusableV2' is only applicable to custom components decorated by '@ComponentV2'.`;
    addLog(LogType.ERROR, message, component.pos, log, sourceFile, { code: '10905242' });
  }
  if (structInfo.isReusable && structInfo.isReusableV2) {
    const message: string = `The '@Reusable' and '@ReusableV2' decoraotrs cannot be applied simultaneously.`;
    addLog(LogType.ERROR, message, component.pos, log, sourceFile, { code: '10905241' });
  }
  if (BUILDIN_STYLE_NAMES.has(componentName) && !COMPONENT_SYSTEMAPI_NAMES.has(componentName)) {
    const message: string = `The struct '${componentName}' cannot have the same name ` +
      `as the built-in attribute '${componentName}'.`;
    addLog(LogType.ERROR, message, component.pos, log, sourceFile, { code: '10905228' });
  }
  if (COMPONENT_SYSTEMAPI_NAMES.has(componentName)) {
    const message: string = `The struct '${componentName}' cannot have the same name ` +
      `as the built-in attribute '${componentName}'.`;
    addLog(LogType.WARN, message, component.pos, log, sourceFile);
  }
  if (INNER_COMPONENT_NAMES.has(componentName)) {
    const message: string = `The struct '${componentName}' cannot have the same name ` +
      `as the built-in component '${componentName}'.`;
    addLog(LogType.ERROR, message, component.pos, log, sourceFile, { code: '10905227' });
  }
}

function checkConcurrentDecorator(node: ts.FunctionDeclaration | ts.MethodDeclaration, log: LogInfo[],
  sourceFile: ts.SourceFile): void {
  const decorators: readonly ts.Decorator[] = ts.getAllDecorators(node);
  if (projectConfig.compileMode === JSBUNDLE) {
    const message: string = `'@Concurrent' can only be used in ESMODULE compile mode.`;
    addLog(LogType.ERROR, message, decorators![0].pos, log, sourceFile);
  }
  if (ts.isMethodDeclaration(node)) {
    const message: string = `'@Concurrent' can not be used on method, please use it on function declaration.`;
    addLog(LogType.ERROR, message, decorators![0].pos, log, sourceFile, { code: '10905123' });
  }
  if (node.asteriskToken) {
    let hasAsync: boolean = false;
    const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
    const checkAsyncModifier = (modifier: ts.Modifier) : boolean => modifier.kind === ts.SyntaxKind.AsyncKeyword;
    modifiers && (hasAsync = modifiers.some(checkAsyncModifier));
    const funcKind: string = hasAsync ? 'Async generator' : 'Generator';
    const message: string = `'@Concurrent' can not be used on '${funcKind}' function declaration.`;
    addLog(LogType.ERROR, message, decorators![0].pos, log, sourceFile, { code: '10905122' });
  }
}

function collectLocalStorageName(node: ts.Decorator): void {
  if (node && node.expression && ts.isCallExpression(node.expression)) {
    if (node.expression.arguments && node.expression.arguments.length) {
      node.expression.arguments.forEach((item: ts.Node, index: number) => {
        if (ts.isIdentifier(item) && index === 0) {
          componentCollection.localStorageName = item.getText();
          componentCollection.localStorageNode = item;
        } else if (ts.isObjectLiteralExpression(item) && index === 0) {
          componentCollection.localStorageName = null;
          componentCollection.localStorageNode = item;
        } else {
          componentCollection.localSharedStorage = item;
        }
      });
    }
  } else {
    componentCollection.localStorageName = null;
    componentCollection.localStorageNode = null;
  }
}

let needProcessAvailable: boolean = false;
let useCheckerlessImportTransform: boolean = false;

function checkUISyntax(filePath: string, allComponentNames: Set<string>, content: string,
  log: LogInfo[], sourceFile: ts.SourceFile | null, fileQuery: string,
  checkerlessImportTransform: boolean): void {
  if (!sourceFile) {
    sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.ETS);
  }
  needProcessAvailable = content.includes('.apiAvailable');
  useCheckerlessImportTransform = checkerlessImportTransform;
  visitAllNode(sourceFile, sourceFile, allComponentNames, log, false, false, false, false, fileQuery, false, false,
    undefined, undefined);
}

function visitAllNode(node: ts.Node, sourceFileNode: ts.SourceFile, allComponentNames: Set<string>,
  log: LogInfo[], structContext: boolean, classContext: boolean, isObservedClass: boolean,
  isComponentV2: boolean, fileQuery: string, isObservedV1Class: boolean, isSendableClass: boolean,
  classNode: ts.ClassDeclaration | undefined, structNode: ts.StructDeclaration | undefined): void {
  if (ts.isStructDeclaration(node) && node.name && ts.isIdentifier(node.name)) {
    structContext = true;
    const structName: string = node.name.escapedText.toString();
    structNode = node;
    const structInfo: StructInfo = processStructComponentV2.getOrCreateStructInfo(structName);
    if (structInfo.isComponentV2) {
      processStructComponentV2.parseComponentProperty(node, structInfo, log, sourceFileNode);
      isComponentV2 = true;
    } else {
      collectComponentProps(node, structInfo);
    }
  }
  if (ts.isClassDeclaration(node) && node.name && ts.isIdentifier(node.name)) {
    classContext = true;
    classNode = node;
    [isObservedV1Class, isObservedClass, isSendableClass] = parseClassDecorator(node, sourceFileNode, log);
  }
  if (ts.isMethodDeclaration(node) || ts.isFunctionDeclaration(node)) {
    methodDecoratorCollect(node, log, sourceFileNode);
    if (hasDecorator(node, COMPONENT_CONCURRENT_DECORATOR)) {
      // ark compiler's feature
      checkConcurrentDecorator(node, log, sourceFileNode);
    }
    if (ts.isMethodDeclaration(node) && structNode) {
      checkComponentReuseSyntax(node, structNode, log, sourceFileNode);
    }
    validateFunction(node, sourceFileNode, log);
  }
  if (isMixCompile() && ts.isPropertyDeclaration(node) && node.modifiers === undefined) {
    const checkObserved = validateObservedProperty(node, isComponentV2, log, sourceFileNode);
    if (checkObserved) {
      return;
    }
  }
  if (useCheckerlessImportTransform) {
    processAvailableNode(node);
  }
  checkDecoratorCount(node, sourceFileNode, log);
  checkDecorator(sourceFileNode, node, log, structContext, classContext, isObservedClass, isComponentV2,
    isObservedV1Class, isSendableClass, classNode, structNode);
  ts.forEachChild(node, (child: ts.Node) => visitAllNode(child, sourceFileNode, allComponentNames, log,
    structContext, classContext, isObservedClass, isComponentV2, fileQuery, isObservedV1Class, isSendableClass,
    classNode, structNode));
  structContext = false;
  classContext = false;
  isObservedClass = false;
  isObservedV1Class = false;
  isSendableClass = false;
  classNode = undefined;
  structNode = undefined;
}

function processAvailableNode(node: ts.Node): void {
  if (!processedAvailableNodes) {
    return;
  }
  if (needProcessAvailable && !isPointVersion(projectConfig.originCompatibleSdkVersion) && isApiAvailableStatement(node)) {
    const key: string = node.getSourceFile().fileName + '_' + node.pos + '_' + node.end;
    if (processedAvailableNodes.has(key)) {
      return;
    }
    const result = processAvailableStatement(node);
    if (result !== undefined) {
      processedAvailableNodes.set(key, result);
    }
  }
  return;
}

function validateObservedProperty(node: ts.PropertyDeclaration, isComponentV2: boolean, log: LogInfo[],
  sourceFileNode: ts.SourceFile): boolean {
  if (!node.initializer) {
    return false;
  }
  if (ts.isNewExpression(node.initializer)) {
    if (checkNewExpressionForObserved(node.initializer, node, isComponentV2, log, sourceFileNode)) {
      return true;
    }
  }
  if (ts.isArrayLiteralExpression(node.initializer) && node.initializer.elements?.length > 0) {
    for (const element of (node.initializer as ts.ArrayLiteralExpression).elements) {
      if (ts.isNewExpression(element)) {
        if (checkNewExpressionForObserved(element, node, isComponentV2, log, sourceFileNode)) {
          return true;
        }
      }
    }
  }
  return false;
}

function checkNewExpressionForObserved(newExpression: ts.NewExpression, propertyNode: ts.PropertyDeclaration,
  isComponentV2: boolean, log: LogInfo[], sourceFileNode: ts.SourceFile): boolean {
  if (!ts.isIdentifier(newExpression.expression)) {
    return false;
  }
  const symbol = getSymbolIfAliased(newExpression.expression);
  if (!symbol?.valueDeclaration) {
    return false;
  }
  const filePath = symbol.valueDeclaration.getSourceFile().fileName;
  const languageVersion = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
  if (languageVersion?.languageVersion === ARKTS_1_2) {
    const [hasObserved, hasObservedV2] = checkObservedProperty(propertyNode);
    if ((isComponentV2 && hasObserved) || (!isComponentV2 && hasObservedV2)) {
      const decoratorType = isComponentV2 ? 'Observed' : 'ObservedV2';
      const message = `The type of the regular property cannot be a class decorated with @${decoratorType} when interop.`;
      addLog(LogType.ERROR, message, propertyNode.getStart(), log, sourceFileNode, { code: '10905502' });
      return true;
    }
  }
  return false;
}

function getHasObserved(symbol: ts.Symbol): [boolean, boolean] {
  if (!symbol?.valueDeclaration || !ts.isClassDeclaration(symbol.valueDeclaration) ||
    !symbol.valueDeclaration.modifiers) {
    return [false, false];
  }
  let hasObserved = false;
  let hasObservedV2 = false;
  for (const decorator of symbol.valueDeclaration.modifiers) {
    if (ts.isDecorator(decorator) && ts.isIdentifier(decorator.expression)) {
      const decoratorName: string = decorator.expression.escapedText.toString();
      if (decoratorName === 'Observed') {
        hasObserved = true;
      } else if (decoratorName === 'ObservedV2') {
        hasObservedV2 = true;
      }
    }
  }
  return [hasObserved, hasObservedV2];
}

function checkObservedProperty(node: ts.PropertyDeclaration): [boolean, boolean] {
  if (!node.type) {
    return [false, false];
  }
  if (ts.isTypeReferenceNode(node.type) && ts.isIdentifier(node.type.typeName)) {
    const symbol: ts.Symbol = getSymbolIfAliased(node.type.typeName);
    return getHasObserved(symbol);
  } else if (ts.isArrayTypeNode(node.type) && ts.isTypeReferenceNode(node.type.elementType) && ts.isIdentifier((node.type.elementType.typeName))) {
    const symbol: ts.Symbol = getSymbolIfAliased(node.type.elementType.typeName);
    return getHasObserved(symbol);
  } else if (node.type && ts.isUnionTypeNode(node.type)) {
    const classResult: ClassDecoratorResult = new ClassDecoratorResult();
    validatePropertyType(node.type, classResult, true);
    return [classResult.hasObserved, classResult.hasObservedV2];
  }
  return [false, false];
}

function checkComponentReuseSyntax(
  node: ts.MethodDeclaration,
  structNode: ts.StructDeclaration,
  log: LogInfo[],
  sourceFileNode: ts.SourceFile
): void {
  const decorators: readonly ts.Decorator[] = ts.getAllDecorators(node);
  const decoratorNames: string[] = decorators.map(decoratorItem => {
    return getDecoratorName(decoratorItem);
  });

  // Check if lifecycle decorators are used together with @Builder/@Styles
  const lifecycleDecoratorsWarn = decoratorNames.filter(name =>
    constantDefine.COMPONENT_LIFECYCLE_MEMBER_DECORATOR_WARN.includes(name)
  );
  const lifecycleDecoratorsError = decoratorNames.filter(name =>
    constantDefine.COMPONENT_LIFECYCLE_MEMBER_DECORATOR_ERROR.includes(name)
  );
  const builderAndStyles: string[] = [COMPONENT_BUILDER_DECORATOR, COMPONENT_STYLES_DECORATOR];
  const builderStylesDecorators = decoratorNames.filter(name =>
    builderAndStyles.includes(name)
  );

  // Check WARN level lifecycle decorators
  if (lifecycleDecoratorsWarn.length > 0 && builderStylesDecorators.length > 0) {
    const message = `Lifecycle decorators ${lifecycleDecoratorsWarn.join(', ')} cannot be used together with ${builderStylesDecorators.join(', ')}.`;
    addLog(LogType.WARN, message, node.getStart(), log, sourceFileNode);
  }

  // Check ERROR level lifecycle decorators
  if (lifecycleDecoratorsError.length > 0 && builderStylesDecorators.length > 0) {
    const message = `Lifecycle decorators ${lifecycleDecoratorsError.join(', ')} cannot be used together with ${builderStylesDecorators.join(', ')}.`;
    addLog(LogType.ERROR, message, node.getStart(), log, sourceFileNode, { code: '10905383' });
  }

  for (let i = 0; i < decoratorNames.length; i++) {
    if (constantDefine.COMPONENT_LIFECYCLE_MEMBER_DECORATOR.includes(decoratorNames[i])) {
      handleLifecycleDecorator(decoratorNames[i], structNode, node, log, sourceFileNode);
    }
  }
}

const v1ComponentDecorators: string[] = [
  'State', 'Prop', 'Link', 'Provide', 'Consume', 'ObjectLink',
  'StorageLink', 'StorageProp', 'LocalStorageLink', 'LocalStorageProp'
];
const v2ComponentDecorators: string[] = [
  'Local', 'Param', 'Event', 'Provider', 'Consumer'
];

function validatePropertyInStruct(structContext: boolean, decoratorNode: ts.Identifier,
  decoratorName: string, sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  if (structContext) {
    const isV1Decorator: boolean = v1ComponentDecorators.includes(decoratorName);
    const isV2Decorator: boolean = v2ComponentDecorators.includes(decoratorName);
    if (!isV1Decorator && !isV2Decorator) {
      return;
    }
    const classResult: ClassDecoratorResult = new ClassDecoratorResult();
    const propertyNode: ts.PropertyDeclaration = getPropertyNodeByDecorator(decoratorNode);
    const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
    if (propertyNode && propertyNode.type && checker) {
      validatePropertyType(propertyNode.type, classResult);
    }
    let message: string;
    if (isV1Decorator && classResult.hasObservedV2) {
      message = `The type of the '@${decoratorName}' property can not be a class decorated with '@ObservedV2'.`;
      addLog(LogType.ERROR, message, decoratorNode.getStart(), log, sourceFileNode, { code: '10905348' });
      return;
    }
  }
}

function validatePropertyInStructInterop(structContext: boolean, decoratorNode: ts.Identifier,
  decoratorName: string, sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  if (!structContext) {
    return;
  }
  const isV1Decorator: boolean = v1ComponentDecorators.includes(decoratorName);
  const isV2Decorator: boolean = v2ComponentDecorators.includes(decoratorName);
  if (!isV1Decorator && !isV2Decorator) {
    return;
  }
  const classResult: ClassDecoratorResult = new ClassDecoratorResult();
  let classResultInterop: ClassDecoratorResult | undefined;
  const propertyNode: ts.PropertyDeclaration = getPropertyNodeByDecorator(decoratorNode);
  if (!propertyNode?.initializer) {
    return;
  }
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (propertyNode.type && checker) {
    validatePropertyType(propertyNode.type, classResult);
    if (isMixCompile()) {
      classResultInterop = new ClassDecoratorResult();
      validatePropertyType(propertyNode.type, classResultInterop, true);
    }
  }
  if (structContext) {
    if (isMixCompile() && classResultInterop) {
      if (checkInteropInitialization(propertyNode, decoratorNode, decoratorName, isV1Decorator, isV2Decorator,
        classResultInterop, log, sourceFileNode)) {
        return;
      }
    }
    if (!isMixCompile() && isV1Decorator && classResult.hasObservedV2) {
      const message = `The type of the '@${decoratorName}' property can not be a class decorated with '@ObservedV2'`;
      addLog(LogType.ERROR, message, decoratorNode.getStart(), log, sourceFileNode, { code: '10905348' });
      return;
    }
  }
}

function checkInteropInitialization(propertyNode: ts.PropertyDeclaration, decoratorNode: ts.Identifier,
  decoratorName: string, isV1Decorator: boolean, isV2Decorator: boolean, classResult: ClassDecoratorResult,
  log: LogInfo[], sourceFileNode: ts.SourceFile): boolean {
  if (ts.isNewExpression(propertyNode.initializer)) {
    if (checkDecoratorNewExpressionForObserved(propertyNode.initializer, decoratorNode, decoratorName, isV1Decorator,
      isV2Decorator, classResult, log, sourceFileNode)) {
      return true;
    }
  }
  if (ts.isArrayLiteralExpression(propertyNode.initializer) && propertyNode.initializer.elements?.length > 0) {
    for (const element of propertyNode.initializer.elements) {
      if (ts.isNewExpression(element) &&
        checkDecoratorNewExpressionForObserved(element, decoratorNode, decoratorName, isV1Decorator,
          isV2Decorator, classResult, log, sourceFileNode)) {
        return true;
      }
    }
  }
  return false;
}

function checkDecoratorNewExpressionForObserved(newExpression: ts.NewExpression, decoratorNode: ts.Identifier,
  decoratorName: string, isV1Decorator: boolean, isV2Decorator: boolean, classResult: ClassDecoratorResult,
  log: LogInfo[], sourceFileNode: ts.SourceFile): boolean {
  if (!ts.isIdentifier(newExpression.expression)) {
    return false;
  }
  const symbol = getSymbolIfAliased(newExpression.expression);
  if (!symbol?.valueDeclaration) {
    return false;
  }
  const filePath = symbol.valueDeclaration.getSourceFile().fileName;
  const languageVersion = FileManager.getInstance().getLanguageVersionByFilePath(filePath);
  if (languageVersion?.languageVersion === ARKTS_1_2) {
    if ((isV1Decorator && classResult.hasObservedV2) || (isV2Decorator && classResult.hasObserved)) {
      const decoratorVersion = isV1Decorator ? 'ObservedV2' : 'Observed';
      const message = `The type of the @${decoratorName} property can not be a class decorated with` +
        ` @${decoratorVersion} when interop.`;
      addLog(LogType.ERROR, message, decoratorNode.getStart(), log, sourceFileNode, { code: '10905502' });
      return true;
    }
  }
  return false;
}

function getPropertyNodeByDecorator(decoratorNode: ts.Identifier): ts.PropertyDeclaration {
  if (ts.isDecorator(decoratorNode.parent) && ts.isPropertyDeclaration(decoratorNode.parent.parent)) {
    return decoratorNode.parent.parent;
  }
  if (ts.isCallExpression(decoratorNode.parent) && ts.isDecorator(decoratorNode.parent.parent) &&
    ts.isPropertyDeclaration(decoratorNode.parent.parent.parent)) {
    return decoratorNode.parent.parent.parent;
  }
  return undefined;
}

function validatePropertyType(node: ts.TypeNode, classResult: ClassDecoratorResult, isInterop: boolean = false): void {
  if (ts.isUnionTypeNode(node) && node.types && node.types.length) {
    node.types.forEach((item: ts.TypeNode) => {
      validatePropertyType(item, classResult, isInterop);
    });
  }
  if (ts.isTypeReferenceNode(node) && node.typeName) {
    const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
    const typeNode: ts.Type = checker?.getTypeAtLocation(node.typeName);
    parsePropertyType(typeNode, classResult);
  }
  if (isMixCompile() && isInterop && ts.isArrayTypeNode(node) && ts.isTypeReferenceNode(node.elementType) && node.elementType.typeName) {
    const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
    const typeNode: ts.Type = checker?.getTypeAtLocation(node.elementType.typeName);
    parsePropertyType(typeNode, classResult);
  }
}

function parsePropertyType(type: ts.Type, classResult: ClassDecoratorResult): void {
  // @ts-ignore
  if (type && type.types && type.types.length) {
    // @ts-ignore
    type.types.forEach((item: ts.Type) => {
      parsePropertyType(item, classResult);
    });
  }
  if (type && type.symbol && type.symbol.valueDeclaration &&
    ts.isClassDeclaration(type.symbol.valueDeclaration)) {
    const result: ClassDecoratorResult = getClassDecoratorResult(type.symbol.valueDeclaration);
    if (result.hasObserved) {
      classResult.hasObserved = result.hasObserved;
    }
    if (result.hasObservedV2) {
      classResult.hasObservedV2 = result.hasObservedV2;
    }
  }
}

function checkDecoratorCount(node: ts.Node, sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  if (ts.isPropertyDeclaration(node) || ts.isGetAccessor(node) || ts.isMethodDeclaration(node)) {
    const decorators: readonly ts.Decorator[] = ts.getAllDecorators(node);
    let innerDecoratorCount: number = 0;
    const excludeDecorators: string[] = ['@Require', '@Once'];
    const v1MethodDecorators: string[] = ['@Builder', '@Styles'];
    const v1DecoratorMap: Map<string, number> = new Map<string, number>();
    const v2DecoratorMap: Map<string, number> = new Map<string, number>();
    let checkDecoratorCount: number = 0;
    decorators.forEach((item: ts.Decorator) => {
      const decoratorName: string = item.getText().replace(/\([^\(\)]*\)/, '');
      if (!excludeDecorators.includes(decoratorName) && (constantDefine.DECORATOR_V2.includes(decoratorName) ||
        decoratorName === constantDefine.DECORATOR_BUILDER_PARAM ||
        decoratorName === constantDefine.DECORATOR_ENV ||
        decoratorName === constantDefine.DECORATOR_CUSTOM_ENV)) {
        const count: number = v2DecoratorMap.get(decoratorName) || 0;
        v2DecoratorMap.set(decoratorName, count + 1);
        return;
      }
      if (v1MethodDecorators.includes(decoratorName)) {
        const count: number = v1DecoratorMap.get(decoratorName) || 0;
        v1DecoratorMap.set(decoratorName, count + 1);
        return;
      }
      if (decoratorName === COMPONENT_LOCAL_BUILDER_DECORATOR && decorators.length > 1) {
        checkDecoratorCount = checkDecoratorCount + 1;
        return;
      }
    });
    const v2DecoratorMapKeys: string[] = Array.from(v2DecoratorMap.keys());
    const v2DecoratorMapValues: number[] = Array.from(v2DecoratorMap.values());
    const v1DecoratorMapKeys: string[] = Array.from(v1DecoratorMap.keys());
    const v1DecoratorMapValues: number[] = Array.from(v1DecoratorMap.values());
    innerDecoratorCount = v2DecoratorMapKeys.length + v1DecoratorMapKeys.length;
    logMessageCollection.checkLocalBuilderDecoratorCount(node, sourceFileNode, checkDecoratorCount, log);
    if (innerDecoratorCount > 1) {
      const message: string = 'The member property or method can not be decorated by multiple built-in decorators.';
      addLog(LogType.ERROR, message, node.getStart(), log, sourceFileNode, { code: '10905121' });
    }
    const v2Duplicate: boolean = v2DecoratorMapValues.length &&
      v2DecoratorMapValues.some((count: number) => count > 1);
    const v1Duplicate: boolean = v1DecoratorMapValues.length &&
      v1DecoratorMapValues.some((count: number) => count > 1);
    if (v1Duplicate) {
      const duplicateDecorators: string = findDuplicateDecoratorMethod(v1DecoratorMapKeys, v1DecoratorMapValues);
      const duplicateMessage: string = `Duplicate '${duplicateDecorators}' decorators for method are not allowed.`;
      addLog(LogType.WARN, duplicateMessage, node.getStart(), log, sourceFileNode);
    } else if (v2Duplicate) {
      const duplicateDecorators: string = findDuplicateDecoratorMethod(v2DecoratorMapKeys, v2DecoratorMapValues);
      const duplicateMessage: string = `Duplicate '${duplicateDecorators}' decorators for method are not allowed.`;
      addLog(LogType.ERROR, duplicateMessage, node.getStart(), log, sourceFileNode, { code: '10905119' });
    }
  }
}

function findDuplicateDecoratorMethod(mapKeys: string[], mapValues: number[]): string {
  const duplicateDecorators: string[] = [];
  mapValues.forEach((value, index) => {
    value > 1 && duplicateDecorators.push(mapKeys[index]);
  });
  const output = duplicateDecorators.length > 1 ?
    duplicateDecorators.join(', ') : duplicateDecorators[0];
  return output;
}

export function methodDecoratorCollect(node: ts.MethodDeclaration | ts.FunctionDeclaration,
  log: LogInfo[] | null = null, sourceFileNode: ts.SourceFile | null = null): void {
  const extendResult: ExtendResult = { decoratorName: '', componentName: '' };
  const builderCondition: builderConditionType = {
    isBuilder: false,
    isLocalBuilder: false
  };
  if (isBuilderOrLocalBuilder(node, builderCondition)) {
    if (builderCondition.isBuilder) {
      if (log && sourceFileNode && !ts.isFunctionDeclaration(node)) {
        validateMemberBuilderDecoratorArguments(node, log, sourceFileNode);
      }
      CUSTOM_BUILDER_METHOD.add(node.name.getText());
      if (ts.isFunctionDeclaration(node)) {
        GLOBAL_CUSTOM_BUILDER_METHOD.add(node.name.getText());
      } else {
        INNER_CUSTOM_BUILDER_METHOD.add(node.name.getText());
      }
    } else if (builderCondition.isLocalBuilder) {
      INNER_CUSTOM_LOCALBUILDER_METHOD.add(node.name.getText());
    }
  } else if (ts.isFunctionDeclaration(node) && isExtendFunction(node, extendResult)) {
    if (extendResult.decoratorName === CHECK_COMPONENT_EXTEND_DECORATOR) {
      collectExtend(EXTEND_ATTRIBUTE, extendResult.componentName, node.name.getText());
    }
    if (extendResult.decoratorName === CHECK_COMPONENT_ANIMATABLE_EXTEND_DECORATOR) {
      collectExtend(storedFileInfo.getCurrentArkTsFile().animatableExtendAttribute,
        extendResult.componentName, node.name.getText());
    }
  } else if (hasDecorator(node, COMPONENT_STYLES_DECORATOR)) {
    const stylesSdkApis: ISdkApiValues | undefined = fetchStylesDecoratorVersionCondition(node, transformLog.errors);
    if (stylesSdkApis && ts.isFunctionDeclaration(node)) {
      GLOBAL_STYLE_VERSION.set(node.name.getText(), stylesSdkApis);
    } else if (stylesSdkApis && ts.isMethodDeclaration(node)) {
      INNER_STYLE_VERSION.set(node.name.getText(), stylesSdkApis);
    }
    collectStyles(node);
  }
}

/**
 * Checker whether the function's name is the same with common attributes 
 * or the component's private attributes 
 * @param {string} componentName the component extended by the function
 * @param {string} attributeName the name of the extend function
 * @return {*}  {boolean} whether the function's name is the same with common
 * attributes or the component's private attributes
 */
function checkComponentAttrs(componentName: string, attributeName: string): boolean {
  if (COMPONENT_MAP[componentName] && COMPONENT_MAP[componentName].attrs) {
    // read the private attributes of the extend component
    const compSet: Set<string> = new Set(COMPONENT_MAP[componentName].attrs);
    const checkSet: Set<string> = new Set([...compSet, ...COMMON_ATTRS,
      ...GESTURE_ATTRS, ...TRANSITION_COMMON_ATTRS, ...FOREACH_ATTRIBUTE]);
    return checkSet.has(attributeName);
  }
  return false;
}

function collectStyles(node: ts.FunctionLikeDeclarationBase): void {
  if (ts.isBlock(node.body) && node.body.statements) {
    if (ts.isFunctionDeclaration(node)) {
      GLOBAL_STYLE_FUNCTION.set(node.name.getText(), node.body);
    } else {
      INNER_STYLE_FUNCTION.set(node.name.getText(), node.body);
    }
    STYLES_ATTRIBUTE.add(node.name.getText());
    BUILDIN_STYLE_NAMES.add(node.name.getText());
  }
}

function validateFunction(node: ts.MethodDeclaration | ts.FunctionDeclaration,
  sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  if (ts.isFunctionDeclaration(node)) {
    const decorators: readonly ts.Decorator[] = ts.getAllDecorators(node);
    const decoratorMap: Map<string, number> = new Map<string, number>();
    const extendResult: ExtendResult = { decoratorName: '', componentName: '' };
    decorators.forEach((item: ts.Decorator) => {
      const decoratorName: string = item.getText().replace(/\([^\(\)]*\)/, '')
        .replace(/^@/, '').trim();
      const count: number = decoratorMap.get(decoratorName) || 0;
      decoratorMap.set(decoratorName, count + 1);
    });
    const decoratorValues: number[] = Array.from(decoratorMap.values());
    const decoratorKeys: string[] = Array.from(decoratorMap.keys());
    const hasDuplicate: boolean = decoratorValues.length &&
      decoratorValues.some((count: number) => count > 1);
    if (hasDuplicate) {
      const duplicateDecorators: string = findDuplicateDecoratorFunction(decoratorKeys, decoratorValues);
      const message: string = `Duplicate '@${duplicateDecorators}' decorators for function are not allowed.`;
      addLog(LogType.WARN, message, node.getStart(), log, sourceFileNode);
    }
    if (decoratorKeys.length > 1 || decoratorKeys.includes('LocalBuilder')) {
      const message: string = 'A function can only be decorated by one of the ' +
        `'@AnimatableExtend', '@Builder', '@Extend', '@Styles', '@Concurrent' and '@Sendable'.`;
      addLog(LogType.ERROR, message, node.getStart(), log, sourceFileNode, { code: '10905117' });
    }
    if (isExtendFunction(node, extendResult) &&
      (extendResult.decoratorName === CHECK_COMPONENT_EXTEND_DECORATOR) &&
      checkComponentAttrs(extendResult.componentName, node.name.getText())) {
      const message: string = `The '@Extend' function cannot have the same name as` +
        ` the built-in style attribute '${node.name.getText()}'` +
        ` of the component '${extendResult.componentName}'.`;
      checkNameAttrCalled(node) ?
        addLog(LogType.ERROR, message, node.getStart(), log, sourceFileNode, { code: '10905360' }) :
        addLog(LogType.WARN, message, node.getStart(), log, sourceFileNode);
    }
    validateGlobalBuilderDecoratorArguments(node, sourceFileNode, log);
  }
}

function findBuilderDecorator(node: ts.MethodDeclaration | ts.FunctionDeclaration): ts.Decorator | undefined {
  return findBuilderDecoratorOf(ts.getAllDecorators(node));
}

function validateMemberBuilderDecoratorArguments(node: ts.MethodDeclaration,
  log: LogInfo[], sourceFileNode: ts.SourceFile): void {
  const builderDecorator: ts.Decorator | undefined = findBuilderDecorator(node);
  if (builderDecorator && ts.isCallExpression(builderDecorator.expression) &&
    builderDecorator.expression.arguments.length) {
    addLog(LogType.ERROR,
      'Only global functions decorated with @Builder support parameter passing.',
      builderDecorator.getStart(), log, sourceFileNode,
      { code: ERROR_CODE_BUILDER_DECORATOR_ONLY_GLOBAL });
  }
}

function validateGlobalBuilderDecoratorArguments(node: ts.FunctionDeclaration,
  sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  const builderDecorator: ts.Decorator | undefined = findBuilderDecorator(node);
  validateBuilderOptionsKeys(builderDecorator, log);
  if (!builderDecorator || !ts.isCallExpression(builderDecorator.expression)) {
    // bare '@Builder': original usage, no diagnostic
    return;
  }
  const options: BuilderDecoratorOptions | undefined = parseBuilderDecoratorOptions(
    ts.getAllDecorators(node));
  const pos: number = builderDecorator.getStart();
  if (!options) {
    // undefined has exactly one meaning here: the decorator passes arguments that
    // are not a single options object literal
    addLog(LogType.ERROR,
      'The @Builder decorator supports passing only object literals.',
      pos, log, sourceFileNode, { code: ERROR_CODE_BUILDER_DECORATOR_LITERAL_ONLY });
    return;
  }
  if (options.valueInvalid) {
    // non-empty literal carries no explicit boolean isPlaceholder: key missing,
    // misspelled, or value not a boolean literal
    addLog(LogType.ERROR,
      'The \'isPlaceholder\' option of the @Builder decorator only supports passing boolean literal.',
      pos, log, sourceFileNode, { code: ERROR_CODE_BUILDER_PLACEHOLDER_BOOL_ONLY });
    return;
  }
  if (options.isPlaceholder && node.parameters.length) {
    addLog(LogType.ERROR,
      'An @Builder function with placeholder capabilities does not support parameter passing.',
      pos, log, sourceFileNode, { code: ERROR_CODE_BUILDER_PLACEHOLDER_NO_PARAM });
  }
}
function findDuplicateDecoratorFunction(mapKeys: string[], mapValues: number[]): string {
  const duplicateDecorators: string[] = [];
  mapValues.forEach((value, index) => {
    value > 1 && duplicateDecorators.push(mapKeys[index]);
  });
  const output = duplicateDecorators.length > 1 ?
    duplicateDecorators.join(', @') : duplicateDecorators[0];
  return output;
}


/**
 * check whether the extend decorated function is called by itself
 * @param {ts.FunctionDeclaration} node
 * @return {*}  {boolean} if the extend decorated functio is called by itself
 */
function checkNameAttrCalled(node: ts.FunctionDeclaration): boolean {
  const functionName: string = node.name.getText();
  if (!node.body.statements.length) {
    return false;
  }
  const startExpression: ts.Node = node.body.statements[0];
  if (ts.isExpressionStatement(startExpression) &&
    ts.isCallExpression(startExpression.expression)) {
    const attrsNames: Set<string> = new Set();
    collectAttrsNames(startExpression.expression, attrsNames);
    return attrsNames.has(functionName);
  }
  return false;
}


/**
 * collect the attributes called in an extend decorated function
 * @param {ts.CallExpression} node
 * @param {Set<string>} attrsNames a set used to collect attributes
 * @return {*}  {void}
 */
function collectAttrsNames(node: ts.CallExpression, attrsNames: Set<string>): void {
  if (!ts.isPropertyAccessExpression(node.expression)) {
    return;
  }
  const newNode: ts.PropertyAccessExpression = node.expression;
  attrsNames.add(newNode.name.getText());
  if (ts.isCallExpression(newNode.expression)) {
    collectAttrsNames(newNode.expression, attrsNames);
  }
}

function checkDecorator(sourceFileNode: ts.SourceFile, node: ts.Node,
  log: LogInfo[], structContext: boolean, classContext: boolean, isObservedClass: boolean,
  isComponentV2: boolean, isObservedV1Class: boolean, isSendableClass: boolean,
  classNode: ts.ClassDeclaration | undefined, structNode: ts.StructDeclaration | undefined): void {
  if (ts.isIdentifier(node) && (ts.isDecorator(node.parent) ||
    (ts.isCallExpression(node.parent) && ts.isDecorator(node.parent.parent)))) {
    const decoratorName: string = node.escapedText.toString();
    setLocalBuilderInFile(decoratorName);
    validateStructDecorator(sourceFileNode, node, log, structContext, decoratorName, isComponentV2, structNode);
    validateMethodDecorator(sourceFileNode, node, log, structContext, decoratorName);
    validateClassDecorator(sourceFileNode, node, log, classContext, decoratorName, isObservedClass,
      isObservedV1Class, isSendableClass, classNode);
    if (isMixCompile()) {
      validatePropertyInStructInterop(structContext, node, decoratorName, sourceFileNode, log);
    } else {
      validatePropertyInStruct(structContext, node, decoratorName, sourceFileNode, log);
    }
    validateBuilderDecorator(node, sourceFileNode, log, decoratorName);
    return;
  }
  if (ts.isDecorator(node)) {
    validateSingleDecorator(node, sourceFileNode, log, isComponentV2);
  }
}

function setLocalBuilderInFile(decoratorName: string): void {
  if (decoratorName === 'LocalBuilder') {
    storedFileInfo.hasLocalBuilderInFile = true;
  }
}

function validateSingleDecorator(node: ts.Decorator, sourceFileNode: ts.SourceFile,
  log: LogInfo[], isComponentV2: boolean): void {
  const decoratorName: string = node.getText().replace(/\([^\(\)]*\)/, '');
  if (decoratorName === constantDefine.COMPUTED_DECORATOR && node.parent && !ts.isGetAccessor(node.parent)) {
    const message: string = `'@Computed' can only decorate 'GetAccessor'.`;
    addLog(LogType.ERROR, message, node.getStart(), log, sourceFileNode, { code: '10905116' });
    return;
  }
  const partialDecoratorCollection: string[] = [constantDefine.MONITOR_DECORATOR, COMPONENT_LOCAL_BUILDER_DECORATOR,
    constantDefine.SYNC_MONITOR_DECORATOR];
  if (partialDecoratorCollection.includes(decoratorName) && node.parent &&
    !ts.isMethodDeclaration(node.parent)) {
    const message: string = `'${decoratorName}' can only decorate method.`;
    addLog(LogType.ERROR, message, node.getStart(), log, sourceFileNode, { code: '10905115' });
    return;
  }
  if (isMemberForComponentV2(decoratorName, isComponentV2) && node.parent &&
    !ts.isPropertyDeclaration(node.parent)) {
    const message: string = `'${decoratorName}' can only decorate member property.`;
    addLog(LogType.ERROR, message, node.getStart(), log, sourceFileNode, { code: '10905346' });
    return;
  }
}

function isMemberForComponentV2(decoratorName: string, isComponentV2: boolean): boolean {
  return constantDefine.COMPONENT_MEMBER_DECORATOR_V2.includes(decoratorName) ||
    (isComponentV2 && decoratorName === '@BuilderParam');
}

const classDecorators: string[] = [CLASS_TRACK_DECORATOR, CLASS_MIN_TRACK_DECORATOR, MIN_OBSERVED];
const classMemberDecorators: string[] = [CLASS_TRACK_DECORATOR, CLASS_MIN_TRACK_DECORATOR, TYPE,
  constantDefine.MONITOR, constantDefine.COMPUTED, constantDefine.SYNC_MONITOR];
const monitorDecorators: string[] = [constantDefine.SYNC_MONITOR, constantDefine.MONITOR];

function validTypeCallback(node: ts.Identifier): boolean {
  let isSdkPath: boolean = true;
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (checker && process.env.compileTool === 'rollup') {
    const symbolObj: ts.Symbol = getSymbolIfAliased(node);
    const fileName: string = symbolObj?.valueDeclaration?.getSourceFile()?.fileName;
    isSdkPath = /@ohos.arkui.*/.test(fileName);
  }
  return isSdkPath;
}

function isTypeFromSdkCallback(classContext: boolean, decoratorName: string, isTypeFromSdk: boolean): boolean {
  if (!classContext && decoratorName === TYPE && isTypeFromSdk) {
    return true;
  }
  return false;
}

function validateClassDecorator(sourceFileNode: ts.SourceFile, node: ts.Identifier, log: LogInfo[],
  classContext: boolean, decoratorName: string, isObservedClass: boolean, isObservedV1Class: boolean,
  isSendableClass: boolean, classNode: ts.ClassDeclaration | undefined): void {
  const isTypeFromSdk: boolean = validTypeCallback(node);
  if (!classContext && (classDecorators.includes(decoratorName) || isTypeFromSdkCallback(classContext, decoratorName, isTypeFromSdk))) {
    const message: string = `The '@${decoratorName}' decorator can decorate only member variables of a class.`;
    addLog(LogType.ERROR, message, node.pos, log, sourceFileNode, { code: '10905345' });
  } else if (classContext && classMemberDecorators.includes(decoratorName)) {
    validateMemberInClass(isObservedClass, decoratorName, node, log, sourceFileNode, isObservedV1Class, isSendableClass,
      isTypeFromSdk, classNode);
  }
}

function validateMemberInClass(isObservedClass: boolean, decoratorName: string, node: ts.Identifier,
  log: LogInfo[], sourceFileNode: ts.SourceFile, isObservedV1Class: boolean, isSendableClass: boolean,
  isTypeFromSdk: boolean, classNode: ts.ClassDeclaration | undefined): void {
  if (decoratorName === CLASS_TRACK_DECORATOR) {
    if (isObservedClass) {
      const message: string = `'@${decoratorName}' cannot be used with classes decorated by '@ObservedV2.'` +
        ` Use the '@Trace' decorator instead.`;
      addLog(LogType.ERROR, message, node.pos, log, sourceFileNode, { code: '10905344' });
    }
    return;
  }
  if (decoratorName === TYPE) {
    if (isTypeFromSdk) {
      validType(sourceFileNode, node, log, decoratorName, isObservedV1Class, isSendableClass);
    }
    return;
  }
  if (monitorDecorators.includes(decoratorName) && isObservedClass && classNode &&
  ts.isCallExpression(node.parent)) {
    const parentCallExpression: ts.CallExpression = node.parent;
    const isMonitor: boolean = decoratorName === constantDefine.MONITOR;
    checkMonitorDecorators(parentCallExpression, sourceFileNode, log, classNode, isMonitor);
  }
  if (!isObservedClass || !isPropertyForTrace(node, decoratorName)) {
    const info: string = decoratorName === CLASS_MIN_TRACK_DECORATOR ? 'variables' : 'method';
    const message: string = `The '@${decoratorName}' can decorate only member '${info}' within a 'class' decorated with '@ObservedV2'.`;
    addLog(LogType.ERROR, message, node.pos, log, sourceFileNode, { code: '10905343' });
    return;
  }
}

function checkMonitorDecorators(parentCallExpression: ts.CallExpression, sourceFileNode: ts.SourceFile,
  log: LogInfo[], classNode: ts.ClassDeclaration | ts.StructDeclaration, isMonitor: boolean): void {
  if (!parentCallExpression.arguments || !parentCallExpression.arguments.length) {
    return;
  }
  let monitorCheckWild: boolean = false;
  let shouldCheck: { needCheck: boolean } = {
    needCheck: true
  };
  if (isMonitor) {
    const firstMonitorArg: ts.Expression = parentCallExpression.arguments[0];
    monitorCheckWild = shouldMonitorCheckWild(firstMonitorArg, shouldCheck);
  }
  parentCallExpression.arguments.forEach((monitorArgument, index) => {
    checkMonitorDecoratorsArg(monitorArgument, sourceFileNode, log,
      isMonitor, index, monitorCheckWild, shouldCheck);
    if (!ts.isStringLiteral(monitorArgument)) {
      return;
    }
    if (isMonitor) {
      checkMonitorDecoratorArgContent(monitorArgument, sourceFileNode, log,
 	         classNode, index, monitorCheckWild);
      return;
    }
    checkSyncMonitorDecoratorArgContent(monitorArgument, sourceFileNode, log, classNode);
  });
}

function checkMonitorDecoratorArgContent(monitorArgument: ts.StringLiteral,
  sourceFileNode: ts.SourceFile, log: LogInfo[],
  classNode: ts.ClassDeclaration | ts.StructDeclaration,
  index: number, shouldCheckWild: boolean = false): void {
  const monitorArg: argWrapper = { value: monitorArgument.text };
  let needCheckContent: boolean = true;
  if (shouldCheckWild) {
    if (index === 0) {
      return;
    }
    needCheckContent = checkWildCard(monitorArgument, sourceFileNode, log, monitorArg, true);
  }
  if (!needCheckContent) {
    return;
  }
  if (monitorArg.value.startsWith('.')) {
    validateMonitorArgExist(monitorArgument, log, sourceFileNode);
    return;
  }
  const monitorArgs: string[] = monitorArg.value.trim().split('.');
  if (!monitorArgs.length) {
    validateMonitorArgExist(monitorArgument, log, sourceFileNode);
    return;
  }
  if (ts.isClassDeclaration(classNode)) {
    checkMonitorDecoratorArgInClass(monitorArgs, classNode,
      monitorArgument, log, sourceFileNode);
  } else {
    checkMonitorDecoratorArgInStruct(monitorArgs, classNode,
      monitorArgument, log, sourceFileNode);
  }
  return;
}

function checkMonitorDecoratorArgInClass(monitorArgs: string[], classNode: ts.ClassDeclaration,
  monitorArgument: ts.StringLiteral, log: LogInfo[], sourceFileNode: ts.SourceFile): void {
  const argsLen: number = monitorArgs.length;
  const firstArg: string = monitorArgs[0];
  if (firstArg === '') {
    validateMonitorArgExist(monitorArgument, log, sourceFileNode);
    return;
  }
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (!checker) {
    return;
  }
  const status: MonitorStatus = {
    currentStatus: MonitorArgsStatus.PASS,
    needCheck: true,
    currentPropertyType: checker.getTypeAtLocation(classNode)
  };
  for (let i = 0; i < argsLen; i++) {
    if (!status.needCheck) {
      statusDecideMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
      return;
    }
    if (!preCheckSingleMonitorArgContent(status, checker, true)) {
      statusDecideMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
      return;
    }
    checkSingleMonitorArgContent(monitorArgs[i], status, checker, true);
  }
  statusDecideMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
}

function checkMonitorDecoratorArgInStruct(monitorArgs: string[], structNode: ts.StructDeclaration,
  monitorArgument: ts.StringLiteral, log: LogInfo[], sourceFileNode: ts.SourceFile): void {
  const argsLen: number = monitorArgs.length;
  const firstArg: string = monitorArgs[0];
  if (firstArg === '') {
    validateMonitorArgExist(monitorArgument, log, sourceFileNode);
    return;
  }
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (!checker) {
    return;
  }
  const status: MonitorStatus = {
    currentStatus: MonitorArgsStatus.PASS,
    needCheck: true,
    currentPropertyType: undefined
  };
  const isFound: boolean = findPropertyInStruct(
    checker, firstArg, status, structNode
  );
  if (!isFound) {
    validateMonitorArgExist(monitorArgument, log, sourceFileNode);
    return;
  }
  for (let i = 1; i < argsLen; i++) {
    if (!status.needCheck) {
      statusDecideMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
      return;
    }
    if (!preCheckSingleMonitorArgContent(status, checker, true)) {
      statusDecideMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
      return;
    }
    checkSingleMonitorArgContent(monitorArgs[i], status, checker, true);
  }
  statusDecideMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
}

interface argWrapper {
  value: string
}

export enum MonitorArgsStatus {
  PASS = 0,
  ERROR = 1,
  WARN = 2
};

interface MonitorStatus {
  currentStatus: MonitorArgsStatus;
  needCheck: boolean;
  currentPropertyType: ts.Type | undefined;
  currentClassNode?: ts.ClassDeclaration | ts.StructDeclaration | undefined;
  visitedTypes?: Set<ts.Type>
  currentPropertyTypeNode?: ts.TypeNode | undefined;
}

function checkSyncMonitorDecoratorArgContent(monitorArgument: ts.StringLiteral,
  sourceFileNode: ts.SourceFile, log: LogInfo[], classNode: ts.ClassDeclaration | ts.StructDeclaration): void {
  const monitorArg: argWrapper = { value: monitorArgument.text };
  const needCheckContent: boolean = checkWildCard(monitorArgument, sourceFileNode, log, monitorArg, false);
  if (!needCheckContent) {
    return;
  }
  if (monitorArg.value.startsWith('.')) {
    validateSyncMonitorArgExist(monitorArgument, log, sourceFileNode, true);
    return;
  }
  const monitorArgs: string[] = monitorArg.value.trim().split('.');
  if (!monitorArgs.length) {
    validateSyncMonitorArgExist(monitorArgument, log, sourceFileNode, true);
    return;
  }
  if (ts.isClassDeclaration(classNode)) {
    checkSyncMonitorDecoratorArgInClass(monitorArgs, classNode,
      monitorArgument, log, sourceFileNode);
  } else {
    checkSyncMonitorDecoratorArgInStruct(monitorArgs, classNode,
      monitorArgument, log, sourceFileNode);
  }
  return;
}

function checkSyncMonitorDecoratorArgInClass(monitorArgs: string[], classNode: ts.ClassDeclaration,
  monitorArgument: ts.StringLiteral, log: LogInfo[], sourceFileNode: ts.SourceFile): void {
  const argsLen: number = monitorArgs.length;
  const firstArg: string = monitorArgs[0];
  if (firstArg === '') {
    validateSyncMonitorArgExist(monitorArgument, log, sourceFileNode, true);
    return;
  }
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (!checker) {
    return;
  }
  const status: MonitorStatus = {
    currentStatus: MonitorArgsStatus.PASS,
    needCheck: true,
    currentPropertyType: checker.getTypeAtLocation(classNode)
  };
  for (let i = 0; i < argsLen; i++) {
    if (!status.needCheck) {
      statusDecideSyncMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
      return;
    }
    if (!preCheckSingleMonitorArgContent(status, checker, false)) {
      statusDecideSyncMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
      return;
    }
    checkSingleMonitorArgContent(monitorArgs[i], status, checker, false);
  }
  statusDecideSyncMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
}

function checkSyncMonitorDecoratorArgInStruct(monitorArgs: string[], structNode: ts.StructDeclaration,
  monitorArgument: ts.StringLiteral, log: LogInfo[], sourceFileNode: ts.SourceFile): void {
  const argsLen: number = monitorArgs.length;
  const firstArg: string = monitorArgs[0];
  if (firstArg === '') {
    validateSyncMonitorArgExist(monitorArgument, log, sourceFileNode, true);
    return;
  }
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (!checker) {
    return;
  }
  const status: MonitorStatus = {
    currentStatus: MonitorArgsStatus.PASS,
    needCheck: true,
    currentPropertyType: undefined
  };
  let propertyName: string = '';
  const isFound: boolean = findPropertyInStruct(
    checker, firstArg, status, structNode
  );
  if (!isFound) {
    validateSyncMonitorArgExist(monitorArgument, log, sourceFileNode, true);
    return;
  }
  for (let i = 1; i < argsLen; i++) {
    if (!status.needCheck) {
      statusDecideSyncMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
      return;
    }
    if (!preCheckSingleMonitorArgContent(status, checker, false)) {
      statusDecideSyncMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
      return;
    }
    checkSingleMonitorArgContent(monitorArgs[i], status, checker, false);
  }
  statusDecideSyncMonitorArgExist(status.currentStatus, monitorArgument, log, sourceFileNode);
}

function preCheckSingleMonitorArgContent(status: MonitorStatus, checker: ts.TypeChecker, isMonitor: boolean): boolean {
  if (status.visitedTypes) {
    status.visitedTypes.clear();
  }
  const currentPropertyType: ts.Type | undefined = status.currentPropertyType;
  if (!currentPropertyType) {
    return false;
  }
  const originType: ts.Type | undefined = getOriginPropertyType(currentPropertyType, checker);
  if (!originType) {
    return false;
  }
  if (checkBasicType(originType)) {
    status.currentStatus = isMonitor ? MonitorArgsStatus.WARN : MonitorArgsStatus.ERROR;
    return false;
  }
  status.currentPropertyType = originType;
  return true;
}

const MonitorBasicType = {
  string: ts.TypeFlags.String,
  number: ts.TypeFlags.Number,
  boolean: ts.TypeFlags.Boolean,
  bigint: ts.TypeFlags.BigInt,
  null: ts.TypeFlags.Null,
  undefined: ts.TypeFlags.Undefined,
  void: ts.TypeFlags.Void,
  enum: ts.TypeFlags.Enum
};

function checkBasicType(
  originType: ts.Type
): boolean {
  const typeFlags: ts.TypeFlags = originType.getFlags();
  const allBasicFlags = Object.values(MonitorBasicType).reduce((sum, flag) => sum | flag, 0);
  return (typeFlags & allBasicFlags) !== 0;
}

function checkSingleMonitorArgContent(singleArg: string, status: MonitorStatus,
  checker: ts.TypeChecker, isMonitor: boolean): boolean {
  if (singleArg === '') {
    status.needCheck = false;
    status.currentStatus = isMonitor ? MonitorArgsStatus.WARN : MonitorArgsStatus.ERROR;
    return false;
  }
  const currentPropertyType: ts.Type = status.currentPropertyType;
  const currentPropertyTypeNode: ts.TypeNode | undefined = status.currentPropertyTypeNode;
  if (!status.visitedTypes) {
    status.visitedTypes = new Set<ts.Type>();
  }
  if (status.visitedTypes.has(currentPropertyType)) {
    status.needCheck = false;
    return false;
  }
  status.visitedTypes.add(currentPropertyType);
  status.currentPropertyType = undefined;
  if (hasNumberPattern(singleArg)) {
    processNumberPattern(status, isMonitor, singleArg, checker);
    return false;
  }
  const symbol = currentPropertyType?.getSymbol();
  const isTypeValid: boolean = checkTypeValid(symbol, currentPropertyType, status);
  if (!isTypeValid) {
    hasAttributeType(singleArg) && processAttributeType(status, currentPropertyTypeNode, singleArg);
    return false;
  }
  const classNode = getClassNodeFromSymbol(symbol);
  if (!classNode) {
    status.needCheck = false;
    return false;
  }
  let isFound: boolean = findPropertyInClass(checker, singleArg, status, classNode);
  if (isFound) {
    return true;
  }
  isFound = findPropertyInBaseTypes(checker, currentPropertyType as ts.InterfaceType,
    status, singleArg, isMonitor);
  if (isFound) {
    return true;
  }
  status.currentStatus = isMonitor ? MonitorArgsStatus.WARN : MonitorArgsStatus.ERROR;
  status.needCheck = false;
  return false;
}

function findPropertyInStruct(
  checker: ts.TypeChecker,
  singleArg: string,
  status: MonitorStatus,
  structNode: ts.StructDeclaration
): boolean {
  let isFound: boolean = false;
  structNode.members.some(propertyMember => {
    if (ts.isPropertyDeclaration(propertyMember) &&
      ts.isIdentifier(propertyMember.name)) {
      const findInPropertyDecl: boolean = findPropertyInDecl(
        propertyMember, checker, singleArg, status, [COMPONENTV2_LOCAL_DECORATOR,
        COMPONENTV2_PARAM_DECORATOR, COMPONENTV2_PROVIDER_DECORATOR,
        COMPONENTV2_CONSUMER_DECORATOR, COMPONENTV2_ONCE_DECORATOR]
      );
      if (findInPropertyDecl) {
        isFound = true;
        return true;
      }
    } else if (ts.isGetAccessor(propertyMember) &&
      ts.isIdentifier(propertyMember.name)) {
      const findInGetAccessor: boolean = findPropertyInDecl(
        propertyMember, checker, singleArg, status, [constantDefine.COMPUTED_DECORATOR]
      );
      if (findInGetAccessor) {
        isFound = true;
        return true;
      }
    }
    return false;
  });
  return isFound;
}

function findPropertyInClass(
  checker: ts.TypeChecker,
  singleArg: string,
  status: MonitorStatus,
  classNode: ts.ClassDeclaration | ts.InterfaceDeclaration
): boolean {
  let isFound: boolean = false;
  classNode.members.some(propertyMember => {
    if (ts.isPropertyDeclaration(propertyMember) &&
      ts.isIdentifier(propertyMember.name)) {
      const findInPropertyDecl: boolean = findPropertyInDecl(
        propertyMember, checker, singleArg, status, [constantDefine.TRACE_DECORATOR]
      );
      if (findInPropertyDecl) {
        isFound = true;
        return true;
      }
    } else if (ts.isGetAccessor(propertyMember) &&
      ts.isIdentifier(propertyMember.name)) {
      const findInGetAccessor: boolean = findPropertyInDecl(
        propertyMember, checker, singleArg, status, [constantDefine.COMPUTED_DECORATOR]
      );
      if (findInGetAccessor) {
        isFound = true;
        return true;
      }
    }
    return false;
  });
  return isFound;
}

function findPropertyInDecl(
  propertyMember: ts.PropertyDeclaration | ts.GetAccessorDeclaration,
  checker: ts.TypeChecker,
  singleArg: string,
  status: MonitorStatus,
  targetDecorators: string[]
): boolean {
  const propertyName: string = (propertyMember.name as ts.Identifier).escapedText.toString();
  if (propertyName === singleArg) {
    const decorators: readonly ts.Decorator[] = ts.getAllDecorators(propertyMember);
    const hasTarget: boolean = decorators.some(decorator => {
      return targetDecorators.includes(getDecoratorName(decorator));
    });
    const propertyType: ts.Type | undefined = checker?.getTypeAtLocation(propertyMember);
    status.currentPropertyType = propertyType;
    status.currentPropertyTypeNode = propertyMember?.type;
    if (!hasTarget) {
      status.currentStatus = MonitorArgsStatus.WARN;
    }
    return true;
  }
  return false;
}

function findPropertyInBaseTypes(
  checker: ts.TypeChecker,
  currentPropertyType: ts.InterfaceType,
  status: MonitorStatus,
  singleArg: string,
  isMonitor: boolean
): boolean {
  const baseTypes = checker.getBaseTypes(currentPropertyType) || [];
  for (const baseType of baseTypes) {
    status.currentPropertyType = baseType;
    const foundInBaseTypes: boolean = checkSingleMonitorArgContent(singleArg, status,
      checker, isMonitor);
    if (foundInBaseTypes) {
      return true;
    }
  }
  return false;
}

function checkTypeValid(
  symbol: ts.Symbol | undefined,
  currentPropertyType: ts.Type,
  status: MonitorStatus
): boolean {
  if (!symbol || !symbol.declarations || !symbol.declarations.length ||
    !currentPropertyType.isClassOrInterface()) {
    status.currentStatus = MonitorArgsStatus.WARN;
    status.needCheck = false;
    return false;
  }
  return true;
}

function getClassNodeFromSymbol(
  symbol: ts.Symbol
): ts.ClassDeclaration | ts.InterfaceDeclaration | undefined {
  let classNode: ts.ClassDeclaration | ts.InterfaceDeclaration | undefined;
  const classDeclarations = [];
  const interfaceDeclarations = [];
  symbol.declarations.forEach(declaration => {
    if (ts.isClassDeclaration(declaration)) {
      classDeclarations.push(declaration);
      return;
    }
    if (ts.isInterfaceDeclaration(declaration)) {
      interfaceDeclarations.push(declaration);
    }
  });
  if (classDeclarations.length && classDeclarations.length > 0 && ts.isClassDeclaration(classDeclarations[0])) {
    classNode = classDeclarations[0];
  } else if (interfaceDeclarations.length && interfaceDeclarations.length > 0 &&
    ts.isInterfaceDeclaration(interfaceDeclarations[0])) {
    classNode = interfaceDeclarations[0];
  }
  return classNode;
}

function statusDecideSyncMonitorArgExist(status: MonitorArgsStatus, monitorArgument: ts.StringLiteral,
  log: LogInfo[], sourceFileNode: ts.SourceFile): void {
  if (status === MonitorArgsStatus.PASS) {
    return;
  }
  const isError: boolean = status === MonitorArgsStatus.ERROR;
  validateSyncMonitorArgExist(monitorArgument, log, sourceFileNode, isError);
}

function statusDecideMonitorArgExist(status: MonitorArgsStatus, monitorArgument: ts.StringLiteral,
  log: LogInfo[], sourceFileNode: ts.SourceFile): void {
  if (status === MonitorArgsStatus.PASS) {
    return;
  }
  validateMonitorArgExist(monitorArgument, log, sourceFileNode);
}

function validateSyncMonitorArgExist(monitorArgument: ts.StringLiteral,
  log: LogInfo[], sourceFileNode: ts.SourceFile, isError: boolean): void {
  const variableExistMessage: string = `'@SyncMonitor' cannot observe non-existent variables or non-state variables, ` +
    `except in wildcard-based monitoring scenarios.`;
  isError ? addLog(LogType.ERROR, variableExistMessage, monitorArgument.pos, log, sourceFileNode, { code: '10905366' }) :
    addLog(LogType.WARN, variableExistMessage, monitorArgument.pos, log, sourceFileNode);
}

function validateMonitorArgExist(monitorArgument: ts.StringLiteral,
  log: LogInfo[], sourceFileNode: ts.SourceFile): void {
  const variableExistMessage: string = `The '@Monitor' decorator needs to monitor the state variables that exist.`;
  addLog(LogType.WARN, variableExistMessage, monitorArgument.pos, log, sourceFileNode);
}

function hasNumberPattern(singleArg: string): boolean {
  const regx: RegExp = /^\d+$/g;
  return regx.test(singleArg);
}

const attributesTypes: Set<string> = new Set(['size', 'length']);
const containerTypes: Set<string> = new Set(['Set', 'Map']);
 
function hasAttributeType(singleArg: string): boolean {
  return attributesTypes.has(singleArg);
}
 
function isArrayContainer(
  currentTypeNode: ts.TypeNode | undefined
): boolean {
  if (!currentTypeNode) {
    return false;
  }
  if (ts.isArrayTypeNode(currentTypeNode)) {
    return true;
  }
  if (ts.isTypeReferenceNode(currentTypeNode) && ts.isIdentifier(currentTypeNode.typeName) &&
    currentTypeNode.typeName.escapedText.toString() === 'Array') {
    return true;
  }
  return false;
}
 
function isSetOrMapContainer(
  currentTypeNode: ts.TypeNode | undefined
): boolean {
  if (!currentTypeNode) {
    return false;
  }
  if (ts.isTypeReferenceNode(currentTypeNode) && ts.isIdentifier(currentTypeNode.typeName) &&
    containerTypes.has(currentTypeNode.typeName.escapedText.toString())) {
    return true;
  }
  return false;
}
 
function processAttributeType(
  status: MonitorStatus,
  currentTypeNode: ts.TypeNode | undefined,
  singleArg: string
): void {
  const isArray: boolean = isArrayContainer(currentTypeNode);
  const isSetOrMap: boolean = isSetOrMapContainer(currentTypeNode);
  if (!isArray && !isSetOrMap) {
    return;
  }
  if (isArray && singleArg === 'length' &&
    status.currentStatus === MonitorArgsStatus.WARN) {
    status.currentStatus = MonitorArgsStatus.PASS;
    return;
  }
  if (isSetOrMap && singleArg === 'size' &&
    status.currentStatus === MonitorArgsStatus.WARN) {
    status.currentStatus = MonitorArgsStatus.PASS;
  }
}

function processNumberPattern(
  status: MonitorStatus,
  isMonitor: boolean,
  singleArg: string,
  checker: ts.TypeChecker
): void {
  if (!isMonitor) {
    status.needCheck = false;
    return;
  }
  if (!status.currentPropertyTypeNode || !checkArrayType(status, checker)) {
    status.needCheck = false;
    return;
  }
  const currentIndex: number = Number(singleArg);
  if (isNaN(currentIndex)) {
    status.currentStatus = MonitorArgsStatus.WARN;
    status.needCheck = false;
    return;
  }
}

function checkArrayType(
  status: MonitorStatus,
  checker: ts.TypeChecker
): boolean {
  const currentTypeNode: ts.TypeNode | undefined = status.currentPropertyTypeNode;
  if (!currentTypeNode) {
    status.currentStatus = MonitorArgsStatus.WARN;
    status.needCheck = false;
  }
  if (ts.isArrayTypeNode(currentTypeNode)) {
    status.currentPropertyTypeNode = currentTypeNode.elementType;
    status.currentPropertyType = checker.getTypeFromTypeNode(status.currentPropertyTypeNode);
    return true;
  }
  if (ts.isTypeReferenceNode(currentTypeNode) && ts.isIdentifier(currentTypeNode.typeName) &&
    currentTypeNode.typeName.escapedText.toString() === 'Array' && currentTypeNode.typeArguments) {
    status.currentPropertyTypeNode = currentTypeNode.typeArguments[0];
    status.currentPropertyType = checker.getTypeFromTypeNode(status.currentPropertyTypeNode);
    return true;
  }
  status.currentStatus = MonitorArgsStatus.WARN;
  status.needCheck = false;
  return false;
}

function checkWildCard(monitorArgument: ts.StringLiteral,
  sourceFileNode: ts.SourceFile, log: LogInfo[], monitorArg: argWrapper,
  isMonitor: boolean): boolean {
  const argText: string = monitorArgument.text;
  const currentDecoratorName: string = isMonitor ? '@Monitor' : '@SyncMonitor';
  const wildCardMessage: string = `In wildcard-based monitoring scenarios with '${currentDecoratorName}',` +
    ` the .* pattern must be placed at the end of the string.`;
  const wildCardRegex: RegExp = /\*/g;
  const matches = argText.match(wildCardRegex);
  if (!matches || !matches.length) {
    return true;
  }
  const wildCardCount: number = matches.length;
  const isAtEnd: boolean = argText.endsWith('.*');
  const isInvalidStr: boolean = argText === '*' || argText === '.*';
  if (wildCardCount !== 1 || !isAtEnd || isInvalidStr) {
    addLog(LogType.ERROR, wildCardMessage, monitorArgument.pos, log, sourceFileNode, { code: '10905367' });
    return false;
  }
  const prefix: string = argText.slice(0, -2);
  if (prefix.length > 0 && prefix.endsWith('.')) {
    addLog(LogType.ERROR, wildCardMessage, monitorArgument.pos, log, sourceFileNode, { code: '10905367' });
    return false;
  }
  monitorArg.value = argText.slice(0, -2);
  return true;
}

function checkMonitorDecoratorsArg(monitorArgument: ts.Expression,
  sourceFileNode: ts.SourceFile, log: LogInfo[], isMonitor: boolean,
  index: number, shouldCheckWild: boolean,
  shouldCheck: { needCheck: boolean }): void {
  const decoratorName: string = isMonitor ? constantDefine.MONITOR : constantDefine.SYNC_MONITOR;
  const typeMessage: string = `Only constant expressions are supported as parameters in '@${decoratorName}'. Variables are not allowed.`;
  if (isMonitor && index === 0 && !shouldCheck.needCheck) {
    return;
  }
  if (!ts.isStringLiteral(monitorArgument)) {
    isMonitor ?
      addLog(LogType.WARN, typeMessage, monitorArgument.pos, log, sourceFileNode) :
      addLog(LogType.ERROR, typeMessage, monitorArgument.pos, log, sourceFileNode, { code: '10905365' });
    return;
  }
}

function shouldMonitorCheckWild(firstMonitorArg: ts.Expression,
  shouldCheck: { needCheck: boolean }): boolean {
  if (!firstMonitorArg) {
    return false;
  }
  if (!ts.isObjectLiteralExpression(firstMonitorArg)) {
    return false;
  }
  if (!firstMonitorArg.properties || !firstMonitorArg.properties.length) {
    shouldCheck.needCheck = false;
    return true;
  }
  if (firstMonitorArg.properties.length > 1) {
    return false;
  }
  const assignmentOne: ts.ObjectLiteralElementLike = firstMonitorArg.properties[0];
  if (!ts.isPropertyAssignment(assignmentOne) ||
    !ts.isIdentifier(assignmentOne.name)) {
    return false;
  }
  const assignmentName: string = assignmentOne.name.getText();
  if (assignmentName !== ENABLEWILDCARD) {
    return false;
  }
  shouldCheck.needCheck = false;
  if (!assignmentOne.initializer?.kind ||
    ![ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(assignmentOne.initializer.kind)) {
    const typeMessage: string = `The value of 'enableWildcard' must be a Boolean keyword.`;
    transformLog.errors.push({
      type: LogType.ERROR,
      code: '10905372',
      message: typeMessage,
      pos: firstMonitorArg.getStart()
    });
    return false;
  }
  const initializerExpression: ts.Expression = assignmentOne.initializer;
  return initializerExpression.kind === ts.SyntaxKind.TrueKeyword;
}

function getOrCreateClassTraceVariables(className: string,
  classNode: ts.ClassDeclaration): string[] {
  if (!classTraceVariables.has(className)) {
    const traceVariables: string[] = [];
    const variables: string[] = [];
    const computedGetters: string[] = [];
    const getters: string[] = [];
    let propertyName: string = '';
    classNode.members.forEach(propertyMember => {
      if (ts.isPropertyDeclaration(propertyMember) &&
        ts.isIdentifier(propertyMember.name)) {
        propertyName = propertyMember.name.escapedText.toString();
        variables.push(propertyName);
        const decorators: readonly ts.Decorator[] = ts.getAllDecorators(propertyMember);
        const hasTrace: boolean = decorators.some(decorator => {
          return getDecoratorName(decorator) === constantDefine.TRACE_DECORATOR;
        });
        hasTrace && traceVariables.push(propertyName);
      } else if (ts.isGetAccessor(propertyMember) &&
        ts.isIdentifier(propertyMember.name)) {
        propertyName = propertyMember.name.escapedText.toString();
        getters.push(propertyName);
        const decorators: readonly ts.Decorator[] = ts.getAllDecorators(propertyMember);
        const hasComputed: boolean = decorators.some(decorator => {
          return getDecoratorName(decorator) === constantDefine.COMPUTED_DECORATOR;
        });
        hasComputed && computedGetters.push(propertyName);
      }
    });
    classVariables.set(className, variables);
    classTraceVariables.set(className, traceVariables);
    classGetters.set(className, getters);
    classComputedGetters.set(className, computedGetters);
  }
  return classTraceVariables.get(className);
}

function validType(sourceFileNode: ts.SourceFile, node: ts.Identifier, log: LogInfo[], decoratorName: string,
  isObservedV1Class: boolean, isSendableClass: boolean): void {
  if (isSendableClass) {
    const message: string = `The '@${decoratorName}' decorator can not be used in a 'class' decorated with '@Sendable'.`;
    addLog(LogType.ERROR, message, node.pos, log, sourceFileNode, { code: '10905342' });
  }
  if (isObservedV1Class) {
    const message: string = `The '@${decoratorName}' decorator can not be used in a 'class' decorated with '@Observed'.`;
    addLog(LogType.ERROR, message, node.pos, log, sourceFileNode, { code: '10905341' });
  }
  if (ts.isDecorator(node.parent?.parent) && !ts.isPropertyDeclaration(node.parent?.parent?.parent)) {
    const message: string = `The '@${decoratorName}' can decorate only member variables in a 'class'.`;
    addLog(LogType.ERROR, message, node.pos, log, sourceFileNode, { code: '10905340' });
  }
}

function isPropertyForTrace(node: ts.Identifier, decoratorName: string): boolean {
  if (decoratorName === CLASS_MIN_TRACK_DECORATOR && ts.isDecorator(node.parent) &&
    !ts.isPropertyDeclaration(node.parent.parent)) {
    return false;
  }
  return true;
}

class ClassDecoratorResult {
  hasObserved: boolean = false;
  hasObservedV2: boolean = false;
  hasSendable: boolean = false;
}

function parseClassDecorator(node: ts.ClassDeclaration, sourceFileNode: ts.SourceFile,
  log: LogInfo[]): [boolean, boolean, boolean] {
  const classResult: ClassDecoratorResult = getClassDecoratorResult(node);
  validateMutilObserved(node, classResult, sourceFileNode, log);
  if (classResult.hasObserved || classResult.hasObservedV2) {
    parseInheritClass(node, classResult, sourceFileNode, log);
  }
  return [classResult.hasObserved, classResult.hasObservedV2, classResult.hasSendable];
}

function getClassDecoratorResult(node: ts.ClassDeclaration): ClassDecoratorResult {
  const classResult: ClassDecoratorResult = new ClassDecoratorResult();
  const decorators: readonly ts.Decorator[] = ts.getAllDecorators(node);
  decorators.forEach((item: ts.Decorator) => {
    if (ts.isIdentifier(item.expression)) {
      const decoratorName: string = item.expression.escapedText.toString();
      switch (decoratorName) {
        case MIN_OBSERVED:
          classResult.hasObservedV2 = true;
          break;
        case OBSERVED:
          classResult.hasObserved = true;
          break;
        case SENDABLE:
          classResult.hasSendable = true;
      }
    }
  });
  return classResult;
}

function validateMutilObserved(node: ts.ClassDeclaration, classResult: ClassDecoratorResult,
  sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  if (classResult.hasObserved && classResult.hasObservedV2) {
    const message: string = `A class can not be decorated by '@Observed' and '@ObservedV2' at the same time.`;
    addLog(LogType.ERROR, message, node.getStart(), log, sourceFileNode, { code: '10905226' });
  }
}

function parseInheritClass(node: ts.ClassDeclaration, childClassResult: ClassDecoratorResult,
  sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
    const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
    if (checker && process.env.compileTool === 'rollup' && node.heritageClauses) {
    for (const heritageClause of node.heritageClauses) {
      if (heritageClause.token === ts.SyntaxKind.ExtendsKeyword && heritageClause.types &&
        heritageClause.types.length) {
        getClassNode(heritageClause.types[0].expression, childClassResult, node, sourceFileNode, log);
      }
    }
  }
}

function getClassNode(parentType: ts.Node, childClassResult: ClassDecoratorResult,
  childClass: ts.ClassDeclaration, sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  const symbol: ts.Symbol = parentType && getSymbolIfAliased(parentType);
  if (symbol && symbol.valueDeclaration) {
    if (ts.isClassDeclaration(symbol.valueDeclaration)) {
      validateInheritClassDecorator(symbol.valueDeclaration, childClassResult, childClass, sourceFileNode, log);
      return;
    }
    if (ts.isPropertyAssignment(symbol.valueDeclaration)) {
      getClassNode(symbol.valueDeclaration.initializer, childClassResult, childClass, sourceFileNode, log);
      return;
    }
    if (ts.isShorthandPropertyAssignment(symbol.valueDeclaration)) {
      parseShorthandPropertyForClass(symbol.valueDeclaration, childClassResult, childClass, sourceFileNode, log);
      return;
    }
  }
}

function parseShorthandPropertyForClass(node: ts.ShorthandPropertyAssignment, childClassResult: ClassDecoratorResult,
  childClass: ts.ClassDeclaration, sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  const shortSymbol: ts.Symbol = checker?.getShorthandAssignmentValueSymbol(node);
  if (shortSymbol && shortSymbol.valueDeclaration && ts.isClassDeclaration(shortSymbol.valueDeclaration)) {
    validateInheritClassDecorator(shortSymbol.valueDeclaration, childClassResult, childClass, sourceFileNode, log);
  }
}

export function getSymbolIfAliased(node: ts.Node): ts.Symbol {
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  const symbol: ts.Symbol = checker?.getSymbolAtLocation(node);
  if (symbol && (symbol.getFlags() & ts.SymbolFlags.Alias) !== 0) {
    return checker?.getAliasedSymbol(symbol);
  }
  return symbol;
}

function validateInheritClassDecorator(parentNode: ts.ClassDeclaration, childClassResult: ClassDecoratorResult,
  childClass: ts.ClassDeclaration, sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  const parentClassResult: ClassDecoratorResult = getClassDecoratorResult(parentNode);
  if (childClassResult.hasObservedV2 && parentClassResult.hasObserved) {
    const message: string = `A class decorated by '@ObservedV2' cannot inherit from a class decorated by '@Observed'.`;
    addLog(LogType.ERROR, message, childClass.getStart(), log, sourceFileNode, { code: '10905225' });
    return;
  }
  if (childClassResult.hasObserved && parentClassResult.hasObservedV2) {
    const message: string = `A class decorated by '@Observed' cannot inherit from a class decorated by '@ObservedV2'.`;
    addLog(LogType.ERROR, message, childClass.getStart(), log, sourceFileNode, { code: '10905224' });
    return;
  }
}

function validateStructDecorator(sourceFileNode: ts.SourceFile, node: ts.Identifier, log: LogInfo[],
  structContext: boolean, decoratorName: string, isComponentV2: boolean, structNode: ts.StructDeclaration | undefined): void {
  const name: string = `@${decoratorName}`;
  if (structContext) {
    if (isComponentV2) {
      if (constantDefine.COMPONENT_MEMBER_DECORATOR_V1.includes(name)) {
        const message: string = `The '@${decoratorName}' decorator can only be used in a 'struct' decorated with '@Component'.`;
        addLog(LogType.ERROR, message, node.pos, log, sourceFileNode, { code: '10905339' });
      }
      if (monitorDecorators.includes(decoratorName) && node.parent && structNode &&
        ts.isCallExpression(node.parent)) {
        const parentCallExpression: ts.CallExpression = node.parent;
        const isMonitor: boolean = decoratorName === constantDefine.MONITOR;
        checkMonitorDecorators(parentCallExpression, sourceFileNode, log, structNode, isMonitor);
      }
    } else if (constantDefine.DECORATOR_V2.includes(name)) {
      const message: string = `The '@${decoratorName}' decorator can only be used in a 'struct' decorated with '@ComponentV2'.`;
      addLog(LogType.ERROR, message, node.pos, log, sourceFileNode, { code: '10905338' });
    }
  } else if (STRUCT_DECORATORS.has(name) || constantDefine.COMPONENT_MEMBER_DECORATOR_V2.includes(name) ||
    constantDefine.COMPONENT_LIFECYCLE_MEMBER_DECORATOR.includes(name)) {
    const message: string = `The '@${decoratorName}' decorator can only be used with 'struct'.`;
    addLog(LogType.ERROR, message, node.pos, log, sourceFileNode, { code: '10905337' });
  }
}

function validateMethodDecorator(sourceFileNode: ts.SourceFile, node: ts.Identifier, log: LogInfo[],
  structContext: boolean, decoratorName: string): void {
  if (ts.isMethodDeclaration(node.parent.parent) ||
    (ts.isDecorator(node.parent.parent) && ts.isMethodDeclaration(node.parent.parent.parent))) {
    if (!structContext && STRUCT_CONTEXT_METHOD_DECORATORS.has(`@${decoratorName}`)) {
      const message: string = `Use the '@${decoratorName}' decorator only in the global scope or in a struct.`;
      addLog(LogType.ERROR, message, node.pos, log, sourceFileNode, { code: '10905114' });
    }
    if (CHECK_EXTEND_DECORATORS.includes(decoratorName)) {
      const message: string = `Use the '@${decoratorName}' decorator only in the global scope.`;
      addLog(LogType.ERROR, message, node.pos, log, sourceFileNode, { code: '10905113' });
    }
  }
}

export function isSendableClassDeclaration(classDeclarationNode: ts.ClassDeclaration): boolean {
  return hasDecorator(classDeclarationNode, COMPONENT_SENDABLE_DECORATOR) ||
      (classDeclarationNode.members && classDeclarationNode.members.some((member: ts.Node) => {
        // Check if the constructor has "use sendable" as the first statement
        // (Sendable classes already transformed by process_ui_syntax.ts)
        if (ts.isConstructorDeclaration(member)) {
          if (!(member as ts.ConstructorDeclaration).body ||
              !(member as ts.ConstructorDeclaration).body.statements) {
            return false;
          }
          const constructorStatements: ts.Statement[] = (member as ts.ConstructorDeclaration).body.statements;
          if (constructorStatements && constructorStatements[0] &&
              ts.isExpressionStatement(constructorStatements[0])) {
            const expression: ts.Node = (constructorStatements[0] as ts.ExpressionStatement).expression;
            return expression && ts.isStringLiteral(expression) &&
                (expression as ts.StringLiteral).text === 'use sendable';
          }
        }
        return false;
      }));
}

export function checkAllNode(
  node: ts.EtsComponentExpression,
  allComponentNames: Set<string>,
  sourceFileNode: ts.SourceFile,
  log: LogInfo[]
): void {
  if (ts.isIdentifier(node.expression)) {
    checkNoChildComponent(node, sourceFileNode, log);
    checkOneChildComponent(node, allComponentNames, sourceFileNode, log);
    checkSpecificChildComponent(node, allComponentNames, sourceFileNode, log);
    checkScrollContainerSize(node, sourceFileNode, log);
  }
}

interface ParamType {
  name: string,
  value: string,
}

function checkNoChildComponent(node: ts.EtsComponentExpression, sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  const isCheckType: ParamType = { name: null, value: null};
  if (hasChild(node, isCheckType)) {
    const componentName: string = (node.expression as ts.Identifier).escapedText.toString();
    const pos: number = node.expression.getStart();
    let message: string;
    let code: string | undefined;
    if (isCheckType.name === null) {
      message = `The component '${componentName}' can't have any child.`;
      code = '10905222';
    } else {
      message = `When the component '${componentName}' set '${isCheckType.name}' as '${isCheckType.value}'` +
        `, it can't have any child.`;
      code = '10905223';
    }
    addLog(LogType.ERROR, message, pos, log, sourceFileNode, { code });
  }
}

function hasChild(node: ts.EtsComponentExpression, isCheckType: ParamType): boolean {
  const nodeName: ts.Identifier = node.expression as ts.Identifier;
  if ((AUTOMIC_COMPONENT.has(nodeName.escapedText.toString()) || judgeComponentType(nodeName, node, isCheckType)) &&
    getNextNode(node)) {
    return true;
  }
  return false;
}

function judgeComponentType(nodeName: ts.Identifier, etsComponentExpression: ts.EtsComponentExpression,
  isCheckType: ParamType): boolean {
  return COMPONENT_TOGGLE === nodeName.escapedText.toString() &&
    etsComponentExpression.arguments && etsComponentExpression.arguments[0] &&
    ts.isObjectLiteralExpression(etsComponentExpression.arguments[0]) &&
    etsComponentExpression.arguments[0].getText() &&
    judgeToggleComponentParamType(etsComponentExpression.arguments[0].getText(), isCheckType);
}

function judgeToggleComponentParamType(param: string, isCheckType: ParamType): boolean {
  if (param.indexOf(RESOURCE_NAME_TYPE) > -1) {
    isCheckType.name = RESOURCE_NAME_TYPE;
    const match: string[] = param.match(/\b(Checkbox|Switch|Button)\b/);
    if (match && match.length) {
      isCheckType.value = match[0];
      if (isCheckType.value === COMPONENT_BUTTON) {
        return false;
      }
      return true;
    }
  }
  return false;
}

function getNextNode(node: ts.EtsComponentExpression): ts.Block {
  if (node.body && ts.isBlock(node.body)) {
    const statementsArray: ts.Block = node.body;
    return statementsArray;
  }
  return undefined;
}

function checkOneChildComponent(node: ts.EtsComponentExpression, allComponentNames: Set<string>,
  sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  const isCheckType: ParamType = { name: null, value: null};
  if (hasNonSingleChild(node, allComponentNames, isCheckType)) {
    const componentName: string = (node.expression as ts.Identifier).escapedText.toString();
    const pos: number = node.expression.getStart();
    let message: string;
    let code: string | undefined;
    if (isCheckType.name === null) {
      message = `The '${componentName}' component can have only one child component.`;
      code = '10905220';
    } else {
      message = `When the component '${componentName}' set '${isCheckType.name}' as ` +
        `'${isCheckType.value}', it can only have a single child component.`;
      code = '10905221';
    }
    addLog(LogType.ERROR, message, pos, log, sourceFileNode, { code });
  }
}

function hasNonSingleChild(node: ts.EtsComponentExpression, allComponentNames: Set<string>,
  isCheckType: ParamType): boolean {
  const nodeName: ts.Identifier = node.expression as ts.Identifier;
  const blockNode: ts.Block = getNextNode(node);
  if (SINGLE_CHILD_COMPONENT.has(nodeName.escapedText.toString()) || !judgeComponentType(nodeName, node, isCheckType) &&
    isCheckType.value === COMPONENT_BUTTON) {
    if (!blockNode) {
      return false;
    }
    if (blockNode && blockNode.statements) {
      const length: number = blockNode.statements.length;
      if (!length) {
        return false;
      }
      if (length > 3) {
        return true;
      }
      const childCount: number = getBlockChildrenCount(blockNode, allComponentNames);
      if (childCount > 1) {
        return true;
      }
    }
  }
  return false;
}

function getBlockChildrenCount(blockNode: ts.Block, allComponentNames: Set<string>): number {
  let maxCount: number = 0;
  const length: number = blockNode.statements.length;
  for (let i = 0; i < length; ++i) {
    const item: ts.Node = blockNode.statements[i];
    if (ts.isExpressionStatement(item) && ts.isCallExpression(item.expression) &&
      isForEachComponent(item.expression)) {
      maxCount += 2;
    }
    if (ts.isIfStatement(item)) {
      maxCount += getIfChildrenCount(item, allComponentNames);
    }
    if (ts.isExpressionStatement(item) && ts.isEtsComponentExpression(item.expression)) {
      maxCount += 1;
    }
    if (ts.isExpressionStatement(item) && ts.isCallExpression(item.expression)) {
      let newNode = item.expression;
      while (newNode.expression) {
        if (ts.isEtsComponentExpression(newNode) || ts.isCallExpression(newNode) &&
          isComponent(newNode, allComponentNames)) {
          maxCount += 1;
        }
        newNode = newNode.expression;
      }
    }
    if (maxCount > 1) {
      break;
    }
  }
  return maxCount;
}

function isComponent(node: ts.EtsComponentExpression | ts.CallExpression, allComponentNames: Set<string>): boolean {
  if (ts.isIdentifier(node.expression) &&
    allComponentNames.has(node.expression.escapedText.toString())) {
    return true;
  }
  return false;
}

function isForEachComponent(node: ts.EtsComponentExpression | ts.CallExpression): boolean {
  if (ts.isIdentifier(node.expression)) {
    const componentName: string = node.expression.escapedText.toString();
    return componentName === COMPONENT_FOREACH || componentName === COMPONENT_LAZYFOREACH;
  }
  return false;
}

function getIfChildrenCount(ifNode: ts.IfStatement, allComponentNames: Set<string>): number {
  const maxCount: number =
    Math.max(getStatementCount(ifNode.thenStatement, allComponentNames),
      getStatementCount(ifNode.elseStatement, allComponentNames));
  return maxCount;
}

function getStatementCount(node: ts.Node, allComponentNames: Set<string>): number {
  let maxCount: number = 0;
  if (!node) {
    return maxCount;
  } else if (ts.isBlock(node)) {
    maxCount = getBlockChildrenCount(node, allComponentNames);
  } else if (ts.isIfStatement(node)) {
    maxCount = getIfChildrenCount(node, allComponentNames);
  } else if (ts.isExpressionStatement(node) && ts.isEtsComponentExpression(node.expression) &&
    isForEachComponent(node.expression)) {
    maxCount = 2;
  } else if (ts.isExpressionStatement(node) && ts.isEtsComponentExpression(node.expression) &&
    !isForEachComponent(node.expression) && isComponent(node.expression, allComponentNames)) {
    maxCount = 1;
  }
  return maxCount;
}

function checkSpecificChildComponent(node: ts.EtsComponentExpression, allComponentNames: Set<string>,
  sourceFileNode: ts.SourceFile, log: LogInfo[]): void {
  if (hasNonspecificChild(node, allComponentNames)) {
    const componentName: string = (node.expression as ts.Identifier).escapedText.toString();
    const pos: number = node.expression.getStart();
    const specificChildArray: string =
      Array.from(SPECIFIC_CHILD_COMPONENT.get(componentName)).join(',');
    const message: string =
      `The component '${componentName}' can only have the child component '${specificChildArray}'.`;
    addLog(LogType.ERROR, message, pos, log, sourceFileNode, { code: '10905219' });
  }
}

function hasNonspecificChild(node: ts.EtsComponentExpression,
  allComponentNames: Set<string>): boolean {
  const nodeName: ts.Identifier = node.expression as ts.Identifier;
  const nodeNameString: string = nodeName.escapedText.toString();
  const blockNode: ts.Block = getNextNode(node);
  let isNonspecific: boolean = false;
  if (SPECIFIC_CHILD_COMPONENT.has(nodeNameString) && blockNode) {
    const specificChildSet: Set<string> = SPECIFIC_CHILD_COMPONENT.get(nodeNameString);
    isNonspecific = isNonspecificChildBlock(blockNode, specificChildSet, allComponentNames);
    if (isNonspecific) {
      return isNonspecific;
    }
  }
  return isNonspecific;
}

function isNonspecificChildBlock(blockNode: ts.Block, specificChildSet: Set<string>,
  allComponentNames: Set<string>): boolean {
  if (blockNode.statements) {
    const length: number = blockNode.statements.length;
    for (let i = 0; i < length; ++i) {
      const item: ts.Node = blockNode.statements[i];
      if (ts.isIfStatement(item) && isNonspecificChildIf(item, specificChildSet, allComponentNames)) {
        return true;
      }
      if (ts.isExpressionStatement(item) && ts.isCallExpression(item.expression) &&
        isForEachComponent(item.expression) &&
        isNonspecificChildForEach(item.expression, specificChildSet, allComponentNames)) {
        return true;
      }
      if (ts.isBlock(item) && isNonspecificChildBlock(item, specificChildSet, allComponentNames)) {
        return true;
      }
      if (ts.isExpressionStatement(item)) {
        let newNode: ts.Expression = item.expression;
        while (newNode.expression) {
          if (ts.isEtsComponentExpression(newNode) && ts.isIdentifier(newNode.expression) &&
          !isForEachComponent(newNode) && isComponent(newNode, allComponentNames)) {
            const isNonspecific: boolean =
            isNonspecificChildNonForEach(newNode, specificChildSet);
            if (isNonspecific) {
              return isNonspecific;
            }
            if (i + 1 < length && ts.isBlock(blockNode.statements[i + 1])) {
              ++i;
            }
          }
          newNode = newNode.expression;
        }
      }
    }
  }
  return false;
}

function isNonspecificChildIf(node: ts.IfStatement, specificChildSet: Set<string>,
  allComponentNames: Set<string>): boolean {
  return isNonspecificChildIfStatement(node.thenStatement, specificChildSet, allComponentNames) ||
    isNonspecificChildIfStatement(node.elseStatement, specificChildSet, allComponentNames);
}

function isNonspecificChildForEach(node: ts.EtsComponentExpression, specificChildSet: Set<string>,
  allComponentNames: Set<string>): boolean {
  if (ts.isCallExpression(node) && node.arguments &&
    node.arguments.length > 1 && ts.isArrowFunction(node.arguments[1])) {
    const arrowFunction: ts.ArrowFunction = node.arguments[1] as ts.ArrowFunction;
    const body: ts.Block | ts.EtsComponentExpression | ts.IfStatement =
      arrowFunction.body as ts.Block | ts.EtsComponentExpression | ts.IfStatement;
    if (!body) {
      return false;
    }
    if (ts.isBlock(body) && isNonspecificChildBlock(body, specificChildSet, allComponentNames)) {
      return true;
    }
    if (ts.isIfStatement(body) && isNonspecificChildIf(body, specificChildSet, allComponentNames)) {
      return true;
    }
    if (ts.isCallExpression(body) && isForEachComponent(body) &&
      isNonspecificChildForEach(body, specificChildSet, allComponentNames)) {
      return true;
    }
    if (ts.isEtsComponentExpression(body) && !isForEachComponent(body) &&
      isComponent(body, allComponentNames) &&
      isNonspecificChildNonForEach(body, specificChildSet)) {
      return true;
    }
  }
  return false;
}

function isNonspecificChildNonForEach(node: ts.EtsComponentExpression,
  specificChildSet: Set<string>): boolean {
  if (ts.isIdentifier(node.expression) &&
    !specificChildSet.has(node.expression.escapedText.toString())) {
    return true;
  }
  return false;
}

function isNonspecificChildIfStatement(node: ts.Node, specificChildSet: Set<string>,
  allComponentNames: Set<string>): boolean {
  if (!node) {
    return false;
  }
  if (ts.isBlock(node) && isNonspecificChildBlock(node, specificChildSet, allComponentNames)) {
    return true;
  }
  if (ts.isIfStatement(node) && isNonspecificChildIf(node, specificChildSet, allComponentNames)) {
    return true;
  }
  if (ts.isExpressionStatement(node) && ts.isEtsComponentExpression(node.expression) &&
    isForEachComponent(node.expression) &&
    isNonspecificChildForEach(node.expression, specificChildSet, allComponentNames)) {
    return true;
  }
  if (ts.isExpressionStatement(node) && ts.isEtsComponentExpression(node.expression) &&
    !isForEachComponent(node.expression) && isComponent(node.expression, allComponentNames) &&
    isNonspecificChildNonForEach(node.expression, specificChildSet)) {
    return true;
  }
  return false;
}

function collectComponentProps(node: ts.StructDeclaration, structInfo: StructInfo): void {
  const componentName: string = node.name.getText();
  const componentSet: IComponentSet = getComponentSet(node, true);
  propertyCollection.set(componentName, componentSet.properties);
  stateCollection.set(componentName, componentSet.states);
  linkCollection.set(componentName, componentSet.links);
  envCollection.set(componentName, componentSet.envs);
  customEnvCollection.set(componentName, componentSet.customEnvs);
  storedFileInfo.overallLinkCollection.set(componentName, componentSet.links);
  propCollection.set(componentName, componentSet.props);
  regularCollection.set(componentName, componentSet.regulars);
  storagePropCollection.set(componentName, componentSet.storageProps);
  storageLinkCollection.set(componentName, componentSet.storageLinks);
  provideCollection.set(componentName, componentSet.provides);
  consumeCollection.set(componentName, componentSet.consumes);
  objectLinkCollection.set(componentName, componentSet.objectLinks);
  storedFileInfo.overallObjectLinkCollection.set(componentName, componentSet.objectLinks);
  localStorageLinkCollection.set(componentName, componentSet.localStorageLink);
  localStoragePropCollection.set(componentName, componentSet.localStorageProp);
  builderParamObjectCollection.set(componentName, componentSet.builderParams);
  builderParamInitialization.set(componentName, componentSet.builderParamData);
  propInitialization.set(componentName, componentSet.propData);
  regularInitialization.set(componentName, componentSet.regularInit);
  stateInitialization.set(componentName, componentSet.stateInit);
  provideInitialization.set(componentName, componentSet.provideInit);
  privateCollection.set(componentName, componentSet.privateCollection);
  regularStaticCollection.set(componentName, componentSet.regularStaticCollection);
  structInfo.updatePropsDecoratorsV1.push(
    ...componentSet.states, ...componentSet.props,
    ...componentSet.provides, ...componentSet.objectLinks
  );
  structInfo.linkDecoratorsV1.push(...componentSet.links);
}

export function getComponentSet(node: ts.StructDeclaration, uiCheck: boolean = false): IComponentSet {
  const componentSet: IComponentSet = new IComponentSet();
  traversalComponentProps(node, componentSet, uiCheck);
  return componentSet;
}

class RecordRequire {
  hasRequire: boolean = false;
  hasProp: boolean = false;
  hasBuilderParam: boolean = false;
  hasRegular: boolean = false;
  hasState: boolean = false;
  hasProvide: boolean = false;
  hasEnv: boolean = false;
  envDecorator: ts.Decorator | undefined = undefined;
  hasCustomEnv: boolean = false;
  customEnvDecorator: ts.Decorator | undefined = undefined;
}

function traversalComponentProps(node: ts.StructDeclaration, componentSet: IComponentSet,
  uiCheck: boolean = false): void {
  let isStatic: boolean = true;
  if (node.members) {
    const currentMethodCollection: Set<string> = new Set();
    node.members.forEach(item => {
      if (uiCheck && item && item.name && ts.isIdentifier(item.name)) {
        validateStmgmtKeywords(item.name.getText(), item.name);
      }
      if (ts.isPropertyDeclaration(item) && ts.isIdentifier(item.name)) {
        const propertyName: string = item.name.getText();
        componentSet.properties.add(propertyName);
        const decorators: readonly ts.Decorator[] = ts.getAllDecorators(item);
        const accessQualifierResult: AccessQualifierResult = getAccessQualifier(item, uiCheck);
        if (!decorators || !decorators.length) {
          componentSet.regulars.add(propertyName);
          setPrivateCollection(componentSet, accessQualifierResult, propertyName, COMPONENT_NON_DECORATOR);
          setRegularStaticCollaction(componentSet, accessQualifierResult, propertyName);
        } else {
          isStatic = false;
          let hasValidatePrivate: boolean = false;
          const recordRequire: RecordRequire = new RecordRequire();
          for (let i = 0; i < decorators.length; i++) {
            const decoratorName: string = decorators[i].getText().replace(/\(.*\)$/, '').trim();
            if (INNER_COMPONENT_MEMBER_DECORATORS.has(decoratorName)) {
              dollarCollection.add('$' + propertyName);
              collectionStates(decorators[i], decoratorName, propertyName,
                componentSet, recordRequire);
              setPrivateCollection(componentSet, accessQualifierResult, propertyName, decoratorName);
              validateAccessQualifier(item, propertyName, decoratorName, accessQualifierResult,
                recordRequire, uiCheck, hasValidatePrivate);
              uiCheck && validateNonFunctionTypeWithDecorator(item, propertyName, decoratorName);
              hasValidatePrivate = true;
            }
          }
          checkEnvDecorator(node, recordRequire, item);
          checkCustomEnvDecoratorInterop(node, recordRequire, item);
          regularAndRequire(decorators, componentSet, recordRequire, propertyName, accessQualifierResult);
          checkRequire(propertyName, componentSet, recordRequire);
        }
      }
      if (ts.isMethodDeclaration(item) && item.name && ts.isIdentifier(item.name)) {
        validateStateVariable(item);
        currentMethodCollection.add(item.name.getText());
      }
      if (ts.isClassStaticBlockDeclaration(item)) {
        validateStaticBlock(item);
      }
    });
    collectCurrentClassMethod(node, currentMethodCollection);
  }
  isStaticViewCollection.set(node.name.getText(), isStatic);
}

function validateNonFunctionTypeWithDecorator(
  node: ts.PropertyDeclaration,
  propertyName: string,
  decoratorName: string
): void {
  if (NON_FUNCTION_TYPE_WITH_V1_DECORATORS.has(decoratorName) && node.type) {
    const isFunctionType = getFunctionTypeFlag(node.type);
    if (isFunctionType) {
      transformLog.errors.push({
        type: LogType.ERROR,
        code: '10905363',
        message: `The V1 decorator '${decoratorName}' cannot be applied to a Function-type variable '${propertyName}'.(From Api Version 23)`,
        pos: node.getStart(),
      });
    }
  }
}

function getFunctionTypeFlag(typeNode: ts.TypeNode): boolean {
  if (ts.isParenthesizedTypeNode(typeNode)) {
    return getFunctionTypeFlag(typeNode.type);
  }
  if (ts.isTypeReferenceNode(typeNode)) {
    let escapedText = '';
    if (typeNode.typeName && ts.isIdentifier(typeNode.typeName)) {
      escapedText = typeNode.typeName.escapedText?.toString();
    }
    if (escapedText === 'Function') {
      return true;
    }
  }
  if (ts.isFunctionTypeNode(typeNode)) {
    return true;
  }
  return false;
}

function collectCurrentClassMethod(node: ts.StructDeclaration, currentMethodCollection: Set<string>): void {
  const componentMethodCollection: Map<string, Set<string>> = new Map();
  componentMethodCollection.set(node.name.getText(), currentMethodCollection);
  const sourceFile: ts.SourceFile = node.getSourceFile();
  const filePath: string = sourceFile ? sourceFile.fileName : undefined;
  if (filePath) {
    const pageMethodCollection: Map<string, Set<string>> = classMethodCollection.get(filePath);
    if (!pageMethodCollection) {
      classMethodCollection.set(filePath, componentMethodCollection);
    } else if (!pageMethodCollection.get(node.name.getText())) {
      pageMethodCollection.set(node.name.getText(), currentMethodCollection);
    }
  }
}

const FORBIDDEN_PUBLIC_ACCESS: string[] = [COMPONENT_STORAGE_PROP_DECORATOR,
  COMPONENT_STORAGE_LINK_DECORATOR, COMPONENT_LOCAL_STORAGE_LINK_DECORATOR,
  COMPONENT_LOCAL_STORAGE_PROP_DECORATOR, COMPONENT_CONSUME_DECORATOR
];
const FORBIDDEN_PRIVATE_ACCESS: string[] = [COMPONENT_LINK_DECORATOR, COMPONENT_OBJECT_LINK_DECORATOR];

function validateAccessQualifier(node: ts.PropertyDeclaration, propertyName: string,
  decoratorName: string, accessQualifierResult: AccessQualifierResult,
  recordRequire: RecordRequire, uiCheck: boolean = false, hasValidatePrivate: boolean): void {
  if (uiCheck) {
    if (accessQualifierResult.hasPublic && FORBIDDEN_PUBLIC_ACCESS.includes(decoratorName)) {
      transformLog.errors.push({
        type: LogType.WARN,
        message: `Property '${propertyName}' can not be decorated with both '${decoratorName}' and public.`,
        pos: node.getStart()
      });
    }
    if (accessQualifierResult.hasPrivate) {
      if (FORBIDDEN_PRIVATE_ACCESS.includes(decoratorName)) {
        transformLog.errors.push({
          type: LogType.WARN,
          message: `Property '${propertyName}' can not be decorated with both '${decoratorName}' and private.`,
          pos: node.getStart()
        });
      }
      if (recordRequire.hasRequire && !hasValidatePrivate) {
        transformLog.errors.push({
          type: LogType.WARN,
          message: `Property '${propertyName}' can not be decorated with both '@Require' and private.`,
          pos: node.getStart()
        });
      }
    }
  }
}

const SUPPORT_PRIVATE_PROPS: string[] = [COMPONENT_NON_DECORATOR, COMPONENT_STATE_DECORATOR,
  COMPONENT_PROP_DECORATOR, COMPONENT_PROVIDE_DECORATOR, COMPONENT_BUILDERPARAM_DECORATOR
];

function setPrivateCollection(componentSet: IComponentSet, accessQualifierResult: AccessQualifierResult,
  propertyName: string, decoratorName: string): void {
  if (accessQualifierResult.hasPrivate && SUPPORT_PRIVATE_PROPS.includes(decoratorName)) {
    componentSet.privateCollection.add(propertyName);
  }
}

function setRegularStaticCollaction(componentSet: IComponentSet, accessQualifierResult: AccessQualifierResult,
  propertyName: string): void {
  if (accessQualifierResult.hasStatic) {
    componentSet.regularStaticCollection.add(propertyName);
  }
}

class AccessQualifierResult {
  hasPrivate: boolean = false;
  hasPublic: boolean = false;
  hasStatic: boolean = false;
}

function getAccessQualifier(node: ts.PropertyDeclaration, uiCheck: boolean = false): AccessQualifierResult {
  const modifiers: readonly ts.Modifier[] = ts.getModifiers(node);
  const accessQualifierResult: AccessQualifierResult = new AccessQualifierResult();
  if (modifiers && modifiers.length) {
    modifiers.forEach((item) => {
      if (item.kind === ts.SyntaxKind.PrivateKeyword) {
        accessQualifierResult.hasPrivate = true;
      }
      if (item.kind === ts.SyntaxKind.PublicKeyword) {
        accessQualifierResult.hasPublic = true;
      }
      if (item.kind === ts.SyntaxKind.StaticKeyword) {
        accessQualifierResult.hasStatic = true;
      }
      if (uiCheck && item.kind === ts.SyntaxKind.ProtectedKeyword) {
        transformLog.errors.push({
          type: LogType.WARN,
          message: `The member attributes of a struct can not be protected.`,
          pos: node.getStart()
        });
      }
    });
  }
  return accessQualifierResult;
}

function regularAndRequire(decorators: readonly ts.Decorator[], componentSet: IComponentSet,
  recordRequire: RecordRequire, propertyName: string, accessQualifierResult: AccessQualifierResult): void {
  if (decorators && decorators.length === 1 && decorators[0].getText() === COMPONENT_REQUIRE_DECORATOR) {
    componentSet.regulars.add(propertyName);
    recordRequire.hasRegular = true;
    setPrivateCollection(componentSet, accessQualifierResult, propertyName, COMPONENT_NON_DECORATOR);
  }
}

function checkRequire(name: string, componentSet: IComponentSet, recordRequire: RecordRequire): void {
  if (recordRequire.hasRequire) {
    setInitValue('hasProp', 'propData', name, componentSet, recordRequire);
    setInitValue('hasBuilderParam', 'builderParamData', name, componentSet, recordRequire);
    setInitValue('hasRegular', 'regularInit', name, componentSet, recordRequire);
    setInitValue('hasState', 'stateInit', name, componentSet, recordRequire);
    setInitValue('hasProvide', 'provideInit', name, componentSet, recordRequire);
  }
}

function setInitValue(requirekey: string, initKey: string, name: string, componentSet: IComponentSet,
  recordRequire: RecordRequire): void {
  if (recordRequire[requirekey]) {
    componentSet[initKey].add(name);
  }
}

function checkEnvDecorator(node: ts.StructDeclaration, recordRequire: RecordRequire,
  item: ts.PropertyDeclaration): void {
  if (!recordRequire.hasEnv) {
    return;
  }
  const structName: string = node.name.escapedText.toString();
  const structInfo: StructInfo = processStructComponentV2.getOrCreateStructInfo(structName);
  if (!structInfo.isComponentV1) {
    transformLog.errors.push({
      type: LogType.ERROR,
      code: '10905250',
      message: `The '@Env' decorator can only be used in structs decorated with either '@Component' or '@ComponentV2'.`,
      pos: item.getStart()
    });
  }
  const propertyType: ts.Type | undefined = CurrentProcessFile.getChecker()?.getTypeAtLocation?.(item);
  if (!propertyType) {
    return;
  }
  const envTypeName: EnvTypeName = { currentTypeName: '', envArgStatus: ENV_ARG_STATUS.SYSTEM_PROPERTIES };
  recordRequire.envDecorator && preCheckEnvDecoratorArg(recordRequire.envDecorator, envTypeName);
  if (envTypeName.envArgStatus === ENV_ARG_STATUS.WRITABLE_SYSTEM_ENV ||
    envTypeName.envArgStatus === ENV_ARG_STATUS.READONLY_SYSTEM_ENV
  ) {
    checkNonSystemEnvDecoratorExp(recordRequire.envDecorator, item.type);
    return;
  }
  if (!checkEnvType(propertyType, envTypeName)) {
    validateEnvType(item);
  } else if (recordRequire.envDecorator) {
    checkEnvDecoratorExp(recordRequire.envDecorator, envTypeName.currentTypeName);
  }
}

function checkCustomEnvDecoratorInterop(node: ts.StructDeclaration, recordRequire: RecordRequire,
  item: ts.PropertyDeclaration): void {
  if (!recordRequire.hasCustomEnv) {
    return;
  }
  const structName: string = node.name.escapedText.toString();
  const structInfo: StructInfo = processStructComponentV2.getOrCreateStructInfo(structName);
  if (!structInfo.isComponentV1 && !structInfo.isComponentV2) {
    transformLog.errors.push({
      type: LogType.ERROR,
      code: '10905370',
      message: `The '@CustomEnv' decorator can only be used in structs decorated with either '@Component' or '@ComponentV2'.`,
      pos: item.getStart()
    });
  }
  const customEnvTypeNames: CustomEnvTypeName = { currentTypeNames: [] };
  checkCustomEnvType(item.type, customEnvTypeNames);
  if (recordRequire.customEnvDecorator) {
    checkCustomEnvDecoratorExp(recordRequire.customEnvDecorator, customEnvTypeNames.currentTypeNames);
  }
}

export interface CustomEnvTypeName {
  currentTypeNames: string[]
}

export function checkCustomEnvType(
  propertyTypeNode: ts.TypeNode | undefined,
  customEnvTypeName: CustomEnvTypeName
): void {
  if (!propertyTypeNode) {
    return;
  }
  const result: string[] = [];
  if (!ts.isUnionTypeNode(propertyTypeNode)) {
    result.push(propertyTypeNode.getText());
    customEnvTypeName.currentTypeNames = result;
    return;
  }
  result.push(...collectUnionTypes(propertyTypeNode));
  customEnvTypeName.currentTypeNames = result;
}

export function checkCustomEnvDecoratorExp(
  node: ts.Decorator,
  currentTypeNames: string[]
): void {
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (!checker || !node.expression || !ts.isCallExpression(node.expression) ||
    !node.expression.arguments || !node.expression.arguments.length) {
    return;
  }
  const customEnvArg: ts.Expression = node.expression.arguments[0];
  if (ts.isIdentifier(customEnvArg)) {
    checkCustomEnvIdentifierType(
      customEnvArg,
      checker,
      currentTypeNames
    );
    return;
  }
  if (!ts.isCallExpression(customEnvArg) ||
    !ts.isPropertyAccessExpression(customEnvArg.expression)) {
    validateInvalidCustomEnvCreation(customEnvArg);
    return;
  }
  const TEMP_PROPERTYACCESS: ts.PropertyAccessExpression = customEnvArg.expression;
  const shouldContinue: boolean = validateCustomEnvPropertyAccess(TEMP_PROPERTYACCESS, customEnvArg);
  if (!shouldContinue) {
    return;
  }
  if (!customEnvArg.typeArguments ||
    !customEnvArg.typeArguments.length) {
    validateInvalidCustomEnvCreation(customEnvArg);
    return;
  }
  const TEMP_REFERENCE_NODE: ts.TypeNode = customEnvArg.typeArguments[0];
  const TYPE_NAMES: string[] = [];
  if (!ts.isUnionTypeNode(TEMP_REFERENCE_NODE)) {
    TYPE_NAMES.push(TEMP_REFERENCE_NODE.getText());
  } else {
    TYPE_NAMES.push(...collectUnionTypes(TEMP_REFERENCE_NODE));
  }
  (!isArrayEqualIgnoreOrder(TYPE_NAMES, currentTypeNames)) &&
    validateCustomEnvArgType(customEnvArg);
}

function checkCustomEnvInitializer(
  initializer: ts.Expression,
  currentTypeNames: string[],
  customEnvArg: ts.Identifier
): void {
  let shouldContinue: boolean = true;
  if (!ts.isCallExpression(initializer) ||
    !ts.isPropertyAccessExpression(initializer.expression) ||
    !initializer.typeArguments ||
    !initializer.typeArguments.length) {
    validateInvalidCustomEnvCreation(customEnvArg);
    return;
  }
  const TEMP_PROPERTYACCESS: ts.PropertyAccessExpression = initializer.expression;
  shouldContinue = validateCustomEnvPropertyAccess(TEMP_PROPERTYACCESS, customEnvArg);
  if (!shouldContinue) {
    return;
  }
  const TEMP_REFERENCE_NODE: ts.TypeNode = initializer.typeArguments[0];
  const TYPE_NAMES: string[] = [];
  if (!ts.isUnionTypeNode(TEMP_REFERENCE_NODE)) {
    TYPE_NAMES.push(TEMP_REFERENCE_NODE.getText());
  } else {
    TYPE_NAMES.push(...collectUnionTypes(TEMP_REFERENCE_NODE));
  }
  (!isArrayEqualIgnoreOrder(TYPE_NAMES, currentTypeNames)) &&
    validateCustomEnvArgType(customEnvArg);
}

function validateCustomEnvPropertyAccess(
  tempPropertyAccess: ts.PropertyAccessExpression,
  customEnvArg: ts.Expression
): boolean {
  if (!ts.isIdentifier(tempPropertyAccess.expression) || !ts.isIdentifier(tempPropertyAccess.name) ||
tempPropertyAccess.expression.escapedText.toString() !== CUSTOM_ENV_KEY ||
tempPropertyAccess.name.escapedText.toString() !== CREATE) {
  validateInvalidCustomEnvCreation(customEnvArg);
  return false;
}
return true;
}

function checkCustomEnvIdentifierType(
  customEnvArg: ts.Identifier,
  checker: ts.TypeChecker,
  currentTypeNames: string[]
): void {
  const symbol: ts.Symbol | undefined = checker.getSymbolAtLocation(customEnvArg);
  if (!symbol) {
    validateInvalidCustomEnvCreation(customEnvArg);
    return;
  }
  const variableDecl: ts.VariableDeclaration | undefined =
    isIdentifierConst(customEnvArg, checker);
  if (!variableDecl || !variableDecl.initializer) {
    validateInvalidCustomEnvCreation(customEnvArg);
    return;
  }
  const variableInitializer: ts.Expression = variableDecl.initializer;
  checkCustomEnvInitializer(variableInitializer, currentTypeNames, customEnvArg);
}

function validateCustomEnvArgType(
  customEnvArg: ts.Expression,
  isEnv: boolean = false
): void {
  const CURRENT_DECORATORNAME: string = isEnv ? COMPONENT_ENV_DECORATOR : COMPONENT_CUSTOM_ENV_DECORATOR;
  transformLog.errors.push({
    type: LogType.ERROR,
    code: '10905381',
    message: `The type of the property decorated with '${CURRENT_DECORATORNAME}' must be consistent with the generic type of the key.`,
    pos: customEnvArg.getStart()
  });
}

function validateInvalidCustomEnvCreation(
  customEnvArg: ts.Expression
): void {
  transformLog.errors.push({
    type: LogType.ERROR,
    code: '10905382',
    message: `Invalid key for '@CustomEnv', '@CustomEnv' key must be global const and created from CustomEnvKey.create<T>().`,
    pos: customEnvArg.getStart()
  });
}

export function preCheckEnvDecoratorArg(
  node: ts.Decorator,
  envTypeName: EnvTypeName
): void {
  if (!node.expression || !ts.isCallExpression(node.expression) ||
    !node.expression.arguments || !node.expression.arguments.length) {
    return;
  }
  const envExp: ts.Expression = node.expression.arguments[0];
  if (!ts.isPropertyAccessExpression(envExp) ||
    !ts.isIdentifier(envExp.expression) ||
    !ts.isIdentifier(envExp.name)) {
    return;
  }
  const EXPRESSION_NAME: string = envExp.expression.text;
  if (EXPRESSION_NAME === SYSTEM_PROPERTIES) {
    envTypeName.envArgStatus = ENV_ARG_STATUS.SYSTEM_PROPERTIES;
  } else if (EXPRESSION_NAME === WRITABLE_SYSTEMENV) {
    envTypeName.envArgStatus = ENV_ARG_STATUS.WRITABLE_SYSTEM_ENV;
  } else if (EXPRESSION_NAME === READONLY_SYSTEMENV) {
    envTypeName.envArgStatus = ENV_ARG_STATUS.READONLY_SYSTEM_ENV;
  }
}

export function checkNonSystemEnvDecoratorExp(
  node: ts.Decorator,
  propertyTypeNode: ts.TypeNode | undefined
): void {
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (!propertyTypeNode || !checker || !node.expression ||
    !ts.isCallExpression(node.expression) ||
    !node.expression.arguments || !node.expression.arguments.length) {
    return;
  }
  const envExp: ts.Expression = node.expression.arguments[0];
  if (!ts.isPropertyAccessExpression(envExp) ||
    !ts.isIdentifier(envExp.expression) ||
    !ts.isIdentifier(envExp.name)) {
    return;
  }
  const NAME_SYMBOL: ts.Symbol | undefined = checker.getSymbolAtLocation(envExp.name);
  if (!NAME_SYMBOL) {
    validateCustomEnvArgType(envExp, true);
    return;
  }
  const ARG_TYPES: string[] = findPropertyDeclTypeArg(NAME_SYMBOL);
  const PROPERTY_TYPES: string[] = [];
  if (!ts.isUnionTypeNode(propertyTypeNode)) {
    PROPERTY_TYPES.push(propertyTypeNode.getText());
  } else {
    PROPERTY_TYPES.push(...collectUnionTypes(propertyTypeNode));
  }
  if (isArrayEqualIgnoreOrder(ARG_TYPES, PROPERTY_TYPES)) {
    return;
  }
  validateCustomEnvArgType(envExp, true);
}

function findPropertyDeclTypeArg(
  symbol: ts.Symbol
): string[] {
  const decls: ts.Declaration[] | undefined = symbol.getDeclarations();
  if (!decls || !decls.length || !ts.isPropertyDeclaration(decls[0]) ||
    !ts.isTypeReferenceNode(decls[0].type)) {
    return [];
  }
  const CURRENT_TYPE: ts.TypeReferenceNode = decls[0].type;
  if (!CURRENT_TYPE.typeArguments || !CURRENT_TYPE.typeArguments.length) {
    return [];
  }
  if (!ts.isUnionTypeNode(CURRENT_TYPE.typeArguments[0])) {
    return [CURRENT_TYPE.typeArguments[0].getText()];
  }
  return collectUnionTypes(CURRENT_TYPE.typeArguments[0]);
}

function collectUnionTypes(
  unionType: ts.UnionTypeNode
): string[] {
  const result: string[] = [];
  unionType.types.forEach(typeNode => {
    result.push(typeNode.getText());
  });
  return result;
}

export const enum ENV_ARG_STATUS {
  SYSTEM_PROPERTIES,
  WRITABLE_SYSTEM_ENV,
  READONLY_SYSTEM_ENV
};

export function checkEnvDecoratorExp(node: ts.Decorator, currentTypeName: string): void {
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (!checker || !node.expression || !ts.isCallExpression(node.expression) ||
    !node.expression.arguments || !node.expression.arguments.length) {
    return;
  }
  const envExp: ts.Expression = node.expression.arguments[0];
  if (!ts.isPropertyAccessExpression(envExp) ||
    !ts.isIdentifier(envExp.expression) ||
    !isIdentifierHasEnumDecl(envExp.expression, checker) ||
    !ts.isIdentifier(envExp.name)) {
    validateEnvDecoratorExp(envExp, currentTypeName);
    return;
  }
  const argText: string = envExp.getText();
  if (!envAllowTypesAndArgs.has(currentTypeName)) {
    return;
  }
  if (!envAllowTypesAndArgs.get(currentTypeName)?.includes(argText)) {
    validateEnvDecoratorExp(envExp, currentTypeName);
  }
}

export function validateEnvDecoratorExp(node: ts.Expression, currentTypeName: string): void {
  const trueArgs: Array<string> | undefined = envAllowTypesAndArgs.get(currentTypeName);
  if (trueArgs === undefined || trueArgs.length === 0) {
    return;
  }
  const acceptArgStr: string = trueArgs.join(', ');
  transformLog.errors.push({
    type: LogType.ERROR,
    code: '10905368',
    message: `Invalid parameter. State variables decorated with '@Env' of type '${currentTypeName}' can only accept ${acceptArgStr}.`,
    pos: node.getStart()
  });
}

function isIdentifierHasEnumDecl(
  identifier: ts.Identifier,
  checker: ts.TypeChecker
): boolean {
  const symbol = checker.getSymbolAtLocation(identifier);
  if (!symbol) {
    return false;
  }
  const declarations = symbol.getDeclarations() || [];
  const hasEnumDeclaration: boolean = declarations.some(decl => ts.isEnumDeclaration(decl));
  return hasEnumDeclaration;
}

export interface EnvTypeName {
  currentTypeName: string;
  envArgStatus: ENV_ARG_STATUS;
}

export function checkEnvType(propertyType: ts.Type, envTypeName: EnvTypeName): boolean {
  if (!propertyType) {
    return false;
  }
  const symbol = propertyType.getSymbol();
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (!checker) {
    return false;
  }
  const typeName = checker.typeToString(propertyType);
  if (envAllowTypesAndArgs.has(typeName)) {
    envTypeName.currentTypeName = typeName;
    return true;
  }
  if (['string', 'number', 'boolean'].includes(typeName)) {
    return false;
  }
  if (symbol.declarations && symbol.declarations.some(declaration => ts.isTypeAliasDeclaration(declaration))) {
    const typeAliasDeclaration = symbol.declarations.find(ts.isTypeAliasDeclaration);
    if (typeAliasDeclaration) {
      const aliasType = checker.getTypeAtLocation(typeAliasDeclaration);
      return checkEnvType(aliasType, envTypeName);
    }
  }
  if (propertyType.isClassOrInterface()) {
    const typeName = checker.typeToString(propertyType);
    if (envAllowTypesAndArgs.has(typeName)) {
      envTypeName.currentTypeName = typeName;
      return true;
    }
    const baseTypes = checker.getBaseTypes(propertyType);
    for (const baseType of baseTypes) {
      const checkBaseType = checkEnvType(baseType, envTypeName);
      if (checkBaseType) {
        return true;
      }
    }
  }
  return false;
}

export function validateEnvType(item: ts.PropertyDeclaration): void {
  transformLog.errors.push({
    type: LogType.ERROR,
    code: '10905251',
    message: `The '@Env' decorator can only decorate 'WindowSizeLayoutBreakpointInfo', 'SizeInVP', 'Size', ` +
      `'UIEnvWindowAvoidAreaInfoPX', 'UIEnvWindowAvoidAreaInfoVP' classes or their child classes.`,
    pos: item.getStart()
  });
}

function collectionStates(node: ts.Decorator, decorator: string, name: string,
  componentSet: IComponentSet, recordRequire: RecordRequire): void {
  switch (decorator) {
    case COMPONENT_STATE_DECORATOR:
      componentSet.states.add(name);
      recordRequire.hasState = true;
      break;
    case COMPONENT_LINK_DECORATOR:
      componentSet.links.add(name);
      break;
    case COMPONENT_PROP_DECORATOR:
      recordRequire.hasProp = true;
      componentSet.props.add(name);
      break;
    case COMPONENT_STORAGE_PROP_DECORATOR:
      componentSet.storageProps.add(name);
      break;
    case COMPONENT_STORAGE_LINK_DECORATOR:
      componentSet.storageLinks.add(name);
      break;
    case COMPONENT_PROVIDE_DECORATOR:
      recordRequire.hasProvide = true;
      componentSet.provides.add(name);
      break;
    case COMPONENT_CONSUME_DECORATOR:
      componentSet.consumes.add(name);
      break;
    case COMPONENT_OBJECT_LINK_DECORATOR:
      componentSet.objectLinks.add(name);
      break;
    case COMPONENT_BUILDERPARAM_DECORATOR:
      recordRequire.hasBuilderParam = true;
      componentSet.builderParams.add(name);
      break;
    case COMPONENT_LOCAL_STORAGE_LINK_DECORATOR :
      collectionlocalStorageParam(node, name, componentSet.localStorageLink);
      break;
    case COMPONENT_LOCAL_STORAGE_PROP_DECORATOR:
      collectionlocalStorageParam(node, name, componentSet.localStorageProp);
      break;
    case COMPONENT_REQUIRE_DECORATOR:
      recordRequire.hasRequire = true;
      break;
    case COMPONENT_ENV_DECORATOR:
      recordRequire.hasEnv = true;
      recordRequire.envDecorator = node;
      componentSet.envs.add(name);
      break;
    case COMPONENT_CUSTOM_ENV_DECORATOR:
      recordRequire.hasCustomEnv = true;
      recordRequire.customEnvDecorator = node;
      componentSet.customEnvs.add(name);
      break;
  }
}

function collectionlocalStorageParam(node: ts.Decorator, name: string,
  localStorage: Map<string, Set<string>>): void {
  const localStorageParam: Set<string> = new Set();
  if (node && ts.isCallExpression(node.expression) && node.expression.arguments &&
    node.expression.arguments.length) {
    localStorage.set(name, localStorageParam.add(
      node.expression.arguments[0].getText()));
  }
}

export interface ReplaceResult {
  content: string,
  log: LogInfo[]
}

export function sourceReplace(source: string, sourcePath: string): ReplaceResult {
  let content: string = source;
  const log: LogInfo[] = [];
  content = preprocessExtend(content);
  content = preprocessNewExtend(content);
  // process @system.
  content = processSystemApi(content, false, sourcePath);
  collectImportNames(content, sourcePath);

  return {
    content: content,
    log: log
  };
}

export function preprocessExtend(content: string, extendCollection?: Set<string>): string {
  const REG_EXTEND: RegExp = /@Extend(\s+)([^\.\s]+)\.([^\(]+)\(/gm;
  return content.replace(REG_EXTEND, (item, item1, item2, item3) => {
    collectExtend(EXTEND_ATTRIBUTE, item2, '__' + item2 + '__' + item3);
    collectExtend(EXTEND_ATTRIBUTE, item2, item3);
    if (extendCollection) {
      extendCollection.add(item3);
    }
    return `@Extend(${item2})${item1}function __${item2}__${item3}(`;
  });
}

export function preprocessNewExtend(content: string, extendCollection?: Set<string>): string {
  const REG_EXTEND: RegExp = /@Extend\s*\([^\)]+\)\s*function\s+([^\(\s]+)\s*\(/gm;
  return content.replace(REG_EXTEND, (item, item1) => {
    if (extendCollection) {
      extendCollection.add(item1);
    }
    return item;
  });
}

function replaceSystemApi(item: string, systemValue: string, moduleType: string, systemKey: string): string {
  // if change format, please update regexp in transformModuleSpecifier
  if (NATIVE_MODULE.has(`${moduleType}.${systemKey}`)) {
    item = `var ${systemValue} = globalThis.requireNativeModule('${moduleType}.${systemKey}')`;
  } else if (moduleType === SYSTEM_PLUGIN || moduleType === OHOS_PLUGIN) {
    item = `var ${systemValue} = globalThis.requireNapi('${systemKey}')`;
  }
  return item;
}

function replaceLibSo(importValue: string, libSoKey: string, sourcePath: string = null): string {
  if (sourcePath) {
    useOSFiles.add(sourcePath);
  }
  // if change format, please update regexp in transformModuleSpecifier
  return projectConfig.bundleName && projectConfig.moduleName ?
    `var ${importValue} = globalThis.requireNapi("${libSoKey}", true, "${projectConfig.bundleName}/${projectConfig.moduleName}");` :
    `var ${importValue} = globalThis.requireNapi("${libSoKey}", true);`;
}

export function processSystemApi(content: string, isProcessAllowList: boolean = false,
  sourcePath: string = null, isSystemModule: boolean = false): string {
  if (isProcessAllowList && projectConfig.compileMode === ESMODULE) {
    // remove the unused system api import decl like following when compile as [esmodule]
    // in the result_process phase
    // e.g. import "@ohos.application.xxx"
    const REG_UNUSED_SYSTEM_IMPORT: RegExp = /import(?:\s*)['"]@(system|ohos)\.(\S+)['"]/g;
    content = content.replace(REG_UNUSED_SYSTEM_IMPORT, '');
  }

  const REG_IMPORT_DECL: RegExp = isProcessAllowList ? projectConfig.compileMode === ESMODULE ?
    /import\s+(.+)\s+from\s+['"]@(system|ohos)\.(\S+)['"]/g :
    /(import|const)\s+(.+)\s*=\s*(\_\_importDefault\()?require\(\s*['"]@(system|ohos)\.(\S+)['"]\s*\)(\))?/g :
    /(import|export)\s+(?:(.+)|\{([\s\S]+)\})\s+from\s+['"](\S+)['"]|import\s+(.+)\s*=\s*require\(\s*['"](\S+)['"]\s*\)/g;

  const systemValueCollection: Set<string> = new Set();
  const processedContent: string = content.replace(REG_IMPORT_DECL, (item, item1, item2, item3, item4, item5, item6) => {
    const importValue: string = isProcessAllowList ? projectConfig.compileMode === ESMODULE ? item1 : item2 : item2 || item5;

    if (isProcessAllowList) {
      systemValueCollection.add(importValue);
      if (projectConfig.compileMode !== ESMODULE) {
        collectSourcemapNames(sourcePath, importValue, item5);
        return replaceSystemApi(item, importValue, item4, item5);
      }
      collectSourcemapNames(sourcePath, importValue, item3);
      return replaceSystemApi(item, importValue, item2, item3);
    }

    const moduleRequest: string = item4 || item6;
    if (/^@(system|ohos)\./.test(moduleRequest)) { // ohos/system.api
      // ets & ts file need compile with .d.ts, so do not replace at the phase of pre_process
      if (!isSystemModule) {
        return item;
      }
      const result: RegExpMatchArray = moduleRequest.match(/^@(system|ohos)\.(\S+)$/);
      const moduleType: string = result[1];
      const apiName: string = result[2];
      return replaceSystemApi(item, importValue, moduleType, apiName);
    } else if (/^lib(\S+)\.so$/.test(moduleRequest)) { // libxxx.so
      const result: RegExpMatchArray = moduleRequest.match(/^lib(\S+)\.so$/);
      const libSoKey: string = result[1];
      return replaceLibSo(importValue, libSoKey, sourcePath);
    }
    return item;
  });
  return processInnerModule(processedContent, systemValueCollection);
}

function collectSourcemapNames(sourcePath: string, changedName: string, originalName: string): void {
  if (sourcePath == null) {
    return;
  }
  const cleanSourcePath: string = sourcePath.replace('.ets', '.js').replace('.ts', '.js');
  if (!sourcemapNamesCollection.has(cleanSourcePath)) {
    return;
  }

  const map: Map<string, string> = sourcemapNamesCollection.get(cleanSourcePath);
  if (map.has(changedName)) {
    return;
  }

  for (const entry of originalImportNamesMap.entries()) {
    const key: string = entry[0];
    const value: string = entry[1];
    if (value === '@ohos.' + originalName || value === '@system.' + originalName) {
      map.set(changedName.trim(), key);
      sourcemapNamesCollection.set(cleanSourcePath, map);
      originalImportNamesMap.delete(key);
      break;
    }
  }
}

export function collectImportNames(content: string, sourcePath: string = null): void {
  const REG_IMPORT_DECL: RegExp =
    /(import|export)\s+(.+)\s+from\s+['"](\S+)['"]|import\s+(.+)\s*=\s*require\(\s*['"](\S+)['"]\s*\)/g;

  const decls: string[] = content.match(REG_IMPORT_DECL);
  if (decls !== null) {
    decls.forEach(decl => {
      const parts: string[] = decl.split(' ');
      if (parts.length === 4 && parts[0] === 'import' && parts[2] === 'from' && !parts[3].includes('.so')) {
        originalImportNamesMap.set(parts[1], parts[3].replace(/'/g, ''));
      }
    });
  }

  if (sourcePath && sourcePath !== null) {
    const cleanSourcePath: string = sourcePath.replace('.ets', '.js').replace('.ts', '.js');
    if (!sourcemapNamesCollection.has(cleanSourcePath)) {
      sourcemapNamesCollection.set(cleanSourcePath, new Map());
    }
  }
}

function processInnerModule(content: string, systemValueCollection: Set<string>): string {
  systemValueCollection.forEach(element => {
    const target: string = element.trim() + '.default';
    while (content.includes(target)) {
      content = content.replace(target, element.trim());
    }
  });
  return content;
}

export function resetComponentCollection(): void {
  componentCollection.entryComponent = null;
  componentCollection.entryComponentPos = null;
  componentCollection.previewComponent = [];
  stateObjectCollection.clear();
  builderParamInitialization.clear();
  propInitialization.clear();
  propCollection.clear();
  objectLinkCollection.clear();
  linkCollection.clear();
  storedFileInfo.overallLinkCollection.clear();
  storedFileInfo.overallObjectLinkCollection.clear();
  storedFileInfo.overallBuilderParamCollection.clear();
  regularInitialization.clear();
  stateInitialization.clear();
  provideInitialization.clear();
  privateCollection.clear();
  regularStaticCollection.clear();
  classTraceVariables.clear();
  classVariables.clear();
  classComputedGetters.clear();
  classGetters.clear();
}

function checkEntryComponent(node: ts.StructDeclaration, log: LogInfo[], sourceFile: ts.SourceFile): void {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  if (modifiers) {
    for (let i = 0; i < modifiers.length; i++) {
      if (modifiers[i].kind === ts.SyntaxKind.ExportKeyword) {
        const message: string = `It's not a recommended way to export struct with '@Entry' decorator, ` +
          `which may cause ACE Engine error in component preview mode.`;
        addLog(LogType.WARN, message, node.getStart(), log, sourceFile);
        break;
      }
    }
  }
}

function validateStateVariable(node: ts.MethodDeclaration): void {
  const decorators: readonly ts.Decorator[] = ts.getAllDecorators(node);
  if (decorators && decorators.length) {
    for (let i = 0; i < decorators.length; i++) {
      const decoratorName: string = decorators[i].getText().replace(/\(.*\)$/, '').trim();
      if (CARD_ENABLE_DECORATORS[decoratorName]) {
        validatorCard(transformLog.errors, CARD_LOG_TYPE_DECORATORS,
          decorators[i].getStart(), decoratorName);
      }
      if (INNER_COMPONENT_MEMBER_DECORATORS.has(decoratorName)) {
        transformLog.errors.push({
          type: LogType.ERROR,
          message: `'${decorators[i].getText()}' can not decorate the method.`,
          pos: decorators[i].getStart(),
          code: '10905112'
        });
      }
    }
  }
}

function validateStaticBlock(node: ts.ClassStaticBlockDeclaration): void {
  transformLog.errors.push({
    type: LogType.WARN,
    message: `Static code blocks not supported in structs.`,
    pos: node.getStart(),
  });
}

export function getObservedPropertyCollection(className: string): Set<string> {
  const observedProperthCollection: Set<string> = new Set([
    ...stateCollection.get(className),
    ...linkCollection.get(className),
    ...propCollection.get(className),
    ...storageLinkCollection.get(className),
    ...storageLinkCollection.get(className),
    ...provideCollection.get(className),
    ...consumeCollection.get(className),
    ...objectLinkCollection.get(className)
  ]);
  getLocalStorageCollection(className, observedProperthCollection);
  return observedProperthCollection;
}

export function getLocalStorageCollection(componentName: string, collection: Set<string>): void {
  if (localStorageLinkCollection.get(componentName)) {
    for (const key of localStorageLinkCollection.get(componentName).keys()) {
      collection.add(key);
    }
  }
  if (localStoragePropCollection.get(componentName)) {
    for (const key of localStoragePropCollection.get(componentName).keys()) {
      collection.add(key);
    }
  }
}

function readStmgmtWhiteList(): void {
  const relPath: string = '../stmgmtWhiteList.json';
  const absolutePath: string = path.join(__dirname, relPath);
  if (!fs.existsSync(absolutePath)) {
    return;
  }
  const stats: fs.Stats = fs.statSync(absolutePath);
  if (!stats.isFile()) {
    return;
  }
  const fileContent = require(absolutePath);
  if (fileContent) {
    stmgmtWhiteList = new Set(fileContent.attrs ?? []);
  }
}

export function validateStmgmtKeywords(itemName: string, memberNode: ts.Identifier): void {
  const message: string = `Methods, properties and accessors in structures decorated by '@Component'` +
    ` and '@ComponentV2' cannot have name as '${itemName}'.`;
  if (stmgmtWhiteList.size && stmgmtWhiteList.has(itemName)) {
    transformLog.errors.push({
      message: message,
      pos: memberNode.getStart(),
      type: LogType.WARN
    });
  }
}

function checkMethodArgsNum(methodNode: ts.MethodDeclaration): boolean {
  if (methodNode.parameters && methodNode.parameters.length) {
    return true;
  }
  return false;
}

function checkComponentV1Reuse(methodNode: ts.MethodDeclaration): boolean {
  if (!methodNode.parameters || !methodNode.parameters.length) {
    return false;
  }
  if (methodNode.parameters.length > 1) {
    return true;
  }
  if (methodNode.parameters.length === 1) {
    return !checkParamsMethod(methodNode);
  }
  return false;
}

function checkParamsMethod(
  node: ts.MethodDeclaration
): boolean {
  const checker: ts.TypeChecker | undefined = CurrentProcessFile.getChecker();
  if (!node.parameters || !node.parameters.length || node.parameters.length > 1 || !checker) {
    return false;
  }
  const paramsTypeNode: ts.TypeNode | undefined = node.parameters[0]?.type;
  if (!paramsTypeNode || !ts.isTypeReferenceNode(paramsTypeNode)) {
    return paramsTypeNode?.kind === ts.SyntaxKind.ObjectKeyword;
  }
  const paramsName: string = paramsTypeNode.typeName.getText();
  return ['Record', 'Object', 'ESObject', 'object'].includes(paramsName);
}

function handleLifecycleDecorator(decoratorName: string, structNode: ts.StructDeclaration,
  node: ts.MethodDeclaration, log: LogInfo[], sourceFileNode: ts.SourceFile): void {
  const decorators: readonly ts.Decorator[] = ts.getAllDecorators(node);
  if (!structNode.name || !ts.isIdentifier(structNode.name) || !decorators || !decorators.length) {
    return;
  }
  if (decoratorName !== '@ComponentReuse') {
    const message: string = `Methods decorated with '${decoratorName}' cannot have input parameters.`;
    checkMethodArgsNum(node) && addLog(LogType.ERROR, message, node.name.pos, log, sourceFileNode, { code: '10905371' });
    return;
  }
  const structName: string = structNode.name.escapedText.toString();
  const structInfo: StructInfo = processStructComponentV2.getOrCreateStructInfo(structName);
  if (structInfo.isComponentV1 && checkComponentV1Reuse(node)) {
    const message: string = `In a struct decorated with '@Component', the function decorated with '@ComponentReuse' has the following input parameter: params: Record<string, Object | null | undefined>.`;
    addLog(LogType.ERROR, message, node.name.pos, log, sourceFileNode, { code: '10905369' });
    return;
  }
  if (structInfo.isComponentV2 && checkMethodArgsNum(node)) {
    const message: string = `Methods decorated with '@ComponentReuse' in '@ComponentV2' cannot have input parameters.`;
    addLog(LogType.ERROR, message, node.name.pos, log, sourceFileNode, { code: '10905370' });
  }
};

export function resetValidateUiSyntax(): void {
  observedClassCollection.clear();
  enumCollection.clear();
  classMethodCollection.clear();
  dollarCollection.clear();
  stateCollection.clear();
  regularCollection.clear();
  storagePropCollection.clear();
  storageLinkCollection.clear();
  provideCollection.clear();
  consumeCollection.clear();
  envCollection.clear();
  builderParamObjectCollection.clear();
  localStorageLinkCollection.clear();
  localStoragePropCollection.clear();
  isStaticViewCollection.clear();
  useOSFiles.clear();
  sourcemapNamesCollection.clear();
  originalImportNamesMap.clear();
  stmgmtWhiteList.clear();
}
