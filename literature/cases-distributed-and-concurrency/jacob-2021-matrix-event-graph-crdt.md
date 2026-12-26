# Formal Analysis of the Matrix Event Graph Replicated Data Type (MEG): CRDT Convergence, Byzantine Tolerance, and Graph Width Dynamics

> Authors: Florian Jacob, Carolin Beer, Norbert Henze, Hannes Hartenstein (Karlsruhe Institute of Technology, Institute of Telematics & Institute of Stochastics)
> Venue: *IEEE Access*, Vol. 9, pp. 28317–28333, 2021, DOI: https://doi.org/10.1109/ACCESS.2021.3058576 (arXiv preprint: `arXiv:2011.06488`, November 2020)
> Type: English reading notes (original copyright remains with the respective authors/publishers)

These notes synthesize the *IEEE Access* 2021 paper (preprint `arXiv:2011.06488`) *"Analysis of the Matrix Event Graph Replicated Data Type"* by Florian Jacob, Carolin Beer, Norbert Henze, and Hannes Hartenstein. Following their SACMAT 2020 dissection of Matrix's upper-layer access control and state resolution, the same research group performs an even sharper abstraction cut here: stripping away room permission rules, state resolution, server discovery, and client sync entirely, they isolate Matrix's underlying append-only causal event DAG as a standalone replicated data type—the **Matrix Event Graph (MEG)**. Framing the work around the distributed-ledger "Consistency–Decentralization–Scalability" trilemma, the paper answers three foundational theoretical and engineering questions: (1) does MEG strictly constitute a Conflict-free Replicated Data Type (CRDT) guaranteeing Strong Eventual Consistency (SEC) across network partitions? (2) when relaxing the failure model from fail-silent to adversarial Byzantine behavior (fail-silent-arbitrary) and comparing against Matrix's real broadcast protocol, which ideal assumptions can be dropped and which real-world gaps break SEC? (3) when malicious forking and high concurrency force implementations to cap the maximum number of parent pointers per event at a constant $d$, does MEG's "width" (number of forward extremities $u$) diverge over time or self-stabilize rapidly?

## 1. Clean Decoupling: Formalizing MEG as an Operation-Based CRDT

### 1.1 Abstract Object and Operations

