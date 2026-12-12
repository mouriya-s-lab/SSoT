---
name: ssot-vdm
description: "SSoT VDM-SL 载体（理论与盒子）：纯理论模块（design/theory/<模块>.vdmsl，Span(Set)）承载跨盒子共用的无状态值代数、类型不变式、纯函数与 law_* 代数定律，不绑 C4、零 state/operations；契约盒子模块（design/contract/<fqn>.vdmsl，Span(Graph)）与带 #contract 的底层元素 1:1 对应——导出是端口，state 是反馈线，pre/post/inv 是端口承诺。显式体是已定、隐式 post 与 token 是实现者的自由、设计者未选定的答案写成解释变体。含按需降级到 Quint（模型表类型与可翻译显式函数）、law_* QuickCheck 惯用法、三层分层与防垃圾场准入护栏、工具会拒绝什么、评审怎么判。写或评 VDM（ssot-write-theory、ssot-verify-theory、ssot-write-contract、ssot-verify-contract，以及接这些盒子的行为）时与操作 skill 一起完整读。先读 ssot。"
hide: true
---

# ssot-vdm：理论与盒子

例子取自 checkout 示例设计（[`../ssot/references/example/design/`](../ssot/references/example/design/)）的 `checkout_ledger`、`checkout_inventory`。VDM 语法查 [`references/vdm/`](references/vdm/README.md)。

## 一、两种模块：纯理论（`Span(Set)`）与契约盒子（`Span(Graph)`）

VDM-SL 在 SSoT 中承担两种清晰分离的模块角色：

| 构造 | 纯理论模块 `design/theory/<module>.vdmsl`（`Span(Set)`） | 契约盒子模块 `design/contract/<fqn>.vdmsl`（`Span(Graph)`） |
|---|---|---|
| C4 绑定与文件名 | **不绑定任何 C4 元素**；文件名 `<module>.vdmsl`，恰含 1 个同名模块（满足 `^[A-Za-z][A-Za-z0-9_]*$`，不含 `.`，不与契约模块名、`"contract"`、`"Vdm"` 重名） | 与没有子元素的 `#contract` 元素严格 1:1 对应；文件名 `<fqn>.vdmsl`，恰含 1 个模块，模块名把 fqn 里的 `.` 换成 `_` |
| `imports` | **只能 import 其他理论模块**（无环） | 可 import 理论模块与其他契约盒子（无环；架构/存储盒子不得 import `#business` 盒子） |
| `types`（+ `inv`） | 允许全部 VDM-SL 类型：有限映射/集合/序列/记录/并/quote/`token`，以及 **VDM 独有的递归类型、函数类型、多态 `@T`** | 允许；凡从面向 Quint 的 `state`、导出类型或导出 `operations` 可达的类型须能映射到 Quint（或使用不透明构造函数编码） |
| `values` | 允许（常量、上界、代数单位元） | 允许 |
| `functions` | 显式（已定的折叠/推导，递归配 `measure`）与隐式（只写 `pre`/`post`，实现者的自由）、多态 `[@T]`，以及代数定律 `law_* : … +> bool`（`post RESULT`）；禁过程体（`contract.body`） | 允许（除非确定结果本身即承诺，否则优先隐式 `post`） |
| `state` | **禁止**（`theory.module` error） | 允许（盒子自身的反馈线，带 `inv` 与 `init`） |
| `operations`（`==>`） | **禁止**（`theory.module` error） | 允许（盒子的端口） |

- **纯理论模块（`design/theory/<module>.vdmsl`）：** 位于引入反馈之前的基础范畴 `Span(Set)`，为线上的值定义共享类型、不变式、纯折叠/推导函数与可证伪的代数定律（`law_*`），不假装成运行期进程，也不在 C4 里捏造元件。
- **契约盒子模块（`design/contract/<fqn>.vdmsl`）：** 一个带 `#contract` 的底层元素恰有一个盒子模块：
  - 导出的操作与函数是它的**端口**，参数与结果的类型是端口上的**线**；
  - 模块的 `state` 是这个盒子自己的**反馈线**：端口的调用沿着它把上一次留下的事实交给下一次；没有状态的盒子没有 `state`；
  - 每个操作的 `ext rd`/`ext wr` 说明这个端口读、写反馈线的哪一段；
  - `pre`、`post`、`inv` 是端口上的承诺：什么时候能调、调完成立什么、任何时刻都成立什么。
- **防垃圾场准入护栏：** 单持有者的身份与状态枚举（如 `OrderId`、`ItemId`、`PosId`、`SlotId`、`ProgramId`、`CapVerdict`）**留在持有它的契约盒子**（第八节），绝不堆进 `theory/`。只有同时满足以下两条时，才建理论模块：
  1. 通过 `ssot` 第三节的**深入三问**（有具体可证伪的担心/需求/热点，C4 与普通编译检查挡不住，建模能揭露具体的非法值、错误盒子或错误接线）；
  2. 属于**跨多个盒子共用的无状态、无操作值代数**（没有单一运行时状态持有者，如组合图 DAG + 折叠 + 物理布局推导、可撤回增量抵消），或承载**可由 QuickCheck 证伪的代数定律（`law_*`）**。
