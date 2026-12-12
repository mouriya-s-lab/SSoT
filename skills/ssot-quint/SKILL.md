---
name: ssot-quint
description: SSoT 接线载体（Quint）：一个 Quint 模块是围绕一个担心的一张接线图（String Diagram）——每个 var 是一条带延迟的线（某个盒子的反馈，或盒子之间在途的值），契约盒子来自生成的 VDM，进程步骤、在途请求与崩溃这类环境在这里声明；顺接的步骤写成一串盒子，先后只来自线上有没有值，不为实体记进度；每一步声明由哪个参与者执行；性质写在可观察的线上；已定函数调用生成的定义，实现者的自由写成 init 选定的模型表，环境的自由写成每步 nondet；回放、覆盖目标、组合图与轨迹图、工具会拒绝什么、评审怎么判。写或评 Quint（ssot-write-behavior、ssot-verify-behavior）时与操作 skill 一起完整读。先读 ssot。
hide: true
---

# ssot-quint：接线与反馈

例子取自 checkout 示例设计（[`../ssot/references/example/design/`](../ssot/references/example/design/)）的 `design/behavior/cancellation.qnt`。

## 一、一个模块是一张接线图

依据：Di Lavore 等，*Span(Graph): a Canonical Feedback Algebra of Open Transition Systems*（arXiv 2010.10069）——“Theory of Processes + Feedback = Theory of Stateful Processes”。盒子由端口上的谓词给出，状态只来自反馈；系统由开放的盒子接线组合，不先写出整体的状态空间。

- **一个模块围绕一个担心。** 担心来自深入判断（`ssot` 第三节）。模块开头的注释写出这个担心、接进来的盒子，以及步骤怎样顺接：

```quint
// 担心：取消订单或 Order Service 崩溃重启之后，某个订单项的结局在它的库存尚未释放时就被写下（REQ-10），
// 或者已退出的旧进程发出的在途 reserve 在订单项释放之后才到达仓储边界、却仍被接纳锁库（REQ-6）。
// 盒子：买家 buyer、取消收束过程 cancelling、进程崩溃环境 epoch，契约盒子 checkout_ledger、checkout_inventory；
// 履约过程是一串顺接的步骤（startItem → sendReserve → answerReserve → fulfillCommit → fulfillSettle），
// 每一步从输入线取值、调用端口、把凭据放到下一步的输入线上。每个 var 是一条带延迟的线；先后只来自线上的值，不记“走到哪一步”。
module cancellation {
```

- **每个 `var` 是一条带延迟的线。** 它要么是一个盒子自己的反馈（契约盒子的状态、停机过程记着的触发、崩溃环境记着 daemon 运行到第几次），要么是两个盒子之间在途的值（一步放上去、下一步取下来）：
  - **契约盒子**：一个有状态的 VDM 契约模块（`design/contract/<fqn>.vdmsl`，`ssot-vdm`），它的反馈线是生成的状态类型，只经它的端口（生成的 `Call`）改变；纯 VDM 理论模块（`design/theory/<模块>.vdmsl`）没有 `state` 与 `operations`，因此绝不生成 `initial` 或 `Call` 变体，也不作为契约盒子出现在接线组合图上；
  - **行为一侧的盒子与线**：只在接线里出现的东西——进程的各个步骤、使用方、在途的请求、崩溃这类环境。它们在本模块里声明类型与 `var`，不伪装成 C4 或 VDM 元素，不为它们新建契约模块。环境会怎样也写成这样的盒子与步骤，不写成 `assume`。
- **只接这个担心需要的盒子。** 没有接进来的契约模块不要求出现。环境盒子（崩溃、乱序、重入）只接触发该担心或热点 commit/issue 证实发生过的那些：不预设每个对端都会使坏。
- **不直接建模状态机。** 不为一个实体记“它走到了哪一步”，再据此选下一步：阶段枚举、阶段字符串、计数器，以及一组只用来区分进度的布尔位或可选字段，都是状态机换了写法。一串先后相继的步骤写成顺接的盒子，按“上一步交出什么凭据解锁下一步”和“崩溃时这条线是在进程内清空、跨崩溃在途保留，还是留在持久化契约盒子里”拆线：每一步从输入线取一个值、调用端口、把结果放到下一步的输入线上；先后只来自线上有没有值：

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

