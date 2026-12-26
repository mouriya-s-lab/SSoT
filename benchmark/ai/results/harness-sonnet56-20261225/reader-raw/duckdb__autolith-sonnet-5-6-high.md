

```text
loaded skill: ssot
```



```text
loaded skill: ssot-c4
```



```text
loaded skill: ssot-migrate
```



```text
{
  "kind": "ok",
  "repo": "/Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/harness-sonnet56-20261225/reader-workspaces/harness-sonnet56-20261225__reader__duckdb__autolith-sonnet-5-6-high/repos/duckdb",
  "scope": ".",
  "totalCommits": 9748,
  "totalFixCommits": 3286,
  "files": [
    {
      "file": "src/common/enum_util.cpp",
      "commits": 594,
      "fixCommits": 222,
      "added": 0,
      "deleted": 0,
      "churn": 0,
      "score": 1260,
      "issueRefs": [
        1,
        2,
        3,
        4,
        5,
        6,
        49,
        117,
        161,
        277,
        365,
        484,
        552,
        6380,
        6517,
        6885,
        7516,
        9019,
        9093,
        9157,
        9231,
        9235,
        9555,
        9661,
        9664,
        9840,
        10160,
        10187,
        10313,
        10345,
        10417,
        10433,
        10518,
        10716,
        10719,
        10721,
        10724,
        10728,
        10729,
        10769,
        10803,
        10810,
        11537,
        11824,
        12047,
        12097,
        12098,
        12106,
        12194,
        16531,
        17223,
        20580,
        20838,
        21382,
        21395,
        22211,
        22340,
        22576,
        22797,
        22822,
        22914,
        22941,
        23003,
        23056,
        23148,
        23206,
        23230,
        23259,
        23307,
        23356,
        23360,pp",
        "src/main/config.cpp",
        "src/main/settings/custom_settings.cpp",
        "src/optimizer/optimizer.cpp",
        "src/storage/data_table.cpp",
        "src/storage/table/row_group.cpp",
        "src/storage/wal_replay.cpp",
        "test/api/CMakeLists.txt",
        "test/common/CMakeLists.txt",
        "test/configs/verify_aggregate_state_export.json"
      ],
      "subjects": [
        "Fix a batch of wrong results, internal errors and unopenable database files found by extended testing (independently mergeable part) (#30118)",
        "Shell: agent mode - render for AI coding agents when one is detected (#26167)",
        "Collect exact rowgroup stats when possible (#23557)"
      ],
      "detail": null
    },
    {
      "number": 28417,
      "commits": [
        "5361935",
        "749d45b"
      ],
      "hotspotFiles": [
        ".github/workflows/Main.yml",
        "extension/parquet/parquet_reader.cpp",
        "src/common/enum_util.cpp",
        "src/common/types.cpp",
        "src/execution/join_hashtable.cpp",
        "src/execution/operator/join/physical_hash_join.cpp",
        "src/include/duckdb/common/enum_util.hpp",
        "src/include/duckdb/main/extension_entries.hpp",
        "src/include/duckdb/main/settings.hpp",
        "src/include/duckdb/parser/peg/transformer/peg_transformer.hpp",
        "src/main/client_context.cpp",
        "src/main/config.cpp",
        "src/main/settings/custom_settings.cpp",
        "src/optimizer/optimizer.cpp",
        "src/storage/data_table.cpp",
        "src/storage/table/row_group.cpp",
        "src/storage/wal_replay.cpp",
        "test/api/CMakeLists.txt",
        "test/common/CMakeLists.txt",
        "test/configs/verify_aggregate_state_export.json"
      ],
      "subjects": [
        "Merge upstream/main into checkpoint-replay-gate",
        "Move more code from ClientContext to Context and rename ClientContext::Services to GetContext (#28417)"
      ],
      "detail": null
    },
    {
      "number": 27676,
      "commits": [
        "73e4a96",
        "858c748"
      ],
      "hotspotFiles": [
        ".github/workflows/Main.yml",
        "extension/parquet/parquet_reader.cpp",
        "src/common/enum_util.cpp",
        "src/common/types.cpp",
        "src/execution/join_hashtable.cpp",
        "src/execution/operator/join/physical_hash_join.cpp",
        "src/include/duckdb/common/enum_util.hpp",
        "src/include/duckdb/main/extension_entries.hpp",
        "src/include/duckdb/main/settings.hpp",
        "src/include/duckdb/parser/peg/transformer/peg_transformer.hpp",
        "src/main/client_context.cpp",
        "src/main/config.cpp",
        "src/main/settings/custom_settings.cpp",
        "src/optimizer/optimizer.cpp",
        "src/storage/data_table.cpp",
        "src/storage/table/row_group.cpp",
        "src/storage/wal_replay.cpp",
        "test/api/CMakeLists.txt",
        "test/common/CMakeLists.txt",
        "test/configs/verify_aggregate_state_export.json"
      ],
      "subjects": [
        "Limit the drops that run alongside checkpoints to tables without indexes",
        "Merge main and the reworked index checkpoint change (#27676)"
      ],
      "detail": null
    },
    {
      "number": 27405,
      "commits": [
        "5766c07",
        "60686b6"
      ],
      "hotspotFiles": [
        ".github/workflows/Main.yml",
        "extension/parquet/parquet_reader.cpp",
        "src/common/enum_util.cpp",
        "src/common/types.cpp",
        "src/execution/join_hashtable.cpp",
        "src/execution/operator/join/physical_hash_join.cpp",
        "src/include/duckdb/common/enum_util.hpp",
        "src/include/duckdb/main/extension_entries.hpp",
        "src/include/duckdb/main/settings.hpp",
        "src/include/duckdb/parser/peg/transformer/peg_transformer.hpp",
        "src/main/client_context.cpp",
        "src/main/config.cpp",
        "src/main/settings/custom_settings.cpp",
        "src/optimizer/optimizer.cpp",
        "src/storage/data_table.cpp",
        "src/storage/table/row_group.cpp",
        "src/storage/wal_replay.cpp",
        "test/api/CMakeLists.txt",
        "test/common/CMakeLists.txt",
        "test/configs/verify_aggregate_state_export.json"
      ],
      "subjects": [
        "Fix remapped external access: follow up (#27412)",
        "Set the access path for hf:// requests, check URL-chosen S3 endpoints as the url, and test without the network"
      ],
      "detail": null
    }
  ]
}
```