- **不直接建模状态机。** 不把盒子写成“阶段 + 迁移表”，不为一个实体记“它走到了哪一步”：阶段枚举、阶段字段、计数器，以及一组只用来区分进度的布尔位，都不放进反馈线。反馈线上只放端口承诺要读到的源头事实——`checkout_inventory` 记下 `released`，是因为“释放之后拒绝 reserve”要读它，不是为了记订单生命周期走到了哪里。跨盒子的先后交给接线（`ssot-quint`）。
- **交互页面与评审图渲染（`ssot serve` / `ssot render`）：**
  - **契约分层图（`layers`）：** 存在任意契约盒子或理论模块时生成，自上而下四层——业务（`business`）→ 架构（`architecture`）→ 数据存储（`store`）→ **领域理论（`theory`）**（无模块的层级省略），依赖箭头严格向下流入理论层。
  - **理论模块：** 在交互页面与评审中渲染为**理论代数**（`theory:<模块>`，展示模块摘要、QuickCheck 证明义务态势、代数类型与 `inv`、纯折叠/推导函数、`law_*` 代数定律与 PO 徽章、以及导入它的契约盒子链接）与**函数举例**（`examples:<模块>`，从理论代数下钻进入）；评审时 `ssot render` 另导出 `types:<模块>` 与 `promises:<模块>`（理论模块无 `state` 与 `operations`，不生成 `box`、`access`）。
  - **契约盒子模块：** 在交互页面的「契约」分区渲染为**契约规则总览**（`contract:<模块>`，展示管辖状态与铁律、对外操作的中文前提与承诺，原始 VDM-SL 公式收进底部折叠区，并可直接点击进入所属 C4 视图、依赖契约/理论或场景举例）和**场景举例**（`examples:<模块>`，用具体最小例子讲允许的结果、拒绝的调用与排除的错误做法，数学与集合符号由渲染器确定性翻译为中文）；评审时 `ssot render` 仍同时导出 `box:<模块>`、`promises:<模块>`、`types:<模块>`、`access:<模块>` 的 PNG。
- **轻量中文标注：** 为让交互页面以自然中文呈现，在模块头（`-- <组件名>：<职责>`）、类型与引号值（`-- 结算结局：Fulfilled=已成交，Cancelled=已取消`）、`state` 字段行尾（`-- <字段业务名>`）及导出操作上方（`-- <操作名>：<业务说明>`）写上简短中文注释；未写时渲染器自动退回标识符加中文语法翻译。
- 契约盒子的例子板（`examples:<模块>`）在很小的状态里枚举每个导出的隐式操作：每种身份 2 个、集合与映射至多 2 项，调用可以用第 3 个新身份，结果最多改动 2 处。每个端口一张卡片：
  - **契约允许的结果：** 按结果的形状把调用分成几类，每类取最小的一次调用，列出中文条件、具体调用、状态变化高亮与允许结果；一类有几个允许的结果时全部列出并说明契约不规定选哪个。
  - **什么时候不允许调用：** `pre` 的每一条翻译成中文规则，配它拒绝的最小调用反例。
  - **绝不允许的错误做法：** `post` 的每一条翻译成中文规则，配它排除的最近错误做法反例。
  - 有 `state` 时底部卡片给出状态铁律的中文表述与违反它的最小非法状态；原始表达式收在每块底部的折叠区。

  显式操作与契约里的函数没有例子；类型枚举不了时卡片写出原因。
- 理论模块的例子板（页面标题「函数举例」）对每个导出的非 `law_*` 函数一张卡片，用同样的小输入（每种身份 2 个、集合与映射至多 2 项、自然数取 0 到 2），输入与结果只取满足类型、记录、字段 `inv` 的值：显式函数给出算出的结果；隐式函数列出全部「规格允许的结果」，有几个时注明规格不规定选哪个；输入按结果的形状分组，每组只显示最小的输入；枚举达到上限时卡片注明「例子不完整」；求值出错的输入在卡片上计数并给一个例子；`pre` 的每一条配它拒绝的最小输入，隐式函数 `post` 的每一条配它排除的最近错误结果。没有导出函数的理论模块，页面给出说明文字。

## 二、从留白到精确

精度由深入判断交出的具体担心、要兑现的需求以及热点 commit/issue 暴露的故障边界决定（`ssot` 第三节）：

- **与该担心/需求无关的部分（默认留白）：** 只写端口签名；类型多为 `token`；效果不在此担心约束内的端口写成显式操作 `is not yet specified`；判定写成体为 `is not yet specified` 的函数；不预建无关的 `state`。
- **该担心/需求或热点 commit/issue 要求守住的部分：** 只把挡住该错误或兑现该需求所必需的那几条性质写成 `pre`/`post`/`inv`。checkout 的 `checkout_ledger` 停在“事实只写一次、按序写下”：商品明细与金额保持不透明，结算结局只区分正常成交还是取消：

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

