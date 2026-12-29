/*
 * Copyright (c) 2022 Huawei Device Co., Ltd.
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

import { getDeclarationsDirectory } from './pre_define';

import fs from 'fs';
import path from 'path';
import * as ts from 'typescript';
import * as crypto from 'crypto';
const fse = require('fs-extra');
const JSON5 = require('json5');
import { fileInfoCache } from './file_info_cache';

import {
  projectConfig,
  systemModules,
  globalProgram,
  sdkConfigs,
  sdkConfigPrefix,
  partialUpdateConfig,
  resetProjectConfig,
  resetGlobalProgram
} from '../main';
import {
  preprocessExtend,
  preprocessNewExtend
} from './validate_ui_syntax';
import {
  INNER_COMPONENT_MEMBER_DECORATORS,
  COMPONENT_BUILD_FUNCTION,
  STYLE_ADD_DOUBLE_DOLLAR,
  $$,
  PROPERTIES_ADD_DOUBLE_DOLLAR,
  DOLLAR_BLOCK_INTERFACE,
  COMPONENT_EXTEND_DECORATOR,
  COMPONENT_BUILDER_DECORATOR,
  ESMODULE,
  EXTNAME_D_ETS,
  EXTNAME_JS,
  FOREACH_LAZYFOREACH,
  COMPONENT_IF,
  TS_WATCH_END_MSG,
  TS_BUILD_INFO_SUFFIX,
  HOT_RELOAD_BUILD_INFO_SUFFIX,
  WATCH_COMPILER_BUILD_INFO_SUFFIX,
  COMPONENT_STYLES_DECORATOR,
  COMPONENT_LOCAL_BUILDER_DECORATOR
} from './pre_define';
import {
  JS_BIND_COMPONENTS,
  BUILDIN_STYLE_NAMES
} from './component_map';
import { logger } from './compile_info';
import {
  hasDecorator,
  isString,
  generateSourceFilesInHar,
  storedFileInfo,
  toUnixPath,
  isWindows,
  isMac,
  tryToLowerCasePath,
  getRollupCache,
  setRollupCache,
  getRollupCommonCache,
  setRollupCommonCache,
  getEtsSdkDirPath
} from './utils';
import {
  isExtendFunction,
  isOriginalExtend
} from './process_ui_syntax';
import { preprocessSourceFileForCheckerlessImport } from './checkerless_import_transform';
import { visualTransform } from './process_visual';
import { tsWatchEmitter } from './fast_build/ets_ui/rollup-plugin-ets-checker';
import {
  doArkTSLinter,
  ArkTSLinterMode,
  ArkTSVersion,
  transfromErrorCode,
} from './do_arkTS_linter';
import {
  getJsDocNodeCheckConfig,
  isCardFile,
  getRealModulePath,
  getJsDocNodeConditionCheckResult,
  isSourceRetentionDeclarationValid,
  isSourceRetentionAnnotationContentValid,
  isApiAvailableVersionSpecifications
} from './fast_build/system_api/api_check_utils';
import { sourceFileDependencies } from './fast_build/ark_compiler/common/ob_config_resolver';
import { DEBUG } from './fast_build/ark_compiler/common/ark_define';
import { MemoryMonitor } from './fast_build/meomry_monitor/rollup-plugin-memory-monitor';
import { MemoryDefine } from './fast_build/meomry_monitor/memory_define';
import {
  CompileEvent,
  createAndStartEvent,
  stopEvent
} from './performance';
import {
  LINTER_SUBSYSTEM_CODE,
  HvigorErrorInfo
} from './hvigor_error_code/hvigor_error_info';
import { ErrorCodeModule } from './hvigor_error_code/const/error_code_module';
import { buildErrorInfoFromDiagnostic } from './hvigor_error_code/utils';
import { ATOMICSERVICE_BUNDLE_TYPE } from './fast_build/system_api/api_check_define';
import { sdkBuildErrorInfoFromDiagnostic } from './fast_build/system_api/api_check_utils';
import { DIAGNOSTIC_SDK_CODE_MAP, SdkHvigorErrorInfo } from './fast_build/system_api/api_check_define';
import { concatenateEtsOptions, getExternalComponentPaths } from './external_component_map';
import {
  getArkTSEvoDeclFilePath,
  redirectToDeclFileForInterop,
  queryDeclFileForInterop,
  resolveRelativeModuleFromDecl,
  resolveRelativeModuleFromSource
} from './fast_build/ark_compiler/interop/process_arkts_evolution';
import {
  FileManager,
  isMixCompile,
  getOverrideDeclPath,
  redirectToOverrideDeclFile
} from './fast_build/ark_compiler/interop/interop_manager';
import {
  ARKTS_1_1,
  ARKTS_1_2
} from './fast_build/ark_compiler/interop/pre_define';
import { DeclFileItem } from './fast_build/ark_compiler/interop/type';

export interface LanguageServiceCache {
  service?: ts.LanguageService;
  pkgJsonFileHash?: string;
  targetESVersion?: ts.ScriptTarget;
  types?: string[];
  maxFlowDepth?: number;
  useTsHar?: boolean;
  preTsImportSendable?: boolean;
  preSkipOhModulesLint?: boolean;
  preEnableStrictCheckOHModule?: boolean;
  preDisableStrictCheckPaths?: string[];
  preDisableSendableCheckRules?: string[];
  preMixCompile?: boolean;
  autoLazyImport?: boolean;
  autoLazyFilterInclude?: string[];
  autoLazyFilterExclude?: string[];
  useDeclarationFileSignature?: boolean;
  strictCheckerOnly?: boolean;
  enableAccurateNullChecks?: boolean;
  tsImportSoCheck?: boolean;
  preSkipArkTSLinter?: boolean;
  obfuscationRuleHash?: string;
}

export const SOURCE_FILES: Map<string, ts.SourceFile> = new Map();
export let localPackageSet: Set<string> = new Set();
export const TSC_SYSTEM_CODE = '105';
export const fileCache: Map<string, string> = new Map();

export const MAX_FLOW_DEPTH_DEFAULT_VALUE = 2000;
export const MAX_FLOW_DEPTH_MAXIMUM_VALUE = 65535;

export const SENDABLE_CLASS_DECORATOR_RULE = 'arkts-sendable-class-decorator';

export function readDeaclareFiles(): string[] {
  const declarationsFileNames: string[] = [];
  const declarationsDirectory: string = getDeclarationsDirectory();
  fs.readdirSync(declarationsDirectory)
    .forEach((fileName: string) => {
      if (/\.d\.ts$/.test(fileName)) {
        declarationsFileNames.push(path.resolve(declarationsDirectory, fileName));
      }
    });
  return declarationsFileNames;
}

let buildInfoTempSeq = 0;
export const buildInfoWriteFile: ts.WriteFileCallback = (fileName: string, data: string) => {
  if (fileName.includes(TS_BUILD_INFO_SUFFIX)) {
    // Atomic write: each worker owns its variant's file; write a process-private temp (pid + sequence so concurrent
    // variants never collide) then rename so a crash never leaves a half-written buildinfo.
    const tmp = `${fileName}.${process.pid}.${++buildInfoTempSeq}.tmp`;
    fs.writeFileSync(tmp, data, 'utf8');
    fs.renameSync(tmp, fileName);
  }
};

// The collection records the file name and the corresponding version, where the version is the hash value of the text in last compilation.
export const filesBuildInfo: Map<string, string> = new Map();

// OHPM version rotation read-side view: previous package root -> current package root, derived once per build.
// Keys are the roots restored from the on-disk buildinfo (the package portion is lowercase, as serialized by tsc);
// values are the actual on-disk roots. The mapping only redirects reads of buildinfo-family files, never rewrites disk.
export const rotationMap: Map<string, string> = new Map();

// Count of previous roots that vanished from disk this build, even if no mapping survived admission. Used to force
// buildinfo convergence when a rotation was detected but rejected, so later no-change builds stop re-detecting.
let rotationVanishedRoots = 0;

// Memoize previous-root extraction by buildinfo identity (path + mtime + size) so no-rotation builds do not re-parse
// the (possibly multi-MB) buildinfo on every getOrCreateLanguageService call.
let previousRootsMemo: { key: string; roots: Set<string> } | undefined;

export let compilerOptions = ts.readConfigFile(
  path.resolve(__dirname, '../tsconfig.json'), ts.sys.readFile).config.compilerOptions;
let tscCompilerOptions: ts.CompilerOptions = compilerOptions;
const componentPaths: string[] | undefined = getExternalComponentPaths();
if (componentPaths) {
  for (const componentPath of componentPaths) {
    if (!fs.existsSync(componentPath)) {
      continue;
    }
    const externalCompilerOptions: ts.CompilerOptions = ts.readConfigFile(
      path.resolve(componentPath, 'externalconfig.json'), ts.sys.readFile
    ).config.compilerOptions;
    concatenateEtsOptions(compilerOptions, externalCompilerOptions);
  }
}
function setCompilerOptions(resolveModulePaths: string[]): void {
  const allPath: Array<string> = ['*'];
  const basePath: string = path.resolve(projectConfig.projectPath);
  if (process.env.compileTool === 'rollup' && resolveModulePaths && resolveModulePaths.length) {
    resolveModulePaths.forEach((item: string) => {
      if (!(/oh_modules$/.test(item) || /node_modules$/.test(item))) {
        allPath.push(path.join(path.relative(basePath, item), '*'));
      }
    });
  } else {
    if (!projectConfig.aceModuleJsonPath) {
      allPath.push('../../../../../*');
      allPath.push('../../*');
    } else {
      allPath.push('../../../../*');
      allPath.push('../*');
    }
  }
  if (isMixCompile()) {
    compilerOptions.preserveValueImports = true;
  }
  const suffix: string = projectConfig?.hotReload ? HOT_RELOAD_BUILD_INFO_SUFFIX :
    `${TS_BUILD_INFO_SUFFIX}${projectConfig?.widgetCompile === 'true' ? '_widget' : ''}`;
  const buildInfoPath: string = path.resolve(projectConfig.cachePath, '..', suffix);
  checkArkTSVersion();
  Object.assign(compilerOptions, {
    'allowJs': getArkTSLinterMode() !== ArkTSLinterMode.NOT_USE ? true : false,
    'checkJs': (projectConfig.bundleType === ATOMICSERVICE_BUNDLE_TYPE) ? true :
      (getArkTSLinterMode() !== ArkTSLinterMode.NOT_USE ? false : undefined),
    'emitNodeModulesFiles': true,
    'importsNotUsedAsValues': ts.ImportsNotUsedAsValues.Preserve,
    'module': ts.ModuleKind.CommonJS,
    'moduleResolution': ts.ModuleResolutionKind.NodeJs,
    'noEmit': true,
    'target': convertConfigTarget(getTargetESVersion()),
    'maxFlowDepth': getMaxFlowDepth(),
    'baseUrl': basePath,
    'paths': {
      '*': allPath
    },
    'lib': convertConfigLib(getTargetESVersionLib()),
    'types': projectConfig.compilerTypes,
    'etsAnnotationsEnable': projectConfig.allowEtsAnnotations,
    'etsLoaderPath': projectConfig.etsLoaderPath,
    'needDoArkTsLinter': getArkTSLinterMode() !== ArkTSLinterMode.NOT_USE,
    'isCompatibleVersion': getArkTSLinterMode() === ArkTSLinterMode.COMPATIBLE_MODE,
    'skipTscOhModuleCheck': partialUpdateConfig.skipTscOhModuleCheck,
    'skipArkTSStaticBlocksCheck': partialUpdateConfig.skipArkTSStaticBlocksCheck,
    // options incremental && tsBuildInfoFile are required for applying incremental ability of typescript
    'incremental': true,
    'tsBuildInfoFile': buildInfoPath,
    'tsImportSendableEnable': tsImportSendable,
    'skipPathsInKeyForCompilationSettings': reuseLanguageServiceForDepChange,
    'skipBaseUrlInKeyForCompilationSettings': shareDocumentRegistryCache,
    'compatibleSdkVersionStage': projectConfig.compatibleSdkVersionStage,
    'compileSdkVersion': projectConfig.compileSdkVersion,
    'compatibleSdkVersion': projectConfig.compatibleSdkVersion,
    'skipOhModulesLint': skipOhModulesLint,
    'enableStrictCheckOHModule': enableStrictCheckOHModule,
    'disableStrictCheckPaths': disableStrictCheckPaths,
    'disableSendableCheckRules': disableSendableCheckRules,
    'mixCompile': mixCompile,
    'isCompileJsHar': isCompileJsHar(),
    'moduleRootPath': projectConfig.moduleRootPath,
    'strictCheckerOnly': projectConfig.strictCheckerOnly,
    'enableAccurateNullChecks': isAccurateNullChecksEnabled(),
    'tsImportSoCheck': projectConfig.tsImportSoCheck,
    'skipArkTSLinter': skipArkTSLinter && projectConfig.buildMode.toLowerCase() === DEBUG,
  });
  if (projectConfig.compileMode === ESMODULE) {
    Object.assign(compilerOptions, {
      'importsNotUsedAsValues': ts.ImportsNotUsedAsValues.Remove,
      'module': ts.ModuleKind.ES2020
    });
  }
  if (projectConfig.packageDir === 'oh_modules') {
    Object.assign(compilerOptions, {'packageManagerType': 'ohpm'});
  }
  updateTscCompilerOptions();
  readTsBuildInfoFileInCrementalMode(buildInfoPath, projectConfig);
}

function updateTscCompilerOptions(): void {
  // Hvigor can merge into the same paths object again during SDK self-healing.
  // Keep that object writable and give TSC a separate snapshot of the merged rules.
  const mergedPaths: ts.CompilerOptions['paths'] = compilerOptions.paths;
  const hasSnapshot: boolean = tscCompilerOptions !== compilerOptions;
  const previousPaths: ts.CompilerOptions['paths'] = tscCompilerOptions.paths;
  const reusePaths: boolean = hasSnapshot && areOrderedPathsEqual(previousPaths, mergedPaths);
  const paths: ts.CompilerOptions['paths'] = reusePaths ? previousPaths : createFrozenPaths(mergedPaths);
  const pathsChanged: boolean = hasSnapshot && (!reusePaths || tscCompilerOptions.baseUrl !== compilerOptions.baseUrl);
  tscCompilerOptions = { ...compilerOptions, paths };
  if (tscCompilerOptions.needDoArkTsLinter) {
    tscCompilerOptions.skipLibCheck = false;
  }
  if (pathsChanged) {
    resolvedModulesCache.clear();
    moduleResolutionCache?.clear();
    // A paths update can make newly generated files or directories visible.
    fileExistsCache.clear();
    dirExistsCache.clear();
    realpathCache.clear();
  }
  if (moduleResolutionCache) {
    moduleResolutionCache.update(tscCompilerOptions);
  } else {
    moduleResolutionCache = ts.createModuleResolutionCache(process.cwd(), getCanonicalFileName, tscCompilerOptions);
  }
}

function areOrderedPathsEqual(previous: ts.CompilerOptions['paths'], current: ts.CompilerOptions['paths']): boolean {
  if (!previous || !current) {
    return previous === current;
  }
  // Rule order breaks ties; each rule's targets are tried in order.
  const previousKeys: string[] = Object.keys(previous);
  const currentKeys: string[] = Object.keys(current);
  return previousKeys.length === currentKeys.length && previousKeys.every((rule, index): boolean => {
    if (currentKeys[index] !== rule) {
      return false;
    }
    const previousTargets: string[] = previous[rule];
    const currentTargets: string[] = current[rule];
    return previousTargets.length === currentTargets.length &&
      previousTargets.every((target, targetIndex): boolean => target === currentTargets[targetIndex]);
  });
}

function createFrozenPaths(mergedPaths: ts.CompilerOptions['paths']): ts.CompilerOptions['paths'] {
  if (!mergedPaths) {
    return mergedPaths;
  }
  const paths = { ...mergedPaths };
  for (const rule of Object.keys(paths)) {
    paths[rule] = [...paths[rule]];
  }
  return Object.freeze(paths);
}

function isCompileJsHar(): boolean {
  return projectConfig.compileHar && projectConfig.byteCodeHar === false && projectConfig.buildMode === 'Release' &&
    projectConfig.obfuscationOptions?.selfConfig.ruleOptions.enable && !projectConfig.useTsHar;
}

function checkArkTSVersion(): void {
  const etsCheckerLogger = fastBuildLogger || logger;
  if (getArkTSVersion() === ArkTSVersion.ArkTS_1_0 && tsImportSendable) {
    const logMessage: string = 'ArkTS: ArkTSVersion1.0 does not support tsImportSendable in any condition';
    etsCheckerLogger.error('\u001b[31m' + logMessage);
    tsImportSendable = false;
  }
}

function isAccurateNullChecksEnabled(): boolean {
  return getArkTSVersion() === ArkTSVersion.ArkTS_1_1 &&
    projectConfig.enableAccurateNullChecks === true;
}

// Change target to enum's value，e.g: "es2021" => ts.ScriptTarget.ES2021
function convertConfigTarget(target: number | string): number | string {
  if ((typeof target === 'number') && (target in ts.ScriptTarget)) {
    return target;
  }
  return ts.convertCompilerOptionsFromJson({ 'target': target }, '').options.target;
}

// Change lib to libMap's value，e.g: "es2021" => "lib.es2021.d.ts"
function convertConfigLib(libs: string[]): string[] {
  let converted: boolean = true;
  let libMapValues: string[] = Array.from(ts.libMap.values());
  for (let i = 0; i < libs.length; i++) {
    if (!libMapValues.includes(libs[i])) {
      converted = false;
      break;
    }
  }
  if (converted) {
    return libs;
  }
  return ts.convertCompilerOptionsFromJson({ 'lib': libs }, '').options.lib;
}

/**
 * Read the source code information in the project of the last compilation process, and then use it
 * to determine whether the file has been modified during this compilation process.
 */
