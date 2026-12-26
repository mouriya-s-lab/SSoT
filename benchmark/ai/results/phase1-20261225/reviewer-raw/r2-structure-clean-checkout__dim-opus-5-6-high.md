### Findings

No `blocker` findings; all 3 findings below are `non-blocking`, so `checkoutLayer` may proceed.

- **[verdict: non-blocking]** `Self-contained legibility` (`C4-2` responsibility description, `C4-4` view title and description)
  - **Location**: title bar and `Buyer` box of `checkoutLayer`; same on the title bar and `Buyer` box of `index`
  - **Facts & Rationale**:
    - `checkoutLayer`'s title is only `Order Checkout`, and `index`'s title is the generic `Landscape view`. Neither diagram has a one-sentence description stating what question it answers.
    - The `Buyer` box shows only name and kind, with no responsibility description.
    - The arrow `Submits order` already communicates what the buyer does, and the legend and boundary frames make the diagram level clear, so standalone readability is not blocked.
  - **Owner**: `ssot-write-level` / `checkoutLayer` (the matching issue on `index` belongs to `ssot-write-level` / `index`)

- **[verdict: non-blocking]** `Per-layer relation declaration` (`C4-3`)
  - **Location**: arrows `Submits order` (`Buyer` -> `Order Checkout`) and `Captures authorized payment` (`Order Checkout` -> `Payment Gateway`) in `index`
  - **Facts & Rationale**:
    - Both arrows are dashed and carry a "lower-layer" tag, which the legend describes as "Async or lower-layer refined call". Their labels are word-for-word identical to the corresponding arrows in `checkoutLayer`, indicating they were likely promoted from the lower layer rather than declared at the `index` layer.
    - Both labels remain appropriate at the system context level, leak no lower-layer element or operation names, and have the right direction, so this is not rated `blocker`.
    - Declare each relation once at the `index` layer using context-level wording.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** `Deployment` (`C4-5` trust boundary tags, view title and description)
  - **Location**: `Internal Core Network` and `External Payment Network` node boxes and title bar in `deployed`
  - **Facts & Rationale**:
    - Trust boundaries are stated only inside node descriptions (`Trusted internal execution zone...`, `Untrusted third-party...`). No visible trust tag appears on the nodes, and the legend lists only "Deployment node: host".
    - The title is the raw view ID `deployed`, with no one-sentence description.
    - The two nodes are visually separated and their descriptions distinguish trusted from untrusted zones, so the boundary location is still readable; therefore this is non-blocking.
  - **Owner**: `ssot-write-deploy` / `deployed`

### Verification Scope

Findings are present, so the Zero-Findings Verification List is omitted. All three diagrams were inspected in order (`index` -> `checkoutLayer` -> `deployed`) via `diagram-only review` without reading design source files, requirements, or diagnostics. No issues were found on the remaining checklist items:

- **Parent arrow conservation**: `Submits order` is handled by `Order API`, and `Captures authorized payment` is handled by `Settlement Worker`. Directions match, with no extra unattributed outbound arrows.
- **Layering & drilling**: `Order Checkout` expands into 2 containers and 1 data store with no `component` view; there is no over-drilling or `scope inversion`.
- **Responsibilities & grouping**: Intake, settlement, and authoritative storage have non-overlapping responsibilities. `Application Services` encloses only two sibling containers under the same system, with no nesting.
- **External boundaries**: `Payment Gateway` appears as a single unexpanded external system box across all views.
- **Arrows & layout**: All labels are short verb phrases, with no reply arrows or collapsed arrows. One edge crossing occurs in `deployed`, but it occludes no box or label and its routing remains legible, so it is not a `tooling-bug`.
- **Deployment instances**: All three internal execution units sit inside the internal network node, `Payment Gateway` sits inside the external node, and edges in the deployment view match `checkoutLayer`.