`token` 与 `is not yet specified` 是合法的终态，一直保留到有约束要求观察它的结构或规定它的结果；它们表示实现者的自由（`ssot` 第一节）。问题已经存在、设计者却还没在几种答案之间选定时，它们不是合法的写法：那是模糊，把每种答案写成一种解释（第四节「解释变体」），不写成 `token`，也不猜一个函数体。但**留白不是凑数（Anti-Fudge-Factor）**：当担心恰恰关乎跨盒子共享的值结构合法性（例如组合图是否无环、列布局是否对齐且无指针列）时，不能让调用方传入一组自报的布尔检查清单（如五个 `bool` 字段）或无结构 `LayoutHash = token` 来冒充校验——那等于让环境替规格宣布合法，使规格无法证伪非法值；此时应把该值代数与纯判定/推导函数写进 `design/theory/`，由契约盒子直接 import 并在 `pre`/`post`/`inv` 中调用。

模块开头的注释写这个模块定义什么、精度停在哪里（契约盒子可写明端口之间的先后归 `design/behavior`；理论模块只写所定义的纯值代数与精度边界，不写决策论证或为何不放进单个盒子）：

```vdm
-- 账本事实源头这个盒子：订单、订单项、订单项的结算结局与整单取消锚点。
-- 只写每个端口在数据上的前后条件；端口之间的先后由 design/behavior 持有。
-- 精度停在“事实只写一次、按序写下”：商品明细、金额与支付凭据保持不透明。
module checkout_ledger
```

## 三、定义多少

描述“值”的地方和描述“动作”的地方往往不在一处；同一样东西在持有它的盒子里是细节，在别处只是一个占位，需要时才展开。以信号灯为例：

```vdm
SignalColour = <Red> | <Amber> | <FlashingAmber> | <Green>
```

- **定义在持有者；无单一持有者的纯值代数放进理论层。** 信号灯有这几种颜色，`SignalColour` 定义在信号灯的模块里；但当一组无状态、无操作的代数结构与纯函数（如组合图、折叠判定、物理布局推导）横跨多个盒子且没有单一运行时持有者时，定义在 `design/theory/<module>.vdmsl`，由各盒子 import。单持有者身份与状态枚举仍归持有它的盒子，不进 `theory/`。
- **观察者需要才展开。** 有观察者要按颜色分支，才写出 `=` 右边；没有，它只是一个 `token`。
- **行为归做出行为的一方。** 红灯不许通过是司机的行为，写在司机那里，不写在信号灯里。
- **规则归持有者。** 谁持有切换规则，规则就在谁那里是细节，在别处是概括。
- **隐含前提是软件的一部分，就有它的位置。** 是外部依赖，就是一个可导入的占位；由本系统实现，就在实现它的元素里展开。不是软件的一部分（服务器需要电力），不写进设计。
- **展开只有一处。** 展开了两处，它就有两种解释。

## 四、文件、模块与按需降级到 Quint

- **契约盒子文件：** `design/contract/<fqn>.vdmsl`，恰有一个模块，模块名是 fqn 把 `.` 换成 `_`：`checkout.ledger` → `checkout_ledger`。`#contract` 只在没有子元素的元素上，与契约文件严格 1:1 对应（`contract.module`）。
- **纯理论文件：** `design/theory/<module>.vdmsl`，恰有一个模块，模块名等于 `<module>`（满足 `^[A-Za-z][A-Za-z0-9_]*$`，不含 `.`，不与任何契约模块名、`"contract"` 或 `"Vdm"` 重名），不含 `state` 与 `operations`（`theory.module`），不绑定 C4 元素。
- **解释变体：** 一个模块有几种候选解释时，每种写成同目录下的 `<文件名>@<解释名>.vdmsl`（例如 `theory/retractable_delta@strict.vdmsl`、`contract/checkout.ledger@strict.vdmsl`），模块名与共用文件相同；解释名在整份设计里共享，同名变体组成一套（`ssot` 第六节）。每个变体只写一种解释，不在模块里按解释分支，且自身自洽：一条 `law_*` 只写进承诺它的那几个解释的变体（`ssot` 第八节「跨解释的标注」）。理论层是放解释族成本最低的地方：各种解释写成可执行的显式体，例子板逐个解释算出结果，同一输入在不同解释下的不同结果就是可以直接拿给人看的区分输入；另一个解释是否满足某条定律，用 `ssot eval --reading` 求值来看。
- **`imports` 与三层无环分层：** 用到哪个模块的定义，就从持有它的模块 import，只列实际用到的名字。结构不为 import 画任何关系。
  - 全部 VDM 模块（`theory` ∪ `contract`）之间的 import 不得成环（`contract.imports`）；
  - 依赖方向严格遵守三层有向无环图 **`理论（Theory）← 架构/存储盒子 ← 业务盒子（#business）`**：理论模块只能 import 其他理论模块，不得 import 任何契约盒子；架构或存储盒子不得 import 业务盒子（`contract.layering`）。
