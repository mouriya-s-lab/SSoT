---
name: ssot-verify-contract
description: "SSoT contract module context-isolated review 任务卡：先审 formalization admission criteria 与 anti-overmodeling，再按清单审源码与诊断并用 ssot eval 实测违反实例与边界值，交付 verdict 发现与逐条 info 判断。先读 ssot 与 ssot-vdm。"
hide: true
---

# ssot-verify-contract：`context-isolated review` 一个 `contract module`

> [!WARNING]
> **只读 `context-isolated review` 与 `anti-overmodeling & anti-scope-creep` 红线**：绝不修改任何文件；绝不看任何渲染图；绝不读派发者推理/草稿或会话记录；绝不评切片外模块；绝不替用户在 `precisification` 间拍板；检查器已判定的求值/证明/回放与 `po.failed` 反例不重判；模块或展开定义未通过 `SSOT-1` `formalization admission criteria` 或泄漏实现细节时须判 `blocker` 做减法删模块或退回 `token`/`is not yet specified`（禁凭模块头自证）；严禁脱离附着 `REQ-*` 与 `falsifiable hazard` 臆造边缘场景或把 `intentional underspecification` 判为漏约束。

`target` 是带 `#contract` 的叶元素 `E` 的 fqn，评审对象为 `contract/<fqn>.vdmsl` 及其 `@<precisification>`（下文 `<M>` 为 `fqn` 将 `.` 换 `_` 的模块名）；视图 `V` 按 `SSOT-4` 求取（多 `precisification` 按 `READ-4` 逐个评），派发材料见 `SSOT-7`。

| 项 | 内容 |
|---|---|
| Input | `target`（`E` 的 fqn）；设计目录路径；`ssot check --view <V>` 诊断 |
| Read | 本模块全文及变体；`E` 在 `structure/*.c4` 中的描述、关系与标签；附着 `REQ-*` 原文与 `traceability allocation`；所 import 理论/契约的导出签名（`struct` 导出类型可读）；接本模块的引用处（不评那些模块）；诊断 |
| Write | 无（`ssot eval` 结果仅写入交付） |
| Run | `ssot eval <design> <M> '<expr>' [--bind …] [--precisification <name> \| --prec <name>]`；未给诊断时 `fallback execution` 运行 `ssot check <design> --view <V>`（`V` 空则全量 `ssot check <design>`） |
| Output | 契约评审发现与逐条 `info` 判断（见 `VCTR-4`） |
| Escalate | 整模块无需建契约（交 `ssot-judge` 重判去 `#contract` 并走 `deletion path`），或根源在结构（`E` 不该持有定义、`E` 混杂两职责、分层与种类/`#business` 不符）时，写明归属 `ssot-judge` 或 `ssot-write-level` 与 `E` 父元素视图 |

## VCTR-1 评审顺序

- **首步 `minimal-admission` 与反过度建模**：对 `E` 的 `contract module` 及每个 `exported operation`、`struct`、`state field`、`pre`/`post`/`inv`、`explicit function` 核对 `SSOT-1` `formalization admission criteria`——若仅属常规 CRUD、普通入参校验、C4+常规编译即可定位，或混入数据库表字段/状态码/锁/重试参数/实现算法，或既无附着 `REQ-*` 也无具体 `falsifiable hazard`（严禁凭模块头自写承诺或下游自造引用自证），直判 `blocker` 要求走 `deletion path` 或退回 `token`/`is not yet specified`。
- **拦截存量 `implementation bias`**：核查是否把既有代码确定性副产物抄成显式体/唯一 `post`、写入无 `behavioral observer` 区分的字面数据结构 `state inv`、或把外部 `domain assumption` 写成模块 `inv`（三者均判 `blocker` 删减或松绑）；未经用户拍板将 `candidate legacy invariant`（历史折衷/暧昧规则）写死为 `determined` 的，判 `human-decision` 交回 `ssot-judge` 输出 `invariant classification sheet`。
- **定最小承诺后读码**：据附着 `REQ-*` 与 `falsifiable hazard` 确定 `E` 必须守住的最小操作/`module state`/`inv`，再对照源码逐项核对 `VCTR-2`：操作仅含承诺所需、`module state` 仅含本模块守住且具 `behavioral observer` 的源头事实、无阶段字段、`foundation-to-domain acyclic dependency` 与 `#business` 标签一致、有 `state` 时读写面最小。
- **核对诊断**：多 `precisification` 按 `READ-4` 逐个读源码与跨变体标注。`po.failed` 等 `error` 原样记入发现不重判；`resource.deadline`（`warning`，退出码 `3`）说明验证未完成，记 `blocker` 且不得放行；每条 `info`（`hint.*`、`spec.loose`、`po.inconclusive`、`gen.function`）按 `SSOT-6` 逐条判断。
- **核对 `spec.loose-incomplete`**：仅对需求或既定 `falsifiable hazard` 追问是否确定的操作，用 `ssot eval` 构造同一输入与调用前状态的两个结果，找到即按 `spec.loose` 判断，找不到时写明试过的实例。

