---
name: ssot-write-contract
description: "SSoT contract module 写作任务卡：编写或删除 #contract 元素的 design/contract/<fqn>.vdmsl 及 @<precisification>（exported operation、module state、pre/post/inv、frame condition），同步 .gen/contract*.qnt 并交付评审。与 ssot、ssot-vdm 同读。"
hide: true
---

# ssot-write-contract：写一个元素的 `contract module`

> [!WARNING]
> **红线与隔离**：严禁把状态机进度字段放进 `module state`；严禁引入 `fudge factor`（`caller-asserted boolean predicate`）或无结构 `token` 哈希冒充跨模块校验；`ext wr` 每个 `state field` 须在 `post` 的每个 `or` 分支显式写明变化；遵守 `foundation-to-domain acyclic dependency`；严禁修改 `explain/`。写法细则见 `ssot-vdm`，本卡只给执行步骤。

`target` 为叶元素且带 `#contract` 的 `E` 的 `fqn`，或刚去掉 `#contract` 需走 `WCTR-1` `deletion path` 的 `E` 的 `fqn`（同步 `.gen/contract*.qnt` 的 `gen.stale` 时 `target` 为 `global`）。切片范围：`contract/<E 的 fqn>.vdmsl`（模块名 `M` 将 `.` 换 `_`）及 `contract/<E 的 fqn>@<precisification>.vdmsl`；视图 `V` 为 `E` 的父视图（`SSOT-4`）。

| 项 | 内容 |
|---|---|
| Input | `E` 的 `fqn`（或 `global`）；`reason`（`falsifiable hazard`、`REQ-*` 与精度、候选 `precisification`，或评审发现/`gen.stale`） |
| Read | `E` 在 `structure/*.c4` 的标题/描述/标签/关系；`reason` 点名的 `REQ-*` 与本模块已附着编号在 `requirements.md` 里的原文与 `traceability allocation`；`theory` 与其他 `contract` 模块的导出签名（`struct` 导出类型可读）；引用 `M` 的 `behavior module` 引用处；本模块及变体；`check`/`eval` 输出 |
| Write | `contract/<E 的 fqn>.vdmsl` 及全部 `@<precisification>.vdmsl`；`requirements.md` 中本切片增删 `REQ-*` 片段的 `allocation target` `contract`（移空时写 `unformalized`；不改原文与摘录） |
| Run | `ssot gen <design>`（多 `precisification` 禁传 `--precisification`/`--prec`）；`ssot check <design> --view <V>`（交付前加 `--guard-base <起点>`）；`ssot eval <design> <M> '<expr>' [--precisification <name> \| --prec <name>]`（`READ-3`） |
| Output | 改动摘要（含各 `precisification`）与附着 `REQ-*`；`check --view` 结果、退出码与留下的 `info`；`traceability allocation` 改动与交 `ssot-requirement` 编号；评审材料：设计目录与 `check --view <V>` 诊断 |
| Escalate | 见 `WCTR-4` |

## WCTR-1 核对承诺边界、Determinacy 与 `deletion path`

- **`deletion path`**：`E` 已不带 `#contract`（结构已展开它，或 `ssot-judge` 判定不再需要 `contract module`）时，本切片仅执行三步后直接交付：
  1. 删除 `contract/<E 的 fqn>.vdmsl` 及其全部 `contract/<E 的 fqn>@*.vdmsl`（如有 `orphaned overlay`，待形式评审通过后交主会话派发 `ssot:presenter` 按 `ssot-present` 清理）。
  2. 在输出中列出仍引用 `M` 的 `behavior module`（后续交 `ssot-write-behavior`）。
  3. 从 `requirements.md` 中本模块移除的 `REQ-*` 对应片段去掉 `allocation target` `contract`；若片段不再有其他目标，暂改为 `unformalized` 并交 `ssot-requirement` 重判。
