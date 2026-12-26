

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

- **[verdict: blocker]** `VSTR-2 Scope inversion` (`unexpanded monolith black-box`, `C4-1`)
  - **Location**: `analyticsLayer`, box `Core Engine` (`Container · C++ Monolith`)
  - **Facts & Rationale**: `Core Engine` holds SQL parsing, query planning, MVCC transactions, catalog, WAL recovery, and local storage in one box, with no child-view entry. The optional plugin, its scheduler, and its two stores take up most of the view, so the reader cannot tell how the primary system is divided or where the plugin attaches. The `Core Engine` component level should be opened, with coarse components for its core loci.
  - **Owner**: `ssot-write-level` / `analyticsLayer` (and the component view of `Core Engine`)

- **[verdict: blocker]** `C4-1 store` (`source-of-truth store` not shown)
  - **Location**: `analyticsLayer`, box `Core Engine`, description "...WAL recovery, and local storage"
  - **Facts & Rationale**: The description says the system keeps local storage and recovers from a WAL, but the view has no `store` for that persistent data and no arrow to one. The only stores drawn, `Lakehouse Metadata Cat...` and `Remote Object Bucket`, belong to the optional plugin. A reader could take them for the platform's only sources of truth.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `VSTR-2 Self-contained legibility / Arrows`
  - **Location**: `analyticsLayer`, box `Export Scheduler`, arrow `Triggers periodic manifest refresh`
  - **Facts & Rationale**: The box says it "pushes plugin telemetry and refreshes remote manifests". No arrow or destination carries the telemetry push, so who receives it cannot be read from either view. It is also drawn as a separately running `Background Worker`, while `index` calls the platform an "In-process analytical database". The views do not explain how this worker runs or why it is its own container. Its responsibility and runtime boundary need to match what is actually connected. If it is only a trigger inside the plugin, it should not be a container.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `VSTR-2 Arrows`
  - **Location**: `analyticsLayer`, box `Lakehouse Sync Plugin`, arrows `Delegates optional lakehouse queries`, `Commits snapshot metadata`, `Writes Parquet data files`
  - **Facts & Rationale**: The plugin receives lakehouse queries, but its arrows to both stores describe only writes. The view does not show whether answering a query reads the catalog or bucket.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `VSTR-3 visual occlusion`
  - **Location**: `analyticsLayer.png`, lower-left store, title rendered as `Lakehouse Metadata Cat...`
  - **Facts & Rationale**: The store's title is truncated, so its full name cannot be read from the image.
  - **Owner**: `user`

Views inspected: `index`, `analyticsLayer`. This was a `diagram-only` review and no files were changed.
