# Inbound Triage Report: DuckDB + DuckLake (`duckdb`)

---

## 1. Hotspot Ranking & True-vs-False-Positive Split

Root-level `ssot hotspots` scans were run on both repositories (`duckdb`: 9,748 commits / 3,286 fix commits; `ducklake`: 2,348 commits / 235 fix commits), followed by targeted subdirectory scans across DuckDB's core kernel domains (`src/transaction`, `src/storage`, `src/storage/table`, `src/storage/checkpoint`, `src/catalog`, `src/main`, `src/common/types`) and DuckLake's remote catalog layer (`src/rest`).

### DuckDB (`repos/duckdb`)

Because the root ranking is heavily dominated by generated utilities, CI/build scripts, test matrices, settings registries, parsers, optimizers, and format readers, subdirectory re-scans were required to surface kernel fix density.

| Rank / Scope | Module / File or Co-Change Cluster | Signal Metrics (`commits` / `fixCommits` / `score`, or `shared` / `fix`) | Classification | Rationale |
|---|---|---|---|---|
| Root #1, #13 | `src/common/enum_util.cpp` ↔ `src/include/duckdb/common/enum_util.hpp` | 594 / 222 / 1260; co-change 80 / 9 | `feature-churn false positive` | Auto-generated enum stringification touched whenever any enum changes across the codebase. |
| Root #2, #4, #7, #8 | `.github/workflows/Main.yml`, `test/api/CMakeLists.txt`, `test/configs/*`, `test/common/CMakeLists.txt` | 479–561 / 188–199 / 1044–1158 | `feature-churn false positive` | CI orchestration, build manifests, and test-suite configuration churn. |
| Root #3, #6, #10, #11 | `extension/parquet/parquet_reader.cpp`, `src/include/duckdb/parser/peg/*`, `src/execution/operator/join/physical_hash_join.cpp`, `src/optimizer/optimizer.cpp` | 498–519 / 174–186 / 1023–1077 | `feature-churn false positive` | Format codec, generated PEG parser grammar/trampoline, physical execution operator tuning, and query optimizer rules. |
| Root #5, #14 | `src/main/config.cpp` ↔ `src/main/settings/custom_settings.cpp` | 498–521 / 171–182 / 1011–1067; co-change 38 / 1 | `feature-churn false positive` | Configuration option registration and setting-declaration churn (only 1 shared fix). |
| Root #12, #15 & `src/storage` #1–#8 | `src/storage/data_table.cpp`, `src/storage/wal_replay.cpp`, `src/storage/storage_manager.cpp`, `src/storage/local_storage.cpp`, `src/storage/checkpoint_manager.cpp`, `src/storage/single_file_block_manager.cpp` | 446–497 / 150–179 / 899–1019; co-changes: `checkpoint_manager` ↔ `storage_manager` (14 / 5), `index_entry` ↔ `wal_replay` (13 / 5), `data_table` ↔ `local_storage` (17 / 3) | **True `churn-hotspot`** | Repeated cross-boundary fixes for WAL replay validation and read-only replay (`33f3a4cd6`, `2d78f07a3`, `1272a20ce`, `07d6f4cd6`), corrupt checkpoint/block-id handling (`d73b9a8cc`, `62a75f42a`, `70bda1823`), and DDL-vs-DML transaction conflicts (`a33b53acf`, `4cb71e935`, `a6261aa84`, `4045aed0b`, `7b67e5a16`). |
| `src/transaction` #1–#8 | `src/transaction/duck_transaction_manager.cpp`, `commit_state.cpp`, `duck_transaction.cpp`, `meta_transaction.cpp`, `wal_write_state.cpp`, `undo_buffer.cpp`, `rollback_state.cpp` | 419–453 / 114–148 / 761–897; tight co-change clique across manager, commit, transaction, and undo | **True `churn-hotspot`** | Repeated concurrency, recovery, and lifecycle fixes: rollback/checkpoint interleaving (`93c3e2af6`, `4ee4558ec`, `73e4a96f2`, `5a1f1cfd6`), stale sequence undo state (`5be40b281`), shared-transaction concurrent writers (`cc54602d6`, `e679e4411`, `fb9e79fb8`), database detach/close lifecycle (`14e2fbc6d`, `ed5c7af8e`, `30adf2ae3`), and index-publication atomicity (`870a24619`, `41d0272ea`). |
| `src/storage/table` #1, #2, #5, #9 | `src/storage/table/row_group.cpp` ↔ `row_group_collection.cpp` ↔ `row_version_manager.cpp`, `update_segment.cpp` | 431–482 / 125–174 / 806–1004; co-changes: `row_group` ↔ `row_group_collection` (18 / 5), `row_group` ↔ `row_version_manager` (13 / 4) | **True `churn-hotspot` (MVCC visibility core)** / Mixed | Core MVCC row-version visibility, reverted-row cleanup, and checkpoint delete persistence (`eb4d29551`, `078445977`, `7697ae2bd`) are genuine hotspots; sibling column-type layouts (`variant_shredding`, `list_column_data`, `geo_column_data`) are `feature-churn false positive`s. |
| `src/catalog` #1–#6 | `src/catalog/catalog_set.cpp`, `dependency_manager.cpp`, `catalog.cpp`, `duck_table_entry.cpp`, `duck_schema_entry.cpp` | 431–470 / 123–172 / 801–986; co-changes: `duck_index_entry` ↔ `duck_table_entry` (2 / 2), `catalog_set` ↔ `dependency_manager` (7 / 0) | **True `churn-hotspot`** | Transactional catalog visibility, concurrent catalog conflicts on shared transactions (`fb9e79fb8`), DDL-vs-DELETE conflict detection (`7b67e5a16`), and cross-version alter serialization (`e95bfd921`). Sibling `src/catalog/default/*` entries are `feature-churn false positive`s. |
| `src/main` #2, #4, #5, #7, #8, #10 | `client_context.cpp`, `database.cpp`, `database_manager.cpp`, `extension/extension_load.cpp`, `secret/secret_manager.cpp` | 436–505 / 127–175 / 827–1030 | **Mixed (`architectural locus` boundary)** | `client_context` and `query_profiler` carry heavy feature churn, while `database_manager`, `extension_load` (repository origin verification: `8276ac941`, `ef15d49d3`), and `secret_manager` mark key attachment and trust boundaries. |
| `src/common/types` & `src/storage/buffer` | `value.cpp`, `vector.cpp`, `geometry.cpp`, `bignum.cpp`, `buffer_pool.cpp`, `standard_buffer_manager.cpp` | 416–447 / 118–142 / 770–870 | `feature-churn false positive` | Type-specific execution representations, memory allocator/eviction tuning (`a246557`), and C/C++ API wrappers (`tools/cpp/*`, `capi_v2/*`). |

