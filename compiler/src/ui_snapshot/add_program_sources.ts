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

interface UIRoot { id: string; code: string }
export const addedUIProgramFiles = new Set<string>();
const pending = new WeakMap<ts.Program, { roots: Map<string, string>; done: Promise<void> }>();

export function queueUIProgramUpdate(program: ts.Program, id: string, code: string,
  update: (roots: UIRoot[]) => void): Promise<void> {
  const active = pending.get(program);
  if (active) {
    active.roots.set(id, code);
    return active.done;
  }
  const roots = new Map([[id, code]]);
  // Take only inputs already delivered by Rollup. Another module may need this transform
  // to finish before Rollup can discover or parse it.
  const done = Promise.resolve().then(() => {
    pending.delete(program);
    update(Array.from(roots, ([id, code]) => ({ id, code })));
  });
  pending.set(program, { roots, done });
  return done;
}

// New script files with only calls or directives do not introduce top-level declarations.
// Keep declaration files, JS (including assignments inferred by its binder), and references conservative.
function mayAffectOtherSnapshots(file: ts.SourceFile): boolean {
  // JSON reaches this batch as an imported dependency of a newly added source.
  if (file.flags & ts.NodeFlags.JsonFile) {
    return false;
  }
  if (ts.isExternalModule(file)) {
    return file.statements.some(statement => ts.isNamespaceExportDeclaration(statement) ||
      (ts.isModuleDeclaration(statement) &&
        (ts.isStringLiteral(statement.name) || !!(statement.flags & ts.NodeFlags.GlobalAugmentation))));
  }
  if (file.isDeclarationFile || !/\.e?ts$/.test(file.fileName) ||
    file.referencedFiles.length || file.typeReferenceDirectives.length || file.libReferenceDirectives.length ||
    file.hasNoDefaultLib || file.amdDependencies.length) {
    return true;
  }
  return file.statements.some(statement => !(ts.isEmptyStatement(statement) ||
    (ts.isExpressionStatement(statement) &&
      (ts.isCallExpression(statement.expression) || ts.isStringLiteral(statement.expression)))));
}

export function addSnapshotInputs(program: ts.Program, files: string[]): ts.SourceFile[] {
  const roots: UIRoot[] = [];
  for (const id of new Set(files.map(file => path.resolve(file)))) {
    if (!/\.(ets|ts)$/.test(id) || program.getSourceFile(id)) {
      continue;
    }
    const code = ts.sys.readFile(id);
    if (code !== undefined) {
      roots.push({ id, code });
    }
  }
  // Diagnostics are complete. Collect snapshots only after registering this batch and its imports.
  return addUIProgramSources(program, roots, addedUIProgramFiles).added;
}

function createUIProgramSource(program: ts.Program, id: string, code: string): ts.SourceFile {
  const options = program.getCompilerOptions();
  const target = options.target ?? program.getSourceFiles()[0]?.languageVersion ?? ts.ScriptTarget.ES3;
  return ts.createSourceFile(id, code, target, true, undefined, options);
}

export function addUIProgramSources(program: ts.Program, roots: UIRoot[],
  addedFiles: Set<string>): { added: ts.SourceFile[]; invalidateSnapshots: boolean } {
  const added: ts.SourceFile[] = [];
  let replaced = false;
  // Register the whole batch before resolving imports so A imports Rollup's B, not the disk copy.
  for (const { id, code } of roots) {
    const existing = program.getSourceFile(id);
    if (existing) {
      if (!addedFiles.has(existing.fileName) || existing.text === code) {
        continue;
      }
      program.deleteProgramSourceFiles([existing.fileName]);
      replaced = true;
    }
    const file = createUIProgramSource(program, id, code);
    const normalized = path.resolve(program.getCurrentDirectory(), id).replace(/\\/g, '/');
    const filePath = program.getEmitHost().getCanonicalFileName(normalized);
    Object.assign(file, { path: filePath, resolvedPath: filePath, originalFileName: id });
    program.setProgramSourceFiles(file);
    addedFiles.add(file.fileName);
    added.push(file);
  }
  if (!added.length) {
    return { added, invalidateSnapshots: false };
  }
  program.initProcessingFiles();
  try {
    for (const root of added) {
      program.processImportedModules(root);
    }
  } finally {
    // The fork has already put discovered dependencies into its lookup table. Complete the
    // file list and register them for buildEnd cleanup, including a partially resolved batch.
    for (const file of program.getProcessingFiles() ?? []) {
      program.setProgramSourceFiles(file);
      addedFiles.add(file.fileName);
      added.push(file);
    }
    program.initProcessingFiles();
    program.releaseTypeChecker();
  }
  const invalidateSnapshots = replaced || added.some(mayAffectOtherSnapshots);
  return { added, invalidateSnapshots };
}
