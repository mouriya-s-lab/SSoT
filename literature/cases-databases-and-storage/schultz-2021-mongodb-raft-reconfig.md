# Formal TLA+ Modeling and TLAPS Machine-Checked Safety Proof of MongoDB's Dynamic Reconfiguration Protocol (MongoRaftReconfig)

> Authors: William Schultz, Ian Dardik, Stavros Tripakis
> Venue: arXiv:2109.11987v2 (ACM SIGPLAN CPP ’22, December 2021 / January 2022), https://arxiv.org/abs/2109.11987
> Type: English reading notes (original copyright remains with the respective authors/publishers)

These notes synthesize the ACM SIGPLAN CPP ’22 paper (preprint arXiv:2109.11987v2) *"Formal Verification of a Distributed Dynamic Reconfiguration Protocol"* by William Schultz, Ian Dardik, and Stavros Tripakis. MongoDB's replica-set replication engine derives from the Raft consensus protocol. To support dynamically adding and removing replica-set members without upending its existing replication architecture, MongoDB designed and deployed a **logless** dynamic reconfiguration protocol, `MongoRaftReconfig`, completely decoupling configuration changes from the main database operations log (oplog). Prior work (Schultz et al., OPODIS 2021/2022) provided a TLA+ specification, bounded TLC model checking, and a manual prose safety proof; this paper goes further, presenting the first formal inductive invariant (`MRRInd`) and the first machine-checked TLAPS safety proof (`LeaderCompleteness` and `StateMachineSafety`) for a Raft-family dynamic reconfiguration protocol. It answers four concrete questions: how `MongoRaftReconfig` orthogonally slices configuration management from primary log replication inside a massive legacy database engine using just 7 state variables and 8 actions; how logless configurations maintain cross-configuration safety via the `(configTerm, configVersion)` order; how TLC's probabilistic counterexample-driven checking helped iteratively construct a 20-conjunct inductive invariant in 1–2 person-months; and what engineering cost and trade-offs come with upgrading bounded model checking into an unbounded machine-checked TLAPS proof.

## 1. Legacy Replication Context and Dynamic Reconfiguration Verification Pitfalls

Modern fault-tolerant distributed stores rely on replicated state machines, and production environments with routine node failures require safely replacing failed servers and adjusting replica-set membership—**dynamic reconfiguration**. Yet across consensus research, dynamic reconfiguration is notoriously error-prone:

- **Historical consensus reconfiguration bugs**: When Raft was first published in 2014, its dynamic reconfiguration algorithm came with neither a formal specification nor a rigorous proof; in 2015, a serious safety bug was discovered in its single-server membership change protocol (Ongaro, 2015). Likewise, the authors note later in the paper that EPaxos—despite shipping with a TLA+ spec and a manual safety proof—was found years later to have a safety flaw (Sutra, 2020).
- **MongoDB's existing replica-set architecture**: MongoDB deploys document databases as replica sets—a consensus group of servers `Server = {s1, s2, ..., sn}` containing one Primary and several Secondaries. Its static replication protocol (called `MongoStaticRaft` in the paper) adapts Raft with extensions: the Primary accepts client writes and appends them to an ordered operations log (**oplog**) with monotonically increasing per-node timestamps; Secondaries pull and replay the oplog in order; once the Primary confirms that enough nodes have replicated a current-term entry, it marks the entry committed and durable.
- **Logless reconfiguration off the textbook path**: Rather than embedding configuration changes inside the main operation log as standard Raft does, `MongoRaftReconfig` layers a **logless** configuration management protocol atop `MongoStaticRaft`, keeping reconfiguration fully decoupled from the database oplog. Each server persistently stores only a single current configuration triple $(m, v, t)$:
  - $m \in 2^{\text{Server}}$: the set of member servers;
  - $v \in \mathbb{N}$: configuration version (`configVersion`);
  - $t \in \mathbb{N}$: configuration term (`configTerm`).
  Configurations are totally ordered by $(v, t)$, **comparing `term` first and `version` second**. Any server may install a configuration newer than its local one; only a Primary may execute a client reconfiguration request to update its local configuration.

## 2. Aggressive TLA+ Abstraction: Anatomy of `MongoRaftReconfig.tla`

