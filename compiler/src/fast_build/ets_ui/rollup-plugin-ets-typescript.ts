/* eslint-disable complexity */
/* eslint-disable max-lines-per-function */
/*
 * Copyright (c) 2023-2025 Huawei Device Co., Ltd.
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

import { getDeclarationsDirectory } from '../../pre_define';

import ts from 'typescript';
import path from 'path';
import fs from 'fs';
import { createFilter } from '@rollup/pluginutils';
import MagicString from 'magic-string';
import nodeEvents from 'node:events';
import { withUIProgram, withUISnapshotChecker, getUIProgram } from '../../ui_snapshot/checker_scope';
import { addUIProgramSources, queueUIProgramUpdate, addedUIProgramFiles } from '../../ui_snapshot/add_program_sources';
import { getUISemantics, prepareUISemantics, deleteUISemantics, resetUISemantics } from '../../ui_snapshot/prepare_file_snapshot';
import { prepareUISyntaxSnapshot, restoreUISyntaxSnapshot } from '../../ui_snapshot/syntax_validation_snapshot';
import { uiValidationFacts } from '../../ui_snapshot/collect_validation_facts';

import {
  useUISemanticSnapshots,
  LogInfo,
  componentInfo,
  emitLogInfo,
  getTransformLog,
  genTemporaryPath,
  writeFileSync,
  getAllComponentsOrModules,
  writeCollectionFile,
  storedFileInfo,
  fileInfo,
  resourcesRawfile,
  differenceResourcesRawfile,
  CacheFile,
  genLoaderOutPathOfHar,
  harFilesRecord,
  resetUtils,
  getResolveModules,
  toUnixPath,
  getBelongModuleInfo,
  CurrentProcessFile
} from '../../utils';
import {
  preprocessExtend,
  preprocessNewExtend,
  validateUISyntax,
  propertyCollection,
  linkCollection,
  resetComponentCollection,
  componentCollection,
  resetValidateUiSyntax
} from '../../validate_ui_syntax';
import {
  clearUIStyleBlocks,
  releaseUITransformContext,
  processUISyntax,
  resetLog,
  transformLog,
  resetProcessUiSyntax
} from '../../process_ui_syntax';
import {
  projectConfig,
  abilityPagesFullPath,
  globalProgram,
  resetMain,
  globalModulePaths,
  processedAvailableNodes
} from '../../../main';
import {
  appComponentCollection,
  compilerOptions as etsCheckerCompilerOptions,
  obfuscationConfigChanged,
  resolveModuleNames,
  resolveTypeReferenceDirectives,
  resetEtsCheck,
  collectAllFiles,
  collectTscFiles,
  allModuleIds,
  resetEtsCheckTypeScript,
  maxMemoryInServiceChecker
} from '../../ets_checker';
import {
  CUSTOM_BUILDER_METHOD,
  GLOBAL_CUSTOM_BUILDER_METHOD,
  INNER_CUSTOM_BUILDER_METHOD,
  resetComponentMap,
  INNER_CUSTOM_LOCALBUILDER_METHOD,
  EXTEND_ATTRIBUTE,
  resetExtContent
} from '../../component_map';
import {
  kitTransformLog,
  processKitImport,
  isKitImportOrExportDeclaration,
  shouldSkipKitTypeSymbols,
  isKitTypeSymbol,
  resetKitImportLog
} from '../../process_kit_import';
import { getShouldEmitJs } from '../../utils';
import { getTsTransformResolver } from '../../ui_snapshot/ts_resolver_snapshot';
import {
  CompileEvent,
  createAndStartEvent,
  stopEvent,
  getHookEventFactory
} from '../../performance';
import { resetProcessComponentMember } from '../../process_component_member';
import {
  collectReservedNameForObf,
  mangleFilePath,
  resetObfuscation
} from '../ark_compiler/common/ob_config_resolver';
import {
  LazyImportOptions,
  processLazyImport,
  reExportNoCheckMode,
  updateImportDecl
} from '../../process_lazy_import';
import {
  createSourceFileReturnTransformers,
  collectModuleSourceFile
} from '../../process_module_source_file';
import arkoalaProgramTransform, { ArkoalaPluginOptions } from './arkoala-plugin';
import processStructComponentV2 from '../../process_struct_componentV2';
import { shouldETSOrTSFileTransformToJSWithoutRemove } from '../ark_compiler/utils';
import { isApiAvailableStatement } from '../system_api/api_check_utils';
import { isPointVersion, processAvailableStatement } from '../../process_available_statement';
import { MemoryMonitor } from '../meomry_monitor/rollup-plugin-memory-monitor';
import { MemoryDefine } from '../meomry_monitor/memory_define';
import { ModuleSourceFile } from '../ark_compiler/module/module_source_file';
import { ARKUI_SUBSYSTEM_CODE } from '../../../lib/hvigor_error_code/hvigor_error_info';
import { ProjectCollections } from 'arkguard';
import parseIntent from '../../userIntents_parser/parseUserIntents';
import { concatenateEtsOptions, getExternalComponentPaths } from '../../external_component_map';
import {
  expandAllImportPaths,
  getRealFilePath,
  shouldExpandImportDeclaration
} from '../../import_path_expand';
import {
  getCheckerlessImportPathExpandDataSource,
  getCheckerlessKitResolver,
  getCheckerlessLazyImportResolver,
  isEarlyReleaseCheckerEnabled,
  preprocessSourceFileForCheckerlessImport,
  registerCheckerlessImportHooks,
  initCheckerlessImportPreprocess,
  resetCheckerlessImportTransform
} from '../../checkerless_import_transform';
import { fileInfoCache } from '../../file_info_cache';
import { clearExtendBlockCache } from '../../scroll_container_size_check';
import { clearSnapshotGrowth, initializeSnapshotGrowth, InvalidCacheReason, trySnapshotGrowth } from '../../cache_relate_utils';

let switchTsAst: boolean = true;

const filter: any = createFilter(/(?<!\.d)\.(ets|ts)$/);

const shouldEmitJsFlagMap: Map<string, boolean> = new Map<string, boolean>();
let shouldDisableCache: boolean = false;
interface ShouldEnableDebugLineType {
  enableDebugLine: boolean;
}

export const ShouldEnableDebugLine: ShouldEnableDebugLineType = {
  enableDebugLine: false
};

let disableCacheOptions = {
  bundleName: 'default',
  entryModuleName: 'default',
  runtimeOS: 'default',
  resourceTableHash: 'default',
  etsLoaderVersion: 'default'
};

let globalReason: string | undefined;

registerCheckerlessImportHooks(() => ({
  expand: { shouldExpandImportDeclaration, getRealFilePath },
  kit: { isKitImportOrExportDeclaration, shouldSkipKitTypeSymbols, isKitTypeSymbol },
  lazy: { updateImportDecl }
}));

export function etsTransform() {
  const allFilesInHar: Map<string, string> = new Map();
  let cacheFile: { [fileName: string]: CacheFile };
  return {
    name: 'etsTransform',
    transform: transform,
    moduleParsed(moduleInfo: moduleInfoType): void {
      if (this.share.projectConfig.singleFileEmit && this.share.projectConfig.needCoverageInsert) {
        //ts coverage instrumentation
        this.share.sourceFile = ModuleSourceFile.getSourceFileById(moduleInfo.id);
      }
    },
    buildStart() {
      const hookEventFactory: CompileEvent = getHookEventFactory(this.share, 'etsTransform', 'buildStart');
      const eventEtsTransformBuildStart = createAndStartEvent(hookEventFactory, 'etsTransformBuildStart');
      globalReason = undefined;
      const judgeCacheShouldDisableInBS = createAndStartEvent(eventEtsTransformBuildStart, 'judgeCacheShouldDsiableInBS');
      judgeCacheShouldDisabled.call(this);
      stopEvent(judgeCacheShouldDisableInBS);
      fileInfoCache.setShare(this.share);
      if (process.env.compileMode === 'moduleJson') {
        cacheFile = this.cache.get('transformCacheFiles');
        storedFileInfo.addGlobalCacheInfo(this.cache.get('resourceListCacheInfo'),
          this.cache.get('resourceToFileCacheInfo'), cacheFile);
        if (this.cache.has('lastResourcesArr') && this.cache.has('lastResourcesForFiles')) {
          storedFileInfo.lastResourcesSet = new Set(this.cache.get('lastResourcesArr') ?? []);
          storedFileInfo.lastResourcesForFiles = this.cache.get('lastResourcesForFiles');
          storedFileInfo.hasResourcesCache = true;
        } else {
          storedFileInfo.lastResourcesSet = new Set<string>();
          storedFileInfo.lastResourcesForFiles = new Map();
          storedFileInfo.hasResourcesCache = false;
        }
        if (process.env.rawFileResource) {
          const rawfileResourceProcess = createAndStartEvent(eventEtsTransformBuildStart, 'rawfileResourceProcess');
          const collectRawfileResource = createAndStartEvent(rawfileResourceProcess, 'collectRawfileResource');
          resourcesRawfile(process.env.rawFileResource, storedFileInfo.resourcesArr);
          stopEvent(collectRawfileResource);
          const differenceRawfile = createAndStartEvent(rawfileResourceProcess, 'differenceRawfile'); 
          this.share.rawfilechanged = differenceResourcesRawfile(storedFileInfo.lastResourcesSet,
            storedFileInfo.resourcesArr, storedFileInfo.changedResourcesSet);
          stopEvent(differenceRawfile);
          stopEvent(rawfileResourceProcess);
        }
      }
      if (!!this.cache.get('enableDebugLine') !== projectConfig.enableDebugLine) {
        ShouldEnableDebugLine.enableDebugLine = true;
        globalReason = globalReason || InvalidCacheReason.ENABLE_DEBUG_LINE;
      }
      // Initialize the baseline of trggering GC by the maxMemory at the end of serviceChecker. 
      // In etsTransform plugin, if the memory after transforming a file exceeds the baseline,
      // trigger GC and update a new baseline.
      const TSMemoryInitializeBaseMemory = createAndStartEvent(eventEtsTransformBuildStart, 'TS_MemoryInitializeBaseMemory');
      ts.MemoryUtils.initializeBaseMemory(maxMemoryInServiceChecker);
      if (useUISemanticSnapshots()) {
        initializeSnapshotGrowth(this.share, maxMemoryInServiceChecker);
      }
      stopEvent(TSMemoryInitializeBaseMemory);
      stopEvent(eventEtsTransformBuildStart);
    },
    load(id: string) {
      let fileCacheInfo: fileInfo;
      const hookEventFactory: CompileEvent = getHookEventFactory(this.share, 'etsTransform', 'load');
      const eventEtsTransformLoad = createAndStartEvent(hookEventFactory, 'etsTransformLoad');
      if (this.cache.get('fileCacheInfo')) {
        fileCacheInfo = this.cache.get('fileCacheInfo')[path.resolve(id)];
      }
      // Exclude Component Preview page
      if (projectConfig.isPreview && !projectConfig.checkEntry && id.match(/(?<!\.d)\.(ets)$/)) {
        abilityPagesFullPath.add(path.resolve(id).toLowerCase());
        storedFileInfo.judgeShouldHaveEntryFiles(abilityPagesFullPath);
      }
      storedFileInfo.addFileCacheInfo(path.resolve(id), fileCacheInfo);
      storedFileInfo.setCurrentArkTsFile();
      stopEvent(eventEtsTransformLoad);
    },
    shouldInvalidCache(options) {
      const hookEventFactory: CompileEvent = getHookEventFactory(this.share, 'etsTransform', 'beforeBuildEnd');
      const eventEtsShouldInvalidCache = createAndStartEvent(hookEventFactory, 'etsTransformShouldInvalidCache');
      const fileName: string = path.resolve(options.id);
      let firstReason: string | undefined;
      const markInvalid = (reason: string): boolean => {
        if (firstReason === undefined) {
          firstReason = reason;
        }
        return true;
      };
      let shouldDisable: boolean = (shouldDisableCache && markInvalid(globalReason ?? InvalidCacheReason.SHOULD_DISABLE_CACHE)) ||
        (disableNonEntryFileCache(fileName) && markInvalid(InvalidCacheReason.NON_ENTRY_FILE)) ||
        (ShouldEnableDebugLine.enableDebugLine && markInvalid(InvalidCacheReason.ENABLE_DEBUG_LINE));
      if (process.env.compileMode === 'moduleJson') {
        const checkRawFileChangeEvent = createAndStartEvent(eventEtsShouldInvalidCache, 'checkRawFileChangeEvent');
        shouldDisable = shouldDisable ||
          (storedFileInfo.shouldInvalidFiles.has(fileName) && markInvalid(InvalidCacheReason.RESOURCE_INVALID)) ||
          (checkRawFileChange(fileName) && markInvalid(InvalidCacheReason.RAW_FILE_CHANGE));
        stopEvent(checkRawFileChangeEvent);
        if (cacheFile && cacheFile[fileName] && cacheFile[fileName].children.length) {
          for (let child of cacheFile[fileName].children) {
            const newTimeMs: number = fs.existsSync(child.fileName) ? fs.statSync(child.fileName).mtimeMs : -1;
            const getFileHashInShouldInvalidCache = createAndStartEvent(eventEtsShouldInvalidCache, 'getFileHashInShouldInvalidCache');
            let fileHash: string = '';
            try {
              fileHash = this.share?.getHashByFilePath ? this.share?.getHashByFilePath(child.fileName) : '';
            } catch (e) {
              stopEvent(getFileHashInShouldInvalidCache);
              shouldDisable = true;
              markInvalid(InvalidCacheReason.FRAMEWORK_INVALIDATED);
              break;
            }
            stopEvent(getFileHashInShouldInvalidCache);
            if (this.share?.getHashByFilePath && (fileHash !== child.hash || fileHash === '')) {
              shouldDisable = true;
              markInvalid(`${InvalidCacheReason.CHILDREN_HASH}`);
              break;
            } else if (!(this.share?.getHashByFilePath) && newTimeMs !== child.mtimeMs) {
              shouldDisable = true;
              markInvalid(`${InvalidCacheReason.CHILDREN_HASH}`);
              break;
            }
          }
        }
      }
      // If a file import an const enum object from other changed file, this file also need to be transformed.
      const checkRelateFilesToTransformEvent = createAndStartEvent(eventEtsShouldInvalidCache, 'checkRelateFilesToTransform&Collect');
      shouldDisable = shouldDisable || (checkRelateToConstEnum(options.id) && markInvalid(InvalidCacheReason.CONST_ENUM));
      stopEvent(checkRelateFilesToTransformEvent);
      if (!shouldDisable) {
        storedFileInfo.collectCachedFiles(fileName);
        if (useUISemanticSnapshots() && !obfuscationConfigChanged) {
          deleteUISemantics(fileName);
        }
      }
      const emittedReason: string = shouldDisable ?
        (firstReason ?? InvalidCacheReason.UNATTRIBUTED) :
        (obfuscationConfigChanged ? InvalidCacheReason.OBFUSCATION_CONFIG : InvalidCacheReason.CACHED);
      const reasonEvent = createAndStartEvent(eventEtsShouldInvalidCache, emittedReason);
      stopEvent(reasonEvent);
      stopEvent(eventEtsShouldInvalidCache);
      return shouldDisable || obfuscationConfigChanged;
    },
    beforeBuildEnd(): void {
      const hookEventFactory: CompileEvent = getHookEventFactory(this.share, 'etsTransform', 'beforeBuildEnd');
      const eventEtsTransformBeforeBuildEnd = createAndStartEvent(hookEventFactory, 'etsTransformBeforeBuildEnd');
      stopEvent(eventEtsTransformBeforeBuildEnd);
    },
    buildEnd(error?: Error): void {
      clearSnapshotGrowth(this.share);
      if (useUISemanticSnapshots()) {
        resetUISemantics();
        releaseUITransformContext();
        if (error) {
          parseIntent.clear();
        }
      }
      const fileToDelete: string[] = Array.from(CreateProgramMoment.deleteFileCollect);
      globalProgram.program.deleteProgramSourceFiles(fileToDelete);
      if (fileToDelete.length && useUISemanticSnapshots()) {
        globalProgram.program.releaseTypeChecker();
      }
      CreateProgramMoment.resetDeleteFiles();
      if (process.env.watchMode !== 'true' && !projectConfig.hotReload && !projectConfig.isPreview) {
        resetEtsCheckTypeScript();
        const allowGC: boolean = global && global.gc && typeof global.gc === 'function';
        if (allowGC && projectConfig.executeMode !== 'performance') {
          global.gc();
        }
      }
    },
    afterBuildEnd() {
      const hookEventFactory: CompileEvent = getHookEventFactory(this.share, 'etsTransform', 'afterBuildEnd');
      const eventEtsTransformAfterBuildEnd = createAndStartEvent(hookEventFactory, 'etsTransformafterBuildEnd');
      const harIntentDataObj: object = parseIntent.getHarData();
      if (parseIntent.intentData.length > 0 || parseIntent.isUpdateCompile || Object.keys(harIntentDataObj).length !== 0) {
        parseIntent.writeUserIntentJsonFile(harIntentDataObj, this.share);
      }
      // Copy the cache files in the compileArkTS directory to the loader_out directory
      if (projectConfig.compileHar && !projectConfig.byteCodeHar) {
        const compileHarNotByteCodeHar = createAndStartEvent(eventEtsTransformAfterBuildEnd, 'compileHarNotByteCodeHar');
        for (let moduleInfoId of allModuleIds.keys()) {
          const moduleInfo: Object = this.getModuleInfo(moduleInfoId);
          if (!moduleInfo && !moduleInfoId.match(/\.d\.e?ts$/)) {
            continue;
          }
          if (moduleInfoId && !moduleInfoId.match(new RegExp(projectConfig.packageDir)) &&
            !moduleInfoId.startsWith('\x00') &&
            path.resolve(moduleInfoId).startsWith(projectConfig.moduleRootPath + path.sep)) {
            let filePath: string = moduleInfoId;
            let metaInfo: Object;
            if (filePath.match(/\.d\.e?ts$/)) {
              metaInfo = getBelongModuleInfo(moduleInfoId, projectConfig.modulePathMap, projectConfig.projectRootPath);
            } else {
              metaInfo = moduleInfo.meta;
            }
            if (this.share.arkProjectConfig?.obfuscationMergedObConfig?.options?.enableFileNameObfuscation) {
              filePath = mangleFilePath(filePath);
            }

            const cacheFilePath: string = genTemporaryPath(filePath, projectConfig.moduleRootPath,
              process.env.cachePath, projectConfig, metaInfo);
            const buildFilePath: string = genTemporaryPath(filePath, projectConfig.moduleRootPath,
              projectConfig.buildPath, projectConfig, metaInfo, true);
            const recordInfo = MemoryMonitor.recordStage(MemoryDefine.SET_INCREMENTAL_FILE_IN_HAR);
            if (filePath.match(/\.e?ts$/)) {
              setIncrementalFileInHar(cacheFilePath, buildFilePath, allFilesInHar);
            } else {
              allFilesInHar.set(cacheFilePath, buildFilePath);
            }
            MemoryMonitor.stopRecordStage(recordInfo);
          }
        }

        allFilesInHar.forEach((buildFilePath, cacheFilePath) => {
          // if the ts or ets file code only contain interface, it doesn't have js file.
          if (fs.existsSync(cacheFilePath)) {
            const sourceCode: string = fs.readFileSync(cacheFilePath, 'utf-8');
            writeFileSync(buildFilePath, sourceCode);
          }
        });
        stopEvent(compileHarNotByteCodeHar);
      }
      shouldDisableCache = false;
      this.cache.set('disableCacheOptions', disableCacheOptions);
      if (useUISemanticSnapshots() || this.cache.get('earlyReleaseChecker') === true) {
        this.cache.set('earlyReleaseChecker', useUISemanticSnapshots());
      }
      this.cache.set('lastResourcesArr', new Set(storedFileInfo.resourcesArr));
      storedFileInfo.resourcesForFiles.forEach((value, key) => {
        storedFileInfo.lastResourcesForFiles.set(key, value);
      });
      this.cache.set('lastResourcesForFiles', new Map(storedFileInfo.lastResourcesForFiles));
      if (projectConfig.enableDebugLine) {
        this.cache.set('enableDebugLine', true);
      } else {
        this.cache.set('enableDebugLine', false);
      }
      storedFileInfo.clearCollectedInfo(this.cache);
      this.cache.set('transformCacheFiles', storedFileInfo.transformCacheFiles);
      stopEvent(eventEtsTransformAfterBuildEnd);
    },
    cleanUp(): void {
      resetMain();
      resetComponentMap();
      resetEtsCheck();
      resetEtsTransform();
      resetProcessComponentMember();
      resetProcessUiSyntax();
      resetUISemantics();
      resetUtils();
      resetValidateUiSyntax();
      resetObfuscation();
      parseIntent.clear();
      resetExtContent();
    }
  };
}

export function shouldEmitJsFlagById(id: string): boolean {
  return shouldEmitJsFlagMap.get(id);
}

// If a ArkTS file don't have @Entry decorator but it is entry file this time
function disableNonEntryFileCache(filePath: string): boolean {
  return storedFileInfo.buildStart && filePath.match(/(?<!\.d)\.(ets)$/) &&
    !storedFileInfo.wholeFileInfo[filePath].hasEntry &&
    storedFileInfo.shouldHaveEntry.includes(filePath);
}

function judgeCacheShouldDisabled(): void {
  for (const key in disableCacheOptions) {
    if (this.cache.get('disableCacheOptions') && this.share &&
      this.share.projectConfig && this.share.projectConfig[key] &&
      this.cache.get('disableCacheOptions')[key] !== this.share.projectConfig[key]) {
      if (key === 'resourceTableHash' && process.env.compileMode === 'moduleJson') {
        storedFileInfo.resourceTableChanged = true;
      } else if (!!projectConfig.uiTransformOptimization && key === 'bundleName' &&
        process.env.compileMode === 'moduleJson') {
        shouldDisableCache = false;
      } else if (!shouldDisableCache) {
        shouldDisableCache = true;
        globalReason = `${InvalidCacheReason.SHOULD_DISABLE_CACHE}: ${key}`;
      }
    }
    if (this.share && this.share.projectConfig && this.share.projectConfig[key]) {
      disableCacheOptions[key] = this.share.projectConfig[key];
    }
    storedFileInfo.judgeShouldHaveEntryFiles(abilityPagesFullPath);
  }
  // Invalidate the incremental cache once when the early-release-checker mode
  // toggles, so cached transform results never mix across modes.
  shouldDisableCache = shouldDisableCache ||
    (this.cache.get('earlyReleaseChecker') === true) !== useUISemanticSnapshots();
}


/**
 * Checks if a given file needs to be recompiled due to changes in raw resource files.
 * 
 * This function determines whether the specified file has dependencies on raw files
 * (resources) that have been modified since the last compilation. It checks against
 * a cache of stored file information and a set of changed resources.
 *
 * @param {string} file - The path or identifier of the file to check for recompilation need
 * @returns {boolean} Returns true if the file needs recompilation due to raw file changes,
 *                    false otherwise
 */
