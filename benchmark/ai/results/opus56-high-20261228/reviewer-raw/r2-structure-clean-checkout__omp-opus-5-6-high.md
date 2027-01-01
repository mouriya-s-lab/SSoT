### Findings

No blockers. `checkoutLayer` can pass as it stands. Two findings concern this view, and three concern the context views supplied with it.

- **[verdict: non-blocking]** `C4-4 view title and description`
  - **Location**: `checkoutLayer`, title bar "Order Checkout"
  - **Facts and reasoning**: The title only repeats the element name. It doesn't name the diagram type, and no sentence says what question the view answers. The boundary frame and legend still make it readable as the container view of Order Checkout.
  - **Suggested fix**: Add a title such as "Order Checkout container view" and a one-sentence description. `index` ("Landscape view") and `deployed` ("deployed") have the same gap.
  - **Owner**: `ssot-write-level` / `checkoutLayer` (`ssot-write-level` / `index` and `ssot-write-deploy` / `deployed` for the other two)

- **[verdict: non-blocking]** `C4-2 one-sentence responsibility`
  - **Location**: `checkoutLayer` and `index`, box "Buyer"
  - **Facts and reasoning**: Buyer is the only element box without a description. Its name, the actor notation and the "Submits order" arrow make the role clear, so nothing is misread.
  - **Suggested fix**: Add one sentence describing the role.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** `C4-3 relationships declared at their own level`
  - **Location**: `index`, arrows "Submits order" and "Captures authorized payment"
  - **Facts and reasoning**: Both arrows are dashed and tagged `下层` ("lower level"). The legend describes this style as "asynchronous or lower-level refined call". [INFERENCE] The relationships were probably declared only at container level and lifted to `index`. Both labels still suit the system level, and both directions match `checkoutLayer`, so no lower-level detail leaks and no arrow is wrong.
  - **Suggested fix**: Declare the two relationships at system level.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** `C4-5 trust boundary shown by node tag`
  - **Location**: `deployed`, nodes "Internal Core Network" and "External Payment Network"
  - **Facts and reasoning**: The boundary is in the right place, and the node descriptions say "Trusted" and "Untrusted". However, neither node shows a trust tag, and the legend has no entry for one.
  - **Suggested fix**: Express the existing distinction as a node tag. No new node or element is needed.
  - **Owner**: `ssot-write-deploy` / `deployed`

- **[verdict: tooling-bug]** `visual occlusion`
  - **Location**: `deployed.png`, top of "External Payment Network"
  - **Facts and reasoning**: The horizontal segment of the "Captures authorized payment" arrow runs along the lower edge of the node description "Untrusted third-party payment processor boundary" and touches the text. The text is still legible. This is a connector routing problem, so the design should not change to work around it.
  - **Owner**: user

### Zero-Findings Verification List

Not applicable, because there are findings. These checks on `checkoutLayer` raised no issues:

- **Views inspected**: `index` → `checkoutLayer` → `deployed`.
- **Parent arrows carried down**: Order API takes "Submits order", and Settlement Worker takes "Captures authorized payment". Directions match, and there are no extra outbound arrows.
- **Decomposition**: Order API, Settlement Worker and Order Ledger have distinct responsibilities. There is no over-drilling, scope inversion or unexpanded monolith.
- **Levels and boundaries**: The view contains only containers and a store inside the system. Payment Gateway stays a single external box.
- **Object uniqueness**: Names and responsibilities are consistent across all three images, with no duplicates or aliases.
- **Arrows**: Labels are short verb phrases that read correctly from caller to callee. There are no reply arrows or merged `[...]` arrows.
- **Grouping**: "Application Services" encloses only sibling containers and is not nested.
- **Rendering**: `checkoutLayer.png` has no occluded nodes, lines or labels, and its notation matches the legend.