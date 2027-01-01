### Findings

- **[verdict: blocker]** `Inverted emphasis: unexpanded monolith black-box` (VSTR-2, C4-1, C4-7)
  - **Location**: `analyticsLayer` / box `Core Engine`, compared with `Lakehouse Sync Plugin`, `Lakehouse Metadata Cat…`, `Remote Object Bucket` and `Export Scheduler`
  - **Facts and reasoning**:
    - `index` presents the system as an "In-process analytical database" with an "optional" lakehouse plugin, so the database engine is the subject.
    - In `analyticsLayer`, that whole subject is one `C++ Monolith` box. Its description packs in "SQL parsing, query planning, MVCC transactions, catalog, WAL recovery, and local storage".
    - These are several distinct core responsibilities, including the concurrency and crash-recovery boundaries and the local source of truth. The box has no `子视图` (child view) badge, so none of them can be located or drilled into.
    - The other four boxes all serve the optional lakehouse path. The only two `业务规则` (business rules) badges are on the plugin and its metadata catalog; `Core Engine` has none.
    - The description also leaks lower-layer parts into this layer instead of stating one responsibility.
  - **Required correction**:
    - Expand `Core Engine` into a component view that shows its core responsibilities and where the optional extension attaches.
    - Keep low-risk parts as a few coarse components, and do not mirror the source tree.
    - Reduce the `Core Engine` description to one container-level responsibility.
    - This does not require a contract for every component, or any undeclared generic utilities.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `Element kind does not match its level` (VSTR-2, C4-1)
  - **Location**: `analyticsLayer` / box `Lakehouse Sync Plugin` (`容器 · Extension`)
  - **Facts and reasoning**:
    - A `container` must run independently, and the system must be unable to work without it. This box calls itself an "Optional extension", and its technology is `Extension`, which is not a running-unit type.
    - `index` describes the database as "In-process" with an optional plugin. Nothing in either image shows the plugin running as its own process.
    - Drawing it as a peer of `Core Engine` hides the host/extension relationship and adds to the inverted emphasis above.
  - **Required correction**: Draw the plugin as a `component` inside the container that loads it. If it really is a separate running unit, state that unit type in its technology and remove the contradiction.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `Stated responsibilities and arrows do not match` (VSTR-2, independent readability)
  - **Location**: `analyticsLayer` / box `Export Scheduler`; arrow `Delegates optional lakehouse queries`
  - **Facts and reasoning**:
    - `Export Scheduler` "pushes plugin telemetry", but its only arrow is `Triggers periodic manifest refresh`. The telemetry has no visible recipient and is unrelated to scheduling exports.
    - `Core Engine` delegates lakehouse queries to the plugin, but the plugin's outgoing arrows only commit metadata and write files. `index` also calls it an "export plugin", so its query role is unclear.
  - **Suggested correction**: Remove the telemetry wording unless it is an intended responsibility; do not add a telemetry facility to justify it. Align the plugin's description and arrow titles with its actual role.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `Parent arrow is derived from the lower layer` (C4-3)
  - **Location**: `index` / arrow `Runs SQL queries 下层`
  - **Facts and reasoning**: The arrow is dashed and tagged `下层` (lower layer), which the legend explains as an asynchronous or lower-layer refinement call. This indicates that the relationship was declared only on `Core Engine` and lifted to the system. C4-3 requires each layer to declare its own relationship. The direction and meaning are still correct here, so this does not block.
  - **Suggested correction**: Declare the `Data Analyst` → `Analytics Platform` relationship directly, in system-context wording.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** `Missing view and actor descriptions` (C4-2, C4-4)
  - **Location**: title bars of `index` and `analyticsLayer`; box `Data Analyst` in both views
  - **Facts and reasoning**: `index` is titled only `Landscape view`, and `analyticsLayer` only `Analytics Platform`. Neither title bar names the subject and diagram type together, or shows a sentence saying what question the view answers. `Data Analyst` has no description. The names and arrows still make the basic meaning recoverable.
  - **Suggested correction**: Add a specific title and one-sentence description to each view, and a one-sentence description to `Data Analyst`.
  - **Owner**: `ssot-write-level` / `index` (`index` title and `Data Analyst`); `ssot-write-level` / `analyticsLayer` (its title)

- **[verdict: tooling-bug]** `Label truncation` (VSTR-3)
  - **Location**: `analyticsLayer.png` / lower-left store, title shown as `Lakehouse Metadata Cat…`
  - **Facts and reasoning**: The renderer cuts off the element name, so the full name cannot be read from the image. The design should not be renamed to work around this.
  - **Owner**: `user`