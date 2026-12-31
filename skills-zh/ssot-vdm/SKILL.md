---
name: ssot-vdm
description: "SSoT VDM-SL 载体手册：theory/contract module、pre/post/inv、frame condition、single-owner、theory-layer purity gate、on-demand lowering、ssot eval 与 hint 判断。写评 VDM 与行为时与 ssot 同读。"
hide: true
---

# SSoT VDM-SL 载体手册：`theory module` 与 `contract module`

VDM 语法查 [`references/vdm/README.md`](references/vdm/README.md)，示例取自 [`../ssot/references/example/design/`](../ssot/references/example/design/) 的 `checkout_ledger` 与 `checkout_inventory`。

## VDM-0 红线与高频陷阱

> [!WARNING]
> 1. **`theory-layer purity gate`**：`theory/*.vdmsl` 严禁声明 `state` 或 `operations`，严禁 `import` `contract module`，严禁充当 `single-owner` 身份或状态枚举杂物间。
> 2. **严禁建模状态机进度**：不放阶段枚举、进度字段、计数器或纯进度布尔位进 `module state`；`state` 只放 `exported operation` 承诺必须读取的源头事实，跨模块先后归 `behavior module`。
> 3. **严禁 `fudge factor`**：涉及跨模块值结构合法性时，严禁引入 `caller-asserted boolean predicate`（如 `isValid: bool`）或无结构 `token` 哈希冒充校验；应将无状态值代数与纯函数写进 `theory/`，由 `contract module` `import` 调用。
> 4. **禁过程体与直接调用隐式函数**：显式函数/操作体严禁 `dcl`、`:=` 或循环；任何位置严禁直接应用隐式函数（写法见 `VDM-5`）。
> 5. **遵守 `arity` limit**：函数或操作平铺参数总数 `≤ 4`；成组参数须收拢为结构化 `record` 类型。
> 6. **严禁用并列字段冒充 `union type`**：同一对象互斥或联动的事实不得拆成多张映射、集合或多个可选字段再靠 `inv` 排除非法组合；写成一个 `union type`，每种合法组合一个 `variant`（`spec.illegal-states`，写法见 `VDM-5`）。

> [!CAUTION]
> 1. **分号陷阱**：分号只分隔同块内定义或语句，绝不写在 `end M` 后、`let` 绑定间/`in` 前、`cases` 分支间/`end` 前、`::` 字段间、`inv` 前、`ext`/`pre`/`post` 间、`if..then..else` 分支末或连写双分号。
> 2. **`ext wr` 分支漏写陷阱（工具查不出）**：`ext wr` 中的每个 `state field`，在 `post` 的每一个 `or` 分支里都必须显式写出变化（未变写 `x = x~`），否则该分支允许它变成任意值。
> 3. **映射限定运算符用反（工具查不出）**：带 `-` 的是删除，不带的是保留。`{1 |-> 2, 3 |-> 4} :-> {2}` 得 `{3 |-> 4}`，`:> {2}` 得 `{1 |-> 2}`；按键限定写在左边，`{1} <-: m` 删除键 1，`{1} <: m` 只留键 1。

## VDM-1 两种模块：`theory module` 与 `contract module`

VDM-SL 承担两种分离的模块角色（范畴与设计背景见 `RAT-3`）：

