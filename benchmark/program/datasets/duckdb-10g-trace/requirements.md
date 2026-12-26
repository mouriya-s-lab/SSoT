# Requirements

Excerpts are copied verbatim from the two repositories' public documents; `……` marks a removed part.

- REQ-1 DuckDB can attach to other database systems and query them in place ……
  - all: structure
- REQ-2 …… failing to call `duckdb_close` (in case of e.g. a program crash) will not cause data corruption.
  - all: contract, behavior
- REQ-3 …… while still providing ACID transactions, snapshots, and time travel.
  - all: contract
- REQ-4 Commits a set of changes atomically.
  - all: contract, behavior
- REQ-5 If the transaction conflicts with a transaction that committed after its snapshot, the server retries the commit when that is safe; otherwise it fails with a ……
  - all: theory, contract, behavior
- REQ-6 …… the server detects conflicts with every snapshot committed after it.
  - all: theory, contract, behavior
- REQ-7 A commit that was published is never run again. If the server fails after the publication, …… the request fails with an IO error that says that the transaction was committed.
  - all: contract, behavior
- REQ-8 A commit that fails before it is sent to the metadata catalog published nothing, and neither did one that the catalog rejected, as it does for a conflict.
  - all: contract, behavior
- REQ-9 …… it is unknown whether the transaction was committed. A client keeps the files of a commit that fails with an IO error.
  - all: behavior
- REQ-10 …… snapshots committed after a client's transaction started are not visible to it.
  - all: contract
- REQ-11 The request fails if there is no such snapshot, e.g. because it expired.
  - all: contract
