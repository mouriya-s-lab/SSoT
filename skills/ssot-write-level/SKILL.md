---
name: ssot-write-level
description: "SSoT 结构层写作任务卡（LikeC4）：写元素直接子元素、本层关系与视图，跑 gen/check/render 自查并交付 diagram-only review 渲染图；target 为视图 id、index 或元素 fqn。先读 ssot 与 ssot-c4。"
hide: true
---

# ssot-write-level：写元素的一层

`target` 决定元素 `E` 与本层视图 `V`：

- `view <id> of E` 的 `id`：写 `E` 的一层，`V = target`。`E` 有多个视图时只写 `V` 画出的子元素与关系。
- `index`：写顶层，没有 `E`，子元素即顶层元素，`V = index`。
- 元素 `E` 的 `fqn`：`E` 尚无子元素与视图，`V` 按 `C4-4` 命名。

| 项 | 内容 |
|---|---|
| Input | `target`；`reason`（需要某元素成为带 `#contract` 的叶元素，或评审发现） |
| Read | `structure/*.c4`；`requirements.md`；`ssot check`/`render` 输出。**禁读** `theory/`、`contract/`、`behavior/`、`.gen/contract*.qnt` |
| Write | `structure/*.c4` 及其 `@<precisification>.c4` 中 `E` 的直接子元素、本层关系、视图 `V`、本层所需 `specification` 种类与标签；`E` 的其他视图中因子元素增删改名而必须改的 `include`/`exclude` 行（不属其主题的新子元素须排除）；展开 `E` 时去掉它的 `#contract` |
| Run | `ssot gen`；`ssot check --view <V>`；`ssot render <design>` |
| Output | `SSOT-4` 交付模板；去 `#contract` 或决定不展开时写明理由与后续交接 |
| Escalate | 见 `WLVL-4`，交 `E` 的父元素视图（`E` 在顶层时为 `index`） |

除 `READ-6` 的拆分候选外，不改 `E` 本身的其他属性、`E` 在上一层的关系、孙辈元素、`Write` 栏之外的视图内容与部署模型；部署节点、实例与部署视图即使显示本层元素也归 `ssot-write-deploy`。

## WLVL-1 核对上一层边界

先跑 `ssot render <design>`，看上一层图里 `E` 的职责与对外箭头（`target = index` 时跳过），再确认：

1. 上一层 `E` 的每条关系，都能在 `E` 的某个视图里看出由哪个子元素承担。
2. `E` 的子元素不连向 `E` 在上一层没有关系的外部元素。例外：`E` 或其祖先已与某外部宿主或其部件有关系时，子元素可连该宿主的任一部件；`E` 是宿主或其 `container`、对侧为本设计元素时同理。
3. `E` 无对外关系、仅有子元素间交互时，按职责自由划分。

按 `C4-1` 的默认深度判断 `E` 是否该展开。不展开就不写子元素与视图，写明理由即交付。

## WLVL-2 写本层

1. **子元素**：按 `C4-1`、`C4-2` 写。同层兄弟各管一块，不按步骤、角色或单文件切分；不写无职责的子元素、无调用的关系与预留标签。
2. **关系**：按 `C4-3` 写。从外部元素 `X` 指向子元素的关系也由本层声明，不改 `X`。
3. **视图 `V`**：按 `C4-4` 写。
4. **`#contract`**：只在 `reason` 明确某叶节点需要 `contract module` 时加；`ssot-judge` 判定不再需要时去掉。
5. **展开原带 `#contract` 的 `E`**：去掉 `E` 的 `#contract`，不预设由哪个子元素继承，交 `ssot-judge` 对原 `falsifiable hazard` 与新子元素重新判断。

## WLVL-3 诊断归属

- **停下**：报 `struct.view-size` 时交回主会话走 `READ-6`，不自行拆分；执行 `READ-6.1` 时改候选直到不报。
- **本切片修**：本层引起的 `compile.c4`、其余 `struct.*`；`#contract` 标在有子元素上引起的 `contract.module`；`.gen/structure*.json` 的 `gen.stale`。
- **移交，不改**：

| 诊断 | 交给 |
|---|---|
| 新加 `#contract` 的子元素尚无模块（`contract.module`） | 该元素的 `ssot-write-contract` |
| 去掉 `#contract` 后留下孤立 `contract/<fqn>.vdmsl`（`contract.module`） | `ssot-judge`，确认不需要后由 `ssot-write-contract` 走 `deletion path` |
| 新写的跨宿主边界关系使对侧视图报 `struct.views` | 对侧视图的 `ssot-write-level`，由它在 `include` 补上本侧部件 |
| 删除、改名或改标签引起的下一层、契约与行为诊断 | 各自的写作 skill |

`--guard-base` 把 `E` 其他视图的改动列在该视图名下，属 `Write` 栏的照样保留。

## WLVL-4 `Escalation` 停工条件

- 某子元素需要连向 `E` 在上一层没有关系的外部元素（`WLVL-1` 的例外除外）。
- `E` 在上一层的某个箭头，没有子元素能合理承担。
- `E` 的部分职责实属 `E` 的兄弟或父元素。
- 子元素所需种类违背 C4 层级（例如 `container` 内需放入可单独运行的单元）。

`target = index` 时没有上一层，问题就在本层，直接改。