| 构造 | `theory module` `design/theory/<M>.vdmsl` | `contract module` `design/contract/<fqn>.vdmsl` |
|---|---|---|
| C4 绑定与命名 | 不绑定 C4 元素；恰含 1 个同名模块（`^[A-Za-z][A-Za-z0-9_]*$`，不含 `.`，不撞契约名、`"contract"`、`"Vdm"`） | 与无子元素 `#contract` 严格 1:1 对应；恰含 1 个模块，模块名把 fqn 的 `.` 换成 `_` |
| `imports` | 只能 `import` 其他 `theory module`（无环） | 可 `import` `theory module` 与其他 `contract module`（无环；遵守 `foundation-to-domain acyclic dependency`） |
| `types`（+ `inv`） | 允许全部 VDM-SL 值类型，含递归类型、函数类型、多态 `@T` | 允许；从面向 Quint 的 `state`、导出类型或导出 `operations` 可达的类型须可 lower（或用 `opaque type`） |
| `values` | 允许（常量、上界、代数单位元） | 允许（带单位与来源的命名常量） |
| `functions` | 显式（递归配 `measure`）、隐式（只写 `pre`/`post`）、多态 `[@T]` 及 `law_* : … +> bool`（`post RESULT`）；禁过程体 | 允许（除非唯一确定结果本身即承诺，否则优先隐式 `post`） |
| `state` | **禁止**（`theory.module` error） | 允许（本 `module state`，带 `inv` 与 `init`） |
| `operations`（`==>`） | **禁止**（`theory.module` error） | 允许（对外 `exported operation`） |

通过 `formalization admission criteria` 后，仅当内容是跨多个模块共用的无状态、无操作值代数（无单一运行时持有者，如组合图 DAG 折叠、物理布局推导、可撤回增量抵消），或承载可由 QuickCheck 证伪的 `law_*` 代数定律时，才建 `theory module`；其余写进 `contract module`。

## VDM-2 精度边界与不展开守约束 6 梯级

只把挡住该错误或兑现该需求所必需的几条性质写成 `pre`/`post`/`inv`，展开类型、`state field`、显式函数体与技术期望注释同样须有出处（`theory module` 以 hazard 作出处时须跨模块）：

```vdm
  -- Only settlement polarity is observable across the boundary.
  Outcome = <Fulfilled> | <Cancelled>;
  …
  -- REQ-8: each ItemId records its terminal Outcome at most once.
  writeOutcome(it : ItemId, out : Outcome)
  ext rd items
      wr outcomes
  pre it in set dom items and it not in set dom outcomes
  post outcomes = outcomes~ munion {it |-> out};
```

模块头写 `-- @title: <short technical title>`，可简述精度边界，不写决策论证：

```vdm
-- @title: Checkout Ledger
-- Authoritative store for orders, items, terminal outcomes, and cancel anchors.
-- Precision stops at write-once settlement facts; product/amount/payment payloads remain opaque tokens.
module checkout_ledger
```

### VDM-2.1 不展开守约束 6 梯级

按次序选能排除违反情形的最简写法，前一种写不出才进下一种：

1. **身份只比较相等**：保持 `token`，约束写成身份等式或映射。
2. **判定不展开**：未定或外部决定的条件写成 `is not yet specified` 函数放进 `pre`/`post`。
3. **事实写成映射与集合**：用 `map OrderId to Trigger`、`map ItemId to OrderId` 记彼此独立的事实；同一身份上互斥或联动的事实合为一个 `map Id to <union type>`，`variant` 只列合法组合，不列纯进度阶段。
4. **结局只列调用方分支**：用 `quote literal` `union type` 列合法调用方区分的 `result variant`；不分支返回 `()`；不列违 `pre` 调用或无关内部失败。
5. **未约束操作与外部依赖只留签名**：写 `== is not yet specified`，不预建 `state`。
6. **数值写进 `values`**：时限、次数写成常量，何时生效归 `behavior module`。

已定约束绝不藏进 `token`、`is not yet specified` 或 `fudge factor`，须落到操作的 `pre`/`post`/`inv` 或导入的 `theory module` 类型、`inv` 与纯函数上。

### VDM-2.2 Sufficiency 与 `bias-free` 两关

- **Sufficiency（$W, S \vdash R$）**：规格约束 $S$ 加上外部世界 `domain assumption` $W$（外部世界既定前提、非本系统保证，严禁写入本模块 `inv`），足以推出目标需求 $R$，并拒绝每条约束的违反情形。
- **`bias-free`（无 `implementation bias`）**：`module state` 中的每个区分都必须存在 `behavioral observer`（两合法状态仅此处不同时，存在一串 `exported operation` 调用结果或能否调用不同）；不可观察的区分删掉或退回 `token`。

