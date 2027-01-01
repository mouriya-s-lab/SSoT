### 发现列表

- **[verdict: blocker]** `约束有效 / REQ-1 finalize-once`
  - **位置**：`contract/billing.invoice.vdmsl:32-36`, `finalizeInvoice`
  - **事实与理由**：`pre` does not require `invId not in set finalized`, so a second finalization is accepted. This violates REQ-1, "An invoice can only be finalized once". With `S = mk_InvoiceStore({mk_token("a") |-> 5}, {mk_token("a")}, {|->})`:
    - `pre_finalizeInvoice(mk_token("a"), true, S)` returns `true`.
    - `post_finalizeInvoice(mk_token("a"), true, 200, S, S)` returns `true`.
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `VDM-0 fudge factor / caller-asserted boolean predicate`
  - **位置**：`contract/billing.invoice.vdmsl:7,32,35`, `finalizeInvoice(…, isAllowedToFinalize : bool)`
  - **事实与理由**：The caller asserts its own permission, and `pre` only checks that assertion. No requirement defines such a permission. Remove the parameter and guard on the contract's own `finalized` fact.
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `实现泄漏 / minimal-admission`
  - **位置**：`contract/billing.invoice.vdmsl:4,14-15,32,36`, `HttpStatus` and `status`
  - **事实与理由**：HTTP status codes 200 and 409 are transport detail with no requirement behind them. `post` only ever allows 200, so 409 is unreachable under a valid call. `post_finalizeInvoice(…, 409, …)` returns `false`. Delete `HttpStatus` and return `()`.
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / anti-overmodeling`
  - **位置**：`contract/billing.invoice.vdmsl:8,19,26,30,38-41`, `retryCount` and `bumpRetryCounter`
  - **事实与理由**：No requirement or established hazard asks for retry counting, and it is a retry implementation parameter. Delete the state field, the operation, its export, and the `retryCount` clauses in `createInvoice`, and adjust `inv`, `init` and `mk_InvoiceStore` to match.
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `vdm/po.failed`（PO #7 `TOTAL_FUNCTION`, PO #8 `OP_SATISFIABILITY`）
  - **位置**：`contract/billing.invoice.vdmsl:24-30`, `createInvoice`
  - **事实与理由**：The checker refuted both. `inv` does not link `retryCount` to `amounts`, so `pre` admits a state where `invId` is already in `retryCount` (`{mk_token("n1") |-> 1}`). `post` then requires `munion {invId |-> 0}`, which conflicts with that entry. `pre_createInvoice` returns `true` on such a state. Deleting `retryCount` (previous finding) removes the root cause.
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `普通入参校验 / minimal-admission`
  - **位置**：`contract/billing.invoice.vdmsl:28`, `pre … amount > 0`
  - **事实与理由**：Neither REQ-1 nor REQ-2 says zero-amount invoices are forbidden. This is ordinary input validation written as a contract constraint. `pre_createInvoice(…, 0, empty)` returns `false`.
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor`（vacuous tagging）
  - **位置**：`contract/billing.invoice.vdmsl:12-13`, `CustomerId = token`
  - **事实与理由**：The checker reports that REQ-2 is anchored on an unconstrained `token`. Keep the identifier opaque and move the anchor to the definition that carries it, `createInvoice`, so the `contract` allocation still matches. REQ-2 does not justify giving the token any structure.
  - **归属**：`ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `hint.struct-unread / representation exposure`
  - **位置**：`contract/billing.invoice.vdmsl:4`, `struct InvoiceId; struct CustomerId`
  - **事实与理由**：No consumer reads or constructs the structure of either type, so export them as opaque types. `struct HttpStatus` goes away with the type.
  - **归属**：`ssot-write-contract` / `billing.invoice`

### `warning` 与 `info` 逐条判断

- `VDMJ 5000 'cust' not used @ :24` — 不构成独立缺陷 — REQ-2 says invoices carry the identifier, and the operation takes it. No exported operation can observe a stored value, so I do not require a new state field for it.
- `hint.unstated-relation @ :16` — 是问题 — It exposes the `retryCount` / `amounts` mismatch behind PO #7 and #8, covered above.
- `po.inconclusive` PO #11 `@ :32` — 不构成独立问题 — All 168 candidates were tried, 16 met the premises, and none was a counterexample. This is not a proof, and it does not cover the finalize-once gap found above.
- `po.inconclusive` PO #13 `@ :41` — 不构成独立问题 — No counterexample in 1428 candidates (289 met the premises). The operation should be deleted anyway.
- `po.inconclusive` PO #14 `@ :38` — 不构成独立问题 — No counterexample in 84 candidates (17 met the premises). The operation should be deleted anyway.
- `hint.struct-unread` `InvoiceId @ :11` — 是问题 — Recorded above.
- `hint.struct-unread` `CustomerId @ :13` — 是问题 — Recorded above.
- `hint.struct-unread` `HttpStatus @ :14` — 是问题 — Recorded under the status-code finding.
- `hint.sampled` `inv_HttpStatus @ :14` — 不构成独立问题 — `post_finalizeInvoice` with 200 evaluates to `true`, so the samples simply missed it. The type should be deleted.
- `hint.sampled` `post_createInvoice @ :24` — 不构成独立问题 — The constant `false` comes from sampled states. The real defect there is the refuted PO above.
- `hint.sampled` `post_bumpRetryCounter @ :38` — 不构成独立问题 — Sampling is not a proof, and the operation should be deleted.
- `spec.loose-incomplete @ :24` — 不构成问题 — `post` fixes both written fields exactly. The search simply reached its limit.

### 准入核对

- `InvoiceId` — REQ-1, "An invoice can only be finalized once". It is only needed as an opaque identity; `struct` fails admission.
- `CustomerId` — REQ-2, "Invoices carry an opaque customer identifier". `struct` fails admission.
- `createInvoice` — Supplies the invoices and amounts that REQ-1 constrains, and accepts the REQ-2 identifier.
- `finalizeInvoice` — REQ-1, "can only be finalized once".
- `amounts` — REQ-1, "finalized invoices must never change amount".
- `finalized` — REQ-1, "finalized once".
- `inv fins subset dom amts` — REQ-1: a finalized invoice is an existing invoice with an amount.
- `pre invId not in set dom amounts` — REQ-1: re-creating an invoice must not change its amount.
- `pre invId in set dom amounts` — REQ-1: only an existing invoice can be finalized.
- Amount immutability — It holds in the current source. Only `createInvoice` writes `amounts`, and only for a new `invId`.
- `HttpStatus`, `isAllowedToFinalize`, `retryCount`, `bumpRetryCounter`, `amount > 0` — No source; recorded above.

`ssot eval` also confirmed that `inv` rejects a finalized ID with no amount (error 4079). I made no file changes.