```text
=================== duckdb
2026-06-17
blob:none
total=9748 fix=3286
keys=coChanges,commits,files,issues,kind,modules,repo,scope,totalCommits,totalFixCommits
--files
src/common/enum_util.cpp	c=594	f=222	churn=0
.github/workflows/Main.yml	c=561	f=199	churn=0
extension/parquet/parquet_reader.cpp	c=519	f=186	churn=0
test/api/CMakeLists.txt	c=500	f=192	churn=0
src/main/config.cpp	c=521	f=182	churn=0
src/include/duckdb/parser/peg/transformer/peg_transformer.hpp	c=517	f=183	churn=0
test/configs/verify_aggregate_state_export.json	c=479	f=192	churn=0
test/common/CMakeLists.txt	c=480	f=188	churn=0
src/main/client_context.cpp	c=505	f=175	churn=0
src/execution/operator/join/physical_hash_join.cpp	c=504	f=174	churn=0
src/optimizer/optimizer.cpp	c=498	f=175	churn=0
src/storage/data_table.cpp	c=497	f=174	churn=0
src/include/duckdb/common/enum_util.hpp	c=505	f=169	churn=0
src/main/settings/custom_settings.cpp	c=498	f=171	churn=0
src/storage/wal_replay.cpp	c=474	f=179	churn=0
src/storage/table/row_group.cpp	c=482	f=174	churn=0
src/include/duckdb/main/extension_entries.hpp	c=485	f=170	churn=0
src/common/types.cpp	c=479	f=171	churn=0
src/include/duckdb/main/settings.hpp	c=490	f=167	churn=0
src/execution/join_hashtable.cpp	c=501	f=163	churn=0
src/execution/operator/persistent/physical_copy_to_file.cpp	c=478	f=170	churn=0
src/common/settings.json	c=488	f=166	churn=0
src/catalog/catalog_entry/duck_table_entry.cpp	c=470	f=172	churn=0
src/parser/peg/transformer/transform_generated_trampoline.cpp	c=4leA":"src/include/storage/ducklake_metadata_manager.hpp","fileB":"src/metadata_manager/postgres_metadata_manager.cpp","sharedCommits":28,"sharedFixCommits":8,"commits":["57905e0","0510c43","79ab6ea","52affbf","6f7b879","e88f342"]}
{"fileA":"test/configs/ducklake_version.json","fileB":"test/configs/sqlite.json","sharedCommits":44,"sharedFixCommits":2,"commits":["0b15ba8","9efef83","d67a68a","d4a3c94","fccc42e","69127e5"]}
{"fileA":"src/include/storage/ducklake_metadata_manager.hpp","fileB":"test/configs/rest_ducklake.json","sharedCommits":35,"sharedFixCommits":5,"commits":["79ab6ea","30a1381","52affbf","e88f342","4f7fc72","0484b9e"]}
{"fileA":"src/include/storage/ducklake_metadata_manager.hpp","fileB":"test/configs/quack.json","sharedCommits":32,"sharedFixCommits":6,"commits":["79ab6ea","52affbf","e88f342","4f7fc72","20a761f","35f8bfb"]}
{"fileA":"src/storage/ducklake_transaction_state.cpp","fileB":"test/configs/sqlite.json","sharedCommits":23,"sharedFixCommits":9,"commits":["79ab6ea","50cb2f7","e88f342","68cb895","4f7fc72","21bfaee"]}
{"fileA":"src/include/metadata_manager/postgres_metadata_manager.hpp","fileB":"src/metadata_manager/postgres_metadata_manager.cpp","sharedCommits":25,"sharedFixCommits":8,"commits":["57905e0","0510c43","79ab6ea","52affbf","6f7b879","e88f342"]}
{"fileA":"src/include/metadata_manager/postgres_metadata_manager.hpp","fileB":"src/include/storage/ducklake_metadata_manager.hpp","sharedCommits":27,"sharedFixCommits":7,"commits":["57905e0","0510c43","79ab6ea","52affbf","6f7b879","e88f342"]}
{"fileA":"src/storage/ducklake_transaction.cpp","fileB":"test/configs/sqlite.json","sharedCommits":27,"sharedFixCommits":7,"commits":["79ab6ea","9efef83","1f96d58","52affbf","e88f342","68cb895"]}
{"fileA":"src/storage/ducklake_transaction.cpp","fileB":"test/configs/rest_ducklake.json","sharedCommits":35,"sharedFixCommits":4,"commits":["79ab6ea","9efef83","1f96d58","5c1caaa","40c6cb3","52affbf"]}
{"fileA":"src/storage/ducklake_metadata_manager.cpp","fileB":"test/configs/ducklake_version.json","sharedCommits":36,"sharedFixCommits":3,"commits":["30a1381","abde176","eec34ad","863a051","ff0cd77","9c8e737"]}
{"fileA":"src/metadata_manager/postgres_metadata_manager.cpp","fileB":"src/storage/ducklake_transaction.cpp","sharedCommits":18,"sharedFixCommits":9,"commits":["98aeb4e","57905e0","0510c43","79ab6ea","75f4fa8","517a882"]}
{"fileA":"src/include/storage/ducklake_transaction_state.hpp","fileB":"src/storage/ducklake_metadata_manager.cpp","sharedCommits":26,"sharedFixCommits":5,"commits":["4f7fc72","2e61f73","39a661e","970c0a9","1ed4a6e","6ce85a3"]}
{"fileA":"src/include/storage/ducklake_transaction_state.hpp","fileB":"test/configs/quack.json","sharedCommits":20,"sharedFixCommits":7,"commits":["79ab6ea","52affbf","e88f342","68cb895","4f7fc72","5591ffb"]}
{"fileA":"src/storage/ducklake_metadata_manager.cpp","fileB":"test/configs/quack.json","sharedCommits":28,"sharedFixCommits":4,"commits":["4f7fc72","20a761f","35f8bfb","9739b9d","d6d0ec1","e669a00"]}
{"fileA":"test/configs/ducklake_version.json","fileB":"test/configs/quack.json","sharedCommits":33,"sharedFixCommits":2,"commits":["9efef83","fccc42e","69127e5","88431ef","a0afb1a","3f2affe"]}
{"fileA":"src/include/storage/ducklake_catalog.hpp","fileB":"src/storage/ducklake_metadata_manager.cpp","sharedCommits":27,"sharedFixCommits":4,"commits":["d3255f6","b118dcd","e076368","5b34b35","01b6fc9","970c0a9"]}
{"fileA":"src/storage/ducklake_catalog.cpp","fileB":"src/storage/ducklake_metadata_manager.cpp","sharedCommits":27,"sharedFixCommits":4,"commits":["dc178e7","d3255f6","1012bcb","e076368","e57b8c4","5b34b35"]}
{"fileA":"src/include/storage/ducklake_metadata_manager.hpp","fileB":"test/configs/sqlite.json","sharedCommits":21,"sharedFixCommits":6,"commits":["79ab6ea","52affbf","e88f342","4f7fc72","35f8bfb","d6d0ec1"]}
{"fileA":"src/metadata_manager/postgres_metadata_manager.cpp","fileB":"src/storage/ducklake_metadata_manager.cpp","sharedCommits":26,"sharedFixCommits":4,"commits":["e9eeb3d","4f7fc72","972eeba","20a761f","35f8bfb","e076368"]}
{"fileA":"src/metadata_manager/postgres_metadata_manager.cpp","fileB":"test/configs/quack.json","sharedCommits":16,"sharedFixCommits":7,"commits":["79ab6ea","52affbf","3762f0a","e88f342","4f7fc72","20a761f"]}
{"fileA":"src/include/storage/ducklake_transaction.hpp","fileB":"src/include/storage/ducklake_transaction_state.hpp","sharedCommits":29,"sharedFixCommits":2,"commits":["98aeb4e","1cbec36","40c6cb3","73460e5","88cc0f3","179cc1d"]}
```

