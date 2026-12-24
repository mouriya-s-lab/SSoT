---
name: ssot-judge
description: "用户指出位置或 ssot-iterate / ssot:hotspot 交出候选 falsifiable hazard 与 candidate legacy invariant 时使用：运行 formalization admission criteria 与 abstraction & de-biasing checks，定落点、specification determinacy、precisification family 与 invariant classification sheet；不改文件。先读 ssot。"
hide: true
---

# ssot-judge：Formalization Admission 与落点决策

| 项 | 内容 |
|---|---|
| Input | 一个位置（元素 fqn，或两端 fqn 组成的连接），或上游交来的候选 `falsifiable hazard`、热点溯源与 `candidate legacy invariant` |
| Read | `structure/*.c4`；`ssot render` 的 C4 图；已有 VDM 模块的 `exports` 与 `REQ-*`；行为模块名与所接契约；`@<precisification>` 文件与名称；`requirements.md`；`ssot:hotspot` 报告 |
| Write | 无（判断不落盘，被采纳时体现为下游写下的载体） |
| Run | `ssot render <design>` |
| Output | 见 `JUDGE-5` |
| Escalate | 位置在结构中不存在或放错层，或要建契约的元素不是无子元素的 `#contract` 元素：交 `ssot-write-level` 与对应层视图 id |

## JUDGE-1 存量位置先看信号

存量仓库中的位置还没有热点报告时，先派 `ssot:hotspot`。没有 `churn-hotspot` 也未命中三类 `architectural locus` 的，当场停止。纯新设计直接进入 `JUDGE-2`。

## JUDGE-2 准入与存量提纯

1. **定位**：在 C4 图上确认该位置对应的框或箭头、职责与相连元素；跨连接行为标出经过的全部框与箭头。
2. **依次回答 `SSOT-1` 的 3 项 `formalization admission criteria`**，答不出即停：
   - **Gate 1**：写成一句可证伪陈述（例：“晚到的 reserve 在订单项释放后仍锁库”）。“较复杂”“可能有并发问题”不算。
   - **Gate 2**：C4 边界与常规编译能定位时，写明定位依据并停在原处。
   - **Gate 3**：写出会被检出的反例形态：违反 `inv` 或 `law_*` 的非法值、`post` 允许非法结果的契约，或跨模块非法交错。写不出就不 `formalize`。
3. **存量候选再过 5 项 `abstraction & de-biasing checks`**：
   - **`boundary vocabulary`**：只用模块边界可观察的词汇。夹带锁、缓存、表字段、重试计数，或把外部 `domain assumption` 当成 `inv` 的，剥离或淘汰。
   - **`observational equivalence`**：每项 `state field` 或 `inv` 都能举出两条公开调用历史，经后续导出操作得到不同合法性或返回值；举不出就淘汰。
   - **`nondeterministic relaxation`**：松绑为隐式 `pre`/`post` 或 `token` 后，若只多放进换算法的等价好实现，就不得抄写显式体或唯一后态。
   - **`requirement provenance`**：区分领域目标必经前提、可替换折衷与内部限制衍生；内部限制衍生当场淘汰。
   - **`accidental/legacy coupling isolation`**：已外泄的历史折衷，以及把本应分离的契约、迁移兼容或故障兜底焊在一起的规则，拆开后列入 `JUDGE-4` 的 `invariant classification sheet`。

## JUDGE-3 定落点与精度

| 落点（可组合） | 适用条件 | 交接 |
|---|---|---|
| `theory module` | 跨多模块共用、无单一运行时持有者的无状态 `value algebra` 或可证伪 `law_*`，不抽出会迫使契约退化为 `fudge factor` 或无结构 `token` 哈希；常规工具留契约或代码 | `ssot-write-theory`；不为它捏造 C4 元素 |
| `contract module` | 单个叶元素的 `exported operation` 承诺、自有 `module state` 或 `single-owner` 身份与枚举 | `ssot-write-contract`；尚非无子 `#contract` 元素时先交 `ssot-write-level`，`reason` 写明使其成为带 `#contract` 的叶元素 |
| `behavior module` | 多元素间的先后、交错、崩溃重启或停机收束 | `ssot-write-behavior`；列明调用的操作与 `participant`。参与行为不等于必建契约，无契约元素仅在自身承诺也过准入时另建 |

- **精度**：写明哪些操作保持仅签名与 `token`，哪些精确到何种 `state`/`pre`/`post`/`inv`；行为层只列 hazard 或热点证实的 `environment actor`。
- **存量 `closed-world reachability`**：有状态契约与跨边界转移须在模型内配齐完整生命周期（创建→推进→异常/故障→收束），使每个动作都能走到。若不拖入内部流水线就无法闭合，或外围环境比核心状态机更复杂，判 `misplaced abstraction boundary`，退回重切或整块淘汰。

## JUDGE-4 定 `specification determinacy` 与待拍板项

按 `SSOT-1` 的表逐项判定每个被问及的结果或性质。

- **`determined`**：只用于需求或 `falsifiable hazard` 唯一确定的结果。
- **`implementation-defined` 还是 `vague`**：需求明确允许任选属前者；需求在意结果但尚未拍板属后者。
- **`precisification family`**：一次只为一个独立分歧点立族，不把互不依赖的分歧点相乘；每种候选答案一个名称，并列出变体文件；分歧落在跨模块 `value algebra` 时优先放进理论层。写不出任何候选时不 `formalize`，标 `unformalized`。
- **`invariant classification sheet`**：每条 `candidate legacy invariant` 都给出规则与 `essential vs accidental invariant` 溯源、`positive/negative witness pair`、`minimal distinguishing trace`，由用户选 `determined`、`underspecified`、`precisification family` 或 `drop`。

## JUDGE-5 交付模板

```markdown
### 1. 位置与图上形态
- <元素或连接 fqn；职责、相连元素；跨连接行为经过的全部框与箭头>

### 2. 准入
- 信号：<纯新设计 / architectural locus 类别 / churn-hotspot 文件 → commit → issue / 当场停止>
- Gate 1 / 2 / 3：<各一句；停在哪一项及原因>
- 5 项 abstraction & de-biasing checks（存量必填）：<逐项：通过 / 剥离 / 淘汰 + 理由>

### 3. 落点与精度
- 结论与落点：<停在原处 / 落点与模块名 / misplaced abstraction boundary>
- 精度：<精确到哪里、哪里留白；behavior 的 participant 与环境边界>
- 存量闭环（有状态转移必填）：<生命周期起止与环境复杂度>

### 4. Determinacy 与待拍板项
- 清单：<逐项：determined / implementation-defined / nondeterministic / vague>
- Precisification family：<无 / 名称、代表答案、差异点、涉及文件>
- Invariant classification sheet：<无 / 逐条：
  规则与溯源；放行的好场景、拦截的坏场景与松绑后多出的自由；
  minimal distinguishing trace（1 条具体输入或最短交互，两派一放一拒，供用户答“允许/禁止”）；
  待裁决：determined / underspecified / precisification family / drop>
- 须标 `unformalized` 的需求片段：<无 / 逐条>

### 5. 交接
- <无 / {skill, target, reason}>
```
