---
name: ssot-judge
description: "用户指出位置或 ssot-iterate / ssot:hotspot 交出候选 falsifiable hazard 与 candidate legacy invariant 时使用：运行 formalization admission criteria 与 abstraction & de-biasing checks，定落点、specification determinacy、precisification family 与 invariant classification sheet；不改文件。先读 ssot。"
hide: true
---

# ssot-judge：Formalization Admission 与落点决策

判定准则以 `SSOT-1` 为准；本卡只给执行步骤与交付模板，不另立准则，也不修改任何载体文件。

| 项 | 内容 |
|---|---|
| Input | 一个位置（元素 fqn，或两端元素 fqn 组成的连接），或 `ssot-iterate` / `ssot:hotspot` 交出的候选 `falsifiable hazard`、`dual-signal triage` 溯源与 `candidate legacy invariant` |
| Read | `structure/*.c4`（fqn/种类/标题/描述/标签/关系）；`ssot render` 的 C4 图；已有 `theory` 与 `contract` 模块的 `exports` 与 `REQ-*`；`behavior/` 模块名与所接契约；`@<precisification>` 文件与名称；`requirements.md`（含 `traceability allocation`）；`ssot:hotspot` 报告 |
| Write | 无（判断不落盘；被采纳时体现为下游写下的载体） |
| Run | `ssot render <design>`（多 `precisification` 按 `READ-3` 传 `--precisification <name>` / `--prec <name>`） |
| Output | 一份不落盘的判断与 `invariant classification sheet`（见 `JUDGE-5`） |
| Escalate | 位置在结构中不存在或放错层，交回事实给 `ssot-write-level` 与对应层视图 id；需建 `contract module` 但元素非无子 `#contract` 元素时亦先 `escalate` 至 `ssot-write-level` |

> [!WARNING]
> 本卡严禁创建或修改任何文件；严禁将未决 `vagueness` 或 `candidate legacy invariant` 替用户写死为 `determined`、私自删除或压成 `implementation-defined`；面对存量代码位置且输入尚无热点报告时，必须先派 `ssot:hotspot`，无 `churn-hotspot` 且未命中三类 `architectural locus` 时当场停止。

## JUDGE-1 前置准备与 `dual-signal triage` 门禁

- **存量代码准入**：面对存量仓库中的位置且尚无 `ssot:hotspot` 报告时，先按 `SSOT-7` 派 `ssot:hotspot` 运行 `ssot hotspots` 获取「高频改动文件 → 关键修复 commit → 关联 issue」溯源。无历史 `churn-hotspot` 时，**仅在命中三类 `architectural locus`**（① `source-of-truth store`；② 跨多模块共用的无状态 `value algebra`；③ `fault/concurrency boundary`）时进入 `JUDGE-2`；普通外围或 `feature-churn false positive` 当场停止。
- **纯新设计直进**：无存量代码时，直接依据用户需求、候选 `falsifiable hazard` 与 `ssot render` 的 C4 图进入 `JUDGE-2`。

## JUDGE-2 定位、`formalization admission criteria` 与 `abstraction & de-biasing checks`

1. **定位**：在 C4 渲染图上确认该位置对应的框或箭头、职责与相连元素；涉及跨连接行为时，标出经过的全部框与箭头。若位置不存在或放错层，立即停工 `escalate` 至 `ssot-write-level` 与对应层视图 id。
2. **依次通过 3 项 `formalization admission criteria`（3-gate check）**（任一答不出即停在首项）：
   - **Gate 1（`falsifiable hazard`）**：写出一句可证伪陈述（例：“晚到的 reserve 在订单项释放后仍锁库”）；存量位置附 `architectural locus` 类别或 `churn-hotspot` 溯源（常规 CRUD 停在此处）；泛泛“较复杂”“可能有并发问题”不算。
   - **Gate 2（C4 与常规编译是否足够）**：仅靠 C4 边界与普通类型/编译检查能否定位？能，则遵守 `selective formalization` 停在原处并写明定位依据。
   - **Gate 3（形式模型能揭露什么反例）**：向下 `formalize` 后，哪类非法值（违反 `inv` 或 `law_*`）、错误 `contract module`（`post` 允许非法结果）或错误 `behavior module`（跨模块非法交错）会被检出？写不出反例形态则不 `formalize`。