## VCTR-2 契约评审检查单

| 检查项 | 核对要点 |
|---|---|
| 准入与不过度建模 | 本模块及每处展开均通过 `formalization admission criteria`（非普通 CRUD 或常规类型检查可挡问题，无表结构/状态码/锁/重试参数/实现步骤泄漏）；无关处保持 `intentional underspecification`（仅签名/`token`/`is not yet specified`），评审严禁臆造边缘场景追讨额外约束 |
| `abstraction & de-biasing checks` | 禁将代码确定性副产物抄成显式体/唯一 `post`（`implementation bias`）、禁写无 `behavioral observer` 区分的字面数据结构 `state inv`、禁把外部 `domain assumption` 写成模块 `inv`（命中判 `blocker`）；未经用户拍板将 `candidate legacy invariant` 写死为 `determined` 的判 `human-decision` |
| `foundation-to-domain acyclic dependency` | `theory` 不依赖 `contract`、基础/存储不依赖 `#business`；本模块所在层与结构种类及 `#business` 标签一致 |
| 操作最小性与 `bias-free` `module state` | `exported operation` 仅含承诺所需，展开区分有观察者且导出有真实消费者（核查 `hint.export`）；`module state` 仅含本模块守住的数学模型事实而非存储布局 |
| 精度边界与反 `fudge factor` | 每处精确约束均有附着 `REQ-*` 或 `falsifiable hazard` 支撑（禁凭模块头自写承诺自证），余下留签名/`token`/`is not yet specified`；禁收 `fudge factor`（`caller-asserted boolean predicate`）冒充值结构校验 |
| `specification determinacy` 与 `precisification` | 按 `SSOT-6` 核对：`determined` 查出处并核边界值；无关处 `intentional underspecification` 与 `spec.loose` 即合法终态，禁判漏约束，仅对明确追问项区分 `implementation-defined` 与 `vague`；`nondeterministic` 结局有出处且调用方接住；`vague` 如实写 `@<precisification>` 且仅模糊点不同 |
| 禁状态机与跨模块先后 | `module state` 无生命周期阶段枚举，操作可调用性不由阶段字段决定；跨模块调用先后不写进 `pre` |
| 三层分离与 `theory-layer purity gate` | 仅服务单一 `#business` 的定义移归该业务（核查 `hint.single-business`）；混杂通用保证与业务附加条件的约束须拆开；跨模块共享 `value algebra` 抽入 `theory` 层 |
| `representation exposure`（`struct`） | 仅存在外部 `eliminator` / `projection`（读字段、`variant` 匹配或 `mk_` 构造）的类型带 `struct`；核查 `hint.struct-unread`（仅 import/标注不算） |
| `module state` 无冗余 | 核查 `hint.state-unused`，删去从未被读写的 `state field`；核查 `spec.split-record`，键恒相同的映射合为一个 `record` 映射 |
| 非法状态写不出来 | 同一对象互斥或联动的事实写成 `union type`（核查 `spec.illegal-states`、`hint.unstated-relation`、`hint.unjudged-inv`）；保留并列字段须有 `frame condition` 隔离等具体理由 |
| 函数还是操作 | 不读写 `module state` 的定义须写为纯函数而非操作（核查 `hint.no-ext`） |
| 无类型字符串 | 身份、封闭取值与结构化数据不用 `seq of char` 或 `seq1 of char`（核查 `hint.string`） |
| 恒真与不可满足 | 无空洞子句冒充约束，也无过严条件封死合法调用（核查 `hint.sampled`） |
| `frame condition`（`or` 分支全约束 `ext wr`） | 人工逐个 `or` 分支核对每个 `ext wr` `state field` 均有显式约束（`manual-audit-only invariants`） |
| `single-owner` 与接口自我保护 | 按 `VDM-3` 核对定义归 `single-owner`、行为归做出方、接口通过 `pre`/类型自我保护不依赖调用方自觉 |
| `domain assumption` 不冒充 `inv` | 外部世界本身成立的 `domain assumption` 或外部环境假设均不得写成模块 `inv`，命中判 `blocker` |
| `REQ-*` 与 `traceability allocation` | 按 `SSOT-2` 核对本模块附着 `REQ-*` 与 `requirements.md` 中 `contract` `allocation target` 双向一致 |

