# Inbound triage: DuckDB + DuckLake

This is a read-only result and no files were changed. It rests on `ssot hotspots` for both repositories, their commit history and subjects, some commit messages and top-level documents. No tests or failure reproductions were run, so every hazard below is a candidate, not a confirmed defect. Items marked `[INFERENCE]` go beyond what I observed.

## 1. Hotspot Ranking & True-vs-False-Positive Split

**Read the counts with caution.**
- DuckDB has 9,748 commits, 3,286 of them fixes. DuckLake has 2,348 commits, 235 of them fixes.
- DuckDB's per-file counts are flat and inflated: build lists and test configuration score about as high as the transaction core. Large merge and backport batches are a likely cause `[INFERENCE]`.
- The ranking therefore weighs fix subjects, co-change and architectural role, not raw score. Issue links from batch merges were not traced individually.

**Genuine `churn-hotspot`s, in priority order**

| # | Area | Signal |
|---|---|---|
| 1 | DuckLake commit and conflict resolution, including recovery when a commit's outcome is unknown | Highest DuckLake fix counts (about 55–65 per central module); commit, transaction and metadata change together |
| 2 | DuckDB recovery: log replay, checkpoint publication, single-file persistence | `source-of-truth store`; repeated fixes for replay, unreopenable files and invalid persisted content |
| 3 | DuckDB transaction lifecycle: commit, rollback, undo, shared transactions | 208 fix commits in the subsystem; commit, rollback and undo change in lockstep |
| 4 | DuckDB concurrent schema change against data change, and catalog dependencies | Repeated fixes for ALTER or DROP racing writes and dependency creation |
| 5 | DuckLake file reclamation: delete, flush, compaction, expiry, orphan cleanup | Repeated fixes for files removed too early or left behind |
| 6 | DuckLake branches, reset, rebase, merge and change-since reads | Recent dense fixes and refusals around moved or reset branches |
| 7 | DuckLake external catalog backends and the catalog server | Backend-specific commit and expiry behaviour; the server must not republish a commit |

**`feature-churn false positive`s**
- Enum and string conversion code, settings and configuration, build lists, CI workflows and test configuration. These top the DuckDB list.
- Parser grammar and generated transformers, binder, planner and optimizer.
- Join, hash and other physical operators; task and pipeline scheduling for throughput.
- Compression codecs, file format readers, C and C++ API surfaces, the extension API, shell and tools.
- Memory accounting and tuning for DuckLake delete handling. It only matters where it affects cleanup after failure.

**`architectural locus`, regardless of churn:** value and type semantics (ordering, conversion, key encoding, statistics bounds, storage-version compatibility, composition of delete sets).

## 2. C4 Baseline & `SuD scoping`

**`SuD`:** the DuckDB analytical engine, with DuckLake as an optional part loaded into the same process. DuckLake must not be modelled as the centre (`scope inversion`).

**Actors and external systems**
- Embedding application or CLI user, who issues statements.
- Filesystem and object storage.
- Optional external catalog database (PostgreSQL, or another DuckDB instance reached remotely).
- Remote DuckLake clients of the catalog server.
- Extension distribution source.
- Other attachable databases, which stay as external boxes.

**Containers and stores**
- **Engine process** (host-embedded): the main container.
- **Local database store:** the database file and its write-ahead log, as one `source-of-truth store`.
- **Temporary spill space:** not authoritative.
- **Lake catalog store** (optional): owns table versions, snapshots, branches and which files are live.
- **Lake data store** (optional): data and delete files in object or file storage.
- **Catalog server** (optional): DuckLake's HTTP service, running inside a DuckDB process. Treat it as a deployment role; see H9.

**Avoiding an `unexpanded monolith black-box`:** the migration baseline stops at container level. The follow-up component view of the engine should separate:
- transaction and recovery
- catalog
- storage
- statement processing and execution, merged into one coarse box
- extension host, where the DuckLake part attaches

**Trust boundaries**
- The engine has no internal privilege boundary; the embedding application is trusted with whatever statements it runs.
- A database file is not a security boundary, and opening an untrusted one is comparable to loading code.
- Column values inside a well-formed file may be hostile, and memory safety against them is in scope.
- Loading an extension runs native code in the host process.
- The catalog server crosses a network boundary, and its token requirement is optional.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