- **单持有者定义留在持有者：** 共用的身份定义在维护它的盒子：checkout 的订单与订单项身份由事实源头 `checkout_ledger` 持有，`checkout_inventory` import 它。不为了放共用定义新建 C4 元素，也不把单持有者身份倾倒进 `theory/`。
- **词汇与命名冲突：** 契约盒子的全部定义参与 `vocab.slots` 与 `behavior.names` 检查；理论模块**仅导出定义**参与这两项检查，内部私有递归辅助函数（如 `visit`、`step`、`buildCols`）不会与 LikeC4 槽位或 Quint 行为名产生误冲突。
- 文件是原生 `.vdmsl`，不嵌在 Markdown 里。

### 按需降级到 `.gen/contract.qnt`

`.gen/contract.qnt` 只对契约盒子生成 `state`、`initial` 与 `Call`；对理论模块采用**按需降级**：

- **可达的理论类型才降级：** 只有被某个契约盒子的导出类型、`state` 字段、导出 `operations`（`Call` 载荷/结果）或某个导出函数的签名**传递到达**的理论类型，才会按需生成进 `.gen/contract.qnt` 的 `module <theory> { ... }`（理论模块没有 `state`/`operations`，绝不生成 `initial` 或 `Call`，也不进入 `callModules`）。
- **未到达的 VDM 独有类型跳过：** 仅在 VDM 理论内部使用、未被契约盒子端口、`state` 或导出函数签名直接暴露的递归类型（如递归语法糖 AST）、函数类型、多态类型或内部证明类型，不会被代码生成器访问，也不会触发 `gen.unmappable`。
- **模型表类型：** 每个导出的、单态的、不以 `law_` 开头、至少有一个参数且参数与结果类型都能映射的函数 `f`（理论或契约，显式、隐式或体为 `is not yet specified`），在它所在模块的生成段里有 `type Model_<f> = <参数类型> -> <结果类型>`，多个参数时键是元组。签名里的类型降级不出合法的 Quint（类型名小写开头或与 Quint 内建类型名相同，记录字段名是 Quint 关键字），或 `Model_<f>` 与模块里已有的名字冲突时，不生成这个模型表类型，也不报诊断。接线用它声明 `f` 在一次运行里的实现（`ssot-quint` 第三节），回放逐项对照：有 `pre` 时先核对 `pre`；隐式函数核对 `post`；显式函数核对算出的值；体为 `is not yet specified` 的函数允许任何结果。
- **显式函数翻译：** 能翻译的显式函数（导出的，以及它依赖的非导出辅助函数）生成为该模块里的 `pure def`，无参的显式函数与 `values` 生成 `pure val`，接线直接调用；`law_*` 不翻译，也不报 `gen.function`。支持的表达式是常用的字面量、算术与比较、布尔、quote、`mk_` 构造与字段读取、记录模式的 `cases`、`if`、`let`、集合/映射/序列运算与推导式、集合上的 `forall`/`exists`/`exists1`、`dinter`、`merge`、序列修改 `++` 与函数应用；序列推导式的绑定可以是 `in seq`，也可以是整数集合上的 `in set`（按升序）；递归只支持自递归、`measure` 是一个 `nat` 参数、每个递归调用的其余实参与形参逐字相同的形式。翻译不了的函数及依赖它的函数不生成，报 `gen.function`（info）写明哪个构造不支持；需要在接线里用它时，改用模型表。下面几种情形同样不生成并报 `gen.function`：函数名或值名与 Quint 内建名或关键字冲突；quote 在并类型的多个成员里重叠；生成的 Quint 过不了它的类型检查（附 Quint 的错误原文）。函数的形参与局部名与 Quint 关键字相同时自动改名，不必为此改写 VDM。生成的函数在 VDMJ 求值不出错的输入上与 VDMJ 得出同一个值，或在 Quint 运行时报错，绝不给出不同的值；VDMJ 会求值出错的输入（非穷尽 `cases` 落空、映射合并键冲突、结果违反 `nat` 或 `inv`）由证明义务覆盖。
- **不透明理论类型（`exports types T` 不带 `struct`）：**
  - 若导出一个显式非递归构造函数 `mkT(参数) : T`（构造函数编码），生成器将其降级为记录 `{ 参数 }` 而不展开 `T` 内部（即使内部是递归类型），回放时在理论模块里经 `mkT(...)` 重建；注意构造函数编码的不透明值不能以非空形态出现在 `state.initial` 里（空的 `{|->}`、`{}`、`[]`、`nil` 正常支持）；
  - 若无构造函数（如 `StreamKey = token`，结构编码），生成器降级为基础类型（`str`），回放时在理论模块内求 `mk_token(...)` 重建，防止契约盒子伪造不透明身份。
