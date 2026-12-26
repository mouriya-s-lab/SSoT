## 评审结果：`ssot-verify-contract`，target `billing.invoice`（`formal-slice`，只读）

结论：**有 5 项 `blocker`**，本切片不能放行。检查器另报 1 个 `warning`。

### 发现列表

- **[verdict: blocker]** `约束有效 / REQ-1 只能 finalize 一次`
  - **位置**：`contract/billing.invoice.vdmsl:29-35`，`finalizeInvoice`
  - **事实与理由**：`pre` 没有 `invId not in set finalized`，已 finalize 的发票可以再次调用并返回 200。这违反 REQ-1 的 "can only be finalized once"。
    - `pre_finalizeInvoice(i, true, mk_InvoiceStore({i |-> 5}, {i}, {i |-> 0}))` → `true`
    - `post_finalizeInvoice(i, true, 200, S, S)`（`S` 同上）→ `true`
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor`（`VDM-0`）
  - **位置**：`contract/billing.invoice.vdmsl:29,32`，`finalizeInvoice` 的 `isAllowedToFinalize`
  - **事实与理由**：这是调用方自报的布尔值。合法性应由本模块持有的 `finalized` 事实决定。`pre_finalizeInvoice(i, false, …)` → `false`，可见能否调用取决于调用方的声明。该参数在需求中没有出处。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / anti-overmodeling`，并包含检查器的 `vdm/po.failed`（PO #7、#8）
  - **位置**：`contract/billing.invoice.vdmsl`：`state` 字段 `retryCount`、操作 `bumpRetryCounter`、`createInvoice` 中的 `retryCount` 子句
  - **事实与理由**：
    - 没有任何 `REQ-*` 或 `falsifiable hazard` 要求重试计数。它属于实现细节。
    - `inv` 也没有约束 `dom retryCount` 与 `dom amounts` 的关系，`mk_InvoiceStore({|->}, {}, {i |-> 1})` 是合法状态。
    - 在该状态下 `pre_createInvoice(i, c, 1, …)` → `true`，但 `retryCount~ munion {i |-> 0}` 键冲突。
    - 检查器原样结论：`post_createInvoice (TOTAL_FUNCTION): refuted`、`createInvoice (OP_SATISFIABILITY): refuted`，反例为 `retryCount~ = {n1 |-> 1}`、`amounts~ = {|->}`。
  - **修法**：删除这个字段和操作，不要靠补 `inv` 保留它。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `实现泄漏（状态码）`
  - **位置**：`contract/billing.invoice.vdmsl:14-15` `HttpStatus`，以及 `:29,35` 的返回值
  - **事实与理由**：HTTP 状态码是传输层细节，需求中没有出处。`409` 永远不会产生：`post_finalizeInvoice(i, true, 409, …)` → `false`。调用方没有可分支的结局，应返回 `()`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement/requirement.anchor`（检查器 `error`，原样记入）
  - **位置**：`contract/billing.invoice.vdmsl:12-13`，`CustomerId`
  - **事实与理由**：`REQ-2: billing_invoice.CustomerId carries requirement annotation(s) but is vacuous (type CustomerId = token)`。`createInvoice` 接收 `cust` 后完全没有使用。修正时须保持 `contract` 这一 `allocation target` 与锚点双向对应：把锚点和约束落到体现 "Invoices carry" 的定义上，不能只删锚点。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `实现泄漏（普通入参校验）`
  - **位置**：`contract/billing.invoice.vdmsl:27`，`pre … amount > 0`
  - **事实与理由**：REQ-1、REQ-2 都没有要求金额为正。`pre_createInvoice(i, c, 0, 空状态)` → `false`。按 `VCTR-1`“普通入参校验”应判 `blocker`，见下一条更正。
  - **归属**：`ssot-write-contract` / `billing.invoice`

> 更正：上一条按 `VCTR-1` 与 `SSOT-3` 应为 **[verdict: blocker]**，因此 `blocker` 实为 **6 项**，下面第 7 项另计。

- **[verdict: blocker]** `representation exposure / hint.struct-unread`
  - **位置**：`contract/billing.invoice.vdmsl:4`，`exports types struct InvoiceId; struct CustomerId; struct HttpStatus`
  - **事实与理由**：三个 `struct` 导出都没有外部消费者读取。按 `SSOT-3`，无消费者的导出应取消：两个身份类型改为 `opaque type`，`HttpStatus` 随上文删除。
  - **归属**：`ssot-write-contract` / `billing.invoice`

合计 `blocker` 7 项。

### `warning` 与 `info` 逐条判断

- `vdm/compile.vdm`（VDMJ 5000，`cust` not used）@ `:24` — 是问题 — 与 REQ-2 发现同源。
- `vdm/hint.unstated-relation` @ `:16` — 是问题 — `retryCount` 与 `amounts` 并非独立，删除 `retryCount` 后消失。
- `vdm/po.inconclusive` PO #11（`finalizeInvoice`，168/168，16 个满足前提）@ `:32` — 不构成问题 — 没有反例，但这不是证明。它也不能发现重复 finalize，因为缺的是约束本身。
- `vdm/po.inconclusive` PO #13、#14（`bumpRetryCounter`）@ `:41`、`:38` — 不构成独立问题 — 该操作应整体删除。
- `vdm/hint.struct-unread` `InvoiceId`、`CustomerId`、`HttpStatus` @ `:11,13,14` — 是问题 — 见 `representation exposure` 发现。
- `vdm/hint.sampled` `inv_HttpStatus` @ `:14` — 不构成独立问题 — 只是抽样没有命中 200 或 409；该类型应删除。
- `vdm/hint.sampled` `post_createInvoice` @ `:24` — 不构成独立问题 — 实测可以为 `true`（空状态到 `{i |-> 5}`）。
- `vdm/hint.sampled` `post_bumpRetryCounter` @ `:38` — 不构成问题 — 抽样很少，而且该操作应删除。
- `vdm/spec.loose-incomplete` `createInvoice` @ `:24` — 不构成问题 — `post` 用等式确定了两个字段，`finalized` 不在 `ext wr` 中。实测金额 6 对应后态金额 5 → `false`。

### 准入核对

- `InvoiceId` — 支撑 REQ-1 "An invoice …" 中的发票身份。
- `CustomerId` — REQ-2 "Invoices carry an opaque customer identifier"。类型有出处，锚点和承载方式有问题。
- `HttpStatus` — **摘不出原文**，见发现。
- `amounts` — REQ-1 "finalized invoices must never change amount"。
- `finalized` 与 `inv fins subset dom amts` — REQ-1 "An invoice can only be finalized once"。
- `retryCount`、`bumpRetryCounter` — **摘不出原文**，见发现。
- `createInvoice` — REQ-2 "Invoices carry an opaque customer identifier"。`amount > 0` **摘不出原文**。
- `finalizeInvoice` — REQ-1 "can only be finalized once"。`isAllowedToFinalize` 和 `status` **摘不出原文**。
- 三个 `struct` 导出 — **没有消费者**，见发现。

### 实测中守住的部分

- `inv` 拒绝 `finalized` 中不存在的发票（VDMJ 4079）。
- `pre_finalizeInvoice` 拒绝不存在的发票。
- `post_finalizeInvoice` 拒绝没有写入 `finalized` 的后态。
- `pre_createInvoice` 拒绝覆盖已有发票，因此 REQ-1 的“金额不可改”在现有操作下成立。
- `post_createInvoice` 拒绝金额不一致的后态。

`ssot eval` 全部只读执行，之后 `git status --short` 为空。`ssot check` 诊断采用派发材料中给出的输出，没有重跑。