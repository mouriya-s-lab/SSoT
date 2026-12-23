---
name: ssot-c4
description: "SSoT 结构载体（LikeC4）：C4 五种元素与层级、SuD scoping、元素与关系写法、逻辑与部署视图、禁用项、渲染自查与工具硬拒绝规则。写评 LikeC4 切片时与操作 skill 同读，先读 ssot。"
hide: true
---

# ssot-c4：LikeC4 结构载体手册

写或评 LikeC4 切片（`ssot-write-level`、`ssot-write-deploy`、`ssot-verify-structure`）时，先读 `ssot`，再与操作 skill 一起完整读本手册。源文件位于 `<design>/structure/*.c4`；完整范例见 [`structure/checkout.c4`](../ssot/references/example/design/structure/checkout.c4)；`precisification` 变体写为 `structure/<文件名>@<precisification>.c4`（`READ-1`）。

## C4-0 安全红线与禁止项

> [!WARNING]
> 1. **禁止写入下层与非结构内容**：严禁在 LikeC4 中写操作名、类型名、`state field`、数据内容、取值、先后次序、需求编号（`REQ-*`）、依据与论证、决策记录及注释解释。
> 2. **禁止捏造理论元件**：严禁为共享值代数捏造假组件、假工具容器或自创 `#theory` 标签；共享值代数归 `design/theory/<M>.vdmsl`（见 `ssot-vdm`），不进 `structure/*.c4`。
> 3. **禁止视图样式与布局规则**：严禁在视图或 `views` 块内写 `group`、`rank`、`autoLayout`、`style` 或 `global style`；形状、颜色、图例、分组与纵向顺序均由 `ssot render` 从模型计算。
> 4. **禁止动态视图**：LikeC4 不表达执行次序，动态视图一律禁止，时序行为归 Quint `behavior module`（`QNT-1`）。

- 需求或其片段在结构图上可见时，仅在 `requirements.md` 的 `traceability allocation` 行将 `allocation target` 标为 `structure`（`SSOT-2`），图内不写 `REQ-*`。
- LikeC4 只画每层自足的 C4 图：读者只看本层图即可知道本层组成、职责与连接；下层组成与做法通过 `information hiding` 藏在下一层，不泄露到本层。

## C4-1 五种元素与严格 C4 层级

LikeC4 严格只用五种元素，每种有固定层级与子元素约束：

| 种类 | 含义 | 允许层级与子元素 |
|---|---|---|
| `actor` | 使用系统的人或角色 | 仅在顶层，无子元素 |
| `system` | 软件系统：本设计系统或直接交互的外部系统 | 仅在顶层 |
| `container` | 必须独立运行、系统缺它不能工作的运行单元（进程、服务、仅作转递的消息队列） | 仅在 `system` 内 |
| `store` | 持久存放某类事实的 `source-of-truth store`（数据库、文件存储、缓存、可重放事件日志 topic） | 仅在 `system` 内，无子元素 |
| `component` | `container` 内、位于明确接口后的一组相关功能，不能单独运行 | 仅在 `container` 内，不再展开 |

- **顶层、`SuD scoping` 与默认深度**：顶层是系统上下文（锚定主体 `system`、使用它的 `actor` 与直接交互的外部系统；带可选插件或外挂存储扩展时严禁 `scope inversion` 以外挂扩展反代主体 `system`）。上下文与容器两层为默认导航图；`component` 层仅在确实需要看清容器内部划分，或单进程单体主 `container` 内含多个核心 `architectural locus`/挂载可选扩展而必须分清主体核心与外围主次（防 `unexpanded monolith black-box`）时才画：此时将非风险外围合并为少数粗粒度 `component` 停在 C4，不按目录树 1:1 切框。
- **外部系统与托管存储**：只有服务调用关系的外部系统及他方负责部分（如外部支付通道、合作方系统）在本设计中不展开，是一个框；本系统拥有、仅托管在别处的数据库或存储属本系统 `store`，不是外部系统。
- **被插入的外部宿主**：本设计的元素载入他方进程内运行（如插件、扩展、内核模块）时，该宿主仍是带 `#external` 的顶层 `system`，但展开到本设计实际接入的 `container`、`store` 与 `component`，其余宿主内部不画。`ssot check` 以关系判定宿主身份：本设计 `system` 内（含该 `system` 本身）至少有一个元素与宿主的某个部件直接有关系，否则按上一条只能是一个框。本设计只拥有插件时 SuD 就是插件集合，不属 `scope inversion`；严禁为展开宿主而去掉 `#external`、把宿主画成本设计的系统。
- **兄弟分组**：子系统、分层、角色、团队等划分不是元素层级；需要在图上表达时，才给同一父元素下的兄弟元素写同一 `metadata group`。分组是模型事实，每张逻辑图按该处声明绘制，不新建元素，不在视图里分组。
- **边界判定**：能否单独运行区分 `container` 与 `component`；实现是否在本设计边界内区分 `system` 与 `container`；是否为 `source-of-truth store` 区分 `store` 与 `container`（仅转递消息的 topic 为 `container`，保留期内作事件日志重放的 topic 为 `store`）。
- **`store` 不展开**：表、集合、键空间等存储内部划分属于数据内容，不画进 C4。