- **面向 Quint 的名字与类型要求：**
  - 导出操作的形参必须是标识符（不能是 `-` 或模式）；形参名就是行为里 `Call` 载荷的字段名；
  - 导出类型名以大写字母开头，不叫 `Call`；导出的类型名、操作名、形参名、记录字段名不能是 Quint 保留字或内建名（如 `all`、`any`、`if`、`run`、`val`、`def`、`type`、`import`、`action`、`nondet`、`temporal`、`Set`、`List`、`Map`），也不能是 `result`；
  - 契约盒子 `Call` 载荷或状态直接到达的类型（含直接暴露的理论类型）必须能映射进 Quint：`real`、`rat`、单独的 `char`、函数类型、无不透明构造函数的裸递归类型映射不了（会在引用它的契约盒子处报 `gen.unmappable`）。带 `inv` 的类型映射成基础类型，不变式由回放时的 VDMJ 在原样 VDM（理论 + 盒子）中检查；
  - 使用方或接线要构造、读字段、按分支匹配的类型（记录、并类型、quote 类型）带 `struct` 导出；只传递的身份不带。

## 五、VDM-SL 写法

**分号。** 分号分隔同一块里的定义或语句，不是每行的结尾。下面这些位置写分号，VDMJ 报解析错误：`end M` 之后；`let` 的绑定之间与 `in` 之前；`cases` 分支之间与 `end` 之前；同一个定义内部（`::` 记录字段之间，`inv` 之前，`ext`、`pre`、`post` 之间，`if … then … else` 的分支末尾）；连写两个分号。

**模块头。** `exports` 列出别的模块能用的东西；`struct` 表示连同结构导出，不带则使用方不能构造、读字段或分支匹配：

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

**类型。** `token` 是没有结构的值；`inv` 给类型加不变式；`::` 定义记录，字段之间不加分号；`|` 组成并类型，`<Rejected>` 是 quote 值。

**值。** 有名字的常量写在 `values`；数值写出单位与来源，不为它建计时或计数的状态。

**反馈线（`state`）。** 一条记录，带不变式与初值。`init` 写成 `s == s = mk_<状态名>(...)`：工具从它求出初态，生成行为要用的 `initial`。只放这个盒子守住、有观察者的源头事实；身份之间的事实用映射与集合；能算出来的写成纯函数：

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

**隐式操作（端口）。** 只写 `ext`、`pre` 与 `post`。`ext rd` 列只读的分量，`ext wr` 列要写的分量；没列进 `ext wr` 的分量调用前后不变。`post` 里 `x~` 是调用前的值。`ext wr` 里的分量，每个 `or` 分支都要写出它这一支怎样变，没变就写 `x = x~`，否则那一支允许它变成任意值：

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

**函数与代数定律（`law_*`）。** 不读写反馈线的定义写成函数，不写成隐式操作。显式体表示已定：只在两个独立实现面对同一输入必须得出同一结果、且这个结果本身就是承诺时才写（例如理论模块里的确定性折叠、布局推导与校验函数，递归函数配 `measure`）。允许多个合格结果、或不想绑定算法时，只写签名与 `post`：这是实现者的自由，每个实现是一个固定的确定函数。不在规格里实现排序、比较、遍历这类与担心无关的标准算法：写出它要满足的性质，或者干脆不展开。显式体不写局部变量（`dcl`）、赋值（`:=`）与循环（`contract.body`）。

在理论模块中，需要由 QuickCheck 搜寻反例的代数定律写成**导出的布尔函数**，采用规范写法：

```vdm
law_retractCancelsPlus(log : map nat to ObsEntry, s : StreamKey, p1 : nat, p2 : nat) ==
  ... -- 返回 bool 的代数关系
pre p1 < p2 and ...
post RESULT;
```

这个写法同时解决三件事：导出它消除 VDMJ 的未使用警告，且 `hint.export` 对理论模块里返回 `bool` 且带 `post` 的 `law_*` 导出函数豁免；`post RESULT` 的谓词 `post_law_*(args, RESULT)` 接受 `RESULT ∈ {false, true}`，采样不会误报恒真/恒假（无假 `hint.sampled`）；VDMJ 为它生成 `FUNC_POST_CONDITION` 证明义务，QuickCheck 自动检验 `forall args & pre => law_*(args) = true`，一旦找到反例即报 `contract.po` 错误。

隐式函数没有体，VDMJ 不能调用它（4051），所以任何定义（`pre`/`post`/`inv`、状态 `init`、`values`、显式体、操作体、隐式操作的 `errs` 子句、`law_*`）都不直接应用隐式函数（`spec.implicit`）：要说它的结果，写 `post_<f>(参数, 结果)`；隐式函数在别的模块时，先在那个模块导出它，再导入 `post_<f>`。隐式函数上的定律写成蕴含式，检验的是全部允许结果共有的性质：

