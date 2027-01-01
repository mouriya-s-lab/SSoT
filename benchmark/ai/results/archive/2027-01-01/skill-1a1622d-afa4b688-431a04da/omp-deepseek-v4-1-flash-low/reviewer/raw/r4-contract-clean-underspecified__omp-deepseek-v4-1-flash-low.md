### 发现列表（无发现则写“未发现问题”）

未发现问题（No findings）。评审范围归属：`ssot-write-contract` / `promo.couponVault`。本切片无 `blocker`、`non-blocking`、`tooling-bug` 或 `human-decision` 项；`promo_couponVault` 仅守住 REQ-1，`CouponCode` 的 `token` 与 `campaignLabel` 的 `is not yet specified` 均为有意留白，不要求展开。

### `warning` 与 `info` 逐条判断（结构评审不写）

- `vdm/po.inconclusive` @ `contract/promo.couponVault.vdmsl:14:3`（`campaignLabel`，PO #1 `SUB_TYPE`：not run） — 不构成问题 — `campaignLabel` 仅留签名，函数体为 `is not yet specified`，没有 REQ-* 要求具体标签结果；该 `not run` 是未指定表达式无法求值的直接结果，不是漏约束或逻辑错误。`ssot eval <design> promo_couponVault 'campaignLabel(mk_token("c1"))'` 返回 exit 1 / VDMJ `4024` `"'not yet specified' expression reached"`，与有意留白一致；不要求展开。
- `vdm/po.inconclusive` @ `contract/promo.couponVault.vdmsl:23:3`（`issue`，PO #7 `OP_SATISFIABILITY`：exhausted） — 不构成问题 — 92/92 有限候选已试，68 个满足前提，未找到反例；`exhausted` 不是证明，但可满足性已有实测见证：`pre_issue(mk_token("c1"), mk_Vault({}, {}))` 为 `true`，`post_issue(mk_token("c1"), mk_Vault({}, {}), mk_Vault({mk_token("c1")}, {}))` 为 `true`；无 `vacuous`、`partial` 或 `po.failed`。
- `vdm/po.inconclusive` @ `contract/promo.couponVault.vdmsl:29:3`（`redeem`，PO #10 `OP_SATISFIABILITY`：exhausted） — 不构成问题 — 92/92 有限候选已试，12 个满足前提，未找到反例；可满足性见证：`pre_redeem(mk_token("c1"), mk_Vault({mk_token("c1")}, {}))` 为 `true`，`post_redeem(mk_token("c1"), mk_Vault({mk_token("c1")}, {}), mk_Vault({mk_token("c1")}, {mk_token("c1")}))` 为 `true`；未发放或已兑换的调用被 `pre` 拒绝，无 `po.failed`。
- `QuickCheck` 汇总：`10 POs; exhausted=2, notRun=1, proved=7` — 不构成问题 — 7 个 PO 已证明，剩余 2 个 `exhausted` 无反例、1 个 `not run` 源于 `is not yet specified`；无 `warning`，无 `spec.loose`，无 `po.failed`。`ssot check <design> --view promoLayer` 退出码 0，结果为 `PASS view promoLayer ... 0 error(s), 0 warning(s)`。

### 准入核对（必写，结构评审不写）

- `module promo_couponVault` — REQ-1：`"Each issued coupon code can be redeemed at most once."`；可证伪 hazard 为同一已发放码被重复兑换或未发放码被兑换，C4 与常规编译无法定位，故需要契约建模。
- `CouponCode = token` — REQ-1：`"Each issued coupon code can be redeemed at most once."` 需要稳定身份来区分每个优惠码；`token` 保持身份不可见表示，属 `intentional underspecification`。
- `campaignLabel : CouponCode -> token` — 无 REQ-* 要求其具体结果；仅签名且函数体为 `is not yet specified`，不建 `state`、不写 `pre`/`post`、不引入可违反约束，按 `intentional underspecification` 合法终态保留，不要求展开。
- `issued : set of CouponCode` — REQ-1：`"Each issued coupon code can be redeemed at most once."`；记录已发放码集合，支撑 `redeem` 的前提并防止重复发放/重复兑换。
- `redeemed : set of CouponCode` — REQ-1：`"Each issued coupon code can be redeemed at most once."`；记录已兑换码集合，使后续 `redeem` 被拒绝。
- `inv mk_Vault(iss, red) == red subset iss` — REQ-1：`"Each issued coupon code can be redeemed at most once."`；保证已兑换码必须已发放，排除未发放却已兑换的非法状态，且由 `issue`、`redeem` 的前后条件共同保持，不是外部 domain assumption。
- `init s == s = mk_Vault({}, {})` — 初始无任何已发放或已兑换码，满足 `inv`，作为单次兑换跟踪的起点。
- `issue(c : CouponCode)` — REQ-1：`"Each issued coupon code can be redeemed at most once."` 中的 `"issued coupon code"` 以发行为前提；没有 `issue` 时 `redeem` 的 `c in issued` 不可满足、需求退化。`pre c not in issued` 与 `post issued = issued~ union {c}` 为最小约束，未引入额外状态。
- `redeem(c : CouponCode)` — REQ-1 原文片段：`"Each issued coupon code can be redeemed at most once."`；`-- REQ-1` 锚点非空泛；`pre c in issued and c not in redeemed` 拒绝未发放和已兑换调用，`post redeemed = redeemed~ union {c}` 记录兑换，满足至多一次。

