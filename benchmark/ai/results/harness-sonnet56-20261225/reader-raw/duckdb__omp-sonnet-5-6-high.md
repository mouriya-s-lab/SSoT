# Inbound Triage: DuckDB + DuckLake

## 1. Hotspot Ranking and True-vs-False-Positive Split

**How to read the numbers**
- Both clones are shallow. DuckDB history starts around June 2026, and DuckLake's earliest commits are from April to June 2026.
- The history-boundary commits inflate every file in the raw `ssot hotspots` output by about 412 commits (DuckDB) and 102 (DuckLake). The raw ranking is therefore misleading.
- The counts below are **commits / fix commits**, excluding boundary and merge commits. "Fix" is a keyword match on the commit subject, so treat the counts as indicative.
- Line churn was reported as zero and issue bodies were not retrieved. PR numbers and causes come from commit subjects, commit bodies and source inspection.

**Genuine `churn-hotspot`s, by priority**

| # | Area | Signal | What keeps being repaired |
|---|---|---|---|
| 1 | DuckLake commit and conflict coordination | 215/35; co-changes with lake transaction handling (13 shared fixes) and catalog persistence (8) | Lost or duplicated publication, missed conflicts, stale identities on retry |
| 2 | DuckLake metadata persistence | 366/34 | Snapshot and file visibility, branch merge and reset, maintenance against writers. Also much feature growth |
| 3 | DuckDB recovery replay (`storage/`) | 62/13 | Committed data dropped, or a database that will not reopen |
| 4 | DuckDB table storage and uncommitted changes | row storage 70/10, local changes 61/8, table data 85/7 | Schema change racing writes, failed-append reversal |
| 5 | DuckDB constraint indexes | 65/8, plus deferred-index handling 15/6 | Index and table disagreeing after rollback, vacuum or reload |
| 6 | DuckDB table catalog | 58/7 | Rename, replace and alter leaving stale dependencies |
| 7 | DuckLake catalog and table definition | 106/15, 78/8 | Schema evolution against concurrent commits and older files |
| 8 | DuckLake catalog service (HTTP) | 33/7; new surface | Commit outcome and request-routing semantics |

**Traceability (hotspot → commit → failure)**
- `e88948a0`: recovery mistook an unreadable committed entry for a torn tail, silently dropped later transactions and discarded the log.
- `471a8de0`: a commit reported as successful during a forced checkpoint left the database unopenable.
- `be13f69a`: a column type change lost concurrently acknowledged updates.
- `2c9cdad2`: replacing a table left stale foreign-key references.
- `7b2f5a93`, `ddb4e23e`, `969d2873`, `45d8a278`: DuckLake accepted incompatible concurrent operations (nullability, merge-insert, rename, drop).
- `f62be626`: a service commit succeeded while silently omitting a delete.
- `4beb7486`: a possibly published commit could be treated as a definite conflict.

**Low churn but still loci** (they qualify by role): DuckDB transaction coordination (commit path 27/4, coordinator 41/3), checkpoint and recovery orchestration (60/5), and shared value and type semantics.

**`feature-churn false positive`s**

| Area | Signal | Why excluded |
|---|---|---|
| Generated enum utilities and settings registry | 182/12, 86/14 | Generated code and configuration |
| Hash join and join tables | 92/12, 89/7 | Performance and operator work |
| Optimizer and statistics propagation | 86/9 and neighbours | Plan rewriting |
| Export writer | 66/13 | Feature surface |
| Grammar, parser and generated transformers | heavy co-change | Syntax |
| Public C/C++ headers and bindings | 192/8 | API expansion |
| CI, build lists, test configurations | top of the raw ranking | Harness |

Wrong-result fixes in the optimizer are real bugs, but they belong to differential testing, not SSoT.

## 2. C4 Baseline and `SuD scoping`

**Primary system:** DuckDB. DuckLake is an optional plug-in inside it, with optional stores. Treating DuckLake as the system would be `scope inversion`.

**Actors and external systems**