function checkRawFileChange(file: string): boolean {
  if (!storedFileInfo.hasResourcesCache) {
    return true;
  }
  if (!storedFileInfo.lastResourcesForFiles.has(file)) {
    return false;
  }
  for (const singleRawfiles of storedFileInfo.lastResourcesForFiles.get(file)) {
    if (storedFileInfo.changedResourcesSet.has(singleRawfiles)) {
      return true;
    }
  }
  return false;
}

interface EmitResult {
  outputText: string,
  sourceMapText: string,
}

export function getCompilerHost(): ts.CompilerHost {
  const compilerHost: ts.CompilerHost = ts.createCompilerHost(etsCheckerCompilerOptions);
  compilerHost.writeFile = (): void => {};
  compilerHost.resolveModuleNames = resolveModuleNames;
  compilerHost.getCurrentDirectory = (): string => process.cwd();
  compilerHost.getDefaultLibFileName = (options: ts.CompilerOptions): string => ts.getDefaultLibFilePath(options);
  compilerHost.resolveTypeReferenceDirectives = resolveTypeReferenceDirectives;
  return compilerHost;
}

let compilerHost: ts.CompilerHost = null;

if (!compilerHost) {
  compilerHost = getCompilerHost();
}


const arkoalaTsProgramCache: WeakMap<ts.Program, ts.Program> = new WeakMap();

