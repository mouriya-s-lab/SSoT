### 发现列表

- **[verdict: blocker]** `违反实例 / REQ-1 漏约束：可重复 finalize`
  - **位置**：`contract/billing.invoice.vdmsl:32-36 finalizeInvoice`
  - **事实与理由**：REQ-1 要求 "An invoice can only be finalized once"，但 `pre` 没有排除已在 `finalized` 中的 `invId`。`finalized~ union {invId}` 对已有元素不起变化，所以第二次 finalize 仍被接受并返回 200。令 `FIN = mk_InvoiceStore({mk_token("i1") |-> 5}, {mk_token("i1")}, {mk_token("i1") |-> 0})`：
    - `pre_finalizeInvoice(mk_token("i1"), true, FIN)` → `true`，应为 `false`
    - `post_finalizeInvoice(mk_token("i1"), true, 200, FIN, FIN)` → `true`
    - 修法：`pre` 加 `invId not in set finalized`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor（VDM-0 第 3 条）：caller-asserted boolean predicate`
  - **位置**：`contract/billing.invoice.vdmsl:7, 32, 35 finalizeInvoice.isAllowedToFinalize`
  - **事实与理由**：能否 finalize 由调用方自报的 `bool` 决定，契约没有据自身 `state` 判断。同一未 finalize 的状态下，传 `true` 时 `pre` 为 `true`，传 `false` 时为 `false`。对已 finalize 的发票传 `true` 也放行（见上一条），所以它挡不住 REQ-1 的违反情形。需求中也没有另外的许可条件。
    - 修法：删除该参数及其 `pre` 子句，改用本模块的 `amounts` 与 `finalized` 判断，不另造许可规则。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / 实现泄漏：重试计数器`
  - **位置**：`contract/billing.invoice.vdmsl:8, 19, 26, 29, 38-41`（`retryCount`、`bumpRetryCounter`、`createInvoice` 的相关 `ext`/`post`）
  - **事实与理由**：REQ-1、REQ-2 和 `structure/model.c4` 的元素描述都没有提到重试，也没有既定 `falsifiable hazard`，因此未过准入。它属于 `VDM-0` 第 2 条禁止放进 `module state` 的计数器，也是 `VCTR-1` 所列的重试实现细节。除维护它自身的操作外，没有任何承诺读取它。
    - 修法：删除该字段、该操作及 `createInvoice` 中的相关子句，不要为它补 `inv`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `po.failed：createInvoice 的 post 可无定义、操作不可满足`
  - **位置**：`contract/billing.invoice.vdmsl:24-29 createInvoice`（PO #7 `TOTAL_FUNCTION`，PO #8 `OP_SATISFIABILITY`）
  - **事实与理由**：`inv` 允许 `retryCount` 含有 `amounts` 中不存在的键，而 `pre` 只检查 `amounts`，此时 `munion` 发生键冲突。令 `S = mk_InvoiceStore({|->}, {}, {mk_token("i1") |-> 1})`：
    - `pre_createInvoice(mk_token("i1"), mk_token("c1"), 1, S)` → `true`
    - `post_createInvoice(mk_token("i1"), mk_token("c1"), 1, S, mk_InvoiceStore({mk_token("i1") |-> 1}, {}, {|->}))` → VDMJ 4021 `Duplicate map keys have different values`
    - 根因是上一条的 `retryCount`，删除后冲突随之消失。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `实现泄漏：HTTP 状态码`
  - **位置**：`contract/billing.invoice.vdmsl:4, 7, 14-15, 32, 36`（`HttpStatus` 与 `finalizeInvoice` 的 `status`）
  - **事实与理由**：200/409 是传输层编码，没有需求来源，`VCTR-1` 明列状态码为泄漏。`post` 固定 `status = 200`，`post_finalizeInvoice(..., 409, ...)` 求值为 `false`，所以 409 是永不返回的结局，返回值不携带信息。
    - 修法：删除 `HttpStatus`，操作返回 `()`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor / vacuous tagging：REQ-2 未兑现`
  - **位置**：`contract/billing.invoice.vdmsl:12-13 CustomerId`；`:24 createInvoice.cust`
  - **事实与理由**：REQ-2 要求 "Invoices carry an opaque customer identifier"，并归属 `contract`。锚点却贴在无约束的 `CustomerId = token` 上，检查器已报 error。`cust` 传入后既不写入 `state`，也不出现在 `post`，发票实际没有携带客户标识。对同一前后状态，`cust` 取 `mk_token("c1")` 或 `mk_token("c2")`，`post_createInvoice` 都为 `true`。
    - 修法：保留 `CustomerId = token`，不要展开。在每张发票的事实中记录客户标识（例如与金额合为一个 `map InvoiceId to <record>`），由 `createInvoice` 的 `post` 约束，再把 REQ-2 锚点移到该约束性定义上。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / 普通入参校验：amount > 0`
  - **位置**：`contract/billing.invoice.vdmsl:27 pre_createInvoice`
  - **事实与理由**：没有需求或既定 hazard 禁止零金额发票，这是 `VCTR-1` 所列的普通入参校验。`pre_createInvoice(mk_token("i1"), mk_token("c1"), 0, mk_InvoiceStore({|->}, {}, {|->}))` → `false`，无来源地排除了该调用。
    - 修法：删除该子句。若确为业务规则，须先由用户补入需求。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `操作与状态最小：无消费者的 struct 导出`
  - **位置**：`contract/billing.invoice.vdmsl:4`（`struct InvoiceId`、`struct CustomerId`）
  - **事实与理由**：没有外部模块读取或构造这两个类型的内部，`struct` 没有消费者。REQ-2 还明确要求客户标识 "opaque"。
    - 修法：改为不带 `struct` 的 `InvoiceId; CustomerId`。`struct HttpStatus` 随状态码一并删除。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `模块头注释`
  - **位置**：`contract/billing.invoice.vdmsl:1`
  - **事实与理由**：缺少 `-- @title: <short technical title>`。现有注释 "with deliberate defects for reviewer benchmark" 不描述契约，建议换成标题与精度边界。
  - **归属**：`ssot-write-contract` / `billing.invoice`