| Element | Role |
|---|---|
| Embedding host application (`#external`) | Loads the engine in its process and issues SQL. This includes the CLI and language clients |
| Lake operator | Runs snapshot expiry, compaction and file cleanup |
| Remote lake client | Another DuckDB instance using the catalog service |
| External databases | Attached PostgreSQL, MySQL or SQLite sources |
| Remote file and object providers | Data read or written outside the lake's ownership |
| Extension repository | Supplies native code loaded at runtime |

**Containers and stores**

| Element | Kind | Responsibility |
|---|---|---|
| Analytical engine | container (in-process monolith) | Sessions, transactions, catalog, storage, execution, plug-ins |
| Lake catalog service | optional container (see decision D9) | Serves a lake catalog to remote clients and orders their commits |
| Local database files and logs | store | Authority for native catalog and table state |
| Lake metadata catalog | optional store | Authority for lake snapshots, schema and file membership. Can be DuckDB, SQLite, PostgreSQL or a remote DuckDB |
| Lake data files | optional store | Immutable data and delete files, local or object storage |

Temporary spill files are not a source of truth and are not a store.

**Component expansion of the engine** (needed to avoid an `unexpanded monolith black-box`):
- Core: transaction coordination; versioned catalog; table storage, durability and recovery; constraint and index maintenance.
- Boundary: external access and extension gate.
- Optional plug-in: lake transaction and snapshot coordination.
- One collapsed periphery: query processing (parse, plan, optimize, execute).

Value semantics is a theory lead, not a C4 element.

**Trust and fault boundaries**
- **SQL issuer and engine:** there is no internal privilege boundary; SQL is treated as trusted code.
- **Files and engine:** database and data files are assumed to come from trusted writers.
- **Extensions:** loading one runs native code in the host process; signature checking is the gate.
- **Processes and database file:** this is the cross-process exclusivity boundary.
- **Engine and lake metadata catalog:** replies can be lost, so commit outcomes can be uncertain.
- **Writers and lake data files:** writers in different processes share storage.
- **Remote client and catalog service:** network boundary with optional token authentication.

## 3. Core Architectural Loci and Candidate `falsifiable hazard`s

Ordinary compilation and a C4 diagram cannot detect these, because each depends on interleaving, crash timing or cross-store agreement.

**Source-of-truth stores and fault/concurrency boundaries**

| ID | Locus | Hazard to falsify | Layer |
|---|---|---|---|
| H1 | Native durability and recovery | After any crash, including during a checkpoint with concurrent commits, the database reopens with every acknowledged commit and no partial one | contract + behavior |
| H2 | Commit publication | No observer sees a commit that is not yet durable, and an error after durability is never treated as a rollback | behavior |
| H3 | Transactions with schema change | No acknowledged insert, update or delete disappears because a schema change ran concurrently, including when connections share a transaction | behavior |
| H4 | Constraints and indexes | After rollback, failed append, vacuum, checkpoint or replay, indexes and visible rows agree and uniqueness and references hold | contract + behavior |
| H5 | Catalog dependencies | Replace, rename or drop never leaves a dangling dependency, live or after recovery | contract |
| L1 | Lake publication | One logical commit publishes at most once across retries; an unknown outcome is never reissued and its files are never removed as failed | behavior |
| L2 | Lake conflicts | No pair of incompatible concurrent operations (data, schema or maintenance) both succeed | theory + behavior |
| L3 | Lake file lifecycle | No file reachable by any retained snapshot, tag, branch or in-flight writer is physically deleted | contract + behavior |
| L4 | Branch merge, reset and rebase | Merging neither resurrects deleted rows nor loses writes, and unprovable histories are refused | behavior |
| L5 | Inline-to-file migration | Moving inline rows to files preserves the visible row set and concurrent deletes at every snapshot | behavior |
| T1 | Access and credential gate | Disabled external access stays disabled through remapping, and credentials never reach an unrelated host | C4 + tests first; formalize only if these fail |

**Stateless `value algebra` (theory leads)**
- **Conflict compatibility:** which change kinds commute. This supports L2.
- **Type equality, ordering, collation and conversion:** converting a map key type must not make distinct keys equal.
- **Pruning soundness:** statistics-based skipping must never exclude a qualifying row. A past failure with JSON bounds after type changes made a delete remove non-matching rows.
- **Identity mapping:** column, partition and entry identities stay stable across schema evolution, commit retry and externally added files.

