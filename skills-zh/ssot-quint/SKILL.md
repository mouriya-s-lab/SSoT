---
name: ssot-quint
description: "SSoT 行为载体（Quint）：orthogonal state decomposition、contract state variable、FnGraph_<fn>、participant 与 epoch_<id>、safety 与 reachability witness。写评行为时与 ssot、ssot-vdm 同读。"
hide: true
---

# ssot-quint：Quint `behavior module` 载体手册

本文示例取自 [`../ssot/references/example/design/behavior/cancellation.qnt`](../ssot/references/example/design/behavior/cancellation.qnt)。

## QNT-0 红线与高频陷阱

> [!WARNING]
> **行为建模四条硬红线：**
> 1. **严禁直接建模状态机进度**：禁用阶段枚举、阶段字符串、实体步骤计数器，或仅用来区分进度的布尔位与可选字段；`causal step chaining` 只靠 `causal token`（`handoff set`）推进。
> 2. **严禁声明 `assume`**：所有 `domain assumption` 外的环境行为一律写成显式 `participant` 动作与 `state variable` 转移。
> 3. **严禁重写契约事实**：不手写 `determined` 显式函数副本、不另立契约没有的 payload 约束，也不在契约允许的 `result variant` 中替执行边界挑结果。
> 4. **严禁混淆 `underspecification` 与 `vagueness`**：不把 `implementation-defined` 自由写成每步 `nondet`，也不把设计未选定的 `vague` 答案压成 `FnGraph_<fn>` 或 `nondet`。

> [!CAUTION]
> **保留前缀与结构化头指令陷阱：**
> 1. **四大保留前缀**：可运行模块内以 `participant_`、`epoch_`、`witness`、`maxSteps_` 开头的声明均按专用语义解析，形态不符即被拒绝；普通辅助定义严禁使用这四个前缀（如不可命名 `epoch_helper` 或 `witnessHelper`）。
> 2. **头指令语法**：模块头部使用 `// @title: <short technical title>`、`// @hazard: <falsifiable hazard>`、`// @contracts: <ModA, ModB>`；分节用 `// ---------- <section> ----------`。

## QNT-1 `orthogonal state decomposition` 与 `causal step chaining`

- **一个 `behavior module` 围绕单个 `falsifiable hazard`**：模块头部以结构化指令交代标题、hazard 与涉及契约：

```quint
// @title: Cancellation & Crash Recovery
// @hazard: Order item outcome settled before inventory release (REQ-10), or stale in-flight reserve accepted after release (REQ-6).
// @contracts: checkout_ledger, checkout_inventory
module cancellation {
```

- **按 `orthogonal state decomposition` 划分 `state variable`**：每个 `var`（经 `primed next-state` `v'` 演进）代表一个具备清晰生命周期的正交状态维度，模块内严格区分两类主体：
  - **`contract module`**（`design/contract/<fqn>.vdmsl`）：`contract state variable` 使用 `.gen/contract.qnt` 生成的状态类型，仅经对应 `Call variant` 改变（非本契约步骤遵守 `stuttering invariance`）。
  - **`participant`（含 `environment actor`）**：进程内步骤、调用方、`in-flight message channel` 与崩溃环境等行为侧主体只在本模块声明类型与 `var`，不为其新增 C4 元素或 `contract module`；与已有 C4 元素的对应按 `QNT-4` 写明。
- **只接所需契约与已证实故障环境**：接入的契约恰足以表达 `// @hazard:`，未涉及的不接；崩溃、乱序、重入等 `environment actor` 只接触发该 `falsifiable hazard` 或热点 commit/issue 证实发生过的那些，不预设所有对端都会使坏。
- **`causal step chaining` 与故障生命周期切分**：按“上一步交出什么 `causal token` 解锁下一步”以及“崩溃时 `participant-local state` / `handoff set` 清空、跨崩溃 `in-flight message channel` 保留，还是留在持久化 `contract state variable` 里”切分 `var`；每步从输入 `handoff set` 取值、调契约操作、放入下一步 `handoff set`：

