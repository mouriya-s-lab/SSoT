### Findings

- **[verdict: blocker]** `minimal-admission` / `hint.export` (exported definition has no source or consumer)
  - **Location**: [promo.couponVault.vdmsl](contract/promo.couponVault.vdmsl#L5) export items at lines 5-6, `campaignLabel` at lines 13-15
  - **Facts & Rationale**:
    - `REQ-1` only requires that each coupon code be redeemed at most once and does not mention campaign labels.
    - The C4 description is "Tracks issued and redeemed coupon codes", which likewise makes no mention of it.
    - No module in this design uses it; it only generates the `FnGraph_campaignLabel` type in `.gen/contract.qnt`, which does not count as a consumer. Nor do any materials point to an external caller outside the system.
    - `is not yet specified` itself is valid intentional underspecification; the problem is that this definition and its export have no basis to exist. I am not asking to expand its implementation; the remedy is to delete the definition and its export.
    - If the user can identify a real external caller and its need, this finding is withdrawn and the signature can remain as is.
    - The checker did not emit `hint.export`; this finding comes from manual admission auditing.
  - **Owner**: `ssot-write-contract` / `promo.couponVault`

No other defects were found.

### `warning` & `info` Judgment

- `vdm/po.inconclusive @ :14` (PO #1 `campaignLabel` SUB_TYPE, not run) — Not a standalone issue. Evaluation stops upon reaching `not yet specified`; there is no counterexample, nor is it proved. Whether to keep this function is addressed in Findings above.
- `vdm/po.inconclusive @ :23` (PO #7 `issue` satisfiability, exhausted 92/92, 68 met premises) — Non-issue. No counterexample; finite candidate inputs do not constitute a proof. The post-state of `post_issue` is given by `issued~ union {c}`.
- `vdm/po.inconclusive @ :29` (PO #10 `redeem` satisfiability, exhausted 92/92, 12 met premises) — Non-issue. Non-vacuous and no counterexample, likewise not a proof. `pre` requires `c in set issued`, so adding to `redeemed` preserves `inv`.

`QuickCheck` summary is 10 POs: proved 7, exhausted 2, notRun 1; check result is 0 errors, 0 warnings. This result comes from the diagnostics supplied at dispatch; I did not rerun `ssot check`.

### Admission Audit

- `CouponCode` — `REQ-1` "Each issued coupon code". Keeping `token` is appropriate.
- `issue` — `REQ-1` "Each issued coupon code", establishing the "issued" fact.
- `pre c not in set issued` of `issue` — Prevents issuing the same code twice. `REQ-1`'s "redeemed at most once" does not depend on it because `issue` does not modify `redeemed`; acceptable as interface self-protection and not logged as a finding.
- `post` of `issue` — Same as above; records the issued code.
- `redeem` and its `pre`, `post` — `REQ-1` "can be redeemed at most once".
- `issued` — `REQ-1` "issued coupon code"; observable via callability of `issue` and `redeem`.
- `redeemed` — `REQ-1` "redeemed at most once"; observable via callability of `redeem`.
- `inv red subset iss` — `REQ-1`: only an issued code can be in the redeemed state.
- `init` (two empty sets) — Initial value of the state, satisfies `inv`.
- `campaignLabel` — No verbatim source found, recorded in Findings.

### `ssot eval` Tests

In the table below, `a` stands for `mk_token("a")`.

| Expression | Result |
|---|---|
| `mk_Vault({}, {a})` | Rejected by `inv` (VDMJ 4079, exit code 1) |
| `mk_Vault({a}, {a})` | Valid value |
| `pre_issue(a, mk_Vault({a}, {}))` | `false` |
| `pre_issue(a, mk_Vault({}, {}))` | `true` |
| `post_issue(a, mk_Vault({}, {}), mk_Vault({}, {}))` | `false` |
| `pre_redeem(a, mk_Vault({a}, {a}))` | `false` |
| `pre_redeem(a, mk_Vault({}, {}))` | `false` |
| `pre_redeem(a, mk_Vault({a}, {}))` | `true` |
| `post_redeem(a, mk_Vault({a}, {}), mk_Vault({a}, {}))` | `false` |
| `post_redeem(a, mk_Vault({a}, {}), mk_Vault({a}, {a}))` | `true` |

Both operations have only one `ext wr` field and no `or` branches, and `post` specifies the change to that field. No files were modified during this review.