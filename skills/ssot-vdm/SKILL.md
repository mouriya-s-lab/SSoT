---
name: ssot-vdm
description: "SSoT VDM-SL 载体手册：theory/contract module、pre/post/inv、frame condition、single-owner、theory-layer purity gate、on-demand lowering、ssot eval 与诊断清单。写评 VDM 与行为时与 ssot 同读。"
hide: true
---

# SSoT VDM-SL 载体手册：`theory module` 与 `contract module`

写或评 VDM（`ssot-write-theory`、`ssot-verify-theory`、`ssot-write-contract`、`ssot-verify-contract`）及接入这些契约的 `behavior module` 时，先读 `ssot` 再完整读本手册。VDM 语法查 [`references/vdm/README.md`](references/vdm/README.md)，示例取自 [`../ssot/references/example/design/`](../ssot/references/example/design/) 的 `checkout_ledger` 与 `checkout_inventory`。

## VDM-0 红线与高频陷阱

> [!WARNING]
> 1. **`theory-layer purity gate`**：`theory/*.vdmsl` 严禁声明 `state` 或 `operations`（`theory.module`），严禁 `import` `contract module`（`contract.layering`），严禁充当 `single-owner` 身份或状态枚举杂物间。
> 2. **严禁建模状态机进度**：不放阶段枚举、进度字段、计数器或纯进度布尔位进 `module state`；`state` 只放 `exported operation` 承诺必须读取的源头事实，跨模块先后归 `behavior module`。
> 3. **严禁 `fudge factor`**：涉及跨模块值结构合法性时，严禁引入 `caller-asserted boolean predicate`（如 `isValid: bool`）或无结构 `token` 哈希冒充校验；应将无状态值代数与纯函数写进 `theory/`，由 `contract module` `import` 调用。
> 4. **禁过程体与直接调用隐式函数**：显式函数/操作体严禁 `dcl`、`:=` 或循环（`contract.body`）；任何位置严禁直接应用隐式函数（`spec.implicit`），应改用 `post_<fn>(args, result)`。
> 5. **遵守 `arity` limit**：函数或操作平铺参数总数 `≤ 4`（超限报 `spec.arity`）；成组参数须收拢为结构化 `record` 类型。
> 6. **严禁用并列字段冒充 `union type`**：同一对象互斥或联动的事实不得拆成多张映射、集合或多个可选字段再靠 `inv` 排除非法组合；写成一个 `union type`，每种合法组合一个 `variant`（`spec.illegal-states`，写法见 `VDM-5`）。

> [!CAUTION]
> 1. **分号陷阱**：分号只分隔同块内定义或语句，绝不写在 `end M` 后、`let` 绑定间/`in` 前、`cases` 分支间/`end` 前、`::` 字段间、`inv` 前、`ext`/`pre`/`post` 间、`if..then..else` 分支末或连写双分号。
> 2. **`ext wr` 分支漏写陷阱（工具查不出）**：`ext wr` 中的每个 `state field`，在 `post` 的每一个 `or` 分支里都必须显式写出变化（未变写 `x = x~`），否则该分支允许它变成任意值。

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

- **`theory module` 职责**：定义跨模块共用的无状态值类型、`inv`、纯折叠/推导函数与可证伪代数定律（`law_*`），不假装成运行期进程，也不在 C4 捏造元素。
- **`contract module` 边界与 `state`**：`exported operation` 与 `exported function` 构成模块边界；`module state` 持有所需源头事实（无状态则无 `state`）；`ext rd`/`ext wr` 声明 `frame condition`（读写权限）；`pre`/`post`/`inv` 约束调用前提、结果承诺与状态一致性。
- **`theory-layer purity gate`**：`single-owner`（`module-local type`）身份与枚举（如 `OrderId`、`ItemId`、`PosId`、`SlotId`、`ProgramId`、`CapVerdict`）留在持有它的 `contract module`。仅当同时满足以下两条时才建 `theory module`：
  1. 通过 `SSOT-1` 3 项 `formalization admission criteria`（有具体 `falsifiable hazard`、需求或热点，C4 与常规编译挡不住，建模能揭露非法值、错误模块或交错缺陷）。
  2. 属于跨多个模块共用的无状态、无操作值代数（无单一运行时持有者，如组合图 DAG 折叠、物理布局推导、可撤回增量抵消），或承载可由 QuickCheck 证伪的 `law_*` 代数定律。
