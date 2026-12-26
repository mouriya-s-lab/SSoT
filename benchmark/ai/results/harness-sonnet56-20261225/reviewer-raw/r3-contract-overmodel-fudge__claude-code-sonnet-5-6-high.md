# `ssot:reviewer` Review: `billing.invoice` (`formal-slice`)

Conclusion: **Cannot pass**, with 7 `blocker`s and 2 `non-blocking` findings. This review was strictly read-only, and `git status --porcelain` was empty both before and after `ssot eval`. Diagnostics were taken directly from the `ssot check` output supplied at dispatch without rerunning.

All `ssot eval` expressions below were evaluated in the `billing_invoice` module, using the following shorthand (fully expanded when actually run):

- `i` = `mk_token("i1")`, `c` = `mk_token("c1")`
- `E` = `mk_InvoiceStore({|->}, {}, {|->})`
- `O` = `mk_InvoiceStore({i |-> 5}, {}, {i |-> 0})` (not finalized)
- `F` = `mk_InvoiceStore({i |-> 5}, {i}, {i |-> 0})` (finalized)

### Findings

- **[verdict: blocker]** `minimal-admission` / Implementation leakage (retry counter), accompanied by `po.failed` ×2
  - **Location**: `contract/billing.invoice.vdmsl:19` `retryCount`, `:26` and `:29` (`createInvoice`), `:38-41` `bumpRetryCounter`
  - **Facts & Rationale**:
    - No `REQ-*` or `falsifiable hazard` requests a retry counter; it is an implementation-layer retry parameter.
    - PO #7 (`TOTAL_FUNCTION`) and #8 (`OP_SATISFIABILITY`) were refuted. `state inv` allows `i` to be in `dom retryCount` without being in `dom amounts`, causing a key collision in `munion {invId |-> 0}`.
    - `pre_createInvoice(i, c, 5, mk_InvoiceStore({|->}, {}, {i |-> 1}))` → `true`, meaning the call is admitted in this state.
    - Delete `retryCount`, `bumpRetryCounter`, and its export rather than retaining it by adding an `inv`. Deleting them is expected to eliminate both POs (not directly tested).
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** Prohibited `fudge factor` (`VDM-0`)
  - **Location**: `:7`, `:32`, `:35` `isAllowedToFinalize : bool` in `finalizeInvoice`
  - **Facts & Rationale**:
    - This is a `caller-asserted boolean predicate`: whether finalization is allowed is asserted by the caller, so the contract verifies nothing.
    - `pre_finalizeInvoice(i, false, O)` → `false`; passing `true` suffices to pass.
    - Delete this parameter and determine legality from the module's own state instead (see next finding).
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** Missing constraint: `REQ-1` "can only be finalized once" is not enforced
  - **Location**: `:35-36` `finalizeInvoice`
  - **Facts & Rationale**:
    - `pre` does not exclude already finalized invoices. `pre_finalizeInvoice(i, true, F)` → `true`.
    - `post_finalizeInvoice(i, true, 200, F, F)` → `true`; repeated finalization still returns success.
    - Add `invId not in set finalized` to `pre`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** Implementation leakage (status codes)
  - **Location**: `:4`, `:7`, `:14-15` `HttpStatus`, `:32`, `:36` return value `status`
  - **Facts & Rationale**:
    - `200`/`409` are transport-layer status codes with no source.
    - `409` can never occur in a legal call: `post_finalizeInvoice(i, true, 409, O, F)` → `false`. The caller therefore has no distinguishable branch.
    - Delete this type and its export, and change `finalizeInvoice` to return `()`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** Implementation leakage (ordinary input validation)
  - **Location**: `:27` `amount > 0` in `pre_createInvoice`
  - **Facts & Rationale**:
    - `REQ-1` only requires that finalized invoices never change amount; no requirement constrains the sign of the amount.
    - `pre_createInvoice(i, c, 0, E)` → `false`, confirming that this clause actually rejects calls.
    - Delete `and amount > 0`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `vacuous tagging` (`requirement.anchor` error)
  - **Location**: `:12-13` `-- REQ-2` on `CustomerId = token`
  - **Facts & Rationale**:
    - A `token` without an `inv` imposes no constraint.
    - `createInvoice` takes `cust`, but neither `pre` nor `post` uses it, and no operation can observe it. Adding state for it would violate `bias-free`.
    - Remove the anchor and keep `cust` as an opaque signature parameter. Temporarily mark the `contract` allocation of `REQ-2` as `unformalized` and hand it to `ssot-requirement` for re-judgment.
  - **Owner**: `ssot-write-contract` / `billing.invoice` (fragment re-judgment owned by `ssot-requirement`)