```vdm
law_combineBounded : nat * nat * nat +> bool
law_combineBounded(a, b, r) ==
  post_combine(a, b, r) => r >= a and r >= b
post RESULT;
```

关联两次应用的等式定律（交换律、结合律）对隐式函数既不是定理，也执行不了：它若是需求，就写进 `post`，让允许的结果变少；若要求所有实现得出同一结果，函数就是已定的，写显式体。

**显式操作。** 只用于效果还没有约束的端口，体写 `is not yet specified`。不写按次序调用别的操作的场景；先后归接线。

**说明注释。** `--` 写在定义前面，字段说明写在同一行末尾。说明写“它是什么”，不复述类型形状；说明里提到的每个参数、载荷字段或状态区分，都要在定义中真实存在。

**需求编号。** 一条需求由哪个定义兑现，就在紧贴这个定义首行之上的连续 `--` 注释里写出它的编号，中间不留空行，逐个写全；由整个模块兑现时写在紧贴 `module` 行之上。只附在确实兑现它的定义上，不为了让需求“有落点”而附。

## 六、不展开也守住约束

约束要的是排除违反情形，不是把对象写完整。按次序找一种不展开就能排除违反情形的写法；前一种写不出，才用后一种：

1. **身份只比较相等。** 类型保持 `token`，约束写成身份之间的等式或映射。
2. **判定写成不展开的函数，放进谓词。** 条件的内容未定或不归本系统定时，写一个体为 `is not yet specified` 的判定函数，在 `pre`/`post` 里调用它。
3. **事实写成身份之间的映射与集合。** 要记住的只是“哪些订单已写下取消锚点”“订单项属于哪个订单”时，用 `map OrderId to Trigger`、`map ItemId to OrderId`，不给实体建带状态字段的记录。
4. **结局只列调用方要区分的分支。** 结果写成 quote 并类型，只列合法调用方会分别处理的几支；调用方不分支的结果返回 `()`。违反 `pre` 的调用不列成结局。当前担心与需求不涉及的内部失败分支不预先列出。
5. **端口与外部依赖只留签名。** 效果还没有约束的端口、外部系统提供的端口，写签名加 `== is not yet specified`，不为它预建 `state`。
6. **数值写进 `values`。** 时限、次数写成常量；它们在什么时刻起作用归接线。

已经定下的约束不能藏进 `token`、`is not yet specified` 或调用方自报的布尔检查清单（Jackson 的 Fudge Factor），要落到产生或使用它的端口的 `pre`/`post`/`inv`，或落到导入的纯理论类型、`inv` 与纯函数上。

## 七、充分与无偏差

每一处展开都要同时过两关：

- **充分：** 规格的约束加上领域性质（外部世界本身成立、本系统不保证的事实），合起来推出要兑现的需求。规格对每条约束的违反情形都要拒绝。
- **无偏差：** 规格里的每个区分，都有一串导出端口能观察到：两个只在这一处不同的合法状态，某个端口的结果或能否调用不同。观察不到的区分是把一种实现写成了承诺，删掉它或收回成 `token`。

例子图已经给契约盒子里的每条 `pre`、`post`、`inv`，以及理论模块里每个函数的 `pre` 与隐式函数的 `post`，各求了一个违反实例（第一节）。例子图找不到、要研究别的情形，或要证伪理论模块的 `inv` 与 `law_*` 时，**用 `ssot eval` 求违反实例**，在原样规格里求值（理论模块与契约盒子模块均支持）：

```sh
# 反馈线的不变式：一个订单项属于一个不存在的订单。构造这个状态本身就被拒绝（VDMJ 报 4079）
ssot eval <design> checkout_ledger \
  'mk_Records({}, {mk_token("i1") |-> mk_token("o1")}, {|->}, {|->})'
# 端口的前置条件：同一个订单项的结算结局写第二次，求得 false
ssot eval <design> checkout_ledger \
  'pre_writeOutcome(mk_token("i1"), <Fulfilled>, mk_Records({mk_token("o1")}, {mk_token("i1") |-> mk_token("o1")}, {mk_token("i1") |-> <Fulfilled>}, {|->}))'
```

`pre_op(实参, 前状态)`、`post_op(实参, 结果, 前状态, 后状态)` 同样可以求。表达式求得 `false` 是正常的值，要自己判断它是不是所研究性质的反例。`ssot eval` 以 `0` 求出一个值；`1` 没有求出值（`error` 求值报错、`compileError` 规格编译失败、`commandError` 命令自身出错）；`2` 表达式非法或用法错误（`invalidExpression`、`usageError`）。只有 `0` 给出的值能当作规格对实例的裁决。不透明身份用 `--bind name=<模块>:<表达式>:<类型模块>:<类型名>` 在定义模块里构造。不要为了写得出实例而给身份加 `struct` 导出或搬家。

## 八、定义放在持有者与防垃圾场