### DuckLake (`repos/ducklake`)

In contrast to DuckDB's massive feature surface, DuckLake's top hotspots align directly with its transaction, metadata, and file-lifecycle kernel.

| Rank / Scope | Module / File or Co-Change Cluster | Signal Metrics (`commits` / `fixCommits` / `score`, or `shared` / `fix`) | Classification | Rationale |
|---|---|---|---|---|
| Root #1–#4, #9–#12 | `src/storage/ducklake_metadata_manager.cpp`, `ducklake_transaction.cpp`, `ducklake_transaction_state.cpp`, `ducklake_catalog.cpp`, `src/metadata_manager/postgres_metadata_manager.cpp` | 184–468 / 34–64 / 295–639; co-changes: `ducklake_transaction` ↔ `ducklake_transaction_state` (60 / 11), `metadata_manager` ↔ `transaction` (53 / 9), `metadata_manager` ↔ `transaction_state` (54 / 8) | **True `churn-hotspot`** | Highest repair concentration in the repository: ambiguous post-send commit recovery and duplicate-commit prevention (`641596ac`, `79ab6ea9`, `57905e07`, `98aeb4e3`), snapshot expiry contention and rollback handling (`75f4fa81`, `4f7fc72d`, `f82c8cac`), rename-after-alter catalog corruption (`9ea48e5`), cross-snapshot stats-cache staleness (`4cdc4cb5`), and resumable catalog migration (`bf5d4ab0`, `0484b9ee`). |
| Root #15–#21 | `src/functions/ducklake_compaction_functions.cpp`, `ducklake_add_data_files.cpp`, `ducklake_flush_inlined_data.cpp`, `src/storage/ducklake_insert.cpp`, `ducklake_delete.cpp` (+ `ducklake_expire_snapshots.cpp`, `ducklake_cleanup_files.cpp`) | 142–170 / 21–25 / 207–245 | **True `churn-hotspot`** | Object-storage vs metadata-catalog lifecycle coupling: orphan/old-file deletion racing with shared paths, branches, and active flushes/deletes (`aeb63c0f`, `a185cf90`, `88ffed78`, `4c72a62f`, `59539025`), post-commit-only physical deletion (`8a9887df`, `5c796ab5`), read-only maintenance guards (`d6513128`), and partition-id remapping on retry (`6d07838`). |
| `src/storage` (server-side commit) & `src/rest` | `ducklake_server_side_commit.cpp`, `ducklake_staged_commit.cpp`, `src/rest/ducklake_rest_server.cpp`, `ducklake_rest_endpoints.cpp`, `ducklake_rest_client.cpp` | `src/rest`: 121 / 15 total; `rest_server` 56 / 10 / 86; `rest_client` 34 / 6 / 52 | **True `churn-hotspot`** | Multi-hop commit deduplication (`b30bac25`, `605c9968`, `d9a28e03`), external-file preservation on failed commits (`3fbd2390`), branch-prefix validity enforcement after drop/reset/rebase (`e95969f6`, `b00f62fb`, `d44c44a0`), and inline scan publication (`330f159d`). |
| Root #5–#8, #23 & `src/rest` codecs | `test/configs/{quack,ducklake_version,sqlite,rest_ducklake,postgres}.json`, `src/rest/ducklake_rest_{json,arrow_ipc,arrow_responses,codec,serialization}.cpp`, `src/rest/api/*.smithy` | Test configs: 137–305 / 20–55 / 197–403; REST wire codecs: 31–40 / 3–5 / 43–52 | `feature-churn false positive` | Test-matrix configuration toggles and Smithy-generated JSON/Arrow wire marshaling boilerplate. |