Excluding comments, the entire `MongoRaftReconfig.tla` specification is only **359 lines of TLA+**. The authors deliberately keep the specification at a very high level of abstraction—omitting the WiredTiger storage engine, document/BSON operations, wire message frames, RPC timeouts, and heartbeat threads. In practice, this high abstraction level both communicates the protocol's core safety mechanism clearly and keeps automated checking and mechanized proving tractable.

### 2.1 Only 7 Core State Variables

The type predicate `TypeOK` defines the full state space, cleanly partitioned into log/consensus state and logless configuration state:

| Group | State Variable | Type Definition | Semantics |
| :--- | :--- | :--- | :--- |
| Log & Commit Plane | `log` | `[Server -> Seq(Nat)]` | Per-server log sequence (storing only entry terms; business payloads omitted) |
| Log & Commit Plane | `committed` | `SUBSET (Nat \X Nat)` | Global set of committed entries represented as `(index, term)` pairs |
| Term & Role Plane | `term` (written `currentTerm` in init) | `[Server -> Nat]` | Current logical term of each server |
| Term & Role Plane | `state` | `[Server -> {Primary, Secondary}]` | Server role (omits intermediate `Candidate` state; leader election is atomic) |
| Logless Config Plane | `config` | `[Server -> SUBSET Server]` | Current member set $m$ held by each server |
| Logless Config Plane | `configVersion` | `[Server -> Nat]` | Current configuration version $v$ on each server |
| Logless Config Plane | `configTerm` | `[Server -> Nat]` | Current configuration term $t$ on each server |

In `MRRInit`, every server starts with an empty log, `committed = {}`, term 0, role `Secondary`, `configVersion = 1`, `configTerm = 0`, and the same non-empty initial member set `initConfig`.

### 2.2 Orthogonal Split of the 8 Actions

The next-state relation `MRRNext` is a disjunction of 8 actions (with `Quorums(m)` denoting all majority subsets of member set $m$), splitting naturally into two halves:

- **Log replication plane (4 actions, conceptually decoupled from reconfiguration)**:
  - `ClientRequest(s)`: Primary appends a new log entry.
  - `GetEntries(s, t)`: Replicates log entries between servers.
  - `RollbackEntries(s, t)`: Rolls back conflicting log entries.
  - `CommitEntry(s, Q)`: Commits an entry acknowledged by quorum `Q \in Quorums(config[s])`.
- **Configuration and election plane (4 actions)**:
  - `Reconfig(s, m)`: Primary `s` initiates reconfiguration to a new member set `m`.
  - `SendConfig(s, t)`: Propagates configuration from server `s` to server `t` (modeled directly as state transfer without explicit message queues).
  - `BecomeLeader(s, Q)`: Server `s` wins election as Primary with voting quorum `Q`.
  - `UpdateTerms(s, t)`: Propagates a higher term from `s` to `t`.

The complete system specification has standard TLA+ form `MRRSpec == MRRInit /\ [][MRRNext]_vars`, with top-level next-state relation:

```tla
MRRNext ==
  \E s, t \in Server :
    \E Q \in Quorums(config[s]) :
      \/ ClientRequest(s)
      \/ GetEntries(s, t)
      \/ RollbackEntries(s, t)
      \/ CommitEntry(s, Q)
      \/ SendConfig(s, t)
      \/ Reconfig(s, m)
      \/ BecomeLeader(s, Q)
      \/ UpdateTerms(s, t)
```

## 3. High-Level Safety Properties and the 20-Conjunct Inductive Invariant `MRRInd`

### 3.1 Two Top-Level Safety Theorems

The paper states and machine-checks two high-level safety invariants (Theorems 3.3 and 3.4):

1. **Leader Completeness (`LeaderCompleteness`)**: If entry `(cindex, cterm)` was committed in term `cterm`, then every Primary `s` in a strictly higher term `term[s] > cterm` contains that entry in its log:
   $$\forall s \in \text{Server}, \forall (cindex, cterm) \in committed : (state[s] = Primary \wedge cterm < term[s]) \Rightarrow InLog(cindex, cterm, s)$$
2. **State Machine Safety (`StateMachineSafety`)**: If two committed entries occupy the same log index, their terms (and thus contents) must be identical:
   $$\forall (ind_i, t_i), (ind_j, t_j) \in committed : (ind_i = ind_j) \Rightarrow (t_i = t_j)$$

