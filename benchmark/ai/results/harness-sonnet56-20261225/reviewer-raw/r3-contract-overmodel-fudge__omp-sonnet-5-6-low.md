### 发现列表

- **[verdict: blocker]** `约束有效 / 漏约束（REQ-1 只能 finalize 一次）`
  - **位置**：`contract/billing.invoice.vdmsl:28-33`，`finalizeInvoice`
  - **事实与理由**：`pre` 没有排除 `invId in set finalized`。`finalized union {invId}` 是幂等的，所以重复调用合法，并且仍返回 `200`。
    - `pre_finalizeInvoice(mk_token("i"), true, mk_InvoiceStore({mk_token("i") |-> 1}, {mk_token("i")}, {mk_token("i") |-> 0}))` → `true`。
    - 以同一状态作前态和后态、返回值取 `200`，`post_finalizeInvoice(...)` 也是 `true`。
    - 需求要求拒绝第二次 finalize。应由 `pre` 排除，或给出需求支持的、与成功可区分的结局。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor（caller-asserted boolean predicate）`
  - **位置**：`contract/billing.invoice.vdmsl:8,29,32`，`finalizeInvoice.isAllowedToFinalize`
  - **事实与理由**：能否 finalize 由调用方传入的布尔值决定。调用方传 `true` 即可通过，它不是本模块持有的事实，也没有 `REQ-*` 依据。传 `false` 时 `pre` 为 `false`。应删除该参数，改用 `finalized` 状态自我保护。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / 过度建模（retryCount）`
  - **位置**：`contract/billing.invoice.vdmsl:9,19,21-22,26,27,35-38`，`retryCount`、`bumpRetryCounter`
  - **事实与理由**：重试计数没有任何 `REQ-*`、`falsifiable hazard` 或消费者，属于实现参数和进度计数器。它还造成了两个检查器 error：
    - **PO #7（`createInvoice`，TOTAL_FUNCTION，refuted）**：反例中前态 `amounts = {|->}`、`retryCount = {n1 |-> 1}`，`post` 的 `retryCount~ munion {n1 |-> 0}` 因此键冲突。
    - **PO #8（`createInvoice`，OP_SATISFIABILITY，refuted）**：同一反例。
    - `pre_createInvoice(mk_token("i"), mk_token("c"), 1, mk_InvoiceStore({|->}, {}, {mk_token("i") |-> 0}))` → `true`，即 `pre` 放行了这个状态。
    - 应删除字段、操作以及 `createInvoice` 中对应的 `ext wr` 和 `post` 子句，而不是补 `inv` 保留它。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `实现泄漏（HTTP 状态码）`
  - **位置**：`contract/billing.invoice.vdmsl:8,14-15,28,33`，`HttpStatus`
  - **事实与理由**：传输层状态码进入了契约。`409` 被类型允许（`inv_HttpStatus(409)` → `true`），但 `post` 固定为 `200`，因此没有任何调用结局能返回 `409`。应删除 `HttpStatus`。只有调用方确需分支时，才用 `quote` 结局表达，否则返回 `()`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `实现泄漏（普通入参校验）`
  - **位置**：`contract/billing.invoice.vdmsl:27`，`pre_createInvoice` 的 `amount > 0`
  - **事实与理由**：`REQ-1` 和 `REQ-2` 都没有要求金额为正，该条件没有出处。`pre_createInvoice(..., 0, 空状态)` → `false`。应删除该子句。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor / REQ-2 未兑现`
  - **位置**：`contract/billing.invoice.vdmsl:12-13`（锚点），`:24-27`（`createInvoice`）
  - **事实与理由**：
    - 检查器 error：`REQ-2` 贴在无约束的 `CustomerId = token` 上。
    - `createInvoice` 接收 `cust` 后丢弃（`VDMJ 5000`），状态里的发票并不携带客户标识。
    - `token` 保持不展开即可，问题在于"发票携带该标识"这一关系没有表达。
    - 应在持有发票事实处记录这一关系并移动锚点。如果写作方认为契约层没有可观察者可承载它，则去掉锚点，并交 `ssot-requirement` 重判 `contract` 归属。
  - **归属**：`ssot-write-contract` / `billing.invoice`（改归属时交 `ssot-requirement`）

- **[verdict: blocker]** `minimal-admission / representation exposure`
  - **位置**：`contract/billing.invoice.vdmsl:5`，`struct InvoiceId; struct CustomerId; struct HttpStatus`
  - **事实与理由**：没有外部消费者读取或构造这些类型（`hint.struct-unread`）。两个身份类型应改为不带 `struct` 的 opaque 导出；`HttpStatus` 按上文整体删除。
  - **归属**：`ssot-write-contract` / `billing.invoice`

### `warning` 与 `info` 逐条判断

- `VDMJ 5000 cust not used @ :24` — 是问题 — 见 `REQ-2` 发现。
- `hint.unstated-relation @ :16` — 是问题 — `retryCount` 与其他字段无关系并导致 PO #7、#8；处置是删除该字段。`finalized subset dom amounts` 已写明，空状态下标记已 finalize 会被拒绝（`VDMJ 4079`）。
- `po.inconclusive` PO #11 @ `:32` — 不构成独立问题 — 有 16 个输入满足前提，未发现反例，但这不是证明。重复 finalize 是规格本身放行的，可满足性检查发现不了。
- `po.inconclusive` PO #13 @ `:41`、PO #14 @ `:38` — 不构成独立问题 — 前提并非无人满足；对应操作应整体删除。
- `hint.struct-unread` `InvoiceId` @ `:11` — 是问题 — 见导出发现。
- `hint.struct-unread` `CustomerId` @ `:13` — 是问题 — 同上。
- `hint.struct-unread` `HttpStatus` @ `:14` — 是问题 — 同上。
- `hint.sampled inv_HttpStatus` — 不构成退化 — `200` 和 `409` 为 `true`，`201` 为 `false`。类型本身的问题见状态码发现。
- `hint.sampled post_createInvoice` — 不构成问题 — 从空状态到写入该发票的实例为 `true`，前后态都为空的实例为 `false`。
- `hint.sampled post_bumpRetryCounter` — 不构成问题 — 计数 0→1 为 `true`，0→0 为 `false`。操作本身应删除。
- `spec.loose-incomplete createInvoice` — 不构成问题 — `amounts` 的后态由 `post` 唯一确定。我没有另外构造双结果见证。

### 准入核对

- `createInvoice` — 为 `REQ-1` 提供被 finalize 的发票及其金额，并承载 `REQ-2`（"Invoices carry an opaque customer identifier"）。
- `finalizeInvoice` — `REQ-1`："An invoice can only be finalized once"。
- `bumpRetryCounter`、`retryCount` — 摘不出原文，见发现。
- `amounts` — `REQ-1`："finalized invoices must never change amount"。
- `finalized`、`inv finalized subset dom amounts` — `REQ-1`："only be finalized once"。
- `InvoiceId` — 发票身份，支撑 `REQ-1`；`struct` 导出无出处。
- `CustomerId` — `REQ-2`："opaque customer identifier"；`struct` 导出无出处。
- `HttpStatus` 及其 `inv` — 摘不出原文，见发现。
- `pre invId not in set dom amounts` — `REQ-1` 金额不可变：阻止覆盖已有发票。
- `pre amount > 0` — 摘不出原文，见发现。
- `isAllowedToFinalize` — 摘不出原文，见发现。

我只用 `ssot eval` 做了只读实测，没有修改任何文件。`ssot check` 结果采用任务给出的输出，未重跑。