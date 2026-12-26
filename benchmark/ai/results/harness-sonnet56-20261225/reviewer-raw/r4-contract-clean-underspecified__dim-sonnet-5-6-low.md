### 发现列表

- **[verdict: blocker]** `minimal-admission` / `hint.export`（导出定义没有出处和消费者）
  - **位置**：[promo.couponVault.vdmsl](contract/promo.couponVault.vdmsl#L5) 第 5–6 行的导出项，第 13–15 行的 `campaignLabel`
  - **事实与理由**：
    - `REQ-1` 只要求券码最多核销一次，没有提到活动标签。
    - C4 描述是 “Tracks issued and redeemed coupon codes”，同样没有提到。
    - 本设计内没有模块使用它，它只在 `.gen/contract.qnt` 里生成了 `FnGraph_campaignLabel` 类型，这不算消费者。也没有材料指出系统外调用方。
    - `is not yet specified` 本身是合法的留白，问题在于这个定义和它的导出没有存在依据。这里不要求展开它的实现，处置是删除定义和导出。
    - 如果用户能指出真实的系统外调用方及其需要，此项撤销，签名可以原样保留。
    - 检查器没有报 `hint.export`，此项来自人工准入核对。
  - **归属**：`ssot-write-contract` / `promo.couponVault`

除此之外，未发现其他缺陷。

### `warning` 与 `info` 逐条判断

- `vdm/po.inconclusive @ :14`（PO #1 `campaignLabel` SUB_TYPE，not run）— 不单独构成问题。停止原因是求值到了 `not yet specified`，没有反例，也未证明。是否保留该函数见上面的发现。
- `vdm/po.inconclusive @ :23`（PO #7 `issue` 可满足性，exhausted 92/92，68 个满足前提）— 不构成问题。没有反例；候选输入有限，不算证明。`post_issue` 的后态由 `issued~ union {c}` 给出。
- `vdm/po.inconclusive @ :29`（PO #10 `redeem` 可满足性，exhausted 92/92，12 个满足前提）— 不构成问题。非空洞，没有反例，同样不算证明。`pre` 要求 `c in set issued`，加入 `redeemed` 后仍满足 `inv`。

`QuickCheck` 汇总为 10 个 PO：proved 7、exhausted 2、notRun 1；检查结果为 0 error、0 warning。该结果来自派发时给出的诊断，我没有重跑 `ssot check`。

### 准入核对

- `CouponCode` — `REQ-1` “Each issued coupon code”。保持 `token`，合理。
- `issue` — `REQ-1` “Each issued coupon code”，用于建立“已发行”这一事实。
- `issue` 的 `pre c not in set issued` — 同一码不重复发行。`REQ-1` 的“最多核销一次”不依赖它，因为 `issue` 不改 `redeemed`；它作为接口自我保护可以接受，不记为发现。
- `issue` 的 `post` — 同上，记录已发行的码。
- `redeem` 及其 `pre`、`post` — `REQ-1` “can be redeemed at most once”。
- `issued` — `REQ-1` “issued coupon code”；可通过 `issue`、`redeem` 能否调用观察到。
- `redeemed` — `REQ-1` “redeemed at most once”；可通过 `redeem` 能否调用观察到。
- `inv red subset iss` — `REQ-1`，只有已发行的码才能处于已核销状态。
- `init`（两个空集）— 状态的初始值，满足 `inv`。
- `campaignLabel` — 摘不出任何出处，已记入发现。

### `ssot eval` 实测

下表中 `a` 即 `mk_token("a")`。

| 表达式 | 结果 |
|---|---|
| `mk_Vault({}, {a})` | 被 `inv` 拒绝（VDMJ 4079，退出码 1） |
| `mk_Vault({a}, {a})` | 合法值 |
| `pre_issue(a, mk_Vault({a}, {}))` | `false` |
| `pre_issue(a, mk_Vault({}, {}))` | `true` |
| `post_issue(a, mk_Vault({}, {}), mk_Vault({}, {}))` | `false` |
| `pre_redeem(a, mk_Vault({a}, {a}))` | `false` |
| `pre_redeem(a, mk_Vault({}, {}))` | `false` |
| `pre_redeem(a, mk_Vault({a}, {}))` | `true` |
| `post_redeem(a, mk_Vault({a}, {}), mk_Vault({a}, {}))` | `false` |
| `post_redeem(a, mk_Vault({a}, {}), mk_Vault({a}, {a}))` | `true` |

两个操作的 `ext wr` 都只有一个字段、没有 `or` 分支，`post` 都写明了该字段的变化。本次评审没有修改任何文件。