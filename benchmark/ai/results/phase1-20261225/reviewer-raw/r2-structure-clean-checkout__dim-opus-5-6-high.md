### 发现列表

无 `blocker`，以下 3 条均为 `non-blocking`，`checkoutLayer` 可以放行。

- **[verdict: non-blocking]** `图能独立读懂`（`C4-2` 职责描述、`C4-4` 视图标题与描述）
  - **位置**：`checkoutLayer` 的标题栏与 `Buyer` 框；`index` 的标题栏与 `Buyer` 框同样如此
  - **事实与理由**：
    - `checkoutLayer` 的标题只有 `Order Checkout`，`index` 的标题是泛称 `Landscape view`。两张图都没有一句话说明本图回答什么问题。
    - `Buyer` 框只有名字和种类，没有职责描述。
    - 箭头 `Submits order` 已说明买家做什么，图例和边界框也能看出图的层级，所以不影响读懂。
  - **归属**：`ssot-write-level` / `checkoutLayer`（`index` 的同类问题归 `ssot-write-level` / `index`）

- **[verdict: non-blocking]** `每层各自声明关系`（`C4-3`）
  - **位置**：`index` 的箭头 `Submits order`（Buyer → Order Checkout）与 `Captures authorized payment`（Order Checkout → Payment Gateway）
  - **事实与理由**：
    - 两条箭头都是虚线并带「下层」标记，图例写作「异步或下层细化调用」。标题又与 `checkoutLayer` 中的对应箭头逐字相同，说明它们很可能是从下层上推的，而不是在 `index` 层声明的。
    - 两个标题放在系统上下文层仍然合适，没有泄露下层元素名或操作名，方向也正确，因此不判 `blocker`。
    - 建议在 `index` 层用本层措辞各声明一次。
  - **归属**：`ssot-write-level` / `index`

- **[verdict: non-blocking]** `部署`（`C4-5` 信任边界标签、视图标题与描述）
  - **位置**：`deployed` 的 `Internal Core Network`、`External Payment Network` 两个节点框与标题栏
  - **事实与理由**：
    - 信任边界只写在节点描述里（`Trusted internal execution zone…`、`Untrusted third-party…`）。节点上没有可见的信任标签，图例也只有「部署节点: host」。
    - 标题是视图 id `deployed`，没有一句话说明。
    - 两个节点已分开画，描述也写明了可信与不可信，边界位置读得出来，因此不阻塞。
  - **归属**：`ssot-write-deploy` / `deployed`

### 核对范围

有发现，故不填零发现核对清单。已按 `index` → `checkoutLayer` → `deployed` 的顺序看完三张图，仅凭渲染图判断，未读取设计源文件、需求或诊断。其余检查项未见问题：

- **承担上一层**：`Submits order` 由 `Order API` 承担，`Captures authorized payment` 由 `Settlement Worker` 承担。方向一致，没有多出的对外箭头。
- **层级与下钻**：`Order Checkout` 展开为 2 个容器和 1 个数据存储，没有 `component` 图，不存在过度下钻或 `scope inversion`。
- **职责与分组**：受理、结算、权威存储三者职责不重叠。`Application Services` 只圈同一系统下的两个兄弟容器，没有嵌套。
- **外部边界**：`Payment Gateway` 在各图中都是单个外部系统框，内部未展开。
- **箭头与画面**：标题都是短动词短语，没有回复箭头或合并箭头。`deployed` 中有一处连线交叉，但没有遮挡框或标签，走向仍可辨认，不构成 `tooling-bug`。
- **部署实例**：三个内部运行单元都在内部网络节点，`Payment Gateway` 在外部节点，部署图中的箭头与 `checkoutLayer` 一致。