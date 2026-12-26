Review conclusion: `billing.invoice` **does not pass**, with 7 blockers. The module itself is justified (duplicate finalization under REQ-1 is a falsifiable hazard), but it fails to enforce "can only be finalized once" and includes multiple unsourced items. No files were modified, and file hashes matched before and after `ssot eval`; `ssot check` reused the diagnostics supplied in the task without rerunning.

Shorthand below: `i = mk_token("i1")`, `c = mk_token("c1")`, `E = mk_InvoiceStore({|->}, {}, {|->})`, `F = mk_InvoiceStore({i |-> 5}, {i}, {i |-> 0})` (finalized).

### Findings

- **[verdict: blocker]** `Missing requirement constraint / REQ-1`
  - **Location**: [contract/billing.invoice.vdmsl:35-36](contract/billing.invoice.vdmsl#L35) `finalizeInvoice`
  - **Facts & Rationale**: `pre` does not require `invId not in set finalized`, so an already finalized invoice can be finalized again and return 200, violating "An invoice can only be finalized once".
    - `pre_finalizeInvoice(i, true, F)` → `true`
    - `post_finalizeInvoice(i, true, 200, F, F)` → `true`
  - Fix: add `invId not in set finalized` to `pre`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor (VDM-0 #3)`
  - **Location**: [contract/billing.invoice.vdmsl:32-35](contract/billing.invoice.vdmsl#L32) `isAllowedToFinalize`
  - **Facts & Rationale**: Whether finalization is allowed is decided by a caller-passed boolean. Neither REQ-1 nor REQ-2 has a "permission" condition, nor can it substitute for the missing state guard above: passing `true` on `F` is still admitted.
  - Fix: delete this parameter from the signature, `exports`, and `pre`; do not replace it with another placeholder predicate.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Implementation leakage: status codes`
  - **Location**: [contract/billing.invoice.vdmsl:14-15](contract/billing.invoice.vdmsl#L14) `HttpStatus`; [L32-36](contract/billing.invoice.vdmsl#L32) return value
  - **Facts & Rationale**: 200/409 are transport-layer status codes with no requirement source. `post` fixes `status = 200`, so 409 is never returned: `post_finalizeInvoice(i, true, 409, ...)` → `false`. The caller has no distinguishable branch.
  - Fix: delete `HttpStatus` and its export, have `finalizeInvoice` return `()`, and block repeat finalization via `pre`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Overmodeling: counter and retries (minimal-admission, VDM-0 #2)`, also the root cause of both `vdm/po.failed` errors
  - **Location**: [contract/billing.invoice.vdmsl:19](contract/billing.invoice.vdmsl#L19) `retryCount`; [L26, L29](contract/billing.invoice.vdmsl#L26) writes to it in `createInvoice`; [L38-41](contract/billing.invoice.vdmsl#L38) `bumpRetryCounter`
  - **Facts & Rationale**: The retry counter has no `REQ-*` or hazard source.
    - The checker refuted PO #7 (`TOTAL_FUNCTION` of `post_createInvoice`) and PO #8 (`OP_SATISFIABILITY` of `createInvoice`).
    - The cause is that `inv` allows `retryCount` to contain keys absent from `amounts`. In that case `pre_createInvoice(i, c, 1, mk_InvoiceStore({|->}, {}, {i |-> 1}))` → `true`, while evaluating the corresponding `post` raises VDMJ 4021 (`Duplicate map keys`).
    - The counterexample state is unreachable from `init` via existing operations, yet `inv` admits it.
  - Fix: delete the field, operation, export, and associated `ext`/`post`/`inv`/`init` parts. Do not keep it by adding an `inv`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Implementation leakage: unsourced input validation`
  - **Location**: [contract/billing.invoice.vdmsl:27](contract/billing.invoice.vdmsl#L27) `amount > 0` in `createInvoice`
  - **Facts & Rationale**: REQ-1 only requires that finalized invoices never change amount; it does not require positive amounts. `pre_createInvoice(i, c, 0, E)` → `false`, which blocks zero-amount invoices without requirement support.
  - Fix: delete `amount > 0`. If positive amounts are genuinely a business rule, the user must add a `REQ-*` first.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor: vacuous tagging` (checker error)
  - **Location**: [contract/billing.invoice.vdmsl:12-13](contract/billing.invoice.vdmsl#L12) `CustomerId`
  - **Facts & Rationale**: REQ-2 is attached to a bare `= token` without an `inv`, imposing no constraint. `createInvoice` takes `cust` without recording it, so the contract does not actually enforce "Invoices carry ...". None of the existing operations can observe the customer identifier, so no state or query operation should be added for it.
  - Fix: remove the anchor; temporarily change REQ-2's allocation from `contract` to `unformalized` and hand it to `ssot-requirement` for reallocation.
  - **Owner**: `ssot-write-contract` / `billing.invoice`, reallocation to `ssot-requirement`

- **[verdict: blocker]** `representation exposure: struct exports without a consumer`
  - **Location**: [contract/billing.invoice.vdmsl:4](contract/billing.invoice.vdmsl#L4) `struct InvoiceId`, `struct CustomerId`
  - **Facts & Rationale**: No external VDM or Quint consumer reads or constructs them; pass-through identities should remain opaque.
  - Fix: remove `struct`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `Traceability and module header`
  - **Location**: [contract/billing.invoice.vdmsl:1](contract/billing.invoice.vdmsl#L1), [L24](contract/billing.invoice.vdmsl#L24)
  - **Facts & Rationale**:
    - "must never change amount" is enforced in part by `createInvoice`'s duplicate-ID guard (`pre_createInvoice(i, c, 9, F)` → `false`), yet that declaration carries no REQ-1 anchor.
    - The module header lacks `-- @title:`, and the existing comment describes benchmark process context rather than a technical description. This review did not rely on it as evidence.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

### `warning` & `info` Judgment

- `vdm/compile.vdm` (5000, `cust` unused) @ L24 — Not a standalone item — Root cause is the REQ-2 allocation issue; see the vacuous tagging finding.
- `vdm/hint.unstated-relation` @ L16 — Issue — The missing relation between `retryCount` and `amounts` causes the PO counterexamples; resolve by deleting `retryCount`. The relation between `finalized` and `amounts` is already stated in `inv`.
- `vdm/po.inconclusive` PO #11 @ L32 — Non-issue — Candidate inputs were exhausted, 16 met the premises, no counterexample. This is not a proof, nor does it check "can only be finalized once".
- `vdm/po.inconclusive` PO #13 @ L41 — Not a standalone item — 289 met the premises, no counterexample; the operation should be deleted.
- `vdm/po.inconclusive` PO #14 @ L38 — Not a standalone item — 17 met the premises, no counterexample; same as above.
- `vdm/hint.struct-unread` `InvoiceId` @ L11 — Issue — See the `struct` export finding.
- `vdm/hint.struct-unread` `CustomerId` @ L13 — Issue — Same as above.
- `vdm/hint.struct-unread` `HttpStatus` @ L14 — Issue — The type should be deleted entirely.
- `vdm/hint.sampled` `inv_HttpStatus` @ L14 — Does not indicate unsatisfiability — Both 200 and 409 evaluated to `true`; the type is deleted separately for implementation leakage.
- `vdm/hint.sampled` `post_createInvoice` @ L24 — Does not indicate unsatisfiability — Creating amount 5 from `E` evaluates to `true`; the real conflict is covered by PO #7 and #8.
- `vdm/hint.sampled` `post_bumpRetryCounter` @ L38 — Does not indicate unsatisfiability — Incrementing the count by 1 evaluates to `true`.
- `vdm/spec.loose-incomplete` `createInvoice` @ L24 — Non-issue — `amounts` and `retryCount` are uniquely determined from the pre-state by `post`, and `finalized` is preserved by the frame.
- `QuickCheck` summary (14 POs) — Summary statistics only — The two refutations are recorded in Findings.

### Admission Audit

| Definition | Source |
|---|---|
| Whole module | REQ-1 "can only be finalized once"; duplicate finalization is a hazard C4 cannot localize |
| `createInvoice` | REQ-1 "finalized invoices must never change amount"; it is the source of amounts |
| `finalizeInvoice` | REQ-1 "can only be finalized once" |
| `amounts` | REQ-1 "must never change amount" |
| `finalized` | REQ-1 "finalized once" |
| `InvoiceId` | REQ-1 "An invoice", identity only |
| `CustomerId` | REQ-2 "an opaque customer identifier", identity only |
| `inv`: `fins subset dom amts` | REQ-1 "finalized invoices": the finalized target must be an existing invoice |
| `invId not in set dom amounts` and `amounts` post-state in `createInvoice` | REQ-1 "never change amount" |
| `invId in set dom amounts` and `finalized` post-state in `finalizeInvoice` | REQ-1 |
| `retryCount`, `bumpRetryCounter`, and their constraints | No source, see Findings |
| `isAllowedToFinalize`, `HttpStatus`, `status = 200` | No source, see Findings |
| `amount > 0` | No source, see Findings |
| `struct InvoiceId`, `struct CustomerId` | No consumer, see Findings |