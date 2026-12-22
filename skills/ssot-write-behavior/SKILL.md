---
name: ssot-write-behavior
description: "SSoT behavior module 写作任务卡：围绕单个 falsifiable hazard 编写或删除 design/behavior/<Q>.qnt 及 @<precisification>（orthogonal state decomposition、participant、epoch_<id>、safety 与 reachability witness），处置回放诊断并交付评审。与 ssot、ssot-quint、ssot-vdm 同读。"
hide: true
---

# ssot-write-behavior：为一个 `falsifiable hazard` 写 `behavior module`

> [!WARNING]
> **入口前提与红线**：所接 `contract module` 集 `M` 及其传递 `import` 的 `theory module` 在 `check --view` 下必须零 `error`，否则先修上游再进本切片。严禁声明 `assume`、严禁重写 VDM 契约事实、严禁建模状态机进度、严禁删除 `val witness*` 制造 `vacuous pass`、严禁修改 `explain/`。写法细则见 `ssot-quint`，本卡只给执行步骤。

`target` 为 Quint 模块名 `Q`。切片范围：`behavior/<Q>.qnt` 及 `behavior/<Q>@<precisification>.qnt`。契约模块集 `M` 为 `Q` 引用的 `contract module`（`Q` 不存在时取 `reason` 所列）；视图集 `V` 按 `SSOT-4` 取 `M` 所属元素的父视图集（`Q` 未接契约时 `V` 为空）。

| 项 | 内容 |
|---|---|
| Input | `Q`；`reason`（`falsifiable hazard`、接入的 `contract module`、`REQ-*` 与精度含热点暴露的故障环境，或评审发现） |
| Read | `behavior/<Q>.qnt`、变体及所 `import` 非生成行为模块；`.gen/contract*.qnt`；`M` 及所 `import` 理论模块的导出签名、操作 `pre`/`post`、函数 `pre`/`post` 或显式体；`M` 在 `structure/*.c4` 信息；`requirements.md` 原文与 `traceability allocation`；`check` 输出 |
| Write | `behavior/<Q>.qnt` 及全部 `@<precisification>.qnt`；`requirements.md` 中本切片增删 `REQ-*` 片段的 `allocation target` `behavior`（移空时写 `unformalized`；不改原文与摘录） |
| Run | `ssot gen <design>`；对 `V` 每视图 `ssot check <design> --view <视图>`（`V` 空时全量 `ssot check <design>`）；交付时对 `V` 每视图加 `--guard-base <起点>`（`V` 空用 `--view index --guard-base <起点>`） |
| Output | 改动摘要与附着 `REQ-*`；每次 `check`（`V` 空时为全量 `ssot check <design>`）结果、退出码与留下的 `info`；`traceability allocation` 改动与交 `ssot-requirement` 编号；评审材料：设计目录与每次 `check` 诊断 |
| Escalate | 见 `WBEH-4` |

## WBEH-1 核对前提、`falsifiable hazard` 与 `deletion path`

- **`deletion path`**：`ssot-judge` 判定该 `falsifiable hazard` 不再成立或无需建模时，本切片仅执行三步后直接交付：
  1. 删除 `behavior/<Q>.qnt` 及其全部 `behavior/<Q>@*.qnt`（如有 `orphaned overlay`，待形式评审通过后交主会话派发 `ssot:presenter` 按 `ssot-present` 清理）。
  2. 在输出中列出仍 `import Q` 的其他 `behavior module`（后续交对应 `ssot-write-behavior`）。
  3. 从 `requirements.md` 中本模块移除的 `REQ-*` 对应片段去掉 `allocation target` `behavior`；若片段不再有其他目标，暂改为 `unformalized` 并交 `ssot-requirement` 重判。
- **核对上游前提**：确认 `M` 及其传递 `import` 的 `theory module` 在 `check --view` 下零 `error`；有 `error` 时先接对应 `ssot-write-theory` 或 `ssot-write-contract`。
- **头指令与最小接入**：模块顶部写规范头指令 `// @title: <short technical title>`、`// @hazard: <falsifiable hazard>`、`// @contracts: <ModA, ModB>`（严禁在源码写外行中文导读）；只接该 `falsifiable hazard` 与热点故障环境所需的契约与 `environment actor`（`QNT-1`）。

