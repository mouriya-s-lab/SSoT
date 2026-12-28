# DuckDB and DuckLake requirements

- REQ-1 ACID transaction management with MVCC
  - all: theory, contract, behavior
- REQ-2 Includes WAL (Write-Ahead Log) for durability
  - all: contract, behavior
- REQ-3 DuckDB runs in-process inside your application, so there is no separate server to manage and no external dependencies.
  - all: structure
- REQ-4 DuckLake stores table metadata in a SQL database rather than in metadata files, which removes the need for a separate catalog server while still providing ACID transactions, snapshots, and time travel.
  - "stores table metadata in a SQL database rather than in metadata files": structure
  - "ACID transactions, snapshots, and time travel": theory, contract, behavior
- REQ-5 Commits a set of changes atomically.
  - all: contract, behavior
- REQ-6 If the transaction conflicts with a transaction that committed after its snapshot, the server retries the commit when that is safe; otherwise it fails
  - all: theory, contract, behavior
- REQ-7 A commit that was published is never run again.
  - all: contract, behavior
- REQ-8 A client keeps the files of a commit that fails with an IO error.
  - all: behavior
