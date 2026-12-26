### Findings

The target view `checkoutLayer` has **no blockers**; all 4 items below are `non-blocking`.

- **[verdict: non-blocking]** `VSTR-2 Arrows / Self-contained legibility`
  - **Location**: `checkoutLayer`, box `Settlement Worker`, arrow `Marks order settled`
  - **Facts & Rationale**: The box's responsibility is to reconcile "pending orders", yet its only arrow to `Order Ledger` says only "Marks order settled"; the diagram does not show where it obtains pending orders. If it queries them from the ledger, expand the arrow label to cover reading as well, or add a separate query arrow.
  - **Owner**: `ssot-write-level` / `checkoutLayer`

- **[verdict: non-blocking]** `C4-4 View titles / Self-contained legibility`
  - **Location**: `checkoutLayer` title `Order Checkout`; context view `index` title `Landscape view`
  - **Facts & Rationale**: Neither title states both the diagram kind and subject. `checkoutLayer` could be titled "Order Checkout Container Diagram" and `index` could be titled "System Context". The legend and boundary frame still make the layer legible, so this is non-blocking.
  - **Owner**: `ssot-write-level` / `checkoutLayer`; `ssot-write-level` / `index`

- **[verdict: non-blocking]** `VSTR-2 Self-contained legibility`
  - **Location**: `index`, `checkoutLayer`, box `Buyer`
  - **Facts & Rationale**: The box displays only its name and kind with no one-sentence responsibility description. The `Submits order` arrow already communicates its role, so adding a sentence is only a suggestion.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** `VSTR-2 Deployment: trust boundaries marked with node tags and listed in the legend` (observation outside target view)
  - **Location**: `deployed`, nodes `Internal Core Network`, `External Payment Network`, and legend
  - **Facts & Rationale**: Trust vs. untrusted status appears only in the node description text. Node headers show no trust tag, and the legend lists only `Deployment Node: host`. From the image alone, it is impossible to tell whether the model omitted the tag or the renderer failed to draw it. This does not affect the `checkoutLayer` conclusion; re-evaluate severity when reviewing the `deployed` slice separately, where it may be a blocker under that check item.
  - **Owner**: `ssot-write-deploy` / `deployed`

### Verified Items for `checkoutLayer`
Inspected `index`, `checkoutLayer`, and `deployed` in order:

- **Parent arrow conservation**: `Submits order` is handled by `Order API`, and `Captures authorized payment` is handled by `Settlement Worker`. Directions match `index` with no extra external arrows.
- **Hierarchy and partitioning**: The diagram contains two containers and one data store with non-overlapping responsibilities and no over-drilling or `scope inversion`.
- **External boundaries**: `Payment Gateway` is a single external system box.
- **Grouping**: `Application Services` encloses only the two sibling containers.
- **Legibility**: Title bar and legend are present, with no node, edge, or label `visual occlusion`.
