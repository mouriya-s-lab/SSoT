# CockroachDB Parallel Commits: Redesigning a Distributed Atomic Commit Protocol and Formalizing It in TLA+

These notes synthesize Nathan VanBenschoten's Cockroach Labs engineering blog post *"Parallel Commits: An atomic commit protocol for globally distributed transactions"* (published November 7, 2019, https://www.cockroachlabs.com/blog/parallel-commits/). The post details Parallel Commits, the atomic commit protocol introduced in CockroachDB 19.2: how an existing geo-distributed transactional SQL engine built atop partitioned Raft consensus groups (ranges) overcame the classical two-phase commit (2PC) bottleneck—cutting the number of sequential consensus round-trips required to commit a distributed transaction from 2 down to 1—how Flexible Paxos unifies the design theoretically, and how the team formally verified the core commit states and coordinator-crash recovery loop in TLA+ (`ParallelCommits.tla`). It answers four concrete questions: why transaction atomicity is fundamentally "visibility management" rather than simultaneous writing; how CockroachDB introduced the `STAGING` implicit-commit state without violating four hard legacy constraints (interactive SQL, pessimistic conflict detection, replicated durability, high availability); how to separate core atomicity invariants from pure performance optimizations (intent resolution, heartbeats, PostgreSQL hint bits); and how `ParallelCommits.tla` strips away storage and replication internals, closing the full commit and crash-recovery lifecycle with `ImplicitlyCommitted`, `ExplicitlyCommitted`, `AckImpliesCommit`, and an unfair coordinator process.

## 1. Legacy System Context and the Latency Penalty of 2PC

CockroachDB is built to deliver strongly consistent ACID transactions across globally distributed clusters where inter-node network latencies are high. In CockroachDB 2.1, the team introduced **Transactional Pipelining** to pipeline write intents during interactive transaction execution, substantially reducing end-to-end latency. Pushing global transaction latency down further, however, ran straight into the underlying atomic commit protocol.

### Atomicity Is Instantaneous Visibility Switching, Not Simultaneous Writing

VanBenschoten illustrates the essence of atomicity using PostgreSQL as a reference point:

- Every row tuple in PostgreSQL carries the ID of the writing transaction; while the transaction is in flight, its provisional tuples remain invisible to other transactions.
- The definitive fate of all transactions lives in a centralized commit log (`clog`), which conflicting transactions consult to decide whether a provisional tuple is visible.
- At commit time, recording a single "committed" fact in `clog` makes all tuples of that transaction instantaneously and atomically visible to external observers.
- Afterward, PostgreSQL asynchronously sets **hint bits** on individual tuples to avoid repeated `clog` lookups—**the author explicitly notes that this step is purely a performance optimization, not required for atomicity.**

CockroachDB's pre-19.2 commit protocol followed the exact same logic, except that writes span multiple machines and transaction records themselves are distributed across the cluster for locality:

1. As each SQL mutation arrives, CockroachDB pipelines **write intents** tagged with the transaction ID to the corresponding ranges, synchronously creating a `PENDING` transaction record alongside the first intent.
2. When the client issues `COMMIT`, the coordinator waits for all write intents to finish durable Raft replication.
3. Only after all write intents replicate does the coordinator update the transaction record to `COMMITTED` via a second Raft consensus write, and then acknowledges the commit to the SQL client.
4. Post-acknowledgment, CockroachDB asynchronously resolves write intents and cleans up the transaction record (again, **like PostgreSQL hint bits, strictly a performance optimization rather than a requirement for atomicity**).

### The 2x Latency Cliff of Layering 2PC Over Partitioned Consensus Groups

This flow layers classical two-phase commit (2PC) atop disjoint Raft consensus groups (ranges): write intents form the prepare phase, and flipping the transaction record to `COMMITTED` forms the commit phase. To eliminate classical 2PC's blocking vulnerability on coordinator failure, CockroachDB replicates the transaction record via consensus just like write intents.

The cost is **two sequential rounds of consensus writes** for every cross-range transaction: even when write intents across multiple ranges replicate in parallel, the transaction record write must wait for all of them to finish before starting a second consensus round. Cross-range transaction latency therefore doubles compared to a single consensus round. Users even hit an unexpected "latency cliff" when adding a table's first secondary index: a simple `INSERT` that previously took the single-range one-phase-commit fast path abruptly became a cross-range transaction, doubling commit latency overnight.

The post surveys four post-Spanner (2012) academic proposals for eliminating this 2x latency penalty and explains why none dropped directly into CockroachDB:

- **MDCC (Kraska et al., 2013)**: Uses Generalized Paxos to replicate commutative update options.
- **Replicated Commit (Mahmoud et al., 2013)**: Places independent coordinators in each datacenter and runs Paxos across datacenters over transaction outcomes.
- **TAPIR (Zhang et al., 2015)**: Builds transactions directly atop an unordered, inconsistent replication layer to bypass synchronous coordination.
- **Carousel (Yan et al., 2018)**: Targets two-round fixed-write-set interactive transactions (and at the other extreme, Calvin requires declaring the full write set before a transaction begins).

While these systems proved that the 2x latency penalty of 2PC over strong replication is avoidable, each imposed trade-offs incompatible with CockroachDB's existing architecture.

## 2. Four Hard Legacy Constraints and the `STAGING` Implicit-Commit State

Redesigning the commit protocol required preserving four non-negotiable system constraints:

1. **Replicate writes before committing**: A transaction must never commit before all of its writes are durably replicated, preserving durability and per-key consistency.
2. **Highly available replicated commit state**: Transaction records must remain consensus-replicated rather than sacrificing commit-state availability for latency.
3. **Retain pessimistic concurrency control and early conflict detection**: CockroachDB abandoned pure optimistic concurrency control (OCC) early on in favor of a two-phase-locking-like (2PL) model so conflicting statements wait synchronously during execution rather than pushing retry loops onto client applications.
4. **Never require pre-declared write sets**: Interactive SQL transactions must remain fully supported, ruling out Calvin-style upfront write-set declarations.

### Moving from a Centralized to a Distributed Commit Condition

The breakthrough in Parallel Commits is **redefining what it means for a transaction to be committed**:

- **Old definition (centralized)**: The transaction record has status `COMMITTED` (`TransactionRecord{ Status: COMMITTED, ... }`), forcing the coordinator to wait for all intents to land before writing the record.
- **New definition (distributed, `STAGING` state)**: Introduce a new status `STAGING` whose record enumerates all in-flight write-intent keys (`TransactionRecord{ Status: STAGING, Writes: []Key{"A", "C", ...}, ... }`). **A transaction is committed if and only if its transaction record is `STAGING` and an observer can prove that every write listed in the record has succeeded in reaching consensus.**

This redefinition unlocks parallelism: SQL mutations continue pipelining write intents as before, and upon `COMMIT`, instead of waiting for in-flight intents to finish replicating, the coordinator **dispatches the `STAGING` transaction record in parallel with the in-flight write intents**. Once that single parallel round of consensus completes, the coordinator immediately acknowledges the commit to the client—halving cross-range consensus latency to **1 round-trip**.

### Slow-Path Safety Net: Transaction Status Recovery and Hot-Path Optimizations

The coordinator holds receipts for all write requests and knows directly when to acknowledge the client. However, a conflicting transaction encountering an intent tied to a `STAGING` record faces an **indeterminate state** (the transaction may have implicitly committed, or it may have failed to replicate some intent and must abort). The **Transaction Status Recovery Procedure** closes atomicity under failures:

1. The conflicting transaction reads every write-intent key listed in the `STAGING` record to check whether each intent was durably replicated.
2. If **any intent is missing**, the observer uses CockroachDB's in-memory **timestamp cache** to prevent that missing write from succeeding later, and resolves the transaction as `ABORTED`.
3. If **all listed intents are durably replicated**, the observer resolves the transaction as `COMMITTED`.
4. Either way, the observer writes the finalized status back to the transaction record so subsequent observers never repeat the recovery scan.

Again, VanBenschoten cleanly separates the safety-critical recovery mechanism from hot-path performance optimizations that avoid triggering it:

- **Optimization 1**: Immediately after committing, the coordinator asynchronously flips the `STAGING` record to explicit `COMMITTED`.
- **Optimization 2**: The coordinator periodically sends **heartbeats** to the transaction record; as long as the transaction has not expired and the coordinator remains alive, conflicting transactions do not trigger recovery.

Together, these optimizations keep normal execution completely off the recovery slow path, invoking recovery only if the coordinator crashes mid-flight.

### Benchmark Results

The post reports two direct experimental comparisons:

- **Secondary-index `INSERT` latency**: On a table replicated across three cloud regions (`us-east1-b`, `us-west1-b`, `europe-west2-b`), incrementally adding secondary indexes previously produced an abrupt 2x latency cliff on the very first secondary index; with Parallel Commits enabled, the cliff disappears and single-range vs. cross-range write latencies stay nearly flat.
- **TPC-C New Order**: New Order executes 4 reads and 5 writes touching up to 33 rows. Artificially inflating inter-node RTT across three VMs with Linux `tc` showed client-perceived latency scaling at **2x RTT** without Parallel Commits and dropping cleanly to **1x RTT** with Parallel Commits enabled.

## 3. Theoretical Unification: Flexible Paxos Bridges Transactions and Consensus

