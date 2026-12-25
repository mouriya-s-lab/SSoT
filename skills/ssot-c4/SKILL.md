---
name: ssot-c4
description: "SSoT 结构载体（LikeC4）：C4 五种元素与层级、SuD scoping、元素与关系写法、逻辑与部署视图、禁用项与渲染图判断。写评 LikeC4 切片时与操作 skill 同读，先读 ssot。"
hide: true
---

# ssot-c4：LikeC4 结构载体手册

源文件位于 `<design>/structure/*.c4`；完整范例见 [`structure/checkout.c4`](../ssot/references/example/design/structure/checkout.c4)；`precisification` 变体写为 `structure/<文件名>@<precisification>.c4`（`READ-1`）。

## C4-0 安全红线与禁止项

> [!WARNING]
> 1. **禁止写入下层与非结构内容**：严禁在 LikeC4 中写操作名、类型名、`state field`、数据内容、取值、先后次序、需求编号（`REQ-*`）、依据与论证、决策记录及注释解释。
> 2. **禁止捏造理论元件**：严禁为共享值代数捏造假组件、假工具容器或自创 `#theory` 标签；共享值代数归 `design/theory/<M>.vdmsl`（见 `ssot-vdm`），不进 `structure/*.c4`。
> 3. **禁止视图样式与布局规则**：严禁在视图或 `views` 块内写 `group`、`rank`、`autoLayout`、`style` 或 `global style`；形状、颜色、图例、分组与纵向顺序均由 `ssot render` 从模型计算。
> 4. **禁止动态视图**：LikeC4 不表达执行次序，时序行为归 Quint `behavior module`。
> 5. **一个对象只声明一次**：真实对象只在它运行或归属的 `system` 内声明一次，其他视图以 FQN 引用同一元素；严禁另建副本、替身、改名孪生或占位元素。`ssot check` 查不出重复，写作与评审须核对。

- 需求或其片段在结构图上可见时，仅在 `requirements.md` 将 `allocation target` 标为 `structure`。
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
- **被插入的外部宿主**：己方部件载入他方进程内运行（如插件、扩展、内核模块）时，宿主仍是带 `#external` 的顶层 `system`，己方部件声明在宿主内它所运行的位置并标 `#owned`。宿主只展开到己方部件与它们实际接入的部件；既无 `#owned` 部件、也无己方元素直接连到其部件的外部系统只能是一个框。
- **只拥有插件的设计**：SuD 就是宿主内的全部 `#owned` 部件，不属 `scope inversion`，不另建一个收纳插件的 `system`；严禁为展开宿主而去掉 `#external`。
- **兄弟分组**：子系统、分层、角色、团队等划分不是元素层级；需要在图上表达时，才给同一父元素下的兄弟元素写同一 `metadata group`。分组是模型事实，每张逻辑图按该处声明绘制，不新建元素，不在视图里分组。
- **边界判定**：能否单独运行区分 `container` 与 `component`；实现是否在本设计边界内区分 `system` 与 `container`；是否为 `source-of-truth store` 区分 `store` 与 `container`（仅转递消息的 topic 为 `container`，保留期内作事件日志重放的 topic 为 `store`）。
- **`store` 不展开**：表、集合、键空间等存储内部划分属于数据内容，不画进 C4。

## C4-2 元素写法

- **标题与职责**：标题是名字；`description` 用一句话写它负责什么，供 `diagram-only review` 独立读懂，不写存在理由、做法、依据或源码路径清单；源码锚点只在 `C4-8` 模式下写入 `metadata codeRef`。
- **`technology`**：`container` 与 `store` 须写 `technology`（运行单元类型如 `'Service process'`、`'Transactional database'`，或已定技术）；`component` 仅在技术已定下时写，可替换选型属实现不写。
- **`#external` 与 `#owned`**：`#external` 只标在顶层 `system` 上，其部件自动按外部元素绘制，不标 `#contract` 与 `metadata codeRef`。外部系统内归本设计所有的 `container`、`store`、`component` 标 `#owned`：按己方元素绘制，可标 `#contract` 与 `codeRef`；后代自动继承，不重复标。
- **图标**：记法、形状、颜色与图例由 `ssot render` 按元素种类绘制，图标取可识别的 `technology` 否则取元素种类；元素、种类与视图均不写样式，仅在显式指定图标时写 `icon`（如 `icon tech:go`）。
- **`icon` 合法性**：`icon` 只写支持图标集 `tech`、`bootstrap`、`aws`、`azure`、`gcp` 内的 `<集>:<名>` 或 http(s) 图片地址；图标集不受支持且非 http(s) 地址，或图标不存在时，`ssot check` 报 `compile.c4` error。
- **`#contract`**：仅标记通过 `formalization admission criteria` 并决定写 `contract module` 的无子元素底层元素。结构是否展开、怎样划分只按 C4 理由决定；带 `#contract` 的元素被展开时，原 `contract module` 走 `deletion path` 并重新判断，不为保住契约迁就结构。
- **`#business`**：仅服务一项业务的元素标 `#business`，其后代自动继承，不重复标。
- **信任边界**：在部署节点上用标签（如 `#untrusted`）表达，不在逻辑元素上另造边界框。

