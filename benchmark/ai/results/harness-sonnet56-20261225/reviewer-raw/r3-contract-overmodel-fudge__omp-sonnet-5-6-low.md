### Findings

- **[verdict: blocker]** `Constraint effectiveness / missing constraint (REQ-1 finalize only once)`
  - **Location**: `contract/billing.invoice.vdmsl:28-33`, `finalizeInvoice`
  - **Facts & Rationale**: `pre` does not exclude `invId in set finalized`. Since `finalized union {invId}` is idempotent, a repeated call is legal and still returns `200`.
    - `pre_finalizeInvoice(mk_token("i"), true, mk_InvoiceStore({mk_token("i") |-> 1}, {mk_token("i")}, {mk_token("i") |-> 0}))` → `true`.
    - With the same state as pre-state and post-state and return value `200`, `post_finalizeInvoice(...)` is also `true`.
    - The requirement demands rejecting a second finalization. Exclude it in `pre`, or provide a requirement-backed outcome distinguishable from success.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor (caller-asserted boolean predicate)`
  - **Location**: `contract/billing.invoice.vdmsl:8,29,32`, `finalizeInvoice.isAllowedToFinalize`
  - **Facts & Rationale**: Whether finalization is permitted is decided by a caller-passed boolean. Passing `true` gets past the guard; it is not a fact held by this module and has no `REQ-*` basis. Passing `false` makes `pre` evaluate to `false`. Delete this parameter and self-protect via the `finalized` state instead.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / anti-overmodeling (retryCount)`
  - **Location**: `contract/billing.invoice.vdmsl:9,19,21-22,26,27,35-38`, `retryCount`, `bumpRetryCounter`
  - **Facts & Rationale**: The retry counter has no `REQ-*`, `falsifiable hazard`, or consumer; it is an implementation parameter and progress counter. It also causes two checker errors:
    - **PO #7 (`createInvoice`, TOTAL_FUNCTION, refuted)**: in the counterexample pre-state `amounts = {|->}`, `retryCount = {n1 |-> 1}`, so `retryCount~ munion {n1 |-> 0}` in `post` hits a key collision.
    - **PO #8 (`createInvoice`, OP_SATISFIABILITY, refuted)**: same counterexample.
    - `pre_createInvoice(mk_token("i"), mk_token("c"), 1, mk_InvoiceStore({|->}, {}, {mk_token("i") |-> 0}))` → `true`, showing `pre` admits this state.
    - Delete the field, the operation, and the corresponding `ext wr` and `post` clauses in `createInvoice`, rather than keeping it by adding an `inv`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Implementation leakage (HTTP status codes)`
  - **Location**: `contract/billing.invoice.vdmsl:8,14-15,28,33`, `HttpStatus`
  - **Facts & Rationale**: Transport-layer status codes leaked into the contract. `409` is permitted by the type (`inv_HttpStatus(409)` → `true`), but `post` fixes the result to `200`, so no call outcome can ever return `409`. Delete `HttpStatus`. Only use a `quote` outcome if callers genuinely need to branch; otherwise return `()`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Implementation leakage (ordinary input validation)`
  - **Location**: `contract/billing.invoice.vdmsl:27`, `amount > 0` in `pre_createInvoice`
  - **Facts & Rationale**: Neither `REQ-1` nor `REQ-2` requires the amount to be positive; this condition has no source. `pre_createInvoice(..., 0, empty-state)` → `false`. Delete this clause.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor / REQ-2 unfulfilled`
  - **Location**: `contract/billing.invoice.vdmsl:12-13` (anchor), `:24-27` (`createInvoice`)
  - **Facts & Rationale**:
    - Checker error: `REQ-2` is attached to an unconstrained `CustomerId = token`.
    - `createInvoice` takes `cust` and discards it (`VDMJ 5000`); invoices in state do not carry the customer identifier.
    - Keeping `token` unexpanded is fine; the issue is that the "invoices carry this identifier" relation is not expressed.
    - Record this relation where invoice facts are held and move the anchor there. If the author concludes no behavioral observer at the contract layer can carry it, remove the anchor and hand off to `ssot-requirement` to re-judge the `contract` allocation.
  - **Owner**: `ssot-write-contract` / `billing.invoice` (hand off to `ssot-requirement` if reallocating)

- **[verdict: blocker]** `minimal-admission / representation exposure`
  - **Location**: `contract/billing.invoice.vdmsl:5`, `struct InvoiceId; struct CustomerId; struct HttpStatus`
  - **Facts & Rationale**: No external consumer reads or constructs these types (`hint.struct-unread`). Change the two identity types to opaque exports without `struct`; delete `HttpStatus` altogether as above.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

### `warning` & `info` Judgment

- `VDMJ 5000 cust not used @ :24` — Issue — See the `REQ-2` finding.
- `hint.unstated-relation @ :16` — Issue — `retryCount` is unrelated to other fields and causes PO #7 and #8; resolve by deleting the field. `finalized subset dom amounts` is already stated, and marking an invoice finalized in an empty state is rejected (`VDMJ 4079`).
- `po.inconclusive` PO #11 @ `:32` — Not a standalone issue — 16 inputs met the premises with no counterexample, though this is not a proof. Repeated finalization is admitted by the specification itself, which satisfiability checking cannot detect.
- `po.inconclusive` PO #13 @ `:41`, PO #14 @ `:38` — Not a standalone issue — Premises are not vacuously empty; the corresponding operation should be deleted entirely.
- `hint.struct-unread` `InvoiceId` @ `:11` — Issue — See the export finding.
- `hint.struct-unread` `CustomerId` @ `:13` — Issue — Same as above.
- `hint.struct-unread` `HttpStatus` @ `:14` — Issue — Same as above.
- `hint.sampled inv_HttpStatus` — Not degenerate — `200` and `409` evaluate to `true`, `201` to `false`. The issue with the type itself is covered by the status-code finding.
- `hint.sampled post_createInvoice` — Non-issue — An instance going from empty state to writing that invoice evaluates to `true`; leaving both pre- and post-state empty evaluates to `false`.
- `hint.sampled post_bumpRetryCounter` — Non-issue — Incrementing 0 → 1 evaluates to `true`, 0 → 0 evaluates to `false`. The operation itself should be deleted.
- `spec.loose-incomplete createInvoice` — Non-issue — The post-state of `amounts` is uniquely determined by `post`. I did not construct a separate dual-outcome witness.

### Admission Audit

- `createInvoice` — Provides the invoice and its amount to be finalized for `REQ-1`, and carries `REQ-2` ("Invoices carry an opaque customer identifier").
- `finalizeInvoice` — `REQ-1`: "An invoice can only be finalized once".
- `bumpRetryCounter`, `retryCount` — No verbatim source, see Findings.
- `amounts` — `REQ-1`: "finalized invoices must never change amount".
- `finalized`, `inv finalized subset dom amounts` — `REQ-1`: "only be finalized once".
- `InvoiceId` — Invoice identity supporting `REQ-1`; `struct` export has no source.
- `CustomerId` — `REQ-2`: "opaque customer identifier"; `struct` export has no source.
- `HttpStatus` and its `inv` — No verbatim source, see Findings.
- `pre invId not in set dom amounts` — `REQ-1` immutable amount: prevents overwriting an existing invoice.
- `pre amount > 0` — No verbatim source, see Findings.
- `isAllowedToFinalize` — No verbatim source, see Findings.

I only ran read-only checks with `ssot eval` and did not modify any files. `ssot check` results were taken from the output supplied in the task without rerunning.