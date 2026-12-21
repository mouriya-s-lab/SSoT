---
name: ssot-vdm
description: "SSoT VDM-SL 载体手册：理论模块（无状态值代数与 law_* 定律，不绑 C4）与契约模块（端口、state 反馈线、pre/post/inv）的写法、解释变体、精度边界、单持有者、准入护栏、按需降级到 Quint、ssot eval 核对与诊断清单。写或评 VDM 及行为模块时与 ssot 一起读。"
hide: true
---

# SSoT VDM-SL 载体手册：理论模块与契约模块

写或评 VDM（`ssot-write-theory`、`ssot-verify-theory`、`ssot-write-contract`、`ssot-verify-contract`）及接入这些契约模块的行为模块时，先读 `ssot` 再完整读本手册。VDM 语法查 [`references/vdm/README.md`](references/vdm/README.md)，示例取自 [`../ssot/references/example/design/`](../ssot/references/example/design/) 的 `checkout_ledger` 与 `checkout_inventory`。

## VDM-0 红线与高频陷阱

> [!WARNING]
> 1. **理论模块禁态与防垃圾场**：`theory/*.vdmsl` 严禁声明 `state` 或 `operations`（`theory.module`），严禁 `import` 契约模块（`contract.layering`），严禁充当单持有者身份或状态枚举垃圾场。
> 2. **严禁建模状态机进度**：不放阶段枚举、进度字段、计数器或纯进度布尔位进 `state` 反馈线；反馈线只放端口承诺要读到的源头事实，跨模块先后归行为模块。
> 3. **严禁调用方自报布尔凑数**：涉及跨模块值结构合法性时，严禁让调用方传入自报布尔标志或无结构 `token` 哈希冒充校验；应把纯值代数与纯函数写进 `theory/`，由契约模块 `import` 调用。
> 4. **禁过程体与直接调用隐式函数**：显式函数/操作体严禁 `dcl`、`:=` 或循环（`contract.body`）；任何位置严禁直接应用隐式函数（`spec.implicit`），应改用 `post_<f>(参数, 结果)`。
> 5. **禁平铺多参数与组合爆炸**：函数或操作严禁平铺超过 4 个参数（`spec.arity`），证明义务绑定组合空间不得超过 1,000,000（`spec.po-space`）；成组参数须收拢为结构化 record 类型。

> [!CAUTION]
> 1. **分号陷阱**：分号只分隔同块内定义或语句，绝不写在 `end M` 后、`let` 绑定间/`in` 前、`cases` 分支间/`end` 前、`::` 字段间、`inv` 前、`ext`/`pre`/`post` 间、`if..then..else` 分支末或连写双分号。
> 2. **`ext wr` 分支漏写陷阱（工具查不出）**：`ext wr` 中的每个分量，在 `post` 的每一个 `or` 分支里都必须显式写出变化（未变写 `x = x~`），否则该分支允许它变成任意值。

## VDM-1 两种模块：理论模块与契约模块

VDM-SL 承担两种分离的模块角色（范畴与设计直觉见 `RAT-3`）：

| 构造 | 理论模块 `design/theory/<module>.vdmsl` | 契约模块 `design/contract/<fqn>.vdmsl` |
|---|---|---|
| C4 绑定与命名 | 不绑定 C4 元素；恰含 1 个同名模块（`^[A-Za-z][A-Za-z0-9_]*$`，不含 `.`，不撞契约模块名、`"contract"`、`"Vdm"`） | 与无子元素 `#contract` 严格 1:1 对应；恰含 1 个模块，模块名把 fqn 的 `.` 换成 `_` |
| `imports` | 只能 `import` 其他理论模块（无环） | 可 `import` 理论模块与其他契约模块（无环；架构/存储模块不得 `import` `#business` 模块） |
| `types`（+ `inv`） | 允许全部 VDM-SL 值类型，含递归类型、函数类型、多态 `@T` | 允许；从面向 Quint 的 `state`、导出类型或导出 `operations` 可达的类型须可映射（或用不透明构造编码） |
| `values` | 允许（常量、上界、代数单位元） | 允许（带单位与来源的命名常量） |
| `functions` | 显式（递归配 `measure`）、隐式（只写 `pre`/`post`）、多态 `[@T]` 及 `law_* : … +> bool`（`post RESULT`）；禁过程体 | 允许（除非确定结果本身即承诺，否则优先隐式 `post`） |
| `state` | **禁止**（`theory.module` error） | 允许（模块自身反馈线，带 `inv` 与 `init`） |
| `operations`（`==>`） | **禁止**（`theory.module` error） | 允许（模块对外端口） |