function readTsBuildInfoFileInCrementalMode(buildInfoPath: string, projectConfig: Object): void {
  if (!fs.existsSync(buildInfoPath) || !(projectConfig.compileHar || projectConfig.compileShared)) {
    return;
  }

  type FileInfoType = {
    version: string;
    affectsGlobalScope: boolean;
  };
  type ProgramType = {
    fileNames: string[];
    fileInfos: (FileInfoType | string)[];
  };
  let buildInfoProgram: ProgramType;
  try {
    const content: {program: ProgramType} = JSON.parse(readMapped(buildInfoPath) || '');
    buildInfoProgram = content.program;
    if (!buildInfoProgram || !buildInfoProgram.fileNames || !buildInfoProgram.fileInfos) {
      throw new Error('.tsbuildinfo content is invalid');
    }
  } catch (err) {
    fastBuildLogger.warn('\u001b[33m' + 'ArkTS: Failed to parse .tsbuildinfo file. Error message: ' + err.message.toString());
    return;
  }
  const buildInfoDirectory: string = path.dirname(buildInfoPath);
  /**
   * For the windos and mac platform, the file path in tsbuildinfo is in lowercase, while buildInfoDirectory is the original path (including uppercase).
   * Therefore, the path needs to be converted to lowercase, and then perform path comparison.
   */
  const isMacOrWin = isWindows() || isMac();
  const fileNames: string[] = buildInfoProgram.fileNames;
  const fileInfos: (FileInfoType | string)[] = buildInfoProgram.fileInfos;
  fileInfos.forEach((fileInfo, index) => {
    const version: string = typeof fileInfo === 'string' ? fileInfo : fileInfo.version;
    const absPath: string = path.resolve(buildInfoDirectory, fileNames[index]);
    filesBuildInfo.set(isMacOrWin ? tryToLowerCasePath(absPath) : absPath, version);
  });
}

interface extendInfo {
  start: number,
  end: number,
  compName: string
}

function createHash(str: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(str);
  return hash.digest('hex');
}

function getObfuscationRuleHash(projectConfig: Object): string | undefined {
  const obfuscationOptions: Object = projectConfig?.obfuscationOptions;
  if (!obfuscationOptions?.selfConfig?.ruleOptions?.enable) {
    return undefined;
  }
 
  const rulePaths: string[] = [];
  const addRulePaths = (rules: string | string[] | undefined): void => {
    if (!rules) {
      return;
    }
    if (Array.isArray(rules)) {
      rulePaths.push(...rules);
      return;
    }
    rulePaths.push(rules);
  };
  const addConfigRulePaths = (config: Object): void => {
    if (!config) {
      return;
    }
    addRulePaths(config.ruleOptions?.rules);
    addRulePaths(config.ruleOptions?.files);
    addRulePaths(config.consumerRules);
    addRulePaths(config.consumerFiles);
  };
 
  addConfigRulePaths(obfuscationOptions.selfConfig);
  const dependencies = obfuscationOptions.dependencies;
  if (dependencies) {
    addRulePaths(dependencies.hars);
    addRulePaths(dependencies.hsps);
    (dependencies.libraries || []).forEach(addConfigRulePaths);
    (dependencies.hspLibraries || []).forEach(addConfigRulePaths);
  }
 
  const hashInput: string[] = [String(obfuscationOptions.selfConfig.ruleOptions.enable)];
  rulePaths.forEach((rulePath: string) => {
    hashInput.push(rulePath);
    try {
      hashInput.push(fs.readFileSync(rulePath, 'utf-8'));
    } catch (error) {
      hashInput.push('missing');
    }
  });
  return createHash(JSON.stringify(hashInput));
}

export function getFileContentWithHash(fileName: string): string {
  let fileContent: string | undefined = fileCache.get(fileName);
  if (fileContent === undefined) {      
    fileContent = fs.readFileSync(fileName).toString();
    fileCache.set(fileName, fileContent);
    // Provide the hash value for hvigor's remote cache, and let them handle the cleanup.
    setHashValueByFilePath?.(fileName, createHash(fileContent));
  }
  return fileContent;
}

export const fileHashScriptVersion: (fileName: string) => string = (fileName: string) => {
  if (!fs.existsSync(fileName)) {
    return '0';
  }

  let fileContent: string = getFileContentWithHash(fileName);
  let cacheInfo: CacheFileName = cache[path.resolve(fileName)];

  // Error code corresponding to message `Cannot find module xx or its corresponding type declarations`
  const errorCodeRequireRecheck: number = 2307;

  if (cacheInfo && cacheInfo.error === true && cacheInfo.errorCodes && cacheInfo.errorCodes.includes(errorCodeRequireRecheck)) {
    // If this file had errors that require recheck in the last compilation,
    // mark the file as modified by modifying its hash value, thereby triggering tsc to recheck.
    fileContent += Date.now().toString();
    return createHash(fileContent);
  }
  return getHashByFilePath?.(fileName) ?? createHash(fileContent);
};

// Reuse the last language service when dependency in oh-package.json5 changes to enhance performance in incremental building.
// Setting this to false will create a new language service on dependency changes, like a full rebuild.
const reuseLanguageServiceForDepChange: boolean = true;
// When dependency changes and reusing the last language service, enable this flag to recheck code dependent on those dependencies.
export let needReCheckForChangedDepUsers: boolean = false;
let setHashValueByFilePath: Function | undefined = undefined;
let getHashByFilePath: Function | undefined = undefined;

export function createLanguageService(rootFileNames: string[], resolveModulePaths: string[],
  parentEvent?: CompileEvent, rollupShareObject?: Object): ts.LanguageService {
  setHashValueByFilePath = rollupShareObject?.setHashValueByFilePath;
  getHashByFilePath = rollupShareObject?.getHashByFilePath;
  setCompilerOptions(resolveModulePaths);
  const servicesHost: ts.LanguageServiceHost = {
    getScriptFileNames: () => [...rootFileNames, ...readDeaclareFiles()],
    getScriptVersion: fileHashScriptVersion,
    getScriptSnapshot: function(fileName) {
      if (!fs.existsSync(fileName)) {
        return undefined;
      }
      let fileContent: string = getFileContentWithHash(fileName);
      if (/(?<!\.d)\.(ets|ts)$/.test(fileName)) {
        ts.PerformanceDotting?.startAdvanced('scriptSnapshot');
        appComponentCollection.set(path.join(fileName), new Set());
        let content: string = processContent(fileContent, fileName);
        const extendFunctionInfo: extendInfo[] = [];
        content = instanceInsteadThis(content, fileName, extendFunctionInfo, this.uiProps);
        ts.PerformanceDotting?.stopAdvanced('scriptSnapshot');
        return ts.ScriptSnapshot.fromString(content);
      }
      return ts.ScriptSnapshot.fromString(fileContent);
    },
    getCurrentDirectory: () => process.cwd(),
    getCompilationSettings: () => tscCompilerOptions,
    getDefaultLibFileName: options => ts.getDefaultLibFilePath(options),
    fileExists: ts.sys.fileExists,
    readFile: readMapped,
    readDirectory: ts.sys.readDirectory,
    resolveModuleNames: resolveModuleNames,
    resolveTypeReferenceDirectives: resolveTypeReferenceDirectives,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
    getJsDocNodeCheckedConfig: (fileCheckedInfo: ts.FileCheckModuleInfo, sourceFileName: string) => {
      return getJsDocNodeCheckConfig(fileCheckedInfo.currentFileName, sourceFileName);
    },
    getFileCheckedModuleInfo: (containFilePath: string) => {
      return {
        fileNeedCheck: true,
        checkPayload: undefined,
        currentFileName: containFilePath
      };
    },
    getJsDocNodeConditionCheckedResult: (jsDocFileCheckedInfo: ts.FileCheckModuleInfo, jsDocInfos: ts.JsDocTagInfo[], jsDocs?: ts.JSDoc[]) => {
      return getJsDocNodeConditionCheckResult(jsDocFileCheckedInfo, jsDocInfos, jsDocs);
    },
    isSourceRetentionDeclarationValid: (annoDecl: ts.AnnotationDeclaration) => {
      return isSourceRetentionDeclarationValid(annoDecl);
    },
    isSourceRetentionAnnotationContentValid: (annotation: ts.Annotation) => {
      return isSourceRetentionAnnotationContentValid(annotation);
    },
    isApiAvailableVersionSpecifications: (apiAvailable: ts.CallExpression, typeOfNodeFunc: Function) => {
      return isApiAvailableVersionSpecifications(apiAvailable, typeOfNodeFunc);
    },
    uiProps: new Set(),
    clearProps: function() {
      dollarCollection.clear();
      extendCollection.clear();
      newExtendCollection.clear();
      this.uiProps = new Set();
    },
    // TSC will re-do resolution if this callback return true.
    hasInvalidatedResolutions: (filePath: string): boolean => {
      return reuseLanguageServiceForDepChange && needReCheckForChangedDepUsers;
    },
    useDeclarationFileSignature: rollupShareObject?.projectConfig?.useDeclarationFileSignature,
    clearFileCache: function() {
      fileCache.clear();
    },
    isStaticSourceFile: (fileName: string): boolean => {
      const languageVersion = FileManager.getInstance().getLanguageVersionByFilePath(fileName);
      return languageVersion?.languageVersion === ARKTS_1_2;
    },
    // true: SourceCode; false: ExternalCode, External Code is oh_modules/sdk-api/sdk-components
    isSourceOrExternalCode: rollupShareObject?.projectConfig?.isSourceOrExternalCode,
  };
  ts.PerformanceDotting?.setPerformanceSwitch(projectConfig?.perf);

  // The read-side rotation view applies only to non-watch daemon incremental builds: the watch branch returns here
  // before getOrCreateLanguageService, so detectRotation/applyRotationAfterDetection do not run and rotationMap stays empty.
  if (process.env.watchMode === 'true') {
    const recordInfo = MemoryMonitor.recordStage(MemoryDefine.ETS_CHECKER_CREATE_LANGUAGE_SERVICE);
    const tsLanguageService = ts.createLanguageService(servicesHost, ts.createDocumentRegistry());
    MemoryMonitor.stopRecordStage(recordInfo);
    return tsLanguageService;
  }
  const recordInfo = MemoryMonitor.recordStage(MemoryDefine.ETS_CHECKER_CREATE_LANGUAGE_SERVICE);
  const tsLanguageService = getOrCreateLanguageService(servicesHost, rootFileNames, parentEvent, rollupShareObject);
  MemoryMonitor.stopRecordStage(recordInfo);
  return tsLanguageService;
}

export let targetESVersionChanged: boolean = false;
export let obfuscationConfigChanged: boolean = false;

function getOrCreateLanguageService(servicesHost: ts.LanguageServiceHost, rootFileNames: string[],
  parentEvent: CompileEvent, rollupShareObject?: any): ts.LanguageService {
  let cacheKey: string = 'service';
  let cache: LanguageServiceCache | undefined = getRollupCache(rollupShareObject, projectConfig, cacheKey);

  detectRotation(parentEvent);
  applyRotationAfterDetection();

  let service: ts.LanguageService | undefined = cache?.service;
  const currentObfuscationRuleHash: string | undefined = getObfuscationRuleHash(rollupShareObject?.projectConfig);
  const obfuscationRuleHashDiffers: boolean = cache?.obfuscationRuleHash !== currentObfuscationRuleHash;
  obfuscationConfigChanged = obfuscationConfigChanged || obfuscationRuleHashDiffers;
  const currentHash: string | undefined = rollupShareObject?.projectConfig?.pkgJsonFileHash;
  const currentTargetESVersion: ts.ScriptTarget = compilerOptions.target;
  const currentTypes: string[] | undefined = compilerOptions.types;
  const currentMaxFlowDepth: number | undefined = compilerOptions.maxFlowDepth;
  const currentAutoLazyImport: boolean = rollupShareObject?.projectConfig?.autoLazyImport;
  const currentAutoLazyFilterInclude: string[] | undefined = Array.isArray(rollupShareObject?.projectConfig?.autoLazyFilter?.include) ?
    rollupShareObject.projectConfig.autoLazyFilter.include : undefined;
  const currentAutoLazyFilterExclude: string[] | undefined = Array.isArray(rollupShareObject?.projectConfig?.autoLazyFilter?.exclude) ?
    rollupShareObject.projectConfig.autoLazyFilter.exclude : undefined;
  const currentUseDeclarationFileSignature: boolean | undefined = rollupShareObject?.projectConfig?.useDeclarationFileSignature;
  const currentStrictCheckerOnly: boolean | undefined = rollupShareObject?.projectConfig?.strictCheckerOnly;
  const currentEnableAccurateNullChecks: boolean = isAccurateNullChecksEnabled();
  const currentTsImportSoCheck: boolean | undefined = rollupShareObject?.projectConfig?.tsImportSoCheck;
  const lastHash: string | undefined = cache?.pkgJsonFileHash;
  const lastTargetESVersion: ts.ScriptTarget | undefined = cache?.targetESVersion;
  const lastTypes: string[] | undefined = cache?.types;
  const lastMaxFlowDepth: number | undefined = cache?.maxFlowDepth;
  const lastUseDeclarationFileSignature: boolean | undefined = cache?.useDeclarationFileSignature;
  const lastStrictCheckerOnly: boolean | undefined = cache?.strictCheckerOnly;
  const lastEnableAccurateNullChecks: boolean | undefined = cache?.enableAccurateNullChecks;
  const lastTsImportSoCheck: boolean | undefined = cache?.tsImportSoCheck;
  const hashDiffers: boolean | undefined = currentHash && lastHash && currentHash !== lastHash;
  // A detected rotation is handled by the read-side mapping plus tsc's own program rebuild; do not rebuild the
  // service for the dependency change (that would discard the document registry and re-parse every file).
  const shouldRebuildForDepDiffers: boolean | undefined = rotationMap.size > 0 ? false :
    (reuseLanguageServiceForDepChange ? (hashDiffers && !rollupShareObject?.depInfo?.enableIncre) : hashDiffers);
  const targetESVersionDiffers: boolean | undefined = lastTargetESVersion && currentTargetESVersion && lastTargetESVersion !== currentTargetESVersion;
  const typesDiff: boolean | undefined = lastTypes && currentTypes && !areEqualArrays(lastTypes, currentTypes);
  const maxFlowDepthDiffers: boolean | undefined = lastMaxFlowDepth && currentMaxFlowDepth && lastMaxFlowDepth !== currentMaxFlowDepth;
  const useTsHarDiff: boolean = projectConfig.compileHar && !projectConfig.byteCodeHar && checkValueDiff(cache?.useTsHar, projectConfig.useTsHar);
  const tsImportSendableDiff: boolean = checkValueDiff(cache?.preTsImportSendable, tsImportSendable);
  const skipOhModulesLintDiff: boolean = checkValueDiff(cache?.preSkipOhModulesLint, skipOhModulesLint);
  const enableStrictCheckOHModuleDiff: boolean = checkValueDiff(cache?.preEnableStrictCheckOHModule, enableStrictCheckOHModule);
  const disableStrictCheckPathsDiff: boolean = !areEqualArrays(cache?.preDisableStrictCheckPaths, disableStrictCheckPaths);
  const disableSendableCheckRulesDiff: boolean = checkRulesDiff(cache?.preDisableSendableCheckRules, disableSendableCheckRules);
  const mixCompileDiff: boolean = checkValueDiff(cache?.preMixCompile, mixCompile);
  const autoLazyImportDiff: boolean = checkValueDiff(cache?.autoLazyImport, currentAutoLazyImport);
  const autoLazyFilterIncludeDiff: boolean = !areEqualArrays(cache?.autoLazyFilterInclude, currentAutoLazyFilterInclude);
  const autoLazyFilterExcludeDiff: boolean = !areEqualArrays(cache?.autoLazyFilterExclude, currentAutoLazyFilterExclude);
  const autoLazyFilterDiff: boolean = autoLazyFilterIncludeDiff || autoLazyFilterExcludeDiff;
  const useDeclarationFileSignatureDiff: boolean = checkValueDiff(lastUseDeclarationFileSignature, currentUseDeclarationFileSignature);
  const strictCheckerOnlyDiff: boolean = checkValueDiff(lastStrictCheckerOnly, currentStrictCheckerOnly);
  const enableAccurateNullChecksDiff: boolean = checkValueDiff(lastEnableAccurateNullChecks, currentEnableAccurateNullChecks);
  const tsImportSoCheckDiff: boolean = checkValueDiff(lastTsImportSoCheck, currentTsImportSoCheck);
  const currentSkipArkTSLinter: boolean = skipArkTSLinter && projectConfig.buildMode.toLowerCase() === DEBUG;
  const skipArkTSLinterDiff: boolean = checkValueDiff(cache?.preSkipArkTSLinter, currentSkipArkTSLinter);
  const onlyDeleteBuildInfoCache: boolean | undefined = tsImportSendableDiff || maxFlowDepthDiffers || skipOhModulesLintDiff ||
    enableStrictCheckOHModuleDiff || disableStrictCheckPathsDiff || disableSendableCheckRulesDiff ||
    mixCompileDiff || typesDiff || autoLazyImportDiff || autoLazyFilterDiff ||
    useDeclarationFileSignatureDiff || strictCheckerOnlyDiff || enableAccurateNullChecksDiff || tsImportSoCheckDiff ||
    skipArkTSLinterDiff;
  const shouldInvalidCache: boolean | undefined = targetESVersionDiffers || useTsHarDiff;
  const shouldRebuild: boolean | undefined = shouldRebuildForDepDiffers || shouldInvalidCache || onlyDeleteBuildInfoCache ||
    obfuscationRuleHashDiffers;
  if (reuseLanguageServiceForDepChange && hashDiffers && rollupShareObject?.depInfo?.enableIncre) {
    needReCheckForChangedDepUsers = true;
  }

  if (!service || shouldRebuild) {
    const diffFlags: [string, boolean | undefined][] = [
      ['hashDiffers', hashDiffers],
      ['targetESVersionDiffers', targetESVersionDiffers],
      ['useTsHarDiff', useTsHarDiff],
      ['tsImportSendableDiff', tsImportSendableDiff],
      ['maxFlowDepthDiffers', maxFlowDepthDiffers],
      ['skipOhModulesLintDiff', skipOhModulesLintDiff],
      ['enableStrictCheckOHModuleDiff', enableStrictCheckOHModuleDiff],
      ['disableStrictCheckPathsDiff', disableStrictCheckPathsDiff],
      ['disableSendableCheckRulesDiff', disableSendableCheckRulesDiff],
      ['mixCompileDiff', mixCompileDiff],
      ['typesDiff', typesDiff],
      ['autoLazyImportDiff', autoLazyImportDiff],
      ['autoLazyFilterDiff', autoLazyFilterDiff],
      ['useDeclarationFileSignatureDiff', useDeclarationFileSignatureDiff],
      ['strictCheckerOnlyDiff', strictCheckerOnlyDiff],
      ['enableAccurateNullChecksDiff', enableAccurateNullChecksDiff],
      ['tsImportSoCheckDiff', tsImportSoCheckDiff],
      ['skipArkTSLinterDiff', skipArkTSLinterDiff]
    ];
    const diffsSummary: string = diffFlags.filter(([, diff]) => !!diff).map(([name]) => name).join(', ');
    const eventShouldRebuild = createAndStartEvent(parentEvent,
      '!service: ' + !service + ', service: ' + service + '; shouldRebuild: ' + shouldRebuild +
      '; shouldRebuildForDepDiffers: ' + shouldRebuildForDepDiffers +
      '; shouldInvalidCache: ' + shouldInvalidCache +
      '; onlyDeleteBuildInfoCache: ' + onlyDeleteBuildInfoCache +
      '; diffs: [' + diffsSummary + ']'
    );
    rebuildProgram(shouldInvalidCache, onlyDeleteBuildInfoCache, obfuscationRuleHashDiffers);
    service = ts.createLanguageService(servicesHost, shareDocumentRegistryCache ?
      getOrCreateDocumentRegistryCache(rollupShareObject) : ts.createDocumentRegistry());
    stopEvent(eventShouldRebuild);
  } else {
    // Found language service from cache, update root files
    const updateRootFileNames = [...rootFileNames, ...readDeaclareFiles()];
    const eventUpdateRootFileNames = createAndStartEvent(parentEvent, 'eventUpdateRootFileNumber: ' + updateRootFileNames.length);
    service.updateRootFiles(updateRootFileNames);
    stopEvent(eventUpdateRootFileNames);
  }

  const newCache: LanguageServiceCache = {
    service: service,
    pkgJsonFileHash: currentHash,
    targetESVersion: currentTargetESVersion,
    types: currentTypes,
    maxFlowDepth: currentMaxFlowDepth,
    useTsHar: projectConfig.useTsHar,
    preTsImportSendable: tsImportSendable,
    preSkipOhModulesLint: skipOhModulesLint,
    preEnableStrictCheckOHModule: enableStrictCheckOHModule,
    preDisableStrictCheckPaths: disableStrictCheckPaths ? [...disableStrictCheckPaths] : undefined,
    preDisableSendableCheckRules: disableSendableCheckRules,
    preMixCompile: mixCompile,
    useDeclarationFileSignature: currentUseDeclarationFileSignature,
    strictCheckerOnly: currentStrictCheckerOnly,
    enableAccurateNullChecks: currentEnableAccurateNullChecks,
    tsImportSoCheck: currentTsImportSoCheck,
    preSkipArkTSLinter: currentSkipArkTSLinter,
    obfuscationRuleHash: currentObfuscationRuleHash,
    autoLazyImport: currentAutoLazyImport,
    autoLazyFilterInclude: currentAutoLazyFilterInclude ? [...currentAutoLazyFilterInclude] : undefined,
    autoLazyFilterExclude: currentAutoLazyFilterExclude ? [...currentAutoLazyFilterExclude] : undefined
  };
  setRollupCache(rollupShareObject, projectConfig, cacheKey, newCache);
  return service;
}

