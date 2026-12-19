---
name: ssot-write-theory
description: SSoT 理论模块写作任务卡：当深入判断或评审发现要求跨模块共用的无状态值代数、`law_*` 或设计未选定答案需写解释变体时，编写或删除 design/theory/<T>.vdmsl 及其解释变体，完成边界自验、检查渲染并交付评审。先读 ssot，与 ssot-vdm 同读。
hide: true
---

# ssot-write-theory：写一个理论模块

> [!WARNING]
> **红线与隔离**：`theory/<T>.vdmsl` 严禁声明 `state` 或 `operations`，严禁 `import` 契约模块，严禁充当单持有者身份或状态枚举垃圾场；严禁写过程体、直接应用隐式函数，或替用户猜测未选定的答案。写法细则见 `ssot-vdm`，本卡只给执行步骤。

`scope` 为理论模块名 `T`（`^[A-Za-z][A-Za-z0-9_]*$`，不含 `.`，不撞契约模块名、`"contract"` 或 `"Vdm"`）。切片范围：`theory/<T>.vdmsl` 及其全部解释变体 `theory/<T>@<解释名>.vdmsl`。视图集 `V` 按 `SSOT-4` 取直接或传递 `import T` 的契约父视图（可为空）。

| 项 | 内容 |
|---|---|
| 输入 | `T`；`reason`（深入判断交出的担心、需求编号、跨模块共用值代数与精度、设计未选定的候选答案，或评审发现） |
| 可读 | `theory/<T>.vdmsl` 及变体与已有解释名；`T` 所 `import` 理论模块的导出签名（`struct` 导出类型定义可读）；导入 `T` 的契约模块 `imports`/`exports` 及引用处 `pre`/`post`；`requirements.md` 相关原文与归属行；`check`/`eval`/`render` 输出 |
| 可改 | `theory/<T>.vdmsl` 及全部解释变体；`requirements.md` 中本切片增删编号片段的回答方 `理论`（移空时写 `尚未形式化`；不改原文与片段） |
| 可运行 | `ssot gen <design>`；`ssot check <design>`（`--scope`/`--base` 按切片交付程序）；`ssot eval <design> <T> '<表达式>' [--bind …] [--reading <解释名>]`；`ssot render <design>`（多解释均加 `--reading <解释名>`） |
| 输出 | 改动摘要与附着 `REQ-*`；`check` 结果、退出码与留下的 `info`；交 `ssot-requirement` 的编号（如有）；评审材料：`layers`、`theory:<T>`、`examples:<T>`、`types:<T>`、`promises:<T>`、设计目录与 `check` 诊断 |
| 上抛 | 见 `WTHY-4` |

## WTHY-1 核对准入护栏、状态与删除特例

- **删除特例**：深入判断认为 `T` 不再需要（如只剩单一持有者、应迁回契约模块或退回代码）时，本切片仅执行三步后直接交付：
  1. 删除 `theory/<T>.vdmsl` 及其全部解释变体 `theory/<T>@*.vdmsl`（如有孤立 `explain/` 侧车，呈现期用 `ssot explain prune` 清理）。
  2. 在输出中列出仍 `import T` 的契约模块或其他理论模块（后续分别交 `ssot-write-contract` 或 `ssot-write-theory`）。
  3. 从 `requirements.md` 中本模块移除的 `REQ-*` 锚点对应片段去掉回答方 `理论`；若片段不再有其他回答方，暂改为 `尚未形式化` 以保持格式合法并交 `ssot-requirement` 重判。
- **准入护栏与精度**：读 `reason`、相关需求原文与消费方契约边界；按 `VDM-1` 防垃圾场准入护栏核对每项定义确属跨模块共用无状态值代数或可证伪 `law_*`，按 `VDM-3` 核对定义归属与单持有者，精度收在 `reason` 指明的担心、需求与热点故障边界。
- **判定问题状态**：按 `SSOT-1` 四种状态表逐项判定每个函数与定律——已定写显式体（每个显式函数体均须有需求支撑），实现者自由写隐式函数（仅 `pre`/`post`，须确属有意给实现者的自由，写完按 `spec.loose` 逐处确认），模糊（设计未选定）按 `WTHY-2` 写成解释变体，不得压成 `token` 或猜作函数体。

## WTHY-2 写理论模块与边界验证