## WBEH-2 写 `behavior module`

1. **导入 `.gen/contract`**：经 `../.gen/contract` 导入所需 `contract` 与可达 `theory` 模块（`QNT-2`），不手改 `.gen/`，不重写任何 VDM 类型、操作、函数或事实。
2. **`orthogonal state decomposition` 与唯一 `Call`**：按「`participant-local state` / `causal token`（`handoff set`，崩溃清空）vs `in-flight message channel`（`message soup`，跨崩溃保留）vs `contract state variable`（持久化）」拆分状态——声明 `contract state variable`（`init` 直赋 `<别名>::initial`）、`participant` 局部状态、在途通道与唯一 `Call` 变量。
3. **按 `post` 前进与局部知识**：集中编写按 `post` 更新 `contract state variable` 的动作并写入对应 `Call variant`；每步只用输入、局部状态或前调用返回值，完整处理被调操作的每个 `result variant`；对未建模外围执行 `environment closure` + `environment abstraction`（`nondet`），禁写 `operational clone`。
4. **函数与两种 `underspecification`**：按 `QNT-3` 区分——`determined` 显式函数直调 lowered `pure def`/`pure val`；`implementation-defined` 在 `init` 用 `oneOf()` 选定 `FnGraph_<fn>`（`finite function graph`）且后续恒定；`nondeterministic` 写成每步 `nondet`。
5. **`safety invariant` 与 `reachability witness`**：按 `QNT-5` 在 `observable state` 上写 `val safety`，为每条性质涉及的关键交错各写初态为 `false` 的 `val witness*`（需放宽步数时配 `maxSteps_*`），防止 `vacuity`。
6. **`participant` 与 `epoch_<id>`**：按 `QNT-4` 用 `pure val participant_<id> = Set(...)` 归属 `step` 每个具名动作（达成 `zero dead-action closure`）；会崩溃重启的参与者再配 `epoch_<id>`。
7. **需求锚点与 `@<precisification>.qnt`**：在兑现需求的声明上方紧贴 `// REQ-<编号>` 并维护 `requirements.md` 的 `allocation target` `behavior`（`SSOT-2`）；`vague` 点按 `READ-2` 写 `behavior/<Q>@<precisification>.qnt`，用户拍板后按 `READ-5` 执行 `resolve`。

## WBEH-3 检查、回放处置与自查

- **生成与检查**：记起始提交、跑 `ssot gen`，并对 `V` 中每个视图运行 `ssot check --view <视图>`（`V` 为空时跑全量 `ssot check <design>`）。
- **本切片必修 `error`**：`compile.quint`、`behavior.*`（含 `behavior.spec`、`behavior.witness`、`behavior.dead-action`）、`replay.*`，按规则处置：
  - `replay.pre` / `replay.post` / `replay.frame` / `replay.initial`：VDM 是事实来源，先当作本模块对 `post` 或 `frame condition` 的手写有误来修；确认是 VDM `post` 本身与 `falsifiable hazard` 不符再按 `WBEH-4` `escalate`。
  - `replay.fn-graph`：修正 `FnGraph_<fn>` 候选图（仅在 `pre` 成立处给值且满足 `post`/显式值）并确保 `init` 后恒定；显式函数已 lower 为 `pure def` 时改为直接调用。
  - `behavior.witness`：调整 `sampling-weight throttling` 或对应 `maxSteps_<w>`，**严禁删除 `witness*` 制造 `vacuous pass`**。
  - `replay.incomplete`：检查 Quint 值无法转换回 VDM 的类型或缺失的 `<mod>::<State>` 变量并修正。
