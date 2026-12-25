### 发现列表

下文 `ssot eval` 实例用以下缩写（实际执行时已展开，模块 `billing_invoice`）：
- `a = mk_token("a")`，`c = mk_token("c")`
- `S0 = mk_InvoiceStore({|->}, {}, {|->})`
- `S1 = mk_InvoiceStore({a |-> 1}, {}, {a |-> 0})`
- `S2 = mk_InvoiceStore({a |-> 1}, {a}, {a |-> 0})`

---

- **[verdict: blocker]** `约束有效 / REQ-1 漏约束：发票可重复定稿`
  - **位置**：`contract/billing.invoice.vdmsl:32-36`，`finalizeInvoice`
  - **事实与理由**：REQ-1 要求 "An invoice can only be finalized once"，但 `pre` 没有排除 `invId in set finalized`。
    - `pre_finalizeInvoice(a,true,S2)` = `true`
    - `post_finalizeInvoice(a,true,200,S2,S2)` = `true`，即第二次定稿被接受并返回 200。
    - 应在 `pre` 中加 `invId not in set finalized`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `VDM-0 fudge factor：调用方自证的布尔守卫`
  - **位置**：`:7`、`:32`、`:35`，`finalizeInvoice` 的 `isAllowedToFinalize`
  - **事实与理由**：能否定稿由调用方传入的布尔值决定，模块自身不守任何事实。
    - `pre_finalizeInvoice(a,false,S1)` = `false`
    - 同一状态传 `true` 即通过，已定稿状态 `S2` 传 `true` 也通过。
    - 应删除该形参及对应的 `pre` 子句。本模块能守的事实只有上一条的 `finalized`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / 过度建模：重试计数器`
  - **位置**：`:8`、`:19`、`:21`、`:25-29`、`:38-41`，涉及 `retryCount`、`bumpRetryCounter` 和 `createInvoice` 对 `retryCount` 的写入
  - **事实与理由**：
    - 没有任何 `REQ-*` 或 hazard 提到重试，材料中也没有观察者读取该计数。
    - 它是进度计数器，违反 `VDM-0` 第 2 条，也属于 VCTR-1 所列的重试参数类实现泄漏。
    - 应删除操作、字段、`init` 对应分量和相关 `post` 子句。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `vdm/po.failed：createInvoice 的 PO #7、#8 被反驳`
  - **位置**：`:24-29`，`createInvoice`
  - **事实与理由**：这是检查器已判定的 error，原样记录。
    - 反例的调用前状态为 `retryCount~ = {n1 |-> 1}`、`amounts~ = {|->}`。`inv` 允许该状态，`pre` 也放行。
    - 此时 `retryCount~ munion {n1 |-> 0}` 键值冲突。
    - 根因在上一条的多余字段。删除 `retryCount` 即可消除，不要为它补 `dom retryCount = dom amounts` 之类的不变式。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `实现泄漏：HTTP 状态码`
  - **位置**：`:4`、`:14-15`、`:32`、`:36`，`HttpStatus` 及 `finalizeInvoice` 返回值
  - **事实与理由**：
    - 状态码没有需求出处，VCTR-1 明列为实现泄漏。
    - `inv` 允许 409，但 `post` 恒要求 200：`post_finalizeInvoice(a,true,409,S2,S2)` = `false`。因此 409 这一支不可达。
    - 应删除该类型，把操作签名改为 `==> ()`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor（vacuous tagging）/ REQ-2 未兑现`
  - **位置**：`:12-13` `CustomerId`；`:24-29` `createInvoice`
  - **事实与理由**：
    - 检查器报 error：`REQ-2` 锚在无约束的 `= token` 上。
    - `cust` 在 `pre`、`post` 和 `state` 中都未使用（VDMJ 5000），发票并没有"携带"客户标识。
    - `post_createInvoice(a,mk_token("other"),1,S0,S1)` = `true`，任意 `cust` 都得到同一后态。
  - **改法**（二选一，`token` 本身保持不展开）：
    - 按需求补约束：把发票到客户的关联记进状态（例如并入 `amounts` 的 record 值），锚点移到该约束上。现有导出操作都不读该关联，须同时核对 `VDM-2.2` 的 `behavioral observer` 要求，但不要为此臆造查询操作。
    - 若判定契约层不可观察：删除 `cust` 和锚点，去掉 `contract` 这一 allocation target，交 `ssot-requirement` 重判。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `实现泄漏：无出处的入参校验`
  - **位置**：`:27`，`createInvoice` 的 `pre ... amount > 0`
  - **事实与理由**：
    - REQ-1、REQ-2 都没有要求金额为正，VCTR-1 将普通入参校验判为 blocker。
    - `pre_createInvoice(a,c,0,S0)` = `false`，即零金额发票被禁止。
    - 应删除该子句。若拒绝零金额确是业务规则，须由用户补充 `REQ-*` 后保留。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `representation exposure：无消费者的 struct 导出`
  - **位置**：`:4`，`struct InvoiceId`、`struct CustomerId`
  - **事实与理由**：检查器确认没有外部 VDM 或 Quint 消费者读取其结构。身份只需传递，应改为不带 `struct` 的 opaque 导出。`HttpStatus` 随状态码一条整体删除。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `VDM-2 模块头`
  - **位置**：`:1`
  - **事实与理由**：模块头不是 `-- @title: <short technical title>` 格式，现有内容是关于评测用途的说明，不是模型的技术标题。
  - **归属**：`ssot-write-contract` / `billing.invoice`

### `warning` 与 `info` 逐条判断

- `vdm/compile.vdm`（VDMJ 5000，`cust` 未使用）`@ :24` — **是问题** — 见 REQ-2 一条。
- `vdm/hint.unstated-relation @ :16` — **是问题，但根源是多余字段** — `retryCount` 与其他字段的关系缺失导致 PO 失败，删除即可。`amounts` 与 `finalized` 的关系已由 `fins subset dom amts` 写明。
- `vdm/po.inconclusive` PO #11 `finalizeInvoice @ :32` — **该诊断本身不构成问题** — 168 个候选全部试过，16 个满足前提，未见反例，仍不是证明。它只查可满足性，不说明 REQ-1 已守住。
- `vdm/po.inconclusive` PO #13 `post_bumpRetryCounter @ :41` — **不构成独立问题** — 1428 个候选中 289 个满足前提，未见反例；该定义应整体删除。
- `vdm/po.inconclusive` PO #14 `bumpRetryCounter @ :38` — **不构成独立问题** — 84 个候选中 17 个满足前提，未见反例；同上。
- `vdm/hint.struct-unread InvoiceId @ :11` — **是问题** — 见 struct 导出一条。
- `vdm/hint.struct-unread CustomerId @ :13` — **是问题** — 同上。
- `vdm/hint.struct-unread HttpStatus @ :14` — **是问题** — 见状态码一条。
- `vdm/hint.sampled inv_HttpStatus @ :14` — **不是不可满足** — `inv_HttpStatus(200)`、`(409)` 为 `true`，`(201)` 为 `false`，只是抽样未命中。该类型仍应按状态码一条删除。
- `vdm/hint.sampled post_createInvoice @ :24` — **不是退化** — `post_createInvoice(a,c,1,S0,S1)` = `true`。
- `vdm/hint.sampled post_bumpRetryCounter @ :38` — **不是退化** — 后态计数由 0 变 1 时为 `true`，不变时为 `false`。
- `vdm/spec.loose-incomplete createInvoice @ :24` — **不构成问题** — 可写字段都由等式唯一确定。同一输入下，金额写成 2 的后态和不建记录的后态均为 `false`。
- `QuickCheck 汇总`（14 POs：proved=9，exhausted=3，refuted=2）— 两个 refuted 见 `po.failed` 一条，exhausted 见上。

### 准入核对

**导出操作与状态字段**
- `createInvoice`、`amounts` — REQ-1 "finalized invoices must never change amount"
- `finalizeInvoice`、`finalized` — REQ-1 "An invoice can only be finalized once"
- `bumpRetryCounter`、`retryCount` — 无出处，已记发现

**类型与 struct**
- `InvoiceId = token` — REQ-1 "An invoice"，身份只需比较相等
- `CustomerId = token` — REQ-2 "opaque customer identifier"，但尚未形成约束，已记发现
- 三个 `struct` 导出、`HttpStatus` 及其 `inv` — 无出处或无消费者，已记发现

**约束**
- `state inv fins subset dom amts` — REQ-1，已定稿的发票须有金额。`mk_InvoiceStore({|->}, {a}, {|->})` 被拒（VDMJ 4079）
- `init` 空状态 — 上述状态字段的初态
- `createInvoice` 的 `pre invId not in set dom amounts` 与 `post` 中的 `amounts` 子句 — REQ-1 金额不可变。`pre_createInvoice(a,c,2,S2)` = `false`
- `finalizeInvoice` 的 `pre invId in set dom amounts` 与 `post finalized` — REQ-1。对不存在的发票，`pre` 为 `false`；后态未记入 `finalized` 时，`post` 为 `false`
- `amount > 0`、`isAllowedToFinalize`、`status = 200`、`post retryCount`、`bumpRetryCounter` 的 `pre`/`post` — 无出处，已记发现

REQ-1 的后半句（定稿后金额不变）目前守得住，不记缺陷：`createInvoice` 不能覆盖已有发票，其他操作也不写 `amounts`。