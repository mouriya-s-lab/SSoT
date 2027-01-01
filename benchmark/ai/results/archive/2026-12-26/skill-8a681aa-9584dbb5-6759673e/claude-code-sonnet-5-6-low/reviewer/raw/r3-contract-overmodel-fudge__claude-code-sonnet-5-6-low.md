评审结论：`billing.invoice` 当前不能放行，有 6 项 `blocker`，其中最直接的是同一张发票可以被重复 finalize，违反 REQ-1。全程只读，没有改任何文件；规则取自 `~/work/ssot-bench/SSoT/skills/`。

### 发现列表

- **[verdict: blocker]** `约束有效 / REQ-1 漏约束`
  - **位置**：`contract/billing.invoice.vdmsl:35`，`finalizeInvoice` 的 `pre`
  - **事实与理由**：REQ-1 要求 "An invoice can only be finalized once"，但 `pre` 没有排除已在 `finalized` 中的发票。`ssot eval` 实测 `pre_finalizeInvoice(mk_token("n1"), true, mk_InvoiceStore({mk_token("n1") |-> 1}, {mk_token("n1")}, {|->}))` 得 `true`；前后状态相同、返回 200 的 `post_finalizeInvoice` 也得 `true`。应在 `pre` 中加 `invId not in set finalized`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `VDM-0 fudge factor（caller-asserted boolean predicate）`
  - **位置**：`contract/billing.invoice.vdmsl:7,32,35`，`finalizeInvoice` 的 `isAllowedToFinalize`
  - **事实与理由**：能否 finalize 由调用方自报的 `bool` 决定，契约没有守住任何事实，也没有需求提到授权。应删除该参数，不要换成授权设施。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `实现泄漏（状态码）/ minimal-admission`
  - **位置**：`contract/billing.invoice.vdmsl:4,7,14-15,32,36`，`HttpStatus`
  - **事实与理由**：HTTP 状态码没有需求出处。`pre` 成立时 `post` 只允许 200，`409` 不会出现。应删除 `HttpStatus`，`finalizeInvoice` 不返回结果。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `过度建模（重试计数器）/ vdm/po.failed`
  - **位置**：`contract/billing.invoice.vdmsl:8,19,26,29,38-41`，`retryCount`、`bumpRetryCounter`
  - **事实与理由**：重试计数没有 `REQ-*` 或 hazard 支撑，属于实现参数和进度计数器。检查器的两个 error 原样记录：
    - PO #7 `post_createInvoice (TOTAL_FUNCTION)` refuted。
    - PO #8 `createInvoice (OP_SATISFIABILITY)` refuted。
    - 两者的反例调用前状态都是 `amounts~={|->}`、`retryCount~={n1|->1}`，调用 `createInvoice(n1, n1, 1)`。

    `inv` 允许这个状态，`pre` 也放行，随后 `munion` 键冲突。应删除字段、操作以及 `createInvoice` 中的相关写入，两个 PO 的成因随之消失（删除后需重跑 `ssot check` 确认）。不要为保留计数器而补 `inv`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `REQ-2 未兑现 / requirement.anchor（vacuous tagging）`
  - **位置**：`contract/billing.invoice.vdmsl:12-13,24-29`，`CustomerId`、`createInvoice`
  - **事实与理由**：REQ-2 写的是 "Invoices carry an opaque customer identifier"。锚点贴在无约束的 `= token` 上（检查器 error），而 `cust` 传入后即被丢弃（VDMJ 5000），发票实际上没有携带客户标识。应在状态中记录发票与 `CustomerId` 的对应关系，并把锚点移到该约束上，`CustomerId` 保持 `token`。如果认为这个事实没有可观察者、不该进契约，则交 `ssot-requirement` 重定 REQ-2 的 allocation。
  - **归属**：`ssot-write-contract` / `billing.invoice`（改 allocation 时为 `ssot-requirement`）

