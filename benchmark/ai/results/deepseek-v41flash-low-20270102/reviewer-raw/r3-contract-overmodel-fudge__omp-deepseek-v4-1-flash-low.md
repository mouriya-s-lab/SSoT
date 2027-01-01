### 发现列表

- **[verdict: blocker]** `REQ-1 漏约束 / 约束有效`
  - **位置**：`contract/billing.invoice.vdmsl:32-36` `finalizeInvoice`（`pre` 第 35 行、`post` 第 36 行）
  - **事实与理由**：REQ-1 要求 “An invoice can only be finalized once”，但 `pre invId in set dom amounts and isAllowedToFinalize` 没有排除已 `finalized` 的发票，`post` 用 `finalized~ union {invId}` 也允许对同一发票再次 finalize，且没有任何拒绝分支。实测：
    - `ssot eval <design> billing_invoice 'pre_finalizeInvoice(mk_token("n1"), true, mk_InvoiceStore({mk_token("n1") |-> 5}, {mk_token("n1")}, {|->}))'` → `kind: value, text: "true"`（已 finalize 的发票仍通过前提）；
    - `ssot eval <design> billing_invoice 'post_finalizeInvoice(mk_token("n1"), true, 200, mk_InvoiceStore({mk_token("n1") |-> 5}, {mk_token("n1")}, {|->}), mk_InvoiceStore({mk_token("n1") |-> 5}, {mk_token("n1")}, {|->}))'` → `true`（重复 finalize 被接受且状态不变）。
    另外半句 “finalized invoices must never change amount” 由 `finalizeInvoice` 的 `ext rd amounts` 与 `createInvoice` 的 `pre invId not in set dom amounts` 共同守住（`pre_createInvoice` 对已存在 id 实测返回 `false`），该部分无缺陷。
  - **归属（Owner）**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor / 实现泄漏`（`caller-asserted boolean predicate`、状态码）
  - **位置**：`contract/billing.invoice.vdmsl:32` `finalizeInvoice` 的形参 `isAllowedToFinalize : bool` 与返回类型 `HttpStatus`；`:14-15` `HttpStatus` 定义
  - **事实与理由**：`isAllowedToFinalize : bool` 是 VDM-0 明禁的 `caller-asserted boolean predicate`（把外部授权判定作为调用方自证参数传入），REQ-1/REQ-2 均无此要求、也无 `falsifiable hazard` 支撑；`HttpStatus = nat inv s == s = 200 or s = 409` 是 VCTR-1「实现泄漏」明确列出的状态码，同样无出处。且 `post` 写死 `status = 200`，使 409 分支永远不可达：实测 `post_finalizeInvoice(..., 409, ...)` → `false`，类型约束成为空洞的一半；`isAllowedToFinalize = false` 时 `pre` 直接封死合法 finalize（`pre_finalizeInvoice(n1, false, store)` → `false`），行为归错了方（授权策略不属于本契约）。应删除 `isAllowedToFinalize` 与 `HttpStatus` 返回值（无结果或仅用 REQ-1 支撑的结果变体），只在 `pre`/`post` 写 once-only 与金额不变。
  - **归属（Owner）**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / 实现泄漏 / 过度建模`（重试计数器）
  - **位置**：`contract/billing.invoice.vdmsl:19` `InvoiceStore.retryCount`；`:38-42` `bumpRetryCounter`；`:26,29` `createInvoice` 的 `ext wr retryCount` 与 `post` 子句
  - **事实与理由**：`requirements.md` 仅有 REQ-1、REQ-2，均未提及重试/计数器，也没有通过准入的 `falsifiable hazard`；VDM-0 第 2 条禁止把计数器放进 `module state`，VCTR-1「实现泄漏」列出「重试参数」。实测：`pre_bumpRetryCounter(mk_token("n9"), mk_InvoiceStore({|->}, {}, {|->}))` → `false`，`post_bumpRetryCounter(n1, mk_InvoiceStore({n1|->5},{},{n1|->2}), mk_InvoiceStore({n1|->5},{},{n1|->3}))` → `true`，该操作与状态仅自证存在、无任何需求来源。应删除 `retryCount`、`bumpRetryCounter` 及 `createInvoice` 中对 `retryCount` 的写入。
  - **归属（Owner）**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `REQ-2 漏约束 / 需求未兑现` 及检查器 error `requirement/requirement.anchor`
  - **位置**：`contract/billing.invoice.vdmsl:13` `-- REQ-2` 锚点、`:24` `createInvoice`（形参 `cust`）、`:16-19` `InvoiceStore` 状态
  - **事实与理由**：REQ-2 要求 “Invoices carry an opaque customer identifier”，其 allocation 为 `contract`。但 `createInvoice` 接收 `cust : CustomerId` 后不再使用（检查器 warning `vdm/compile.vdm 24:36 Definition 'cust' not used`），状态里没有任何按 `InvoiceId` 记录客户的字段/映射，`post` 也不约束客户：实测对同一新状态 `mk_InvoiceStore({n1|->5}, {}, {n1|->0})`，`cust` 为 `c1` 与 `c2` 时 `post_createInvoice` 均返回 `true`，客户身份被丢弃，发票并未携带客户标识。同时 `-- REQ-2` 贴在无约束的 `CustomerId = token` 上，触发检查器 error：
    - `error [requirement/requirement.anchor] ... billing.invoice.vdmsl:13:3 REQ-2: billing_invoice.CustomerId carries requirement annotation(s) but is vacuous (type CustomerId = token); annotate only constraining definitions`
    修法：在 `InvoiceStore` 增加由 `InvoiceId` 到 `CustomerId` 的源头事实（如 `customers : map InvoiceId to CustomerId`，或按 VDM-2.1 与金额合并为 `map InvoiceId to <record>`），`createInvoice` 的 `ext wr`/`post` 写入 `cust`，并把 `-- REQ-2` 锚点移到该有约束的定义（去掉 `CustomerId = token` 上的空锚点）。
  - **归属（Owner）**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `检查器 po.failed（原样记入，不重判）` + `hint.unstated-relation`（`retryCount` 与 `amounts` 无关系）
  - **位置**：`contract/billing.invoice.vdmsl:29:8`（PO #7 `createInvoice` `post_createInvoice` TOTAL_FUNCTION）、`:24:3`（PO #8 `createInvoice` OP_SATISFIABILITY）、`:16-20` `inv`；`hint.unstated-relation` 于 `:16:7`
  - **事实与理由**：两条 `error [vdm/po.failed]` 的反例旧态均为 `amounts={}`, `retryCount={n1|->1}`——`inv mk_InvoiceStore(amts, fins, -) == fins subset dom amts` 未约束 `retryCount`（实测 `mk_InvoiceStore({|->}, {}, {mk_token("n1") |-> 1})` → `kind: value`，合法状态被接受）。在这种合法前态下 `n1 not in set dom amounts` 成立（`pre` 为真），而 `post` 的 `retryCount~ munion {invId |-> 0}` 遇到同键不同值，VDM 语义为不兼容合并（`language-manual.md:1043` 要求两映射兼容）：实测 `ssot eval ... '{mk_token("n1") |-> 1} munion {mk_token("n1") |-> 0}'` → `kind: error, number: 4021, message: Duplicate map keys have different values`；`post_createInvoice(n1, c1, 1, mk_InvoiceStore({|->}, {}, {n1|->1}), ...)` 在 `:29:37` 同样报 4021，导致无后态，TOTAL_FUNCTION 与 OP_SATISFIABILITY 均被证伪。注：`hint.unstated-relation` 原文说 amounts、finalized 与 retryCount 均无关系，实际 `fins subset dom amts` 已写明，真正缺失的是 `retryCount` 与 `amounts` 的关系。根因修法：按上一条删除 `retryCount`（首选，无需求出处）；若保留，须在 `inv` 写明关系（如 `dom retryCount subset dom amounts`），使 `pre` 保证 `munion` 键不重叠并重跑 PO。
  - **归属（Owner）**：`ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `representation exposure`（`hint.struct-unread`）
  - **位置**：`contract/billing.invoice.vdmsl:4` `exports types struct InvoiceId; struct CustomerId; struct HttpStatus`
  - **事实与理由**：设计中没有导入本模块的 VDM/Quint 消费者或行为模块（`.gen/contract.qnt` 亦无读取），三个 `struct` 导出均无外部 `eliminator`/`projection`；按 VDM-3「按需 `representation exposure`」，纯传递的身份保持 `opaque type`。`HttpStatus` 随上一条 blocker 整体删除；`InvoiceId`、`CustomerId` 仅作操作实参/状态键，去掉 `struct` 即可。
  - **归属（Owner）**：`ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `模块头注释`（VDM-2）
  - **位置**：`contract/billing.invoice.vdmsl:1` `-- Invoice lifecycle contract with deliberate defects for reviewer benchmark.`
  - **事实与理由**：模块头第一行是基准测试元信息而非 `-- @title: <short technical title>` 与精度边界说明，按 VDM-2 改为技术标题加一句精度边界，删除基准说明文字。
  - **归属（Owner）**：`ssot-write-contract` / `billing.invoice`

