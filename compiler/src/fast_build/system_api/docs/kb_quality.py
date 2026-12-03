#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Huawei Device Co., Ltd.
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
"""
system_api KB 质量评分脚本（docs/kb_quality.py）。

对 docs/kb/ 下 KB 文档按五维度自动评分（满分 100），输出得分与扣分明细。
准确性维度需手动对照源码，脚本不评——但会按"最后核对"日期排序产出抽检队列。

评分维度（满分 100）：
  一致性    35分   引用的 .ts 源文件存在 + .md 链接可达
                  （抓"代码变了文档没跟着变"的真过时——函数/文件没了=脱节）
  结构合规  25分   必填节齐全（标签7节/机制2节，按文档类型选模板）
  简洁度    25分   行数阈值（>300 留意 / >500 扣 / >800 重扣）
  元数据    10分   "最后核对"日期字段存在 + 一级标题格式
  命名规范   5分   文件名 kebab-case

日期不评分：稳定知识老了不该扣分。日期只用于"一致性通过的文档里，
挑最老的优先做手动准确性抽检"——因为"函数还在但行为可能变了"这种
隐性漂移 grep 看不出来，只能人工查，老文档风险更高。

跳过：README.md（索引页）、specialized/（承认的占位）、troubleshooting/（模板页）。

Usage:
  python3 docs/kb_quality.py              # 评分总览 + 低分清单 + 抽检队列
  python3 docs/kb_quality.py --detail     # 每篇扣分明细
  python3 docs/kb_quality.py --min 90     # 仅列出 <90 分的
"""
from __future__ import annotations

import re
import sys
import argparse
from dataclasses import dataclass, field
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]  # system_api/
KB_DIR = REPO / "docs" / "kb"

# 标签文档必填节（"概" 匹配概述/概览/设计概览，不拘泥用词和编号）
TAG_SECTIONS = ["概", "常量定义", "配置构建", "生效条件",
                "Check 回调", "开发任务指南", "源码索引"]
# 机制文档必填节（中间职责节自由分节不查；被引用清单即使为"无"也该有）
MECHANISM_SECTIONS = ["概", "关键函数索引", "被引用清单"]


@dataclass
class Score:
    path: str
    kind: str
    got: int = 0
    total: int = 100
    date: str = ""
    deductions: list[tuple[str, int, str]] = field(default_factory=list)

    @property
    def score(self) -> float:
        return round(self.got / self.total * 100, 1) if self.total else 0.0


def classify(rel: str) -> str:
    """按路径判文档类型：implementation/01-05=机制，06-17=标签，其余=other。"""
    rel = rel.replace("\\", "/")  # Windows 路径归一化
    if "implementation/" not in rel:
        return "other"
    name = Path(rel).name
    try:
        num = int(name.split("-")[0])
        return "mechanism" if num <= 5 else "tag"
    except ValueError:
        return "other"


def extract_date(text: str) -> str:
    """提取"最后核对：YYYY-MM"，用于抽检排序（不参与评分）。"""
    m = re.search(r"最后核对[：:]\s*(\d{4}-\d{2})", text)
    return m.group(1) if m else ""


def check_consistency(text: str, doc_path: Path) -> tuple[int, list]:
    """一致性 35分：.ts 源文件存在 + .md 链接可达。

    只检查 system_api 自管的源码文件（按前缀白名单），跳过：
    - .d.ts（SDK 声明文件，不属本模块）
    - 含 * 的通配符模式
    - / 或 < 开头的示例/占位路径
    - 跨仓/跨模块文件（ets_checker.ts、third_party/ 等不在 system_api/ 下）
    """
    internal_prefixes = ("api_check_", "rollup-plugin-system-api",
                         "api_checker/", "api_validator/")

    def is_internal(ref: str) -> bool:
        if ref.endswith(".d.ts") or ".d.ts" in ref:
            return False
        if "*" in ref or "<" in ref or ">" in ref:
            return False
        if ref.startswith(("/", "<")):
            return False
        return any(ref.startswith(p) or ref.lstrip("./").startswith(p)
                   for p in internal_prefixes)

    got = 35
    ded: list[tuple[str, int, str]] = []

    # .ts 源文件引用（backtick 包裹，可能带 :行号）
    seen: set[str] = set()
    for m in re.finditer(r"`([^`]+\.ts)(?::\d+(?:-\d+)?)?`", text):
        ref = m.group(1).split(":")[0]  # 去行号
        if ref in seen or not is_internal(ref):
            continue
        seen.add(ref)
        target = REPO / ref
        if not target.exists():
            got -= 3
            ded.append(("一致性", 3, f"源码文件不存在: {ref}"))

    # .md 链接（markdown 链接 + backtick 引用）
    md_refs: set[str] = set()
    for m in re.finditer(r"\[[^\]]*\]\(([^)]+\.md)\)", text):
        md_refs.add(m.group(1))
    for m in re.finditer(r"`([^`]*\.md)`", text):
        md_refs.add(m.group(1))
    for link in md_refs:
        if link.startswith(("http", "#", "mailto:")):
            continue
        target = (doc_path.parent / link).resolve()
        if not target.exists():
            got -= 2
            ded.append(("一致性", 2, f".md 链接失效: {link}"))

    return max(0, got), ded


def check_structure(text: str, kind: str) -> tuple[int, list]:
    """结构合规 25分：必填节齐全。other 类型不查（跳过）。"""
    if kind not in ("tag", "mechanism"):
        return 25, []

    required = TAG_SECTIONS if kind == "tag" else MECHANISM_SECTIONS
    headings = " ".join(re.findall(r"^##\s+.+", text, re.MULTILINE))

    got = 25
    ded: list[tuple[str, int, str]] = []
    for sec in required:
        if sec not in headings:
            got -= 5
            ded.append(("结构", 5, f"缺节: {sec}"))
    return max(0, got), ded