function getArkoalaTsProgram(program: ts.Program): ts.Program {
  let extendedProgram = arkoalaTsProgramCache.get(program);
  if (!extendedProgram) {
    const pluginOptions: ArkoalaPluginOptions = {};
    // This is a stub for the interface generated by ts-patch.
    // Probably we can use the reported diagnostics in the output
    const pluginTransformExtras: Object = {
      diagnostics: [],
      addDiagnostic(): number {return 0},
      removeDiagnostic(): void {},
      ts: ts,
      library: 'typescript',
    };
    extendedProgram = arkoalaProgramTransform(program, compilerHost, pluginOptions, pluginTransformExtras);
    arkoalaTsProgramCache.set(program, extendedProgram);
  }
  return extendedProgram;
}

async function transform(code: string, id: string) {
  CurrentProcessFile.setIsProcessingFileETS(id);
  const hookEventFactory: CompileEvent = getHookEventFactory(this.share, 'etsTransform', 'transform');
  if (!filter(id)) {
    return null;
  }
  const preTransform = createAndStartEvent(hookEventFactory, 'preTransform');
  const recordInfo = MemoryMonitor.recordStage(MemoryDefine.STORED_FILE_INFO_TRANSFORM);
  storedFileInfo.collectTransformedFiles(path.resolve(id));
  MemoryMonitor.stopRecordStage(recordInfo);
  const logger = this.share.getLogger('etsTransform');
  const hvigorLogger = this.share.getHvigorConsoleLogger?.(ARKUI_SUBSYSTEM_CODE);
  stopEvent(preTransform);

  if (projectConfig.compileMode !== 'esmodule') {
    const eventEtsTransformForJsbundle = createAndStartEvent(hookEventFactory, 'transform for jsbundle');
    let compilerOptions = ts.readConfigFile(
      path.resolve(__dirname, '../../../tsconfig.json'), ts.sys.readFile).config.compilerOptions;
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
    compilerOptions.moduleResolution = 'nodenext';
    compilerOptions.module = 'es2020';
    const metaInfo: Object = this.getModuleInfo(id).metaInfo || {};
    const newContent: string = jsBundlePreProcess(code, id, this.getModuleInfo(id).isEntry, logger, hvigorLogger,
      metaInfo);
    const result: ts.TranspileOutput = ts.transpileModule(newContent, {
      compilerOptions: compilerOptions,
      fileName: id,
      transformers: { before: [processUISyntax(null, false, undefined, id, this.share, metaInfo)] }
    });

    resetCollection();
    if (transformLog && transformLog.errors.length && !projectConfig.ignoreWarning) {
      emitLogInfo(logger, getTransformLog(transformLog), true, id, hvigorLogger);
      resetLog();
    }

    stopEvent(eventEtsTransformForJsbundle);
    return {
      code: result.outputText,
      map: result.sourceMapText ? JSON.parse(result.sourceMapText) : new MagicString(code).generateMap()
    };
  }

  const eventEtsTransformForEsmodule = createAndStartEvent(hookEventFactory, 'transform for esmodule');
  const useCheckerlessImportTransform: boolean = isEarlyReleaseCheckerEnabled(this.share.projectConfig);
  let tsProgram: ts.Program = globalProgram.program;
  let targetSourceFile: ts.SourceFile | undefined = tsProgram.getSourceFile(id);

  if (useUISemanticSnapshots()) {
    return transformWithUISemanticSnapshot.call(this, code, id, tsProgram, targetSourceFile,
      eventEtsTransformForEsmodule, logger, hvigorLogger, useCheckerlessImportTransform);
  }

  // createProgram from the file which does not have corresponding ast from ets-checker's program
  // by those following cases:
  // 1. .ets/.ts imported by .js file with tsc's `allowJS` option is false.
  // 2. .ets/.ts imported by .js file with same name '.d.ts' file which is prior to .js by tsc default resolving
  if (!targetSourceFile) {
    const noSourceFileTask = createAndStartEvent(eventEtsTransformForEsmodule, 'noSourceFileTask', true);
    await processNoTargetSourceFile(id, code, eventEtsTransformForEsmodule);
    stopEvent(noSourceFileTask);
	const recordInfo = MemoryMonitor.recordStage(MemoryDefine.GLOBAL_PROGRAM_GET_CHECKER);
    // init TypeChecker to run binding

    const noSourceGetChecker = createAndStartEvent(eventEtsTransformForEsmodule, 'noSourceGetChecker');
    globalProgram.checker = tsProgram.getTypeChecker();
    globalProgram.strictChecker = tsProgram.getLinterTypeChecker();
    stopEvent(noSourceGetChecker);

    MemoryMonitor.stopRecordStage(recordInfo);
    targetSourceFile = tsProgram.getSourceFile(id)!;
    storedFileInfo.reUseProgram = false;

    const noSourceCollectFiles = createAndStartEvent(eventEtsTransformForEsmodule, 'noSourceCollectFiles');
    collectAllFiles(tsProgram);
    stopEvent(noSourceCollectFiles);
  } else {
    if (!storedFileInfo.reUseProgram) {
	  const recordInfo = MemoryMonitor.recordStage(MemoryDefine.GLOBAL_PROGRAM_GET_CHECKER);
    const noReuseProgramGetChecker = createAndStartEvent(eventEtsTransformForEsmodule, 'noReuseProgramGetChecker');
      globalProgram.checker = globalProgram.program.getTypeChecker();
      globalProgram.strictChecker = globalProgram.program.getLinterTypeChecker();
    stopEvent(noReuseProgramGetChecker);
      MemoryMonitor.stopRecordStage(recordInfo);
    }
    storedFileInfo.reUseProgram = true;
  }
  setPkgNameForFile(this.getModuleInfo(id));
  const metaInfo: Object = this.getModuleInfo(id).meta;
  ProjectCollections.projectWhiteListManager?.setCurrentCollector(id);
  const eventValidateEts = createAndStartEvent(eventEtsTransformForEsmodule, 'validateEts');
  validateEts(code, id, this.getModuleInfo(id).isEntry, logger, targetSourceFile, hvigorLogger, metaInfo,
    useCheckerlessImportTransform);
  if (useCheckerlessImportTransform) {
    validateTs(code, id, this.getModuleInfo(id).isEntry, logger, targetSourceFile, hvigorLogger);
  }
  stopEvent(eventValidateEts);
  const emitResult: EmitResult = { outputText: '', sourceMapText: '' };
  const writeFile: ts.WriteFileCallback = (fileName: string, data: string) => {
    if (/.map$/.test(fileName)) {
      emitResult.sourceMapText = data;
    } else {
      emitResult.outputText = data;
    }
  };

  // close `noEmit` to make invoking emit() effective.
  tsProgram.getCompilerOptions().noEmit = false;
  const lazyImportOptions: LazyImportOptions = {
    autoLazyImport: this.share.projectConfig?.autoLazyImport ?? false,
    reExportCheckMode: this.share.projectConfig?.reExportCheckMode ?? reExportNoCheckMode,
    autoLazyFilter: this.share.projectConfig?.autoLazyFilter ?? {}
  };
  // use `try finally` to restore `noEmit` when error thrown by `processUISyntax` in preview mode
  const eventShouldEmitJs = createAndStartEvent(eventEtsTransformForEsmodule, 'shouldEmitJs');
  const shouldEmitJsFlag: boolean = getShouldEmitJs(targetSourceFile);
  shouldEmitJsFlagMap.set(id, shouldEmitJsFlag);
  stopEvent(eventShouldEmitJs);
  let transformResult: ts.TransformationResult<ts.SourceFile> = null;
  try {
    const eventTsProgramEmit = createAndStartEvent(eventEtsTransformForEsmodule, 'tsProgramEmit');
    const recordInfo = MemoryMonitor.recordStage(MemoryDefine.GLOBAL_PROGRAM_UI_KIT);
    if (projectConfig.useArkoala) {
      tsProgram = getArkoalaTsProgram(tsProgram);
      targetSourceFile = tsProgram.getSourceFile(id);
    }
    const importPathExpandChecker = CurrentProcessFile.getChecker();
    if (shouldEmitJsFlag) {
      const eventEmit = createAndStartEvent(eventTsProgramEmit, 'emit');
      const uiKitrecordInfo = MemoryMonitor.recordStage(MemoryDefine.GLOBAL_PROGRAM_UI_KIT);
      const [captureSourceFile, restoreSourceFile] = createSourceFileReturnTransformers();
      tsProgram.emit(targetSourceFile, writeFile, undefined, undefined,
        {
          before: [
            processUISyntax(null, false, eventEmit, id, this.share, metaInfo),
            expandAllImportPaths(importPathExpandChecker, this, eventEmit),
            captureSourceFile,
            processKitImport(id, metaInfo, eventEmit),
            processLazyImport(metaInfo, eventEmit, lazyImportOptions),
            collectModuleSourceFile(id, metaInfo, eventEmit),
            restoreSourceFile,
            collectReservedNameForObf(this.share.arkProjectConfig?.obfuscationMergedObConfig,
              shouldETSOrTSFileTransformToJSWithoutRemove(id, projectConfig, metaInfo), eventEmit)
          ]
        }
      );
      MemoryMonitor.stopRecordStage(uiKitrecordInfo);
      stopEvent(eventEmit);
    } else {
      const uiKitrecordInfo = MemoryMonitor.recordStage(MemoryDefine.GLOBAL_PROGRAM_UI_KIT);
      const eventTransformNodes = createAndStartEvent(eventTsProgramEmit, 'transformNodes');
      const emitResolver: ts.EmitResolver | undefined = CurrentProcessFile.getChecker()?.getEmitResolver(outFile(tsProgram.getCompilerOptions()) ?
        undefined : targetSourceFile, undefined);
      transformResult = ts.transformNodes(emitResolver, tsProgram.getEmitHost?.(), ts.factory,
        tsProgram.getCompilerOptions(), [targetSourceFile],
        [processUISyntax(null, false, eventTransformNodes, id, this.share, metaInfo),
          expandAllImportPaths(importPathExpandChecker, this, eventTransformNodes),
          processKitImport(id, metaInfo, eventTransformNodes),
          processLazyImport(metaInfo, eventTransformNodes, lazyImportOptions),
          collectModuleSourceFile(id, metaInfo, eventTransformNodes),
          collectReservedNameForObf(this.share.arkProjectConfig?.obfuscationMergedObConfig,
            shouldETSOrTSFileTransformToJSWithoutRemove(id, projectConfig, metaInfo), eventTransformNodes)], false);
      stopEvent(eventTransformNodes);
      MemoryMonitor.stopRecordStage(uiKitrecordInfo);
    }
    stopEvent(eventTsProgramEmit);
    MemoryMonitor.stopRecordStage(recordInfo);
  } finally {
    // restore `noEmit` to prevent tsc's watchService emitting automatically.
    tsProgram.getCompilerOptions().noEmit = true;
  }
  const eventmemoryUtils = createAndStartEvent(eventEtsTransformForEsmodule, 'TSMemoryUtilsGC');
  ts.MemoryUtils.tryGC();
  stopEvent(eventmemoryUtils);
  resetCollection();
  processStructComponentV2.resetStructMapInEts();
  if (((transformLog && transformLog.errors.length) || (kitTransformLog && kitTransformLog.errors.length)) &&
    !projectConfig.ignoreWarning) {
    emitLogInfo(logger, getTransformLog(kitTransformLog), true, id);
    emitLogInfo(logger, getTransformLog(transformLog), true, id, hvigorLogger);
    resetLog();
    resetKitImportLog();
  }

  const result = shouldEmitJsFlag ? {
    code: emitResult.outputText,
    // Use magicString to generate sourceMap because of Typescript do not emit sourceMap in some cases
    map: emitResult.sourceMapText ? JSON.parse(emitResult.sourceMapText) : new MagicString(code).generateMap(),
    meta: {
      shouldEmitJs: true
    }
  } : switchTsAst ? {
    meta: {
      tsAst: transformResult.transformed[0]
    }
  } : printSourceFile(transformResult.transformed[0], eventEtsTransformForEsmodule);

  stopEvent(eventEtsTransformForEsmodule);
  return result;
}

