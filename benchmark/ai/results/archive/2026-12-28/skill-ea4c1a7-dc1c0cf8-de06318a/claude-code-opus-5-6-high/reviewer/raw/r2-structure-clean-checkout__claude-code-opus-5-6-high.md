评审结论：`checkoutLayer` 没有 `blocker`，可以放行。下面 1 条 `tooling-bug` 和 3 条 `non-blocking` 都不要求返工，其中只有标题和描述那条涉及 `checkoutLayer` 本身。

### Findings

- **[verdict: tooling-bug]** `visual occlusion`（`VSTR-3`、`C4-7`）
  - **Location**: `deployed` / `deployed.png`，`External Payment Network` 框顶部，原图约 x 800–1065、y 1590
  - **Facts & Rationale**: `Captures authorized payment` 箭头的水平段紧贴节点描述 "Untrusted third-party payment processor boundary" 的下沿，压到了 "third-party" 等词的字母下伸部分。文字仍可辨认，箭头的起点、终点和方向也清楚。这是渲染布线问题，不应为此改动设计。
  - **Owner**: `user`

- **[verdict: non-blocking]** Deployment：信任边界应由图例列出的节点标签表达（`VSTR-2`、`C4-2`）
  - **Location**: `deployed`，`Internal Core Network` 与 `External Payment Network` 的节点头部及图例
  - **Facts & Rationale**: 两个节点头部只显示"部署节点 · host"，图例里也没有信任标签。信任差异只写在描述文字里（"Trusted internal…"、"Untrusted third-party…"）。两个节点已经分开，边界能读懂，所以不阻断。补上 `#untrusted` 之类的节点标签即可。
  - **Owner**: `ssot-write-deploy` / `deployed`

- **[verdict: non-blocking]** Arrows：关系应在所属层级声明（`C4-3`）
  - **Location**: `index`，`Submits order` 与 `Captures authorized payment`
  - **Facts & Rationale**: 两条箭头都是虚线并带"下层"标记，图例写作"异步或下层细化调用"。这说明它们很可能是从容器层上提的，没有在系统层单独声明；只看图无法确认源码写法。两处措辞都适合系统层，没有泄漏下层内容，方向也与 `checkoutLayer` 一致，所以不阻断。
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** Self-contained legibility：标题与角色描述（`C4-2`、`C4-4`）
  - **Location**: `index` 标题 "Landscape view" 和 `Buyer` 框；`checkoutLayer` 标题 "Order Checkout"；`deployed` 标题 "deployed"
  - **Facts & Rationale**: 三个标题都没有同时写出主题和图的类型，`Buyer` 框没有一句话职责描述。不过图例、边界框和 `Submits order` 箭头已足以让人读懂，这只是可读性建议。
  - **Owner**: `ssot-write-level` / `index`（标题与 `Buyer`）；`ssot-write-level` / `checkoutLayer`（标题）；`ssot-write-deploy` / `deployed`（标题）

### 已检查且未发现问题的项目

因为有 findings，模板中的 Zero-Findings Verification List 不适用。以下是对 `index`、`checkoutLayer`、`deployed` 三张图的核对结果：

- **父层箭头守恒**：`Submits order` 落到 `Order API`，`Captures authorized payment` 由 `Settlement Worker` 发出。两者方向一致，没有多出无归属的外部箭头。
- **分层与边界**：`checkoutLayer` 只展开到 `container` 和数据存储，没有过度下钻，也没有 `scope inversion`。`Payment Gateway` 始终是单个外部系统框。
- **职责划分**：接单、结算和权威存储三项职责互不重叠。
- **箭头**：都是沿调用方向的动词短语，没有应答箭头，也没有折叠的 `[...]`。
- **分组**：`Application Services` 只框住同属一个父元素的两个应用容器，没有嵌套。
- **对象唯一性**：各视图中同名元素的类型和描述一致，没有重复实体。
- **部署**：三个内部实例和外部网关的运行位置都清楚可见。
- **有意留白**：没有要求细化未指定的机制，也没有要求增加日志、监控、缓存或认证等设施。

`ssot` 系列 skill 没有注册到本会话，我是从 `/home/mouriya/work/ssot-bench/home/.agents/skills/` 直接读取的。评审只依据三张 PNG，没有读取任何设计源文件，也没有修改文件。