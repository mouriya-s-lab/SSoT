---
name: ssot-write-behavior
description: SSoT 行为模块写作任务卡：围绕单个担心编写或删除 design/behavior/<Q>.qnt 及其解释变体（接线、反馈线、参与者、safety 与 witness*），处置回放诊断并交付评审。与 ssot、ssot-quint、ssot-vdm 同读。
hide: true
---

# ssot-write-behavior：为一个担心写一张接线图

> [!WARNING]
> **入口前提与红线**：所接契约模块集 `M` 及其传递 `import` 的理论模块在 `check --scope` 下必须零 `error`，否则先修上游再进本切片。严禁声明 `assume`、严禁重写 VDM 契约事实、严禁建模状态机进度、严禁删除 `witness*` 覆盖目标来过检。写法细则见 `ssot-quint`，本卡只给执行步骤。

`scope` 为 Quint 模块名 `Q`。切片范围：`behavior/<Q>.qnt` 及其解释变体 `behavior/<Q>@<解释名>.qnt`。契约模块集 `M` 为 `Q` 引用的契约模块（`Q` 不存在时取 `reason` 所列）；视图集 `V` 按 `SSOT-4` 取 `M` 所属元素的父视图集（`Q` 未接契约时 `V` 为空）。

| 项 | 内容 |
|---|---|
| 输入 | `Q`；`reason`（深入判断交出的担心、接入的契约模块、需求编号与精度含热点暴露的故障环境，或评审发现） |
| 可读 | `behavior/<Q>.qnt` 及变体与所 `import` 非生成行为模块；`.gen/contract*.qnt`；`M` 各模块及所 `import` 理论模块的导出签名、导出端口及导出函数的 `pre`/`post` 或显式体；`M` 在 `structure/*.c4` 信息；`requirements.md` 原文与归属行；`check`/`render` 输出 |
| 可改 | `behavior/<Q>.qnt` 及全部解释变体；`requirements.md` 中本切片增删编号片段的回答方 `接线`（移空时写 `尚未形式化`；不改原文与片段） |
| 可运行 | `ssot gen <design>`；对 `V` 每视图 `ssot check <design> --scope <视图>`（`V` 空时运行全量 `ssot check <design>`）；交付时对 `V` 每视图加 `--base <起点>`（`V` 空用 `--scope index --base <起点>`）；`ssot render <design>`（多解释均加 `--reading`） |
| 输出 | 改动摘要与附着 `REQ-*`；每次 `check`（`V` 空时为全量 `ssot check <design>`）结果、退出码与留下的 `info`；回答方改动与交 `ssot-requirement` 编号；评审材料：`composition:<Q>`、`properties:<Q>`、`trace:<Q>:*` 的图 ID 及 `ssot render` 输出中的图片路径、设计目录与每次 `check` 诊断 |
| 上抛 | 见 `WBEH-4` |

## WBEH-1 核对前提、担心与删除特例

- **删除特例**：`ssot-judge` 判定该接线担心不再成立或不再需要建模时，本切片仅执行三步后直接交付：
  1. 删除 `behavior/<Q>.qnt` 及其全部解释变体 `behavior/<Q>@*.qnt`（如有孤立 `explain/` 侧车，呈现期用 `ssot explain prune` 清理）。
  2. 在输出中列出仍 `import Q` 的其他行为模块（如有，后续交对应 `ssot-write-behavior`）。
  3. 从 `requirements.md` 中本模块移除的 `REQ-*` 锚点对应片段去掉回答方 `接线`；若片段不再有其他回答方，暂改为 `尚未形式化` 以保持格式合法并交 `ssot-requirement` 重判。
- **核对上游前提**：确认 `M` 及其传递 `import` 的理论模块在 `check --scope` 下零 `error`；有 `error` 时先接对应模块的 `ssot-write-theory` 或 `ssot-write-contract`。
- **写明担心与最小接入**：模块开头注释写出可证伪的一句话担心与接入的契约模块、行为节点，只接该担心与热点故障环境所需的模块（`QNT-1`）。

## WBEH-2 写行为模块

1. **导入生成契约**：经 `../.gen/contract` 导入所需契约与可达理论模块（`QNT-2`），不手改 `.gen/`，不重写任何 VDM 类型、端口、函数或事实。
2. **声明线与唯一 `Call`**：按“进程内崩溃清空 / 跨崩溃在途保留 / 契约持久化”拆线——声明契约反馈线（`init` 直赋 `<别名>::initial`）、行为节点反馈与在途值，以及唯一 `Call` 变量。
3. **按 `post` 前进与局部知识**：集中编写按 `post` 更新契约反馈线的动作；每步只用输入线、自身反馈或前端口返回值，完整接住被调端口的每个结局分支。
4. **函数与两种自由**：按 `QNT-3` 区分——已定显式函数直调生成的 `pure def`/`pure val`；实现者自由在 `init` 用 `oneOf()` 选定 `Model_<f>` 候选表且后续不变；环境自由写成每步 `nondet`。
5. **性质与覆盖目标**：按 `QNT-5` 写可观察线上的 `val safety`，为每条性质涉及的情形各写初态为假的 `val witness*`（需放宽步数时配 `maxSteps_*`）。
6. **参与者**：按 `QNT-4` 用 `participant_<id>` 归属 `step` 每个动作并紧贴泳道名注释；会崩溃重启的参与者再配 `run_<id>`。
7. **需求锚点与解释变体**：在兑现需求的声明上方紧贴 `// REQ-<编号>` 并维护 `requirements.md` 回答方 `接线`（`SSOT-2`）；模糊点按 `READ-2` 写 `behavior/<Q>@<解释名>.qnt`，用户选定后按 `READ-5` 消解。

