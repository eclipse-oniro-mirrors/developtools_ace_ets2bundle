# AGENTS.md — system_api 模块

> 最后核对：2026-12-18

本 AGENTS.md 适用于 `compiler/src/fast_build/system_api/` 子目录及其全部子目录。它是 **系统 API 变换 + API 兼容性校验** 子系统的开发规范入口。

## 1. 模块定位

本模块是 ArkTS 编译工具链 Rollup 插件链中的 **apiTransform** 插件（第 6 位），有两条独立业务线：

| 业务线 | 触发方式 | 核心文件 |
|--------|----------|----------|
| 系统 API 变换 | Rollup 插件 hook | `rollup-plugin-system-api.ts` |
| API 兼容性校验 | tsc checker 回调（etsChecker 插件触发） | `api_check_utils.ts`、`api_checker/`、`api_validator/` |

**关键**：校验链路由 etsChecker 插件（第 3 位）的 `buildStart()` 触发，不是由 apiTransform 插件触发。

## 2. 前置义务：必须先读知识库

本模块知识库已迁至**通用知识库**（由 `opencode-sdd-insight` 插件下发到本地，跨平台）。KB 根目录由该插件按 OS 约定解析，并通过全局指令注入每个会话（以下任一方式定位）：

- **必须**：取 sdd-insight 注入的全局指令中的 KB 根目录（本机已自动可用，跨平台）。
- Windows：`%LOCALAPPDATA%\sdd-insight\kb`。
- macOS / Linux：`~/.local/share/sdd-insight/kb`。

**模块 KB 子路径**（相对 KB 根目录）：`specifications/sdk/developtools_ace_ets2bundle_sdk_lint/`

以下简称「模块 KB」。下文所有 `implementation/`、`specialized/`、`troubleshooting/` 路径均相对模块 KB。若该目录缺失或不完整，先运行 `sdd-kb`（opencode 命令）查看状态、`sdd-kb force` 强制重新下载，完成后再查；仍找不到说明 sdd-insight 插件未安装或未启用。

本模块的任何代码分析、修改或 ODK 流程任务，**每个阶段开始前**必须完成以下两步，缺一不可（ODK 流程按阶段路由，不是整个需求一次性完成；单次代码修改/分析任务按任务类型路由一次即可）：

1. **读模块 KB 的 `README.md`**：会话内开始必读；连续工作且已读过可免重复。
2. **按模块 KB `README.md` 的「实现路由」路由表，用本阶段的关键词/路径/任务类型重新匹配**，命中后必须**实际打开并阅读**命中的目标文档，不是只看路由表。**只读命中项，不要求全量阅读**——渐进式按需加载。

### 阶段 → 路由要点（ODK 流程任务）

> 渐进式按需读取：每个阶段只路由本阶段关键词命中的文档。禁止两件事——①整个需求只在第一阶段路由一次；②每阶段全量读所有 KB 文档。

| ODK 阶段 | 路由输入（用这些关键词/路径去「实现路由」匹配） |
|---|---|
| propose | 需求类型关键词（对应「实现路由」的需求速查表行，如「新增校验标签」「改告警抑制策略」）、分级判断涉及的能力、影响范围内文件路径 |
| spec | 本阶段产出的契约要素关键词：错误码、错误消息、诊断行为、所参照的既有标签模式 |
| design | 设计选型关键词：接入点、变换、配置加载、缓存、状态、版本比较、抑制 + 计划修改的文件路径 |
| plan | 每个 Task 将改的文件路径 + 验证方式关键词（自测/端到端/性能验证） |
| implement | 正在改的文件路径 + 验证执行、问题排查关键词（告警不触发/误触发） |
| review / validate | 复核发现的问题关键词 + 所改文件路径 |

**禁止只读模块 KB 的 `README.md` 就开始本阶段任务**——不按「实现路由」展开到具体目标文档，视为未履行前置义务。若「实现路由」全部路由表均无命中，必须在回答中写明"已查「实现路由」，无匹配"再继续，不得静默跳过。