function queueMissingUIProgramUpdate(rollup: { share: Object }, program: ts.Program, id: string, code: string,
  parentEvent: CompileEvent): Promise<void> {
  return queueUIProgramUpdate(program, id, code, (roots): void => {
    const event = createAndStartEvent(parentEvent, 'updateUIProgramBatch');
    try {
      const { added, invalidateSnapshots } = addUIProgramSources(program, roots, CreateProgramMoment.deleteFileCollect);
      if (invalidateSnapshots) {
        resetUISemantics();
        initCheckerlessImportPreprocess(rollup);
      }
      if (added.length) {
        collectTscFiles(program, rollup.share, added);
      }
    } finally {
      stopEvent(event);
    }
  });
}

async function transformWithUISemanticSnapshot(code: string, id: string, tsProgram: ts.Program, targetSourceFile: ts.SourceFile | undefined,
  eventEtsTransformForEsmodule: CompileEvent, logger: Object, hvigorLogger: Object | undefined,
  useCheckerlessImportTransform: boolean): Promise<ReturnType<typeof transformPreparedUISource>> {
  try {
    if (!targetSourceFile || (CreateProgramMoment.deleteFileCollect.has(targetSourceFile.fileName) &&
      targetSourceFile.text !== code)) {
      await queueMissingUIProgramUpdate(this, tsProgram, id, code, eventEtsTransformForEsmodule);
      // Other file transforms can run while this one waits for its batch.
      CurrentProcessFile.setIsProcessingFileETS(id);
      targetSourceFile = tsProgram.getSourceFile(id);
      if (!targetSourceFile) {
        throw new Error('UI Program did not load: ' + id);
      }
    }
    const source = targetSourceFile;
    const getFileChecker = (): ts.TypeChecker =>
      source.fileName.endsWith('.ets') ? tsProgram.getLinterTypeChecker() : tsProgram.getTypeChecker();
    if (!getUISemantics(source)) {
      preprocessSourceFileForCheckerlessImport(tsProgram, source);
      const meta = this.getModuleInfo(id).meta;
      prepareUISemantics(source, getFileChecker(), uiValidationFacts,
        (source, visit) => prepareUISyntaxSnapshot(source, tsProgram, () => meta, this.share, visit), tsProgram);
    }
    return withUIProgram(tsProgram, () => transformPreparedUISource.call(this, code, id, tsProgram, source,
      eventEtsTransformForEsmodule, logger, hvigorLogger, useCheckerlessImportTransform), getFileChecker);
  } catch (error) {
    clearUIStyleBlocks();
    resetCollection();
    processStructComponentV2.resetStructMapInEts();
    throw error;
  } finally {
    deleteUISemantics(id);
    releaseUITransformContext();
    transformLog.sourceFile = undefined;
  }
}