The `ssot hotspots` counts look inflated. Both clones are shallow and blob-filtered, and even `logo/` shows about 100 commits. I'll check that and recount offline before ranking anything.Checking the lake's commit-outcome, isolation, cleanup and trust contracts before writing up.# Inbound Triage: DuckDB + DuckLake

**Basis**
- Revisions: `duckdb` `0a7e8df`, `ducklake` `fb3034b`.
- History: both clones are shallow (about six months) and blob-filtered.
- Raw `ssot hotspots` rankings are inflated by shallow-boundary commits, which count every file as changed, and line churn reads zero.
- Counts below are recomputed as **fix/total** commits, excluding merges, boundary commits and sweeping changes.
- "Fix" is a commit-subject keyword match. It undercounts DuckLake, whose subjects are often descriptive sentences.
- Evidence comes from commit messages, targeted searches and overview documents. Linked issues and PRs were not verified.
- I ran the hotspot and reader roles in one pass. No design directory exists, so `ssot check` was not run.

## 1. Hotspot Ranking & True-vs-False-Positive Split

### Genuine architectural `churn-hotspot`s

| Rank | Area | fix/total | Recurring failure theme |
|---|---|---|---|
| 1 | DuckDB checkpoint and write-ahead logging/recovery | 51/320 | Unopenable database, lost commits, leaked space |
| 2 | DuckDB transaction-visible table state | 43/323 | Visibility races, partial commit, concurrent schema change |
| 3 | DuckLake commit and conflict resolution | 36/405 | Missed conflicts, unknown commit outcome, unsafe re-execution |
| 4 | DuckDB transaction and catalog | 41/324 | Conflict detection, failure containment |
| 5 | DuckLake catalog access and backend variants | 31/551 | Behavior that differs by catalog backend |
| 6 | DuckLake expiry, cleanup and flush | keyword count unreliable | Dense recent cluster: deadlock, starvation, orphaned data |
| 7 | DuckLake catalog service | 11/93 | Commit scheduling, outcome reporting, branch races |
| 8 | DuckLake deletes and inline rows | 9/71 | Deletes lost or misapplied across representation changes |