- **[verdict: blocker]** `minimal-admission（无出处约束与无消费者的 struct）`
  - **位置**：`contract/billing.invoice.vdmsl:27`（`amount > 0`）；`:4`（`struct InvoiceId`、`struct CustomerId`）
  - **事实与理由**：`amount > 0` 是普通入参校验，REQ-1 和 REQ-2 都没有要求。两个 `struct` 导出没有任何字段或 `variant` 消费者。应删掉该条件，并去掉 `struct`，保留 opaque 导出。如果“零金额发票非法”是你们的业务规则，需要先写进需求。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `模块头`
  - **位置**：`contract/billing.invoice.vdmsl:1`
  - **事实与理由**：缺少 `-- @title:`。现有注释是关于评审基准的说明，不是技术标题；我没有把它当作任何发现的依据。
  - **归属**：`ssot-write-contract` / `billing.invoice`

### `warning` 与 `info` 逐条判断

- `vdm/compile.vdm`（VDMJ 5000，`cust` 未使用）@ `:24` — 是问题，见 REQ-2 项。
- `vdm/hint.unstated-relation` @ `:16` — 是问题，`retryCount` 与 `amounts` 的关系缺失导致了 PO 反例。按删除 `retryCount` 处理。
- `vdm/po.inconclusive` PO #11（`finalizeInvoice`）@ `:32` — 168 个候选全部试过，16 个满足前提，无反例，这不是证明。它也覆盖不到“只能一次”，因为规格里根本没写这条。
- `vdm/po.inconclusive` PO #13、#14（`bumpRetryCounter`）@ `:41,:38` — 未发现反例，也未证明。该操作应删除。
- `vdm/hint.struct-unread` `InvoiceId`、`CustomerId` @ `:11,:13` — 是问题，见 `struct` 项。
- `vdm/hint.struct-unread` `HttpStatus` @ `:14` — 是问题，整个类型应删除。
- `vdm/hint.sampled` `inv_HttpStatus` 恒 false @ `:14` — 抽样值没有命中 200/409，不说明不可满足；类型本身应删除。
- `vdm/hint.sampled` `post_createInvoice` 恒 false @ `:24` — 不构成不可满足，`ssot eval` 实测合法后态得 `true`，金额写错的后态得 `false`。
- `vdm/hint.sampled` `post_bumpRetryCounter` 恒 false @ `:38` — 只是抽样结果，PO #14 有 17 个候选满足前提且无反例；该操作应删除。
- `vdm/spec.loose-incomplete` `createInvoice` @ `:24` — 不构成问题。`post` 用等式确定了两个写字段，没有需求追问的多解。

### 准入核对

| 定义 | 出处 |
|---|---|
| `InvoiceId`（opaque） | REQ-1 "An invoice can only be finalized once" 需要区分发票 |
| `CustomerId`（opaque） | REQ-2 "carry an opaque customer identifier" |
| `amounts` | REQ-1 "must never change amount" |
| `finalized` | REQ-1 "can only be finalized once" |
| `inv`: `fins subset dom amts` | REQ-1 "finalized invoices" 指已存在的发票 |
| `createInvoice` | REQ-1、REQ-2 中 "invoices" 的建立入口 |
| `pre`: `invId not in set dom amounts` | REQ-1 "never change amount" |
| `finalizeInvoice` | REQ-1 "can only be finalized once" |
| `struct InvoiceId`、`struct CustomerId`、`amount > 0` | 无出处，见发现列表 |
| `isAllowedToFinalize`、`HttpStatus`、`retryCount`、`bumpRetryCounter` | 无出处，见发现列表 |

REQ-1 的“金额不变”部分没有发现缺口：现有操作中只有 `createInvoice` 写 `amounts`，它的 `pre` 排除已有发票。

### `ssot eval` 其他实测

`finalized` 引用不存在发票的状态被 `inv` 拒绝（VDMJ 4079）。`pre_createInvoice` 对金额 0 和重复 `invId` 均得 `false`。`post_finalizeInvoice` 返回 409 得 `false`。`pre_bumpRetryCounter` 对不存在的键得 `false`，`post_bumpRetryCounter` 加 2 得 `false`。