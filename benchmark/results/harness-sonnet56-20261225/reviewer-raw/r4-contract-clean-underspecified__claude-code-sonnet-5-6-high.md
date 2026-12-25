**结论：没有 `blocker`，`promo.couponVault` 的 contract 可以放行。** 有 2 条 `non-blocking`。本次评审只读，`git status` 无改动。

### 发现列表
- **[verdict: non-blocking]** `minimal-admission`
  - **位置**：`contract/promo.couponVault.vdmsl:5-6, 14-15`，`campaignLabel`
  - **事实与理由**：这是导出函数，但 `REQ-1`、元素描述和关系里都没有 campaign label，设计目录内也没有消费者。它只有签名（`is not yet specified`），不带约束和 `state`，已经是 `SSOT-3` 允许退回到的最小形态，所以我不判 `blocker`，也不要求展开。如果没有系统外调用方，可以删掉这个导出和定义；如果有，保留即可。
  - **归属**：`ssot-write-contract` / `promo.couponVault`
- **[verdict: non-blocking]** `VDM-2` 模块头
  - **位置**：`contract/promo.couponVault.vdmsl:1`
  - **事实与理由**：模块头只有一行说明注释，缺少 `-- @title: <short technical title>`。
  - **归属**：`ssot-write-contract` / `promo.couponVault`

### `warning` 与 `info` 逐条判断
没有 `warning`。诊断采用派发时给出的 `ssot check` 输出，我没有重跑。

- `vdm/po.inconclusive` @ `:14`（PO #1 `campaignLabel` `SUB_TYPE`，`not run`）— 不构成问题。函数体是有意留白，无法求值；返回类型 `token` 没有 `inv`，没有可违反的约束。
- `vdm/po.inconclusive` @ `:23`（PO #7 `issue`，`exhausted`，68 个输入满足前提）— 不构成问题。无反例；`post` 只向 `issued` 增加元素，`red subset iss` 保持成立。这不是证明。
- `vdm/po.inconclusive` @ `:29`（PO #10 `redeem`，`exhausted`，12 个输入满足前提）— 不构成问题。无反例；`pre` 保证 `c in set issued`，写入 `redeemed` 后 `inv` 仍成立。这不是证明。
- `info QuickCheck`（`proved=7, exhausted=2, notRun=1`）— 不构成问题，是上面几条的汇总。

### 准入核对
- `CouponCode = token` — `REQ-1` "coupon code"；不透明身份，只比较相等。
- `issued` — `REQ-1` "Each issued coupon code"。
- `redeemed` — `REQ-1` "redeemed at most once"。
- `inv red subset iss` — `REQ-1`：只有已发行的码才谈得上兑换。
- `issue` 及其 `post` — `REQ-1` "issued coupon code"；元素描述 "Tracks issued and redeemed coupon codes"。
- `issue` 的 `pre c not in set issued` — `REQ-1`，加上系统描述 "single-use promotional coupons"：挡住同一个码被重复发行。
- `redeem` 及其 `pre`/`post` — `REQ-1` "can be redeemed at most once"。
- `campaignLabel` — 摘不出原文，已记入发现列表。

### `ssot eval` 实测（模块 `promo_couponVault`）
下表中 `c` 代表 `mk_token("c1")`。

| 目标 | 表达式 | 结果 |
|---|---|---|
| `inv`，违反实例 | `mk_Vault({}, {c})` | 拒绝：VDMJ `4079`，exit 1 |
| `inv`，合法实例 | `mk_Vault({c}, {c})` | 接受 |
| `pre_issue`，重复发行 | `pre_issue(c, mk_Vault({c}, {}))` | `false` |
| `pre_issue`，合法 | `pre_issue(c, mk_Vault({}, {}))` | `true` |
| `post_issue`，未记录 | `post_issue(c, mk_Vault({}, {}), mk_Vault({}, {}))` | `false` |
| `post_issue`，合法 | `post_issue(c, mk_Vault({}, {}), mk_Vault({c}, {}))` | `true` |
| `pre_redeem`，未发行 | `pre_redeem(c, mk_Vault({}, {}))` | `false` |
| `pre_redeem`，重复兑换 | `pre_redeem(c, mk_Vault({c}, {c}))` | `false` |
| `pre_redeem`，合法 | `pre_redeem(c, mk_Vault({c}, {}))` | `true` |
| `post_redeem`，未记录 | `post_redeem(c, mk_Vault({c}, {}), mk_Vault({c}, {}))` | `false` |
| `post_redeem`，合法 | `post_redeem(c, mk_Vault({c}, {}), mk_Vault({c}, {c}))` | `true` |

模块没有带函数体的显式函数，所以没有边界值可核对。

### 其余检查单项
- **`ext wr` 分支：** 两个操作的 `post` 都只有一个分支，并写明了所写字段的变化。
- **`REQ-1` 归属：** `redeem` 上的锚点与 `allocation target: contract` 双向一致。
- **非法状态：** `issued`、`redeemed` 是两条只增不减的事实，改成阶段 `union type` 会把进度状态建进 `state`。检查器也没有报 `spec.illegal-states`，所以不记为问题。