---
name: ssot-write-deploy
description: "SSoT 部署视图写作任务卡（LikeC4）：写部署节点、实例、信任边界与部署视图，用 --view index 检查并交付 diagram-only review 渲染图；target 为部署视图 id。先读 ssot 与 ssot-c4。"
hide: true
---

# ssot-write-deploy：写部署视图的节点

`target` 是部署视图 `D` 的 `id`（尚不存在时即新建）。本切片拥有 `D` 的 `include` 列出的部署节点及其嵌套全部内容，记作 `N`。部署模型回答“容器运行在哪里、信任边界在哪里”，不改变元素嵌套与关系。

| 项 | 内容 |
|---|---|
| Input | `D` 的 `id`；`reason`（评审发现或新增部署拓扑） |
| Read | `structure/*.c4`；`ssot check`/`render` 输出。**禁读** `theory/`、`contract/`、`behavior/`、`.gen/contract*.qnt` |
| Write | `structure/*.c4` 及其 `@<precisification>.c4` 中 `N` 的定义块、视图 `D`、`N` 所需的 `deploymentNode` 种类与标签 |
| Run | `ssot gen`；`ssot check --view index`；`ssot render <design>` |
| Output | `SSOT-4` 交付模板；写明评审 `target` 为 `D` 的 `id` |
| Escalate | 见 `WDPL-2` |

## WDPL-1 写部署节点、实例与视图

按 `C4-5` 写，并遵守：

1. **实例**：`N` 内运行的每个 `container` 与 `store` 各写一个 `instanceOf`，只部署已存在的逻辑元素；外部系统也可放入其运行节点。`D` 对 `N` 的每个节点写 `include <节点>.**`，使嵌套内容全部显示。
2. **信任边界**：画在真实信任差异上（谁能触达谁、谁持有哪些凭据），用节点标签标出，并在节点 `description` 写清边界含义。
3. **诊断归属**：`D` 报 `struct.view-size` 时停下，交回主会话走 `READ-6`；`N` 与 `D` 引起的 `compile.c4`、其余 `struct.*` 本切片修，其余移交。`--guard-base` 清单中的部署改动只保留归 `ssot-write-deploy` 且视图为 `D` 的。
4. **看图自查**：仅看 `D` 的图就能读懂每个节点是什么运行位置、运行哪些实例、信任边界在哪里。

## WDPL-2 `Escalation` 停工条件

- 要部署的逻辑元素不存在，或某容器混杂两个必须分开运行的职责：交 `ssot-write-level` 与该元素父元素的视图 `id`。
- `N` 中某节点应归属 `D` 之外的部署节点 `Q`：交 `ssot-write-deploy` 与显示 `Q` 的部署视图 `id`。