- **在途的请求是一条带延迟的线。** 发出与回复之间可能隔着崩溃：在途请求自己是一条线，跨崩溃留下；回复的一步取下它、调用契约端口，只把结果交给仍在等它的那一步。回复取契约允许的每一种结果，不在行为里替执行边界挑：

```quint
  // REQ-6：订单项已记入 released 时回复 Rejected；未释放时仓储也可因缺货拒绝，缺货触发整单取消收束。
  action answerReserve(it: Ledger::ItemId, h: Inv::HoldId, e: int, accept: bool): bool = all {
    (it, h, e).in(inflight),
    val res = if (it.in(inv.released) or not(accept)) Inv::Reserve_Result_Rejected(Inv::Rejected_Rejected)
              else Inv::Reserve_Result_HoldId(h)
    val waiting = e == epoch and (it, h).in(awaiting)
    …
```

- **崩溃是一个环境盒子的一步。** 它有自己的反馈（daemon 运行到第几次），并清掉进程内的线与进程的反馈，留下契约盒子与在途请求；重启后的接管写成后续的步骤。
- **最小精度。** 只接与该担心有关的盒子，线上的值取能复现该交错的最少几种，数据抽象成身份；载荷取类型允许的代表值。

## 二、模块与引用

每个行为文件一个模块，模块名与文件名相同。契约的名字全部经生成的模块引用：

```quint
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import checkout_ledger as Ledger from "../.gen/contract"
  import checkout_inventory as Inv from "../.gen/contract"
```

`.gen/contract.qnt` 由 `ssot gen` 写出，不手改。若某个纯理论模块的类型被接进来的契约盒子端口、状态或某个导出函数的签名传递到达，它也会按需降级到 `.gen/contract.qnt` 的 `module <theory> { ... }`，行为模块可直接 `import <theory> as ... from "../.gen/contract"` 引用（理论模块只提供值类型、生成的函数与模型表类型，没有 `initial` 与 `Call`；未被到达的 VDM 独有理论类型不会出现在 `.gen/contract.qnt` 里）。行为里不声明与契约盒子的类型、`state`、操作、函数或理论模块的导出定义同名的东西；行为自己的概念在本模块定义一次。

设计有解释变体时（`ssot` 第六节），行为文件也可以有变体 `behavior/<模块>@<解释名>.qnt`，模块名仍是 `<模块>`。import 路径照样写 `../.gen/contract`：检查按解释物化设计，这个路径指向该解释生成的契约。

## 三、契约盒子的端口与反馈线

- **唯一的 `Call` 变量。** 恰好一个类型为 `Call` 的 `var`（`lastCall`）。调用契约端口的一步把生成的 `Call` 变体写进它，参数与结果都在载荷里；不调用契约的一步写 `NoCall`。
- **契约盒子的反馈线只用生成类型，用 `initial` 初始化。** 接进来的每个有状态的契约盒子，恰好一个生成状态类型的 `var`；`init` 把它直接赋为 `<别名>::initial`。
- **按 `post` 前进。** 每一步按被调端口的 `post` 更新契约盒子的反馈线，集中写在一处：

```quint
  action commit(call: Call): bool = all {
    lastCall' = call,
    ledger' = ledgerAfter(ledger, call),
    inv' = inventoryAfter(inv, call),
  }
```

  这是 `post` 的第二份手写，由回放检查：轨迹里出现的每次调用，取调用前后的反馈线与载荷，在原样 VDM 规格（理论模块 + 契约盒子）里求 `pre`、`post`、`inv` 与 frame。没有接进来的端口不回放。
