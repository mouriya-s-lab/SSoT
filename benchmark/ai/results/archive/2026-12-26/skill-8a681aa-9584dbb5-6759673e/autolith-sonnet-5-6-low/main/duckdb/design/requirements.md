# DuckDB requirements

- REQ-1 Includes WAL (Write-Ahead Log) for durability
  - all: theory, behavior
- REQ-2 ACID transaction management with MVCC
  - all: contract
- REQ-3 Coordinates concurrent access to data
  - all: contract
- REQ-4 stores table metadata in a SQL database rather than in metadata files, which removes the need for a separate catalog server while still providing ACID transactions, snapshots, and time travel.
  - "stores table metadata in a SQL database rather than in metadata files, which removes the need for a separate catalog server": structure
  - "while still providing ACID transactions, snapshots, and time travel": contract
- REQ-5 A commit that was published is never run again.
  - all: behavior
- REQ-6 A client keeps the files of a commit that fails with an IO error.
  - all: behavior
- REQ-7 DuckDB is an embedded engine: it runs in the host process, with the privileges of that process.
  - all: structure
