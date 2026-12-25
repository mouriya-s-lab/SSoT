# SSoT Inbound Triage: DuckDB + DuckLake

## 1. Hotspot Ranking & True-vs-False-Positive Split

**Scope and confidence**
- Analysed at `duckdb` `0a7e8df597` and `ducklake` `fb3034be00`.
- Both clones are shallow. Visible history starts around 2026-06-17 (`duckdb`) and 2026-04-20 (`ducklake`).
- In `duckdb`, shallow-boundary commits inflate `ssot hotspots` per-file counts: nearly every core file shows 400+ commits. I did not rank on those figures.
- DuckDB is ranked by non-merge commit counts, shown as total / fix-like. "Fix-like" is a keyword match on commit messages, so treat it as indicative only.
- DuckLake figures come from `ssot hotspots`, shown as commits / fix commits.
- Issue lookup was disabled, so issue context comes from commit messages only.
- This was one pass covering both the hotspot and reader roles. No files were changed.

**Genuine architectural hotspots**

| Rank | Area | Signal | What is repeatedly repaired |
|---|---|---|---|
| 1 | DuckLake commit and transaction coordination (`ducklake/src/storage/ducklake_transaction_state.cpp`, `ducklake_transaction.cpp`) | 314/64 and 337/58, changing together in fixes | Commit conflicts, ambiguous publication, expiry racing commits, branch drop or reset during work |
| 2 | DuckLake metadata authority (`ducklake_metadata_manager.cpp` and the `metadata_manager/` backends) | 468/57; Postgres backend 184/37 | Snapshot visibility, deletion of still-referenced files, behaviour differing by catalog backend |
| 3 | DuckDB transaction and catalog (`src/transaction`, `src/catalog`) | 106/20 and 177/36 | Schema change racing writes, rollback, dependency integrity |
| 4 | DuckDB durability and recovery (WAL replay and write, checkpoint, block and metadata persistence) | Replay 29/8; metadata persistence 12/8 | Torn checkpoint, replay correctness, corrupt input, fatal-error containment |
| 5 | DuckDB stored table data (`src/storage/table`) | 259/51 | Mixes correctness with compression and scan work. Formalize only the visibility and persistence part. |

**Traced examples**

