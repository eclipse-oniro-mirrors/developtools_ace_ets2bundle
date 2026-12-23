/*
 * Copyright (c) 2025 Huawei Device Co., Ltd.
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

import * as path from 'path';
import { PluginTester } from '../../../../utils/plugin-tester';
import { mockBuildConfig } from '../../../../utils/artkts-config';
import { getRootPath, MOCK_ENTRY_DIR_PATH } from '../../../../utils/path-config';
import { parseDumpSrc } from '../../../../utils/parse-string';
import { uiNoRecheck, recheck, beforeUINoRecheck } from '../../../../utils/plugins';
import { BuildConfig, PluginTestContext } from '../../../../utils/shared-types';
import { dumpGetterSetter, GetSetDumper, dumpConstructor, dumpAnnotation } from '../../../../utils/simplify-dump';
import { uiTransform } from '../../../../../ui-plugins';
import { Plugins } from '../../../../../common/plugin-context';

const REUSABLE_DIR_PATH: string = 'decorators/reusable';

const buildConfig: BuildConfig = mockBuildConfig();
buildConfig.compileFiles = [
    path.resolve(getRootPath(), MOCK_ENTRY_DIR_PATH, REUSABLE_DIR_PATH, 'reusable-basic.ets'),
];

const reusableTransform: Plugins = {
    name: 'reusable',
    parsed: uiTransform().parsed,
}

const pluginTester = new PluginTester('test basic reusable', buildConfig);

const expectedScript: string = `
import { IStateDecoratedVariable as IStateDecoratedVariable } from "arkui.stateManagement.decorator";

import { STATE_MGMT_FACTORY as STATE_MGMT_FACTORY } from "arkui.stateManagement.decorator";

import { IPropRefDecoratedVariable as IPropRefDecoratedVariable } from "arkui.stateManagement.decorator";

import { MemoIntrinsic as MemoIntrinsic } from "arkui.incremental.annotation";

import { Memo as Memo } from "arkui.incremental.annotation";

import { CustomComponent as CustomComponent } from "arkui.component.customComponent";

import { Builder as Builder } from "arkui.component.builder";

import { LocalStorage as LocalStorage } from "arkui.stateManagement.storage.localStorage";

import { ComponentBuilder as ComponentBuilder } from "arkui.component.builder";

import { Component as Component, Reusable as Reusable } from "@ohos.arkui.component";

import { State as State, PropRef as PropRef } from "@ohos.arkui.stateManagement";

function main() {}

@Component() final struct MyStateSample extends CustomComponent<MyStateSample, __Options_MyStateSample> {
  public __initializeStruct(initializers: (__Options_MyStateSample | undefined), @Memo() content: ((()=> void) | undefined)): void {
    this.__backing_parentState = STATE_MGMT_FACTORY.makeState<number>(this, "parentState", (({let gensym___<some_random_number> = initializers;
    (((gensym___<some_random_number>) == (null)) ? undefined : gensym___<some_random_number>.__options_has_parentState)}) ? (initializers!.parentState as number) : (10 as number)));
  }

  public __updateStruct(initializers: (__Options_MyStateSample | undefined)): void {}

  public resetStateVarsOnReuse(initializers: (__Options_MyStateSample | undefined)): void {
    this.__backing_parentState!.resetOnReuse((((({let gensym___<some_random_number> = initializers;
    (((gensym___<some_random_number>) == (null)) ? undefined : gensym___<some_random_number>.parentState)})) ?? (10)) as number));
  }

  @MemoIntrinsic() 
  public static _invoke(style: (@Memo() ((instance: MyStateSample)=> void) | undefined), initializers: ((()=> __Options_MyStateSample) | undefined), storage: ((()=> LocalStorage) | undefined), reuseId: (string | undefined), @Memo() content: ((()=> void) | undefined)): void {
    CustomComponent._invokeImpl<MyStateSample, __Options_MyStateSample>(style, ((): MyStateSample => {
      return new MyStateSample(false, ({let gensym___<some_random_number> = storage;
      (((gensym___<some_random_number>) == (null)) ? undefined : gensym___<some_random_number>())}));
    }), initializers, reuseId, content);
  }

  @ComponentBuilder() 
  public static $_invoke(initializers?: __Options_MyStateSample, storage?: LocalStorage, @Builder() content?: (()=> void)): MyStateSample {
    throw new Error("Declare interface");
  }

  private __backing_parentState?: IStateDecoratedVariable<number>;

  public get parentState(): number {
    return this.__backing_parentState!.get();
  }

  public set parentState(value: number) {
    this.__backing_parentState!.set(value);
  }

  @Memo() 
  public build() {
    Child._invoke(undefined, (() => {
      return {
        num1: 5,
        __options_has_num1: true,
        __backing_linkVar: (this.__backing_parentState as IStateDecoratedVariable<number>),
        linkVar: this.parentState,
        __options_has_linkVar: true,
      };
    }), undefined, "Child", undefined);
  }

  ${dumpConstructor()}

  static {
  }
}

@Component() @Reusable() final struct Child extends CustomComponent<Child, __Options_Child> {
  public __initializeStruct(initializers: (__Options_Child | undefined), @Memo() content: ((()=> void) | undefined)): void {
    this.__backing_num = STATE_MGMT_FACTORY.makePropRef<number>(this, "num", (({let gensym___<some_random_number> = initializers;
    (((gensym___<some_random_number>) == (null)) ? undefined : gensym___<some_random_number>.__options_has_num)}) ? (initializers!.num as number) : (1 as number)));
    this.__backing_num1 = STATE_MGMT_FACTORY.makeState<number>(this, "num1", (({let gensym___<some_random_number> = initializers;
    (((gensym___<some_random_number>) == (null)) ? undefined : gensym___<some_random_number>.__options_has_num1)}) ? (initializers!.num1 as number) : (2 as number)));
    if (({let gensym___<some_random_number> = initializers;
    (((gensym___<some_random_number>) == (null)) ? undefined : gensym___<some_random_number>.__options_has_linkVar)})) {
      this.__backing_linkVar = STATE_MGMT_FACTORY.makeLink<number>(this, "linkVar", initializers!.__backing_linkVar!);
    }
  }

  public __updateStruct(initializers: (__Options_Child | undefined)): void {
    if (({let gensym___<some_random_number> = initializers;
    (((gensym___<some_random_number>) == (null)) ? undefined : gensym___<some_random_number>.__options_has_num)})) {
      this.__backing_num!.update((initializers!.num as number));
    }
  }

  public override constructor __toRecord(params: Object): Record<string, Object> {
    const paramsCasted = (params as __Options_Child);
    return {
      "num": ((paramsCasted.num) ?? (new Object())),
      "num1": ((paramsCasted.num1) ?? (new Object())),
      "linkVar": ((paramsCasted.linkVar) ?? (new Object())),
    };
  }

  public resetStateVarsOnReuse(initializers: (__Options_Child | undefined)): void {
    this.__backing_num!.resetOnReuse((((({let gensym___<some_random_number> = initializers;
    (((gensym___<some_random_number>) == (null)) ? undefined : gensym___<some_random_number>.num)})) ?? (1)) as number));
    this.__backing_num1!.resetOnReuse((((({let gensym___<some_random_number> = initializers;
    (((gensym___<some_random_number>) == (null)) ? undefined : gensym___<some_random_number>.num1)})) ?? (2)) as number));
    this.__backing_linkVar!.resetOnReuse(initializers!.__backing_linkVar!);
  }

  @MemoIntrinsic() 
  public static _invoke(style: (@Memo() ((instance: Child)=> void) | undefined), initializers: ((()=> __Options_Child) | undefined), storage: ((()=> LocalStorage) | undefined), reuseId: (string | undefined), @Memo() content: ((()=> void) | undefined)): void {
    CustomComponent._invokeImpl<Child, __Options_Child>(style, ((): Child => {
      return new Child(false, ({let gensym___<some_random_number> = storage;
      (((gensym___<some_random_number>) == (null)) ? undefined : gensym___<some_random_number>())}));
    }), initializers, reuseId, content);
  }

  @ComponentBuilder() 
  public static $_invoke(initializers?: __Options_Child, storage?: LocalStorage, @Builder() content?: (()=> void)): Child {
    throw new Error("Declare interface");
  }

  private __backing_num?: IPropRefDecoratedVariable<number>;

  public get num(): number {
    return this.__backing_num!.get();
  }

  public set num(value: number) {
    this.__backing_num!.set(value);
  }

  private __backing_num1?: IStateDecoratedVariable<number>;

  public get num1(): number {
    return this.__backing_num1!.get();
  }

  public set num1(value: number) {
    this.__backing_num1!.set(value);
  }

  private __backing_linkVar?: ILinkDecoratedVariable<number>;

  public get linkVar(): number {
    return this.__backing_linkVar!.get();
  }

  public set linkVar(value: number) {
    this.__backing_linkVar!.set(value);
  }

  @Memo() 
  public build() {}

  ${dumpConstructor()}

  static {
  }
}

@Component() class __Options_MyStateSample {
  @State() public parentState?: number;
  public __backing_parentState?: IStateDecoratedVariable<number>;
  public __options_has_parentState?: boolean;
  public constructor() {}
}

@Component() @Reusable() class __Options_Child {
  @PropRef() public num?: number;
  public __backing_num?: IPropRefDecoratedVariable<number>;
  public __options_has_num?: boolean;
  @State() public num1?: number;
  public __backing_num1?: IStateDecoratedVariable<number>;
  public __options_has_num1?: boolean;
  @Link() public linkVar: number;
  public __backing_linkVar?: LinkSourceType<number>;
  public __options_has_linkVar?: boolean;
  public constructor() {}

}
`;

function testReusableTransformer(this: PluginTestContext): void {
    expect(parseDumpSrc(this.scriptSnapshot ?? '')).toBe(parseDumpSrc(expectedScript));
}

pluginTester.run(
    'test basic reusable',
    [reusableTransform, beforeUINoRecheck, uiNoRecheck, recheck],
    {
        'checked:ui-no-recheck': [testReusableTransformer],
    },
    {
        stopAfter: 'checked',
    }
);
