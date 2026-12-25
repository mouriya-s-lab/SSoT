# Inbound triage report: DuckDB + DuckLake

**Basis**
- The run was read-only, and both working trees are still clean. It covers DuckDB at `0a7e8df59` and DuckLake at `fb3034be`.
- `ssot hotspots` ran on both repository roots and on 17 core subdirectories.
- Both clones are shallow and hold no file contents for past commits. History starts 2026-06-17 for DuckDB and 2026-04-20 for DuckLake.
- **The raw `ssot hotspots` counts are inflated.** Each history-boundary commit counts as touching every file, and line churn reads zero. The figures below leave out boundary and merge commits, which leaves 9,675 DuckDB commits and 2,257 DuckLake commits.
- "Defect-worded" is a keyword match on commit subjects. It is a signal, not a defect count.
- Hazards come from commit messages, linked issues and boundary documents. I did not reproduce any of them.

## 1. Hotspot Ranking & True-vs-False-Positive Split

Areas overlap, so shares do not add up to 100%.

### Genuine `churn-hotspot`s

| Rank | Area | Share of commits | Defect-worded | What keeps being repaired |
|---|---|---:|---:|---|
| 1 | DuckDB persistence and recovery | 2.0% | 20% | Crash ordering, log/checkpoint pairing, corruption mistaken for an incomplete tail |
| 2 | DuckLake commit and conflict handling, with metadata access | 18.6% and 21.3% | 13% and 9% | Uncertain commit outcome, missed conflicts, combined schema changes |
| 3 | DuckDB row versions and transaction-local data | 4.3% | 14% | Changes committing beside a checkpoint or schema change |
| 4 | DuckDB transactions | 1.5% | 13% | Failed-commit reversal, statements sharing a transaction, failure scope |
| 5 | DuckLake file maintenance | 7.5% | 13% | Cleanup or expiry removing files that are still reachable |
| 6 | DuckDB catalog | 2.0% | 14% | Dependency races, catalog state at the checkpoint boundary |
| 7 | DuckDB index upkeep | 2.6% | 11% | Index and table diverging across replay, checkpoint or rollback |

**Cross-boundary coupling**
- In DuckDB, row storage changes together with transactions (69 commits), index upkeep (67) and persistence (63).
- In DuckLake, metadata access and commit handling change together in 137 commits.

**Traceability**

| Evidence | Failure |
|---|---|
| `7a0dd78dc`, issue #27837 | Process kill during a checkpointing commit left the file unopenable |
| `471a8de0c`, issue #27465 | Commit during a forced checkpoint was acknowledged, then the database would not reopen |
| `de8202b1b`, issue #28725 | An older release silently discarded a newer log |
| `870707450`, `79a078f87` | Catalog state could not be replayed on reopen |
| `57905e07`, `f62be626` (DuckLake) | Commit outcome misjudged; delete lost beside a flush |
| `9bfa7fd2`, `aeb63c0f` (DuckLake) | Cleanup removed files still in use |
| DuckLake issue #1332 | Two schema changes in one transaction corrupted the lake catalog |

### Low-churn areas kept as `architectural locus`

- **Attach and detach lifecycle** (0.6%): it defines how far a failure spreads.
- **Credentials** (0.6%) and **extension trust** (2.0%): both cross trust domains.
- **Lake branch lineage** (0.9%): new, but it decides what every branch read, expiry and merge can see.

### `feature-churn false positive`s

| Area | Share | Reason |
|---|---:|---|
| Tests | 61.2% DuckDB, 76.6% DuckLake | Follow every feature |
| Optimizer | 11.3% | Performance tuning |
| CI and build scripts | 10.9% DuckDB, 6.7% DuckLake | Tooling |
| Built-in functions | 10.5% | Feature breadth, locally testable |
| Planner and parser | 9.4% and 6.4% | Language front end |
| Physical operators | 6.5% | Execution performance |
| Parquet and JSON | 4.1% and 1.8% | Codecs |
| Client API | 3.4% | Binding surface |
| Settings | 2.0% | Configuration growth |
| Shell | 1.6% | User interface |

**Two mixed areas**
- **Buffering and spill** (2.0%, 17% defect-worded) is mostly resource management. Its one durable-correctness problem, a reader racing a rewrite of stored metadata, belongs to persistence.
- **Statistics** (2.0%, 16% defect-worded) are mostly optimizer tuning. The rule that bounds must never exclude a matching row is kept as a `value algebra`.

## 2. C4 Baseline & `SuD scoping`

**Primary `system`:** DuckDB, the in-process analytical database. DuckLake is an optional extension inside it. Making DuckLake the primary system would be `scope inversion`.

### Containers and stores

