# Context-Isolated Review: `ssot-verify-contract` / `billing.invoice`

**Result: not passed.** There are 6 blockers and 1 non-blocking finding. The module itself passes admission, because REQ-1 is a real falsifiable requirement on invoice state.

All locations are in `contract/billing.invoice.vdmsl`. In the eval expressions, `N` stands for `mk_token("n1")`.

### Findings

- **[verdict: blocker]** Missing constraint: REQ-1 "An invoice can only be finalized once"
  - **Location**: lines 32–36, `finalizeInvoice`
  - **Facts and reasoning**: `pre` never checks `finalized`, and the set union in `post` hides a repeat. An already finalized invoice can be finalized again and succeed with 200:
    - `pre_finalizeInvoice(N, true, mk_InvoiceStore({N |-> 5}, {N}, {N |-> 0}))` → `true`
    - `post_finalizeInvoice(N, true, 200, mk_InvoiceStore({N |-> 5}, {N}, {N |-> 0}), mk_InvoiceStore({N |-> 5}, {N}, {N |-> 0}))` → `true`
  - **Fix**: require `invId not in set finalized` in `pre`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor`: caller-asserted boolean predicate (VDM-0 rule 3)
  - **Location**: line 32 (parameter `isAllowedToFinalize`), its use in `pre`, and the export signature on line 7
  - **Facts and reasoning**: The caller simply asserts that finalizing is allowed. The flag is not derived from `InvoiceStore`, and no requirement defines such a permission. It also hides the missing once-only check: the repeat call above is accepted because the caller passes `true`.
  - **Fix**: delete the parameter and its conjunct. The REQ-1 condition must come from `finalized`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** Overmodeling and implementation leak: retry counter, including both `po.failed` errors
  - **Location**: line 19 (`retryCount`), lines 24–30 (`createInvoice`), lines 38–41 (`bumpRetryCounter`), and the export on line 8
  - **Facts and reasoning**:
    - No `REQ-*` or falsifiable hazard mentions retries. This is a progress counter in `module state`, which VDM-0 rule 2 forbids.
    - It also causes both checker errors, **PO #7** (TOTAL_FUNCTION) and **PO #8** (OP_SATISFIABILITY). `inv` allows a `retryCount` key with no matching invoice, so the `munion` in `createInvoice` can conflict.
    - `pre_createInvoice(N, mk_token("c1"), 1, mk_InvoiceStore({|->}, {}, {N |-> 1}))` → `true`
    - The matching `post_createInvoice(...)` → VDMJ 4021 `Duplicate map keys have different values`
  - **Fix**: delete `retryCount`, `bumpRetryCounter`, its export, and the related `ext`, `post`, `inv` and `init` parts. Do not add an invariant just to clear the PO errors; deletion removes their cause.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** Implementation leak: HTTP status codes
  - **Location**: lines 14–15 (`HttpStatus`), the `status` result on line 32, `status = 200` in `post`, and the exports on lines 4 and 7
  - **Facts and reasoning**: Transport status codes do not belong in a contract, and no requirement asks for them. The 409 branch is also dead, since `post` forces 200. `post_finalizeInvoice(N, true, 409, …)` → `false`, both for a first finalization and for a repeat.
  - **Fix**: delete `HttpStatus` and return `()`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor`: vacuous REQ-2 tag, and the customer identifier is dropped
  - **Location**: lines 12–13 (`CustomerId`) and line 24 (`cust` in `createInvoice`)
  - **Facts and reasoning**:
    - The checker error stands: REQ-2 is attached to an unconstrained `= token`.
    - REQ-2 says "Invoices carry an opaque customer identifier" and is allocated to `contract`. However, `cust` appears in neither `post` nor `state`, so no definition ties an invoice to its customer. VDMJ 5000 reports the same gap.
    - `CustomerId = token` is correct and should stay opaque.
  - **Fix**: remove the anchor from the type. Put REQ-2 on a definition that actually records the invoice-to-customer association.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** Unsourced input validation: `amount > 0`
  - **Location**: `createInvoice`, `pre` (second conjunct)
  - **Facts and reasoning**: REQ-1 only forbids changing the amount after finalization. No requirement or hazard excludes zero-amount invoices, yet `pre_createInvoice(N, mk_token("c1"), 0, mk_InvoiceStore({|->}, {}, {|->}))` → `false`. The VCTR-1 checklist classes ordinary parameter validation as a blocker.
  - **Fix**: delete the conjunct. Keep `invId not in set dom amounts`, which protects REQ-1.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** Exports and module header
  - **Location**: line 4 (`struct InvoiceId; struct CustomerId`) and line 1 (header comment)
  - **Facts and reasoning**: Both types are bare tokens that are only passed through, and nothing reads their structure, so plain opaque exports are enough. The header lacks the `-- @title:` line and describes the file's review purpose instead of its precision boundary.
  - **Fix**: drop `struct` from both exports and write a short technical title.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

