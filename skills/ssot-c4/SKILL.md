---
name: ssot-c4
description: SSoT 结构载体（LikeC4）：按 C4 逐层放大的架构图怎样写——五种元素与层级、元素与关系写法、视图与部署、样式与图例、禁止写进图的东西、工具会拒绝什么、渲染图自查。写或评 LikeC4 的切片（ssot-write-level、ssot-write-deploy、ssot-verify-structure）时与操作 skill 一起完整读。先读 ssot。
hide: true
---

# ssot-c4：逐层放大的架构图

LikeC4 只用来画 C4 图。一张图是给人看的：读图的人只看这一层的图，就能知道这一层由什么组成、各自做什么、彼此怎样连。每一层只说这一层的事；下一层的组成与做法藏在下一层的图里，不漏到这一层。文件是 `<design>/structure/*.c4`。完整的范例是 checkout 示例设计的 [`structure/checkout.c4`](../ssot/references/example/design/structure/checkout.c4)，它的渲染图用 `ssot render` 导出。

设计有解释变体时（`ssot` 第六节），一个 `.c4` 文件也可以有变体 `structure/<文件名>@<解释名>.c4`：每个变体是那个解释下的完整文件，只写一种解释，不在图里按解释分支或并列画出几种候选；没有变体的 `.c4` 文件在所有解释里共用。解释变体只对 ssot 读取的设计源文件生效；设计目录里其他文件（图片等资源）名字里的 `@` 没有特殊含义，也不定义解释。

## 一、层级（严格按 C4）

只用五种元素：

| 种类 | 是什么 | 位置 |
|---|---|---|
| `actor` | 使用系统的人或角色 | 只在顶层，没有子元素 |
| `system` | 一个软件系统：本设计的系统，或它直接交互的外部系统 | 只在顶层 |
| `container` | 一个应用：必须运行起来系统才能工作的运行单元（进程、服务、只做转递的消息队列） | 只在 `system` 里 |
| `store` | 一个数据存储：某类事实持久存放的地方（数据库、文件存储、缓存、作为事件日志被重放的 topic） | 只在 `system` 里，没有子元素 |
| `component` | 一个 container 里、在明确接口后面的一组相关功能；不能单独运行 | 只在 `container` 里，不再往下 |

- 顶层是系统上下文：一个被设计的系统，周围是使用它的 actor 与它直接交互的外部系统。
- 上下文与容器两层是默认的导航图。组件层只在读图的人确实需要看清某个容器的内部划分时才画。
- 外部系统与别人负责的部分（外部支付通道、合作方自己的系统）不展开：在本设计里它们是一个框。本系统拥有、只是托管在别处的数据库或存储是本系统的 `store`，不是外部系统。
- 子系统、分层、角色、团队这类划分不是元素层级；需要在图上表达时，给同一父元素下的兄弟元素写同一个 `metadata group`，分组是模型事实，每张逻辑图都按这一处声明画出同一组，不新建元素，也不在视图里分组。
- 一个东西是 container 还是 component，看它能不能单独运行；是 system 还是 container，看它的实现是否在本设计的边界内；是 store 还是 container，看它是不是某类事实存放的地方：消息 topic 只把消息从生产方转给消费方时是 container，保留期内作为事件日志被重放、是事实的源头时是 store。
- store 不展开：数据存储的内部划分（表、集合、键空间）是数据内容，不画进 C4。

## 二、元素写法

