---
name: ssot-write-level
description: SSoT 结构层写作任务卡（LikeC4）：写元素直接子元素、本层关系与视图，跑 gen/check/render 自查并交付结构评审图；scope 为视图 id、index 或元素 fqn。先读 ssot 与 ssot-c4。
hide: true
---

# ssot-write-level：写元素的一层

写法、惯用法与禁止项见 `ssot-c4`，本任务卡只给执行步骤。

> [!WARNING]
> 1. **禁止跨层读取**：严禁读 `theory/`、`contract/`、`behavior/`、`.gen/contract*.qnt`；严禁读业务代码、测试、配置或旧文档（`SSOT-0`）。
> 2. **禁止越界修改**：严禁改元素 `E` 本身属性与上一层关系、孙辈元素、别的元素、别的视图、部署模型及下层载体，严禁手改 `.gen/`。

`scope` 是视图 `id`、`index` 或元素 `fqn`，下文 `V` 为本层视图 `id`：

- `scope` 是 `view <id> of E` 的 `id`：本切片为元素 `E` 的一层，`V = scope`；
- `scope` 是 `index`：本切片为顶层（无父元素 `E`，子元素即顶层元素），`V = index`；
- `scope` 是元素 `E` 的 `fqn`：`E` 尚无子元素与视图，`V` 按 `C4-4` 规则新取。

| 项 | 内容 |
|---|---|
| 输入 | `scope`；`reason`（需要某元素、某子元素成为带 `#contract` 的底层元素、或评审发现） |
| 可读 | `structure/*.c4`（`E` 本身、`E` 上一层关系、`E` 现有直接子元素、与 `E` 有关系的外部元素、`views` 块）；`requirements.md`；`ssot check`/`render` 输出。**禁读** `theory/`、`contract/`、`behavior/`、`.gen/contract*.qnt` |
| 可改 | `structure/*.c4` 中 `E` 的直接子元素（种类/id/标题/描述/`technology`/标签/`metadata group`/`metadata codeRef`）、本层关系、视图 `V`；本层新增所需 `specification` 种类与标签；给带 `#contract` 的 `E` 展开子元素时去掉其 `#contract`；对应解释变体 |
| 可运行 | `ssot gen <design>`；`ssot check <design> --scope <V>`（交付前加 `--base <起点提交>`）；`ssot render <design>`；多解释按 `READ-3` 传 `--reading <解释名>` |
| 输出 | 改动的元素与关系清单；`check --scope <V>` 结果、退出码与保留 `info`；移交他切片的下游 error；`ssot render` 输出的 C4 图片路径与顺序（供结构评审） |
| 上抛 | 触发 `WLVL-4` 情形时交回观察到的事实，给 `E` 的父元素视图（`E` 在顶层时为 `index`） |

## WLVL-1 核对上一层边界

1. 执行 `git rev-parse HEAD` 记录起点提交。
2. 运行 `ssot render <design>`，查看上一层渲染图里 `E` 的职责与对外箭头（`scope = index` 时无上一层，直接进入 `WLVL-2`）。
3. 确认本层严守三条边界：
   - 上一层 `E` 的每条关系，在本层都要能看出由哪个子元素承担；
   - 不得让 `E` 的子元素连向 `E` 在上一层没有关系的外部元素；
   - `E` 无对外关系、仅有子元素间交互时，本层按职责自由划分。
4. 判断 `E` 是否展开：默认领域架构模式画上下文与容器两层，组件层按需画；显式选用机制与代码边界模式（`C4-8`）时，允许直接展开机制关键容器至 `component` 层以呈现跨边界防线交接。决定不展开时，不写子元素与视图，在输出写明理由即止。

## WLVL-2 写子元素、本层关系与视图（含结构解释变体）

1. **子元素**：按 `C4-1` 层级写（`system` → `container`/`store`，`container` → `component`，`store` 不展开）；写一句职责，`container`/`store` 写 `technology`。同层兄弟各管一块，不按步骤、角色或单文件照抄切分；机制模式（`C4-8`）可按类型/校验/信任机制切分并将源码路径写入 `metadata codeRef`。同父兄弟逻辑分组写 `metadata group`。
2. **外部元素与存储**：外部系统与他方负责部分不展开，写为带 `#external` 的顶层 `system`；本系统拥有、托管在别处的存储写为本系统的 `store`。
3. **本层关系**：连在子元素之间，以及子元素与 `E` 在上一层有关系的外部元素 `X` 之间（写 `X` 本身，不写 `X` 的子元素）。标题用本层短动词短语，顺箭头读成一句话；从 `X` 指向子元素的关系也由本层声明，不改 `X`。
4. **视图 `V`**：有 `E` 时写 `view <V> of E`（含 `title`、`description`、`include *`）；`V = index` 时写 `view index`（不带 `of`）。不写样式、布局与分组规则（由 `ssot render` 计算）。
5. **契约标记 `#contract`**：
   - 仅在 `reason` 明确某无子元素节点需契约模块时加 `#contract`；若 `ssot-judge` 判某叶节点不再需要，可按 `reason` 去掉其 `#contract`（交 `ssot-write-contract` 删除特例）。
   - 若 `E` 原带 `#contract` 而本层按结构理由展开子元素，须去掉 `E` 的 `#contract`：原契约作废，不预设由子元素继承；在输出写明此事，交 `ssot-judge` 对原模块承担的担心与新的子元素重新判断：可能由某个子元素承担，可能由几个子元素的接线承担，也可能不再需要契约模块（这时原模块由 `ssot-write-contract` 删除）。
