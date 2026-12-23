---
name: ssot-verify-theory
description: "SSoT theory module context-isolated review 任务卡：先审 formalization admission criteria 与 anti-overmodeling，再按清单审源码与诊断并用 ssot eval 实测违反实例与边界值，交付 verdict 发现与逐条 info 判断。先读 ssot 与 ssot-vdm。"
hide: true
---

# ssot-verify-theory：`context-isolated review` 一个 `theory module`

> [!WARNING]
> **只读 `context-isolated review` 与 `anti-overmodeling & anti-scope-creep` 红线**：绝不修改任何文件；绝不看任何渲染图；绝不读派发者推理/草稿或会话记录；绝不评切片外模块；绝不替用户在 `precisification` 间拍板；模块或展开定义未通过 `formalization admission criteria` 时须判 `blocker` 做减法删模块或退回 `token`（严禁凭模块头自写承诺自证）；严禁脱离附着 `REQ-*` 与跨模块 `falsifiable hazard` 臆造场景或追讨无关约束。

`target` 是 `theory module` 名 `T`，评审对象为 `theory/<T>.vdmsl` 及其 `@<precisification>` 文件；视图集 `V` 按 `SSOT-4` 求取（多 `precisification` 按 `READ-4` 逐个求与评），派发材料见 `SSOT-7`。

| 项 | 内容 |
|---|---|
| Input | `target`（`T`）；设计目录路径；`ssot check` 诊断 |
| Read | `theory/<T>.vdmsl` 及其 `@<precisification>`；`T` 所 import 理论的导出签名（`struct` 导出类型可读）；直接 import `T` 的契约中引用 `T` 处（不评那些模块）；附着 `REQ-*` 原文与 `traceability allocation`；诊断 |
| Write | 无（`ssot eval` 结果仅写入交付） |
| Run | `ssot eval <design> <T> '<expr>' [--bind …] [--precisification <name> \| --prec <name>]`；未给诊断时 `fallback execution` 运行 `ssot check <design> --view <V>`（`V` 空则全量 `ssot check <design>`） |
| Output | 理论评审发现与逐条 `info` 判断（见 `VTHY-4`） |
| Escalate | 整模块无需立 `theory module`（交 `ssot-judge` / `ssot-write-theory` 走 `deletion path`），或根源在导入 `T` 的 `contract module`（`single-owner` 定义、仍收 `fudge factor`）与结构划分时，写明归属 skill 与 `target` |

## VTHY-1 评审顺序

- **首步 `minimal-admission` 与反过度建模**：对 `theory/<T>` 整体及每项展开定义核对 `SSOT-1` `formalization admission criteria`——若 C4+常规编译/类型系统即可定位、仅服务 `single-owner` 或单一业务、照搬常规排序/遍历/工具算法，或既无附着 `REQ-*` 也无跨多模块 `falsifiable hazard`（模块头自写承诺或下游自造引用绝不算出处），直判 `blocker` 要求走 `deletion path` 或退回 `token`。
- **带着需求与 `falsifiable hazard` 读码**：核对 `T` 位于底层 `theory` 层、零 `state`/零 `operations`、无反向 import 契约；多 `precisification` 按 `READ-4` 逐个读完源码与诊断再对照差异，核对各变体按 `READ-2` 为完整独立文件、部分承诺的 `law_*` 只写进对应变体。
- **核对诊断**：`error`（如 `po.failed`、`spec.implicit`）原样记入发现；`resource.deadline`（`warning`，退出码 `3`）说明验证未完成，记 `blocker` 且不得放行；每条 `info`（`hint.*`、`po.inconclusive`、`spec.loose`、`gen.function`）按 `SSOT-6` 逐条判断。
- **核对 `spec.loose-incomplete`**：仅对需求或既定 `falsifiable hazard` 追问是否确定的隐式函数，用 `ssot eval` 构造同一输入的两个结果，找到即按 `spec.loose` 判断，找不到时写明试过的实例。

## VTHY-2 理论评审检查单