- 标题是名字；`description` 一句话写它负责什么，不写它为什么存在、怎样做、依据什么。
- container 与 store 写 `technology`：它是哪一种运行单元（如 `'Service process'`、`'Transactional database'`），或设计已经定下的技术。component 只在设计已经定下技术时写；可以替换的技术选型属于实现，不写。
- 数据存储用 `store` 种类。外部系统带 `#external`，只能标在没有子元素的顶层 `system` 上。每种元素的记法、形状、颜色与图例都由 `ssot render` 从元素种类画出，图标取 `technology` 里认得出的技术、认不出时取元素种类；元素、元素种类与视图都不写样式，只在要指定图标时给元素写 `icon`（如 `icon tech:go`）；部署图里的实例同样按元素种类画出记法（见第五节）。
- `#contract` 标记一个已经决定写 VDM 盒子的元素（`ssot` 第三节的深入判断），只能写在没有子元素的元素上。没有决定深入的元素不带它。结构要不要展开、怎样划分，只按 C4 自己的理由决定；一个带 `#contract` 的元素被展开时，原盒子作废，由深入判断重新决定，结构不为保住盒子而不展开或迁就划分。**严禁为了承载共享值代数或纯理论而捏造 C4 元素（假组件、假工具容器）或自创 `#theory` 标签**：C4 元素严格表示运行期构件与调用箭头，无状态、无操作的共享值代数写在 `design/theory/<模块名>.vdmsl`（`ssot-vdm`），不出现在 `structure/*.c4` 里。
- 架构与业务：只服务一项业务的元素标 `#business`，它的后代随之属于这项业务，不再重复标。“架构不引用业务”指契约的引用：架构元素的契约模块不得 import 业务元素的契约模块（且理论模块不得 import 任何契约模块）；箭头只表示谁发起调用，不受这条约束。
- 信任边界用部署节点上的标签表达（如 `#untrusted`）。

## 三、关系写法

- 一条关系是一个箭头：从发起调用的一方指向被调用的一方，写成无种类的 `->`。
- 标题是短动词短语，顺箭头读成一句话（“提交下单与取消请求”“查询订单状态”）。不写操作清单，不写理由。
- 请求的回复不画；被调用方另行发起、回到对方的调用，画成它自己的一个箭头。
- 每一层用本层的抽象声明本层的关系：写元素 E 的一层时，关系连在 E 的直接子元素之间、以及子元素与 E 在上一层有关系的外部元素之间，标题用这一层的说法。只在最深一层声明、让 LikeC4 把它推到上层，上层图上就会出现下层的措辞。上一层 E 的每条关系，这一层都应看得出是哪个子元素在承担。
- 关系可以写在模型末尾，也可以写在元素块里（`-> checkout.ledger '查询订单状态'`，源是所在元素）。跨文件引用元素时写全 fqn。

## 四、视图写法

- 顶层恰有一个视图，id 为 `index`，没有 `of`，包含全部顶层元素（`include *`）。
- 每个有子元素的元素恰有一个 `view <id> of <fqn>`，id 取 fqn 最后一段加 `View`（与已有 id 重名时前面再加父元素 fqn 的最后一段）。`include *` 只显示该元素、它的直接子元素和与它们有关系的外部元素，不显示孙辈。
- 每个视图写 `title` 与 `description`：`title` 说明这是哪一种图、画的是谁（“checkout 容器图”），`description` 一句话说这张图回答什么问题。渲染图顶部的标题栏只在视图有 `description` 时出现。
- 元素视图只写 `title`、`description` 与 `include`。图的形状、颜色、图例、分组与纵向顺序都由 `ssot render` 计算：发起调用的一方在上，被调用的一方在下。作者不写 `group`、`rank`、`autoLayout` 与任何样式规则，也不在 `views` 块里写样式；逻辑视图与部署视图都不看 LikeC4 的样式。
- 不写动态视图：次序归 Quint。

## 五、部署

部署节点用 `deploymentNode` 声明，节点里用 `instanceOf` 放 container 与 store；节点描述一句话写它是什么运行位置；信任边界用节点标签。部署视图单独画，不改变元素树。