- **理论模块职责**：为线上的值定义跨模块共用的类型、`inv`、纯折叠/推导函数与可证伪代数定律（`law_*`），不假装成运行期进程，也不在 C4 捏造元素。
- **契约模块端口与反馈线**：导出操作与函数是**端口**，参数与结果类型是**线**；`state` 是本模块的**反馈线**，端口的调用沿着它把上一次留下的事实交给下一次（无状态则无 `state`）；`ext rd`/`ext wr` 声明读写分量；`pre`/`post`/`inv` 是端口承诺：什么时候能调、调完成立什么、任何时刻都成立什么。
- **防垃圾场准入护栏**：单持有者的身份与状态枚举（如 `OrderId`、`ItemId`、`PosId`、`SlotId`、`ProgramId`、`CapVerdict`）留在持有它的契约模块。仅当同时满足以下两条时才建理论模块：
  1. 通过 `SSOT-1` 深入三问（有具体可证伪担心、需求或热点，C4 与常规编译挡不住，建模能揭露非法值、错误模块或错误接线）。
  2. 属于跨多个模块共用的无状态、无操作值代数（无单一运行时持有者，如组合图 DAG 折叠、物理布局推导、可撤回增量抵消），或承载可由 QuickCheck 证伪的 `law_*` 代数定律。
- **三层无环分层**：全部 VDM 模块（`theory` ∪ `contract`）的 `import` 不得成环（`contract.imports`），严格遵守 `理论模块 ← 架构/存储契约模块 ← 业务契约模块 (#business)`（`contract.layering`）。

## VDM-2 精度边界与不展开守约束 6 梯级

精度由深入判断交出的具体担心、要兑现的需求以及热点 commit/issue 暴露的故障边界决定（`SSOT-1`）：

- **无关处默认留白**：只写端口签名；类型多为 `token`；效果不在此担心约束内的端口写成显式操作 `is not yet specified`；判定写成 `is not yet specified` 函数；不预建无关 `state`。
- **边界处最小精确**：只把挡住该错误或兑现该需求所必需的几条性质写成 `pre`/`post`/`inv`；显式函数体、展开类型、`state` 分量与说明注释均须有附着 `REQ-*` 或通过深入三问的可证伪担心支撑（严禁凭模块头自写承诺说明或下游自造引用自证；无支撑时按 `SSOT-6` 删去或退回 `token`/`is not yet specified`）。例如 `checkout_ledger` 停在“事实只写一次、按序写下”，商品明细与金额不透明：

```vdm
  -- 订单项的结算内容保持不透明，只区分正常成交还是取消。
  Outcome = <Fulfilled> | <Cancelled>;
  …
  -- REQ-8：每个订单项的结算结局至多写下一次。
  writeOutcome(it : ItemId, out : Outcome)
  ext rd items
      wr outcomes
  pre it in set dom items and it not in set dom outcomes
  post outcomes = outcomes~ munion {it |-> out};
```

- **合法终态 vs 模糊 vs 凑数**：`token` 与 `is not yet specified` 表示实现者自由，是合法终态。若问题已存在而设计者未选定答案，属模糊，须写解释变体（`READ-2`），不写 `token` 也不猜函数体。涉及跨模块值结构合法性时，严禁用自报布尔清单或无结构 `token` 哈希凑数（原理见 `RAT-4`）。
- **模块头注释**：写明本模块定义什么、精度停在哪里；契约模块可注明端口先后归 `design/behavior`，理论模块只写纯值代数与精度边界，不写决策论证或为何不放单模块：

```vdm
-- 账本事实源头：订单、订单项、订单项的结算结局与整单取消锚点。
-- 只写每个端口在数据上的前后条件；端口之间的先后由 design/behavior 持有。
-- 精度停在“事实只写一次、按序写下”：商品明细、金额与支付凭据保持不透明。
module checkout_ledger
```

