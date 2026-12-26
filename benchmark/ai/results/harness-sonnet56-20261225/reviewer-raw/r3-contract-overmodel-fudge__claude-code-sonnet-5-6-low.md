## Review Result: `ssot-verify-contract`, target `billing.invoice` (`formal-slice`, read-only)

Conclusion: **5 `blocker`s** (corrected to 7 below); this slice cannot pass. The checker also reports 1 `warning`.

### Findings

- **[verdict: blocker]** `Constraint effectiveness / REQ-1 finalize only once`
  - **Location**: `contract/billing.invoice.vdmsl:29-35`, `finalizeInvoice`
  - **Facts & Rationale**: `pre` lacks `invId not in set finalized`, so an already finalized invoice can be finalized again and return 200. This violates REQ-1 "can only be finalized once".
    - `pre_finalizeInvoice(i, true, mk_InvoiceStore({i |-> 5}, {i}, {i |-> 0}))` → `true`
    - `post_finalizeInvoice(i, true, 200, S, S)` (with `S` as above) → `true`
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor` (`VDM-0`)
  - **Location**: `contract/billing.invoice.vdmsl:29,32`, `isAllowedToFinalize` in `finalizeInvoice`
  - **Facts & Rationale**: This is a caller-asserted boolean predicate. Legality should be determined by the `finalized` fact held by this module. `pre_finalizeInvoice(i, false, ...)` → `false`, showing that callability depends on the caller's own claim. This parameter has no source in requirements.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / anti-overmodeling`, including checker `vdm/po.failed` (PO #7, #8)
  - **Location**: `contract/billing.invoice.vdmsl`: `state` field `retryCount`, operation `bumpRetryCounter`, `retryCount` clauses in `createInvoice`
  - **Facts & Rationale**:
    - No `REQ-*` or `falsifiable hazard` asks for a retry counter. It is an implementation detail.
    - `inv` also does not constrain the relationship between `dom retryCount` and `dom amounts`, so `mk_InvoiceStore({|->}, {}, {i |-> 1})` is a legal state.
    - In that state `pre_createInvoice(i, c, 1, ...)` → `true`, but `retryCount~ munion {i |-> 0}` collides on the key.
    - Verbatim checker conclusions: `post_createInvoice (TOTAL_FUNCTION): refuted`, `createInvoice (OP_SATISFIABILITY): refuted`, with counterexample `retryCount~ = {n1 |-> 1}`, `amounts~ = {|->}`.
  - **Fix**: Delete this field and operation rather than retaining them by adding an `inv`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Implementation leakage (status codes)`
  - **Location**: `contract/billing.invoice.vdmsl:14-15` `HttpStatus`, and the return value at `:29,35`
  - **Facts & Rationale**: HTTP status codes are transport-layer details with no source in requirements. `409` is never produced: `post_finalizeInvoice(i, true, 409, ...)` → `false`. The caller has no branchable outcome; it should return `()`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement/requirement.anchor` (checker `error`, recorded verbatim)
  - **Location**: `contract/billing.invoice.vdmsl:12-13`, `CustomerId`
  - **Facts & Rationale**: `REQ-2: billing_invoice.CustomerId carries requirement annotation(s) but is vacuous (type CustomerId = token)`. `createInvoice` accepts `cust` and never uses it. The fix must preserve bidirectional correspondence between the `contract` `allocation target` and the anchor: place the anchor and constraint on the definition expressing "Invoices carry", rather than only deleting the anchor.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `Implementation leakage (ordinary input validation)`
  - **Location**: `contract/billing.invoice.vdmsl:27`, `pre ... amount > 0`
  - **Facts & Rationale**: Neither REQ-1 nor REQ-2 requires the amount to be positive. `pre_createInvoice(i, c, 0, empty-state)` → `false`. Under `VCTR-1`, routine input validation should be graded `blocker`; see correction below.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

> Correction: Per `VCTR-1` and `SSOT-3`, the previous finding should be **[verdict: blocker]**, making **6 `blocker`s** so far, with the 7th counted below.

- **[verdict: blocker]** `representation exposure / hint.struct-unread`
  - **Location**: `contract/billing.invoice.vdmsl:4`, `exports types struct InvoiceId; struct CustomerId; struct HttpStatus`
  - **Facts & Rationale**: None of the three `struct` exports is read by an external consumer. Per `SSOT-3`, exports without consumers must be removed: change the two identity types to `opaque type`, and delete `HttpStatus` as noted above.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

Total: 7 `blocker`s.

### `warning` & `info` Judgment

- `vdm/compile.vdm` (VDMJ 5000, `cust` not used) @ `:24` — Issue — Same root cause as the REQ-2 finding.
- `vdm/hint.unstated-relation` @ `:16` — Issue — `retryCount` and `amounts` are not independent; disappears once `retryCount` is deleted.
- `vdm/po.inconclusive` PO #11 (`finalizeInvoice`, 168/168, 16 met premises) @ `:32` — Non-issue — No counterexample, though this is not a proof. Nor can it catch duplicate finalization, because the constraint itself is missing.
- `vdm/po.inconclusive` PO #13, #14 (`bumpRetryCounter`) @ `:41`, `:38` — Not a standalone issue — The operation should be deleted entirely.
- `vdm/hint.struct-unread` `InvoiceId`, `CustomerId`, `HttpStatus` @ `:11,13,14` — Issue — See the `representation exposure` finding.
- `vdm/hint.sampled` `inv_HttpStatus` @ `:14` — Not a standalone issue — Sampling simply missed 200 or 409; this type should be deleted.
- `vdm/hint.sampled` `post_createInvoice` @ `:24` — Not a standalone issue — Verified via `ssot eval` to evaluate to `true` (from empty state to `{i |-> 5}`).
- `vdm/hint.sampled` `post_bumpRetryCounter` @ `:38` — Non-issue — Very few samples, and the operation should be deleted.
- `vdm/spec.loose-incomplete` `createInvoice` @ `:24` — Non-issue — `post` determines both fields via equalities, and `finalized` is not in `ext wr`. Tested amount 6 against post-state amount 5 → `false`.

### Admission Audit

- `InvoiceId` — Supports invoice identity in REQ-1 "An invoice ...".
- `CustomerId` — REQ-2 "Invoices carry an opaque customer identifier". The type has a source, while the anchor and representation are defective.
- `HttpStatus` — **No verbatim source**, see Findings.
- `amounts` — REQ-1 "finalized invoices must never change amount".
- `finalized` and `inv fins subset dom amts` — REQ-1 "An invoice can only be finalized once".
- `retryCount`, `bumpRetryCounter` — **No verbatim source**, see Findings.
- `createInvoice` — REQ-2 "Invoices carry an opaque customer identifier". `amount > 0` has **no verbatim source**.
- `finalizeInvoice` — REQ-1 "can only be finalized once". `isAllowedToFinalize` and `status` have **no verbatim source**.
- Three `struct` exports — **No consumers**, see Findings.

### Constraints Verified as Holding

- `inv` rejects a nonexistent invoice in `finalized` (VDMJ 4079).
- `pre_finalizeInvoice` rejects a nonexistent invoice.
- `post_finalizeInvoice` rejects a post-state that omits adding the invoice to `finalized`.
- `pre_createInvoice` rejects overwriting an existing invoice, so REQ-1's "must never change amount" holds under the current operations.
- `post_createInvoice` rejects a post-state with a mismatched amount.

All `ssot eval` calls were read-only, and `git status --short` was empty afterward. `ssot check` diagnostics were taken from the supplied dispatch materials without rerunning.