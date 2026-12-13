---
name: ssot-write-theory
description: SSoT 写一个纯 VDM-SL 理论模块（design/theory/<模块名>.vdmsl 及其解释变体）：跨盒子共用的无状态值代数、类型不变式、纯函数与可证伪代数定律（law_*），不绑 C4 元素、不含 state 与 operations；已定写显式体，实现者的自由写隐式函数，设计者未选定的答案写成解释变体；精度按深入判断交出的担心与需求，交出理论图、例子图、类型图、承诺图、契约分层图与诊断供理论评审；scope 是理论模块名。与 ssot-vdm 一起读，先读 ssot。
hide: true
---

# ssot-write-theory：写一个纯理论模块

写法、惯用法与禁止项在 `ssot-vdm`，本 skill 只给步骤。

`scope` 是一个纯理论模块名 T（命名要求见 `ssot-vdm` 第四节「纯理论文件」）。本切片是文件 `theory/<T>.vdmsl` 里的那一个模块，以及它的各个解释变体 `theory/<T>@<解释名>.vdmsl`。视图集 V 按 `ssot` 第五节「写作切片怎样检查与交付」取，可以为空。

深入判断认为 T 不再需要（例如只剩单一持有者、应迁回对应契约盒子或退回代码）时，本切片只做一件事：删除 `theory/<T>.vdmsl` 与它的全部解释变体，并在输出里写明哪些契约模块或其他理论模块还 import 了它（那些模块之后分别接 `ssot-write-contract` 或 `ssot-write-theory`）。

| 项 | 内容 |
|---|---|
| 输入 | T；`reason`：深入判断交出的具体担心、要兑现的需求编号、跨盒子共用值代数与精度、设计者尚未选定的几种答案（如有），或评审的发现 |
| 可读 | `theory/<T>.vdmsl` 与它的各个变体原文；设计里已有的解释名（变体文件名里 `@` 之后的部分）；T 所 import 的其他理论模块的 `exports`（以 `struct` 导出的类型定义也可以读）；导入 T 的契约盒子的 `imports`/`exports` 及相关端口的 `pre`/`post`（只看引用处）；`reason` 里的需求编号与本模块已附着的编号在 `requirements.md` 里的原文与归属行；`ssot check`、`ssot eval`、`ssot render` 的输出 |
| 可改 | `theory/<T>.vdmsl` 与它的解释变体；`requirements.md` 里本切片写下或去掉编号的那些片段的回答方中的 `理论`（`ssot` 第四节「需求清单与归属行」） |
| 可运行 | `ssot gen <design>`；`ssot check <design>`（`--scope`、`--base` 按 `ssot` 第五节「写作切片怎样检查与交付」用）；`ssot eval <design> <T> '<表达式>' [--bind …]`；`ssot render <design>`；有解释变体时按 `ssot` 第五节「解释变体下的命令」加 `--reading` |
| 输出 | 本模块（及各变体）改了什么、附着了哪些需求编号；`check` 的结果与留下的 info；交给 `ssot-requirement` 的需求编号（如有）；交给理论评审的材料：契约分层图路径（`ssot render` 里 id 为 `layers` 的那一行）、本模块的理论图路径（id 为 `theory:<T>`）、例子图路径（id 为 `examples:<T>`）、类型图路径（id 为 `types:<T>`）、承诺图路径（id 为 `promises:<T>`）、设计目录路径与 `check` 的诊断 |
| 上抛 | 第四步的情形 |

## 一、先核对准入护栏与状态

读 `reason`、相关需求原文以及需要消费这组值代数的契约边界。按 `ssot-vdm` 第一节「防垃圾场准入护栏」与第八节核对 `reason` 交来的每个定义该不该进理论层，精度按 `reason` 指明的担心、需求与热点故障边界（`ssot` 第三节）。再按 `ssot` 第一节「三种状态」判定每个要写的函数与定律回答的问题处在哪种状态，写法取表里的「写法」一列；模糊的按本 skill 第二节第 6 步写成解释变体。

## 二、写模块

1. **文件、模块头与 import。** 文件 `theory/<T>.vdmsl`，恰有一个模块 `module <T>`，开头注释按 `ssot-vdm` 第二节；不声明 `state` 与 `operations`，只 import 其他理论模块（`ssot-vdm` 第四节）。
2. **类型、不变式与常量。** 按 `ssot-vdm` 第二、四、五节写 `types`、`inv` 与 `values`。
3. **纯函数。** 每个函数按第一节判定的状态写显式体或隐式函数，写法见 `ssot-vdm` 第五节「函数与代数定律」。
4. **代数定律（`law_*`）。** 要由 QuickCheck 检验的代数性质，按 `ssot-vdm` 第五节「函数与代数定律」写。
5. **需求编号。** 按 `ssot` 第四节「需求清单与归属行」附编号，维护回答方 `理论`。
6. **解释变体。** `reason` 交出设计者尚未选定的几种答案时，按 `ssot` 第六节「解释族在链外」与 `ssot-vdm` 第四节「解释变体」写成 `theory/<T>@<解释名>.vdmsl`；`reason` 说明人已经选定时，按同一节消解。

写完先看例子图（`examples:<T>`），按 `ssot-vdm` 第十节第 2、11 条与 `ssot` 第八节三种状态表的「评审判定什么」一列逐张确认；例子图没有给出的违反实例（`inv` 与 `law_*`）按 `ssot-vdm` 第七节用 `ssot eval` 求，规格接受了本该拒绝的实例，或显式函数算出的值不是要的值，当场改。实例只在本次调用里用。

## 三、检查与自查

按 `ssot` 第五节「写作切片怎样检查与交付」检查。本切片要修的 error：`compile.vdm`、`theory.module`、`contract.imports`、`contract.layering`、`contract.body`、`spec.implicit`、`requirement.anchor`、本模块变体文件名的 `reading.name`、`contract.po`，以及因本模块导出被盒子引用而引发的 `gen.*`。改了导出类型或函数签名之后，导入本模块的契约盒子或下游接线报的编译或回放错误，分别交给 `ssot-write-contract` 或 `ssot-write-behavior`。

自查按 `ssot-vdm` 第十节看本模块的契约分层图、理论图、类型图、承诺图与例子图。

## 四、上抛

- 某个定义实际上只有一个运行时状态持有者，或只服务单一 `#business` 元素：不应留在理论层，交回事实，给该持有者的 `ssot-write-contract`（该元素尚无 `#contract` 时先交 `ssot-judge` 与 `ssot-write-level`）。
- 依赖的另一份理论模块缺定义或签名不符：交回事实，给那个模块的 `ssot-write-theory`。
- `reason` 要求的约束涉及运行时状态演化、跨盒子先后或崩溃收束，纯值代数表达不了：交回事实，交给 `ssot-judge` 重新判断落点。
- 写的时候发现某个被问到的问题设计者其实还没选定答案，而 `reason` 没有交出候选的几种答案：不猜一个，交回事实，交给 `ssot-judge` 判出候选解释（或由使用者给出）。

## 五、交付

按 `ssot` 第五节「写作切片怎样检查与交付」第 4 步交付；本切片保留的改动是 `theory/<T>.vdmsl`、它的解释变体与 `requirements.md` 里本切片回答方的改动。
