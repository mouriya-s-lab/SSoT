

```text
loaded skill: ssot
```



```text
loaded skill: ssot-vdm
```



```text
loaded skill: ssot-verify-contract
```

Following the `ssot-reviewer` procedure, I read the slice materials first; next I will test violating instances with `ssot eval` (read-only).### Findings

Verdict: 6 blockers, 1 non-blocking. All findings are in `contract/billing.invoice.vdmsl`.

Shorthand for the `ssot eval <design> billing_invoice '<expr>'` runs below (written out in full when run):
- `i = mk_token("i1")`, `c = mk_token("c1")`
- `S0 = mk_InvoiceStore({|->}, {}, {|->})`
- `S1 = mk_InvoiceStore({i |-> 5}, {}, {i |-> 0})`
- `SF = mk_InvoiceStore({i |-> 5}, {i}, {i |-> 0})`

- **[verdict: blocker]** `REQ-1 missing constraint: finalize once`
  - **Location**: `:32-36 finalizeInvoice`
  - **Facts & Rationale**: REQ-1 says "can only be finalized once", but neither `pre` nor `post` excludes `invId in set finalized`. A second finalization is accepted and reports success.
    - `pre_finalizeInvoice(i, true, SF)` → `true`
    - `post_finalizeInvoice(i, true, 200, SF, SF)` → `true`
    - Fix: add `invId not in set finalized` to `pre`.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor / caller-asserted boolean predicate (VDM-0.3, VDM-2.1)`
  - **Location**: `:32,35 finalizeInvoice(isAllowedToFinalize)`
  - **Facts & Rationale**: The caller decides whether finalization is legal, although the module's own `finalized` state holds that fact.
    - `pre_finalizeInvoice(i, false, S1)` → `false`, so a legal first finalization is refused.
    - `pre_finalizeInvoice(i, true, SF)` → `true`, so a repeat is admitted.
    - Fix: delete the parameter and use the state guard above.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Implementation leakage: HTTP status codes`
  - **Location**: `:14-15 HttpStatus`, `:32,36 finalizeInvoice status`
  - **Facts & Rationale**: 200 and 409 are transport codes with no source in REQ-1 or REQ-2. 409 also has no producer: `post_finalizeInvoice(i, true, 409, SF, SF)` → `false`.
    - Fix: delete `HttpStatus` and its export, and make `finalizeInvoice` return `()`.
    - If a source requires callers to branch on refusal, use a `quote` union result instead.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission / anti-overmodeling: retry counter`, including `vdm/po.failed` ×2
  - **Location**: `:19 retryCount`, `:26,29 createInvoice`, `:38-41 bumpRetryCounter`
  - **Facts & Rationale**: No REQ or `falsifiable hazard` asks for a retry counter. It is an implementation retry detail. It also causes both checker errors:
    - `PO #7 billing_invoice`createInvoice; post_createInvoice (TOTAL_FUNCTION): refuted` (`:29:8`)
    - `PO #8 billing_invoice`createInvoice (OP_SATISFIABILITY): refuted` (`:24:3`)
    - Checker counterexample (core values): `InvoiceStore~ = mk_InvoiceStore({|->}, {}, {mk_token("n1") |-> 1})`, `invId = mk_token("n1")`, `amount = 1`, `InvoiceStore = mk_InvoiceStore({mk_token("n1") |-> 1}, {}, {|->})`
    - The pre-state is legal and passes `pre`, then `retryCount~ munion {invId |-> 0}` hits a duplicate key. Reproduced with `post_createInvoice` on that shape: VDMJ 4021.
    - Fix: delete the field, the operation, its export and the `createInvoice` clauses. Adding an `inv` for `retryCount` would keep the unsourced state.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `REQ-2 missing constraint`, including `requirement/requirement.anchor`
  - **Location**: `:12-13 CustomerId`, `:24-29 createInvoice`
  - **Facts & Rationale**: Checker error: `REQ-2: billing_invoice.CustomerId carries requirement annotation(s) but is vacuous (type CustomerId = token)`.
    - REQ-2 says "Invoices carry an opaque customer identifier", but `cust` is discarded.
    - `post_createInvoice(i, c, 5, S0, S1)` and `post_createInvoice(i, mk_token("c2"), 5, S0, S1)` both → `true`.
    - Fix: keep `CustomerId = token`. Store amount and customer in one `map InvoiceId to <record>`, write both in `createInvoice`'s `post`, and move the `REQ-2` anchor there.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `Implementation leakage / minimal-admission: ordinary input validation`
  - **Location**: `:27 createInvoice pre amount > 0`
  - **Facts & Rationale**: Neither REQ nor any stated hazard restricts the amount to be positive. `pre_createInvoice(i, c, 0, S0)` → `false`.
    - Fix: delete the conjunct.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

- **[verdict: non-blocking]** `representation exposure`
  - **Location**: `:4 exports struct InvoiceId; struct CustomerId`
  - **Facts & Rationale**: No external consumer reads the structure of either identity. Fix: export both as opaque types.
  - **Owner**: `ssot-write-contract` / `billing.invoice`

### `warning` & `info` Judgment

- `compile.vdm` (`cust` not used) @ `:24` - Issue - `cust` is dropped (REQ-2 finding).
- `hint.unstated-relation` @ `:16` - Issue - `retryCount` has no relation to `amounts`, which produces the PO counterexample. `finalized` is already related by `inv`.
- `po.inconclusive` PO #11 @ `:32` - Non-issue - 16 inputs met the premises with no counterexample. It is unproved, and it checks satisfiability only, not REQ-1.
- `po.inconclusive` PO #13 @ `:41` - Non-issue - no counterexample among 289 qualifying inputs. The operation is to be deleted.
- `po.inconclusive` PO #14 @ `:38` - Non-issue - no counterexample among 17 qualifying inputs. The operation is to be deleted.
- `hint.struct-unread InvoiceId` @ `:11` - Issue - non-blocking exposure finding.
- `hint.struct-unread CustomerId` @ `:13` - Issue - same.
- `hint.struct-unread HttpStatus` @ `:14` - Issue - the type is to be deleted.
- `hint.sampled inv_HttpStatus` @ `:14` - Non-issue - sampling missed the two values. `inv_HttpStatus(200)` → `true`.
- `hint.sampled post_createInvoice` @ `:24` - Non-issue - satisfiable: `post_createInvoice(i, c, 5, S0, S1)` → `true`.
- `hint.sampled post_bumpRetryCounter` @ `:38` - Non-issue - satisfiable with a `retryCount` increment from 0 to 1.
- `spec.loose-incomplete createInvoice` @ `:24` - Non-issue - `post` equalities and the frame fix every state field. A post-state with amount 6 for input 5 → `false`.
- `QuickCheck: 14 POs; exhausted=3, proved=9, refuted=2` - Non-issue - summary line. The two refutations are recorded above.

### Admission Audit

- `InvoiceId` - REQ-1 "An invoice can only be finalized once".
- `CustomerId` - REQ-2 "opaque customer identifier".
- `HttpStatus` - no source (finding).
- `amounts` - REQ-1 "must never change amount".
- `finalized` - REQ-1 "finalized once".
- `retryCount` - no source (finding).
- `inv finalized subset dom amounts` - REQ-1 "finalized invoices must never change amount". `mk_InvoiceStore({|->}, {i}, {|->})` is rejected with VDMJ 4079.
- `init` - empty initial store for the admitted fields. Its `retryCount` component goes with that field.
- `createInvoice` - REQ-2 "Invoices carry an opaque customer identifier".
  - `invId not in set dom amounts`: REQ-1 "never change amount". A duplicate on `SF` → `false`.
  - `amount > 0`: no source (finding).
  - `post`: REQ-1 amount. A wrong amount → `false`.
- `finalizeInvoice` - REQ-1 "can only be finalized once".
  - `invId in set dom amounts`: needed to preserve the state `inv`. A missing invoice → `false`.
  - `isAllowedToFinalize`: no source (finding).
  - `post`: leaving `finalized` unchanged on a first finalization → `false`.
- `bumpRetryCounter`, its `pre` and `post` - no source (finding). A missing ID and a no-op update are both rejected.

I used the supplied `ssot check` output and did not rerun it. No files were changed. The module's header comment says it has deliberate benchmark defects. The findings rest on the requirements, skill rules and evaluations above.