**截断补读**：目标文档的读取被截断时，必须续读至文档结尾后才能继续该阶段任务，不得带着截断状态工作。

**回答时必须声明**：每轮涉及模块工作的回答，声明**本轮所属阶段**、按「实现路由」实际阅读了哪篇（哪几篇）目标文档、命中的路由关键词/路径。无声明视为未履行前置义务。

> 本文件不承载导航与实现细节；新增/调整模块 KB 结构时只改模块 KB 的 `README.md`，不改本文件。

## 3. 约束边界

### 不变量

> 下表左列为**本仓维护的不变量陈述**（自包含）。右列是**路由关键词**（符号/术语）：详细解释经模块 KB `README.md`「实现路由」按关键词匹配命中文档后阅读。不直接引用 KB 文件名/章节号。

| 不变量 | 路由关键词（经「实现路由」匹配） |
|---|---|
| getJsDocNodeCheckConfig 参数语义（引用方/声明方） | `getJsDocNodeCheckConfig`、`getXxxCheckConfig` |
| check 回调返回 true=需告警 | `checkXxxValue`、check 回调 |
| checkVersionRangeIntersection 取反（!isflag） | `checkVersionRangeIntersection`、模式 A/B 取反、版本范围 |
| SDK 版本字段对照（比较/范围用不同字段，别混） | 版本比较、`comparePointVersion` |
| @Available/@since 互斥分支 | `@Available`、`@since` |
| BaseWarningSuppressor 只为注册标签 | `BaseWarningSuppressor`、`SUPPRESSWARNINGS_RULE_INFO` |
| MSF_INTEGER_VERSION=26 分界 | `MSF_INTEGER_VERSION`、版本格式校验 |
| ESMODULE/JSBUNDLE 变换差异 | ESMODULE、JSBUNDLE、系统 API 变换 |

### 禁止事项
- **禁止只读模块 KB 的 `README.md` 就开始本模块任务**：必须再按 README「实现路由」路由表展开到命中的目标文档并阅读（见 §2 前置义务）
- 禁止直接编辑 `lib/`，必须编辑 `src/` 然后运行 `npm run build`
- 禁止硬编码标签名/装饰器名，必须使用 `api_check_define.ts` 中的常量
- 禁止硬编码错误码，必须使用 `ERROR_CODE_INFO` 映射
- 禁止混淆 ESMODULE 和 JSBUNDLE 变换逻辑
- 禁止在新增校验标签时不更新 `ERROR_CODE_INFO`
- 禁止在新增告警抑制策略时不检查 `SUPPRESSWARNINGS_RULE_INFO` 注册
- **禁止修改与当前任务不相关的文件**：只修改计划中声明的文件；验证时用 `npx eslint <具体文件> --ext .ts`（不带 `--fix`）做只读检查，禁止运行 `npm run lint`（`eslint --fix ./src --ext .ts`）等会批量修改全仓库源文件的命令；`npm run build` 的 `generateDeclarations` 步骤在本地缺少 `interface/sdk-js` 目录时会失败，可用 `npx babel ./src --out-dir lib --extensions .ts --ignore ./src/interop` 替代验证编译

### 缓存注意事项
- `jsDocNodeCheckConfigCache`：两级缓存（fileName -> sourceFileName -> config）
- `fileAvailableCheckPlugin` / `fileApiAvailableCheckPlugin`：文件级缓存
- `availableNodeCheckConfigCache`：节点级去重（fileName::pos::end）
- `arkuiDependenceMap`：ArkUI 依赖路径缓存
- 修改配置构建逻辑后需确保缓存 key 和失效逻辑正确

## 4. 全局状态依赖

