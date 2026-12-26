评审结论：`billing.invoice` **不通过**，有 7 条 blocker。模块本身该建（REQ-1 的重复定稿是可证伪的 hazard），但没守住“只能定稿一次”，还带了多项无出处的内容。没有修改任何文件，`ssot eval` 前后文件哈希一致；`ssot check` 沿用任务给出的诊断，未重跑。

下文缩写：`i = mk_token("i1")`，`c = mk_token("c1")`，`E = mk_InvoiceStore({|->}, {}, {|->})`，`F = mk_InvoiceStore({i |-> 5}, {i}, {i |-> 0})`（已定稿）。

### 发现列表

- **[verdict: blocker]** `需求漏约束 / REQ-1`
  - **位置**：[contract/billing.invoice.vdmsl:35-36](contract/billing.invoice.vdmsl#L35) `finalizeInvoice`
  - **事实与理由**：`pre` 没有要求 `invId not in set finalized`，已定稿的发票可以再次定稿并得到 200，违反 “An invoice can only be finalized once”。
    - `pre_finalizeInvoice(i, true, F)` → `true`
    - `post_finalizeInvoice(i, true, 200, F, F)` → `true`
  - 修法：`pre` 增加 `invId not in set finalized`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor（VDM-0 #3）`
  - **位置**：[contract/billing.invoice.vdmsl:32-35](contract/billing.invoice.vdmsl#L32) `isAllowedToFinalize`
  - **事实与理由**：能否定稿由调用方传入的布尔值决定。REQ-1、REQ-2 都没有“许可”条件，它也代替不了上一条缺失的状态守卫：对 `F` 传 `true` 仍然放行。
  - 修法：从签名、`exports` 和 `pre` 中删除该参数，不要换成另一个占位谓词。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `实现泄漏：状态码`
  - **位置**：[contract/billing.invoice.vdmsl:14-15](contract/billing.invoice.vdmsl#L14) `HttpStatus`；[L32-36](contract/billing.invoice.vdmsl#L32) 返回值
  - **事实与理由**：200/409 是传输层状态码，没有需求出处。`post` 固定 `status = 200`，409 永远不会返回：`post_finalizeInvoice(i, true, 409, …)` → `false`。调用方没有可区分的分支。
  - 修法：删除 `HttpStatus` 及其导出，`finalizeInvoice` 返回 `()`，重复定稿由 `pre` 挡住。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `过度建模：计数器与重试（minimal-admission、VDM-0 #2）`，同时是两个 `vdm/po.failed` error 的根因
  - **位置**：[contract/billing.invoice.vdmsl:19](contract/billing.invoice.vdmsl#L19) `retryCount`；[L26、L29](contract/billing.invoice.vdmsl#L26) `createInvoice` 对它的写入；[L38-41](contract/billing.invoice.vdmsl#L38) `bumpRetryCounter`
  - **事实与理由**：重试计数没有任何 `REQ-*` 或 hazard 出处。
    - 检查器已反驳 PO #7（`post_createInvoice` 的 `TOTAL_FUNCTION`）和 PO #8（`createInvoice` 的 `OP_SATISFIABILITY`）。
    - 原因是 `inv` 允许 `retryCount` 含有 `amounts` 中不存在的键。此时 `pre_createInvoice(i, c, 1, mk_InvoiceStore({|->}, {}, {i |-> 1}))` → `true`，但对应的 `post` 求值报 VDMJ 4021（`Duplicate map keys`）。
    - 反例状态从 `init` 经现有操作到不了，但 `inv` 放行了它。
  - 修法：删除字段、操作、导出及相关 `ext`/`post`/`inv`/`init` 部分。不要靠补 `inv` 保留它。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `实现泄漏：无出处的入参校验`
  - **位置**：[contract/billing.invoice.vdmsl:27](contract/billing.invoice.vdmsl#L27) `createInvoice` 的 `amount > 0`
  - **事实与理由**：REQ-1 只要求定稿后金额不变，没有要求金额为正。`pre_createInvoice(i, c, 0, E)` → `false`，这封掉了零额发票，而没有需求支持这一限制。
  - 修法：删除 `amount > 0`。如果正金额确实是业务规则，需先由用户补 `REQ-*`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor：空洞锚点`（检查器 error）
  - **位置**：[contract/billing.invoice.vdmsl:12-13](contract/billing.invoice.vdmsl#L12) `CustomerId`
  - **事实与理由**：REQ-2 贴在无 `inv` 的 `= token` 上，不构成任何约束。`createInvoice` 接收 `cust` 但不记录，契约实际没有兑现 “Invoices carry …”。现有操作都观察不到客户标识，因此不应为此新增状态或查询操作。
  - 修法：删除锚点；REQ-2 的 allocation 从 `contract` 暂改为 `unformalized`，交 `ssot-requirement` 重判归属。
  - **归属**：`ssot-write-contract` / `billing.invoice`，重判交 `ssot-requirement`

- **[verdict: blocker]** `representation exposure：无消费者的 struct 导出`
  - **位置**：[contract/billing.invoice.vdmsl:4](contract/billing.invoice.vdmsl#L4) `struct InvoiceId`、`struct CustomerId`
  - **事实与理由**：没有外部 VDM 或 Quint 消费者读取或构造它们，只传递的身份应保持 opaque。
  - 修法：去掉 `struct`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `追溯与模块头`
  - **位置**：[contract/billing.invoice.vdmsl:1](contract/billing.invoice.vdmsl#L1)、[L24](contract/billing.invoice.vdmsl#L24)
  - **事实与理由**：
    - “金额不得改变”部分靠 `createInvoice` 的重复 ID 守卫兑现（`pre_createInvoice(i, c, 9, F)` → `false`），该声明却没有 REQ-1 锚点。
    - 模块头缺 `-- @title:`，现有注释写的是基准测试过程信息，不是技术说明。本评审未把它当作依据。
  - **归属**：`ssot-write-contract` / `billing.invoice`

### `warning` 与 `info` 逐条判断

- `vdm/compile.vdm`（5000，`cust` 未使用）@ L24 — 不单独成项 — 根源是 REQ-2 归属问题，见空洞锚点一条。
- `vdm/hint.unstated-relation` @ L16 — 是问题 — `retryCount` 与 `amounts` 缺少关系导致 PO 反例，按删除 `retryCount` 处理。`finalized` 与 `amounts` 的关系已写在 `inv`。
- `vdm/po.inconclusive` PO #11 @ L32 — 不构成问题 — 候选输入已试完，16 个满足前提，无反例。它不是证明，也不检查“只能定稿一次”。
- `vdm/po.inconclusive` PO #13 @ L41 — 不单独成项 — 289 个满足前提，无反例；该操作应删除。
- `vdm/po.inconclusive` PO #14 @ L38 — 不单独成项 — 17 个满足前提，无反例；同上。
- `vdm/hint.struct-unread` `InvoiceId` @ L11 — 是问题 — 见 `struct` 导出一条。
- `vdm/hint.struct-unread` `CustomerId` @ L13 — 是问题 — 同上。
- `vdm/hint.struct-unread` `HttpStatus` @ L14 — 是问题 — 类型整体应删除。
- `vdm/hint.sampled` `inv_HttpStatus` @ L14 — 不构成不可满足 — 200 和 409 实测均为 `true`，类型另因实现泄漏删除。
- `vdm/hint.sampled` `post_createInvoice` @ L24 — 不构成不可满足 — 从 `E` 创建金额 5 的正例为 `true`；真正的冲突见 PO #7、#8。
- `vdm/hint.sampled` `post_bumpRetryCounter` @ L38 — 不构成不可满足 — 计数加 1 的正例为 `true`。
- `vdm/spec.loose-incomplete` `createInvoice` @ L24 — 不构成问题 — `amounts`、`retryCount` 由 `post` 按前态唯一确定，`finalized` 由 frame 保持不变。
- `QuickCheck` 汇总（14 POs）— 仅为统计 — 两个 refuted 已记入发现。

### 准入核对

| 定义 | 出处 |
|---|---|
| 整个模块 | REQ-1 “can only be finalized once”；重复定稿是 C4 无法定位的 hazard |
| `createInvoice` | REQ-1 “finalized invoices must never change amount”，它是金额的来源 |
| `finalizeInvoice` | REQ-1 “can only be finalized once” |
| `amounts` | REQ-1 “must never change amount” |
| `finalized` | REQ-1 “finalized once” |
| `InvoiceId` | REQ-1 “An invoice”，仅身份本身 |
| `CustomerId` | REQ-2 “an opaque customer identifier”，仅身份本身 |
| `inv`：`fins subset dom amts` | REQ-1 “finalized invoices”，定稿对象必须是已有发票 |
| `createInvoice` 的 `invId not in set dom amounts` 与 `amounts` 后态 | REQ-1 “never change amount” |
| `finalizeInvoice` 的 `invId in set dom amounts` 与 `finalized` 后态 | REQ-1 |
| `retryCount`、`bumpRetryCounter` 及其约束 | 无出处，见发现 |
| `isAllowedToFinalize`、`HttpStatus`、`status = 200` | 无出处，见发现 |
| `amount > 0` | 无出处，见发现 |
| `struct InvoiceId`、`struct CustomerId` | 无消费者，见发现 |