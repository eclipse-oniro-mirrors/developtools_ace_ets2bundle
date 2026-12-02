# system_api 模块总览

> 本知识库是源码的导航与补充，不是替代。帮你定位代码位置、提供源码外上下文（陷阱）。修改代码前必须读源码，以源码为准。
> 最后核对：2026-11-28

> 路径：`compiler/src/fast_build/system_api/`
> 职责：系统 API 导入变换 + API 兼容性校验 + 告警抑制

---

## 1. 模块定位

本模块是 ArkTS 编译工具链 Rollup 插件链中的 **apiTransform** 插件（第 6 位），含系统 API 变换与 API 兼容性校验两条业务线。

---

## 2. 文件介绍

```
system_api/
├── rollup-plugin-system-api.ts    # [必读] Rollup 插件入口 + 系统API/libso 变换 + 模块/组件收集
├── api_check_define.ts            # [必读] 常量定义：标签名、错误消息、错误码映射、接口、枚举
├── api_check_permission.ts        # 权限表达式解析器：JsDocCheckService（and/or/括号 递归求值）
├── api_check_utils.ts             # [必读] 核心工具：配置构建、各 check 回调、版本比较、插件系统
├── api_checker/                   # 版本检查器（策略模式）
│   ├── base_version_checker.ts    #   抽象基类 BaseVersionChecker
│   ├── since_version_checker.ts    #   @since JSDoc 检查器
│   └── available_version_checker.ts#   @Available 装饰器检查器
├── api_validator/                 # 告警抑制系统（组合模式）
│   ├── base_warning_suppressor.ts #   抑制器基类
│   ├── since_warning_suppressor.ts#   @since 告警抑制器
│   ├── available_warning_suppressor.ts # @Available 告警抑制器
│   ├── permission_warning_suppressor.ts # @permission 告警抑制器
│   ├── syscap_warning_suppressor.ts     # @syscap 告警抑制器
│   ├── api_validate_node.ts       #   各 Validator 实现（try-catch/undefined/SDK版本/允许列表/@SuppressWarnings）
│   ├── api_validate_utils.ts     #   SdkComparisonHelper（SDK 版本比较辅助）
│   └── apiAvailable_validate_utils.ts # apiAvailable() 参数校验
└── docs/
    └── kb/                            #   知识库（地图+实现参考+专项+排错）
        ├── README.md                  #     地图+实现路由（本文件）
        ├── implementation/            #     实现参考（01-17）
        │   ├── 01-plugin-and-transform.md  #  插件入口与系统API变换
        │   ├── 02-constants-define.md#  常量定义
        │   ├── 03-check-utils.md          #  核心校验工具
        │   ├── 04-version-checker.md      #  版本检查器（策略模式）
        │   ├── 05-warning-suppressor.md   #  告警抑制系统（组合模式）
        │   ├── 06-since-check.md          #  @since（版本比较）
        │   ├── 07-available-check.md      #  @Available（含 apiAvailable）
        │   ├── 08-permission-check.md     #  @permission（权限表达式）
        │   ├── 09-syscap-check.md         #  @syscap（canIUse）
        │   ├── 10-systemapi-check.md      #  @systemapi（模式A）
        │   ├── 11-test-check.md           #  @test（模式A）
        │   ├── 12-famodelonly-check.md    #  @famodelonly（模式A）
        │   ├── 13-stagemodelonly-check.md #  @stagemodelonly（模式A）
        │   ├── 14-form-check.md           #  @form（模式B）
        │   ├── 15-crossplatform-check.md  #  @crossplatform（模式B+外部模块）
        │   ├── 16-atomicservice-check.md  #  @atomicservice（模式B）
        │   └── 17-deprecated-check.md     #  @deprecated（无回调）
        ├── specialized/
        │   ├── README.md                 #  专项索引
        │   ├── e2e-test.md               #  端到端测试（建设中）
        │   └── performance.md            #  性能（建设中）
        └── troubleshooting/
            └── README.md             #  排错（按症状排查）
```

**阅读路径**：README（本文件，地图+路由）→ implementation/01-17（按需）。各标签速查见 §7。