## VCTR-3 违反实例与显式函数边界实测

- **违反实例核对**：仅对每个 `pre`、`post`、`inv` 核对违反实例并确认规格拒绝它；按 `VDM-6` 运行 `ssot eval <design> <M> '<expr>' [--bind …] [--precisification <name> | --prec <name>]` 求；同一调用允许多个结果时确认确属 `underspecified`。
- **显式函数边界值**：用 `ssot eval` 核对边界输入算出的值。期望值取自 `REQ-*` 与技术期望注释（`test oracle`，变体取对应 `precisification`），绝不从函数体反推；注释无出处或与定义矛盾时按 `SSOT-6` 删或改；有 `@<precisification>` 时在出现差别的每个变体下各求一次。

## VCTR-4 交付模板

每条发现标明 `verdict`：`blocker`（硬规范违规、过度建模、`implementation bias`/无 `behavioral observer` `state inv`/`domain assumption` 入 `inv`、逻辑/状态/边界缺陷、既有需求或 `falsifiable hazard` 下的漏约束、本切片 `error`、`resource.deadline` 未完成）、`non-blocking`（轻微表述建议）、`tooling-bug`（文件无错但检查器或 `ssot eval` 结果与规格不符；附命令、输出与位置交用户，不改设计迁就工具）、`human-decision`（多 `precisification` 选型、未经拍板写死 `candidate legacy invariant`、无来源或冲突来源的注释/定义矛盾）。

路由归属：整模块无需建模交 `ssot-judge`（重判去 `#contract` 并走 `deletion path`）；本模块局部问题（含局部过度展开、`vagueness` 压成 `underspecified`/写死、变体超模糊点）交 `ssot-write-contract`（本 `target`）；属另一 `#contract` 元素交其 `ssot-write-contract`；理论缺误交 `ssot-write-theory`；`value algebra` 抽离或落点错交 `ssot-judge`；结构问题（含分层与种类/`#business` 不符）交 `ssot-write-level`（`E` 父视图）。

- **专项归属**：`gen.stale` 只重跑 `ssot gen`（`.gen/structure*.json` 交 `ssot-write-level` `index`，`.gen/contract*.qnt` 交 `ssot-write-contract` `global`）；`replay.*` 交 `ssot-write-behavior`（`<Q>`）。
- **需求、注释与裁决**：`REQ-*` 锚点或 `allocation target` 错交写作切片，片段划分错交 `ssot-requirement`（`SSOT-2`）；注释矛盾以有来源方为准，双无或各有来源交用户（`SSOT-6`）；`tooling-bug` 与选 `precisification` 交用户。

```markdown
### 发现列表（无发现则写“未发现问题”）
- **[verdict: blocker | non-blocking | tooling-bug | human-decision]** `<检查项>`
  - **位置**：`<contract/<fqn>.vdmsl:<行>（变体写变体文件名）+ 定义名>`（多 precisification 标 `<name>`）
  - **事实与理由**：<观察到的事实与原因；过度建模写明为何未过 formalization admission criteria 或超出最小区分；违反实例附 `ssot eval` 表达式与输出>
  - **归属**：`<skill>` / `<target>`（或 `用户`）

### `info` 逐条判断
- `<诊断代码> @ <位置> — 是问题 / 不构成问题 — <理由>`（是问题时同步记入发现列表）

### 零发现核对清单（仅“未发现问题”时填写；多 precisification 按名称分列）
- **过度建模核查结论**：`<说明本模块通过 formalization admission criteria 的 falsifiable hazard 或 REQ-* 依据，确认无实现泄漏与冗余展开>`
- **已核对违反实例的谓词**：`<经 ssot eval 核对的 pre / post / inv 列表>`
- **已核对算出值的显式函数**：`<函数名与边界输入>`
```