- **三层无环分层**：全部 VDM 模块（`theory` ∪ `contract`）的 `import` 不得成环（`vdm.import-cycle`），严格遵守 `foundation-to-domain acyclic dependency`（`theory ← foundation/store contract ← #business contract`，`contract.layering`）。

## VDM-2 精度边界与不展开守约束 6 梯级

精度由深入判断交出的具体 `falsifiable hazard`、要兑现的需求以及热点 commit/issue 暴露的故障边界决定（`SSOT-1`）：

- **`intentional underspecification`（无关处默认留白）**：只写签名；类型多为 `token`；效果不在此 hazard 约束内的操作写成显式操作 `is not yet specified`；判定写成 `is not yet specified` 函数；不预建无关 `state`。
- **边界处最小精确**：只把挡住该错误或兑现该需求所必需的几条性质写成 `pre`/`post`/`inv`；显式函数体、展开类型、`state field` 与技术期望注释均须有附着 `REQ-*` 或通过 `formalization admission criteria` 的 `falsifiable hazard` 支撑（严禁凭模块头自写承诺或下游自造引用自证；无支撑时按 `SSOT-6` 删去或退回 `token`/`is not yet specified`）：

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

- **合法终态 vs `vagueness` vs `fudge factor`**：`token` 与 `is not yet specified` 表示 `implementation-defined` `underspecification`，是合法终态。若问题已存在而设计者未选定答案，属 `vague`，须写 `precisification family`（`READ-2`），不压成 `token` 也不猜函数体。涉及跨模块值结构合法性时，严禁引入 `fudge factor`（`caller-asserted boolean predicate`）或无结构 `token` 哈希（`RAT-4`）。
- **模块头注释与 `-- @title:`**：模块头可写 `-- @title: <short technical title>` 并简述精度边界，不写决策论证或外行导读：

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

- **`single-owner` 归持有者，共享代数进 `theory/`**：`SignalColour` 定义在信号灯模块；无单一运行时持有者的跨模块无状态值代数或 `law_*` 定义在 `design/theory/`，他处只 `import` 不复制。`single-owner` 身份与枚举留在事实源头 `contract module`，不为此新建 C4 元素也不倒进 `theory/`。
- **按需 `representation exposure`**：仅当外部消费者存在 `eliminator` / `projection`（字段读取、`variant` 匹配或 `mk_` 构造）时才导出 `struct`，否则保持 `opaque type`。
- **行为归做出行为的一方**：红灯不许通过是司机的行为，写在司机处，不写在信号灯里。
- **规则归持有者**：谁持有切换规则，规则就在谁那里是细节，在别处是概括。
- **软件外前提不写**：隐含前提属外部依赖作可导入占位，由本系统实现则在实现元素展开，非软件部分（如电力）不写进设计。
- **展开只有一处**：展开两处即产生两种解释。
- **契约只承诺结果**：只写稳定结果与规律，接口不变时可替换的实现过程与常变业务内容留代码。
- **持续关系先写持有事实处**：恒成立的关系先写在 `state inv`，或产生它的操作的 `pre`/`post`。
- **接口自我保护**：被 `#business` 或系统外调用方调用的操作，绕开预期次序的调用须靠自身 `pre`/`post` 挡住。
- **名字即词汇**：契约名字是概念唯一定义，行为经 `.gen/contract.qnt` 引用，结构槽位（`metadata group` 组名与元素 `metadata codeRef` 路径值除外）不得复用（`struct.vocab-leak`、`behavior.names`）。`contract module` 全部定义参与检查；`theory module` **仅导出定义**参与检查，私有辅助函数不引发误冲突。

## VDM-4 文件组织与 `on-demand lowering`

