---
name: ssot-align
description: "已有 SSoT 设计目录按现行规范与工具对齐升级时使用：只看设计产物本身、不查 SSoT 历史也不读业务代码，先判 upstream compile gating 与 blocking error diagnostics，再做 6-dimension conformance audit，输出 top-down DAG 切片任务单、全量 context-isolated review 闭环与待拍板项；只报告不改文件。与三大载体手册同读，先读 ssot。"
hide: true
---

# ssot-align：已有 SSoT 产物的现行规范对齐

> [!WARNING]
> 唯一依据是 `<design>` 现存产物对照当前手册与 `ssot` 工具。严禁读取或参考 SSoT 自身 git 历史、版本日志或旧版假设，严禁读业务代码与旧非 SSoT 文档。

| 项 | 内容 |
|---|---|
| Input | `<design>`；可选局部范围（默认全设计） |
| Read | `<design>/` 全部产物；三载体手册与参考手册 |
| Write | 无 |
| Run | `ssot check <design>`、`ssot explain check <design> --json`（只读）、`ssot render <design>`；对齐前后 `git rev-parse HEAD` 与 `ssot changes --base` |
| Output | 见 `ALN-5` |
| Escalate | `vagueness` 被写死或压平、需求与载体矛盾且无出处：交用户；需重判落点：交 `ssot-judge` |

## ALN-1 盘点与 `upstream compile gating`

1. `git rev-parse HEAD` 记下对齐起点。
2. 列出全部 `@<precisification>` 文件，以及不属于现行布局（`requirements.md`、`structure/`、`theory/`、`contract/`、`behavior/`、`.gen/`、`explain/`、`diff/`）的遗留文件。
3. 设充足的 `--deadline` 运行 `ssot check`，并运行只读 `ssot explain check`。退 `3` 时调大 `--deadline` 重跑，不视作零错误。
4. 存在阻断下游的 error（`precisification.*`、上层 `compile.*`、`struct.*`、`theory.module`、`contract.module`、`gen.stale`）时，跳过 `ssot render`（它不检验 `.gen/`，不能代替 `check`），只输出波次 1，波次 2 仅列预检发现；波次 1 清零后重跑本卡。只对齐局部范围时，受查层均已完整编译、模拟与回放即可继续。
5. 没有阻断时可运行 `ssot render` 核对 C4 视图是否导出完整，预留足够超时并清理临时输出。

波次 1 按以下次序派发，归属查 `CLI-4`：`precisification.*` → `compile.c4` 与 `struct.*` → `.gen/structure*` 的 `gen.stale` → 理论层 error → 契约层 error → `.gen/contract*` 的 `gen.stale` → 行为层 error → 需求 error。

## ALN-2 `6-dimension conformance audit`

无阻断后，逐维检查工具未必报 `error` 的规范漂移：

| 维度 | 检查要点 | 归属 |
|---|---|---|
| 1. 需求归属 | `requirement.allocation`、`hint.requirement-unallocated`；`.c4` 是否偷写 `REQ-*`；锚点是否滥贴 | `ssot-requirement` + 对应写作 skill |
| 2. 跨层去重 | 比对 `.gen/contract*.qnt` 已生成的 `pure def`/`pure val`/`FnGraph_<fn>` 与行为模块手写定义，找出手写副本；`gen.function` 逐条定为改 VDM 使其可 lower、改用 `FnGraph_<fn>` 或保留 | `ssot-write-behavior`；必要时理论/契约写作 skill |
| 3. 层级与过度建模 | 假 C4 元素或 `#theory`；过度拆分的 `component`；未过准入的模块；理论层混入单业务定义；操作收 `fudge factor`；`state` 或行为 `var` 藏进度字段 | `ssot-judge` 或对应写作 skill |
| 4. `specification determinacy` | `spec.loose`、隐式定义、`token`、`is not yet specified`、无出处显式体与每步 `nondet` 是否写对；变体是否完整且仅在模糊点不同 | 对应写作 skill；疑似压平或判不出是否已选定的交用户 |
| 5. 工具查不出的红线 | `ext wr` 在各 `or` 分支漏约束；`safety` 合取项缺 `val witness*`；显式函数缺期望规格注释或与体矛盾 | 对应写作 skill |
| 6. 头指令与呈现 | `@title`/`@hazard`/`@contracts` 头指令、`epoch_<id>`；源码混入概念转译导读；`explain/` 新鲜度、`explain.jargon` 与 `REQ-*` 链接缺口 | 头指令交写作 skill；`explain/` 留到 `ALN-4` |

## ALN-3 波次 2 排序

- 次序：结构与部署 → 需求片段 → 理论 → 契约 → `ssot gen` → 行为。拆合元素、去 `#contract` 或改变归属的项，先交 `ssot-judge`。
- 上游零 `error` 后再启动依赖它的下游。
- `reason` 只写精确位置、违背的规则与来源依据。
- 陈旧 `.gen/*@*` 由 `ssot gen` 清理；混入的非 SSoT 旧文档单列清单交用户确认移出。

## ALN-4 收口

1. 运行 `ssot changes <design> --base <对齐起点>`。对齐改动应以 `equivalent`、`sampled-equivalent` 或预期 `refinement` 为主；出现非预期 `weakening`、`incomparable`、`breaking`、`inconclusive` 或 `removed` 时先核查是否误改规格。
2. 无论本次是否修改，对全部视图与模块逐切片派发 `ssot:reviewer`；`blocker` 接回对应写作 skill 或 `ssot-judge` 后复检，直至零 `blocker`。
3. 提交后按 `ORCH-4` 同步呈现。

## ALN-5 交付模板

待用户裁决项用听众母语（业务与工程领域语言）概念转译写出：讲清真实场景、当前设计的做法与各方案的行为差别，不堆砌标识符、枚举名或行号。

```markdown
### 1. 盘点与阻断状态
- 起点：`<hash>`；产物：structure=<n> / theory=<n> / contract=<n> / behavior=<n> / 变体=<列表> / 遗留=<列表>
- `ssot check` 退出码=<…>；被阻断层=<无 / 层与原因>；`explain check`=<fresh/stale/missing/orphaned/jargon/naming>
- 需先清波次 1 再重入：<是 / 否>

### 2. 波次 1
- <无 / 按次序 {skill, target, reason}>

### 3. 波次 2（六维任务单）
- 执行序：<…>
- 维度 1..6：<各自 无 / {skill, target, reason}>
- 转交评审的 info：<按切片归组>

### 4. 全量评审切片
- 结构：<视图 id>；理论：<模块>；契约：<fqn>；行为：<模块>

### 5. 待同步呈现
- <missing/stale/orphaned/jargon 数量；需补 REQ-* 链接或重写的模块>

### 6. 待用户裁决
- <无 / 编号 + 业务问题 + 当前行为 + A/B/C 的后果差别>
```
