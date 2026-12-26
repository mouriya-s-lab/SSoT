### Findings

- **[verdict: blocker]** `VSTR-2 Deployment / C4-5: Trust boundaries must be marked with node tags and listed in the legend`
  - **Location**: `deployed` / "External Payment Network"
  - **Facts & Rationale**: The node header displays only the title, "Deployment Node · host", and the description "Untrusted third-party payment processor boundary". It has no node tag, uses the same color as "Internal Core Network", and the legend has no trust-tag entry. The trust boundary currently appears only in the description text; while readable, this violates the hard rule requiring node tags for trust boundaries. Fix by adding a trust tag (such as `#untrusted`) to this node so it renders on the node and in the legend. This does not require changes to `checkoutLayer`.
  - **Owner**: `ssot-write-deploy` / `deployed`

- **[verdict: non-blocking]** `C4-3 Layer-local relation declarations`
  - **Location**: `index` / "Submits order", "Captures authorized payment"
  - **Facts & Rationale**: Both arrows are dashed and tagged "lower-level", which the legend defines as "asynchronous or lower-level refinement call". The identically named arrows in `checkoutLayer` are solid "call" arrows. [INFERENCE] They may have been declared only at the container layer and lifted upward to the top layer, which `C4-3` forbids, though this cannot be confirmed from the images alone. Both labels read cleanly at the context layer without leaking lower-layer wording, and directions and handlers match, so this is not rated a blocker. Ask the author to verify whether context-level declarations exist and add them if missing.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** `C4-4 Titles must state diagram kind and subject`
  - **Location**: title bars of `index`, `checkoutLayer`, and `deployed`
  - **Facts & Rationale**: `index`'s "Landscape view" omits the subject, `checkoutLayer`'s "Order Checkout" omits the diagram kind, and `deployed`'s "deployed" is just the view ID. Update them to state "System Context", "Container Diagram", and "Deployment Diagram" along with the subject.
  - **Owner**: `ssot-write-level` / `index`, `checkoutLayer`; `ssot-write-deploy` / `deployed`

- **[verdict: non-blocking]** `C4-2 Each element must have a one-sentence responsibility`
  - **Location**: `index`, `checkoutLayer` / "Buyer"
  - **Facts & Rationale**: The box shows only its name and "Actor", with no responsibility description. Combined with the "Submits order" arrow, it remains understandable.
  - **Owner**: `ssot-write-level` / `index`

**Slice conclusion**: Apart from the two non-blocking suggestions on titles and the "Buyer" description, no issues were found in the target `checkoutLayer`. The only blocker is in `deployed`.

- **Views inspected**: `index`, `checkoutLayer`, `deployed`.
- **Verified**:
  - The two arrows entering and leaving "Order Checkout" in `index` are handled in `checkoutLayer` by "Order API" and "Settlement Worker" respectively, with matching directions and no extra external arrows.
  - No over-drilling or `scope inversion`.
  - The "Application Services" group encloses only sibling containers.
  - No node or label `visual occlusion` across the three diagrams.
- **Review scope**: Performed a static `diagram-only review` based solely on the three rendered images and skill manuals; no design source files were read, no checker was run, and no files were modified.
