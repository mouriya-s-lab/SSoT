# SSoT Inbound Triage: DuckDB + DuckLake

## 1. Hotspot Ranking & True-vs-False-Positive Split

**How to read the signal**
- `ssot hotspots` was run on both repository roots. It was rerun on the DuckDB storage, transaction, catalog, main and common areas, and on DuckLake's source and storage areas.
- DuckDB has 9,748 commits in scope, 3,286 of them fixes. DuckLake has 2,348, of which 235 are fixes.
- **Raw DuckDB counts are inflated.** Bulk merge and backport commits touch almost every file. Even the transaction area's build manifest shows 412 commits / 98 fixes, so I treat that as an approximate floor and rank by the excess above it [INFERENCE].
- Line churn is reported as zero everywhere, so it carries no signal.
- Causes come from local commit messages and focused reading. I did not check issues online or reproduce any failure.

**Genuine `churn-hotspot`s**

| Priority | Area | Commits / fixes | What keeps being repaired |
|---|---|---|---|
| 1 | DuckDB recovery log and replay (`wal_replay`, `write_ahead_log`) | 474/179, 435/141 | Telling an interrupted tail from real corruption; databases that cannot reopen after a crash |
| 2 | DuckDB checkpoint and database file (`storage_manager`, `checkpoint_manager`, `single_file_block_manager`) | 472/165, 454/152, 446/151 | Crash during checkpoint; commits that arrive during checkpoint; premature reuse of storage |
| 3 | DuckLake commit protocol (`ducklake_transaction_state`, `ducklake_transaction`) | 314/64, 337/58 | Unknown commit outcomes, conflict detection, retries, cleanup after failure |
| 4 | DuckDB transaction coordination (`duck_transaction_manager`, `commit_state`, `duck_transaction`) | 453/148, 439/143, 444/137 | Ordering of visibility, durability, rollback and reclamation |
| 5 | DuckLake metadata authority (`ducklake_metadata_manager`, PostgreSQL adapter) | 468/57, 184/37 | Snapshot lineage, expiry, and differences between catalog backends. Mixed: much of the churn is query construction |
| 6 | DuckDB versioned catalog (`catalog_set`, `dependency_manager`) | 432/136, 432/123 | Races between removing an object and creating a dependent. Modest churn, strong locus |
| 7 | DuckDB transaction-local and table data (`local_storage`, `data_table`, `row_group`) | 473/150, 497/174, 482/174 | Mixed: only write conflicts, commit and revert qualify; layout and scan work does not |

**Trace to key commits**