- **契约文件**：`design/contract/<fqn>.vdmsl`，恰含 1 个模块，模块名把 fqn 的 `.` 换成 `_`（如 `checkout.ledger` → `checkout_ledger`），与无子元素 `#contract` 严格 1:1 对应（`contract.module`）。
- **理论文件**：`design/theory/<module>.vdmsl`，恰含 1 个同名模块（`^[A-Za-z][A-Za-z0-9_]*$`，不含 `.`，不撞契约模块名、`"contract"` 或 `"Vdm"`），无 `state`/`operations`（`theory.module`），不绑 C4。
- **`precisification` 变体**：同目录 `<文件名>@<precisification>.vdmsl`（如 `theory/retractable_delta@strict.vdmsl`、`contract/checkout.ledger@strict.vdmsl`），模块名与共用文件相同（`READ-1`、`READ-2`）。理论层放 `precisification family` 成本最低：各 `precisification` 写可执行显式体，用 `ssot eval --prec` 逐个求出区分输入。
- **`imports` 与格式**：从持有者 `import` 且只列实际用到的名字，结构不为 `import` 画关系；遵守 `VDM-1` 三层无环分层；只写原生 `.vdmsl`，不嵌在 Markdown 里。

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
- **`struct` 导出**：外部存在 `eliminator` / `projection`（字段读取、`variant` 匹配或 `mk_` 构造）的类型（`record`、`union type`、`quote type`）带 `struct` 导出；只传递的身份不带。

## VDM-5 VDM-SL 核心写法与 `law_*` 代数定律

- **模块头**：`exports` 列对外符号，`struct` 启用 `representation exposure`；不带 `struct` 时外部不可构造、读字段或分支匹配：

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

- **隐式操作与 `frame condition`**：只写 `ext`、`pre` 与 `post`。`ext rd` 列只读 `state field`，`ext wr` 列可写 `state field`（未列进 `ext wr` 的字段由 `frame condition` 约束不变），`x~` 为调用前值。`ext wr` 中每个字段须在每个 `or` 分支写明变化，未变写 `x = x~`：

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

- **函数与 `law_*` 代数定律**：不读写 `state` 的定义写成函数。显式体表示 `determined`（两独立实现须同值且结果即承诺，递归配 `measure`）；允许多解或不想绑定算法时只写签名与 `post`；不在规格里实现与 hazard 无关的标准排序、比较或遍历算法：写出它须满足的性质，或保持不展开；显式体禁 `dcl`、`:=` 与循环（`contract.body`）。
- `theory module` 中交由 QuickCheck 搜寻反例的代数定律写成**导出布尔函数**：

```vdm
law_retractCancelsPlus(log : map nat to ObsEntry, s : StreamKey, p1 : nat, p2 : nat) ==
  ... -- boolean algebraic law
pre p1 < p2 and ...
post RESULT;
```

  该写法同时消除 VDMJ 未使用警告并豁免 `hint.export`、`post_law_*(args, RESULT)` 接受 `bool` 避免假 `hint.sampled`、生成 `FUNC_POST_CONDITION` `PO` 供 QuickCheck 自动检验（反例报 `po.failed`）。
- **隐式函数禁止直接应用**：隐式函数无体，VDMJ 不可调用（4051）。任何位置（`pre`/`post`/`inv`、`state init`、`values`、显式体、操作体含 `cases` 的 `others` 分支、隐式操作 `errs` 子句、`law_*`）均禁直接应用隐式函数（`spec.implicit`）；改写 `post_<fn>(args, result)`（跨模块先导出 `fn` 再导入 `post_<fn>`）。隐式函数上的定律写成蕴含式：

```vdm
law_combineBounded : nat * nat * nat +> bool
law_combineBounded(a, b, r) ==
  post_combine(a, b, r) => r >= a and r >= b
post RESULT;
```

  关联两次应用的等式定律（交换律、结合律）对隐式函数既非定理也不可执行：是需求则写进 `post` 收窄允许结果，要求唯一结果则写显式体。
- **显式操作**：只用于效果未受约束的操作，体写 `is not yet specified`；不写按次序调用别的操作的场景（先后归 `behavior module`）。
- **技术期望注释与 `REQ-*`**：显式函数上方可写简短英文技术期望规格（供 `VDM-6` `ssot eval` 作独立 `test oracle`；`precisification` 变体中注明该 `precisification` 的语义回答），提及的参数、字段或状态区分须真实存在。需求编号按 `SSOT-2` 用 `-- REQ-<n>` 紧贴附着。