// Share the document registry between multiple LanguageService instances in one worker.
// Setting this to false will create a new document registry when LanguageService is created.
const shareDocumentRegistryCache: boolean = true;

/**
 * Boost languageService's sourcefiles creation procedure & lower memory consumption by caching DocumentRegistry
 * into Rollup CommonCache(which will make every single file has only one sourcefile being created during building) to
 * share common sourcefiles with multi-modules compiling tasks on the same worker process.
 * Once compiling gets done, hvigor will clear the Rollup CommonCache so that tsc's original sourcefile updation process
 * will refresh the changed files sourcefiles to prevent the new program getting the old un-refreshed sourcefiles in
 * inc-compilation.
 */
function getOrCreateDocumentRegistryCache(rollupShareObject?: any): ts.DocumentRegistry {
  const commonCacheKey: string = 'documentRegistry';
  let documentRegistryCache: object | undefined = getRollupCommonCache(rollupShareObject, commonCacheKey);
  if (documentRegistryCache) {
    return <ts.DocumentRegistry>documentRegistryCache;
  } else {
    documentRegistryCache = ts.createDocumentRegistry();
    setRollupCommonCache(rollupShareObject, commonCacheKey, documentRegistryCache);
    return <ts.DocumentRegistry>documentRegistryCache;
  }
}

/**
 * compare cache value and current value, check if they are different
 * @param cacheValue cache value
 * @param currentValue current value
 * @returns true if they are different, false otherwise
 */
function checkValueDiff(cacheValue: boolean | undefined, currentValue: boolean): boolean {
  return !(cacheValue === undefined && !currentValue) && cacheValue !== currentValue;
}

export function areEqualArrays(lastArray: string[] | undefined, currentArray: string[] | undefined): boolean {
  if (!lastArray || !currentArray) {
    return lastArray === currentArray;
  }

  const currentSet: Set<string> = new Set(currentArray!);
  const lastSet: Set<string> = new Set(lastArray!);

  if (lastSet.size !== currentSet.size) {
    return false;
  }

  for (const item of lastSet) {
    if (!currentSet.has(item)) {
      return false;
    }
  }
  return true;
}

function normalizeDisableStrictCheckPaths(disableStrictCheckPathsToHandle: unknown): string[] | undefined {
  if (!Array.isArray(disableStrictCheckPathsToHandle)) {
    return undefined;
  }

  const normalizedDisableStrictCheckPaths: string[] = [];
  for (const disableStrictCheckPath of disableStrictCheckPathsToHandle) {
    if (typeof disableStrictCheckPath !== 'string' || !disableStrictCheckPath) {
      continue;
    }
    if (!normalizedDisableStrictCheckPaths.includes(disableStrictCheckPath)) {
      normalizedDisableStrictCheckPaths.push(disableStrictCheckPath);
    }
  }
  return normalizedDisableStrictCheckPaths;
}

/**
 * compare cache value and current value, check if they are different
 * @param lastRules cache rules
 * @param currentRules current rules
 * @returns true if they are different, false otherwise
 */
function checkRulesDiff(lastRules: string[] | undefined, currentRules: string[] | undefined): boolean {
  const hasSendableClassDecoratorCacheRule: boolean = hasSendableClassDecoratorRule(lastRules);
  const hasSendableClassDecoratorCurrentRule: boolean = hasSendableClassDecoratorRule(currentRules);
  return checkValueDiff(hasSendableClassDecoratorCacheRule, hasSendableClassDecoratorCurrentRule);
}

/**
 * check if sendableCheckRules contains SENDABLE_CLASS_DECORATOR_RULE
 * @param sendableCheckRules sendable check rules
 * @returns true if sendableCheckRules contains SENDABLE_CLASS_DECORATOR_RULE, false otherwise
 */
function hasSendableClassDecoratorRule(sendableCheckRules: string[] | undefined): boolean {
  if (!sendableCheckRules) {
    return false;
  }
  return sendableCheckRules?.includes(SENDABLE_CLASS_DECORATOR_RULE);
}

function rebuildProgram(shouldInvalidCache: boolean | undefined, onlyDeleteBuildInfoCache: boolean | undefined,
  obfuscationRuleHashDiffers: boolean = false): void {
  if (shouldInvalidCache || obfuscationRuleHashDiffers) {
    // If the targetESVersion, useTsHar, or obfuscation rules changed, delete build info cache files
    deleteBuildInfoCache(compilerOptions.tsBuildInfoFile);
    if (shouldInvalidCache) {
      targetESVersionChanged = true;
    }
  } else if (onlyDeleteBuildInfoCache) {
    // When tsImportSendable or types or maxFlowDepth or skipOhModuleslint or enableStrictCheckOHModule
    //  or disableStrictCheckPaths or disableSendableCheckRules or mixCompile is changed, delete cahce files
    deleteBuildInfoCache(compilerOptions.tsBuildInfoFile);
  }
}

function deleteBuildInfoCache(tsBuildInfoFilePath: string): void {
  // The file name of tsBuildInfoLinterFile is '.tsbuildinfo.linter', so we need to add '.linter' after tsBuildInfoFilePath
  const tsBuildInfoLinterFilePath: string = tsBuildInfoFilePath + '.linter';
  deleteFile(tsBuildInfoFilePath);
  deleteFile(tsBuildInfoLinterFilePath);
}

function deleteFile(filePath: string): void {
  if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
  }
}

// === OHPM version rotation read-side view (core) ===
// A package root is the directory `<store>/.ohpm/<entry>/oh_modules/<pkg>` (or node_modules). The version string of
// the store entry changes on a dependency update; when the installer removes the old entry the previous root vanishes.
const PACKAGE_ROOT_RE = /^(.*\/(?:oh_modules|node_modules)\/\.ohpm\/[^/]+\/(?:oh_modules|node_modules)\/(?:@[^/]+\/)?[^/]+)(?=\/)/;
const STORE_ROOT_RE = /^(.*\/\.ohpm)\/([^/]+)(\/(?:oh_modules|node_modules)\/.*)$/;
const BUILD_INFO_FILE_RE = /\.tsbuildinfo(_widget)?(\.linter)?$/;

export function storeEntryOf(root: string): string | undefined {
  const m = /\/\.ohpm\/([^/]+)\//.exec(root);
  return m ? m[1] : undefined;
}

// Restore the actual on-disk case of a path whose package portion was lowercased by tsc serialization. Only invoked
// when the path is not found as-is, so the common all-lowercase case costs a single existsSync.
export function restoreActualCase(targetPath: string): string | undefined {
  if (fs.existsSync(targetPath)) {
    return targetPath;
  }
  const parts = targetPath.split('/');
  let cur = parts[0] === '' ? '/' : parts[0];
  for (let i = 1; i < parts.length; i++) {
    const seg = parts[i];
    if (seg === '' || seg === '.') {
      continue;
    }
    const candidate = cur === '/' ? '/' + seg : cur + '/' + seg;
    if (fs.existsSync(candidate)) {
      cur = candidate;
      continue;
    }
    let match: string | undefined;
    try {
      match = fs.readdirSync(cur).find((name: string) => name.toLowerCase() === seg.toLowerCase());
    } catch (err) {
      return undefined;
    }
    if (!match) {
      return undefined;
    }
    cur = cur === '/' ? '/' + match : cur + '/' + match;
  }
  return cur;
}

// Collect the package roots referenced by the previous build from the on-disk buildinfo (read raw, not mapped).
export function collectPreviousPackageRoots(): Set<string> {
  const roots = new Set<string>();
  const buildInfoPath = compilerOptions.tsBuildInfoFile;
  if (!buildInfoPath || !fs.existsSync(buildInfoPath)) {
    return roots;
  }
  const stat = fs.statSync(buildInfoPath);
  const memoKey = `${buildInfoPath}:${stat.mtimeMs}:${stat.size}`;
  if (previousRootsMemo && previousRootsMemo.key === memoKey) {
    return previousRootsMemo.roots;
  }
  let fileNames: string[];
  try {
    const content = JSON.parse(fs.readFileSync(buildInfoPath, 'utf-8'));
    fileNames = content && content.program && content.program.fileNames;
  } catch (err) {
    return roots;
  }
  if (!fileNames) {
    return roots;
  }
  const buildInfoDirectory = path.dirname(buildInfoPath);
  for (const name of fileNames) {
    // Only files below a store entry can yield a package root; skip path.resolve and the regex for everything else.
    if (!name.includes('/.ohpm/')) {
      continue;
    }
    const abs = toUnixPath(path.resolve(buildInfoDirectory, name));
    const m = PACKAGE_ROOT_RE.exec(abs);
    if (m) {
      roots.add(m[1]);
    }
  }
  previousRootsMemo = { key: memoKey, roots };
  return roots;
}

export function readPackageName(packageRoot: string): string | undefined {
  for (const manifest of ['oh-package.json5', 'package.json']) {
    const file = path.join(packageRoot, manifest);
    if (fs.existsSync(file)) {
      try {
        return JSON5.parse(fs.readFileSync(file, 'utf-8')).name;
      } catch (err) {
        return undefined;
      }
    }
  }
  return undefined;
}

// Scan the store for exactly one current entry of the same package identity whose root exists on disk.
export function findUniqueCurrentRoot(storeDir: string, oldEntry: string, tail: string, identity: string): string | undefined {
  let entries: string[];
  try {
    entries = fs.readdirSync(storeDir);
  } catch (err) {
    return undefined;
  }
  let candidate: string | undefined;
  let candidateCount = 0;
  for (const entry of entries) {
    if (entry.toLowerCase() === oldEntry.toLowerCase() || !entry.toLowerCase().startsWith(identity.toLowerCase() + '@')) {
      continue;
    }
    const newRoot = restoreActualCase(toUnixPath(path.join(storeDir, entry, tail)));
    if (newRoot && fs.existsSync(newRoot)) {
      candidateCount++;
      if (candidateCount > 1) {
        return undefined; // already ambiguous: no unique replacement, stop scanning early
      }
      candidate = newRoot;
    }
  }
  return candidateCount === 1 ? candidate : undefined;
}

// Emit a report-visible marker event for a rotation decision (no duration; the message is the payload).
function rotationMarker(parentEvent: CompileEvent | undefined, message: string): void {
  stopEvent(createAndStartEvent(parentEvent, message));
}

// Detect vanished previous roots and pair each with a unique current root of the same package identity.
// Pair one vanished previous root with a unique current root of the same package identity, emitting the decision.
function pairPreviousRoot(previousRoot: string, parentEvent?: CompileEvent): string | undefined {
  const parsed = STORE_ROOT_RE.exec(previousRoot);
  if (!parsed) {
    return undefined;
  }
  // STORE_ROOT_RE groups: [1] store dir (…/.ohpm), [2] store entry (<identity>@<version>), [3] package tail.
  const oldEntry = parsed[2];
  rotationMarker(parentEvent, `ohpm rotation: ${oldEntry} vanished on disk`);
  const separator = oldEntry.lastIndexOf('@');
  if (separator <= 0) {
    return undefined;
  }
  const identity = oldEntry.slice(0, separator);
  const storeDir = restoreActualCase(parsed[1]);
  if (!storeDir || !fs.existsSync(storeDir)) {
    rotationMarker(parentEvent, `ohpm rotation skip: ${oldEntry} store dir absent`);
    return undefined;
  }
  const candidate = findUniqueCurrentRoot(storeDir, oldEntry, parsed[3], identity);
  if (!candidate) {
    rotationMarker(parentEvent, `ohpm rotation skip: ${oldEntry} no unique candidate`);
    return undefined; // ambiguous or absent: fall back to current behavior
  }
  const newName = readPackageName(candidate);
  if (typeof newName !== 'string' || newName.toLowerCase() !== identity.replace(/\+/g, '/').toLowerCase()) {
    rotationMarker(parentEvent, `ohpm rotation skip: ${oldEntry} candidate name mismatch`);
    return undefined; // paired to a different package
  }
  return candidate;
}

export function detectRotation(parentEvent?: CompileEvent): void {
  rotationMap.clear();
  rotationVanishedRoots = 0;
  const previousRoots = collectPreviousPackageRoots();
  // Report-visible event wrapping the detection so its cost and previous-root count show up in the build report.
  const rotationEvent = createAndStartEvent(parentEvent, `ohpm rotation check: ${previousRoots.size} previous root(s)`);
  ts.PerformanceDotting?.startAdvanced('ohpmRotationDetection');
  let stillPresent = 0;
  for (const previousRoot of previousRoots) {
    const actualPrevious = restoreActualCase(previousRoot);
    if (actualPrevious && fs.existsSync(actualPrevious)) {
      stillPresent++; // still on disk: no rotation signal (also covers the uppercase-name still-present case)
      continue;
    }
    rotationVanishedRoots++;
    const candidate = pairPreviousRoot(previousRoot, parentEvent);
    if (candidate) {
      rotationMap.set(previousRoot, candidate);
      rotationMarker(parentEvent, `ohpm rotation map: ${storeEntryOf(previousRoot)} -> ${storeEntryOf(candidate)}`);
    }
  }
  ts.PerformanceDotting?.stopAdvanced('ohpmRotationDetection');
  // Reject mappings whose final buildinfo paths collide (including many-to-one collapse onto one current root).
  if (rotationMap.size > 0) {
    rejectConflictingRotations(compilerOptions.tsBuildInfoFile, parentEvent);
  }
  stopEvent(rotationEvent);
  if (stillPresent > 0) {
    rotationMarker(parentEvent, `ohpm rotation: ${stillPresent} root(s) still on disk (no rotation)`);
  }
  if (previousRoots.size > 0) {
    rotationMarker(parentEvent, `ohpm rotation: ${rotationMap.size} root(s) mapped`);
  }
}

interface CachedRotationDiagnostic {
  file?: string;
  relatedInformation?: CachedRotationDiagnostic[];
}

type CachedRotationDiagnostics = (number | [number, CachedRotationDiagnostic[]])[];

interface RotationBuildInfo {
  program?: {
    fileNames?: string[];
    semanticDiagnosticsPerFile?: CachedRotationDiagnostics;
    arktsLinterDiagnosticsPerFile?: CachedRotationDiagnostics;
  };
}

function parseRotationBuildInfo(raw: string | undefined): RotationBuildInfo | undefined {
  if (raw === undefined) {
    return undefined;
  }
  try {
    return JSON.parse(raw) || undefined;
  } catch (err) {
    return undefined;
  }
}

function absoluteBuildInfoPackagePath(value: string, buildInfoDirectory: string): string | undefined {
  const unixPath = toUnixPath(value);
  return unixPath.includes('/.ohpm/') ? toUnixPath(path.resolve(buildInfoDirectory, unixPath)) : undefined;
}

// Prefer the nearest mapped ancestor, including an outer package carrying a nested .ohpm store.
// Walk directory boundaries instead of scanning every mapping for every cached file.
function findContainingRoot(filePath: string, roots: ReadonlyMap<string, string> | ReadonlySet<string>): string | undefined {
  for (let end = filePath.lastIndexOf('/'); end > 0; end = filePath.lastIndexOf('/', end - 1)) {
    const root = filePath.slice(0, end);
    if (roots.has(root)) {
      return root;
    }
  }
  return undefined;
}

