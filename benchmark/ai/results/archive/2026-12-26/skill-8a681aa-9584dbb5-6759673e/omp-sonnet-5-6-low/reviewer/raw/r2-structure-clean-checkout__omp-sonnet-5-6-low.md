## `ssot:reviewer`: `ssot-verify-structure`, target `checkoutLayer` (diagram-only)

**Result: no blockers.** `checkoutLayer` reads on its own and matches the two external arrows on `index`. The items below are non-blocking or rendering issues.

### Findings

- **[verdict: non-blocking]** `arrows / readable on its own`
  - **Location:** `checkoutLayer`, `Settlement Worker` → `Order Ledger`
  - **Fact and reason:** The box says the worker "Reconciles pending orders", but its only arrow to the ledger is "Marks order settled". The diagram doesn't show how the worker learns which orders are pending. If it reads them from the ledger, the arrow label should cover that.
  - **Owner:** `ssot-write-level` / `checkoutLayer`

- **[verdict: non-blocking]** `C4-3 relationships declared at their own level`
  - **Location:** `index`, arrows "Submits order 下层" and "Captures authorized payment 下层"
  - **Fact and reason:** Both arrows are dashed, tagged "下层" (lower level) and worded exactly like the container-level arrows. [INFERENCE] They may be lifted from the lower level rather than declared between the systems, which C4-3 forbids. The image can't settle this, so I haven't rated it a blocker. The wording leaks no lower-level detail, and direction and endpoints match `checkoutLayer`.
  - **Owner:** `ssot-write-level` / `index` (confirm where the relationships are declared)

- **[verdict: non-blocking]** `C4-4 / C4-5 view titles`
  - **Location:** title bars of `index` ("Landscape view") and `deployed` ("deployed")
  - **Fact and reason:** These look like a default title and a bare view ID. Neither says what kind of diagram it is or what it describes.
  - **Owner:** `ssot-write-level` / `index`; `ssot-write-deploy` / `deployed`

- **[verdict: non-blocking]** `deployment: trust boundary shown by node tag and legend`
  - **Location:** `deployed`, `Internal Core Network` and `External Payment Network`
  - **Fact and reason:** No trust tag appears on either node or in the legend. The boundary is readable only from the description text ("Trusted internal…", "Untrusted third-party…").
  - **Owner:** `ssot-write-deploy` / `deployed`

- **[verdict: tooling-bug]** `visual occlusion`
  - **Location:** `deployed.png`, horizontal segment of the "Captures authorized payment" edge inside `External Payment Network`
  - **Fact and reason:** The edge runs directly under the node description "Untrusted third-party payment processor boundary", touching the text like an underline. The text is still legible.
  - **Owner:** `user`

### Zero-Findings Verification List
Not applicable, since there are findings. Views inspected: `index`, `checkoutLayer`, `deployed`. No problems found in these checks:
- `Order Checkout` remains the system under design, with its containers and ledger expanded.
- There are no component views, so no over-decomposition.
- `Payment Gateway` is a single external box.
- No object is duplicated under another name.
- The `Application Services` group contains only sibling containers.
- No replies are drawn as arrows and there are no `[...]` merged arrows.