## WBEH-3 检查、回放处置与渲染自查

- **生成与检查**：记起始提交、跑 `ssot gen`，并对 `V` 中每个视图运行 `ssot check --scope <视图>`（`Q` 未接契约模块时 `V` 为空，改跑全量 `ssot check <design>`）。
- **本切片必修 `error`**：`compile.quint`、`behavior.*`、`replay.*`，按以下规则处置：
  - `replay.pre` / `replay.post` / `replay.frame` / `replay.initial`：VDM 是事实来源，先当作本模块对 `post` 的第二份手写有误来修；确认是 VDM `post` 本身与担心不符再按 `WBEH-4` 上抛。
  - `replay.model`：修正 `Model_<f>` 候选表（仅在 `pre` 成立处给值且满足 `post`/显式值）并确保 `init` 后不再改动；显式函数已生成 `pure def` 时改为直接调用。
  - `replay.incomplete`：调整调度降频或对应覆盖目标的 `maxSteps_<目标名>`，**严禁删除 `witness*` 覆盖目标来过检**。
- **`info` 与渲染自查**：`replay.outcome` 与其余 `info` 原样交给评审。运行 `ssot render`（多解释加 `--reading`），对照 `QNT-6` 与 `VBEH-1` 的图阶段项自查 `composition:<Q>`、`properties:<Q>` 与 `trace:<Q>:*`（确认顺接成串、无进度变量、覆盖路径合理、每张覆盖轨迹回答标题所问）。

## WBEH-4 上抛停工条件

遇到以下情形立即停工上抛，不在行为层绕开或伪造：

- **契约端口或 `post` 缺失/不符**：缺契约模块未导出的端口、类型、函数或结局分支，或回放证实某 `post` 本身与担心不符 → 交回事实给该元素的 `ssot-write-contract`。
- **理论代数或判定函数缺陷**：共享值代数或理论判定函数有误、缺导出或不可映射，或 `replay.model` 证实其 `pre`/`post` 挡掉了担心要求的实现 → 交回事实给对应 `ssot-write-theory`（契约内函数给 `ssot-write-contract`）。
- **缺模型表类型**：函数未生成 `Model_<f>` 导致接线写不了模型表 → 交回事实给拥有该函数的写作 skill 按 `VDM-4.2` 改签名或名字。
- **结构关系或职责错位**：需要两元素间调用而结构无关系，或职责放错元素 → 交回事实给 `ssot-write-level` 与相关元素的父视图 id。
- **跨模块直读内部**：为让某模块拿到值只能读另一模块内部 → 说明缺交出该值的端口，同第一条交 `ssot-write-contract`。

## WBEH-5 交付与现场检查单

按切片交付程序对 `V` 执行 `--base <起点>` 越界核对（`V` 空用 `--scope index --base <起点>`）：保留 `behavior/<Q>.qnt`、全部解释变体、`.gen/` 及 `requirements.md` 中本切片回答方改动；仅撤回本切片越界编辑，不动他人未提交改动；重跑 `ssot render` 后交付。

### 交付前检查单

删除特例只勾选 `requirements.md` 回答方一项，其余不适用。

- [ ] 上游契约与理论模块零 `error`，未重写任何 VDM 事实、未声明 `assume`、未建状态机进度字段
- [ ] 已定显式函数直调生成定义，实现者自由用不变 `Model_<f>`，环境自由用每步 `nondet`
- [ ] 每条性质涉及的情形均有 `witness*` 覆盖目标
- [ ] `compile.quint`、`behavior.*`、`replay.*` 全部 `error` 清零，未删 `witness*` 过检，`--base` 越界已清理
- [ ] `requirements.md` 中 `接线` 回答方与本模块 `REQ-*` 锚点一致（删除特例已移除对应回答方）
- [ ] 已导出 `composition:<Q>`、`properties:<Q>`、`trace:<Q>:*`（多解释逐解释列出）

### 交付模板

```markdown
- 切片：`ssot-write-behavior` / scope=`<Q>`
- 改动摘要：<模块及各变体改动；或删除特例说明>
- 需求与回答方：<附着/移除的 REQ-*、requirements.md 改动、交 ssot-requirement 的编号>
- 检查结果：对 `V` 每次 `ssot check`（`V` 空时为全量 `ssot check <design>`）退出码=`<0/1/3>`，本切片 error=0；留下的 `info`（含 `replay.outcome`）：<逐条列或无>
- 越界核对：`--base <rev>` 归属说明（本切片保留 / 已撤越界 / 他人未动）
- 评审材料（ssot render ID）：`composition:<Q>`、`properties:<Q>`、`trace:<Q>:*`；设计目录=`<path>`；每次 `check` 诊断（`V` 空时为全量 `check` 诊断）=<附或路径>
```