- **承诺边界（`intentional underspecification`）**：读 `E` 的描述、关系与 `reason`。只写该 `falsifiable hazard` 或 `REQ-*` 要求 `E` 操作承诺的结果，精度收在 `reason` 边界（`VDM-2`）；实体进度阶段与跨模块先后不写进 `contract module`。
- **判定 `specification determinacy`**：按 `SSOT-1` 逐项选用写法（`determined` → `explicit function`/`struct`/唯一后态 `post`；`implementation-defined` → 仅 `pre`/`post` 的 `implicit function` 或 `opaque type`/`token`；`nondeterministic` → 隐式操作与带 `or` 的 `post`）；`vague` 项用 `reason` 给出的 `precisification` 名写变体文件，不压成 `token` 或猜死。

## WCTR-2 写 `contract module` 与边界实测

1. **头指令、`imports` 与分层**：顶部写 `-- @title: <short technical title>`（严禁在源码写外行中文导读）；遵循 `theory ← foundation/store contract ← #business contract` 无环分层（`foundation-to-domain acyclic dependency`，`VDM-1`）与 `single-owner` 规则，只 `import` 实际用到的符号（`VDM-4`）。
2. **`exported operation` 与反 `fudge factor`**：只导出有消费者的定义（其他模块、行为层、系统外调用方，或理论的 `law_*` 与活跃不透明构造函数）；跨模块领域结构校验须接收自 `theory/` 导入的结构化值，严禁引入 `fudge factor`（`caller-asserted boolean predicate`）或无结构 `token` 哈希。
3. **`module state`（`bias-free`）**：仅在约束要求时声明 `state`（带 `inv` 与 `init s == s = mk_...`），不预建无关 `state field`，每项区分须存在 `behavioral observer`（无 `implementation bias`）；同一对象互斥或联动的事实写成一个 `union type`，不拆成并列字段再用 `inv` 排除组合。
4. **`frame condition` 与 `on-demand lowering`**：按 `VDM-5` 写隐式操作（`ext rd`/`ext wr` `frame condition`、`pre`/`post`）、函数与未约束显式操作（`is not yet specified`）；面向 Quint `on-demand lowering` 的导出名、`arity` limit（`≤ 4`）与类型遵守 `VDM-4`。
5. **需求锚点与 `traceability allocation`**：在兑现需求的声明首行紧贴 `-- REQ-<编号>`（禁 `vacuous tagging`），维护 `requirements.md` 对应片段的 `allocation target` `contract`（`SSOT-2`）。
6. **`@<precisification>.vdmsl`**：按 `READ-2` 写 `contract/<E 的 fqn>@<precisification>.vdmsl`；用户已拍板时按 `READ-5` 执行 `resolve`。
7. **当场 `ssot eval` 边界实测**：按 `VDM-6` 逐项实测，问题当场修正：
   - **违反实例**：每写一条 `pre`/`post`/`inv`，用 `ssot eval` 确认规格拒绝违反实例。
   - **显式函数边界值**：每写一个 `explicit function`，对照需求与技术期望注释（`test oracle`）用 `ssot eval` 核对边界输出（绝不从函数体反推）。

## WCTR-3 检查与自查（含 `.gen/contract*.qnt` `gen.stale`）

- **`.gen/contract*.qnt` 的 `gen.stale` 专职处置**：当 `target = global` 或诊断报 `.gen/contract*.qnt` 的 `gen.stale` 时，仅运行 `ssot gen <design>` 同步派生文件，**不改任何源文件**，再重跑检查恢复下游结论。
- **本切片必修 `error`**：记起始提交、跑 `ssot gen` 与 `ssot check --view <V>`，修 `compile.vdm`、`contract.*`、`vdm.import-cycle`、`po.failed`、`spec.implicit`、`spec.arity`、`spec.illegal-states`、`requirement.anchor`、`precisification.name`、`gen.*`（`gen.stale` 仅当 `.gen/contract*.qnt` 落后或缺失时）。
- **`requirement.allocation` 处置**：本模块锚点与 `allocation target` `contract` 对不上时改 `allocation target`；片段本身对不上时交 `ssot-requirement`。
- **`replay.*` 与下游边界**：`replay.*` 诊断首归对应 `behavior module` 的 `ssot-write-behavior` 处置，本切片不抢接；仅当行为切片 `escalate` 证实本模块 `post` 或签名有误时修正。改签名、类型或 `module state` 后，下游 `behavior module` 所报 `compile.quint` 或回放错误交 `ssot-write-behavior`。
- **诊断与反过度建模自查**：核查留下的 `spec.loose`、`spec.loose-incomplete`、`hint.*`、`po.inconclusive` 等 `info`，确认无缺乏 `REQ-*` 或 `falsifiable hazard` 支撑的过度展开、无存储表结构/状态码/锁泄漏，对照 `VDM-8` 与 `VCTR-2` 逐项确认；不运行 `ssot render`。

