**Conclusion: `promo.couponVault` has 1 blocker (`campaignLabel` has no source) and 1 non-blocking finding.** No defects were found in the state and operations related to REQ-1. Strictly read-only, with no files modified. Diagnostics reused the `ssot check` output supplied in the task, plus 15 `ssot eval` runs.

### Findings

- **[verdict: blocker]** `minimal-admission` (SSOT-3; VCTR-1 "Minimal ops & state")
  - **Location**: `contract/promo.couponVault.vdmsl:6` (export) and `:14-15` (`campaignLabel`)
  - **Facts & Rationale**:
    - REQ-1 only requires "Each issued coupon code can be redeemed at most once" and does not mention campaigns or labels.
    - The element description, the `shopper -> promo.couponVault 'Redeems coupon'` relation, and the module header do not mention it either.
    - No behavior module or other contract in the design consumes it, nor can any external caller outside the system be identified.
    - The diagnostics did not emit `hint.export`, but that does not prove it has a consumer.
    - The issue is why this exported definition exists, not `is not yet specified`. The fix is to delete the definition and its export, without adding any constraints.
    - SSOT-1 permits keeping only a signature where details are irrelevant. In my judgment, that permits leaving the body unspecified, not substituting for provenance of existence. If a genuine external caller reads it, document its source and this finding can be withdrawn.
  - **Owner**: `ssot-write-contract` / `promo.couponVault`

- **[verdict: non-blocking]** Module header convention (VDM-2)
  - **Location**: `contract/promo.couponVault.vdmsl:1`
  - **Facts & Rationale**: The module header has an explanatory comment, but lacks `-- @title: <short technical title>`.
  - **Owner**: `ssot-write-contract` / `promo.couponVault`

### `warning` & `info` Judgment

There are no warnings.

- `po.inconclusive` PO #1 @ `:14` (`campaignLabel`, SUB_TYPE, not run) — Not a standalone issue — Evaluation stops upon hitting `is not yet specified`, and the result type is `token` with no `inv`. Deleting this function removes the diagnostic.
- `po.inconclusive` PO #7 @ `:23` (`issue`, exhausted) — Non-issue — 68 inputs met the premises (not vacuous), no counterexample. From the definition, adding `c` to `issued` always yields a post-state preserving `redeemed subset issued`.
- `po.inconclusive` PO #10 @ `:29` (`redeem`, exhausted) — Non-issue — 12 inputs met the premises, no counterexample. `pre` guarantees `c in set issued`, so adding to `redeemed` preserves `inv`.
- `QuickCheck` summary (10 POs: proved 7, exhausted 2, notRun 1) — Non-issue — Summary statistics only; the 3 unproved items are judged above.

### Admission Audit

Below, `a` and `b` denote `mk_token("a")` and `mk_token("b")`, and `V(i, r)` denotes `mk_Vault(i, r)`.

- `campaignLabel` — **No REQ, no hazard, no consumer**, see Finding 1.
- `CouponCode` (opaque `token`) — REQ-1 "Each issued coupon code".
- `issue` — REQ-1 "issued coupon code".
- `redeem` — REQ-1 "can be redeemed at most once". The `REQ-1` anchor corresponds to the `contract` allocation.
- `state issued` — REQ-1 "Each issued coupon code".
- `state redeemed` — REQ-1 "redeemed at most once".
- `init` (two empty sets) — Initial state for the two fields above; `V({}, {})` is accepted.
- `inv red subset iss` — In REQ-1, what is redeemed is an "issued coupon code".
  - `V({}, {a})` is rejected with error code 4079.
- `pre c not in set issued` of `issue` — REQ-1 and element description "single-use". It prevents issuing the same coupon code to callers twice.
  - `pre_issue(a, V({}, {}))` is `true`.
  - Returns `false` when the coupon code is already issued, and `false` when already redeemed.
- `post` of `issue` — REQ-1 "issued".
  - `post_issue(a, V({}, {}), V({a}, {}))` is `true`.
  - Adding nothing, or also adding `b`, both return `false`.
- `pre` of `redeem` — REQ-1 "issued ... at most once".
  - Issued and unredeemed returns `true`.
  - Unissued returns `false`.
  - Second redemption `pre_redeem(a, V({a}, {a}))` returns `false`.
- `post` of `redeem` — REQ-1 "redeemed at most once".
  - `post_redeem(a, V({a}, {}), V({a}, {a}))` is `true`.
  - Failing to record the redemption, recording `b` as well, or dropping a prior redemption record all return `false`.