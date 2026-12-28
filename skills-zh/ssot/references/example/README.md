# checkout 示例

`design/` 是一个处在演进中途的订单交易系统（`checkout`）设计，用来演示 `ssot` 的 `top-down DAG` 三层 `selective formalization`，不是写满的模板。

**热点溯源（高频改动文件 → commit → issue）。** 容器划分已经稳定；`ssot hotspots` 对代码历史的分析显示，改动次数与修复提交高度集中在履约（`Fulfillment`）、取消（`Cancellation`）与仓储库存边界（`Inventory`）的协同改动对上，反推到关键修复 commit 与关联 issue 共指向三类反复出现的边界故障：

1. `Order Service` 进程崩溃重启：崩溃前发出的 `reserve` 锁库请求，在进程重启之后才被 `Inventory` 回复。
2. 并发取消与崩溃恢复中，同一个订单项的结算结局被写下两次，或尚有订单项未释放库存时整单取消锚点就已写下。
3. 部署在合作方网络的 `Inventory` 在订单项调用 `release` 释放库存之后，仍接纳旧进程晚到的在途 `reserve`，造成已取消订单永久残留死锁库存。

其余模块在 git 历史中仅为常规功能演进，无反复修补的问题热点。

**结构层（LikeC4）。** 上下文图（`index`）与容器图（`checkoutView`）是默认的导航图。`Order Service` 画了组件图（`serviceView`），因为上述热点都落在 `Order Service` 内部：需要看清履约（`Fulfillment`）与取消（`Cancellation`）是 `Order Service` 里的哪两块、各自连接哪些容器（`structure/checkout.c4`）。五个组件按职责分成 `Request entry`（`API`、`Pricing`）与 `Order lifecycle`（`Fulfillment`、`Cancellation`）两组，`Notifier` 独立：分组写在元素的 `metadata group` 上，三张逻辑图按这一处声明画出同一组。

**往下 `formalize` 的位置只有两个 `contract module` 和一个 `behavior module`**，3 项 `formalization admission criteria` 的回答与支撑精度的热点溯源如下：

| 位置 | 具体 `falsifiable hazard` | C4 与编译检查能否定位 | 形式模型能揭露的缺陷 | 支撑精度的热点溯源 |
|---|---|---|---|---|
| 取消收束行为 `behavior/cancellation.qnt` | 取消或进程崩溃之后，订单项的结局在库存尚未释放时就被写下；已退出的旧进程发出的在途 `reserve` 在订单项释放之后仍被接纳 | 不能：它取决于进程崩溃、取消接管与晚到网络回复之间的交错 | 仓储边界在 `release` 之后仍接纳 `reserve`，或取消过程不调 `release` 就直接写 `Cancelled`，都会让 `safety` 失败；崩溃落在写完订单项 `Cancelled`、写整单取消锚点之前时，`reachability witness` `witnessCrashBeforeAnchor` 到达它，重启后由 `serviceLost` 接管 | 1、2 |
| 账本事实源头 `contract/checkout.ledger.vdmsl` | 同一个订单项的结算结局写下两次；整单取消锚点早于订单项结局写下 | 不能：写入方有履约过程与取消过程两处 | 行为中履约与取消争写同一订单项结局，或在尚有未决订单项时写下整单取消锚点，replay 按 `writeOutcome`、`writeCancel` 的 `pre` 报 `replay.pre` | 2 |
| 仓储库存边界 `contract/checkout.inventory.vdmsl` | 库存释放（`release`）与在途锁库（`reserve`）的互斥 | 不能：互斥发生在仓储边界内部 | 仓储边界在 `release` 之后仍接纳 `reserve`（回复返回 `HoldId` `result variant`）时，`cancellation` 的 `safety` 失败，replay 按本 `contract module` 的 `inv` 报 `replay.inv` | 3 |

两个 `contract module` 的精度严格收敛于这些性质：商品明细、金额、支付卡密、库位与内部失败分支保持 `intentional underspecification`（`token`）；`commitHold` 只写行为交错所需的最小前后条件。

**其余位置遵循 `selective formalization`。** `API`、`Pricing`、`Notifier` 与外部 `Payment Gateway` 不标 `#contract`，也不接入 `behavior module`：它们属于标准范式，在提交历史中无反复修补的问题热点。`Fulfillment` 与 `Cancellation` 只作为 `behavior module` 中的 `causal step chaining` 与取消收束动作出现，不单独立 `contract module`：它们的隐患在跨边界交错上，不在自身某一个操作的数据契约上。`requirements.md` 逐条写明 `allocation target`：`REQ-2` 至 `REQ-4` 只归 `structure` 与 `code`，不附着到 VDM 或 Quint；其余需求的 `contract`、`behavior` 片段都有对应锚点。

**人类工作台呈现与结构渲染。** 形式切片通过 `context-isolated review` 并 `git commit` 后，主会话派发出站隔离子代理 `ssot:presenter`（按 `ssot-present`）运行 `ssot explain` 同步 `<design>/explain/` 并守住 `explain.jargon = 0`，随后主会话 `ssot serve design` 在 Artideck 人类工作台呈现经概念转译、认知降载的中文视图并支持逐层下钻：系统架构图（`index` → `checkoutView` → `serviceView` → 点击含业务规则元素直达模块业务规则页）、部署拓扑图（`deployed`）、业务规则分区（`layers` 规则依赖全景 → `contract:*` 模块业务规则页 → `examples:*` 操作示例页）、协作流程分区（`wirings` 协作流程总览页 → `wiring:cancellation` 协作流程详情页 → `trace:cancellation:*` 违规回放页与场景回放页）。`ssot render design` 仅导出 4 张 C4 架构视图 PNG（`index`、`checkoutView`、`serviceView`、`deployed`）供 `ssot-verify-structure` 做 `diagram-only review`；理论、契约与行为评审直接审源码、诊断与 `ssot eval`，不导出下层截图。
