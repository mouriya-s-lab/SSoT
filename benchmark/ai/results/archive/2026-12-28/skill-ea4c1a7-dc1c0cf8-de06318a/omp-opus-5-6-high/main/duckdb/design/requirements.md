# DuckDB Requirements

## Embedding and durable state

- REQ-1 DuckDB runs in-process inside your application, so there is no separate server to manage and no external dependencies.
  - all: structure
- REQ-2 a log that is used to provide durability. Prior to committing a transaction it writes the changes the transaction made to the database to the log, which can then be replayed upon startup in case the server crashes or is shut down.
  - all: contract, behavior
- REQ-3 make the commit durable before acknowledging it
  - all: contract, behavior
- REQ-4 snapshots must not observe commits that are not yet durable
  - all: contract, behavior
- REQ-5 the transaction sees its own writes, and every durable commit before its start time
  - "the transaction sees its own writes": code
  - "every durable commit before its start time": contract
- REQ-6 A failed shared fsync acknowledges no commit and fails stop
  - all: contract, behavior
- REQ-7 the acknowledged prefix is intact; the failed group's commits are in doubt and may be replayed
  - all: contract, behavior
- REQ-8 a failure to replay one of them is not a truncated WAL. Ignoring it would silently drop its transaction and every transaction behind it.
  - all: contract
- REQ-9 Note that failing to call `duckdb_close` (in case of e.g. a program crash) will not cause data corruption.
  - all: contract, behavior
- REQ-10 if the checkpoint was completed we don't need to replay the WAL - otherwise we need to replay the WAL
  - all: contract, behavior
- REQ-11 to replay any concurrent commits that have succeeded and ensure these are not lost
  - all: contract, behavior
- REQ-12 This WAL was created for this database file, but the WAL checkpoint iteration does not match the database file.
  - all: contract
- REQ-13 Blocks a checkpoint frees are reused only once the transactions that started before it have ended
  - all: contract, behavior

## Transactions, tables, and indexes

- REQ-14 a single transaction can only write to a single attached database.
  - all: unformalized
- REQ-15 Concurrent writes of a row conflict, whether they delete or update it, whichever columns they change
  - all: contract
- REQ-16 DuckDB keeps the index in line with its table
  - all: contract
- REQ-17 it must not leave out a row that satisfies all scan keys.
  - all: contract
- REQ-18 All keys of the failed commit must have been removed from both indexes.
  - all: contract
- REQ-19 a building index never fails a commit: an error fails the build instead
  - all: contract

- REQ-40 A duplicate key that is only detected at COMMIT fails the transaction without invalidating the database
  - all: contract
- REQ-41 Data contains duplicates on indexed column(s)
  - all: contract

## Attached databases and schema

- REQ-20 Invalidate this database after an unrecoverable error: it rejects all use until it is detached. Escalates to the database instance if the invalidation cannot be scoped to this database. A database that is already invalidated keeps its original error.
  - all: contract
- REQ-21 A fatal commit invalidates the attached database it ran on, even if it was detached or replaced meanwhile
  - all: contract
- REQ-22 ensure we only ever open a single database file once
  - all: contract
- REQ-23 A detached or rolled back attachment releases its alias, while the file stays reserved until its last user
  - all: contract
- REQ-24 Cannot drop entry ... because there are entries that depend on it.
  - all: contract
- REQ-25 An altered table must keep its dependency on the owning schema
  - all: contract

## Optional lakehouse

- REQ-26 DuckLake stores metadata in a [catalog database](...), and stores data in Parquet files. The DuckLake extension allows DuckDB to directly read and write data from DuckLake.
  - all: structure
- REQ-27 Commits a set of changes atomically. ... If the transaction conflicts with a transaction that committed after its snapshot, the server retries the commit when that is safe; otherwise it fails ...
  - "Commits a set of changes atomically.": contract
  - "If the transaction conflicts with a transaction that committed after its snapshot, the server retries the commit when that is safe; otherwise it fails": theory, contract
- REQ-28 Two snapshots delete from the same underlying data file, including when one uses a delete file and the other uses inlined deletions. Concurrent deletes from different data files in the same table are permitted.
  - all: theory
- REQ-29 A `DELETE` that matches zero rows still records a delete attempt for conflict checking. For example, a transaction that deletes a missing key and then inserts that key conflicts with another transaction that concurrently inserts into the same table.
  - all: theory
- REQ-30 A snapshot tries to insert data into a table that was dropped, altered, or deleted from by another snapshot
  - "dropped, altered": code
  - "deleted from by another snapshot": theory
- REQ-31 A snapshot tries to compact a data file that another snapshot deleted from or compacted
  - all: theory
- REQ-32 A commit that was published is never run again.
  - all: behavior
- REQ-33 Its request then fails with an IO error that says that it is unknown whether the transaction was committed. A client keeps the files of a commit that fails with an IO error.
  - all: behavior
- REQ-34 cannot delete files in a transaction that expired snapshots, since a rollback of the expiry would keep the snapshots without their files. Commit the expiry first
  - all: contract, behavior
- REQ-35 the changes of expired snapshots are kept, so a transaction that started before them still conflicts
  - all: contract
- REQ-36 Exclude the latest snapshot, which can never be expired
  - all: contract
- REQ-37 Files written by open transactions on this attached catalog in the same DuckDB instance are excluded.
  - all: behavior
- REQ-38 How old unused files must be to be removed by the 'ducklake_delete_orphaned_files' and 'ducklake_cleanup_old_files' cleanup functions.
  - "How old unused files must be to be removed by the 'ducklake_delete_orphaned_files'": behavior
  - "'ducklake_cleanup_old_files' cleanup functions": unformalized
- REQ-39 The ownership of the Parquet file is transferred to DuckLake. As such, compaction operations ... can cause the files to be deleted by DuckLake.
  - all: contract