---

## 2. C4 Baseline & `SuD scoping`

### `SuD scoping` Decision

- **Primary System under Design (`system`)**: **DuckDB** — an in-process analytical RDBMS monolith.
- **Anti-`scope inversion` rule**: **DuckLake** is an optional loadable storage/catalog extension mounted inside DuckDB (with an optional REST catalog server mode hosted by a DuckDB instance). DuckLake MUST NOT replace DuckDB as the top-level `system` or absorb DuckDB's local transactional/storage identity.
- **Anti-`unexpanded monolith black-box` rule**: Because DuckDB's primary runtime is a single in-process monolith container (`DuckDB Engine`) hosting multiple distinct `architectural locus` domains, the C4 baseline anchors at the container/store level and explicitly plans a coarse internal `component` view of `DuckDB Engine` (grouping core loci separately from coarse peripheral query/codec blocks—never mirroring source directories 1:1 and deferring all `#contract` assignments to `ssot-judge`).

### Top-Level System Context (`index`)

| Kind | Element | Responsibility & Interaction Direction |
|---|---|---|
| `actor` | **Host Application / SQL Client** | Embeds DuckDB in-process (or invokes the CLI shell) to execute SQL queries, DDL/DML transactions, database attachments, and extension loads. |
| `actor` | **Lakehouse Administrator / Operator** | Triggers DuckLake maintenance (snapshot expiry, compaction, orphan/old-file cleanup), manages branches/tags, operates optional REST catalog servers, and owns external storage retention and credentials. |
| `system` | **DuckDB** *(SuD)* | In-process analytical RDBMS providing local MVCC transactions, multi-version catalog management, single-file checkpoint/WAL durability, and optional DuckLake lakehouse attachment and serving. |
| `system` (`#external`) | **External SQL Metadata Catalog** | External transactional SQL database (PostgreSQL, SQLite, MySQL, or remote DuckDB/Quack service) serving as the authoritative snapshot and metadata ledger for an attached DuckLake catalog. |
| `system` (`#external`) | **Shared Object & File Storage** | Local/shared filesystem or cloud object store (S3, GCS, Azure, HTTP) holding immutable Parquet data files, delete files/deletion vectors, external raw data files, and optional published inline scan streams. |
| `system` (`#external`) | **Remote DuckLake REST / Quack Server** | Upstream remote catalog service to which a DuckDB DuckLake client (or chained REST server) delegates metadata reads, scan planning, and atomic/group commits. |
| `system` (`#external`) | **External Attached Databases** | External RDBMS or open-table formats (PostgreSQL, MySQL, SQLite, Iceberg, Delta Lake) queried or joined in place via connector extensions. |
| `system` (`#external`) | **Extension Distribution Repositories** | Core signed and third-party community extension repositories from which native extensions are installed. |

