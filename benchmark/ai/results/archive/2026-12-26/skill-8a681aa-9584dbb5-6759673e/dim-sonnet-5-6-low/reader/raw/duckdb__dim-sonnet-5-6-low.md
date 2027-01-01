# SSoT inbound triage: DuckDB + DuckLake

**Scope and evidence.** I did the `ssot:hotspot` and `ssot:reader` roles myself in this session, without subagents.

- **Revisions:** `duckdb` at `0a7e8df597`, `ducklake` at `fb3034be00`. No design directory was given.
- **Method:** `ssot hotspots` at both repository roots and on core subdirectories, git history of commit messages, directory layout, limited text searches and docs.
- **Not done:** I did not verify issues or PRs with `gh`, reproduce any failure, or run any tests. Hazards below are leads from history, not confirmed current defects.
- **Read-only:** I edited nothing in the repositories, and `git status` showed no changes.

## 1. Hotspot Ranking & True-vs-False-Positive Split

**How far to trust the numbers**
- **DuckDB:** 3,286 of 9,748 commits are classed as fixes. Per-file counts are inflated and nearly flat, probably by large batch merges and backports; even a build script in the transaction directory shows over 400 commits. I ranked by fix subjects and architectural locus, not by file counts alone.
- **DuckLake:** 235 of 2,348 commits are classed as fixes. This probably undercounts, because many fixes have descriptive subjects without a fix keyword.

**Genuine `churn-hotspot`s, in priority order**

| Rank | Area | Signal (commits / fix commits) | Evidence |
|---|---|---|---|
| 1 | Lakehouse commit, conflict resolution and unknown outcome | DuckLake storage area 1044 / 154; transaction logic is the most fix-dense part | `57905e07`, `79ab6ea9`, `a6dd56e6`, `a2327bcd`, `45d8a278`, `d23d857e` |
| 2 | Local durability: WAL replay, checkpoint publication | `src/storage` 1354 / 576 | `7a0dd78dc`, `471a8de0c`, `33f3a4cd6`, `07d6f4cd6`, `2376665` |
| 3 | Lake file lifecycle: expiry, cleanup, compaction, flush | DuckLake functions 354 / 44 | `a185cf90`, `d6513128`, `8a9887df`, `5c796ab5` |
| 4 | Local transactions, catalog versions and dependencies | `src/transaction` 525 / 208; `src/catalog` 601 / 235 | `79a078f87`, `7b67e5a16`, `fb9e79fb8`, `c6c3713d7` |
| 5 | Lake branches: reset, merge, rebase, cherry-pick | Dense changes in December 2026; mostly new semantics, not long-term repair | `9c8e7373`, `7c5dff96`, `ebd7793b`, `50c31a02` |
| 6 | File skipping by statistics and partitions (correctness side only) | Wrong rows returned or deleted | PRs #424, #1559, #1683; partition-evolution fix `4e0a87a` |

