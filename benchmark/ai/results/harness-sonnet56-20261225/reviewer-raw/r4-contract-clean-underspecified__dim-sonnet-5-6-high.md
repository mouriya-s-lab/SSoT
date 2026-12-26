Result: one blocker, the unsourced export `campaignLabel`. REQ-1 ("redeemed at most once") is correctly enforced by the contract. I changed no files.

### Findings (write "No findings" if none)

- **[verdict: blocker]** `minimal-admission / anti-scope-creep (SSOT-3, VDM-3)`
  - **Location**: [contract/promo.couponVault.vdmsl:14](contract/promo.couponVault.vdmsl#L14) `campaignLabel`, exported at [line 6](contract/promo.couponVault.vdmsl#L6)
  - **Facts & Rationale**:
    - REQ-1 and the element description ("Tracks issued and redeemed coupon codes") say nothing about campaigns or labels.
    - No `pre`, `post` or `inv` uses the function, and no other module imports it. The structure declares no caller for it; `shopper` only "Redeems coupon". The generated `FnGraph_campaignLabel` type is not a consumer.
    - The problem is that the function exists and is exported, not that its body is `is not yet specified`. I am not asking for it to be specified further.
    - `ssot check` raised no `hint.export`, so this is my own judgement. SSOT-3 also lists "fall back to `is not yet specified`" as a remedy. I read that as curing excess precision, not a missing source.
    - Fix: delete the export and the definition. If there is a real external consumer, it needs to be stated first, through a requirement or a structure relationship.
  - **Owner**: `ssot-write-contract` / `promo.couponVault`

### `warning` & `info` Judgment (omit for structure review)

There are no warnings.

- `vdm/po.inconclusive` PO #1 `campaignLabel` (SUB_TYPE, not run) @ line 14 — Non-issue — Evaluation stops at `not yet specified`, as expected. There is no `pre`, `post` or `inv` to search for a counterexample, so the PO remains unproven. The function's admission is covered by the finding above.
- `vdm/po.inconclusive` PO #7 `issue` (OP_SATISFIABILITY, exhausted, 68/92) @ line 23 — Non-issue — Adding `c` to `issued` while leaving `redeemed` unchanged preserves the invariant. This is my reasoning, not a machine proof.
- `vdm/po.inconclusive` PO #10 `redeem` (OP_SATISFIABILITY, exhausted, 12/92) @ line 29 — Non-issue — `c in set issued` means adding `c` to `redeemed` keeps `redeemed subset issued`. Again, this is not a machine proof.
- `QuickCheck` summary (10 POs: 7 proved, 2 exhausted, 1 not run) — Non-issue — It totals the results, including the three above.

### Admission Audit (required; omit for structure review)

- `CouponCode` (opaque export) — REQ-1 "issued coupon code". It is the parameter type of both operations.
- `issue` — REQ-1 "issued coupon code", and the system description "Issues and redeems single-use promotional coupons".
- `redeem` — REQ-1 "can be redeemed at most once".
- `campaignLabel` — no source found; see the finding.
- `issued` — REQ-1 "issued coupon code". It is observable through `redeem`'s precondition.
- `redeemed` — REQ-1 "redeemed at most once". It is observable through `redeem`'s precondition.
- `inv redeemed subset issued` — REQ-1 "Each issued coupon code can be redeemed". `ssot eval` rejects `mk_Vault({}, {a})` (4079) and accepts `mk_Vault({a}, {a})`.
- `pre_issue` — REQ-1 does not literally require it. I read it as a basic identity guard for "single-use" codes, so it is not a finding. REQ-1 would still hold without it, because `issue` cannot change `redeemed`. It returns false for an already issued or redeemed code, and true for a new one.
- `post_issue` — records the "issued" fact. It returns false if `c` is missing or an extra code is added. The `frame condition` keeps `redeemed` unchanged.
- `pre_redeem` — REQ-1. It returns true for an issued, unredeemed code, and false for an unissued or already redeemed one.
- `post_redeem` — REQ-1. It returns false if the redemption is not recorded, an earlier one is dropped, or an extra code is redeemed.
- `REQ-1` traceability — the anchor on `redeem` matches the `contract` allocation.

(`a` above stands for `mk_token("a")`.)

I re-ran `ssot check --view promoLayer`: exit 0, 0 errors, 0 warnings, and the same `info` diagnostics. `git status` on the design directory was clean before and after.