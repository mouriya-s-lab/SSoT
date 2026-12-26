# Verifying Kafka Transactions Diary (Entries 1–5): Reverse-Modeling PID Acquisition, `AddPartitionsToTxn`, and Producer Fencing in TLA+ and Fizzbee

Author: Jack Vanlightly. Series: *"Verifying Kafka transactions"* (5 diary entries published December 2–22, 2024 on the *Analyses* section of `jack-vanlightly.com`; Entry 1 URL: https://jack-vanlightly.com/analyses/2024/12/2/verifying-kafka-transactions-diary-entry-1-a-first-step). This series chronicles reverse-modeling a subset of the Apache Kafka transactions protocol in both TLA+ and Fizzbee—covering modeling decisions, liveness and fairness, state-space reduction, techniques for validating a specification against silent overconstraint, head-to-head differences between TLA+ and Fizzbee, and how `AddPartitionsToTxn`, transaction-log partition elections, and asynchronous callbacks are expressed formally. Specific questions answered include: how a producer obtains a Producer ID (PID) via `InitPidRequest` and gets fenced under a shared transactional ID (TID); how to construct a tractable abstraction of the Transaction Coordinator (TC) and transaction log partitions; why liveness requires strong fairness; how to gain confidence that modeling mistakes have not made valid states unreachable; how TLA+ and Fizzbee compare in authoring ergonomics and checker performance on equivalent specs; and how to control infinite state spaces without breaking liveness properties.

Original five entries (in chronological order):

- Entry 1 (2024-12-02): *Verifying Kafka transactions - Diary entry 1 - A first step*, https://jack-vanlightly.com/analyses/2024/12/2/verifying-kafka-transactions-diary-entry-1-a-first-step
- Entry 2 (2024-12-03): *Verifying Kafka transactions - Diary entry 2 - Writing an initial TLA+ spec*, https://jack-vanlightly.com/analyses/2024/12/3/verifying-kafka-transactions-diary-entry-2-writing-an-initial-tla-spec
- Entry 3 (2024-12-04): *Verifying Kafka transactions - Diary entry 3 - Getting confidence in the TLA+ spec*, https://jack-vanlightly.com/analyses/2024/12/4/verifying-kafka-transactions-diary-entry-3-getting-confidence-in-the-tla-spec
- Entry 4 (2024-12-05): *Verifying Kafka transactions - Diary entry 4 - Writing an initial Fizzbee spec*, https://jack-vanlightly.com/analyses/2024/12/5/verifying-kafka-transactions-diary-entry-4-writing-an-initial-fizzbee-spec
- Entry 5 (2024-12-22): *Verifying Kafka transactions - Diary entry 5 - AddPartitionsToTxn in TLA+*, https://jack-vanlightly.com/analyses/2024/12/22/verifying-kafka-transactions-diary-entry-5-addpartitionstotxn-in-tla

## Entry 1: First Step — Modeling Only Producer PID Acquisition

Original title: *Verifying Kafka transactions - Diary entry 1 - A first step* (2024-12-02)

### Motivation and Four Goals

Vanlightly began formally verifying Apache Kafka transactions in both TLA+ and Fizzbee and started a public diary so engineers interested in formal verification of complex systems could follow the real workflow.

Rather than specifying a greenfield proposal, he reverse-engineered the existing Kafka transactions implementation into TLA+ and Fizzbee specifications. He acknowledges upfront that reverse-engineered specs tend to be messier than proposal specs because they must anchor to concrete implementation details.

He sets four goals:

1. Deeply understand how Kafka transactions work—useful both for future engineering work on transactions and for customer/technical communication.
2. Produce specifications that help future engineers learn the protocol and allow validating future KIP proposals before implementation.
3. Potentially uncover previously unknown protocol bugs—which does not always happen, but happens surprisingly often.
4. Compare authoring a non-trivial specification in TLA+ versus Fizzbee, including ergonomic and capability trade-offs.

### Reading Material and Source Code

On Day 1, he read the Google-Doc design document to identify all participating roles. It covers external semantics, actors, message flows, end-to-end transaction commit/abort lifecycles, and consistency mechanisms under adverse conditions. He recommends reading *Motivation*, *Summary of Guarantees*, and *Key Concepts* first, noting the diagram labeling key roles and numbered message exchanges.

Finding parts of the design document ambiguous, he read the actual `TransactionCoordinator` source code handling `InitPidRequest` before writing any formal spec.

### Scope: Modeling Only Step One

The first step of a Kafka transaction is a producer obtaining a `ProducerId` via the `InitPidRequest`/`InitPidResponse` exchange. Only three actor types participate:

- **Producer**;
- **Transaction Coordinator (TC)** (one per broker);
- **Transaction Log** (a multi-partition Kafka internal topic).

This slice deliberately excludes starting transactions, adding partitions, writing data records, consumers, and consumer group coordinators.

### Protocol Steps in the Initial Model

The modeled exchange (illustrated with happy-path and failure-path diagrams in the original post) is:

1. A producer sends an `InitPidRequest` carrying its transactional ID (TID) to some broker. In reality, producers first discover which TC owns the partition mapped to that TID; omitting discovery simplifies the spec while automatically covering requests routed to the wrong broker (which genuinely occurs in practice).
2. Upon receiving `InitPidRequest`, the TC:
   1. Determines which transaction-log partition the TID maps to;
   2. Returns `NotCoordinator` if it does not own that partition;
   3. Returns `ConcurrentTransactions` if the TID already has an in-progress state transition (written to the transaction log but not yet committed);
   4. Otherwise, if no metadata exists for the TID, creates fresh metadata with a new unique PID and `producer epoch = -1` and caches it; if cached metadata exists, reuses its current metadata and PID.
3. The TC creates a new metadata transition with an incremented producer epoch, appends it to the transaction log, and marks a transition as pending.
4. Once the transaction log commits the transition entry, the TC promotes the transition to committed metadata and replies `OK` to the producer with the PID and producer epoch.

### Client Modeling

Each client is modeled as a finite state machine (depicted in the original post with state circles and transition arrows).

### Deliberate Omissions in Model 1

The following behaviors can affect this slice but are deferred to later iterations:

- **Transaction-log partition leader migration**: Initial leadership is fixed throughout the run.
- **Transaction-log write failures**: Appends to the transaction log are assumed to eventually commit.
- **Producer epoch exhaustion**: Producer epochs are 16-bit shorts that eventually wrap, triggering allocation of a new PID; omitted here.

The strategy is to start minimal and layer complexity incrementally. Vanlightly stresses that early diary entries inevitably harbor misunderstandings that will surface and be corrected over time, so the diary should not be read as an official protocol manual.

## Entry 2: Writing an Initial TLA+ Specification

Original title: *Verifying Kafka transactions - Diary entry 2 - Writing an initial TLA+ spec* (2024-12-03)

Assuming baseline TLA+ familiarity (pointing readers to his prior TLA+ primer and two liveness articles), this entry documents the core modeling decisions behind actor communication, state representation, liveness, fairness, and state-space reduction.

### Key Modeling Decisions

1. **Communication**: Explicit message passing modeled as a set of in-flight messages. Using an unordered set places stronger demands on protocol correctness.
2. **Representing the transaction log**: Although the transaction log is a Kafka topic and Vanlightly already had a Kafka replication protocol spec, embedding full replication inside the transaction spec would make the state space intractable. He therefore abstracts each transaction-log partition as an unreplicated log (a TLA+ sequence) capturing only a topic's externally observable properties: durable, ordered, with a monotonically increasing High Watermark (HWM).
3. **TC-to-transaction-log interaction**: Not message-based. The TC appends entries directly to the log; in a single atomic action, the HWM advances monotonically and the owning TC executes the corresponding completion step.
4. **Splitting `InitPidRequest` handling into two actions**: Rather than making the whole handler atomic, Step 1 either rejects the request (emitting an error `InitPidResponse`) or appends a pending transition to the transaction log; Step 2 advances the partition HWM and emits the success `InitPidResponse`. Because most TC logic revolves around this two-step log-backed state transition pattern, mirroring it in the spec is well justified.

### State Variables

Every major state variable is a TLA+ function keyed by actor identity:

- **`client`**: Local state of each client;
- **`tc_txn_metadata`**: Currently committed transaction metadata per TC;
- **`tc_txn_transition`**: Pending uncommitted transaction metadata transitions per TC (appended to the log, awaiting commit);
- **`tc_part_metadata`**: Metadata for transaction-log partitions "owned" by each TC;
- **`txn_log`**: Entries stored in each transaction-log partition;
- **`txn_log_hwm`**: High Watermark per transaction-log partition (analogous to Raft's `commitIndex`).

### Four Atomic Actions

1. `SendInitPidRequest(client_id, broker_id)`
2. `ReceiveInitPidRequest(broker_id, client_id)`
3. `CompleteInitPidRequest(broker_id, partition)`
4. `ReceiveInitPidResponse(client_id)`

In the sequence diagram, `Send` deposits a message into the target's network buffer and `Receive` consumes and processes it. `ReceiveInitPidRequest` and `CompleteInitPidRequest` could be split finer, but the current granularity already balances realism against complexity.

### Constants and `Next` Formula

Model parameters control actor counts:

- **`TxnLogPartitions`**: e.g., `{p0}`
- **`Brokers`**: e.g., `{b1, b2}`
- **`Clients`**: e.g., `{c1, c2}`
- **`TransactionIds`**: e.g., `{tid1}`

Even a tiny configuration (`Clients={c1, c2}`, `Brokers={b1, b2}`, `TxnLogPartitions={p1}`, `TransactionIds={tid1}`) exercises every branch of this initial model:

- Requests sent to the wrong broker (`NotCoordinator`);
- All three cases at the owning broker:
  - No existing TID metadata → allocate PID, bump epoch `-1 → 0`, reply `OK`;
  - Existing TID metadata with no pending transition → reuse PID, bump epoch, reply `OK`;
  - Existing TID metadata with an in-flight transition (triggered by the peer client) → reply `ConcurrentTransactions`.

To run in VS Code with the TLA+ extension, disable liveness in `.cfg` and pass `-workers 4 -deadlock -fpmem 0.75` (`-deadlock` is mandatory because clients intentionally halt once they obtain a PID, which TLC would otherwise flag as deadlock).

### Liveness: `EventuallyAllClientsGetPid`

```tla
EventuallyAllClientsGetPid ==
    <>[](\A c \in Clients : client[c].state = HasPid)
```

Using `<>` ("eventually") and `[]` ("always"), this asserts that every client eventually reaches and stays in `HasPid`. A `Ready` client keeps sending `InitPidRequest` to random brokers, retrying on errors until it receives `OK` (even if another client already acquired a PID for the same TID, the newcomer simply gets an incremented epoch; fencing itself is not yet modeled). Liveness proved invaluable as a spec sanity test, catching several early modeling bugs that accidentally prevented clients from ever reaching `HasPid`.

### Fairness

Without fairness, TLC legitimately explores executions where a component simply stops acting—e.g., even with minimal parameters (`p0`, `b1`, `c1`, `tid1`), TLC finds a 4-step counterexample where `CompleteInitPidRequest(b1, p1)` leaves the reply in flight and `c1` never processes it.

Vanlightly distinguishes two forms of fairness:

- **Weak fairness (`WF`)**: If an action remains *continuously* enabled, it must eventually occur.
- **Strong fairness (`SF`)**: If an action is *infinitely often* enabled (repeatedly enabled, disabled, and re-enabled), it must eventually occur.

Crucially, actions must be parameterized by client, broker, and partition. If `Next` used unparameterized actions choosing actors via internal `\E`, weak fairness would allow a single client `c1` to loop forever sending requests to the wrong broker `b2` (`Send → NotCoordinator → Ready → repeat`), or allow `c1` to monopolize progress while `c2` starves.

Applying per-actor weak fairness (`WF` on `ReceiveInitPidResponse(c)`, `SendInitPidRequest(c, b)`, `ReceiveInitPidRequest(b, c)`, and `CompleteInitPidRequest(b, p)`) *still* failed with the same counterexample—because each time `c` sends a request, `SendInitPidRequest` becomes disabled, making `ReceiveInitPidRequest(b, c)` enabled only *infinitely often* rather than continuously. Upgrading `WF_vars(ReceiveInitPidRequest(b, c))` to **`SF_vars(ReceiveInitPidRequest(b, c))`** made TLC pass.

### Checker Performance and State-Space Reduction

Benchmarks on 16 workers, 32 GB RAM with liveness enabled:

- `partitions=1, TIDs=1, clients=2, brokers=2`: diameter 18, 968 distinct states, ~1 s.
- `partitions=2, TIDs=2, clients=2, brokers=2`: diameter 18, 23,312 distinct states, ~1 s.
- `partitions=2, TIDs=2, clients=2, brokers=3`: diameter 24, 322,596 distinct states, 8 m 33 s (dominated by final liveness checking).

Liveness checking is slow for two reasons: TLC's liveness phase is single-threaded, and liveness is incompatible with two vital reduction techniques:

- **Symmetry sets**: Collapses states differing only by permutation of interchangeable IDs (e.g., exploring one initial leader broker instead of all three).
- **Views (`VIEW`)**: Restricts which variables enter TLC's state fingerprint.

Disabling liveness and enabling symmetry sets over clients, brokers, TIDs, and partitions dropped counts sharply:

- `partitions=2, TIDs=2, clients=2, brokers=3`: 7,052 distinct states, ~10 s.
- `partitions=2, TIDs=2, clients=3, brokers=3`: 492,040 distinct states, 1 m 6 s.

Adding a `VIEW` that omits the `messages_discard` history set (which Vanlightly maintains purely to make error traces readable, by moving processed messages out of `messages` into `messages_discard`) eliminated long chains of failed retries whose fingerprints differed only by historical discarded messages (reducing a toy example from diameter 11 / 33 states down to diameter 5 / 10 states):

- `partitions=2, TIDs=2, clients=2, brokers=3`: diameter 16, 1,839 distinct states, ~10 s.
- `partitions=2, TIDs=2, clients=3, brokers=3`: diameter 24, 37,546 distinct states, ~20 s.

As specs grow, exhaustive checking will likely be reserved for safety (with symmetry + views), while liveness relies on simulation mode (since symmetry breaks liveness and views can induce spurious cycles).

## Entry 3: Getting Confidence in the TLA+ Specification

Original title: *Verifying Kafka transactions - Diary entry 3 - Getting confidence in the TLA+ spec* (2024-12-04)

Because model checkers explore millions or billions of states opaquely, one of the most common specification bugs is silently making valid behaviors unreachable. Seasoned TLA+ practitioners therefore stay deeply skeptical of early green runs. Vanlightly verifies reachability with three checks:

### Check 1: Liveness Property

`EventuallyAllClientsGetPid` confirms that expected happy-path completion genuinely occurs.

### Check 2: Deliberately Falsified Invariant for `ConcurrentTransactions`

Define `TestInv` asserting "no `InitPidResponse` with code `ConcurrentTransactions` exists." With 2 clients and 1 broker, TLC produces the expected counterexample witness:
1. Initial state;
2. `SendInitPidRequest(c2, b1)`;
3. `SendInitPidRequest(c1, b1)`;
4. `ReceiveInitPidRequest(b1, c1)`;
5. `ReceiveInitPidRequest(b1, c2)`.

### Check 3: Deliberately Falsified Invariant for `NotCoordinator`

Redefine `TestInv` to assert "no `InitPidResponse` with code `NotCoordinatorForTransactionalId` exists." With 1 client, 2 brokers, 1 partition, and 1 TID, TLC finds:
1. Initial state;
2. `SendInitPidRequest(c1, b1)`;
3. `ReceiveInitPidRequest(b1, c1)` (where `t_to_p_mapping` maps the TID to `p1`, owned by `b2` in `tc_part_metadata`, so `b1` rejects it).

### Tightening Initial States: Switching from `\E` to `CHOOSE`

Originally, initial TID-to-partition and partition-to-broker mappings used existential quantification (`\E`), forcing TLC to explore every possible initial placement ("parallel universes") and inflating the state space. Vanlightly replaced `\E` with two deterministic `LET ... CHOOSE` definitions picking a single balanced assignment (`BalancedTidToPartSpread(mapping)` and `BalancedBrokerToPartLeadership(mapping)`). He explicitly warns that `CHOOSE` is normally dangerous because it restricts state exploration, accepting the trade-off temporarily with the option to restore `\E` later.

## Entry 4: Writing an Initial Fizzbee Specification

Original title: *Verifying Kafka transactions - Diary entry 4 - Writing an initial Fizzbee spec* (2024-12-05)

Vanlightly authored an equivalent Fizzbee specification to compare authoring decisions and checker performance head-to-head against TLA+.

### Decision 1: Atomic Actions

Unlike TLA+, Fizzbee does **not** make actions atomic by default; unless marked `atomic`, the checker explores interleavings yielding control mid-action. Vanlightly marked all actions and helper functions `atomic` to mirror the TLA+ spec and avoid modeling internal locks—noting that future Fizzbee and TLA+ versions may diverge where idiomatic designs differ.

### Decision 2: Roles

Fizzbee organizes actors into class-like `role` definitions with private local state, `action` methods (invoked by the model checker), and `func` helpers:

- `Client` role: `SendInitPidRequest` (action), `ReceiveInitPidResponse` (action)
- `TransactionLogPartition`: `Append` (func), `AdvanceHwmAndReturnEntry` (func)
- `TransactionCoordinator`: `ReceiveInitPidRequest` (action), `CompleteInitPidRequest` (action)

Parameters (2 brokers, 2 clients, 1 partition, 1 TID) are declared inline at the top of the `.fizz` file with no separate `.cfg` file.

### Decision 3: Networking

Modeled as a map of unordered message sets keyed by recipient (`Client` or `TC`), using three atomic Starlark helpers: `NetReply` (enqueue reply and remove processed request), `NetSend`, and `NetMsgProcessed`. Because Fizzbee's traces already show which messages were consumed, no `messages_discard` set is needed—fortunate because Fizzbee lacks a `VIEW` mechanism to exclude history variables from fingerprints.

### Early Comparison with TLA+

1. **Optional non-atomicity**: Fizzbee allows explicit `atomic:` blocks inside larger actions without modeling explicit mutexes:

```python
action DoSomething:
    atomic:
        self.x = self.x + 1
        self.y = self.y + 1

    atomic:
        self.a = self.a + 1
        self.b = self.b + 1
```

2. **Explicit vs. implicit state mutation (value vs. reference semantics)**: In TLA+, current-state variables are immutable and each primed variable (`ctr'`) may be assigned at most once per step (requiring `LET` intermediates for multi-step increments):

```tla
LET ctr1 == ctr + 1
    ctr2 == ctr1 + 1
IN ctr' = ctr2 + 1
```

Fizzbee permits direct imperative re-assignment (`self.ctr = self.ctr + 1` twice), which is concise yet introduces classic Python pass-by-value vs. pass-by-reference pitfalls. Vanlightly recounts a real bug from his earlier Iceberg/Paimon spec where a client role mutated an object returned by an `ObjectStore` role in place because both held the same reference—resolved via `deepcopy`:

```python
role ObjectStore:
    atomic func Read(file_id):
        if file_id in self.objects:
            obj = self.objects[file_id]
            obj_copy = deepcopy(obj)
            return obj_copy
        else:
            return None
```

He illustrates the same pitfall inside a single role:

```python
invariants:
  always c.ctr <= 3  # This statement is always true
  always len(c.arr) <= 3

action Init:
    c = Counter()

role Counter:
    action Init:
        self.ctr = 0
        self.arr = []

    atomic func Inc(ctr, val):
        ctr = ctr + val

    atomic fair action IncTwice:
        self.Inc(self.ctr, 1)
        self.Inc(self.ctr, 1)

    atomic func Append(ar, val):
        ar.append(val)

    atomic fair action AppendTwice:
        self.Append(self.arr, 1)
        self.Append(self.arr, 1)
```

In the Fizzbee playground, `len(c.arr) <= 3` fails after two `AppendTwice` steps (`[] → [1, 1] → [1, 1, 1, 1]`), while `ctr` stays `0` forever because integers pass by value and lists pass by reference.

### Running Fizzbee and Runtime Differences vs. TLC

Built locally via `bazel build //...` and invoked with `./fizz path/to/spec.fizz`, Fizzbee differs operationally from TLC:

- **No disk spillover**: Unlike TLC, Fizzbee does not spill states to disk when RAM fills, requiring ample RAM or huge swap (20–30 GB+ in a Linux VM to dodge the OOM killer, though heavy swap slows runs dramatically and wears SSDs).
- **Single-threaded**: At the time of writing, Fizzbee's model checker was single-threaded whereas TLC is multi-threaded.
- **Liveness, symmetry, views**: Fizzbee supports role symmetry (tested in a separate symmetric spec) but lacks `VIEW`; liveness checking differs from TLC and is deferred to a later entry.

### Benchmark Comparison: TLC vs. Fizzbee

Hardware: 16 CPU threads, 64 GB RAM, 1 TB Samsung 970 Pro NVMe. Cells show `distinct states / runtime`:

| Configuration | TLC (No Symmetry) | TLC (Symmetry) | Fizzbee (No Symmetry) | Fizzbee (Symmetry) |
|---|---|---|---|---|
| Parts=1, TIDs=1, Clients=1, Brokers=1 | 5 / 4s | 5 / 4s | 5 / 1ms | 5 / 1ms |
| Parts=1, TIDs=1, Clients=2, Brokers=2 | 316 / 7s | 163 / 7s | 316 / 1s | 162 / 1s |
| Parts=1, TIDs=1, Clients=3, Brokers=3 | 15,498 / 8s | 1919 / 8s | 15,498 / 1m 4s | 1802 / 39s |
| Parts=1, TIDs=1, Clients=4, Brokers=4 | 1,023,928 / 23s | 18,707 / 10s | See Note 1 | See Note 2 |
| Parts=2, TIDs=2, Clients=4, Brokers=4 | 17,002,489 / 2m 27s | 150,557 / 1m 12s | - | - |
| Parts=2, TIDs=2, Clients=4, Brokers=4 | 77,440,456 / 10m 35s | 713,859 / 16m | - | - |

- Note 1: Aborted after 5 hours after exhausting nearly all remaining swap space (180 GB).
- Note 2: Precomputing symmetry permutations alone took 41 minutes and subsequent checking crawled; aborted.

Without symmetry, both checkers found identical state counts on small instances (with tiny unexplained symmetry differences: 162 vs. 163, 1,802 vs. 1,919). At 4 clients and 4 brokers, Fizzbee hit a wall both with and without symmetry due to single-threading, no disk spillover, and steeper symmetry-set scaling.

### Simulation Mode

Both TLC and Fizzbee offer simulation mode (random trace sampling without BFS frontier storage or symmetry overhead, scaling cleanly to larger parameter sets while sacrificing exhaustiveness). On `Brokers=4, clients=4, TIDs=2, partitions=2`:

- TLC (14 workers): **14,000 simulations in 20 seconds**.
- Fizzbee (1 process): **1,000 simulations in 4 minutes 4 seconds** (running multiple OS processes in parallel across CPU cores is the standard workaround).

Vanlightly concludes that while Fizzbee's checker currently trails TLC in raw speed (being newer with a single developer), writing TLA+-semantics models in Python-like Starlark is a legitimate productivity trade-off for engineers who dislike TLA+ syntax and can throw extra hardware at verification.

## Entry 5: `AddPartitionsToTxn` in TLA+

Original title: *Verifying Kafka transactions - Diary entry 5 - AddPartitionsToTxn in TLA+* (2024-12-22)

Vanlightly reiterates that reverse-engineering Kafka source code inevitably introduces temporary misunderstandings (including conflating several KIPs to be sorted out later). Version 2 of the TLA+ spec expands scope to add:

- `AddPartitionsToTxn` requests and responses;
- Transaction Coordinator (TC) leader elections migrating transaction-log partition leadership across brokers;
- Producer fencing and partial transaction-abort logic.

(Terminology note: `message`, `entry`, and `record` are used largely interchangeably, preferring `record` going forward.)

### Semantics of `AddPartitionsToTxn` and Fencing Flows

`AddPartitionsToTxn` informs the TC that one or more ordinary topic partitions (not transaction-log partitions) have joined an active transaction so that at commit or abort time, the TC writes a **transaction marker** record to each participating partition to govern record visibility. (For throughput, Kafka writes record batches directly to partition logs regardless of whether the transaction ultimately commits or aborts; transactions govern *visibility*, not physical log append.)

- **Happy path**: A producer obtains a PID and adds all target topic partitions to its transaction (then halts, as record production is not modeled yet).
- **Fencing path**: A second producer sends `InitPidRequest` with the same TID, bumping the producer epoch, fencing the first producer, and triggering abort of its open transaction; subsequent `AddPartitionsToTxn` requests from the fenced producer are rejected.
- **Election path**: A transaction-log partition leader election turns the old leader into a follower (failing clients with pending uncommitted entries on that TC) and produces `NotCoordinator` errors until clients discover the new TC and resume.

### Four Core Modeling Decisions in Version 2

#### 1. Modeling Asynchronous Callbacks and Futures

In Kafka's Scala implementation, when a TC appends a transaction-log entry it attaches an asynchronous callback/future that executes later (often on another thread) once the append commits or fails—by which time leadership may have changed or the producer may have been fenced. Callbacks perform diverse follow-up work: sending client replies, updating metadata, writing transaction markers, or appending another log entry.

Because TLA+ has no closures or futures, Vanlightly **embeds all continuation data directly inside each transaction-log record** (including the pending success/failure response payload), allowing a single `CommitTxnLogAppend` action to replicate the entry to followers, advance HWM, and dispatch the corresponding callback sub-formula:

- `HandleInitPid`
- `HandleAddPartitions`
- `HandlePrepareAbortOrCommit`
- `HandleCompleteAbortOrCommit`

Both `CommitTxnLogAppend` and `ReceiveInitPidRequest` grow substantially as they orchestrate fencing and in-flight transaction aborts.

#### 2. Abstracting Complex Subsystems (Replication and KRaft)

Rather than embedding full Kafka replication or KRaft consensus:

- **Transaction-log partition replication** is abstracted as one sequence per TC preserving the three properties established by Vanlightly's separate Kafka replication spec: chronological order, durability across `MinISR - 1` faults, and (effectively) monotonic HWM. The leader appends locally; `CommitTxnLogAppend` atomically replicates the entry to all followers and advances HWM; leader election atomically promotes a follower while the deposed leader truncates its local log back to HWM (sound here because HWM is monotonic).
- **KRaft controller** is abstracted away completely as a consistent atomic oracle that may elect any follower TC of a transaction-log partition as its new leader (safe because replication and HWM advancement are atomic).

#### 3. Bounding Infinite State Spaces Without Breaking Liveness ("Control Stones, Not Ripples")

Drawing on his earlier liveness principles, Vanlightly follows a golden rule: **constrain perturbations ("stones"), never constrain recovery actions ("ripples").** For example, bounding Raft election counts breaks liveness because split votes legitimately require extra elections to recover; instead, bound node crashes or network-visibility drops (stones) and let elections (ripples) run freely until a leader emerges.

In the Kafka transaction spec, two unbounded counters threaten infinite state spaces:

1. **Coordinator epoch (leader epoch)** increments on every transaction-log partition election;
2. **Producer epoch** grows unboundedly if two clients with the same TID infinitely fence each other ("dueling producers").

His bounding strategy:

- **Cap transaction-log partition elections**: Because TC crashes are not yet modeled, elections act purely as perturbations (stones), not recovery.
- **Halt clients permanently upon `ProducerFenced`**: Stops infinite fencing duels while still allowing clients to retry recoverable errors (`ConcurrentTransactions`, `NotCoordinator`), which count as recovery (ripples). Testing more concurrent transaction attempts simply adds more clients to `Clients`.

Under these bounds, two clean liveness properties hold:
1. Every client eventually obtains a PID at some point;
2. At least one client eventually adds all topic partitions to its transaction (even if other clients terminate early after being fenced).

#### 4. Safety Invariants at This Milestone

Even before modeling data-record writes, two foundational safety invariants are already checkable:

- **Single leader per coordinator epoch**: No two distinct TCs may simultaneously act as leader of the same transaction-log partition under the same coordinator epoch (two TCs may simultaneously believe they are leader, but only under different epochs).
- **Unique `(PID, producer epoch)` assignment**: No two clients may ever receive the exact same PID and producer epoch pair (they may share a PID, but only with distinct epochs).

### Next Planned Steps

Mirror the Version 2 additions in Fizzbee, then extend the protocol to cover producer writes to data topic partitions, the **Log Stable Offset (LSO)** governing consumer record visibility, and **transaction markers** (focusing initially on fencing-induced transaction aborts before client-initiated commit/abort).