```quint
  // Participant-local causal token handoff sets (cleared on Order Service crash).
  var toReserve: Set[Ledger::ItemId]
  var awaiting: Set[(Ledger::ItemId, Inv::HoldId)]
  var toCommit: Set[(Ledger::ItemId, Inv::HoldId)]
  var toSettle: Set[Ledger::ItemId]
  …
  action fulfillCommit(it: Ledger::ItemId, h: Inv::HoldId): bool = all {
    (it, h).in(toCommit),
    active(it),
    toCommit' = toCommit.exclude(Set((it, h))),
    toSettle' = toSettle.union(Set(it)),
    …
    commit(checkout_inventory(Inv::commitHold({ it: it, h: h }))),
  }
```

- **`in-flight message channel`（`message soup`）跨崩溃保留**：发出与回复之间可能隔着崩溃，在途消息独立建集并跨崩溃留下；回复步骤取下在途消息、调契约操作，只把结果交给仍在等它的步骤（校验 `epoch` 与 `awaiting`），并覆盖契约允许的每种 `result variant`：

```quint
  // REQ-6: return Rejected once released; otherwise inventory may still reject (out of stock).
  action answerReserve(it: Ledger::ItemId, h: Inv::HoldId, e: int, accept: bool): bool = all {
    (it, h, e).in(inflight),
    val res = if (it.in(inv.released) or not(accept)) Inv::Reserve_Result_Rejected(Inv::Rejected_Rejected)
              else Inv::Reserve_Result_HoldId(h)
    val waiting = e == epoch and (it, h).in(awaiting)
    …
```

- **崩溃写成 `environment actor` 与 `epoch`**：崩溃动作递增进程运行代次 `epoch`（`int`），清空 `participant-local state` 与 `handoff set`，保留 `contract state variable` 与 `in-flight message channel`；重启后接管写成独立 `action`。
- **`symmetry reduction`**：域集合取能复现交错的最小有界基数，`payload` 收敛到最小身份并取代表值。

## QNT-2 模块导入与 `contract state variable`

- **文件名与只读导入**：每个行为文件恰含 1 个同名模块。契约与可达 `theory` 全部经 `../.gen/contract` 导入，`.gen/contract.qnt` 由 `ssot gen` 生成，严禁手改：

```quint
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import checkout_ledger as Ledger from "../.gen/contract"
  import checkout_inventory as Inv from "../.gen/contract"
```

- **可达 `theory module` 导入**：若某 `theory` 类型被接入契约的签名或 `state` 传递到达，它经 `on-demand lowering` 进入 `.gen/contract.qnt` 的 `module <theory>`，可直接 `import <theory> as ... from "../.gen/contract"`（仅含值类型、lowered `pure def`/`pure val` 与 `FnGraph_<fn>`，无 `initial` 与 `Call`）。
- **禁止重名**：`behavior module` 内不声明与 `contract module` 的类型、`state`、操作、函数或 `theory module` 导出定义同名的标识符（`behavior.names`）；行为自有概念在本模块定义一次。
- **`precisification` 变体**：写 `behavior/<M>@<precisification>.qnt`（模块名仍为 `<M>`，import 路径仍写 `../.gen/contract`，检查按 `precisification` `materialize` 后指向对应生成的契约）。
- **唯一 `Call` 变量与 `initial` 初始化**：模块内有且仅有一个类型为 `Call` 的 `var`（`lastCall`），调用契约操作的 `action` 写入对应 `Call variant`（payload 含实参与 `result`），不调契约的步骤写 `NoCall`。每个接入的有状态 `contract module` 恰好一个生成状态类型的 `var`，`init` 直接赋为 `<Alias>::initial`（`behavior.init`）。
- **集中按 `post` 更新并由 replay 核验**：每步按被调操作的 `post` 更新 `contract state variable`，集中写在一处（由 replay 在原样 VDM `theory` + `contract` 下核验 `pre`/`post`/`inv` 与 `frame condition`；未接入操作不 replay）：

```quint
  action commit(call: Call): bool = all {
    lastCall' = call,
    ledger' = ledgerAfter(ledger, call),
    inv' = inventoryAfter(inv, call),
  }
```

- **直接读契约事实、不重写约束**：契约已持有的事实直接读 `contract state variable`（如 `inv.released`），不在 `participant-local state` 另记。payload 合法性只由契约定；守卫与结果只取被调操作的 `pre`/`post` 允许情形；不写仅复述 `pre` 的不变式（replay 已查 `pre`）；若某值可由契约别处决定而行为却须另选，须 `escalate` 回契约删冗余字段。

## QNT-3 函数与 `specification determinacy` 写法对照

