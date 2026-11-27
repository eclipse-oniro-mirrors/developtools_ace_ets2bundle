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
import path from 'path';
import fs from 'fs';
import json5 from 'json5';
import * as validation from '../validate_ui_syntax';
import * as components from '../component_map';
import { processImportModule } from '../process_import';
import { checkTypeReference } from '../fast_build/system_api/api_check_utils';
import parseIntent from '../userIntents_parser/parseUserIntents';
import { StructInfo, ParamDecoratorInfo, getUIStructMap } from '../process_struct_componentV2';
import { storedFileInfo, componentInfo, LogInfo, fileInfo, CacheFile } from '../utils';
import { transformLog } from '../process_ui_syntax';
import { projectConfig } from '../../main';
import { collectSharedModule } from '../fast_build/ark_compiler/check_shared_module';
import { findUIDeclaration, getUISemantics } from './prepare_file_snapshot';
import { detachUISnapshotData } from './detach_snapshot_data';
import { withoutUIChecker } from './checker_scope';
import { captureValidationState, restoreValidationState, ValidationStateBinding,
  ValidationStateChange, ValidationCodec } from './validation_state';

export interface UISyntaxSnapshot {
  changes: ValidationStateChange[];
  whiteList: string[];
  diagnostics: LogInfo[];
  transformDiagnostics: LogInfo[];
  entry?: { entryCount: number; previewCount: number; diagnosticIndex: number };
}
interface SyntaxBinding extends ValidationStateBinding {
  isolate?: boolean;
}

function collectionBinding(name: string, collection: Map<string, unknown> | Set<string>, isolate: boolean = true): SyntaxBinding {
  return { name, isolate, replaceMapEntries: !['classMethodCollection', 'EXTEND_ATTRIBUTE', 'animatableExtendAttribute'].includes(name),
    read: () => collection, replace(value: typeof collection): void {
      if (value === collection) {
        return;
      }
      collection.clear();
      if (collection instanceof Map && value instanceof Map) {
        value.forEach((item, key) => collection.set(key, item));
      } else if (collection instanceof Set && value instanceof Set) {
        value.forEach(item => collection.add(item));
      }
    } };
}

function bindings(fileName: string): SyntaxBinding[] {
  const pageFile = path.resolve(fileName);
  const result = Object.entries(validation.getUIValidationCollections()).map(([name, value]) => collectionBinding(name, value));
  const names = ['CUSTOM_BUILDER_METHOD', 'GLOBAL_CUSTOM_BUILDER_METHOD', 'INNER_CUSTOM_BUILDER_METHOD',
    'INNER_CUSTOM_LOCALBUILDER_METHOD', 'EXTEND_ATTRIBUTE', 'GLOBAL_STYLE_FUNCTION', 'INNER_STYLE_FUNCTION',
    'GLOBAL_STYLE_VERSION', 'INNER_STYLE_VERSION', 'STYLES_ATTRIBUTE'];
  names.forEach(name => result.push(collectionBinding(name, components[name])));
  result.push(collectionBinding('BUILDIN_STYLE_NAMES', components.BUILDIN_STYLE_NAMES, false));
  result.push(collectionBinding('componentNames', componentInfo.componentNames, false));
  result.push(collectionBinding('structs', getUIStructMap()));
  ['overallLinkCollection', 'overallObjectLinkCollection', 'overallBuilderParamCollection'].forEach(name =>
    result.push(collectionBinding(name, storedFileInfo[name])));
  ['recycleComponents', 'reuseComponentsV2', 'compFromDETS', 'animatableExtendAttribute'].forEach(name =>
    result.push(collectionBinding(name, storedFileInfo.getCurrentArkTsFile()[name])));
  result.push({ name: 'componentCollection', read: () => validation.componentCollection,
    replace: validation.replaceUIComponentCollection });
  result.push({ name: 'localBuilder', read: () => storedFileInfo.hasLocalBuilderInFile,
    replace(value: boolean): void {
      storedFileInfo.hasLocalBuilderInFile = value;
    } });
  result.push({ name: 'importDependencies', read: () => storedFileInfo.transformCacheFiles[pageFile]?.children || [],
    replace(value: CacheFile['children']): void {
      storedFileInfo.transformCacheFiles[pageFile].children = value;
    } });
  return result;
}