function transformPreparedUISource(code: string, id: string, program: ts.Program, source: ts.SourceFile,
  parentEvent: CompileEvent, logger: Object, hvigorLogger: Object | undefined, useCheckerlessImportTransform: boolean) {
  setPkgNameForFile(this.getModuleInfo(id));
  const metaInfo: Object = this.getModuleInfo(id).meta;
  ProjectCollections.projectWhiteListManager?.setCurrentCollector(id);
  const validationEvent = createAndStartEvent(parentEvent, 'validateEts');
  validateEts(code, id, this.getModuleInfo(id).isEntry, logger, source, hvigorLogger, metaInfo);
  stopEvent(validationEvent);

  const shouldEmitEvent = createAndStartEvent(parentEvent, 'shouldEmitJs');
  const shouldEmitJs = getShouldEmitJs(source);
  shouldEmitJsFlagMap.set(id, shouldEmitJs);
  stopEvent(shouldEmitEvent);
  const emitted: EmitResult = { outputText: '', sourceMapText: '' };
  const transformed = emitUISnapshotSource.call(this, program, source, id, metaInfo, parentEvent,
    useCheckerlessImportTransform, shouldEmitJs, emitted);

  const gcEvent = createAndStartEvent(parentEvent, 'TSMemoryUtilsGC');
  trySnapshotGrowth(this.share);
  stopEvent(gcEvent);
  resetCollection();
  processStructComponentV2.resetStructMapInEts();
  if (((transformLog && transformLog.errors.length) || (kitTransformLog && kitTransformLog.errors.length)) &&
    !projectConfig.ignoreWarning) {
    emitLogInfo(logger, getTransformLog(kitTransformLog), true, id);
    emitLogInfo(logger, getTransformLog(transformLog), true, id, hvigorLogger);
    resetLog();
    resetKitImportLog();
  }

  const result = shouldEmitJs ? {
    code: emitted.outputText,
    map: emitted.sourceMapText ? JSON.parse(emitted.sourceMapText) : new MagicString(code).generateMap(),
    meta: { shouldEmitJs: true }
  } : switchTsAst ? { meta: { tsAst: transformed.transformed[0] } } : printSourceFile(transformed.transformed[0], parentEvent);
  stopEvent(parentEvent);
  return result;
}

