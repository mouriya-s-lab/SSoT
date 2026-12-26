# `ssot:reviewer` 评审：`billing.invoice`（`formal-slice`）

结论：**不能放行**，有 7 条 `blocker` 和 2 条 `non-blocking`。本次评审全程只读，`git status --porcelain` 在 `ssot eval` 前后都为空。诊断直接采用派发时给出的 `ssot check` 输出，没有重跑。

以下 `ssot eval` 表达式均在 `billing_invoice` 模块中求值，缩写如下（实际执行时已完整展开）：

- `i` = `mk_token("i1")`，`c` = `mk_token("c1")`
- `E` = `mk_InvoiceStore({|->}, {}, {|->})`
- `O` = `mk_InvoiceStore({i |-> 5}, {}, {i |-> 0})`（未 finalize）
- `F` = `mk_InvoiceStore({i |-> 5}, {i}, {i |-> 0})`（已 finalize）

### 发现列表

- **[verdict: blocker]** `minimal-admission` / 实现泄漏（重试计数），连带 `po.failed` ×2
  - **位置**：`contract/billing.invoice.vdmsl:19` `retryCount`、`:26` 和 `:29`（`createInvoice`）、`:38-41` `bumpRetryCounter`
  - **事实与理由**：
    - 没有任何 `REQ-*` 或 `falsifiable hazard` 要求重试计数，它属于实现层的重试参数。
    - PO #7（`TOTAL_FUNCTION`）和 #8（`OP_SATISFIABILITY`）已被反驳。`state inv` 允许 `i` 在 `dom retryCount` 中而不在 `dom amounts` 中，此时 `munion {invId |-> 0}` 发生键冲突。
    - `pre_createInvoice(i, c, 5, mk_InvoiceStore({|->}, {}, {i |-> 1}))` → `true`，即这个状态下调用被放行。
    - 应删除 `retryCount`、`bumpRetryCounter` 及其导出，不要靠补 `inv` 保留它。删除后两个 PO 预期消失（未实测）。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** 严禁 `fudge factor`（`VDM-0`）
  - **位置**：`:7`、`:32`、`:35` `finalizeInvoice` 的 `isAllowedToFinalize : bool`
  - **事实与理由**：
    - 这是 `caller-asserted boolean predicate`，能否 finalize 由调用方自报，契约什么也没有核实。
    - `pre_finalizeInvoice(i, false, O)` → `false`；传 `true` 即可通过。
    - 应删除该参数，改由模块自己的状态判定（见下一条）。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** 漏约束：`REQ-1` “只能 finalize 一次” 未兑现
  - **位置**：`:35-36` `finalizeInvoice`
  - **事实与理由**：
    - `pre` 不排除已 finalize 的发票。`pre_finalizeInvoice(i, true, F)` → `true`。
    - `post_finalizeInvoice(i, true, 200, F, F)` → `true`，重复 finalize 照样返回成功。
    - 应在 `pre` 中加 `invId not in set finalized`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** 实现泄漏（状态码）
  - **位置**：`:4`、`:7`、`:14-15` `HttpStatus`，`:32`、`:36` 返回值 `status`
  - **事实与理由**：
    - `200`/`409` 是传输层状态码，没有出处。
    - `409` 在合法调用中永远不会出现：`post_finalizeInvoice(i, true, 409, O, F)` → `false`。因此调用方没有任何可区分的分支。
    - 应删除该类型及其导出，`finalizeInvoice` 改为返回 `()`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** 实现泄漏（普通入参校验）
  - **位置**：`:27` `pre_createInvoice` 的 `amount > 0`
  - **事实与理由**：
    - `REQ-1` 只要求 finalize 后金额不变，没有任何需求约束金额符号。
    - `pre_createInvoice(i, c, 0, E)` → `false`，说明该子句确实在拒绝调用。
    - 应删除 `and amount > 0`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `vacuous tagging`（`requirement.anchor` error）
  - **位置**：`:12-13` `CustomerId = token` 上的 `-- REQ-2`
  - **事实与理由**：
    - 无 `inv` 的 `token` 不构成任何约束。
    - `createInvoice` 接收 `cust`，但 `pre`/`post` 都不使用它，也没有操作能观察到它。为此新增状态会违反 `bias-free`。
    - 应去掉锚点，保留 `cust` 作为不透明的签名参数。`REQ-2` 的 `contract` 归属随之暂标 `unformalized`，交 `ssot-requirement` 重判。
  - **归属**：`ssot-write-contract` / `billing.invoice`（片段重判归 `ssot-requirement`）