function codec(program: ts.Program): ValidationCodec {
  return { classes: new Map<string, { new(): object }>([
    ['ComponentCollection', validation.ComponentCollection], ['StructInfo', StructInfo], ['ParamDecoratorInfo', ParamDecoratorInfo]
  ]), resolveNode: data => findUIDeclaration(program,
    { fileName: data.fileName, pos: data.pos, end: data.end, kind: data.syntaxKind }) };
}

function isolateBindings(slots: SyntaxBinding[]): () => void {
  const saved = slots.map(slot => {
    const value = slot.read();
    return value instanceof Map ? new Map(value) : value instanceof Set ? new Set(value) : value;
  });
  slots.forEach(slot => {
    const value = slot.read();
    if (slot.isolate && (value instanceof Map || value instanceof Set)) {
      value.clear();
    }
  });
  validation.replaceUIComponentCollection(new validation.ComponentCollection());
  storedFileInfo.hasLocalBuilderInFile = false;
  return () => slots.forEach((slot, index) => slot.replace(saved[index]));
}

export function validatePreparedUISyntax(source: string, content: string, filePath: string, fileQuery: string,
  sourceFile: ts.SourceFile, preparation: validation.UIValidationPreparation): LogInfo[] {
  return validation.withPreparedValidation({ checker: preparation.checker }, () => {
    const log: LogInfo[] = [];
    if (!preparation.skipUIValidation && (process.env.compileMode === 'moduleJson' ||
      path.resolve(filePath) !== path.resolve(projectConfig.projectPath || '', 'app.ets'))) {
      validation.validatePreparedUIComponents(source, content, filePath, fileQuery, sourceFile, preparation, log);
      for (const statement of sourceFile.statements) {
        if (ts.isImportDeclaration(statement)) {
          processImportModule(statement, path.resolve(filePath), transformLog.errors, preparation.share, preparation.checker);
        }
      }
    }
    if (/(?<!\.d)\.ts$/.test(filePath)) {
      const fileLog = { sourceFile, errors: transformLog.errors };
      const visit = (node: ts.Node): void => {
        if (ts.isTypeReferenceNode(node)) {
          checkTypeReference(node, fileLog, preparation.checker);
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
    }
    if (filePath.endsWith('.ets')) {
      parseIntent.collectIntentFactsFromSourceFile(sourceFile, filePath, log, undefined, preparation);
    }
    return log;
  });
}

export function prepareUISyntaxSnapshot(source: ts.SourceFile, program: ts.Program,
  getModuleInfo?: () => object, share: object = null): UISyntaxSnapshot {
  const preparation: validation.UIValidationPreparation = {
    checker: source.fileName.endsWith('.ets') ? program.getLinterTypeChecker() : program.getTypeChecker(),
    getModuleInfo: getModuleInfo ?? (() => getUIValidationModuleInfo(source.fileName)), share
  };
  // TS files use the resource visitor and only need ArkUI type-reference diagnostics here.
  if (!source.fileName.endsWith('.ets')) {
    preparation.skipUIValidation = true;
    const priorErrors = transformLog.errors;
    transformLog.errors = [];
    try {
      const diagnostics = withoutUIChecker(() => validatePreparedUISyntax(source.text, source.text,
        source.fileName, '', source, preparation));
      return detachUISnapshotData({ changes: [], whiteList: [], diagnostics, transformDiagnostics: transformLog.errors });
    } finally {
      transformLog.errors = priorErrors;
    }
  }
  const pageFile = path.resolve(source.fileName);
  const previousCache = storedFileInfo.transformCacheFiles[pageFile];
  storedFileInfo.transformCacheFiles[pageFile] = { mtimeMs: 0, hash: '', children: [] };
  const previousFile = storedFileInfo.currentArkTsFile;
  storedFileInfo.setCurrentArkTsFile();
  const slots = bindings(source.fileName);
  const restore = isolateBindings(slots);
  const priorErrors = transformLog.errors;
  const priorWhiteList = validation.stmgmtWhiteList;
  let diagnostics: LogInfo[];
  transformLog.errors = [];
  try {
    const changes = captureValidationState(slots, codec(program), () => {
      diagnostics = withoutUIChecker(() => validatePreparedUISyntax(source.text, source.text,
        source.fileName, '', source, preparation));
    });
    return detachUISnapshotData({ changes, diagnostics, transformDiagnostics: transformLog.errors,
      entry: preparation.entry, whiteList: [...validation.stmgmtWhiteList] });
  } finally {
    transformLog.errors = priorErrors;
    validation.replaceUIValidationWhiteList(priorWhiteList);
    restore();
    storedFileInfo.currentArkTsFile = previousFile;
    if (previousCache) {
      storedFileInfo.transformCacheFiles[pageFile] = previousCache;
    } else {
      delete storedFileInfo.transformCacheFiles[pageFile];
    }
  }
}

export function restoreUISyntaxSnapshot(source: ts.SourceFile, program: ts.Program, fileQuery: string): LogInfo[] {
  const prepared = getUISemantics(source)?.syntaxValidation;
  if (!prepared) {
    throw new Error('UI syntax validation was not prepared: ' + source.fileName);
  }
  if (!source.fileName.endsWith('.ets')) {
    transformLog.errors.push(...prepared.transformDiagnostics.map(item => ({ ...item })));
    return prepared.diagnostics.map(item => ({ ...item }));
  }
  validation.replaceUIComponentCollection(new validation.ComponentCollection());
  storedFileInfo.transformCacheFiles[path.resolve(source.fileName)] = { mtimeMs: 0, hash: '', children: [] };
  restoreValidationState(prepared.changes, bindings(source.fileName), codec(program));
  // add() is meaningful even when the name was present during preparation:
  // an earlier file may remove its temporary style names before this replay.
  validation.componentCollection.customComponents.forEach(name => componentInfo.componentNames.add(name));
  for (const change of prepared.changes) {
    if (change.name === 'STYLES_ATTRIBUTE') {
      const styles = change.after as import('./validation_state').ValidationContainer;
      styles.values.forEach(name => components.BUILDIN_STYLE_NAMES.add(name as string));
    }
  }
  validation.replaceUIValidationWhiteList(new Set(prepared.whiteList));
  const log = prepared.diagnostics.map(item => ({ ...item }));
  if (prepared.entry) {
    const entryLog: LogInfo[] = [];
    validation.validateEntryAndPreviewCount(prepared.entry, fileQuery, source.fileName,
      projectConfig.isPreview, !!projectConfig.checkEntry, entryLog);
    log.splice(prepared.entry.diagnosticIndex, 0, ...entryLog);
    (storedFileInfo.wholeFileInfo[path.resolve(source.fileName)].fileInfo as fileInfo).hasEntry = prepared.entry.entryCount > 0;
  }
  transformLog.errors.push(...prepared.transformDiagnostics.map(item => ({ ...item })));
  collectSharedModule(source.text, source.fileName, source);
  return log;
}

// Intent collection needs only package name/path, not the Rollup module graph.
// Follow module-meta-info-plugin's projectModel mapping for local modules and
// nearest package manifest for dependencies. Preserve the logical package path.
export function getUIValidationModuleInfo(fileName: string): { pkgName?: string; pkgPath?: string } {
  const filePath = path.resolve(fileName);
  const isDependency = filePath.split(path.sep).some(part => part === 'oh_modules' || part === 'node_modules');
  if (!isDependency) {
    for (const [modulePath, info] of Object.entries(projectConfig.projectModel || {})) {
      const relative = path.relative(modulePath, filePath);
      if (relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) {
        const moduleInfo = info as { modulePkgPath: string; isBuildCacheDir?: boolean };
        const pkg = readUIValidationPackage(moduleInfo.modulePkgPath);
        return { pkgName: pkg.pkgName, pkgPath: moduleInfo.isBuildCacheDir ? modulePath : moduleInfo.modulePkgPath };
      }
    }
    // Match the metadata plugin's project-root fallback (which has no pkgName).
    return { pkgPath: projectConfig.projectTopDir };
  }
  return readUIValidationPackage(path.dirname(filePath));
}

function readUIValidationPackage(directory: string): { pkgName?: string; pkgPath?: string } {
  const boundary = projectConfig.projectTopDir && path.dirname(projectConfig.projectTopDir);
  while (directory && directory !== boundary && directory !== path.dirname(directory)) {
    const manifest = path.join(directory, 'oh-package.json5');
    if (fs.existsSync(manifest)) {
      const pkg = json5.parse(fs.readFileSync(manifest, 'utf8'));
      return { pkgName: pkg.name, pkgPath: directory };
    }
    directory = path.dirname(directory);
  }
  return {};
}
