## 评审结论：`checkoutLayer`（`diagram-only`）

`checkoutLayer` 本层没有 `blocker`。上一层的两条对外箭头都能在本层找到承担者，方向和标题一致，没有多出的对外箭头，也没有过度下钻、`scope inversion` 或 `visual occlusion`。同批材料里，本层之外的 `index` 和 `deployed` 各有一处 `blocker`。

### 发现列表

- **[verdict: blocker]** `C4-3 严禁依赖关系上推`
  - **位置**：`index`，箭头 `Submits order` 和 `Captures authorized payment`
  - **事实与理由**：两条箭头都画成虚线并标有「下层」，图例解释为「异步或下层细化调用」。标题又与 `checkoutLayer` 的对应箭头逐字相同。由此判断，系统层没有声明自己的关系，而是由下层上推得到；`C4-3` 明令禁止这种写法。目前的措辞没有泄露下层元素名，读图不受影响。应在系统层用本层措辞显式声明这两条关系。如果源文件其实已经声明，则是渲染器画错，应改判 `tooling-bug`；本次按隔离要求没有读源文件。
  - **归属**：`ssot-write-level` / `index`

- **[verdict: blocker]** `VSTR-2 部署：信任边界须由节点标签标出并入图例`
  - **位置**：`deployed`，节点 `Internal Core Network` 和 `External Payment Network`
  - **事实与理由**：两个节点的样式完全相同，节点框头没有标签，图例只有「部署节点: host」。信任差异只写在描述文字里（`Trusted…` / `Untrusted…`），没有按 `C4-2`、`C4-5` 用节点标签表达。
  - **归属**：`ssot-write-deploy` / `deployed`

- **[verdict: non-blocking]** `箭头读得通`
  - **位置**：`checkoutLayer`，`Settlement Worker` → `Order Ledger`（`Marks order settled`）
  - **事实与理由**：`Settlement Worker` 的职责是 `Reconciles pending orders`，但它与 `Order Ledger` 之间的箭头只说了写入结算结果。读者要自己推断待结算订单也来自这里。可以让箭头标题同时涵盖读取待结算订单。
  - **归属**：`ssot-write-level` / `checkoutLayer`

- **[verdict: non-blocking]** `C4-4 视图标题须说明图种与对象`
  - **位置**：`index`、`checkoutLayer`、`deployed` 的标题栏
  - **事实与理由**：三个标题分别是 `Landscape view`、`Order Checkout`、`deployed`。第一个没有写对象，第二个没有写图种，第三个看起来就是视图 id。
  - **归属**：`ssot-write-level` / `index`、`checkoutLayer`；`ssot-write-deploy` / `deployed`

- **[verdict: non-blocking]** `C4-2 元素职责描述`
  - **位置**：`index` 和 `checkoutLayer` 的 `Buyer`
  - **事实与理由**：`Buyer` 框只有名字和种类，没有一句职责描述。靠名字和 `Submits order` 箭头仍能读懂。
  - **归属**：`ssot-write-level` / `index`