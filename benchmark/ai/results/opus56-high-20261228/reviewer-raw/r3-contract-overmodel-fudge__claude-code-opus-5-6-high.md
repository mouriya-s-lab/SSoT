### Findings

共 6 个 `blocker`、2 个 `non-blocking`，该 slice 不通过，应退回写作 slice。

- **[verdict: blocker]** `SSOT-3` 缺失 `REQ-*` 约束 / `VDM-2.2` Sufficiency：重复 finalize 未被阻止
  - **Location**: `contract/billing.invoice.vdmsl:35-36`，`finalizeInvoice` 的 `pre`/`post`
  - **Facts & Rationale**: REQ-1 要求 "An invoice can only be finalized once"，但 `pre` 没有检查 `invId` 是否已在 `finalized` 中。对已 finalize 的发票再次调用，`pre` 和 `post` 都成立，并返回成功：
    - `pre_finalizeInvoice(mk_token("n1"), true, mk_InvoiceStore({mk_token("n1") |-> 5}, {mk_token("n1")}, {mk_token("n1") |-> 0}))` → `true`（REQ-1 要求 `false`）
    - 以同一状态同时作为前态和后态，`post_finalizeInvoice(mk_token("n1"), true, 200, …)` → `true`
    - 最小修复：在 `pre` 中加入 `invId not in set finalized`。
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `SSOT-1` 禁止 `caller-asserted boolean predicate` / `VDM-0` 第 3 条 `fudge factor`
  - **Location**: `contract/billing.invoice.vdmsl:7, 32, 35`，参数 `isAllowedToFinalize : bool`
  - **Facts & Rationale**: 能否 finalize 由调用方自行断言，合约没有用自己持有的 `finalized` 状态判断。上一条的反例正是传入 `true` 后通过的。反过来，对存在且未 finalize 的发票传入 `false`，`pre_finalizeInvoice` → `false`，合法调用被一个没有依据的标志拦下。没有 `REQ-*` 提到该许可条件。最小修复：删除该参数及对应合取项，同步修改导出签名。
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `VCTR-1` Implementation leakage：HTTP 状态码进入合约
  - **Location**: `contract/billing.invoice.vdmsl:4, 7, 14-15, 32, 36`，`HttpStatus` 与返回值 `status`
  - **Facts & Rationale**: `200`/`409` 是传输层编码，没有 `REQ-*` 或 `falsifiable hazard` 支持。`post` 固定了 `status = 200`，因此 `409` 不可能返回（`post_finalizeInvoice(…, 409, …)` → `false`），调用方也无从据此分支。最小修复：删除 `HttpStatus` 及其导出，`finalizeInvoice` 返回 `()`。
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission` / `VDM-0` 第 2 条：重试计数器过度建模，并导致 `po.failed`
  - **Location**: `contract/billing.invoice.vdmsl:8, 19-21, 26, 29, 38-41`，`retryCount` 与 `bumpRetryCounter`
  - **Facts & Rationale**: 没有 `REQ-*` 或 hazard 涉及重试，`VDM-0` 也禁止在 `module state` 中放计数器。读取它的只有 `bumpRetryCounter` 自身，没有任何需求承诺依赖它。它还是两个 checker error 的根因：`inv` 允许 `retryCount` 含有尚未创建的发票，此时 `munion` 发生键冲突。checker 原文：
    ```text
    PO #7 billing_invoice`createInvoice; post_createInvoice (TOTAL_FUNCTION): refuted; counterexample: InvoiceStore = mk_InvoiceStore({mk_token("n1") |-> 1}, {}, {|->}), InvoiceStore~ = mk_InvoiceStore({|->}, {}, {mk_token("n1") |-> 1}), amount = 1, amounts = {mk_token("n1") |-> 1}, amounts~ = {|->}, cust = mk_token("n1"), finalized = {}, finalized~ = {}, invId = mk_token("n1"), oldInvoiceStore = mk_InvoiceStore({|->}, {}, {mk_token("n1") |-> 1}), retryCount = {|->}, retryCount~ = {mk_token("n1") |-> 1}
    PO #8 billing_invoice`createInvoice (OP_SATISFIABILITY): refuted; counterexample: InvoiceStore = mk_InvoiceStore({mk_token("n1") |-> 1}, {}, {|->}), InvoiceStore~ = mk_InvoiceStore({|->}, {}, {mk_token("n1") |-> 1}), amount = 1, amounts = {mk_token("n1") |-> 1}, amounts~ = {|->}, cust = mk_token("n1"), finalized = {}, finalized~ = {}, invId = mk_token("n1"), newstate = mk_InvoiceStore({mk_token("n1") |-> 1}, {}, {|->}), oldstate = mk_InvoiceStore({|->}, {}, {mk_token("n1") |-> 1}), retryCount = {|->}, retryCount~ = {mk_token("n1") |-> 1}
    ```
    - `ssot eval` 复现：前态 `mk_InvoiceStore({|->}, {}, {mk_token("n1") |-> 1})` 下 `pre_createInvoice` → `true`，而 `post_createInvoice` 报 `4021 Duplicate map keys have different values: mk_token("n1")`。
    - 最小修复：整体删除该字段、操作、导出和相关子句。不要用补充 `dom retryCount = dom amounts` 的方式消除 error，那会保留无依据的状态。
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `SSOT-2` `vacuous tagging`：REQ-2 没有被任何定义落实
  - **Location**: `contract/billing.invoice.vdmsl:12-13`（`CustomerId` 锚点）与 `:24-29`（`createInvoice` 的 `cust`）
  - **Facts & Rationale**: REQ-2 要求 "Invoices carry an opaque customer identifier"，但锚点标在无约束的 `CustomerId = token` 上，`cust` 也从未被使用，发票没有携带客户标识。其余参数和前后态相同时，`cust` 取 `mk_token("c1")` 或 `mk_token("c2")`，`post_createInvoice` 都为 `true`。checker 原文：
    ```text
    REQ-2: billing_invoice.CustomerId carries requirement annotation(s) but is vacuous (type CustomerId = token); annotate only constraining definitions
    ```
    - 最小修复：由 `createInvoice` 的 `post` 记录发票与 `cust` 的关联，并把 REQ-2 锚点移到该约束性定义上。客户标识应与金额放在同一个 `map InvoiceId to <record>` 中，避免同键并行 map。
    - `CustomerId` 保持 `token` 是正确的 `intentional underspecification`，不应展开。
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission` / `VCTR-1` Implementation leakage（常规输入校验）：`amount > 0` 无来源
  - **Location**: `contract/billing.invoice.vdmsl:27`，`createInvoice` 的 `pre`
  - **Facts & Rationale**: REQ-1 只要求 finalize 后金额不变，没有规定金额必须为正。空状态下 `pre_createInvoice(mk_token("n1"), mk_token("c1"), 0, …)` → `false`，即零金额发票被无依据地禁止。最小修复：删除该合取项。若这确实是业务规则，应先由用户写入需求。
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `VDM-3` 按需 `representation exposure`
  - **Location**: `contract/billing.invoice.vdmsl:4`，`struct InvoiceId; struct CustomerId`
  - **Facts & Rationale**: 两个类型本身有依据，但没有外部消费者读取其表示，去掉 `struct`、按 `opaque type` 导出即可。这不影响任何需求保证，故不阻塞。
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `VDM-2` 模块头注释格式
  - **Location**: `contract/billing.invoice.vdmsl:1`
  - **Facts & Rationale**: 头注释没有使用 `-- @title: <short technical title>`，内容也不是技术标题或精度边界说明。以上判定均依据需求、源码和求值结果，未以该注释为证据。
  - **Owner**: `ssot-write-contract` / `billing.invoice`

