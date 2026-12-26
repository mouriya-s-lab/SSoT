# Designing a Snapshot Coordination Protocol with TLA⁺ in Industry: The 12-Step Azure DNS / RingMaster Counterexample

> Author: Andrew Helwer
> Source: Engineering blog post *"Using TLA⁺ at Work: Designing a snapshot coordination system"* (April 5, 2023), https://ahelwer.ca/post/2023-04-05-checkpoint-coordination/
> Type: English reading notes (original copyright remains with the respective authors/publishers)

These notes synthesize Andrew Helwer's April 5, 2023 engineering blog post *"Using TLA⁺ at Work: Designing a snapshot coordination system"*, recounting his firsthand 2017 experience on Microsoft's Azure DNS backend team designing a distributed secondary-snapshot coordination and lease protocol for **RingMaster**, a production in-memory database. Helwer was not a formal-methods researcher, but a software engineer who taught himself Leslie Lamport's *Specifying Systems* during Microsoft's annual hackathon. The post answers four highly practical questions: when building atop an existing production cluster already running Paxos consensus, how to fold the consensus foundation away as a transparent premise rather than reinventing it; how to evaluate the boundary between the "black hole test" and operational reality when introducing wall-clock timeouts into a distributed protocol; how the TLA⁺ model checker pierced a "seemingly obvious performance optimization" with a minimal 12-step interleaving counterexample; and why *foregoing* a mechanized refinement proof between specification and production code can actually yield exceptional ROI in industry.

## 1. Legacy System Context and Operational Pain Point

In 2017, Helwer joined the Azure DNS backend team maintaining **RingMaster**—an in-memory tree-structured database running on 5-node clusters, backed for consensus by **RSL (Replicated State Library)**, an implementation of Paxos:

- **Existing read/write and durability model**: Each 5-node cluster elects 1 primary and 4 secondaries. All reads and writes go through the primary by default, with writes replicated to the 4 secondaries via Paxos; if the primary crashes, a new primary is elected from the secondaries.
- **Snapshot + diff rehydration**: Every atomic transaction is backed up to a cloud-stored transaction log. To prevent newly joining nodes from replaying the entire log from genesis, secondaries periodically serialize and upload full in-memory database snapshots to cloud storage; new nodes load the latest snapshot and deterministically replay only subsequent transactions to catch up.
- **Conflict triggered by enabling secondary reads**: Under Paxos, only reads through the primary are guaranteed to observe all committed transactions; secondaries may lag in receiving and applying transactions. Routing all read traffic through a single primary created a bottleneck, and many DNS workloads could tolerate boundedly stale reads, so the team planned to enable reads from secondaries.

### Direct Clash Between Snapshotting and Secondary Availability

Enabling secondary reads exposed an immediate hazard in snapshotting:

- **Snapshotting blocks transaction application**: While a secondary takes a snapshot, it continues participating in Paxos consensus and buffering incoming transactions, but **blocks applying them** until the entire in-memory database is serialized and uploaded to cloud storage.
- **Severe lag under production load**: Serialization and upload take considerable time, causing any snapshotting secondary to fall far behind the live database state and become unfit to serve reads.
- **Zero coordination in the legacy design**: Previously, each secondary independently took snapshots on a fixed interval plus random jitter, frequently resulting in multiple secondaries snapshotting concurrently. Harmless when only the primary served reads, this would severely degrade secondary-read freshness and availability.

Helwer's assignment was to add a **coordination and lease protocol** to this live production cluster guaranteeing that at most one secondary takes a snapshot at any given time.

## 2. Protocol Design and Pragmatic Engineering Trade-Offs

After a few false starts, Helwer settled on a randomized round-robin snapshot lease design:

1. **Piggyback leases onto the existing Paxos channel**: Introduce a new transaction type naming the secondary granted snapshot eligibility along with a **wall-clock timeout**—the secondary must finish snapshotting before the deadline or abort itself.
2. **Adaptive timeout window**: If the previous snapshot timed out, lengthen the timeout window; if it finished well ahead of schedule, shrink it.
3. **Piggybacked status reporting**: The primary proposes lease transactions through the exact same Paxos consensus path as regular writes; secondaries piggyback the highest 64-bit transaction ID applied to their last completed snapshot onto routine consensus messages back to the primary.

