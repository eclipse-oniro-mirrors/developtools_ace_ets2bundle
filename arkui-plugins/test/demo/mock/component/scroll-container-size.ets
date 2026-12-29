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

import {
    applyStyles, Axis, Builder, Column, CommonMethod, Component, ComponentV2, ConstraintSizeOptions,
    FlexDirection, Grid, GridDirection, List, ListAttribute, ListItem, Row, SizeOptions, WaterFlow
} from '@ohos.arkui.component';
import { Memo } from '@ohos.arkui.stateManagement';

function sized(this: ListAttribute): ListAttribute {
    this.width(120);
    this.height(180);
    return this;
}

@Memo
function horizontal(this: ListAttribute): ListAttribute {
    return this.listDirection(Axis.Horizontal).width(120);
}

function widthOnly(this: ListAttribute): ListAttribute {
    return this.width(120);
}

class Other {
    static List(): number {
        return 1;
    }
}

@Builder
function scrollBuilder() {
    List() // warn
    List().height(120)
}

@Component
struct ScrollCases {
    scrollAxis: Axis = Axis.Horizontal;
    options: SizeOptions = { height: 120 };
    other: number = Other.List();

    commonStyle(instance: CommonMethod) {
        instance.width(100)
        instance.height(200)
    }

    partialStyle(instance: CommonMethod) {
        instance.width(100)
        this.height(200)
        if (this.scrollAxis === Axis.Vertical) {
            instance.height(200)
        }
    }

    build() {
        Column() {
            // 1. Bare and chained List calls.
            List() // warn
            List().width(100) // warn
            List().height(100)
            List().width(100).height(100)
            List().listDirection(Axis.Vertical).width(100) // warn
            List().listDirection(Axis.Horizontal).width(100)
            List().listDirection(Axis.Horizontal).height(100) // warn

            // 2. Grid directions.
            Grid() // warn
            Grid().layoutDirection(GridDirection.Row).width(100)
            Grid().layoutDirection(GridDirection.RowReverse).height(100) // warn
            Grid().layoutDirection(GridDirection.Column).height(100)
            Grid().layoutDirection(GridDirection.ColumnReverse).width(100) // warn

            // 3. WaterFlow directions.
            WaterFlow() // warn
            WaterFlow().layoutDirection(FlexDirection.Row).height(100) // warn
            WaterFlow().layoutDirection(FlexDirection.RowReverse).width(100)
            WaterFlow().layoutDirection(FlexDirection.Column).width(100) // warn
            WaterFlow().layoutDirection(FlexDirection.ColumnReverse).height(100)

            // 4. Literal bounds only.
            List().size({ height: 100 })
            List().size({ width: 100 }) // warn
            List().size(this.options) // warn
            List().constraintSize({ maxHeight: 100 })
            List().constraintSize({ minHeight: 100 }) // warn
            List().listDirection(Axis.Horizontal).constraintSize({ maxWidth: 100 })
            List().listDirection(Axis.Horizontal).constraintSize({ minWidth: 100 }) // warn
            List().size({ height: 100 } as SizeOptions)
            List().size({ width: 100 } as SizeOptions) // warn
            Grid().constraintSize({ maxHeight: 100 } as ConstraintSizeOptions)
            Grid().constraintSize({ minHeight: 100 } as ConstraintSizeOptions) // warn

            // 5. Weight and aspect ratio.
            List().layoutWeight(1)
            Grid().aspectRatio(2) // warn
            List().width(100).aspectRatio(2)
            WaterFlow().layoutDirection(FlexDirection.Row).height(100).aspectRatio(2)

            // 6. Non-literal direction.
            List().listDirection(this.scrollAxis).height(100) // warn
            List().listDirection(this.scrollAxis).width(100) // warn
            List().listDirection(this.scrollAxis).width(100).height(100)
            List().listDirection(this.scrollAxis).width(100).aspectRatio(2)

            // 7. Only the final value of each attribute counts.
            List().listDirection(Axis.Vertical).height(100).listDirection(Axis.Horizontal) // warn
            List().size({ height: 100 }).size({ width: 100 }) // warn
            List().size({ width: 100 }).size({ height: 100 })

            // 8. Receiver calls, including a subsequent override.
            List().width(100).sized()
            List().horizontal()
            List().horizontal().listDirection(Axis.Vertical) // warn
            List().widthOnly() // warn
            List().widthOnly().height(100)

            // 9. Nested calls and a global builder.
            List() {
                ListItem() {
                    List().width(100) // warn
                }
            }.height(120)
            scrollBuilder()

            // 10. Numeric directions.
            List().listDirection(1 as Axis).width(100)
            List().listDirection(1 as Axis).height(100) // warn
            List().listDirection(0 as Axis).height(100)
            Grid().layoutDirection(0 as GridDirection).width(100)
            Grid().layoutDirection(1 as GridDirection).width(100) // warn
            WaterFlow().layoutDirection(2 as FlexDirection).width(100)
            WaterFlow().layoutDirection(2 as FlexDirection).height(100) // warn

            // 11. Only styles applied to the callback parameter count.
            List() {}.applyStyles(this.commonStyle)
            Grid().applyStyles(this.commonStyle)
            WaterFlow().applyStyles(this.commonStyle)
            List().applyStyles(this.partialStyle) // warn
            List().listDirection(Axis.Horizontal).applyStyles(this.partialStyle)
            List().applyStyles((item: CommonMethod) => { item.width(100).height(200) })
        }
    }
}

// 12. V2, unrelated components and multiple attributes on one invalid component.
@ComponentV2
struct ScrollCasesV2 {
    build() {
        Row() {
            Column()
            Grid().width(100).width(200).width(300) // warn
            List().height(200)
        }
    }
}
