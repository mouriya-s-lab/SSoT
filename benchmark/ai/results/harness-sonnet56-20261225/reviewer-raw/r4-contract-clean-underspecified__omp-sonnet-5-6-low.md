### 发现列表（无发现则写“未发现问题”）
未发现问题

### `warning` 与 `info` 逐条判断
- `vdm/po.inconclusive @ contract/promo.couponVault.vdmsl:14:3`（PO #1 `campaignLabel` SUB_TYPE，`not run`）：**不构成问题**。函数体是 `is not yet specified`，没有可执行体可查。它不带任何约束，也不承担 `REQ-1`，属于有意留白。这条 PO 仍是未证。
- `vdm/po.inconclusive @ :23:3`（PO #7 `issue` OP_SATISFIABILITY，`exhausted`，92 个候选中 68 个满足前提）：**不构成问题**。检查并非空转，没有反例。这不是证明；下列 `pre_issue`、`post_issue` 实测结果与规格意图一致。
- `vdm/po.inconclusive @ :29:3`（PO #10 `redeem` OP_SATISFIABILITY，`exhausted`，92 个候选中 12 个满足前提）：**不构成问题**。检查并非空转，没有反例。这同样不是证明；下列 `pre_redeem`、`post_redeem` 实测结果与规格意图一致。
- `QuickCheck: 10 POs; exhausted=2, notRun=1, proved=7`：**不构成问题**。这是汇总行，三条未证项已在上面逐条判断。

### 准入核对
- `redeem`：`REQ-1` 的 “Each issued coupon code can be redeemed at most once”。
- `pre_redeem`（`c in set issued and c not in set redeemed`）：同上，分别对应 “issued” 和 “at most once”。
- `post_redeem`：同上，记录本次兑换，后续调用才能被拒绝。
- `state issued`：`REQ-1` 的 “issued coupon code”，由 `redeem` 读取。
- `state redeemed`：`REQ-1` 的 “redeemed at most once”。
- `state inv red subset iss`：`REQ-1` 的 “issued coupon code can be redeemed”。
- `init`（两集合为空）：同一状态的初值，空库中没有已发放或已兑换的码。
- `issue` 及其 `post`：`REQ-1` 的 “issued coupon code”，是 `issued` 这一事实的唯一产生者。元素描述 “Issues and redeems single-use promotional coupons” 与之一致。
- `pre_issue`（`c not in set issued`）：`REQ-1` 的 “Each issued coupon code”，一个码只发放一次，避免把已兑换的码再当作新券发出。“at most once” 本身由 `pre_redeem` 保证。
- `CouponCode = token`：操作的身份参数，只比较相等。

`campaignLabel` 在 `REQ-1` 和元素描述里没有对应原文。它目前只有签名（`token` 结果，`is not yet specified`，无约束），已是最弱写法。它也不在契约准入逐项核对的范围内（导出操作、`state field`、`struct`、约束），按任务要求不记为发现，也不要求展开。

### 零发现核对清单
- **已核对（`ssot eval`，模块 `promo_couponVault`，无 `precisification` 变体）**，下文 `a` 代表 `mk_token("a")`：

| 对象 | 表达式 | 结果 |
|---|---|---|
| `state inv`，违反实例 | `mk_Vault({}, {a})` | 拒绝，VDMJ 4079（退出码 1） |
| `state inv`，边界值 | `mk_Vault({a}, {a})` | 接受 |
| `pre_issue`，违反实例 | `pre_issue(a, mk_Vault({a}, {}))` | `false` |
| `pre_issue`，合法值 | `pre_issue(a, mk_Vault({}, {}))` | `true` |
| `post_issue`，违反实例（未记录发放） | `post_issue(a, mk_Vault({}, {}), mk_Vault({}, {}))` | `false` |
| `post_issue`，合法值 | `post_issue(a, mk_Vault({}, {}), mk_Vault({a}, {}))` | `true` |
| `pre_redeem`，重复兑换 | `pre_redeem(a, mk_Vault({a}, {a}))` | `false` |
| `pre_redeem`，未发放 | `pre_redeem(a, mk_Vault({}, {}))` | `false` |
| `pre_redeem`，合法值 | `pre_redeem(a, mk_Vault({a}, {}))` | `true` |
| `post_redeem`，违反实例（未记录兑换） | `post_redeem(a, mk_Vault({a}, {}), mk_Vault({a}, {}))` | `false` |
| `post_redeem`，合法值 | `post_redeem(a, mk_Vault({a}, {}), mk_Vault({a}, {a}))` | `true` |

- **显式函数**：无。`campaignLabel` 是 `is not yet specified`，没有可核对的边界值。
- **`frame condition`**：没有 `or` 分支。`issue` 的 `ext wr issued` 和 `redeem` 的 `ext wr redeemed` 都在 `post` 中写明了变化。
- **需求追踪**：`requirements.md` 把 `REQ-1` 分配给 `contract`，`redeem` 上有 `-- REQ-1` 锚点，且带实质的 `pre`/`post`，两边对应。
- **检查范围**：`ssot check` 用的是派发时给出的输出（0 error，0 warning），本次未重跑。全程只读，未修改任何文件。