依赖 `main.js` 中的全局可变状态：`projectConfig`、`systemModules`、`extendSdkConfigs`、`ohosSystemModulePaths`、`allModulesPaths`、`crossplatformExternalModule`、`crossplatformDepsConfig`、`externalApiCheckPlugin`、`externalApiCheckerMap`、`fileAvailableCheckPlugin`、`fileApiAvailableCheckPlugin`。

**构建间必须通过 `resetMain()` 重置。**

## 5. 验证闭环

从 `compiler/` 目录执行：
```bash
npm run build    # 构建，生成 lib/（generateDeclarations 在本地缺少 interface/sdk-js 时会失败，可用 npx babel ./src --out-dir lib --extensions .ts --ignore ./src/interop 替代）
npm run lint     # ESLint 检查（带 --fix，会批量修改 src/ 下文件，禁止在任务验证时使用；只读检查用 npx eslint <具体文件> --ext .ts）
npm test         # 运行测试（UI/transform 回归）
npm run arkTest  # Ark 编译器测试
npm run etsTest  # Transform 测试
```

### 验证方式选择（本地效果验证 / 单元测试 / 端到端测试）

在 ODK `implement` 中所有代码实现 Task 完成后、进入测试步骤时，**向用户提示选择验证方式**：

> **技能优先检查**：规划或执行验证/构建/评审等执行性方案前，先检索会话可用技能列表（按能力关键词匹配，如「验证/本地/e2e/构建」），已有专用 skill 就直接用，不要自行拼装脚本重复造轮子；未命中再自行实现。

| 选项 | 适用场景 | 执行内容 |
|---|---|---|
| **本地效果验证** | 改了校验标签逻辑/告警抑制策略/系统API变换正则/版本比较/常量定义/Extension 检查等 system_api 业务逻辑 | 用会话可用技能列表中命中「system_api 本地效果验证」能力，本地跑 serviceChecker/apiTransform 验证 system_api 三形态（诊断/变换/收集），秒级，不需 DevEco/SDK 替换 |
| **单元测试** | 内部工具函数变更、签名没变、单元测试覆盖充分 | `npm test` + `npm run arkTest` + `npm run etsTest` |
| **端到端测试（备选）** | 本地效果验证前置不满足（缺 ohos-typescript）或需验证 hvigor 真实集成 | 用会话可用技能列表中命中「SDK 工具链端到端验证」能力的专用 skill 替换 SDK ets-loader/lib + hvigor 真实构建恢复 |

**本地效果验证**：轻量、秒级、system_api 三形态覆盖（A 诊断/B 变换/C 收集），不需 DevEco/SDK 替换/hvigor。
- 前置：`node_modules/typescript` 必须是 ohos-typescript 魔改版（自动检查；缺则从 third_party/typescript 源码仓 `npm install && npm run build:compiler && npm pack` 注入）。arkguard 缺失时自动用进程内 stub 替代（不写盘，不影响真实注入）。


**备选端到端测试**：当本地效果验证前置不满足（缺 ohos-typescript 且无法注入），或需验证 hvigor 真实集成（全链路构建）时使用。重：需 DevEco + SDK 替换/恢复 + hvigor 构建。

**判断依据**：system_api 业务逻辑变更（校验/变换/收集）使用本地效果验证；仅当需 hvigor 全链路或缺 ohos-typescript 时走端到端。

### 完成定义
- 请求的行为已实现
- `npm run build` 无错误通过
- `npm run lint` 通过
- `npm test` 在受影响区域通过
- 知识库已检查；发现错误或缺失用 `sdd-issue` 上报（本地刷新用 `sdd-kb force`）
- 不包含无关的格式化、重构或顺手变更

### 完成自检
- 已完成 §2 本阶段两步前置（按阶段重新经「实现路由」匹配到命中目标文档、截断已补读）并在回答中声明所属阶段、命中的文档与关键词
- 声明任务/需求完成前，**必须逐项对照上方「完成定义」检查**
- 任何未达标项必须**主动报告**（哪一项、未通过原因），不得静默跳过
