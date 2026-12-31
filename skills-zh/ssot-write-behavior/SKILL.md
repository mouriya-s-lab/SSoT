---
name: ssot-write-behavior
description: "SSoT behavior module 写作任务卡：围绕单个 falsifiable hazard 编写或删除 design/behavior/<Q>.qnt 及 @<precisification>（orthogonal state decomposition、participant、epoch_<id>、safety 与 reachability witness），处置回放诊断并交付评审。与 ssot、ssot-quint、ssot-vdm 同读。"
hide: true
---

# ssot-write-behavior：为一个 `falsifiable hazard` 写 `behavior module`

> [!WARNING]
> 所接契约集 `M` 及其传递 `import` 的理论模块在 `ssot check --view` 下必须零 `error`，否则先修上游再进本切片。严禁删除 `val witness*` 来消除诊断。

`target` 为 Quint 模块名 `Q`，切片范围是 `behavior/<Q>.qnt` 及其全部 `@<precisification>.qnt`。`M` 为 `Q` 引用的 `contract module`（`Q` 不存在时取 `reason` 所列）。

| 项 | 内容 |
|---|---|
| Input | `Q`；`reason`（`falsifiable hazard`、接入的契约、`REQ-*` 与精度、热点证实的故障环境，或评审发现） |
| Read | 本模块、变体及所 `import` 的非生成行为模块；`.gen/contract*.qnt`；`M` 及所 `import` 理论的导出签名、`pre`/`post` 与显式体；`M` 在 `structure/*.c4` 的信息；`requirements.md`；`check` 输出 |
| Write | `behavior/<Q>.qnt` 及全部 `@<precisification>.qnt`；`requirements.md` 中本切片的 `allocation target` `behavior` |
| Run | `ssot gen`；对 `V` 每视图 `ssot check --view <视图>` |
| Output | `SSOT-4` 交付模板；另列留下的 `behavior.nonlocal-read` 与 `replay.outcome` |
| Escalate | 见 `WBEH-3` |

## WBEH-1 写作步骤

1. 确认该 `falsifiable hazard` 需要跨模块交错或崩溃收束、单个契约挡不住；不成立时走 `SSOT-4` 的 `deletion path`。
2. 按 `QNT-1`、`QNT-2` 写头指令、导入与状态划分，按 `QNT-3` 选函数写法，按 `QNT-4` 写动作、`participant_<id>`、`epoch_<id>` 与外围环境。
   - 多个 `participant` 可指向同一元素；动作分属多个元素时写最近的共同上层，没有共同上层就拆分该 `participant`。
   - 拿不准就不写，留下 `hint.participant-anchor` 交评审。
3. 按 `QNT-5` 写 `safety`，为每条性质涉及的关键交错各写一个 `val witness*`。
4. `reason` 含 `vague` 候选时写 `@<precisification>` 变体（`READ-2`）。

## WBEH-2 诊断处置

`compile.quint`、`behavior.*` 与 `replay.*` 归本切片。报错原文与 `QNT-6` 之外：

- `replay.fn-graph`：修正 `FnGraph_<fn>` 候选图，只在 `pre` 成立处给值且满足 `post` 或显式值；显式函数已有生成的 `pure def` 时改为直调。
- `behavior.witness` 未到达：调整 `sampling-weight throttling` 或 `maxSteps_<w>`。
- `behavior.nonlocal-read`：架构确实允许直读时保留，并在交付中写明所据结构关系；严禁为消除它增加无关契约调用或合并 `participant`。

## WBEH-3 `Escalation` 停工条件

- **契约缺失或不符**：缺未导出的操作、类型、函数或 `result variant`，或回放证实 `post` 与 `falsifiable hazard` 不符：交该元素的 `ssot-write-contract`。
- **函数缺陷**：共用代数或判定函数有误、缺导出、不可 lower，或 `pre`/`post` 挡掉合法实现：交拥有该函数的写作 skill。
- **缺 `FnGraph_<fn>`**：交拥有该函数的写作 skill，按 `VDM-4.2` 改签名或名字。
- **结构错位**：需要两元素间调用而结构无此关系，或职责放错元素：交 `ssot-write-level` 与相关元素的父视图 id。
- **只能直读别的模块内部**：说明缺一个交出该值的 `exported operation`，交 `ssot-write-contract`。
