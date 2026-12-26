### Findings

- **[verdict: blocker]** `scope inversion` (`unexpanded monolith black-box`, `C4-1` / `VSTR-2`)
  - **Location**: view `analyticsLayer`, box "Core Engine" (`Container · C++ Monolith`), contrasted with "Lakehouse Sync Plugin", "Export Scheduler", "Lakehouse Metadata Ca...", "Remote Object Bucket"
  - **Facts & Rationale**:
    - `index` defines the primary system as "In-process analytical database with **optional** lakehouse export plugin", meaning the database is the core and lakehouse is an optional peripheral.
    - This layer packs SQL parsing, query planning, MVCC transactions, catalog, WAL recovery, and local storage all into the single "Core Engine" box. Transaction concurrency, crash recovery, and local persistence are core `architectural locus` areas. The box has no "Sub-view" badge, and the delivered diagrams include no drill-down view for it, so readers cannot see how these responsibilities are partitioned or connected.
    - All 4 remaining boxes serve the optional lakehouse feature, and 4 of the 5 arrows point into or out of the plugin. The "Business rules" badge likewise appears only on the plugin and its metadata store, not on "Core Engine". The visual subject of the diagram therefore becomes the add-on.
    - This is not a request to keep splitting a clearly bounded container: the box's own description lists multiple distinct core responsibilities, meeting `C4-1`'s criterion that a monolithic primary `container` must be expanded.
  - **Remediation Direction**: Add a `component` view for "Core Engine" using only a few coarse-grained components to separate the already-declared core responsibilities, and show where the optional plugin attaches. Do not slice boxes along a directory tree, and do not invent undeclared infrastructure such as logging, monitoring, caching, or authentication.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `Self-contained legibility` (mismatch between responsibility description and arrow)
  - **Location**: view `analyticsLayer`, box "Export Scheduler" and arrow "Triggers periodic manifest refresh"
  - **Facts & Rationale**: The description states that it "pushes plugin telemetry and refreshes remote manifests", yet its sole arrow only shows triggering the plugin to refresh manifests. The diagram does not show where telemetry is pushed, and it can mislead readers into thinking the scheduler performs the refresh itself. Align the description with the drawn trigger responsibility; do not add a telemetry receiver or monitoring infrastructure.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `Single-layer abstraction & parent arrow conservation` (`C4-3`)
  - **Location**: view `index`, arrow "Runs SQL queries *lower-layer*"
  - **Facts & Rationale**: The arrow is dashed and carries a "lower-layer" tag—defined in the legend as "Async or lower-layer refined call"—indicating it was promoted from a lower-layer relation rather than declared separately at the top layer. `C4-3` requires each layer to declare its own relations. The current wording leaks no lower-layer details and its direction matches `analyticsLayer`, so comprehension is unaffected and it is non-blocking.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** `Self-contained legibility` (view title and description, `C4-4`)
  - **Location**: title bar "Landscape view" of view `index`; title bar "Analytics Platform" of view `analyticsLayer`
  - **Facts & Rationale**: Neither title bar includes a one-sentence description. "Landscape view" does not identify the subject, and "Analytics Platform" does not state the diagram kind. Readers can still infer the content from the boxes and boundaries, making this a legibility improvement.
  - **Owner**: `ssot-write-level` / `index`; `ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `Self-contained legibility` (title truncation)
  - **Location**: view `analyticsLayer`, cylinder in the bottom-left corner of `analyticsLayer.png`, title rendered as "Lakehouse Metadata Ca..."
  - **Facts & Rationale**: The title is truncated with an ellipsis during rendering, making the full element name unreadable from the diagram. Vertical space remains inside the box, yet the title did not wrap. The design should not be altered to accommodate the renderer.
  - **Owner**: `user`
