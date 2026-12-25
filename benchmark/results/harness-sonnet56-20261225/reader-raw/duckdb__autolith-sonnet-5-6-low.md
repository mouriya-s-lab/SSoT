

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
/Users/mouriya/.local/bin/ssot
== duckdb
0a7e8df597f639b8e9d582962b9ae329a76e38e9
14883
2026-12-24 15:15:25 +0000
true
AGENTS.md
AI_POLICY.md
api_spec
benchmark
CITATION.cff
CLAUDE.md
CMakeLists.txt
CODE_OF_CONDUCT.md
CONTRIBUTING.md
data
Doxyfile
DuckDBConfig.cmake.in
DuckDBConfigVersion.cmake.in
examples
extension
LICENSE
logo
Makefile
README.md
scripts
SECURITY.md
src
test
third_party
tools
{
  "kind": "ok",
  "repo": "/Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/harness-sonnet56-20261225/reader-workspaces/harness-sonnet56-20261225__reader__duckdb__autolith-sonnet-5-6-low/repos/duckdb",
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
        /ducklake_transaction_state.cpp",
        "test/configs/ducklake_version.json",
        "test/configs/rest_ducklake.json"
      ],
      "subjects": [
        "Merge pull request #1930 from Mytherin/restapi"
      ],
      "detail": null
    },
    {
      "number": 2014,
      "commits": [
        "97da52a",
        "0717edc",
        "4918d36",
        "d39d68d",
        "5a30b48"
      ],
      "hotspotFiles": [
        "src/functions/ducklake_compaction_functions.cpp",
        "src/functions/ducklake_flush_inlined_data.cpp",
        "src/include/storage/ducklake_catalog.hpp",
        "src/include/storage/ducklake_metadata_info.hpp",
        "src/include/storage/ducklake_metadata_manager.hpp",
        "src/include/storage/ducklake_transaction.hpp",
        "src/include/storage/ducklake_transaction_state.hpp",
        "src/metadata_manager/quack_metadata_manager.cpp",
        "src/storage/ducklake_catalog.cpp",
        "src/storage/ducklake_metadata_manager.cpp",
        "src/storage/ducklake_multi_file_list.cpp",
        "src/storage/ducklake_table_entry.cpp",
        "src/storage/ducklake_transaction.cpp",
        "src/storage/ducklake_transaction_state.cpp",
        "test/configs/attach_ducklake.json",
        "test/configs/ducklake_version.json",
        "test/configs/postgres.json",
        "test/configs/quack.json",
        "test/configs/rest_ducklake.json",
        "test/configs/sqlite.json"
      ],
      "subjects": [
        "Merge main at 5a30b4879, which holds the cherry pick onto main (#2014), into branching_rebase_since_in_flight",
        "Merge main at 5a30b4879, the cherry pick of a commit (#2014), into flush_delete_files_in_parallel",
        "Merge main at 5a30b4879, the cherry pick of a branch (#2014), into branching_merge_call_recheck",
        "Merge main at 5a30b4879, which holds the cherry pick onto main (#2014), into branching_pick_reset_writes",
        "Merge pull request #2014 from pdet/branching_cherry_pick"
      ],
      "detail": null
    },
    {
      "number": 1992,
      "commits": [
        "9dfaec2"
      ],
      "hotspotFiles": [
        "src/functions/ducklake_flush_inlined_data.cpp",
        "src/include/storage/ducklake_catalog.hpp",
        "src/include/storage/ducklake_metadata_info.hpp",
        "src/include/storage/ducklake_metadata_manager.hpp",
        "src/include/storage/ducklake_transaction.hpp",
        "src/include/storage/ducklake_transaction_state.hpp",
        "src/metadata_manager/postgres_metadata_manager.cpp",
        "src/storage/ducklake_catalog.cpp",
        "src/storage/ducklake_initializer.cpp",
        "src/storage/ducklake_metadata_manager.cpp",
        "src/storage/ducklake_multi_file_list.cpp",
        "src/storage/ducklake_multi_file_reader.cpp",
        "src/storage/ducklake_table_entry.cpp",
        "src/storage/ducklake_transaction.cpp",
        "src/storage/ducklake_transaction_state.cpp",
        "test/configs/ducklake_version.json",
        "test/configs/postgres.json",
        "test/configs/quack.json",
        "test/configs/rest_ducklake.json",
        "test/configs/sqlite.json"
      ],
      "subjects": [
        "Merge pull request #1992 from pdet/branching_pr6"
      ],
      "detail": null
    },
    {
      "number": 1983,
      "commits": [
        "144084f"
      ],
      "hotspotFiles": [
        "src/common/ducklake_util.cpp",
        "src/functions/ducklake_add_data_files.cpp",
        "src/functions/ducklake_compaction_functions.cpp",
        "src/functions/ducklake_flush_inlined_data.cpp",
        "src/include/storage/ducklake_catalog.hpp",
        "src/include/storage/ducklake_metadata_info.hpp",
        "src/include/storage/ducklake_metadata_manager.hpp",
        "src/include/storage/ducklake_transaction.hpp",
        "src/include/storage/ducklake_transaction_state.hpp",
        "src/storage/ducklake_catalog.cpp",
        "src/storage/ducklake_delete.cpp",
        "src/storage/ducklake_initializer.cpp",
        "src/storage/ducklake_insert.cpp",
        "src/storage/ducklake_metadata_manager.cpp",
        "src/storage/ducklake_multi_file_list.cpp",
        "src/storage/ducklake_multi_file_reader.cpp",
        "src/storage/ducklake_schema_entry.cpp",
        "src/storage/ducklake_table_entry.cpp",
        "src/storage/ducklake_transaction.cpp",
        "src/storage/ducklake_transaction_state.cpp"
      ],
      "subjects": [
        "Merge pull request #1983 from pdet/lean_refactor"
      ],
      "detail": null
    }
  ]
}
```



```text
== duckdb
{"t":9748,"f":3286,"files":["src/common/enum_util.cpp 594/222",".github/workflows/Main.yml 561/199","extension/parquet/parquet_reader.cpp 519/186","test/api/CMakeLists.txt 500/192","src/main/config.cpp 521/182","src/include/duckdb/parser/peg/transformer/peg_transformer.hpp 517/183","test/configs/verify_aggregate_state_export.json 479/192","test/common/CMakeLists.txt 480/188","src/main/client_context.cpp 505/175","src/execution/operator/join/physical_hash_join.cpp 504/174","src/optimizer/optimizer.cpp 498/175","src/storage/data_table.cpp 497/174","src/include/duckdb/common/enum_util.hpp 505/169","src/main/settings/custom_settings.cpp 498/171","src/storage/wal_replay.cpp 474/179","src/storage/table/row_group.cpp 482/174","src/include/duckdb/main/extension_entries.hpp 485/170","src/common/types.cpp 479/171"],"mod":["test/sql 4028/1930","src/include 3621/1243","src/common 1467/604","src/function 1363/603","src/storage 1354/576","src/optimizer 1430/543","src/execution 1341/544","test/api 1323/494","src/planner 1293/496","src/main 1254/450","test/optimizer 1303/425","test/configs 846/425","src/parser 963/356","extension/core_functions 737/358","test/common 813/329"],"co":["{\"fileA\":\"src/common/enum_util.cpp\",\"fileB\":\"src/include/duckdb/common/enum_util.hpp\",\"sharedCommits\":80,\"sharedFixCommits\":9,\"commits\":[\"64aa6e9\",\"a66bba8\",\"134c267\",\"dbfb02e\",\"52cdbbd\",\"01571c4\"]}","{\"fileA\":\"tools/cpp/duckdb_cpp.cpp\",\"fileB\":\"tools/cpp/duckdb_cpp.hpp\mmits\":6,\"commits\":[\"4cdc4cb\",\"d2da702\",\"2480dc9\",\"3bdc0be\",\"d3255f6\",\"4a61449\"]}"]}
== ducklake/src
{"t":1362,"f":176,"files":["src/storage/ducklake_metadata_manager.cpp 468/57","src/storage/ducklake_transaction.cpp 337/58","src/storage/ducklake_transaction_state.cpp 314/64","src/include/storage/ducklake_metadata_manager.hpp 328/48","src/include/storage/ducklake_transaction_state.hpp 202/40","src/storage/ducklake_catalog.cpp 208/34","src/include/storage/ducklake_transaction.hpp 214/30","src/metadata_manager/postgres_metadata_manager.cpp 184/37","src/include/storage/ducklake_catalog.hpp 180/27","src/storage/ducklake_table_entry.cpp 180/25","src/functions/ducklake_compaction_functions.cpp 170/25","src/functions/ducklake_add_data_files.cpp 163/22","src/functions/ducklake_flush_inlined_data.cpp 154/21","src/storage/ducklake_initializer.cpp 146/23","src/include/metadata_manager/postgres_metadata_manager.hpp 138/25","src/storage/ducklake_insert.cpp 142/22","src/storage/ducklake_delete.cpp 144/21","src/include/storage/ducklake_metadata_info.hpp 137/20"],"mod":["src/storage 1040/154","src/include/storage 602/90","src/functions 354/44","src/metadata_manager 237/42","src/include/metadata_manager 154/30","src/common 163/22","src/include/common 152/17","src/include/functions 136/17","src 121/15","src/rest 121/15","src/storage/statistics 109/12","src/include 102/10","src/include/rest 52/6","src/rest/api 49/4"],"co":["{\"fileA\":\"src/include/storage/ducklake_metadata_manager.hpp\",\"fileB\":\"src/storage/ducklake_metadata_manager.cpp\",\"sharedCommits\":183,\"sharedFixCommits\":14,\"commits\":[\"30a1381\",\"9f30f1c\",\"338a278\",\"4f7fc72\",\"9ee5e14\",\"0484b9e\"]}","{\"fileA\":\"src/include/storage/ducklake_transaction_state.hpp\",\"fileB\":\"src/storage/ducklake_transaction_state.cpp\",\"sharedCommits\":78,\"sharedFixCommits\":15,\"commits\":[\"98aeb4e\",\"79ab6ea\",\"75f4fa8\",\"6f7b879\",\"ad2f72e\",\"e88f342\"]}","{\"fileA\":\"src/include/storage/ducklake_transaction.hpp\",\"fileB\":\"src/storage/ducklake_transaction.cpp\",\"sharedCommits\":93,\"sharedFixCommits\":6,\"commits\":[\"98aeb4e\",\"19baf82\",\"d265ca8\",\"6b6db60\",\"a4c1810\",\"3b3c772\"]}","{\"fileA\":\"src/include/storage/ducklake_transaction_state.hpp\",\"fileB\":\"src/storage/ducklake_transaction.cpp\",\"sharedCommits\":60,\"sharedFixCommits\":12,\"commits\":[\"98aeb4e\",\"79ab6ea\",\"1cbec36\",\"40c6cb3\",\"75f4fa8\",\"52affbf\"]}","{\"fileA\":\"src/storage/ducklake_transaction.cpp\",\"fileB\":\"src/storage/ducklake_transaction_state.cpp\",\"sharedCommits\":62,\"sharedFixCommits\":11,\"commits\":[\"641596a\",\"98aeb4e\",\"79ab6ea\",\"75f4fa8\",\"517a882\",\"6f7b879\"]}","{\"fileA\":\"src/include/storage/ducklake_metadata_manager.hpp\",\"fileB\":\"src/storage/ducklake_transaction_state.cpp\",\"sharedCommits\":59,\"sharedFixCommits\":9,\"commits\":[\"79ab6ea\",\"30a1381\",\"6f7b879\",\"e88f342\",\"d6ad127\",\"4f7fc72\"]}","{\"fileA\":\"src/include/storage/ducklake_metadata_manager.hpp\",\"fileB\":\"src/storage/ducklake_transaction.cpp\",\"sharedCommits\":55,\"sharedFixCommits\":9,\"commits\":[\"57905e0\",\"0510c43\",\"79ab6ea\",\"9f30f1c\",\"52affbf\",\"6f7b879\"]}","{\"fileA\":\"src/storage/ducklake_metadata_manager.cpp\",\"fileB\":\"src/storage/ducklake_transaction_state.cpp\",\"sharedCommits\":59,\"sharedFixCommits\":6,\"commits\":[\"30a1381\",\"4f7fc72\",\"863a051\",\"ff0cd77\",\"9c8e737\",\"2e61f73\"]}","{\"fileA\":\"src/include/storage/ducklake_catalog.hpp\",\"fileB\":\"src/storage/ducklake_catalog.cpp\",\"sharedCommits\":53,\"sharedFixCommits\":6,\"commits\":[\"4cdc4cb\",\"d2da702\",\"2480dc9\",\"3bdc0be\",\"d3255f6\",\"4a61449\"]}","{\"fileA\":\"src/include/storage/ducklake_metadata_manager.hpp\",\"fileB\":\"src/include/storage/ducklake_transaction_state.hpp\",\"sharedCommits\":37,\"sharedFixCommits\":9,\"commits\":[\"79ab6ea\",\"52affbf\",\"6f7b879\",\"e88f342\",\"d6ad127\",\"4f7fc72\"]}","{\"fileA\":\"src/storage/ducklake_metadata_manager.cpp\",\"fileB\":\"src/storage/ducklake_transaction.cpp\",\"sharedCommits\":51,\"sharedFixCommits\":4,\"commits\":[\"9f30f1c\",\"4f7fc72\",\"2e61f73\",\"9739b9d\",\"0f25541\",\"1012bcb\"]}","{\"fileA\":\"src/include/storage/ducklake_metadata_manager.hpp\",\"fileB\":\"src/metadata_manager/postgres_metadata_manager.cpp\",\"sharedCommits\":31,\"sharedFixCommits\":8,\"commits\":[\"57905e0\",\"0510c43\",\"79ab6ea\",\"52affbf\",\"6f7b879\",\"e88f342\"]}"]}
true
true
fb3034be 2026-12-24 16:34:18 +0100
3575
```



```text
== duckdb boundary=     412
27 62 src/storage/wal_replay.cpp
23 61 src/storage/local_storage.cpp
23 121 src/include/duckdb/parser/peg/transformer/peg_transformer.hpp
19 93 src/main/client_context.cpp
19 51 src/parser/peg/transformer/transform_expression.cpp
18 91 src/execution/operator/join/physical_hash_join.cpp
18 190 src/include/duckdb_v2.h
18 177 src/common/enum_util.cpp
17 98 src/parser/peg/transformer/transform_generated_trampoline.cpp
17 98 src/include/duckdb/parser/peg/inlined_grammar.hpp
17 93 src/include/duckdb/parser/peg/inlined_grammar.gram
16 85 src/storage/data_table.cpp
16 84 src/main/settings/custom_settings.cpp
16 66 src/execution/operator/persistent/physical_copy_to_file.cpp
16 59 src/storage/storage_manager.cpp
14 65 src/execution/index/art/art.cpp
14 48 src/storage/index_entry.cpp
14 44 src/execution/operator/csv_scanner/scanner/string_value_scanner.cpp
14 108 src/main/config.cpp
13 70 src/storage/table/row_group.cpp
13 65 src/common/types.cpp
13 58 src/catalog/catalog_entry/duck_table_entry.cpp
13 36 src/parser/peg/transformer/transform_select.cpp
13 36 src/include/duckdb/transaction/local_storage.hpp
13 32 src/common/operator/cast_operators.cpp
13 26 src/planner/filter/table_filter_prefix_range_function.cpp
12 47 src/common/multi_file/multi_file_column_mapper.cpp
12 20 src/execution/index/art/prefix_handle.cpp
12 15 src/include/duckdb/parser/peg/inlined_recovery_grammar.hpp
11 86 src/optimizer/optimizer.cpp
sort: Broken pipe
== ducklake boundary=     102es_metadata_manager.hpp
10 33 src/rest/ducklake_rest_endpoints.cpp
9 33 src/metadata_manager/quack_metadata_manager.cpp
8 67 src/functions/ducklake_compaction_functions.cpp
8 51 src/functions/ducklake_flush_inlined_data.cpp
8 43 src/storage/ducklake_schema_entry.cpp
8 31 src/rest/ducklake_rest_server.cpp
7 40 src/common/ducklake_util.cpp
7 27 src/functions/base_metadata_function.cpp
6 42 src/storage/ducklake_delete.cpp
6 26 src/include/functions/ducklake_table_functions.hpp
5 40 src/storage/ducklake_insert.cpp
5 39 src/storage/ducklake_server_side_commit.cpp
5 29 src/metadata_manager/rest_metadata_manager.cpp
5 19 src/ducklake_extension.cpp
5 13 src/functions/ducklake_commit.cpp
5 13 src/functions/ducklake_cleanup_files.cpp