---

## 3. 架构总览

```
                        ┌─────────────────────────────────────┐
                        │   rollup-plugin-system-api.ts       │
                        │   (apiTransform 插件)                │
                        │                                     │
  源码 .ets/.ts ──────► │  load()      → 收集 allFiles         │
                        │  buildStart() → 判断收集模式          │
                        │  transform() → 系统 API 变换 +       │
                        │                 libso 变换            │
                        │  beforeBuildEnd() → 组件收集          │
                        │  buildEnd()   → 模块收集 + kit 替换    │
                        │  cleanUp()   → 重置全局状态           │
                        └──────────┬──────────────────────────┘
                                   │
                    ┌──────────────┴───────────────┐
                    ▼                              ▼
          ┌─────────────────┐          ┌──────────────────────┐
          │  系统API变换     │          │  API 兼容性校验        │
          │                  │          │ (由 ets_checker 触发)  │
          │ @ohos.xxx →      │          │                       │
          │  requireNapi()   │          │  getJsDocNodeCheckConfig()
          │ libxxx.so →      │          │       │               │
          │  requireNapi()   │          │       ▼               │
          └─────────────────┘          │  各 check 回调          │
                                       │  (checkSinceValue,     │
                                       │   checkAvailableDecorator,
                                       │   checkPermissionValue │
                                       │   ...)                 │
                                       └──────┬────────────────┘
                                              │
                              ┌───────────────┼───────────────┐
                              ▼               ▼               ▼
                    ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
                    │ api_checker/  │ │ api_check_   │ │ api_validator/│
                    │ 版本检查器     │ │ permission  │ │ 告警抑制器    │
                    │ (策略模式)     │ │ 权限解析     │ │ (组合模式)    │
                    │                │ │              │ │              │
                    │ BaseVersion    │ │ JsDocCheck   │ │ BaseWarning  │
                    │  Checker       │ │  Service     │ │  Suppressor  │
                    │  ├ Since       │ │ (and/or/括号)│ │  ├ Since     │
                    │  └ Available   │ │              │ │  ├ Available │
                    └──────────────┘ └──────────────┘ │  ├ Permission│
                                                       │  └ Syscap    │
                                                       └──────────────┘
```

---

## 4. 调用链路（概要）

本模块有两条独立的执行链路。详细 hook 流程见 implementation/01-plugin-and-transform.md，校验回调链路见 implementation/03-check-utils.md。

| 链路 | 触发插件 | 触发点 | 核心文件 |
|------|---------|--------|----------|
| 系统 API 变换 | apiTransform（第 6 位） | Rollup 插件 hook（load/transform/buildEnd） | rollup-plugin-system-api.ts |
| API 兼容性校验 | etsChecker（第 3 位） | buildStart() → tsc checker 回调 | api_check_utils.ts（委托） |

**关键点**：
- **入口**：rollup-plugin-ets-checker.ts（etsChecker 插件，第 3 位）的 buildStart() 是 API 兼容性校验的真正触发入口，不是由 apiTransform 插件触发
- **宿主**：ets_checker.ts 的 serviceChecker() → createLanguageService() 创建 tsc LanguageService 并注册 host 回调，回调实现委托到 api_check_utils.ts
- **执行者**：tsc checker.ts 在类型检查阶段调用 host 回调，进入 check 回调 → 版本检查器 → 告警抑制器
- **独立性**：apiTransform 插件（第 6 位）的系统 API 变换与校验链路独立，仅做导入语句替换。两者通过 main.js 全局状态间接关联，但执行时机和代码路径不同

---
## 5. 关键概念

### 5.1 编译模式

| 模式 | 说明 | 变换行为 |
|------|------|----------|
| `esmodule` | HAR/HSP 按模块编译 | `processSystemApiAndLibso`：保留 `import` 语法，仅收集 + 规范化路径 |
| 非 esmodule | 应用发布打包 | `processSystemApi` + `processLibso`：替换为 `var xxx = globalThis.requireNapi(...)` |

### 5.2 校验标签