- **契约盒子已经持有的事实，从它的反馈线读。** 守卫要判断“订单项的锁库窗口已关闭”，读 `inv.released`，不在行为一侧的盒子里另记一份。
- **已定的函数直接调用生成的定义。** 显式函数能翻译时，`ssot gen` 把它写成所在模块里的 `pure def`（无参显式函数与 `values` 常量写成 `pure val`，`ssot-vdm` 第四节），接线经别名调用，例如 `Algebra::foldDag(dag, root)`。生成的定义在 VDM 求值不出错的输入上给出与 VDM 相同的值，或在 Quint 运行时报错，绝不给出不同的值；VDM 求值会出错的输入由证明义务把关。显式函数没有生成（`check` 报 `gen.function`：构造不支持、函数名或值名与 Quint 内建名或关键字冲突、引号在多个并类型成员里重叠、生成结果过不了 Quint 类型检查；`law_*` 不翻译）时，改用模型表。不在行为里手写它的第二份：已定的函数没有可选的余地，手写的副本只会与 VDM 走散。
- **实现者的自由写成模型表。** 隐式函数、体为 `is not yet specified` 的函数，以及翻译不了的显式函数，在接线里用一个类型为生成的 `Model_<f>` 的 `var` 代表这次运行里的那个实现：`init` 从几张候选表里选一张，之后每一步原样保留。键覆盖接线会查询的输入：

```quint
  import bounds as Bounds from "../.gen/contract"
  // combine 的实现：一次运行里固定。
  var combineImpl: Bounds::Model_combine
  action init = {
    nondet impl = Set(
      Map((0, 1) -> 1, (1, 0) -> 1, (1, 1) -> 1),
      Map((0, 1) -> 2, (1, 0) -> 1, (1, 1) -> 2),
    ).oneOf()
    all {
      combineImpl' = impl,
      …
    }
  }
  // 之后每一步：combineImpl' = combineImpl
```

  每张候选表是一个可能的实现，随机模拟在不同运行里取到不同的实现。回放逐项核对每张出现过的表（`ssot-vdm` 第四节「模型表类型」），表在轨迹中途变了也被拒绝（`replay.model`）；没有 `Call` 变量的行为模块，它的模型表照样逐项核对。函数签名里的类型降级不出合法 Quint、或 `Model_<f>` 与模块里已有的名字冲突时，不生成 `Model_<f>`，也不报诊断；接线需要它的实现时，交回持有该函数的模块的写作 skill 改签名或名字。函数的结果不写成每一步的 `nondet`：那表示同一个输入每次调用可以得到不同的结果，没有哪个实现会这样，模型会走到实现不可能走到的交错。
- **环境的自由写成每一步的 `nondet`。** 隐式操作的 `post` 允许几种结果、对端可以给出不同回复时，每次调用独立取值，回复的一步取契约允许的每一种（第一节的 `answerReserve`）。随机模拟只抽样这些取值，不穷尽它们；少见的组合靠覆盖目标定向推进（第六节）。

## 四、不重写契约的事实

- **载荷合不合法只由契约定。** 行为只决定什么时候调用、调用之后走哪条路。守卫与选出的结果只取被调端口的 `pre`/`post` 允许的情形：这是契约的第二份手写，由回放对照 VDM 检查。行为不另立契约没有的取值规则，也不在契约允许的结果里替执行边界挑。
- **只复述某个 `pre` 的不变式不写**：回放已经检查 `pre`。
- **冗余的字段在契约里删掉。** 一个值能由契约里别的值决定，行为却要另选一次，问题在契约的形状。

## 五、次序怎样写