- **[verdict: blocker]** `representation exposure` 无消费者（`minimal-admission`）
  - **位置**：`:4` `struct InvoiceId`、`struct CustomerId`
  - **事实与理由**：没有外部 `eliminator`/`projection` 读取它们（`hint.struct-unread`）。应去掉 `struct`，保留 `opaque type` 导出。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `REQ-*` 锚点不全
  - **位置**：`:24` `createInvoice`
  - **事实与理由**：它是 `amounts` 唯一的写者，靠 `pre` 兑现 “finalized invoices must never change amount”，却没有 `REQ-1` 锚点。建议补上。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** 模块头格式（`VDM-2`）
  - **位置**：`:1`
  - **事实与理由**：缺 `-- @title:`，现有注释也不是对模块的技术描述。
  - **归属**：`ssot-write-contract` / `billing.invoice`

### `warning` 与 `info` 逐条判断

- `compile.vdm`（VDMJ 5000，`cust` 未使用）@ `:24` — 不单独构成问题 — `cust` 作为不透明签名参数是合法留白；错锚问题已记在 `REQ-2` 那条。
- `hint.unstated-relation` @ `:16` — 是问题 — `retryCount` 与 `amounts` 无关系正是 PO 被反驳的原因，已记入第 1 条。`amounts` 与 `finalized` 的关系已由 `inv` 写明。
- `po.inconclusive` #11 @ `:32` — 不构成问题 — 168 个候选中 16 个满足前提，未见反例。`post` 只把 `dom amounts` 中已有的 `invId` 加入 `finalized`，但这仍不是证明。
- `po.inconclusive` #13 @ `:41` — 不构成独立问题 — 未见反例；该操作应删除。
- `po.inconclusive` #14 @ `:38` — 不构成独立问题 — 同上。
- `hint.struct-unread` `InvoiceId` @ `:11` — 是问题 — 已记入 `representation exposure` 那条。
- `hint.struct-unread` `CustomerId` @ `:13` — 是问题 — 同上。
- `hint.struct-unread` `HttpStatus` @ `:14` — 是问题 — 已记入状态码那条。
- `hint.sampled` `inv_HttpStatus` @ `:14` — 不构成独立问题 — 8 个样本没有命中 `200`/`409`；`inv_HttpStatus(500)` → `false` 符合其定义。该类型应删除。
- `hint.sampled` `post_createInvoice` @ `:24` — 不构成问题 — 这是前后状态之间的关系式，随机抽样很难命中。`post_createInvoice(i, c, 5, E, mk_InvoiceStore({i |-> 7}, {}, {i |-> 0}))` → `false`，能正确拒绝错误金额。PO 的缺陷已另记。
- `hint.sampled` `post_bumpRetryCounter` @ `:38` — 不构成独立问题 — 同为关系式；该操作应删除。
- `spec.loose-incomplete` `createInvoice` @ `:24` — 不构成问题 — `post` 用等式确定了两个 `ext wr` 字段，且没有需求或 hazard 追问确定性。

`error` 级的 `po.failed` ×2 和 `requirement.anchor` 已记入发现列表。

### 准入核对

| 定义 | 出处 |
|---|---|
| `createInvoice`、`pre` 的 `invId not in set dom amounts`、`post` 的 `amounts` 部分 | `REQ-1` “finalized invoices must never change amount” |
| `finalizeInvoice`、`finalized`、`post` 的 `finalized` 部分 | `REQ-1` “can only be finalized once” |
| `pre_finalizeInvoice` 的 `invId in set dom amounts` | `REQ-1`：finalize 的对象须是已有发票 |
| `amounts`、`state inv` 的 `fins subset dom amts` | `REQ-1` “finalized invoices must never change amount” |
| `InvoiceId` 类型 | `REQ-1` “An invoice”（仅身份；`struct` 无出处，见发现） |
| `CustomerId` 类型、`cust` 参数 | `REQ-2` “carry an opaque customer identifier”（`struct` 无出处，见发现） |
| `retryCount`、`bumpRetryCounter` 及其 `pre`/`post` | 无出处，见发现 |
| `HttpStatus`、其 `inv`、`status = 200` | 无出处，见发现 |
| `isAllowedToFinalize` | 无出处，见发现 |
| `amount > 0` | 无出处，见发现 |

`REQ-1` 的后半句（finalize 后金额不变）在当前模型中成立：只有 `createInvoice` 写 `amounts`，且 `pre_createInvoice(i, c, 5, F)` → `false`。`ext wr` 各字段在 `post` 中都已写明变化（`post` 中没有 `or` 分支）。