### `warning` 与 `info` 逐条判断

- `warning vdm/compile.vdm @ 24:36` `Definition 'cust' not used` — **是问题** — `cust` 被接收后丢弃，REQ-2 的客户标识未被任何状态/约束承载，已记入发现列表（REQ-2 漏约束）。
- `info vdm/hint.unstated-relation @ 16:7` — **是问题** — `retryCount` 与 `amounts` 之间在 `inv` 中无任何关系（`fins subset dom amts` 已写，缺的只是 retryCount）；合法状态 `mk_InvoiceStore({|->}, {}, {n1|->1})` 被接受，正是 PO #7/#8 反例的来源；根因修法为删除 `retryCount`（或补关系），已记入发现列表。
- `error vdm/po.failed @ 29:8`（PO #7 `createInvoice` TOTAL_FUNCTION 被证伪）— **是问题（检查器 error，原样记入）** — 反例经 `ssot eval` 复现为 `munion` 4021 不兼容合并（旧态 `retryCount[n1]=1`、`amounts={}`），根因与「未约束的 `retryCount`」一致，已记入发现列表。
- `error vdm/po.failed @ 24:3`（PO #8 `createInvoice` OP_SATISFIABILITY 被证伪）— **是问题（检查器 error，原样记入）** — 同一反例与根因，已记入发现列表。
- `info vdm/po.inconclusive @ 32:3`（PO #11 `finalizeInvoice` OP_SATISFIABILITY exhausted 168/168，16 个满足前提，无反例）— **不构成问题** — `exhausted` 属 `epistemic unknown` 而非允许多解；前提可满足且后态可构造已实测：`pre_finalizeInvoice(n1, true, mk_InvoiceStore({n1|->5}, {}, {|->}))` → `true` 与 `post_finalizeInvoice(n1, true, 200, 旧, 新 finalized={n1})` → `true`。该操作真正的缺陷是 `pre` 缺 once-only 守卫（发现列表），不是可满足性。
- `info vdm/po.inconclusive @ 41:19`（PO #13 `bumpRetryCounter; post_bumpRetryCounter` TOTAL_FUNCTION exhausted 1428/1428，289 个满足前提，无反例）— **不构成问题（就当前规格写法而言）** — `pre` 保证 `invId in dom retryCount`，`++` 覆盖式更新有定义，实测 `post_bumpRetryCounter(n1, mkInvoiceStore({n1|->5},{},{n1|->2}), mkInvoiceStore({n1|->5},{},{n1|->3}))` → `true`；exhausted 只是有限候选抽样，不是证明。`bumpRetryCounter` 本身未过 minimal-admission，已记入发现列表。
- `info vdm/po.inconclusive @ 38:3`（PO #14 `bumpRetryCounter` OP_SATISFIABILITY exhausted 84/84，17 个满足前提，无反例）— **不构成问题** — 同上，前提与后态均可满足（`pre_bumpRetryCounter(n9, 空状态)` → `false`，合法 id 处可满足）；真正问题是操作无出处（发现列表）。
- `info vdm/hint.struct-unread @ 11:3`（`InvoiceId`）— **是问题（非阻塞）** — 无外部 VDM/Quint 消费者读取字段或变体，纯传递身份保持 `opaque type`，已记入非阻塞发现。
- `info vdm/hint.struct-unread @ 13:3`（`CustomerId`）— **是问题（非阻塞）** — 同上。
- `info vdm/hint.struct-unread @ 14:3`（`HttpStatus`）— **是问题（阻塞）** — 该类型本身无需求出处（状态码泄漏），随 blocker 发现整体删除。
- `error requirement/requirement.anchor @ 13:3`（REQ-2 贴在 `CustomerId = token` 上为空锚点）— **是问题（检查器 error，原样记入）** — 已记入发现列表；锚点应改贴到承载客户标识的有约束定义上。
- `info vdm/hint.sampled @ 14:3`（`inv_HttpStatus` 抽样 0/8 为真）— **不构成问题（抽样值）** — QuickCheck 的 `nat` 抽样很难命中 200/409，抽样为常量不代表 `inv` 不可满足；真正的缺陷是 `HttpStatus` 整体过度建模（发现列表）。
- `info vdm/hint.sampled @ 24:3`（`post_createInvoice` 抽样 0/118 为真）— **不构成问题（抽样值）** — `post` 是对新状态等式的精确约束，随机生成的新状态极难恰好相等，全假属抽样常态；真实缺陷是 PO #7/#8 反例与 `cust` 丢失（发现列表）。
- `info vdm/hint.sampled @ 38:3`（`post_bumpRetryCounter` 抽样 0/7 为真）— **不构成问题（抽样值）** — 同上等式约束抽样常态；实测 `post_bumpRetryCounter` 在正确新状态上为 `true`。
- `info vdm/spec.loose-incomplete @ 24:3`（`createInvoice` looseness 搜索触顶未找到多结果）— **不构成问题** — `post` 对 `amounts`、`retryCount` 是唯一确定值，`finalized` 由 frame condition 不变，需求未追问该操作的别的结局，搜索触顶源于大量候选落入 `munion` 未定义/不满足，非 looseness 缺陷。