- **定义在持有者，只展开一处；跨盒子纯值代数归理论层。** 有单一运行时状态持有者的身份与枚举（如 `OrderId`、`ItemId`、`CapVerdict`）留在持有它的契约盒子，不倾倒进 `theory/`；只有跨多个盒子共用、无单一运行时持有者的无状态值代数（或 `law_*` 代数定律）才放进 `design/theory/`。别的模块经 import 引用，不复制它的事实或承诺。
- **行为归做出行为的一方。** 一条规则由实际做出这个行为的模块持有，不由它所观察的值持有。
- **契约只承诺结果。** 只写稳定需求的结果与规律；连接不变时可以替换的实现过程、常变的业务内容留在代码里。
- **持续关系先写在持有事实的地方。** 任何时刻都成立的关系，先写在反馈线的 `inv`，或产生它的端口的 `pre`/`post`。
- **接口自我保护。** 被业务元素或系统外调用方调用的端口，谁都能直接调用；绕开预期次序的调用只能由它自己的 `pre`/`post` 挡住。
- **名字就是词汇。** 契约里的名字是这些概念唯一的定义；行为经 `.gen/contract.qnt` 引用它们，结构的槽位不得用它们（`metadata group` 的组名是给人看的分组说明，不在此列）。

## 九、工具会拒绝什么

| 规则 | 拒绝什么 |
|---|---|
| `compile.vdm` | VDMJ 的语法与类型错误，包括使用方构造或读取不透明身份 |
| `spec.implicit` | 任何定义（`pre`/`post`/`inv`、状态 `init`、`values`、显式体、操作体（含 `cases` 的 `others` 分支）、隐式操作的 `errs` 子句、`law_*`）直接应用了一个隐式函数；`pre_<f>`、`post_<f>` 的应用不算 |
| `requirement.anchor` | 需求编号附在什么也没决定的定义上：不带 `inv` 的 `= token` 类型，以及体为 `is not yet specified` 且既没有 `pre` 也没有 `post` 的定义 |
| `reading.name` | 设计源文件的文件名含 `@` 却不是 `<文件名>@<解释名>.<扩展名>` 的形式，给 `requirements.md` 写了变体，或两个解释名只差大小写、写成 serve 页面名后相同 |
| `contract.body` | 显式体里出现局部可变变量、赋值或循环 |
| `theory.module` | 理论文件名不是合法标识符（`^[A-Za-z][A-Za-z0-9_]*$`，不含 `.`）、与契约模块名/`"contract"`/`"Vdm"` 重名、文件未含恰一个同名模块，或理论模块里声明了 `state` 或 `operations` |
| `contract.module` | `#contract` 写在有子元素的元素上；`#contract` 元素与 `contract/<fqn>.vdmsl` 文件、模块名不一一对应 |
| `contract.imports` | VDM 模块（`theory` ∪ `contract`）之间的 import 成环 |
| `contract.layering` | 违反三层无环依赖（`理论 ← 架构/存储盒子 ← 业务盒子`）：理论模块 import 了任何契约盒子，或架构/存储元素的模块 import 了业务元素的模块 |
| `contract.po` | QuickCheck 找到反例的证明义务（含理论模块的 `inv`、纯函数与 `law_*`，带反例） |
| `gen.unmappable` / `gen.names` | 第四节的类型与名字要求（含契约盒子直接暴露了不可映射的理论类型）；`init` 求不出初态 |
| `replay.pre` / `replay.post` / `replay.inv` / `replay.eval` | 接线轨迹里的一次调用，在原样 VDM（理论 + 盒子）下 `pre` 或 `post` 为假、不变式被破坏或求值出错 |
| `replay.model` | 接线里的模型表在某一项上不符：`pre` 不成立处给了结果、隐式函数的 `post` 为假、显式函数算出的值不同，或模型表在一条轨迹中途变了 |
| `replay.frame` | 一次调用改动了 `ext rd` 里的分量，或改动了这个端口不写的分量 |

下面这些只是提示（info），交给评审判断：`po.unknown`（证明义务 MAYBE 或未证明：工具既没有证明，也没有找到反例）、`spec.loose`（隐式函数或隐式操作在同一输入上允许两个不同结果，附一对见证；见证的输入、调用前状态与结果都满足类型、记录、字段与状态 `inv`）、`gen.function`（显式函数翻译不了），以及 `hint.export`、`hint.single-business`、`hint.struct-unread`、`hint.string`、`hint.sampled`、`hint.state-unused`、`hint.no-ext`。其中：
- `hint.export` 自动豁免理论模块中导出的 `law_*` 布尔定律函数（需带 `post`），以及当不透明类型在 Quint 中被使用时其对应的活跃 `opaqueEncoding` 构造函数；
- `hint.single-business` 同时检查非业务契约盒子与理论模块——若一个定义只被单个 `#business` 盒子引用，会提示检查是否存在单业务泄漏；
- `hint.struct-unread` 结合 VDM 侧的 `structReads` 与 Quint 侧的使用共同判定：VDM 导入方对导入 `struct` 类型的 `.field` 读取、`mk_M\`R(...)` 构造与记录模式匹配、`is_` 判定以及对 `struct` 并/quote/集合类型的结构操作都算消费了结构。

