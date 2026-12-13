---
name: ssot-write-contract
description: SSoT 写一个带 contract 标签的底层元素的盒子（VDM-SL 模块）：端口、线上的类型、反馈线（state）与端口上的 pre/post/inv，精度按深入判断交出的担心与需求，交出盒子图与诊断供契约评审；scope 是元素 fqn。与 ssot-vdm 一起读，先读 ssot。
hide: true
---

# ssot-write-contract：写一个元素的盒子

写法、惯用法与禁止项在 `ssot-vdm`，本 skill 只给步骤。

`scope` 是一个没有子元素、带 `#contract` 的元素 E 的 fqn。本切片是文件 `contract/<E 的 fqn>.vdmsl` 里的那一个模块（模块名见 `ssot-vdm` 第四节「契约盒子文件」），以及它的各个解释变体 `contract/<E 的 fqn>@<解释名>.vdmsl`。视图 V 按 `ssot` 第五节「写作切片怎样检查与交付」取。

`scope` 的元素已经不带 `#contract`（结构展开了它，或深入判断认为它不再需要盒子）时，本切片只做一件事：删除这个模块文件及其各个变体，在输出里写明哪些接线还引用它（那些接线之后接 `ssot-write-behavior`）。

| 项 | 内容 |
|---|---|
| 输入 | E 的 fqn；`reason`：深入判断交出的担心、要兑现的需求编号与精度（设计者还没选定的问题，连同各解释名与每种解释的答案），或评审的发现 |
| 可读 | E 在 `structure/*.c4` 里的标题、描述、标签与关系；`reason` 里的需求编号与本模块已附着的编号在 `requirements.md` 里的原文与归属行；理论模块（`theory/*.vdmsl`）与别的契约模块的 `exports` 部分（以 `struct` 导出的类型的定义也可以读）；接这个盒子的行为模块里引用本模块名字的地方（只看引用处）；本模块原文及其各个变体；`ssot check`、`ssot eval`、`ssot render` 的输出 |
| 可改 | `contract/<E 的 fqn>.vdmsl` 与它的各个解释变体；`requirements.md` 里本切片写下或去掉编号的那些片段的回答方中的 `契约`（`ssot` 第四节「需求清单与归属行」） |
| 可运行 | `ssot gen <design>`；`ssot check <design> --scope <V>`（交付前加 `--base <开始时的提交>`）；`ssot eval <design> <本模块名> '<表达式>'`；`ssot render <design>`；有解释变体时按 `ssot` 第五节「解释变体下的命令」加 `--reading` |
| 输出 | 本模块改了什么（有变体时逐个变体写明它代表的解释）、附着了哪些需求编号；`check --scope` 的结果与留下的 info；改了哪些片段的回答方；交给 `ssot-requirement` 的需求编号（如有）；交给契约评审的材料：本模块的盒子图路径（`ssot render` 里 id 为 `box:<模块名>` 的那一行）、例子图路径（id 为 `examples:<模块名>` 的那一行）、契约分层图路径（id 为 `layers` 的那一行）、设计目录路径与 `check --scope <V>` 的诊断 |
| 上抛 | 第四步的情形 |

## 一、先看这个盒子要承诺什么

读 E 的描述、关系与 `reason`。盒子只写这个担心或这些需求要求 E 的端口承诺的结果（`ssot-vdm` 第一节「契约盒子模块」），精度按 `reason` 指明的边界（`ssot-vdm` 第二节）；为实体记进度的阶段与跨盒子的先后不写进盒子（`ssot-vdm` 第一节「不直接建模状态机」）。每个被问到的问题，先按 `ssot` 第一节「三种状态」判定状态，写法取表里的「写法」一列；模糊的按本 skill 第二节第 7 步写成解释变体，解释名取 `reason` 给出的名字。

## 二、写模块

1. **import。** 按 `ssot-vdm` 第四节「`imports` 与三层无环分层」与「单持有者定义留在持有者」。
2. **端口。** 只导出有消费者的东西（`ssot-vdm` 第十节第 4 条）；跨盒子领域结构的校验或派生接收导入自 `theory/` 的结构化值，不用调用方自报的布尔标志或 `token` 哈希冒充校验（`ssot-vdm` 第二节）。
3. **反馈线。** 按 `ssot-vdm` 第五节「反馈线（`state`）」写，只在约束要求时才建。
4. **端口的承诺。** 隐式操作、函数与显式操作按 `ssot-vdm` 第五节写。
5. **能生成到 Quint。** 导出的名字与类型照 `ssot-vdm` 第四节写。
6. **需求编号。** 按 `ssot` 第四节「需求清单与归属行」附编号，维护回答方 `契约`。
7. **解释变体。** 按 `ssot` 第六节「解释族在链外」与 `ssot-vdm` 第四节「解释变体」写；`reason` 说明人已经选定时，按同一节消解。

每写下一个 `pre`、`post` 或 `inv`，按 `ssot-vdm` 第七节确认规格拒绝它所防的违反实例（例子图已经给出的直接核对，没有给出的用 `ssot eval` 求）；每写下一个显式函数，按 `ssot` 第八节三种状态表「已定」一行核对它算出的值。规格接受了本该拒绝的实例，或算出的值不是需求要的值，当场改。实例只在本次调用里用。

## 三、检查与自查

按 `ssot` 第五节「写作切片怎样检查与交付」检查。本切片要修的 error：`compile.vdm`、`contract.*`（`contract.po` 是 QuickCheck 找到的反例）、`spec.implicit`、`requirement.anchor`、`gen.*`（`gen.fresh` 只在 `.gen/contract*.qnt` 落后时，`ssot` 第八节「error 是能确证的错误」），以及 `replay.*` 中归本模块的；`requirement.answer` 指出本模块附着的编号与回答方 `契约` 对不上时改回答方，片段本身对不上时交给 `ssot-requirement`。改了签名、类型或反馈线之后，接这个盒子的行为报的 `compile.quint` 或回放错误交给 `ssot-write-behavior`。

自查按 `ssot-vdm` 第十节与 `ssot` 第八节三种状态表的「评审判定什么」一列，看本模块的盒子图、例子图、契约分层图与留下的 `spec.loose`。

## 四、上抛

- 本模块要写的某个定义，持有者是别的元素；或本模块混着两个职责；或架构元素的模块里需要一个只为单一业务存在的定义：结构问题，交回事实，给 `ssot-write-level` 与 E 的父元素的视图 id。
- 持有者是另一个已经带 `#contract` 的元素、只是那个模块缺了定义：交回事实，给那个元素的 `ssot-write-contract`。
- 依赖的纯理论模块缺类型或纯函数，或本模块需要一组跨盒子共用的无状态值代数以避免调用方自报布尔凑数：已有理论模块时交给该模块的 `ssot-write-theory`；尚未建立理论模块时交回事实，给 `ssot-judge` 判断是否立新理论模块。
- `reason` 要求的东西，E 的端口承诺不了：交回事实，交给 `ssot-judge` 重新判断落点。
- 本模块的模糊点也要求别的模块按同一解释分开写：交回事实与解释名，给那些模块的写作 skill。

## 五、交付

按 `ssot` 第五节「写作切片怎样检查与交付」第 4 步交付；本切片保留的改动是 `contract/<E 的 fqn>.vdmsl`、它的解释变体与 `requirements.md` 里本切片回答方的改动。