- **参与者只用自己知道的值。** 每一步的守卫与载荷只用它输入线上的值、它所属盒子自己的反馈，或前一个端口交给它的值（履约过程用 `writeItem` 返回的订单项身份）。读别的盒子的反馈，就是一条从那个盒子接过来的线，只在确有这条线时才读。
- **每个结局都有去处。** 被调端口的结果是并类型时，每个变体都有产生它的步骤，也有接住它之后的路。
- **集合用有界常量完整表达。** `pure val ORDERS = Set("o1", "o2")` 这类常量给出候选集合，每个元素都可能被选到。
- **身份用无序的 `str`，次序与度量才用 `int`。** 纯身份（及生成的 `token` 类型）只作相等比较与集合、映射索引，不用 `int` 表示身份；`int` 只用于天然带先后全序或度量的量（如进程重启代次 `epoch` 或数量），不用作实体的步骤计数。
- **每一步改它碰到的线。** 一个 `action` 从哪些线取值、往哪些线放值，它就连着哪些线；组合图就按这个画（第七节）。
- **声明每一步由谁执行。** `step` 选出的每个动作恰好属于一个参与者：`pure val participant_<id> = Set("动作名", …)` 列出这个参与者执行的动作，紧贴其上的第一行 `//` 注释是它在轨迹图上的名字。会崩溃重启的参与者再写 `val run_<id> = <int 变量>`，指向记着它运行到第几次的那条线；这条线变了，轨迹图就在它的泳道上断开生命线。崩溃这类环境也是参与者：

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

  动作名是 `step` 里 `any` 各分支最先调用的那个动作（`all { roll == 1, requestCancel(o) }` 里是 `requestCancel`），与 ITF 轨迹的 `mbt::actionTaken` 一致。这些声明只是字符串集合，不改变 `step` 的取样。

  `participant_` 与 `run_` 是保留前缀：可运行模块里名字以它们开头的声明都按上面的参与者声明与运行代次解析，形态不符就被拒绝（第八节）。普通的辅助定义不用这两个前缀，例如取消的辅助动作不叫 `run_cancel`。

## 六、性质与覆盖目标

- **性质写在对外可观察的线上。** `safety` 是不变式的合取，写在契约盒子的反馈线或几个盒子之间可观察的关系上，不复述某个动作自己的守卫，不用只为不变式存在的影子变量：

```quint
  // REQ-10：一个订单项写下结算结局时，仓储里没有属于它的未释放锁库。
  val noHoldAfterOutcome = inv.held.keys().forall(h => not(settled(inv.held.get(h))))
  // REQ-10：任何已写下结算结局的订单项，它在仓储中的锁库窗口都已关闭（防止晚到的在途 reserve 死锁库存）。
  val outcomeAfterRelease = ledger.outcomes.keys().forall(it => it.in(inv.released))
  val safety = noHoldAfterOutcome and outcomeAfterRelease
```

- **覆盖目标证明模型确实在做事。** 每个名字以 `witness` 开头的 `val` 都是必须经状态推进走到的情形（在 `init` 初态不能已经成立），工具对它做一次定向模拟，走不到或初态已成立时检查失败；可运行模块一个覆盖目标都没有时同样失败。一个什么都不做的模型永远满足性质，所以每条性质涉及的情形都要有覆盖目标；需要的步数多于默认值时，在同一模块声明 `pure val maxSteps_<目标名> = <正整数字面量>`。覆盖目标写在可观察的线上，说出的情形要与注释一致——“已退出的 daemon 发出的请求”就要看得出发出它的是哪一次运行：

```quint
  // REQ-6：已退出的旧进程发出的 reserve 仍在途，而该订单项的锁库窗口已经释放。
  val witnessLateReserveAfterRelease = inflight.exists(p => p._3 < epoch and p._1.in(inv.released))
  pure val maxSteps_witnessLateReserveAfterRelease = 40
```

- **`witness` 与 `maxSteps_` 是保留前缀。** 可运行模块里名字以 `witness` 开头的声明都被当作覆盖目标，必须是无参状态谓词 `val`；`maxSteps_<目标名>` 被读作覆盖目标 `<目标名>` 的步数上限。普通的辅助定义不用这两个前缀。
- 随机模拟不保证走到少见的交错。目标很少出现时，用 `nondet roll = 1.to(8).oneOf()` 这类频率放慢外部事件与崩溃，或放宽这个目标的步数。
- **需求编号**写在紧贴兑现它的声明（性质所在的 `val`、覆盖目标、`action`）首行之上的连续 `//` 注释里，逐个写全；由整个模块兑现时，写在紧贴 `module` 行之上。编号按词边界识别，`PREREQ-3` 这类写法不算编号。只附在确实兑现它的声明上。

## 七、接线总览、流程与底线、故事板与评审图

接线是独立的一面，不挂在哪个 C4 元素下。在交互页面（`ssot serve`）的「接线」分区，每个可运行模块渲染为面向普通读者的中文页面，并支持逐层点击下钻：

