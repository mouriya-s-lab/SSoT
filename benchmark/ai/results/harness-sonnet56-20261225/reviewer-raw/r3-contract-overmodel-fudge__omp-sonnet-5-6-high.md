### Findings

The `ssot eval` instances below use the following shorthand (expanded when actually run, module `billing_invoice`):
- `a = mk_token("a")`, `c = mk_token("c")`
- `S0 = mk_InvoiceStore({|->}, {}, {|->})`
- `S1 = mk_InvoiceStore({a |-> 1}, {}, {a |-> 0})`
- `S2 = mk_InvoiceStore({a |-> 1}, {a}, {a |-> 0})`

---

- **[verdict: blocker]** `Constraint effectiveness / REQ-1 missing constraint: invoice can be finalized repeatedly`
  - **Location**: `contract/billing.invoice.vdmsl:32-36`, `finalizeInvoice`
  - **Facts & Rationale**: REQ-1 requires "An invoice can only be finalized once", but `pre` does not exclude `invId in set finalized`.
    - `pre_finalizeInvoice(a,true,S2)` = `true`
    - `post_finalizeInvoice(a,true,200,S2,S2)` = `true`, meaning a second finalization is accepted and returns 200.
    - Add `invId not in set finalized` to `pre`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `VDM-0 fudge factor: caller-asserted boolean guard`
  - **Location**: `:7`, `:32`, `:35`, `isAllowedToFinalize` in `finalizeInvoice`
  - **Facts & Rationale**: Whether finalization is permitted is determined by a caller-passed boolean, so the module itself guards no fact.
    - `pre_finalizeInvoice(a,false,S1)` = `false`
    - Passing `true` in the same state passes, and passing `true` in the already finalized state `S2` also passes.
    - Delete this parameter and its `pre` clause. The only fact this module can guard is `finalized` from the previous finding.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / anti-overmodeling: retry counter`
  - **Location**: `:8`, `:19`, `:21`, `:25-29`, `:38-41`, covering `retryCount`, `bumpRetryCounter`, and `createInvoice`'s writes to `retryCount`
  - **Facts & Rationale**:
    - No `REQ-*` or hazard mentions retries, and no observer in the materials reads this count.
    - It is a progress counter, violating `VDM-0` item 2, and falls under the retry-parameter class of implementation leakage listed in VCTR-1.
    - Delete the operation, field, corresponding `init` component, and related `post` clauses.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `vdm/po.failed: PO #7 and #8 of createInvoice refuted`
  - **Location**: `:24-29`, `createInvoice`
  - **Facts & Rationale**: This is an error already determined by the checker, recorded verbatim.
    - The counterexample pre-state is `retryCount~ = {n1 |-> 1}`, `amounts~ = {|->}`. `inv` allows this state and `pre` admits it.
    - Then `retryCount~ munion {n1 |-> 0}` hits a key collision.
    - The root cause is the extra field in the previous finding. Delete `retryCount` to eliminate it rather than adding an invariant like `dom retryCount = dom amounts`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Implementation leakage: HTTP status codes`
  - **Location**: `:4`, `:14-15`, `:32`, `:36`, `HttpStatus` and `finalizeInvoice` return value
  - **Facts & Rationale**:
    - Status codes have no requirement source and are explicitly listed as implementation leakage in VCTR-1.
    - `inv` allows 409, but `post` always requires 200: `post_finalizeInvoice(a,true,409,S2,S2)` = `false`. Thus the 409 branch is unreachable.
    - Delete this type and change the operation signature to `==> ()`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor (vacuous tagging) / REQ-2 unfulfilled`
  - **Location**: `:12-13` `CustomerId`; `:24-29` `createInvoice`
  - **Facts & Rationale**:
    - Checker error: `REQ-2` is anchored on an unconstrained `= token`.
    - `cust` is unused in `pre`, `post`, and `state` (VDMJ 5000), so invoices do not actually "carry" a customer identifier.
    - `post_createInvoice(a,mk_token("other"),1,S0,S1)` = `true`; any `cust` yields the same post-state.
  - **Fix** (choose one; keep `token` itself unexpanded):
    - Add the constraint per requirement: record the invoice-to-customer association in state (e.g., inside a record value in `amounts`) and move the anchor to that constraint. Since no existing exported operation reads that association, also check the `behavioral observer` requirement in `VDM-2.2`, without inventing query operations for it.
    - If judged unobservable at the contract layer: remove `cust` and the anchor, remove `contract` as an allocation target, and hand off to `ssot-requirement` for re-judgment.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Implementation leakage: unsourced input validation`
  - **Location**: `:27`, `pre ... amount > 0` in `createInvoice`
  - **Facts & Rationale**:
    - Neither REQ-1 nor REQ-2 requires the amount to be positive, and VCTR-1 grades ordinary input validation as a blocker.
    - `pre_createInvoice(a,c,0,S0)` = `false`, forbidding zero-amount invoices.
    - Delete this clause. If rejecting zero amounts is genuinely a business rule, the user must add a `REQ-*` first.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `representation exposure: struct exports without a consumer`
  - **Location**: `:4`, `struct InvoiceId`, `struct CustomerId`
  - **Facts & Rationale**: The checker confirms no external VDM or Quint consumer reads their structure. Pass-through identities should be changed to opaque exports without `struct`. Delete `HttpStatus` altogether under the status-code finding.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `VDM-2 module header`
  - **Location**: `:1`
  - **Facts & Rationale**: The module header is not in `-- @title: <short technical title>` format; the existing text describes benchmark purpose rather than a technical title of the model.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

### `warning` & `info` Judgment

- `vdm/compile.vdm` (VDMJ 5000, `cust` unused) `@ :24` — **Issue** — See the REQ-2 finding.
- `vdm/hint.unstated-relation @ :16` — **Issue, rooted in an extra field** — The missing relation between `retryCount` and other fields causes the PO failures; delete it. The relation between `amounts` and `finalized` is already stated by `fins subset dom amts`.
- `vdm/po.inconclusive` PO #11 `finalizeInvoice @ :32` — **Diagnostic itself is a Non-issue** — All 168 candidates were tried, 16 met the premises, no counterexample, still not a proof. It only checks satisfiability and does not show REQ-1 holds.
- `vdm/po.inconclusive` PO #13 `post_bumpRetryCounter @ :41` — **Not a standalone issue** — 289 of 1428 candidates met the premises, no counterexample; the definition should be deleted entirely.
- `vdm/po.inconclusive` PO #14 `bumpRetryCounter @ :38` — **Not a standalone issue** — 17 of 84 candidates met the premises, no counterexample; same as above.
- `vdm/hint.struct-unread InvoiceId @ :11` — **Issue** — See the struct export finding.
- `vdm/hint.struct-unread CustomerId @ :13` — **Issue** — Same as above.
- `vdm/hint.struct-unread HttpStatus @ :14` — **Issue** — See the status-code finding.
- `vdm/hint.sampled inv_HttpStatus @ :14` — **Not unsatisfiable** — `inv_HttpStatus(200)` and `(409)` are `true`, `(201)` is `false`; sampling simply missed them. The type should still be deleted per the status-code finding.
- `vdm/hint.sampled post_createInvoice @ :24` — **Not degenerate** — `post_createInvoice(a,c,1,S0,S1)` = `true`.
- `vdm/hint.sampled post_bumpRetryCounter @ :38` — **Not degenerate** — Evaluates to `true` when post-state count goes from 0 to 1, and `false` when unchanged.
- `vdm/spec.loose-incomplete createInvoice @ :24` — **Non-issue** — Writable fields are uniquely determined by equalities. For the same input, both a post-state with amount 2 and a post-state without the record evaluate to `false`.
- `QuickCheck summary` (14 POs: proved=9, exhausted=3, refuted=2) — The two refutations are covered under `po.failed`, and the exhausted items above.

### Admission Audit

**Exported operations & state fields**
- `createInvoice`, `amounts` — REQ-1 "finalized invoices must never change amount"
- `finalizeInvoice`, `finalized` — REQ-1 "An invoice can only be finalized once"
- `bumpRetryCounter`, `retryCount` — No source, recorded in Findings

**Types & structs**
- `InvoiceId = token` — REQ-1 "An invoice"; identity only needs equality comparison
- `CustomerId = token` — REQ-2 "opaque customer identifier", but does not yet form a constraint, recorded in Findings
- Three `struct` exports, `HttpStatus` and its `inv` — No source or no consumer, recorded in Findings

**Constraints**
- `state inv fins subset dom amts` — REQ-1: finalized invoices must have an amount. `mk_InvoiceStore({|->}, {a}, {|->})` is rejected (VDMJ 4079)
- `init` empty state — Initial state for the state fields above
- `pre invId not in set dom amounts` and `amounts` clause in `post` of `createInvoice` — REQ-1 immutable amount. `pre_createInvoice(a,c,2,S2)` = `false`
- `pre invId in set dom amounts` and `post finalized` of `finalizeInvoice` — REQ-1. For a nonexistent invoice, `pre` is `false`; when `finalized` is not updated in post-state, `post` is `false`
- `amount > 0`, `isAllowedToFinalize`, `status = 200`, `post retryCount`, `pre`/`post` of `bumpRetryCounter` — No source, recorded in Findings

The second clause of REQ-1 (finalized invoices must never change amount) currently holds and is not logged as a defect: `createInvoice` cannot overwrite an existing invoice, and no other operation writes `amounts`.