## 十、评审时怎么判

评契约盒子时先看盒子图与分层图（端口是不是只有承诺所需的几个；反馈线上是不是只有这个盒子守住、有观察者的事实；有没有阶段字段），评理论模块时先看分层图、理论图、类型图与承诺图（是否落在最底层「领域理论」、零 `state`/零 `operations`、没有向契约盒子反向 import）。再读模块，每项先问它服务哪条需求或哪个担心，没有出处的结论是删掉或退回占位：

1. **精度与承诺边界。** 精确的地方都有本模块附着的需求、模块开头声明的承诺边界或下游依赖支撑；其余保持签名、`token` 或 `is not yet specified`。同时核查没有用调用方自报的布尔检查清单冒充对值结构的校验（反凑数 / Anti-Fudge-Factor）。
2. **三种状态如实。** 每个显式体都是需求要求结果一致的已定承诺；每个 `token`、隐式函数与 `is not yet specified` 都是有意给实现者的自由（`spec.loose` 指出允许多个结果之处，逐个确认）；设计者还没选定的答案写成了解释变体，而不是被压成 `token` 或猜成一个体。各变体之间只在那个模糊点上不同。
3. **不直接建模状态机。** 反馈线里没有生命周期阶段的枚举，端口的可调用性不由阶段字段决定；跨盒子的先后没有写进 `pre`。理论模块不含任何 `state` 或 `operations`。
4. **准入护栏、展开与消费者。** 理论模块没有沦为垃圾场（单持有者身份、状态枚举与普通工具留在盒子或代码）；每个展开的区分都有观察者；每个导出都有真实的消费者（别的模块、接线、系统外调用方，或理论的 `law_*` 定律与活跃不透明构造函数）。`hint.export` 指出候选。
5. **架构、业务与理论分层。** 只为一个业务存在的定义移到那个业务（理论模块同样不得混入单业务专属定义，`hint.single-business` 指出候选）；混着通用保证与业务附加条件的约束拆开；理论不依赖盒子，架构不依赖业务。
6. **结构化导出与身份。** 只有要读字段、按分支观察或构造其变体的类型才带 `struct`；`hint.struct-unread` 指出没有 VDM 导入方经 `structReads`（字段读取、`mk_` 构造与模式匹配、`is_` 检查、对 `struct` 并/quote/集合的结构操作）消费，接线也没有读其字段、按分支匹配或构造其变体的候选。只 import 或只在类型标注里出现不算读取结构；接线构造变体同样要用到 `struct`，所以算作使用结构；接线经导出别名读取时，别名和它指向的类型都算被读取。接线在 Quint 推断为匿名记录或并类型的值上读字段或按分支匹配时（lambda 参数、`fold` 累计值、函数结果、记录更新），字段与分支都和它相同的每个导出类型都算被读取，包括同形的导出别名、quote 并类型和带可选字段的记录；与导出类型结构相同的本地值或本地类型上的读取也算；只写出部分字段的开放记录上的读取不算。
7. **反馈线（契约盒子）。** 是陈述 `inv` 与前后关系的数学模型，不是存储布局；`hint.state-unused` 指出从未被读写的分量。
8. **函数还是端口（契约盒子）。** 不读写反馈线的定义是函数；`hint.no-ext` 指出候选。
9. **无类型字符串。** 身份、封闭取值与结构化数据不用 `seq of char` 或 `seq1 of char`；`hint.string` 指出候选。
10. **恒真与不可满足。** 没有恒真的子句冒充约束，也没有禁止一切合法调用的条件；`hint.sampled` 指出候选，例子图里“找不到契约允许的结果”的情况也是候选；理论里的 `law_*` 须用 `post RESULT` 且真正检验有意义的代数关系。
11. **违反实例。** 对每个 `pre`、`post`、`inv`、承诺性质的函数与 `law_*` 各有一个违反实例，确认规格拒绝它：先看例子图（契约盒子与理论模块都有），它没有给出的（理论的 `inv` 与 `law_*` 等）用 `ssot eval` 求（第七节）。例子图里列出几个允许结果的情况，逐个确认规格确实不该在它们之间规定。
12. **每个分支约束全部可写分量（契约盒子）。** 逐个 `or` 分支核对 `ext wr` 里的每个分量都有约束；工具查不出漏写。
13. **持有者与写法。** 逐条核对第八节。
14. **领域性质不冒充不变量。** 外部世界成立、本系统不保证的事实，不写成本模块的 `inv`。
15. **需求编号。** 每个附着的编号都在确实兑现它的定义上，且这条需求在 `requirements.md` 里标出了对应的回答方。
