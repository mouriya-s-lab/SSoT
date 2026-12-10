---
name: ssot-write-theory
description: SSoT 写一个纯 VDM-SL 理论模块（design/theory/<模块名>.vdmsl）：跨盒子共用的无状态值代数、类型不变式、纯函数与可证伪代数定律（law_*），不绑 C4 元素、不含 state 与 operations；精度按深入判断交出的担心与需求，交出理论图、类型图、承诺图、契约分层图与诊断供理论评审；scope 是理论模块名。与 ssot-vdm 一起读，先读 ssot。
hide: true
---

# ssot-write-theory：写一个纯理论模块

写法、惯用法与禁止项在 `ssot-vdm`，本 skill 只给步骤。

`scope` 是一个纯理论模块名 T（标识符满足 `^[A-Za-z][A-Za-z0-9_]*$`，不含 `.`，不与任何契约模块名、`"contract"` 或 `"Vdm"` 重名）。本切片是文件 `theory/<T>.vdmsl` 里的那一个模块。

本切片的视图集 V：所有直接或传递 import 了 T 的契约盒子所属元素的父元素的视图（元素在顶层时为 `index`）。V 为空时（尚无契约盒子 import T），下文用全量 `ssot check <design>` 检查 T 并交付诊断，`--scope index --base <开始时的提交>` 只用来列越界改动。

深入判断认为 T 不再需要（例如只剩单一持有者、应迁回对应契约盒子或退回代码）时，本切片只做一件事：删除 `theory/<T>.vdmsl`，并在输出里写明哪些契约模块或其他理论模块还 import 了它（那些模块之后分别接 `ssot-write-contract` 或 `ssot-write-theory`）。

| 项 | 内容 |
|---|---|
| 输入 | T；`reason`：深入判断交出的具体担心、要兑现的需求编号、跨盒子共用值代数与精度，或评审的发现 |
| 可读 | `theory/<T>.vdmsl` 原文；T 所 import 的其他理论模块的 `exports`（以 `struct` 导出的类型定义也可以读）；导入 T 的契约盒子的 `imports`/`exports` 及相关端口的 `pre`/`post`（只看引用处）；`reason` 里的需求编号与本模块已附着的编号在 `requirements.md` 里的原文；`ssot check`、`ssot eval`、`ssot render` 的输出 |
| 可改 | 只有 `theory/<T>.vdmsl` |
| 可运行 | `ssot gen <design>`；对 V 中每个视图运行 `ssot check <design> --scope <视图>`（V 为空时运行全量 `ssot check <design>`；交付前加 `--base <开始时的提交>`，V 为空时另用 `--scope index --base <开始时的提交>` 看越界清单）；`ssot eval <design> <T> '<表达式>' [--bind …]`；`ssot render <design>` |
| 输出 | 本模块改了什么、附着了哪些需求编号；`check` 的结果与留下的 info；交给理论评审的材料：契约分层图路径（`ssot render` 里 id 为 `layers` 的那一行）、本模块的理论图路径（id 为 `theory:<T>`）、类型图路径（id 为 `types:<T>`）、承诺图路径（id 为 `promises:<T>`）、设计目录路径与 `check` 的诊断 |
| 上抛 | 第四步的情形 |

## 一、先核对准入护栏与承诺边界

读 `reason`、相关需求原文以及需要消费这组值代数的契约边界。理论模块是 `Span(Set)` 中的纯值代数：不绑定任何 C4 元素，不含 `state` 与 `operations`。

写之前先核对防垃圾场护栏（`ssot-vdm`「一」「八」）：

- **单持有者的身份与状态枚举留在持有它的契约盒子**（如 `OrderId`、`ItemId`、`CapVerdict`），不搬进 `theory/`；
- 只有通过 `ssot` 第三节深入三问、且属于**跨多个盒子共用的无状态值代数**（没有单一运行时状态持有者，如组合图与折叠函数、物理布局推导、可撤回增量代数）或**携带可由 QuickCheck 证伪的代数定律（`law_*`）**时，才放进 `theory/`；
- 精度按 `reason` 指明的担心、需求与热点故障边界决定：与该担心无关的字段保持留白或 `token`，不写通用工具库，不用调用方自报的布尔标志清单冒充对值结构的校验。

模块开头的注释只写这组纯值代数定义什么、精度停在哪里（不写决策过程或为何不放进单个盒子的论证）。

## 二、写模块