### Container & Store Baseline (Inside `DuckDB`)

| Kind | Element | Technology | Responsibility |
|---|---|---|---|
| `container` | **DuckDB Engine** *(primary monolith — top priority for `ssot-iterate`)* | In-process C++ analytical engine | Executes client sessions, coordinates multi-database transactions and MVCC visibility, maintains the multi-version catalog and dependency graph, manages single-file storage/checkpoint/WAL recovery, loads extensions/secrets, and hosts the optional in-process **DuckLake Extension**. |
| `store` | **Local Database & WAL Store** | Single-file columnar database + write-ahead log (local filesystem) | Durable `source-of-truth store` for locally managed DuckDB tables, catalog metadata, block allocations, checkpoints, and crash-recovery WAL records. |
| `container` *(optional)* | **DuckLake REST Catalog Server** | Embedded HTTP + Arrow IPC service hosted by a DuckDB instance | Exposes one or more attached DuckLake catalogs (at `main` or read-only branch prefixes) to remote clients, serializes/groups commits per attached catalog, plans scans, and optionally publishes inline rows to shared storage. |

*Coarse internal responsibility grouping planned for `DuckDB Engine` (to avoid `unexpanded monolith black-box` during `ssot-iterate`, without directory mirroring):*
1. **Session, Attachment & Multi-Database Transaction Coordinator** (database attach/detach lifecycle, single-writable-database enforcement, shared transactions, invalidation propagation).
2. **Local MVCC Transaction & Version Manager** (transaction start/commit/rollback lifecycle, undo/cleanup coordination, row/update visibility).
3. **Multi-Version Catalog & Dependency Manager** (transactional DDL/DML catalog visibility, rename/alter/drop conflict detection, object dependency graph).
4. **Single-File Storage, Checkpoint & WAL Recovery Manager** (block allocation, checkpoint serialization, WAL write and crash/read-only replay).
5. **Extension & Secret Manager** (signed vs unsigned extension loading, repository origin checks, scoped credential resolution).
6. **Optional DuckLake Lakehouse Extension** *(pluggable subsystem)* (catalog/transaction bridge, metadata-backend adapters, optimistic conflict check & retry, branch resolution, compaction/inlining/GC maintenance, REST client).
7. **Query Processing & Format I/O Pipeline** *(coarse peripheral block — stays in C4/code)* (parser, planner, optimizer, vectorized execution, compression codecs, format readers/writers).

### Deployment & Trust Boundaries

1. **Host Application Process (Trusted Compute Domain)**: Runs `DuckDB Engine` with host OS privileges. SQL statements, attached DuckDB database files (which may embed executable views, macros, or triggers), and loaded native extensions execute inside this trust boundary—no internal user privilege isolation exists.
2. **Local Persistent Storage & Multi-Process OS Boundary**: Separates `DuckDB Engine` from `Local Database & WAL Store` across crashes, power loss, and concurrent OS processes (exclusive writer vs concurrent read-only readers).
3. **Untrusted Data-Value & Credential Confidentiality Boundary**: Column values inside well-formed external files and remote REST/Arrow payloads cross into the trusted host process; secret resolution must bind credentials strictly to authorized target scopes and never omit declared encryption.
4. **Network / Distributed Lakehouse Boundary (`#untrusted` network, partial-failure domain)**: Separates `DuckDB Engine` / `DuckLake REST Catalog Server` from `External SQL Metadata Catalog`, `Remote DuckLake REST / Quack Server`, and `Shared Object & File Storage`. Object-storage writes and metadata-catalog commits sit on opposite sides of a non-atomic boundary, and the REST boundary enforces bearer-token authentication and branch-prefix scoping.