行为侧每处函数或操作结果按 `specification determinacy` 选用对应写法：

| 类别 | VDM 来源 | Quint 写法 | replay 与检查要点 |
|---|---|---|---|
| `determined` 显式函数 | 可 lower 显式函数（`VDM-4`） | 经别名直调生成的 `pure def`/`pure val`（如 `Algebra::foldDag(dag, root)`） | 严禁手写副本；未生成时退回 `FnGraph_<fn>` |
| `implementation-defined` | 隐式函数、`is not yet specified` 或不可 lower 显式函数 | 声明生成的 `FnGraph_<fn>` 类型 `var`，在 `init` 用 `oneOf()` 选定一个 `finite function graph`，整条 trace 保持恒定 | 键覆盖查询输入且仅在 `pre` 成立处给结果；中途改变或不符报 `replay.fn-graph` |
| `nondeterministic` | 隐式操作多结局 `post` 或对端多回复 | 每步独立 `nondet`，回复步取契约允许的每种 `result variant`（见 `QNT-1` `answerReserve`） | 随机模拟仅抽样不穷尽，少见组合靠 `reachability witness` 定向推进 |

- **`FnGraph_<fn>` 选定与查询示例**：候选 `finite function graph` 覆盖该 hazard 关心的可能实现；若因 `VDM-4` 情形未生成 `FnGraph_<fn>` 而行为侧需要，交回持有该函数的 VDM 写作 skill 改签名或名字：

```quint
  import bounds as Bounds from "../.gen/contract"
  // Fixed function interpretation chosen once in init for the entire trace.
  var combineImpl: Bounds::FnGraph_combine
  action init = {
    nondet impl = Set(
      Map((0, 1) -> 1, (1, 0) -> 1, (1, 1) -> 1),
      Map((0, 1) -> 2, (1, 0) -> 1, (1, 1) -> 2),
    ).oneOf()
    all { combineImpl' = impl, … }
  }
  action applyCombine(a: int, b: int): bool = all {
    val r = combineImpl.get((a, b))
    combineImpl' = combineImpl,
    …
  }
```

## QNT-4 局部知识、`participant` 声明与 `environment closure`

- **`participant` 只用局部已知值**：每步守卫与 payload 只用输入 `handoff set`、本 `participant-local state` 或前操作返回值；读取别处状态意味着存在真实耦合，仅在架构允许时读取。
- **按端口边界判定 `contract state` 读取**：`participant` 的任一动作调用过某契约的操作，其全部动作均可读该契约 `state`；从未调用却直读时报 `behavior.nonlocal-read`（恒等传递与顶层 `safety`/`witness*` 不计）。改由 `handoff set`、`in-flight message channel` 或调用返回值带入所需值。
- **`result variant` 全处理**：被调操作返回 `union type` 时，每个 `result variant` 都有产生步骤与后续接住路径。
- **有界集合与类型分工**：候选集合用有界常量完整表达（如 `pure val ORDERS = Set("o1", "o2")`）。纯身份及 `uninterpreted token` 用无序 `str` 作相等比较与索引，不用 `int`；`int` 只用于天然全序或度量（如 `epoch`、数量），不作实体步骤计数。
- **`participant_<id>` 与 `epoch_<id>` 声明**：`step` 分发的每个具名动作须经 `participant_<id>` 归属唯一 `participant`；会崩溃重启的 `participant` 再配 `val epoch_<id> = <int var>` 指向其重启代次变量；崩溃等 `environment actor` 也是 `participant`：

```quint
  // @element: buyer
  pure val participant_buyer = Set("placeOrder", "requestCancel")
  // @element: checkout.service
  pure val participant_orderService = Set("startItem", "sendReserve", "fulfillCommit", "fulfillSettle",
    "beginCancel", "serviceLost", "cancelRelease", "cancelSettle", "cancelAnchor")
  val epoch_orderService = epoch
  // @environment
  pure val participant_crashEnv = Set("crash")
```

- **`participant` 与 C4 的对应**：新写模块时，在每个 `participant_<id>` 上方的注释里写明一种：
  - `// @element: <fqn>`：它的全部动作都由该元素或其内部完成。五种 C4 元素、`#external` 系统与 `#owned` 部件均可，多个 `participant` 可指向同一元素。动作分属多个元素时写最近的共同上层，没有共同上层就拆分 `participant`。
  - `// @environment`：网络、崩溃等 C4 没有画出的行为侧主体，不为它补画元素。
  - 拿不准就不写，留下 `hint.participant-anchor` 交评审。
