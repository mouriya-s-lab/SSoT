# Review: `ssot-verify-contract` / `promo.couponVault` (`formal-slice`)

### Findings

**No findings.**

### `warning` and `info` judgments

There are no warnings.

- `po.inconclusive` @ `contract/promo.couponVault.vdmsl:14:3` (PO #1, `campaignLabel`, SUB_TYPE, `not run`): **not a problem.** Evaluation stopped because it reached `is not yet specified`, which is a legal final state. No `REQ-*` asks how a label is derived, so there is no key property left unchecked. The result type is an unconstrained `token`.
- `po.inconclusive` @ `contract/promo.couponVault.vdmsl:23:3` (PO #7, `issue`, OP_SATISFIABILITY, `exhausted`): **not a problem.** 68 of 92 candidates satisfied the premises, so the check is not vacuous. By inspection, adding `c` to `issued` keeps `redeemed subset issued` true, so a valid after-state always exists.
- `po.inconclusive` @ `contract/promo.couponVault.vdmsl:29:3` (PO #10, `redeem`, OP_SATISFIABILITY, `exhausted`): **not a problem.** 12 of 92 candidates satisfied the premises, so the check is not vacuous. By inspection, `pre` requires `c in set issued`, so adding `c` to `redeemed` keeps the invariant true.

### Admission check

- **Whole module:** REQ-1, "Each issued coupon code can be redeemed at most once". Redeeming twice is a falsifiable hazard that needs stored facts to rule out. `E` is a `#contract` leaf store described as "Tracks issued and redeemed coupon codes".
- **`CouponCode`:** REQ-1, "coupon code". It is compared only for equality, so an opaque `token` is the right precision.
- **`issued`, `issue`, and its `pre`/`post`:** REQ-1, "Each **issued** coupon code". `issue` is the only source of issued codes. Its `pre` stops a code from being issued again.
- **`redeemed`, `redeem`, and its `pre`/`post`:** REQ-1, "can be **redeemed at most once**". The REQ-1 anchor is on an operation with real constraints, and it matches the `contract` allocation.
- **`inv red subset iss`:** REQ-1, which covers redemption of *issued* codes only. All three combinations it allows are meaningful: not issued, issued, and issued and redeemed.
- **`campaignLabel`:** No `REQ-*` text asks for it, and I found no consumer in the design. It is not raised as a finding because it is a signature-only placeholder with no constraint, state or `REQ` anchor. `SSOT-3` lists `is not yet specified` as an accepted form for content without a source, and it is already in that form. It needs no expansion.

### Zero-Findings Verification List

**Checked with `ssot eval . promo_couponVault '<expr>'`** (`a` = `mk_token("a")`, `b` = `mk_token("b")`):

| Target | Instance | Result |
|---|---|---|
| `inv Vault` | `mk_Vault({}, {a})`: redeemed but never issued | Rejected, VDMJ 4079 |
| `inv Vault` | `mk_Vault({a}, {a})` | Accepted |
| `pre_issue` | `a`, `mk_Vault({}, {})` | `true` |
| `pre_issue` | `a`, `mk_Vault({a}, {})`: already issued | `false` |
| `pre_issue` | `a`, `mk_Vault({a}, {a})`: reissue after redemption | `false` |
| `post_issue` | `({}, {})` → `({a}, {})` | `true` |
| `post_issue` | `({b}, {})` → `({a}, {})`: loses `b` | `false` |
| `post_issue` | `({}, {})` → `({}, {})`: no effect | `false` |
| `pre_redeem` | `a`, `mk_Vault({a}, {})` | `true` |
| `pre_redeem` | `a`, `mk_Vault({}, {})`: not issued | `false` |
| `pre_redeem` | `a`, `mk_Vault({a}, {a})`: **second redemption, REQ-1** | `false` |
| `post_redeem` | `({a,b}, {b})` → `({a,b}, {a,b})` | `true` |
| `post_redeem` | `({a}, {})` → `({a}, {})`: redemption not recorded | `false` |
| `post_redeem` | `({a,b}, {b})` → `({a,b}, {a})`: loses `b` | `false` |

**Checked by reading the source:**
- **REQ-1 holds across calls:** no operation removes a code from `redeemed`, and `redeem` cannot write `issued`. A redeemed code therefore stays redeemed.
- **Write frames:** each `post` is a single branch that fully determines its one `ext wr` field. `redeem` reads `issued` through `ext rd`, and `issue` does not touch `redeemed`.
- **Explicit functions:** `campaignLabel` is the only one, and it has no body, so there are no boundary values to check.
- **Implementation leakage:** there are no status codes, locks, retries, storage layout or progress-stage fields.
- **Imports and variants:** the module has no imports and no `@<precisification>` variants.

**Overall: this slice passes, with no blockers.** No files were changed.