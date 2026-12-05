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
import type ts from 'typescript';

type CheckerProvider = () => ts.TypeChecker;

let activeProgram: ts.Program | undefined;
let fileChecker: CheckerProvider | undefined;
let snapshotChecker: CheckerProvider | undefined;

export function getUIProgram(): ts.Program | undefined {
  return activeProgram;
}

export function getUISnapshotChecker(): ts.TypeChecker | undefined {
  return snapshotChecker?.();
}

export function withUIProgram<T>(program: ts.Program, action: () => T, fallback?: CheckerProvider): T {
  const previousProgram = activeProgram;
  const previousFileChecker = fileChecker;
  const previousSnapshotChecker = snapshotChecker;
  activeProgram = program;
  fileChecker = fallback;
  snapshotChecker = undefined;
  try {
    return action();
  } finally {
    activeProgram = previousProgram;
    fileChecker = previousFileChecker;
    snapshotChecker = previousSnapshotChecker;
  }
}

// Only snapshot consumers opt into the fallback. Merely entering the scope does not create a checker.
export function withUISnapshotChecker<T>(action: () => T, provider = snapshotChecker ?? fileChecker): T {
  const previous = snapshotChecker;
  snapshotChecker = provider;
  try {
    return action();
  } finally {
    snapshotChecker = previous;
  }
}