| Commit | Observed failure |
|---|---|
| `7a0dd78dc` (#27837) | A crash during checkpoint could leave the database permanently unopenable |
| `471a8de0c` (#27465) | A commit acknowledged during a forced checkpoint made the next open fail; removing the log to recover lost the data |
| `79a078f87` | Two individually accepted catalog changes produced a database that could not reopen |
| `a33b53acf` | A concurrent insert could miss the default value of a newly added column |
| `c6c3713d7` | A fatal failure could be attributed to a replacement database with the same name |
| DuckLake `79ab6ea9`, `57905e07`, `641596ac` | A commit reported as failed might already be in the catalog |
| DuckLake `aeb63c0f`, `88ffed78` | Cleanup could remove files still referenced or still being written |

**Co-change signal**
- DuckDB's transaction manager and transaction state share 104 fix commits, though the bulk merges inflate this.
- DuckLake's transaction and commit-state modules share 13 fix commits. Metadata management and commit state share 8.

**`feature-churn false positive`s**

| Area | Examples | Reason |
|---|---|---|
| Generated registries and configuration | `enum_util` (594/222, top of the root ranking), `config`, settings | Mechanical additions |
| Query processing | Hash join, optimizer, parser transformer, grammar | Performance and language growth |
| Formats and codecs | Parquet reader, compression, serialization | Format evolution |
| Public bindings | C and C++ interfaces, generated headers | High co-change, few shared fixes |
| Build and test material | CI workflows, test manifests, backend test profiles | Delivery plumbing |
| Buffering and caches | Buffer pool, external file cache | Resource tuning, no independent authority |

## 2. C4 Baseline & `SuD scoping`

**Primary `system`: DuckDB.** DuckLake is an optional extension loaded into the engine. It must not become the top-level subject, which would be `scope inversion`.

**Actors and external systems**
- **Data user or operator:** runs queries, attaches databases and performs maintenance.
- **Host application (external):** embeds the engine and shares its process and failure fate.
- **Other data sources (external):** files, remote endpoints and foreign databases read or written through connectors.
- **Extension distribution source (external):** supplies loadable code.

**Containers and stores**

| Element | Kind | Responsibility |
|---|---|---|
| Embedded DuckDB Engine | `container` | Executes queries and owns local transactions, catalog, persistence and recovery |
| Command-line Shell | `container` | Interactive host for the engine |
| Database File | `store` | Last completed checkpoint of catalog and data |
| Recovery Log | `store` | Committed changes not yet covered by a completed checkpoint |
| DuckLake Metadata Catalog (optional) | `store` | Authority for lake snapshots, lineage, file membership and small inlined data |
| DuckLake Data Storage (optional) | `store` | Immutable data and delete files; holds bytes, does not decide membership |
| DuckLake Catalog Server (optional) | `container` | A DuckDB process that serves a lake catalog to remote clients |

The Database File and Recovery Log are **jointly** authoritative: neither alone defines the committed state after a crash. Temporary spill files are not a source of truth.

**Main relationships**
- The host application and the shell submit work to the engine.
- The engine publishes checkpoints to the Database File, and appends to and recovers from the Recovery Log.
- With DuckLake loaded, the engine writes files to Data Storage and then publishes their membership in the Metadata Catalog.
- A remote client engine submits commits to the Catalog Server, which publishes them on its behalf.

**Avoiding an `unexpanded monolith black-box`.** The migration baseline stops at containers, but the engine should be the first one expanded. Suggested coarse components:
1. Transaction Coordination
2. Versioned Catalog
3. Table Storage
4. Checkpoint and Recovery
5. Query Processing (peripheral, one box)
6. Extension and Connector Host (peripheral, one box)
7. DuckLake Extension (optional)

**Trust and failure boundaries**
- **Host to engine:** no process isolation; a host crash is an engine crash.
- **Engine to local storage:** writes may be partial, and a failed durability request leaves the outcome uncertain.
- **Opened database files and logs:** untrusted input. Recent fixes repeatedly harden replay against malformed content.
- **Engine to loaded extension:** extension code runs with the engine's full authority.
- **Engine to lake catalog and storage:** separate failure domains with no shared atomic commit.
- **Remote client to catalog server:** a lost reply does not reveal whether the commit happened.

**Open structural choice.** Remote catalog servers can be modeled as another deployment of the same engine, or as a distinct container. I recommend a distinct container, because commit queuing and ambiguous replies only exist there.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

Compilation and C4 cannot catch these hazards: each depends on event ordering, a crash point, or a relation between independently valid states.

### `source-of-truth store`

**S1. Database File + Recovery Log (first priority)**
- **H1, checkpoint crash equivalence:** after a crash at any point in a checkpoint, reopening loses a committed transaction, applies one twice, or exposes an uncommitted one. This includes commits that arrive during the checkpoint.
- **H2, premature reuse:** storage reachable from the last valid checkpoint is overwritten before its successor is durable, so neither version can be opened.
- **H3, tail versus corruption:** recovery silently discards a fully committed transaction as if it were an interrupted tail, or refuses a database whose only defect is an unfinished final transaction.

**S2. Versioned Catalog**
- **H4, dependency race:** one transaction removes an object while another creates something that depends on it. Both commit, leaving a dangling dependency or an unrecoverable database. Both commit orders must be covered.

**S3. DuckLake Metadata Catalog**
- **H5, split authority:** a visible snapshot names a missing file, or a reader treats an unpublished file as lake content.
- **H6, unsafe reclamation:** expiry or cleanup removes a file still reachable from a retained snapshot, tag, branch, second registration or in-progress operation.
- **H7, lineage identity:** a branch is reset, or dropped and recreated under the same name. An existing session then reads or writes the new lineage as if it were the old one.

### `fault/concurrency boundary`

**F1. Local commit, visibility and durability**
- **H8, early acknowledgment:** a commit reported successful is absent after restart, or another transaction observes a commit that a crash then erases.
- **H9, checkpoint-substituted durability:** a large commit relies on a checkpoint instead of the log. The checkpoint fails, yet later commits that assumed the change existed survive.
- **H10, snapshot violation:** a transaction sees a mixture of states, overwrites a concurrent change, or loses an old version it still needs.
- **H11, failure containment:** after an indeterminate persistence failure, in-flight work still publishes to that database, or an unrelated attached database is disabled.

**F2. DuckLake optimistic commit**
- **H12, unknown outcome:** the catalog accepts a commit but the reply is lost. The client then publishes it twice, or deletes files the published snapshot uses.
- **H13, stale rebase:** a retry publishes changes validated only against its original snapshot, missing an intervening incompatible change.
- **H14, grouped commit:** a group with an uncertain outcome is replayed one by one, duplicating some members.

**F3. DuckLake data relocation**
- **H15, non-equivalent move:** moving inlined rows to files, or compacting files, races with a delete. Rows disappear, reappear or are counted twice at some retained snapshot.

### Shared stateless `value algebra`

These are theory leads, not C4 elements.

| Candidate | Used by | Falsifiable law |
|---|---|---|
| **V1. Snapshot visibility order** | Transactions, catalog, table data, reclamation | A version is reclaimable only if no current or future permitted snapshot can need it |
| **V2. DuckLake change compatibility** | Initial commit, retry, grouped commit, branch merge | Changes declared compatible preserve both intents; incompatible changes are never both accepted |
| **V3. Lineage reachability** | Time travel, tags, branches, expiry, cleanup | Every retained reference resolves to exactly one lineage, and everything it reaches is retained |
| **V4. Conservative statistics** | Writes, merges, file pruning | Combined bounds never exclude a matching value; unknown stays unknown |
| **V5. Storage compatibility** | Catalog changes, checkpoint, log, replay | Accepted content is readable at the declared compatibility level, or rejected before commit |

V1 to V3 have the strongest case. V4 and V5 should first be judged against ordinary property and compatibility tests.

### Recommended formalization order

1. Local commit, checkpoint and recovery: H1–H3, H8, H9, H11
2. DuckLake publication and unknown outcome: H5, H12–H14, with V2
3. DuckLake retention and lineage: H6, H7, with V3
4. Local isolation and catalog dependencies: H4, H10, with V1
5. DuckLake data relocation: H15

Keep the smallest participant set for each: two writers, one reader, one checkpoint or cleanup actor, and a crash or lost reply where relevant.

## 4. Peripheral Noise Elimination List

These stay in implementation code, or as one coarse C4 box.

**DuckDB**
- Parser, grammar, binder, planner and optimizer
- Physical operators: joins, sorting, aggregation, windowing, vectorized execution
- Task scheduling and parallel query execution
- Scalar, aggregate and table functions; casts, collations, time zones
- Compression methods, statistics encoding and physical data layout
- Buffer eviction, memory accounting, temporary spill and file caches
- Index internals; only their commit and recovery obligations belong to S1 and F1
- Parquet, JSON, CSV and other format adapters
- Settings, generated registries, logging, profiling and progress reporting
- Language bindings, public interface wrappers and the shell's user interface
- Extension packaging, download and autoloading; signature trust would need its own security review
- Secret-provider plumbing and encryption codecs
- Benchmarks, test harnesses, build scripts and CI

**DuckLake**
- Metadata query construction and backend dialect adaptation
- Remote request encoding, routing and response formatting
- File scanning, name mapping, partition and sort evaluation
- Geospatial and semi-structured statistics internals
- Listing, inspection and option functions
- Routine schema, view, macro and comment changes, beyond their entry in V2
- Compaction file selection and sizing; only result equivalence belongs to H15
- Backoff tuning and commit-queue throughput
- Catalog initialization and version-upgrade steps, unless a concrete upgrade hazard is raised

## 5. `candidate legacy invariant`s & Human Decisions

None of these should be written as settled requirements without an owner's decision.

| # | Observed constraint or compromise | Decision needed |
|---|---|---|
| D1 | One transaction may modify only one persistent attached database | Permanent contract, or a limit until cross-database atomic commit exists? |
| D2 | If persistence confirmation fails after a local commit is published, the caller gets an error but restart may still recover the commit | Is "outcome unknown" part of the public contract, and how must callers reconcile it? |
| D3 | A large commit may depend on a checkpoint for its durability, so a checkpoint failure can become a commit failure | Intended semantics, or a performance compromise? |
| D4 | A catalog change is rejected if another active transaction changed the same object, even if that one later aborts; source comments call this a catalog limitation | Preserve early rejection, or allow waiting or later resolution? |
| D5 | An ordinary explicit checkpoint refuses to run beside active writers; the forced form waits and holds back new transactions | Is this availability tradeoff guaranteed behavior? |
| D6 | Some configurations weaken or disable log-based durability | Confirm that these modes are outside the crash-safety guarantees |
| D7 | Older storage compatibility levels reject newer features or use older representations | Which versions are supported, and is readability by older releases promised after every checkpoint? |
| D8 | Read-only opening can reconstruct pending changes without finishing recovery on disk | Is non-mutating recovery guaranteed, including after an interrupted checkpoint? |
| D9 | DuckLake documentation warns that two independent attachments of one local catalog file can lose commits | Operator obligation, or must the system prevent it? |
| D10 | DuckLake deletes conflict with concurrent inserts into the same table, even when the delete matched no rows | Intentional protection of the delete's meaning, or conservative granularity? |
| D11 | Only the PostgreSQL-backed path is documented as looking up whether an uncertain commit was published | Must all backends offer equal reconciliation, or is "unknown" acceptable? |
| D12 | DuckLake partly classifies conflicts and durable outcomes from human-readable diagnostics | Accept this cross-system coupling, or require an explicit outcome contract? |
| D13 | Uncertain commits keep their files, trading possible leftovers for safety | Who owns eventual cleanup, and what evidence permits deletion? |
| D14 | Orphan cleanup relies partly on an age threshold | Is there a guaranteed maximum writer or reader lifetime that makes the threshold safe? |
| D15 | Branch writes allow fewer change types than the main line; merge and rebase need their own transaction; remote service is narrower still | Permanent branch model, or staged feature delivery? |
| D16 | Some metadata backends expose concurrent commits within one transaction, and branch writes are then restricted | Is a uniform snapshot guarantee required across supported backends? |
| D17 | The newest lake snapshot cannot be expired | Confirm as a permanent retention guarantee |

**Decide first:** D2, D3, D6, D11 and D14. They determine what "committed", "failed" and "safe to delete" mean in the first three formalization slices.