### 发现列表

- **[verdict: blocker]** `VSTR-2 部署 / C4-5：信任边界须由节点标签标出并入图例`
  - **位置**：`deployed` / "External Payment Network"
  - **事实与理由**：这个节点的框头只有标题、"部署节点 · host" 和描述 "Untrusted third-party payment processor boundary"。它没有节点标签，着色与 "Internal Core Network" 相同，图例里也没有信任标签项。信任边界目前只写在描述文字里，读者能读懂，但违反了用节点标签表达信任边界的硬规则。修法是给该节点加信任标签（如 `#untrusted`），让它出现在节点和图例上。此项不要求改动 `checkoutLayer`。
  - **归属**：`ssot-write-deploy` / `deployed`

- **[verdict: non-blocking]** `C4-3 本层声明关系`
  - **位置**：`index` / "Submits order"、"Captures authorized payment"
  - **事实与理由**：两条箭头都是虚线并标 "下层"，图例释义为"异步或下层细化调用"。同名箭头在 `checkoutLayer` 是实线"调用"。[INFERENCE] 它们可能只在容器层声明、再上推到顶层，这是 C4-3 禁止的做法，但单凭图片无法确认。两条标题在上下文层读得通，没有泄露下层措辞，方向和承担者也一致，因此不判 blocker。建议写作方核对是否有上下文层声明，没有则补上。
  - **归属**：`ssot-write-level` / `index`

- **[verdict: non-blocking]** `C4-4 标题须说明图种与对象`
  - **位置**：`index`、`checkoutLayer`、`deployed` 的标题栏
  - **事实与理由**：`index` 的 "Landscape view" 没写对象，`checkoutLayer` 的 "Order Checkout" 没写图种，`deployed` 的 "deployed" 只是视图 id。建议分别改为写明"系统上下文""容器图""部署图"及对象。
  - **归属**：`ssot-write-level` / `index`、`checkoutLayer`；`ssot-write-deploy` / `deployed`

- **[verdict: non-blocking]** `C4-2 元素须有一句职责`
  - **位置**：`index`、`checkoutLayer` / "Buyer"
  - **事实与理由**：框内只有名字和"角色"，没有职责描述。结合 "Submits order" 箭头仍能读懂。
  - **归属**：`ssot-write-level` / `index`

**切片结论**：目标 `checkoutLayer` 除标题和 "Buyer" 描述两条非阻塞建议外，没有发现问题。唯一的 blocker 在 `deployed`。

- **已看视图**：`index`、`checkoutLayer`、`deployed`。
- **已核对**：
  - `index` 中指向和来自 "Order Checkout" 的两条箭头，在 `checkoutLayer` 分别由 "Order API" 和 "Settlement Worker" 承担，方向一致，没有多出的对外箭头。
  - 没有过度下钻或 `scope inversion`。
  - "Application Services" 分组只圈同级容器。
  - 三张图未见节点或标签遮挡。
- **检查范围**：只依据三张渲染图和 skill 手册做静态看图评审，未读设计源文件，未运行检查器，未修改任何文件。