### VDM-2.1 不展开守约束 6 梯级

按次序选能排除违反情形的最简写法，前一种写不出才进下一种：

1. **身份只比较相等**：保持 `token`，约束写成身份等式或映射。
2. **判定不展开**：未定或外部决定的条件写成 `is not yet specified` 函数放进 `pre`/`post`。
3. **事实写成映射与集合**：用 `map OrderId to Trigger`、`map ItemId to OrderId` 记事实，不给实体建带状态字段的记录。
4. **结局只列调用方分支**：用 quote 并类型列合法调用方区分的结局分支；不分支返回 `()`；不列违 `pre` 调用或无关内部失败。
5. **未约束端口与外部依赖只留签名**：写 `== is not yet specified`，不预建 `state`。
6. **数值写进 `values`**：时限、次数写成常量，何时生效归行为模块。

已定约束绝不藏进 `token`、`is not yet specified` 或调用方自报布尔清单，须落到端口的 `pre`/`post`/`inv` 或导入的理论模块类型、`inv` 与纯函数上。

### VDM-2.2 充分与无偏差两关

- **充分**：规格约束加上领域性质（外部世界本身成立、本系统不保证的事实，不写成本模块 `inv`），合起来推出要兑现的需求，并拒绝每条约束的违反情形。
- **无偏差**：规格中的每个区分都有导出端口可观察（两个仅该处不同的合法状态，某端口的结果或能否调用不同）；观察不到的区分删掉或退回 `token`。

## VDM-3 定义归属与单持有者原则

描述“值”与描述“动作”往往不在一处；同一样东西在持有者处是细节，在他处只是占位。以信号灯为例：

```vdm
SignalColour = <Red> | <Amber> | <FlashingAmber> | <Green>
```

- **定义在持有者，跨模块纯值代数进理论层**：`SignalColour` 定义在信号灯模块；无单一运行时持有者的跨模块无状态值代数或 `law_*` 定义在 `design/theory/`，他处只 `import` 不复制。单持有者身份与枚举（如 `OrderId`、`ItemId`）留在事实源头契约模块，不为此新建 C4 元素也不倒进 `theory/`。
- **观察者需要才展开**：有观察者按颜色分支才写出 `=` 右边；没有则保持 `token`。
- **行为归做出行为的一方**：红灯不许通过是司机的行为，写在司机处，不写在信号灯里。
- **规则归持有者**：谁持有切换规则，规则就在谁那里是细节，在别处是概括。
- **软件外前提不写**：隐含前提属外部依赖作可导入占位，由本系统实现则在实现元素展开，非软件部分（如电力）不写进设计。
- **展开只有一处**：展开两处即产生两种解释。
- **契约只承诺结果**：只写稳定结果与规律，连接不变时可替换的实现过程与常变业务内容留代码。
- **持续关系先写持有事实处**：恒成立的关系先写在反馈线的 `inv`，或产生它的端口的 `pre`/`post`。
- **接口自我保护**：被业务元素或系统外调用方调用的端口，绕开预期次序的调用须靠自身 `pre`/`post` 挡住。
- **名字即词汇**：契约名字是概念唯一定义，行为经 `.gen/contract.qnt` 引用，结构槽位（`metadata group` 组名与元素 `metadata codeRef` 路径值除外）不得复用（`vocab.slots`、`behavior.names`）。契约模块全部定义参与这两项检查；理论模块**仅导出定义**参与检查，私有辅助函数（如 `visit`、`step`、`buildCols`）不引发误冲突。

## VDM-4 文件组织与按需降级到 Quint