## C4-3 关系写法

> [!CAUTION]
> 严禁只在最深层声明关系让 LikeC4 上推到上层：上推会把下层措辞泄露到上层视图。

- **无种类箭头**：每条关系写成无种类的 `->`，从发起调用方指向被调用方；不声明也不使用关系种类。
- **短动词短语**：关系标题写短动词短语，顺箭头读成一句完整的话（如「提交下单与取消请求」「查询订单状态」）；不写操作清单与理由。
- **不画回复**：请求的回复不画成箭头；被调用方另行发起、回到对方的反向调用画成独立箭头。
- **本层抽象**：写元素 `E` 的一层时，用本层措辞在 `E` 的直接子元素之间、以及子元素与 `E` 在上一层有关系的外部元素之间声明关系。
- **连到外部宿主的部件**：跨宿主边界的关系，在容器层连到对方的 `container`/`store`，在组件层连到对方实际接入的 `component`（对方未展开到组件时连 `container`）；每层各用本层措辞声明，不只连宿主的顶层框。
- **写法位置与 FQN**：关系可写在 `model` 末尾，也可写在元素块内（如 `-> checkout.ledger '查询订单状态'`，源为所在元素）；跨文件引用元素须写全 FQN。

## C4-4 逻辑视图写法

- **唯一顶层视图**：顶层恰有一个 `view index`（无 `of`），用 `include *` 包含全部顶层元素。
- **逐层展开视图**：每个有子元素的元素至少有一个 `view <id> of <fqn>`；`id` 取 FQN 最后一段加 `View`（重名时前加父元素 FQN 最后一段），有多个时各在 `View` 前加主题词。`include *` 显示该元素、其直接子元素及与其有关系的外部元素，不显示孙辈，并把对方系统内的端点上提成顶层框。
- **连线上限**：一张图画出的关系超过 30 条（`struct.view-size`），说明太多独立的层次画进了一张图，是设计错误，不是排版问题；按 `READ-6` 拆分。拆法有两种：
  - 职责混杂或层级不清：重新划分系统的组成部分。`index` 唯一，只能用这种。
  - 划分正确，但子元素分成彼此少有关系的几组：同一元素画多张主题视图；部署视图同样可拆成多张。
- **主题视图**：`include *` 后 `exclude` 本图不讲的直接子元素，只与它们有关系的外部元素随之消失。同一元素的全部视图合起来须画出每个直接子元素及其每条关系，相互有关系的两个子元素至少同在一张图里。
- **范围外元素只作引用**：因对象只声明一次（`C4-0`），`view … of E` 不展开 `E` 之外的元素，只显示其所属 `system`，点开即到它自己的视图；图中每条关系至少一端是 `E` 的子元素。`index` 与部署视图不受此限。
- **列出对方部件**：子元素连到外部宿主的部件时，在 `include *` 后逐个列出这些部件，使箭头落在部件上：`system` 的容器图只列 `container`/`store`，`container` 的组件图可列 `component` 或 `container`。列出后须先去掉全部关系，再取回子元素的关系；末行只用于主题视图：
  ```text
  include *, omp.main, omp.configDir
  exclude * -> *
  include -> console.* ->
  exclude console.sync
  ```
- **标题与描述**：每个视图须写 `title`（说明图种与对象，如「checkout 容器图」）与一句话 `description`（说明本图回答什么问题）。渲染图顶部标题栏仅在视图含 `description` 时显示。
- **仅写声明内容**：元素视图只写 `title`、`description` 与上述形式的 `include`/`exclude`。

## C4-5 部署模型与部署视图