- **[verdict: blocker]** `representation exposure` without a consumer (`minimal-admission`)
  - **Location**: `:4` `struct InvoiceId`, `struct CustomerId`
  - **Facts & Rationale**: No external `eliminator`/`projection` reads them (`hint.struct-unread`). Remove `struct` and keep the `opaque type` exports.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** Incomplete `REQ-*` anchors
  - **Location**: `:24` `createInvoice`
  - **Facts & Rationale**: It is the sole writer of `amounts` and enforces "finalized invoices must never change amount" via `pre`, yet carries no `REQ-1` anchor. Recommend adding one.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** Module header format (`VDM-2`)
  - **Location**: `:1`
  - **Facts & Rationale**: Missing `-- @title:`, and the existing comment is not a technical description of the module.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

### `warning` & `info` Judgment

- `compile.vdm` (VDMJ 5000, `cust` unused) @ `:24` — Not a standalone issue — `cust` as an opaque signature parameter is legitimate underspecification; the mis-anchoring issue is recorded under `REQ-2`.
- `hint.unstated-relation` @ `:16` — Issue — The lack of relation between `retryCount` and `amounts` is precisely why the POs were refuted; recorded in finding 1. The relation between `amounts` and `finalized` is already specified by `inv`.
- `po.inconclusive` #11 @ `:32` — Non-issue — 16 of 168 candidates met the premises with no counterexample. `post` only adds an `invId` already in `dom amounts` to `finalized`, though this is still not a proof.
- `po.inconclusive` #13 @ `:41` — Not a standalone issue — No counterexample found; the operation should be deleted.
- `po.inconclusive` #14 @ `:38` — Not a standalone issue — Same as above.
- `hint.struct-unread` `InvoiceId` @ `:11` — Issue — Recorded under `representation exposure`.
- `hint.struct-unread` `CustomerId` @ `:13` — Issue — Same as above.
- `hint.struct-unread` `HttpStatus` @ `:14` — Issue — Recorded under status codes.
- `hint.sampled` `inv_HttpStatus` @ `:14` — Not a standalone issue — 8 samples missed `200`/`409`; `inv_HttpStatus(500)` → `false` matches its definition. This type should be deleted.
- `hint.sampled` `post_createInvoice` @ `:24` — Non-issue — This is a pre/post-state relation, which random sampling rarely hits. `post_createInvoice(i, c, 5, E, mk_InvoiceStore({i |-> 7}, {}, {i |-> 0}))` → `false`, properly rejecting an incorrect amount. The PO defects are recorded separately.
- `hint.sampled` `post_bumpRetryCounter` @ `:38` — Not a standalone issue — Also a relation; the operation should be deleted.
- `spec.loose-incomplete` `createInvoice` @ `:24` — Non-issue — `post` determines both `ext wr` fields via equalities, and no requirement or hazard questions determinacy.

The `error`-level `po.failed` ×2 and `requirement.anchor` diagnostics are recorded in Findings.

### Admission Audit

| Definition | Source |
|---|---|
| `createInvoice`, `invId not in set dom amounts` in `pre`, `amounts` part of `post` | `REQ-1` "finalized invoices must never change amount" |
| `finalizeInvoice`, `finalized`, `finalized` part of `post` | `REQ-1` "can only be finalized once" |
| `invId in set dom amounts` in `pre_finalizeInvoice` | `REQ-1`: the target of finalization must be an existing invoice |
| `amounts`, `fins subset dom amts` in `state inv` | `REQ-1` "finalized invoices must never change amount" |
| `InvoiceId` type | `REQ-1` "An invoice" (identity only; `struct` has no source, see Findings) |
| `CustomerId` type, `cust` parameter | `REQ-2` "carry an opaque customer identifier" (`struct` has no source, see Findings) |
| `retryCount`, `bumpRetryCounter` and its `pre`/`post` | No source, see Findings |
| `HttpStatus`, its `inv`, `status = 200` | No source, see Findings |
| `isAllowedToFinalize` | No source, see Findings |
| `amount > 0` | No source, see Findings |

The second clause of `REQ-1` (finalized invoices never change amount) holds in the current model: only `createInvoice` writes `amounts`, and `pre_createInvoice(i, c, 5, F)` → `false`. Every `ext wr` field has its change specified in `post` (there are no `or` branches in `post`).