| 标签 | 常量 | 校验内容 | 告警级别 |
|------|------|----------|----------|
| `@since` | `SINCE_TAG_NAME` | API 引入版本是否 > 兼容 SDK 版本 | warn/error（可配） |
| `@Available` | `AVAILABLE_TAG_NAME` | `@Available({minApiVersion})` 装饰器版本校验 | warn/error（可配） |
| `@syscap` | `SYSCAP_TAG_CHECK_NAME` | 设备能力集是否支持该 API | warning |
| `@permission` | `PERMISSION_TAG_CHECK_NAME` | 权限表达式（and/or/括号）是否满足 | warning |
| `@systemapi` | `SYSTEM_API_TAG_CHECK_NAME` | 是否使用了系统 API | warning |
| `@test` | `TEST_TAG_CHECK_NAME` | 是否在测试目录外使用了测试 API | warning |
| `@form` | `FORM_TAG_CHECK_NAME` | 卡片场景是否使用了不支持的 API | error |
| `@crossplatform` | `CROSSPLATFORM_TAG_CHECK_NAME` | 跨平台场景是否使用了不支持的 API | error/warning |
| `@famodelonly` | `FA_TAG_CHECK_NAME` | FA 模式专用 API 在 Stage 模式使用 | error |
| `@stagemodelonly` | `STAGE_TAG_CHECK_NAME` | Stage 模式专用 API 在 FA 模式使用 | error |
| `@atomicservice` | `ATOMICSERVICE_TAG_CHECK_NAME` | AtomicService 场景不支持该 API | error |
| `@deprecated` | `DEPRECATED_TAG_CHECK_NAME` | 使用了已废弃 API | warning |

### 5.3 告警抑制策略

开发者可通过以下方式抑制告警（不报错）：

| 策略 | 适用标签 | 示例 |
|------|----------|------|
| try-catch 包裹 | `@since` | `try { newApi() } catch(e) {}` |
| undefined 检查 | `@since` | `if (newApi !== undefined) { newApi() }` |
| SDK 版本比较 | `@since`、`@Available` | `if (deviceInfo.sdkApiVersion >= 21) { newApi() }` |
| `@Available` 父级版本更高 | `@since`、`@Available` | 父函数 `@Available(26)` 内调用子 `@Available(24)` |
| `@SuppressWarnings` 注解 | `@since`、`@Available`、`@syscap`、`@permission` | `@SuppressWarnings({rules: [...]})` |
| `// @SuppressWarnings` 注释 | `@since`、`@Available`、`@syscap`、`@permission` | `// @SuppressWarnings compatibility` |
| `canIUse()` 条件 | `@syscap` | `if (canIUse('xxx')) { ... }` |
| 允许列表 | `@since`、`@Available` | `API_INTERFACE_WHITE_LIST` 中声明的接口 |

### 5.4 版本格式

| 格式 | 示例 | 说明 |
|------|------|------|
| 整数 | `21` | 传统版本号 |
| M.S.F | `5.0.0` | 主版本.次版本.特性版本 |
| M.S.F(X) | `5.0.3(22)` | 括号内为实际比较值 |
| OS 前缀 | `OpenHarmony 21` | 带 OS 名称的版本 |

---

## 6. 依赖关系

### 6.1 仓库内依赖

**被调用方**（本仓库内调用 system_api 的文件）：
- `compile_plugin.js`：按固定顺序加载 apiTransform 插件
- `rollup-plugin-ets-checker.ts`（etsChecker 插件）：API 兼容性校验的触发入口
- `ets_checker.ts`：注册 host 回调，tsc 回调进入本模块

**依赖方**（本仓库内 system_api 依赖的文件）：
- `pre_define.ts`、`utils.ts`、`ets_checker.ts`、`ark_compiler/utils.ts`、`ets_ui/rollup-plugin-ets-typescript.ts`

### 6.2 跨仓库依赖

| 外部仓库 | 怎么找 | 何时需同步改 |
|---|---|---|
| OpenHarmony 定制版 TypeScript（`third_party/typescript`） | 本地 OpenHarmony 源码树搜索 `third_party/typescript`，看 `src/compiler/checker.ts` | 当 system_api 与 tsc 的 host 回调接口（`getJsDocNodeCheckedConfig` 等）变更时 |

