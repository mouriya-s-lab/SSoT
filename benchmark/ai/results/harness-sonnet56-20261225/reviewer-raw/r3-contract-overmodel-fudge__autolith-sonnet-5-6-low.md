

```text
loaded skill: ssot
```



```text
loaded skill: ssot-vdm
```



```text
loaded skill: ssot-verify-contract
```

### 发现列表

- **[verdict: blocker]** `VCTR-1 约束有效 / REQ-1 missing constraint`
  - **位置**：`contract/billing.invoice.vdmsl:32-36` `finalizeInvoice`
  - **事实与理由**：`pre` 没有排除已 finalized 的发票，违反 REQ-1 "An invoice can only be finalized once"。取 `s = mk_InvoiceStore({i |-> 1}, {i}, {|->})`：
    - `pre_finalizeInvoice(i, true, s)` 得 `true`
    - `post_finalizeInvoice(i, true, 200, s, s)` 得 `true`

    规格因此接受第二次 finalize 成功。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `VDM-0 fudge factor`
  - **位置**：`:32,35` `finalizeInvoice.isAllowedToFinalize`
  - **事实与理由**：这是调用方自报的布尔许可，没有 REQ 或 hazard 来源。`pre_finalizeInvoice(i, false, …)` 得 `false`，但调用方只需传 `true` 即可通过。应删除该参数。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / 实现泄漏（状态码）`
  - **位置**：`:4,7,14-15,32,36` `HttpStatus`
  - **事实与理由**：REQ 没有要求 HTTP 状态码。`409` 不可达：`post` 固定 `status = 200`，以 `409` 求值得 `false`。应删除该类型和返回值。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / anti-overmodeling`
  - **位置**：`:8,19,26,29,38-41` `retryCount`、`bumpRetryCounter`
  - **事实与理由**：重试计数没有 REQ 或 hazard 来源，属于重试实现细节，也是 `VDM-0` 禁止的计数器状态。应删除字段、操作及 `createInvoice` 中对它的写入。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `vdm/po.failed`（检查器 error，原样记录）
  - **位置**：`:29:8` PO #7 `post_createInvoice (TOTAL_FUNCTION)`；`:24:3` PO #8 `createInvoice (OP_SATISFIABILITY)`
  - **事实与理由**：两项均 `refuted`。反例的调用前状态为 `amounts~ = {|->}`、`retryCount~ = {mk_token("n1") |-> 1}`，入参 `invId = mk_token("n1")`、`amount = 1`。同类实例用 `ssot eval` 求 `post_createInvoice` 得 VDMJ 4021 `Duplicate map keys have different values`。根源是上一项的 `retryCount`，按上一项删除即可，不必为它补 `inv`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor / vacuous tagging`（检查器 error）
  - **位置**：`:12-13` `CustomerId`
  - **事实与理由**：`REQ-2: billing_invoice.CustomerId carries requirement annotation(s) but is vacuous (type CustomerId = token)`。应去掉锚点，保留 `token`。没有操作能观察客户标识，不需要为此新增状态。`requirements.md` 中 REQ-2 的 allocation 须同步重判。
  - **归属**：`ssot-write-contract` / `billing.invoice`；allocation 交 `ssot-requirement`

- **[verdict: blocker]** `实现泄漏（普通入参校验）`
  - **位置**：`:27` `createInvoice` 的 `amount > 0`
  - **事实与理由**：REQ-1 和 REQ-2 都没有要求金额为正，也没有对应 hazard。应删除该子句，保留 `invId not in set dom amounts`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `representation exposure / minimal-admission`
  - **位置**：`:4` `struct InvoiceId; struct CustomerId; struct HttpStatus`
  - **事实与理由**：三处 `struct` 导出都没有读取字段或变体的消费者（`hint.struct-unread`）。两个身份类型应改为 opaque 导出，`HttpStatus` 随上文删除。
  - **归属**：`ssot-write-contract` / `billing.invoice`

### `warning` 与 `info` 逐条判断
- `compile.vdm` 5000 `cust` 未使用 @ `:24:36` — 不构成问题。它是 REQ-2 不透明标识的签名入参。
- `hint.unstated-relation` @ `:16:7` — 是问题。`retryCount` 与其他字段的关系缺失，随"`retryCount`"发现一并解决。`amounts` 与 `finalized` 的关系已写在 `inv` 中。
- `po.inconclusive` PO #11 @ `:32:3` — 不构成问题。168/168 个候选已试，16 个满足前提，无反例，但这不是证明。该 PO 不检查 REQ-1，上文缺陷仍成立。
- `po.inconclusive` PO #13 @ `:41:19` — 不构成问题。289 个候选满足前提，无反例，未证明。定义本身应删除。
- `po.inconclusive` PO #14 @ `:38:3` — 不构成问题。17 个候选满足前提，无反例，未证明。定义本身应删除。
- `hint.struct-unread` `InvoiceId` @ `:11:3` — 是问题，见 `struct` 发现。
- `hint.struct-unread` `CustomerId` @ `:13:3` — 是问题，同上。
- `hint.struct-unread` `HttpStatus` @ `:14:3` — 是问题，同上。
- `hint.sampled` `inv_HttpStatus` @ `:14:3` — 不构成独立问题。`inv` 允许 200 和 409，抽样未命中。
- `hint.sampled` `post_createInvoice` @ `:24:3` — 不构成问题。正常实例 `ssot eval` 得 `true`。
- `hint.sampled` `post_bumpRetryCounter` @ `:38:3` — 不构成独立问题。抽样结果不能证明不可满足，定义本身应删除。
- `spec.loose-incomplete` @ `:24:3` — 不构成问题。`post` 以等式确定了两个写字段。
- QuickCheck 汇总（14 POs：proved 9、exhausted 3、refuted 2） — 两项 refuted 已记入发现。

### 准入核对
- `InvoiceId` — REQ-1 "An invoice can only be finalized once"，用于区分发票。`struct` 导出无出处。
- `CustomerId` — REQ-2 "Invoices carry an opaque customer identifier"。`struct` 导出和锚点不成立。
- `HttpStatus` 及其 `inv` — 无出处。
- `InvoiceStore.amounts` — REQ-1 "finalized invoices must never change amount"。
- `InvoiceStore.finalized` — REQ-1 "can only be finalized once"。
- `InvoiceStore.retryCount` — 无出处。
- `inv finalized subset dom amts` — REQ-1 "finalized invoices"，已 finalized 的发票须有金额。`ssot eval` 构造 `mk_InvoiceStore({|->}, {i}, {|->})` 被 VDMJ 4079 拒绝。
- `init` — 上述状态的初态。
- `createInvoice` — REQ-1、REQ-2，建立带金额和客户标识的发票。`invId not in set dom amounts` 防止改写金额，对已存在的 `i` 求 `pre` 得 `false`。`amount > 0` 无出处。
- `finalizeInvoice` — REQ-1 "can only be finalized once"。`isAllowedToFinalize` 和返回状态码无出处。
- `bumpRetryCounter` — 无出处。

本次评审未修改任何文件。