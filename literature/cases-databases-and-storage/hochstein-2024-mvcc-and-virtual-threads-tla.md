# Post-Hoc TLA+ Modeling of Database MVCC and JVM Virtual Thread Deadlocks: Pruning Legacy Systems into Hundred-Line State Machines and Separating Design Trade-Offs from Real Bugs

These notes synthesize three 2024 TLA+ case-study posts by Lorin Hochstein on *Surfing Complexity*: *"Multi-version concurrency control in TLA+"* (October 31, 2024, https://surfingcomplexity.blog/2024/10/31/multi-version-concurrency-control-in-tla/), *"Extending MVCC to be serializable, in TLA+"* (November 3, 2024, https://surfingcomplexity.blog/2024/11/03/extending-mvcc-to-be-serializable-in-tla/, companion repository `lorin/snapshot-isolation-tla`), and *"Reproducing a Java 21 virtual threads deadlock scenario with TLA+"* (August 1, 2024, https://surfingcomplexity.blog/2024/08/01/reproducing-a-java-21-virtual-threads-deadlock-scenario-with-tla/). Lorin Hochstein works extensively on complex-systems reliability and incident postmortems. Across two massive, heavily engineered production systems—multi-version concurrency control (MVCC) database kernels and the Java 21 virtual threads runtime—these three posts answer four concrete questions: when facing a million-line database engine or JVM runtime, which 95% of implementation detail should be discarded and which 5% core state machine kept; why "Snapshot Isolation (SI) violates serializability" is a deliberate product/engineering trade-off rather than a bug to eradicate blindly, and how Serializable Snapshot Isolation (SSI) captures that contract boundary with minimal bookkeeping variables; how just 5 state variables suffice to reproduce Netflix's production Java 21 virtual-thread `synchronized`/`ReentrantLock` deadlock purely inside a model; and how post-hoc hand-authored models calibrate engineers' flawed mental models of existing systems using tiny constant sets and default assertions alone.

## 1. Minimal Pruning of a Database Concurrency Kernel: MVCC and Snapshot Isolation (SI)

### 1.1 Stripping 95% of Engine Internals Down to a ~100-Line State Machine

Before modeling MVCC, Hochstein had written an abstract TLA+ specification of the strongest isolation level, **Serializability**, in an earlier post in the series. Turning next to **Multi-Version Concurrency Control (MVCC)**—the optimistic concurrency strategy widely adopted by PostgreSQL, MySQL, and others—he avoided touching any SQL parser, query optimizer, vectorized execution operator, index structure (B+-tree or ART), version-chain pointer layout, garbage collector, or disk WAL/I/O. Instead, he pared the database concurrency kernel down to three disciplined abstractions:

- **Tiny constant sets**: Only an object set `Obj`, a value set `Val`, and a transaction set `Tr`.
- **Multi-version database state (`db`)**: Unlike single-version storage, `db` maps each object to a set of versions, each recording only the written value and the creating transaction identity (along with commit ordering), omitting page layouts, compression formats, and memory pointers altogether.
- **Transaction lifecycle actions**: Only starting a transaction (capturing the current database snapshot point), reading an object (resolving the visible version under that snapshot), writing an object, committing (checking write-write conflicts), and aborting.

This cut establishes a crisp modeling boundary: exclude *how* the database stores multiple versions efficiently in memory and on disk, and retain solely the externally observable contract governing *which values* concurrent transactions can observe across interleaved reads, writes, and commits.

### 1.2 Core Invariant, Refinement Checking, and the Write Skew Counterexample

With the abstract Serializability specification already in hand, Hochstein had the TLC model checker verify whether the standard MVCC specification refines (implements) Serializability.

The verdict was immediate: standard MVCC **does not satisfy Serializability**. Even with tiny object and transaction sets, TLC automatically synthesized a counterexample trace reproducing the signature anomaly of Snapshot Isolation (SI)—**Write Skew**. Two concurrent transactions read disjoint objects from the same snapshot and each update the object the other read. Because their write sets are disjoint, MVCC's First-Committer-Wins write-write conflict check admits both commits, yet the resulting persisted state is unreachable under any serial execution order.

### 1.3 Contract Branching and Ambiguity: SI vs. SSI Is a Product Trade-Off, Not a Default Defect

In his November 3 follow-up (*"Extending MVCC to be serializable, in TLA+"*), Hochstein built on the **Serializable Snapshot Isolation (SSI)** theory of Michael Cahill, Uwe Röhm, and Alan Fekete to illustrate the exact state cost of upgrading MVCC to true serializability.

Fekete et al.'s key theoretical result is that under Snapshot Isolation, any non-serializable execution history must contain a cycle in its serialization graph with at least two consecutive **anti-dependency (rw-dependency)** edges—that is, a "pivot transaction" sitting at the junction of an incoming and an outgoing anti-dependency.

To capture this dangerous structure, Hochstein made a minimal incremental extension in the `SSI` module of `snapshot-isolation-tla`:

1. **Add read-set and anti-dependency bookkeeping**: Whereas standard MVCC tracks only each transaction's write set, SSI must additionally track **read sets**. Hochstein added three state variables to track read-write anti-dependency patterns, centered on recording whether a transaction participates in an incoming anti-dependency (`inConflict`) and an outgoing anti-dependency (`outConflict`).
2. **Add dynamic abort transitions**: In baseline MVCC, reads never fail on conflict and commits abort only on write-write collisions. In `SSI`, whenever a read or commit detects that a transaction has accumulated both incoming and outgoing anti-dependencies (forming a pivot structure), the model enables—or forces—an abort action (such as `AbortRdS`), pruning away non-serializable histories.

For reverse-specifying legacy database systems, these two posts jointly expose a classic **product/performance trade-off ambiguity**: many modern databases (e.g., PostgreSQL's default `REPEATABLE READ` or DuckDB's transaction engine) deliberately choose Snapshot Isolation with write-write conflict checking, knowingly tolerating write skew to gain lock-free reads, zero read-set anti-dependency tracking, and low false-positive abort rates. If an engineer or AI reverse-modeling such a codebase hardcodes "all transactions must be serializable" as an unquestioned invariant, it will misclassify an intentional design choice as a bug. Instead, choosing between SI and SSI must be surfaced explicitly as a contract decision—or a named precisification family—for architecture and product owners to resolve.

## 2. Post-Hoc Reproduction of a JVM Virtual Thread Deadlock: Piercing a Production Incident with 5 State Variables

### 2.1 Background: Netflix's Production Java 21 Virtual Thread Pinning Starvation Deadlock

In his August 1, 2024 post (*"Reproducing a Java 21 virtual threads deadlock scenario with TLA+"*), Hochstein analyzed a Java 21 production incident published by former colleagues on the Netflix Tech Blog: a service enabled virtual threads (JEP 444, using M:N scheduling to mount many virtual threads onto a bounded pool of platform carrier threads), and business code mixed legacy `synchronized` blocks with `ReentrantLock`, ultimately deadlocking the entire service.

The root cause lay in a subtle three-way interaction:
- **Virtual thread pinning**: In Java 21, when a virtual thread enters a `synchronized` block, it becomes *pinned* to its current platform carrier thread, prohibiting the JVM scheduler from unmounting it to free the carrier.
- **`ReentrantLock` FIFO queueing**: Backed by `AbstractQueuedSynchronizer` (AQS, a CLH queue variant), `ReentrantLock` queues contending threads in strict first-in, first-out (FIFO) order and wakes the queue head upon release.
- **Carrier-pool exhaustion deadlock**: When some virtual threads contend for a `ReentrantLock` from inside `synchronized` blocks while other unpinned virtual threads contend for the same lock, every carrier thread in the bounded pool can become occupied and pinned by virtual threads waiting inside `synchronized` blocks on the AQS queue. If the virtual thread that holds the lock—or has just been woken at the queue head to acquire it—is currently unmounted, it can never obtain a free carrier thread to resume and release the lock. The system stalls in permanent starvation deadlock.

### 2.2 Extreme Pruning: Dropping the Entire JVM Down to 5 Core Variables

Faced with millions of lines of OpenJDK, `ForkJoinPool`, garbage collection, memory-model machinery, and bytecode execution, Hochstein pruned ruthlessly: he discarded the entire JVM scheduler implementation, work-stealing queues, object monitor internals, GC, and business payloads, keeping only a minimal state machine competing for two scarce resources (`CarrierThreads` and `ReentrantLock`).

Just **5 state variables (`VARIABLES`)** capture the entire concurrency interleaving:

1. `pc`: Program counter per worker virtual thread (`WorkThreads`), ranging over discrete control points such as `"ready"`, `"to-enter-sync"`, `"requested"`, `"locked"`, `"in-critical-section"`, `"to-exit-sync"`, and `"done"`.
2. `schedule`: Maps each virtual thread to its currently mounted carrier thread (`CarrierThreads`), or `NULL` when unmounted.
3. `inSyncBlock`: Set of virtual threads currently inside a `synchronized` block.
4. `pinned`: Subset of carrier threads currently pinned (un-unmountable) because they host a virtual thread inside a `synchronized` block.
5. `lockQueue`: A FIFO sequence of type `Seq(WorkThreads)` faithfully modeling `ReentrantLock`'s (AQS) wait queue.

Tiny constant parameters—for example, 3 virtual threads and 2 carrier threads, combining callers acquiring the lock inside and outside `synchronized`—suffice to cover mounting, entering a synchronized block and pinning the carrier, unmounting, AQS queueing/dequeueing, and lock release/wakeup in roughly 7 core actions.

### 2.3 Self-Contained Model Verification and Mental-Model Calibration

On this compact model, Hochstein needed neither custom domain invariants nor trace-checking against live JVM executions. Relying solely on TLC's default **deadlock checking** over the tiny constant configuration, TLC immediately produced a minimal deadlock counterexample: all carrier threads become pinned while queued for the lock, and the virtual thread at the front of the queue cannot mount onto any carrier to make progress—every action guard evaluates to false and the system freezes.

Crucially, Hochstein articulates the core value of post-hoc formal modeling for legacy systems: **its primary goal is not to replace testing or prove code bug-free, but to strip away massive implementation noise and calibrate engineers' flawed mental models of complex runtime interactions.** Engineers naturally reason about "`synchronized` pins its carrier" and "`ReentrantLock` uses FIFO queueing" in isolation, yet struggle to mentally exhaust cross-mechanism interleavings under carrier-pool exhaustion. Cutting away 95% of the JVM to leave a 5-variable closed state machine exposes the exact minimal necessary and sufficient conditions of the incident at a glance.

## 3. Takeaways for Reverse-Modeling Legacy Systems

1. **Slice vertically by scarce resource contention or externally observable contracts—never mirror code directories**: Neither the MVCC slice nor the virtual-thread slice imitates the original project's package or class hierarchy. The MVCC slice isolates snapshot visibility and read/write conflicts; the virtual-thread slice isolates carrier-pool pinning and AQS FIFO queueing. Every mechanism orthogonal to the hazard (storage engine, GC, `ForkJoinPool` work stealing) is stripped outright.
2. **Distinguish true defects from intentional contract forks**: MVCC violating Serializability is not "broken code" but the fork between SI and SSI; carrier-pool exhaustion halting the JVM is a genuine violation of deadlock freedom. Reverse modeling must rigorously separate bugs to fix from intentional isolation/semantic trade-offs to record explicitly or escalate for human decision.
3. **Tiny constant sets deliver 100% self-contained closed-world verification**: Write skew appears with tiny object and transaction sets, and virtual-thread deadlock triggers with 3 virtual threads and 2 carrier threads. Once resource bounds and contention are closed inside a minimal state machine, the model checker finds shortest counterexamples completely standalone without wiring into production codebases.