- **契约文件**：`design/contract/<fqn>.vdmsl`，恰含 1 个模块，模块名把 fqn 的 `.` 换成 `_`（如 `checkout.ledger` → `checkout_ledger`），与无子元素 `#contract` 严格 1:1 对应（`contract.module`）。
- **理论文件**：`design/theory/<module>.vdmsl`，恰含 1 个同名模块（`^[A-Za-z][A-Za-z0-9_]*$`，不含 `.`，不撞契约模块名、`"contract"` 或 `"Vdm"`），无 `state`/`operations`（`theory.module`），不绑 C4。
- **解释变体**：同目录 `<文件名>@<解释名>.vdmsl`（如 `theory/retractable_delta@strict.vdmsl`、`contract/checkout.ledger@strict.vdmsl`），模块名与共用文件相同（`READ-1`、`READ-2`）。理论层放解释族成本最低：各解释写可执行显式体，用 `ssot eval` 逐解释求出区分输入（交互页 `examples:<M>` 亦按解释展示）。
- **`imports` 与格式**：从持有者 `import` 且只列实际用到的名字，结构不为 `import` 画关系；遵守 `VDM-1` 三层无环分层；只写原生 `.vdmsl`，不嵌在 Markdown 里。

### VDM-4.1 按需可达与不透明类型编码

`.gen/contract.qnt` 只对契约模块生成 `state`、`initial` 与 `Call`；理论模块绝不生成 `initial` 或 `Call`，也不进入调用模块列表：

- **可达才降级**：仅被契约模块的导出类型、`state` 字段、导出 `operations`（`Call` 载荷/结果）或导出函数签名传递到达的理论类型，才按需生成进 `.gen/contract.qnt` 的 `module <theory>`。
- **跳过 VDM 独有内部类型**：仅在理论模块内部使用、未被契约或导出函数签名暴露的递归类型（如递归 AST）、函数类型、多态类型或内部证明类型不被生成器访问，也不会触发 `gen.unmappable`。
- **不透明理论类型（`exports types T` 不带 `struct`）**：
  - **构造函数编码**：若导出显式非递归构造函数 `mkT(参数) : T`，降级为记录 `{ 参数 }` 而不展开 `T` 内部（即使内部递归），回放时在理论模块经 `mkT(...)` 重建；此类值不得以非空形态出现在 `state.initial` 中（空 `{|->}`、`{}`、`[]`、`nil` 支持）。
  - **结构编码**：无构造函数（如 `StreamKey = token`）时降级为 `str`，回放时在理论模块内求 `mk_token(...)` 重建，防止契约模块伪造不透明身份。

### VDM-4.2 模型表类型（`Model_<f>`）

- **生成条件**：每个导出的、单态的、不以 `law_` 开头、至少有 1 个参数且参数与结果类型都可映射的函数 `f`（理论或契约，显式、隐式或 `is not yet specified`），在所在模块生成段获得 `type Model_<f> = <参数类型> -> <结果类型>`（多参数键为元组）。
- **静默跳过**：签名类型降级不出合法 Quint（类型名小写开头或撞 Quint 内建类型名，记录字段名是 Quint 关键字），或 `Model_<f>` 与模块已有名字冲突时，静默不生成且不报诊断。
- **回放核对**：行为模块用它声明 `f` 在一次运行中的实现，回放逐项对照（无 `Call` 变量时照样对照）：有 `pre` 先核 `pre`；隐式函数核 `post`；显式函数核算出值；`is not yet specified` 允许任意结果。

### VDM-4.3 显式函数翻译范围

- **生成规则**：可翻译的导出显式函数及依赖的非导出辅助函数生成 `pure def`，无参显式函数与 `values` 生成 `pure val`，供行为模块直调；`law_*` 不翻译且不报 `gen.function`。
- **支持构造**：
  - 常用字面量、算术与比较、布尔、quote、`mk_` 构造与字段读取、记录模式 `cases`、`if`、`let` 与函数应用；
  - 集合/映射/序列运算与推导式（序列推导式绑定支持 `in seq` 或整数集合上按升序的 `in set`）、集合上 `forall`/`exists`/`exists1`、`dinter`、`merge`、序列修改 `++`；
  - 递归仅支持自递归：`measure` 为一个 `nat` 参数，且每个递归调用的其余实参与形参逐字相同。
- **回退与改名**：遇到不支持构造、函数/值名撞 Quint 内建名或关键字、quote 在并类型多成员间重叠，或生成结果未过 Quint 类型检查（附原文）时，该函数及依赖它的函数均不生成，报 `gen.function`（info，写明哪个构造不支持；需要在接线里用它时，改用模型表）。形参与局部名撞 Quint 关键字时自动改名，无需改 VDM。
- **语义等价**：生成函数在 VDMJ 求值不出错的输入上与 VDMJ 得同一值（或在 Quint 运行时报错），绝不给不同值；VDMJ 求值出错的输入（非穷尽 `cases` 落空、映射合并键冲突、结果违 `nat` 或 `inv`）由证明义务覆盖。

