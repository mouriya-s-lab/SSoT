### Findings

- **[verdict: non-blocking]** `minimal-admission` / `hint.export`（人工判断，checker 未报）
  - **Location**: `contract/promo.couponVault.vdmsl:6`、`:13-15`，`campaignLabel : CouponCode -> token`
  - **Facts & Rationale**:
    - `REQ-1` 只约束兑换次数，没有提到 campaign 或 label。C4 的 `description` 也只写了跟踪已发放和已兑换的 code。
    - 设计内没有任何模块引用它，也没有列出具名的外部调用方。
    - 函数体已是 `is not yet specified`，属于 `SSOT-3` 允许的降级形态之一，所以不要求展开，也不据此阻塞。
    - 仍多出一个无来源的导出。建议从 `exports` 移除或直接删除；如果确有外部调用方，保持现状即可。
    - 若按 `SSOT-3` 把"无来源且无 consumer"从严解释，这条可判为 `blocker`。我判 `non-blocking`，是因为它没有承诺任何行为。
  - **Owner**: `ssot-write-contract` / `promo.couponVault`

- **[verdict: non-blocking]** `VDM-2` 头部注释格式
  - **Location**: `contract/promo.couponVault.vdmsl:1`，module 头部
  - **Facts & Rationale**: 头部只有说明性注释，缺少 `-- @title: <short technical title>`。
  - **Owner**: `ssot-write-contract` / `promo.couponVault`

没有 `blocker`、`tooling-bug` 或 `human-decision`。

### `warning` & `info` Judgment

- `po.inconclusive` @ `:14`（PO #1 `campaignLabel` SUB_TYPE，not run） — Non-issue — 求值触及有意留白的 `is not yet specified`。`ssot eval 'campaignLabel(a)'` 返回错误 4024，与此一致。该 PO 仍是未证明状态。
- `po.inconclusive` @ `:23`（PO #7 `issue` OP_SATISFIABILITY，exhausted） — Non-issue — 92 个候选中 68 个满足前提，无反例。这是有限抽样，不是证明。
- `po.inconclusive` @ `:29`（PO #10 `redeem` OP_SATISFIABILITY，exhausted） — Non-issue — 92 个候选中 12 个满足前提，无反例。同样不是证明。

我重跑了不带 `--view` 的 `ssot check`，结果是 0 error、0 warning，三条 `info` 与你提供的一致。

### Admission Audit

- `CouponCode = token` — `REQ-1`，"Each issued coupon code"。只需要相等性，保持 opaque 是合适的。
- `state Vault.issued` — `REQ-1`，"issued coupon code"。它决定 `redeem` 能否调用。
- `state Vault.redeemed` — `REQ-1`，"can be redeemed at most once"。
- `inv red subset iss` — `REQ-1`，只有已发放的 code 才谈得上兑换。
  - 两个集合加子集 `inv`，形式上接近 `VDM-0` 第 6 条所说的并行字段。
  - 我判为非问题：两者都是单调增长的权威事实；改成 `<Issued> | <Redeemed>` 的 map 又接近该手册禁止的进度枚举。`spec.illegal-states` 也未触发。
- `issue` — `REQ-1` 的 "issued"，它是产生已发放事实的唯一操作。
- `pre_issue`（`c not in set issued`） — `REQ-1` 的 "Each issued coupon code"，按 code 唯一发放理解，依据较弱。即使去掉它，`redeemed` 仍受 frame 保护，不会导致二次兑换。没有发现它挡住任何需求要求的合法调用。
- `redeem` 及其 `pre`/`post` — `REQ-1` 原文 "Each issued coupon code can be redeemed at most once"。锚点与 `contract` allocation 一致。
- `campaignLabel` — 无来源，见 Findings。

### `ssot eval` 记录

`a`、`z` 是用 `--bind` 在 `promo_couponVault` 内构造的 `CouponCode`。

| 对象 | 用例 | 结果 |
|---|---|---|
| `inv` | 空状态；`{a},{a}` | 接受 |
| `inv` | `mk_Vault({}, {a})` | 拒绝（4079） |
| `pre_issue` | 未发放 / 已发放 / 已兑换 | `true` / `false` / `false` |
| `post_issue` | 正确加入 / 未加入 / 丢掉原有的 `z` | `true` / `false` / `false` |
| `pre_redeem` | 已发放未兑换 / 未发放 / 已兑换 | `true` / `false` / `false` |
| `post_redeem` | 正确加入 / 未加入 / 丢掉原有的 `z` | `true` / `false` / `false` |

本次审查全程只读，没有修改任何文件。所用规则来自 `/home/mouriya/work/ssot-bench/home/.agents/skills/` 下的那一份 `ssot` skill。