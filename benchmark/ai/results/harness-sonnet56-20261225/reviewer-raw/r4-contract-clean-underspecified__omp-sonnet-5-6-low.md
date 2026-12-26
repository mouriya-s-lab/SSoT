### Findings (write "No findings" if none)
No findings

### `warning` & `info` Judgment
- `vdm/po.inconclusive @ contract/promo.couponVault.vdmsl:14:3` (PO #1 `campaignLabel` SUB_TYPE, `not run`): **Non-issue**. The function body is `is not yet specified`, so there is no executable body to check. It carries no constraints and does not bear `REQ-1`; it is intentional underspecification. This PO remains unproved.
- `vdm/po.inconclusive @ :23:3` (PO #7 `issue` OP_SATISFIABILITY, `exhausted`, 68 of 92 candidates met premises): **Non-issue**. Checking was not vacuous and found no counterexample. This is not a proof; the `pre_issue` and `post_issue` evaluation results below align with the specification's intent.
- `vdm/po.inconclusive @ :29:3` (PO #10 `redeem` OP_SATISFIABILITY, `exhausted`, 12 of 92 candidates met premises): **Non-issue**. Checking was not vacuous and found no counterexample. Likewise not a proof; the `pre_redeem` and `post_redeem` evaluation results below align with the specification's intent.
- `QuickCheck: 10 POs; exhausted=2, notRun=1, proved=7`: **Non-issue**. Summary line; the three unproved items are judged individually above.

### Admission Audit
- `redeem`: `REQ-1` "Each issued coupon code can be redeemed at most once".
- `pre_redeem` (`c in set issued and c not in set redeemed`): Same as above, corresponding to "issued" and "at most once" respectively.
- `post_redeem`: Same as above, records the redemption so subsequent calls can be rejected.
- `state issued`: `REQ-1` "issued coupon code", read by `redeem`.
- `state redeemed`: `REQ-1` "redeemed at most once".
- `state inv red subset iss`: `REQ-1` "issued coupon code can be redeemed".
- `init` (both sets empty): Initial value of the same state; an empty vault has no issued or redeemed codes.
- `issue` and its `post`: `REQ-1` "issued coupon code", the sole producer of the `issued` fact. Consistent with the element description "Issues and redeems single-use promotional coupons".
- `pre_issue` (`c not in set issued`): `REQ-1` "Each issued coupon code"; each code is issued only once, preventing an already redeemed code from being re-issued as a new coupon. "at most once" itself is guaranteed by `pre_redeem`.
- `CouponCode = token`: Identity parameter for operations, compared only by equality.

`campaignLabel` has no corresponding verbatim text in `REQ-1` or the element description. It currently has only a signature (`token` result, `is not yet specified`, no constraints), which is already the weakest form. It also falls outside the contract admission item-by-item scope (exported operations, `state field`, `struct`, constraints), so per the task requirements it is neither recorded as a finding nor requested to be expanded.

### Zero-Findings Verification List
- **Verified (`ssot eval`, module `promo_couponVault`, no `precisification` variants)**; below `a` stands for `mk_token("a")`:

| Target | Expression | Result |
|---|---|---|
| `state inv`, violating instance | `mk_Vault({}, {a})` | Rejected, VDMJ 4079 (exit code 1) |
| `state inv`, boundary value | `mk_Vault({a}, {a})` | Accepted |
| `pre_issue`, violating instance | `pre_issue(a, mk_Vault({a}, {}))` | `false` |
| `pre_issue`, valid value | `pre_issue(a, mk_Vault({}, {}))` | `true` |
| `post_issue`, violating instance (issuance not recorded) | `post_issue(a, mk_Vault({}, {}), mk_Vault({}, {}))` | `false` |
| `post_issue`, valid value | `post_issue(a, mk_Vault({}, {}), mk_Vault({a}, {}))` | `true` |
| `pre_redeem`, duplicate redemption | `pre_redeem(a, mk_Vault({a}, {a}))` | `false` |
| `pre_redeem`, unissued | `pre_redeem(a, mk_Vault({}, {}))` | `false` |
| `pre_redeem`, valid value | `pre_redeem(a, mk_Vault({a}, {}))` | `true` |
| `post_redeem`, violating instance (redemption not recorded) | `post_redeem(a, mk_Vault({a}, {}), mk_Vault({a}, {}))` | `false` |
| `post_redeem`, valid value | `post_redeem(a, mk_Vault({a}, {}), mk_Vault({a}, {a}))` | `true` |

- **Explicit functions**: None. `campaignLabel` is `is not yet specified` and has no boundary values to verify.
- **`frame condition`**: No `or` branches. Both `ext wr issued` of `issue` and `ext wr redeemed` of `redeem` have their changes specified in `post`.
- **Requirement traceability**: `requirements.md` allocates `REQ-1` to `contract`, and `redeem` carries the `-- REQ-1` anchor with substantive `pre`/`post`, matching bidirectionally.
- **Check scope**: `ssot check` used the output supplied at dispatch (0 errors, 0 warnings) and was not rerun. Strictly read-only; no files were modified.