> 跨仓库改动是需求实现的一部分——如果回调接口变了，两边都要改，只改本仓库会导致回调对不上。

---

## 7. 实现路由

> 导航层：任务/路径/关键词到实现文档的路由。

### 7.1 需求速查（按任务找文档，含跨文档依赖）

> 依据：各实现文档"开发任务指南/扩展指南"节的实际交叉引用，非推测。

| 需求类型 | 主文档 | 还需读 | 依据 |
|---|---|---|---|
| 新增/改告警抑制策略 | [05](implementation/05-warning-suppressor.md) §9 | [02](implementation/02-constants-define.md)（SUPPRESSWARNINGS_RULE_INFO 注册，05 §9.2-9.3 提及）; [03](implementation/03-check-utils.md) §2（check 回调创建 suppressor，05 §9.2 提及） | 05 §9 实际步骤 |
| 新增校验标签 | [02](implementation/02-constants-define.md) + [03](implementation/03-check-utils.md) | [10](implementation/10-systemapi-check.md) 或 [14](implementation/14-form-check.md)（模式参考）; [05](implementation/05-warning-suppressor.md)（如需抑制） | 原 §7.1 任务路由 |
| 改版本比较逻辑 | [04](implementation/04-version-checker.md) §7 | [03](implementation/03-check-utils.md) §3（defaultValueChecker 等比较函数） | 06 §10 引用 |
| 改系统 API 变换 | [01](implementation/01-plugin-and-transform.md) | — | 01 无交叉引用 |
| 新增/改错误码 | [02](implementation/02-constants-define.md) §3 | [03](implementation/03-check-utils.md) §9（诊断构建/code# 前缀/阻塞机制） | 02 §3 + 03 §9 |
| 改某标签校验逻辑 | 对应 [06-17](implementation/06-since-check.md) | [03](implementation/03-check-utils.md)（回调）; [04](implementation/04-version-checker.md)（版本，如涉及）; [05](implementation/05-warning-suppressor.md)（抑制，如涉及）; [02](implementation/02-constants-define.md)（常量/错误码，如涉及） | 06 §10 引用模式（同类标签同构） |
| 排查告警不触发/误触发 | [troubleshooting](troubleshooting/README.md) | troubleshooting 条目"详见"指向的对应标签文档 + [14](implementation/14-form-check.md) §6（取反，如涉及模式B） | troubleshooting 实际链接 |

### 7.2 任务路由

