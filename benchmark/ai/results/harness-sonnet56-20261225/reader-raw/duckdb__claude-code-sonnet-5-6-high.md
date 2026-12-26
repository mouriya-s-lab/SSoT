# DuckDB + DuckLake Inbound Admission Triage Report (`ssot:hotspot` + `ssot:reader`, Read-Only)

## 1. Hotspot Ranking & True-vs-False-Positive Split

**Evidence Basis**
- Both repositories are shallow clones. DuckDB's history starts on 2026-06-17 and DuckLake's starts on 2026-04-20, both through 2026-12-24.
- Absolute counts from `ssot hotspots` are inflated (even build manifests inside subdirectories report hundreds of commits), likely due to merge commits and the shallow-clone boundary.
- The "fix-related / total commits" figures below were recalculated using non-merge commits, excluding very large bulk commits. "Fix-related" is classified by commit-subject keywords and should be used for ranking only.
- Both roles were performed directly by the main session without dispatching separate subagents. Failure conclusions come from commit messages, issues/PRs, and overview documentation, without runtime reproduction.

### True `churn-hotspot`s (by Admission Priority)

| # | Area | Intensity | Recurring Fault Class |
|---|---|---|---|
| 1 | DuckLake commit and transaction state | Two core files at 88/279 and 87/302; densest co-occurring fixes | Indeterminate commit outcome, concurrent conflicts, post-failure file disposal |
| 2 | DuckLake metadata catalog access and PostgreSQL adapter | 71/432, 40/149 | Inconsistent commit and expiration-cleanup behavior across catalog backends |
| 3 | DuckLake maintenance operations (flush, compaction, cleanup, expiration) | 16–22 per file | Deletion of files still referenced or being written; lost deletion intent |
| 4 | DuckDB publication of transaction-local changes and table data | 20/58, 14/84; frequently co-fixed | Mid-commit failure; interleaving with DDL or checkpointing |
| 5 | DuckDB persistence and recovery (WAL replay, checkpoint, block reclamation) | Replay 15/59, storage area 92/407 | Database unopenable after crash, loss of acknowledged commits, space leaks |
| 6 | DuckDB transaction coordination | 26/110 | Commit boundaries, multi-database transactions, shared-transaction concurrency |

### Key Provenance Chains

**DuckDB**

