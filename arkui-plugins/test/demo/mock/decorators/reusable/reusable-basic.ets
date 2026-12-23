/*
 * Copyright (C) 2025 Huawei Device Co., Ltd.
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

import { Component, Reusable} from "@ohos.arkui.component"
import { State, PropRef, Link } from "@ohos.arkui.stateManagement" 

@Component
struct MyStateSample {
  @State parentState: number = 10
  build() {
    Child({ num1: 5, linkVar: this.parentState } )
  }
}

@Component
@Reusable
struct Child {
  @PropRef num: number = 1
  @State num1: number = 2
  @Link linkVar: number
  build() {
      
  }
}