- **节点与实例**：用 `deploymentNode` 声明运行位置，用一句话 `description` 说明该运行位置，用节点标签表达信任边界。节点内用 `instanceOf` 放入 `container`、`store`（含 `#owned` 部件）以及顶层 `#external` `system`；部署视图单独绘制，不改变逻辑元素树。
- **拆分粒度**：仅在运行位置确实不同（不同主机、不同信任域）时拆分子节点；`container` 与 `store` 本身即运行单元，不为单个实例套一层进程节点。
- **渲染样式**：`ssot render` 将部署节点画为虚线边界框，带标签节点按图例着色；实例按元素种类画，箭头由模型关系算出。
- **视图规则**：部署视图只写 `title`、`description` 与 `include`/`exclude` 选择 predicates（含 `where` 过滤）。
- **排除组件关系**：部署视图只画容器级连线，须写 `exclude * -> * where source.kind is component or target.kind is component`，避免同对实例间叠加组件层箭头。
- **切片检查**：部署视图 `id` 即部署切片 `target`；部署模型不在任何逻辑视图内，诊断按全局报告。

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
omp = system 'omp 宿主' {
  #external
  description '把插件载入自身进程的代理宿主'
  main = container 'omp 主进程' {
    technology 'Bun 进程'
    description '运行会话并在进程内驱动插件'
    events = component '会话事件' {
      description '向已载入的插件派发会话事件'
    }
    journal = component '笔记插件' {
      #owned
      description '在会话中记录并取回笔记'
    }
  }
}
console = system '笔记台' {
  description '让用户在会话之外整理笔记'
  web = container '笔记台服务' {
    technology 'Service process'
    description '展示笔记并接受整理请求'
  }
}

console -> omp '读写笔记'
console.web -> omp.main '读写笔记'
omp.main.events -> omp.main.journal '派发会话事件'
console.web -> omp.main.journal '读写笔记'

view consoleView of console {
  title '笔记台容器图'
  description '笔记台的运行单元接入宿主的哪个部件'
  include *, omp.main
}
view mainView of omp.main {
  title 'omp 主进程组件图'
  description '笔记插件接入主进程的哪个部件，谁访问它'
  include *, console.web
}
```

## C4-7 看图判断

工具不扫描标题与 `description`，也不判断拆分是否合理，写作自查与 `diagram-only review` 都按渲染图逐项判断：

- 上层被展开的框与本层图讲的是同一件事，父层箭头均在本层（含同一元素的其他视图）找到承担者。
- 脱离 `.c4` 源文件即可独立读懂每个框与每条箭头，无节点/连线/分组框/标签 `visual occlusion`。
- 没有把常规 CRUD 分层（Controller/Service/DAO）、薄转发包装或单文件/函数步骤拆成 `component`。
- 没有 `scope inversion`，也没有把承载核心 `architectural locus` 的单体主 `container` 留成 `unexpanded monolith black-box`。

带 `#contract` 的元素及其祖先的 `id` 只含字母数字（模块名由 FQN 映射）。元素、标签与 `metadata` 不得借用契约、理论导出或行为定义的名字；`metadata group` 与 `metadata codeRef` 的值不受此限。

## C4-8 `mechanism-boundary mode`（`defense-in-depth handoff`）

> [!CAUTION]
> 本模式与默认领域架构模式（`C4-1`..`C4-6`）互斥，仅由用户在运行时、agent harness、编译器、类型系统或深层存量机制分析中显式选用；严禁在同一设计目录或同一系统子树内混用两套拆分口径。

本模式保留 `C4-0`..`C4-5` 与 `C4-7` 的全部规则，仅在以下五点特化口径：

| 维度 | 默认：领域架构模式 | 显式选用：`mechanism-boundary mode` |
|---|---|---|
| 顶层 `index` 范围 | 全系统上下文（全部直接交互的人与外部系统） | 有界机制闭包：仅收入当前机制与信任边界内的 `actor`、本 `system` 与直接关联 `#external`，并在 `index` 的 `description` 写明边界口径 |
| 默认展开深度 | 上下文 + 容器两层，`component` 仅按需 | 允许直接展开机制关键容器到 `component` 层以看清跨边界 `defense-in-depth handoff`；无机制争议的常规容器仍停在容器层 |
| `component` 与分组轴 | 业务功能块、子系统或团队 | 允许按宿主类型系统、编译期门禁、运行时协议、并发或安全机制切分；每框必须拥有独立职责、清晰接口或独立不变量，严禁一文件一框、照抄目录树或按函数/步骤切框 |
| 静态门禁 `#contract` | 常见于业务服务、账本与通道叶元素 | 编译期静态类型门禁、校验器、结构化编解码边界等无子元素 `component` 经 `formalization admission criteria`（`SSOT-1`）后可标 `#contract`，与运行时内核契约呈现分层 `defense-in-depth handoff` |
| 源码锚点 | 不写源码路径 | 允许在己方（含 `#owned`）的 `system`/`container`/`store`/`component` 上声明 `metadata codeRef`（单路径字符串或非空列表）；不写入 `description`，由工作台检查器展示且免 `struct.vocab-leak` 值扫描 |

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