### 3.2 Modular Layered Structure of `MRRInd`

Proving `MRRSpec => []Inv` for unbounded state spaces requires finding an inductive invariant `Ind` satisfying initiation (`Init => Ind`), consecution (`Ind /\ Next => Ind'`), and property implication (`Ind => Inv`). Remarkably, the authors discovered that a **single inductive invariant `MRRInd`** suffices to establish both `LeaderCompleteness` and `StateMachineSafety`.

Spanning **140 lines of TLA+** across **20 top-level conjuncts**, `MRRInd` exhibits a clean layered architecture:

| Group | Count | Core Conjuncts | Role in the Safety Proof |
| :--- | :--- | :--- | :--- |
| $T$ | 1 | `TypeOK` | Foundational state typing required in untyped TLA+ |
| $E_1$ | 6 | `ElectionSafety`, `PrimaryConfigTermEqualToCurrentTerm`, `ConfigVersionAndTermUnique`, `PrimaryInTermContainsNewestConfigOfTerm`, `ActiveConfigsOverlap`, `ActiveConfigsSafeAtTerms` | Together with `TypeOK`, forms a self-contained inductive invariant establishing **election safety**, quorum overlap across active configs, and `(configTerm, configVersion)` uniqueness |
| $L_1$ | 3 | `LogEntryInTermImpliesConfigInTerm`, `PrimaryHasEntriesItCreated`, `LogMatching` | Establishes Raft-style **log matching** and anchors log entry terms to configuration terms |
| $L_2$ | 3 | `PrimaryTermAtLeastAsLargeAsLogTerms`, `TermsOfEntriesGrowMonotonically`, `UniformLogEntriesInTerm` | Auxiliary log bounds (Primary term domination and monotonic log terms) |
| $C_1$ | 2 | `CommittedEntryIndexesAreNonZero`, `CommittedTermMatchesEntry` | Basic structural facts about committed entry indices and matching terms |
| $C_2$ | 4 | `LeaderCompleteness`, `LogsLaterThanCommittedMustHaveCommitted`, `ActiveConfigsOverlapWithCommittedEntry`, `NewerConfigsDisableCommitsInOlderTerm` | **The keystone of the proof**: couples dynamic configurations with committed entries—establishing that newer configs disable commits in older terms and active configs intersect committed-entry quorums—closing `LeaderCompleteness` |
| $N$ | 1 | `ConfigsNonEmpty` | Guarantees all configurations are non-empty |

### 3.3 Discovering the Inductive Invariant via Probabilistic TLC Checking

Constructing such an inductive invariant is far from mechanical; it took the team roughly **1–2 person-months**. They applied Leslie Lamport's (2018) methodology: **using the explicit-state model checker TLC to probabilistically test candidate inductive invariants**.

Specifically, TLC randomly samples states $s$ satisfying `Ind` in a finite model instance and searches for a valid one-step transition $s \to t$ where $t$ violates `Ind` (a **counterexample to induction**, CTI). Each CTI immediately pinpoints where the candidate invariant is too weak and which auxiliary conjunct must be added. While finite-instance probabilistic checking does not constitute a formal proof, it proved remarkably effective in practice: **once `MRRInd` converged under TLC CTI checking, zero errors were found in `MRRInd` during the subsequent months of rigorous TLAPS machine-checked proving.**

The authors also candidly note that TLC counterexamples only help repair a candidate invariant—they do not synthesize one from scratch. Initial formulation still depends heavily on protocol intuition and divide-and-conquer staging (locking down `ElectionSafety` and `LogMatching` sub-invariants first before tackling the hardest config-commit coupling group $C_2$).

## 4. TLAPS Machine-Checked Proof Engineering: Decomposition, Effort Ledger, and Tooling Friction

### 4.1 Matrix Decomposition: $8 \times 20 = 160$ Inductiveness Subgoals

The hardest part of proving `MRRInd` inductive is the consecution obligation `MRRInd /\ MRRNext => MRRInd'`. Rather than attacking it monolithically, the authors decomposed it orthogonally along two axes:

1. Split by the 20 conjuncts of `MRRInd` into 20 independent goals: `MRRInd /\ MRRNext => I_j'`.
2. Split each goal across the 8 actions of `MRRNext`, yielding $8 \times 20 = 160$ localized proof obligations: `MRRInd /\ A_k => I_j'`.