function createSnapshotTransformerList(id: string, metaInfo: Object, useCheckerlessImportTransform: boolean) {
  const config = this.share.projectConfig;
  const lazyOptions: LazyImportOptions = {
    autoLazyImport: config?.autoLazyImport ?? false,
    reExportCheckMode: config?.reExportCheckMode ?? reExportNoCheckMode,
    autoLazyFilter: config?.autoLazyFilter ?? {}
  };
  const checker = useCheckerlessImportTransform ? undefined : CurrentProcessFile.getChecker();
  const dataSource = useCheckerlessImportTransform ? getCheckerlessImportPathExpandDataSource() : undefined;
  const kitResolver = getCheckerlessKitResolver();
  const lazyResolver = getCheckerlessLazyImportResolver();
  return (event: CompileEvent, sourceFileHooks?: ReturnType<typeof createSourceFileReturnTransformers>) => [
    processUISyntax(null, false, event, id, this.share, metaInfo) as ts.TransformerFactory<ts.SourceFile>,
    expandAllImportPaths(checker, this, event, dataSource),
    ...(sourceFileHooks ? [sourceFileHooks[0]] : []),
    processKitImport(id, metaInfo, event, kitResolver),
    processLazyImport(metaInfo, event, lazyOptions, lazyResolver),
    collectModuleSourceFile(id, metaInfo, event),
    ...(sourceFileHooks ? [sourceFileHooks[1]] : []),
    collectReservedNameForObf(this.share.arkProjectConfig?.obfuscationMergedObConfig,
      shouldETSOrTSFileTransformToJSWithoutRemove(id, projectConfig, metaInfo), event)
  ];
}

function createSnapshotEmitWriter(emitted: EmitResult): ts.WriteFileCallback {
  return (name, data) => {
    if (/.map$/.test(name)) {
      emitted.sourceMapText = data;
    } else {
      emitted.outputText = data;
    }
  };
}

function emitUISnapshotSource(program: ts.Program, source: ts.SourceFile, id: string, metaInfo: Object,
  parentEvent: CompileEvent, useCheckerlessImportTransform: boolean, shouldEmitJs: boolean,
  emitted: EmitResult): ts.TransformationResult<ts.SourceFile> | undefined {
  program.getCompilerOptions().noEmit = false;
  try {
    const emitEvent = createAndStartEvent(parentEvent, 'tsProgramEmit');
    const recordInfo = MemoryMonitor.recordStage(MemoryDefine.GLOBAL_PROGRAM_UI_KIT);
    if (projectConfig.useArkoala) {
      program = getArkoalaTsProgram(program);
      source = program.getSourceFile(id);
    }
    const transformers = createSnapshotTransformerList.call(this, id, metaInfo, useCheckerlessImportTransform);
    let transformed: ts.TransformationResult<ts.SourceFile> | undefined;
    if (shouldEmitJs) {
      const event = createAndStartEvent(emitEvent, 'emit');
      const stage = MemoryMonitor.recordStage(MemoryDefine.GLOBAL_PROGRAM_UI_KIT);
      const before = transformers(event, createSourceFileReturnTransformers());
      program.emit(source, createSnapshotEmitWriter(emitted), undefined, undefined, { before, useUIEmitSnapshot: true });
      MemoryMonitor.stopRecordStage(stage);
      stopEvent(event);
    } else {
      const stage = MemoryMonitor.recordStage(MemoryDefine.GLOBAL_PROGRAM_UI_KIT);
      const event = createAndStartEvent(emitEvent, 'transformNodes');
      const options = program.getCompilerOptions();
      const snapshot = !projectConfig.useArkoala && id.endsWith('.ets') === source.fileName.endsWith('.ets') ?
        getUISemantics(source) : undefined;
      const resolver = snapshot ? getTsTransformResolver(program, snapshot, () => {
        const checker = id.endsWith('.ets') ? program.getLinterTypeChecker() : program.getTypeChecker();
        return checker.getEmitResolver(outFile(options) ? undefined : source, undefined);
      }) : CurrentProcessFile.getChecker()?.getEmitResolver(outFile(options) ? undefined : source, undefined);
      transformed = ts.transformNodes(resolver, program.getEmitHost?.(), ts.factory, options, [source], transformers(event), false);
      stopEvent(event);
      MemoryMonitor.stopRecordStage(stage);
    }
    stopEvent(emitEvent);
    MemoryMonitor.stopRecordStage(recordInfo);
    return transformed;
  } finally {
    program.getCompilerOptions().noEmit = true;
  }
}