// A destination can collide with an unchanged cached file, even with only one proposed mapping.
// Check both variants before applying any mapping or bypassing the dependency rebuild.
function rejectConflictingRotations(buildInfoPath: string, parentEvent: CompileEvent | undefined): void {
  const targetRoots = new Set(Array.from(rotationMap.values(), (root: string) => root.toLowerCase()));
  const rejected = new Set<string>();
  const directory = path.dirname(buildInfoPath);
  for (const file of [buildInfoPath, buildInfoPath + '.linter']) {
    const names = parseRotationBuildInfo(ts.sys.readFile(file))?.program?.fileNames;
    if (!Array.isArray(names)) {
      continue;
    }
    const finalPaths = new Map<string, string | undefined>();
    for (const name of names) {
      if (typeof name !== 'string') {
        continue;
      }
      const absolute = absoluteBuildInfoPackagePath(name, directory);
      if (!absolute) {
        continue;
      }
      const root = findContainingRoot(absolute, rotationMap);
      if (!root && !findContainingRoot(absolute.toLowerCase(), targetRoots)) {
        continue;
      }
      // Language-service buildinfo paths are canonicalized without case. Be conservative on a collision.
      const finalPath = (root ? rotationMap.get(root)! + absolute.slice(root.length) : absolute).toLowerCase();
      if (!finalPaths.has(finalPath)) {
        finalPaths.set(finalPath, root);
        continue;
      }
      const previous = finalPaths.get(finalPath);
      if (previous) {
        rejected.add(previous);
      }
      if (root) {
        rejected.add(root);
      }
    }
  }
  for (const root of rejected) {
    rotationMap.delete(root);
    rotationMarker(parentEvent, `ohpm rotation abandon: ${storeEntryOf(root)} buildinfo path collision`);
  }
}

// Remap descendants of a mapped root, preserving the store and the serialized path's relative or absolute form.
function mapBuildInfoPath(value: string, buildInfoDirectory: string): string {
  const absolute = absoluteBuildInfoPackagePath(value, buildInfoDirectory);
  const root = absolute && findContainingRoot(absolute, rotationMap);
  const target = root && rotationMap.get(root);
  if (!absolute || !root || !target) {
    return value;
  }
  const mapped = target + absolute.slice(root.length);
  if (path.isAbsolute(value)) {
    return mapped;
  }
  const relative = toUnixPath(path.relative(buildInfoDirectory, mapped));
  return /^(?:\.\.?\/|\/|[a-z]:\/)/i.test(relative) ? relative : `./${relative}`;
}

function mapCachedDiagnostics(cache: CachedRotationDiagnostics | undefined, directory: string): void {
  function mapDiagnostic(diagnostic: CachedRotationDiagnostic): void {
    if (typeof diagnostic?.file === 'string') {
      diagnostic.file = mapBuildInfoPath(diagnostic.file, directory);
    }
    if (Array.isArray(diagnostic?.relatedInformation)) {
      diagnostic.relatedInformation.forEach(mapDiagnostic);
    }
  }
  if (Array.isArray(cache)) {
    for (const entry of cache) {
      if (Array.isArray(entry) && Array.isArray(entry[1])) {
        entry[1].forEach(mapDiagnostic);
      }
    }
  }
}

// Translate structured paths in memory without editing on-disk buildinfo or changing diagnostics' message text.
export function readMapped(fileName: string): string | undefined {
  const raw = ts.sys.readFile(fileName);
  if (raw === undefined || rotationMap.size === 0 || !BUILD_INFO_FILE_RE.test(fileName)) {
    return raw;
  }
  const parsed = parseRotationBuildInfo(raw);
  const program = parsed?.program;
  if (!program) {
    return raw;
  }
  const directory = path.dirname(fileName);
  const fileNames = program.fileNames;
  if (Array.isArray(fileNames)) {
    for (let i = 0; i < fileNames.length; i++) {
      if (typeof fileNames[i] === 'string') {
        fileNames[i] = mapBuildInfoPath(fileNames[i], directory);
      }
    }
  }
  mapCachedDiagnostics(program.semanticDiagnosticsPerFile, directory);
  mapCachedDiagnostics(program.arktsLinterDiagnosticsPerFile, directory);
  return JSON.stringify(parsed);
}

// After the mapping is derived, bring the other path-keyed state in line with the current roots: re-read the HAR
// filesBuildInfo (its early read bypasses the readFile hook), drop stale file/existence caches, and prune reference
// chain entries under previous roots so they do not accumulate on disk.
export function applyRotationAfterDetection(): void {
  if (rotationMap.size === 0) {
    return;
  }
  fileCache.clear();
  fileExistsCache.clear();
  dirExistsCache.clear();
  // Rotation relocates package roots, so cached module resolutions pointing at the old roots are stale. The design
  // re-resolves all modules on a rotation build; drop the resolution caches so the importer resolves the new root.
  allResolvedModules.clear();
  resolvedModulesCache.clear();
  moduleResolutionCache?.clear();
  releaseModuleResolutionCaches();
  if (projectConfig.compileHar || projectConfig.compileShared) {
    filesBuildInfo.clear();
    readTsBuildInfoFileInCrementalMode(compilerOptions.tsBuildInfoFile, projectConfig);
  }
  const previousRoots = Array.from(rotationMap.keys()).map((root: string) => root.toLowerCase() + '/');
  // Rebuild the kept entries instead of deleting dynamic keys (static gate: no dynamic property deletion).
  const pruned: Cache = {};
  for (const key of Object.keys(cache)) {
    // Cache keys come from path.resolve (backslashes on Windows); normalize to '/' to match the unix-style roots.
    const lower = toUnixPath(key).toLowerCase();
    // Segment-bounded prefix: only prune files under the previous package root, not sibling packages whose
    // directory name shares the prefix (e.g. lib1 vs lib1-extra / lib10).
    if (!previousRoots.some((root: string) => lower.startsWith(root))) {
      pruned[key] = cache[key];
    }
  }
  cache = pruned;
}

interface CacheFileName {
  mtimeMs: number,
  children: string[],
  parent: string[],
  error: boolean,
  errorCodes?: number[]
}
interface NeedUpdateFlag {
  flag: boolean;
}
interface CheckerResult {
  count: number
}

interface WarnCheckerResult {
  count: number
}

interface WholeCache {
  runtimeOS: string,
  sdkInfo: string,
  fileList: Cache
}
type Cache = Record<string, CacheFileName>;
export let cache: Cache = {};
export const hotReloadSupportFiles: Set<string> = new Set();
export const shouldResolvedFiles: Set<string> = new Set();
export const appComponentCollection: Map<string, Set<string>> = new Map();
const allResolvedModules: Set<string> = new Set();
// all files of tsc and rollup for obfuscation scanning.
export const allSourceFilePaths: Set<string> = new Set();
// Used to collect file paths that have not been converted toUnixPath.
export const allModuleIds: Set<string> = new Set();
export let props: Set<string> = new Set();

export let fastBuildLogger = null;

export const checkerResult: CheckerResult = { count: 0 };
export const warnCheckerResult: WarnCheckerResult = { count: 0 };
export let languageService: ts.LanguageService = null;
let hasSelfHealed: boolean = false;
let tsImportSendable: boolean = false;
let skipOhModulesLint: boolean = false;
let enableStrictCheckOHModule: boolean = false;
let disableStrictCheckPaths: string[] | undefined;
let disableSendableCheckRules: string[] = [];
let mixCompile: boolean = false;
let skipArkTSLinter: boolean = false;
export let maxMemoryInServiceChecker: number = 0;
function initializeCheckerLanguageService(rootFileNames: string[], resolveModulePaths: string[],
  parentEvent?: CompileEvent, rollupShareObject?: Object): string {
  let cacheFile: string = null;
  if (projectConfig.xtsMode || process.env.watchMode === 'true') {
    if (projectConfig.hotReload) {
      rootFileNames.forEach(fileName => {
        hotReloadSupportFiles.add(fileName);
      });
    }
    const recordInfo = MemoryMonitor.recordStage(MemoryDefine.CREATE_LANGUAGE_SERVICE);
    languageService = createLanguageService(rootFileNames, resolveModulePaths, parentEvent);
    MemoryMonitor.stopRecordStage(recordInfo);
    props = languageService.getProps();
  } else {
    cacheFile = rollupShareObject?.projectConfig?.widgetCompile === 'true' ? path.resolve(projectConfig.cachePath, '../.ts_checker_cache_widget') :
      path.resolve(projectConfig.cachePath, '../.ts_checker_cache');
    const [isJsonObject, cacheJsonObject]: [boolean, WholeCache | undefined] = isJsonString(cacheFile);
    const wholeCache: WholeCache = isJsonObject ? cacheJsonObject : { 'runtimeOS': projectConfig.runtimeOS, 'sdkInfo': projectConfig.sdkInfo, 'fileList': {} };
    if (wholeCache.runtimeOS === projectConfig.runtimeOS && wholeCache.sdkInfo === projectConfig.sdkInfo) {
      cache = wholeCache.fileList;
    } else {
      cache = {};
    }
    const recordInfo = MemoryMonitor.recordStage(MemoryDefine.CREATE_LANGUAGE_SERVICE);
    languageService = createLanguageService(rootFileNames, resolveModulePaths, parentEvent, rollupShareObject);
    MemoryMonitor.stopRecordStage(recordInfo);
  }
  return cacheFile;
}

function buildCheckerProgram(rootFileNames: string[], rollupShareObject?: Object): void {
  const timePrinterInstance = ts.ArkTSLinterTimePrinter.getInstance();
  timePrinterInstance.setArkTSTimePrintSwitch(false);
  timePrinterInstance.appendTime(ts.TimePhase.START);
  const recordInfo = MemoryMonitor.recordStage(MemoryDefine.GET_BUILDER_PROGRAM);

  ts.PerformanceDotting?.startAdvanced('buildProgram');
  globalProgram.builderProgram = languageService.getBuilderProgram(/*withLinterProgram*/ true);
  globalProgram.program = globalProgram.builderProgram.getProgram();
  // After mapping, an equivalent rotation leaves the changed set empty, so the builder would skip writing buildinfo.
  // Force the pending flag so the existing emit calls converge the on-disk cache to the current roots. Also force when
  // roots vanished but no mapping survived admission, so a rejected rotation still converges and stops re-detecting.
  if (rotationMap.size > 0 || rotationVanishedRoots > 0) {
    (globalProgram.builderProgram.getState() as { buildInfoEmitPending?: boolean }).buildInfoEmitPending = true;
  }
  ts.PerformanceDotting?.stopAdvanced('buildProgram');
  traverseProgramSourceFiles(languageService.getProps());
  props = languageService.getProps();
  timePrinterInstance.appendTime(ts.TimePhase.GET_PROGRAM);
  MemoryMonitor.stopRecordStage(recordInfo);

  collectAllFiles(globalProgram.program, undefined, undefined, rollupShareObject);
  collectFileToIgnoreDiagnostics(rootFileNames);
}

export function serviceChecker(rootFileNames: string[], newLogger: Object = null, resolveModulePaths: string[] = null,
  parentEvent?: CompileEvent, rollupShareObject?: Object): void {
  hasSelfHealed = false;
  releaseModuleResolutionCaches();
  fastBuildLogger = newLogger;
  let cacheFile: string = null;
  tsImportSendable = rollupShareObject?.projectConfig.tsImportSendable;
  skipOhModulesLint = rollupShareObject?.projectConfig.skipOhModulesLint;
  enableStrictCheckOHModule = rollupShareObject?.projectConfig.enableStrictCheckOHModule;
  disableStrictCheckPaths = normalizeDisableStrictCheckPaths(rollupShareObject?.projectConfig?.strictMode?.disableStrictCheckPaths);
  disableSendableCheckRules = rollupShareObject?.projectConfig.disableSendableCheckRules || [];
  mixCompile = rollupShareObject?.projectConfig.mixCompile;
  skipArkTSLinter = rollupShareObject?.projectConfig.skipArkTSLinter;
  try {
    cacheFile = initializeCheckerLanguageService(rootFileNames, resolveModulePaths, parentEvent, rollupShareObject);
    buildCheckerProgram(rootFileNames, rollupShareObject);
    if (process.env.watchMode !== 'true') {
      ensureHealthyProgram(rootFileNames, resolveModulePaths, parentEvent, rollupShareObject);
    }
  } finally {
    releaseModuleResolutionCaches();
  }
  ts.PerformanceDotting?.startAdvanced('runArkTSLinterTime');
  const runArkTSLinterRecordInfo = MemoryMonitor.recordStage(MemoryDefine.RUN_ARK_TS_LINTER);
  const errorCodeLogger: Object | undefined = !!rollupShareObject?.getHvigorConsoleLogger ?
    rollupShareObject?.getHvigorConsoleLogger(LINTER_SUBSYSTEM_CODE) : undefined;
  runArkTSLinter(errorCodeLogger, parentEvent);
  MemoryMonitor.stopRecordStage(runArkTSLinterRecordInfo);
  ts.PerformanceDotting?.stopAdvanced('runArkTSLinterTime');

  if (process.env.watchMode !== 'true') {
    const processBuildHaprrecordInfo = MemoryMonitor.recordStage(MemoryDefine.PROCESS_BUILD_HAP);
    processBuildHap(cacheFile, rootFileNames, parentEvent, rollupShareObject);
    MemoryMonitor.stopRecordStage(processBuildHaprrecordInfo);
    // Convergence check: if the forced write did not land, drop this variant's buildinfo so the next build starts
    // cold and writes a fresh one, rather than re-detecting and re-mapping on every build. The forced emitBuildInfo
    // writes both the main buildinfo and the .linter variant (fork emitter emitBuildInfo), so check both converged.
    if (rotationMap.size > 0 || rotationVanishedRoots > 0) {
      const state = globalProgram.builderProgram.getState() as { buildInfoEmitPending?: boolean };
      const linterPath = compilerOptions.tsBuildInfoFile + '.linter';
      if (state.buildInfoEmitPending || !fs.existsSync(compilerOptions.tsBuildInfoFile) || !fs.existsSync(linterPath)) {
        deleteBuildInfoCache(compilerOptions.tsBuildInfoFile);
      }
    }
  }

  if (projectConfig?.projectArkOption?.bundle?.bundledDeclare) {
    if ((projectConfig.byteCodeHar || projectConfig.compileShared) && projectConfig.declaredFilesPath) {
      performDeclarationMerging(projectConfig.declaredFilesPath, true);
    } else if (projectConfig.cachePath && projectConfig.moduleName) {
      performDeclarationMerging(path.join(projectConfig.cachePath, projectConfig.moduleName), false);
    } else {
      logger.debug('Missing required paths, skip declaration merging');
    }
  }

  maxMemoryInServiceChecker = process.memoryUsage().heapUsed;
  // Release the typeChecker early and perform GC in the following scenarios:
  // In memory-priority mode or default mode, when the preview mode is disabled in a full compilation scenario, 
  // and it is not a preview, hot reload, or cold reload scenario. The typeChecker is not released early in performance-priority mode.
  let shouldReleaseTypeChecker: boolean = rollupShareObject?.projectConfig?.executionMode !== 'performance' && globalProgram.program &&
    process.env.watchMode !== 'true' && !projectConfig.isPreview && !projectConfig.hotReload && !projectConfig.coldReload;
  if (shouldReleaseTypeChecker) {
    globalProgram.program.releaseTypeChecker();
    const allowGC: boolean = global && global.gc && typeof global.gc === 'function';
    if (allowGC) {
      global.gc();
    }
  }
}

export function traverseProgramSourceFiles(props: Set<string>): void {
  globalProgram.program.getSourceFiles().forEach((sourceFile: ts.SourceFile) => {
    checkUISyntax(sourceFile, sourceFile.fileName, [], props);
    preprocessSourceFileForCheckerlessImport(globalProgram.program, sourceFile);
  });
}

function isJsonString(cacheFile: string): [boolean, WholeCache | undefined] {
  if (fs.existsSync(cacheFile)) {
    try {
      return [true, JSON.parse(fs.readFileSync(cacheFile).toString())];
    } catch (e) {
      return [false, undefined];
    }
  } else {
    return [false, undefined];
  }
}

// collect the compiled files of tsc and rollup for obfuscation scanning.
export function collectAllFiles(program?: ts.Program, rollupFileList?: IterableIterator<string>,
  rollupObject?: Object, rollupShareObject: Object = null): void {
  if (program) {
    collectTscFiles(program, rollupShareObject);
    return;
  }
  mergeRollUpFiles(rollupFileList, rollupObject);
}

export function collectTscFiles(program: ts.Program, rollupShareObject: Object = null): void {
  const programAllFiles: readonly ts.SourceFile[] = program.getSourceFiles();
  let projectRootPath: string = projectConfig.projectRootPath;
  if (!projectRootPath) {
    return;
  }
  projectRootPath = toUnixPath(projectRootPath);
  const isMacOrWin = isWindows() || isMac();
  const recordInfo = MemoryMonitor.recordStage(MemoryDefine.COLLECT_TSC_FILES_ALL_RESOLVED_MODULES);
  programAllFiles.forEach(sourceFile => {
    const fileName = toUnixPath(sourceFile.fileName);
    // @ts-ignore
    sourceFileDependencies.set(fileName, sourceFile.resolvedModules);
    if (!(fileName.startsWith(projectRootPath + '/') || isOtherProjectResolvedModulesFilePaths(rollupShareObject, fileName))) {
      return;
    }
    allSourceFilePaths.add(fileName);
    allModuleIds.add(sourceFile.fileName);
    // For the windos and mac platform, the file path in filesBuildInfo is in lowercase,
    // while fileName of sourceFile is the original path (including uppercase).
    if (filesBuildInfo.size > 0 &&
      Reflect.get(sourceFile, 'version') !== filesBuildInfo.get(isMacOrWin ? tryToLowerCasePath(fileName) : fileName)) {
      allResolvedModules.add(fileName);
    }
  });
  MemoryMonitor.stopRecordStage(recordInfo);
}

function isOtherProjectResolvedModulesFilePaths(rollupShareObject: Object, fileName: string): boolean {
  if (!!rollupShareObject && rollupShareObject.projectConfig && !!rollupShareObject.projectConfig.rootPathSet) {
    const rootPathSet: string[] | Set<string> = rollupShareObject.projectConfig.rootPathSet;
    if (Array.isArray(rootPathSet)) {
      for (let i = 0; i < rootPathSet.length; i++) {
        const pathNormalization: string = toUnixPath(rootPathSet[i]) + '/';
        if (fileName.startsWith(pathNormalization)) {
          return true;
        }
      }
    } else {
      return false;
    }
  }
  return false;
}

