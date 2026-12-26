# Understanding SIP Through Model Checking and Comparing Alloy vs. SPIN: Vertical Single-Lifecycle Slicing of a Giant Protocol

> Author: Pamela Zave
> Source: *Understanding SIP through Model-Checking*, *Principles, Systems and Applications of IP Telecommunications (IPTComm 2008)*, LNCS 5310, pp. 256–279 (2008), DOI: `10.1007/978-3-540-89054-6_13`; companion reflection: *A Practical Comparison of Alloy and Spin*, *Formal Aspects of Computing* 27(2), pp. 239–253 (2015), DOI: `10.1007/s00165-014-0302-2`
> Type: Technical reading notes (original copyright belongs to the author/publisher)

These notes combine two representative works by Pamela Zave on industrial telecom protocol modeling and lightweight formal-methods tooling: *Understanding SIP through Model-Checking* (IPTComm 2008) and *A Practical Comparison of Alloy and Spin* (*Formal Aspects of Computing*, 2015).

Confronted with the sprawling Session Initiation Protocol (SIP) standard scattered across dozens of IETF RFCs, the first paper demonstrates slicing vertically along a **single complete lifecycle**—the INVITE dialog and its offer/answer media negotiation—closed in Promela/SPIN with explicit environment drivers and bounded channels, uncovering five standards-level race and underspecification bugs. Drawing on her real-world modeling experience across both SIP and Chord, the second paper systematically contrasts declarative relational modeling (Alloy) with operational explicit-state model checking (SPIN) across abstraction style, state representation, safety/liveness checking, and engineering leverage.

Together, the two papers answer three concrete questions:
- How to choose a clean slice boundary inside hundreds of pages of fragmented natural-language industrial protocol standards;
- How non-FIFO (UDP) versus FIFO (TCP) transport-channel environment assumptions decisively govern protocol complexity and race vulnerabilities;
- When to choose Alloy versus SPIN—and how they complement each other—when analyzing topological invariants versus concurrent message interleavings.

## 1. Confronting Hundreds of RFC Pages: Vertical Slicing Along a Single Complete Lifecycle

SIP is the core signaling protocol for internet voice and multimedia (VoIP/VoLTE), anchored by RFC 3261 and layered with hundreds of pages of incremental extensions—SDP offer/answer media negotiation (RFC 3264), reliable provisional responses `PRACK` (RFC 3262), early-dialog updates `UPDATE` (RFC 3311), plus authentication, proxy routing, forking, header syntax, and low-level retransmission timers.

Zave notes that despite SIP's massive documentation, its behavioral state-transition rules are **fragmented, informal, and riddled with dark corners**. Slicing horizontally by RFC document or code module would drown the model in header parsing, routing, and fields. Instead, she performs a textbook **single-lifecycle vertical slice**:

- **Slice scope**: strictly one **INVITE dialog lifecycle** between two user agents (UAC and UAS):
  1. Initial `INVITE` and provisional responses establishing an early dialog;
  2. Confirmation via `200 OK` and `ACK`;
  3. Mid-dialog media renegotiation via `re-INVITE`, `PRACK`, and `UPDATE`;
  4. Dialog teardown via `BYE` or failure responses.
- **Aggressively excluded periphery**: all header fields, authentication flows, concrete SDP media payloads, proxy routing chains, and low-level retransmission timers that do not affect dialog or offer/answer transitions are stripped out, retaining only abstract message types and minimal control flags (such as `reInvited`, `reInviteBuffered`, and `relProvBuffered` tracking pending re-invites and buffered reliable provisional responses).
- **Closure via explicit channels and nondeterministic stimuli**: rather than modeling real upper-layer applications, each user agent is driven nondeterministically by Promela branches (freely triggering media updates, answers, or hangups), while the network between them is modeled explicitly as **bounded message channels**, forming a self-contained, exhaustively checkable closed concurrency model.

## 2. Controlled Channel-Environment Experiment: Five Standards Bugs Under Non-FIFO Reordering

Because SIP allows deployment over both unordered transports (UDP or multiple concurrent connections) and ordered transports (a single TCP connection), Zave builds two contrasting channel environment models in Promela:

| Channel Model | Physical Transport Analog | Promela Channel Encoding | Verification Outcome |
|---|---|---|---|
| Base non-FIFO model | UDP / multiple independent connections | Separate bounded queues per message type in each direction, permitting same-direction overtaking/reordering | Exposes all 5 standards-level flaws; forces fragile message-buffering workarounds |
| Strict FIFO model | Single TCP connection carrying the dialog | One FIFO channel per direction; same-direction messages arrive strictly in order | Problems 1–4 vanish automatically; state space shrinks substantially |

Exhaustive SPIN exploration of the closed non-FIFO model immediately exposed **five standards-level protocol flaws** buried across the interacting RFCs:

### 1. Problems 1–3: Same-Direction Reordering Desynchronizes Offer/Answer State

