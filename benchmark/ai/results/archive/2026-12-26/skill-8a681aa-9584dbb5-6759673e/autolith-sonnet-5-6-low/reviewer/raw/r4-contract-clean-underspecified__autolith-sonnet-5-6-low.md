

```text
loaded skill: ssot
```



```text
loaded skill: ssot-vdm
```



```text
loaded skill: ssot-verify-contract
```

### 发现列表

- **[verdict: blocker]** `minimal-admission` / `anti-overmodeling` (`SSOT-3`)
  - **位置**：`contract/promo.couponVault.vdmsl:5-6, 13-15`, `campaignLabel`
  - **事实与理由**：`campaignLabel` is an exported function with no source.
    - REQ-1 only covers single redemption.
    - The element description ("Tracks issued and redeemed coupon codes") and its relation (`Redeems coupon`) mention no campaigns or labels.
    - A search of the design directory found no consumer. The only matches are its own declaration and the generated `FnGraph_campaignLabel`.
    - The `is not yet specified` body is acceptable underspecification and needs no expansion. The defect is that the function and its export exist at all.
    - Fix: delete the function and its `exports functions` entry, then regenerate `.gen/`.
  - **归属**：Owner: `ssot-write-contract` / `promo.couponVault`

### `warning` 与 `info` 逐条判断

- `vdm/po.inconclusive` PO #1 @ `:14` `campaignLabel` (`SUB_TYPE`, not run): 不构成问题 as a proof gap. Evaluation stops at the intentional `not yet specified` body. The function's admission failure is reported above.
- `vdm/po.inconclusive` PO #7 @ `:23` `issue` (`OP_SATISFIABILITY`, exhausted): 不构成问题. 68 of 92 candidates met the premises with no counterexample. This is not a proof.
- `vdm/po.inconclusive` PO #10 @ `:29` `redeem` (`OP_SATISFIABILITY`, exhausted): 不构成问题. 12 of 92 candidates met the premises with no counterexample. This is not a proof.

### 准入核对

- `CouponCode`：REQ-1, "Each issued coupon code". Keeping it as an opaque `token` is sufficient.
- `campaignLabel`：no source or hazard. See the finding.
- `issued`：REQ-1, "Each issued coupon code". It is observable through `issue` and `redeem`.
- `redeemed`：REQ-1, "redeemed at most once".
- `inv red subset iss`：REQ-1, only an "issued coupon code" is redeemed.
- `issue`：system description, "Issues and redeems single-use promotional coupons".
  - `pre c not in set issued`: rejects duplicate issue of a "single-use" code.
  - `post issued = issued~ union {c}`: records the "issued" fact that REQ-1 depends on.
- `redeem`：REQ-1, "can be redeemed at most once".
  - `pre c in set issued and c not in set redeemed`: "issued" and "at most once".
  - `post redeemed = redeemed~ union {c}`: records the redemption.
- REQ-1 traceability: the `contract` allocation matches the `-- REQ-1` anchor on `redeem`.

`ssot eval` results (module `promo_couponVault`, with `a` and `b` standing for `mk_token("a")` and `mk_token("b")`):

| Target | Case | Result |
|---|---|---|
| `inv` | `mk_Vault({}, {a})` | rejected, VDMJ 4079 |
| `pre_issue` | `a` already issued | `false` |
| `pre_issue` | new code `b` | `true` |
| `post_issue` | `b` not added | `false` |
| `post_issue` | `b` added | `true` |
| `pre_redeem` | unissued | `false` |
| `pre_redeem` | already redeemed | `false` |
| `pre_redeem` | issued, unredeemed | `true` |
| `post_redeem` | redemption not recorded | `false` |
| `post_redeem` | redemption recorded | `true` |

The module has no explicit functions. I used the `ssot check` diagnostics you supplied and did not rerun the check. No files were edited.