def check_conciseness(text: str) -> tuple[int, list, int]:
    """简洁度 25分：行数阈值。"""
    lines = len(text.splitlines())
    got = 25
    ded: list[tuple[str, int, str]] = []
    if lines > 800:
        got -= 15
        ded.append(("简洁度", 15, f"{lines} 行（>800），严重超长，考虑拆分"))
    elif lines > 500:
        got -= 10
        ded.append(("简洁度", 10, f"{lines} 行（>500），偏长，考虑精简"))
    elif lines > 300:
        got -= 5
        ded.append(("简洁度", 5, f"{lines} 行（>300），留意"))
    return max(0, got), ded, lines


def check_metadata(text: str) -> tuple[int, list]:
    """元数据 10分：最后核对日期字段存在（5分）+ 一级标题格式（5分）。"""
    got = 10
    ded: list[tuple[str, int, str]] = []
    lines = text.splitlines()
    title = lines[0] if lines else ""
    if not title.startswith("# "):
        got -= 5
        ded.append(("元数据", 5, "无一级标题（应以 '# ' 开头）"))
    if not re.search(r"最后核对[：:]\s*\d{4}-\d{2}", text):
        got -= 5
        ded.append(("元数据", 5, "缺'最后核对：YYYY-MM'日期字段"))
    return max(0, got), ded


def check_naming(path: Path) -> tuple[int, list]:
    """命名规范 5分：文件名 kebab-case（允许数字前缀，如 01-plugin-and-transform）。"""
    stem = path.stem  # 不含 .md
    ded: list[tuple[str, int, str]] = []
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", stem):
        return 0, [("命名", 5, f"文件名非 kebab-case: {path.name}")]
    return 5, []


def score_doc(path: Path) -> Score:
    rel = str(path.relative_to(REPO))
    text = path.read_text(encoding="utf-8")
    kind = classify(rel)
    date = extract_date(text)

    c_got, c_ded = check_consistency(text, path)
    s_got, s_ded = check_structure(text, kind)
    k_got, k_ded, _ = check_conciseness(text)
    m_got, m_ded = check_metadata(text)
    n_got, n_ded = check_naming(path)

    return Score(
        path=rel, kind=kind,
        got=c_got + s_got + k_got + m_got + n_got,
        date=date, deductions=c_ded + s_ded + k_ded + m_ded + n_ded,
    )


def _format_deductions(deductions: list[tuple[str, int, str]]) -> list[str]:
    """格式化扣分明细为带缩进的字符串列表（抽出 run() 最内层循环以降低嵌套深度）。"""
    return [f"        - [{dim}-{pt}] {reason}" for dim, pt, reason in deductions]


def run(min_score: float = 80, detail: bool = False) -> int:
    # 收集文档：跳过 README.md（索引页）、specialized/（承认的占位）和 troubleshooting/（模板页）
    docs = [
        f for f in sorted(KB_DIR.rglob("*.md"))
        if f.name != "README.md"
        and "specialized/" not in f.relative_to(REPO).as_posix()
        and "troubleshooting/" not in f.relative_to(REPO).as_posix()
    ]

    scores: list[Score] = []
    for f in docs:
        try:
            scores.append(score_doc(f))
        except Exception as e:
            scores.append(Score(path=str(f.relative_to(REPO)), kind="error",
                                got=0, deductions=[("Z", 100, str(e))]))

    scores.sort(key=lambda s: s.score)
    total = len(scores)
    avg = sum(s.score for s in scores) / total if total else 0

    out: list[str] = []
    out.append("=" * 60)
    out.append("system_api KB 质量评分报告")
    out.append("=" * 60)
    out.append(f"\nKB 数: {total}  平均分: {avg:.1f}")
    out.append(f"  >=90: {sum(1 for s in scores if s.score >= 90)}  "
               f"80-89: {sum(1 for s in scores if 80 <= s.score < 90)}  "
               f"<80: {sum(1 for s in scores if s.score < 80)}")

    # 低分清单
    low = [s for s in scores if s.score < min_score]
    if low:
        out.append(f"\n【低分清单】(< {min_score})")
        for s in low:
            out.append(f"  {s.score:>5.1f}  {s.path}  [{s.kind}]")
            if detail:
                out.extend(_format_deductions(s.deductions))
    else:
        out.append(f"\n【低分清单】无 (< {min_score})")

    if detail:
        out.append("\n【全量扣分明细】")
        for s in scores:
            if s.deductions:
                out.append(f"\n  {s.score:>5.1f}  {s.path}  [{s.kind}]  最后核对: {s.date or '无'}")
                out.extend(_format_deductions(s.deductions))

    # 准确性抽检队列：一致性通过（无一致性扣分）+ 按日期老→新排序
    out.append("\n【准确性抽检队列】(一致性通过，按日期老→新，优先抽检最老的)")
    out.append("  这些文档引用的源码/链接都在，但'函数还在行为可能变了'的隐性漂移")
    out.append("  grep 看不出来——挑日期最老的优先人工读源码比对。")
    passing = [s for s in scores if not any(d[0] == "一致性" for d in s.deductions)]
    passing.sort(key=lambda s: s.date or "0")
    for s in passing[:10]:
        out.append(f"  {s.date or '无日期':>7}  {s.score:>5.1f}  {s.path}")

    print("\n".join(out))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="system_api KB 质量评分")
    parser.add_argument("--detail", action="store_true", help="打印每篇扣分明细")
    parser.add_argument("--min", type=float, default=80, help="低分阈值（默认 80）")
    args = parser.parse_args(argv)
    return run(min_score=args.min, detail=args.detail)


if __name__ == "__main__":
    sys.exit(main())
