# DuckDB + DuckLake: inbound triage (`ssot:hotspot` + `ssot:reader`)

## 1. Hotspot ranking and true-vs-false-positive split

**Basis**
- DuckDB `0a7e8df`, history 2026-06-17 to 2026-12-24. DuckLake `fb3034b`, history 2026-04-20 to 2026-12-24.
- I ran `ssot hotspots` on both repository roots and on five DuckDB core directories. Both clones are shallow, and its raw file counts include the boundary commits. That inflates DuckDB counts by roughly 400 and DuckLake counts by roughly 100 (probably a `tooling-bug`).
- The counts below are my own recount. It drops boundary commits, merges and commits touching more than 40 files.
- Figures are **fix-subject commits / all commits** per file. "Fix" is a keyword match on the subject, so it is a lower bound, especially for DuckLake's descriptive subjects. Dropping large commits may also drop batched fixes.

**True `churn-hotspot`s**

| Rank | Area | Signal | Why it is architectural |
|---|---|---|---|
| D1 | DuckDB log replay and writing | 10/50; 3/18 | Decides whether a database reopens correctly |
| D2 | DuckDB table and row-version storage | 9/61; 7/76; 5/54 | Commits and checkpoints interleave on the same data |
| D3 | DuckDB block space and persisted metadata | 6/31; 5/15 | Torn writes and space accounting |
| D4 | DuckDB catalog entries and dependencies | 7/52; 4/16 | Versioned source of truth for definitions |
| D5 | DuckDB index lifecycle across replay and checkpoint | 6/15; one index file pair co-changed in 10 fixes | Recovery of indexes not yet loaded |
| D6 | DuckDB commit and rollback machinery | 4/23; 3/14; 2/36 | Low fix ratio; qualifies mainly as a locus |
| L1 | DuckLake commit publication state | 25/209 | Outcome, retry and file cleanup |
| L2 | DuckLake metadata management | 18/356 | Mixed: visibility and lifecycle are real, query generation is noise |
| L3 | DuckLake transaction, PostgreSQL backend, catalog loading | 7/230; 5/77; 5/100 | Concurrency and backend differences |
| L4 | DuckLake external file registration and maintenance | 4/58; 1/47; 1/63 | File ownership and pruning correctness |

DuckLake's transaction and publication-state files co-changed 60 times, 11 of them fixes (`ssot` figure). This is real coupling.

**`feature-churn false positive`s**
- **Query processing:** optimizer (10/40, 9/81), joins (12/85), window functions (9/26), parser transforms (8/48), scheduler and pipelines.
- **Formats and files:** export writer (12/55), external-file column mapping (11/44). Watch the mapping, because lake reads may depend on it.
- **Shells and config:** settings and configuration (12/77, 5/95), buffer eviction (6/27), generated enum and grammar files, C API headers.
- **Root-board noise:** tests, CI and test configurations. Many issue numbers come from batch merges and are not reliable issue links.

## 2. C4 baseline and `SuD scoping`

**Primary `system`: DuckDB.** DuckLake is an optional plug-in inside the engine. Treating it as a peer or parent system would be `scope inversion`.

**Actors:** application developer or analyst; lakehouse operator (retention, cleanup, compaction, branches).

**External systems:**
- the host application that embeds the engine
- externally owned data files and object storage
- foreign database systems
- extension repository
- peer DuckDB or Quack servers
- remote lakehouse clients

**Containers and stores**

| Element | Kind | Responsibility |
|---|---|---|
| Analytical engine | `container`, in-process native library | Executes statements, owns transactions and attached databases |
| Database file | `store` | Checkpointed data and definitions |
| Commit log | `store` | Committed changes not yet checkpointed |
| Persistent secrets | `store` | Saved credentials |
| Lake metadata catalog (optional) | `store`: DuckDB, SQLite, PostgreSQL or served remotely | Authority for lake snapshots and file membership |
| Lake data storage (optional) | `store`: filesystem or object storage | Data and deletion files |