## C4-2 元素写法

- **标题与职责**：标题是名字；`description` 用一句话写它负责什么，供 `diagram-only review` 独立读懂，不写存在理由、做法、依据或源码路径清单；需锚定源码时使用 `metadata codeRef`（见 `C4-8`）。
- **`technology`**：`container` 与 `store` 须写 `technology`（运行单元类型如 `'Service process'`、`'Transactional database'`，或已定技术）；`component` 仅在技术已定下时写，可替换选型属实现不写。
- **`#external` 与图标**：外部系统标 `#external`，只能标在顶层 `system` 上；外部宿主的部件不重复标，自动按外部元素绘制，且不标 `#contract` 与 `metadata codeRef`。记法、形状、颜色与图例由 `ssot render` 按元素种类绘制，图标取可识别的 `technology` 否则取元素种类；元素、种类与视图均不写样式，仅在显式指定图标时写 `icon`（如 `icon tech:go`）。
- **`icon` 合法性**：`icon` 只写支持图标集 `tech`、`bootstrap`、`aws`、`azure`、`gcp` 内的 `<集>:<名>` 或 http(s) 图片地址；图标集不受支持且非 http(s) 地址，或图标不存在时，`ssot check` 报 `compile.c4` error。
- **`#contract`**：仅标记通过 `formalization admission criteria`（`SSOT-1`）并决定写 `contract module` 的无子元素底层元素；遵守 `selective formalization`，未深入不标。结构是否展开、怎样划分只按 C4 理由决定；带 `#contract` 的元素被展开时，原 `contract module` 走 `deletion path` 并重新判断，不为保住契约迁就结构。
- **`#business`**：仅服务一项业务的元素标 `#business`，其后代自动继承，不重复标。`foundation-to-domain acyclic dependency` 仅约束 VDM `import`（foundation/store `contract module` 不得 `import` `#business` `contract module`，`theory module` 不得 `import` 任何 `contract module`），不限制 C4 调用箭头方向。
- **信任边界**：在部署节点上用标签（如 `#untrusted`）表达，不在逻辑元素上另造边界框。

## C4-3 关系写法

> [!CAUTION]
> 严禁只在最深层声明关系让 LikeC4 上推到上层：上推会把下层措辞泄露到上层视图。

- **无种类箭头**：每条关系写成无种类的 `->`，从发起调用方指向被调用方；不声明也不使用关系种类。
- **短动词短语**：关系标题写短动词短语，顺箭头读成一句完整的话（如「提交下单与取消请求」「查询订单状态」）；不写操作清单与理由。
- **不画回复**：请求的回复不画成箭头；被调用方另行发起、回到对方的反向调用画成独立箭头。
- **本层抽象与承担父层**：写元素 `E` 的一层时，用本层措辞在 `E` 的直接子元素之间、以及子元素与 `E` 在上一层有关系的外部元素之间声明关系。上一层 `E` 的每条关系，在本层应能看出由哪个子元素承担。
- **连到外部宿主的部件**：本设计的元素与外部宿主之间的关系，在容器层连到对方的 `container`/`store`，在组件层连到对方实际接入的 `component`（对方未展开到组件时连 `container`）；每层各用本层措辞声明，不只连宿主的顶层框。
- **写法位置与 FQN**：关系可写在 `model` 末尾，也可写在元素块内（如 `-> checkout.ledger '查询订单状态'`，源为所在元素）；跨文件引用元素须写全 FQN。

