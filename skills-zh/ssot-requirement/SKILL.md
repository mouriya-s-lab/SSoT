---
name: ssot-requirement
description: "用户给出需求、准入勘探交出需求摘录，或 ssot status 交来需求诊断时使用：原样编号录入 requirements.md，写出 WRSPM 论证与 domain assumption，逐片段运行 formalization admission criteria 并写 traceability allocation；不改载体。先读 ssot 与 ssot-judge。"
hide: true
---

# ssot-requirement：需求录入、判断与 `traceability allocation`

> [!WARNING]
> 收需求、做判断与写 `traceability allocation` 必须在**同一次调用**内完成，严禁拆分，否则无归属需求会在会话间静默丢失。

| 项 | 内容 |
|---|---|
| Input | 一条需求原文，或 `ssot-iterate`/`ssot-migrate` 筛出的需求摘录与配套 `domain assumption`（每条各做一遍）；或 `ssot status` 交来的需求诊断 |
| Read | `requirements.md`；`ssot-judge` 的 `Read` 范围；需求诊断 |
| Write | 仅 `requirements.md`；删除违规的 `requirements@<precisification>.md` |
| Run | `ssot render <design>`、`ssot check <design>` |
| Output | 见 `REQM-5` |
| Escalate | 同 `ssot-judge`；诊断修法落在载体上时交拥有该载体的写作 skill |

## REQM-1 录入原文

- 文字来自用户原话或用户材料原文；只编号，不改写、不拆分、不合并、不补充，也不自造需求。
- 取已有最大编号加一，追加到末尾；没有 `requirements.md` 时新建。已有编号不改，只有编号重复时按 `REQM-4` 处置。
- 勘探筛出的摘录原样追加，不补回标 `……` 的删去部分；配套 `domain assumption` 不进清单，只用于论证。

## REQM-2 论证

需求 $R$ 说问题域可观察效果，规格 $S$ 只约束本系统，中间隔着外部世界既定前提 `domain assumption` $W$。写出“$S$ + $W$ → $R$”的论证（不落盘），并检查：

1. 需求是可观察结果；写成功能清单时，反问它要让谁观察到什么。
2. `domain assumption` 有来源，且不写成模块 `inv` 冒充本系统的保证。
3. 软件前提要么由某元素定义、要么是外部依赖；非软件运行前提（如服务器电力）不进设计。
4. 每个 `participant` 每一步只用其本来知道的值，或前一步调用返回的结果。

## REQM-3 逐片段判断并写归属

按 `JUDGE-2`..`JUDGE-4` 判断，一条需求的不同片段可有不同结论：

| 结论 | 写入的 `allocation target` | 去向 |
|---|---|---|
| C4 图上可见成立（如“数据只经某容器进出”是一条箭头） | `structure` | 无；图上应有而没有时交 `ssot-write-level` 与对应层视图 `id` |
| 落在理论、契约或行为 | 先写 `unformalized`，写作切片落盘带 `REQ-*` 的定义时自行替换 | 对应写作 skill，`reason` 写需求 id、承诺结果与精度；交理论时另写共享 `value algebra` 的边界，交行为时另写所接模块 |
| `vague` | `unformalized` | 能说出候选时交落点层写作 skill，`reason` 写需求 id、模糊点与候选；说不出时交用户 |
| 不 `formalize` | `code` | 无；需求仍留在清单里 |
| 本系统承诺不了 | 不写 | 写明理由，交用户决定去留 |

仅当图缺系统本有的元素或调用时才交 `ssot-write-level`，严禁为让需求有落点而扩张结构。

## REQM-4 需求诊断处置

- `precisification.name`（针对 `requirements@*`）：删除该文件。
- `requirement.format`：摘录对不上时从原文重新逐字摘出；编号重复时后追加者改最大编号加一，带旧编号的定义交对应写作 skill 核对。
- `requirement.allocation`：需求已有锚点却没有归属行时按 `REQM-3` 补写；片段划分不对时重划；锚点附错定义、引用不存在或写作切片漏改归属时，交拥有该载体的写作 skill，`reason` 写需求 id 与定义。
- `requirement.anchor`：交拥有该载体的写作 skill，去掉锚点或按需求补写约束。
- `hint.requirement-unallocated`：需求既无归属行也无锚点，按 `REQM-3` 补写，存量清单可逐条补。
- `hint.requirement-unformalized`：不是待清零错误，列给评审与用户；因模块删除而暂标的片段按 `REQM-3` 重判。

## REQM-5 交付模板

```markdown
- 需求：`REQ-<编号>`；论证：<S + W → R 的一句话摘要>
- 逐片段：<片段>：<结论>｜准入摘要：<…>｜落点与精度：<…>｜vague 候选：<…>
- 写入 `requirements.md`：<归属行原文>
- 交接：<无 / {skill, target, reason}>
```