## WCTR-4 `Escalation` 停工条件

遇到以下情形立即停工 `escalate`，不在本模块越界或凑合：

- **职责或结构错位**：定义持有者是别的元素、本模块混杂两个职责，或基础/存储模块里需要只为单一 `#business` 存在的定义 → 交回事实给 `ssot-write-level` 与 `E` 的父视图 id。
- **另一 `contract module` 缺定义**：持有者是另一个 `#contract` 元素且该模块缺定义 → 交回事实给该元素的 `ssot-write-contract`。
- **`theory` 抽象缺失**：依赖的 `theory module` 缺类型或纯函数，或需跨模块无状态 `value algebra` 避免 `fudge factor` → 已有模块交 `ssot-write-theory`；尚未建立交 `ssot-judge`。
- **操作无法承诺**：`reason` 要求的内容 `E` 的操作承诺不了 → 交回事实给 `ssot-judge` 重定落点。
- **跨模块联动 `vagueness`**：本模块模糊点要求其他模块按同一 `precisification` 分开写 → 交回事实与 `precisification` 名给对应写作 skill。

## WCTR-5 交付与现场检查单

按切片交付程序执行 `ssot check --view <V> --guard-base <起点>` 的 `write-scope guard` 核对：保留 `contract/<E 的 fqn>.vdmsl`、全部 `@<precisification>.vdmsl`、`.gen/` 及 `requirements.md` 中本切片 `allocation target` 改动；仅撤回本切片越界编辑，不动他人未提交改动，随后交付。

### WCTR-5.1 交付前检查单

`deletion path` 只勾选 `requirements.md` 一项，其余不适用。

- [ ] 零状态机进度字段、零 `fudge factor`，`ext wr` 每个 `state field` 在 `post` 每个 `or` 分支均已显式约束
- [ ] 每个 `pre`/`post`/`inv` 已用 `ssot eval` 核对违反实例；`explicit function` 已核对边界输出
- [ ] 本切片所有 `error` 已清零（`.gen/contract*.qnt` 无 `gen.stale`），`--guard-base` 越界改动已清理且他人改动未动
- [ ] `requirements.md` 中 `contract` `allocation target` 与本模块 `REQ-*` 锚点双向一致（`deletion path` 已移除）
- [ ] 每处展开类型、`state field`、谓词与显式函数均有 `REQ-*` 或 `falsifiable hazard` 支撑，无过度建模

### WCTR-5.2 交付模板

```markdown
- 切片：`ssot-write-contract` / target=`<E 的 fqn 或 global>`
- 改动摘要：<模块及 @<precisification> 改动；或 deletion path 与仍引用的 behavior module；或 gen.stale 同步>
- 需求与 traceability allocation：<附着/移除的 REQ-*、requirements.md 改动、交 ssot-requirement 的编号>
- 检查结果：`ssot check --view <V>` 退出码=`<0/1/3>`，本切片 error=0；留下的 `info`：<逐条列或无>
- Write-scope guard：`--guard-base <rev>` 归属说明（本切片保留 / 已撤越界 / 他人未动）
- 评审材料：设计目录=`<path>`；`check --view <V>` 诊断=<附或路径>
```