## C4-4 逻辑视图写法

- **唯一顶层视图**：顶层恰有一个 `view index`（无 `of`），用 `include *` 包含全部顶层元素。
- **逐层展开视图**：每个有子元素的元素恰有一个 `view <id> of <fqn>`；`id` 取 FQN 最后一段加 `View`（重名时前加父元素 FQN 最后一段）。`include *` 仅显示该元素、其直接子元素及与其有关系的外部元素，不显示孙辈，并把对方系统内的端点上提成顶层框。
- **跨宿主边界的视图**：视图中有连到外部宿主部件、或由宿主部件连到本设计元素的关系时，在 `include *` 后逐个列出对方部件，使箭头落在部件上；对方顶层 `system` 随之画成包住这些部件的边界框。`system` 的容器图只列对方的 `container`/`store`（如 `include *, omp.main, omp.configDir`），`container` 的组件图可列对方的 `component` 或 `container`。仍上提成顶层框，或容器图列出对方 `component` 时，报 `struct.views`。
- **排除宿主内部连线**：列出同一外部宿主的多个部件后，这些部件之间的关系也会画出。以本设计元素为范围的视图不回答宿主内部怎样调用，在 `include` 后写 `exclude <宿主>.** -> <宿主>.**`（如 `exclude omp.** -> omp.**`）：只去掉宿主部件之间的连线，部件框和跨边界的箭头照常画。宿主自己的视图不写这条；本设计元素之间、以及跨边界的关系一律不排除。
- **标题与描述**：每个视图须写 `title`（说明图种与对象，如「checkout 容器图」）与一句话 `description`（说明本图回答什么问题）。渲染图顶部标题栏仅在视图含 `description` 时显示。
- **仅写声明内容**：元素视图只写 `title`、`description`、`include`，以及用于排除宿主内部连线的 `exclude`。`ssot render` 自动按「调用方在上、被调用方在下」排版并计算图例、颜色与分组；逻辑视图与部署视图均忽略且禁止 LikeC4 样式与布局规则。

## C4-5 部署模型与部署视图

- **节点与实例**：用 `deploymentNode` 声明运行位置，用一句话 `description` 说明该运行位置，用节点标签表达信任边界。节点内用 `instanceOf` 放入 `container`、`store` 以及顶层 `#external` `system`；部署视图单独绘制，不改变逻辑元素树。
- **拆分粒度**：仅在运行位置确实不同（不同主机、不同信任域）时拆分子节点；`container` 与 `store` 本身即运行单元，不为单个实例套一层进程节点。
- **渲染样式**：`ssot render` 将部署节点画为虚线边界框（框头含标题、`[Deployment Node: <种类>]`、标签与描述），带标签节点按图例着色；实例按元素种类画为 C4 框（`Container`、`Container: Data Store` 圆柱、`External Software System`），写技术与描述；箭头是 LikeC4 从模型算出的部署视图关系，带模型关系标题。
- **视图规则**：部署视图只写 `title`、`description` 与 `include`/`exclude` 选择 predicates（含 `where` 过滤），不写样式与布局。
- **排除组件关系**：部署视图只画容器级连线，须写 `exclude * -> * where source.kind is component or target.kind is component`，避免同对实例间叠加组件层箭头。
- **切片检查**：部署视图 `id` 即部署切片 `target`；部署模型不在任何逻辑视图内，诊断按全局报告，检查命令为 `ssot check <design> --view index`（`SSOT-4`、`CLI-2`）。

```text
specification {
  deploymentNode host
  tag untrusted
}
deployment {
  host coreNet 'Core VPC' {
    description '运行订单服务与账本数据库的核心内网'
    instanceOf checkout.service
    instanceOf checkout.ledger
  }
  host partnerNet 'Partner & warehouse network' {
    #untrusted
    description '运行仓储库存服务与外部支付网关的合作方网络，与核心内网分属不同信任边界'
    instanceOf checkout.inventory
    instanceOf gateway
  }
}
views {
  deployment view deployed {
    title 'checkout 部署图'
    description 'checkout 的容器运行在哪些网络节点上，信任边界在哪里'
    include coreNet.**
    include partnerNet.**
    exclude * -> * where source.kind is component or target.kind is component
  }
}
```

