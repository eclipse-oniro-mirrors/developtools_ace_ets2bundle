# AGENTS.md — system_api 模块

> 最后核对：2026-12-01

本 AGENTS.md 适用于 `compiler/src/fast_build/system_api/` 子目录及其全部子目录。它是 **系统 API 变换 + API 兼容性校验** 子系统的开发规范入口。

## 1. 模块定位

本模块是 ArkTS 编译工具链 Rollup 插件链中的 **apiTransform** 插件（第 6 位），有两条独立业务线：

| 业务线 | 触发方式 | 核心文件 |
|--------|----------|----------|
| 系统 API 变换 | Rollup 插件 hook | `rollup-plugin-system-api.ts` |
| API 兼容性校验 | tsc checker 回调（etsChecker 插件触发） | `api_check_utils.ts`、`api_checker/`、`api_validator/` |

**关键**：校验链路由 etsChecker 插件（第 3 位）的 `buildStart()` 触发，不是由 apiTransform 插件触发。

## 2. 前置义务：必须先读知识库

本模块的任何代码分析、修改或 ODK 流程任务，开始前必须完成以下两步，缺一不可：

1. **读 `docs/kb/README.md`**。
2. **按 README §7「实现路由」展开**：在 §7.1–§7.4 用本次任务的关键词/路径/任务类型匹配，命中后必须**实际打开并阅读**命中的目标文档，不是只看路由表。

**禁止只读 `docs/kb/README.md` 就开始任务**——不按 §7 路由展开到具体目标文档，视为未履行前置义务。若 §7 全部路由表均无命中，必须在回答中写明"已查 §7 路由，无匹配"再继续，不得静默跳过。

**回答时必须声明**：按 §7 路由实际阅读了哪篇（哪几篇）目标文档、命中的路由关键词/路径。无声明视为未履行前置义务。

> 本文件不承载导航与实现细节；新增/调整 `docs/` 结构时只改 `docs/kb/README.md`，不改本文件。

## 3. 约束边界

### 不变量

| 不变量 | 去哪查 |
|---|---|
| getJsDocNodeCheckConfig 参数语义（引用方/声明方） | `docs/kb/implementation/03-check-utils.md` §1.0 |
| check 回调返回 true=需告警 | `docs/kb/implementation/03-check-utils.md` §2 |
| checkVersionRangeIntersection 取反（!isflag） | `docs/kb/implementation/10-systemapi-check.md` §6.2、`docs/kb/implementation/14-form-check.md` §6 |
| SDK 版本字段对照（比较/范围用不同字段，别混） | `docs/kb/implementation/03-check-utils.md` §2.6 |
| @Available/@since 互斥分支 | `docs/kb/implementation/06-since-check.md`、`docs/kb/implementation/07-available-check.md` §4 |
| BaseWarningSuppressor 只为注册标签 | `docs/kb/implementation/05-warning-suppressor.md` §2.4 |
| MSF_INTEGER_VERSION=26 分界 | `docs/kb/implementation/02-constants-define.md` §7、`docs/kb/implementation/03-check-utils.md` §3.2 |
| ESMODULE/JSBUNDLE 变换差异 | `docs/kb/implementation/01-plugin-and-transform.md` §3 |

### 禁止事项
- **禁止只读 `docs/kb/README.md` 就开始本模块任务**：必须再按 README §7 路由展开到命中的目标文档并阅读（见 §2 前置义务）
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

### 完成定义
- 请求的行为已实现
- `npm run build` 无错误通过
- `npm run lint` 通过
- `npm test` 在受影响区域通过
- 知识库已检查并按需更新（流程见 `docs/kb-update/SKILL.md`）
- 不包含无关的格式化、重构或顺手变更

### 完成自检
- 已完成 §2 两步前置（读 README + 按 §7 路由展开到目标文档）并在回答中声明命中的文档与关键词
- 声明任务/需求完成前，**必须逐项对照上方「完成定义」检查**
- 任何未达标项必须**主动报告**（哪一项、未通过原因），不得静默跳过
- 新增/修改源文件后必须检查知识库是否需要更新：`docs/kb/README.md` 文件导航（§2）和实现路由（§7）是否需要补条目