| 检查项 | 核对要点 |
|---|---|
| 准入与不过度建模 | 整体与每项展开均通过 `formalization admission criteria`，确属跨多模块无状态 `value algebra` 或非平凡可证伪 `law_*`；无常规算法/工具代码照搬；严禁凭模块头自写承诺或下游自造引用自证；无关处保持 `intentional underspecification`（`token`/隐式留白），评审严禁脱离 `REQ-*` 与 `falsifiable hazard` 追讨额外约束 |
| 分层与依赖方向 | 位于最底层 `theory` 层，不反向 import 任何 `contract module` |
| 纯值边界与零状态 | 零 `state`、零 `operations`；仅承载跨模块共用的无状态 `value algebra`、类型 `inv`、纯函数与 `law_*` |
| `theory-layer purity gate` 与单业务泄漏 | `single-owner` 身份、状态枚举与普通工具留契约或代码；无单业务专属定义（核查 `hint.single-business`）；混杂通用保证与业务附加条件的约束已拆开 |
| `single-owner` 与写法 | 按 `VDM-3` 核对：`value algebra` 只在本模块定义一次，他处只 `import` 不复制；展开只有一处；恒成立关系写成类型 `inv` 或函数 `pre`/`post`；仅导出定义参与词汇冲突检查 |
| 精度边界与反 `fudge factor` | 每处精确约束均有附着 `REQ-*` 或跨模块 `falsifiable hazard` 支撑，无出处一律删或退回 `token`；禁以 `fudge factor`（`caller-asserted boolean predicate`）冒充值结构校验 |
| `specification determinacy` 与 `precisification` | `explicit function` 仅用于结果须一致的 `determined` 承诺；无关处 `token`/隐式/`is not yet specified`/`spec.loose` 属合法 `intentional underspecification`，禁判漏约束；仅对明确追问项区分 `implementation-defined` 与 `vague`；`vague` 写 `@<precisification>` 且仅在模糊点不同 |
| `behavioral observer` 与导出消费者 | 每个展开区分均有消费者/观察者（否则删或收回 `token`）；每个导出均有真实消费者（其他模块、行为层、系统外调用方或 `law_*`/活跃构造），核查 `hint.export` |
| `representation exposure`（`struct`） | 仅存在外部 `eliminator` / `projection`（读字段、`variant` 匹配或 `mk_` 构造）的类型导出 `struct`；核查 `hint.struct-unread`（仅 import/类型标注不算） |
| 非法值写不出来 | `record` 内互斥或联动的字段写成 `union type`，`inv` 不承担排除字段组合的职责（核查 `spec.illegal-states`、`hint.unjudged-inv`） |
| 无类型字符串 | 身份、封闭取值与结构化数据不用 `seq of char` 或 `seq1 of char`（核查 `hint.string`） |
| 恒真不可满足与 `law_*` 守卫 | 无空洞子句或过严封死（核查 `hint.sampled`）；`law_*` 符合 `VDM-5`，前置守卫既不过宽也不过窄（防 `vacuous pass`），且检验有意义的代数关系而非平凡恒真 |
| `domain assumption` 不冒充 `inv` | 外部世界本身成立、本系统不保证的 `domain assumption` 不写成模块 `inv` |
| `REQ-*` 与 `traceability allocation` | 按 `SSOT-2` 核对本模块附着 `REQ-*` 与 `requirements.md` 中 `theory` `allocation target` 双向一致 |

## VTHY-3 违反实例与显式函数边界实测

- **违反实例范围**：仅对每个 `inv`、函数的 `pre`、隐式函数的 `post` 与每条 `law_*` 构造违反实例并确认规格拒绝它（`explicit function` 体只允许唯一值，不对其求违反实例，但其 `pre` 照常求）。
- **`ssot eval` 实测**：按 `VDM-6` 运行 `ssot eval <design> <T> '<expr>' [--bind …] [--precisification <name> | --prec <name>]` 实测；同一输入允许多个结果时确认确属 `underspecified`。对 `law_*` 须另代入边界合法值确认求得 `true`。
- **显式函数边界值**：边界输入用 `ssot eval` 求值。期望值取自 `REQ-*` 与定义前技术期望注释（`test oracle`，变体取对应 `precisification`），绝不从函数体反推；注释无出处或与定义矛盾时，按 `SSOT-6` 先问出处删或改。

## VTHY-4 交付模板

每条发现标明 `verdict`：`blocker`（硬规范违规、过度建模、逻辑/状态/边界缺陷、既有需求或 `falsifiable hazard` 下的漏约束、本切片 `error`、`resource.deadline` 未完成）、`non-blocking`（轻微表述建议）、`tooling-bug`（文件无错但检查器或 `ssot eval` 结果与规格不符；附命令、输出与位置交用户，不改设计迁就工具）、`human-decision`（多 `precisification` 选型、无来源或冲突来源的注释/定义矛盾）。

路由归属：整模块无需建模交 `ssot-judge`（或直交 `ssot-write-theory` 走 `deletion path`）；本模块局部问题（含局部过度展开、`vagueness` 压成 `underspecified`/写死、变体错拆）交 `ssot-write-theory`（本 `target`）；移回契约交对应 `ssot-write-contract`（尚无 `#contract` 交 `ssot-judge`）；另一理论模块交其 `ssot-write-theory`；导入契约仍留 `fudge factor` 交该契约 `ssot-write-contract`。

- **专项归属**：`gen.stale` 只重跑 `ssot gen`（`.gen/structure*.json` 交 `ssot-write-level` `index`，`.gen/contract*.qnt` 交 `ssot-write-contract` `global`）；`replay.*` 交 `ssot-write-behavior`（`<Q>`）。
- **需求、注释与裁决**：`REQ-*` 锚点或 `allocation target` 错交写作切片，片段划分错交 `ssot-requirement`（`SSOT-2`）；注释矛盾以有来源方为准，双无或各有来源交用户（`SSOT-6`）；`tooling-bug` 与选 `precisification` 交用户。

```markdown
### 发现列表（无发现则写“未发现问题”）
- **[verdict: blocker | non-blocking | tooling-bug | human-decision]** `<检查项>`
  - **位置**：`<theory/<T>.vdmsl:<行>（变体写变体文件名）+ 定义名>`（多 precisification 标 `<name>`）
  - **事实与理由**：<观察到的事实与原因；过度建模写明为何未过 formalization admission criteria 或超出最小区分；违反实例附 `ssot eval` 表达式与输出>
  - **归属**：`<skill>` / `<target>`（或 `用户`）

### `info` 逐条判断
- `<诊断代码> @ <位置> — 是问题 / 不构成问题 — <理由>`（是问题时同步记入发现列表）

### 零发现核对清单（仅“未发现问题”时填写；多 precisification 按名称分列）
- **过度建模核查结论**：`<说明本模块通过 formalization admission criteria 的跨模块 falsifiable hazard 或 REQ-* 依据，确认无冗余展开>`
- **已核对算出值的显式函数**：`<函数名与边界输入>`
- **已用 `ssot eval` 核对违反实例的谓词**：`<inv / 函数 pre / 隐式函数 post / law_* 列表>`
```
