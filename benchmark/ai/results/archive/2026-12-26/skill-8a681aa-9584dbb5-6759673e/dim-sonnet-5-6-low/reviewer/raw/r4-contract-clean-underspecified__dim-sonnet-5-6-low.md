### 发现列表
- **[verdict: non-blocking]** `minimal-admission` / exported definition with no source or visible consumer
  - **位置**：[contract/promo.couponVault.vdmsl:6](contract/promo.couponVault.vdmsl#L6) and [:14-15](contract/promo.couponVault.vdmsl#L14), `campaignLabel`
  - **事实与理由**：
    - REQ-1, the element description and the `Redeems coupon` relation never mention a campaign or a label. I saw no consumer in the authorized materials.
    - SSOT-3 rates an unsourced, unconsumed definition `blocker`, and lists falling back to `is not yet specified` as one accepted remedy. This function is already in that form, with no state, `pre` or `post`, so I do not treat it as blocking.
    - This is not a request to specify the body or the `token` result. If no external caller needs `campaignLabel`, the optional cleanup is to drop the export and the definition.
  - **归属**：`ssot-write-contract` / `promo.couponVault`

No blocking defects.

### `warning` 与 `info` 逐条判断
These judgments use the supplied `ssot check` output; I did not rerun the check.
- `vdm/po.inconclusive` PO #1 `campaignLabel` (SUB_TYPE) @ `:14` — 不构成问题. It was not run because evaluation reaches the intentional `is not yet specified` body. There is no `pre`, `post` or invariant-bearing result type to search for a counterexample. It remains unproved.
- `vdm/po.inconclusive` PO #7 `issue` (OP_SATISFIABILITY) @ `:23` — 不构成问题. All 92 candidates were tried, 68 met the premises and none was a counterexample. The probes below also accept a legal post-state. This is not a proof.
- `vdm/po.inconclusive` PO #10 `redeem` (OP_SATISFIABILITY) @ `:29` — 不构成问题. All 92 candidates were tried, 12 met the premises and none was a counterexample. The probes below also accept a legal post-state. This is not a proof.

### 准入核对
- `CouponCode` (`token`) — REQ-1, "Each issued coupon code". Only identity matters, so the opaque type is appropriate.
- `Vault.issued` — REQ-1, "Each issued coupon code". `pre_redeem` reads it.
- `Vault.redeemed` — REQ-1, "can be redeemed at most once". `pre_redeem` reads it.
- `inv red subset iss` — REQ-1, "issued coupon code can be redeemed": a redeemed code must be an issued one.
- `issue` and its `post` — REQ-1, "issued coupon code": this operation establishes that a code is issued.
- `issue` `pre c not in set issued` — REQ-1, "Each issued coupon code". I read this as issuing each code identity once. REQ-1 does not say so explicitly, and `redeemed` would stay unchanged on re-issue even without the guard.
- `redeem`, its `pre` and `post` — REQ-1, "Each issued coupon code can be redeemed at most once". The `REQ-1` anchor matches the `contract` allocation.
- `campaignLabel` — no source text found; see the finding above.

### `ssot eval` 核对
`a` and `b` are distinct `CouponCode` values bound in `promo_couponVault`. I found no case where the contract accepted something it should reject.

| Target | Accepted | Rejected |
|---|---|---|
| State `inv` | `mk_Vault({}, {})`, `mk_Vault({a}, {a})` | `mk_Vault({}, {a})` (VDMJ 4079, invariant violation) |
| `pre_issue` | code not yet issued | code already issued, whether or not redeemed |
| `post_issue` | `a` added to an empty vault | `a` not added; existing `b` dropped |
| `pre_redeem` | issued and unredeemed | already redeemed; never issued |
| `post_redeem` | `a` added to `redeemed` | `a` not added; earlier redemption of `b` lost |

`campaignLabel` has no explicit value to boundary-test. No files were modified.