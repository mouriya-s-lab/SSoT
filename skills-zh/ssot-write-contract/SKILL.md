---
name: ssot-write-contract
description: "SSoT contract module 写作任务卡：编写或删除 #contract 元素的 design/contract/<fqn>.vdmsl 及 @<precisification>（exported operation、module state、pre/post/inv、frame condition），同步 .gen/contract*.qnt 并交付评审。与 ssot、ssot-vdm 同读。"
hide: true
---

# ssot-write-contract：写一个元素的 `contract module`

`target` 为带 `#contract` 的叶元素 `E` 的 `fqn`，或刚去掉 `#contract`、需走 `deletion path` 的 `E`；同步 `.gen/contract*.qnt` 时为 `global`。切片范围是 `contract/<fqn>.vdmsl`（模块名 `M` 把 `.` 换成 `_`）及其全部 `@<precisification>.vdmsl`。

| 项 | 内容 |
|---|---|
| Input | `target`；`reason`（`falsifiable hazard`、`REQ-*` 与精度、候选 `precisification`，或评审发现/`gen.stale`） |
| Read | `E` 在 `structure/*.c4` 的标题/描述/标签/关系；`requirements.md`；其他 VDM 模块的导出签名；行为模块引用 `M` 处；本模块及变体；`check`/`eval` 输出 |
| Write | `contract/<fqn>.vdmsl` 及全部 `@<precisification>.vdmsl`；`requirements.md` 中本切片的 `allocation target` `contract` |
| Run | `ssot gen`；`ssot check --view <V>`；`ssot eval <design> <M> '<expr>'` |
| Output | `SSOT-4` 交付模板 |
| Escalate | 见 `WCTR-3` |

## WCTR-1 写作步骤

`target = global` 时只跑 `ssot gen <design>`，重跑检查后交付，不改任何源文件。其余情形：

1. 读 `E` 的描述、关系与 `reason`，定出 `E` 的操作必须承诺的结果；实体进度与跨模块先后不写进契约。`E` 已不带 `#contract` 时走 `SSOT-4` 的 `deletion path`。
2. 逐项判定 `specification determinacy`，按 `VDM-5` 写操作、`module state`、`pre`/`post`/`inv` 与函数；面向 Quint 的导出遵守 `VDM-4`。
3. 按 `VDM-6` 当场实测每条 `pre`/`post`/`inv` 与每个显式函数，问题当场改。

## WCTR-2 诊断归属

- **本切片修**：本模块的 `compile.vdm`、`contract.*`、`vdm.import-cycle`、`po.failed`、`spec.*` 的 error、`requirement.anchor`、`precisification.name`、`gen.*`；`requirement.allocation` 中本模块锚点与 `contract` 目标对不上的部分。
- **移交**：改签名、类型或 `module state` 后，下游行为模块的编译与回放错误交 `ssot-write-behavior`。`replay.*` 也先由它处置，只有它 `escalate` 证实本模块 `post` 或签名有误才改。

## WCTR-3 `Escalation` 停工条件

- **职责或结构错位**：定义持有者是别的元素、本模块混杂两个职责，或基础/存储模块里需要只为单一 `#business` 存在的定义：交 `ssot-write-level` 与 `E` 的父视图 id。
- **另一契约缺定义**：交持有该定义的元素的 `ssot-write-contract`。
- **理论抽象缺失**：缺类型或纯函数，或需要跨模块共用的 `value algebra`：已有模块交 `ssot-write-theory`，尚未建立交 `ssot-judge`。
- **操作无法承诺**：`reason` 要求的内容 `E` 的操作承诺不了：交 `ssot-judge` 重定落点。
- **跨模块联动 `vagueness`**：其他模块须按同一 `precisification` 分开写：把事实与名称交对应写作 skill。