| Commit (issue) | Observable failure or risk |
|---|---|
| `duckdb` `7a0dd78dc` (#27837) | A kill or power loss during checkpoint could leave the database permanently unopenable, with both old and new checkpoints lost |
| `duckdb` `a33b53acf` | Adding a column while others inserted could leave rows without the default |
| `duckdb` `c6c3713d7` | After a fatal commit, in-flight work could still publish, or the wrong database could be invalidated |
| `ducklake` `2f3733b3`, `4beb7486` | A commit that may already be durable must not be treated as failed, with its files discarded |
| `ducklake` `9bfa7fd2`, `aeb63c0f` | Cleanup could delete files that were committed or still referenced |
| `ducklake` `b1bed4f1`, `af50b817` | Expiry could remove history that branches still read, or an interrupted expiry could leave residue |
| `ducklake` `45d8a278` | A drop or replace could commit after a concurrent rename |

**Feature-churn false positives**
- Optimizer (1076/163), execution operators (1005/205), functions (980/200), parser and grammar (605/111), Parquet codec (376/68) and type utilities.
- These have many fixes, and some are wrong-result defects. Tests and ordinary code review are the right tools for them.
- Also excluded: generated enum and API headers, CI and test configuration, and buffer and temporary-file performance tuning.

## 2. C4 Baseline & SuD Scoping

**Primary system:** the DuckDB analytical database. DuckLake is an optional extension loaded into it, not the system that DuckDB serves. This avoids scope inversion.

**Actors and external systems**
- Embedding application or CLI user: trusted, and controls which SQL runs.
- Remote clients: only when the process is exposed over the Quack protocol or the DuckLake REST service.
- Extension repositories: a source of native code.
- External data sources: HTTP and object-store files, and external databases queried in place.

**Containers and stores**

| Element | Kind / technology | Responsibility |
|---|---|---|
| Database engine process | container, in-process library or CLI | Query execution, transactions, catalog, recovery, extension hosting. DuckLake runs inside it. |
| Database file and write-ahead log | store, local files | Authority for local data, catalog and recovery |
| DuckLake metadata catalog | store, DuckDB, SQLite or Postgres database (optional) | Authority for lake snapshots, schema, branches and file membership |
| DuckLake data files | store, local or object storage (optional) | Row data and delete information referenced by the catalog; some rows may instead be held inline in the catalog |

**Trust boundaries**
- The engine has no internal privilege boundary. SQL is executable code, and loaded extensions run with host privileges.
- Data files, including database files, are assumed to come from trusted writers.
- The remote-serving modes are the network boundary.
- Lake storage can be shared by several engine processes, so it is a separate failure and concurrency domain.

**Avoiding an unexpanded monolith:** keep the baseline at container level. Then expand only the engine into these coarse components:
- transaction and catalog
- durability and recovery
- DuckLake coordination (optional)
- remote serving (optional)
- everything else as one query-processing block

**Undecided boundary:** whether Quack is inside this system or external. Its implementation was not located in this review; DuckLake only shows a catalog backend for it.

## 3. Core Architectural Loci & Candidate Falsifiable Hazards

In priority order for `ssot-iterate`:

1. **DuckLake publication and conflict** (`ducklake/src/storage`; concurrency and fault boundary)
   - H1: Two writers with incompatible changes both succeed.
   - H2: A commit reported as failed has in fact been published, and its files are then removed.
   - H3: A retried commit applies twice, or applies against a schema or branch that has since changed.
2. **DuckLake file and history reclamation** (`ducklake/src/functions`, metadata backends; source of truth)
   - H4: Cleanup deletes a file still reachable from a live snapshot, branch, tag or open transaction.
   - H5: A crash or failure during expiry or flush leaves the catalog referring to missing data, or loses rows.
3. **DuckDB checkpoint and replay** (`duckdb/src/storage`; source of truth)
   - H6: A crash at any point loses an acknowledged commit, exposes an unacknowledged one, or leaves the database unopenable.
   - H7: Replay after a second crash produces a different result from a single replay.
4. **DuckDB transactions and schema change** (`duckdb/src/transaction`, `src/catalog`; concurrency)
   - H8: A concurrent write and schema change both commit, leaving rows or dependencies inconsistent.
   - H9: A rolled-back or failed transaction stays visible.
   - H10: After a fatal commit failure, the affected database still accepts or publishes work.
5. **Snapshot visibility and file-pruning values** (stateless value algebra; theory candidate only)
   - H11: Different paths disagree on whether a row version or file is visible in a snapshot or branch lineage.
   - H12: Pruning bounds exclude a file that holds matching rows. `ducklake` `3400ca8` (#424) records missed rows after a column type change.

**Admission:** H1–H6 and H8 justify contract and behaviour modelling first, because type checks and the C4 view cannot expose bad interleavings. H7 and H9–H12 need the formalization admission check before any module is created.

## 4. Peripheral Noise Elimination List

Keep these in implementation code:
- Parser, binder, planner and optimizer.
- Physical operators, the parallel scheduler and expression execution.
- Function, cast and type libraries.
- Compression, encodings and serialization formats.
- Buffer eviction, temporary spill, external file caches and statistics caches. Pruning *safety* (H12) stays in scope.
- Index data structure internals. Their participation in commit and recovery stays in scope.
- Parquet, JSON, CSV, ICU, TPC-H/DS and Delta extensions.
- C/C++ APIs, CLI rendering, profiling, logging and settings.
- Extension download and packaging mechanics. The trust rule on what may be loaded belongs in the C4 view and requirements.
- REST wire encoding, pagination, routing and Arrow transport. Commit semantics through REST stay in scope.
- Benchmarks, build, CI, tests, documentation and third-party code.

## 5. Candidate Legacy Invariants & Human Decisions

None of these should be treated as a requirement until you decide.

| # | Observed constraint or compromise | Decision needed |
|---|---|---|
| 1 | A local database file has restricted multi-process access: conflicting opens are refused | Is single-writer-process a product guarantee or a current limitation? |
| 2 | An error in one attached database can invalidate that database until it is reopened | Is this containment scope the contract? |
| 3 | Older storage versions reject some newer schema features | What backward and forward compatibility window is promised? |
| 4 | DuckLake format migration is opt-in for older catalogs | Must old catalogs stay usable without migration, and for which versions? |
| 5 | DuckLake guarantees can differ by catalog backend (locking, concurrent visibility, single-connection catalogs) | One guarantee for all backends, or a stated guarantee per backend? |
| 6 | A commit outcome can be ambiguous, and files are kept in that case | Is "unknown outcome, never delete" the intended contract? |
| 7 | Expiry and concurrent commits can delay or refuse each other | What progress and fairness promise applies, if any? |
| 8 | A maintenance or orphan cleanup protects files of running work only within what it can observe | Must it be safe against writers in other processes? Verify this before stating any guarantee. |
| 9 | The DuckLake REST service takes an optional access token and listens on the local host by default | Is unauthenticated serving acceptable, particularly on non-local addresses? |
| 10 | The security policy excludes crashes from corrupted database files and treats untrusted SQL as out of scope | Confirm these as domain assumptions. They limit what recovery modelling must cover. |
| 11 | DuckLake branches add lineage rules to expiry, cleanup and merge, and the current format version is still a development version | Are branches stable enough to formalize now? |

**Source for item 10:** `duckdb/SECURITY.md` states: "DuckDB trusts the embedding application to use its APIs correctly and control which SQL is executed."