- **`behavior.nonlocal-read`（`warning`）**：把被直读的值改由 `handoff set`、`in-flight message channel` 或调用返回值带入；架构确实允许直读时保留，并在交付中写明所据结构关系。严禁为消除该 `warning` 增加无关契约调用或合并 `participant`。
- **`info` 与反过度建模自查**：`replay.outcome` 与其余 `info` 原样交评审；对照 `QNT-7` 与 `VBEH-2` 自查确属单契约挡不住的跨模块交错或崩溃收束、`causal step chaining` 仅靠 `causal token` 推进、无进度变量、`payload` 收敛至最小身份精度且每个 `witness*` 走到预期情形；不运行 `ssot render`。

## WBEH-4 `Escalation` 停工条件

遇到以下情形立即停工 `escalate`，不在行为层绕开或伪造：

- **契约操作或 `post` 缺失/不符**：缺 `contract module` 未导出的操作、类型、函数或 `result variant`，或回放证实 `post` 本身与 `falsifiable hazard` 不符 → 交回事实给该元素的 `ssot-write-contract`。
- **理论代数或判定函数缺陷**：共享 `value algebra` 或判定函数有误、缺导出或不可 lower，或 `replay.fn-graph` 证实其 `pre`/`post` 挡掉合法实现 → 交回事实给对应 `ssot-write-theory`（契约内函数给 `ssot-write-contract`）。
- **缺 `FnGraph_<fn>` 类型**：函数未生成 `FnGraph_<fn>` 导致无法写 `function interpretation` → 交回事实给拥有该函数的写作 skill 按 `VDM-4.2` 改签名或名字。
- **结构关系或职责错位**：需要两元素间调用而结构无关系，或职责放错元素 → 交回事实给 `ssot-write-level` 与相关元素的父视图 id。
- **跨模块直读内部**：为让某模块拿到值只能读另一模块内部 → 说明缺交出该值的 `exported operation`，交 `ssot-write-contract`。

## WBEH-5 交付与现场检查单

按切片交付程序对 `V` 执行 `--guard-base <起点>` 的 `write-scope guard` 核对（`V` 空用 `--view index --guard-base <起点>`）：保留 `behavior/<Q>.qnt`、全部 `@<precisification>.qnt`、`.gen/` 及 `requirements.md` 中本切片 `allocation target` 改动；仅撤回本切片越界编辑，不动他人未提交改动，随后交付。

### WBEH-5.1 交付前检查单

`deletion path` 只勾选 `requirements.md` 一项，其余不适用。

- [ ] 上游 `contract` 与 `theory` 零 `error`，未重写 VDM 事实、未声明 `assume`、未建状态机进度字段
- [ ] `determined` 显式函数直调 lowered 定义，`implementation-defined` 用恒定 `FnGraph_<fn>`，`nondeterministic` 用每步 `nondet`
- [ ] 每条 `safety` 涉及的关键交错均有 `reachability witness`（`val witness*`），达成 `zero dead-action closure`
- [ ] `compile.quint`、`behavior.*`、`replay.*` 全部 `error` 清零，未删 `witness*` 过检，`--guard-base` 越界已清理
- [ ] `requirements.md` 中 `behavior` `allocation target` 与本模块 `REQ-*` 锚点双向一致（`deletion path` 已移除）
- [ ] 确属单契约挡不住的跨模块交错或崩溃收束，`payload` 与故障环境未超出该 `falsifiable hazard` 最小边界

### WBEH-5.2 交付模板

```markdown
- 切片：`ssot-write-behavior` / target=`<Q>`
- 改动摘要：<模块及 @<precisification> 改动；或 deletion path 说明>
- 需求与 traceability allocation：<附着/移除的 REQ-*、requirements.md 改动、交 ssot-requirement 的编号>
- 检查结果：对 `V` 每次 `ssot check --view`（`V` 空时为全量 `ssot check <design>`）退出码=`<0/1/3>`，本切片 error=0；留下的 `behavior.nonlocal-read` 与 `info`（含 `replay.outcome`）：<逐条列或无>
- Write-scope guard：`--guard-base <rev>` 归属说明（本切片保留 / 已撤越界 / 他人未动）
- 评审材料：设计目录=`<path>`；每次 `check` 诊断（`V` 空时为全量 `check` 诊断）=<附或路径>
```