3. **存量候选追加 5 项 `abstraction & de-biasing checks`**（存量候选状态与不变量须逐项过筛）：
   - **1) `boundary vocabulary`**：仅用模块边界可观察词汇陈述，无锁、缓存、表字段、重试计数，且未将外部 `domain assumption` 写成模块 `inv`；夹带实现词或环境假设的先剥离或淘汰。
   - **2) `observational equivalence`**：每项 `state field` 或 `inv` 须存在 `behavioral observer`（两条公开调用历史经后续导出操作产生不同合法性或返回值）；无调用迹区分的字面数据结构约束直接淘汰。
   - **3) `nondeterministic relaxation`**：松绑为隐式 `pre`/`post` 或 `token` 后，若仅放进换算法的等价好实现，属 `implementation bias`，严禁抄写代码显式体或唯一后态。
   - **4) `requirement provenance`**：区分「领域目标必经前提」「可替换折衷方案」与「内部限制衍生」；内部限制衍生当场淘汰，不得进入规格。
   - **5) `accidental/legacy coupling isolation`**：已外泄但源于性能优化、历史兼容或缺失意图背书的 `candidate legacy invariant`（`essential vs accidental invariant`），严禁写死或私删，一律入 `JUDGE-4` 的 `invariant classification sheet` 交用户拍板。

## JUDGE-3 定落点、精度与 `zero dead-action closure`

通过 `JUDGE-2` 后按表定落点（可组合）与下游交接：

| 落点 | 适用条件 | 下游与前提 |
|---|---|---|
| `theory module`（`design/theory/<T>.vdmsl`） | 跨多模块共用、无单一运行时持有者的无状态 `value algebra` 或可由 QuickCheck 证伪的 `law_*`，不抽出会迫使契约退化为 `fudge factor`（`caller-asserted boolean predicate`）或无结构 `token` 哈希 | 交 `ssot-write-theory`；**不为它捏造 C4 元素**；`single-owner` 身份、状态枚举与常规工具留 `contract module` 或代码 |
| `contract module`（`design/contract/<fqn>.vdmsl`） | 单个叶元素的 `exported operation` 承诺（前后关系、自有 `module state` 或 `single-owner` 身份与枚举） | 交 `ssot-write-contract`；尚非无子 `#contract` 元素时先 `escalate` 至 `ssot-write-level`，`reason` 写明使其成为带 `#contract` 的叶元素 |
| `behavior module`（`design/behavior/<Q>.qnt`） | 多元素间的先后、交错、崩溃重启或停机收束 | 交 `ssot-write-behavior`；列明调用的 `exported operation` 与仅在行为层出现的 `participant` / `environment actor`。**参与行为不等于必建契约**：无契约元素仅在自身承诺也过 3-gate check 时另建契约 |

- **精度收敛（`intentional underspecification`）**：按该 `falsifiable hazard` 与 `dual-signal triage` 故障边界定最小区分（`SSOT-1`）：
  - `theory` 层：写明最小 `value algebra` 类型、`inv`、纯函数与 `law_*`。
  - `contract` 层：写明哪些操作保持仅签名与 `token`（`intentional underspecification`），哪些精确到何种 `state`/`pre`/`post`/`inv`。
  - `behavior` 层：只接该 `falsifiable hazard` 或 `churn-hotspot` 证实的 `environment actor`（崩溃、乱序、重入）。
- **存量 `closed-world reachability` 与 `zero dead-action closure`**：凡存量准入的有状态契约与跨边界转移，须在模型内配齐完整生命周期（创建→推进→异常/故障→收束），并经模拟与回放达成 `zero dead-action closure`（零 `behavior.dead-action`）。若不拖入内部流水线步骤就无法 `environment closure`，或发生 `environment complexity inversion`（外围环境比核心状态机更复杂），判定 `misplaced abstraction boundary`，退回重切或整块淘汰。
- **`vagueness` 不按精度表压平**：用户尚未在多种候选答案间选定处，不压成 `underspecified`，按 `JUDGE-4` 立 `precisification family` 或 `invariant classification sheet`。

## JUDGE-4 定 `specification determinacy`、`precisification family` 与 `invariant classification sheet`

通过 3-gate check 时，逐项判定每个被问及的调用结果或性质所属 `specification determinacy`；Gate 1 未通过时跳过本步。

| `specification determinacy` | 判定依据 | 写法（交给写作 skill） |
|---|---|---|
| `determined` | 需求或 `falsifiable hazard` 唯一确定结果 | `explicit function`、`struct`、唯一后态 `post`；行为层直调 lowered 定义（`QNT-3`） |
| `underspecified` · `implementation-defined` | 需求明确说明多种结果均可（构建期固定其一） | 仅 `pre`/`post` 的 `implicit function`、`opaque type`/`token`；行为层 `init` 选定 `FnGraph_<fn>`（`QNT-3`） |
| `underspecified` · `nondeterministic` | 每次调用/运行结果可不同（运行期自由） | 隐式操作与带 `or` 的 `post`；行为层每步 `nondet` |
| `vague` | 需求在意结果，但用户尚未在候选答案间选定 | 建 `precisification family`（`READ-1`）；写不出任何候选 `precisification` 时不 `formalize`，`allocation target` 标 `unformalized`（`SSOT-2`） |

