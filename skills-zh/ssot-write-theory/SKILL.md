---
name: ssot-write-theory
description: "SSoT theory module 写作任务卡：当 formalization admission criteria 或评审发现要求跨模块共用的无状态 value algebra、law_* 或 vague 候选需写 @<precisification> 时，编写或删除 design/theory/<T>.vdmsl，完成边界实测与检查并交付评审。先读 ssot 与 ssot-vdm。"
hide: true
---

# ssot-write-theory：写一个 `theory module`

`target` 为 `theory module` 名 `T`，切片范围是 `theory/<T>.vdmsl` 及其全部 `@<precisification>.vdmsl`。

| 项 | 内容 |
|---|---|
| Input | `T`；`reason`（`falsifiable hazard`、`REQ-*`、跨模块共用 `value algebra` 与精度、`vague` 候选答案，或评审发现） |
| Read | 本模块及变体；所 `import` 理论模块的导出签名；导入 `T` 的契约的 `imports`/`exports` 与引用处 `pre`/`post`；`requirements.md`；`check`/`eval` 输出 |
| Write | `theory/<T>.vdmsl` 及全部 `@<precisification>.vdmsl`；`requirements.md` 中本切片的 `allocation target` `theory` |
| Run | `ssot gen`；`ssot check`；`ssot eval <design> <T> '<expr>'` |
| Output | `SSOT-4` 交付模板 |
| Escalate | 见 `WTHY-3` |

## WTHY-1 写作步骤

1. 核对每项定义都属于 `VDM-1` 允许的理论内容、归属符合 `VDM-3`；不再需要整个模块时走 `SSOT-4` 的 `deletion path`。
2. 逐项判定 `specification determinacy`，按 `VDM-5` 写类型、`inv`、`values`、函数与 `law_*`；`reason` 给出 `vague` 候选时写 `@<precisification>` 变体（`READ-2`）。
3. 按 `VDM-6` 当场实测每条 `pre`、隐式 `post`、`inv`、`law_*` 与每个显式函数，问题当场改。

## WTHY-2 诊断归属

- **本切片修**：本模块的 `compile.vdm`、`theory.module`、`vdm.import-cycle`、`contract.*`、`spec.*` 的 error、`po.failed`、`requirement.anchor`、`precisification.name`，以及本模块导出引发的 `gen.unmappable`/`gen.names`。
- **移交**：改动导出类型或签名后，下游契约与行为的编译或回放错误交各自写作 skill；`.gen/contract*.qnt` 的 `gen.stale` 交 `ssot-write-contract`（`global`）。

## WTHY-3 `Escalation` 停工条件

- **持有者错位**：某定义实为单一运行时持有者所有，或仅服务单一 `#business` 元素：交该持有者的 `ssot-write-contract`（尚无 `#contract` 先交 `ssot-judge`）。
- **上游理论缺失**：依赖的另一 `theory module` 缺定义或签名不符：交该模块的 `ssot-write-theory`。
- **超出 `value algebra`**：约束涉及运行时状态演化、跨模块先后或崩溃收束：交 `ssot-judge` 重定落点。
- **缺候选答案**：发现 `vagueness` 而 `reason` 未给候选：交 `ssot-judge` 判出 `precisification family`。
