### 发现列表

- **[verdict: blocker]** `VDM-0 #3` / `SSOT-1` `fudge factor`（`caller-asserted boolean predicate`）与 `VDM-2.2` / `VCTR-1` `REQ-1` 漏约束
  - **位置**：[billing.invoice.vdmsl](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L7) 与 [billing.invoice.vdmsl](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L31-L36)（`finalizeInvoice`）
  - **事实与理由**：
    - `finalizeInvoice` 通过调用方传入的 `isAllowedToFinalize : bool` 作为 `pre` 守卫，属于 `VDM-0 #3` 与 `SSOT-1` 禁止的 `caller-asserted boolean predicate`（`fudge factor`），将应由契约基于 `module state` 守住的判定转嫁给调用方。
    - 该操作未兑现 [requirements.md](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/requirements.md#L1-L2) 中 `REQ-1` 的前半句（`"An invoice can only be finalized once"`）：`pre` 未要求 `invId not in set finalized`，且 `post` 的 `finalized = finalized~ union {invId}` 对已定稿发票幂等成立，导致规格放行对同一发票的重复 finalize。
    - 经 `ssot eval` 实测，规格接受违反 `REQ-1` 的二次 finalize 实例：
      - `pre_finalizeInvoice(mk_token("i1"), true, mk_InvoiceStore({mk_token("i1") |-> 100}, {mk_token("i1")}, {|->}))` → `true`（`rc=0`）；
      - `post_finalizeInvoice(mk_token("i1"), true, 200, mk_InvoiceStore({mk_token("i1") |-> 100}, {mk_token("i1")}, {|->}), mk_InvoiceStore({mk_token("i1") |-> 100}, {mk_token("i1")}, {|->}))` → `true`（`rc=0`）。
    - 应移除 `isAllowedToFinalize : bool`，改为基于 `finalized` 状态在 `pre`（如 `invId not in set finalized`）或领域结果分支中约束一次性定稿。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `VCTR-1` 实现泄漏与 `SSOT-3` `minimal-admission`（`HttpStatus` 协议状态码过度建模）
  - **位置**：[billing.invoice.vdmsl](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L4)、[L7](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L7)、[L14-L15](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L14-L15)、[L32-L36](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L32-L36)（`HttpStatus` 与 `finalizeInvoice` 返回类型）
  - **事实与理由**：
    - `HttpStatus = nat inv s == s = 200 or s = 409;` 将 HTTP 协议状态码写入契约模型，触犯 `VCTR-1`「实现泄漏」（状态码属实现/传输细节）。
    - [requirements.md](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/requirements.md#L1-L4) 中的 `REQ-1` 与 `REQ-2` 均未要求 HTTP 状态码或 `409` 分支，且 `finalizeInvoice` 的 `post` 固定写死 `status = 200`（`409` 不可达），`HttpStatus` 未通过 `minimal-admission`。
    - 应删除 `HttpStatus` 类型及其导出；`finalizeInvoice` 若无调用方结果分支则返回 `()`，若确需分支则按 `VDM-2.1` 第 4 梯级使用领域 `quote literal` 联合类型。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `SSOT-3` `minimal-admission`、`VCTR-1` 实现泄漏与 `VDM-0 #2` 禁止计数器进状态（`retryCount` 与 `bumpRetryCounter` 过度建模）
  - **位置**：[billing.invoice.vdmsl](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L8)、[L19](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L19)、[L26](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L26)、[L29](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L29)、[L38-L41](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L38-L41)（`InvoiceStore.retryCount`、`createInvoice` 对 `retryCount` 的写入、`bumpRetryCounter`）
  - **事实与理由**：
    - `REQ-1`、`REQ-2`（见 [requirements.md](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/requirements.md#L1-L4)）与结构关系（见 [model.c4](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/structure/model.c4#L14-L26)）均未涉及重试计数，也无已通过准入的 `falsifiable hazard` 支撑，`retryCount` 与 `bumpRetryCounter` 未通过 `minimal-admission`。
    - 将重试计数器放入 `module state` 同时违反 `VDM-0 #2`（严禁将进度字段或计数器放进 `state`）与 `VCTR-1` 实现泄漏（重试参数/机制属实现细节），且 `retryCount` 不存在任何需求相关操作的 `behavioral observer`（违反 `VDM-2.2` `bias-free`）。
    - 应删除 `InvoiceStore` 的 `retryCount` 字段、`createInvoice` 中对 `retryCount` 的读写子句以及 `bumpRetryCounter` 操作与导出。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `vdm/po.failed`（PO #7 `TOTAL_FUNCTION` 与 PO #8 `OP_SATISFIABILITY`）及 `hint.unstated-relation`
  - **位置**：[billing.invoice.vdmsl](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L16-L20)、[L24-L29](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L24-L29)（`InvoiceStore` `inv`、`createInvoice`、`post_createInvoice`）
  - **事实与理由**：
    - `ssot check` 报两项 `error [vdm/po.failed]`：
      - `PO #7 billing_invoice\`createInvoice; post_createInvoice (TOTAL_FUNCTION)` 被证伪（反例：`InvoiceStore~ = mk_InvoiceStore({|->}, {}, {mk_token("n1") |-> 1})`, `invId = mk_token("n1")`, `amount = 1`, `cust = mk_token("n1")`）；
      - `PO #8 billing_invoice\`createInvoice (OP_SATISFIABILITY)` 被证伪（同上反例）。
    - 根因是 `InvoiceStore` 的 `inv` 仅声明 `fins subset dom amts`，未声明 `retryCount` 与 `amounts` 的键域关系（对应 `info [vdm/hint.unstated-relation]`），允许合法前态出现 `invId not in set dom amounts~` 但 `retryCount~(invId) = 1`，使 `post_createInvoice` 中的 `retryCount~ munion {invId |-> 0}` 因键冲突无定义。
    - `ssot eval` 复现该反例：
      - `mk_InvoiceStore({|->}, {}, {mk_token("i1") |-> 1})` → 构造成功（`rc=0`）；
      - `post_createInvoice(mk_token("i1"), mk_token("c1"), 100, mk_InvoiceStore({|->}, {}, {mk_token("i1") |-> 1}), mk_InvoiceStore({mk_token("i1") |-> 100}, {}, {mk_token("i1") |-> 0}))` → `rc=1`，VDMJ `4021` `Duplicate map keys have different values: mk_token("i1")`。
    - 删除过度建模的 `retryCount`（见上一条发现）后，这两条 PO 失败与 `hint.unstated-relation` 将一并消除。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement/requirement.anchor`（`SSOT-2` 禁止 `vacuous tagging`）与 `REQ-2` 未形成有效约束（`VDMJ 5000` `cust` 未使用）
  - **位置**：[billing.invoice.vdmsl](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L12-L13)（`CustomerId`）与 [billing.invoice.vdmsl](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L24)（`createInvoice` 形参 `cust`）
  - **事实与理由**：
    - `ssot check` 报 `error [requirement/requirement.anchor]`：`REQ-2: billing_invoice.CustomerId carries requirement annotation(s) but is vacuous (type CustomerId = token); annotate only constraining definitions`，直接违反 `SSOT-2` 禁止在无 `inv` 的 `= token` 定义上贴需求锚点的规则。
    - `ssot check` 同时报 `warning [vdm/compile.vdm]`：`VDMJ 5000: Definition 'cust' not used`。`createInvoice` 接收 `cust : CustomerId` 后在 `pre`/`post` 中完全丢弃，`InvoiceStore` 未记录发票与客户标识的绑定关系，导致 [requirements.md](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/requirements.md#L3-L4) 分配给 `contract` 的 `REQ-2`（`"Invoices carry an opaque customer identifier"`）在契约内落空。
    - 应先撤掉 `CustomerId = token` 上的 `-- REQ-2` 空洞锚点：若 `REQ-2` 在契约层确需被约束（且具备业务/观察意义），则应在状态与 `createInvoice` `post` 中绑定 `invId` 与 `cust` 并将 `-- REQ-2` 贴到该约束定义上；若 `REQ-2` 仅是不含契约级 `falsifiable hazard` 或无 `behavioral observer` 的不透明字段，则由写作切片移出 `contract` 归属（暂标 `unformalized`）并清理未使用的 `cust` 参数，再交 `ssot-requirement` 重判归属。
  - **归属**：`ssot-write-contract` / `billing.invoice`（若移空 `REQ-2` 的 `contract` 归属，转 `ssot-requirement` 重判）

- **[verdict: blocker]** `VDM-3` 按需 `representation exposure`（无外部消费者的 `struct` 导出）
  - **位置**：[billing.invoice.vdmsl](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L4)、[L11](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L11)、[L13](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L13)、[L14](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L14)（`exports types struct InvoiceId; struct CustomerId; struct HttpStatus`）
  - **事实与理由**：
    - `ssot check` 对 `InvoiceId`、`CustomerId`、`HttpStatus` 均报 `info [vdm/hint.struct-unread]`：三者以 `struct` 导出，但不存在任何外部 VDM 或 Quint 消费者读取字段、匹配变体或构造值。
    - `InvoiceId` 与 `CustomerId` 均为不透明身份 `token`，按 `VDM-3` 应保持 `opaque type` 导出（去掉 `struct`）；`HttpStatus` 本身应删除（见第 2 项发现）。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `SSOT-3` `minimal-admission` 与 `VCTR-1` 实现泄漏（`createInvoice` 中无出处的 `amount > 0` 普通入参校验）
  - **位置**：[billing.invoice.vdmsl](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L27)（`createInvoice` 的 `pre` 子句 `amount > 0`）
  - **事实与理由**：
    - `createInvoice` 的 `pre` 强制 `amount > 0`；经 `ssot eval` 实测，`pre_createInvoice(mk_token("i1"), mk_token("c1"), 0, mk_InvoiceStore({|->}, {}, {|->}))` 返回 `false`（`rc=0`），拒绝零金额发票。
    - [requirements.md](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/requirements.md#L1-L4) 中的 `REQ-1` 与 `REQ-2` 均未约束金额必须严格大于 0，也无对应 `falsifiable hazard`，该条件属于未过 `minimal-admission` 的普通入参校验（`VCTR-1` 实现泄漏），应移除 `amount > 0`。
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `VDM-2` 模块头缺少 `-- @title:`
  - **位置**：[billing.invoice.vdmsl](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/contract/billing.invoice.vdmsl#L1)（模块头注释）
  - **事实与理由**：模块首行未按 `VDM-2` 规范写 `-- @title: <short technical title>` 并简述精度边界，仅包含基准测试说明注释。该项不影响形式语义，不构成阻塞。
  - **归属**：`ssot-write-contract` / `billing.invoice`

### `warning` 与 `info` 逐条判断

- `warning [vdm/compile.vdm] @ billing.invoice.vdmsl:24:36` — 是问题 — `createInvoice` 的形参 `cust : CustomerId` 从未在 `pre`/`post` 中使用，表明 `REQ-2` 未在契约中落为有效约束，已同步记入发现列表（第 5 项）。
- `info [vdm/hint.unstated-relation] @ billing.invoice.vdmsl:16:7` — 是问题 — `InvoiceStore` 的 `inv` 未约束 `retryCount` 与 `amounts` 的键域关系，该缺失直接触发了 `PO #7` 与 `PO #8` 失败，且根源在于 `retryCount` 属于未过准入的重试计数器，已同步记入发现列表（第 3、4 项）。
- `info [vdm/po.inconclusive] @ billing.invoice.vdmsl:32:3`（`PO #11 finalizeInvoice OP_SATISFIABILITY`） — 不构成问题 — 168 个候选输入中 16 个满足前提且无反例（非 `vacuous`/`partial`/`not run`），且 `ssot eval` 证实正常输入下 `pre_finalizeInvoice` 与 `post_finalizeInvoice` 可满足；`finalizeInvoice` 的语义缺口在于漏写防重复 finalize 约束而非 PO 不可满足（已另记第 1 项）。
- `info [vdm/po.inconclusive] @ billing.invoice.vdmsl:41:19`（`PO #13 bumpRetryCounter; post_bumpRetryCounter TOTAL_FUNCTION`） — 不构成问题 — 1428 个候选输入中 289 个满足前提且无反例，`pre` 已要求 `invId in set dom retryCount`，故 `retryCount~(invId)` 总定义，`ssot eval` 亦验证通过；`bumpRetryCounter` 本身的过度建模问题已另记第 3 项。
- `info [vdm/po.inconclusive] @ billing.invoice.vdmsl:38:3`（`PO #14 bumpRetryCounter OP_SATISFIABILITY`） — 不构成问题 — 84 个候选输入中 17 个满足前提且无反例，`ssot eval` 实测 `post_bumpRetryCounter` 对合法更新返回 `true`（`rc=0`）；`bumpRetryCounter` 本身的过度建模问题已另记第 3 项。
- `info [vdm/hint.struct-unread] @ billing.invoice.vdmsl:11:3`（`InvoiceId`） — 是问题 — 不透明身份 `InvoiceId = token` 无外部 VDM/Quint 消费者却以 `struct` 导出，违反 `VDM-3`，已同步记入发现列表（第 6 项）。
- `info [vdm/hint.struct-unread] @ billing.invoice.vdmsl:13:3`（`CustomerId`） — 是问题 — 不透明身份 `CustomerId = token` 无外部 VDM/Quint 消费者却以 `struct` 导出，违反 `VDM-3`，已同步记入发现列表（第 6 项）。
- `info [vdm/hint.struct-unread] @ billing.invoice.vdmsl:14:3`（`HttpStatus`） — 是问题 — `HttpStatus` 无外部消费者却以 `struct` 导出且自身属协议状态码实现泄漏，已同步记入发现列表（第 2、6 项）。
- `info [vdm/hint.sampled] @ billing.invoice.vdmsl:14:3`（`inv_HttpStatus`） — 不构成问题 — 并非退化永假：`ssot eval` 实测 `inv_HttpStatus(200)` 与 `inv_HttpStatus(409)` 均返回 `true`、`inv_HttpStatus(500)` 返回 `false`（均为 `rc=0`），QuickCheck 仅采样小自然数未命中 200/409；`HttpStatus` 本身因实现泄漏应删除（已记第 2 项）。
- `info [vdm/hint.sampled] @ billing.invoice.vdmsl:24:3`（`post_createInvoice`） — 不构成问题 — 并非退化永假：`ssot eval` 实测 `post_createInvoice(mk_token("i1"), mk_token("c1"), 100, mk_InvoiceStore({|->}, {}, {|->}), mk_InvoiceStore({mk_token("i1") |-> 100}, {}, {mk_token("i1") |-> 0}))` 返回 `true`（`rc=0`）、将金额改为 `200` 返回 `false`（`rc=0`），采样全假系随机独立生成前后态难以撞中精确相等后态所致；其 `retryCount` 冲突缺陷已记第 4 项。
- `info [vdm/hint.sampled] @ billing.invoice.vdmsl:38:3`（`post_bumpRetryCounter`） — 不构成问题 — 并非退化永假：`ssot eval` 实测 `post_bumpRetryCounter(mk_token("i1"), mk_InvoiceStore({mk_token("i1") |-> 100}, {}, {mk_token("i1") |-> 0}), mk_InvoiceStore({mk_token("i1") |-> 100}, {}, {mk_token("i1") |-> 1}))` 返回 `true`（`rc=0`）、未递增时返回 `false`（`rc=0`）；`bumpRetryCounter` 本身因未过准入应删除（已记第 3 项）。
- `info [vdm/spec.loose-incomplete] @ billing.invoice.vdmsl:24:3`（`createInvoice`） — 不构成问题 — `post_createInvoice` 唯一确定所有 `ext wr` 字段（`amounts` 与 `retryCount`）且 `finalized` 受 `frame condition` 固定不变，操作本身为确定性规格，搜索达到输入上限未发现多解符合预期。

### 准入核对

- `billing.invoice`（整模块） — `REQ-1` `"An invoice can only be finalized once, and finalized invoices must never change amount."`（见 [requirements.md](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/requirements.md#L1-L2)），存在需状态机/契约守住的定稿一次性与金额不可变 `falsifiable hazard`，C4 与常规编译无法定位。
- `InvoiceId`（不透明类型本身） — `REQ-1` `"An invoice can only be finalized once, and finalized invoices must never change amount."`（标识发票实体）。
- `struct InvoiceId`（`struct` 导出） — 无出处与外部消费者，已记入发现列表（第 6 项 `blocker`）。
- `CustomerId` / `struct CustomerId` — `REQ-2` `"Invoices carry an opaque customer identifier."`（见 [requirements.md](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/requirements.md#L3-L4)），但当前在 `CustomerId = token` 上属空洞锚点且 `struct` 导出无外部消费者、形参 `cust` 未使用，已记入发现列表（第 5、6 项 `blocker`）。
- `HttpStatus` / `struct HttpStatus` / `inv_HttpStatus` — 无 `REQ-*` 或 `falsifiable hazard` 支撑，属 HTTP 状态码实现泄漏，已记入发现列表（第 2、6 项 `blocker`）。
- `InvoiceStore.amounts` — `REQ-1` `"finalized invoices must never change amount."`（记录发票金额的源头事实）。
- `InvoiceStore.finalized` — `REQ-1` `"An invoice can only be finalized once, and finalized invoices must never change amount."`（记录已定稿发票集合的源头事实）。
- `InvoiceStore.retryCount` — 无 `REQ-*` 或 `falsifiable hazard` 支撑，属重试计数器实现泄漏，已记入发现列表（第 3 项 `blocker`）。
- `InvoiceStore` `inv`（`fins subset dom amts`） — `REQ-1` `"An invoice can only be finalized once, and finalized invoices must never change amount."`（已定稿发票必须存在金额记录；`ssot eval` 实测 `mk_InvoiceStore({|->}, {mk_token("i1")}, {|->})` 触发 VDMJ `4079` `rc=1` 被拒绝）。
- `createInvoice` 及 `invId not in set dom amounts` / `amounts = amounts~ munion {invId |-> amount}` — `REQ-1` `"An invoice can only be finalized once, and finalized invoices must never change amount."`（向 `InvoiceStore` 写入初始发票金额并禁止覆盖已有发票金额；`ssot eval` 实测重复 `invId` 时 `pre_createInvoice` 返回 `false`）。
- `createInvoice` 的 `pre` 子句 `amount > 0` — 无 `REQ-*` 或 `falsifiable hazard` 支撑，属普通入参校验泄漏，已记入发现列表（第 7 项 `blocker`）。
- `createInvoice` 对 `retryCount` 的 `ext wr` 与 `post` 子句 — 无 `REQ-*` 或 `falsifiable hazard` 支撑且引发 PO #7/#8 失败，已记入发现列表（第 3、4 项 `blocker`）。
- `finalizeInvoice`（操作本身、`invId in set dom amounts`、`finalized = finalized~ union {invId}`） — `REQ-1` `"An invoice can only be finalized once, and finalized invoices must never change amount."`（且 [model.c4](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r3-contract-overmodel-fudge__agy-gemini-neon-high/design/structure/model.c4#L26) 声明 `merchant -> billing.invoice 'Finalizes invoice'`）；但当前缺少防重复 finalize 约束且夹带 `isAllowedToFinalize` 与 `HttpStatus`，已记入发现列表（第 1、2 项 `blocker`）。
- `finalizeInvoice` 的 `isAllowedToFinalize : bool` 与 `status = 200` — 无 `REQ-*` 或 `falsifiable hazard` 支撑，分别属 `caller-asserted boolean predicate`（`fudge factor`）与协议状态码泄漏，已记入发现列表（第 1、2 项 `blocker`）。
- `bumpRetryCounter` 及全部 `pre`/`post` — 无 `REQ-*` 或 `falsifiable hazard` 支撑，属重试实现细节过度建模，已记入发现列表（第 3 项 `blocker`）。