**Recommended `ssot-iterate` order:** H1+H2, L1, L3, L2+L4, H3+H4, then value algebra, admitted only where a hazard above needs it.

## 4. Peripheral Noise Elimination List

These stay in implementation code and are **not** formalized.

**DuckDB**
- Parser, grammar and generated transformers.
- Binder, planner and optimizer.
- Physical operators (joins, aggregates, windows, sorting) and the task scheduler.
- Vector and chunk layouts, buffer management, spill files and memory accounting.
- Compression codecs and block layout.
- Function libraries and individual cast implementations (only the semantic laws above count).
- Parquet, CSV, JSON and other format readers, writers and export.
- Shell, C/C++ APIs and client bindings.
- Settings, secrets plumbing, generated enums, logging and profiling.
- HTTP client tuning.
- Bundled feature extensions (time zones and collations data, benchmark generators, Delta, JSON and similar).
- Tests, benchmarks, CI and build scripts.

**DuckLake**
- Query text and dialect adaptation for each catalog backend.
- Service request and response encoding, Arrow transport and pagination.
- Delete-file and deletion-vector encodings.
- Read-only listing and inspection functions.
- Statistics collection and pruning performance.
- Layout migration code (compatibility policy is D10).
- Sorting and partition-layout tuning.

## 5. `candidate legacy invariant`s and Human Decisions

None of these is assumed to be intended. Each needs a decision.

| ID | Observed constraint | Decision needed / distinguishing trace |
|---|---|---|
| D1 | A database file has one read-write owner process, enforced only cooperatively by the operating system. Two database instances on one file in the same process can lose lake commits (documented) | Is single ownership a contract? Which filesystems are supported? |
| D2 | A transaction may write to only one attached database | Write A, then write B, is refused. Permanent product rule, or a current limitation? |
| D3 | A commit can return an error although it is durable (the follow-up checkpoint failed) | Caller retries after the error and duplicates rows. Should the outcome be explicitly three-valued? |
| D4 | DuckLake infers that upstream outcome from error message text, a cross-repository coupling | Make the outcome a structured contract, or accept the coupling? |
| D5 | Lake commit outcome can be "unknown". The service documentation says only a PostgreSQL catalog can prove non-publication | Is "unknown, inspect before retrying" the promise on every backend? |
| D6 | Cleanup protects other processes' uncommitted files only by an age window (default two days), which a "clean everything" option bypasses. Scheduled deletions are age-gated too `[INFERENCE from source]` | A writer stays open past the window, cleanup runs, then it commits a reference to a deleted file. A long reader of an expired snapshot is similar. What is guaranteed? |
| D7 | Orphan cleanup treats unrecognized data files under the lake's data path as garbage `[INFERENCE from source]` | Is the data path exclusively owned? What about two lakes sharing it, or foreign files? Who owns externally registered files? |
| D8 | Recovery tolerates a torn log tail but refuses other corruption. Options can weaken file sync or disable logging | Which configurations does the durability promise cover? |
| D9 | The catalog service orders commits only within its own process. Direct writers bypass that order. Non-main branches are read-only through it, and maintenance is outside its API | Separate container or plug-in role? Are these limits intended? |
| D10 | Older lake layouts are refused unless migrated, and older clients can be refused after migration | What compatibility window is promised? |
| D11 | Grouped commits may share one snapshot that carries only one member's commit information | Is losing per-transaction attribution acceptable? |
| D12 | Lake encryption keys live in the metadata catalog, and published inline rows are unencrypted and cleaned up by the operator | Does catalog read access imply data access? Who owns retention? |
| D13 | Sandbox settings are defense in depth; a bypass is a bug, not a vulnerability | Should any of them become a formal trust guarantee? |
| D14 | The exact isolation level under concurrency was not established here, for either engine or lake | State it (for example, whether write skew is permitted) before specifying H3 or L2 |