export function mergeRollUpFiles(rollupFileList: IterableIterator<string>, rollupObject: Object): void {
  const recordInfo = MemoryMonitor.recordStage(MemoryDefine.MERGE_ROLL_UP_FILES_LOCAL_PACKAGE_SET);
  for (const moduleId of rollupFileList) {
    if (moduleId.indexOf('\x00') < 0 && fileInfoCache.fileExists(moduleId)) {
      allSourceFilePaths.add(toUnixPath(moduleId));
      allModuleIds.add(moduleId);
      addLocalPackageSet(moduleId, rollupObject);
    }
  }
  MemoryMonitor.stopRecordStage(recordInfo);
}

// collect the modulename or pkgname of all local modules.
export function addLocalPackageSet(moduleId: string, rollupObject: Object): void {
  const moduleInfo: Object = rollupObject.getModuleInfo(moduleId);
  const metaInfo: Object = moduleInfo.meta;
  if (metaInfo.isLocalDependency) {
    if (projectConfig.useNormalizedOHMUrl && metaInfo.pkgName) {
      localPackageSet.add(metaInfo.pkgName);
    }
    if (!projectConfig.useNormalizedOHMUrl && metaInfo.moduleName) {
      localPackageSet.add(metaInfo.moduleName);
    }
  }
}

export function emitBuildInfo(): void {
  globalProgram.builderProgram.emitBuildInfo(buildInfoWriteFile);
}

function processHarSourceFiles(rootFileNames: string[]): void {
  let emit: string | undefined = undefined;
  let writeFile = (fileName: string, text: string, writeByteOrderMark: boolean): void => {
    emit = text;
  };
  [...allResolvedModules, ...rootFileNames].forEach(moduleFile => {
    if (!(moduleFile.match(new RegExp(projectConfig.packageDir)) && projectConfig.compileHar) ||
      projectConfig?.projectArkOption?.bundle?.bundledDeclare) {
      try {
        if ((/\.d\.e?ts$/).test(moduleFile)) {
          generateSourceFilesInHar(moduleFile, fs.readFileSync(moduleFile, 'utf-8'), path.extname(moduleFile),
            projectConfig, projectConfig.modulePathMap);
        } else if ((/\.e?ts$/).test(moduleFile) && (!toUnixPath(moduleFile).includes('/oh_modules/') ||
          projectConfig?.projectArkOption?.bundle?.bundledDeclare)) {
          emit = undefined;
          let sourcefile = globalProgram.program.getSourceFile(moduleFile);
          if (sourcefile) {
            globalProgram.program.emit(sourcefile, writeFile, undefined, true, undefined, true, true);
          }
          if (emit) {
            generateSourceFilesInHar(moduleFile, emit, '.d' + path.extname(moduleFile), projectConfig, projectConfig.modulePathMap);
          }
        }
      } catch (err) {}
    }
  });
}

export function isSuspiciousSDKError(diagnostics: ts.Diagnostic[]): boolean {
  return diagnostics.some((diag: ts.Diagnostic) => {
    return isInSDK(diag.file?.fileName);
  });
}

export function ensureHealthyProgram(rootFileNames: string[], resolveModulePaths: string[] | undefined,
  parentEvent: CompileEvent, rollupShareObject?: Object): void {
  const allDiagnostics: ts.Diagnostic[] = globalProgram.builderProgram
    .getSyntacticDiagnostics()
    .concat(globalProgram.builderProgram.getSemanticDiagnostics());

  if (isSuspiciousSDKError(allDiagnostics) && !hasSelfHealed) {
    hasSelfHealed = true;
    const eventSelfHealing = createAndStartEvent(parentEvent, 'selfHealing: Suspicious SDK error detected in incremental compilation, cleaning LanguageService cache and rebuilding Program for self-healing.');
    const etsCheckerLogger = fastBuildLogger || logger;
    etsCheckerLogger.info?.('[ArkTS] Suspicious SDK error detected in incremental compilation, cleaning LanguageService cache and rebuilding Program for self-healing.');
    setRollupCommonCache(rollupShareObject, 'documentRegistry', ts.createDocumentRegistry());
    const cacheKey: string = 'service';
    setRollupCache(rollupShareObject, projectConfig, cacheKey, undefined);
    if (compilerOptions?.tsBuildInfoFile) {
      deleteBuildInfoCache(compilerOptions.tsBuildInfoFile);
      filesBuildInfo.clear();
    }
    fileCache.clear();
    releaseModuleResolutionCaches();
    languageService = createLanguageService(rootFileNames, resolveModulePaths, parentEvent, rollupShareObject);
    globalProgram.builderProgram = languageService.getBuilderProgram(/*withLinterProgram*/ true);
    globalProgram.program = globalProgram.builderProgram.getProgram();
    traverseProgramSourceFiles(languageService.getProps());
    props = languageService.getProps();
    collectAllFiles(globalProgram.program, undefined, undefined, rollupShareObject);
    collectFileToIgnoreDiagnostics(rootFileNames);
    stopEvent(eventSelfHealing);
  }
}

function processBuildHap(cacheFile: string, rootFileNames: string[], parentEvent: CompileEvent,
  rollupShareObject: Object): void {
  ts.PerformanceDotting?.startAdvanced('diagnostic');
  const semanticRecordInfo = MemoryMonitor.recordStage(MemoryDefine.PROCESS_BUILD_HAP_GET_SEMANTIC_DIAGNOSTICS);
  const allDiagnostics: ts.Diagnostic[] = globalProgram.builderProgram
    .getSyntacticDiagnostics()
    .concat(globalProgram.builderProgram.getSemanticDiagnostics());
  MemoryMonitor.stopRecordStage(semanticRecordInfo);
  ts.PerformanceDotting?.stopAdvanced('diagnostic');
  const emitBuildRecordInfo = MemoryMonitor.recordStage(MemoryDefine.PROCESS_BUILD_HAP_EMIT_BUILD_INFO);
  emitBuildInfo();
  let errorCodeLogger: Object | undefined = rollupShareObject?.getHvigorConsoleLogger ?
    rollupShareObject?.getHvigorConsoleLogger(TSC_SYSTEM_CODE) : undefined;

  allDiagnostics.forEach((diagnostic: ts.Diagnostic) => {
    printDiagnostic(diagnostic, ErrorCodeModule.TSC, errorCodeLogger);
  });
  MemoryMonitor.stopRecordStage(emitBuildRecordInfo);
  if (!projectConfig.xtsMode) {
    fse.ensureDirSync(projectConfig.cachePath);
    const cacheTmp = `${cacheFile}.${process.pid}.tmp`;
    fs.writeFileSync(cacheTmp, JSON.stringify({
      'runtimeOS': projectConfig.runtimeOS,
      'sdkInfo': projectConfig.sdkInfo,
      'fileList': cache
    }, null, 2));
    fs.renameSync(cacheTmp, cacheFile);
  }
  if (projectConfig.compileHar || projectConfig.compileShared) {
    processHarSourceFiles(rootFileNames);
    printDeclarationDiagnostics(errorCodeLogger);
  }
}

function printDeclarationDiagnostics(errorCodeLogger?: Object | undefined): void {
  globalProgram.program.getSourceFiles().forEach((sourceFile: ts.SourceFile) => {
    if ((/\.d\.e?ts$/).test(sourceFile.fileName) || (/\.js$/).test(sourceFile.fileName)) {
      return;
    }
    if (toUnixPath(sourceFile.fileName).includes('/oh_modules/')) {
      return;
    }
    globalProgram.builderProgram.getDeclarationDiagnostics(sourceFile, undefined, true).forEach((diagnostic: ts.Diagnostic) => {
      printDiagnostic(diagnostic, ErrorCodeModule.TSC, errorCodeLogger);
    });
  });
}

function containFormError(message: string): boolean {
  if (/can't support form application./.test(message)) {
    return true;
  }
  return false;
}

function matchJSGrammarErrorMessage(message: string): boolean {
  const regex = /^'.*?' can't support atomicservice application\.$/;
  return regex.test(message);
}

let fileToIgnoreDiagnostics: Set<string> | undefined = undefined;

function collectFileToThrowDiagnostics(file: string, fileToThrowDiagnostics: Set<string>): void {
  const normalizedFilePath: string = path.resolve(file);
  const unixFilePath: string = toUnixPath(file);
  if (fileToThrowDiagnostics.has(unixFilePath)) {
    return;
  }

  fileToThrowDiagnostics.add(unixFilePath);
  // Although the cache object filters JavaScript files when collecting dependency relationships, we still include the
  // filtering of JavaScript files here to avoid potential omissions.
  if ((/\.(c|m)?js$/).test(file) ||
    !cache[normalizedFilePath] || cache[normalizedFilePath].children.length === 0) {
    return;
  }
  cache[normalizedFilePath].children.forEach(file => {
    collectFileToThrowDiagnostics(file, fileToThrowDiagnostics);
  });
}

export function collectFileToIgnoreDiagnostics(rootFileNames: string[]): void {
  if (getArkTSLinterMode() === ArkTSLinterMode.NOT_USE) {
    return;
  }

  // In watch mode, the `beforeBuild` phase will clear the parent and children fields in the cache. For files that have
  // not been modified, the information needs to be restored using the `resolvedModuleNames` variable.
  if (process.env.watchMode === 'true') {
    for (let [file, resolvedModules] of resolvedModulesCache) {
      createOrUpdateCache(resolvedModules, file);
    }
  }

  // With arkts linter enabled, `allowJs` option is set to true, resulting JavaScript files themselves and
  // JavaScript-referenced files are included in the tsc program and checking process,
  // potentially introducing new errors. For instance, in scenarios where an ets file imports js file imports ts file,
  // it’s necessary to filter out errors from ts files.
  let fileToThrowDiagnostics: Set<string> = new Set<string>();
  rootFileNames.forEach(file => {
    if (!(/\.(c|m)?js$/).test(file)) {
      collectFileToThrowDiagnostics(file, fileToThrowDiagnostics);
    }
  });

  let resolvedTypeReferenceDirectivesFiles: Set<string> = new Set<string>();
  globalProgram.program.getResolvedTypeReferenceDirectives().forEach(
    (elem: ts.ResolvedTypeReferenceDirective | undefined) => {
      elem && elem.resolvedFileName && resolvedTypeReferenceDirectivesFiles.add(elem.resolvedFileName);
  });

  const ignoreDiagnosticsRecordInfo = MemoryMonitor.recordStage(MemoryDefine.FILE_TO_IGNORE_DIAGNOSTICS);
  fileToIgnoreDiagnostics = new Set<string>();
  globalProgram.program.getSourceFiles().forEach(sourceFile => {
    // Previous projects had js libraries that were available through SDK, so need to filter js-file in SDK,
    // like: hypium library
    sourceFile.fileName &&
    (!isInSDK(sourceFile.fileName) || (/\.(c|m)?js$/).test(sourceFile.fileName)) &&
    !resolvedTypeReferenceDirectivesFiles.has(sourceFile.fileName) &&
    fileToIgnoreDiagnostics.add(toUnixPath(sourceFile.fileName));
  });

  fileToThrowDiagnostics.forEach(file => {
    fileToIgnoreDiagnostics.delete(file);
  });

    // Remove the atomicservice's JavaScript file from the list of ignored errors.
  const atomicJsFiles = new Set<string>();
  for (const file of fileToIgnoreDiagnostics) {
    if (isAtomicJsFile(file)) {
      atomicJsFiles.add(file);
    }
  }

  atomicJsFiles.forEach(file => fileToIgnoreDiagnostics.delete(file));

  MemoryMonitor.stopRecordStage(ignoreDiagnosticsRecordInfo);
}

interface MessageCollection {
  positionMessage: string,
  message: string,
  logMessage: string
}

function hackInteropDiagnostic(diagnostic: ts.Diagnostic): void {
  if (isMixCompile() && diagnostic.code === 2307) {
    const rawMessage: string = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
    const moduleMatch: RegExpMatchArray | null = rawMessage.match(/Cannot find module '([^']+)'/);
    if (moduleMatch && interopDeclNotFoundModules.has(moduleMatch[1])) {
      // Keep the original message as the top-level chain entry and append the hint as next[],
      // consistent with how tsc chains "did you mean ..." style supplementary messages.
      const hintChain: ts.DiagnosticMessageChain = {
        messageText: 'To use static sources in dynamic, please generate interop declarations or use STValue.',
        category: diagnostic.category,
        code: diagnostic.code,
      };
      if (typeof diagnostic.messageText === 'string') {
        diagnostic.messageText = {
          messageText: diagnostic.messageText,
          category: diagnostic.category,
          code: diagnostic.code,
          next: [hintChain],
        };
      } else {
        // Already a chain — append hint to the leaf's next array.
        diagnostic.messageText.next = [...(diagnostic.messageText.next ?? []), hintChain];
      }
    }
  }
}

export function printDiagnostic(diagnostic: ts.Diagnostic, flag?: ErrorCodeModule, errorCodeLogger?: Object | undefined): void {
  if (projectConfig.ignoreWarning) {
    return;
  }

  if (fileToIgnoreDiagnostics && diagnostic.file && diagnostic.file.fileName &&
    fileToIgnoreDiagnostics.has(toUnixPath(diagnostic.file.fileName))) {
    return;
  }

  // Eliminate syntax errors in the JS files, retaining only API validation errors related to the atomService
  if (fileToIgnoreDiagnostics && diagnostic.file && diagnostic.file.fileName &&
    isAtomicJsFile(diagnostic.file.fileName) && !matchJSGrammarErrorMessage(diagnostic.messageText)) {
    return;
  }

  // When a module couldn't be resolved because its ArkTS 1.2 declgen output is missing,
  // append an actionable hint as a sub-chain after the original "Cannot find module" message.
  hackInteropDiagnostic(diagnostic);  

  const message: string = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
  if (validateError(message)) {
    if (process.env.watchMode !== 'true' && !projectConfig.xtsMode) {
      updateErrorFileCache(diagnostic);
    }

    if (containFormError(message) && !isCardFile(diagnostic.file.fileName)) {
      return;
    }

    // validate whether the message matches new Extend error, and modify its level for compatibility
    if (validateNewExtend(message)) {
      diagnostic.category = ts.DiagnosticCategory.warning;
    }
    const logPrefix: string = diagnostic.category === ts.DiagnosticCategory.Error ? 'ERROR' : 'WARN';
    const etsCheckerLogger = fastBuildLogger || logger;
    let logMessage: string;
    if (logPrefix === 'ERROR') {
      checkerResult.count += 1;
    } else {
      warnCheckerResult.count += 1;
    }
    let positionMessage: string = '';
    if (diagnostic.file) {
      const { line, character }: ts.LineAndCharacter =
        diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start!);
      positionMessage = `File: ${diagnostic.file.fileName}:${line + 1}:${character + 1}`;
      logMessage = `ArkTS:${logPrefix} ${positionMessage}\n ${message}\n`;
    } else {
      logMessage = `ArkTS:${logPrefix}: ${message}`;
    }

    if (errorCodeLogger) {
      const msgCollection: MessageCollection = { positionMessage, message, logMessage };
      printErrorCode(diagnostic, etsCheckerLogger, msgCollection, errorCodeLogger, flag);
    } else {
      if (diagnostic.category === ts.DiagnosticCategory.Error) {
        etsCheckerLogger.error('\u001b[31m' + logMessage);
      } else {
        etsCheckerLogger.warn('\u001b[33m' + logMessage);
      }
    }
  }
}

function isAtomicJsFile(fileName: string): boolean {
  const isJsOrModuleFile: boolean = /\.(c|m)?js$/.test(fileName);
  if (!isJsOrModuleFile) {
    return false;
  }
  const isAtomicServiceBundle: boolean = projectConfig.bundleType === ATOMICSERVICE_BUNDLE_TYPE;
  if (!isAtomicServiceBundle) {
    return false;
  }
  const isNonSdkFile: boolean = !isInSDK(fileName);
  if (!isNonSdkFile) {
    return false;
  }
  const normalizedFileName: string = fileName.replace(/\\/g, '/');
  const normalizedProjectPath: string = projectConfig.projectPath.replace(/\\/g, '/');
  const isInProjectPath: boolean = normalizedFileName.startsWith(normalizedProjectPath);
  if (!isInProjectPath) {
    return false;
  }
  return true;
}

function printErrorCode(diagnostic: ts.Diagnostic, etsCheckerLogger: Object,
  msgCollection: MessageCollection, errorCodeLogger: Object, flag: ErrorCodeModule | undefined): void {
  const { positionMessage, message, logMessage } = msgCollection;
  // If the diagnostic is not an error, log a warning and return early.
  if (diagnostic.category !== ts.DiagnosticCategory.Error) {
    etsCheckerLogger.warn('\u001b[33m' + logMessage);
    return;
  }

  // Check for TSC error codes
  if (flag === ErrorCodeModule.TSC && 
    validateUseErrorCodeLogger(ErrorCodeModule.TSC, diagnostic.code)) {
    const errorCode = ts.getErrorCode(diagnostic);
    errorCodeLogger.printError(errorCode);
    return;
  }

  // Check for LINTER error codes
  if (flag === ErrorCodeModule.LINTER || (flag === ErrorCodeModule.TSC && 
    validateUseErrorCodeLogger(ErrorCodeModule.LINTER, diagnostic.code))) {
    const linterErrorInfo: HvigorErrorInfo = transfromErrorCode(diagnostic.code, positionMessage, message);
    errorCodeLogger.printError(linterErrorInfo);
    return;
  }

  // Check for ArkUI error codes
  if (flag === ErrorCodeModule.UI || (flag === ErrorCodeModule.TSC && 
    validateUseErrorCodeLogger(ErrorCodeModule.UI, diagnostic.code))) {
    let uiErrorInfo: HvigorErrorInfo | SdkHvigorErrorInfo | undefined;
    if (DIAGNOSTIC_SDK_CODE_MAP.get(String(diagnostic.code))) {
      uiErrorInfo = sdkBuildErrorInfoFromDiagnostic(positionMessage, message);
    } else {
      uiErrorInfo = buildErrorInfoFromDiagnostic(diagnostic.code, positionMessage, message);
    }
    if (!uiErrorInfo) {
      etsCheckerLogger.error('\u001b[31m' + logMessage);
    } else {
      errorCodeLogger.printError(uiErrorInfo);
    }
    return;
  }

  // If the error is not a TSC/Linter/ArkUI error, log using etsCheckerLogger
  etsCheckerLogger.error('\u001b[31m' + logMessage);
}

