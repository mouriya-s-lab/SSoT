## `ssot:reviewer`：`ssot-verify-contract` / `promo.couponVault`（`formal-slice`）

结论：没有 `blocker`，有 1 条 `non-blocking`。`REQ-1`（每个已发放的 code 最多兑换一次）在本模块内守住了。本次全程只读，`git status` 无改动。诊断沿用任务给出的 `ssot check` 输出，没有重跑。

### 发现列表

- **[verdict: non-blocking]** `minimal-admission`：`campaignLabel` 没有出处
  - **位置**：`contract/promo.couponVault.vdmsl`，`exports functions campaignLabel` 及其定义
  - **事实与理由**：
    - `REQ-1`、元素描述和 `shopper` 关系都没有提到 campaign label，模块内也没有任何 `pre`/`post`/`inv` 引用它。
    - 它只有签名，函数体是 `is not yet specified`。按 `SSOT-1` 这是合法终态，`SSOT-3` 也把退回该写法列为无出处定义的处置方式之一，所以不判 `blocker`，也不要求展开。
    - 如果没有系统外调用方需要它，可以连同 `export` 一起删掉。
  - **归属**：`ssot-write-contract` / `promo.couponVault`

### `warning` 与 `info` 逐条判断

- `vdm/po.inconclusive` @ `:14`（PO #1 `campaignLabel` `SUB_TYPE`，`not run`）：不构成问题。原因是求值走到了 `not yet specified`，这是有意留白。函数体无法用 `ssot eval` 求值，所以这条 PO 仍是未证状态。
- `vdm/po.inconclusive` @ `:23`（PO #7 `issue`，`exhausted`）：不构成问题。92 个候选中 68 个满足前提，没有反例。这不是证明。
- `vdm/po.inconclusive` @ `:29`（PO #10 `redeem`，`exhausted`）：不构成问题。92 个候选中 12 个满足前提，没有反例。这不是证明。

### 准入核对

- `CouponCode`（`opaque type`）：`REQ-1` "Each issued coupon code"。
- `state issued`：`REQ-1` "Each issued coupon code"。
- `state redeemed`：`REQ-1` "can be redeemed at most once"。
- `inv red subset iss`：`REQ-1`，只有已发放的 code 才能处于已兑换状态。
- `issue`：`REQ-1` "issued"，元素描述 "Tracks issued and redeemed coupon codes"。`pre c not in set issued` 禁止重复发放。
- `redeem`：`REQ-1` "redeemed at most once"。
- `campaignLabel`：摘不出原文，已记入发现列表。

### 已用 `ssot eval` 核对的实例

`a`、`b` 是经 `--bind` 构造的两个不同 `CouponCode`，状态写作 `(issued, redeemed)`。

| 目标 | 实例 | 结果 |
|---|---|---|
| `inv` | `mk_Vault({}, {a})` | 拒绝（VDMJ 4079） |
| `inv` | `mk_Vault({a}, {a})` | 接受 |
| `pre_issue(a)` | `({a}, {})` / `({}, {})` | `false` / `true` |
| `post_issue(a)` | `({}, {})` → `({a}, {})` | `true` |
| `post_issue(a)` | `({b}, {})` → `({a}, {})`（丢掉 `b`） | `false` |
| `pre_redeem(a)` | `({a}, {a})`（二次兑换） | `false` |
| `pre_redeem(a)` | `({}, {})`（未发放） | `false` |
| `pre_redeem(a)` | `({a}, {})` | `true` |
| `post_redeem(a)` | `({a}, {})` → `({a}, {a})` | `true` |
| `post_redeem(a)` | `({a}, {})` → `({a}, {})`（未记录兑换） | `false` |
| `post_redeem(a)` | `({a,b}, {b})` → `({a,b}, {a})`（丢掉 `b` 的兑换记录） | `false` |

另外，`post_issue(a)` 对 `({b}, {b})` → `({a,b}, {})` 返回 `true`。这不是缺陷：`redeemed` 不在 `issue` 的 `ext wr` 里，由 `frame condition` 保证不变，单独求 `post` 不检查它。

其余检查项（实现泄漏、`implementation bias`、次序、分层归属、`REQ-1` 锚点与 `allocation target` 的双向对应）未发现问题。