MEG is an append-only, weakly connected directed acyclic graph with a unique root (**rooted DAG**): each vertex $(e, w)$ pairs an event $e$ with a unique identifier $w$, and each directed edge $((e, w), (e_p, w_p))$ points to a causal predecessor (encoding Lamport's happened-before relation in reverse so historical vertices remain immutable). Vertices with no incoming edges—the active causal frontier—are called **forward extremities**. Concurrent writes fork the graph (increasing forward extremities), while subsequent events observing multiple branches merge them by referencing multiple forward extremities as parents (reducing forward extremities).

Using the operation-based CRDT formalism $(S, s_0, q, t, u, P)$ of Shapiro et al. and Preguiça, Listing 1 specifies MEG completely in roughly twenty lines of pseudocode:

- **State and initial state**: $S = (V, E)$ with $E \subseteq V \times V$; initial state $s_0 = (\{(e_0, w_0)\}, \emptyset)$ containing only the unique root.
- **Query operations $q$**: `lookup(w)` (vertex membership), `hasChild((e, w))`, `getExtremities()` (all vertices without children, $L$), and `getState()`.
- **Single update operation `add`**, split into two phases:
  1. **Generator ($t$)**: Executes side-effect-free at the source replica, reads local forward extremities $L = \mathrm{getExtremities}()$, generates unique ID $w = \mathrm{unique}()$, and broadcasts the operation triple $(e, L, w)$.
  2. **Effector ($u$)**: Executes at every replica (including the source) guarded by **delivery precondition** $P : \forall (e_p, w_p) \in L : \mathrm{lookup}(w_p)$ ($P$ only defers execution; it never aborts). Once $P$ holds, it applies pure set union: $V \leftarrow V \cup \{(e, w)\}$ and $E \leftarrow E \cup \{((e, w), (e_p, w_p)) \mid (e_p, w_p) \in L\}$.

### 1.2 Topology Preservation and Proof of Strong Eventual Consistency (SEC)

General graph CRDTs often struggle to preserve strict topological invariants under concurrent updates, yet two inductive lemmas prove MEG inherently preserves its rooted-DAG structure (§5.2):
- **Lemma 1**: At every instant after initialization, MEG has at least one forward extremity ($|L| > 0$).
- **Lemma 2**: Under arbitrary concurrent operation sequences, MEG always preserves all three properties of a **rooted DAG**—(i) unique root, (ii) acyclicity, and (iii) weak connectivity (since each `add` introduces only outgoing edges from a fresh vertex to existing vertices, it can never form cycles, isolated vertices, or a second root).

Under standard CRDT assumptions (fail-silent faults + Causal Order Reliable Broadcast), three lemmas establish SEC (§5.3):
- **Lemma 3 (Monotonicity of $P$)**: Because MEG is grow-only, once an operation satisfies $P$ in state $s$, it remains satisfied in every subsequent state $s'$.
- **Lemma 4 (Universal commutativity)**: Any two `add` effectors satisfying $P$ perform pure set unions over vertices and edges; by commutativity of set union, $s \bullet u_i \bullet u_j \equiv s \bullet u_j \bullet u_i$, unconditionally guaranteeing **Strong Convergence**.
- **Lemma 5 (Immediate satisfaction and termination)**: Under causal-order broadcast, all parent vertices have already arrived when a new event is delivered, so $P$ holds immediately; paired with loop-free, recursion-free code, this yields **Eventual Delivery** and **Termination**.

## 2. Reality Check: Relaxing Communication Assumptions and the $n > f$ Byzantine Boundary

The standard CRDT assumptions ("fail-silent + Causal Order Reliable Broadcast") are far stronger than real internet federation. Section 6 strips away ideal assumptions one by one, uncovering both MEG's rare Byzantine resilience and the exact gap keeping real-world Matrix from unconditionally achieving SEC.

### 2.1 Dropping Causal Order and Deduplication Assumptions (§6.1)

Because Lemma 4 shows that **all MEG operations commute pairwise**, Strong Convergence does not require any message ordering from the network layer. Dropping Causal Delivery merely requires replicas to buffer out-of-order events whose precondition $P$ is not yet satisfied; as long as the underlying broadcast provides **Validity** and **Agreement** (all missing parent events eventually arrive), $P$ eventually becomes true and SEC still holds. Furthermore, since every vertex carries a unique ID $w$ and outgoing edges are fixed at creation, checking vertex existence in the effector makes updates idempotent, dropping the "No Duplication" requirement as well.

### 2.2 Byzantine Environments ($n > f$) and Natural Immunity to Equivocation (§6.2)

Relaxing the failure model to **fail-silent-arbitrary**—allowing up to $f < n$ arbitrarily malicious Byzantine participants among $n$ replicas (so even a single honest node works standalone, and any honest pair remains eventually mutually reachable)—the authors evaluate Zhao et al.'s three-part threat model:

1. **Membership service attacks**: Fixed known replica sets are assumed here; dynamic membership attacks are scoped as an orthogonal external concern.
2. **Malicious update injection**: A replica-boundary Reference Monitor filters malformed operations with two cryptographic primitives—a **collision-resistant hash** over event contents to derive unique ID $w$ (eliminating duplicate/colliding ID attacks) and **asymmetric signatures with PKI** for origin and integrity authentication (dropping the broadcast's "No Creation" property). Malicious nodes referencing non-existent or ancient non-extremity vertices create **performance and verification overhead, but cannot violate MEG's data-structure correctness**.
3. **Tolerance to broadcast equivocation**: In classical Byzantine reliable broadcast, preventing a malicious sender from sending conflicting messages to different honest peers (**equivocation**) is expensive. In MEG, absent hash collisions, two conflicting updates emitted by a Byzantine replica necessarily receive distinct event IDs; by CRDT conflict-freedom and commutativity, every honest replica simply **accepts both updates**—semantically reducing a Byzantine equivocation attack to two ordinary nodes each emitting an independent update and crashing. Hence MEG maintains Strong Convergence for all $n > f$ without solving Byzantine consensus.

### 2.3 Real-World Matrix's Missing Link: The "Constant Progress" Assumption and Broadcast Gap

Measuring real Matrix against this model produces a sharp verdict: **real-world Matrix does not unconditionally satisfy SEC.** Matrix federates via unicast **best-effort broadcast**, which fails to satisfy Reliable Broadcast Agreement even under benign fail-silent faults. Matrix attempts to compensate via **backfilling**—fetching missing parent events on demand when a newly arriving event references unknown parents.

This reactive repair hides a brittle assumption: **constant progress** (a continuous stream of new events arriving to trigger missing-parent detection). If a room falls silent, previously dropped or partially delivered events remain permanently unsynchronized, directly violating Agreement and Eventual Delivery (as seen in Synapse's real-world split-recovery stall, issue #2528). The authors recommend replacing unicast with a scalable **gossip protocol** that periodically advertises each replica's current forward extremities to trigger backfilling proactively, attaining probabilistic Agreement and SEC even in quiet rooms.

## 3. Scalability and Graph-Width Dynamics Under Concurrent/Malicious Forking (Markov Chain Analysis)

### 3.1 Why Replicas Cannot Reference All Forward Extremities: Introducing the Parent Cap $d$

In the idealized model, every `add` references all locally known forward extremities, immediately collapsing graph width to 1. In practice, network partitions or adversarial forking can inflate forward extremities $u$ arbitrarily, and malicious replicas can craft events carrying huge parent lists or pointing deep into history; because upper-layer Reference Monitors (notably State Resolution) incur heavy validation cost per parent, unbounded parent fan-in causes severe performance degradation and resource amplification (as in Synapse's infamous forward-extremity pile-up, issue #1760).

Implementations therefore cap each new event at at most $d$ parents (selecting $d$ forward extremities uniformly at random when $u > d$). This poses a non-trivial stochastic question: **when $k$ replicas concurrently and independently pick $d$ random parents per round, does graph width $u$ diverge or converge rapidly?**

### 3.2 Urn Model, Space-Inhomogeneous Random Walk, and Exact Analytical Solution (Theorem 1)

Section 7 models a worst-case synchronous concurrent round model ($k > d > 1$): each round has two phases—first, $k$ replicas concurrently emit 1 event each, independently sampling and "eliminating" $d$ forward extremities (with possible overlap across replicas); second, all replicas synchronize, adding $k$ fresh forward extremities. This maps exactly onto a classical **red-and-black-ball urn model**:

- An urn starts with $u$ red balls (existing forward extremities); in $k$ independent draws, each draw samples $d$ balls without replacement, paints drawn red balls black, and returns them to the urn.
- Letting $R_{d,k}(u)$ denote the total number of red balls painted black after $k$ draws (total extremities eliminated in the round), the graph width $U_n$ after round $n$ satisfies the recurrence:

$$U_0 = u_0,\qquad U_{n+1} = U_n + k - R_{d,k}(U_n)$$

$(U_n)_{n \in \mathbb{N}_0}$ forms a **time-homogeneous Markov chain** on $\mathbb{N}^+$ (equivalently a **space-inhomogeneous random walk**). After removing the transient interval $[0, k-1]$, the remaining state space is irreducible and aperiodic (proving positive recurrence formally is left as an open problem). In Theorem 1 (proved inductively via the hypergeometric distribution $\mathrm{Hyp}(d, u-r, r)$ in Appendix A), the authors derive exact closed-form expressions for $R_{d,k}(u)$:

- **Expected eliminated extremities (Theorem 1a)**: Letting $p = \frac{u - d}{u}$ be the survival probability of a red ball in a single draw,

$$E(R_{d,k}(u)) = d \cdot \frac{1 - p^k}{1 - p},\qquad k \ge 1$$

- **Variance and exact distribution recurrence (Theorem 1b, 1c)**: The paper also derives the exact closed-form variance $V(R_{d,k}(u))$ (in terms of $v = \frac{d(u-d)}{u^2(u-1)}$ and $w = \frac{(u-d)(u-d-1)}{u(u-1)}$) and a hypergeometric convolution recurrence for the full distribution.

### 3.3 Near-Optimal Convergence, Diminishing Returns, and the Self-Stabilization Conjecture

Evaluating Theorem 1 across representative $(k, d)$ regimes (Figures 4–5) yields three directly actionable engineering findings (§7.3):

1. **Tight variance and near-optimal convergence**: Regardless of starting width $u_0$ (even $u_0 = 100k$), whenever $u$ is large, replica draws barely overlap and $E(U_{n+1})$ plunges almost linearly with slope $k(1 - d)$; as $u$ approaches $k$, overlap rises and the trajectory settles smoothly into a **stable fixed point very close to $k$** with very low standard deviation—virtually matching the theoretical lower bound ($k$ concurrent writers must create at least $k$ new extremities per round).
2. **Sharp diminishing returns on parent cap $d$**: For $u \gg kd$, rounds to convergence scale roughly as $\frac{1}{d - 1}$. Increasing $d$ from $2$ to $3$ yields the largest speedup, whereas increasing beyond $d = 6$ to $10$ provides negligible gains. This mathematically validates Synapse's heuristic choice of $d = 5$ (scaling up to $k/10^3$; implemented as 5 latest + 5 random = 10 parents, plus emitting dummy events when extremities exceed 10).
3. **Self-Stabilization Conjecture**: The authors conjecture that for all $k, d$ and arbitrary extreme initial widths $u_0$, the Markov chain converges rapidly to a steady state near $k$—meaning that after partitions or transient faults pile up massive forks, normal synchronous operation automatically heals graph width back to steady state as if the fault never occurred.

## 4. Takeaways for Formal Modeling Boundaries

1. **Separate underlying causal-graph algebra cleanly from broadcast and state-resolution layers**: Lifting MEG out of Matrix's sprawling protocol enabled a ~20-line operation-based CRDT spec to prove rooted-DAG preservation, Strong Convergence, and Byzantine equivocation tolerance. This exemplifies the gold-standard split in distributed protocol modeling: pure set-union causal DAGs belong in a stateless/algebraic theory layer, while broadcast reliability, backfilling, parent caps, and access control belong in separate behavioral and contract layers.
2. **A CRDT data structure never automatically implies system-level SEC**: The paper's sharpest warning sits in §6.2—even when MEG is algebraically 100% strongly convergent and tolerates $n > f$ Byzantine equivocation, a real-world best-effort unicast + passive backfill layer that violates Agreement and relies on "constant progress" still leaves the live system permanently diverged. Verifying **environmental assumptions against reality** is a first-class obligation, never an afterthought.
3. **Safety invariants do not guard against resource-amplification liveness hazards**: A Byzantine replica emitting valid events pointing at ancient vertices or artificially widening the DAG violates neither MEG's rooted-DAG topology nor Strong Convergence, yet cripples upper-layer Reference Monitor performance. Safety verification alone is insufficient; quantitative or bounded analyses of fan-in caps $d$, width contraction dynamics, and amplification budgets (as in §7) are essential companions.