## VDM-3 定义归属、`single-owner` 与 `representation exposure`

描述“值”与描述“动作”往往不在一处；同一样东西在持有者处是细节，在他处只是占位。以信号灯为例：

```vdm
SignalColour = <Red> | <Amber> | <FlashingAmber> | <Green>
```

- **`single-owner` 归持有者**：`SignalColour` 定义在信号灯模块，他处只 `import` 不复制。身份与枚举（如 `OrderId`、`SlotId`、`CapVerdict`）留在事实源头 `contract module`，不为此新建 C4 元素也不倒进 `theory/`。
- **跨模块概念是否同一**：没有 `import` 相连的两个类型，在其中一个类型上方用注释写明关系，多个目标用逗号分隔：`-- @same-as: <module>\`<Type>`（相同）、`-- @subset-of: …`（被包含）或 `-- @distinct-from: …`（没有共同的值）。
  - 写 `@same-as` 前先核对两边指的是同一批对象、唯一范围也相同（同一用户内唯一的编号不等于全局唯一的编号）。工具只查标注能否读懂、彼此及与行为层用法是否矛盾，不判断是否属实。
  - 两个概念可能有共同的值时，不写 `@distinct-from`：有包含关系写 `@subset-of`，否则改名或不标。超集声明的不同对其子集同样成立，反过来不成立。
  - 拿不准就不标，留下 `hint.concept-*` 交评审。类型别名只与它的基类型相通，共用基类型的两个别名仍须标注彼此的关系。
- **按需 `representation exposure`**：仅当外部消费者存在 `eliminator` / `projection`（字段读取、`variant` 匹配或 `mk_` 构造）时才导出 `struct`；只传递的身份保持 `opaque type`。只导出有消费者的定义。
- **行为归做出行为的一方**：红灯不许通过是司机的行为，写在司机处，不写在信号灯里。
- **规则归持有者**：谁持有切换规则，规则就在谁那里是细节，在别处是概括。
- **软件外前提不写**：隐含前提属外部依赖作可导入占位，由本系统实现则在实现元素展开，非软件部分（如电力）不写进设计。
- **展开只有一处**：展开两处即产生两种解释。
- **持续关系先写持有事实处**：恒成立的关系先写在 `state inv`，或产生它的操作的 `pre`/`post`；`theory module` 写在类型 `inv` 或函数 `pre`/`post`。
- **接口自我保护**：被 `#business` 或系统外调用方调用的操作，绕开预期次序的调用须靠自身参数类型与 `pre`/`post` 挡住。
- **名字即词汇**：契约名字是概念唯一定义，行为经 `.gen/contract.qnt` 引用，结构槽位（`metadata group` 组名与元素 `metadata codeRef` 路径值除外）不得复用（`struct.vocab-leak`、`behavior.names`）。`contract module` 全部定义参与检查；`theory module` **仅导出定义**参与检查，私有辅助函数不引发误冲突。

## VDM-4 文件组织与 `on-demand lowering`

- **`precisification` 变体**：同目录 `<文件名>@<precisification>.vdmsl`（如 `theory/retractable_delta@strict.vdmsl`、`contract/checkout.ledger@strict.vdmsl`），模块名与共用文件相同（`READ-1`、`READ-2`）。理论层放 `precisification family` 成本最低：各 `precisification` 写可执行显式体，用 `ssot eval --prec` 逐个求出区分输入。
- **`imports` 与格式**：从持有者 `import` 且只列实际用到的名字；只写原生 `.vdmsl`，不嵌在 Markdown 里。

### VDM-4.1 `on-demand lowering` 与 `opaque type` 策略

`.gen/contract.qnt` 只对 `contract module` 生成 `state`、`initial` 与 `Call`；`theory module` 绝不生成 `initial` 或 `Call`，也不进入调用模块列表：