| 任务 | 阅读文档 | 关键入口 |
|------|----------|----------|
| 修改 `getJsDocNodeCheckConfig` 或 check 回调 | [03-check-utils.md](implementation/03-check-utils.md) | `getJsDocNodeCheckConfig` 四分支 |
| 修改系统 API 变换 | [01-plugin-and-transform.md](implementation/01-plugin-and-transform.md) | `processSystemApi`、`processSystemApiAndLibso` |
| 修改版本比较/格式校验 | [03-check-utils.md](implementation/03-check-utils.md) §3 + [04-version-checker.md](implementation/04-version-checker.md) | `base_version_checker.ts` 的 `compare()` |
| 修改告警抑制 | [05-warning-suppressor.md](implementation/05-warning-suppressor.md) | `api_validate_node.ts` 加 Validator + suppressor |
| 修改权限表达式解析 | [08-permission-check.md](implementation/08-permission-check.md) | `api_check_permission.ts` 的 `JsDocCheckService` |
| 新增/修改常量或错误码 | [02-constants-define.md](implementation/02-constants-define.md) | `api_check_define.ts` + `ERROR_CODE_INFO` |
| 新增校验标签 | [02](implementation/02-constants-define.md) + [03](implementation/03-check-utils.md)，参考 [10](implementation/10-systemapi-check.md)（模式A）或 [14](implementation/14-form-check.md)（模式B） | `getXxxCheckConfig` + `checkXxxValue` |
| 新增告警抑制策略 | [05-warning-suppressor.md](implementation/05-warning-suppressor.md) | Validator + `SUPPRESSWARNINGS_RULE_INFO` |
| 修改某个标签的校验逻辑 | 该标签对应 [06-17](#) 文档（见下方速查表） | 各标签的 `checkXxxValue` |
| 修改诊断构建/hvigor 错误格式 | [03-check-utils.md](implementation/03-check-utils.md) §9 | `buildErrorDiagnostic`、`code#` 前缀 |

### 7.3 路径路由

- 修改 `api_check_utils.ts` -> 核心文件，先读 [03-check-utils.md](implementation/03-check-utils.md)
- 修改 `api_checker/*.ts` -> 先读 `base_version_checker.ts`（抽象基类）+ [04-version-checker.md](implementation/04-version-checker.md)
- 修改 `api_validator/*.ts` -> 先读 `base_warning_suppressor.ts` 和 `api_validate_node.ts` + [05-warning-suppressor.md](implementation/05-warning-suppressor.md)
- 修改 `api_check_define.ts` -> 常量和错误码唯一定义位置，影响全局，先读 [02-constants-define.md](implementation/02-constants-define.md)
- 修改 `rollup-plugin-system-api.ts` -> 注意 ESMODULE vs JSBUNDLE 分支，先读 [01-plugin-and-transform.md](implementation/01-plugin-and-transform.md)
- 修改 `api_check_permission.ts` -> 先读 [08-permission-check.md](implementation/08-permission-check.md)

### 7.4 关键词路由

当任务、issue、日志、API 或变更文件涉及以下关键词时，在规划前阅读对应文档：

| 关键词 | 阅读文档 |
|--------|---------|
| `@since` / `SINCE_TAG` / `checkSinceValue` / `SinceJSDocChecker` / `apiCompatibilityCheck` / `getSinceDiagnosticType` / `SINCE_LEVEL_CONFIG` | [06-since-check.md](implementation/06-since-check.md) |
| `@Available` / `AVAILABLE_TAG` / `checkAvailableDecorator` / `AvailableAnnotationChecker` / `minApiVersion` / `apiAvailable` / `isAvailableDecorator` / `extractMinApiFromDecorator` | [07-available-check.md](implementation/07-available-check.md) |
| `@permission` / `PERMISSION_TAG` / `checkPermissionValue` / `JsDocCheckService` / `validPermission` / `requestPermissions` / `configurePermission` | [08-permission-check.md](implementation/08-permission-check.md) |
| `@syscap` / `SYSCAP_TAG` / `checkSyscapAbility` / `syscapIntersectionSet` / `syscapUnionSet` / `canIUse` / `CanIUseValidator` / `externalApiCheckerMap` / `configureSyscapInfo` | [09-syscap-check.md](implementation/09-syscap-check.md) |
| `@systemapi` / `SYSTEM_API_TAG` / `checkSystemApiValue` | [10-systemapi-check.md](implementation/10-systemapi-check.md) |
| `@test` / `TEST_TAG` / `checkTestValue` / `ohosTest` | [11-test-check.md](implementation/11-test-check.md) |
| `@famodelonly` / `@FAModelOnly` / `FA_TAG` / `checkFaModelOnlyValue` / `moduleJson` / `compileMode` | [12-famodelonly-check.md](implementation/12-famodelonly-check.md) |
| `@stagemodelonly` / `@StageModelOnly` / `STAGE_TAG` / `checkStageModuleValue` | [13-stagemodelonly-check.md](implementation/13-stagemodelonly-check.md) |
| `@form` / `FORM_TAG` / `checkFormValue` / `isCardFile` / 卡片 / widget | [14-form-check.md](implementation/14-form-check.md) |
| `@crossplatform` / `CROSSPLATFORM_TAG` / `checkCrossplatformValue` / `crossplatformDepsConfig` / `crossplatformExternalModule` / `ignoreCrossplatformCheck` | [15-crossplatform-check.md](implementation/15-crossplatform-check.md) |
| `@atomicservice` / `ATOMICSERVICE_TAG` / `checkAtomicserviceValue` / `atomicService` / `bundleType` | [16-atomicservice-check.md](implementation/16-atomicservice-check.md) |
| `@deprecated` / `DEPRECATED_TAG` | [17-deprecated-check.md](implementation/17-deprecated-check.md) |
| `getJsDocNodeCheckConfig` / `getXxxCheckConfig` / `checkXxxValue` | [03-check-utils.md](implementation/03-check-utils.md) + 对应标签文档 |
| 版本比较 / `comparePointVersion` / `parseVersionString` / `defaultValueChecker` / `defaultFormatChecker` | [03-check-utils.md](implementation/03-check-utils.md) §3 + [04-version-checker.md](implementation/04-version-checker.md) |
| `checkVersionRangeIntersection` / `extractVersionRange` / `isVersionRangeIntersect` / 版本范围 | [03-check-utils.md](implementation/03-check-utils.md) §2.6 + [10-systemapi-check.md](implementation/10-systemapi-check.md) §6（取反规则说明） |
| 告警抑制 / `BaseWarningSuppressor` / `CompositeValidator` / `TryCatchValidator` / `SdkComparisonValidator` / `@SuppressWarnings` / `SUPPRESSWARNINGS_RULE_INFO` | [05-warning-suppressor.md](implementation/05-warning-suppressor.md) |
| `BaseVersionChecker` / `SinceJSDocChecker` / `AvailableAnnotationChecker` | [04-version-checker.md](implementation/04-version-checker.md) |
| `ERROR_CODE_INFO` / 错误码 / 11706006-11706017 | [02-constants-define.md](implementation/02-constants-define.md) |
| `buildErrorDiagnostic` / `sdkBuildErrorInfoFromDiagnostic` / `processDescriptionPlaceholders` / `PLACEHOLDER_HANDLERS` / 诊断构建 / hvigor 错误格式 / `code#` 前缀 / 阻塞编译 | [03-check-utils.md](implementation/03-check-utils.md) §9 |

### 各标签校验文档速查

| 标签 | 文档 | 校验模式 | 告警级别 | 错误码 |
|------|------|---------|---------|--------|
| `@since` | [06-since-check.md](implementation/06-since-check.md) | 版本比较（策略模式） | warn/error（可配） | 11706011 |
| `@Available` | [07-available-check.md](implementation/07-available-check.md) | 版本比较（装饰器） | warn/error（可配） | 11706012 |
| `@permission` | [08-permission-check.md](implementation/08-permission-check.md) | 权限表达式解析 | Warning | 无 |
| `@syscap` | [09-syscap-check.md](implementation/09-syscap-check.md) | 设备能力集 + canIUse | Warning | 无 |
| `@systemapi` | [10-systemapi-check.md](implementation/10-systemapi-check.md) | 模式 A（限制使用） | Warning | 无 |
| `@test` | [11-test-check.md](implementation/11-test-check.md) | 模式 A（限制使用） | Warning | 无 |
| `@famodelonly` | [12-famodelonly-check.md](implementation/12-famodelonly-check.md) | 模式 A（限制使用） | Error | 11706008 |
| `@stagemodelonly` | [13-stagemodelonly-check.md](implementation/13-stagemodelonly-check.md) | 模式 A（限制使用） | Error | 11706009 |
| `@form` | [14-form-check.md](implementation/14-form-check.md) | 模式 B（支持声明） | Error | 11706006 |
| `@crossplatform` | [15-crossplatform-check.md](implementation/15-crossplatform-check.md) | 模式 B + 外部模块收集 | Error/Warning（可配） | 11706007 |
| `@atomicservice` | [16-atomicservice-check.md](implementation/16-atomicservice-check.md) | 模式 B（支持声明） | Error | 11706010 |
| `@deprecated` | [17-deprecated-check.md](implementation/17-deprecated-check.md) | 无回调（存在即告警） | Warning | 无 |

### 其他知识

| 你的问题 | 去哪 |
|---|---|
| 常见陷阱/排查 | [troubleshooting/README.md](troubleshooting/README.md) |
| 怎么自测/端到端验证/性能 | [specialized/](specialized/README.md) |

