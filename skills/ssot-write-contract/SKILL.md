---
name: ssot-write-contract
description: SSoT 契约模块写作任务卡：编写或删除 #contract 元素的 design/contract/<fqn>.vdmsl 及其解释变体（端口、state、pre/post/inv），同步 .gen/contract*.qnt 并交付评审。与 ssot、ssot-vdm 同读。
hide: true
---

# ssot-write-contract：写一个元素的契约模块

> [!WARNING]
> **红线与隔离**：严禁把状态机进度字段放进 `state`；严禁让调用方传自报布尔或 `token` 哈希冒充跨模块校验；`ext wr` 每个分量须在 `post` 的每个 `or` 分支显式写明变化；架构/存储模块严禁 `import` `#business` 模块。写法细则见 `ssot-vdm`，本卡只给执行步骤。

`scope` 为无子元素、带 `#contract` 元素 `E` 的 `fqn`，或刚去掉 `#contract` 需触发 `WCTR-1` 删除特例的元素 `E` 的 `fqn`（同步 `.gen/contract*.qnt` 的 `gen.fresh` 时 `scope` 为 `global`）。切片范围：`contract/<E 的 fqn>.vdmsl`（模块名 `M` 将 `.` 换 `_`）及解释变体 `contract/<E 的 fqn>@<解释名>.vdmsl`；视图 `V` 为 `E` 的父视图（`SSOT-4`）。

| 项 | 内容 |
|---|---|
| 输入 | `E` 的 `fqn`（或 `global`）；`reason`（担心、需求编号与精度、候选解释名与答案，或评审发现/`gen.fresh`） |
| 可读 | `E` 在 `structure/*.c4` 的标题/描述/标签/关系；`reason` 点名的 `REQ-*` 与本模块已附着编号在 `requirements.md` 里的原文与归属行；理论与其他契约模块的导出签名（`struct` 导出类型定义可读）；引用 `M` 的行为模块引用处；本模块及变体；`check`/`eval`/`render` 输出 |
| 可改 | `contract/<E 的 fqn>.vdmsl` 及全部解释变体；`requirements.md` 中本切片增删编号片段的回答方 `契约`（移空时写 `尚未形式化`；不改原文与片段） |
| 可运行 | `ssot gen <design>`（多解释禁止传 `--reading`）；`ssot check <design> --scope <V>`（交付前加 `--base <起点>`）；`ssot eval <design> <M> '<表达式>'` 与 `ssot render <design>`（多解释均加 `--reading <解释名>`，依据 `READ-3`） |
| 输出 | 改动摘要（含各变体解释）与附着 `REQ-*`；`check --scope` 结果、退出码与留下的 `info`；回答方改动与交 `ssot-requirement` 编号；评审材料：`layers`、`box:<M>`、`examples:<M>`、`types:<M>`、`promises:<M>`、`access:<M>`（有 `state` 时）、设计目录与 `check --scope <V>` 诊断 |
| 上抛 | 见 `WCTR-4` |

## WCTR-1 核对承诺边界、状态与删除特例

- **删除特例**：`E` 已不带 `#contract`（结构已展开它，或深入判断认为不再需要契约模块）时，本切片仅执行三步后直接交付：
  1. 删除 `contract/<E 的 fqn>.vdmsl` 及其全部解释变体 `contract/<E 的 fqn>@*.vdmsl`（如有孤立 `explain/` 侧车，呈现期用 `ssot explain prune` 清理）。
  2. 在输出中列出仍引用 `M` 的行为模块（后续交 `ssot-write-behavior`）。
  3. 从 `requirements.md` 中本模块移除的 `REQ-*` 锚点对应片段去掉回答方 `契约`；若片段不再有其他回答方，暂改为 `尚未形式化` 以保持格式合法并交 `ssot-requirement` 重判。
- **承诺边界**：读 `E` 的描述、关系与 `reason`。只写该担心或需求要求 `E` 端口承诺的结果，精度收在 `reason` 指明的边界（`VDM-2`）；为实体记进度的阶段与跨模块先后不写进契约模块。
- **判定问题状态**：按 `SSOT-1` 四种状态表逐项判定并取对应写法（已定→显式体/`struct`/唯一后态 `post`；实现者自由→仅 `pre`/`post` 隐式函数或 `token`；环境自由→隐式操作与带 `or` `post`）；模糊项用 `reason` 给出的解释名写解释变体，不压成 `token` 或猜死。

## WCTR-2 写契约模块与边界验证

1. **`imports` 与分层**：遵循 `理论模块 ← 架构/存储契约 ← 业务契约` 三层无环分层（`VDM-1`）与单持有者规则，只 `import` 实际用到的符号（`VDM-4`）。
2. **端口与反凑数**：只导出有消费者的定义（消费者指其他模块、接线、系统外调用方，或理论的 `law_*` 与活跃不透明构造函数）；跨模块领域结构的校验或派生须接收导入自 `theory/` 的结构化值，不用调用方自报布尔标志或无结构 `token` 哈希冒充。
3. **反馈线（`state`）**：仅在约束要求时声明 `state`（带 `inv` 与 `init s == s = mk_...`），不预建无关状态。
4. **端口承诺与 Quint 降级**：按 `VDM-5` 写隐式操作（`ext rd/wr`、`pre`/`post`）、函数与未约束显式操作（`is not yet specified`）；面向 Quint 的导出名、形参与类型遵守 `VDM-4`。
5. **需求锚点与回答方**：在兑现需求的声明首行紧贴 `-- REQ-<编号>`，维护 `requirements.md` 对应片段回答方 `契约`（`SSOT-2`）。
6. **解释变体**：按 `READ-2` 写 `contract/<E 的 fqn>@<解释名>.vdmsl`；用户已选定时按 `READ-5` 消解。
7. **当场边界验证**：按 `VDM-6` 逐项验证，问题当场修正（测试实例仅用于本次调用）：
   - **违反实例**：每写一条 `pre`/`post`/`inv`，先核对 `examples:<M>`，未覆盖项（如契约内函数的 `pre`/`post`）用 `ssot eval` 确认规格拒绝违反实例。
   - **显式函数边界值**：每写一个显式函数，对照需求与说明注释用 `ssot eval` 核对边界输入算出的值（不从函数体推）。