function validateUseErrorCodeLogger(flag: ErrorCodeModule, code: number): boolean {
  if (!ts.getErrorCodeArea || !ts.getErrorCode) {
    return false;
  }
  if (flag === ErrorCodeModule.TSC) {
    return ts.getErrorCodeArea(code) === ts.ErrorCodeArea.TSC;
  } else if (flag === ErrorCodeModule.LINTER) {
    return ts.getErrorCodeArea(code) === ts.ErrorCodeArea.LINTER;
  } else if (flag === ErrorCodeModule.UI) {
    return ts.getErrorCodeArea(code) === ts.ErrorCodeArea.UI;
  }
  return false;
}

function validateError(message: string): boolean {
  const propInfoReg: RegExp = /Cannot find name\s*'(\$?\$?[_a-zA-Z0-9]+)'/;
  const stateInfoReg: RegExp = /Property\s*'(\$?[_a-zA-Z0-9]+)' does not exist on type/;
  if (matchMessage(message, props, propInfoReg) ||
    matchMessage(message, props, stateInfoReg)) {
    return false;
  }
  return true;
}


/**
 * validate whether ets diagnostic has collected the error about new Extend function
 * @param {string} message
 * @return {*}  {boolean}
 */
function validateNewExtend(message: string): boolean {
  const stateInfoReg: RegExp = /Property\s*'(\$?[_a-zA-Z0-9]+)' does not exist on type/;
  if (matchMessage(message, newExtendCollection, stateInfoReg)) {
    return true;
  }
  return false;
}

function matchMessage(message: string, nameArr: any, reg: RegExp): boolean {
  if (reg.test(message)) {
    const match: string[] = message.match(reg);
    if (match[1] && nameArr.has(match[1])) {
      return true;
    }
  }
  return false;
}

function updateErrorFileCache(diagnostic: ts.Diagnostic): void {
  if (!diagnostic.file) {
    return;
  }

  let cacheInfo: CacheFileName = cache[path.resolve(diagnostic.file.fileName)];
  if (cacheInfo) {
    cacheInfo.error = true;
    if (!cacheInfo.errorCodes) {
      cacheInfo.errorCodes = [];
    }
    cacheInfo.errorCodes.includes(diagnostic.code) || cacheInfo.errorCodes.push(diagnostic.code);
  }
}

function filterInput(rootFileNames: string[]): string[] {
  return rootFileNames.filter((file: string) => {
    const needUpdate: NeedUpdateFlag = { flag: false };
    const alreadyCheckedFiles: Set<string> = new Set();
    checkNeedUpdateFiles(path.resolve(file), needUpdate, alreadyCheckedFiles);
    if (!needUpdate.flag) {
      storedFileInfo.changeFiles.push(path.resolve(file));
    }
    return needUpdate.flag;
  });
}

function checkNeedUpdateFiles(file: string, needUpdate: NeedUpdateFlag, alreadyCheckedFiles: Set<string>): void {
  if (alreadyCheckedFiles.has(file)) {
    return;
  } else {
    alreadyCheckedFiles.add(file);
  }

  if (needUpdate.flag) {
    return;
  }

  const value: CacheFileName = cache[file];
  const mtimeMs: number = fileInfoCache.getMtimeMs(file);
  if (value) {
    if (value.error || value.mtimeMs !== mtimeMs) {
      needUpdate.flag = true;
      return;
    }
    for (let i = 0; i < value.children.length; ++i) {
      if (fs.existsSync(value.children[i])) {
        checkNeedUpdateFiles(value.children[i], needUpdate, alreadyCheckedFiles);
      } else {
        needUpdate.flag = true;
      }
    }
  } else {
    cache[file] = { mtimeMs, children: [], parent: [], error: false };
    needUpdate.flag = true;
  }
}

export const fileExistsCache: Map<string, boolean> = new Map<string, boolean>();
export const dirExistsCache: Map<string, boolean> = new Map<string, boolean>();
const realpathCache: Map<string, string> = new Map();
type ParentDedupIndex = WeakMap<string[], Set<string>>;
// Index by array identity so replacing a parent list (e.g. in watch mode) invalidates its index.
let parentDedupIndex: ParentDedupIndex = new WeakMap();

export function releaseModuleResolutionCaches(): void {
  realpathCache.clear();
  parentDedupIndex = new WeakMap();
}

function resolveCachedRealPath(fileName: string, cache: Map<string, string>): string {
  const cachedRealPath = cache.get(fileName);
  if (cachedRealPath !== undefined) {
    return cachedRealPath;
  }
  const realFilePath: string = ts.sys.realpath(fileName);
  // Do not normalize across symlinks or cache paths relative to a changing cwd.
  if (path.isAbsolute(fileName) && (!isWindows() || path.parse(fileName).root.length > 1)) {
    cache.set(fileName, realFilePath);
  }
  return realFilePath;
}

const getCanonicalFileName = (fileName: string): string =>
  ts.sys.useCaseSensitiveFileNames ? fileName : fileName.toLowerCase();
// Caches module resolution results (per directory/module name) so that the same module specifier
// imported from many files is only resolved once by tsc, greatly reducing redundant disk lookups.
let moduleResolutionCache: ts.ModuleResolutionCache | undefined = undefined;
const moduleResolutionHost: ts.ModuleResolutionHost = {
  fileExists: (fileName: string): boolean => {
    let exists = fileExistsCache.get(fileName);
    if (exists === undefined) {
      exists = ts.sys.fileExists(fileName);
      fileExistsCache.set(fileName, exists);
    }
    return exists;
  },
  directoryExists: (directoryName: string): boolean => {
    let exists = dirExistsCache.get(directoryName);
    if (exists === undefined) {
      exists = ts.sys.directoryExists(directoryName);
      dirExistsCache.set(directoryName, exists);
    }
    return exists;
  },
  readFile(fileName: string): string | undefined {
    return ts.sys.readFile(fileName);
  },
  realpath(fileName: string): string {
    return resolveCachedRealPath(fileName, realpathCache);
  },
  trace(s: string): void {
    console.info(s);
  }
};

//This is only for test
export const moduleResolutionHostTest = moduleResolutionHost;

export function resolveTypeReferenceDirectives(typeDirectiveNames: string[] | ts.FileReference[]): ts.ResolvedTypeReferenceDirective[] {
  return resolveTypeReferenceDirectivesWithHost(typeDirectiveNames, moduleResolutionHost);
}

function resolveTypeReferenceDirectivesWithHost(typeDirectiveNames: string[] | readonly ts.FileReference[],
  resolutionHost: ts.ModuleResolutionHost): ts.ResolvedTypeReferenceDirective[] {
  if (typeDirectiveNames.length === 0) {
    return [];
  }

  const etsCheckerLogger = fastBuildLogger || logger;   
  const resolvedTypeReferenceCache: ts.ResolvedTypeReferenceDirective[] = [];
  const cache: Map<string, ts.ResolvedTypeReferenceDirective> = new Map<string, ts.ResolvedTypeReferenceDirective>();
  const containingFile: string = path.join(projectConfig.modulePath, 'build-profile.json5');

  for (const entry of typeDirectiveNames) {
    const typeName = isString(entry) ? entry : entry.fileName.toLowerCase();
    if (!cache.has(typeName)) {
      const resolvedFile = ts.resolveTypeReferenceDirective(typeName, containingFile, tscCompilerOptions, resolutionHost);
      if (!resolvedFile || !resolvedFile.resolvedTypeReferenceDirective) {
        etsCheckerLogger.warn('\u001b[33m', `ArkTS:Cannot find type definition file for: ${typeName}\n`);
      }
      const result: ts.ResolvedTypeReferenceDirective = resolvedFile.resolvedTypeReferenceDirective;
      cache.set(typeName, result);
      resolvedTypeReferenceCache.push(result);
    }
  }
  return resolvedTypeReferenceCache;
}

// resolvedModulesCache records the files and their dependencies of program.
export const resolvedModulesCache: Map<string, ts.ResolvedModuleFull[]> = new Map();
// Records module names whose ArkTS 1.2 source file has no corresponding declgen output (.d.ets),
// used to emit a targeted error in printDiagnostic instead of the generic "Cannot find module" message.
const interopDeclNotFoundModules: Set<string> = new Set();

export function isOhExport(packageName: string | undefined, resolvedFileName: string | undefined): boolean {
  if (packageName === undefined || resolvedFileName === undefined) {
    return true;
  }

  const ohExportsMap: Map<string, object> | undefined = projectConfig?.depName2OhExports;
  // If oh-exports is not configured, then everything is accessible.
  if (!ohExportsMap?.has(packageName)) {
    return true;
  }

  const exportPaths: Set<string> = ohExportsMap.get(packageName)['oh-exports'];
  return exportPaths.has(resolvedFileName);
}

export const declFilesCache: Map<string, DeclFileItem> = new Map();

export function resolveModuleName(moduleName: string, containingFile: string): ts.ResolvedModuleWithFailedLookupLocations {
  if (/\.ets$/.test(moduleName) && !/\.d\.ets$/.test(moduleName)) {
    const modulePath: string = path.resolve(path.dirname(containingFile), moduleName);
    if (ts.sys.fileExists(modulePath)) {
      return {
        resolvedModule: getResolveModule(modulePath, '.ets'),
        failedLookupLocations: [],
        affectingLocations: []
      };
    }
  }
  return ts.resolveModuleName(moduleName, containingFile, tscCompilerOptions, moduleResolutionHost,
    moduleResolutionCache);
}

function isResolvedPathUnderExternalApi(target: string | undefined, externalApiPath: string): boolean {
  if (!target) {
    return false;
  }
  const resolvedTarget: string = path.resolve(target);
  const resolvedRoot: string = path.resolve(externalApiPath);
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(resolvedRoot + path.sep);
}

export function resolveModuleNames(moduleNames: string[], containingFile: string): ts.ResolvedModuleFull[] {
  return resolveModuleNamesWithCaches(moduleNames, containingFile, moduleResolutionHost, parentDedupIndex);
}

function resolveModuleNamesWithCaches(moduleNames: string[], containingFile: string,
  resolutionHost: ts.ModuleResolutionHost, parentIndex: ParentDedupIndex): ts.ResolvedModuleFull[] {
  ts.PerformanceDotting?.startAdvanced('resolveModuleNames');
  const languageVersion = FileManager.mixCompile ? FileManager.getInstance().getLanguageVersionByFilePath(containingFile).languageVersion : ARKTS_1_1;
  const resolvedModules: ts.ResolvedModuleFull[] = [];
  const cacheFileContent: ts.ResolvedModuleFull[] = resolvedModulesCache.get(path.resolve(containingFile));
  if (![...shouldResolvedFiles].length || shouldResolvedFiles.has(path.resolve(containingFile)) ||
    !(cacheFileContent && cacheFileContent.length === moduleNames.length)) {
    // As long as the containingFile is under one of the externalApiPaths, skip the external api
    // filtering so that all its imports go through the original resolution logic.
    const containingFileUnderExternalApi: boolean = projectConfig?.externalApiPaths?.some(
      (externalApiPath: string) => isResolvedPathUnderExternalApi(containingFile, externalApiPath)) || false;
    for (const moduleName of moduleNames) {
      const result = ts.resolveModuleName(moduleName, containingFile, tscCompilerOptions, resolutionHost,
        moduleResolutionCache);
      if (result.resolvedModule && !isOhExport(result.resolvedModule?.packageId?.name, result.resolvedModule?.resolvedFileName)) {
        result.resolvedModule.isNotOhExport = true;
      }
      if (result.resolvedModule) {
        const resolvedModule: ts.ResolvedModuleFull & { originalPath?: string } = result.resolvedModule;
        if (!containingFileUnderExternalApi && projectConfig?.externalApiPaths?.some((externalApiPath: string) =>
          isResolvedPathUnderExternalApi(resolvedModule.resolvedFileName, externalApiPath) ||
          isResolvedPathUnderExternalApi(resolvedModule.originalPath, externalApiPath))) {
          resolvedModules.push(null);
        } else if (result.resolvedModule.resolvedFileName &&
          path.extname(result.resolvedModule.resolvedFileName) === EXTNAME_JS) {
          const resultDETSPath: string =
            result.resolvedModule.resolvedFileName.replace(EXTNAME_JS, EXTNAME_D_ETS);
          if (ts.sys.fileExists(resultDETSPath)) {
            resolvedModules.push(getResolveModule(resultDETSPath, EXTNAME_D_ETS));
          } else {
            resolvedModules.push(result.resolvedModule);
          }
        } else if (isMixCompile() && result.resolvedModule.resolvedFileName &&
          /\.(?:ets|ats)$/.test(result.resolvedModule.resolvedFileName)) {
          // currently, we wont hit this branch, since tsc does not support ats files, 
          // but we keep this branch for future support.
          const sourceFilePath = result.resolvedModule.resolvedFileName;
          let moduleItem: ts.ResolvedModuleFull | null | undefined;
          let cacheItem: DeclFileItem | undefined = declFilesCache.get(sourceFilePath);
          if (cacheItem) {
            // hit cache
            cacheItem.cnt += 1;
            moduleItem = cacheItem.module;
          } else {
            // query sourceFilePath first time
            let queryResult = queryDeclFileForInterop(sourceFilePath, moduleName, languageVersion, result.resolvedModule, interopDeclNotFoundModules);
            moduleItem = redirectToOverrideDeclFile(queryResult);
            declFilesCache.set(sourceFilePath, {
              module: moduleItem,
              cnt: 1
            });
          }

          resolvedModules.push(moduleItem);
        } else {
          resolvedModules.push(result.resolvedModule);
        }
      } else if (new RegExp(`^@(${sdkConfigPrefix})\\.`, 'i').test(moduleName.trim())) {
        const apiPathList: string[][] = (isMixCompile() && languageVersion === ARKTS_1_2)
          ? [...sdkConfigs.map(config => config.apiPath), Array.from(FileManager.staticSDKDeclPath)]
          : sdkConfigs.map(config => config.apiPath);
        let apiFileExist: boolean = false;
        let modulePath: string = '';
        let isDETS: boolean = true;
        for (let i = 0; i < apiPathList.length; i++) {
          const resolveModuleInfo: ResolveModuleInfo = getRealModulePath(apiPathList[i], moduleName, ['.d.ts', '.d.ets']);
          modulePath = resolveModuleInfo.modulePath;
          isDETS = resolveModuleInfo.isEts;
          if (ts.sys.fileExists(modulePath)) {
            apiFileExist = true;
            break;
          }
        }
        const extension: string = isDETS ? '.d.ets' : '.d.ts';
        const fullModuleName: string = moduleName + extension;

        if (apiFileExist && systemModules.includes(fullModuleName)) {
          resolvedModules.push(getResolveModule(modulePath, extension));
        } else if (languageVersion === ARKTS_1_2) {
          resolvedModules.push(getResolveModule(modulePath, extension));
        } else {
          resolvedModules.push(null);
        }
      } else if (/\.ets$/.test(moduleName) && !/\.d\.ets$/.test(moduleName)) {
        const modulePath: string = path.resolve(path.dirname(containingFile), moduleName);
        if (ts.sys.fileExists(modulePath)) {
          if (FileManager.getInstance().getLanguageVersionByFilePath(modulePath)?.languageVersion === ARKTS_1_2) {
            const declResult: ts.ResolvedModuleFull | undefined = redirectToDeclFileForInterop(modulePath);
            const declFilePath: string | undefined = declResult?.resolvedFileName;
            if (declFilePath && ts.sys.fileExists(declFilePath)) {
              const evoExt = declFilePath.endsWith(EXTNAME_D_ETS) ? EXTNAME_D_ETS : '.ets';
              resolvedModules.push(getResolveModule(declFilePath, evoExt));
            } else {
              resolvedModules.push(null);
            }
          } else {
            resolvedModules.push(getResolveModule(modulePath, '.ets'));
          }
        } else {
          resolvedModules.push(null);
        }
      } else if (/\.ts$/.test(moduleName)) {
        const modulePath: string = path.resolve(path.dirname(containingFile), moduleName);
        if (ts.sys.fileExists(modulePath)) {
          resolvedModules.push(getResolveModule(modulePath, '.ts'));
        } else {
          resolvedModules.push(null);
        }
      } else {
        const aliasConfig = FileManager.getInstance().queryOriginApiName(moduleName, containingFile);
        if (aliasConfig) {
          const searchPaths = aliasConfig.isStatic
            ? Array.from(FileManager.staticSDKDeclPath)
            : [...new Set(sdkConfigs.flatMap(config => config.apiPath))];
          const resolveModuleInfo = getRealModulePath(searchPaths, aliasConfig.originalAPIName, ['.d.ts', '.d.ets']);
          const modulePath = resolveModuleInfo.modulePath;
          const extension = resolveModuleInfo.isEts ? '.d.ets' : '.d.ts';
          resolvedModules.push(getResolveModule(modulePath, extension));
        } else {
          const apiDirPath: string = getEtsSdkDirPath('api', projectConfig, '../../../');
          const kitsDirPath: string = getEtsSdkDirPath('kits', projectConfig, '../../../');
          const modulePath: string = path.resolve(apiDirPath, moduleName + '.d.ts');
          const systemDETSModulePath: string = path.resolve(apiDirPath, moduleName + '.d.ets');
          const kitModulePath: string = path.resolve(kitsDirPath, moduleName + '.d.ts');
          const kitSystemDETSModulePath: string = path.resolve(kitsDirPath, moduleName + '.d.ets');
          const suffix: string = /\.js$/.test(moduleName) ? '' : '.js';
          const jsModulePath: string = path.resolve(__dirname, '../node_modules', moduleName + suffix);
          const fileModulePath: string =
            path.resolve(__dirname, '../node_modules', moduleName + '/index.js');
          const DETSModulePath: string = path.resolve(path.dirname(containingFile),
            /\.d\.ets$/.test(moduleName) ? moduleName : moduleName + EXTNAME_D_ETS);
          const arktsEvoDeclFilePath: string = isMixCompile() ?
            (resolveRelativeModuleFromDecl(moduleName, containingFile) ||
              resolveRelativeModuleFromSource(moduleName, containingFile) ||
              getArkTSEvoDeclFilePath({ moduleRequest: moduleName, resolvedFileName: '' })) : '';
          if (ts.sys.fileExists(modulePath)) {
            resolvedModules.push(getResolveModule(modulePath, '.d.ts'));
          } else if (ts.sys.fileExists(systemDETSModulePath)) {
            resolvedModules.push(getResolveModule(systemDETSModulePath, '.d.ets'));
          } else if (ts.sys.fileExists(kitModulePath)) {
            resolvedModules.push(getResolveModule(kitModulePath, '.d.ts'));
          } else if (ts.sys.fileExists(kitSystemDETSModulePath)) {
            resolvedModules.push(getResolveModule(kitSystemDETSModulePath, '.d.ets'));
          } else if (ts.sys.fileExists(jsModulePath)) {
            resolvedModules.push(getResolveModule(jsModulePath, '.js'));
          } else if (ts.sys.fileExists(fileModulePath)) {
            resolvedModules.push(getResolveModule(fileModulePath, '.js'));
          } else if (ts.sys.fileExists(DETSModulePath)) {
            resolvedModules.push(getResolveModule(DETSModulePath, '.d.ets'));
          } else if (isMixCompile() && arktsEvoDeclFilePath && ts.sys.fileExists(arktsEvoDeclFilePath)) {
            const evoExt = arktsEvoDeclFilePath.endsWith(EXTNAME_D_ETS) ? EXTNAME_D_ETS : '.ets';
            const targetDeclPath: string =
              evoExt === EXTNAME_D_ETS ? getOverrideDeclPath(arktsEvoDeclFilePath) : arktsEvoDeclFilePath;
            resolvedModules.push(getResolveModule(targetDeclPath, evoExt));
          } else {
            const srcIndex: number = projectConfig.projectPath.indexOf('src' + path.sep + 'main');
            let DETSModulePathFromModule: string;
            if (srcIndex > 0) {
              DETSModulePathFromModule = path.resolve(
                projectConfig.projectPath.substring(0, srcIndex), moduleName + path.sep + 'index' + EXTNAME_D_ETS);
              if (DETSModulePathFromModule && ts.sys.fileExists(DETSModulePathFromModule)) {
                resolvedModules.push(getResolveModule(DETSModulePathFromModule, '.d.ets'));
              } else {
                resolvedModules.push(null);
              }
            } else {
              resolvedModules.push(null);
            }
          }
        }
      }
      if (projectConfig.hotReload && resolvedModules.length &&
        resolvedModules[resolvedModules.length - 1]) {
        hotReloadSupportFiles.add(path.resolve(resolvedModules[resolvedModules.length - 1].resolvedFileName));
      }
      if (collectShouldPackedFiles(resolvedModules)) {
        allResolvedModules.add(resolvedModules[resolvedModules.length - 1].resolvedFileName);
      }
    }
    if (!projectConfig.xtsMode) {
      createOrUpdateCache(resolvedModules, path.resolve(containingFile), parentIndex);
    }
    resolvedModulesCache.set(path.resolve(containingFile), resolvedModules);
    ts.PerformanceDotting?.stopAdvanced('resolveModuleNames');
    return resolvedModules;

  }
  ts.PerformanceDotting?.stopAdvanced('resolveModuleNames');
  return resolvedModulesCache.get(path.resolve(containingFile));
}