Under non-FIFO channels, control messages, early reliable provisional responses (`relProv`), `PRACK` acknowledgments, or subsequent requests sent by the same endpoint can overtake one another. The receiver lands in unexpected state combinations for which the RFCs define no handling, desynchronizing the two sides' offer/answer phase and creating anomalies such as late acknowledgments.

### 2. Problem 4: Cross-Direction Glare (`UPDATE` / `re-INVITE` / `ACK` / `relProv` Collisions)

Messages traveling in opposite directions collide in flight (glare)—for example, an `UPDATE` crossing an incoming `ACK`, `re-INVITE`, or reliable provisional response `relProv`.

While SIP provides a `491 Request Pending` backoff mechanism when two `re-INVITE` or `UPDATE` requests collide, **`relProv` colliding with `UPDATE` breaks that mechanism completely**: because `relProv` is a *response* rather than a request, SIP has no rejection code for it! To prevent deadlock or corrupted media state, both model and implementations are forced into awkward ad-hoc patches (such as decreeing `relProv` wins while buffering the colliding message in extra state). Zave further traces Problem 4's deeper cause back to non-FIFO reordering.

### 3. Problem 5: Semantic Gaps at Extension Intersections

Where core dialog methods (`INVITE`, `re-INVITE`, `200 OK`, `ACK`, `BYE`) overlap with later extensions (`PRACK`, `UPDATE`) across the transition from early to confirmed dialogs, independent prose RFCs leave logical seams specifying no valid transition under delayed or overlapping concurrent transactions.

### Key Engineering Takeaway

Comparing the two channel assumptions delivers a crisp architectural insight: **tightening the transport assumption to a single-TCP FIFO channel eliminates Problems 1–4 automatically**, removing fragile upper-layer buffering hacks and drastically shrinking the state space. Zave urges protocol standards bodies to abandon purely incremental prose patches in favor of centralized, state-oriented formal specifications anchored on a clean FIFO reference model.

## 3. Practical Comparison of Alloy and SPIN (2015): Declarative Relational Constraints vs. Operational Execution

Having verified SIP in SPIN and Chord in both Alloy and SPIN, Zave's 2015 *FAC* paper uses Chord—which combines intricate dynamic pointer topology with concurrency—as a shared benchmark to compare the two leading lightweight formal tools:

| Dimension | Alloy (Relational Logic + Bounded SAT Solving) | SPIN / Promela (Process Automata + LTL Explicit Search) |
|---|---|---|
| Core modeling paradigm | **Declarative**: sets, relations, transitive closure, and predicates constraining states and pre/post transitions | **Operational**: concurrent processes, explicit control flow, bounded channels, and imperative assignments |
| Sweet spot | Complex dynamic data structures, pointer graphs, network topologies, and global relational invariants (e.g., Chord) | Multi-process async message interleavings, channel reordering, handshakes, and state-machine deadlocks (e.g., SIP) |
| Safety & counterexample finding | Exceptionally strong; directly finds pathological configurations and single-step invariant counterexamples within a scope without needing reachable paths | Strong, but vulnerable to path-combinatorial explosion; on Chord even $n=5$ with restricted concurrency resists exhaustion |
| Liveness & infinite traces | Weaker; natively snapshot/induction-oriented, requiring decomposition into enabling lemmas + manual progress measures | Exceptionally strong; natively compiles LTL to Büchi automata over infinite traces with fairness |
| Modeling effort | Avoids scheduling boilerplate and channel plumbing; stays focused on structural invariants | Requires encoding operations procedurally; heavy algorithmic plumbing for topology-centric protocols |

Zave overturns the common reflex that "verifying a network protocol always means reaching for SPIN":

- When core risk lies in **complex pointer topologies and global structural invariants** (like Chord), declarative Alloy vastly outperforms SPIN for rapid early bug discovery;
- When core risk lies in **multi-party async message interleavings, channel reordering, and temporal liveness** (like SIP), operational SPIN is irreplaceable;
- The two tools are **deep complements rather than rivals**: nail down topological invariants declaratively first, then verify asynchronous interleavings and liveness operationally.

## 4. Methodological Implications for Local Slicing and Closed-World Modeling

These two papers contribute three direct rules for slicing complex legacy systems:

1. **Slice vertically along one complete lifecycle, not horizontally by code directory or spec chapter**: like SIP's INVITE dialog, cover creation, mid-lifecycle transitions, and termination end-to-end—excluding 95% of headers, auth, and proxies while never bisecting a cohesive state machine mid-lifecycle.
2. **Model transport/environment assumptions explicitly and run controlled comparisons**: abstracting the network into bounded channels (non-FIFO vs. FIFO) both uncovers genuine protocol flaws and exposes which protocol complexities exist solely as brittle workarounds for overly loose environment assumptions.
3. **Match the abstraction paradigm to the core hazard**: inspect topology/relational invariants declaratively first, and place message-interleaving / liveness hazards inside bounded-channel trace checkers—avoiding state-space collapse caused by using the wrong abstraction layer.