1. **文件、头注释与 `imports`**：写 `theory/<T>.vdmsl`，恰含 1 个同名模块 `module <T>`；头注释按 `VDM-2` 写明纯值代数与精度边界，不写决策论证或为何不放单模块；零 `state`、零 `operations`，只 `import` 其他理论模块且无环。
2. **类型、不变式与常量**：按 `VDM-5` 写 `types`、`inv` 与 `values`；需被调用方或行为模块构造、读字段或分支匹配的类型加 `struct`，其余保持不透明。
3. **纯函数与 `law_*` 代数定律**：按判定状态写显式函数（递归配 `measure`，禁过程体）或隐式函数（禁直接应用，改用 `post_<f>`）；交由 QuickCheck 检验的代数性质写成导出布尔函数 `law_*` 并附 `post RESULT`。
4. **需求锚点与回答方**：在兑现需求的声明首行紧贴 `-- REQ-<编号>`（不贴空占位），同步维护 `requirements.md` 对应片段的回答方 `理论`（`SSOT-2`）。
5. **解释变体**：`reason` 含设计未选定的候选答案时，按 `READ-2` 写 `theory/<T>@<解释名>.vdmsl`；用户已选定时按 `READ-5` 消解。
6. **当场边界验证**：写完先看 `examples:<T>`，再按 `VDM-6` 用 `ssot eval`（多解释加 `--reading <解释名>`）补测两类，问题当场修正（测试实例仅用于本次调用）：
   - **违反实例**：为每个 `pre`、隐式 `post`、`inv` 与 `law_*` 确认规格拒绝违反实例；示例图列多个允许结果时，逐个确认规格确不应规定选哪个。
   - **显式函数边界值**：对照需求与说明注释核对显式函数在边界输入上算出的值（不从函数体推）。

## WTHY-3 检查与渲染自查

- **生成与检查**：按 `SSOT-4` 记起始提交、跑 `ssot gen` 与对 `V` 的 `ssot check --scope`（`V` 为空全量）。
- **本切片必修 `error`**：`compile.vdm`、`theory.module`、`contract.imports`、`contract.layering`、`contract.body`、`spec.implicit`、`spec.arity`、`spec.po-space`、`requirement.anchor`、本模块变体 `reading.name`、`contract.po`（QuickCheck 反例），及本模块导出引发的 `gen.unmappable`/`gen.names`。
- **非本切片 `gen.*`**：`.gen/contract*.qnt` 的 `gen.fresh` 归 `ssot-write-contract`（`global`），`gen.function` 为 `info`。
- **移交下游**：改动导出类型或函数签名后，导入本模块的契约模块或下游行为模块报的编译或回放错误不越界改，分别交 `ssot-write-contract` 或 `ssot-write-behavior`。
- **渲染自查**：运行 `ssot render`（多解释加 `--reading <解释名>`），逐张自查 `layers`、`theory:<T>`、`examples:<T>`、`types:<T>`、`promises:<T>` 与留下的 `spec.loose` 等 `info`（确认无单业务泄漏、无无用导出、无错画遮挡），再对照 `VDM-8` 写作自查检查单与 `VTHY-2` 评审检查单逐项确认。

## WTHY-4 上抛停工条件

遇到以下情形立即停工上抛，不在理论层猜测或变通：

- **单一持有者或单业务泄漏**：某定义实际只有一个运行时状态持有者，或只服务单一 `#business` 元素 → 交回事实给该持有者的 `ssot-write-contract`（尚无 `#contract` 先交 `ssot-judge` 与 `ssot-write-level`）。
- **上游理论缺失**：依赖的另一理论模块缺定义或签名不符 → 交回事实给该模块的 `ssot-write-theory`。
- **超出纯值代数边界**：`reason` 要求的约束涉及运行时状态演化、跨模块先后或崩溃收束 → 交回事实给 `ssot-judge` 重定落点。
- **缺失候选解释**：写作中发现设计者尚未选定答案而 `reason` 未给候选解释 → 不猜一个，交回事实给 `ssot-judge` 判出候选解释（或交用户选定）。

## WTHY-5 交付与现场检查单

按切片交付程序执行 `--base <起点>` 越界核对：保留 `theory/<T>.vdmsl`、全部解释变体、`.gen/` 及 `requirements.md` 中本切片回答方改动；仅撤回本切片越界编辑，不动他人未提交改动；重跑 `ssot render` 后交付。

### 交付前检查单

删除特例只勾选 `requirements.md` 回答方一项，其余不适用。

- [ ] 零 `state`、零 `operations`，只 `import` 理论模块且无环，符合防垃圾场准入护栏
- [ ] 每个 `pre`、隐式 `post`、`inv`、`law_*` 已核对违反实例；显式函数已核对边界算出值
- [ ] 本切片所有 `error` 已清零，`--base` 越界改动已清理且他人改动保持原样
- [ ] `requirements.md` 中 `理论` 回答方与本模块 `REQ-*` 锚点一致（删除特例已移除对应回答方）
- [ ] 已导出 `layers`、`theory:<T>`、`examples:<T>`、`types:<T>`、`promises:<T>`（多解释逐解释列出）

### 交付模板

```markdown
- 切片：`ssot-write-theory` / scope=`<T>`
- 改动摘要：<模块及各变体改动；或删除特例与仍 import 的下游模块>
- 需求与回答方：<附着/移除的 REQ-*、requirements.md 改动、交 ssot-requirement 的编号>
- 检查结果：`ssot check` 退出码=`<0/1/3>`，本切片 error=0；留下的 `info`：<逐条列或无>
- 越界核对：`--base <rev>` 归属说明（本切片保留 / 已撤越界 / 他人未动）
- 评审材料（ssot render ID）：`layers`、`theory:<T>`、`examples:<T>`、`types:<T>`、`promises:<T>`；设计目录=`<path>`；`check` 诊断=<附或路径>
```
