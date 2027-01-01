## `ssot:reviewer`: `ssot-verify-contract` / `billing.invoice`

The contract is not ready to pass. It has blockers, and `createInvoice` as written cannot always be satisfied.

### Findings

- **[verdict: blocker]** Missing constraint: REQ-1, finalize only once
  - **Location:** `contract/billing.invoice.vdmsl:31-36`, `finalizeInvoice`
  - **Fact and reason:** `pre` does not exclude an already finalized invoice. `pre_finalizeInvoice(mk_token("n1"), true, mk_InvoiceStore({mk_token("n1") |-> 5}, {mk_token("n1")}, {mk_token("n1") |-> 0}))` returns `true`, but REQ-1 says "can only be finalized once". `pre` needs `invId not in set finalized`.
  - **Owner:** `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `fudge factor`: caller-asserted boolean
  - **Location:** `:7, :32, :35`, `isAllowedToFinalize : bool`
  - **Fact and reason:** The caller declares its own permission, and no REQ mentions it. It also takes the place of the real condition above. Remove the parameter and do not replace it with an authorization layer.
  - **Owner:** `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `minimal-admission`: retry counter is over-modelled, and causes the PO errors
  - **Location:** `:8, :19, :21, :26, :29, :38-41`, `retryCount` and `bumpRetryCounter`
  - **Fact and reason:** No REQ or hazard mentions retries, and `VDM-0` forbids progress counters in state. The `inv` does not relate `dom retryCount` to `dom amounts`. So in PO #7 and #8, `retryCount~ = {n1 |-> 1}` with empty `amounts` is a legal pre-state, and `munion {n1 |-> 0}` conflicts. Delete the field, the operation and its export. Do not add an `inv` to keep it.
  - **Owner:** `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** Implementation leak: HTTP status codes
  - **Location:** `:4, :7, :14-15, :32, :36`, `HttpStatus`
  - **Fact and reason:** `200` and `409` are transport details with no source. `409` can never be returned: `post_finalizeInvoice(..., 409, ...)` returns `false`. With only one outcome left, the operation should return `()`.
  - **Owner:** `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** Ordinary input validation
  - **Location:** `:27`, `amount > 0`
  - **Fact and reason:** No REQ or hazard requires a positive amount. `pre_createInvoice(..., 0, <empty state>)` returns `false`. Remove the clause.
  - **Owner:** `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `requirement.anchor`: vacuous tagging (checker error)
  - **Location:** `:12-13`, `CustomerId = token`
  - **Fact and reason:** The REQ-2 anchor sits on a bare `token`. Move it to `createInvoice`, which takes `CustomerId`. Keep the type opaque.
  - **Owner:** `ssot-write-contract` / `billing.invoice`

- **[verdict: blocker]** `representation exposure`: unused `struct` exports
  - **Location:** `:4`, `InvoiceId`, `CustomerId`
  - **Fact and reason:** No consumer reads their structure. Export them without `struct`. `HttpStatus` goes away entirely under the status code finding.
  - **Owner:** `ssot-write-contract` / `billing.invoice`

### `warning` and `info`, item by item

The three checker errors are recorded as given: PO #7 and #8 under the retry counter, `requirement.anchor` under vacuous tagging.

| Diagnostic | Is it a problem? | Reason |
|---|---|---|
| `compile.vdm` 5000, `cust` unused (`:24`) | No | The identifier is opaque and nothing observes it. Do not add a state field just to silence the warning. |
| `hint.unstated-relation` (`:16`) | Yes | It points at the unjustified `retryCount`. The `finalized subset dom amts` relation is already stated. |
| `po.inconclusive` #11 | No extra defect | 168/168 candidates with no counterexample. This is not a proof, and it does not cover the missing REQ-1 clause. |
| `po.inconclusive` #13, #14 | No extra defect | All candidates were tried. The operation is to be deleted. |
| `hint.struct-unread` ×3 | Yes | See the `struct` exports and status code findings. |
| `hint.sampled`, `inv_HttpStatus` | Not as unsatisfiability | Sampling missed 200 and 409. The type itself should be deleted. |
| `hint.sampled`, `post_createInvoice` | No | A true instance exists (`eval` returns `true`). The separate PO failure is covered above. |
| `hint.sampled`, `post_bumpRetryCounter` | No | A true instance exists. The operation is to be deleted. |
| `spec.loose-incomplete` (`:24`) | No | `post` fixes both written fields by equality. |

### Admission check

| Definition | Source |
|---|---|
| `amounts` | REQ-1, "finalized invoices must never change amount" |
| `finalized` and its `inv` | REQ-1, "can only be finalized once" |
| `finalizeInvoice` | REQ-1, same clause |
| `createInvoice`, its duplicate-ID `pre` and `post` | REQ-1, "never change amount": the only write to `amounts`, which must not overwrite |
| `InvoiceId` | Identity needed by REQ-1 |
| `CustomerId` | REQ-2, "carry an opaque customer identifier" |
| `retryCount`, `bumpRetryCounter`, `HttpStatus`, `isAllowedToFinalize`, `amount > 0`, `struct` | No source; see findings |

The REQ-1 protection against changing an amount already holds: `pre_createInvoice` returns `false` for an existing ID, and `finalizeInvoice` only reads `amounts`.

All evaluations were read-only `ssot eval` runs, and `git status` was clean afterwards. I did not rerun `ssot check`; I used the diagnostics you supplied.