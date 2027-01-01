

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
=== duckdb
["coChanges","commits","files","issues","kind","modules","repo","scope","totalCommits","totalFixCommits"]
{"kind":"ok","repo":"/private/tmp/ssot-bench-agents/sonnet56-low-clean-20261226/reader-workspaces/sonnet56-low-clean-20261226__reader__duckdb__autolith-sonnet-5-6-low/repos/duckdb","scope":".","totalCommits":9748,"totalFixCommits":3286,"files":[{"file":"src/common/enum_util.cpp","commits":594,"fixCommits":222,"added":0,"deleted":0,"churn":0,"score":1260,"issueRefs":[1,2,3,4,5,6,49,117,161,277,365,484,552,6380,6517,6885,7516,9019,9093,9157,9231,9235,9555,9661,9664,9840,10160,10187,10313,10345,10417,10433,10518,10716,10719,10721,10724,10728,10729,10769,10803,10810,11537,11824,12047,12097,12098,12106,12194,16531,17223,20580,20838,21382,21395,22211,22340,22576,22797,22822,22914,22941,23003,23056,23148,23206,23230,23259,23307,23356,23360,23414,23449,23459,23462,23497,23528,23533,23555,23556,23557,23570,23578,23579,23627,23631,23653,23658,23677,23688,23731,23732,23733,23734,23750,23798,23809,23840,23849,23882,23895,23964,23967,23979,23986,24007,24009,24013,24015,24031,24033,24054,24058,24065,24083,24084,24101,24109,24126,24184,24188,24190,24196,24217,24230,24231,24235,24245,24281,24303,24311,24312,24332,24336,24345,24347,24353,24359,24361,24362,24363,24375,24397,24409,24414,24427,24430,24435,24450,24455,24460,24483,24499,24500,24509,24512,24521,24527,24543,24558,24565,24571,24582,24602,24647,24654,24655,24702,24715,24720,24730,24733,24736,24738,24758,24762,24763,247787,88,89,90,91,93,94,96,97,99,100,101,102,104,106,107,109,111,112,116,119,122,123,131,139,140,141,142,143,144,145,147,151,152,153,154,156,157,159,160,161,162,163,164,165,166,167,168,169,170,172,173,174,175,176,178,180,184,188,194,196,202,203,214,237,238,241,249,257,258,266,268,271,286,287,331,360,387,424,510,544,551,1035,1102,1186,1201,1206,1216,1217,1224,1231,1235,1243,1250,1264,1288,1303,1312,1321,1325,1328,1332,1337,1338,1339,1470,1478,1486,1487,1496,1502,1504,1506,1519,1530,1536,1537,1538,1539,1541,1542,1544,1548,1559,1562,1564,1570,1574,1575,1576,1577,1579,1581,1583,1586,1589,1595,1596,1613,1614,1628,1631,1632,1638,1642,1649,1659,1667,1669,1670,1673,1675,1679,1680,1683,1689,1693,1696,1698,1702,1704,1707,1711,1712,1717,1718,1730,1731,1732,1733,1734,1735,1737,1738,1739,1741,1742,1755,1756,1757,1762,1763,1764,1765,1767,1769,1773,1783,1787,1790,1797,1799,1801,1806,1809,1813,1819,1836,1838,1839,1850,1851,1852,1856,1865,1868,1869,1872,1875,1879,1891,1913,1914,1915,1925,1926,1927,1930,1968,1969,1970,1971,1975,1979,1981,1983,1990,1992,1993,1998,2006,2007,2008,2009,2011,2012,2014,2015,2016,2018,2021,2027,2039,2055,2056,2058,2059,2062,2065,2067,2069,2097,2098,2099,2101,2102,2112,2116,2117,2118,2125,2129],"recentCommits":["99afe39","0bb66a7","d363fe4","0491716","196ce62","c8af6d3","b0eb690","1ad305d"]},{"file":"src/storage/ducklake_transaction.cpp","commits":337,"fixCommits":58,"added":0,"deleted":0,"churn":0,"score":511,"issueRefs":[39,41,51,54,59,62,67,71,72,74,77,86,87,91,93,94,96,99,106,107,109,111,112,114,122,125,126,127,129,132,133,134,136,138,144,145,147,151,152,153,154,156,157,159,160,161,162,163,164,165,166,167,169,172,173,174,175,178,180,183,184,185,188,194,196,202,203,213,214,218,237,238,241,249,257,258,266,286,287,331,360,387,406,411,422,424,435,443,453,500,510,520,544,551,604,607,610,613,620,622,1035,1102,1186,1201,1206,1216,1217,1223,1224,1231,1235,1247,1250,1255,1256,1258,1271,1288,1321,1332,1337,1338,1339,1486,1487,1496,1533,1537,1541,1542,1559,1563,1564,1570,1574,1577,1580,1581,1582,1584,1586,1601,1610,1614,1628,1640,1657,1662,1666,1668,1669,1672,1675,1680,1683,1688,1690,1698,1704,1708,1709,1714,1717,1718,1730,1731,1732,1733,1734,1735,1737,1738,1739,1741,1742,1755,1756,1757,1764,1765,1767,1769,1773,1787,1790,1797,1806,1807,1809,1821,1826,1838,1843,1850,1851,1852,1856,1861,1862,1868,1869,1872,1875,1879,1891,1899,1906,1914,1915,1916,1920,1930,1968,1969,1970,1975,1981,1983,1992,1998,1999,2003,2006,2007,2008,2009,2010,2011,2012,2014,2015,2018,2027,2037,2039,2050,2052,2058,2059,2060,2061,2062,2065,2066,2067,2068,2097,2098,2102,2115,2116,2118,2125,2127,2132,2139],"recentCommits":["99afe39","0bb66a7","0491716","196ce62","c8af6d3","32d7f8f","b0eb690","1c3ccde"]},{"file":"src/storage/ducklake_transaction_state.cpp","commits":314,"fixCommits":64,"added":0,"deleted":0,"churn":0,"score":506,"issueRefs":[39,41,51,54,57,62,65,67,71,72,73,74,75,76,77,85,86,87,88,89,90,91,93,94,96,97,99,100,101,102,106,107,109,111,112,114,118,122,125,126,127,129,132,133,134,136,138,144,145,156,160,161,162,163,164,165,166,167,169,178,180,184,194,202,203,210,224,237,238,241,249,257,258,266,286,287,331,360,387,424,443,510,540,542,548,549,554,557,558,559,560,613,620,622,1102,1186,1216,1223,1224,1231,1235,1247,1250,1255,1259,1265,1271,1288,1332,1339,1346,1486,1487,1496,1502,1535,1537,1539,1542,1545,1559,1563,1564,1570,1574,1575,1576,1577,1579,1581,1584,1586,1591,1597,1601,1628,1649,1657,1668,1675,1683,1689,1690,1698,1704,1716,1717,1730,1733,1734,1735,1737,1753,1756,1757,1764,1765,1767,1769,1773,1797,1801,1806,1809,1819,1821,1826,1827,1838,1851,1852,1868,1872,1879,1904,1906,1915,1916,1927,1930,1968,1969,1970,1975,1979,1981,1983,1992,1998,2006,2007,2011,2012,2013,2014,2018,2024,2039,2050,2052,2058,2059,2060,2062,2065,2067,2068,2097,2099,2118,2125,2129,2139],"recentCommits":["99afe39","0bb66a7","0491716","196ce62","c8af6d3","b0eb690","1c3ccde","1ad305d"]},{"file":"src/include/storage/ducklake_metadata_manager.hpp","commits":328,"fixCommits":48,"added":0,"deleted":0,"churn":0,"score":472,"issueRefs":[39,41,51,54,57,62,65,67,71,72,73,74,75,76,77,85,86,87,88,89,90,91,93,94,96,97,99,100,101,102,106,107,109,111,112,114,119,122,125,126,127,136,138,144,145,147,151,152,153,154,156,157,159,160,161,162,163,164,165,166,167,169,170,172,173,174,175,184,194,202,203,214,237,238,241,268,271,286,424,443,510,613,620,622,1035,1102,1186,1201,1206,1216,1224,1231,1235,1250,1288,1332,1338,1339,1470,1486,1487,1496,1502,1504jq: error: writing output failed: Broken pipe

```

The per-subsystem hotspot runs are still going. I'll write the triage report when they finish.

```text
· continuing with job results
```

# DuckDB + DuckLake: inbound SSoT triage

## 1. Hotspot Ranking & True-vs-False-Positive Split

**Reading the numbers**
- `ssot hotspots` ran on both repositories and their core subdirectories. Nothing was written to either.
- DuckDB: 9,748 commits analyzed, 3,286 classed as fixes. DuckLake `src`: 1,362 and 176.
- DuckDB counts are weak for ranking. Almost every file in the transaction area, including its build file, shows more than 400 commits. Bulk merges and backports also bundle unrelated fixes. I ranked by commit subjects and architectural role as well as counts.
- Counts are shown as commits/fix commits. I did not check linked issues against GitHub. References come from commit subjects.

**Genuine churn hotspots**

| Rank | Area | Signal | Recurring theme |
|---|---|---|---|
| 1 | DuckLake commit and transaction coordination | 337/58 and 314/64 | Conflict detection, retry, unknown commit outcome, branches |
| 2 | DuckLake metadata authority, including catalog backends | 468/57, Postgres adapter 184/37 | Backend visibility differences, expiry against commit |
| 3 | DuckDB checkpoint, log replay and block reuse | replay 474/179, checkpoint 454/152 | Torn writes, replay divergence, corruption detection |
| 4 | DuckDB transaction and catalog kernel | coordinator 453/148, catalog entries 432/136 | Concurrent schema and data changes, dependencies, shared transactions |
| 5 | DuckDB table and index consistency | data table 497/174, index pair 27 shared / 10 fix | Indexes diverging from data across checkpoint and replay |
| 6 | DuckLake maintenance (compaction, flush, cleanup, expiry) | 84 shared / 12 fix between compaction and flush | Removal or rewrite of files that are still needed |

**Feature-churn false positives**
- Generated enum, grammar and transformer code, and the generated C/C++ extension API headers.
- CI workflows, build files and serialized verification snapshots.
- Settings and configuration registries, and the extension entry lists.
- Optimizer, join execution, Parquet reader and type utilities. These rank high from feature and performance work, though correctness fixes do occur in them.

## 2. C4 Baseline & SuD scoping

**System under design:** the embedded analytical database, with DuckLake as an optional attached lakehouse inside the same boundary. The host application is an actor. DuckLake is a second locus set within the system and should not replace the engine as its centre.

**Containers and coarse components**
- **Host process**
  - Client surface and query pipeline, kept as one opaque element.
  - Transaction and catalog kernel.
  - Storage and recovery kernel.
  - Extension host.
  - DuckLake extension: lakehouse transaction coordinator, metadata gateway and maintenance.
- **Local durable state:** the database file and its write-ahead log. Temporary spill space is disposable.
- **Lakehouse metadata catalog:** an embedded or external database. This is the authority for which lake snapshots and files exist.
- **Data and object storage:** immutable data and delete files.
- **Optional DuckLake REST server:** a separate serving role, with remote DuckLake clients.

**External actors and systems**
- Embedding applications, CLI and language bindings.
- Concurrent writers in other processes against a shared lake catalog.
- External catalog database servers and object storage providers.
- Extension distribution source.

**Trust boundaries**
- Host application and engine share a process and memory.
- Loaded extensions run with engine authority.
- Database files read from disk may be corrupt or hostile.
- Catalog database and object storage can fail or answer independently of each other.
- REST clients cross a network and authentication boundary.

## 3. Core Architectural Loci & Candidate falsifiable hazards

**Loci**

| Class | Loci |
|---|---|
| Source-of-truth store | Database file with its log; multi-version catalog; lake metadata catalog |
| Stateless value algebra | Row and version visibility; commit conflict decision (transaction changes against concurrently committed changes); lake snapshot lineage and branch resolution; net effect of deletes over data files |
| Fault/concurrency boundary | Commit to durability; checkpoint to restart; log replay; lake publication spanning object storage and catalog; maintenance running beside writers |

**Candidate hazards.** Each is a statement that a counterexample would falsify. C4 structure and compilation cannot catch any of them, because they depend on interleaving or interrupted ordering.

*DuckDB*

| ID | Statement that must hold | Evidence |
|---|---|---|
| D1 | A crash at any point during a checkpoint leaves a file that opens to a complete committed state. No storage still referenced by the last durable version is overwritten. | `7a0dd78dc` (#27837), `5a98c0680`, `08ee17d1e` |
| D2 | Recovery yields exactly the acknowledged commits, once each, in read-only mode too. | `33f3a4cd6`, `2d78f07a3`, `07d6f4cd6`, `a15a8d331`, `72f52049a` |
| D3 | A schema change concurrent with insert, update or delete ends in a conflict or a result consistent with one serial order. No row is lost or left without a required value. | `a33b53acf`, `7b67e5a16`, `a6261aa84`, `e07fe7299` |
| D4 | Concurrent statements sharing one transaction give correct results or report a conflict, never an internal failure. | `cc54602d6`, `e679e4411`, `fb9e79fb8` |
| D5 | After an unrecoverable commit failure in one attached database, no further commit or checkpoint lands on it, and other databases are unaffected. | `c6c3713d7`, `b8db5e76c` |
| D6 | No commit order of a drop and a dependency creation leaves a dangling catalog reference. | `79a078f87`, `c2b9abe92` |

*DuckLake*

| ID | Statement that must hold | Evidence |
|---|---|---|
| L1 | If a commit's outcome is unknown, its files are kept and it is not blindly resent. A success report means the snapshot exists. | `57905e07`, `fef411ad`, `4ea24ab1`, `4beb7486` |
| L2 | Orphan cleanup never deletes a file that is referenced, just committed, or being written by an open transaction known to the cleanup. | `9bfa7fd2`, `b28f0c67`, `88ffed78`, `a185cf90` |
| L3 | Of two concurrent changes that are incompatible, at most one publishes, including across branch merge, reset and drop. | `e732f520`, `cddc29dd` |
| L4 | Expiry and rewrite decisions respect lineage. One branch cannot retain, skip or remove another branch's history by mistake. | `0cd5e7b6`, `385f5784` |
| L5 | Identifiers and statistics seen by a transaction belong to one snapshot. A stale allocation ends in a conflict. | `e97db97d`, `4cdc4cb5` |
| L6 | Repeated snapshot expiry cannot starve writers indefinitely. | `f82c8cac`, `21bfaee7` |

**Suggested formalization order:** L1 with L2, then D1 with D2, then L3 with L4, then D3. The loci for D4, D5 and L6 are worth adding once those are stable.

L2's limit to transactions the cleanup can see is deliberate. Writers in other processes are a human decision (section 5).

## 4. Peripheral Noise Elimination List

Keep these in implementation code:
- Parser, grammar, binder, planner and optimizer.
- Execution operators, joins, aggregation, vectorized kernels and task scheduling.
- Compression codecs, bit packing, zone maps and statistics used only for pruning.
- Buffer caching, eviction, memory accounting, read-ahead and temporary spill.
- Function library, type casting and collation.
- File readers and writers (Parquet, CSV, JSON, ICU) and the TPC extensions.
- CLI, language bindings, C/C++ API surfaces and generated code.
- Settings, secrets registration, logging, profiling and progress reporting.
- Build system, CI, tests and benchmarks.
- DuckLake REST encoding, routing, paging and Arrow transport.
- DuckLake read-only listing and metadata functions. The change feed is a possible exception (see section 5).
- Generic create, alter and drop plumbing outside the dependency and conflict rules.

## 5. candidate legacy invariants & Human Decisions

| # | Constraint or compromise | Decision needed |
|---|---|---|
| 1 | One transaction may write to only one attached database. | Is this a permanent guarantee? It bounds atomicity between local tables and an attached lake. |
| 2 | Catalog backends differ: some cannot lock snapshots, some allow one connection, some show concurrent commits inside a transaction (`75f4fa81`, `d292e17f`, `9739b9dd`). | Specify one common isolation contract, or one per backend? |
| 3 | A commit with unknown outcome keeps its files and surfaces the uncertainty. | Is "unknown" a permitted terminal result that the user reconciles? Who reclaims the files? |
| 4 | Orphan cleanup can only account for writers it can observe. | What safety assumption covers writers in other processes? Is an age threshold part of the contract? |
| 5 | Older on-disk formats restrict new features (`735a6f535`, `a4e22c11e`, `479a7363a`, `de8202b1b`). | Which versions must be readable and writable, and is downgrade supported? |
| 6 | Older lake catalog versions behave differently, and migration adds restrictions inside the migrating transaction (`57c486b6`, `59539025`). | Which lake versions are in the model? |
| 7 | Branch reads and change-feed calls are refused after concurrent reset or drop on some backends (`1a3276ca`, `b86e2037`). | Is refusal the intended contract, or a stopgap for a pinned view? |
| 8 | Some conflicts are recognized from the backend's message text (`c594e2c5`, `d814801e`). | Is backend message wording an accepted dependency? |
| 9 | One process at a time has write access to a database file. This comes from my background knowledge and was not checked in this pass. | Confirm before modeling it as an actor constraint. |