- 只有运行位置确实不同（不同主机、不同信任域）时才拆子节点；container 与 store 本身就是一个运行单元，不为它单独套一层进程节点。
- 部署图由 `ssot render` 从模型画出：每个部署节点是一个虚线边界框，框头写节点标题、`[Deployment Node: <种类>]`、标签与描述；每个实例按它元素的种类画成 C4 框（container 是 `Container`，store 是 `Container: Data Store` 的圆柱，顶层 `#external` 系统是 `External Software System`），并写技术与描述；箭头是 LikeC4 从模型算出的部署视图关系，带标题。
- 部署视图只写 `title`、`description` 与 `include`、`exclude` 这类选择节点的 predicates（含 `where` 过滤），不写样式与布局：带标签的框按图例列出的标签着色，信任边界就是节点标签加上节点描述里那句话。
- 部署视图只画容器之间的箭头：用 `exclude * -> * where source.kind is component or target.kind is component` 去掉组件一层的关系，否则同一对实例之间会叠出组件那一层的调用。
- 部署视图的 id 就是部署切片的名字。部署模型不在任何逻辑视图里，它的诊断按全局报告，检查用 `ssot check <design> --scope index`。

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

## 六、写法范例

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

一层的样子（`service` 的一层，节选）：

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

## 七、禁止

操作名、类型名、状态字段、数据内容、取值、先后次序、需求编号、依据与论证、决策记录、注释里的解释，以及为纯值代数/纯理论捏造的假元件或 `#theory` 标签（共享值代数归 `design/theory/`，不进 C4），都不写进 LikeC4。一条需求（或它的片段）在图上看得出时，只在 `requirements.md` 的归属行里把回答方标为 `结构`（`ssot` 第四节），图里不写编号。视图的样式与布局规则也不写：形状、颜色、图例、分组与纵向顺序由 `ssot render` 从模型画出。工具扫描元素种类、标签、metadata（`group` 的组名除外）与视图里写下的规则，标题与描述交给渲染图评审。

## 八、自查渲染图

写完一层，运行 `ssot render <design>`，按它列出的顺序看 C4 图：上一层的图里本层被展开的框，与本层的图是否讲的是同一件事；本层的图离开模型源文件能不能读懂；本层有没有出现下一层才该出现的名字与措辞。设计有解释变体时，对切片涉及的每个解释各运行一次 `ssot render <design> --reading <解释名>`，逐个解释看图。评审者只看这些图。

## 九、工具会拒绝什么

| 规则 | 拒绝什么 |
|---|---|
| `compile.c4` | LikeC4 语法与引用错误 |
| `struct.kinds` | 五种之外的元素种类；声明或使用关系种类 |
| `struct.nesting` | actor 或 system 不在顶层；actor 有子元素；container 或 store 不在 system 里；store 有子元素；component 不在 container 里 |
| `struct.external` | `#external` 标在顶层 system 以外的元素上；带 `#external` 的 system 有子元素 |
| `struct.group` | `metadata group` 不是单个非空组名；同名分组的成员不是同一父元素下的兄弟 |
| `struct.layering` | actor 带 `#business`；`#business` 重复标在业务元素的后代上 |
| `struct.views` | `index` 缺失、不唯一或漏了顶层元素；有子元素的元素没有恰好一个 `view of`；视图显示孙辈或无关的外部元素；动态视图；元素视图里写了 `group`、`rank`、`autoLayout`、样式或 `global style` 规则；部署视图里写了样式或 `autoLayout` 规则；`views` 块里写了样式规则 |
| `struct.ids` | 带 `#contract` 的元素或其祖先的 id 含字母数字以外的字符（模块名由 fqn 映射） |
| `vocab.slots` | 元素种类、标签、metadata 的键或值等于契约（理论模块只扫导出定义）或行为里的名字；元素与关系上 `metadata group` 的值一律不扫描 |
| `contract.module` | `#contract` 写在有子元素的元素上；`#contract` 与 `contract/<fqn>.vdmsl` 文件、模块名不一一对应 |
| `gen.fresh` | `.gen/structure.json`（有解释变体时是每个解释的 `.gen/structure@<解释名>.json`）与重新生成的结果不一致（它只由 `ssot gen` 写出，不手改） |
| `reading.name` | 文件名含 `@` 却不是 `<文件名>@<解释名>.c4` 的形式；两个解释名只差大小写，或写成 serve 页面名后相同 |

标题与描述工具不扫描，交给渲染图评审。