## VDM-6 违反实例与显式函数边界核对

- **违反实例范围**：仅针对 `pre`、`post`、`inv` 与 `law_*`。写作与评审时直接用 `ssot eval` 在原样规格求值核对违反实例并确认规格拒绝它；同一输入或调用允许多个结果时（参见 `spec.loose` `non-uniqueness witness pair`），确认规格确实不应规定选哪个。
- **显式函数边界值核对**：显式函数体只允许唯一值，不对体求违反实例（其 `pre` 仍求违反实例）。按 `SSOT-6` `determined` 行用 `ssot eval <design> <module> '<fn>(<args>)'` 核对边界输入算出的值；期望值取自 `REQ-*` 与显式函数上方技术 `test oracle` 注释，绝不从函数体反推。
- **`ssot eval` 用法**：优先用边界值；`pre_op(args, s_before)`、`post_op(args, result, s_before, s_after)`、`pre_<fn>(...)`、`post_<fn>(..., result)` 均可求（多 `precisification` 传 `--prec <name>`）：

```sh
# state inv: ItemId referencing a nonexistent OrderId is rejected (VDMJ 4079)
ssot eval <design> checkout_ledger \
  'mk_Records({}, {mk_token("i1") |-> mk_token("o1")}, {|->}, {|->})'
# pre_writeOutcome: writing a second outcome for the same ItemId evaluates to false
ssot eval <design> checkout_ledger \
  'pre_writeOutcome(mk_token("i1"), <Fulfilled>, mk_Records({mk_token("o1")}, {mk_token("i1") |-> mk_token("o1")}, {mk_token("i1") |-> <Fulfilled>}, {|->}))'
```

- **不透明身份绑定**：用 `--bind name=<module>:<expr>:<typeModule>:<typeName>` 在定义模块构造，绝不为写实例而加 `struct` 导出或搬家。
- **退出码与裁决**：求得 `false` 须判断是否确为反例；规格接受本该拒绝的实例即约束未守住。按求值目标区分退出码：
  - 求 `pre_*`/`post_*`/`law_*` 与显式函数值：仅退出码 `0`（`kind: "value"`）可作规格裁决；
  - 测 `mk_<Record>` 等构造器不变式拒绝：VDMJ 以退出码 `1`（`kind: "error"`，如 VDMJ `4079` `Type invariant violated...`）拒绝非法构造，须核实报错编号/消息确源于该 `inv` 违例方可作拒绝裁决，不可把 `compile-error`/`runtime-error` 或无关运行时错当作规格拒绝；
  - 退出码 `2` 为 `usage-error`/`refused`/`unknown-module`/`invalid-expression`。

## VDM-7 工作台视图与两层洁净边界

`ssot serve` 人类工作台呈现以下业务规则分区视图（11 类页面桥梁表与两层分工见 `GLOS-2`、`SERVE-3`、`SERVE-5`；理论与契约的写作、`context-isolated review` 全程不运行 `ssot render`，也不查看截图）：