--- 33f3a4cd6 Fix WAL replay for read-only mode

--- a33b53acf Reject concurrent inserts missed by ADD COLUMN default materialization
ADD COLUMN can copy rows committed after the transaction's snapshot.
The generated UPDATE cannot see those rows, leaving their new column
NULL even when the default is CURRENT_TIMESTAMP.

Check the last vector for invisible appends before binding the backfill.
Raise a transaction conflict so a retry can apply the default to every
row. Cover the conflict and retry with two connections.

--- 07d6f4cd6 End the WAL scan transaction before replaying another WAL
ReplayLog kept the transaction it used to scan the main WAL open while it
replayed the checkpoint WAL or the merged recovery WAL. The replayed commits
then saw a concurrent transaction, so every replayed delete was also cleaned up
from deleted_rows_in_use, which can fail when an ALTER in the replayed WAL binds
the index in between. Also buffer a revert of a removal on an unbound index as
an insert, to undo the delete that the removal buffered.

--- 2d78f07a3 WAL replay appends an INSERT chunk whose types do not match the table
Replaying a WAL whose `INSERT` entry carries a chunk that does not have the column types of the
table is not rejected. In the attached files the table is `t0(a INTEGER, b VARCHAR)` and the type of
the first column of the chunk in the WAL was changed to `DATE`.