- **`implementation-defined` vs `vague`**：问自由有无出处——需求明确允许任选属 `implementation-defined`；需求在意结果、尚未拍板属 `vague`。
- **`precisification family` 落位**：一次只为一个独立分歧点立族，不把互不依赖的分歧点相乘；每种候选答案一个 `@<precisification>`，共享全设计 `precisification` 名并列出变体文件；`vagueness` 落在跨模块 `value algebra` 时优先落入 `theory` 层。
- **`invariant classification sheet`**：对所有经 `JUDGE-2` 第 5 项筛出或上游交来的 `candidate legacy invariant`，输出 `invariant classification sheet`（格式见 `JUDGE-5`）交用户裁决（`determined` / `underspecified` / `precisification family` / `drop`），必含三项：① 候选规则与 `essential vs accidental invariant` 溯源；② **`positive/negative witness pair`**（准入放行的合法场景、拦截的非法场景、松绑/排除释放的自由）；③ **`minimal distinguishing trace`**（1 条具体输入或最短交互轨迹，使两派候选一放一拒，供用户直接答“允许/禁止”）。

## JUDGE-5 交付模板

判断不落盘；被采纳时体现为下游写下的载体。交付前逐项勾选：

- [ ] 存量代码位置已获取 `ssot:hotspot` 报告；无 `churn-hotspot` 且未命中三类 `architectural locus` 时已当场停止
- [ ] 3 项 `formalization admission criteria` 逐条给出可证伪回答；存量候选已通过 5 项 `abstraction & de-biasing checks`，内部限制衍生已淘汰
- [ ] 存量有状态契约与跨边界转移已核验完整生命周期、`zero dead-action closure` 及无 `environment complexity inversion`
- [ ] 已判定 `specification determinacy`，`vague` 项给出 `precisification family`；所有 `candidate legacy invariant` 均输出含 `minimal distinguishing trace` 的 `invariant classification sheet`，未改任何文件

```markdown
### 1. 位置与图上形态
- 位置：<元素 fqn / 起点 fqn -> 终点 fqn / 共享 value algebra 及涉及 fqn 列表>
- 图上形态：<框或箭头、职责、相连元素；跨连接行为经过的全部框与箭头>

### 2. Formalization Admission Criteria、Dual-Signal Triage 与 Abstraction & De-biasing Checks
- Dual-signal triage：<纯新设计 / architectural locus 类别 / churn-hotspot 文件 → commit → issue / 当场停止>
- Gate 1（falsifiable hazard）：<一句可证伪陈述；答不出则写停止原因>
- Gate 2（C4 与常规编译是否足够）：<够则写定位依据并停在原处；不够则说明原因>
- Gate 3（模型能揭露的反例）：<非法值 / 错误 contract / 错误 behavior 交错形态；写不出则不 formalize>
- Abstraction & de-biasing checks（存量必填）：
  1. boundary vocabulary：<通过/剥离/淘汰及理由>
  2. observational equivalence：<两条公开调用历史与不同结果 / 淘汰理由>
  3. nondeterministic relaxation：<是否应松绑为隐式 pre/post 或 token>
  4. requirement provenance：<领域必经前提 / 可替换折衷 / 内部限制衍生（淘汰）>
  5. accidental/legacy coupling isolation：<无 / 划入 candidate legacy invariant>

### 3. 结论、落点、精度与 Closed-World Reachability
- 结论：<停在原处 / formalize / misplaced abstraction boundary 退回重切或淘汰>
- 落点：<theory module / contract fqn / behavior module 及所接契约与 participant>
- 精度：<theory 最小类型与 law_* / contract 留白与精确操作 / behavior environment actor 边界>
- 存量闭环规划（存量有状态转移必填）：<生命周期起止、zero dead-action closure 路径与 environment closure 复杂度评估>

### 4. Specification Determinacy、Precisification Family 与 Invariant Classification Sheet
- Determinacy 清单：<逐项写明 determined / implementation-defined / nondeterministic / vague 与写法>
- Precisification family（如有 vague）：<precisification 名、代表答案、差异点、涉及文件清单>
- Invariant classification sheet（有 candidate legacy invariant 时逐条填写，交用户裁决）：
  - **候选规则与溯源**：<规则陈述 + essential vs accidental invariant 依据>
  - **Positive/negative witness pair**：<放行的好场景 / 拦截的坏场景；松绑或排除释放的实现自由>
  - **Minimal distinguishing trace**：<1 条具体输入或最短交互轨迹，两派一放一拒——供用户答“允许/禁止”>
  - **待用户裁决**：`determined` / `underspecified` / `precisification family` / `drop`
- 须标 `unformalized` 的需求片段：<无 / 逐条列出>

### 5. Escalation 与下游交接
- Escalate：<无 / {skill, target, reason}>
- 下游：<无 / {skill, target, reason}>
```
