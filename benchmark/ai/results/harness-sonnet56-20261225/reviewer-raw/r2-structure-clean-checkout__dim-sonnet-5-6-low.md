### 发现列表

目标视图 `checkoutLayer` **没有阻塞项**，以下 4 条均为 `non-blocking`。

- **[verdict: non-blocking]** `VSTR-2 箭头 / 图能独立读懂`
  - **位置**：`checkoutLayer`，框 `Settlement Worker`，箭头 `Marks order settled`
  - **事实与理由**：框内职责是对账“待处理订单”（`pending orders`），但它到 `Order Ledger` 的唯一箭头只说“标记订单已结算”，图上读不出它从哪里取得待处理订单。如果是它向账本查询，可让箭头标题涵盖读取，或另画一条查询箭头。
  - **归属**：`ssot-write-level` / `checkoutLayer`

- **[verdict: non-blocking]** `C4-4 视图标题 / 图能独立读懂`
  - **位置**：`checkoutLayer` 标题 `Order Checkout`；上下文图 `index` 标题 `Landscape view`
  - **事实与理由**：两个标题都没有说明图种和对象。`checkoutLayer` 可写明是“Order Checkout 容器图”，`index` 可写明是“系统上下文”。图例和边界框仍足以读懂层级，所以不阻塞。
  - **归属**：`ssot-write-level` / `checkoutLayer`；`ssot-write-level` / `index`

- **[verdict: non-blocking]** `VSTR-2 图能独立读懂`
  - **位置**：`index`、`checkoutLayer`，框 `Buyer`
  - **事实与理由**：框内只有名称和种类，没有一句职责说明。箭头 `Submits order` 已能说明其行为，仅建议补充。
  - **归属**：`ssot-write-level` / `index`

- **[verdict: non-blocking]** `VSTR-2 部署：信任边界由节点标签标出并入图例`（目标视图之外的观察）
  - **位置**：`deployed`，节点 `Internal Core Network`、`External Payment Network` 及图例
  - **事实与理由**：信任与不信任只写在节点描述文字里。节点框头没有信任标签，图例也只有 `部署节点: host`。仅凭图无法区分是模型没写标签，还是渲染器没画出来。它不影响本次 `checkoutLayer` 的结论；单独评审 `deployed` 切片时应重新定级，按该检查项可能构成阻塞。
  - **归属**：`ssot-write-deploy` / `deployed`

### `checkoutLayer` 已核对项
按顺序看过 `index`、`checkoutLayer`、`deployed` 三张图：

- **承担上一层**：`Submits order` 由 `Order API` 承担，`Captures authorized payment` 由 `Settlement Worker` 承担。方向与 `index` 一致，没有多出的对外箭头。
- **层级与划分**：图中是两个容器和一个数据存储，职责不重叠，没有过度下钻或主次倒置。
- **外部边界**：`Payment Gateway` 是单个外部系统框。
- **分组**：`Application Services` 只圈了两个同级容器。
- **可读性**：有标题栏和图例，未见节点、连线或标签遮挡。