### Mixed

| Area | fix/total | Keep | Discard |
|---|---|---|---|
| Indexes | 85/465 | Constraint enforcement under concurrent transactions | Physical index structure |
| Buffer and cache | 43/357 | Reads that observe in-place rewrites | Eviction and memory tuning |

### `feature-churn false positive`s

| Area | fix/total |
|---|---|
| Functions | 137/924 |
| Optimizer | 113/1067 |
| Planner | 95/841 |
| Execution operators, including joins | 93/795 |
| Parser and generated grammar | 80/543 |
| Compression codecs | 19/165 |

Settings and configuration, enum tables, public API headers, CLI, CI and test configurations, and file-format readers also belong here. Most DuckDB co-change pairs are declaration/implementation or generator/output pairs.

## 2. C4 Baseline & `SuD scoping`

**Primary `system`:** DuckDB, an in-process analytical database. DuckLake is an optional pluggable part of it.

**Actors**
- Embedding application, including the CLI and language clients, and the users behind it
- Operator running maintenance (checkpoint, compaction, expiry, cleanup)
- Remote lake client

**Containers and stores**

| Element | Kind | Responsibility |
|---|---|---|
| Database engine | container | Runs queries and owns local transactions, catalog and recovery. Hosts extensions |
| Lake catalog service (optional) | container | An engine process serving a lake to remote clients and ordering their commits |
| Local database and its log | `source-of-truth store` | Committed local data and catalog |
| Lake catalog (optional) | `source-of-truth store` | Published snapshots, branches, file membership, inline rows, file encryption keys |
| Lake data storage (optional) | `source-of-truth store` | Data and deletion files on local or object storage |