**`source-of-truth store` and `fault/concurrency boundary`: local engine**
- **L1 Durability and replay.** After a crash at any point, every acknowledged commit is visible after restart and no unacknowledged partial effect is.
- **L2 Replayability.** No set of individually accepted concurrent commits may leave a database that cannot be reopened. History shows a dependency creation racing a member removal doing exactly that.
- **L3 Checkpoint publication.** A checkpoint running alongside commits, drops or a crash yields either the old or the new complete state. It never loses or duplicates committed work.
- **L4 Failure containment.** After an unrecoverable commit error, no in-flight commit or checkpoint may publish into the affected database. Other attached databases keep working.
- **L5 Schema change against data change.** A write concurrent with ALTER or DROP either conflicts or applies to the surviving version. It is never silently lost, and a new column is never left unfilled on concurrently inserted rows.
- **L6 Shared transaction.** Statements from several connections in one transaction behave as some serial order, and rollback removes all their effects.

**`fault/concurrency boundary`: lakehouse**
- **K1 Unknown commit outcome.** When the catalog's answer is lost, the commit is reported successful only if the catalog holds it. Its files are removed only if the catalog does not, and it is never published twice.
- **K2 Reclamation safety.** No file reachable from a retained snapshot, any branch, a scheduled shared registration or an in-progress writer is deleted. Read-only callers delete nothing.
- **K3 Concurrent commits.** Conflicting changes cannot both publish, and readers see one whole snapshot.
- **K4 Maintenance progress.** Repeated expiry cannot starve ordinary commits, and an interrupted expiry retry ends cleanly.
- **K5 Branch lineage.** After a reset, rebase or merge, a stale reader or writer is refused rather than answered from the other lineage. A merge cannot bring back what was undone.

**`value algebra`** (theory candidates; whether to create them is for `ssot-judge`)
- **V1 Pruning soundness.** Statistics bounds must contain every live value after type changes. A history of filters missing rows, and DELETE removing the wrong ones, followed from stale bounds.
- **V2 Delete-set composition.** The visible deletions at a snapshot equal the earlier ones plus that snapshot's additions, across old and new catalog formats.
- **V3 Persisted compatibility.** A value or definition accepted for a given storage version reads back with the same meaning. Anything the target version cannot express is rejected before it is persisted.

**Priority for formalization:** K1 and K2, then L1–L3, L5, K3 and K5, then V1–V3.

## 4. Peripheral Noise Elimination List

Keep these in implementation code; do not formalize them.

- SQL parsing, grammar, binding, planning and optimization.
- Physical operators, vectorized execution, scheduling and pipelines.
- Compression, serialization encodings, buffer eviction, caching and memory accounting.
- Parquet, JSON and CSV readers; ICU, TPC-H and TPC-DS; Delta support.
- Client APIs, appender, shell, Swift and other bindings.
- Settings, logging, profiling, progress and diagnostics.
- Extension installation and build plumbing. Signature checking stays a C4 trust note.
- Ordinary catalog object CRUD for views, macros, sequences and default functions, except the dependency rules in L2.
- DuckLake HTTP routing, codecs, transfer formats and pagination.
- DuckLake listing, info and settings functions, and hash partition functions.
- Benchmarks, tests, CI, logos and documentation assets.

## 5. `candidate legacy invariant`s & Human Decisions

Each of these needs your call. None should become a requirement by default.

| # | Observed or suspected constraint | Decision needed |
|---|---|---|
| H1 | One transaction may write to only one attached database (observed) | Is this intended? It rules out atomic writes across a local database and a lake, or across two databases. |
| H2 | A database file held for writing is not shared with another process (observed in part: a conflicting holder is reported) | What multi-process behaviour is promised, including read-only openers? |
| H3 | Conflicts are detected optimistically under snapshot-style isolation `[INFERENCE]` | Is write skew allowed, and is stricter isolation promised for any lake catalog backend? |
| H4 | Newer constructs are rejected when the file targets an older storage version (observed) | How far back does compatibility extend, and is rejection the promised behaviour? |
| H5 | If a commit's outcome cannot be determined within a bounded wait, the caller may be left not knowing `[INFERENCE]` | Is "unknown" a legal final answer, and what happens to the files? |
| H6 | Behaviour differs by lake catalog backend, notably for commit retry and expiry | Which guarantees hold on every backend, and which are backend-specific? |
| H7 | Older lake catalog versions receive delete information in a different, compatibility form (observed) | How long is this supported? |
| H8 | Concurrent changes to extension-provided indexes between commits were left to a follow-up (observed in a commit subject) | Is this an accepted limit or a defect? |
| H9 | The catalog server serves only some branch views, refuses requests after a served branch changes, and allows running without a token | Which of these are contractual, and is the server a separate container in the C4 model? |
| H10 | Corrupt or crafted database files may crash the process and are not treated as vulnerabilities (documented) | Confirm this as a `domain assumption`: storage is written by trusted, well-formed writers. |

**Suggested next step:** settle H1, H3, H5 and H9, then write the container-level baseline (`ssot-write-level`, target `index`) before starting `ssot-iterate` on K1 and K2.