- **`layers`**（规则依赖全景）：自上而下呈现 `business → architecture → store → theory`（空层省略），依赖箭头严格向下流入 `theory`。
- **`theory:<M>`**（通用规则页）：展示共享业务规则摘要、自动规则核验状态、数据类型与取值规则、计算规则、`law_*` 恒等规则与引用它的模块链接。
- **`contract:<M>`**（模块业务规则页）：展示模块数据与数据一致性规则、业务操作的调用前提与结果承诺，原始 VDM-SL 收进折叠抽屉。
- **契约 `examples:<M>`**（操作示例页）：在极小状态（每种身份 2 个、集合/映射至多 2 项、调用可用第 3 新身份、结果至多改 2 处）枚举导出隐式操作与状态 `inv`（显式操作与契约内函数无示例），按结果形状分组并展示 `pre`/`post`/`inv` 最小反例。
- **理论 `examples:<M>`**（计算示例页）：对导出非 `law_*` 函数在极小合规输入（自然数 0..2、每种身份 2 个、集合/映射至多 2 项，满足类型、记录与字段 `inv`）上展示算出结果或全部允许结果，以及 `pre`/`post` 最小反例。
- **两层洁净边界（对齐 `SERVE-3`）**：
  - 形式作者在 `.vdmsl` 中**严禁撰写外行中文导读、枚举中文对照表或面向读者的业务释义**；源码仅保留 `-- @title: <short technical title>`、`-- REQ-<n>` 机器锚点以及显式函数上方的简短技术 `test oracle`。
  - 所有人类可见标题、摘要、枚举 `quotes` 业务名、常量 `value:<name>` 标签与定制 Gherkin，全部由出站隔离子代理 `ssot:presenter`（`ssot-present`）在形式切片通过评审提交后写入 `<design>/explain/` 并通过 `explain.jargon = 0` 门禁。

## VDM-8 工具硬拒绝与提示清单

### VDM-8.1 硬拒绝（`error`）

| 规则 | 拒绝什么 |
|---|---|
| `compile.vdm` | VDMJ 语法与类型错误，含外部构造或读取 `opaque type` |
| `spec.implicit` | `VDM-5` 禁止位置直接应用隐式函数（`pre_<fn>`、`post_<fn>` 除外） |
| `spec.arity` | 函数或操作违反 `arity` limit（平铺声明参数总数 > 4） |
| `spec.illegal-states` | 同一对象上 `inv` 排除的字段组合多于允许的组合，或联动字段过多无法判定；非法组合不多于合法组合时降为 `warning` |
| `requirement.anchor` | `vacuous tagging`：`REQ-*` 附在无 `inv` 的 `= token` 或无 `pre`/`post` 的 `is not yet specified` 上（`SSOT-2`） |
| `precisification.name` | `@<precisification>` 变体文件名或名称不合 `READ-1` |
| `contract.body` | 显式体出现局部可变变量（`dcl`）、赋值（`:=`）或循环 |
| `theory.module` | 理论文件名不合标识符正则、与契约模块名/`"contract"`/`"Vdm"` 重名、未含恰一个同名模块，或声明 `state`/`operations` |
| `contract.module` | `#contract` 标在有子元素上，或与 `contract/<fqn>.vdmsl` 文件/模块名不 1:1 对应 |
| `vdm.import-cycle` | VDM 模块（`theory` ∪ `contract`）之间 `import` 成环 |
| `contract.layering` | `theory module` `import` `contract module`，或 foundation/store `contract module` `import` `#business` `contract module` |
| `po.failed` | QuickCheck 找到反例的 `PO`（含 `theory` `inv`、纯函数与 `law_*`，带反例）；操作的 `PO` 只让 `ext wr` 字段变化，其余字段前后相同 |
| `gen.unmappable` | 可达 VDM 类型（含直接暴露的不可 lower 理论类型）、导出操作签名或 `init` 无法 lower 到 Quint |
| `gen.names` | 生成 Quint 标识符冲突（如类型名 `Call`、状态与类型重名、形参 `result`、Quint 保留字/重名错） |
| `gen.stale` | `.gen/contract*.qnt` 缺失或落后于源文件（重跑 `ssot gen`） |
| `replay.pre` / `replay.post` / `replay.inv` / `replay.eval` | 行为 trace 调用在原样 VDM（`theory` + `contract`）下 `pre`/`post` 为假、破坏 `inv` 或求值出错 |
| `replay.fn-graph` | `FnGraph_<fn>` 在某项上不符（`pre` 假处给值、隐式 `post` 假、显式值不符）或 trace 中途改变 |
| `replay.frame` | 违反 `frame condition`：调用改动了 `ext rd` 字段或未声明 `ext wr` 的 `state field` |

> [!NOTE]
> 模型检查先于取值推演：模块有 `compile.vdm`、`spec.implicit`、`spec.arity`、`spec.illegal-states`、`contract.body` 或 `vdm.import-cycle` error 时，它与 `import` 它的模块不运行 `PO`、抽样与 looseness，逐个报 `po.blocked`（warning）；先修根因再读推演结论。