VanBenschoten observes that both academia and industry (including CockroachDB itself) long treated "distributed transactions" and "partitioned replication" as two separate problems. Designing Parallel Commits led the team to unify them under Heidi Howard's **Flexible Paxos** as a **two-level hierarchical Paxos** protocol:

Flexible Paxos's central insight is that Paxos does not require every pair of quorums to intersect—only that Phase 1 (leader election) quorums `Q1` intersect Phase 2 (replication) quorums `Q2`. Mapped onto a partitioned consensus database:

- **Lower level (per-intent)**: Inside each range, standard majority `Q1` and majority `Q2` (Raft) achieve high availability for agreeing on whether an individual write intent is durable.
- **Upper level (per-transaction)**: To let any node concurrently execute potentially conflicting transactions without electing a global "transaction leader," choose **`Q1 = 1`** (each transaction coordinator implicitly completes Phase 1 locally). By Flexible Paxos, this mandates that **`Q2` span all participants**. Because transactions touching disjoint key sets do not conflict, the upper-level `Q2` reduces to **all keys actually written by the transaction**—each write intent reaching lower-level consensus casts a commit vote for the transaction. Because every key is already protected by lower-level Raft replication, requiring unanimous votes across written keys does not hurt availability.

Remarkably, sliding the upper-level `Q1`/`Q2` dial across this unified spectrum connects seemingly unrelated database architectures: expanding upper-level `Q1` to all participants (electing a global sequencer to order all transactions upfront and eliminate conflicts) shrinks `Q2` to zero remote votes—recovering deterministic databases like **CalvinDB** at the opposite end of the spectrum.

## 4. Formal TLA+ Modeling and Closed-Loop Verification (`ParallelCommits.tla`)

Rather than stopping at benchmark wins, the team used an internal workshop led by *Practical TLA+* author **Hillel Wayne** to spend a week authoring a formal TLA+ specification, `ParallelCommits.tla`, exhaustively model-checking atomicity and durability.

### 4.1 Stripping 95% of the Engine Down to Core State Predicates

The `ParallelCommits.tla` excerpt shown in the post completely strips out SQL execution, range splits, RocksDB, Raft log replication, asynchronous intent cleanup, and coordinator heartbeats. It compresses the protocol onto the transaction record (`record.epoch`, `record.ts`, `RecordStaging`, `RecordCommitted`), per-key write intent states (`intent_writes[k].epoch` and `intent_writes[k].ts` over `KEYS`), and the client acknowledgment flag (`commit_ack`), defining the two commit states as pure state predicates:

```tla
ImplicitlyCommitted == /\ RecordStaging
                       /\ \A k \in KEYS:
                          /\ intent_writes[k].epoch = record.epoch
                          /\ intent_writes[k].ts   <= record.ts

ExplicitlyCommitted == RecordCommitted
```

`ImplicitlyCommitted` captures Parallel Commits' distributed commit condition precisely: the record is `STAGING` and every key in `KEYS` has landed a write intent with a matching `epoch` and timestamp no greater than `record.ts`. `ExplicitlyCommitted` represents the traditional centralized `COMMITTED` state.

### 4.2 Disjunctive External Invariants and Closing Crash Recovery via an Unfair Process

The specification then locks down correctness with one liveness property and one safety invariant:

```tla
\* If the transaction ever becomes implicitly committed, it should
\* eventually become explicitly committed.
ImplicitCommitLeadsToExplicitCommit == ImplicitlyCommitted ~> ExplicitlyCommitted

\* If the client is acked, the transaction must be committed.
AckImpliesCommit == commit_ack => (ImplicitlyCommitted \/ ExplicitlyCommitted)
```

These two properties model two essential lessons for verifying performance optimizations on legacy systems:

1. **Keep external safety invariants permissive over internal optimization states**: `AckImpliesCommit` requires that whenever the client receives `commit_ack`, the transaction is committed—deliberately avoiding hardcoding the legacy `ExplicitlyCommitted` state and instead admitting the new `STAGING` state as a valid disjunct (`ImplicitlyCommitted \/ ExplicitlyCommitted`). A companion stability property guarantees that once committed, the transaction stays committed forever regardless of subsequent events.
2. **Close crash recovery inside the model via an unfair coordinator plus competing participants**: `ImplicitCommitLeadsToExplicitCommit` uses the temporal leads-to operator `~>` to guarantee that an implicitly committed transaction eventually converges to an explicit commit. To stress-test arbitrary coordinator crashes, the spec marks the **transaction coordinator as an unfair process**—allowing it to halt permanently at any step—and verifies that other participants running the Transaction Status Recovery Procedure still drive every implicitly committed transaction to `ExplicitlyCommitted` without stalling indefinitely.

Running this standalone TLA+ model independently of the production codebase confirmed the soundness of Parallel Commits and gave the team confidence to ship it as CockroachDB 19.2's default commit protocol.
