**No blockers.** The slice satisfies REQ-1. There is one optional, non-blocking note about `campaignLabel`.

## ssot:reviewer: `ssot-verify-contract`, `promo.couponVault` (formal-slice)

### 发现列表
- **[verdict: non-blocking]** `minimal-admission` (unsourced, unconsumed export)
  - **位置**: `contract/promo.couponVault.vdmsl`, export and declaration of `campaignLabel : CouponCode -> token`
  - **事实与理由**: No `REQ-*`, hazard or consumer in the authorized materials asks for a campaign label. It is only a signature (`is not yet specified`) with no state, `pre` or `post`, so it constrains nothing and does not affect REQ-1. It should **not** be expanded. The only possible improvement is to drop the export and declaration, unless there is an external caller I cannot see. I rated it non-blocking because it is already at the minimal signature-only form.
  - **归属**: Owner: `ssot-write-contract` / `promo.couponVault`

### `warning` 与 `info` 逐条判断
- `vdm/po.inconclusive`, PO #1 `campaignLabel` (SUB_TYPE), not run: 不构成问题. Evaluation stops at `not yet specified`, as expected for an unspecified body. It is not proven.
- `vdm/po.inconclusive`, PO #7 `issue` (OP_SATISFIABILITY), exhausted: 不构成问题. 68 of 92 candidates satisfied the premises with no counterexample, so the check was not vacuous. It is not a proof.
- `vdm/po.inconclusive`, PO #10 `redeem` (OP_SATISFIABILITY), exhausted: 不构成问题. 12 of 92 candidates satisfied the premises with no counterexample. It is not a proof.

### 准入核对
- `redeem`: REQ-1, "Each issued coupon code can be redeemed at most once". The anchor and the `contract` allocation match.
- `issue`: REQ-1, "Each issued coupon code". It is the only operation that creates issued codes.
- `issue` `pre c not in set issued`: keeps each issued code a distinct identity, which "Each issued coupon code" relies on. REQ-1 redemption safety does not depend on it.
- `issued`: REQ-1, "issued coupon code". `redeem` reads it.
- `redeemed`: REQ-1, "redeemed at most once". `redeem`'s `pre` reads it.
- `inv red subset iss`: REQ-1, only an issued coupon code is redeemed.
- `CouponCode = token`: the identity in REQ-1. Keeping it opaque is intentional underspecification.
- `campaignLabel`: no source found (see the finding above).

### 核对清单 (`ssot eval`)
`a` and `b` are distinct `CouponCode` values bound with `--bind`.

| Constraint | Expression | Result |
|---|---|---|
| `inv` | `mk_Vault({}, {a})` | rejected (4079) |
| `inv` | `mk_Vault({a}, {a})` | accepted |
| `pre_issue` | `(a, mk_Vault({a}, {}))` | `false` |
| `pre_issue` | `(b, mk_Vault({a}, {}))` | `true` |
| `post_issue`, before `mk_Vault({}, {})` | after unchanged | `false` |
| | after `issued = {a}` | `true` |
| | after `issued = {a, b}` | `false` |
| `pre_redeem` | `(a, mk_Vault({a}, {a}))`, a second redemption | `false` |
| `pre_redeem` | `(a, mk_Vault({}, {}))`, never issued | `false` |
| `pre_redeem` | `(a, mk_Vault({a}, {}))` | `true` |
| `post_redeem`, before `mk_Vault({a}, {})` | after unchanged | `false` |
| | after `redeemed = {a}` | `true` |
| `post_redeem`, before `mk_Vault({a, b}, {})` | after `redeemed = {a, b}` | `false` |

There are no explicit functions and no `or` branches under `ext wr`. I changed no files, and I used the `ssot check` output you supplied without rerunning it.