---

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

### A. `source-of-truth store` Loci

1. **DuckDB Local Single-File Database & WAL Store** *(Priority 1 — core monolith durability)*
   - Authoritative persistence for committed table data, catalog definitions, and block free-lists across clean checkpoints and unclean restarts.
2. **DuckDB Multi-Version Catalog & Dependency Graph** *(Priority 2 — core monolith metadata)*
   - Authoritative transactional namespace and object-dependency state mediating concurrent DDL and DML.
3. **DuckLake External Metadata Catalog** *(Priority 3 — optional lakehouse authority)*
   - Authoritative snapshot ledger, schema-versioned catalog metadata, branch ancestry, inlined table rows, and scheduled file-deletion queue.
4. **DuckLake Shared Object/File Storage** *(Priority 4 — decoupled bulk persistence)*
   - Immutable Parquet data files, positional delete files / deletion vectors, and optional published inline scan objects; authoritative only when referenced by a committed snapshot in the metadata catalog.

### B. Stateless `value algebra` Loci *(Theory-Layer Candidates — Not C4 Boxes)*

1. **MVCC Visibility & Version-Ordering Algebra** *(DuckDB core)*
   - Pure visibility rules over transaction start/commit timestamps, uncommitted local writes, reverted rows, and shared-transaction execution order—shared by table row-version scans, catalog-set resolution, and checkpoint/cleanup eligibility.
2. **Branch-Ancestry & Snapshot-Resolution Algebra** *(DuckLake)*
   - Pure cycle-free parent-branch chain resolution, monotonic ancestor-snapshot capping across nested forks, lowest-common shared-snapshot computation, and version/timestamp/tag/branch-name lookup bounds.
3. **Statistics-Bounds & Pruning-Soundness Algebra** *(DuckLake)*
   - Pure interval/bound soundness rules across column type evolution (e.g., conversions to JSON or temporal types), unknown/unbounded endpoints, and partition-key derivation so pruning never excludes live matching rows or targets non-matching rows on delete.
4. **Storage & Catalog Version-Compatibility Algebra** *(DuckDB + DuckLake)*
   - Pure version negotiation and resumable multi-step catalog schema-migration ordering across older storage formats and catalog revisions.

### C. `fault/concurrency boundary` Loci & Candidate `falsifiable hazard`s

