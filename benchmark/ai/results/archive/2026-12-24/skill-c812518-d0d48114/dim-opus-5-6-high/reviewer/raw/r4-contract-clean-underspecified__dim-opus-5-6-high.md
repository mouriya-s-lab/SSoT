### Findings

No findings

### `warning` & `info` Judgment

- `vdm/po.inconclusive` @ `contract/promo.couponVault.vdmsl:14` (PO #1 `campaignLabel` SUB_TYPE, `not run`) — Non-issue — The function body is `is not yet specified`, so evaluation necessarily stops there. REQ-1 does not involve campaign labels, and `issue`, `redeem`, and `inv` do not reference it; this is `intentional underspecification`. The return type is just `token`, with no critical constraint needing counterexample search. The PO remains unproved.
- `vdm/po.inconclusive` @ `contract/promo.couponVault.vdmsl:23` (PO #7 `issue` OP_SATISFIABILITY, `exhausted`) — Non-issue — 68 of 92 candidate inputs satisfied the premises, so it is not `vacuous`, and no counterexample was found. `post` directly gives the post-state of `issued`; `issued` only grows while `redeemed` is held invariant by the `frame condition`, so `red subset iss` continues to hold. Tool output itself is not a proof.
- `vdm/po.inconclusive` @ `contract/promo.couponVault.vdmsl:29` (PO #10 `redeem` OP_SATISFIABILITY, `exhausted`) — Non-issue — 12 of 92 candidate inputs satisfied the premises, so it is not `vacuous`, and no counterexample was found. `pre` requires `c in set issued`, so adding `c` preserves `red subset iss`. Tool output itself is not a proof.
- `QuickCheck` summary (10 POs: proved=7, exhausted=2, notRun=1) — Non-issue — The 3 unproved POs are the three items above; 0 errors, 0 warnings.

### Admission Audit

- `promo_couponVault` (whole module) — REQ-1 "Each issued coupon code can be redeemed at most once". The `falsifiable hazard` is redeeming the same coupon code more than once, which neither C4 nor routine compilation can catch.
- `CouponCode` — REQ-1 "coupon code". Only identity equality is compared; kept as `token` without `struct` export.
- `Vault.issued` — REQ-1 "Each issued coupon code". Read by `pre` of both `redeem` and `issue`.
- `Vault.redeemed` — REQ-1 "redeemed at most once". Read by `redeem`'s `pre` to reject a second redemption.
- `inv red subset iss` — REQ-1 "Each issued coupon code can be redeemed". Only issued coupon codes may be in the redeemed set.
- `init` — Both sets are empty, the minimal initial state satisfying `inv`.
- `issue` and its `pre`/`post` — REQ-1 "issued". Sole write source for `issued` facts; `pre` ensures each code is registered only once and redeemed codes cannot be re-issued.
- `redeem` and its `pre`/`post` — REQ-1 "can be redeemed at most once". `pre` rejects unissued and already-redeemed codes; `post` records redemption.
- `campaignLabel` — No verbatim `REQ-*` demands it. It has only a signature and `is not yet specified`, with no constraints, `state`, or `REQ-*` anchor—already the blank form permitted by `minimal-admission`, and the checker emits no `hint.export`. Therefore no finding is recorded and expansion is not requested.

### Zero-Findings Verification List

**Verified**: Tested 14 instances via `ssot eval`; all results matched expectations. Below, `c1` and `c2` abbreviate `mk_token("c1")` and `mk_token("c2")`.

| Target | Expected-Reject Instances | Expected-Accept Instances |
|---|---|---|
| `inv Vault` | `mk_Vault({}, {c1})` -> VDMJ 4079 `Type invariant violated` | `mk_Vault({c1}, {c1})` -> constructed normally |
| `pre_issue` | `c1` already issued -> `false`; `c1` issued and redeemed -> `false` | empty vault -> `true` |
| `post_issue` | post-state omits `c1` -> `false`; drops existing `c2` -> `false` | post-state `issued = {c1}` -> `true` |
| `pre_redeem` | `c1` unissued -> `false`; `c1` already redeemed (core REQ-1 violation) -> `false` | `c1` issued and unredeemed -> `true` |
| `post_redeem` | post-state fails to record redemption -> `false`; drops already-redeemed `c2` -> `false` | post-state `redeemed = {c1}` -> `true` |

- **Explicit functions**: Only `campaignLabel`, whose body is `is not yet specified`, so there are no boundary values to test.
- **Per-branch `ext wr`**: Neither operation's `post` has `or` branches, and each operation specifies the post-state of its single `ext wr` field. `redeem` declares only `ext rd` on `issued`.
- **Illegal states**: `issued` and `redeemed` have a subset relation rather than mutually exclusive fields; the checker emitted no `spec.illegal-states`.
- **Implementation leakage & call ordering**: No table schemas, locks, status codes, retry parameters, or phase fields; `pre` contains no cross-module call ordering.
- **Ownership & structure**: `promo.couponVault` is a `#contract` leaf `store` element without `#business`. The module has no `import`s, and its responsibility matches the element description "Tracks issued and redeemed coupon codes".
- **Bidirectional requirement mapping**: REQ-1's `allocation target` is `contract`, the anchor sits directly on the `redeem` declaration, and the operation carries real constraints rather than `vacuous tagging`.
- **Module header**: Missing `-- @title:`, which does not affect semantics and triggers no checker diagnostic, so it is not listed as a finding.
- **`precisification`**: This module has no `@<precisification>` variants.
