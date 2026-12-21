---
name: ssot-quint
description: SSoT 行为接线载体（Quint）：接线图与拆线、契约反馈线、函数与两种自由、参与者与局部知识、可观察性质与覆盖目标、交互页视图要点及工具拒绝清单。写或评行为模块（ssot-write-behavior、ssot-verify-behavior）时与 ssot、ssot-vdm 同读。
hide: true
---

# ssot-quint：行为接线载体

写或评 Quint 行为模块（`ssot-write-behavior`、`ssot-verify-behavior`）时须先读 `ssot`，并与本手册及所接契约模块所需的 `ssot-vdm` 一起完整阅读。本文示例取自 [`../ssot/references/example/design/behavior/cancellation.qnt`](../ssot/references/example/design/behavior/cancellation.qnt)。

## QNT-0 红线与高频陷阱

> [!WARNING]
> **行为接线四条硬红线：**
> 1. **严禁直接建模状态机进度**：禁用阶段枚举、阶段字符串、实体步骤计数器，或仅用来区分进度的布尔位与可选字段；顺接步骤只靠凭据线传递。
> 2. **严禁声明 `assume`**：工具按 `behavior.assume` 拒绝；所有环境假设一律写成行为节点、传递线与步骤。
> 3. **严禁重写契约事实**：不手写已定显式函数副本、不另立契约没有的载荷约束，也不在契约允许的结局分支里替执行边界挑结果。
> 4. **严禁混淆自由与模糊**：不把实现者的自由写成每步 `nondet`，也不把设计未选定的模糊答案压成模型表或 `nondet`（应写解释变体，见 `READ-2`）。

> [!CAUTION]
> **保留前缀与功能性注释陷阱：**
> 1. **四大保留前缀**：可运行模块内以 `participant_`、`run_`、`witness`、`maxSteps_` 开头的声明均按专用语义解析，形态不符即被拒绝；普通辅助定义严禁使用这四个前缀（如不可命名 `run_cancel` 或 `witnessHelper`）。
> 2. **功能性 `//` 注释**：`participant_<id>` 上方紧贴首行 `//` 是轨迹图泳道名（不受 `explain/` 覆盖）；`safety`/合取项/`witness*` 上方 `//` 直接供 `wiring:<M>` 与违例轨迹展示（见 `SERVE-3`）。

## QNT-1 接线图模型与线的拆分

- **一个模块围绕一个担心**：担心来自深入判断（`SSOT-1`），理论依据见 `RAT-3`。模块开头注释交代担心、接入的契约模块与行为节点，以及步骤顺接方式：

```quint
// 担心：取消订单或 Order Service 崩溃重启之后，某个订单项的结局在它的库存尚未释放时就被写下（REQ-10），
// 或者已退出的旧进程发出的在途 reserve 在订单项释放之后才到达仓储边界、却仍被接纳锁库（REQ-6）。
// 盒子：买家 buyer、取消收束 cancelling、崩溃环境 epoch，契约模块 checkout_ledger、checkout_inventory；
// 履约顺接为 startItem → sendReserve → answerReserve → fulfillCommit → fulfillSettle，
// 每步从输入线取值、调端口、把凭据放到下一步输入线；先后只来自线上的值。
module cancellation {
```

- **每个 `var` 是一条带延迟的线**：它要么是某节点的自身反馈，要么是两节点之间在途的值。模块内严格区分两类对象：
  - **契约模块**（`design/contract/<fqn>.vdmsl`）：反馈线使用生成的状态类型，仅经端口（生成 `Call`）改变。理论模块（`design/theory/<模块>.vdmsl`）无 `state` 与 `operations`，绝不生成 `initial` 或 `Call` 分支，也不作为契约节点出现在接线视图上。
  - **行为节点与线**：进程步骤、调用方、在途请求与崩溃环境等仅存在于接线的对象在本模块声明类型与 `var`，不伪装成 C4 或 VDM 元素，也不为其新建契约模块。
