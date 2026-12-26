# Understanding Apache Iceberg's Consistency Model: Immutable Object Storage, Atomic Catalog Commits, and Cross-Boundary Ambiguity in Data Lakes

These notes synthesize Jack Vanlightly's 2024 technical analysis series *"Understanding Apache Iceberg's Consistency Model"* (Parts 1, 2, and 3; Part 3 published August 6, 2024, https://jack-vanlightly.com/analyses/2024/8/6/apache-icebergs-consistency-model-part-3, accompanied by his open-source formal-models repository `Vanlightly/table-formats-tlaplus`: https://github.com/Vanlightly/table-formats-tlaplus). Vanlightly regularly uses TLA+ and Fizzbee to formally analyze industrial storage systems such as Apache Kafka and data-lake table formats. Examining Apache Iceberg v2—a sprawling ecosystem spanning object storage, transactional catalogs, and heterogeneous compute engines—this series answers four concrete questions: how to prune away 95% of file-encoding and execution-engine internals to isolate the core consistency model of atomic catalog commits, immutable object storage, concurrent writers, and compaction; how Copy-on-Write, Merge-on-Read, and Compaction preserve serializability or snapshot isolation under concurrent conflict; how concurrent update/delete interleavings produce the notorious **Undelete** anomaly; and how reverse-modeling should capture cross-boundary ambiguous responsibilities when a protocol delegates conflict-validation selection and orphan-file garbage collection to external compute engines.

## 1. Pruning a Massive Data-Lake Ecosystem Down to Its 5% Consistency Core

### 1.1 Discarding 95% of Storage Formats and Compute Engine Internals

Production Apache Iceberg deployments span multiple complex layers: Parquet/ORC/Avro columnar encodings, partition evolution, column statistics and predicate pushdown pruning, distributed task scheduling across Spark/Flink/Trino, diverse REST/HMS/Glue catalog backends, and intricate retry and caching layers. Modeling class-by-class along codebase directories would cause both state space and cognitive overhead to explode immediately.

In Parts 1 and 3 (corresponding to `table-formats-tlaplus` and his Fizzbee formal models), Vanlightly performs an aggressive behavioral reduction, collapsing the entire data-lake transaction stack into **three core actors** and **an immutable metadata-tree abstraction**:

1. **Immutable Object Store**: Models only the writing and visibility of data files, position/equality delete files, and immutable metadata snapshots—stripping out Parquet column encodings, compression codecs, page statistics, and multipart network uploads.
2. **Atomic Transactional Catalog**: Collapses complex backend databases and metadata services into a **single atomic pointer-swap primitive (Compare-And-Swap / optimistic atomic commit)**—every commit either advances the current snapshot pointer cleanly or fails because another writer advanced it first, triggering conflict validation and retry.
3. **Concurrent Writers**: Uses a minimal primary-key-table model of concurrent multi-writer reads and writes, discarding SQL parsing and distributed operator scheduling to retain only the lifecycle: *read starting snapshot → write new data/delete files to object storage → validate conflicts and issue an atomic catalog commit*.

### 1.2 Converging onto Four Core Table Operations

After this pruning, the wide array of SQL DML and maintenance commands converges onto Iceberg's four canonical table operations:

- **`MergeAppend`**: Appends new data files to the table.
- **`OverwriteFiles` (Copy-on-Write)**: Logically marks old data files containing modified or deleted rows as `DELETED` while writing rewritten replacement data files.
- **`RowDelta` (Merge-on-Read)**: Avoids rewriting existing data files immediately; instead appends new data files alongside position or equality delete files marking superseded rows invalid.
- **`RewriteFiles` (Compaction)**: Executes a `REPLACE` commit that compacts many small data files and delete files into fewer large files while marking the old source files `DELETED`.

These four operations all write immutable files to object storage and contend on the single snapshot head pointer in the catalog, forming the true choke point of data-lake concurrency consistency.

## 2. Conflict Detection and the Undelete Anomaly

### 2.1 Iceberg's Optimistic Concurrency Control and Validation Checklist

Because writers do not hold a global table lock while writing files to object storage, a committing transaction must inspect every snapshot committed after its scan's starting snapshot (post-scan snapshots) to verify that concurrent commits have not invalidated its preconditions. Parts 2 and 3 catalog Iceberg's primary validation checks:

- **Referenced data files still exist (`validateDeletedFiles`)**: Checks whether data files referenced by the current operation were logically removed by concurrent `REPLACE` (e.g., Compaction) or `OVERWRITE` commits; when the compute engine explicitly invokes `validateDeletedFiles()`, checking extends to manifests produced by `DELETE` commits as well.
- **No conflicting new data files (`validateNoConflictingDataFiles`)**: Evaluates a conflict filter expression to check whether concurrent transactions appended new data files overlapping the current operation's read scope.
- **No conflicting new delete files (`validateNoConflictingDeleteFiles`)**: Checks whether concurrent transactions appended delete files conflicting with the rows being read or modified.