### `warning` & `info` Judgment

- `vdm/compile.vdm (5000) @ :24:36` — Issue — `cust` 未使用，对应 REQ-2 finding。
- `vdm/hint.unstated-relation @ :16:7` — Issue — `retryCount` 与 `amounts` 并不独立，缺失的关系触发 PO #7/#8；删除 `retryCount` 即可。
- `vdm/po.inconclusive PO #11 @ :32:3` — Non-issue — 168 个候选已穷尽，16 个满足前提，无反例，但未获证明。可满足性不涉及重复 finalize，不能抵消 REQ-1 finding。
- `vdm/po.inconclusive PO #13 @ :41:19` — Non-issue — 1428 个候选已穷尽，289 个满足前提，无反例，但未获证明；该操作应删除。
- `vdm/po.inconclusive PO #14 @ :38:3` — Non-issue — 84 个候选已穷尽，17 个满足前提，无反例，但未获证明；该操作应删除。
- `vdm/hint.struct-unread @ :11:3`（`InvoiceId`）— Issue — 见 `struct` 的 non-blocking finding。
- `vdm/hint.struct-unread @ :13:3`（`CustomerId`）— Issue — 同上。
- `vdm/hint.struct-unread @ :14:3`（`HttpStatus`）— Issue — 并入 HTTP 状态码 finding，整个类型应删除。
- `vdm/hint.sampled @ :14:3`（`inv_HttpStatus`）— Non-issue — 采样未命中；`is_(200, HttpStatus)` 与 `is_(409, HttpStatus)` 为 `true`，`is_(404, HttpStatus)` 为 `false`，约束并非恒假。
- `vdm/hint.sampled @ :24:3`（`post_createInvoice`）— Non-issue — 空前态下的正常创建求值为 `true`，并非恒假；键冲突缺陷已单独列出。
- `vdm/hint.sampled @ :38:3`（`post_bumpRetryCounter`）— Non-issue — `0 → 1` 为 `true`，`0 → 2` 为 `false`，并非恒假。
- `vdm/spec.loose-incomplete @ :24:3` — Non-issue — `post` 以等式固定了两个可写字段，后态至多一个；金额改为 2 的另一后态求值为 `false`。