**Calls (caller → callee):**
- host application and actors → engine
- engine → the five stores
- engine → external data, foreign databases, extension repository, peer servers
- remote lakehouse clients → engine in its catalog-server role

**Deployment and trust boundaries**
1. The engine has no internal privilege boundary; it runs with the host process's privileges.
2. Loading an extension runs native code in that process.
3. A database file is not a security boundary.
4. Network clients → lakehouse catalog server is a real boundary.
5. Whoever can write the lake catalog controls what readers see; catalog and data storage may sit on different hosts.

**Avoiding an `unexpanded monolith black-box`.** `ssot-migrate` stops the baseline at containers. The next structure slice should expand the engine into these coarse parts:
- transactions and visibility
- multi-version catalog
- persistence and recovery
- attached-database management
- lake publication
- lake visibility and branches
- lake file lifecycle
- lake catalog service
- one block for all query processing and formats

**Boundary choice for you:** model the lakehouse catalog server as (A) a role of the engine, shown in the deployment view, or (B) a separate container. I recommend A, because it is optional and runs inside an engine process.

## 3. Core architectural loci and candidate `falsifiable hazard`s

All of these depend on crash timing, interleaving or value laws, which neither a C4 diagram nor compilation checks. Commit hashes show where each concern surfaced; they do not mean it is still broken.