- **可达才 lower**：仅被 `contract module` 的导出类型、`state` 字段、导出 `operations`（`Call` payload/result）或导出函数签名传递到达的 `theory` 类型，才执行 `on-demand lowering` 生成进 `.gen/contract.qnt` 的 `module <theory>`。
- **跳过 VDM 独有内部类型**：仅在 `theory module` 内部使用、未被契约或导出函数签名暴露的递归类型（如递归 AST）、函数类型、多态类型或内部证明类型不被生成器访问，也不会触发 `gen.unmappable`。
- **`opaque type`（`exports types T` 不带 `struct`）的两种 `lowering` 策略**：
  - **`constructor-argument lowering`**：若导出显式非递归构造函数 `mkT(args) : T`，lower 为参数 `record` 而不展开 `T` 内部（即使内部递归），replay 时在 `theory module` 经 `mkT(...)` 重建；此类值不得以非空形态出现在 `state.initial` 中（空 `{|->}`、`{}`、`[]`、`nil` 支持）。
  - **`underlying-type lowering`**：无公开构造函数时按定义模块底层类型 lower，最常见为 **`uninterpreted token`**（如 `StreamKey = token` → `str`），replay 时在定义模块内经 `mk_token(...)` 重建，防止外部伪造不透明身份。

### VDM-4.2 `function interpretation` 与 `FnGraph_<fn>`

- **生成条件**：每个导出的、单态的、不以 `law_` 开头、至少有 1 个参数且参数与结果类型都可 lower 的函数 `fn`（`theory` 或 `contract`，显式、隐式或 `is not yet specified`），在所在模块生成段获得 `type FnGraph_<fn> = <ArgType> -> <ResultType>`（多参数键为元组）。
- **静默跳过**：签名类型无法 lower 为合法 Quint（类型名小写开头或撞 Quint 内建类型名，记录字段名是 Quint 关键字），或 `FnGraph_<fn>` 与模块已有名字冲突时，静默不生成且不报诊断。
- **replay 核对**：`behavior module` 用它声明 `fn` 在单条 trace 内恒定的 `finite function graph`，replay 逐项对照（无 `Call` 变量时照样对照）：有 `pre` 先核 `pre`；隐式函数核 `post`；显式函数核算出值；`is not yet specified` 允许任意结果；中途篡改或不符报 `replay.fn-graph`。

### VDM-4.3 显式函数 `Quint lowering` 范围

- **生成规则**：可 lower 的导出显式函数及依赖的非导出辅助函数生成 `pure def`，无参显式函数与 `values` 生成 `pure val`，供 `behavior module` 直调；`law_*` 仅由 VDMJ QuickCheck 验证，不 lower 且不报 `gen.function`。
- **支持构造**：
  - 常用字面量、算术与比较、布尔、`quote literal`、`mk_` 构造与字段读取、记录模式 `cases`、`if`、`let` 与函数应用；
  - 集合/映射/序列运算与推导式（序列推导式绑定支持 `in seq` 或整数集合上按升序的 `in set`）、集合上 `forall`/`exists`/`exists1`、`dinter`、`merge`、序列修改 `++`；
  - 递归仅支持自递归：`measure` 为一个 `nat` 参数，且每个递归调用的其余实参与形参逐字相同。
- **回退与改名**：遇到不支持构造、函数/值名撞 Quint 内建名或关键字、`quote type` 在 `union type` 多成员间重叠，或生成结果未过 Quint 类型检查（附原文）时，该函数及依赖它的函数均不生成，报 `gen.function`（info，写明原因；需在行为侧使用时改用 `FnGraph_<fn>`）。形参与局部名撞 Quint 关键字时自动改名，无需改 VDM。
- **语义等价**：生成函数在 VDMJ 求值不出错的输入上与 VDMJ 得同一值（或在 Quint 运行时报错），绝不给不同值；VDMJ 求值出错的输入（非穷尽 `cases` 落空、映射合并键冲突、结果违 `nat` 或 `inv`）由 `PO` 覆盖。

### VDM-4.4 面向 Quint 的命名与类型限制

