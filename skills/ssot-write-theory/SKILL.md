---
name: ssot-write-theory
description: "SSoT theory module 写作任务卡：当 formalization admission criteria 或评审发现要求跨模块共用的无状态 value algebra、law_* 或 vague 候选需写 @<precisification> 时，编写或删除 design/theory/<T>.vdmsl，完成边界实测与检查并交付评审。先读 ssot 与 ssot-vdm。"
hide: true
---

# ssot-write-theory：写一个 `theory module`

> [!WARNING]
> **红线与隔离**：`theory/<T>.vdmsl` 严禁声明 `state` 或 `operations`，严禁 `import` 任何 `contract module`，严禁违背 `theory-layer purity gate` 塞入 `single-owner` 身份或状态枚举；严禁写过程体、直接应用 `implicit function`、替用户猜测 `vague` 答案，或修改 `explain/`。写法细则见 `ssot-vdm`，本卡只给执行步骤。

`target` 为 `theory module` 名 `T`（`^[A-Za-z][A-Za-z0-9_]*$`，不含 `.`，不撞契约模块名、`"contract"` 或 `"Vdm"`）。切片范围：`theory/<T>.vdmsl` 及其全部 `@<precisification>.vdmsl`。视图集 `V` 按 `SSOT-4` 取直接或传递 `import T` 的契约父视图（可为空）。

| 项 | 内容 |
|---|---|
| Input | `T`；`reason`（`falsifiable hazard`、`REQ-*`、跨模块共用 `value algebra` 与精度、`vague` 候选答案，或评审发现） |
| Read | `theory/<T>.vdmsl` 及 `@<precisification>` 文件；`T` 所 `import` 理论模块的导出签名（`struct` 导出类型可读）；导入 `T` 的 `contract module` `imports`/`exports` 及引用处 `pre`/`post`；`requirements.md` 原文与 `traceability allocation`；`check`/`eval` 输出 |
| Write | `theory/<T>.vdmsl` 及全部 `@<precisification>.vdmsl`；`requirements.md` 中本切片增删 `REQ-*` 片段的 `allocation target` `theory`（移空时写 `unformalized`；不改原文与摘录） |
| Run | `ssot gen <design>`；`ssot check <design>`（`--view`/`--guard-base` 按切片交付程序）；`ssot eval <design> <T> '<expr>' [--bind …] [--precisification <name> \| --prec <name>]` |
| Output | 改动摘要与附着 `REQ-*`；`check` 结果、退出码与留下的 `info`；交 `ssot-requirement` 的编号（如有）；评审材料：设计目录与 `check` 诊断 |
| Escalate | 见 `WTHY-4` |

## WTHY-1 核对 `theory-layer purity gate`、Determinacy 与 `deletion path`

- **`deletion path`**：`ssot-judge` 判定 `T` 不再需要（如只剩 `single-owner`、应迁回 `contract module` 或退回代码）时，本切片仅执行三步后直接交付：
  1. 删除 `theory/<T>.vdmsl` 及其全部 `theory/<T>@*.vdmsl`（如有 `orphaned overlay`，待形式评审通过后交主会话派发 `ssot:presenter` 按 `ssot-present` 清理）。
  2. 在输出中列出仍 `import T` 的 `contract` 或 `theory` 模块（后续分别交 `ssot-write-contract` 或 `ssot-write-theory`）。
  3. 从 `requirements.md` 中本模块移除的 `REQ-*` 对应片段去掉 `allocation target` `theory`；若片段不再有其他目标，暂改为 `unformalized` 并交 `ssot-requirement` 重判。
- **`theory-layer purity gate` 与精度**：读 `reason`、相关需求原文与消费方契约边界；按 `VDM-1` `theory-layer purity gate` 核对每项定义确属跨模块共用无状态 `value algebra` 或可证伪 `law_*`，按 `VDM-3` 核对 `single-owner` 归属，精度收在 `reason` 指明的 `falsifiable hazard` 与故障边界。
- **判定 `specification determinacy`**：按 `SSOT-1` 逐项判定函数与定律——`determined` 写 `explicit function`（须有需求或 `falsifiable hazard` 支撑）；`implementation-defined` 写仅 `pre`/`post` 的 `implicit function`（写完按 `spec.loose` 确认）；`vague` 按 `WTHY-2` 写 `@<precisification>.vdmsl`，严禁压成 `token` 或猜写显式体。

## WTHY-2 写 `theory module` 与边界实测

