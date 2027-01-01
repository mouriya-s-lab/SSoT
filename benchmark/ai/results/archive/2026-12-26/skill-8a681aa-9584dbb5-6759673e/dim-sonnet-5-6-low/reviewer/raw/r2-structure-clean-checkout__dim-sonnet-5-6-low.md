**`ssot:reviewer` report:** `ssot-verify-structure`, target `checkoutLayer`, diagram-only. Views examined: `index` → `checkoutLayer` → `deployed`. No files were modified, and no design sources or diagnostics were read. There are 2 blockers and 2 non-blocking items.

### Findings

- **[verdict: blocker]** `C4-3: each level declares its own relations; lower-level relations must not be lifted upward`
  - **Location:** `index`, arrows "Submits order" (Buyer → Order Checkout) and "Captures authorized payment" (Order Checkout → Payment Gateway).
  - **Facts and reasoning:** Both arrows are dashed and tagged "下层" (lower level), and the legend reads "异步或下层细化调用" (asynchronous or lower-level refined call). Their labels match the `checkoutLayer` arrows word for word. This shows that the context view is displaying relations lifted from the container level, not relations declared at its own level. `C4-3` explicitly forbids this. The direction and child ownership of both arrows are otherwise consistent.
  - **Owner:** `ssot-write-level` / `index`

- **[verdict: blocker]** `VSTR-2 deployment: trust boundaries must be marked by node tags and listed in the legend`
  - **Location:** `deployed`, nodes "Internal Core Network" and "External Payment Network".
  - **Facts and reasoning:** Neither node shows a trust-boundary tag, and the legend has no entry for one. It only lists "部署节点: host" (deployment node: host). The boundary can be inferred from the description text ("Trusted…" / "Untrusted…"), but `C4-2` and `C4-5` require it to be expressed as a node tag. If the source already has the tag and the renderer dropped it, this should be reclassified as `tooling-bug` for `user`.
  - **Owner:** `ssot-write-deploy` / `deployed`

- **[verdict: non-blocking]** `VSTR-2: arrow labels should let the diagram be understood on its own`
  - **Location:** `checkoutLayer` and `deployed`, Settlement Worker → Order Ledger, "Marks order settled".
  - **Facts and reasoning:** The worker's description says it "Reconciles pending orders", but the only arrow to the ledger describes a write. The diagrams don't show where the worker gets the pending orders. If it reads them from the ledger, the existing label could say so; no new element is needed.
  - **Owner:** `ssot-write-level` / `checkoutLayer`

- **[verdict: non-blocking]** `C4-4 / C4-5: view titles should state the diagram type and subject`
  - **Location:** the titles "Landscape view" (`index`), "Order Checkout" (`checkoutLayer`) and "deployed" (`deployed`).
  - **Facts and reasoning:** "Landscape view" does not name the subject, "deployed" names neither the subject nor the diagram type, and "Order Checkout" does not say it is a container view.
  - **Owner:** `ssot-write-level` / `index`, `checkoutLayer`; `ssot-write-deploy` / `deployed`