**External systems:** extension distribution, remote file sources, foreign databases attached for querying, operating system and file system.

**Component view of the engine.** The monolith needs this level to avoid an `unexpanded monolith black-box`:
- transaction and commit
- catalog
- durable storage and recovery
- extension and attach host
- lake plugin (commit coordination, snapshot model, maintenance)
- query processing, as a single peripheral box

**Trust boundaries**
- Application to engine: none. SQL is trusted and runs with the host's privileges.
- Engine to database files: files are assumed to come from a trusted writer. The format is not a security boundary.
- Engine to extensions: signature verification governs native code loading.
- Remote client to lake service: an access token is optional, and the default exposure is loopback.
- Remote client to lake data: clients read and write data files directly, so the service cannot enforce data access.
- Catalog readers: they can obtain the file encryption keys.

**Open `precisification`s**
- DuckLake as part of the `SuD` (recommended, avoids `scope inversion`) or as a separate system.
- One lake catalog store with a uniform contract, or separate contracts per backend. Observable guarantees currently differ.

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

The order is the proposed `ssot-iterate` queue. C4 and compilation cannot expose any of these, since each depends on interleaving, crash timing or agreement between paths.

### A. Local durability (`source-of-truth store`, crash boundary)
- **H1.** A commit acknowledged during or around a checkpoint is present after restart. (`471a8de0c`)
- **H2.** A crash at any point in a checkpoint leaves the database openable at the old or the new state. (`7a0dd78dc`)
- **H3.** Recovery discards only an incomplete log tail. Unknown or contradictory committed content is reported as corruption. (`e88948a00`, `a15a8d331`, `72f52049a`)
- **H4.** After a failed commit, its effects are fully absent, or the affected database refuses use until recovery. (`f3f31c545`, `b8db5e76c`, `a1a07a9be`)
- **H5.** After crash, replay or failed checkpoint, all storage is either reachable or reusable. (`b43858477`, `9daa16430`)

### B. Local visibility and conflicts (`value algebra`, concurrency boundary)
- **H6.** Every read path, including statistics-based answers, returns results for the same visible state. (`36e7e9c5d`)
- **H7.** Concurrent data and schema changes end in success or a reported conflict, never an internal error. This includes connections sharing a transaction. (`e07fe7299`, `cd9e46d61`, `fb9e79fb8`)
- **H8.** A concurrent checkpoint never causes an intact database to be reported as corrupt. (`8eeb4e4f8`)

