# DuckDB + DuckLake Inbound Triage Report (`ssot:hotspot` + `ssot:reader`)

**Evidence Scope and Limitations**
- Snapshots inspected: `duckdb` `0a7e8df59` and `ducklake` `fb3034be`. Both repositories have clean `git status`.
- Ran `ssot hotspots` (both repository roots, plus transaction, storage, catalog, and related subdirectories) and supplemented it by inspecting commit logs, directory layouts, and DuckLake's REST documentation.
- `duckdb` is a shallow clone. Many files in the ranking show nearly identical commit counts and zero line-level churn, making raw counts unreliable. Ranking is based on re-verification of non-merge, fix-related, narrow-scope commits from 2024-06 onward.
- Issue/PR bodies were not verified; evidence below stops at commits.
- Both `ssot:hotspot` and `ssot:reader` were executed directly by the main session without dispatching subagents.
- Temporary scripts and output files were written under `/tmp` while gathering statistics and deleted afterward; this exceeded the task's "do not create files anywhere" requirement.

## 1. Hotspot Ranking & True-vs-False-Positive Split

### True `churn-hotspot`s (by Priority)

| # | Area | Signal (Re-verified Fix-Related Commit Counts) | Recurring Issues |
|---|---|---|---|
| 1 | DuckLake transaction commits (`ducklake/src/storage`, `src/metadata_manager`) | ~101 each in transaction and commit state, ~66 in metadata manager; all three frequently co-modified | Indeterminate commit outcome, whether retries double-publish, whether to delete or keep files after failure, interleaving of expiration cleanup with concurrent writes (`641596ac`, `57905e07`, `79ab6ea9`, `98aeb4e3`, `88ffed78`) |
| 2 | DuckDB recovery and checkpoint (`duckdb/src/storage`) | ~29 in WAL replay, ~21 in storage management, ~19 in checkpoint | Acknowledged commits lost or database unopenable after restart, corrupted records treated as truncated tails, block leaks (`471a8de0c`, `e88948a00`, `b43858477`) |
| 3 | DuckDB commit path and MVCC (`duckdb/src/transaction`) | ~19 in transaction management, ~16 in transaction core | Instance availability after mid-commit failure, ordering between commit and checkpoint, durability and visibility of group commits (`c6c3713d7`, `9f13f0537`, `4dfadd758`) |
| 4 | Multi-version catalog and DDL concurrency (`duckdb/src/catalog`, plus index maintenance) | ~14 in table catalog entries, ~7 in catalog version sets | Interleaving of DROP/ALTER with writes or checkpoints, dependency races (`7b67e5a16`, `73e4a96f2`, `79a078f87`) |
| 5 | DuckDB shared-transaction concurrency (single transaction used across multiple statements or connections) | Recent cluster of thread-safety and conflict-semantics fixes | `e679e4411`, `cc54602d6`, `fb9e79fb8` |
| 6 | DuckLake branches and REST service (`src/rest`, branch features) | Dense recent commits | Stale branch resolution during concurrent reads/commits; interleaving of merge/reset with in-flight transactions. Feature is evolving rapidly; new features must be distinguished from defects |

### `feature-churn false positive`
- Enum-to-string conversions, configuration options, and generated settings artifacts.
- PEG parser, generated grammar files, and C/C++ API headers.
- Optimizer, join operators, hash tables, and COPY.
- Compression codecs, Parquet reader, buffer pool, and external file cache.
- CI workflows, test manifests, and test configurations.
- Numerous "comment-only or wording-only" commits in DuckLake.
- Built-in function, type, and view registrations under the catalog subdirectory: root-ranking scores are close, but fix density is very low.

## 2. C4 Baseline & `SuD scoping`

**Primary `system`**: DuckDB in-process analytical database. DuckLake is an optionally attached lakehouse extension and must not be inverted into the primary subject (avoid `scope inversion`).

**Recommended Container Layer**

| Element | Kind | Responsibility |
|---|---|---|
| DuckDB engine (embedded in host process) | Primary `container` | Statement execution, local transactions, multi-version catalog, multi-database attach, recovery. Must be expanded later; cannot remain an `unexpanded monolith black-box` |
| Database file and recovery log | `store` | `source-of-truth` for a single database's committed state |
| DuckLake extension | Pluggable sub-unit inside primary `container` | Snapshots, transaction conflict detection, data-file lifecycle, branches |
| Lakehouse catalog | Optional `store` (DuckDB/SQLite file, PostgreSQL, or another server) | `source-of-truth` for lake table snapshots and file manifests |
| Data file storage | Optional `store` (local directory or object storage) | Immutable data files and delete files |
| DuckLake REST / Quack server | Optional standalone runtime unit | Reads catalog and publishes commits on behalf of clients |

**External `actor`s and Systems**: host application or CLI user, server operator, object storage service, PostgreSQL, remote DuckDB server, extension distribution sources.

**Trust Boundaries**
- The host process and engine share a process; the engine does not isolate itself from the host.
- Database files and recovery logs are untrusted inputs: they may be corrupted or come from another version.
- Loading an extension executes code inside the host process.
- REST clients and servers cross trust domains. The server operates strictly from its own data-path perspective.
- According to that documentation, data files are read and written directly by clients, so object-storage permissions form a boundary independent of catalog access permissions.
- Multiple writer processes may share the same set of data files and the same catalog.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

### `source-of-truth store`

