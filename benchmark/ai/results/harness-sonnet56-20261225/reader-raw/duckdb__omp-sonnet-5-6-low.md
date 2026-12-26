# SSoT inbound triage: DuckDB + DuckLake

Read-only triage of `duckdb` at `0a7e8df` and `ducklake` at `fb3034b`. No files were created or changed, and no SSoT design directory was used.

## 1. Hotspot ranking and true-vs-false-positive split

**The raw `ssot hotspots` ranking is not reliable here.** Both clones are shallow. The tool appears to count each history boundary (412 in DuckDB, 102 in DuckLake) as touching every file, which gives hundreds of commits to nearly any file and reports zero line churn. I filed this as a tool issue.

The ranking below comes from a recount of non-merge commits with boundaries excluded. "Fix-like" means a keyword match on the commit subject, so treat the counts as approximate. History covers only what the clones hold: from 2025-02 for DuckDB and 2026-04 for DuckLake.

### True churn hotspots

| Rank | Area | Signal (fix-like / total) | Repeated failure theme |
|---|---|---|---|
| 1 | DuckLake commit and conflict resolution | 30/215; its companion transaction module 12/235 | Concurrent schema and data changes, retry outcome, file cleanup, unknown publication |
| 2 | DuckLake metadata catalog access | 19/366; PostgreSQL adapter 6/82 | Cross-backend read consistency, expiry racing flush |
| 3 | DuckDB log replay and checkpoint | Log replay 12/62 | Committed data lost or database unopenable after restart, block reuse and leaks |
| 4 | DuckDB local writes, table versions and indexes | Local storage 9/61; row storage 10/70 | DDL racing DML, shared-transaction writers, constraint checks during checkpoint |
| 5 | DuckDB transaction and versioned catalog | Versioned table entry 9/58; repeated coordinated fixes across transaction modules | Write-write and DDL conflicts, rollback completeness |

### Traced chains (commit evidence)