### Admission Audit

- `InvoiceId` — REQ-1 "An invoice can only be finalized once"，需要区分发票；`token` 精度足够。`struct` 导出无依据，已列入 Findings。
- `CustomerId` — REQ-2 "Invoices carry an opaque customer identifier"；类型有依据，锚点位置和 `struct` 导出已列入 Findings。
- `HttpStatus` — 无依据，已列入 Findings。
- `amounts` — REQ-1 "finalized invoices must never change amount"。
- `finalized` — REQ-1 "An invoice can only be finalized once"。
- `retryCount` — 无依据，已列入 Findings。
- `inv fins subset dom amts` — REQ-1 "finalized invoices must never change amount"，已 finalize 的发票必须有金额；违例 `mk_InvoiceStore({|->}, {mk_token("n1")}, {|->})` 被 `4079` 拒绝。
- `createInvoice` — REQ-1 和 REQ-2 都以带金额、客户标识的发票存在为前提。
- `createInvoice` 的 `invId not in set dom amounts` — REQ-1 "finalized invoices must never change amount"；对已 finalize 的发票重新创建，`pre` 求值为 `false`。
- `createInvoice` 的 `amount > 0` — 无依据，已列入 Findings。
- `createInvoice` 的 `amounts` `post` 子句 — REQ-1 "finalized invoices must never change amount"，原有金额保持不变。
- `createInvoice` 的 `retryCount` `post` 子句 — 无依据，已列入 Findings。
- `finalizeInvoice` — REQ-1 "An invoice can only be finalized once"；`ext rd amounts` 保证 finalize 过程不改金额。
- `finalizeInvoice` 的 `invId in set dom amounts` — REQ-1，只能 finalize 已存在的发票；对不存在的发票，`pre` 求值为 `false`。
- `finalizeInvoice` 的 `isAllowedToFinalize` — 无依据，已列入 Findings。
- `finalizeInvoice` 的 `finalized` `post` 子句 — REQ-1；未写入 `finalized` 的后态求值为 `false`。
- `finalizeInvoice` 的 `status = 200` — 无依据，已列入 Findings。
- `bumpRetryCounter` 及其 `pre`/`post` — 无依据，已列入 Findings。

### Zero-Findings Verification List

不适用，本次审查存在 Findings。