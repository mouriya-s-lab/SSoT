---
name: ssot-requirement
description: "用户给出需求、准入勘探交出需求摘录，或 ssot status 交来需求诊断时使用：原样编号录入 requirements.md，写出 WRSPM 论证与 domain assumption，逐片段运行 formalization admission criteria 并写 traceability allocation；不改载体。先读 ssot 与 ssot-judge。"
hide: true
---

# ssot-requirement：需求录入、判断与 `traceability allocation`

将用户需求原文原样编入 `design/requirements.md`，在同一次调用内完成论证、逐片段判断与 `traceability allocation` 维护，或处置 `ssot status` 交来的需求诊断。

| 项 | 内容 |
|---|---|
| Input | 用户给的一条需求原文，或 `ssot-iterate` / `ssot-migrate` 筛出的系统级需求摘录（含配套 `domain assumption`，每条各做一遍）；或 `ssot status` 交来的需求诊断 |
| Read | `requirements.md`；`ssot-judge` 的 `Read` 范围；`ssot-iterate` / `ssot-migrate` 交出的需求与 `domain assumption` 摘录；`ssot check` 报出的 `requirement.*`、`hint.requirement-*` 与 `precisification.name` 诊断 |
| Write | 仅 `requirements.md`：追加新需求并编号，写入与更新 `traceability allocation`（已有原文不改，编号仅在 `requirement.format` 报重复时改）；删除违规的 `requirements@<precisification>.md`（`precisification.name`） |
| Run | `ssot render <design>`、`ssot check <design>`（多 `precisification` 按 `READ-3` 传 `--precisification <name>` / `--prec <name>`） |
| Output | 需求 id、论证摘要、判断（同 `ssot-judge` 交付）、写入的 `traceability allocation`，以及交给下游的诊断与 `reason`（见 `REQM-6`） |
| Escalate | 同 `ssot-judge`；需求诊断修法落在某个载体上时，`escalate` 至拥有该载体的写作 skill（见 `REQM-5`） |

> [!WARNING]
> 收需求、做判断与写 `traceability allocation` 必须在**同一次调用**内完成（判断不落盘，落盘仅原文与 `traceability allocation`），严禁拆分，否则无归属需求会在会话间静默丢失；严禁改写需求原文，严禁把未决 `vagueness` 替用户写死为 `determined` 或压成 `implementation-defined`。

## REQM-1 原文编号与录入

- **原文由用户给出**：文字来自用户对话原话或用户材料原文明写；只编号，不改写、不拆分、不合并、不补充原文，也不自造需求。
- **编号与建档**：设计尚无 `requirements.md` 时由本切片新建；取已有最大编号加一，按 `SSOT-2` 顶层 `- REQ-<编号>` 格式追加末尾；已有编号与原文不改。
- **准入筛出的摘录**：`ssot-iterate` / `ssot-migrate` 筛出的摘录已删去实现细节并标 `……`；原样追加编号，不补回删去部分；配套 `domain assumption`（外部世界既定前提 $W$）不进清单，仅用于 `REQM-2` 论证。

## REQM-2 论证与 `domain assumption`

需求 $R$ 说问题域可观察效果，规格 $S$ 只约束本系统，两者之间隔着外部世界既定前提 `domain assumption` $W$（$W, S \vdash R$）。先在本次调用内临时写出「本系统守住的约束 $S$ + `domain assumption` $W$ → 推出 $R$」论证（不落盘），遵守四条边界：

1. **需求是可观察结果**：原文写成功能清单时，反问它要让谁观察到什么。
2. **`domain assumption` 不冒充 `inv`**：外部世界事实须有来源，严禁写成模块 `inv` 冒充本系统保证。
3. **隐含前提有位置**：软件前提要么由某元素定义、要么是外部依赖；非软件运行前提（如服务器电力）不进设计。
4. **参与者只用局部知识**：论证中每个 `participant` 每一步只用其本来知道的值，或前一步调用连接返回的结果。

## REQM-3 逐片段 `formalization admission criteria` 判断

按 `JUDGE-2`..`JUDGE-4` 逐片段判断（一条需求的不同片段可有不同结论），结论必属下表之一：

| 结论 | 含义 | 下游去向与 `reason` |
|---|---|---|
| `structure` 已兑现 | C4 图上可见成立（如“数据只经某容器进出”是一条箭头） | 图上不可见时，`escalate` 至 `ssot-write-level` 与对应层视图 id |
| `theory` 兑现 | 跨多模块共用的无状态 `value algebra`、类型 `inv` 或可证伪 `law_*` | 交 `ssot-write-theory`，`reason` 写需求 id、共享 `value algebra` 边界与精度 |
| `contract` 兑现 | 单个叶元素的 `exported operation` 承诺 | 交 `ssot-write-contract`，`reason` 写需求 id 与承诺结果 |
| `behavior` 兑现 | 多元素间的先后、交错、崩溃重启或停机收束 | 交 `ssot-write-behavior`，`reason` 写需求 id 与所接模块 |
| `vague`（答案未选定） | 通过 3-gate check 但用户在候选答案间未选定 | 能说出候选答案时交落点层写作 skill 写 `@<precisification>`（`reason` 写需求 id、模糊点与候选答案）；说不出时交用户 |
| `code`（不 `formalize`） | 标准范式、排错简单，靠 C4 边界与普通编译检查可定位 | 无；需求留在清单中 |
| 不属于本系统 | 本系统承诺不了 | 交付中写明理由，交用户 |