export interface ResolveModuleInfo {
  modulePath: string;
  isEts: boolean;
}

function collectShouldPackedFiles(resolvedModules: ts.ResolvedModuleFull[]): boolean | RegExpMatchArray {
  return (projectConfig.compileHar || projectConfig.compileShared) && resolvedModules[resolvedModules.length - 1] &&
    resolvedModules[resolvedModules.length - 1].resolvedFileName &&
    (path.resolve(resolvedModules[resolvedModules.length - 1].resolvedFileName).match(/(\.[^d]|[^\.]d|[^\.][^d])\.e?ts$/) ||
      path.resolve(resolvedModules[resolvedModules.length - 1].resolvedFileName).match(/\.d\.e?ts$/) &&
      path.resolve(resolvedModules[resolvedModules.length - 1].resolvedFileName).match(
        new RegExp('\\' + path.sep + 'src' + '\\' + path.sep + 'main' + '\\' + path.sep)));
}

function addParentToCache(value: CacheFileName, resolvedContainingFile: string, parentIndex: ParentDedupIndex): void {
  let parents: string[] = value.parent || [];
  let parentSet: Set<string> | undefined = parentIndex.get(parents);
  // Another resolution scope may have appended to the same parent array.
  if (parentSet?.size !== parents.length) {
    parentSet = new Set(parents);
    // Match the old first-update behavior even if a loaded list has duplicates.
    if (parentSet.size !== parents.length) {
      parents = [...parentSet];
    }
    parentIndex.set(parents, parentSet);
    value.parent = parents;
  }
  if (!parentSet.has(resolvedContainingFile)) {
    parentSet.add(resolvedContainingFile);
    parents.push(resolvedContainingFile);
  }
}

function createOrUpdateCache(resolvedModules: ts.ResolvedModuleFull[], containingFile: string,
  parentIndex: ParentDedupIndex = parentDedupIndex): void {
  const resolvedContainingFile: string = path.resolve(containingFile);
  const children: string[] = [];
  const error: boolean = false;
  resolvedModules.forEach(moduleObj => {
    if (!moduleObj || !moduleObj.resolvedFileName || !/\.(ets|ts)$/.test(moduleObj.resolvedFileName)) {
      return;
    }
    const file: string = path.resolve(moduleObj.resolvedFileName);
    const mtimeMs: number = fileInfoCache.getMtimeMs(file);
    children.push(file);
    const value: CacheFileName = cache[file];
    if (value) {
      value.mtimeMs = mtimeMs;
      value.error = error;
      addParentToCache(value, resolvedContainingFile, parentIndex);
    } else {
      cache[file] = { mtimeMs, children: [], parent: [containingFile], error };
    }
  });
  cache[resolvedContainingFile] = {
    mtimeMs: fileInfoCache.getMtimeMs(containingFile), children,
    parent: cache[resolvedContainingFile]?.parent || [], error
  };
}

type WatchResolutionCallbacks = Pick<ts.WatchCompilerHostOfFilesAndCompilerOptions<ts.SemanticDiagnosticsBuilderProgram>,
  'createProgram' | 'resolveModuleNames' | 'resolveTypeReferenceDirectives'>;

function createWatchResolutionCallbacks(): WatchResolutionCallbacks {
  let current: { host: ts.ModuleResolutionHost, parentIndex: ParentDedupIndex } | undefined;
  return {
    createProgram: (...args) => {
      const previous = current;
      const watchRealpathCache = new Map<string, string>();
      current = {
        host: { ...moduleResolutionHost, realpath: fileName => resolveCachedRealPath(fileName, watchRealpathCache) },
        parentIndex: new WeakMap()
      };
      try {
        return ts.createSemanticDiagnosticsBuilderProgram(...args);
      } finally {
        current = previous;
      }
    },
    resolveModuleNames: (names, file) => current
      ? resolveModuleNamesWithCaches(names, file, current.host, current.parentIndex)
      : resolveModuleNames(names, file),
    resolveTypeReferenceDirectives: names => resolveTypeReferenceDirectivesWithHost(names, current?.host ?? moduleResolutionHost)
  };
}

export function createWatchCompilerHost(rootFileNames: string[],
  reportDiagnostic: ts.DiagnosticReporter, delayPrintLogCount: Function, resetErrorCount: Function,
  isPipe: boolean = false, resolveModulePaths: string[] = null): ts.WatchCompilerHostOfFilesAndCompilerOptions<ts.BuilderProgram> {
  if (projectConfig.hotReload) {
    rootFileNames.forEach(fileName => {
      hotReloadSupportFiles.add(fileName);
    });
  }
  if (!(isPipe && process.env.compileTool === 'rollup')) {
    setCompilerOptions(resolveModulePaths);
  }
  // Change the buildInfo file path, or it will cover the buildInfo file created before.
  const buildInfoPath: string = path.resolve(projectConfig.cachePath, '..', WATCH_COMPILER_BUILD_INFO_SUFFIX);
  const watchCompilerOptions = { ...tscCompilerOptions, tsBuildInfoFile: buildInfoPath };
  const { createProgram, ...resolveCallbacks } = createWatchResolutionCallbacks();
  const host = ts.createWatchCompilerHost(
    [...rootFileNames, ...readDeaclareFiles()], watchCompilerOptions,
    ts.sys, createProgram, reportDiagnostic,
    (diagnostic: ts.Diagnostic) => {
      if ([6031, 6032].includes(diagnostic.code)) {
        if (!isPipe) {
          process.env.watchTs = 'start';
          resetErrorCount();
        }
      }
      // End of compilation in watch mode flag.
      if ([6193, 6194].includes(diagnostic.code)) {
        if (!isPipe) {
          process.env.watchTs = 'end';
          if (fastBuildLogger) {
            fastBuildLogger.debug(TS_WATCH_END_MSG);
            tsWatchEmitter.emit(TS_WATCH_END_MSG);
          }
        }
        delayPrintLogCount();
      }
    });
  host.readFile = (fileName: string) => {
    if (!fs.existsSync(fileName)) {
      return undefined;
    }
    if (/(?<!\.d)\.(ets|ts)$/.test(fileName)) {
      let content: string = processContent(fs.readFileSync(fileName).toString(), fileName);
      const extendFunctionInfo: extendInfo[] = [];
      content = instanceInsteadThis(content, fileName, extendFunctionInfo, props);
      return content;
    }
    return fs.readFileSync(fileName).toString();
  };
  return Object.assign(host, resolveCallbacks);
}

export function watchChecker(rootFileNames: string[], newLogger: any = null, resolveModulePaths: string[] = null): void {
  fastBuildLogger = newLogger;
  globalProgram.watchProgram = ts.createWatchProgram(
    createWatchCompilerHost(rootFileNames, printDiagnostic, () => { }, () => { }, false, resolveModulePaths));
}

export function instanceInsteadThis(content: string, fileName: string, extendFunctionInfo: extendInfo[],
  props: Set<string>): string {
  extendFunctionInfo.reverse().forEach((item) => {
    const subStr: string = content.substring(item.start, item.end);
    const insert: string = subStr.replace(/(\s)\$(\.)/g, (origin, item1, item2) => {
      return item1 + item.compName + 'Instance' + item2;
    });
    content = content.slice(0, item.start) + insert + content.slice(item.end);
  });
  return content;
}

export function getResolveModule(modulePath: string, type): ts.ResolvedModuleFull {
  return {
    resolvedFileName: modulePath,
    isExternalLibraryImport: false,
    extension: type
  };
}

export const dollarCollection: Set<string> = new Set();
export const extendCollection: Set<string> = new Set();
// a new set defined to collect @Extend functions with new format
const newExtendCollection: Set<string> = new Set();
export const importModuleCollection: Set<string> = new Set();

function checkUISyntax(sourceFile: ts.SourceFile, fileName: string, extendFunctionInfo: extendInfo[],
  props: Set<string>): void {
  if (/\.ets$/.test(fileName) && !/\.d.ets$/.test(fileName)) {
    if (process.env.compileMode === 'moduleJson' ||
      path.resolve(fileName) !== path.resolve(projectConfig.projectPath, 'app.ets')) {
      collectComponents(sourceFile);
      collectionCustomizeStyles(sourceFile);
      parseAllNode(sourceFile, sourceFile, extendFunctionInfo);
      dollarCollection.forEach((item) => {
        props.add(item);
      });
      extendCollection.forEach((item) => {
        props.add(item);
      });
    }
  }
}

function collectionCustomizeStyles(node: ts.Node): void {
  if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) &&
    (isUIDecorator(node, COMPONENT_STYLES_DECORATOR) || isUIDecorator(node, COMPONENT_EXTEND_DECORATOR)) &&
    node.name && ts.isIdentifier(node.name)) {
    BUILDIN_STYLE_NAMES.add(node.name.escapedText.toString());
  }
  if (ts.isSourceFile(node)) {
    node.statements.forEach((item: ts.Node) => {
      return collectionCustomizeStyles(item);
    });
  } else if (ts.isStructDeclaration(node)) {
    node.members.forEach((item: ts.Node) => {
      return collectionCustomizeStyles(item);
    });
  }
}

function isUIDecorator(node: ts.MethodDeclaration | ts.FunctionDeclaration |
  ts.StructDeclaration | ts.ClassDeclaration, decortorName: string): boolean {
  const decorators: readonly ts.Decorator[] = ts.getAllDecorators(node);
  if (decorators && decorators.length) {
    for (let i = 0; i < decorators.length; i++) {
      const originalDecortor: string = decorators[i].getText().replace(/\(.*\)$/, '').trim();
      if (originalDecortor === decortorName) {
        return true;
      } else {
        return false;
      }
    }
  }
  return false;
}
function collectComponents(node: ts.SourceFile): void {
  // @ts-ignore
  if (process.env.watchMode !== 'true' && node.identifiers && node.identifiers.size) {
    // @ts-ignore
    for (const key of node.identifiers.keys()) {
      if (JS_BIND_COMPONENTS.has(key)) {
        appComponentCollection.get(path.join(node.fileName)).add(key);
      }
    }
  }
}

function parseAllNode(node: ts.Node, sourceFileNode: ts.SourceFile, extendFunctionInfo: extendInfo[]): void {
  if (ts.isStructDeclaration(node)) {
    if (node.members) {
      node.members.forEach(item => {
        if (ts.isPropertyDeclaration(item) && ts.isIdentifier(item.name)) {
          const propertyName: string = item.name.getText();
          const decorators: readonly ts.Decorator[] = ts.getAllDecorators(item);
          if (decorators && decorators.length) {
            for (let i = 0; i < decorators.length; i++) {
              const decoratorName: string = decorators[i].getText().replace(/\(.*\)$/, '').trim();
              if (INNER_COMPONENT_MEMBER_DECORATORS.has(decoratorName)) {
                dollarCollection.add('$' + propertyName);
              }
            }
          }
        }
      });
    }
  }
  if (process.env.watchMode !== 'true' && ts.isIfStatement(node)) {
    appComponentCollection.get(path.join(sourceFileNode.fileName)).add(COMPONENT_IF);
  }
  if (ts.isMethodDeclaration(node) && node.name.getText() === COMPONENT_BUILD_FUNCTION ||
    (ts.isMethodDeclaration(node) || ts.isFunctionDeclaration(node)) &&
    hasDecorator(node, COMPONENT_BUILDER_DECORATOR) ||
    ts.isMethodDeclaration(node) && hasDecorator(node, COMPONENT_LOCAL_BUILDER_DECORATOR)) {
    if (node.body && node.body.statements && node.body.statements.length) {
      const checkProp: ts.NodeArray<ts.Statement> = node.body.statements;
      checkProp.forEach((item, index) => {
        traverseBuild(item, index);
      });
    }
  }
  if (ts.isFunctionDeclaration(node) && hasDecorator(node, COMPONENT_EXTEND_DECORATOR)) {
    if (node.body && node.body.statements && node.body.statements.length &&
      !isOriginalExtend(node.body)) {
      extendFunctionInfo.push({
        start: node.pos,
        end: node.end,
        compName: isExtendFunction(node, { decoratorName: '', componentName: '' })
      });
    }
  }
  ts.forEachChild(node, (child: ts.Node) => parseAllNode(child, sourceFileNode, extendFunctionInfo));
}

function isForeachAndLzayForEach(node: ts.Node): boolean {
  return ts.isCallExpression(node) && node.expression && ts.isIdentifier(node.expression) &&
    FOREACH_LAZYFOREACH.has(node.expression.escapedText.toString()) && node.arguments && node.arguments[1] &&
    ts.isArrowFunction(node.arguments[1]) && node.arguments[1].body && ts.isBlock(node.arguments[1].body);
}

function getComponentName(node: ts.Node): string {
  let temp = node.expression;
  let name: string;
  while (temp) {
    if (ts.isIdentifier(temp) && temp.parent && (ts.isCallExpression(temp.parent) ||
      ts.isEtsComponentExpression(temp.parent))) {
      name = temp.escapedText.toString();
      break;
    }
    temp = temp.expression;
  }
  return name;
}

function traverseBuild(node: ts.Node, index: number): void {
  if (ts.isExpressionStatement(node)) {
    const parentComponentName: string = getComponentName(node);
    node = node.expression;
    while (node) {
      if (ts.isEtsComponentExpression(node) && node.body && ts.isBlock(node.body) &&
        ts.isIdentifier(node.expression) && !DOLLAR_BLOCK_INTERFACE.has(node.expression.escapedText.toString())) {
        node.body.statements.forEach((item: ts.Statement, indexBlock: number) => {
          traverseBuild(item, indexBlock);
        });
        break;
      } else if (isForeachAndLzayForEach(node)) {
        node.arguments[1].body.statements.forEach((item: ts.Statement, indexBlock: number) => {
          traverseBuild(item, indexBlock);
        });
        break;
      } else {
        loopNodeFindDoubleDollar(node, parentComponentName);
        if (ts.isEtsComponentExpression(node) && node.body && ts.isBlock(node.body) &&
          ts.isIdentifier(node.expression)) {
          node.body.statements.forEach((item: ts.Statement, indexBlock: number) => {
            traverseBuild(item, indexBlock);
          });
          break;
        }
      }
      node = node.expression;
    }
  } else if (ts.isIfStatement(node)) {
    ifInnerDollarAttribute(node);
  }
}

function ifInnerDollarAttribute(node: ts.IfStatement): void {
  if (node.thenStatement && ts.isBlock(node.thenStatement) && node.thenStatement.statements) {
    node.thenStatement.statements.forEach((item, indexIfBlock) => {
      traverseBuild(item, indexIfBlock);
    });
  }
  if (node.elseStatement) {
    elseInnerDollarAttribute(node);
  }
}

function elseInnerDollarAttribute(node: ts.IfStatement): void {
  if (ts.isIfStatement(node.elseStatement) && node.elseStatement.thenStatement && ts.isBlock(node.elseStatement.thenStatement)) {
    traverseBuild(node.elseStatement, 0);
  } else if (ts.isBlock(node.elseStatement) && node.elseStatement.statements) {
    node.elseStatement.statements.forEach((item, indexElseBlock) => {
      traverseBuild(item, indexElseBlock);
    });
  }
}

