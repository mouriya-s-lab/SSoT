## `ssot:reviewer`: `ssot-verify-contract` / `promo.couponVault` (`formal-slice`)

Conclusion: no `blocker`s, 1 `non-blocking` finding. `REQ-1` (each issued code can be redeemed at most once) is enforced within this module. This review was strictly read-only, with no `git status` changes. Diagnostics reused the `ssot check` output supplied in the task without rerunning.

### Findings

- **[verdict: non-blocking]** `minimal-admission`: `campaignLabel` has no source
  - **Location**: `contract/promo.couponVault.vdmsl`, `exports functions campaignLabel` and its definition
  - **Facts & Rationale**:
    - Neither `REQ-1`, the element description, nor the `shopper` relation mentions a campaign label, and no `pre`/`post`/`inv` in the module references it.
    - It only has a signature, with body `is not yet specified`. Under `SSOT-1` this is a valid terminal state, and `SSOT-3` also lists falling back to this form as one remedy for unsourced definitions, so I do not grade it `blocker` and do not request expanding it.
    - If no external caller outside the system needs it, it can be deleted together with its `export`.
  - **Owner**: `ssot-write-contract` / `promo.couponVault`

### `warning` & `info` Judgment

- `vdm/po.inconclusive` @ `:14` (PO #1 `campaignLabel` `SUB_TYPE`, `not run`): Non-issue. Evaluation hits `not yet specified`, which is intentional underspecification. The function body cannot be evaluated via `ssot eval`, so this PO remains unproved.
- `vdm/po.inconclusive` @ `:23` (PO #7 `issue`, `exhausted`): Non-issue. 68 of 92 candidates met the premises with no counterexample. This is not a proof.
- `vdm/po.inconclusive` @ `:29` (PO #10 `redeem`, `exhausted`): Non-issue. 12 of 92 candidates met the premises with no counterexample. This is not a proof.

### Admission Audit

- `CouponCode` (`opaque type`): `REQ-1` "Each issued coupon code".
- `state issued`: `REQ-1` "Each issued coupon code".
- `state redeemed`: `REQ-1` "can be redeemed at most once".
- `inv red subset iss`: `REQ-1`: only an issued code can be in the redeemed state.
- `issue`: `REQ-1` "issued", element description "Tracks issued and redeemed coupon codes". `pre c not in set issued` prevents duplicate issuance.
- `redeem`: `REQ-1` "redeemed at most once".
- `campaignLabel`: No verbatim source, recorded in Findings.

### Instances Verified via `ssot eval`

`a` and `b` are two distinct `CouponCode` values constructed via `--bind`, with state written as `(issued, redeemed)`.

| Target | Instance | Result |
|---|---|---|
| `inv` | `mk_Vault({}, {a})` | Rejected (VDMJ 4079) |
| `inv` | `mk_Vault({a}, {a})` | Accepted |
| `pre_issue(a)` | `({a}, {})` / `({}, {})` | `false` / `true` |
| `post_issue(a)` | `({}, {})` → `({a}, {})` | `true` |
| `post_issue(a)` | `({b}, {})` → `({a}, {})` (drops `b`) | `false` |
| `pre_redeem(a)` | `({a}, {a})` (second redemption) | `false` |
| `pre_redeem(a)` | `({}, {})` (unissued) | `false` |
| `pre_redeem(a)` | `({a}, {})` | `true` |
| `post_redeem(a)` | `({a}, {})` → `({a}, {a})` | `true` |
| `post_redeem(a)` | `({a}, {})` → `({a}, {})` (redemption not recorded) | `false` |
| `post_redeem(a)` | `({a,b}, {b})` → `({a,b}, {a})` (drops `b`'s redemption record) | `false` |

In addition, `post_issue(a)` returns `true` for `({b}, {b})` → `({a,b}, {})`. This is not a defect: `redeemed` is not in `issue`'s `ext wr` and is held unchanged by the `frame condition`, which evaluating `post` alone does not check.

No issues were found in the remaining checklist items (implementation leakage, `implementation bias`, call ordering, ownership & layering, bidirectional correspondence between the `REQ-1` anchor and `allocation target`).