| ID | Target Locus / Boundary | Candidate `falsifiable hazard` (Falsifiable Statement) | Evidenced Failure Environment | Why C4 & Compilation Cannot Catch It |
|---|---|---|---|---|
| **H-1** | DuckDB Storage ↔ Local DB & WAL Store | **WAL Replay & Corrupt-File Safety Violation**: Replaying a WAL after restart (including read-only attach or multi-WAL recovery) either applies inserts/alters whose types or catalog states violate table definitions, references out-of-bounds block identifiers causing unbounded growth/hangs, or leaves an earlier scan transaction open across chained WAL replays so replayed deletes collide with interleaved alters. | Crash recovery / restart, read-only attach, chained checkpoint/recovery WAL replay (`33f3a4cd6`, `2d78f07a3`, `1272a20ce`, `07d6f4cd6`, `62a75f42a`, `70bda1823`, `d73b9a8cc`). | Depends on cross-crash state reconstruction and multi-step WAL-entry ordering against live schema/block bounds. |
| **H-2** | DuckDB Transaction ↔ Storage / Checkpoint | **Checkpoint / Drop / Rollback Interleaving Corruption**: A concurrent checkpoint, table/index drop, rollback, or WAL-skipping commit either persists uncommitted/reverted row inserts or non-existent deletes into the durable checkpoint, drops storage/index blocks still needed by an active checkpoint, or writes stale sequence usage values after undo-buffer eviction. | Concurrent checkpoint + DDL/DML + rollback + buffer eviction (`73e4a96f2`, `5a1f1cfd6`, `93c3e2af6`, `4ee4558ec`, `5be40b281`, `eb4d29551`, `078445977`). | Emerges solely from interleaving transaction commit/rollback/cleanup phases with checkpoint snapshot traversal. |
| **H-3** | DuckDB Catalog ↔ Transaction ↔ Table Storage | **Concurrent DDL-vs-DML & Shared-Transaction Conflict Loss**: A transaction executing DML (delete/update/insert) or index publication concurrently with table alter/add-column/drop—or multiple concurrent statements/writers inside a shared transaction—either silently mutates replaced transaction-local table state, misses post-snapshot inserts during default materialization, or fails with an internal engine error instead of a clean transaction conflict. | Concurrent connections or shared-transaction writers interleaving DDL and DML (`a33b53acf`, `4cb71e935`, `a6261aa84`, `4045aed0b`, `7b67e5a16`, `fb9e79fb8`, `cc54602d6`, `870a24619`, `41d0272ea`). | Requires state-machine reasoning over concurrent snapshot views, catalog version replacement, and transaction-local buffers. |
| **H-4** | DuckDB Attachment Coordinator ↔ Multi-DB Transactions | **Multi-Database Attachment & Detach Lifecycle Leak**: Detaching, replacing, or renaming an attached database while another reference or active transaction holds pending work either leaves the database unclosed, triggers an unwanted checkpoint on attach rollback, or allows a single transaction to reuse a database name for a different database or silently violate single-writable-database isolation. | Interleaved attach/detach/replace/rollback across concurrent connections (`14e2fbc6d`, `ed5c7af8e`, `30adf2ae3`, `6806aff4`). | Cross-object lifetime nesting between database references, meta-transactions, and close/checkpoint anchors. |
| **H-5** | DuckLake Transaction ↔ External Metadata Catalog ↔ REST/Quack Chain | **Ambiguous Commit Publication & Duplicate-Commit / Data-Loss Split-Brain**: When a transport or catalog failure occurs after a commit is transmitted (single commit, group commit, or chained REST/Quack relay), retrying or falling back to per-transaction execution duplicates an already-published snapshot, or cleanup prematurely deletes newly written object-storage files whose commit actually landed in the catalog. | Network partition / lost reply / server failure after send across direct SQL catalog, REST server, or chained servers (`641596ac`, `79ab6ea9`, `57905e07`, `98aeb4e3`, `b30bac25`, `605c9968`, `d9a28e03`). | Classic distributed partial-failure boundary between durable commit visibility and client-side retry/cleanup state machines. |
| **H-6** | DuckLake Maintenance / Flush / Delete ↔ Shared Object Storage | **Premature Physical File Deletion & Orphan-Cleanup Race**: File cleanup, snapshot expiry, failed flush, or failed delete removes an object-storage file that is still referenced by another branch, another table sharing the same path, an in-flight flush/delete, an uncommitted transaction, or an externally registered file import—or deletes files during a read-only transaction or before the metadata-removal transaction commits. | Concurrent branches, shared file paths, read-only transactions, and concurrent maintenance/DML (`aeb63c0f`, `a185cf90`, `88ffed78`, `4c72a62f`, `3fbd2390`, `8a9887df`, `5c796ab5`, `59539025`, `d6513128`). | Spans non-atomic object storage and transactional metadata catalog across concurrent writers and maintenance jobs. |
| **H-7** | DuckLake Catalog / Stats / Branch State ↔ REST Server & Clients | **Branch/Catalog Stale-View & Prefix-Misbinding Violation**: After a branch is dropped, reset, or rebased—or after a table is altered and renamed in one transaction, or after a commit advances a snapshot—a REST branch prefix, concurrent stats-cache loader, or checkpoint on a renamed attach serves data/stats from the wrong branch or pre-commit snapshot, corrupts catalog entries, or runs maintenance against the wrong branch. | Concurrent readers/writers, branch drop/reset/rebase, same-transaction alter+rename, REST prefix reuse (`9ea48e5`, `4cdc4cb5`, `50c31a02`, `e95969f6`, `b00f62fb`, `d44c44a0`). | Involves temporal validity of cached catalog/stats snapshots and external prefix-to-branch bindings across mutations. |
| **H-8** | DuckLake Pruning / Statistics ↔ Schema & Partition Evolution | **Unsound Pruning & Stale-Bound Row Loss**: Following column type evolution (e.g., conversion to JSON or temporal type changes) or partition evolution with commit retry, stale statistics bounds or unremapped transaction-local partition identifiers cause queries to silently omit matching rows or cause deletes to remove non-matching rows. | Schema/type evolution, partition evolution, and concurrent commit retry (`393f6e94`, `6d07838`, `4e0a87a`, `ac827a00`). | Value-algebra soundness invariant across schema/partition transitions, invisible to static types or structure diagrams. |
| **H-9** | DuckDB Extension & Secret Boundary | **Untrusted Extension Origin & Credential/Encryption Misbinding**: Loading an extension from a specified repository succeeds silently when an instance from another origin is already loaded, or a storage/catalog operation leaks credentials to an unintended host or emits unencrypted data where encryption was required. | Multi-repository extension loading (`8276ac941`, `ef15d49d3`), encrypted catalogs with inline publication (`SECURITY.md`, REST inline publication). | Security/trust invariant across dynamic loading and external I/O boundaries. |

