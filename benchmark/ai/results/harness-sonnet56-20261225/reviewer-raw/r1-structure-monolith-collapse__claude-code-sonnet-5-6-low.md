### Findings

- **[verdict: blocker]** `Scope inversion / unexpanded monolith black-box (VSTR-2, C4-1, C4-7)`
  - **Location**: `analyticsLayer`, box `Core Engine`
  - **Facts & Rationale**:
    - `Core Engine` is labelled `C++ Monolith`. A single box packs SQL parsing, query planning, MVCC transactions, catalog, WAL recovery, and local storage, with no child-view entry.
    - The remaining four boxes on the diagram (`Export Scheduler`, `Lakehouse Sync Plugin`, and the two stores) all serve the optional export plugin.
    - The primary core is collapsed into a black box while the extension and its stores dominate the diagram.
    - Local persistent data (local storage, WAL) is the primary `source-of-truth store`, yet it is not drawn as a `store`. The only two `store`s shown both belong to the optional plugin.
    - "Business Rules" badges also appear only on the plugin-side boxes.
  - **Owner**: `ssot-write-level` / `analyticsLayer` (including the next-level child view of `Core Engine`)

- **[verdict: blocker]** `Element kind matches hierarchy level (C4-1 container vs component boundary test)`
  - **Location**: `analyticsLayer`, box `Lakehouse Sync Plugin` (`Container · Extension`)
  - **Facts & Rationale**:
    - The system is described as an `In-process analytical database`, and this box is described as an `Optional extension`.
    - According to the diagram text, it is an extension loaded inside the engine process that cannot run standalone, and the system can work without it. This fails the definition of a `container`.
    - Drawing it alongside `Core Engine` as a peer independently runnable unit misleads readers into assuming they are two separate processes.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `Relations must be declared at this layer, not lifted from lower layers (C4-3)`
  - **Location**: `index`, arrow `Runs SQL queries` (`Data Analyst` → `Analytics Platform`)
  - **Facts & Rationale**: This arrow is dashed and tagged "lower-level". The legend explains it as an "asynchronous or lower-level refinement call". Nothing at this layer indicates that an analyst running SQL is an asynchronous call, so the diagram reflects a top-level relation lifted upward from the container layer rather than declared in top-level wording.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: blocker]** `Self-contained legibility: responsibilities match arrows`
  - **Location**: `analyticsLayer`, box `Export Scheduler`
  - **Facts & Rationale**:
    - The description states that it `pushes plugin telemetry`, yet the diagram contains no box receiving telemetry and no corresponding arrow. Its only outgoing edge is `Triggers periodic manifest refresh`.
    - Readers cannot tell where telemetry is pushed or whether it crosses the system boundary.
    - Whether it is an independently runnable unit is also questionable: it is labelled `Background Worker`, yet it serves only an in-process optional plugin.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion: box title is truncated`
  - **Location**: `analyticsLayer`, bottom-left `store` box (image `renders-only/analyticsLayer.png`)
  - **Facts & Rationale**: The title renders as `Lakehouse Metadata Cat...`, so the full name cannot be read on the diagram. No commands were run; this judgment is based solely on the rendered image.
  - **Owner**: `user`

This review was based solely on the two rendered images `index.png` and `analyticsLayer.png`. Aside from the manuals and these two images, no design source files, requirements, or diagnostics were read, and no files were modified.
