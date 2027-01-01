切片 `promo.couponVault`（`ssot-verify-contract`，`formal-slice`）没有 blocker，可以通过。`ssot check --view promoLayer` 复跑结果为 0 error、0 warning，诊断与所给材料一致，全程没有改动文件。

### Findings

No findings

### `warning` & `info` Judgment

- `po.inconclusive @ contract/promo.couponVault.vdmsl:14:3`（PO #1 `campaignLabel`，SUB_TYPE，not run） — Non-issue — 函数体是 `is not yet specified`，求值必然在此停止。用 `ssot eval` 试了 `campaignLabel(mk_token("a"))`，返回 4024 `'not yet specified' expression reached`，没有得到反例，该 PO 仍属未证明。REQ-1 不涉及标签取值，这是 `intentional underspecification`，不要求展开。
- `po.inconclusive @ contract/promo.couponVault.vdmsl:23:3`（PO #7 `issue`，OP_SATISFIABILITY，exhausted） — Non-issue — 92 个候选全部试过，68 个满足前提，无反例。这不是全域证明，但 `post` 直接给出后态 `issued~ union {c}`。`issued` 只增，`redeemed` 不在 `ext` 中故不变，`red subset iss` 得以保持，所以合法后态总是存在。
- `po.inconclusive @ contract/promo.couponVault.vdmsl:29:3`（PO #10 `redeem`，OP_SATISFIABILITY，exhausted） — Non-issue — 92 个候选全部试过，12 个满足前提，无反例。`pre` 保证 `c in set issued`，因此 `redeemed~ union {c}` 仍是 `issued` 的子集，后态存在。
- `QuickCheck: 10 POs; exhausted=2, notRun=1, proved=7` — Non-issue — 汇总行，三个未证明项已在上面逐条判断。

### Admission Audit

- `redeem` 及其 `pre`/`post` — REQ-1 "Each issued coupon code can be redeemed at most once"。`c not in set redeemed` 拒绝二次核销，`c in set issued` 对应 "issued coupon code"，`post` 记录核销事实。调用方是 C4 关系 `shopper -> promo.couponVault 'Redeems coupon'`。锚点与 `contract` 分配双向一致。
- `issue` 及其 `pre`/`post` — REQ-1 中的 "issued coupon code"。它是 `issued` 的唯一写入者，缺少它 `redeem` 永远不可调用。`pre` 禁止重复发放同一 code。
- `issued` — REQ-1 "issued"。由 `redeem` 和 `issue` 的 `pre` 读取，code 是否在其中会改变可调用性，具备 `behavioral observer`。
- `redeemed` — REQ-1 "redeemed at most once"。由 `redeem` 的 `pre` 读取，具备 `behavioral observer`。
- `inv red subset iss` — REQ-1 "Each issued coupon code can be redeemed"，即只有已发放的 code 才能处于已核销状态。这是子集依赖，不是互斥字段，也没有触发 `spec.illegal-states`。
- `init` — 空库初态，`state` 的必要组成，满足 `inv`。
- `CouponCode = token` — REQ-1 "coupon code"。只需相等比较，保持 `token` 且未导出 `struct`，符合最简层级。
- `campaignLabel` — 没有对应的 `REQ-*`，切片内也没有消费者。它已处于 `minimal-admission` 认可的降级形式 `is not yet specified`，不带约束，也没有挂 `REQ-*` 锚点，因此不构成 `vacuous tagging`。工具未报 `hint.export`，不计为缺陷。

### Zero-Findings Verification List

- **Verified**：
  - `inv mk_Vault`：未发放却已核销的 `mk_Vault({}, {a})` 被拒绝（4079 `Type invariant violated`）；`mk_Vault({a}, {a})` 被接受。
  - `pre_issue`：空库为 `true`；已发放为 `false`；已发放且已核销为 `false`，所以不能靠重新发放绕过单次核销。
  - `post_issue`：正确加入为 `true`；未写入为 `false`；丢失已有 code 为 `false`。
  - `pre_redeem`：已发放未核销为 `true`；二次核销为 `false`；未发放为 `false`。
  - `post_redeem`：正确记录为 `true`；未记录为 `false`；丢失已有核销记录为 `false`。
  - 显式函数 `campaignLabel`：函数体未定，无可核对的输出。
  - `ext wr`：两个操作的 `post` 都没有 `or` 分支，各自唯一的 `ext wr` 字段都被等式完全约束。
  - 其余清单项：无实现泄漏、阶段字段、跨模块顺序、`candidate legacy invariant` 或 `vague` 误写；元素为叶子 `store`，无 `#business` 标签，模块无 `imports`，分层一致。

备注（不计入 finding，无需退回）：模块头注释没有写 `VDM-2` 约定的 `-- @title:` 行。它不影响语义，检查器也未报告，下次编辑该文件时可顺手补上。