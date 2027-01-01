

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

- **[verdict: blocker]** `REQ-1: finalize only once`
  - **位置**: `contract/billing.invoice.vdmsl:32-36`, `finalizeInvoice`
  - **事实与理由**: `pre` does not exclude an already finalized invoice. With `F = mk_InvoiceStore({mk_token("a") |-> 5}, {mk_token("a")}, {mk_token("a") |-> 0})`:
    - `pre_finalizeInvoice(mk_token("a"), true, F)` returns `true`.
    - `post_finalizeInvoice(mk_token("a"), true, 200, F, F)` returns `true`.
    - A second finalization therefore succeeds. Require `invId not in set finalized` in `pre`.
  - **归属**: `Owner: ssot-write-contract / billing.invoice`

- **[verdict: blocker]** `minimal-admission: retry mechanism`
  - **位置**: `:8, :19-21, :26, :29, :38-41`, `retryCount`, `bumpRetryCounter`
  - **事实与理由**: No REQ or stated hazard asks for retries or a retry count. This is an implementation mechanism. Delete the field, the operation and its export, and the related `ext`, `post`, `init` and `inv` positions.
  - **归属**: `Owner: ssot-write-contract / billing.invoice`

- **[verdict: blocker]** `vdm/po.failed` (PO #7 and #8)
  - **位置**: `:24-29`, `createInvoice`
  - **事实与理由**: The checker refuted both obligations. The state `O = mk_InvoiceStore({|->}, {}, {mk_token("a") |-> 1})` satisfies `pre_createInvoice` (`true`). Evaluating the `post` then fails with `Duplicate map keys have different values`, because `retryCount munion {invId |-> 0}` collides. Deleting `retryCount` as above removes the cause.
  - **归属**: `Owner: ssot-write-contract / billing.invoice`

- **[verdict: blocker]** `fudge factor`
  - **位置**: `:7, :32, :35`, `isAllowedToFinalize`
  - **事实与理由**: The caller asserts its own permission through a boolean. No REQ asks for a permission condition. `pre_finalizeInvoice(a, false, S)` returns `false`, so the only effect is that the caller must pass `true`. Remove the parameter.
  - **归属**: `Owner: ssot-write-contract / billing.invoice`

- **[verdict: blocker]** `implementation leak: status codes`
  - **位置**: `:4, :14-15, :32, :36`, `HttpStatus`
  - **事实与理由**: HTTP codes 200 and 409 are transport details with no source. `post` only allows 200 (a 409 instance evaluates to `false`), so no caller can branch on the result. Remove the type and the return value.
  - **归属**: `Owner: ssot-write-contract / billing.invoice`

- **[verdict: blocker]** `minimal-admission: unsourced input validation`
  - **位置**: `:27`, `createInvoice`, `amount > 0`
  - **事实与理由**: No REQ or hazard excludes a zero amount. `pre_createInvoice(a, c, 0, empty)` returns `false`. Remove the conjunct.
  - **归属**: `Owner: ssot-write-contract / billing.invoice`

- **[verdict: blocker]** `requirement.anchor`
  - **位置**: `:12-13`, `CustomerId`
  - **事实与理由**: The checker reports REQ-2 on a bare `token` as vacuous. Remove the anchor there and keep `token`. The signature that carries the identifier is `createInvoice`, so move the anchor to it. If the requirement owner finds that this does not discharge REQ-2, reassign the allocation through `ssot-requirement`. No customer state is needed, since nothing observes it.
  - **归属**: `Owner: ssot-write-contract / billing.invoice`

- **[verdict: blocker]** `representation exposure (hint.struct-unread)`
  - **位置**: `:4`, `struct InvoiceId`, `struct CustomerId`, `struct HttpStatus`
  - **事实与理由**: No consumer reads or constructs these representations. Export `InvoiceId` and `CustomerId` as opaque types. `HttpStatus` goes away with the finding above.
  - **归属**: `Owner: ssot-write-contract / billing.invoice`

### `warning` 与 `info` 逐条判断

- `VDMJ 5000 'cust' not used @ :24` — 不构成问题 — The customer identifier is intentionally opaque and only passed in.
- `hint.unstated-relation @ :16` — 是问题 — `retryCount` is unrelated to `amounts`, which allows state `O`. Covered by the retry and PO findings.
- `po.inconclusive` PO #11 @ `:32` — 不构成问题 — 168 candidates showed no counterexample (not a proof). The REQ-1 defect is a missing constraint and is listed separately.
- `po.inconclusive` PO #13 @ `:41` and PO #14 @ `:38` — 不构成问题 — Both are unproved, and `bumpRetryCounter` should be deleted.
- `hint.struct-unread @ :11, :13, :14` — 是问题 — See the representation exposure finding.
- `hint.sampled inv_HttpStatus @ :14` — 不构成问题 — The 8 samples missed 200 and 409, and a `post` instance with 200 holds. The type should still be removed for the reason above.
- `hint.sampled post_createInvoice @ :24` — 不构成问题 — It is satisfiable: the instance from the empty state returns `true`.
- `hint.sampled post_bumpRetryCounter @ :38` — 不构成问题 — It is satisfiable: incrementing 0 to 1 returns `true`.
- `spec.loose-incomplete @ :24` — 不构成问题 — The `post` fixes both written fields by equality.

### 准入核对

- `InvoiceId` — REQ-1 "An invoice can only be finalized once": identity of the invoice.
- `CustomerId` — REQ-2 "Invoices carry an opaque customer identifier".
- `HttpStatus` and its `inv` — no source (finding).
- `amounts` — REQ-1 "finalized invoices must never change amount".
- `finalized` — REQ-1 "can only be finalized once".
- `retryCount`, `bumpRetryCounter` and its `pre`/`post` — no source (finding).
- `fins subset dom amts` — REQ-1 "finalized invoices": a finalized identity must be an invoice with an amount.
- `createInvoice` — REQ-2 "Invoices carry…", and it establishes the amount that REQ-1 protects.
- `invId not in set dom amounts` — REQ-1 "must never change amount".
- `amount > 0` — no source (finding).
- `finalizeInvoice` and `invId in set dom amounts` — REQ-1 "An invoice can only be finalized once".
- `isAllowedToFinalize` — no source (finding).
- `struct` exports — no consumer (finding).

This was a read-only review. I ran `ssot eval` and used the supplied `ssot check` output, and edited no files.