Fork PR: h4nsmuller/duckdb#42

--- d73b9a8cc ATTACH of a database file with an inconsistent catalog entry fails wi...
`ATTACH` of a database file whose checkpoint holds an inconsistent catalog entry ends in an internal
error instead of reporting the file as corrupt. Five cases, each with a small database file under
`data/storage/corrupt/`.

Fork PR: h4nsmuller/duckdb#38

--- e07fe7299 Make ALTER of a table conflict with statements of other connections that use its local storage

--- aca3801e2 Publish extension indexes between commits; leave their concurrent changes to a follow-up

--- 79ab6ea9 A commit that fails on PostgreSQL succeeds if the catalog holds it and removes its files if it does not

--- 57905e07 A failed commit succeeds only with its snapshot and a file in the catalog, and removes its files only if none is there

--- 641596ac A REST server does not send a commit again that the catalog holds

--- 88ffed78 A DELETE that fails removes the delete files that it wrote, and an orphan cleanup keeps those of a running one

--- a185cf90 A failed flush removes the delete files it wrote and an orphan cleanup keeps those of a running flush

--- aeb63c0f Keep a scheduled file in the cleanup of old files while a file row or an open transaction names its path
A path can be registered more than once: by a branch and by main, or in two tables. The end of one registration
scheduled the file, and the cleanup deleted it under the others. The cleanup now leaves out the paths that a data or
delete file row of any branch, a later schedule or an open transaction names. Each directory is resolved once.