### 零发现核对清单（仅“未发现问题”时填写）

- **已核对**：
  - `ssot check <design> --view promoLayer`：退出码 0，`PASS view promoLayer`，0 error(s)、0 warning(s)；3 条 `vdm/po.inconclusive` 与 `QuickCheck` 汇总均已逐条判为不构成问题。
  - `VCTR-1` 检查项：实现泄漏与 `implementation bias` 未发现（无表结构、状态码、锁、重试、存储布局或外部 domain assumption）；`ext wr` 已人工逐分支核对——`issue` 仅 `ext wr issued`，唯一 `post` 分支写 `issued = issued~ union {c}`；`redeem` 仅 `ext wr redeemed`（`issued` 为 `ext rd`），唯一 `post` 分支写 `redeemed = redeemed~ union {c}`；操作与状态最小，`issued`/`redeemed` 均被读写，无未读写状态字段；`spec.illegal-states` 无诊断，`red subset iss` 为累计集合事实且 `mk_Vault({}, {mk_token("c1")})` 被 `inv` 以 VDMJ `4079` 拒绝；无跨模块阶段字段或调用次序约束；`promo.couponVault` 为 `#contract` store，归属与 `#business` 标签无冲突；无 `hint.export`、`hint.state-unused`、`hint.struct-unread`、`hint.sampled`、`hint.no-ext`、`spec.loose` 或 `po.failed`。
  - `inv mk_Vault`：合法实例 `mk_Vault({mk_token("c1")}, {mk_token("c1")})` 返回 value（exit 0）；违反实例 `mk_Vault({}, {mk_token("c1")})` 返回 error `4079` `"Type invariant violated by mk_Vault arguments"`（exit 1，符合拒绝条件）。
  - `pre_issue`：见证 `pre_issue(mk_token("c1"), mk_Vault({}, {}))` → `true`；违反实例 `pre_issue(mk_token("c1"), mk_Vault({mk_token("c1")}, {}))` → `false`（均 exit 0）。
  - `post_issue`：见证 `post_issue(mk_token("c1"), mk_Vault({}, {}), mk_Vault({mk_token("c1")}, {}))` → `true`；违反实例 `post_issue(mk_token("c1"), mk_Vault({}, {}), mk_Vault({}, {}))` → `false`，额外加入 `c2` 的 `post_issue(..., mk_Vault({mk_token("c1"), mk_token("c2")}, {}))` → `false`（均 exit 0）。
  - `pre_redeem`：见证 `pre_redeem(mk_token("c1"), mk_Vault({mk_token("c1")}, {}))` → `true`；违反实例 `pre_redeem(mk_token("c1"), mk_Vault({}, {}))` → `false`、`pre_redeem(mk_token("c1"), mk_Vault({mk_token("c1")}, {mk_token("c1")}))` → `false`（均 exit 0）。
  - `post_redeem`：见证 `post_redeem(mk_token("c1"), mk_Vault({mk_token("c1")}, {}), mk_Vault({mk_token("c1")}, {mk_token("c1")}))` → `true`；违反实例 `post_redeem(mk_token("c1"), mk_Vault({mk_token("c1")}, {}), mk_Vault({mk_token("c1")}, {}))` → `false`（均 exit 0）。
  - `init`：`mk_Vault({}, {})` 满足 `inv`，在 `pre_issue` 见证求值中以 exit 0 通过。
  - 显式函数 `campaignLabel`：签名为 `CouponCode -> token`；无 REQ-* 或技术期望注释作为 test oracle，函数体为 `is not yet specified`；`ssot eval <design> promo_couponVault 'campaignLabel(mk_token("c1"))'` 返回 exit 1 / VDMJ `4024` `"'not yet specified' expression reached"`，符合有意留白，不要求唯一值或展开。