### `warning` and `info` judgments

| Diagnostic | Location | Judgment | Reason |
|---|---|---|---|
| `compile.vdm` (5000, `cust` unused) | 24:36 | Problem | See the REQ-2 finding. |
| `hint.unstated-relation` | 16:7 | Problem | `retryCount` is unsourced. Delete it rather than relate it. `finalized` and `amounts` are already related by `inv`. |
| `po.inconclusive` PO #11 | 32:3 | Not a problem in itself | All 168 candidates were tried and 16 met the premises, so it is not vacuous, but it is not a proof. It tests satisfiability only and does not cover the once-only gap. |
| `po.inconclusive` PO #13, #14 | 41:19, 38:3 | Not a separate problem | 289 and 17 candidates met the premises with no counterexample. Both disappear with `bumpRetryCounter`. |
| `hint.struct-unread` `InvoiceId`, `CustomerId` | 11:3, 13:3 | Problem (non-blocking) | See the exports finding. |
| `hint.struct-unread` `HttpStatus` | 14:3 | Problem | Delete the type. |
| `hint.sampled` `inv_HttpStatus` | 14:3 | Not a separate problem | This is a sampling miss: 409 is accepted and 404 is rejected (VDMJ 4060). The type should still be deleted. |
| `hint.sampled` `post_createInvoice` | 24:3 | Not a problem | It is satisfiable: a normal creation with amount 5 evaluates to `true`. |
| `hint.sampled` `post_bumpRetryCounter` | 38:3 | Not a separate problem | It is satisfiable: 0 → 1 evaluates to `true`. The operation should still be deleted. |
| `spec.loose-incomplete` | 24:3 | Not a problem | `post` fixes both writable fields by equality. Storing 6 for an input of 5 evaluates to `false`. |

### Admission check

| Definition | Source |
|---|---|
| Module `billing_invoice` | REQ-1: "can only be finalized once, and finalized invoices must never change amount" |
| `InvoiceId` | REQ-1: identifies "an invoice". The token is admitted; its `struct` export is not needed. |
| `CustomerId` | REQ-2: "opaque customer identifier". The token is admitted; its `struct` export is not needed. |
| `amounts` | REQ-1: "must never change amount" |
| `finalized` | REQ-1: "finalized once" |
| `inv`: `fins subset dom amts` | REQ-1: a finalized invoice must have an amount to protect. `mk_InvoiceStore({\|->}, {N}, {\|->})` is rejected with VDMJ 4079. |
| `createInvoice` and `invId not in set dom amounts` | REQ-1: establishes the amount and prevents overwriting it. Re-creating a finalized invoice with amount 7 → `pre` is `false`. |
| `finalizeInvoice` and `invId in set dom amounts` | REQ-1: "finalized". An unknown invoice → `pre` is `false`. |
| `createInvoice`: `amount > 0` | **No source**: blocker |
| `isAllowedToFinalize` | **No source**: blocker |
| `HttpStatus`, its `inv`, and `status = 200` | **No source**: blocker |
| `retryCount` and `bumpRetryCounter` | **No source**: blocker |

The amount half of REQ-1 holds. `finalizeInvoice` only reads `amounts`, `bumpRetryCounter` does not write it, and `createInvoice` cannot reuse an existing `InvoiceId`.

### Zero-Findings Verification List

Not applicable, because there are findings.