### C. Lake publication (`source-of-truth store`, fault boundary)
- **H9.** A commit reported as failed published nothing. An unknown outcome is reported as such and is never executed again. (`79ab6ea9`, `4beb7486`)
- **H10.** Every re-attempt is checked against all publications since the transaction's read point. No delete or update is silently dropped. (`a2327bcd`, `f62be626`, `ead123f5`)
- **H11.** Incompatible concurrent changes conflict, such as competing renames or a new not-null rule against inserts. (`969d2873`, `4e283cd5`, `7b2f5a93`)
- **H12.** Grouped commits are equivalent to some serial order, and a group that may have published is never split and re-run. (service documentation)

### D. Lake maintenance (catalog/data agreement, concurrency boundary)
- **H13.** Cleanup never removes a file needed by a retained snapshot, a branch or a running writer. (`88ffed78`)
- **H14.** A failed operation leaves no permanently unreclaimable files. (`88ffed78`, `4769a5fd`)
- **H15.** Expiry and writers both make progress, with no deadlock or starvation. (`d6d0ec11`, `e669a004`, `517a8821`, `8bd9131b`)

### E. Lake shared semantics (`value algebra`, lead for a theory module)
- **H16.** Flush, compaction and expiry preserve the visible content of every retained snapshot. (`5045ec3f`, `22437ae3`)
- **H17.** Direct, re-attempted, forwarded and served commits reach the same conflict decision for the same history. (`d9a28e03`, `ead123f5`)
- **H18.** A read or commit racing with branch drop, reset or merge never observes or publishes onto the wrong lineage. (`b0e81efb`, `ef4c7481`, `b00f62fb`)

## 4. Peripheral Noise Elimination List

These stay in implementation code and are not to be formalized:
- Parser, grammar, grammar generation and error recovery
- Binder, planner and optimizer
- Execution operators, joins, aggregation, windowing, parallel scheduling
- Scalar, aggregate, window and table function libraries, casts, types formatting
- Compression codecs and vector encodings
- Index data-structure internals
- Buffer management, eviction, spill, external file caching
- Parquet, CSV, JSON and other format readers and writers
- File system, HTTP, object storage and secrets adapters
- Settings, configuration, pragmas, logging, profiling, progress display
- CLI shell, language bindings, C/C++ APIs, extension packaging
- Lake wire serialization, columnar transfer, pagination, filter translation
- Lake metadata query generation, statistics, pruning, partitioning and sorting
- Informational listing functions, benchmarks, tests, CI and build scripts

## 5. `candidate legacy invariant`s & Human Decisions

| # | Observable constraint | Decision needed |
|---|---|---|
| 1 | A transaction can write to only one attached database | Permanent guarantee, or current limitation? |
| 2 | A database file has one read-write process. File systems without locking support allow read-only use | Contract or platform compromise? |
| 3 | Lake on a local database file: two independent engine instances on it lose commits | Required `domain assumption`, or a defect to eliminate? |
| 4 | A fatal commit failure disables the whole instance for the default database, and only that database when attached | Is this asymmetry intended? |
| 5 | Altering an object that has dependents is refused | Intended semantics or incomplete support? |
| 6 | Storage format version limits who can read a file and which features are written | Which compatibility directions are promised? |
| 7 | Attaching a lake can involve catalog migration | What may older clients expect afterwards? |
| 8 | Lake commits can fail with an unknown outcome. Automatic outcome lookup is documented for PostgreSQL catalogs | What guarantee applies to other backends? |
| 9 | Cleanup protects recent files with an age threshold, two days by default | Is elapsed time acceptable as protection for in-flight work? |
| 10 | Grouped commits share one snapshot, carry the first request's commit information and are checked against the oldest read point | Are lost attribution and extra conflicts acceptable? |
| 11 | Time travel is refused before the newest snapshot removed by expiry, even if older ones are retained | Intended rule? |
| 12 | The lake service serves writes on the main branch only, and a reset or re-created branch is a different branch | Stable semantics or staged rollout? |
| 13 | The lake service can run without a token, and clients need direct data access | Which deployments are supported as trusted? |
| 14 | I found no stated isolation guarantee for local or lake transactions in the documents read | Which level is promised for each, including write skew? |

Items 1 and 14 are the ones to settle first, as they shape the contracts for groups B, C and E.