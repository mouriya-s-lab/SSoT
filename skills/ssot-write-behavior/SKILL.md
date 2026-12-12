---
name: ssot-write-behavior
description: SSoT 为一个担心写一张接线图（Quint 模块）：接进来的契约盒子与行为一侧的盒子、反馈线、先后来自已到手的回复、可观察线上的性质与覆盖目标，交出组合图与诊断供行为评审；scope 是 Quint 模块名。与 ssot-quint 一起读，并读它接进来的盒子所需的 ssot-vdm；先读 ssot。
hide: true
---

# ssot-write-behavior：为一个担心写一张接线图

写法、惯用法与禁止项在 `ssot-quint`，本 skill 只给步骤。

`scope` 是一个 Quint 模块名 Q，本切片是文件 `behavior/<Q>.qnt` 与它的各个解释变体 `behavior/<Q>@<解释名>.qnt`。本切片的契约盒子集 M：Q 接进来（引用）的契约模块；Q 还不存在时，M 取 `reason` 里列出的盒子。视图集 V 按 `ssot` 第五节「写作切片怎样检查与交付」取，可以为空。

| 项 | 内容 |
|---|---|
| 输入 | Q；`reason`：深入判断交出的担心、要接进来的盒子、要兑现的需求编号与精度（含热点 commit/issue 暴露的故障环境），或评审的发现 |
| 可读 | `behavior/<Q>.qnt` 及它的各个变体，与它 import 的非生成行为模块；`.gen/contract.qnt`（有解释变体时是各解释的 `.gen/contract@<解释名>.qnt`）；M 中每个模块的导出签名与导出端口、导出函数的 `pre`/`post`，以及它们 import 的理论模块的导出签名与函数的 `pre`/`post`；M 所属元素在 `structure/*.c4` 里的标题、描述与关系；需求编号在 `requirements.md` 里的原文与归属行；`ssot check`、`ssot render` 的输出 |
| 可改 | `behavior/<Q>.qnt` 及它的解释变体；`requirements.md` 里本切片写下或去掉编号的那些片段的回答方中的 `接线`（`ssot` 第四节「需求清单与归属行」） |
| 可运行 | `ssot gen <design>`；对 V 中每个视图运行 `ssot check <design> --scope <视图>`（V 为空与交付时的用法见 `ssot` 第五节「写作切片怎样检查与交付」）；`ssot render <design>`；有解释变体时按 `ssot` 第五节「解释变体下的命令」加 `--reading` |
| 输出 | 本模块改了什么；每次 `check` 的结果与退出码、留下的 info；交给行为评审的材料：本模块的组合图路径（`ssot render` 里 id 为 `composition:<Q>` 的那一行）、轨迹图路径（id 以 `trace:<Q>:` 开头的那几行）、设计目录路径与每次 `check` 的诊断；改了哪些片段的回答方，交给 `ssot-requirement` 的需求编号（如有） |
| 上抛 | 第四步的情形 |

输入前提：M 中的契约模块（及其传递 import 的理论模块）在 `check --scope` 下没有 error；有 error 时先接对应模块的 `ssot-write-theory` 或 `ssot-write-contract`。

## 一、先写下担心与盒子

模块开头的注释写出担心（一句可以被证伪的话）与接进来的盒子，只接担心需要的盒子（`ssot-quint` 第一节）。

## 二、写模块

1. **引用生成的契约。** 按 `ssot-quint` 第二节 import，不重写任何 VDM 的类型、端口、函数或事实。
2. **线。** 按 `ssot-quint` 第一节与第三节声明线：契约盒子的反馈线、行为一侧的反馈与在途的值、唯一的 `Call` 变量。
3. **每一步。** 按 `ssot-quint` 第三节「按 `post` 前进」与第五节写每一步从哪些线取值、往哪些线放值，以及每个结局的去处。
4. **函数与两种自由。** 按 `ssot-quint` 第三节写：已定的函数调用生成的定义，实现者的自由写成模型表，环境的自由写成每一步的 `nondet`。
5. **性质与覆盖目标。** 按 `ssot-quint` 第六节写。
6. **参与者。** 按 `ssot-quint` 第五节「声明每一步由谁执行」写。
7. **需求编号。** 按 `ssot` 第四节「需求清单与归属行」附编号，维护回答方 `接线`。
8. **解释变体。** `reason` 交出的是设计者在几种答案之间还没选定的模糊点时，按 `ssot` 第六节「解释族在链外」与 `ssot-quint` 第二节写成 `behavior/<Q>@<解释名>.qnt`；`reason` 说明人已经选定时，按同一节消解。

## 三、检查与自查

按 `ssot` 第五节「写作切片怎样检查与交付」检查（Q 没接任何契约模块时 V 为空）。本切片要修的 error：`compile.quint`、`behavior.*`、`replay.*`。回放报 `replay.pre`/`replay.post`/`replay.frame`/`replay.initial` 时，先当作本模块对 `post` 的第二份手写写错了：VDM 是权威（`ssot-quint` 第三节）。`replay.model` 时改那张候选表，或让它在 `init` 之后不再改变；显式函数能生成定义时改为直接调用。`replay.incomplete` 说明有覆盖目标没走到：调整调度频率或该目标的 `maxSteps_`，不删目标来过检查（`ssot-quint` 第六节）。`replay.outcome` 与其余 info 交给评审。

自查按 `ssot-quint` 第七节与第九节看本模块的组合图与轨迹图。

## 四、上抛

- 需要一个契约盒子没有导出的端口、类型、函数或结局，或回放说明某个 `post` 本身与担心不符：交回事实，给那个元素的 `ssot-write-contract`；
- 共享值代数或纯理论判定函数有误、缺导出或不可映射到 Quint，或 `replay.model` 说明函数的 `pre`/`post` 本身挡掉了担心要求的实现：交回事实，给对应理论模块的 `ssot-write-theory`（契约里的函数给 `ssot-write-contract`）；
- 函数没有生成 `Model_<函数名>`、接线写不了它的模型表：交回事实，给拥有它的写作切片按 `ssot-vdm` 第四节「模型表类型」改签名或名字；
- 需要两个元素之间的调用，而结构里它们没有关系，或某个职责放错了元素：交回事实，给 `ssot-write-level` 与相关元素的父元素的视图 id；
- 为了让一个盒子拿到某个值，只能让它读别的盒子的内部：说明缺一个交出它的端口，同第一条。

## 五、交付

按 `ssot` 第五节「写作切片怎样检查与交付」第 4 步交付；本切片保留的改动是 `behavior/<Q>.qnt`、它的各个变体与 `requirements.md` 里本切片回答方的改动。
