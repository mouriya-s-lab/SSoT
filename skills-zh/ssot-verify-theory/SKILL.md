---
name: ssot-verify-theory
description: "SSoT theory module context-isolated review 任务卡：先审 formalization admission criteria 与 anti-overmodeling，再按清单审源码与诊断并用 ssot eval 实测违反实例与边界值，交付 verdict 发现与逐条 info 判断。先读 ssot 与 ssot-vdm。"
hide: true
---

# ssot-verify-theory：`context-isolated review` 一个 `theory module`

`target` 是 `theory module` 名 `T`，评审对象为 `theory/<T>.vdmsl` 及其 `@<precisification>` 文件。

| 项 | 内容 |
|---|---|
| Input | `T`；设计目录路径；`ssot check` 诊断 |
| Read | 本模块及变体；所 `import` 理论的导出签名；直接 `import T` 的契约中引用 `T` 处（不评那些模块）；附着 `REQ-*` 原文与 `traceability allocation`；诊断 |
| Write | 无 |
| Run | `ssot eval <design> <T> '<expr>'`；未给诊断时 `ssot check` |
| Output | `ssot:reviewer` 交付模板；零发现时另列用 `ssot eval` 核对过的谓词、`law_*` 与显式函数 |
| Escalate | 整模块不该建：`ssot-judge`，或直接交 `ssot-write-theory` 走 `deletion path`；定义该移回契约或导入方仍留 `fudge factor`：该契约的 `ssot-write-contract`，尚无 `#contract` 时交 `ssot-judge` |

## VTHY-1 理论评审检查单

先按 `VDM-0`..`VDM-5` 通读源码，再核对下表：

| 检查项 | 核对要点 |
|---|---|
| 该不该是理论 | 确属跨多模块共用的无状态 `value algebra` 或非平凡可证伪 `law_*`；常规排序、遍历或工具算法判 `blocker`；`single-owner` 身份、状态枚举与单业务定义移回契约（核查 `hint.single-business`） |
| 约束拆分 | 混在一起的通用保证与业务附加条件已拆开 |
| 消费者 | 每个展开区分与导出都有真实消费者（其他模块、行为层、系统外调用方，或 `law_*` 与活跃构造）；核查 `hint.export`、`hint.struct-unread` |
| 约束有效 | 无空洞子句，也无过严封死（核查 `hint.sampled`）；`law_*` 检验有意义的代数关系，前置守卫既不过宽也不过窄 |
| 违反实例与边界值 | 按 `VDM-6` 对每条 `inv`、`pre`、隐式 `post`、`law_*` 与显式函数实测；`law_*` 另代入边界合法值确认求得 `true` |
| 变体 | 每个变体是完整文件且只在模糊点不同；只在部分 `precisification` 成立的 `law_*` 只写进对应变体 |
