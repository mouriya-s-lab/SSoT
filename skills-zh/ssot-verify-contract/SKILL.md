---
name: ssot-verify-contract
description: "SSoT contract module context-isolated review 任务卡：先审 formalization admission criteria 与 anti-overmodeling，再按清单审源码与诊断并用 ssot eval 实测违反实例与边界值，交付 verdict 发现与逐条 info 判断。先读 ssot 与 ssot-vdm。"
hide: true
---

# ssot-verify-contract：`context-isolated review` 一个 `contract module`

`target` 是带 `#contract` 的叶元素 `E` 的 fqn，评审对象为 `contract/<fqn>.vdmsl` 及其 `@<precisification>`（模块名 `<M>` 把 `.` 换成 `_`）。

| 项 | 内容 |
|---|---|
| Input | `E` 的 fqn；设计目录路径；`ssot check --view <V>` 诊断 |
| Read | 本模块及变体；`E` 在 `structure/*.c4` 中的描述、关系与标签；附着 `REQ-*` 原文与 `traceability allocation`；所 `import` 模块的导出签名；引用本模块处（不评那些模块）；诊断 |
| Write | 无 |
| Run | `ssot eval <design> <M> '<expr>'`；未给诊断时 `ssot check` |
| Output | `ssot:reviewer` 交付模板；零发现时另列用 `ssot eval` 核对过的 `pre`/`post`/`inv` 与显式函数 |
| Escalate | 整模块不该建（重判去 `#contract`），或 `value algebra` 该抽离、落点错：`ssot-judge`；`E` 不该持有定义、混杂两职责，或分层与种类、`#business` 不符：`ssot-write-level` 与 `E` 父视图 |

## VCTR-1 契约评审检查单

先据附着 `REQ-*` 与 `falsifiable hazard` 定出 `E` 必须守住的最小操作、状态与约束，按 `VDM-0`..`VDM-5` 通读源码，再核对下表：

| 检查项 | 核对要点 |
|---|---|
| 实现泄漏 | 普通入参校验、表结构、状态码、锁、重试参数或实现步骤判 `blocker` |
| `implementation bias` | 把代码的确定性副产物抄成显式体或唯一 `post`、`state inv` 描述无 `behavioral observer` 区分的存储布局、把外部 `domain assumption` 写成模块 `inv`，均判 `blocker`，删减或松绑 |
| 存量折衷 | 未经用户拍板就把 `candidate legacy invariant` 写死为 `determined`，判 `human-decision`，交 `ssot-judge` 输出 `invariant classification sheet` |
| `ext wr` 逐分支约束 | 工具查不出：人工逐个 `or` 分支核对每个 `ext wr` 字段都写明变化 |
| 操作与状态最小 | 只含承诺所需的操作与源头事实，`ext` 读写面最小，无从未读写的字段（核查 `hint.export`、`hint.state-unused`、`hint.struct-unread`）；不读写 `state` 的定义写成函数（核查 `hint.no-ext`） |
| 非法状态 | 核查 `spec.illegal-states`、`hint.unstated-relation`、`hint.unjudged-inv`；`frame condition` 隔离不是保留并列字段的理由 |
| 次序 | 操作能否调用不由阶段字段决定，`pre` 不写跨模块调用先后；接口靠自身 `pre` 与类型自我保护 |
| 归属 | 模块的分层与 `E` 的结构种类、`#business` 标签一致；单业务定义移归该业务（核查 `hint.single-business`）；混在一起的通用保证与业务附加条件已拆开 |
| 约束有效 | 无空洞子句，也无过严条件封死合法调用（核查 `hint.sampled`） |
| 违反实例与边界值 | 按 `VDM-6` 对每条 `pre`/`post`/`inv` 与显式函数实测 |