---

## 4. Peripheral Noise Elimination List

The following subsystems represent high-volume implementation, performance, or integration surface area with no independent SSoT formalization leverage; they MUST remain coarse C4 boxes or stay entirely in implementation code:

- **SQL Parsing, Grammar & Frontend Syntax**: Postgres-derived parser, PEG grammar definitions and generated trampolines, SQL dialect sugar, friendly SQL rewrites, and AST/binder convenience transforms (`src/parser`, `src/planner` binding sugar).
- **Query Optimization & Planning Heuristics**: Rule-based and cost-based logical optimizers, join-order enumeration, filter/projection pushdown heuristics, and statistics-based cardinality estimation tuning (`src/optimizer`, `src/planner` cost/rewrite passes).
- **Vectorized Physical Execution & Parallel Scheduling**: Physical operators (hash joins, aggregations, window functions, sorts, recursive CTE execution, `MERGE INTO` parallel sinks), push-based pipeline task scheduling, query profiler, and execution buffering (`src/execution`, `src/parallel`, `src/main/query_profiler`).
- **Physical Storage Layouts, Compression & Buffer Tuning**: Compression codecs (ALP, Chimp, Dictionary, Dict-FSST, Roaring, etc.), column/row/vector/variant shredding layouts, buffer-pool eviction heuristics, temporary spill memory sizing, and external file cache tuning (`src/storage/compression`, `src/storage/buffer`, `src/storage/external_file_cache`, `src/storage/table/*_column_data`).
- **Format Codecs & External Database Connectors**: Parquet, CSV, JSON, Arrow IPC, Excel, and Puffin serialization/deserialization codecs; in-tree/out-of-tree connectors for PostgreSQL, MySQL, SQLite, Iceberg, and Delta Lake (`extension/parquet`, `extension/json`, `extension/icu`, `extension/delta`, `ducklake/src/rest/*_{json,arrow,codec,multipart,serialization}`).
- **Function Libraries, Language Bindings & Tooling**: Core scalar/aggregate/window functions, collations, CLI shell, C/C++/Swift API wrappers, Smithy codegen templates, generated enum utilities, logging adapters, settings registries, CI workflows, build scripts, and TPC-H/TPC-DS benchmarks (`src/function`, `extension/core_functions`, `extension/tpch`, `extension/tpcds`, `tools/*`, `src/main/capi/*`, `src/main/settings/*`, `src/common/enum_util.*`, `scripts/*`).

---

## 5. `candidate legacy invariant`s & Human Decisions

The following externally observable constraints and historical compromises were observed across the codebase and commit history. None should be silently formalized as immutable requirements or silently discarded without explicit human adjudication:

1. **Single Writable Attached Database per Transaction (DuckDB)**
   - *Observation*: A single transaction may read across multiple attached databases and freely modify temporary/system databases, but rejects writes to more than one user-attached database.
   - *Human Decision Needed*: Confirm whether single-writable-database-per-transaction is an intentional permanent architectural boundary (deliberately excluding cross-database distributed commit) or a legacy restriction that future multi-database or DuckLake workflows expect to relax.