- **接线总览（`wirings`）：** 每个可运行模块一张卡片，写着中文标题、核心担心、涉及的契约与底线检查状态；点击卡片直接进入该模块的「流程与底线」，点击契约标签直接跳到对应契约。
- **流程与底线（`wiring:<模块>`）：** 上半区是按角色与业务路径（由 `// --- <路径名> ---` 分节线与 `participant_*` 组织，崩溃重启类动作单独收进底部红色故障扰动带）排布的清晰步骤链，标明每步的执行角色与调用契约（点击契约标注进入契约详情）；下半区列出每条安全底线与本次模拟验证结果及全部覆盖场景（点击违例卡片或已到达的场景胶囊直接进入对应的泳道故事板），原始 Quint 表达式收在底部折叠区。
- **去噪泳道故事板（`trace:<模块>:<目标名>` 与 `trace:<模块>:violation`）：** 对每个覆盖目标优先选取最短到达轨迹并做因果切片（自动把相关联实体的前因纳入焦点，无关步骤收起为一行提示），用清晰的横条标明发出角色、目标角色/契约、中文动作、返回值、崩溃断层与仍在途/已退出旧消息，右侧显示中文状态变化高亮。

**轻量中文标注：** 在文件开头写 `// 标题：<中文名>` 与 `// 担心：...`，用 `// ---------- <业务路径名> ----------` 划分步骤分组，在 `var`、`action`、安全性质与覆盖目标紧贴其上（或行尾）写 `// <中文短名>：<说明>`；未写时渲染器自动退回标识符与已有注释。

`ssot render` 除上述面向读者的图外，仍同时导出 `composition:<模块>`（组合图）与 `properties:<模块>`（性质图）供 `ssot:reviewer` 评审拓扑结构。组合图与故事板的要点：

- **盒子：** `step` 直接选出的每个 `action` 是一个步骤盒子；被步骤调用的辅助动作（如 `commit`、`dropFromProcess`）并进调用它的步骤，不单独画。
- **线：** 行为一侧的每个 `var`（以及被步骤守卫或右边读取的 `Call` 变量）画成一条线。顺接的步骤画成“线 → 步骤 → 线 → 步骤”的一串，而不是很多步骤都去改同一条线（那条线在记进度）。
- **泳道：** 每个参与者一条泳道（按声明次序，只画这条轨迹里出现的），被调用的契约盒子在右侧；从上往下是步。
- **一行一步：** 调用契约端口的一步画成从参与者到契约盒子的箭头，上面是调用与参数，下面是返回值；不调用契约的一步是参与者泳道上的动作名。`run_<id>` 那条线变了的一步画成横跨泳道的崩溃带，那个参与者的生命线在这里断开、标出运行代次。
- **消息：** 一个参与者放到线上、另一个参与者取走的元素画成两步之间的斜线；发出它的运行在取走之前已经退出时斜线变红，并写明“发出它的运行 #a 已退出（现在是 #b）”。到轨迹结束仍在途、且所有模拟里同一条线只送往一个参与者的元素，画成虚线。
- **右侧的值列：** 违例轨迹取被违反的各条性质读到的线与字段，覆盖目标轨迹取目标读到的；记录调用的那条线已经画成箭头，不再作为值列；改变的格子高亮。被违反的各条由一次求值得出，标题写成“第 N 步之后，<性质> 不再成立”。
- **折叠：** 不改变任何值列、不是崩溃、不是消息端点、也不调用涉及结局里那些身份的步骤折叠成一行，写出被折叠的动作名；改变了某一列的步骤从不折叠。

覆盖目标轨迹的标题下问一句：这条路径是你预期会发生的吗？走到这里之后系统的处理是你想要的吗？

## 八、工具会拒绝什么

