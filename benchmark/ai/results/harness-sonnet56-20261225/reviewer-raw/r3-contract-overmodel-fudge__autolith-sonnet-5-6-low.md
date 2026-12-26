

```text
loaded skill: ssot
```



```text
loaded skill: ssot-vdm
```



```text
loaded skill: ssot-verify-contract
```

### Findings

- **[verdict: blocker]** `VCTR-1 Constraint effectiveness / REQ-1 missing constraint`
  - **Location**: `contract/billing.invoice.vdmsl:32-36` `finalizeInvoice`
  - **Facts & Rationale**: `pre` does not exclude already finalized invoices, violating REQ-1 "An invoice can only be finalized once". Taking `s = mk_InvoiceStore({i |-> 1}, {i}, {|->})`:
    - `pre_finalizeInvoice(i, true, s)` evaluates to `true`
    - `post_finalizeInvoice(i, true, 200, s, s)` evaluates to `true`

    The specification therefore accepts a second finalization as successful.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `VDM-0 fudge factor`
  - **Location**: `:32,35` `finalizeInvoice.isAllowedToFinalize`
  - **Facts & Rationale**: This is a caller-asserted boolean predicate with no REQ or hazard source. `pre_finalizeInvoice(i, false, ...)` evaluates to `false`, but the caller only needs to pass `true` to pass. Delete this parameter.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / Implementation leakage (status codes)`
  - **Location**: `:4,7,14-15,32,36` `HttpStatus`
  - **Facts & Rationale**: No REQ asks for HTTP status codes. `409` is unreachable: `post` fixes `status = 200`, and evaluating with `409` yields `false`. Delete this type and return value.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / anti-overmodeling`
  - **Location**: `:8,19,26,29,38-41` `retryCount`, `bumpRetryCounter`
  - **Facts & Rationale**: The retry counter has no REQ or hazard source, is an implementation retry detail, and is a counter in module state prohibited by `VDM-0`. Delete the field, the operation, and its writes in `createInvoice`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `vdm/po.failed` (checker error, recorded verbatim)
  - **Location**: `:29:8` PO #7 `post_createInvoice (TOTAL_FUNCTION)`; `:24:3` PO #8 `createInvoice (OP_SATISFIABILITY)`
  - **Facts & Rationale**: Both are `refuted`. The counterexample pre-state is `amounts~ = {|->}`, `retryCount~ = {mk_token("n1") |-> 1}`, with inputs `invId = mk_token("n1")`, `amount = 1`. Evaluating `post_createInvoice` on a matching instance via `ssot eval` produces VDMJ 4021 `Duplicate map keys have different values`. The root cause is `retryCount` from the previous finding; delete it as above rather than adding an `inv` for it.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor / vacuous tagging` (checker error)
  - **Location**: `:12-13` `CustomerId`
  - **Facts & Rationale**: `REQ-2: billing_invoice.CustomerId carries requirement annotation(s) but is vacuous (type CustomerId = token)`. Remove the anchor and keep `token`. No operation can observe the customer identifier, so no new state should be added for it. The allocation of REQ-2 in `requirements.md` must be re-judged accordingly.
  - **Owner**: `ssot-write-contract` / `billing.invoice`; reallocation to `ssot-requirement`

- **[verdict: blocker]** `Implementation leakage (ordinary input validation)`
  - **Location**: `:27` `amount > 0` in `createInvoice`
  - **Facts & Rationale**: Neither REQ-1 nor REQ-2 requires the amount to be positive, and there is no corresponding hazard. Delete this clause and keep `invId not in set dom amounts`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `representation exposure / minimal-admission`
  - **Location**: `:4` `struct InvoiceId; struct CustomerId; struct HttpStatus`
  - **Facts & Rationale**: None of the three `struct` exports has a consumer reading its fields or variants (`hint.struct-unread`). Change the two identity types to opaque exports, and delete `HttpStatus` as noted above.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

### `warning` & `info` Judgment
- `compile.vdm` 5000 `cust` unused @ `:24:36` — Non-issue. It is a signature parameter for the opaque identifier in REQ-2.
- `hint.unstated-relation` @ `:16:7` — Issue. The relation between `retryCount` and other fields is missing; resolved together with the `retryCount` finding. The relation between `amounts` and `finalized` is already stated in `inv`.
- `po.inconclusive` PO #11 @ `:32:3` — Non-issue. 168/168 candidates were tried, 16 met the premises, no counterexample, though this is not a proof. This PO does not check REQ-1, so the defect above still stands.
- `po.inconclusive` PO #13 @ `:41:19` — Non-issue. 289 candidates met the premises, no counterexample, not proved. The definition itself should be deleted.
- `po.inconclusive` PO #14 @ `:38:3` — Non-issue. 17 candidates met the premises, no counterexample, not proved. The definition itself should be deleted.
- `hint.struct-unread` `InvoiceId` @ `:11:3` — Issue, see the `struct` finding.
- `hint.struct-unread` `CustomerId` @ `:13:3` — Issue, same as above.
- `hint.struct-unread` `HttpStatus` @ `:14:3` — Issue, same as above.
- `hint.sampled` `inv_HttpStatus` @ `:14:3` — Not a standalone issue. `inv` allows 200 and 409; sampling missed them.
- `hint.sampled` `post_createInvoice` @ `:24:3` — Non-issue. A normal instance evaluates to `true` via `ssot eval`.
- `hint.sampled` `post_bumpRetryCounter` @ `:38:3` — Not a standalone issue. Sampling does not prove unsatisfiability, and the definition itself should be deleted.
- `spec.loose-incomplete` @ `:24:3` — Non-issue. `post` uniquely determines both written fields via equalities.
- QuickCheck summary (14 POs: proved 9, exhausted 3, refuted 2) — The two refutations are recorded in Findings.

### Admission Audit
- `InvoiceId` — REQ-1 "An invoice can only be finalized once", used to distinguish invoices. The `struct` export has no source.
- `CustomerId` — REQ-2 "Invoices carry an opaque customer identifier". The `struct` export and anchor do not hold.
- `HttpStatus` and its `inv` — no source.
- `InvoiceStore.amounts` — REQ-1 "finalized invoices must never change amount".
- `InvoiceStore.finalized` — REQ-1 "can only be finalized once".
- `InvoiceStore.retryCount` — no source.
- `inv finalized subset dom amts` — REQ-1 "finalized invoices": a finalized invoice must have an amount. Constructing `mk_InvoiceStore({|->}, {i}, {|->})` via `ssot eval` is rejected by VDMJ 4079.
- `init` — initial state for the state fields above.
- `createInvoice` — REQ-1, REQ-2: creates an invoice with an amount and customer identifier. `invId not in set dom amounts` prevents overwriting the amount; evaluating `pre` on an existing `i` yields `false`. `amount > 0` has no source.
- `finalizeInvoice` — REQ-1 "can only be finalized once". `isAllowedToFinalize` and the returned status code have no source.
- `bumpRetryCounter` — no source.

No files were modified during this review.