### VDM-8.2 提示（`warning` 与 `info`，交评审逐条判断）

- `spec.illegal-states`（`warning`）：少数字段组合被 `inv` 排除，改为 `union type`；互斥的普通集合改为 `map Id to <union type>`。
- `spec.split-record`（`warning`）：多张映射的键恒相同，合为一个 `map Id to <record>`；只改其中一个字段的操作在 `post` 写 `t = t~ ++ {i |-> mu(t~(i), f |-> v)}`，其余字段随之不变。
- `hint.unstated-relation`：同一身份的字段之间 `inv` 未写任何关系，核对是漏写还是确实独立。`hint.unjudged-inv`：`inv` 有读不懂的条件，可能还排除了其他组合，由评审手工判断是否该写成 `union type`；它与 `spec.illegal-states` 同时出现时，报出的允许组合数可能偏多。
- `po.inconclusive`（`epistemic unknown`，按 `SSOT-6` 读其推演状态）、`spec.loose`（报在导出隐式函数与隐式操作上，`semantic underspecification`）、`gen.function`（显式函数未 lower，见 `VDM-4.3`）。
- `spec.loose-incomplete`：未定搜索达到枚举上限且上限内未找到同输入的两个结果；需求或 hazard 追问确定性时，用 `ssot eval` 构造同输入的两个结果核对，找到即按 `spec.loose` 判断。
- `hint.export`：导出定义无消费者；自动豁免 `theory module` 中导出且带 `post` 的 `law_*` 布尔定律函数，以及当 `opaque type` 在 Quint 中被使用时其对应的活跃不透明构造函数。
- `hint.single-business`：同时检查非业务 `contract module` 与 `theory module`——若某定义只被单个 `#business` 模块引用，提示检查单业务泄漏。
- `hint.struct-unread`：结合 VDM 与 Quint 两侧判定。VDM 导入方对导入 `struct` 类型的 `.field` 读取、`mk_M\`R(...)` 构造与记录模式匹配、`is_` 判定及对 `struct` `union type`/`quote type`/集合的结构操作均算 `eliminator`/`projection` 消费；只 `import`、仅类型标注或只写部分字段的开放记录不算。
  - Quint 侧读字段、按 `variant` 匹配、构造 `variant`、经导出别名读取，或在与导出类型同形的匿名记录/`tagged union`/本地类型上读取均算消费。
  - 推断为匿名记录/`tagged union` 的读取出现于 lambda 参数、`fold` 累计值、函数结果或记录更新时，字段与 `variant` 都相同的每个导出类型均算被读取。
- `hint.string`（导出类型含 `seq of char`/`seq1 of char`）、`hint.sampled`（`inv`/`pre`/`post` 抽样全真或全假）、`hint.state-unused`（`state field` 从未被读写）、`hint.no-ext`（隐式操作未声明 `ext`）。

### VDM-8.3 写作自查检查单

- [ ] 无过程体（`dcl`/`:=`/循环）、无状态机进度字段、无 `fudge factor`（`caller-asserted boolean predicate`），无直接应用隐式函数，满足 `arity` limit（`≤ 4`）
- [ ] 同一对象互斥或联动的事实已写成 `union type`，`inv` 不再承担排除字段组合的职责
- [ ] 每个 `or` 分支均显式约束全部 `ext wr` 字段（未变写 `x = x~`），分号符合 `VDM-0` 禁忌
- [ ] 每条 `pre`/`post`/`inv`/`law_*` 已用 `ssot eval` 核对违反实例，每个显式函数已对照 `test oracle` 用 `ssot eval` 核对边界值，无缺乏 `REQ-*` 或 `falsifiable hazard` 支撑的过度建模
- [ ] 遵守 `foundation-to-domain acyclic dependency`、`VDM-4` `on-demand lowering` 限制，且源码未夹杂外行中文导读

> [!NOTE]
> 理论与契约的完整评审检查单分载于 `ssot-verify-theory` 与 `ssot-verify-contract`；自查对照对应评审清单与 `SSOT-6` 执行。