## C4-6 标准写法范例

系统上下文与 `specification` 范例：

```text
specification {
  element actor
  element system
  element container
  element store
  element component
  tag external
  tag contract
}
model {
  buyer = actor 'Buyer' { description '提交订单、发起取消并查询订单状态的买家' }
  checkout = system 'checkout' {
    description '协调订单履约、库存预占、支付扣款与订单取消的交易系统'
    ledger = store 'Ledger' {
      #contract
      technology 'Transactional database'
      description '订单、订单项与结算结局的唯一权威源头'
    }
  }
  gateway = system 'Payment Gateway' {
    #external
    description '执行支付扣款的外部支付通道'
  }
  buyer -> checkout '下单、取消并查询订单'
}
views {
  view index {
    title 'checkout 系统上下文'
    description 'checkout 为谁服务，又调用哪些外部系统'
    include *
  }
}
```

容器的组件层写法范例（`service` 一层节选）：

```text
service = container 'Order Service' {
  technology 'Service process'
  description '受理买家请求，推进订单履约与订单取消'

  fulfillment = component 'Fulfillment' {
    description '推进订单项完成锁库、扣款与成交结算'
    metadata {
      group 'Order lifecycle'
    }
  }
  cancellation = component 'Cancellation' {
    description '撤销未完成订单，释放库存并记录取消结果'
    metadata {
      group 'Order lifecycle'
    }
  }
}

buyer -> checkout.service.api '提交下单与取消请求'
checkout.service.api -> checkout.service.fulfillment '交出待履约订单'

view serviceView of checkout.service {
  title 'Order Service 组件图'
  description 'Order Service 内部由哪些功能块组成，它们之间以及与外部怎样调用'
  include *
}
```

插件接入外部宿主的写法范例（节选）：

```text
omomp = system 'omomp' {
  description '扩展宿主能力的插件集合'
  extensions = container '插件扩展包' {
    technology '扩展包'
    description '把各插件接入每个会话'
  }
}
omp = system 'omp 宿主' {
  #external
  description '把插件载入自身进程的代理宿主'
  main = container 'omp 主进程' {
    technology 'Bun 进程'
    description '运行会话并在进程内驱动插件'
  }
}

omp -> omomp '调用插件'
omp.main -> omomp.extensions '派发会话事件'

view omompView of omomp {
  title 'omomp 容器图'
  description 'omomp 的运行单元接入宿主的哪些部件'
  include *, omp.main
}
view ompView of omp {
  title 'omp 宿主容器图'
  description '宿主被插件接入的运行单元与存储'
  include *, omomp.extensions
}
```

## C4-7 渲染图自查与工具硬拒绝表

- **渲染图自查检查单**（写完一层运行 `ssot render <design>`，多 `precisification` 按 `READ-3` 传 `--prec <name>` 逐个导出自查；结构评审者仅执行 `diagram-only review`）：
  - [ ] 上层被展开的框与本层图讲的是同一件事，且父层箭头均在本层找到承担者
  - [ ] 脱离 `.c4` 源文件即可独立读懂每个框与每条箭头，无节点/连线/分组框/标签 `visual occlusion`
  - [ ] 本层未出现下层名字、操作名、`state field`、取值、时序或视图样式/布局规则
  - [ ] 既未把常规 CRUD 分层（Controller/Service/DAO）、薄转发包装或单文件/函数步骤拆成过度下钻的 `component` 图，也未发生 `scope inversion` 或把承载核心 `architectural locus` 的单体主 `container` 留成 `unexpanded monolith black-box`