### Pragmatic Trade-Off: Why Accept Wall-Clock Timeouts?

Helwer examines a classic tension between distributed-systems theory and engineering practice. Theorists favor monotonically increasing logical clocks so protocols pass the **"black hole test"**—remaining correct even if some nodes experience radically different clock rates as if orbiting a black hole. Helwer knew clock drift was no mere thought experiment: he had personally debugged a production outage where nodes lost NTP connectivity, drifted significantly, and suffered unexpected authentication token expirations.

Even so, the team judged wall-clock timeouts acceptable here for two reasons:

1. Snapshot coordination sits off the critical path of core Paxos consensus.
2. Existing cluster health mechanisms automatically evict nodes whose clocks drift significantly from the cluster mean.

Helwer is refreshingly candid about what this trade-off actually means: the ultimate fallback is "if clock drift somehow breaks quorum, the on-call engineer (Helwer himself) gets paged in the middle of the night"—though across years of production operation, no such clock-drift incident ever occurred.

Simple as the design sounded, two concerns nagged at Helwer: **what happens if the primary crashes while a snapshot lease is active, and what happens in the recursive loop where new nodes rehydrate from consensus-produced snapshots before rejoining consensus?** With his team's encouragement, he wrote a TLA⁺ specification before writing production code (later published in `tlaplus/Examples` under `CheckpointCoordination`).

## 3. Standing on Paxos's Shoulders: Vertical Pruning in TLA⁺

Confronted with the entire Azure DNS backend, in-memory tree structures, serialization/upload I/O, and RSL's Paxos internals, Helwer made a remarkably disciplined vertical cut: **he kept Paxos voting mechanics, tree payloads, and storage internals completely out of the model, treating Paxos's strong consensus guarantees as an assumed transparent foundation**, and compressed the problem into just 5 high-level system events:

- A node crashes, later recovers, and rehydrates from the latest snapshot.
- Network links between nodes disconnect and reconnect.
- The primary crashes and a new primary is elected.
- The primary issues a new snapshot lease.
- A secondary receives a snapshot lease and either completes the snapshot or aborts on timeout.

Over these 5 events, he stated two business-critical safety invariants:

1. **The primary never takes a snapshot.**
2. **Two nodes cannot, simultaneously, believe they are eligible to take a snapshot.**

## 4. The 12-Step Minimal Counterexample: A "Clever Optimization" Causes Dual Snapshotting

Even on this compact protocol, TLC uncovered a fatal flaw buried deep in the interleaving space—**violating Invariant 2**.

The bug hid in the rules governing when the primary may overwrite an existing snapshot lease with a new one. Helwer had written three trigger conditions:

1. The secondary holding the current lease finished its snapshot and reported completion to the primary.
2. The current lease timed out.
3. **The current lease happens to be assigned to the primary itself.**

The first two rules were airtight; the bug lay in Rule 3—an optimization that had felt "clever": since a primary never takes a snapshot itself, if a secondary holding an active lease gets elected as the new primary, why wait for its dead lease to time out instead of immediately overwriting it and reassigning eligibility to another secondary?

On a tiny 3-node cluster (`n1`, `n2`, `n3`), TLC produced a **12-step counterexample** that killed the optimization on the spot:

| Step | Event | Critical Consequence |
| :--- | :--- | :--- |
| 1 | Initial state with nodes `n1`, `n2`, `n3` | — |
| 2 | `n1` is elected primary | — |
| 3 | `n1` issues transaction `1`, granting the snapshot lease to `n2` | Tx `1` enters the consensus log |
| 4 | `n1` crashes | Triggers failover |
| 5 | `n2` applies tx `1`, marking itself eligible to snapshot | `n2` holds the lease |
| 6 | `n2` is elected new primary | `n2` is simultaneously primary and nominal holder of tx `1`'s lease |
| 7 | `n2` triggers the "clever optimization": seeing itself as lease holder, it overwrites the lease by issuing tx `2`, granting eligibility to `n3` | **Fatal divergence seeded**: log now contains tx `1` (for `n2`) followed by tx `2` (for `n3`) |
| 8 | `n2` crashes | `n2` loses volatile memory |
| 9 | `n2` recovers and replays the log | — |
| 10 | `n2` replays tx `1` and again marks itself eligible to snapshot | `n2` now believes it legitimately holds the lease |
| 11 | `n3` applies tx `1`, sees the lease is not for itself | Ignored |
| 12 | `n3` applies tx `2` and marks itself eligible to snapshot | **Invariant violated: both `n2` and `n3` simultaneously believe they are eligible to take a snapshot!** |