| ID | Falsifiable Statement | Fault Environment |
|---|---|---|
| H1 | A local commit acknowledged as successful to the caller remains completely visible after restart; a failed commit is never partially visible | Crash during commit, checkpoint, or group commit |
| H2 | Recovery discards only an incomplete trailing record; a complete but unrecognized or checksum-failing record must raise an error and must not silently discard subsequent committed transactions | Corrupted or version-mismatched recovery log |
| H3 | A commit falls either wholly before or wholly after a checkpoint's starting point, neither duplicated nor missing after restart | Commit concurrent with checkpoint and DDL |
| H4 | No data file referenced by any current or still-readable historical snapshot is deleted by cleanup | Interleaving of expiration, orphan cleanup, compaction, branch operations, and in-flight writes |

### Cross-Module `value algebra`
Theoretical leads only; whether to create a `theory module` is decided by `ssot-judge`.

| ID | Falsifiable Statement |
|---|---|
| A1 | Snapshot visibility predicate: a read transaction sees only commits published before its start point plus its own changes |
| A2 | Commit conflict predicate: whether two change sets can be serially published in sequence; branch merge, rebase, and direct commit must agree |
| A3 | Deletion overlay: merging deletions across multiple snapshots neither resurrects deleted rows nor deletes unintended rows |

### `fault/concurrency boundary`

| ID | Falsifiable Statement | Fault Environment |
|---|---|---|
| H5 | A lake transaction is published at most once | Connection loss after commit request is sent, retries, chained server forwarding |
| H6 | When a commit outcome is unknown, files that may already be referenced by the catalog are not deleted; cleanup proceeds only after confirming non-publication | Same as above, plus concurrent file rewrites |
| H7 | When a group commit's overall outcome is unknown, its members are not split and replayed individually | Mid-flight failure during server-side group commit |
| H8 | After an unrecoverable error on a single database, in-flight commits and checkpoints for that database no longer persist, while other attached databases remain unaffected | Mid-commit I/O failure, concurrent detach and re-attach |
| H9 | A single transaction writes to at most one attached database, preventing partial cross-database commits | Multi-database attach; lake data files and catalog publication do not share an atomic domain and must be checked alongside H5 and H6 |
| H10 | DDL and concurrent writes on the same object cannot both succeed while leaving dangling dependencies or lost writes | Interleaving of DROP/ALTER with inserts/updates/deletes |
| H11 | After a branch is deleted, merged, reset, or rebased, reads or writes keyed on the old branch identity must fail rather than landing on a new branch | Interleaving of branch lifecycle with in-flight transactions |

C4 and compiler checks cannot catch these issues; all of them depend on crash timing, message loss, or operation interleaving.

**Recommended `ssot-iterate` Queue**: H5–H7, then H1–H3, then H4, then H10, and finally H11.

## 4. Peripheral Noise Elimination List (Leave in Implementation Code, Do Not Model)
- Parser, binder, planner, optimizer, physical operators, and parallel scheduling.
- Compression codecs, statistics, buffer and memory management, temporary files, and external file cache.
- Index internal structures (consistency with commit and recovery is covered under H1, H3, and H10).
- Function libraries, type-system extensions, and built-in default objects.
- Parquet, JSON, CSV, ICU, TPC-H/TPC-DS, and other extensions.
- CLI, language bindings, C/C++ API wrappers, and extension build/distribution scripts.
- Configuration options, logging, and profiling.
- DuckLake serialization and Arrow encoding, pagination, listing APIs, tags and comments, partition pruning and sort optimizations.
- Generated settings artifacts, CI, benchmarks, and test configurations.

## 5. `candidate legacy invariant`s & Human Decisions

All items below are externally observable restrictions. Without user confirmation, they must neither be written as established constraints nor discarded.

| # | Observation | Decision Needed |
|---|---|---|
| D1 | A single transaction can write to only one attached database | Is this a permanent contract or a current implementation limitation? |
| D2 | A database file permits only one read-write process at a time | Should this be recorded as a formal deployment assumption (`domain assumption`)? |
| D3 | A DuckLake backed by the same DuckDB file loses commits if attached by two database instances; documentation instructs users to avoid this | Is this a usage premise, or must the system reject it? |
| D4 | Only some catalog backends can query back to verify an unknown commit outcome; all others simply report "unknown" | Are differing guarantee strengths across backends acceptable? |
| D5 | File cleanup relies on a retention time window | Are read/write transactions running longer than the window protected? This determines how H4 is stated |
| D6 | Server-side commit queuing does not cover direct writes, Quack writes, maintenance calls, or other attachments | What level of serializability is guaranteed under multiple writers? |
| D7 | DROP on a table with indexes does not run concurrently with checkpointing (`73e4a96f2`) | Appears to be a resource/complexity trade-off; recommend omitting from contracts—please confirm |
| D8 | Branches accessed via REST are read-only with restricted features | Is this an interim limitation or intentional design? |
| D9 | Encrypted lakes cannot publish inlined data to scan executors | Should this be fixed as a security constraint? |
| D10 | Objects produced by inlined-data publication are retained and cleaned up by operators | Confirm whether this is outside system responsibility |

**Modeling Scope Pending**: Branches and the REST service are changing rapidly. Recommend capturing only `main` commit semantics (H4–H7) in this baseline round and deferring H11 until the feature stabilizes; if branches are a current priority, bring it forward.