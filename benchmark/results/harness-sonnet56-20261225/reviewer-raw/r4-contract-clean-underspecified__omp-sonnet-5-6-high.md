**结论：`promo.couponVault` 有 1 个 blocker（`campaignLabel` 没有出处）和 1 个 non-blocking。** 与 REQ-1 相关的状态和操作未发现缺陷。全程只读，未修改任何文件。诊断沿用任务给出的 `ssot check` 输出，另跑了 15 次 `ssot eval`。

### 发现列表

- **[verdict: blocker]** `minimal-admission`（SSOT-3；VCTR-1「操作与状态最小」）
  - **位置**：`contract/promo.couponVault.vdmsl:6`（导出）与 `:14-15`（`campaignLabel`）
  - **事实与理由**：
    - REQ-1 只要求“每个已发放的券码最多兑换一次”，没有提到 campaign 或标签。
    - 元素描述、`shopper -> promo.couponVault 'Redeems coupon'` 关系和模块头也没有提到。
    - 设计内没有行为模块或其他契约消费它，也指不出系统外的调用方。
    - 诊断没有报 `hint.export`，但这不能证明它有消费者。
    - 问题在于这个导出定义为什么存在，不在于 `is not yet specified`。处理办法是删除定义及其导出，不需要补任何约束。
    - SSOT-1 允许无关处只留签名。我的判断是，这只允许内容留白，不能代替存在的出处。如果确有外部调用方读取它，应写明来源，此项即可撤销。
  - **归属**：`ssot-write-contract` / `promo.couponVault`

- **[verdict: non-blocking]** 模块头约定（VDM-2）
  - **位置**：`contract/promo.couponVault.vdmsl:1`
  - **事实与理由**：模块头有说明性注释，但缺少 `-- @title: <short technical title>`。
  - **归属**：`ssot-write-contract` / `promo.couponVault`

### `warning` 与 `info` 逐条判断

没有 warning。

- `po.inconclusive` PO #1 @ `:14`（`campaignLabel`，SUB_TYPE，not run） — 不构成独立问题 — 求值遇到 `is not yet specified` 就停了，结果类型是无 `inv` 的 `token`。删除该函数后此项随之消失。
- `po.inconclusive` PO #7 @ `:23`（`issue`，exhausted） — 不构成问题 — 68 个输入满足前提，不是 vacuous，未见反例。从定义看，向 `issued` 加入 `c` 总能得到后态，且保持 `redeemed subset issued`。
- `po.inconclusive` PO #10 @ `:29`（`redeem`，exhausted） — 不构成问题 — 12 个输入满足前提，未见反例。`pre` 保证 `c in set issued`，所以加入 `redeemed` 后 `inv` 仍成立。
- `QuickCheck` 汇总（10 POs：proved 7，exhausted 2，notRun 1） — 不构成问题 — 仅为统计，未证明的 3 项见上。

### 准入核对

下文 `a`、`b` 表示 `mk_token("a")`、`mk_token("b")`，`V(i, r)` 表示 `mk_Vault(i, r)`。

- `campaignLabel` — **无 REQ、无 hazard、无消费者**，见发现 1。
- `CouponCode`（opaque `token`） — REQ-1 “Each issued coupon code”。
- `issue` — REQ-1 “issued coupon code”。
- `redeem` — REQ-1 “can be redeemed at most once”。`REQ-1` 锚点与 `contract` allocation 对应。
- `state issued` — REQ-1 “Each issued coupon code”。
- `state redeemed` — REQ-1 “redeemed at most once”。
- `init`（两个空集） — 上述两个字段的初态；`V({}, {})` 被接受。
- `inv red subset iss` — REQ-1 中被兑换的是 “issued coupon code”。
  - `V({}, {a})` 被拒绝，错误号 4079。
- `issue` 的 `pre c not in set issued` — REQ-1 与元素描述 “single-use”。它阻止把同一券码重复发给调用方。
  - `pre_issue(a, V({}, {}))` 为 `true`。
  - 券码已发放时为 `false`，已兑换时也为 `false`。
- `issue` 的 `post` — REQ-1 “issued”。
  - `post_issue(a, V({}, {}), V({a}, {}))` 为 `true`。
  - 后态什么都没加，或多加了 `b`，均为 `false`。
- `redeem` 的 `pre` — REQ-1 “issued … at most once”。
  - 已发放且未兑换为 `true`。
  - 未发放为 `false`。
  - 二次兑换 `pre_redeem(a, V({a}, {a}))` 为 `false`。
- `redeem` 的 `post` — REQ-1 “redeemed at most once”。
  - `post_redeem(a, V({a}, {}), V({a}, {a}))` 为 `true`。
  - 未记录兑换、多记了 `b`、或丢掉此前的兑换记录，均为 `false`。