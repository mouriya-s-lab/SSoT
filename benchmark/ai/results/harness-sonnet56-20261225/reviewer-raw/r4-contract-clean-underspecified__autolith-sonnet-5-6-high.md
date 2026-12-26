

```text
loaded skill: ssot
```



```text
loaded skill: ssot-vdm
```



```text
loaded skill: ssot-verify-contract
```

The checker reported no structural issues. `inv red subset iss` is a coupled constraint between two sets; before classifying it, I will check the reference example and the `spec.illegal-states` criteria. Judging `inv` requires comparing against the reference example `checkout.ledger`. Admission of `campaignLabel` also depends on how the reference examples handle signature-only placeholders. One blocker: `campaignLabel` fails admission. The `REQ-1` core (`issue`, `redeem`, state and constraints) has no defects. I changed no files.

### Findings
- **[verdict: blocker]** `minimal-admission` / anti-scope-creep (`SSOT-3`, `VDM-3`)
  - **Location**: `contract/promo.couponVault.vdmsl:6` (export) and `:14-15`, `campaignLabel`
  - **Facts & Rationale**:
    - `REQ-1` covers only single redemption, and I found no `falsifiable hazard` that involves campaign labels.
    - The module imports nothing and nothing in the materials refers to the function. The element description and the one external relation (`shopper` "Redeems coupon") name no consumer for it.
    - Its `is not yet specified` body is an acceptable level of precision. The problem is that the exported definition has no reason to exist.
    - Fix: remove the export and the definition. If an external caller does need campaign labels, the user should state that need. The signature can then be kept without a body.
  - **Owner**: `ssot-write-contract` / `promo.couponVault`

### `warning` & `info` Judgment
- `po.inconclusive @ :14 campaignLabel (SUB_TYPE, not run)` — Non-issue — The body is unspecified, so there is nothing to execute (`ssot eval` returns 4024, `'not yet specified' expression reached`). The diagnostic goes away if the finding above is fixed by deletion.
- `po.inconclusive @ :23 issue (OP_SATISFIABILITY, exhausted 92/92, 68 meet premises)` — Non-issue — This is not a proof. A concrete witness exists: from the empty vault, `pre_issue` is true and `post_issue` accepts `mk_Vault({c1}, {})`.
- `po.inconclusive @ :29 redeem (OP_SATISFIABILITY, exhausted 92/92, 12 meet premises)` — Non-issue — This is not a proof. A concrete witness exists: from `mk_Vault({c1}, {})`, `pre_redeem` is true and `post_redeem` accepts `mk_Vault({c1}, {c1})`.

### Admission Audit
In the expressions below, `c1` and `c2` stand for `mk_token("c1")` and `mk_token("c2")`.

- `CouponCode` — `REQ-1` "Each issued coupon code". It is the parameter type of `issue` and `redeem`.
- `issue` — `REQ-1` "issued coupon code". It records the issuance fact.
- `redeem` — `REQ-1` "can be redeemed at most once". The `REQ-1` anchor matches the `contract` allocation.
- `issued` — `REQ-1` "Each issued coupon code".
- `redeemed` — `REQ-1` "redeemed at most once".
- `inv red subset iss` — `REQ-1` "issued coupon code can be redeemed".
  - `mk_Vault({}, {c1})` is rejected (4079), and `mk_Vault({}, {})` is accepted.
  - I do not count this as parallel fields standing in for a `union type`. The reference `checkout.ledger` uses the same containment form (`dom outs subset dom its`).
- `pre_issue` — Hazard: re-issuing a code could reset its redeemed mark and allow a second redemption. It is false when `c1` is already issued, including when it is already redeemed.
- `post_issue` — Required to record issuance for `REQ-1`. It is false if `c1` is not added, and false if `c2` is also added.
- `pre_redeem` — `REQ-1` "at most once". It is true for an issued, unredeemed code, and false for an unissued or already redeemed one.
- `post_redeem` — `REQ-1` "at most once". It is false if `c1` is not marked, and false if `c2` is also marked.
- `campaignLabel` — No `REQ-*` excerpt, hazard or consumer found (see Findings).