Under stricter **Serializable Isolation**, compute engines must enable tighter combinations of validations (blocking both conflicting data files and conflicting delete files) to prevent write skew and phantom reads across filter predicates; under **Snapshot Isolation**, engines may relax selected checks in exchange for higher concurrent write throughput.

### 2.2 How the Undelete Anomaly Occurs

Vanlightly's formal models specifically probe multi-writer safety across interleaved Merge-on-Read (`RowDelta`) and background Compaction (`RewriteFiles`). The canonical counterexample is the **Undelete anomaly** (and related lost row-level conflicts):

Consider two concurrent writers operating on the same row from the same starting snapshot:
1. **Writer 1** performs an `UPDATE` via Merge-on-Read (`RowDelta`): it reads the old row, prepares a delete file targeting the old row, and writes a new data file containing the updated row value.
2. **Writer 2** concurrently executes a `DELETE` on the exact same row and wins the atomic catalog commit first, removing the row.
3. When **Writer 1** retries its commit, if it fails to enable complete conflict validation (e.g., omitting checks for concurrently added delete files or modified data files), the atomic catalog pointer swap succeeds—and Writer 1's newly appended data file brings the row Writer 2 had just deleted **back from the dead** in the latest snapshot.

Similarly, when background **Compaction (`RewriteFiles`)** interleaves with concurrent `RowDelta` or `OverwriteFiles` commits, if old data files have already been compacted and marked `DELETED` while a concurrent writer fails to validate file existence and conflict predicates rigorously, dangling delete files, broken references, or silent data corruption ensue.

## 3. Data Lakes' Signature Cross-Boundary Ambiguous Responsibility

Comparing Apache Iceberg with peer table formats (such as Delta Lake and Apache Hudi), Vanlightly highlights a defining architectural finding—**ambiguous responsibility split across component boundaries**:

Whereas traditional databases and some competing table formats enforce isolation-level conflict checks centrally inside the storage engine, Apache Iceberg's core library makes a fundamentally different boundary choice: **the Iceberg catalog protocol and core API supply only a menu of optional validation methods, delegating the responsibility of deciding *which* `validate*` methods to invoke for *which* SQL statement under *which* isolation level to external compute engines (such as Apache Spark or Trino).**

In formal modeling, this cross-boundary delegation exposes two ambiguities that cannot be resolved by reading Iceberg's core code alone:

1. **Ownership ambiguity over validation switches**: Inspecting only the Iceberg protocol layer cannot answer whether a `RowDelta` commit guarantees serializability, snapshot isolation, or even prevents Undelete—because the actual enforced contract depends on whether the calling compute engine wired `validateNoConflictingDataFiles`, `validateNoConflictingDeleteFiles`, and `validateDeletedFiles` correctly. A single omitted validation call in one engine's merge/delete path breaks end-to-end consistency.
2. **Boundary ambiguity around asynchronous garbage collection (orphan-file cleanup and snapshot expiration)**: Object-store immutability leaves failed-commit files and compacted source files behind as orphan files. Deciding when a maintenance job (GC / Expire Snapshots) may physically delete old files collides with the window during which slow active writers or readers still reference older snapshots. Because this safety boundary spans the catalog protocol, object-store retention policies, and external scheduled maintenance jobs without a single unified lock, it forms a high-risk gray zone.

## 4. Closed-World Model Verification and Takeaways for Reverse-Modeling Legacy Systems

In Part 3, Vanlightly closes writers, the immutable object store, the atomic catalog, and background compaction inside a single executable formal model (using Fizzbee for exhaustive model checking in the 2024 series alongside the TLA+ specs in `table-formats-tlaplus`). Without spinning up a Spark cluster or S3 bucket, the standalone model exhaustively explores interleavings of concurrent commits, conflict retries, compaction replacements, and snapshot reads, verifying directly which combinations of validation flags uphold safety invariants.

This series yields three direct methodological takeaways for reverse-specifying legacy storage and data-lake systems:

1. **Collapse underlying infrastructure to minimal primitives**: The essential concurrency hazards of a million-line data-lake stack reduce faithfully to "immutable file set + single-pointer atomic CAS catalog + four table operations." Columnar encodings, min/max statistics pruning, and query-plan optimizations belong to the 95% peripheral implementation to prune away.
2. **Model caller-delegated protocol options explicitly as contract branches or precisification families**: For library-provides-mechanism / engine-chooses-policy systems like Iceberg, reverse modeling must neither assume every caller enables maximal validation nor silently hardcode one engine's defaults as a protocol invariant. Distinct validation combinations (e.g., `Serializable` vs. `SnapshotIsolation`, with or without concurrent compaction) must be modeled explicitly as contract boundaries or escalated for human ownership resolution.
3. **Pull background maintenance actions into the concurrency loop**: "Off-critical-path" background operations like Compaction (`RewriteFiles`) and snapshot expiration are frequently the very triggers that violate concurrency invariants. Any reverse-modeled slice must include asynchronous background actors sharing the same catalog and object-store boundary to expose cross-boundary races.