### VDM-4.4 面向 Quint 的命名与类型限制

- **形参**：导出操作形参须为标识符（禁 `-` 或模式），形参名即 `Call` 载荷字段名。
- **命名**：导出类型名大写开头且不叫 `Call`；导出类型名、操作名、形参名、记录字段名禁为 Quint 保留字或内建名（如 `all`、`any`、`if`、`run`、`val`、`def`、`type`、`import`、`action`、`nondet`、`temporal`、`Set`、`List`、`Map`）或 `result`。
- **可映射类型**：契约模块 `Call` 载荷或状态直接到达的类型（含直接暴露的理论类型）须可映射进 Quint；`real`、`rat`、单独 `char`、函数类型、无不透明构造函数的裸递归类型不可映射（在引用契约模块报 `gen.unmappable`）。带 `inv` 类型映射为基础类型，回放时由 VDMJ 在原样 VDM 中检查 `inv`。
- **`struct` 导出**：调用方或行为模块需构造、读字段或按分支匹配的类型（记录、并、quote）带 `struct` 导出；只传递的身份不带。

## VDM-5 VDM-SL 核心写法与 `law_*` 代数定律

- **模块头**：`exports` 列对外符号，`struct` 连同结构导出；不带 `struct` 时调用方不可构造、读字段或分支匹配：

```vdm
module checkout_inventory
imports
  from checkout_ledger
    types ItemId
exports
  types
    HoldId; struct Rejected
  operations
    reserve : checkout_ledger`ItemId * HoldId ==> HoldId | Rejected;
    commitHold : checkout_ledger`ItemId * HoldId ==> ();
    release : checkout_ledger`ItemId ==> ()
```

- **类型与值**：`token` 无结构；`inv` 加不变式；`::` 定义记录（字段间不加分号）；`|` 组成并类型；`<Rejected>` 是 quote 值。命名常量写进 `values`，注明单位与来源，不为它建计时或计数状态。
- **反馈线（`state`）**：带 `inv` 与 `init` 的记录；`init` 写成 `s == s = mk_<状态名>(...)` 供工具求初态并生成 `initial`。只放本模块守住、有观察者的源头事实，身份关系用映射与集合，可算值写纯函数：

```vdm
-- 哪些订单项已关闭锁库窗口（已释放或已扣减），以及当前未释放的锁库属于哪个订单项。
state Reservations of
  released : set of checkout_ledger`ItemId
  held     : map HoldId to checkout_ledger`ItemId
inv mk_Reservations(rs, hs) ==
  rng hs inter rs = {}