function isPropertiesAddDoubleDollar(node: ts.Node): boolean {
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.arguments && node.arguments.length) {
    return true;
  } else if (ts.isEtsComponentExpression(node) && ts.isIdentifier(node.expression) &&
    DOLLAR_BLOCK_INTERFACE.has(node.expression.escapedText.toString())) {
    return true;
  } else {
    return false;
  }
}
function loopNodeFindDoubleDollar(node: ts.Node, parentComponentName: string): void {
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    const argument: ts.NodeArray<ts.Node> = node.arguments;
    const propertyName: ts.Identifier | ts.PrivateIdentifier = node.expression.name;
    if (isCanAddDoubleDollar(propertyName.getText(), parentComponentName)) {
      argument.forEach((item: ts.Node) => {
        doubleDollarCollection(item);
      });
    }
  } else if (isPropertiesAddDoubleDollar(node)) {
    node.arguments.forEach((item: ts.Node) => {
      if (ts.isObjectLiteralExpression(item) && item.properties && item.properties.length) {
        item.properties.forEach((param: ts.Node) => {
          if (isObjectPram(param, parentComponentName)) {
            doubleDollarCollection(param.initializer);
          }
        });
      } else if (ts.isPropertyAccessExpression(item) && (handleComponentDollarBlock(node as ts.CallExpression, parentComponentName) ||
        STYLE_ADD_DOUBLE_DOLLAR.has(node.expression.getText()))) {
        doubleDollarCollection(item);
      }
    });
  }
}

function handleComponentDollarBlock(node: ts.CallExpression, parentComponentName: string): boolean {
  return ts.isCallExpression(node) && ts.isIdentifier(node.expression) &&
    DOLLAR_BLOCK_INTERFACE.has(parentComponentName) && PROPERTIES_ADD_DOUBLE_DOLLAR.has(parentComponentName) &&
    PROPERTIES_ADD_DOUBLE_DOLLAR.get(parentComponentName).has(node.expression.escapedText.toString());
}

function doubleDollarCollection(item: ts.Node): void {
  if (item.getText().startsWith($$)) {
    while (item.expression) {
      item = item.expression;
    }
    dollarCollection.add(item.getText());
  }
}

function isObjectPram(param: ts.Node, parentComponentName: string): boolean {
  return ts.isPropertyAssignment(param) && param.name && ts.isIdentifier(param.name) &&
    param.initializer && PROPERTIES_ADD_DOUBLE_DOLLAR.has(parentComponentName) &&
    PROPERTIES_ADD_DOUBLE_DOLLAR.get(parentComponentName).has(param.name.getText());
}

function isCanAddDoubleDollar(propertyName: string, parentComponentName: string): boolean {
  return PROPERTIES_ADD_DOUBLE_DOLLAR.has(parentComponentName) &&
    PROPERTIES_ADD_DOUBLE_DOLLAR.get(parentComponentName).has(propertyName) ||
    STYLE_ADD_DOUBLE_DOLLAR.has(propertyName);
}

function processContent(source: string, id: string): string {
  if (fastBuildLogger) {
    source = visualTransform(source, id, fastBuildLogger);
  }
  source = preprocessExtend(source, extendCollection);
  source = preprocessNewExtend(source, newExtendCollection);
  return source;
}

function judgeFileShouldResolved(file: string, shouldResolvedFiles: Set<string>): void {
  if (shouldResolvedFiles.has(file)) {
    return;
  }
  shouldResolvedFiles.add(file);
  if (cache && cache[file] && cache[file].parent) {
    cache[file].parent.forEach((item) => {
      judgeFileShouldResolved(item, shouldResolvedFiles);
    });
    cache[file].parent = [];
  }
  if (cache && cache[file] && cache[file].children) {
    cache[file].children.forEach((item) => {
      judgeFileShouldResolved(item, shouldResolvedFiles);
    });
    cache[file].children = [];
  }
}

export function incrementWatchFile(watchModifiedFiles: string[],
  watchRemovedFiles: string[]): void {
  const changedFiles: string[] = [...watchModifiedFiles, ...watchRemovedFiles];
  if (changedFiles.length) {
    shouldResolvedFiles.clear();
  }
  changedFiles.forEach((file) => {
    judgeFileShouldResolved(file, shouldResolvedFiles);
  });
}

export function runArkTSLinter(errorCodeLogger?: Object | undefined, parentEvent?: CompileEvent): void {
  const originProgram: ts.BuilderProgram = globalProgram.builderProgram;

  const timePrinterInstance = ts.ArkTSLinterTimePrinter.getInstance();

  const arkTSLinterDiagnostics = doArkTSLinter(getArkTSVersion(),
    getArkTSLinterMode(),
    originProgram,
    printArkTSLinterDiagnostic,
    !projectConfig.xtsMode,
    buildInfoWriteFile,
    errorCodeLogger);

  ts.PerformanceDotting?.startAdvanced('updateErrorFile');
  if (process.env.watchMode !== 'true' && !projectConfig.xtsMode) {
    arkTSLinterDiagnostics.forEach((diagnostic: ts.Diagnostic) => {
      updateErrorFileCache(diagnostic);
    });
    timePrinterInstance.appendTime(ts.TimePhase.UPDATE_ERROR_FILE);
  }
  ts.PerformanceDotting?.stopAdvanced('updateErrorFile');
  timePrinterInstance.printTimes();
  ts.ArkTSLinterTimePrinter.destroyInstance();
}

function printArkTSLinterDiagnostic(diagnostic: ts.Diagnostic, errorCodeLogger?: Object | undefined): void {
  if (diagnostic.category === ts.DiagnosticCategory.Error && (isInOhModuleFile(diagnostic) || isEtsDeclFileInSdk(diagnostic))) {
    const originalCategory = diagnostic.category;
    diagnostic.category = ts.DiagnosticCategory.Warning;
    printDiagnostic(diagnostic);
    diagnostic.category = originalCategory;
    return;
  }
  printDiagnostic(diagnostic, ErrorCodeModule.LINTER, errorCodeLogger);
}

function isEtsDeclFileInSdk(diagnostics: ts.Diagnostic): boolean {
  if (diagnostics.file?.fileName === undefined) {
    return false;
  }
  return isInSDK(diagnostics.file.fileName) && diagnostics.file.fileName.endsWith('.ets');
}

function isInOhModuleFile(diagnostics: ts.Diagnostic): boolean {
  return (diagnostics.file !== undefined) &&
    ((diagnostics.file.fileName.indexOf('/oh_modules/') !== -1) || diagnostics.file.fileName.indexOf('\\oh_modules\\') !== -1);
}

export function isInSDK(fileName: string | undefined): boolean {
  if (projectConfig.etsLoaderPath === undefined || fileName === undefined) {
    return false;
  }
  const sdkPath = path.resolve(projectConfig.etsLoaderPath, '../../../');
  return path.resolve(fileName).startsWith(sdkPath);
}

export function getArkTSLinterMode(): ArkTSLinterMode {
  if (!partialUpdateConfig.executeArkTSLinter) {
    return ArkTSLinterMode.NOT_USE;
  }

  if (!partialUpdateConfig.standardArkTSLinter) {
    return ArkTSLinterMode.COMPATIBLE_MODE;
  }

  if (isStandardMode()) {
    return ArkTSLinterMode.STANDARD_MODE;
  }
  return ArkTSLinterMode.COMPATIBLE_MODE;
}

export function isStandardMode(): boolean {
  const STANDARD_MODE_COMPATIBLE_SDK_VERSION = 10;
  if (projectConfig &&
    projectConfig.compatibleSdkVersion &&
    projectConfig.compatibleSdkVersion >= STANDARD_MODE_COMPATIBLE_SDK_VERSION) {
    return true;
  }
  return false;
}

function getArkTSVersion(): ArkTSVersion {
  if (projectConfig.arkTSVersion === '1.0') {
    return ArkTSVersion.ArkTS_1_0;
  } else if (projectConfig.arkTSVersion === '1.1') {
    return ArkTSVersion.ArkTS_1_1;
  } else if (projectConfig.arkTSVersion !== undefined) {
    const arkTSVersionLogger = fastBuildLogger || logger;
    arkTSVersionLogger.warn('\u001b[33m' + 'ArkTS: Invalid ArkTS version\n');
  }

  if (partialUpdateConfig.arkTSVersion === '1.0') {
    return ArkTSVersion.ArkTS_1_0;
  } else if (partialUpdateConfig.arkTSVersion === '1.1') {
    return ArkTSVersion.ArkTS_1_1;
  } else if (partialUpdateConfig.arkTSVersion !== undefined) {
    const arkTSVersionLogger = fastBuildLogger || logger;
    arkTSVersionLogger.warn('\u001b[33m' + 'ArkTS: Invalid ArkTS version in metadata\n');
  }

  return ArkTSVersion.ArkTS_1_1;
}

enum TargetESVersion {
  ES2017 = 'ES2017',
  ES2021 = 'ES2021',
}

function getTargetESVersion(): TargetESVersion {
  const targetESVersion = projectConfig?.projectArkOption?.tscConfig?.targetESVersion;
  if (targetESVersion === 'ES2017') {
    return TargetESVersion.ES2017;
  } else if (targetESVersion === 'ES2021') {
    return TargetESVersion.ES2021;
  } else if (targetESVersion !== undefined) {
    const targetESVersionLogger = fastBuildLogger || logger;
    targetESVersionLogger.warn('\u001b[33m' + 'ArkTS: Invalid Target ES version\n');
  }
  return TargetESVersion.ES2021;
}

export function getMaxFlowDepth(): number {
  // The value of maxFlowDepth ranges from 2000 to 65535.
  let maxFlowDepth: number | undefined = projectConfig?.projectArkOption?.tscConfig?.maxFlowDepth;

  if (maxFlowDepth === undefined) {
    maxFlowDepth = MAX_FLOW_DEPTH_DEFAULT_VALUE;
  } else if (maxFlowDepth < MAX_FLOW_DEPTH_DEFAULT_VALUE || maxFlowDepth > MAX_FLOW_DEPTH_MAXIMUM_VALUE) {
    const maxFlowDepthLogger = fastBuildLogger || logger;
    maxFlowDepth = MAX_FLOW_DEPTH_DEFAULT_VALUE;
    maxFlowDepthLogger.warn('\u001b[33m' + 'ArkTS: Invalid maxFlowDepth for control flow analysis.' +
      `The value of maxFlowDepth ranges from ${MAX_FLOW_DEPTH_DEFAULT_VALUE} to ${MAX_FLOW_DEPTH_MAXIMUM_VALUE}.\n` +
      'If the modification does not take effect, set maxFlowDepth to the default value.');
  }
  return maxFlowDepth;
}

interface TargetESVersionLib {
  ES2017: string[],
  ES2021: string[],
}

const targetESVersionLib: TargetESVersionLib = {
  // When target is es2017, the lib is es2020.
  ES2017: ['ES2020'],
  ES2021: ['ES2021'],
};

function getTargetESVersionLib(): string[] {
  const targetESVersion = projectConfig?.projectArkOption?.tscConfig?.targetESVersion;
  if (targetESVersion === 'ES2017') {
    return targetESVersionLib.ES2017;
  } else if (targetESVersion === 'ES2021') {
    return targetESVersionLib.ES2021;
  } else if (targetESVersion !== undefined) {
    const targetESVersionLogger = fastBuildLogger || logger;
    targetESVersionLogger.warn('\u001b[33m' + 'ArkTS: Invalid Target ES version\n');
  }
  return targetESVersionLib.ES2021;
}

function initEtsStandaloneCheckerConfig(logger, config): void {
  fastBuildLogger = logger;
  if (config.packageManagerType === 'ohpm') {
    config.packageDir = 'oh_modules';
    config.packageJson = 'oh-package.json5';
  } else {
    config.packageDir = 'node_modules';
    config.packageJson = 'package.json';
  }
  if (config.aceModuleJsonPath && fs.existsSync(config.aceModuleJsonPath)) {
    process.env.compileMode = 'moduleJson';
  }
  Object.assign(projectConfig, config);
}

function resetEtsStandaloneCheckerConfig(beforeInitFastBuildLogger, beforeInitCompileMode: string): void {
  resetProjectConfig();
  resetEtsCheck();
  fastBuildLogger = beforeInitFastBuildLogger;
  process.env.compileMode = beforeInitCompileMode;
}

export function etsStandaloneChecker(entryObj, logger, projectConfig): void {
  releaseModuleResolutionCaches();
  const beforeInitFastBuildLogger = fastBuildLogger;
  const beforeInitCompileMode = process.env.compileMode;
  try {
    initEtsStandaloneCheckerConfig(logger, projectConfig);
    const rootFileNames: string[] = [];
    const resolveModulePaths: string[] = [];
    Object.values(entryObj).forEach((fileName: string) => {
      rootFileNames.push(path.resolve(fileName));
    });
    if (projectConfig.resolveModulePaths && Array.isArray(projectConfig.resolveModulePaths)) {
      resolveModulePaths.push(...projectConfig.resolveModulePaths);
    }
    const filterFiles: string[] = filterInput(rootFileNames);
    languageService = createLanguageService(filterFiles, resolveModulePaths);
    const timePrinterInstance = ts.ArkTSLinterTimePrinter.getInstance();
    timePrinterInstance.setArkTSTimePrintSwitch(false);
    timePrinterInstance.appendTime(ts.TimePhase.START);
    globalProgram.builderProgram = languageService.getBuilderProgram(/*withLinterProgram*/ true);
    globalProgram.program = globalProgram.builderProgram.getProgram();
    props = languageService.getProps();
    timePrinterInstance.appendTime(ts.TimePhase.GET_PROGRAM);
    collectFileToIgnoreDiagnostics(filterFiles);
    releaseModuleResolutionCaches();
    runArkTSLinter();
    const allDiagnostics: ts.Diagnostic[] = globalProgram.builderProgram
      .getSyntacticDiagnostics()
      .concat(globalProgram.builderProgram.getSemanticDiagnostics());
    globalProgram.builderProgram.emitBuildInfo(buildInfoWriteFile);

    allDiagnostics.forEach((diagnostic: ts.Diagnostic) => {
      printDiagnostic(diagnostic);
    });
    resetEtsStandaloneCheckerConfig(beforeInitFastBuildLogger, beforeInitCompileMode);
  } finally {
    releaseModuleResolutionCaches();
  }
}

export function resetEtsCheckTypeScript(): void {
  if (globalProgram.program) {
    globalProgram.program.releaseTypeChecker();
  }
  resetGlobalProgram();
  languageService = null;
}

export function resetEtsCheck(): void {
  releaseModuleResolutionCaches();
  cache = {};
  props = new Set();
  needReCheckForChangedDepUsers = false;
  hasSelfHealed = false;
  // Drop the per-build rotation mapping so a later HAR early read cannot reuse a stale mapping. The memo is kept: it
  // is keyed by the buildinfo identity (path, mtime, size), so it stays valid across builds.
  rotationMap.clear();
  rotationVanishedRoots = 0;
  resetEtsCheckTypeScript();
  allResolvedModules.clear();
  checkerResult.count = 0;
  warnCheckerResult.count = 0;
  resolvedModulesCache.clear();
  interopDeclNotFoundModules.clear();
  declFilesCache.clear();
  dollarCollection.clear();
  extendCollection.clear();
  newExtendCollection.clear();
  allSourceFilePaths.clear();
  allModuleIds.clear();
  filesBuildInfo.clear();
  fileExistsCache.clear();
  dirExistsCache.clear();
  moduleResolutionCache?.clear();
  targetESVersionChanged = false;
  obfuscationConfigChanged = false;
  fileToIgnoreDiagnostics = undefined;
  maxMemoryInServiceChecker = 0;
}

function performDeclarationMerging(inputDir: string, isByteCodeHar: boolean): void {
  const entryDeclarationFiles: string[] = [];
  const modulePath: string | undefined = projectConfig.modulePath;

  if (projectConfig.ohExports && projectConfig.ohExports.length > 0) {
    if (!modulePath) {
      logger.debug('modulePath is not set, skip declaration merging');
      return;
    }
    projectConfig.ohExports.forEach(element => {
      const declareFile = element.replace(modulePath, inputDir).replace(/\.(ets|ts)$/, '.d.$1');
      entryDeclarationFiles.push(declareFile);
    });
  } else {
    if (!modulePath) {
      logger.debug('modulePath is not set, skip declaration merging');
      return;
    }
    const pkgJsonPath = path.join(modulePath, 'oh-package.json5');
    if (!fs.existsSync(pkgJsonPath)) {
      logger.debug('oh-package.json5 not found, skip declaration merging');
      return;
    }
    try {
      const pkgContent = JSON5.parse(fs.readFileSync(pkgJsonPath, 'utf-8'));
      const mainField = pkgContent.main;
      if (!mainField) {
        logger.debug('main field not found in oh-package.json5, skip declaration merging');
        return;
      }
      const entryFileName = mainField.replace(/\.(ets|ts)$/, '.d.$1');
      const entryFilePath = path.join(inputDir, entryFileName);
      entryDeclarationFiles.push(entryFilePath);
    } catch (error) {
      logger.debug(`Failed to parse oh-package.json5: ${error.message}`);
      return;
    }
  }

  if (entryDeclarationFiles.length === 0) {
    logger.debug('No entry declaration files found for merging');
    return;
  }

  // Perform merging for all entry declaration files in one pass
  const projectPath = (projectConfig.byteCodeHar || projectConfig.compileShared)
    ? path.join(projectConfig.declaredFilesPath, '..')
    : projectConfig.cachePath;
  try {
    const { DeclarationMerger } = require('./declaration_merger');
    DeclarationMerger.mergeDeclarationFiles({
      entryFiles: entryDeclarationFiles,
      projectPath: projectPath,
      isByteCodeHar: isByteCodeHar,
      moduleRootPath: projectConfig.moduleRootPath,
      packageDir: projectConfig.packageDir,
      systemModules: systemModules
    });
  } catch (error) {
    logger.debug(`Failed to merge declaration files: ${error.message}`);
    throw error;
  } finally {
    // The declaration resolver can repopulate both caches after the checker phase.
    releaseModuleResolutionCaches();
  }
}
