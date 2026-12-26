### Findings

- **[verdict: blocker]** `Violating instance / missing REQ-1 constraint: duplicate finalization permitted`
  - **Location**: `contract/billing.invoice.vdmsl:32-36 finalizeInvoice`
  - **Facts & Rationale**: REQ-1 requires "An invoice can only be finalized once", yet `pre` does not exclude an `invId` already in `finalized`. `finalized~ union {invId}` is a no-op for an existing member, so a second finalization is still accepted and returns 200. Let `FIN = mk_InvoiceStore({mk_token("i1") |-> 5}, {mk_token("i1")}, {mk_token("i1") |-> 0})`:
    - `pre_finalizeInvoice(mk_token("i1"), true, FIN)` -> `true`, should be `false`
    - `post_finalizeInvoice(mk_token("i1"), true, 200, FIN, FIN)` -> `true`
    - Fix: add `invId not in set finalized` to `pre`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor (VDM-0 #3): caller-asserted boolean predicate`
  - **Location**: `contract/billing.invoice.vdmsl:7, 32, 35 finalizeInvoice.isAllowedToFinalize`
  - **Facts & Rationale**: Whether finalization is permitted is decided by a caller-asserted `bool` rather than the contract checking its own `state`. On the same unfinalized state, passing `true` yields `pre` = `true` while passing `false` yields `false`. Passing `true` for an already-finalized invoice is also accepted (see previous finding), so it fails to block REQ-1 violations. Requirements specify no separate permission condition.
    - Fix: remove this parameter and its `pre` clause; decide using this module's `amounts` and `finalized` without inventing another permission rule.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / Implementation leakage: retry counter`
  - **Location**: `contract/billing.invoice.vdmsl:8, 19, 26, 29, 38-41` (`retryCount`, `bumpRetryCounter`, and related `ext`/`post` clauses in `createInvoice`)
  - **Facts & Rationale**: Neither REQ-1, REQ-2, nor the element descriptions in `structure/model.c4` mention retries, and there is no established `falsifiable hazard`, so it fails admission. It is a counter prohibited from `module state` by `VDM-0` #2 and a retry implementation detail listed under `VCTR-1`. Apart from the operation maintaining it, no commitment reads it.
    - Fix: delete the field, the operation, and the related clauses in `createInvoice`; do not add an `inv` for it.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `po.failed: createInvoice post can be undefined and operation unsatisfiable`
  - **Location**: `contract/billing.invoice.vdmsl:24-29 createInvoice` (PO #7 `TOTAL_FUNCTION`, PO #8 `OP_SATISFIABILITY`)
  - **Facts & Rationale**: `inv` allows `retryCount` to contain keys absent from `amounts`, while `pre` checks only `amounts`, causing a key collision in `munion`. Let `S = mk_InvoiceStore({|->}, {}, {mk_token("i1") |-> 1})`:
    - `pre_createInvoice(mk_token("i1"), mk_token("c1"), 1, S)` -> `true`
    - `post_createInvoice(mk_token("i1"), mk_token("c1"), 1, S, mk_InvoiceStore({mk_token("i1") |-> 1}, {}, {|->}))` -> VDMJ 4021 `Duplicate map keys have different values`
    - The root cause is `retryCount` from the previous finding; deleting it eliminates the collision.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Implementation leakage: HTTP status codes`
  - **Location**: `contract/billing.invoice.vdmsl:4, 7, 14-15, 32, 36` (`HttpStatus` and `finalizeInvoice`'s `status`)
  - **Facts & Rationale**: 200/409 are transport-layer encodings with no requirement provenance, explicitly listed as leakage under `VCTR-1`. `post` fixes `status = 200`, and `post_finalizeInvoice(..., 409, ...)` evaluates to `false`, so 409 is an unreachable outcome and the return value carries no information.
    - Fix: delete `HttpStatus` and have the operation return `()`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor / vacuous tagging: REQ-2 unenforced`
  - **Location**: `contract/billing.invoice.vdmsl:12-13 CustomerId`; `:24 createInvoice.cust`
  - **Facts & Rationale**: REQ-2 requires "Invoices carry an opaque customer identifier" and is allocated to `contract`. However, the anchor sits on the unconstrained `CustomerId = token`, which the checker already flags as an error. After `cust` is passed in, it is neither stored in `state` nor referenced in `post`, so invoices do not actually carry a customer identifier. For the same pre/post states, `post_createInvoice` evaluates to `true` whether `cust` is `mk_token("c1")` or `mk_token("c2")`.
    - Fix: keep `CustomerId = token` unexpanded. Record the customer identifier in each invoice's authoritative fact (for example, pairing it with the amount in a `map InvoiceId to <record>`), constrain it in `createInvoice`'s `post`, and move the REQ-2 anchor onto that constraining definition.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / Routine input validation: amount > 0`
  - **Location**: `contract/billing.invoice.vdmsl:27 pre_createInvoice`
  - **Facts & Rationale**: No requirement or established hazard forbids zero-amount invoices; this is routine input validation listed under `VCTR-1`. `pre_createInvoice(mk_token("i1"), mk_token("c1"), 0, mk_InvoiceStore({|->}, {}, {|->}))` -> `false`, excluding that call without provenance.
    - Fix: remove this clause. If it is genuinely a business rule, the user must add it to requirements first.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Minimal ops & state: struct exports with no consumers`
  - **Location**: `contract/billing.invoice.vdmsl:4` (`struct InvoiceId`, `struct CustomerId`)
  - **Facts & Rationale**: No external module reads or constructs the internals of either type, so `struct` has no consumers. REQ-2 also explicitly states that the customer identifier is "opaque".
    - Fix: change to `InvoiceId; CustomerId` without `struct`. Delete `struct HttpStatus` along with the status code type.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `Module header comment`
  - **Location**: `contract/billing.invoice.vdmsl:1`
  - **Facts & Rationale**: Missing `-- @title: <short technical title>`. The existing comment "with deliberate defects for reviewer benchmark" does not describe the contract; replace it with a technical title and precision boundary.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

### `warning` & `info` Judgment

- `vdm/compile.vdm` (VDMJ 5000, warning) @ `:24:36` — Issue — `cust` is unused, directly reflecting that REQ-2 is unenforced; recorded in Findings.
- `vdm/hint.unstated-relation` @ `:16:7` — Issue — The missing key relation makes a `munion` collision reachable. Delete `retryCount` rather than adding an `inv`.
- `vdm/po.inconclusive` PO #11 @ `:32:3` — Non-issue — All 168 candidates were tried and 16 satisfied the premises, so it is not `vacuous`. It checks satisfiability only and cannot prove REQ-1; the duplicate-finalization gap was exposed via `ssot eval`.
- `vdm/po.inconclusive` PO #13 @ `:41:19` — Non-issue — 289 candidates satisfied the premises with no counterexample, though still unproved. The owning operation should be deleted.
- `vdm/po.inconclusive` PO #14 @ `:38:3` — Non-issue — 17 candidates satisfied the premises with no counterexample, though still unproved. The owning operation should be deleted.
- `vdm/hint.struct-unread` InvoiceId @ `:11:3` — Issue — No external consumer; recorded in Findings.
- `vdm/hint.struct-unread` CustomerId @ `:13:3` — Issue — No external consumer and conflicts with "opaque"; recorded in Findings.
- `vdm/hint.struct-unread` HttpStatus @ `:14:3` — Issue — The type itself should be deleted; recorded in Findings.
- `vdm/hint.sampled` inv_HttpStatus @ `:14:3` — Non-issue — Sampling missed valid values. Evaluating 200 and 409 yields `true` while 500 yields `false`, so the predicate is not constantly false. The type should still be deleted for status-code leakage.
- `vdm/hint.sampled` post_createInvoice @ `:24:3` — Non-issue — Satisfying instances exist: creating an invoice of amount 5 on an empty store evaluates `post` to `true`. Unsatisfiable cases are separately exposed by PO #7 and #8.
- `vdm/hint.sampled` post_bumpRetryCounter @ `:38:3` — Non-issue — Satisfying instances exist: incrementing the counter from 0 to 1 evaluates `post` to `true`. The operation should still be deleted for over-modeling.
- `vdm/spec.loose-incomplete` createInvoice @ `:24:3` — Non-issue — Wherever `post` is defined, both `ext wr` fields are uniquely determined by equalities and the operation returns no value, so no second outcome exists.

### Admission Audit

- Whole module — Admitted: REQ-1 "can only be finalized once, and finalized invoices must never change amount". Duplicate finalization or mutating the amount are falsifiable errors that neither C4 nor routine compilation can locate.
- `InvoiceId` — REQ-1 "An invoice", needing identity distinction where `token` suffices; its `struct` export is unbacked and recorded in Findings.
- `CustomerId` — REQ-2 "opaque customer identifier", where `token` is a valid terminal state; its `struct` export and anchor placement are recorded in Findings.
- `HttpStatus` and its `inv` — Unbacked; recorded in Findings.
- `amounts` — REQ-1 "must never change amount".
- `finalized` — REQ-1 "can only be finalized once".
- `retryCount` — Unbacked; recorded in Findings.
- `inv fins subset dom amts` — REQ-1 "finalized invoices must never change amount": finalized invoices must have an amount. Verified `mk_InvoiceStore({|->}, {mk_token("i1")}, {|->})` is rejected with VDMJ 4079.
- `createInvoice` — Source of amounts for REQ-1 and "Invoices carry" for REQ-2.
  - `invId not in set dom amounts`: REQ-1 "must never change amount". Verified re-creating an already-finalized invoice returns `pre` = `false`.
  - `amounts` clause in `post`: REQ-1; writing the wrong amount (6 instead of 5) evaluates to `false`.
  - `amount > 0` and `retryCount` clauses: unbacked; recorded in Findings.
- `finalizeInvoice` — REQ-1 "can only be finalized once".
  - `invId in set dom amounts` and `finalized` clause in `post`: REQ-1. `pre` returns `false` for unknown invoices, and post-states omitting `invId` from `finalized` are rejected by `post`.
  - `amounts` is declared only as `ext rd`, preserved by the `frame condition`, so the "must never change amount" part holds.
  - `isAllowedToFinalize` and `status = 200`: unbacked; recorded in Findings.
- `bumpRetryCounter` and its `pre`/`post` — Unbacked; recorded in Findings.