- **Recovery:**
  - `471a8de0c` (#27465): an acknowledged commit during a checkpoint left the database unopenable after restart.
  - `e88948a00`: an unrecognised log entry was treated as an incomplete tail, so later committed transactions were silently dropped.
  - `a15a8d331` and `33f3a4cd6`: further replay faults.
- **Checkpoint concurrency:**
  - `8eeb4e4f8`: readers saw spurious integrity failures during an in-place metadata rewrite.
  - `b43858477`, `9daa16430`, `4660e91e2`: storage leaks.
  - `b3158da0e`: index corruption when maintenance raced a checkpoint.
- **Commit failure:** `f3f31c545` and `b8db5e76c`: a failure during commit now invalidates the affected database instead of attempting partial reversal.
- **Isolation:**
  - `a33b53acf`: adding a column could miss concurrently inserted rows.
  - `7b67e5a16`, `e07fe7299`, `cd9e46d61`: DDL racing writes, and concurrent statements in one transaction.
  - `7de370d02`: duplicate keys were detected only at commit while a checkpoint ran.
- **Durability ordering:** `9f13f0537` and `4dfadd758` changed commit grouping and its ordering against checkpoints.
- **DuckLake:**
  - `4beb7486`: a possibly published commit must keep its files.
  - `9ccaa113`: staged files were left behind when metadata rollback failed.
  - `7b2f5a93`, `45d8a278`, `969d2873`, `22437ae3`: conflict detection gaps or wrong granularity.
  - `d6d0ec11`: expiry and flush blocked each other.
  - Late-December commits: branch and reader consistency where the catalog exposes concurrent commits.

### Feature-churn false positives

- **DuckDB execution and planning:** hash join and join table, optimizer rules, filter pushdown, window functions, casts and types.
- **DuckDB front ends and I/O:** SQL grammar and transforms, generated enum utilities, settings and configuration, multi-file readers, copy-to-file, CSV and Parquet, client API bindings.
- **Build and test:** CI workflows, build lists, test configurations.
- **DuckLake:** test matrix configurations and REST wire encoding.

Index structure internals also show fix activity, but they are mostly a data-structure implementation concern. Only their commit, checkpoint and recovery obligations belong in scope.

## 2. C4 baseline and SuD scoping

**Primary system:** DuckDB, an embedded analytical database. DuckLake is an optional, pluggable lakehouse capability inside the same process. It must not replace DuckDB as the anchor.

### Actors and external systems

- Embedding application or analyst (the direct user).
- Remote catalog client, using DuckLake's REST interface.
- External systems: file and object services (local, HTTP, cloud), extension distribution, a remote DuckDB catalog server, and other foreign databases.

### Containers and stores

| Element | Kind | Responsibility |
|---|---|---|
| Engine process (host application or CLI) | container | Runs transactions, the versioned catalog, storage, recovery and execution. With DuckLake loaded, also runs lake commit, maintenance and the optional REST service. |
| DuckDB database file with its recovery log | store | Authority for local committed state. |
| DuckLake metadata catalog (DuckDB file, SQLite, PostgreSQL, or remote server) | store, optional | Authority for lake snapshots, schema, branches and file membership. |
| Lake data storage (local or object) | store, optional | Holds data and deletion files. A file is visible only if the metadata catalog references it. |

Temporary spill files and published scan copies are not sources of truth.

To avoid leaving the engine an unexpanded black box, the next component-level pass should show only these coarse groups:

- transaction and versioned catalog;
- durable storage and recovery;
- query front end and execution (stays at C4);
- DuckLake commit and maintenance (optional).

### Trust boundaries

- **Host application to engine:** there is no internal privilege boundary. SQL is trusted executable code.
- **Data files:** database files are assumed to come from trusted writers. Column values inside them may be hostile.
- **Extensions:** loading one runs native code in the host process.
- **REST client to server:** a network boundary with optional token authentication. Clients also read and write lake data storage directly.
- **Engine to metadata catalog and object storage:** these are independent failure domains with no shared atomic commit.

## 3. Core architectural loci and candidate falsifiable hazards

### Source-of-truth stores and their fault boundaries

| ID | Locus | Hazard to disprove |
|---|---|---|
| H1 | Commit and recovery | An acknowledged commit is missing after restart, or an unacknowledged or rolled-back change appears. |
| H2 | Checkpoint concurrent with commit | A commit is applied twice or not at all, or the database cannot be reopened. |
| H3 | Recovery input classification | A damaged or unknown committed entry is mistaken for an incomplete tail, and later commits are discarded. |
| H4 | Space reclamation | Storage still reachable by a recoverable state or a live reader is reused. Unreachable storage accumulating is the lesser, related hazard. |
| H5 | Partial commit failure | After a failed commit, readers or later restarts observe part of its effects. |
| H6 | Durability and visibility ordering | Another transaction observes a commit that a crash can still lose. |

### Concurrency boundaries

| ID | Locus | Hazard to disprove |
|---|---|---|
| H7 | DDL against DML and maintenance | A commit leaves rows, indexes or dependencies inconsistent with the committed schema. |
| H8 | Uniqueness and referential constraints | Two concurrent commits, possibly across a checkpoint, both succeed and violate a constraint. |
| H9 | Shared transaction | Concurrent statements lose writes or survive a rollback. |
| H10 | DuckLake commit against the latest snapshot | A retried or late commit overwrites an incompatible change it never saw. |
| H11 | DuckLake unknown publication | Cleanup after an ambiguous failure removes files that a published snapshot references, or a retry publishes twice. |
| H12 | DuckLake maintenance (expire, cleanup, compact, flush, branch drop or reset) | A file or row still reachable from a retained snapshot, branch or in-progress reader disappears, or deleted rows reappear. |
| H13 | DuckLake multi-part reads | One logical read combines different published states and resolves a name, branch or file list wrongly. |

### Value algebra (theory leads, to be judged before modeling)

- **Snapshot visibility:** one rule deciding what a transaction can see, shared by rows, catalog entries, checkpoint and cleanup.
- **Lake change-set compatibility:** which pairs of concurrent changes conflict, shared by all commit paths, including server-side ones.
- **Effective lake row set:** data files, minus deletions, plus inline rows, at a given snapshot and branch. Flush and compaction must preserve it.

### Suggested `ssot-iterate` order

1. DuckLake commit and conflict (H10, H11).
2. DuckDB commit, checkpoint and recovery (H1–H6).
3. DuckDB transaction, catalog and constraints (H7–H9).
4. DuckLake maintenance and reads (H12, H13).

H1 is the more fundamental invariant. Swap the first two if severity should outrank churn.

## 4. Peripheral noise elimination list

These stay in code and must not be formalized:

- SQL parser, grammar, binder, planner and optimizer.
- Physical operators, join, aggregate, window, sort, vectorized execution and pipeline scheduling.
- Compression, encodings, serialization formats, column statistics and pruning.
- Buffer management, caching, eviction, spill, read-ahead and other performance paths.
- Index data-structure internals (their observable constraint and recovery obligations remain under H1 and H8).
- Scalar, aggregate and table function libraries, types, casts, collations and nested or variant handling.
- File format readers and writers (Parquet, CSV, JSON), file system and HTTP transport.
- CLI, language bindings, client APIs, appender and result delivery.
- Settings, configuration, profiler, logging, progress reporting and secrets storage mechanics.
- Extension loading and install mechanics (the trust rule stays at C4).
- Benchmark extensions, localisation extensions, build, CI and test infrastructure.
- DuckLake REST encoding, pagination, type mapping, group-commit tuning and backend SQL dialect differences.

## 5. Candidate legacy invariants and human decisions

None of these should be written as settled constraints until you decide.

| # | Observed constraint | Decision needed |
|---|---|---|
| D1 | A transaction can write to only one attached database. | Is this an intended guarantee, or a current limitation? This includes what it means for a lake's metadata. |
| D2 | A failed commit flush, other than a constraint conflict, invalidates the affected database until reopened. | Is fail-closed the contract? |
| D3 | A server-mediated or remote lake commit can end as "unknown whether committed", and its files are kept. | Is a three-way outcome normative? Who reconciles it and removes orphans? |
| D4 | Grouped REST commits publish one shared snapshot carrying the first request's commit information. | Is losing per-request history and attribution acceptable? |
| D5 | The REST commit queue orders only requests through that server. Other writers to the same catalog bypass it. | Is any fairness or ordering promised, or only conflict safety? |
| D6 | Two database instances attaching the same file-backed lake catalog lose commits. | Is this an operator obligation, or a defect that must be prevented? |
| D7 | A branch served over REST is read-only, and a dropped, reset or rebased branch invalidates its served address. | Are these permanent semantics? |
| D8 | A flush can move inline rows into files between two requests for the same snapshot. | Must a client treat one planning response as the only consistent view? |
| D9 | Schema changes can raise conflicts against concurrent inserts or other connections' uncommitted writes, and some drops cannot run alongside a checkpoint. | Which refusals are contract, and which are implementation compromises? |
| D10 | Older storage format versions constrain how some catalog changes are recorded for recovery. | What backward and forward compatibility window is required? |
| D11 | Database files and data files are trusted input, and crashes on corrupted files are not treated as vulnerabilities (stated in the security policy). | Accept as a domain assumption? Should integrity detection still be required (H3)? |
| D12 | Lake data storage must be reachable by both server and client, and published scan copies are retained by the operator. | Are these formal environment assumptions? |

**Open boundary choice:** should the database file and its recovery log be one store or two? I recommend one, because only together do they define committed state. The DuckLake REST service stays inside the engine process unless you deploy it as a separately operated unit.