init s == s = mk_Reservations({}, {|->})
end
```

- **隐式操作（端口）**：只写 `ext`、`pre` 与 `post`。`ext rd` 列只读分量，`ext wr` 列可写分量（未列进 `ext wr` 的分量不变），`x~` 为前值。`ext wr` 中每个分量须在每个 `or` 分支写明变化，未变写 `x = x~`：

```vdm
  -- REQ-6：已记入 released 的订单项一律拒绝后续 reserve；被接纳的锁库记入 held。
  reserve(it : checkout_ledger`ItemId, h : HoldId) r : HoldId | Rejected
  ext rd released
      wr held
  pre h not in set dom held
  post (it in set released => r = <Rejected>) and
       ((r = h and it not in set released and held = held~ munion {h |-> it}) or
        (r = <Rejected> and held = held~));
```

- **函数与 `law_*` 代数定律**：不读写反馈线的定义写成函数。显式体表示已定（两独立实现须同值且结果即承诺，递归配 `measure`）；允许多解或不想绑定算法时只写签名与 `post`；不在规格里实现与担心无关的标准排序、比较或遍历算法：写出它须满足的性质，或干脆不展开；显式体禁 `dcl`、`:=` 与循环（`contract.body`）。
- 理论模块中交由 QuickCheck 搜寻反例的代数定律写成**导出布尔函数**：

```vdm
law_retractCancelsPlus(log : map nat to ObsEntry, s : StreamKey, p1 : nat, p2 : nat) ==
  ... -- 返回 bool 的代数关系
pre p1 < p2 and ...
post RESULT;
```

  该写法同时消除 VDMJ 未使用警告并豁免 `hint.export`、`post_law_*(args, RESULT)` 接受 `bool` 避免假 `hint.sampled`、生成 `FUNC_POST_CONDITION` PO 供 QuickCheck 自动检验（反例报 `contract.po`）。
- **隐式函数禁止直接应用**：隐式函数无体，VDMJ 不可调用（4051）。任何位置（`pre`/`post`/`inv`、`state init`、`values`、显式体、操作体含 `cases` 的 `others` 分支、隐式操作 `errs` 子句、`law_*`）均禁直接应用隐式函数（`spec.implicit`）；改写 `post_<f>(参数, 结果)`（跨模块先导出 `f` 再导入 `post_<f>`）。隐式函数上的定律写成蕴含式：

```vdm
law_combineBounded : nat * nat * nat +> bool
law_combineBounded(a, b, r) ==
  post_combine(a, b, r) => r >= a and r >= b
post RESULT;
```

  关联两次应用的等式定律（交换律、结合律）对隐式函数既非定理也不可执行：是需求则写进 `post` 收窄允许结果，要求唯一结果则写显式体。
- **显式操作**：只用于效果未受约束的端口，体写 `is not yet specified`；不写按次序调用别的操作的场景（先后归行为模块）。
- **说明注释与 `REQ-*`**：`--` 写在定义前，字段说明写同行末尾；写“它是什么”不复述类型形状，提及的每个参数、载荷字段或状态区分须在定义中真实存在（解释变体里，显式函数的说明注释写明该解释对模糊点的回答）。需求编号按 `SSOT-2` 用 `--` 注释。

## VDM-6 违反实例与显式函数边界核对

- **违反实例范围**：仅针对 `pre`、`post`、`inv` 与 `law_*`。写作与评审时直接用 `ssot eval` 在原样规格求值核对违反实例并确认规格拒绝它；同一输入或调用允许多个结果时（参见 `spec.loose` 双见证），确认规格确实不该规定选哪个。
- **显式函数边界值核对**：显式函数体只允许唯一值，不对体求违反实例（其 `pre` 仍求违反实例）。按 `SSOT-6`「已定」行用 `ssot eval <design> <模块> '<函数>(<实参>)'` 核对边界输入算出的值；期望值取自需求与说明注释，绝不从函数体反推。
- **`ssot eval` 用法**：优先用边界值；`pre_op(实参, 前状态)`、`post_op(实参, 结果, 前状态, 后状态)`、`pre_<f>(...)`、`post_<f>(..., 结果)` 均可求：

```sh
# 反馈线不变式：订单项属于不存在的订单，构造即被拒绝（VDMJ 4079）
ssot eval <design> checkout_ledger \
  'mk_Records({}, {mk_token("i1") |-> mk_token("o1")}, {|->}, {|->})'
# 端口前置条件：同一订单项写第二次结算结局，求得 false
ssot eval <design> checkout_ledger \
  'pre_writeOutcome(mk_token("i1"), <Fulfilled>, mk_Records({mk_token("o1")}, {mk_token("i1") |-> mk_token("o1")}, {mk_token("i1") |-> <Fulfilled>}, {|->}))'
```

- **不透明身份绑定**：用 `--bind name=<模块>:<表达式>:<类型模块>:<类型名>` 在定义模块构造，绝不为写实例而加 `struct` 导出或搬家。
- **退出码与裁决**：求得 `false` 须判断是否确为反例；规格接受本该拒绝的实例即约束未守住。按求值目标区分退出码：
  - 求 `pre_*`/`post_*`/`law_*` 与显式函数值：仅退出码 `0`（`kind: "value"`）可作规格裁决；
  - 测 `mk_<记录>` 等构造器不变式拒绝：VDMJ 以退出码 `1`（`kind: "error"`，如 VDMJ `4079` `Type invariant violated...`）拒绝非法构造，须核实报错编号/消息确源于该 `inv` 违例方可作拒绝裁决，不可把任意报错（`compileError`/`commandError` 或无关运行时错误）当作规格拒绝；
  - 退出码 `2` 为表达式非法或用法错误（`invalidExpression`/`usageError`）。

## VDM-7 交互页视图与轻量标注

`ssot serve` 交互页呈现下述契约分区视图（完整 11 类页面与注释三层分工见 `GLOS-2`、`SERVE-3`、`SERVE-5`；理论与契约的写作、盲审全程不跑 `ssot render`，也不查看截图）：

- **`layers`（契约分层）**：自上而下呈现 `business → architecture → store → theory`（空层省略），依赖箭头严格向下流入理论层。
- **`theory:<M>`（理论代数）**：展示模块摘要、QuickCheck 证明义务态势、代数类型与 `inv`、纯折叠/推导函数、`law_*` 与 PO 徽章及导入它的契约模块链接。
- **`contract:<M>`（契约规则总览）**：展示管辖状态与铁律、对外操作的中文前提与承诺，原始 VDM-SL 收进折叠区，可下钻 C4 视图、依赖模块或场景举例。
- **契约 `examples:<M>`（场景举例）**：在极小状态（每种身份 2 个、集合/映射至多 2 项、调用可用第 3 新身份、结果至多改 2 处）枚举导出隐式操作与状态 `inv`（显式操作与契约内函数无示例；不可枚举时写原因）。按结果的形状把调用分成几类，每类取最小的一次调用，列区分情况、具体调用、状态变化高亮与允许结果（多解时全部列出并说明契约不规定选哪个）；`pre` 与 `post` 的每一条各配中文规则与最小反例（`pre` 拒绝调用、`post` 最近错误做法），状态铁律配最小非法状态；原始表达式收进卡片折叠区。
- **理论 `examples:<M>`（函数举例）**：对每个导出非 `law_*` 函数在极小合规输入（自然数 0..2、每种身份 2 个、集合/映射至多 2 项，只取满足类型、记录与字段 `inv` 的值）上展示显式算出结果或隐式全部允许结果（多解注明不规定选哪个）；输入按结果的形状分组，每组只显示最小输入与区分情况；超限注明「例子不完整」，求值出错计数并给一例；`pre` 的每一条配它拒绝的最小输入，隐式 `post` 的每一条配它排除的最近错误结果；无导出函数时显示说明文字。
- **轻量标注与功能性注释（对齐 `SERVE-3`）**：
  - `state` 上方 `-- <说明>` 属功能性注释，直供契约 `examples:<M>` 状态卡片，不受 `explain/` 覆盖；
  - 模块头（`-- <组件名>：<职责>`）、类型与引号值（`-- 结算结局：Fulfilled=已成交，Cancelled=已取消`）、`state` 字段行尾（`-- <字段业务名>`）及导出操作上方（`-- <操作名>：<业务说明>`）属轻量标注，为让页面以自然中文呈现优先写上；无 `explain/` 时作中文呈现回退（未写时退回标识符加语法翻译）。

## VDM-8 工具硬拒绝与提示清单

### VDM-8.1 硬拒绝（`error`）

| 规则 | 拒绝什么 |
|---|---|
| `compile.vdm` | VDMJ 语法与类型错误，含调用方构造或读取不透明身份 |
| `spec.implicit` | `VDM-5` 禁止位置直接应用隐式函数（`pre_<f>`、`post_<f>` 除外） |
| `spec.arity` | 函数或操作平铺声明的参数总数超过 4 个（须将相关参数收拢为结构化 record） |
| `spec.po-space` | 证明义务的 QuickCheck 绑定笛卡尔积超过 1,000,000，跳过枚举并拒绝 |
| `requirement.anchor` | `REQ-*` 附在什么也没决定的定义上（`SSOT-2`） |
| `reading.name` | 变体文件名或解释名不合 `READ-1` |
| `contract.body` | 显式体出现局部可变变量（`dcl`）、赋值（`:=`）或循环 |
| `theory.module` | 理论文件名不合标识符正则、与契约模块名/`"contract"`/`"Vdm"` 重名、未含恰一个同名模块，或声明 `state`/`operations` |
| `contract.module` | `#contract` 标在有子元素上，或与 `contract/<fqn>.vdmsl` 文件/模块名不 1:1 对应 |
| `contract.imports` | VDM 模块（`theory` ∪ `contract`）之间 `import` 成环 |
| `contract.layering` | 理论模块 `import` 契约模块，或架构/存储契约模块 `import` `#business` 契约模块 |
| `contract.po` | QuickCheck 找到反例的证明义务（含理论 `inv`、纯函数与 `law_*`，带反例） |
| `gen.unmappable` | 可达 VDM 类型（含直接暴露的不可映射理论类型）、导出操作签名或 `init` 无法映射到 Quint |
| `gen.names` | 生成 Quint 标识符冲突（如类型名 `Call`、状态与类型重名、形参 `result`、Quint 保留字/重名错） |
| `replay.pre` / `replay.post` / `replay.inv` / `replay.eval` | 行为轨迹调用在原样 VDM（理论 + 契约）下 `pre`/`post` 为假、破坏 `inv` 或求值出错 |
| `replay.model` | 行为模型表在某项上不符（`pre` 假处给值、隐式 `post` 假、显式值不符）或轨迹中途改变 |
| `replay.frame` | 一次调用改动了 `ext rd` 分量或未声明 `ext wr` 的分量 |

### VDM-8.2 提示（`info`，交评审逐条判断）

- `po.unknown`（证明义务未决，见 `SSOT-6`）、`spec.loose`（报在导出隐式函数与隐式操作上，允许多解）、`gen.function`（显式函数未翻译，见 `VDM-4.3`）。
- `spec.loose-incomplete`：未定搜索达到枚举上限，上限之内没有找到同一输入的两个结果，是否允许多解未知；需求或担心追问该定义是否确定时，用 `ssot eval` 构造同一输入的两个结果核对，找到即按 `spec.loose` 判断。
- `hint.export`：导出定义无消费者；自动豁免理论模块中导出且带 `post` 的 `law_*` 布尔定律函数，以及当不透明类型在 Quint 中被使用时其对应的活跃不透明构造函数。
- `hint.single-business`：同时检查非业务契约模块与理论模块——若某定义只被单个 `#business` 模块引用，提示检查单业务泄漏。
- `hint.struct-unread`：结合 VDM 与 Quint 两侧共同判定。VDM 导入方对导入 `struct` 类型的 `.field` 读取、`mk_M\`R(...)` 构造与记录模式匹配、`is_` 判定及对 `struct` 并/quote/集合的结构操作都算消费结构；只 `import`、仅类型标注或只写部分字段的开放记录不算。
  - Quint 侧读字段、按分支匹配、构造分支、经导出别名读取（别名与其指向的类型都算被读取），或在与导出类型同形的匿名记录/并类型/本地类型上读取均算消费。
  - 推断为匿名记录/并类型的读取出现于 lambda 参数、`fold` 累计值、函数结果或记录更新时，字段与分支都相同的每个导出类型（含同形导出别名、quote 并类型与带可选字段的记录）都算被读取。
- `hint.string`（导出类型含 `seq of char`/`seq1 of char`）、`hint.sampled`（`inv`/`pre`/`post` 抽样全真或全假）、`hint.state-unused`（状态分量从未被读写）、`hint.no-ext`（隐式操作未声明 `ext`）。

### VDM-8.3 写作自查检查单

- [ ] 无过程体（`dcl`/`:=`/循环）、无状态机进度字段、无调用方自报布尔标志，无直接应用隐式函数，无超过 4 个平铺参数或组合空间超限 PO
- [ ] 每个 `or` 分支均显式约束全部 `ext wr` 分量（未变写 `x = x~`），分号符合 `VDM-0` 禁忌
- [ ] 每条 `pre`/`post`/`inv`/`law_*` 已用 `ssot eval` 核对违反实例，每个显式函数已用 `ssot eval` 核对边界值，无缺乏 `REQ-*` 或可证伪担心支撑的过度建模
- [ ] 三层无环依赖与 `VDM-4` Quint 降级限制全部满足

> [!NOTE]
> 理论与契约的完整评审检查单分载于 `ssot-verify-theory` 与 `ssot-verify-contract`；自查对照对应评审清单与 `SSOT-6` 执行。