A reader might ask: why didn't `n2` immediately apply tx `2` after step 10 and realize the lease had been reassigned to `n3`? Helwer sharply dismantles that patch-minded instinct: **remember that in Paxos, secondaries may lag arbitrarily far behind the primary in receiving and applying transactions.** Even if you patched local log replay to drain known entries first, TLC would effortlessly produce a slightly longer counterexample where the network delivers tx `1` to recovering `n2` before delivering tx `2`—and dual snapshotting recurs.

The actual fix was minimal: **delete Rule 3 altogether** (let a former secondary's orphaned lease expire via the normal timeout path). Once Rule 3 was removed, TLC passed across all interleavings of the finite model.

Helwer adds a striking reflection: the two concerns that had worried him most before writing the spec turned out to be only tangentially related to the real bug—what broke the protocol was the "obvious optimization" his intuition had trusted completely. He also carefully notes the verification boundary: finite model checking is not an unbounded mathematical proof across arbitrary cluster sizes and log lengths (which would require TLAPS), yet exhaustive exploration of all event interleavings already delivered high engineering confidence.

## 5. Spec to Implementation: Why Skipping Refinement Proofs Can Pay Off

Whenever engineers hear about TLA⁺, their first question is almost always: "How do you guarantee the production C++/C#/Rust implementation faithfully matches the TLA⁺ spec?"

Helwer offers a counterintuitive industrial perspective: **giving up an airtight mechanized refinement proof between spec and code is often precisely where TLA⁺ achieves its highest ROI.**

- **Real-world barriers to end-to-end code verification**: SPARK Ada remains confined to niche safety-critical domains, and Dafny rarely leaves research circles; even Rust's mainstream adoption of memory-safety proofs succeeded only by hiding formal reasoning quietly inside the type system without mentioning "formal proofs" (he notes ongoing Rust community RFC efforts toward SPARK-like contracts).
- **Ambiguity—not code transcription—is what slows engineering down**: For seasoned engineers, translating an unambiguous formal specification into production code is straightforward. What truly stalls coding is realizing halfway through an implementation that an unhandled corner case exists, or agonizing over whether a comparison should be `<` or `<=`. Once every branch has been compressed into crisp TLA⁺ logic and exhaustively model-checked, implementation proceeds with virtually zero hesitation.

Helwer recalls that coding and testing this snapshot coordination feature was the smoothest engineering experience of his career—modifying a core distributed system with unprecedented confidence, taking only a few days of actual coding and less than a month end-to-end from design and modeling through production deployment.

## 6. Engineering Takeaways for Reverse-Modeling Legacy Systems

1. **Slicing atop an existing substrate's contract is the key to tractable model size**: Facing a 5-node Paxos cluster and an in-memory tree store, Helwer refused to model RSL voting or tree structures; treating Paxos's replicated-log and secondary-lag semantics as an assumed base let him focus squarely on 5 high-level events and 2 safety invariants.
2. **"Clever little optimizations" are the #1 suspect for breaking invariants**: Human intuition chronically underestimates how early-preemption or reuse shortcuts interact with crashes, log replays, and message lag. Deleting an unnecessary optimization to preserve a minimal core beats piling patches onto counterexamples.
3. **Where intuition worries is rarely where the protocol actually breaks**: Helwer's pre-modeling fear (recursive snapshot rehydration) was not the root cause; the 12-step counterexample nailed the Rule 3 shortcut he had considered safe. Closing the full lifecycle (grant, failover, crash, replay, lag) inside the model is what exposes blind spots.
4. **Lightweight specs earn their keep by eliminating implementation-time ambiguity**: You do not need a machine-checked refinement chain linking TLA⁺ to C#/C++ to justify modeling; compressing distributed interactions into unambiguous logic and sweeping out 12-step corner cases before coding yielded far stronger reliability than unit testing alone inside a sub-month schedule.