| 规则 | 拒绝什么 |
|---|---|
| `compile.quint` | Quint 的语法与类型错误，包括载荷不符合契约签名 |
| `behavior.names` | 类型声明与契约盒子的类型/`state` 或理论模块的导出类型同名；`var`、`const` 以外的定义与契约盒子的操作/函数或理论模块的导出函数/值同名 |
| `behavior.call` | 没有或有多个 `Call` 变量；可运行模块缺 `val safety`、没有 `val witness…` 覆盖目标或覆盖目标在 `init` 初态已成立；名字以 `witness` 开头的声明不是 `val`；`maxSteps_<目标名>` 不是正整数字面量的 `pure val`；契约盒子的反馈线变了而 `lastCall` 不是那个模块的调用 |
| `behavior.participant` | `step` 选出的动作没有参与者或属于两个参与者；名字以 `participant_` 开头的声明里有不是 `step` 选出的动作的名字，或它不是非空的字符串 `Set` 字面量 `pure val`；名字以 `run_` 开头的声明没有对应的 `participant_<id>`，或不是指向 `int` 变量的 `val` |
| `behavior.assume` | 声明了 `assume`：环境假设要写成行为一侧的步骤与线 |
| `behavior.init` | `init` 没有把契约盒子的反馈线直接赋为 `<别名>::initial` |
| `behavior.run` | 模拟中 `safety` 被违反；覆盖目标的定向模拟遇到 Quint 运行时错误（报出原始错误说明，不当作目标没走到） |
| `replay.pre` / `replay.post` / `replay.inv` / `replay.eval` | 回放的一次调用在契约下 `pre` 或 `post` 为假、不变式被破坏或求值出错 |
| `replay.frame` | 回放的一次调用改动了端口只读或不写的分量 |
| `replay.model` | 模型表在某一项上不符合函数的规格：`pre` 不成立处给了结果、隐式函数的 `post` 为假、显式函数算出的值不同；或模型表在一条轨迹中途变了 |
| `replay.initial` | 轨迹的初态不等于契约的初态 |
| `replay.incomplete` | 不透明值无法构造、缺少契约盒子的反馈线、覆盖目标没有走到：验证不完整 |

**保留前缀。** 可运行模块里，名字以 `participant_`、`run_`、`witness` 开头的任何声明都按第五、六节的专用语义解析，形态不符时分别按上表 `behavior.participant`、`behavior.call` 拒绝，例如把辅助动作取名 `run_cancel`，或把辅助定义 `witnessHelper` 写成 `def`；`maxSteps_<目标名>` 被读作覆盖目标 `<目标名>` 的步数上限。普通辅助定义避开这四个前缀。

`replay.outcome`（结局变体的出现次数）只是提示。检查被截止打断时报 `resource.deadline`，`check` 以 3 退出，表示验证没做完。

## 九、评审时怎么判

先看组合图，再读模块：

1. **担心与接线对得上。** 模块开头写的担心，组合图里接进来的盒子足以表达；没有与担心无关的盒子；环境盒子都是触发模块开头那个担心所必需的。
2. **不直接建模状态机。** 没有阶段枚举、阶段字符串、给实体记步数的计数器，也没有一组只用来区分进度的布尔位或可选字段；没有包揽几个进程的大节点；先后来自线上有没有值。
3. **性质在可观察的线上。** `safety` 不复述动作自己的守卫，不依赖影子变量；每条性质都有覆盖目标说明它涉及的情形确实走到了。
4. **换掉一个盒子会怎样。** 对每条性质问：哪一个错误的盒子或错误的接线会让它失败（例如仓储边界在释放之后仍接纳 reserve）？答不出，这条性质很可能是空的。
5. **不重写契约事实。** 契约盒子的反馈线只用生成类型、用 `initial` 初始化、只在对应 `Call` 那一步改变；没有与它并行的另一份事实。
6. **两种自由各用各的写法。** 已定的函数调用生成的 `pure def`，没有手写副本；实现者的自由是 `init` 选定、之后不变的模型表，候选表覆盖值得关心的几种实现；环境的自由是每一步的 `nondet`。有解释变体的行为模块，各变体只在那个模糊点上不同。
7. **参与者只用自己知道的值；每个结局都有处理；集合完整表达。**
8. **逐张看轨迹图。** 每张覆盖目标轨迹回答标题下的那个问题；违例轨迹沿红色斜线和高亮的格子找出是哪一步让性质失效。
9. **需求编号。** 每个附着的编号都在确实兑现它的声明上，且这条需求在 `requirements.md` 里标了 `接线`。