- **形参**：`exported operation` 形参须为标识符（禁 `-` 或模式），形参名即 `Call` payload 字段名。
- **命名**：导出类型名大写开头且不叫 `Call`；导出类型名、操作名、形参名、记录字段名禁为 Quint 保留字或内建名（如 `all`、`any`、`if`、`run`、`val`、`def`、`type`、`import`、`action`、`nondet`、`temporal`、`Set`、`List`、`Map`）或 `result`（`gen.names`）。
- **可 lower 类型**：`contract module` `Call` payload 或 `state` 直接到达的类型（含直接暴露的 `theory` 类型）须可 lower 进 Quint；`real`、`rat`、单独 `char`、函数类型、无不透明构造函数的裸递归类型不可 lower（在引用契约模块报 `gen.unmappable`）。带 `inv` 类型 lower 为基础类型，replay 时由 VDMJ 在原样 VDM 中检查 `inv`。

## VDM-5 VDM-SL 核心写法与 `law_*` 代数定律

- **模块头**：`exports` 列对外符号；不带 `struct` 时外部不可构造、读字段或分支匹配：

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

- **类型与值**：`token` 无结构；`inv` 加类型不变式；`::` 定义 `record`（字段间不加分号）；`|` 组成 `union type`；`<Rejected>` 是 VDM-SL `quote literal`（单值 `quote type`）。命名常量写进 `values`，注明单位与来源，不为它建计时或计数状态。
- **`module state`**：带 `inv` 与 `init` 的 `record`；`init` 写成 `s == s = mk_<State>(...)` 供工具求初态并生成 `initial`。只放本模块守住、存在 `behavioral observer` 的源头事实，独立的身份关系用映射与集合，可算值写纯函数：

```vdm
state Reservations of
  released : set of checkout_ledger`ItemId
  held     : map HoldId to checkout_ledger`ItemId
inv mk_Reservations(rs, hs) ==
  rng hs inter rs = {}
init s == s = mk_Reservations({}, {|->})
end
```

- **互斥与联动事实写成 `union type`**：判据为 `inv` 是否排除同一对象上的字段组合。下例三张映射加 `inv` 允许写出 7 种组合，合法的只有 3 种；改写后非法组合写不出来，对应 `inv` 一并删去：

```vdm
-- rejected by spec.illegal-states
state Slots of
  queued : map SlotId to Job
  running : map SlotId to Job
  finished : map SlotId to Outcome
inv mk_Slots(q, r, f) ==
  dom q inter dom r = {} and dom q inter dom f = {} and dom r inter dom f = {}
-- accepted
  Queued :: job : Job;
  Running :: job : Job;
  Finished :: outcome : Outcome;
  Slot = Queued | Running | Finished
state Slots of
  slots : map SlotId to Slot
```

- **隐式操作与 `frame condition`**：只写 `ext`、`pre` 与 `post`。`ext rd` 列只读 `state field`，`ext wr` 列可写 `state field`（未列进 `ext wr` 的字段由 `frame condition` 约束不变），`x~` 为调用前值：

```vdm
  -- REQ-6: once an ItemId is in released, subsequent reserve calls return <Rejected>.
  reserve(it : checkout_ledger`ItemId, h : HoldId) r : HoldId | Rejected
  ext rd released
      wr held
  pre h not in set dom held
  post (it in set released => r = <Rejected>) and
       ((r = h and it not in set released and held = held~ munion {h |-> it}) or
        (r = <Rejected> and held = held~));
```

- **函数与 `law_*` 代数定律**：不读写 `state` 的定义写成函数。显式体表示 `determined`（两独立实现须同值且结果即承诺，递归配 `measure`）；允许多解或不想绑定算法时只写签名与 `post`；不在规格里实现与 hazard 无关的标准排序、比较或遍历算法：写出它须满足的性质，或保持不展开。
- `theory module` 中交由 QuickCheck 搜寻反例的代数定律写成**导出布尔函数**：

```vdm
law_retractCancelsPlus(log : map nat to ObsEntry, s : StreamKey, p1 : nat, p2 : nat) ==
  ... -- boolean algebraic law