1. **文件与模块头。** 文件 `theory/<T>.vdmsl`，恰有一个模块 `module <T>`。严禁声明 `state` 与 `operations`（`theory.module`）。
2. **import。** 理论模块只能 import 其他理论模块，且不得成环（`contract.imports`）；不得 import 任何契约盒子（`contract.layering`）。只列实际用到的名字。
3. **类型、不变式与常量（`types`、`inv`、`values`）。** 用结构化值类型与 `inv` 排除非法值（例如用拓扑编号约束有向无环图、用记录不变式约束对齐与列类型），取代调用方自报的布尔检查清单。理论模块可使用 VDM 独有的递归类型、函数类型与多态 `@T`；凡会被契约盒子的 `state`、导出类型或导出 `operations` 直接到达的类型，须满足可映射进 Quint 的要求，或配一个导出的显式非递归构造函数走不透明编码（`ssot-vdm`「四」）。只在调用方需要读字段、按分支匹配或构造变体时加 `struct` 导出；纯不透明身份不带 `struct`。有名字的常量、上界与单位元写进 `values`。
4. **纯函数（`functions`）。** 确定性的折叠、校验与推导函数（如组合图折叠、布局推导、增量归约）可写显式体（递归函数配 `measure`）；允许多种合格结果或不想绑定算法时，只写签名与 `pre`/`post`。显式体不写局部变量（`dcl`）、赋值（`:=`）与循环（`contract.body`）。
5. **代数定律（`law_*`）。** 对要由 QuickCheck 检验的代数性质写成导出的布尔函数，采用规范形式：
   ```vdm
   law_<定律名>(参数) == <布尔表达式>
   pre <前置守卫>
   post RESULT;
   ```
   导出它同时消除 VDMJ 的未使用告警并豁免 `hint.export`；写 `post RESULT` 让谓词采样同时覆盖 `true`/`false`（避免假 `hint.sampled`），同时让 VDMJ 生成 `FUNC_POST_CONDITION` 证明义务并由 QuickCheck 搜索反例。
6. **需求编号。** 只附在确实兑现它的类型、函数或 `law_*` 首行之上的连续 `--` 注释里（逐个写全，不写范围）。

每写下一个 `inv`、纯函数约束或 `law_*`，就用 `ssot eval <design> <T> '<表达式>'` 求一个它所防的违反实例，确认规格拒绝它（对 `inv` 构造非法值被拒或 `inv_Type(...)` 为 `false`，对判定函数代入非法输入返回对应失败变体，对 `law_*` 验证破坏前提或破坏结论时的表现）；规格接受了本该拒绝的实例，就是约束没守住，当场改。实例只在本次调用里用。

## 三、检查与自查

运行 `ssot gen <design>`，再对 V 中每个视图运行 `ssot check <design> --scope <视图>`（V 为空时运行全量 `ssot check <design>`）：

- 本模块的 error（`compile.vdm`、`theory.module`、`contract.imports`、`contract.layering`、`contract.body`、`contract.po` 中 QuickCheck 找到反例的条目，以及因本模块导出被盒子引用而引发的 `gen.*`）在本切片内修。修法先问出处，不为消掉诊断加东西。
- `hint.*`（`hint.export`、`hint.single-business`、`hint.struct-unread`、`hint.string`、`hint.sampled`）与 `contract.po` 的 MAYBE / 未证明义务是 info，交给评审，不必清零。
- 改了导出类型或函数签名之后，导入本模块的契约盒子或下游接线报编译或回放错误：那是下游切片，写进输出，分别接 `ssot-write-contract` 或 `ssot-write-behavior`，本切片不改 `contract/` 与 `behavior/`。

然后运行 `ssot render <design>`，自查四张图：

- `layers.png`：本模块位于最底层的「领域理论」层，箭头只从契约盒子或同层其他理论指向它，它不指向任何契约盒子；
- `theory:<T>`、`types:<T>`、`promises:<T>`：类型、不变式、纯函数与 `law_*` 清晰可读，只包含支撑该担心与需求的最小代数，没有单业务专属定义或隐蔽的状态机字段。

## 四、上抛

- 某个定义实际上只有一个运行时状态持有者，或只服务单一 `#business` 元素：不应留在理论层，交回事实，给该持有者的 `ssot-write-contract`（该元素尚无 `#contract` 时先交 `ssot-judge` 与 `ssot-write-level`）。
- 依赖的另一份理论模块缺定义或签名不符：交回事实，给那个模块的 `ssot-write-theory`。
- `reason` 要求的约束涉及运行时状态演化、跨盒子先后或崩溃收束，纯值代数表达不了：交回事实，交给 `ssot-judge` 重新判断落点。

## 五、交付

1. 对 V 中每个视图运行 `ssot check <design> --scope <视图> --base <开始时的提交>`（V 为空时另用 `--scope index --base <开始时的提交>` 核对越界清单，不代替全量检查），只保留 `theory/<T>.vdmsl` 的改动，撤回其余越界改动。
2. 运行 `ssot render <design>`。
3. 按「输出」交付。