- **只接所需模块与已证实故障环境**：未涉及的契约模块不要求出现；崩溃、乱序、重入等环境节点只接触发该担心或热点 commit/issue 证实发生过的那些，不预设所有对端都会使坏。
- **顺接步骤按凭据与崩溃边界拆线**：按“上一步交出什么凭据解锁下一步”以及“崩溃时进程内清空、跨崩溃在途保留，还是留在持久化契约模块里”拆线；每步从输入线取值、调端口、放结果到下一步输入线，先后只来自线上有没有值：

```quint
  // 履约过程各步之间的传递线（Order Service 进程内，崩溃时清空）。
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

- **在途请求跨崩溃保留**：发出与回复之间可能隔着崩溃，在途请求独立成线并跨崩溃留下；回复步骤取下在途请求、调契约端口，只把结果交给仍在等它的步骤（校验 `epoch` 与 `awaiting`），并取契约允许的每一种结局：

```quint
  // REQ-6：订单项已记入 released 时回复 Rejected；未释放时仓储也可因缺货拒绝，缺货触发整单取消收束。
  action answerReserve(it: Ledger::ItemId, h: Inv::HoldId, e: int, accept: bool): bool = all {
    (it, h, e).in(inflight),
    val res = if (it.in(inv.released) or not(accept)) Inv::Reserve_Result_Rejected(Inv::Rejected_Rejected)
              else Inv::Reserve_Result_HoldId(h)
    val waiting = e == epoch and (it, h).in(awaiting)
    …
```

- **崩溃写成环境节点与步骤**：崩溃步骤维护自身反馈（进程运行代次 `epoch`），清空进程内传递线与进程反馈，保留契约模块状态与在途请求；重启后的接管写成后续步骤。
- **最小精度**：只接与担心有关的模块，线上的值取能复现交错的最少几种，数据抽象为身份，载荷取类型允许的代表值。

## QNT-2 模块导入与契约反馈线

- **文件名与只读导入**：每个行为文件一个模块，模块名与文件名相同。契约与可达理论全部经 `../.gen/contract` 导入，`.gen/contract.qnt` 由 `ssot gen` 生成，严禁手改：

```quint
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import checkout_ledger as Ledger from "../.gen/contract"
  import checkout_inventory as Inv from "../.gen/contract"
```

- **可达理论模块导入**：若某理论模块类型被接入契约的端口、状态或导出函数签名传递到达，它按需降级到 `.gen/contract.qnt` 的 `module <theory>`，可直接 `import <theory> as ... from "../.gen/contract"`（仅含值类型、生成函数与模型表类型，无 `initial` 与 `Call`；未到达的 VDM 独有理论类型不出现）。
- **禁止重名**：行为模块内不声明与契约模块的类型、`state`、操作、函数或理论模块导出定义同名的名字；行为自有概念在本模块定义一次。
- **解释变体**：存在设计未选定的模糊点时，按 `READ-2` 写 `behavior/<模块>@<解释名>.qnt`（模块名仍为 `<模块>`，import 路径仍写 `../.gen/contract`，检查按解释物化后指向该解释生成的契约）。
- **唯一 `Call` 变量与 `initial` 初始化**：模块内有且仅有一个类型为 `Call` 的 `var`（`lastCall`），调契约端口的步骤写入对应 `Call` 分支（载荷含参数与结果），不调契约的步骤写 `NoCall`。每个接入的有状态契约模块恰好一个生成状态类型的 `var`，`init` 直接赋为 `<别名>::initial`。
- **集中按 `post` 更新并由回放核验**：每步按被调端口的 `post` 更新契约反馈线，集中写在一处（这是 `post` 的第二份手写，由回放在原样 VDM 理论与契约规格下核验 `pre`/`post`/`inv` 与 frame；未接入端口不回放）：

```quint
  action commit(call: Call): bool = all {
    lastCall' = call,
    ledger' = ledgerAfter(ledger, call),
    inv' = inventoryAfter(inv, call),
  }
```

- **直接读契约事实、不重写约束**：契约已持有的事实直接读反馈线（如 `inv.released`），不在行为节点另记。载荷合法性只由契约定；每步守卫与选出的结果只取被调端口的 `pre`/`post` 允许的情形；不写仅复述 `pre` 的不变式（回放已查 `pre`）；若某值可由契约别处决定而行为却须另选，回契约删冗余字段。

## QNT-3 函数与两种自由的写法对照

行为里每处函数或端口结果都必须按其所属状态选用对应写法（四种状态见 `SSOT-1`；模糊不进接线，按 `QNT-0` 写解释变体）：

| 类别 | VDM 来源 | Quint 接线写法 | 回放与检查要点 |
|---|---|---|---|
| **已定显式函数** | 可翻译显式函数（`VDM-4`） | 经别名直调生成的 `pure def`/`pure val`（如 `Algebra::foldDag(dag, root)`） | 严禁手写副本；未生成时退回模型表 |
| **实现者自由** | 隐式函数、`is not yet specified` 或不可翻译显式函数 | 用生成的 `Model_<f>` 类型 `var`，在 `init` 用 `oneOf()` 选定一张候选表，之后每步原样保留 | 键覆盖查询输入且仅在 `pre` 成立处给结果；中途改变报 `replay.model` |
| **环境自由** | 隐式操作多结局 `post` 或对端多回复 | 每步独立 `nondet`，回复步取契约允许的每种结局分支（见 `QNT-1` `answerReserve`） | 随机模拟仅抽样不穷尽，少见组合靠覆盖目标定向推进 |

- **模型表选定与步骤查询示例**：候选表覆盖该担心关心的几种可能实现；若因 `VDM-4` 情形未生成 `Model_<f>` 而接线需要，交回持有该函数的 VDM 写作 skill 改签名或名字：

```quint
  import bounds as Bounds from "../.gen/contract"
  // combine 的实现：一次运行内选定后全程不变。
  var combineImpl: Bounds::Model_combine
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

## QNT-4 次序、局部知识与参与者声明

- **参与者只用已知值**：每步守卫与载荷只用输入线上的值、所属节点自身反馈或前端口返回值；读取别处反馈意味着存在该连线，仅在确有连线时读取。
- **结局分支全处理**：被调端口返回并类型时，每个结局分支都有产生步骤与后续接住路径。
- **有界集合与类型分工**：候选集合用有界常量完整表达（如 `pure val ORDERS = Set("o1", "o2")`）。纯身份及生成 `token` 用无序 `str` 作相等比较与索引，不用 `int`；`int` 只用于天然全序或度量（如 `epoch`、数量），不作实体步骤计数。
- **连线推导与参与者声明**：动作读写的线决定步骤链连线。`step` 选出的每个动作须经 `participant_<id>` 归属唯一参与者，会崩溃重启的参与者再配 `run_<id>` 指向运行代次 `int` 变量（变化时在轨迹图断开生命线）；崩溃等环境也是参与者：

```quint
  // 买家
  pure val participant_buyer = Set("placeOrder", "requestCancel")
  // Order Service
  pure val participant_orderService = Set("startItem", "sendReserve", "fulfillCommit", "fulfillSettle",
    "beginCancel", "serviceLost", "cancelRelease", "cancelSettle", "cancelAnchor")
  val run_orderService = epoch
  // 崩溃环境
  pure val participant_crashEnv = Set("crash")
```

- **`step` 顶层形态**：可运行模块的 `step` 只允许两种顶层写法：顶层 `any { ... }` 分发，各分支为具名动作或 `all { 守卫, 具名动作(...) }`；或直接调用单个具名动作（`action step = doTouch`）。写成 `all { a, b }`、`if ... else`、内联 `all` 带赋值或经另一 `any` 动作包裹时，`ssot check` 报 `behavior.participant` error；`participant_* = Set("step")` 不被接受。
- **动作名匹配规则**：`participant_<id>` 中的动作名必须是 `step` 里 `any` 各分支最先调用的动作（如 `all { roll == 1, requestCancel(o) }` 里为 `requestCancel`），与 ITF 轨迹 `mbt::actionTaken` 一致。这些声明不改变 `step` 取样；紧贴 `participant_<id>` 首行 `//` 是泳道名。
- **零死动作闭环**：`step` 分发的每个具名动作在全量模拟与 `witness*` 覆盖轨迹中必须至少命中 1 次；全量检查中 0 次命中的悬空动作报 `behavior.dead-action`（须删除悬空动作、修正永假守卫或补充到达它的 `witness*` 覆盖目标）。
- **封闭环境降维**：未纳入建模的外围子系统与传输队列坍缩为每步 `nondet` 环境动作或单调消息集合，严禁写成缩水实现桩、严禁靠阻断环境自主动作凑绿灯；若环境模型复杂度倒挂超过核心切片，须上抛重划边界或退回上层。

## QNT-5 可观察性质与覆盖目标

- **可观察线上的 `safety`**：`safety` 是不变式的合取，写在契约反馈线或节点间可观察关系上，不复述单动作守卫，不引入仅为不变式存在的影子变量：

```quint
  // REQ-10：一个订单项写下结算结局时，仓储里没有属于它的未释放锁库。
  val noHoldAfterOutcome = inv.held.keys().forall(h => not(settled(inv.held.get(h))))
  // REQ-10：任何已写下结算结局的订单项，它在仓储中的锁库窗口都已关闭（防止晚到的在途 reserve 死锁库存）。
  val outcomeAfterRelease = ledger.outcomes.keys().forall(it => it.in(inv.released))
  val safety = noHoldAfterOutcome and outcomeAfterRelease
```

- **每条性质配覆盖目标**：每条性质涉及的情形都须有覆盖目标证明模型确实走到它（什么都不做的模型永远满足性质）；工具只拒绝一个覆盖目标都没有的可运行模块，逐条性质的覆盖由作者与评审核对。
- **覆盖目标与步数上限**：每个 `val witness*` 都是必须经状态推进到达的情形（在 `init` 初态必为假），写在可观察线上且与注释一致；需多于默认步数时同模块声明 `pure val maxSteps_<目标名> = <正整数字面量>`：

```quint
  // REQ-6：已退出的旧进程发出的 reserve 仍在途，而该订单项的锁库窗口已经释放。
  val witnessLateReserveAfterRelease = inflight.exists(p => p._3 < epoch and p._1.in(inv.released))
  pure val maxSteps_witnessLateReserveAfterRelease = 40
```

- **调度降频与需求锚点**：少见交错用 `nondet roll = 1.to(8).oneOf()` 放慢外部事件与崩溃或放宽步数。需求编号按 `SSOT-2` 用 `// REQ-<编号>` 紧贴附在兑现声明（性质 `val`、覆盖目标、`action`）上方。

## QNT-6 交互页视图与轻量标注

接线是独立一面，不挂在 C4 元素下。`ssot serve` 交互页构建条件与标题见 `GLOS-2`，三层注释分工见 `SERVE-3`；行为模块的写作与盲审直接核对 Quint 源码与 `ssot check` 模拟回放诊断，不运行 `ssot render`、不看截图（评审清单见 `ssot-verify-behavior`）。

- **交互页视图**：`wirings` 每个可运行模块一张卡片，写中文标题、核心担心、涉及的契约与底线检查状态；`wiring:<M>` 按分节线与 `participant_*` 排步骤链（`step` 直选的每个 `action` 为步骤节点，辅助动作如 `commit` 并入调用步，顺接步骤呈“线 → 步骤 → 线”串链），崩溃收进底部红色故障带，下区列底线与覆盖胶囊（点击违例卡片或已到达的覆盖胶囊进入对应轨迹图）。
- **轨迹图（`trace:<M>:*`）**：
  - **取轨迹与因果切片**：覆盖目标取定向模拟到达它的最短一条轨迹；焦点从最后一步的调用与变化实体出发，沿同一契约调用中共同出现的实体向前扩展，与焦点无关的步骤按下文折叠。
  - **泳道与崩溃带**：按声明次序仅绘出现参与者及右侧被调契约模块；调契约画箭（上参数、下返回值），`run_<id>` 变化画跨泳道崩溃带并标代次。
  - **消息与过期标记**：跨参与者传递画斜线；发出运行在取走前已退出时斜线变红并注代次；结束仍在途且全模拟单收件人时画虚线。
  - **右侧值列与折叠**：违例取被违性质线列、覆盖取目标线列（不含 `Call`），改格高亮；不改值列且非崩溃、非消息端点、调用不涉焦点实体的步骤折叠为一行，写出被折叠的动作名。
  - **覆盖目标复核**：每张覆盖目标轨迹标题下附提问——这条路径是否预期发生、到达后的系统处理是否符合期望。
- **轻量 `//` 标注**：文件开头可写 `// 标题：<中文名>` 与 `// 担心：...`（提取模块担心文本时，从 `// 盒子：` 起及其后头部注释行会被忽略），用 `// ---------- <路径名> ----------` 划分步骤分组，在 `var`/`action`/性质/覆盖目标紧贴上方（或行尾）写 `// <中文短名>：<说明>`；未写时渲染器退回标识符与已有注释。

## QNT-7 工具硬拒绝与提示清单

| 规则 | 级别 | 触发与拒绝内容 |
|---|---|---|
| `compile.quint` | error | Quint 语法与类型错误，含载荷不符合契约签名 |
| `behavior.names` | error | 类型与契约类型/`state` 或理论导出类型重名；`var`/`const` 外定义与契约操作/函数或理论导出函数/值重名 |
| `behavior.call` | error | 可运行模块缺/多 `Call` 变量、缺 `val safety` 或 `val witness*`；覆盖目标初态已成立；`witness*` 非无参状态谓词 `val`；`maxSteps_*` 非正整数字面量 `pure val`；契约反馈线变动而 `lastCall` 非该模块调用 |
| `behavior.participant` | error | `step` 动作无归属或属两参与者；`step` 非顶层 `any { ... }` 分发或单动作直接调用（`all { a, b }`、`if ... else`、内联 `all` 或经 `any` 动作包裹）；`participant_*` 含非分支动作名（含 `Set("step")`）或非空字符串 `Set` 字面量 `pure val`；`run_*` 无对应 `participant_*` 或非 `int` 状态变量 |
| `behavior.dead-action` | error | 全量检查中 `step` 分发的具名动作在模拟与 `witness*` 覆盖轨迹中 0 次命中（须删除悬空动作、修正永假守卫或补充到达它的 `witness*` 覆盖目标） |
| `behavior.assume` | error | 声明了 `assume`（环境假设须写成行为节点、线与步骤） |
| `behavior.init` | error | `init` 未把契约反馈线直接赋为 `<别名>::initial` |
| `behavior.run` | error | 普通模拟或覆盖目标定向模拟途中违反 `safety`（定向轨迹不算到达目标）；普通模拟本身失败（报 Quint 给出的错误，没有错误说明时报模拟状态）；或覆盖目标定向模拟遇 Quint 运行时错误（直接报原错，不当作目标未到达） |
| `replay.pre`/`post`/`inv`/`eval`/`frame`/`model` | error | 回放在原样 VDM（理论 + 契约）下判出的错误，细则见 `VDM-8` |
| `replay.initial` | error | 轨迹初态不等于契约初态 |
| `replay.incomplete` | error | 不透明值无法构造、缺少契约反馈线或覆盖目标未到达（验证不完整） |
| `replay.outcome` | info | 各结局分支出现次数，仅作评审提示（不作错误） |
| `resource.deadline` | warning | 检查被截止时间打断，`ssot check` 以退出码 `3` 结束（验证未做完） |

### QNT-7.1 写作自查检查单

- [ ] 无状态机进度字段、无 `assume`、无手写已定函数副本、无把实现者自由错写成每步 `nondet`
- [ ] 普通辅助定义未占用 `participant_`、`run_`、`witness`、`maxSteps_` 四个保留前缀
- [ ] 每个 `participant_<id>` 上方已写功能性 `// <泳道名>`，头部 `// 盒子：` 分隔符完整，且 `safety` 与 `witness*` 均落在可观察线上
- [ ] `step` 分发的每个具名动作均在模拟或覆盖轨迹中至少命中 1 次（无 `behavior.dead-action`），外围环境已降维为 `nondet` 或单调消息集合且无缩水实现桩
- [ ] 确属单契约挡不住的跨模块交错或崩溃收束，线上数据已收敛至最小身份精度，每条性质涉及的情形均有 `witness*` 覆盖目标并通过 `ssot check` 模拟回放（评审清单见 `ssot-verify-behavior`）