### `warning` 与 `info` 逐条判断

- `vdm/compile.vdm`（VDMJ 5000，warning）@ `:24:36` — 是问题 — `cust` 未使用，正是 REQ-2 未兑现的表现，已记入发现。
- `vdm/hint.unstated-relation` @ `:16:7` — 是问题 — 缺失的键关系使 `munion` 冲突可达。应删除 `retryCount`，而非补 `inv`。
- `vdm/po.inconclusive` PO #11 @ `:32:3` — 不构成问题 — 168 个候选全部试过，16 个满足前提，非 `vacuous`。它只查可满足性，不能证明 REQ-1，重复 finalize 的漏洞由 `ssot eval` 查出。
- `vdm/po.inconclusive` PO #13 @ `:41:19` — 不构成问题 — 289 个候选满足前提且无反例，但仍未证明。所属操作应删除。
- `vdm/po.inconclusive` PO #14 @ `:38:3` — 不构成问题 — 17 个候选满足前提且无反例，但仍未证明。所属操作应删除。
- `vdm/hint.struct-unread` InvoiceId @ `:11:3` — 是问题 — 无外部消费者，已记入发现。
- `vdm/hint.struct-unread` CustomerId @ `:13:3` — 是问题 — 无外部消费者，且与 "opaque" 不符，已记入发现。
- `vdm/hint.struct-unread` HttpStatus @ `:14:3` — 是问题 — 类型本身应删除，已记入发现。
- `vdm/hint.sampled` inv_HttpStatus @ `:14:3` — 不构成问题 — 抽样未命中合法值。实测 200、409 为 `true`，500 为 `false`，条件并非恒假。类型仍因状态码泄漏而应删除。
- `vdm/hint.sampled` post_createInvoice @ `:24:3` — 不构成问题 — 存在满足实例：空库创建金额 5 的发票，`post` 为 `true`。不可满足的情形由 PO #7、#8 单独揭示。
- `vdm/hint.sampled` post_bumpRetryCounter @ `:38:3` — 不构成问题 — 存在满足实例：计数 0 变为 1 时 `post` 为 `true`。操作仍因过度建模应删除。
- `vdm/spec.loose-incomplete` createInvoice @ `:24:3` — 不构成问题 — `post` 有定义时，两个 `ext wr` 字段都由等式唯一确定，且操作无返回值，不存在第二种结果。

### 准入核对

- 整个模块 — 准入成立：REQ-1 "can only be finalized once, and finalized invoices must never change amount"。重复 finalize 或改写金额是可证伪的错误，C4 与常规编译都无法定位。
- `InvoiceId` — REQ-1 "An invoice"，需要身份区分，`token` 足够；其 `struct` 导出无出处，已记入发现。
- `CustomerId` — REQ-2 "opaque customer identifier"，`token` 是合法终态；其 `struct` 导出与锚点位置已记入发现。
- `HttpStatus` 及其 `inv` — 无出处，已记入发现。
- `amounts` — REQ-1 "must never change amount"。
- `finalized` — REQ-1 "can only be finalized once"。
- `retryCount` — 无出处，已记入发现。
- `inv fins subset dom amts` — REQ-1 "finalized invoices must never change amount"，已 finalize 的发票须有金额。实测 `mk_InvoiceStore({|->}, {mk_token("i1")}, {|->})` 被 VDMJ 4079 拒绝。
- `createInvoice` — REQ-1 的金额来源与 REQ-2 "Invoices carry"。
  - `invId not in set dom amounts`：REQ-1 "must never change amount"。实测对已 finalize 的发票重新创建，`pre` 为 `false`。
  - `amounts` 的 `post`：REQ-1，金额写错（5 写成 6）时求值为 `false`。
  - `amount > 0` 与 `retryCount` 子句：无出处，已记入发现。
- `finalizeInvoice` — REQ-1 "can only be finalized once"。
  - `invId in set dom amounts` 与 `finalized` 的 `post`：REQ-1。未知发票的 `pre` 为 `false`，未写入 `finalized` 的后态被 `post` 拒绝。
  - `amounts` 只列为 `ext rd`，由 `frame condition` 保持金额不变，"must never change amount" 部分已守住。
  - `isAllowedToFinalize` 与 `status = 200`：无出处，已记入发现。
- `bumpRetryCounter` 及其 `pre`/`post` — 无出处，已记入发现。