pre p1 < p2 and ...
post RESULT;
```

  该写法同时消除 VDMJ 未使用警告并豁免 `hint.export`、`post_law_*(args, RESULT)` 接受 `bool` 避免假 `hint.sampled`、生成 `FUNC_POST_CONDITION` `PO` 供 QuickCheck 自动检验（反例报 `po.failed`）。
- **隐式函数禁止直接应用**：隐式函数无体，VDMJ 不可调用（4051）。任何位置（`pre`/`post`/`inv`、`state init`、`values`、显式体、操作体含 `cases` 的 `others` 分支、隐式操作 `errs` 子句、`law_*`）均禁直接应用隐式函数（`pre_<fn>`、`post_<fn>` 除外）；改写 `post_<fn>(args, result)`（跨模块先导出 `fn` 再导入 `post_<fn>`）。隐式函数上的定律写成蕴含式：

```vdm
law_combineBounded : nat * nat * nat +> bool
law_combineBounded(a, b, r) ==
  post_combine(a, b, r) => r >= a and r >= b
post RESULT;
```

  关联两次应用的等式定律（交换律、结合律）对隐式函数既非定理也不可执行：是需求则写进 `post` 收窄允许结果，要求唯一结果则写显式体。
- **显式操作**：只用于效果未受约束的操作，体写 `is not yet specified`；不写按次序调用别的操作的场景（先后归 `behavior module`）。
- **技术期望注释与 `REQ-*`**：显式函数上方可写简短英文技术期望规格（供 `VDM-6` `ssot eval` 作独立 `test oracle`；`precisification` 变体中注明该 `precisification` 的语义回答），提及的参数、字段或状态区分须真实存在。

## VDM-6 违反实例与显式函数边界核对

- **违反实例范围**：仅针对 `pre`、`post`、`inv` 与 `law_*`。写作与评审都对每一条用 `ssot eval` 求一个违反实例，确认规格拒绝它；同一输入或调用允许多个结果时（参见 `spec.loose` `non-uniqueness witness pair`），确认规格确实不应规定选哪个。有变体时，违反实例与边界值都在出现差别的每个变体下各求一次。
- **显式函数边界值核对**：显式函数体只允许唯一值，不对体求违反实例（其 `pre` 仍求违反实例）。用 `ssot eval <design> <module> '<fn>(<args>)'` 核对边界输入算出的值；期望值取自 `REQ-*` 与显式函数上方技术 `test oracle` 注释，绝不从函数体反推。
- **`ssot eval` 用法**：优先用边界值；`pre_op(args, s_before)`、`post_op(args, result, s_before, s_after)`、`pre_<fn>(...)`、`post_<fn>(..., result)` 均可求（多 `precisification` 传 `--prec <name>`）：

```sh
# state inv: ItemId referencing a nonexistent OrderId is rejected (VDMJ 4079)
ssot eval <design> checkout_ledger \
  'mk_Records({}, {mk_token("i1") |-> mk_token("o1")}, {|->}, {|->})'
# pre_writeOutcome: writing a second outcome for the same ItemId evaluates to false
ssot eval <design> checkout_ledger \
  'pre_writeOutcome(mk_token("i1"), <Fulfilled>, mk_Records({mk_token("o1")}, {mk_token("i1") |-> mk_token("o1")}, {mk_token("i1") |-> <Fulfilled>}, {|->}))'
```

- **不透明身份绑定**：其他模块导入的不透明身份不能在求值模块里直接写 `mk_token(...)`，用 `--bind name=<module>:<expr>:<typeModule>:<typeName>` 在定义模块构造，四段都要写，表达式里直接用 `name`；绝不为写实例而加 `struct` 导出或搬家。

```sh
# pre_commitHold: committing a HoldId that is not held evaluates to false
ssot eval <design> checkout_inventory \
  'pre_commitHold(i1, h9, mk_Reservations({}, {h1 |-> i1}))' \
  --bind 'h1=checkout_inventory:mk_token("h1"):checkout_inventory:HoldId' \
  --bind 'h9=checkout_inventory:mk_token("h9"):checkout_inventory:HoldId' \
  --bind 'i1=checkout_ledger:mk_token("i1"):checkout_ledger:ItemId'
