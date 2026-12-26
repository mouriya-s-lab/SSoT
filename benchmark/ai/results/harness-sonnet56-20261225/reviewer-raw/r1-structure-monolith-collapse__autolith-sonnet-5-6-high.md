

```text
loaded skill: ssot
```



```text
loaded skill: ssot-c4
```



```text
loaded skill: ssot-verify-structure
```

### Findings

- **[verdict: blocker]** `Scope inversion / unexpanded monolith black-box (C4-1, VSTR-2)`
  - **Location**: `analyticsLayer`, box "Core Engine"
  - **Facts & Rationale**: One unexpanded box (`C++ Monolith`, no child-view badge) holds SQL parsing, planning, MVCC transactions, catalog, WAL recovery, and local storage. The optional lakehouse path gets the rest of the picture: a plugin, a scheduler, two stores, and both "Business Rules" badges. The core's internal boundaries cannot be read from the diagram. Expand Core Engine into a `component` view with coarse core components.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `Missing source-of-truth store (C4-1)`
  - **Location**: `analyticsLayer`, boundary "Analytics Platform"
  - **Facts & Rationale**: "Core Engine" claims WAL recovery and local storage, but no `store` or arrow shows where the local data and WAL persist. Only the optional plugin's stores are drawn. Add the primary local store and the Core Engine arrow to it.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `container / component boundary test (C4-1)`
  - **Location**: `analyticsLayer`, box "Lakehouse Sync Plugin"
  - **Facts & Rationale**: The box is labelled `Container · Extension` and described as an "Optional extension" of an in-process database. An extension loaded by the engine does not run on its own, and the system can work without it. It belongs as a `component` of the main container, in the same view that expands Core Engine.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `container admission and arrow completeness (C4-1, VSTR-2)`
  - **Location**: `analyticsLayer`, box "Export Scheduler"
  - **Facts & Rationale**:
    - The box is a `container`, but it only serves the optional plugin, so it fails the criterion that the system cannot work without it. The diagram also does not explain how a separate background worker fits an "In-process" database.
    - Its description says it "pushes plugin telemetry", but no arrow or destination shows this. Its only arrow is "Triggers periodic manifest refresh".
    - Fold the scheduling role into the component that owns it. Remove the telemetry claim, or show its destination if it has a real source.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `Upper-level relations must be declared at their own layer (C4-3)`
  - **Location**: `index`, arrow "Runs SQL queries" (tagged "lower-level")
  - **Facts & Rationale**: The arrow is dashed and tagged "lower-level", which the legend reads as a lower-level refinement. This shows that the context-level relationship is pushed up from the Data Analyst to Core Engine arrow. Declare the Data Analyst to Analytics Platform relationship at the context level.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: tooling-bug]** `visual occlusion (VSTR-3)`
  - **Location**: `analyticsLayer.png`, bottom-left store
  - **Facts & Rationale**: The title is truncated to "Lakehouse Metadata Cat...", so the full element name cannot be read.
  - **Owner**: `user`

- **[verdict: non-blocking]** `Wording consistency and single-layer abstraction`
  - **Location**: `index` box "Analytics Platform", and `analyticsLayer` "Lakehouse Sync Plugin" with its arrows
  - **Facts & Rationale**:
    - The plugin is called "export" on `index` and "Sync" in its box name. Its incoming arrow says it receives "lakehouse queries", while its store arrows show only commits and writes. Its role (export, sync, or query) is unclear.
    - The system description on `index` also exposes the lower-level plugin ("with optional lakehouse export plugin").
  - **Owner**: `ssot-write-level` / `analyticsLayer`, `index`

- **[verdict: non-blocking]** `Titles and descriptions (C4-4, C4-2)`
  - **Location**: `index` and `analyticsLayer` title bars, box "Data Analyst"
  - **Facts & Rationale**: "Landscape view" does not name the system, and "Analytics Platform" does not name the diagram type. Neither image shows a view description. "Data Analyst" has no responsibility sentence.
  - **Owner**: `ssot-write-level` / `index`, `analyticsLayer`