**`feature-churn false positive`s**
- Query optimizer, planner, parser grammar and generated code, execution operators.
- C API and C++ API headers. Their strong co-change is generated or paired surface.
- Enum utilities, compression codecs, Parquet and other format extensions.
- Test configurations, CI workflows, regression baselines, benchmarks.
- Performance work such as batching remote commits (PR #1765), memory estimates (PR #1542) and kernel rewrites.

Rank 6 is the exception inside a performance area: skipping data is an optimization, but skipping the wrong data changes results and deletes.

## 2. C4 Baseline & `SuD scoping`

**Primary `system`:** DuckDB, the embedded analytical database. DuckLake is a pluggable part of it and must not become the top-level subject (`scope inversion`).

**External actors and systems**
- Host application or interactive user. It loads the engine into its own process.
- Extension distribution repository, as the source of loadable code.
- Local or remote file system and object storage service.
- External catalog database server, when the lake metadata is hosted there.
- Remote lake clients and catalog service endpoints, in server-mediated deployments.

**Containers and stores** (the baseline stops at container level)

| Element | Kind | Responsibility |
|---|---|---|
| Engine | `container`, in-process library | Runs statements, owns local transactions and catalog, loads extensions |
| DuckLake | Pluggable block inside the engine | Maps lake tables, snapshots and branches onto a metadata catalog and data files |
| Local database | `store` | Authoritative local facts: database file plus WAL |
| Lake metadata catalog | `store`, optional | Authoritative record of which lake state is published |
| Lake data storage | `store`, optional | Data files and delete files; they mean something only when the catalog references them |

The engine holds the core loci. It must not stay a black box in later work, so its durability and transaction areas go first in the iteration queue. Temporary spill space and caches are not sources of truth.

**Calls**
- Host → engine.
- Engine → local database.
- Engine (DuckLake) → lake metadata catalog.
- Engine → lake data storage.
- Engine → extension repository.
- Remote lake client → catalog service, which publishes commits on the client's behalf.

**Deployment variants to keep distinct**
- Embedded, with a local file only.
- Embedded, with a lake whose catalog is a local database file.
- Several engines sharing an external catalog server and shared object storage.
- Server-mediated commit.

**Trust boundaries**
- **Host process:** the engine shares its fate and privileges.
- **Loaded extensions:** signature checking and the external-access restrictions gate what code and paths are reachable.
- **Persisted bytes:** database and WAL contents must be validated on reopen.
- **Lake stores:** other writers and other engine versions share them, and catalog and storage can fail independently.
- **Client to catalog service:** the client can lose the response after the server has published.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

### `source-of-truth store`

**Local database and WAL**
- **H1:** A crash at any point during checkpoint publication leaves either the old or the new committed state openable, never neither (`7a0dd78dc`).
- **H2:** Every commit acknowledged before a crash, including one concurrent with a checkpoint, is present after reopening (`471a8de0c`, `2376665`).
- **H3:** Any state the engine accepts at commit can be replayed and reopened. History shows accepted commits that produced unopenable files (`2376665`).
- **H4:** Read-only and read-write recovery of the same files expose the same committed state (`33f3a4cd6`).

**Lake metadata catalog and data storage**
- **H5:** A published snapshot never references a missing file, and cleanup never removes a file that any retained snapshot, tag, branch or running writer still needs (`a185cf90`, `8a9887df`).
- **H6:** A read-only transaction causes no deletion (`d6513128`).

### Stateless `value algebra` (theory leads; `ssot-judge` decides admission)

| Lead | Hazard |
|---|---|
| Snapshot and version visibility | **H7:** A reader sees exactly the changes committed before its view, plus its own. This includes time travel, tags and branch ancestry. |
| Lake conflict relation between two change sets | **H8:** If two concurrent commits both succeed, the result equals some permitted order. No delete is lost, no removed row returns, and a dropped or renamed object is not silently overwritten (`a2327bcd`, `45d8a278`). |
| File-skipping soundness | **H9:** A skipped file holds no matching row, across type changes, time zones and partition evolution (PRs #424, #1559). |
| Branch merge and replay | **H10:** Merge, rebase or cherry-pick never revives undone changes or drops the target's changes. Unsupported combinations are refused before publication (`9c8e7373`, `7c5dff96`). |

### `fault/concurrency boundary`

**Lake commit**
- **H11:** When the commit response is lost, the system never removes files that a published snapshot references. It never reports definite failure for a published commit (`57905e07`, `a6dd56e6`).
- **H12:** An automatic retry re-evaluates conflicts against current state and never applies a change twice.
- **H13:** Expiry running concurrently with a commit, tag or branch creation never removes a snapshot the other operation has just come to depend on (`9f30f1c7`).

**Local transactions**
- **H14:** Of two conflicting concurrent data or schema changes, at most one commits. A dependency is never left pointing at a dropped object (`79a078f87`, `7b67e5a16`).
- **H15:** After an unrecoverable commit failure, no in-flight commit or checkpoint publishes further state for that database, and other databases are unaffected where that is promised (`c6c3713d7`, `b8db5e76c`).
- **H16:** Concurrent statements sharing one transaction cannot corrupt its state or escape conflict reporting (`cd9e46d61`, `e679e4411`).

**Suggested `ssot-iterate` queue**
1. Lake commit: H8, H11, H12.
2. Local durability: H1–H4, H15.
3. Lake file lifecycle: H5, H6, H13.
4. Local transactions and catalog: H14, H16, H7.
5. Branch semantics: H10.
6. File-skipping soundness: H9.

These justify selective formalization only. Each still has to pass the admission test: could C4 plus ordinary compilation and tests already contain it?

## 4. Peripheral Noise Elimination List

Keep these in implementation code:
- SQL parser and grammar, binder, planner, optimizer.
- Execution operators, parallel scheduling, vectorized kernels, sorting, joins, aggregation.
- Scalar, aggregate and table function libraries; type cast implementations.
- Compression and encoding codecs; Parquet, JSON, CSV, Delta, ICU and benchmark-data extensions.
- Buffer management, external file caching, block allocation, spill, schema and statistics caches. Only their effect on durability or visibility belongs in the model.
- Index data structure internals. Keep only constraint enforcement and recovery consistency.
- C and C++ client APIs, language bindings, shell and tools.
- Logging, profiling, progress reporting, settings, pragmas, informational listing functions.
- Dialect adapters for each catalog backend. Only the publish and isolation semantics they provide matter.
- Build, packaging, CI, formatting, test harnesses, vendored third-party code, generated files.

## 5. `candidate legacy invariant`s & Human Decisions

None of these should be written as a requirement until you decide. Several come only from commit messages or error text.

| # | Observed constraint or compromise | Decision needed |
|---|---|---|
| D1 | A database file has exclusive read-write ownership by one process | Intended contract or implementation limit? |
| D2 | One transaction can write to only one attached database | Keep it? It rules out atomic writes across local and lake data. |
| D3 | An unrecoverable error disables the whole instance for the default database, but only that database for an attached one | Confirm this failure-scope asymmetry |
| D4 | Only drops of tables without indexes may run alongside a checkpoint (`73e4a96f2`) | Temporary compromise or promise? |
| D5 | Older storage versions refuse or rewrite newer constructs | Which compatibility guarantees are binding? |
| D6 | A lake commit may end with an "unknown publication" result, and its files are then kept | Is this accepted, who reconciles it, and may orphans persist? |
| D7 | Commits that expired snapshots or cleaned files are not retried automatically (`8a9887df`; newer work retries some expiries) | State the current intended rule |
| D8 | Lake isolation behavior depends on the metadata catalog's isolation level | Which anomalies are acceptable for each backend? |
| D9 | Some server-mediated catalogs refuse certain branch operations | Permanent capability difference or gap? |
| D10 | Bounds for some column types are ignored for file skipping because of history left by older versions | Keep this compatibility rule? |
| D11 | A lake is unencrypted unless requested, and later attaches must match | Confirm the default and whether it is fixed at creation |

**Open modeling questions**
- **Catalog service ownership:** is the server-side commit endpoint part of this system (an `#owned` part in an external host) or an external system? This decides where H11 sits.
- **Branch maturity:** are lake branches a supported contract or still in flux? If in flux, defer H10.
- **Single-client lakes:** is the local-file catalog a separate guarantee level from shared catalog servers?
- **Requirements source:** no system-wide requirements were extracted. The docs I opened give an overview and installation, not guarantees, so D1–D11 need an authoritative source before `ssot-requirement`.