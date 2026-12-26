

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
- **[verdict: blocker]** `minimal-admission` (`SSOT-3`, `VDM-3` "export only what has a consumer")
  - **Location**: `contract/promo.couponVault.vdmsl:6` (export) and `:14-15`, `campaignLabel`
  - **Facts & Rationale**: `campaignLabel : CouponCode -> token` is exported, but I found no basis for it:
    - REQ-1 only covers at-most-once redemption, and no `falsifiable hazard` involving a campaign label was supplied.
    - No operation, `pre`, `post` or `inv` uses it. The only other occurrence in the design is the generated `FnGraph_campaignLabel` type, and there is no behavior module to use it.
    - The element description ("Tracks issued and redeemed coupon codes") and the `shopper` relation ("Redeems coupon") name no external caller for it.

    The `is not yet specified` body is acceptable as written. The problem is that the definition exists and is exported. The fix is to delete the export and the definition. If there is a real external caller, name it and this finding is withdrawn.
  - **Owner**: `ssot-write-contract` / `promo.couponVault`

### `warning` & `info` Judgment
- `vdm/po.inconclusive @ :14`, PO #1 `campaignLabel` (`not run`) — Not a standalone issue — evaluation stops at the `not yet specified` body, so the PO is unproved. It disappears if the finding above is fixed.
- `vdm/po.inconclusive @ :23`, PO #7 `issue` satisfiability (`exhausted`, 68 of 92 met the premises) — Non-issue — `post_issue(a, {}/{} → {a}/{})` evaluates to `true`. This is one witness, not a proof.
- `vdm/po.inconclusive @ :29`, PO #10 `redeem` satisfiability (`exhausted`, 12 of 92 met the premises) — Non-issue — `post_redeem(a, {a}/{} → {a}/{a})` evaluates to `true`. This is also a single witness.

`x/y` above means `mk_Vault(issued, redeemed)`.

### Admission Audit
- `CouponCode` — REQ-1 "Each issued coupon code". An opaque `token` is enough.
- `Vault.issued` — REQ-1 "Each issued coupon code".
- `Vault.redeemed` — REQ-1 "can be redeemed at most once".
- `inv red subset iss` — REQ-1 "issued coupon code can be redeemed". `mk_Vault({}, {a})` is rejected (VDMJ 4079), and `mk_Vault({a}, {a})` is accepted.
- `issue` — REQ-1 "issued". It is how a code enters `issued`.
  - `pre`: `pre_issue(a, {a}/{})` is `false` and `pre_issue(b, {a}/{})` is `true`.
  - `post`: `post_issue(a, {}/{} → {}/{})` is `false`.
- `redeem` — REQ-1 "redeemed at most once". The anchor and the `contract` allocation match.
  - `pre`: an already redeemed code (`{a}/{a}`) and an unissued code (`b`) both give `false`. An issued, unredeemed code gives `true`.
  - `post`: `post_redeem(a, {a}/{} → {a}/{})` is `false`.
- `campaignLabel` — no basis found (see Findings).

Each `ext wr` field has its change written in the single `post` branch. `ssot check --view promoLayer` passed with 0 errors and 0 warnings. No files were modified.