- **`step` 顶层形态**：可运行模块的 `step` 只允许两种顶层写法：顶层 `any { ... }` 分发，各分支为具名动作或 `all { guard, namedAction(...) }`；或直接调用单个具名动作（`action step = doTouch`）。写成 `all { a, b }`、`if ... else`、内联 `all` 带赋值、经另一 `any` 动作包裹，或 `participant_* = Set("step")` 均被拒绝。
- **动作名匹配规则**：`participant_<id>` 中的动作名必须是 `step` 里 `any` 各分支最先调用的动作（如 `all { roll == 1, requestCancel(o) }` 里为 `requestCancel`），与 ITF trace `mbt::actionTaken` 一致。
- **`zero dead-action closure`**：仅在全量检查时判定：`step` 分发的每个具名动作在全量模拟与 `reachability witness` 轨迹中至少命中 1 次；0 次命中时删除该 `dead action`、修正永假守卫或补充到达它的 `val witness*`。
- **`environment closure` 与 `environment abstraction`**：未纳入建模的外围子系统与传输队列须抽象为每步 `nondeterministic environment`（`nondet` / `havoc` action）或单调 `message soup`，严禁写成 `operational clone`（`executable toy implementation`），严禁靠阻断环境自主动作制造 `vacuous pass`（`vacuity`）；若发生 `environment complexity inversion`（环境复杂度超过核心切片），须 `escalate` 重划边界或退回上层。

## QNT-5 `observable state` 上的 `safety` 与 `reachability witness`

- **`observable state` 上的 `safety`**：`val safety` 是无参状态谓词合取，写在 `contract state variable` 或跨主体 `observable state` 关系上，不复述单动作守卫，不引入仅为不变式存在的影子变量：

```quint
  // REQ-10: no unreleased inventory hold remains once an item outcome is settled.
  val noHoldAfterOutcome = inv.held.keys().forall(h => not(settled(inv.held.get(h))))
  // REQ-10: every settled item has already closed its inventory release window.
  val outcomeAfterRelease = ledger.outcomes.keys().forall(it => it.in(inv.released))
  val safety = noHoldAfterOutcome and outcomeAfterRelease
```

- **防 `vacuity`：每条性质配 `reachability witness`**：每条 `safety` 涉及的关键交错都须有 `reachability witness` 证明模型确实走到它（什么都不做的模型会 `vacuous pass`）；工具按 `behavior.witness` 要求至少存在 1 条 `val witness*`，逐条性质的覆盖由作者与评审核对。
- **`val witness*` 与步数上限**：每个 `val witness*` 须在 `init` 初态为 `false` 且经状态推进可达，写在 `observable state` 上；需多于默认步数时同模块声明 `pure val maxSteps_<witness> = <正整数字面量>`：

```quint
  // REQ-6: stale in-flight reserve from a prior epoch arrives after item release.
  val witnessLateReserveAfterRelease = inflight.exists(p => p._3 < epoch and p._1.in(inv.released))
  pure val maxSteps_witnessLateReserveAfterRelease = 40
```

- **`sampling-weight throttling` 与需求锚点**：高分支 `nondet` 场景用 `nondet roll = 1.to(8).oneOf()` 做 `sampling-weight throttling` 放慢外部事件与崩溃或放宽步数。`// REQ-<n>` 贴在兑现声明（`safety` 合取项、`witness*`、`action`）上方。

## QNT-6 诊断判断

诊断触发条件以报错原文为准，下面只写原文没讲清的判断方法。

- `behavior.run`：定向模拟途中违反 `safety` 也算违例，不算到达 `witness*`。
- `behavior.call`：`contract state variable` 变动而 `lastCall` 不是该模块的 `Call variant`，说明漏记调用或破坏了 `stuttering invariance`。
- `replay.pre`/`replay.post`/`replay.inv`/`replay.frame`：先对照被调操作的 `pre`/`post`/`ext` 改行为；确认契约写错才 `escalate`。
- `replay.incomplete`：不透明值无法转回 VDM 重建，或缺少契约状态变量，这条 trace 等于没查。
- `replay.outcome`：逐个核对未覆盖的 `result variant`，是场景不会产生，还是漏写了接住它的步骤。