1. **文件、头指令与 `imports`**：写 `theory/<T>.vdmsl`，恰含 1 个同名模块 `module <T>`；顶部写 `-- @title: <short technical title>`，仅保留简短技术期望规格（供 `ssot eval` 作 `test oracle`），严禁写入面向外行的中文导读；零 `state`、零 `operations`，只 `import` 其他 `theory module` 且无环。
2. **类型、`inv` 与常量**：按 `VDM-5` 写 `types`（`quote literal`、`union type`、`record`）、`inv` 与 `values`；按需 `representation exposure`，仅当外部存在 `eliminator` / `projection`（读字段、`variant` 匹配或 `mk_` 构造）时导出 `struct`，其余保持 `opaque type`。
3. **纯函数与 `law_*`**：按 `specification determinacy` 写 `explicit function`（递归配 `measure`，禁过程体）或 `implicit function`（禁直接应用，改用 `post_<f>`）；交 QuickCheck 检验的代数定律写成导出布尔函数 `law_*` 并附 `post RESULT`。
4. **需求锚点与 `traceability allocation`**：在兑现需求的声明首行紧贴 `-- REQ-<编号>`（禁 `vacuous tagging`），同步维护 `requirements.md` 对应片段的 `allocation target` `theory`（`SSOT-2`）。
5. **`@<precisification>.vdmsl`**：`reason` 含 `vague` 候选答案时，按 `READ-2` 写 `theory/<T>@<precisification>.vdmsl`；用户已拍板时按 `READ-5` 执行 `resolve`。
6. **当场 `ssot eval` 边界实测**：写完按 `VDM-6` 用 `ssot eval`（多 `precisification` 传 `--precisification <name>` / `--prec <name>`）实测两类，问题当场修正：
   - **违反实例**：为每个 `pre`、隐式 `post`、`inv` 与 `law_*` 确认规格拒绝违反实例；同一输入允许多个结果时，确认确属 `underspecified`。
   - **显式函数边界值**：对照需求与 `test oracle` 注释核对 `explicit function` 边界输出（绝不从函数体反推）。

## WTHY-3 检查与自查

- **生成与检查**：按 `SSOT-4` 记起始提交、跑 `ssot gen` 与对 `V` 的 `ssot check --view`（`V` 为空全量）。
- **本切片必修 `error`**：`compile.vdm`、`theory.module`、`vdm.import-cycle`、`contract.layering`、`contract.body`、`spec.implicit`、`spec.arity`、`spec.illegal-states`、`po.failed`、`requirement.anchor`、本模块 `precisification.name`，以及本模块导出引发的 `gen.unmappable`/`gen.names`。
- **非本切片 `gen.*`**：`.gen/contract*.qnt` 的 `gen.stale` 归 `ssot-write-contract`（`global`），`gen.function` 为 `info`。
- **移交下游**：改动导出类型或函数签名后，导入本模块的 `contract` 或 `behavior` 模块所报编译或回放错误不越界改，分别交 `ssot-write-contract` 或 `ssot-write-behavior`。
- **诊断与反过度建模自查**：核查留下的 `spec.loose`、`spec.loose-incomplete`、`hint.*`、`po.inconclusive` 等 `info`（确认无单业务泄漏、无无用导出、无缺乏 `REQ-*` 或跨模块 `falsifiable hazard` 支撑的过度展开），对照 `VDM-8` 与 `VTHY-2` 逐项确认；不运行 `ssot render`。

## WTHY-4 `Escalation` 停工条件

遇到以下情形立即停工 `escalate`，不在理论层猜测或变通：

- **`single-owner` 或单业务泄漏**：某定义实为单一运行时持有者所有，或仅服务单一 `#business` 元素 → 交回事实给该持有者的 `ssot-write-contract`（尚无 `#contract` 先交 `ssot-judge` 与 `ssot-write-level`）。
- **上游理论缺失**：依赖的另一 `theory module` 缺定义或签名不符 → 交回事实给该模块的 `ssot-write-theory`。
- **超出 `value algebra` 边界**：`reason` 要求的约束涉及运行时状态演化、跨模块先后或崩溃收束 → 交回事实给 `ssot-judge` 重定落点。
- **缺失候选 `precisification`**：写作中发现 `vagueness` 而 `reason` 未给候选答案 → 不猜一个，交回事实给 `ssot-judge` 判出 `precisification family`（或交用户拍板）。

## WTHY-5 交付与现场检查单

按切片交付程序执行 `--guard-base <起点>` 的 `write-scope guard` 核对：保留 `theory/<T>.vdmsl`、全部 `@<precisification>.vdmsl`、`.gen/` 及 `requirements.md` 中本切片 `allocation target` 改动；仅撤回本切片越界编辑，不动他人未提交改动，随后交付。

### WTHY-5.1 交付前检查单

`deletion path` 只勾选 `requirements.md` 一项，其余不适用。

- [ ] 零 `state`、零 `operations`，只 `import` `theory module` 且无环，符合 `theory-layer purity gate`
- [ ] 每个 `pre`、隐式 `post`、`inv`、`law_*` 已用 `ssot eval` 核对违反实例；`explicit function` 已核对边界输出
- [ ] 本切片所有 `error` 已清零，`--guard-base` 越界改动已清理且他人改动未动
- [ ] `requirements.md` 中 `theory` `allocation target` 与本模块 `REQ-*` 锚点双向一致（`deletion path` 已移除）
- [ ] 每项展开类型、纯函数与 `law_*` 均有 `REQ-*` 或跨模块 `falsifiable hazard` 支撑，无过度建模

### WTHY-5.2 交付模板

```markdown
- 切片：`ssot-write-theory` / target=`<T>`
- 改动摘要：<模块及 @<precisification> 改动；或 deletion path 与仍 import 的下游模块>
- 需求与 traceability allocation：<附着/移除的 REQ-*、requirements.md 改动、交 ssot-requirement 的编号>
- 检查结果：`ssot check` 退出码=`<0/1/3>`，本切片 error=0；留下的 `info`：<逐条列或无>
- Write-scope guard：`--guard-base <rev>` 归属说明（本切片保留 / 已撤越界 / 他人未动）
- 评审材料：设计目录=`<path>`；`check` 诊断=<附或路径>
```