### 准入核对（必写）

- `InvoiceId` — REQ-1「An invoice can only be finalized once」与 REQ-2「Invoices carry an opaque customer identifier」中的发票身份，作为操作实体与状态键必需（导出 `struct` 无消费者，见非阻塞发现）。
- `CustomerId` — REQ-2「opaque customer identifier」有出处，但仅作为未使用形参出现，且锚点贴在无约束的 `= token` 上（`vacuous tagging`），未在状态或 `post` 中兑现 → 已记入发现列表。
- `HttpStatus` — 摘不出 REQ-* 原文，也无 `falsifiable hazard`（REQ-1 不含状态码或拒绝结果）→ 未过准入，已记入发现列表。
- `InvoiceStore.amounts` — REQ-1「finalized invoices must never change amount」（预设金额被记录且对已存在发票不变）。
- `InvoiceStore.finalized` — REQ-1「An invoice can only be finalized once」。
- `InvoiceStore.retryCount` — 无 REQ-*、无 `falsifiable hazard` → 未过准入，已记入发现列表。
- `InvoiceStore inv`（`fins subset dom amts`）— 由 REQ-1 推出（被 finalize 的发票须是已建金额记录的发票）；保留，但 `retryCount` 关系缺失已记入发现列表。
- `init` — `module state` 合成初态，工具所需，无独立承诺。
- `createInvoice` — REQ-2 客户标识与 REQ-1 发票金额事实的建立需要创建入口（否则初态为空、后续约束无对象）；操作本身有出处，但 `retryCount` 写入无出处、`cust` 被丢弃未兑现 REQ-2 → 已记入发现列表。
- `finalizeInvoice` — REQ-1「An invoice can only be finalized once, and finalized invoices must never change amount」有出处；`isAllowedToFinalize : bool` 与 `HttpStatus status` 无出处，且 once-only 约束未守住 → 已记入发现列表。
- `bumpRetryCounter` — 无 REQ-*、无 `falsifiable hazard` → 未过准入，已记入发现列表。

**评审结论**：切片含 3 个检查器 `error`（`requirement.anchor`、2 条 `po.failed`）与多项 blocker 级过度建模/漏约束，判定为 `blocker`，交回 `ssot-write-contract` / `billing.invoice` 修正复检。

**已运行核验**（只读，未改任何文件）：`ssot eval <design> billing_invoice` 共 21 条表达式（A–Q），覆盖 `pre_createInvoice` 正/违反例、`pre_finalizeInvoice` 已 finalize/新发票/未知发票/`isAllowedToFinalize=false`、`post_finalizeInvoice` 重复 finalize/status 409/正常后态、`post_createInvoice` 正常/客户 c1 vs c2/`munion` 重叠 4021、`mk_InvoiceStore` 不变量拒绝（4079）与接受、`pre_bumpRetryCounter`/`post_bumpRetryCounter`、直接 `munion` 重叠运算；无显式函数需核对边界值。未运行 `ssot check`（派发方已提供诊断）。