| 诊断规则 | 工具硬拒绝条件 |
|---|---|
| `compile.c4` | LikeC4 语法或引用错误；不支持的图标集（非 http(s) 地址）或不存在的图标 |
| `struct.kinds` | 五种以外的元素种类；声明或使用关系种类 |
| `struct.nesting` | `actor`/`system` 不在顶层；`actor`/`store` 有子元素；`container`/`store` 不在 `system` 内；`component` 不在 `container` 内 |
| `struct.external` | `#external` 标在顶层 `system` 以外的元素上；带 `#external` 的 `system` 有子元素，但本设计 `system` 内没有元素与其部件直接有关系；外部宿主的部件带 `#contract` |
| `struct.group` | `metadata group` 非单个非空组名；同名分组成员非同一父元素下的兄弟 |
| `struct.code-ref` | `metadata codeRef` 标在 `actor`、`#external` `system` 或其部件上；或值为空串、含空白项 |
| `struct.layering` | `actor` 带 `#business`；在业务元素后代上重复标 `#business` |
| `struct.views` | `index` 缺失、不唯一或含非顶层/漏顶层元素；有子元素无唯一 `view of` 或无子元素写了 `view of`；显示孙辈或无关外部元素；跨宿主边界的关系把对方部件上提成顶层框，或容器图显示对方的 `component`；动态视图；元素/部署视图内写了 `group`/`rank`/`autoLayout`/`style`/`global style`；`views` 块内写了样式规则 |
| `struct.ids` | 带 `#contract` 的元素或其祖先的 `id` 含字母数字以外字符（模块名由 FQN 映射） |
| `struct.vocab-leak` | 元素种类、关系种类、标签、关系标签或 `metadata` 键值等于 `contract module`（`theory module` 只扫导出定义）或 `behavior module` 定义名；元素与关系上 `metadata group` 的值及元素上 `metadata codeRef` 的值不扫描 |
| `contract.module` | `#contract` 标在有子元素上；`#contract` 与 `contract/<fqn>.vdmsl` 文件及模块名不 1:1 对应 |
| `gen.stale` | `.gen/structure.json`（多 `precisification` 时为 `.gen/structure@<precisification>.json`）与重生成结果不一致（仅由 `ssot gen` 写出，不手改） |
| `precisification.name` | `@<precisification>` 变体文件名或名称不合 `READ-1` 规则 |

> [!NOTE]
> 元素、关系与视图的标题、`description` 不由工具静态扫描，全部交由 `ssot-verify-structure` 按渲染图执行 `diagram-only review` 把关。

## C4-8 `mechanism-boundary mode`（`defense-in-depth handoff`）

> [!CAUTION]
> 本模式与默认领域架构模式（`C4-1`..`C4-6`）互斥，仅由用户在运行时、agent harness、编译器、类型系统或深层存量机制分析中显式选用；严禁在同一设计目录或同一系统子树内混用两套拆分口径。

本模式保留 `C4-0`..`C4-5` 与 `C4-7` 的全部结构铁律（五种元素与严格嵌套、单向箭头无上推、无动态视图、无视图样式/布局规则、不为共享值代数捏造 `#theory` 或假组件、`store` 不展开、图内不写 `REQ-*`/操作名/字段/时序），仅在以下五点特化口径：

| 维度 | 默认：领域架构模式 | 显式选用：`mechanism-boundary mode` |
|---|---|---|
| 顶层 `index` 范围 | 全系统上下文（全部直接交互的人与外部系统） | 有界机制闭包：仅收入当前机制与信任边界内的 `actor`、本 `system` 与直接关联 `#external`，并在 `index` 的 `description` 写明边界口径 |
| 默认展开深度 | 上下文 + 容器两层，`component` 仅按需 | 允许直接展开机制关键容器到 `component` 层以看清跨边界 `defense-in-depth handoff`；无机制争议的常规容器仍停在容器层 |
| `component` 与分组轴 | 业务功能块、子系统或团队 | 允许按宿主类型系统、编译期门禁、运行时协议、并发或安全机制切分；每框必须拥有独立职责、清晰接口或独立不变量，严禁一文件一框、照抄目录树或按函数/步骤切框 |
| 静态门禁 `#contract` | 常见于业务服务、账本与通道叶元素 | 编译期静态类型门禁、校验器、结构化编解码边界等无子元素 `component` 经 `formalization admission criteria`（`SSOT-1`）后可标 `#contract`，与运行时内核契约呈现分层 `defense-in-depth handoff` |
| 源码锚点 | 不写源码路径 | 允许在不属于外部系统的 `system`/`container`/`store`/`component` 上声明 `metadata codeRef`（单路径字符串或非空列表）；不写入 `description`，由工作台检查器展示且免 `struct.vocab-leak` 值扫描 |

```text
gate = component 'Static Type Gate' {
  #contract
  description '在脚本进入主内核前完成编译期静态类型与边界校验'
  metadata {
    group 'Type gates'
    codeRef ['src/core/types.lisp', 'src/worker/check.lisp']
  }
}
```
