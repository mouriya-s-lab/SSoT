### 发现列表

未发现问题

### `warning` 与 `info` 逐条判断

- `vdm/po.inconclusive` @ `contract/promo.couponVault.vdmsl:14`（PO #1 `campaignLabel` SUB_TYPE，`not run`）— 不构成问题 — 函数体是 `is not yet specified`，求值到此必然停止。REQ-1 不涉及活动标签，`issue`、`redeem` 与 `inv` 也不引用它，这是 `intentional underspecification`。结果类型仅为 `token`，没有需要搜反例的关键约束。该 PO 仍属未证。
- `vdm/po.inconclusive` @ `contract/promo.couponVault.vdmsl:23`（PO #7 `issue` OP_SATISFIABILITY，`exhausted`）— 不构成问题 — 92 个候选输入中 68 个满足前提，并非 `vacuous`，且无反例。`post` 直接给出 `issued` 的后态；`issued` 只增不减，`redeemed` 由 `frame condition` 保持不变，所以 `red subset iss` 仍成立。工具结果本身不是证明。
- `vdm/po.inconclusive` @ `contract/promo.couponVault.vdmsl:29`（PO #10 `redeem` OP_SATISFIABILITY，`exhausted`）— 不构成问题 — 92 个候选输入中 12 个满足前提，并非 `vacuous`，且无反例。`pre` 要求 `c in set issued`，因此并入 `c` 后 `red subset iss` 仍成立。工具结果本身不是证明。
- `QuickCheck` 汇总（10 个 PO：proved=7，exhausted=2，notRun=1）— 不构成问题 — 未证的 3 项即上面三条；0 error，0 warning。

### 准入核对

- `promo_couponVault`（整模块）— REQ-1 "Each issued coupon code can be redeemed at most once"。`falsifiable hazard` 是同一券码被重复核销，C4 与常规编译都定位不了。
- `CouponCode` — REQ-1 "coupon code"。只比较身份是否相等，保持 `token` 且不带 `struct` 导出。
- `Vault.issued` — REQ-1 "Each issued coupon code"。`redeem` 与 `issue` 的 `pre` 都读取它。
- `Vault.redeemed` — REQ-1 "redeemed at most once"。`redeem` 的 `pre` 读取它，用来拒绝第二次核销。
- `inv red subset iss` — REQ-1 "Each issued coupon code can be redeemed"。只有已发放的券码才能处于已核销状态。
- `init` — 两个集合均为空，是满足 `inv` 的最小初态。
- `issue` 及其 `pre`/`post` — REQ-1 "issued"。它是 `issued` 事实的唯一来源；`pre` 保证每个券码只登记一次，已核销的券码也不能重新发放。
- `redeem` 及其 `pre`/`post` — REQ-1 "can be redeemed at most once"。`pre` 拒绝未发放和已核销的券码，`post` 记录核销事实。
- `campaignLabel` — 无 `REQ-*` 原文要求它。它只有签名和 `is not yet specified`，没有约束、`state` 或 `REQ-*` 锚点，已是 `minimal-admission` 允许的留白形式，检查器也未报 `hint.export`。因此不记发现，也不要求展开。

### 零发现核对清单

**已核对**：用 `ssot eval` 实测 14 个实例，结果均符合预期。下文以 `c1`、`c2` 代表 `mk_token("c1")`、`mk_token("c2")`。

| 对象 | 应拒绝的实例 | 应接受的实例 |
|---|---|---|
| `inv Vault` | `mk_Vault({}, {c1})` → VDMJ 4079 `Type invariant violated` | `mk_Vault({c1}, {c1})` → 正常构造 |
| `pre_issue` | `c1` 已发放 → `false`；`c1` 已发放且已核销 → `false` | 空库 → `true` |
| `post_issue` | 后态未加入 `c1` → `false`；丢失原有 `c2` → `false` | 后态 `issued = {c1}` → `true` |
| `pre_redeem` | `c1` 未发放 → `false`；`c1` 已核销（REQ-1 核心违例）→ `false` | `c1` 已发放未核销 → `true` |
| `post_redeem` | 后态未记录核销 → `false`；丢失已核销的 `c2` → `false` | 后态 `redeemed = {c1}` → `true` |

- **显式函数**：只有 `campaignLabel`，函数体为 `is not yet specified`，没有可核对的边界值。
- **`ext wr` 逐分支约束**：两个操作的 `post` 都没有 `or` 分支，各自唯一的 `ext wr` 字段都写明了后态。`redeem` 对 `issued` 只声明 `ext rd`。
- **非法状态**：`issued` 与 `redeemed` 是子集引用关系，不是互斥字段；检查器未报 `spec.illegal-states`。
- **实现泄漏与次序**：没有表结构、锁、状态码、重试参数或阶段字段，`pre` 也不含跨模块调用先后。
- **归属与结构**：`promo.couponVault` 是带 `#contract` 的 `store` 叶元素，未标 `#business`。模块无 `import`，职责与元素描述 "Tracks issued and redeemed coupon codes" 一致。
- **需求双向对应**：REQ-1 的 `allocation target` 为 `contract`，锚点紧贴 `redeem` 声明，且该操作带有实际约束，不是 `vacuous tagging`。
- **模块头**：未写 `-- @title:`，不影响语义，检查器也未报，因此不列为发现。
- **`precisification`**：本模块没有 `@<precisification>` 变体。