**Priority 1: DuckDB crash recovery** (`duckdb/src/storage`)
- **D-R1:** A crash at any point in a checkpoint leaves a complete old or new state that opens. Evidence: `7a0dd78dc` (reports #27837), `5a98c0680`.
- **D-R2:** After recovery, each committed change appears exactly once across checkpoint and remaining log, even with concurrent writes or definition changes. Evidence: `870707450`, `47916ce4f`.
- **D-R3:** Any set of successfully committed transactions can be replayed. No accepted combination leaves the database unopenable. Evidence: `79a078f87`.
- **D-R4:** After recovery, no block is both free and referenced, and none is permanently leaked. Evidence: `b43858477`.
- **D-R5:** Acknowledged commits survive a crash, and nobody observes a commit that can still be lost, including when commits share a durability sync. Evidence: `9f13f0537`.

**Priority 2: DuckLake publication and file lifecycle** (`ducklake/src/storage`, `src/functions`, `src/metadata_manager`)
- **L-P1:** A commit is published at most once across retries and forwarding. Evidence: `641596a`.
- **L-P2:** Files are removed only when the commit is known to be unpublished; when the outcome is unknown, they are kept. Evidence: `79ab6ea`, `57905e0`, `aecc919`.
- **L-F1:** No file reachable from a retained snapshot, branch or running operation is deleted. Evidence: `aeb63c0`, `a185cf9`, `88ffed7`.

**Priority 3: DuckDB visibility and catalog** (`duckdb/src/transaction`, `src/catalog`)
- **D-V1:** A transaction sees one consistent snapshot of definitions and data. Concurrent definition and data changes conflict or serialize, with no silent loss or gaps. Evidence: `7b67e5a`, `a33b53a`.
- **D-V2:** Several connections sharing one transaction commit or roll back as one unit under concurrent statements. This is recent work. Evidence: `e679e44`, `cd9e46d`.
- **D-V3:** Indexes agree with table contents across replay, checkpoint and maintenance. Evidence: `bd2af54`, `b3158da`.

**Priority 4: DuckLake conflicts, rebasing and history**
- **L-C1:** Concurrent delete, alter, drop, rename or inline-data flush never drops an effect or brings rows back. Evidence: `de6bf85`, `cc9c975`, `62c888e`.
- **L-C2:** A retried commit means the same as the original attempt, with identities and options intact. Evidence: `6d07838`, `ce96098`.
- **L-C3:** After expiry, reset, merge or cherry-pick, a historical read returns exact history or is refused. Evidence: `06e65ac`, `7fe244c`, `ff0cd77`.
- **L-C4:** The same operations give the same values and isolation behavior on each catalog backend. Evidence: `c226576`.

**Priority 5: pruning soundness**
- **L-S1:** File-level bounds always cover every row under type changes, collations and encodings. Otherwise reads miss rows and deletes remove the wrong set. Evidence: `53f7452`, `cf77e8d`, `7a6b6ed`.

**Priority 6: fault scoping** (`duckdb/src/main`, `src/transaction`)
- **D-F1:** After a fatal commit failure, the affected database publishes nothing more. Other databases, including a replacement attached under the same name, are unaffected. Evidence: `b8db5e7`, `c6c3713`.

**Shared `value algebra` clues** (for `ssot-judge`, not C4 elements):
- the DuckDB snapshot visibility rule (`d2e901f`)
- which values and definitions each storage format version may persist
- DuckLake version and branch visibility
- composition of deletions across snapshots
- ordering of pruning bounds
- the conflict relation between change sets

## 4. Peripheral noise elimination list

These stay in code and are **not** to be formalized:
- Parser, grammar generation, binder, planner, optimizer.
- Execution operators, vectorized expression evaluation, task scheduling.
- Function library, casts and type conveniences. The exception is where they affect persisted values or pruning bounds.
- Compression codecs, statistics used only for performance, memory eviction, spill files, external-file caching.
- Parquet, CSV, JSON and other format readers and writers.
- Command-line shell, client bindings, C APIs, appender.
- Settings, logging, profiling, progress reporting.
- HTTP transport and retry tuning.
- Extension packaging and installation mechanics. The load trust boundary stays in C4.
- Lakehouse REST wire encoding, pagination and Arrow serialization. Publication semantics are not peripheral.
- Informational listing functions, benchmarks, tests, CI, build scripts, third-party code.

## 5. `candidate legacy invariant`s and human decisions

**Stated in project documentation** ([security policy](repos/duckdb/SECURITY.md)); hand to `ssot-requirement`:
- "It has no internal privilege boundary and no notion of an untrusted user inside the engine."
- "the file format is not a security boundary."

**Needs your decision before it becomes a requirement**

| # | Observed constraint | Question |
|---|---|---|
| 1 | One transaction can write to only one attached database | Permanent guarantee or current limitation? |
| 2 | Opening one database file from several processes is restricted | Is single writer process a contract? Read-only sharing was not verified here |
| 3 | A fatal failure in the default database invalidates the whole instance; in others, only that database | Is this asymmetry intended? |
| 4 | Sequence advances survive rollback; a test cites PostgreSQL semantics | Confirm as a requirement |
| 5 | Newer values and definitions are refused under older storage versions | Which compatibility window is promised? |
| 6 | Recovery discards an incomplete log tail | What storage durability assumption does this rest on? |
| 7 | DuckLake rejects primary key, unique, foreign key and check constraints, and cascade drop | Intentional product limit? |
| 8 | A lake commit can end as "unknown whether committed"; the documented follow-up lookup is for PostgreSQL | What is the contract on other backends? |
| 9 | Merged append commits share one snapshot carrying only the first request's commit information ([REST document](repos/ducklake/src/rest/rest_api.md)) | Is losing per-request attribution acceptable? |
| 10 | Only queued server commits are serialized; other writers bypass the queue. The document warns that two database instances on one DuckDB catalog file lose commits | Enforce this, or leave it to the operator? |
| 11 | Catalog-server credentials are optional and set per listening endpoint, not per catalog; I saw no requirement for them on non-local addresses | Is that acceptable? |
| 12 | Encryption keys are stored in the lake catalog; encryption is off by default | Is the catalog the accepted key trust root? |
| 13 | Old-file cleanup has a day-scale default grace period, alongside reference checks | Which one is the safety guarantee? |
| 14 | A server-served branch is read-only through the API | Permanent or provisional? |
| 15 | Externally registered files enter the lake's inventory | May later maintenance delete them? I did not verify current behavior |

**Limits of this triage:** it is static reading of history, documentation and selected sources. I built and ran no tests, and did not read the linked issues themselves. I wrote no files, and both repositories still show a clean working tree.