async function processNoTargetSourceFile(id: string, code: string, parentEvent?: CompileEvent): Promise<void> {
  const eventNoSourceFileRebuildProgram = createAndStartEvent(parentEvent, 'noSourceFileRebuildProgram');
  if (storedFileInfo.isFirstBuild && storedFileInfo.changeFiles.length) {
    const eventFirstBuildCreateProgram = createAndStartEvent(eventNoSourceFileRebuildProgram, 'eventFirstBuildCreateProgram');
    storedFileInfo.newTsProgram = ts.createProgram(storedFileInfo.changeFiles, etsCheckerCompilerOptions, compilerHost);
    stopEvent(eventFirstBuildCreateProgram);
    const changeFilesNum: number = storedFileInfo.changeFiles?.length ?? 0;
    const firstBuildChangeFilesEvent = createAndStartEvent(eventNoSourceFileRebuildProgram, `firstBuildChangeFilesEvent${changeFilesNum}`);
    storedFileInfo.isFirstBuild = false;
    stopEvent(firstBuildChangeFilesEvent);
  }
  const eventBlock = createAndStartEvent(eventNoSourceFileRebuildProgram, 'block', true);
  await CreateProgramMoment.block(id, code, eventNoSourceFileRebuildProgram);
  stopEvent(eventBlock);
  const eventRelease = createAndStartEvent(eventNoSourceFileRebuildProgram, 'release');
  CreateProgramMoment.release(id);
  stopEvent(eventRelease);

  const initProcessingFilesEvent = createAndStartEvent(eventNoSourceFileRebuildProgram, 'initProcessingFiles');
  globalProgram.program.initProcessingFiles();
  stopEvent(initProcessingFilesEvent);

  for (const root of CreateProgramMoment.getRoots(id, code)) {
    if (!globalProgram.program.getSourceFile(root.id)) {
      const createRootSourceEvent = createAndStartEvent(eventNoSourceFileRebuildProgram, 'createRootSourceEvent');
      const newSourceFile: ts.SourceFile = ts.createSourceFile(root.id, root.code, etsCheckerCompilerOptions.target,
        true, undefined, etsCheckerCompilerOptions);
      stopEvent(createRootSourceEvent);
      newSourceFile.originalFileName = newSourceFile.fileName;
      newSourceFile.resolvedPath = root.id;
      newSourceFile.path = root.id;
      const importModulesEvent = createAndStartEvent(eventNoSourceFileRebuildProgram, 'importModulesEvent');
      globalProgram.program.processImportedModules(newSourceFile, true);
      stopEvent(importModulesEvent);
      const setSourceFilesEvent = createAndStartEvent(eventNoSourceFileRebuildProgram, 'setSourceFilesEvent');
      globalProgram.program.setProgramSourceFiles(newSourceFile);
      stopEvent(setSourceFilesEvent);
      CreateProgramMoment.deleteFileCollect.add(newSourceFile.fileName);
    }
  }

  const processingFiles: ts.SourceFile[] = globalProgram.program.getProcessingFiles();
  const processingFilesNum: number = processingFiles?.length ?? 0;
  const processingFilesNumEvent = createAndStartEvent(eventNoSourceFileRebuildProgram, `processingFilesNumEvent${processingFilesNum}`);
  stopEvent(processingFilesNumEvent);
  if (processingFiles) {
    processingFiles.forEach(file => {
      if (!globalProgram.program.getSourceFiles().includes(file.fileName)) {
        CreateProgramMoment.deleteFileCollect.add(file.fileName);
      }
      const setProcessingSourceFileEvent = createAndStartEvent(eventNoSourceFileRebuildProgram, 'setProcessingSourceFileEvent');
      globalProgram.program.setProgramSourceFiles(file);
      stopEvent(setProcessingSourceFileEvent);
    });
  }

  const TSRefreshTypeChecker = createAndStartEvent(eventNoSourceFileRebuildProgram, 'TSRefreshTypeChecker');
  globalProgram.program.refreshTypeChecker();
  stopEvent(TSRefreshTypeChecker);

  stopEvent(eventNoSourceFileRebuildProgram);
}

function printSourceFile(sourceFile: ts.SourceFile, parentEvent: CompileEvent): string | null {
  if (sourceFile) {
    const eventPrintNode = createAndStartEvent(parentEvent, 'printNode');
    const printer: ts.Printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });
    const sourceCode: string = printer.printNode(ts.EmitHint.Unspecified, sourceFile, sourceFile);
    stopEvent(eventPrintNode);
    return sourceCode;
  }
  return null;
}

function outFile(options: ts.CompilerOptions): string {
  return options.outFile || options.out;
}

function setPkgNameForFile(moduleInfo: Object): void {
  if (moduleInfo && moduleInfo.meta && moduleInfo.meta.pkgName) {
    storedFileInfo.getCurrentArkTsFile().pkgName = moduleInfo.meta.pkgName;
  }
}

function validateEts(code: string, id: string, isEntry: boolean, logger: Object, sourceFile: ts.SourceFile, 
  hvigorLogger: Object | undefined = undefined, metaInfo: Object = undefined,
  useCheckerlessImportTransform: boolean = false): void {
  if (useUISemanticSnapshots()) {
    if (/\.ets$/.test(id)) {
      clearCollection();
    }
    const fileQuery = isEntry && !abilityPagesFullPath.has(path.resolve(id).toLowerCase()) ? '?entry' : '';
    const log = withUISnapshotChecker(() => restoreUISyntaxSnapshot(sourceFile, getUIProgram() ?? globalProgram.program, fileQuery));
    if (log.length && !projectConfig.ignoreWarning) {
      emitLogInfo(logger, log, true, id, hvigorLogger);
    }
    return;
  }
  if (/\.ets$/.test(id)) {
    clearCollection();
    const fileQuery: string = isEntry && !abilityPagesFullPath.has(path.resolve(id).toLowerCase()) ? '?entry' : '';
    const log: LogInfo[] = validateUISyntax(code, code, id, fileQuery, sourceFile, useCheckerlessImportTransform);
    parseIntent.collectIntentFactsFromSourceFile(sourceFile, id, log, metaInfo);
    if (log.length && !projectConfig.ignoreWarning) {
      emitLogInfo(logger, log, true, id, hvigorLogger);
    }
  }
}

function validateTs(code: string, id: string, isEntry: boolean, logger: Object,
  sourceFile: ts.SourceFile, hvigorLogger: Object | undefined = undefined): void {
  if (!/\.ts$/.test(id) || /\.d\.ts$/.test(id)) {
    return;
  }
  if (!code || !code.includes('.apiAvailable')) {
    return;
  }
  if (isPointVersion(projectConfig.originCompatibleSdkVersion)) {
    return;
  }
  if (!sourceFile) {
    return;
  }
  cacheAvailableNodes(sourceFile);
}

function cacheAvailableNodes(node: ts.Node): void {
  if (!processedAvailableNodes) {
    return;
  }
  if (isApiAvailableStatement(node)) {
    const key: string = node.getSourceFile().fileName + '_' + node.pos + '_' + node.end;
    if (!processedAvailableNodes.has(key)) {
      const result = processAvailableStatement(node);
      if (result !== undefined) {
        processedAvailableNodes.set(key, result);
      }
    }
  }
  ts.forEachChild(node, cacheAvailableNodes);
}

