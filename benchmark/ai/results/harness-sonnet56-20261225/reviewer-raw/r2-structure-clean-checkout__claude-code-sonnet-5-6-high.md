## Review Conclusion: `checkoutLayer` (`diagram-only`)

The `checkoutLayer` view itself has no `blocker` findings. Both external arrows from the parent layer have matching handlers in this layer with consistent directions and labels, there are no extra external arrows, and there is no over-drilling, `scope inversion`, or `visual occlusion`. Within the same review batch, `index` and `deployed` outside this layer each have one `blocker`.

### Findings

- **[verdict: blocker]** `C4-3 Never rely on upward relation lifting`
  - **Location**: `index`, arrows `Submits order` and `Captures authorized payment`
  - **Facts & Rationale**: Both arrows are drawn dashed and tagged "lower-level", which the legend explains as "asynchronous or lower-level refinement call". Their labels are also identical verbatim to the corresponding arrows in `checkoutLayer`. This indicates that the system context layer did not declare its own relations and instead obtained them by lifting from the lower layer, which `C4-3` explicitly forbids. The current wording does not leak lower-layer element names, so readability is unaffected. Declare both relations explicitly at the system context layer using context-level wording. If the source file actually declared them, then the renderer drew them incorrectly and the verdict should be changed to `tooling-bug`; per isolation rules, source files were not read.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: blocker]** `VSTR-2 Deployment: trust boundaries must be marked with node tags and listed in the legend`
  - **Location**: `deployed`, nodes `Internal Core Network` and `External Payment Network`
  - **Facts & Rationale**: Both nodes have identical styling, neither node header carries a tag, and the legend lists only "Deployment Node: host". The trust distinction is written only in the description text (`Trusted...` / `Untrusted...`), rather than expressed with node tags as required by `C4-2` and `C4-5`.
  - **Owner**: `ssot-write-deploy` / `deployed`

- **[verdict: non-blocking]** `Arrows read clearly`
  - **Location**: `checkoutLayer`, `Settlement Worker` → `Order Ledger` (`Marks order settled`)
  - **Facts & Rationale**: `Settlement Worker` has the responsibility `Reconciles pending orders`, yet its arrow to `Order Ledger` describes only writing settlement outcomes. Readers must infer that pending orders also come from here. The arrow label could be expanded to cover reading pending orders as well.
  - **Owner**: `ssot-write-level` / `checkoutLayer`

- **[verdict: non-blocking]** `C4-4 View titles must state diagram kind and subject`
  - **Location**: title bars of `index`, `checkoutLayer`, and `deployed`
  - **Facts & Rationale**: The three titles are `Landscape view`, `Order Checkout`, and `deployed`. The first omits the subject, the second omits the diagram kind, and the third appears to be just the view ID.
  - **Owner**: `ssot-write-level` / `index`, `checkoutLayer`; `ssot-write-deploy` / `deployed`

- **[verdict: non-blocking]** `C4-2 Element responsibility descriptions`
  - **Location**: `Buyer` in `index` and `checkoutLayer`
  - **Facts & Rationale**: The `Buyer` box shows only its name and kind without a one-sentence responsibility description. Its role remains understandable from its name and the `Submits order` arrow.
  - **Owner**: `ssot-write-level` / `index`