| Element | Kind | Responsibility |
|---|---|---|
| Database engine | `container`, embedded library or command-line process | Runs queries and owns transactions, catalog, durability and extension hosting |
| Database file with its recovery log | `store`, local single-file database | Source of truth for a native database; both parts form one recovery unit |
| Persistent credential store | `store`, private local files | Holds credentials that outlive a session |
| Lake metadata catalog (optional) | `store`, transactional database | Source of truth for lake snapshots, schema, file membership and branches |
| Lake data files (optional) | `store`, file system or object storage | Holds immutable data and delete files; meaningful only through the lake catalog |

The lake metadata catalog can be a DuckDB file, SQLite, PostgreSQL or a remote DuckDB. It remains this system's store even when hosted elsewhere.

### Coarse components to expand inside the engine

The engine holds most of the core loci, so leaving it closed would be an `unexpanded monolith black-box`. The container baseline comes first; this is the next level down.

1. **Query processing**: parsing, planning, optimization and execution. Stays in C4.
2. **Transaction coordination**
3. **Versioned catalog**
4. **Table and index storage**
5. **Durability and recovery**
6. **Database attachment lifecycle**
7. **Extension and credential gateway**
8. **Lakehouse extension** (optional): lake commit, snapshot lineage and file maintenance.

### Actors and external systems

- **Actors:** application developer or analyst; operator who configures, attaches, maintains and serves databases.
- **External systems:** embedding application, extension repositories, remote file and object services, attached third-party databases, other DuckDB instances, and other lake clients.

### Trust boundaries

| Boundary | Operational meaning |
|---|---|
| Embedding application ↔ engine | No internal privilege boundary. SQL is trusted code; column values may be hostile. |
| Engine ↔ database files | Files are assumed to come from trusted writers. Opening one can activate stored logic. |
| Engine ↔ extensions | Loaded extensions run with full process privileges. Signature policy is the gate. |
| Engine ↔ remote services | Credentials must reach only the destination they are scoped to. |
| Engine ↔ lake metadata catalog | Independent failure domain; a reply can be lost after a commit succeeds. |
| Lake client ↔ lake service | Metadata goes through the service, but clients read and write data files directly. |

### Unresolved baseline split

The lake service can be modeled in two ways:
- **A:** an operating mode of the engine container. This matches the current packaging, where the engine starts it.
- **B:** a separate `container` with its own deployment node. This fits if it is operated as a long-lived shared service.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

C4 can show that these elements exist, and compilation can check their shapes. Neither can expose the crash points, interleavings or invalid values below.

### Priority 1: durability and recovery
`source-of-truth store` + `fault/concurrency boundary` · `duckdb/src/storage`

- **H1. Recoverable root:** a crash at any point in a checkpoint leaves neither the old nor the new state openable.
- **H2. Log/checkpoint pairing:** a commit acknowledged during a checkpoint is missing after restart, is applied twice, or prevents reopening.
- **H3. Incomplete tail versus corruption:** a damaged or unrecognized committed entry is treated as an unfinished tail, so later commits vanish silently.
- **H4. Space ownership:** storage still referenced by recoverable state is reused, or committed space is never reclaimed after a failed or concurrent commit.

### Priority 2: lake commit protocol
`fault/concurrency boundary` · `ducklake/src/storage`, `ducklake/src/metadata_manager`

- **H5. Uncertain publication:** the reply to a successful commit is lost, and the client repeats the commit or deletes files the lake now references.
- **H6. Missed conflict:** a delete, flush, compaction or schema change commits against a changed base, and a change is lost without an error.
- **H7. Combined schema changes:** changes that are valid separately commit together and leave the table unreadable.

### Priority 3: transaction visibility and atomicity
`value algebra` + `fault/concurrency boundary` · `duckdb/src/transaction`, `duckdb/src/storage/table`

- **H8. Single visibility rule:** the catalog, rows, row counts and checkpoint disagree on whether a commit is visible to the same snapshot.
- **H9. Failed-commit reversal:** a commit that reports failure leaves part of its rows, index entries or catalog changes visible.
- **H10. Schema change beside writes:** rows committed during a schema change miss its effect, with no conflict raised.
- **H11. Shared transaction:** concurrent statements in one transaction lose or corrupt each other's uncommitted changes.

### Priority 4: lake snapshot lineage and file reachability
`value algebra` + `source-of-truth store` · `ducklake/src/functions`, `ducklake/src/common`

- **H12. Premature deletion:** cleanup or expiry removes a file still needed by a retained snapshot, tag, branch, second registration or running transaction.
- **H13. Lineage confusion:** equal snapshot numbers on different branches are treated as the same snapshot, which exposes or retains the wrong data.
- **H14. Branch integration:** a merge, rebase or cherry-pick drops, repeats or misorders a change, or proceeds although required history has expired.

### Priority 5: catalog and index agreement
`source-of-truth store` · `duckdb/src/catalog`, `duckdb/src/execution/index`

- **H15. Dependency race:** creating a dependent object and removing its subject both commit, so the catalog cannot be replayed.
- **H16. Index divergence:** after replay, rollback, checkpoint or index removal, an index accepts a duplicate, rejects a valid row or misses an existing one.