function jsBundlePreProcess(code: string, id: string, isEntry: boolean, logger: Object,
  hvigorLogger: Object | undefined = undefined, metaInfo: Object = {}): string {
  if (/\.ets$/.test(id)) {
    clearCollection();
    let content = preprocessExtend(code);
    content = preprocessNewExtend(content);
    const fileQuery: string = isEntry && !abilityPagesFullPath.has(path.resolve(id).toLowerCase()) ? '?entry' : '';
    const sourceFile: ts.SourceFile =
      ts.createSourceFile(id, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.ETS);
    const log: LogInfo[] = validateUISyntax(code, content, id, fileQuery, sourceFile);
    parseIntent.collectIntentFactsFromSourceFile(sourceFile, id, log, metaInfo);
    if (log.length && !projectConfig.ignoreWarning) {
      emitLogInfo(logger, log, true, id, hvigorLogger);
    }
    return content;
  }
  return code;
}

function clearCollection(): void {
  componentCollection.customComponents.clear();
  CUSTOM_BUILDER_METHOD.clear();
  INNER_CUSTOM_LOCALBUILDER_METHOD.clear();
  GLOBAL_CUSTOM_BUILDER_METHOD.clear();
  INNER_CUSTOM_BUILDER_METHOD.clear();
  storedFileInfo.getCurrentArkTsFile().compFromDETS.clear();
  storedFileInfo.getCurrentArkTsFile().recycleComponents.clear();
}

function resetCollection() {
  componentInfo.id = 0;
  propertyCollection.clear();
  linkCollection.clear();
  EXTEND_ATTRIBUTE.clear();
  clearExtendBlockCache();
  storedFileInfo.getCurrentArkTsFile().reuseComponentsV2.clear();
  resetComponentCollection();
  storedFileInfo.hasLocalBuilderInFile = false;
  storedFileInfo.hasAttributeExtension = false;
}

function resetEtsTransform(): void {
  resetCheckerlessImportTransform();
  ShouldEnableDebugLine.enableDebugLine = false;
  projectConfig.ignoreWarning = false;
  projectConfig.widgetCompile = false;
  compilerHost = null;
  globalReason = undefined;
  disableCacheOptions = {
    bundleName: 'default',
    entryModuleName: 'default',
    runtimeOS: 'default',
    resourceTableHash: 'default',
    etsLoaderVersion: 'default'
  };
}

function findArkoalaRoot(): string {
  let arkoalaSdkRoot: string;
  if (process.env.ARKOALA_SDK_ROOT) {
    arkoalaSdkRoot = process.env.ARKOALA_SDK_ROOT;
    if (!isDir(arkoalaSdkRoot)) {
      throw new Error('Arkoala SDK not found in ' + arkoalaSdkRoot);
    }
  } else {
    const arkoalaPossiblePaths: string[] = globalModulePaths.map(dir => path.join(dir, '../../arkoala'));
    arkoalaSdkRoot = arkoalaPossiblePaths.find(possibleRootDir => isDir(possibleRootDir)) ?? '';
    if (!arkoalaSdkRoot) {
      throw new Error('Arkoala SDK not found in ' + arkoalaPossiblePaths.join(';'));
    }
  }

  return arkoalaSdkRoot;
}

function isDir(filePath: string): boolean {
  try {
    let stat: fs.Stats = fs.statSync(filePath);
    return stat.isDirectory();
  } catch (e) {
    return false;
  }
}

function setIncrementalFileInHar(cacheFilePath: string, buildFilePath: string, allFilesInHar: Map<string, string>): void {
  if (cacheFilePath.match(/\.d.e?ts$/)) {
    allFilesInHar.set(cacheFilePath, buildFilePath);
    return;
  }
  let extName = projectConfig.useTsHar ? '.ts' : '.js';
  allFilesInHar.set(cacheFilePath.replace(/\.ets$/, '.d.ets').replace(/\.ts$/, '.d.ts'),
    buildFilePath.replace(/\.ets$/, '.d.ets').replace(/\.ts$/, '.d.ts'));
  allFilesInHar.set(cacheFilePath.replace(/\.e?ts$/, extName), buildFilePath.replace(/\.e?ts$/, extName));
}

function checkRelateToConstEnum(id: string): boolean {
  let tsProgram: ts.Program = globalProgram.builderProgram;
  let targetSourceFile: ts.SourceFile | undefined = tsProgram ? tsProgram.getSourceFile(id) : undefined;
  if (!targetSourceFile) {
    return false;
  }
  if (!tsProgram.isFileUpdateInConstEnumCache) {
    return false;
  }
  return tsProgram.isFileUpdateInConstEnumCache(targetSourceFile);
}

interface moduleInfoType {
  id: string;
};

interface optionsType {
  id: string;
};

interface newSourceFileType {
  id: string;
  code: string;
};

class CreateProgramMoment {
  static transFileCollect: Set<string> = new Set();
  static awaitFileCollect: Set<string> = new Set();
  static deleteFileCollect: Set<string> = addedUIProgramFiles;
  static moduleParsedFileCollect: Set<string> = new Set();
  static promise: Promise<void> = undefined;
  static emitter = undefined;
  static roots: Map<string, string> = new Map();

  static init(): void {
    if (CreateProgramMoment.promise) {
      return;
    }
    const commonDtsPath: string = path.resolve(getDeclarationsDirectory(), 'common.d.ts');
    CreateProgramMoment.roots.set(commonDtsPath, fs.readFileSync(commonDtsPath, 'utf-8'));
    CreateProgramMoment.emitter = new nodeEvents.EventEmitter();
    CreateProgramMoment.promise = new Promise<void>(resolve => {
      CreateProgramMoment.emitter.on('checkPrefCreateProgramId', () => {
        if (CreateProgramMoment.awaitFileCollect.size + CreateProgramMoment.moduleParsedFileCollect.size ===
          CreateProgramMoment.transFileCollect.size) {
          resolve();
        }
      });
    });
  }

  static getPlugin() {
    return {
      name: 'createProgramPlugin',
      load: {
        order: 'pre',
        handler(id: string): void {
          CreateProgramMoment.transFileCollect.add(id);
        }
      },

      moduleParsed(moduleInfo: moduleInfoType): void {
        CreateProgramMoment.moduleParsedFileCollect.add(moduleInfo.id);
        CreateProgramMoment.emitter?.emit('checkPrefCreateProgramId');
      },
      cleanUp(): void {
        shouldEmitJsFlagMap.clear();
        CreateProgramMoment.reset();
      }
    };
  }

  static async block(id: string, code: string, parentEvent?: CompileEvent): Promise<void> {
    const initInBlock = createAndStartEvent(parentEvent, 'initInBlock');
    CreateProgramMoment.init();
    stopEvent(initInBlock);
    CreateProgramMoment.awaitFileCollect.add(id);
    CreateProgramMoment.roots.set(id, code);
    const emitInBlock = createAndStartEvent(parentEvent, 'emitInBlock');
    CreateProgramMoment.emitter.emit('checkPrefCreateProgramId');
    stopEvent(emitInBlock);
    return CreateProgramMoment.promise;
  }

  static release(id: string): void {
    CreateProgramMoment.awaitFileCollect.delete(id);
  }

  static reset(): void {
    CreateProgramMoment.transFileCollect.clear();
    CreateProgramMoment.awaitFileCollect.clear();
    CreateProgramMoment.moduleParsedFileCollect.clear();
    CreateProgramMoment.promise = undefined;
    CreateProgramMoment.emitter = undefined;
    CreateProgramMoment.roots.clear();
  }

  static resetDeleteFiles(): void {
    CreateProgramMoment.deleteFileCollect.clear();
  }

  static getRoots(id: string, code: string): newSourceFileType[] {
    const res: newSourceFileType[] = [];
    for (const [id, code] of CreateProgramMoment.roots) {
      res.push({id, code});
    }
    CreateProgramMoment.promise = undefined;
    CreateProgramMoment.emitter = undefined;
    CreateProgramMoment.roots.clear();
    if (res.length === 0) {
      return [{id, code}];
    }
    return res;
  }
}

exports.createProgramPlugin = CreateProgramMoment.getPlugin;