```

- **退出码与裁决**：求得 `false` 须判断是否确为反例；规格接受本该拒绝的实例即约束未守住。按求值目标区分退出码：
  - 求 `pre_*`/`post_*`/`law_*` 与显式函数值：仅退出码 `0`（`kind: "value"`）可作规格裁决；
  - 测 `mk_<Record>` 等构造器不变式拒绝：VDMJ 以退出码 `1`（`kind: "error"`，如 VDMJ `4079` `Type invariant violated...`）拒绝非法构造，须核实报错编号/消息确源于该 `inv` 违例方可作拒绝裁决，不可把 `compile-error`/`runtime-error` 或无关运行时错当作规格拒绝；
  - 退出码 `2` 为 `usage-error`/`refused`/`unknown-module`/`invalid-expression`。

## VDM-7 诊断判断

诊断触发条件以报错原文为准，下面只写原文没讲清的判断方法。

> [!NOTE]
> 模型检查先于取值推演：模块有 `compile.vdm`、`spec.implicit`、`spec.arity`、`spec.illegal-states`、`contract.body` 或 `vdm.import-cycle` error 时，它与 `import` 它的模块不运行 `PO`、抽样与 looseness，逐个报 `po.blocked`（warning）；先修根因再读推演结论。

- `spec.illegal-states`：互斥的普通集合改为 `map Id to <union type>`。
- `po.failed`：操作的 `PO` 只让 `ext wr` 字段变化，其余字段前后相同，反例须按此读。
- `spec.split-record`（`warning`）：多张映射的键恒相同，合为一个 `map Id to <record>`；只改其中一个字段的操作在 `post` 写 `t = t~ ++ {i |-> mu(t~(i), f |-> v)}`，其余字段随之不变。
- `hint.unstated-relation`：同一身份的字段之间 `inv` 未写任何关系，核对是漏写还是确实独立。`hint.unjudged-inv`：`inv` 有读不懂的条件，可能还排除了其他组合，由评审手工判断是否该写成 `union type`；它与 `spec.illegal-states` 同时出现时，报出的允许组合数可能偏多。
- `spec.loose-incomplete`：未定搜索达到枚举上限且上限内未找到同输入的两个结果；需求或 hazard 追问确定性时，用 `ssot eval` 构造同一输入与调用前状态的两个结果核对，找到即按 `spec.loose` 判断，找不到写明试过的实例。
- `hint.export`：导出定义无消费者（其他模块、行为层或系统外调用方）；说得出系统外调用方才能保留，下游编译失败不算理由；自动豁免 `theory module` 中导出且带 `post` 的 `law_*` 布尔定律函数，以及当 `opaque type` 在 Quint 中被使用时其对应的活跃不透明构造函数。
- `hint.single-business`：核对该定义是否属单业务泄漏；是则移回那个 `#business` 模块。
- `hint.struct-unread`：结合 VDM 与 Quint 两侧判定。VDM 导入方对导入 `struct` 类型的 `.field` 读取、`mk_M\`R(...)` 构造与记录模式匹配、`is_` 判定及对 `struct` `union type`/`quote type`/集合的结构操作均算 `eliminator`/`projection` 消费；只 `import`、仅类型标注或只写部分字段的开放记录不算。
  - Quint 侧读字段、按 `variant` 匹配、构造 `variant`、经导出别名读取，或在与导出类型同形的匿名记录/`tagged union`/本地类型上读取均算消费。
  - 推断为匿名记录/`tagged union` 的读取出现于 lambda 参数、`fold` 累计值、函数结果或记录更新时，字段与 `variant` 都相同的每个导出类型均算被读取。
- `hint.string`：身份、封闭取值与结构化数据不用字符串，改用 `token` 或具体结构。`hint.sampled`：核对该条件是否退化或不可满足。`hint.state-unused`：核对是否冗余状态。`hint.no-ext`：核对是否漏写读写边界。