### Priority 6: shared pruning bounds
`value algebra` · DuckDB statistics, `ducklake/src/storage`

- **H17. Unsafe exclusion:** after a type change, text-ordering difference, imported file or stale statistics, the bounds exclude a matching row. Reads then miss rows, and DuckLake deletes have removed rows that did not match.

### Priority 7: failure containment and trust gates
`fault/concurrency boundary` · `duckdb/src/main`

- **H18. Failure scope:** a fatal error in one attached database disables a healthy one, or lets the failed one continue publishing.
- **H19. Credential scope:** a credential for one destination is selected for a different one with a similar address.
- **H20. Extension authority:** automatic loading accepts an extension on weaker authority than policy requires.

### Suggested formalization shape

This is input for later admission judgment, not a decision.

| Form | Candidates |
|---|---|
| `theory module` | Snapshot visibility (H8), lake lineage (H13), safe bounds (H17) |
| `contract module` | Database file and log, versioned catalog, lake metadata catalog, credential and extension gates |
| `behavior module` | Checkpoint × commit × crash (H1–H4), lake commit × lost reply × competing commit (H5–H6), cleanup × open transaction × branch (H12) |

## 4. Peripheral Noise Elimination List

These stay in implementation code, or as a single coarse C4 box.

**DuckDB**
- Parser, grammar, binder and planner.
- Optimizer rules, join ordering and cardinality estimation.
- Physical operators, vectorized execution, scheduling and read-ahead.
- Built-in scalar, aggregate, window and table functions.
- Index internals and layout; only index/table agreement is in scope.
- Compression, memory management, spill files and remote-file caching.
- CSV, JSON, Parquet, time-zone and other format or locale support.
- Client bindings, shell, result rendering, profiling and logging.
- Settings, generated declarations and extension download mechanics.
- HTTP transport and pooling, apart from credential scope.
- Benchmark generators, tests, CI, packaging and third-party code.

**DuckLake**
- Service routing, serialization, paging and response formats.
- Backend-specific query wording and performance batching.
- Data and delete file encoding.
- Partition, sort and file-size tuning.
- Listing, inspection and settings functions.
- Compaction heuristics; only equivalence and file reachability are in scope.
- Test configurations, regression harnesses and examples.

**Other extensions:** the remaining lake formats and database connectors are external adapters. They do not belong in this baseline's core.

## 5. `candidate legacy invariant`s & Human Decisions

| # | Observable constraint | Decision needed |
|---|---|---|
| D1 | A transaction can modify only one attached database, apart from system and temporary data. | Permanent atomicity boundary, or a current limitation? |
| D2 | A conflicting open of a native database file is refused across processes, as is a duplicate attachment within one process. | Is single-process write ownership a product promise? |
| D3 | I found no isolation level named in the core sources I searched. | Which guarantee is promised, and which anomalies are allowed? |
| D4 | A fatal error in the default database disables the whole instance; in another attached database it disables only that one. | Intended failure model, or a result of the default being undetachable? |
| D5 | Files can target older storage versions, and older releases may need to read both file and log. | How far back does compatibility extend, and does it cover crash recovery? |
| D6 | Concurrent statements can now share one transaction. | Supported concurrency contract, or limited feature? This decides whether H11 is formalized. |
| D7 | DuckLake rejects primary-key, unique, foreign-key and check constraints, and indexes. | Permanent format principle, or not yet supported? |
| D8 | Very large integers can lose precision in DuckLake data files. Issue #1186 is still open, and I did not retest it. | Defect, or accepted format compromise? It should not become an invariant by default. |
| D9 | Some lake commits end with an explicitly unknown outcome, and the client keeps its files. | Is "unknown" a permanent public result, and who reconciles it? |
| D10 | Lake guarantees vary with the metadata backend; some expose concurrent commits during a transaction. | One minimum guarantee for all backends, or a documented guarantee for each? |
| D11 | Expiry permanently limits time travel and can make later branch integration impossible. | Should expiry be refused while a branch depends on that history? |
| D12 | The lake service serves branches read-only, while direct branch attachments can write. | Deliberate boundary, or staged delivery? |
| D13 | Decryption keys for encrypted lake files are kept in the metadata catalog. | Is catalog access meant to imply data access? |
| D14 | Corrupt or crafted files may crash the process, and stored logic can run after opening a file. The security policy states this explicitly. | Confirm this as a `domain assumption`. |
| D15 | A lake service token is optional. | Is an unauthenticated service acceptable beyond the local machine? |

**Decide first**
1. **D3 and D10**, because they fix the meaning of visibility for both native and lake transactions.
2. **D5**, because it sets the scope of the recovery contract.
3. **D9**, because it determines the lake commit outcomes.
4. **The lake service split (A or B)**, because it changes the C4 baseline.