--- f82c8cac Expiries that follow each other do not starve the other commits

--- 4cdc4cb5 Readers share a stats load only within one snapshot, a reader after a commit does not take the stats loaded before it

--- 40097863 ducklake_table_net_changes_since answers the net change of every row of a table on the side of the attached branch and refuses a row id whose insertions and deletions do not follow one another

--- 9efef835 A transaction begun by a filter query is refused behind a rebase or a reset and reads its rows behind a flush

--- 0484b9ee Let a cleanup of old files in the transaction that migrated the DuckLake read the view of that transaction, and fail when another transaction committed beside a migration that keeps the snapshot table

```

# SSoT inbound triage: DuckDB + DuckLake

## 1. Hotspot Ranking & True-vs-False-Positive Split

**Evidence basis**
- Heads: `duckdb` at `0a7e8df597`, `ducklake` at `fb3034be`. Both working trees were clean after inspection.
- I did the hotspot and reader roles myself, with no sub-agents. There is no design directory, so `ssot check` was not run.
- **Both clones are shallow** (412 boundary commits in `duckdb`, 102 in `ducklake`). Raw `ssot hotspots` counts are badly inflated: almost every transaction file shows 400+ commits and near-identical co-change. **Do not rank from the raw output.**
- The counts below are **fix-like / total** commits under `src`, excluding boundary and merge commits. They cover history from June 2026. "Fix-like" is a keyword match on commit subjects, so treat it as a heuristic.

**True architectural churn hotspots**

| Rank | Area | Fix-like / total | Signal |
|---|---|---|---|
| 1 | DuckLake commit and transaction coordination | state 74/214, transaction 64/235 | Conflicts, uncertain commits, file ownership |
| 2 | DuckLake catalog metadata authority | 54/365, PostgreSQL adapter 23/82, catalog view 23/106 | Snapshot consistency, backend differences |
| 3 | DuckDB log replay and recovery | 27/62 | Crash and reopen fidelity |
| 4 | DuckDB transaction-local changes and their publication | 23/61 | Commit visibility, shared transactions |
| 5 | DuckDB checkpoint and storage lifecycle | 16/59 | Durable state replacement |
| 6 | DuckDB table and index consistency | table 16/85, index 14/48 and 14/65 | Indexes agreeing with data across commit and replay |

**Coupling seen in fix-like commits**
- DuckLake transaction with commit state: 17 shared commits.
- DuckLake commit state with metadata authority: 13.
- DuckDB local changes with the transaction manager: 5.
- DuckDB index state with log replay: 4.

**Trace examples** (commit messages read, failures not reproduced)

| Area | Commits | Failure |
|---|---|---|
| Checkpoint | `7a0dd78dc` (issue #27837) | A process kill or power loss could leave the database permanently unopenable |
| Replay | `07d6f4cd6` | Replay of a second log could fail because of state left from the first |
| Schema change | `a33b53acf` | Concurrently committed rows missed a new column's default |
| Lake commit | `79ab6ea9`, `57905e07`, `641596ac` | A commit reported as failed could already be in the catalog |
| Lake files | `aeb63c0f` | Cleanup could delete a file still referenced elsewhere |

The `ducklake` messages in this window carry no "fixes #N" references. I did not check issue or PR discussions online.

**Feature-churn false positives**

| Area | Fix-like / total |
|---|---|
| Grammar, parser and transformer | up to 23/121 |
| Join operators, optimizer, filters | 18/91, 11/86 |
| Public C API headers | 18/190 |
| Generated enum utilities | 18/177 |
| Settings and configuration | 16/84, 14/108 |
| CSV scanning, casts, types, multi-file mapping | 12 to 14 fix-like |
| File export operator | 16/66 |

## 2. C4 Baseline & SuD Scoping

**System under design:** DuckDB, an in-process analytical database. DuckLake is an optional pluggable part hosted inside it. It adds its own stores and can also serve its catalog remotely.

**Actors and external systems**
- Embedding application or CLI user.
- Operator who runs lake maintenance (expiry, cleanup, compaction, branch operations).
- Remote catalog client.
- External catalog database (PostgreSQL or SQLite).
- Object or file storage service.
- Extension distribution service and secret sources.

**Containers and stores**

| Element | Kind | Responsibility |
|---|---|---|
| Database engine process | container | Runs queries, local transactions, the catalog and recovery. Hosts DuckLake when loaded |
| Database file and write-ahead log | store | Authority for local data and schema |
| Temporary spill area | store | Disposable working data, not an authority |
| Lake catalog | store | Authority for lake snapshots, branches, file membership and small inlined data |
| Lake data storage | store | Data and deletion files. Their meaning comes from the catalog |
| Lake catalog server (optional deployment) | container | Exposes a lake catalog to remote clients and accepts their commits |
| Remote DuckDB catalog server (optional) | container | Holds the lake catalog for remote writers |

**Component expansion:** the engine must be expanded enough to separate transaction and recovery, the local catalog, the query pipeline (periphery) and the DuckLake part. Leaving it as one box would hide every core locus.

**Trust boundaries**
- Application to engine: same process, so there is no isolation between them.
- Engine to local disk: survives process death, and file contents may be damaged.
- Engine to external catalog database and object storage: independent failures and unknown outcomes.
- Remote client to catalog server: network and authentication boundary.
- Loaded extensions: third-party code inside the process.

## 3. Core Architectural Loci & Candidate Falsifiable Hazards

**Source-of-truth stores:** local database with its log, lake catalog, lake data files.

**Value algebra candidates** (theory leads, for `ssot-judge` to decide)
- Which row and schema versions are visible to a given snapshot.
- Which concurrent change kinds are compatible.
- Live rows derived from data files, deletions, inlined rows and branch ancestry.
- Which features each storage and catalog format version may express.

**Fault and concurrency boundaries:** commit, checkpoint, replay, lake publication, maintenance against writers, remote commit.

Neither a C4 diagram nor the compiler can catch the hazards below, because each depends on interleaving, crash timing or agreement between stores.

| # | Falsifiable statement | Fault environment | Evidence |
|---|---|---|---|
| H1 | After reopening, the database holds every acknowledged commit and no unacknowledged partial one | Crash during commit or checkpoint | `7a0dd78dc` |
| H2 | Replayed data, schema and indexes equal the pre-crash committed state, and inconsistent input is refused | Restart, chained recovery, damaged file | `07d6f4cd6`, `2d78f07a3`, `d73b9a8cc` |
| H3 | A committed schema change applies to every row visible after it | Concurrent insert during the change | `a33b53acf` |
| H4 | Concurrent statements in a shared transaction yield a consistent result or a reported conflict | Re-entrant use from several connections | `e679e4411`, `cd9e46d61`, `e07fe7299` |
| H5 | A lake commit reported as failed is absent from the catalog, and a commit present in it is never sent again or stripped of its files | Lost response, connection failure | `79ab6ea9`, `57905e07`, `641596ac` |
| H6 | Of two incompatible lake changes from the same base, at most one publishes | Concurrent writers, repeated attempts | Locus, plus rank 1 churn |
| H7 | No file referenced by a retained snapshot, any branch or an open transaction is removed | Cleanup racing writers, shared file paths | `aeb63c0f`, `a185cf90` |
| H8 | A failed write leaves no visible effect, and its leftover files can be reclaimed safely | Error or interrupt partway | `88ffed78`, `a185cf90` |
| H9 | A read observes exactly one snapshot, including its statistics, or is refused | Concurrent commit, branch reset or rebase | `4cdc4cb5`, `9efef835` |
| H10 | Repeated expiry does not prevent ordinary commits from ever completing | Continuous maintenance load | `f82c8cac` |

**Suggested `ssot-iterate` order:** H5, H7 and H8 together, then H1 and H2, then H6 and H9, then H3 and H4, then H10.

## 4. Peripheral Noise Elimination List

Keep these in implementation code and do not formalize them:
- Parser, grammar, syntax recovery and binder.
- Planner, optimizer, cardinality estimation and statistics heuristics.
- Physical operators, joins, aggregation, sorting, pipeline scheduling and parallel execution.
- Compression codecs, vector representations and encodings.
- Buffer eviction, spill strategy, external file caching and memory accounting.
- Index data structure internals. Only index and data agreement is in scope (H2).
- Scalar, aggregate and table functions, casts, types and collations.
- CSV, JSON and Parquet readers, writers and export.
- C API, language bindings, CLI and UI.
- Settings, logging, profiling, progress and error message formatting.
- Extension packaging and installation, secrets CRUD, HTTP transport utilities.
- Lake REST routing, serialization and result transfer formats, and server thread sizing.
- Lake metadata listing and informational functions.
- Tests, benchmarks, build scripts and CI.

## 5. Candidate Legacy Invariants & Human Decisions

None of these should be written as a contract until you decide.

| # | Observed constraint or compromise | Basis | Decision needed |
|---|---|---|---|
| D1 | One transaction can write to only one attached database | Engine refusal message | Intended guarantee boundary or current limitation? It rules out atomic writes across separate databases |
| D2 | A database file held for writing excludes conflicting access by other processes | Engine refusal message | Is single-process writing a permanent contract? |
| D3 | Newer features are refused for older storage versions | `c0673ddc2`, `58bacec80` | Which versions are promised for reading and writing? |
| D4 | Older lake catalogs get different behaviour, including distrust of some old statistics | `d25a63b5`, `57c486b6` | Which catalog versions stay supported? |
| D5 | Lake guarantees differ with what the catalog backend can do, and some remote commits are not repeated | `75f4fa81`, `ef39c935` | One common contract, or one variant per backend? |
| D6 | Resolving whether a failed commit landed is time-bounded | `ffb663e3` | Is "outcome unknown" a legitimate result, and who cleans up its files? |
| D7 | Schema changes can newly end in a conflict that the caller must rerun | `a33b53acf` | Accept as contract, or treat as a temporary measure? |
| D8 | Some lake operations are refused after a branch reset or inside a shared transaction | `1a3276ca`, `5c1caaae` | Permanent rules or implementation limits? |
| D9 | Token authentication on the lake catalog server is optional, and it listens locally by default | Lake REST documentation | Is unauthenticated remote serving inside the supported trust model? |
| D10 | Which lake topologies are in scope: embedded catalog, external database, catalog server, remote DuckDB | Repository structure and documentation | Choose before formalizing H5 to H10. My suggestion is the external database and catalog server paths first, since they have independent failures |