| Failure Symptom | Evidence |
|---|---|
| Process killed or power lost when a commit triggers a checkpoint, leaving the database permanently unopenable | `7a0dd78dc`, [#27837](https://github.com/duckdb/duckdb/issues/27837), [PR #29393](https://github.com/duckdb/duckdb/pull/29393) |
| Commit acknowledged during checkpoint; database fails to open on restart, forcing WAL discard | `471a8de0c` |
| Complete but unrecognized WAL record treated as a truncated tail, silently losing subsequent committed transactions | `e88948a00` |
| Older version opening a compatible-format file silently skips and deletes the entire WAL | `de8202b1b`, [#28725](https://github.com/duckdb/duckdb/issues/28725) |
| After a mid-checkpoint crash, recovery permanently fails on some platforms | `1a1512d72`, [#24767](https://github.com/duckdb/duckdb/issues/24767) |
| Mid-commit publication failure can leave published state that cannot be rolled back | `9580c0241`, `457ce70fa`, `b8db5e76c` |
| Commits concurrent with checkpointing cause permanent storage space leaks | `b43858477`, `9daa16430` |
| Column-addition backfill misses concurrently committed rows, leaving the new column silently NULL | `a33b53acf` |

**DuckLake**

| Failure Symptom | Evidence |
|---|---|
| Commit delivered but acknowledgment lost, causing errors in file disposal and retry | `a6dd56e6`, `ffa3f922`, `79ab6ea9`, `57905e07`, `641596ac` |
| Orphan cleanup deletes newly committed, externally referenced, or in-flight files | `9bfa7fd2`, `aeb63c0f`, `b28f0c67`, `a185cf90`, `88ffed78` |
| Maintenance operation inside a read-only transaction deletes files | `d6513128` |
| After target inlined rows are concurrently flushed, a delete is silently lost while still reporting success | `f62be626` |
| Adding a column and then renaming the table in a single transaction commits successfully, but the table becomes permanently unreadable thereafter | [#1332](https://github.com/duckdb/ducklake/issues/1332) |
| Non-conservative file pruning causes queries to miss rows and DELETE to delete wrong rows | [#1683](https://github.com/duckdb/ducklake/issues/1683), [#1559](https://github.com/duckdb/ducklake/issues/1559), `393f6e94`, `8f4e483b` |

### `feature-churn false positive`

| Area | Intensity | Rationale |
|---|---|---|
| Optimizer | 77/676 | Wrong results are genuine bugs, but belong to query-rewrite equivalence and should be handled via differential testing |
| Parser and generated grammar | 70/418 | Syntax extensions |
| Execution operators, functions, type casts | 88/593, etc. | Performance and feature iteration |
| Generated enum artifacts, generated C API headers, configuration options | Enums 21/177 | Generated artifacts and API surface expansion |
| File-format readers/writers, HTTP utilities | 34/297, etc. | Codecs and external I/O wrappers |
| Test manifests and CI configs in the root ranking | Top of raw ranking | Engineering noise |
| DuckLake branches and REST service | Heavy commits within window | Primarily new feature development; parts affecting commit outcomes and file liveness are folded into Section 3 |

## 2. C4 Baseline & `SuD scoping`

**Primary `system`**: In-process analytical database (DuckDB). DuckLake is an optional lakehouse capability and must not be inverted into the primary subject, which would constitute `scope inversion`.

**Container Layer**

| Element | Kind | Responsibility |
|---|---|---|
| Embedded engine | `container` (primary monolith) | Processes sessions, queries, and transactions inside the host process |
| DuckLake catalog service (optional deployment topology) | `container` | Reads the catalog and commits transactions over the network on behalf of remote clients |
| Database file and write-ahead log | `store` | `source-of-truth store` for local database catalog and data, one set per attached database |
| Lake metadata catalog | `store` | Snapshot history and file reference mappings for the lake; may be a local database file, SQLite, PostgreSQL, or remote DuckDB |
| Lake data storage | `store` | Data files and delete files on local or object storage |
| Persistent credential store | `store` | Credentials for accessing external services; stops at C4 |

**The primary container must be expanded to `component`s** to avoid an `unexpanded monolith black-box`:
- Transaction coordination (including multi-database transactions)
- Multi-version catalog
- Commit and persistence (publication, checkpoint, recovery)
- Lakehouse transactions and commits (optional)
- Lakehouse maintenance (optional)
- Query processing (parsing, planning, optimization, and execution grouped as one peripheral block)
- Extensions and external access (peripheral block)

**`actor`s and External Systems**
- Host applications embedding the engine; CLI analytical users.
- Remote file and object services, extension distribution sources, other database systems.
- Other DuckDB instances acting as clients of the catalog service.

**Primary Call Directions**
- Host application invokes the engine.
- Engine reads and writes local database files.
- Lakehouse components write to data storage first, then publish to the metadata catalog.
- Remote clients submit metadata commits to the catalog service while reading and writing data storage directly.

**Trust Boundaries**
1. There is no privilege boundary between the host application and the engine; SQL is treated as code, as explicitly stated in the security policy.
2. Database files and format files are assumed to be written by trusted parties; attaching an unknown database file is akin to loading code.
3. Extensions enter the host process as native code; signature verification forms the boundary.
4. The catalog service gates only metadata commits. Data files are accessed directly by clients, so access control resides on the storage side.
5. The metadata catalog and data storage are two independent failure domains with no shared atomic commit.

**Deployment Topologies** (recommend separate deployment views): single process with local files; multiple processes coordinating via a shared metadata catalog and data storage; catalog service with remote clients.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

The carriers below are only leads; whether to model them is decided by `ssot-judge`. Neither C4 nor routine compilation can catch these defects because they appear only at specific crash points, interleavings, or value boundaries.

| # | Locus (Category) | Candidate `falsifiable hazard` | Lead |
|---|---|---|---|
| H1 | Local persistence (`source-of-truth store`, fault boundary) | After a crash at any step of checkpointing or recovery, reopening yields state missing an acknowledged commit, or fails to open altogether | behavior |
| H2 | Log interpretation (`value algebra`) | A complete but unrecognized record is classified as a truncated tail, causing committed transactions to be discarded | theory or contract |
| H3 | Commit publication (fault boundary) | After a mid-commit failure, partial changes become visible while the database continues accepting operations | contract, behavior |
| H4 | Commit and checkpoint interleaving (concurrency) | A commit is neither wholly before nor wholly after a checkpoint, causing data loss, leaks, or double counting | behavior, mergeable with H1 |
| H5 | DDL and concurrent DML (concurrency) | Concurrently committed rows bypass a new table definition, or updates/deletes targeting a replaced table still report success | behavior |
| H6 | Shared transactions (concurrency) | After one connection rolls back, another connection can still commit changes from the same transaction | behavior |
| H7 | Snapshot visibility and version reclamation (`value algebra`) | Versions still visible to an older snapshot are reclaimed, or uncommitted versions are read by another transaction | theory |
| H8 | Lake commit conflict detection (`source-of-truth store`, concurrency) | Two semantically conflicting commits both succeed, or a retry causes misaligned references or lost deletes | contract, behavior |
| H9 | Lake metadata integrity (`source-of-truth store`) | A successful commit leaves the catalog in a permanently unreadable state | contract (invariant) |
| H10 | Cross-store publication (fault boundary) | When an acknowledgment is lost, files of an already-published commit are deleted, or the same change is published twice | behavior |
| H11 | File liveness determination (`value algebra`) | A file still referenced by any retained snapshot, any branch, an open transaction, or an in-flight write is deleted | theory, behavior |
| H12 | Conservativeness of file pruning (`value algebra`) | A file containing matching rows is skipped, typically around type changes, time zones, collations, or partition expressions | theory |

**Recommended `ssot-iterate` Order**
1. H10 and H11 (DuckLake dual-store fault boundary; highest risk of irreversible deletion)
2. H8 and H9
3. H1, H2, H4
4. H3, H5
5. H12
6. H7, H6

## 4. Peripheral Noise Elimination List

The following items stop at C4 or remain in implementation code without formalization.

**DuckDB**
- SQL parsing, grammar files and generated code, binding, and planning.
- Optimizer, join ordering, cardinality estimation, and statistics propagation.
- Physical operators, vectorized execution, task scheduling, recursion, and window execution.
- Scalar and aggregate functions, type casts, and collation implementations.
- Compression encodings, vector layouts, and serialization format details.
- Buffer pool, memory allocation, eviction, temporary spilling, and external file cache. Retain only the property that failures must not corrupt persistent state.
- Index internal structures. Atomicity of constraints with commit publication belongs to H3.
- CSV, JSON, Parquet, and other format readers/writers, as well as COPY export.
- C API, ADBC, C++ wrappers, language bindings, and the CLI shell.
- Configuration options, logging, profiling, HTTP utilities, and retries.
- Extension installation/packaging, credential CRUD, built-in domain extensions, build systems, and CI.

**DuckLake**
- REST routing, codecs, pagination, and service administration wrappers.
- SQL dialect assembly and type mappings for each catalog backend. Their isolation-semantic differences are not noise; see Section 5.
- Listing, informational queries, and change-feed read-only functions.
- Routine CRUD for views, macros, tags, and default values.
- Performance mechanisms for partitioning and sorting, compaction file-selection heuristics, parallel I/O, and memory quotas. Pruning correctness belongs to H12.
- Error wording, benchmarks, and test templates.

## 5. `candidate legacy invariant`s & Human Decisions

The following constraints are externally observable. Until the user makes a decision, they must neither be written as established constraints nor discarded.

### `candidate legacy invariant`

| # | Observed Constraint | Decision Needed |
|---|---|---|
| D1 | A transaction can write to at most one attached database (excluding temporary and system databases) | Is this a long-term contract or a temporary limitation from lacking cross-database atomic commit? |
| D2 | A local database file permits only a single read-write process, or multiple read-only processes | Should this be recorded in requirements as a deployment premise? |
| D3 | No serializable guarantee was found in this pass; write-write conflict detection was observed | What is the isolation level, and is write skew acceptable? |
| D4 | Manual checkpoint fails while other write transactions are active; certain DDL cannot run concurrently with checkpointing | Is this an external behavioral commitment or a relaxable implementation trade-off? |
| D5 | On an unrecoverable commit error, an attached database is deactivated individually, whereas the default database deactivates the entire instance | Is this fault-isolation scope intended? |
| D6 | Known overly strict rejections exist for foreign keys and certain index scenarios | Should these be preserved as user-visible restrictions? |
| D7 | DuckLake does not support primary keys, unique constraints, foreign keys, CHECK constraints, indexes, or sequences | Is this a permanent format-layer trade-off or a roadmap gap? |
| D8 | On an indeterminate commit outcome, only some catalog backends query back to verify; others retain files and report unknown | Do user retries require deduplication guarantees, and who handles leftover files? |
| D9 | Concurrency semantics vary by catalog backend and isolation level; some combinations reject branch writes | Which backends are in the SuD, and is uniform behavior required? |
| D10 | Orphan cleanup can only identify open transactions within the same instance (per commit messages) | See note below |
| D11 | Direct writes and maintenance operations bypassing the catalog service do not participate in server-side commit queuing | Are mixed writers allowed, and are there guarantees on fairness or conflict rate? |
| D12 | Older versions reading databases and catalogs written by newer versions are constrained by format versions | Are downgrade compatibility and in-place migration hard requirements? |
| D13 | Lake encryption keys are stored alongside file records in the metadata catalog | Is "read access to the catalog implies ability to decrypt data" acceptable? |

**Note on D10**: In-flight files from cross-process writers appear to be protected only by a configurable time grace period. This is an inference from commit messages, not yet verified in the implementation or reproduced. If accurate, cleanup that bypasses the grace period running concurrently with writes could delete in-flight files. Recommend verifying this first before deciding whether it is an operational premise or a defect.

### Scope Questions

1. Should the SuD cover DuckDB and DuckLake in one design directory or split into two? Recommend one directory, with DuckLake as an optional `component` group plus two `store`s.
2. Branches and the REST service are still evolving rapidly. Recommend including only their impact on H10 and H11 in the initial phase.
3. The server-side implementation of the remote DuckDB protocol (quack) does not live in either repository. Recommend treating it as an external system.

### Overview Excerpts Ready for `ssot-requirement`

- "DuckDB runs in-process inside your application, so there is no separate server to manage" (DuckDB README)
- "DuckLake stores table metadata in a SQL database … while still providing ACID transactions, snapshots, and time travel." (DuckDB README, abridged in the middle)
- "It has no internal privilege boundary and no notion of an untrusted user inside the engine." (DuckDB SECURITY, `domain assumption`)

---

Both repositories had clean working trees at the end of exploration; no files were created or modified in this phase. No design directory exists yet, so `ssot check` was not run.