6. **禁止预建**：不写无职责子元素、无调用关系、预留标签，也不为承载共享纯值代数捏造假元素（理论模块归 `design/theory/`，不进 C4）。
7. **结构解释变体**：存在未定候选结构划分时，按 `READ-2` 写 `structure/<文件名>@<解释名>.c4`（完整文件、仅在模糊点不同）；用户拍板后按 `READ-5` 消解。

## WLVL-3 检查与渲染自查（含 .gen/structure*.json gen.fresh）

按 `SSOT-4` 运行 `ssot gen <design>` 与 `ssot check <design> --scope <V>`，并按以下归属处置：

- **本切片必修 error**：
  - 本层引起的 `compile.c4`、`struct.*`、`vocab.slots`，以及新加或误标 `#contract` 在有子元素上引起的 `contract.module`；
  - `.gen/structure*.json` 落后或被手改报出的 `gen.fresh`（归 `ssot-write-level` 且 `scope = index`）：仅运行 `ssot gen <design>` 同步，不改任何源文件（`SSOT-6`）。
- **写入输出移交他切片的下游 error（本切片不改）**：
  - 删除、改名或改标签的子元素已有下一层或契约模块引起的下游 error；
  - 新加 `#contract` 的子元素尚无契约模块报出的 `contract.module`（交该元素的 `ssot-write-contract`）；
  - 去掉 `E` 或叶节点 `#contract` 后孤立 `contract/<fqn>.vdmsl` 报出的 `contract.module`（交 `ssot-judge` 重判 / `ssot-write-contract` 删除特例）；
  - 引用 `V` 中节点契约模块的行为模块诊断，以及行为层整体诊断。
- **渲染图自查**：运行 `ssot render <design>`，按 `C4-7` 对照上一层图与本层图，核对：上一层 `E` 的每个箭头在本层能否找到承担子元素；框内描述是一句话（`C4-2`）；箭头标题是短动词短语（`C4-3`）。

## WLVL-4 上抛停工条件

遇到以下任一情形立即停工，不在本层迁就：

- 某子元素需要连向 `E` 在上一层没有关系的外部元素；
- `E` 在上一层的某个箭头，本层没有任何子元素能合理承担；
- `E` 的部分职责实属 `E` 的兄弟或父元素；
- 子元素所需种类违背 C4 层级（例如 `container` 内需放入可单独运行的单元）。

撤回本次问题改动（可保留与问题无关且已写好的部分，并在输出写明保留项），将事实交回 `E` 的父元素视图。`scope = index` 时无上一层，问题即在本层，直接改。

## WLVL-5 交付与现场检查单

按 `SSOT-4` 第 4 步运行 `ssot check <design> --scope <V> --base <起点提交>` 核对越界：保留本切片「可改」与 `ssot gen` 写出的 `.gen/`；仅撤回本切片自身的越界编辑，不动他人未提交改动；部署节点、实例与部署视图即便显示本层元素也归部署切片，不得在本层保留。

**交付前检查单：**

- [ ] 已跑 `ssot gen` 与 `ssot check --scope <V>`，本切片 error 已清零（含 `.gen/structure*.json` `gen.fresh`）
- [ ] 已跑 `ssot render` 并对照上一层图与本层图完成自查（多解释逐个传 `--reading`）
- [ ] 已跑 `--scope <V> --base <起点提交>` 核对越界，仅撤回本切片越界编辑，他人改动未动，`.gen/` 已保留
- [ ] 若去掉了 `E` 的 `#contract` 或决定不展开，已在输出写明事实与后续交接

**交付模板：**

```text
- 变更摘要：修改/新增/删除的元素与关系（含去 #contract、不展开理由或解释变体说明）
- 检查结果：ssot check --scope <V> 退出码、已修 error、移交他切片的下游 error（含目标 skill/scope）、保留 info
- 越界与保留：--base 清单归属说明（本切片保留项、保留的 .gen/、未动的他人改动）
- 结构评审材料：ssot render 输出的 C4 图片路径与顺序（多解释按解释名分组）
```