2. **Trusted In-Process Security Boundary & Malformed-File Scope (DuckDB)**
   - *Observation*: DuckDB explicitly treats SQL, attached database files (including stored views, macros, and triggers), and loaded native extensions as fully trusted host-process code; malformed/corrupted database or data files are treated as reliability bugs rather than security boundaries, whereas untrusted column values inside well-formed files, cryptographic correctness, and credential scoping are in scope.
   - *Human Decision Needed*: Confirm whether SSoT formalization should enforce fail-closed corruption rejection on database/WAL attach (`H-1`) as a first-class reliability requirement, and confirm the exact scope of extension-origin and encryption invariants (`H-9`).
3. **Asymmetric Checkpoint Concurrency for Table/Index Drops (DuckDB)**
   - *Observation*: Plain drops of unindexed tables are allowed to proceed concurrently with active checkpoints, whereas drops of indexed tables, index drops, and cascading drops were reverted to serialize with checkpoints (`73e4a96f2`).
   - *Human Decision Needed*: Decide whether this split is a deliberate permanent concurrency contract or an implementation compromise that should remain `underspecified` (`implementation-defined`) in SSoT.
4. **Storage & Serialization Backward-Compatibility Guards (DuckDB)**
   - *Observation*: Default storage compatibility lags the latest format revision, and certain structural checks (such as rejecting empty struct member names or empty extract keys in stored definitions) are gated by target storage compatibility version.
   - *Human Decision Needed*: Clarify which cross-version read/write compatibility guarantees are enduring product invariants versus legacy migration quirks to keep out of formal contracts.
5. **DuckLake REST Branch Read-Only & Irreversible Prefix-Invalidation Semantics**
   - *Observation*: Non-`main` branches exposed through the DuckLake REST server are strictly read-only (refusing commits and compactions, omitting table statistics/aggregates); once a served branch is dropped, reset, or rebased, its URL prefix permanently rejects all requests until explicitly stopped and re-served under a new prefix; and server-side group commit applies only to append-only transactions arriving via the same listener, prefix, branch, and response format (bypassed by direct SQL writers, Quack writers, and maintenance operations).
   - *Human Decision Needed*: Confirm whether read-only REST branches, non-reusable branch prefixes, and best-effort per-server commit queuing are intended system contracts or interim v2.0 limitations (requiring `@<precisification>` alternatives if undecided).
6. **DuckLake Cross-Backend Consistency & Capability Asymmetry**
   - *Observation*: Ambiguous-commit recovery (post-failure lookup of committed snapshots/files), snapshot-expiry contention handling, orphan-cleanup visibility, and multi-attachment safety vary materially across metadata backends (PostgreSQL vs SQLite vs local DuckDB file vs Quack vs REST); notably, attaching two independent database instances to the same local DuckDB metadata file silently loses commits.
   - *Human Decision Needed*: Decide whether SSoT should define one uniform abstract metadata-catalog contract (and treat backend gaps as defects) or explicitly model backend capability tiers as distinct variants.
7. **DuckLake External-File Ownership & Unencrypted Published Inline Scans**
   - *Observation*: Externally registered data files are never deleted on failed commits; a physical data-file path may be referenced simultaneously by multiple tables or branches; and REST-published inline scan streams are unencrypted (disallowed on encrypted catalogs), untracked by the table's file inventory, and rely entirely on the external operator for retention and cleanup.
   - *Human Decision Needed*: Confirm the authoritative ownership boundary for externally registered files and published inline scan artifacts—specifically whether operator-owned cleanup and encryption exclusion are accepted domain assumptions.
8. **DuckLake Legacy Evolved-Column Statistics Exclusion**
   - *Observation*: Because earlier DuckLake versions preserved prior-type min/max bounds when converting columns to JSON, current pruning and statistics logic unconditionally omits min/max bounds for JSON columns (`393f6e94`).
   - *Human Decision Needed*: Confirm whether omitting bounds for evolved/JSON columns is a permanent algebraic rule in the statistics soundness theory or a backward-compatibility workaround for legacy catalogs only.
