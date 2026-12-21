---
name: ssot-write-deploy
description: "SSoT 部署视图写作任务卡（LikeC4）：写部署节点、实例、信任边界与部署视图，用 --view index 检查并交付 diagram-only review 渲染图；target 为部署视图 id。先读 ssot 与 ssot-c4。"
hide: true
---

# ssot-write-deploy：写部署视图的节点

部署写法与画法见 `C4-5`，本任务卡只给执行步骤。

> [!WARNING]
> 1. **禁止跨层读取**：严禁读 `theory/`、`contract/`、`behavior/`、`.gen/contract*.qnt`；严禁读业务代码、测试、配置或旧文档（`SSOT-0`）。
> 2. **禁止越界修改与出站隔离**：严禁修改逻辑模型、`D` 之外的部署节点、其他视图、下层载体、`.gen/` 或 `explain/`。

`target` 是 `views` 块中部署视图 `D` 的 `id`（`D` 尚不存在时即新建视图 `id`）。本切片拥有 `D` 的 `include` 列出的部署节点及其嵌套全部内容（记作 `N`）。部署模型回答“容器运行在哪里、信任边界在哪里”，与逻辑元素树是两种投影，不改变元素嵌套与关系。

| 项 | 内容 |
|---|---|
| Input | 部署视图 `D` 的 `id`；`reason`（如评审发现或新增部署拓扑） |
| Read | `structure/*.c4` 的 `deployment` 块与部署视图 `D`；逻辑模型全部元素的 `fqn`、种类、标题与描述；`ssot check`/`render` 输出。**禁读** `theory/`、`contract/`、`behavior/`、`.gen/contract*.qnt` |
| Write | `structure/*.c4` 中 `N` 的定义块及嵌套全部内容（标题、描述、标签含信任边界标签、子节点与实例）；部署视图 `D`（不存在时新建）的 `include`/`exclude`/`title`/`description`；`N` 所需未声明 `specification` `deploymentNode` 种类与标签；对应 `@<precisification>.c4` |
| Run | `ssot gen <design>`；`ssot check <design> --view index`（交付前加 `--guard-base <起点提交>`）；`ssot render <design>`；多 `precisification` 按 `READ-3` 传 `--precisification <name>` / `--prec <name>` |
| Output | 改动的节点与实例清单；`check --view index` 结果、退出码与保留 `info`；`ssot render` 输出的 C4 图片路径与顺序（供 `diagram-only review`，评审 `target` 为 `D` 的 `id`） |
| Escalate | 触发 `WDPL-3` 情形时交回观察到的事实，给对应 `ssot-write-level` 或 `ssot-write-deploy` |

## WDPL-1 写部署节点、实例与视图（含 `@<precisification>.c4`）

1. 执行 `git rev-parse HEAD` 记录起点提交。
2. **实例**：为 `N` 内运行的每个 `container` 与 `store` 写一个 `instanceOf`（外部系统也可放入其运行节点）；仅部署已存在的逻辑元素。
3. **子节点**：仅在运行位置确实不同（不同主机、不同信任域）时拆子节点；不为单个容器单独套一层进程节点。
4. **信任边界**：画在真实信任差异上（谁能触达谁、谁持有哪些凭据），用节点标签标出并在节点 `description` 写清边界含义（渲染图按图例标签着色）。
5. **描述**：用一句话说明该运行位置，不写操作、类型、字段、时序或依据。
6. **视图 `D`**：`include` 显示 `N` 全部节点（`include <节点>.**`），排除组件一层关系，写 `title` 与 `description`。视图只写 `include`/`exclude` 等选择 predicates，不写样式与布局（实例记法、节点颜色与图例均由 `ssot render` 计算）。
7. **部署 `@<precisification>.c4`**：部署拓扑或信任边界存在未决方案（`vagueness`）时，按 `READ-2` 写 `structure/<文件名>@<precisification>.c4`（完整文件、仅在模糊点不同）；用户拍板后按 `READ-5` 执行 `resolve`。

## WDPL-2 检查与渲染自查

- 按 `SSOT-4` 运行 `ssot gen <design>` 与 `ssot check <design> --view index`（多 `precisification` 时 `check` 全跑，`render` 逐个传 `--precisification <name>` / `--prec <name>`）。
- **本切片必修 error**：`N` 与 `D` 引起的 `compile.c4`、`struct.*`、`struct.vocab-leak`。其余非本切片 error 写入输出移交，不越界修改。
- **渲染图自查**：运行 `ssot render <design>` 查看 `D` 的渲染图，核对仅看图即可读懂：每个节点是什么运行位置、里面运行哪些实例、信任边界在哪里。

## WDPL-3 `Escalation` 停工条件

遇到以下任一情形立即停工，不在部署层迁就：

- 要部署的逻辑元素不存在，或部署揭示某容器混杂两个必须分开运行的职责：将事实 `escalate` 给 `ssot-write-level` 与该元素父元素的视图 `id`；
- `N` 中某节点应归属 `D` 之外的部署节点 `Q`：将事实 `escalate` 给 `ssot-write-deploy` 与显示 `Q` 的部署视图 `id`。

## WDPL-4 交付与现场检查单

按 `SSOT-4` 运行 `ssot check <design> --view index --guard-base <起点提交>` 执行 `write-scope guard` 核对：本切片仅保留清单中归 `ssot-write-deploy` 且视图为 `D` 的改动（`N` 中的节点、实例与视图 `D` 本身）及 `ssot gen` 写出的 `.gen/`；仅撤回本切片越界编辑，不动他人未提交改动，并在交付中逐项写明归属。

**交付前检查单：**

- [ ] 已跑 `ssot gen` 与 `ssot check --view index`，`N` 与 `D` 的 `compile.c4`/`struct.*`/`struct.vocab-leak` 已清零
- [ ] 已跑 `ssot render` 并自查 `D` 的渲染图，单看图可读懂节点、实例与信任边界（多 `precisification` 逐个传 `--precisification` / `--prec`）
- [ ] 已跑 `--view index --guard-base <起点提交>` 完成 `write-scope guard` 核对，仅保留 `N`、视图 `D` 与 `.gen/`，他人改动未动
- [ ] 输出已附评审 `target`（`D` 的 `id`）及 `ssot render` 图片路径与顺序

**交付模板：**

```text
- 变更摘要：修改/新增/删除的部署节点、实例、信任边界与视图 D（含 @<precisification> 说明）
- 检查结果：ssot check --view index 退出码、已修 error、移交他切片的 error、保留 info
- Write-scope guard：--guard-base 清单归属说明（本切片保留的 N/D 与 .gen/、未动的他人改动）
- 结构评审材料：评审 target = <D 的 id>；ssot render 输出的 C4 图片路径与顺序（多 precisification 按名称分组）
```