- **禁代选与禁压扁**：`vague` 项严禁替用户写死为 `determined`，也不得压成 `implementation-defined` 交写作 skill 写成 `token` 或隐式 `post`。
- **禁凑落点**：仅当图缺系统本有元素或调用时 `escalate` 至 `ssot-write-level`；严禁为让需求有落点而扩张结构或过度建模。

## REQM-4 写 `traceability allocation`

按 `SSOT-2` 英文标准语法由本 skill 划分片段并写入 `allocation target`（需求行下缩进两格，如 `  - "<verbatim excerpt>": contract, behavior` 或 `  - all: code`；6 合法枚举：`structure`、`theory`、`contract`、`behavior`、`code`、`unformalized`）：

- `structure` 已兑现 → 写 `structure`。
- 不 `formalize` → 写 `code`。
- 交下层写作 skill 的片段（含 `vague`）→ 先写 `unformalized`，由写作切片落盘带 `REQ-*` 定义时自行替换为 `theory` / `contract` / `behavior`。
- 不属于本系统 → 不写 `traceability allocation`，交用户决定去留。

## REQM-5 需求诊断处置

`ssot status` 将需求清单相关 error 交本 skill，按规则处置：

| 规则 | 触发条件 | 处置方式 |
|---|---|---|
| `precisification.name`（error） | 为 `requirements.md` 创建了带 `@<precisification>` 的违规文件 | 删除 `requirements@<precisification>.md`，所有 `precisification` 共用唯一 `requirements.md`（`READ-1`） |
| `requirement.format`（error） | 需求行或 `traceability allocation` 不合 `SSOT-2` 格式、目标非法、摘录非原文逐字子串或编号重复 | 改 `traceability allocation`；摘录对不上时从原文重新逐字摘出（不改原文）；编号重复时后追加者改最大编号加一，带旧编号定义交对应写作 skill 核对 |
| `requirement.allocation`（error） | 载体 `REQ-*` 锚点与 `allocation target` 未双向对应，或引用清单不存在的需求 | 片段划分不对时重划片段；锚点附错定义、引用不存在或写作切片漏改 `allocation target` 时，交拥有该载体的写作 skill，`reason` 写需求 id 与定义 |
| `requirement.anchor`（error） | `vacuous tagging`：`REQ-*` 贴在无 `inv` 的 `= token` 或无 `pre`/`post` 的 `is not yet specified` 上 | 交拥有该载体的写作 skill：去掉锚点，或按需求补写约束（`inv`/`pre`/`post`） |
| `hint.requirement-unallocated`（info） | 某条需求尚无任何 `traceability allocation` | 按 `REQM-3` 判断后补写 `traceability allocation`；存量清单可逐条补 |
| `hint.requirement-unformalized`（info） | 某片段标为 `unformalized`（含所属模块走 `deletion path` 后暂标者） | **提示，非待清零错误**：列出未形式化片段交评审与用户；因模块删除失全部目标而暂标 `unformalized` 的片段，由本 skill 按 `REQM-3` 重判更新 |

## REQM-6 交付模板

交付前逐项勾选：

- [ ] 需求原文未改写、未拆分、未合并，且仅按最大编号加一追加至 `requirements.md`
- [ ] `domain assumption` 未混入 `requirements.md`，仅用于 `REQM-2` 论证
- [ ] 每个片段已逐条完成 `formalization admission criteria` 判断并写下合法英文 `traceability allocation`（交写作片段先标 `unformalized`）
- [ ] 未编辑 `requirements.md` 之外的任何载体文件

```markdown
### 1. 需求编号与论证摘要
- 需求 ID：`REQ-<编号>`
- 论证摘要：<本系统约束 S + 外部 domain assumption W → 推出该需求 R 的一句话摘要>

### 2. 逐片段判断结论
- <片段 1>：<结论>｜3-gate 摘要：<…>｜落点与精度：<…>｜vague 候选答案（如有）：<…>

### 3. Traceability Allocation 改动
- 文件：`design/requirements.md`
- 写入/更新：
  - `<traceability allocation 行原文，如 - all: structure, contract>`

### 4. 下游交接与 Escalation
- 下游/Escalate：<无 / {skill, target, reason}>
```