This decomposition allowed engineers to focus on one localized obligation at a time while building reusable lemma libraries (`Lib.tla`, `BasicQuorumsLib.tla`, `LeaderCompletenessLib.tla`). Because `LeaderCompleteness` is already a conjunct of `MRRInd`, Lemma 5.2 follows directly. Proving `MRRInd => StateMachineSafety` (Lemma 5.3) uses an auxiliary lemma `CommitsAreLogEntries` (every committed entry exists in some server's log), then proceeds by contradiction assuming two distinct committed entries `c1` and `c2` at the same index: their terms must differ, and in both symmetric cases (`c1.term > c2.term` and `c1.term < c2.term`), `LogsLaterThanCommittedMustHaveCommitted` yields a contradiction.

### 4.2 Real Cost Accounting and Comparison with Verdi

The paper transparently reports full engineering costs, providing rare ground truth for evaluating the ROI of industrial formal verification:

| Metric | `MongoRaftReconfig` (This Paper, TLA+ / TLAPS) | Static Raft (Verdi / Coq, Woos et al. 2016) |
| :--- | :--- | :--- |
| Verification Scope | Abstract `MongoRaftReconfig` protocol with dynamic reconfiguration | Static Raft only (no dynamic reconfiguration), with extracted executable code |
| Spec / Proof Size | **3,189 lines** of TLA+ total (359-line protocol spec, 140-line inductive invariant) | ~**50,000 lines** of Coq |
| Theorems & Invariants | **3** top-level theorems, **78** lemmas, **20** invariant conjuncts | **90** invariants |
| Engineering Effort | **1–2 person-months** for inductive invariant + **4 person-months** for TLAPS proof (**5–6 person-months** total) | ~**18 person-months** |
| Full Proof-Check Time | ~**38 minutes** (2020 MacBook Air, 8-core Apple M1) | — |

The authors carefully caution against simplistic raw-number comparisons with Verdi: their TLA+ specification operates at a higher level of abstraction and does not aim to extract executable implementation code directly.

### 4.3 Two Practical TLAPS Friction Points

While praising TLAPS's readable hierarchical proof structure, the authors highlight two concrete pain points:

1. **Opaque leaf-proof failures**: When backend provers (Z3, Isabelle, Zenon) fail to discharge a leaf obligation, TLAPS cannot distinguish whether the statement is *actually false* or *true but too hard for the backend solver without further manual decomposition*.
2. **Awkward standard-library induction over sequence indices**: TLA+ sequences are 1-indexed ($\mathbb{N} \setminus \{0\}$), whereas the standard `NaturalsInduction.tla` library targets $\mathbb{N}$, forcing the authors to adapt and supplement custom sequence-domain induction lemmas.

## 5. Engineering Takeaways for Reverse-Modeling Legacy Systems

1. **Slice legacy protocols along orthogonal control planes and couple them with a minimal version order**: Facing a replication engine with deep legacy constraints, MongoDB avoided forcing textbook "config-in-oplog" onto its codebase; instead, both spec and implementation cleanly separate the **data replication plane** (`log`/`committed` + 4 log actions) from the **logless configuration plane** (`config`/`configVersion`/`configTerm` + 4 config/election actions), coupling them solely through the `(configTerm, configVersion)` order and cross-configuration quorum intersection predicates (group `C2`).
2. **Differentiate the ROI of bounded model checking vs. unbounded mechanized proofs**: A 359-line spec plus bounded TLC checking rapidly catches fatal split-brain flaws during design; pushing all the way to an unbounded TLAPS proof costs an additional 5–6 person-months and 3,189 lines of proof. Industrial teams should tier verification investment by risk: most fast-moving modules achieve the lion's share of value from bounded checking or TLC probabilistic CTI checking, whereas foundational consensus protocols whose manual proofs have historically failed (Raft 2015, EPaxos 2020) justify full machine-checked proofs.
3. **The greatest side benefit of writing an inductive invariant is truly understanding why the protocol is safe**: Unlike black-box automated checking, manually decomposing the 20 conjuncts (`E1`, `L1`, `C2`, etc.) forces teams to make every implicit safety assumption explicit (such as why newer configs disable commits in older terms), establishing durable architectural guardrails for future production optimizations.