## WCTR-3 检查与渲染自查（含 `.gen/contract*.qnt` `gen.fresh`）

- **`.gen/contract*.qnt` 的 `gen.fresh` 专职处置**：当 `scope = global` 或诊断报 `.gen/contract*.qnt` 的 `gen.fresh` 时，仅运行 `ssot gen <design>` 同步派生文件，**不改任何源文件**，再重跑检查使被挡住的下游恢复结论。
- **本切片必修 `error`**：记起始提交、跑 `ssot gen` 与 `ssot check --scope <V>`，修 `compile.vdm`、`contract.*`（含 `contract.po` 反例）、`spec.implicit`、`spec.arity`、`spec.po-space`、`requirement.anchor`、`gen.*`（`gen.fresh` 仅当 `.gen/contract*.qnt` 落后或缺失时）。
- **`requirement.answer` 处置**：本模块锚点与回答方 `契约` 对不上时改回答方；片段本身对不上时交 `ssot-requirement`。
- **`replay.*` 与下游边界**：`replay.*` 诊断首归对应行为模块的 `ssot-write-behavior` 处置，本切片不抢接；仅当行为切片上抛证实本模块 `post` 或签名有误时由本切片修正。改了签名、类型或反馈线后，接入本模块的行为模块报 `compile.quint` 或回放错误交 `ssot-write-behavior`。
- **渲染自查**：运行 `ssot render`（多解释加 `--reading <解释名>`），逐张自查 `layers`、`box:<M>`、`examples:<M>`、`types:<M>`、`promises:<M>`、`access:<M>`（有 `state` 时）及留下的 `spec.loose` 等 `info`。

## WCTR-4 上抛停工条件

遇到以下情形立即停工上抛，不在本模块越界或凑合：

- **职责或结构错位**：定义持有者是别的元素、本模块混着两个职责，或架构/存储模块里需要只为单一业务存在的定义 → 交回事实给 `ssot-write-level` 与 `E` 的父视图 id。
- **另一契约模块缺定义**：持有者是另一个已带 `#contract` 元素且该模块缺定义 → 交回事实给该元素的 `ssot-write-contract`。
- **理论抽象缺失**：依赖的理论模块缺类型或纯函数，或需跨模块无状态值代数以避免自报布尔凑数 → 已有理论模块交 `ssot-write-theory`；尚未建立交 `ssot-judge` 判断是否立新理论模块。
- **端口无法承诺**：`reason` 要求的内容 `E` 的端口承诺不了 → 交回事实给 `ssot-judge` 重定落点。
- **跨模块联动模糊**：本模块的模糊点要求其他模块按同一解释分开写 → 交回事实与解释名给对应模块的写作 skill。

## WCTR-5 交付与现场检查单

按切片交付程序执行 `ssot check --scope <V> --base <起点>`：保留 `contract/<E 的 fqn>.vdmsl`、全部解释变体、`.gen/` 及 `requirements.md` 中本切片回答方改动；仅撤回本切片越界编辑，不动他人未提交改动；重跑 `ssot render` 后交付。

### 交付前检查单

删除特例只勾选 `requirements.md` 回答方一项，其余不适用。

- [ ] 零状态机进度字段、零自报布尔凑数，`ext wr` 每个分量在 `post` 每个 `or` 分支均已显式约束
- [ ] 每个 `pre`/`post`/`inv` 已核对违反实例；显式函数已核对边界算出值
- [ ] 本切片所有 `error` 已清零（`.gen/contract*.qnt` 无 `gen.fresh`），`--base` 越界改动已清理且他人改动未动
- [ ] `requirements.md` 中 `契约` 回答方与本模块 `REQ-*` 锚点一致（删除特例已移除对应回答方）
- [ ] 已导出 `layers`、`box:<M>`、`examples:<M>`、`types:<M>`、`promises:<M>` 与 `access:<M>`（有 `state` 时）

### 交付模板

```markdown
- 切片：`ssot-write-contract` / scope=`<E 的 fqn 或 global>`
- 改动摘要：<模块及各变体解释改动；或删除特例与仍引用的行为模块；或 gen.fresh 同步>
- 需求与回答方：<附着/移除的 REQ-*、requirements.md 改动、交 ssot-requirement 的编号>
- 检查结果：`ssot check --scope <V>` 退出码=`<0/1/3>`，本切片 error=0；留下的 `info`：<逐条列或无>
- 越界核对：`--base <rev>` 归属说明（本切片保留 / 已撤越界 / 他人未动）
- 评审材料（ssot render ID）：`layers`、`box:<M>`、`examples:<M>`、`types:<M>`、`promises:<M>`、`access:<M>`（有 state 时）；设计目录=`<path>`；`check --scope <V>` 诊断=<附或路径>
```
