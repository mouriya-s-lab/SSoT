**Verdict: the slice does not pass.** There are blocker findings; the main one is that an already-finalized invoice can be finalized again, contrary to REQ-1. Target: `billing.invoice`, mode `formal-slice`. The review was read-only, and `git status --short` showed no changes. `ssot check` was not rerun; I used the diagnostics you supplied.

Line numbers below refer to [billing.invoice.vdmsl](contract/billing.invoice.vdmsl). In the eval expressions, these abbreviations apply:
- `i` = `mk_token("i")` and `c` = `mk_token("c")`
- `E` = `mk_InvoiceStore({|->}, {}, {|->})`
- `A` = `mk_InvoiceStore({i|->5}, {}, {i|->0})`
- `F` = `mk_InvoiceStore({i|->5}, {i}, {i|->0})`

### Findings

- **[verdict: blocker]** `Missing constraint under REQ-1: finalize only once`
  - **Location**: `:35-36 finalizeInvoice`
  - **Facts & Rationale**: REQ-1 says "can only be finalized once", but `pre` does not require `invId not in set finalized`. `pre_finalizeInvoice(i, true, F)` returns `true`, and `post_finalizeInvoice(i, true, 200, F, F)` also returns `true`. So a second finalization is legal and reports success. The fix is to add `invId not in set finalized` to `pre`; no new rejection variant is needed.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor: caller-asserted boolean predicate (VDM-0.3)`
  - **Location**: `:7, :32, :35 finalizeInvoice.isAllowedToFinalize`
  - **Facts & Rationale**: The caller declares for itself whether finalization is allowed, and no requirement calls for this permission. `pre_finalizeInvoice(i, false, A)` returns `false`, but passing `true` bypasses it. It protects nothing and stands in for the real state condition above. Delete the parameter and do not replace it with an authorization model.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Overmodeling and implementation leak: retry counter`
  - **Location**: `:8, :19, :26, :29, :38-41 retryCount / bumpRetryCounter`
  - **Facts & Rationale**: Neither REQ-1, REQ-2 nor the element description mentions retries. A retry counter is an implementation parameter, and VDM-0.2 forbids counters in state. Delete the field, the operation, its export, and the `retryCount` clauses in `createInvoice`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `vdm/po.failed: PO #7 and PO #8`
  - **Location**: `:24-29 createInvoice`
  - **Facts & Rationale**: The checker refuted both obligations. The state may hold `retryCount(i)=1` while `i` is absent from `amounts`, and then the `munion` with `{i|->0}` conflicts. `post_createInvoice(i, c, 1, mk_InvoiceStore({|->}, {}, {i|->1}), mk_InvoiceStore({i|->1}, {}, {|->}))` fails with VDMJ 4021, `Duplicate map keys have different values`. Deleting `retryCount` removes the cause; do not add an invariant just to keep it.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Implementation leak: HTTP status codes`
  - **Location**: `:4, :7, :14-15, :32, :36 HttpStatus`
  - **Facts & Rationale**: 200 and 409 are transport status codes with no requirement behind them. `post_finalizeInvoice(i, true, 409, A, F)` returns `false`, so 409 is never a permitted result. Delete `HttpStatus` and make `finalizeInvoice` return `()`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Ordinary input validation / minimal-admission`
  - **Location**: `:27 createInvoice, amount > 0`
  - **Facts & Rationale**: No requirement or established hazard requires a positive amount. `pre_createInvoice(i, c, 0, E)` returns `false`. Delete `amount > 0`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor: vacuous tagging`
  - **Location**: `:12-13 CustomerId`; [requirements.md](requirements.md) `:3-4 REQ-2`
  - **Facts & Rationale**: `-- REQ-2` annotates a bare `token` that constrains nothing. The `createInvoice` signature already takes the identifier, and no operation can observe a stored copy. So do not add a state field, and do not just move the anchor to a clause that leaves `cust` unconstrained. Remove the anchor and the `contract` allocation, and have REQ-2 reallocated.
  - **Owner**: `ssot-write-contract` / `billing.invoice` (anchor and allocation); `ssot-requirement` (reallocation)

- **[verdict: blocker]** `Representation exposure without a consumer (VDM-3, minimal-admission)`
  - **Location**: `:4 struct InvoiceId; struct CustomerId`
  - **Facts & Rationale**: No consumer reads or constructs the representation of either identity (`hint.struct-unread`). Export both as opaque types by removing `struct`. `HttpStatus` is removed altogether under the finding above.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `Traceability anchor coverage`
  - **Location**: `:24 createInvoice`
  - **Facts & Rationale**: `invId not in set dom amounts` is what stops an existing (including finalized) invoice's amount being overwritten. That fulfils part of REQ-1, so `createInvoice` should also carry `-- REQ-1`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

### `warning` & `info` Judgment

- `VDMJ 5000 (cust not used) @ :24` — Non-issue — The identifier is opaque and passed in only; storing it to silence the warning would add unobservable state.
- `vdm/hint.unstated-relation @ :16` — Issue — `retryCount` is unrelated to `amounts`, which leads to the refuted POs. Resolved by deleting `retryCount`.
- `vdm/po.inconclusive PO #11 @ :32` — Non-issue — 168/168 candidates tried, 16 met the premises, no counterexample. This is not a proof and does not show the REQ-1 guard is present.
- `vdm/po.inconclusive PO #13 @ :41` — Non-issue — No counterexample (not a proof); the definition should be deleted anyway.
- `vdm/po.inconclusive PO #14 @ :38` — Non-issue — Same reason as PO #13.
- `vdm/hint.struct-unread InvoiceId @ :11` — Issue — Remove `struct` (see findings).
- `vdm/hint.struct-unread CustomerId @ :13` — Issue — Remove `struct` (see findings).
- `vdm/hint.struct-unread HttpStatus @ :14` — Issue — Delete the type (see findings).
- `vdm/hint.sampled inv_HttpStatus @ :14` — Non-issue as a satisfiability concern — `inv_HttpStatus(200)` is `true` and `(201)` is `false`. The type is still a leak.
- `vdm/hint.sampled post_createInvoice @ :24` — Non-issue as a satisfiability concern — The `post` evaluates `true` from `E` to `A` with amount 5. The separate totality defect is covered by PO #7/#8.
- `vdm/hint.sampled post_bumpRetryCounter @ :38` — Non-issue as a satisfiability concern — Incrementing 0 to 1 evaluates `true`. The operation should still be deleted.
- `vdm/spec.loose-incomplete createInvoice @ :24` — Non-issue — `post` fixes both writable fields to a single value.

The three `error` diagnostics (PO #7, PO #8, `requirement.anchor`) are recorded in the findings above.

### Admission Audit

- `createInvoice` and `amounts` — REQ-1 "finalized invoices must never change amount": the amount has to exist and be protected.
- `invId not in set dom amounts` — same REQ-1 text.
- `finalizeInvoice` and `finalized` — REQ-1 "can only be finalized once".
- `inv fins subset dom amts` — REQ-1 "finalized invoices": only an existing invoice can be finalized. `mk_InvoiceStore({|->}, {i}, {|->})` is rejected with VDMJ 4079.
- `invId in set dom amounts` — same basis; `pre_finalizeInvoice(mk_token("x"), true, A)` returns `false`.
- `InvoiceId` — identifies the invoice in REQ-1; opaque export only.
- `CustomerId` — REQ-2 "opaque customer identifier"; an opaque type in the signature only.
- `isAllowedToFinalize`, `HttpStatus`, `retryCount`, `bumpRetryCounter`, `amount > 0`, the `struct` exports — no source found (see findings).

**After the fixes:** rerun `ssot gen` and `ssot check`, then check that a second finalization is rejected.