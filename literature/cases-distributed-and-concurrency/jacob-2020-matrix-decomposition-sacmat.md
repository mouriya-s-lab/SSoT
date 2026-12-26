# Matrix Decomposition: Analyzing Decentralized Access Control on Transaction-Based DAGs Without Finality

> Authors: Florian Jacob, Luca Becker, Jan Grashöfer, Hannes Hartenstein (Karlsruhe Institute of Technology, Institute of Telematics)
> Venue: *Proceedings of the 25th ACM Symposium on Access Control Models and Technologies (SACMAT '20)*, June 10–12, 2020, pp. 81–92, DOI: https://doi.org/10.1145/3381991.3395399
> Type: English reading notes (original copyright remains with the respective authors/publishers)

These notes synthesize the ACM SACMAT 2020 paper *"Matrix Decomposition: Analysis of an Access Control Approach on Transaction-based DAGs without Finality"* by Florian Jacob, Luca Becker, Jan Grashöfer, and Hannes Hartenstein. As institutions such as the French government and Mozilla adopted Matrix as a decentralized secure communication fabric, its unconventional access-control architecture demanded systematic evaluation. Rather than linear algebra, "Matrix Decomposition" refers to architecturally dissecting the Matrix middleware to answer three core questions: (1) where does Matrix sit within the taxonomy of distributed systems and distributed ledgers? (2) are its exceedingly weak underlying guarantees sufficient to support sound decentralized access control? (3) which access-control security gaps must be closed before deploying Matrix in mission-critical environments? Stripping away network transport, end-to-end encryption, and server storage internals, the paper models Matrix as **Level- and Attribute-Based Access Control (LeABAC)** paired with deterministic read-time state resolution over a **Transaction-based DAG (TDAG) without finality or global consensus**. Using this model, the authors uncover four real vulnerabilities across the Matrix specification and its reference implementation Synapse, exposing two overarching threat classes: specification flaws and cross-implementation semantic divergence.

## 1. Architectural Decomposition and Pruning Boundary: Finality-Free TDAGs and Two-Step Analysis

### 1.1 Scope Pruning and Four-Layer Architectural Abstraction

Matrix is a federated, topic-oriented (room-oriented) publish-subscribe middleware with history and state tracking. Because each topic forms an independent federation with no protocol-level cross-topic interaction, the paper scopes analysis to a **single topic (room)**—discarding HTTP federation transport, P2P broadcast topology, client APIs, media attachments, Synapse database schemas, and end-to-end encryption (E2EE)—and retains only the four layers governing authorization semantics (Figure 1):

1. **Transaction Store**: An append-only ledger supporting only appending new transactions and querying historical transactions.
2. **Conflict Resolution**: Reads concurrent attribute transactions from the Transaction Store, deterministically linearizes the partial causal graph into a total order, and exposes the resolved current attribute view as the sole policy information point.
3. **Reference Monitor**: Mediates every transaction append and attribute query, enforcing access-control policies using attributes supplied by Conflict Resolution.
4. **Application Interface**: Exposes a history-aware pub-sub API to users, translating messages and state changes into **message transactions** and **attribute transactions**, respectively.

### 1.2 Three Minimal Guarantees of a TDAG and the DCS Triangle Trade-Off

The paper classifies Matrix as a specialized Distributed Ledger Technology (DLT)—a **Transaction-based DAG (TDAG)**. Unlike blockchains that batch transactions into a totally ordered linear chain of blocks, a TDAG identifies immutable individual transactions by cryptographic hash and links each new transaction directly to its predecessors (reverse pointers encoding Lamport's "happened-before" relation, corresponding to Matrix's `prev_events`), relaxing global total order into a partial order.

Within the distributed-ledger **DCS triangle (Decentralization, Consistency, Scalability)**, Matrix explicitly sacrifices global consensus and finality to maximize decentralization and partition availability. Its underlying Transaction Store provides only three extremely weak guarantees (§2.2):

- **Causal partial order only**: New transactions order themselves only relative to locally known causal predecessors, forking concurrently with unsynchronized remote transactions.
- **Eventual consistency only**: During network partitions, replicas extend independent causal chains; once reconnected, new transactions merge the graph by referencing leaf nodes from multiple chains.
- **No finality**: Partition duration is unbounded, delayed transactions are never discarded, and replicas must accept valid transactions referencing arbitrary historical vertices at any time—no portion of the DAG can ever be declared finalized.

### 1.3 Two-Step Progressive Analysis and Security Goal

To separate the semantic challenges of weak guarantees from the adversarial challenges of decentralized multi-node deployment, the paper conducts a two-step analysis (§2.3):
- **Step 1 (§3)**: Assume all three core layers are hosted by a single **Trusted Third Party (TTP)** while deliberately preserving the weak guarantees (malicious subjects may attach transactions to arbitrary older `happened_before` vertices), isolating how to design access control and conflict resolution over a finality-free partial order.
- **Step 2 (§4)**: Decentralize all three layers across sovereign Homeservers and require that—even in the presence of arbitrarily many Byzantine replicas—every honest participant's observations and authorization decisions remain equivalent to the Step 1 TTP model.

## 2. Access Control Model: LeBAC and LeABAC

### 2.1 LeBAC: Trading Lattice Generality for Total-Order Conflict Resolution

Under the TTP abstraction, the authors distill Matrix's core permission model into **LeBAC (Level-based Access Control, §3.1)**—a **simplified Biba Lattice-Based Access Control (LBAC) model without Information Flow Control (IFC)**. Its entities are Subjects, Subscriptions, Topics, Levels, and TransactionTypes:

- **Core constraint—`Levels` must be totally ordered**: Unlike LBAC or Hierarchical RBAC (HRBAC), which allow partially ordered role lattices, LeBAC forces all permission levels into a single total chain (Matrix Power Levels), where higher levels strictly inherit all privileges of lower levels. While less expressive than LBAC/RBAC (unable to model mutually incomparable roles), **total comparability is the critical fulcrum allowing Conflict Resolution to decide "who outranks whom" across concurrent forks**.
- **Self-administrative model and privilege-flow guardrails**: The topic creator sends a predecessor-less `creator` transaction granting omnipotent authority until the initial `permissions` map (`Type → Level`) is set; thereafter, ordinary operations and administrative changes share the same attribute-transaction mechanism. The Reference Monitor enforces three privilege-flow invariants: (1) modifying another subject's subscription attributes requires the issuer's level to be **strictly greater** than the target's; (2) no subject may assign any level higher than its own (preventing privilege escalation); and (3) no subject may raise the required level of any transaction type above its own level (preventing peers from stripping each other's privileges).

### 2.2 LeABAC: Extending Expressiveness with Attributes and State Transitions

To compensate for LeBAC's single total order, Matrix layers Attribute-Based Access Control (ABAC) rules on top to form **LeABAC (§3.1.4)**: enumerated subscription states (`subscribed`, `unsubscribed`, `invited`, `banned`) with restricted state transitions (e.g., a `banned` subject cannot self-transition back to `subscribed`), plus topic attributes such as default levels, join rules (public/invite-only), history visibility, and Server ACLs. These additions broaden policy expressiveness while keeping Conflict Resolution fundamentally anchored in LeBAC's total level order.

## 3. Read-Time Conflict Resolution: State Resolution v2 and Finality-Free Dilemmas

Unlike databases that resolve conflicts at **write time** via concurrency control, Matrix resolves conflicts at **read time** (computing a consistent attribute state from ledger history whenever a new transaction merges independent causal branches). The conflict resolution function must simultaneously be **deterministic (a pure function of the DAG alone), secure (blocking privilege-withdrawal evasion), predictable, and efficient** (§3.2).

### 3.1 Seven-Step State Resolution Algorithm (Room v2 / MSC1442)

To prevent a lower-privileged attacker from evading demotion/revocation by forking the DAG prior to an administrator's demotion event and merging the fork later (**withdrawal evasion**), Matrix State Resolution v2 uses a **two-phase separated replay** (§3.2.1) to merge states from $n$ causally independent chains into a single attribute set:

1. **Per-chain reduction**: Reduce each causal chain to the latest attribute transaction for each attribute type.
2. **Partition unconflicted attributes**: Any attribute type whose value agrees across all $n$ chains is placed directly into the resolved result and removed from further resolution; all others form the potentially conflicted set.
3. **Isolate revocation-relevant transactions**: Extract all policy/authorization attribute transactions capable of revoking privileges (`level`, `permissions`, and LeABAC control attributes) along with their causally preceding authorization ancestors.
4. **Topological sort of control transactions (Phase 1)**: Topologically sort control transactions according to transitive causal order; break concurrent ties deterministically by selecting the smaller (earlier-executed) transaction via:
   - **(a) higher sender permission level** at the relevant point;
   - **(b) earlier `sender_timestamp`**;
   - **(c) smaller transaction hash**.
5. **Iterative authorization replay (Phase 1)**: Sequentially replay the linearized control transactions onto the unconflicted state, re-running §3.1 authorization checks at each step and ignoring unauthorized transactions.
6. **Topological sort of remaining conflicted transactions (Phase 2)**: Topologically sort remaining conflicted attribute transactions by causal order; because all potential revocations have already taken effect in Phase 1, concurrent ties ignore permission levels and break solely by **(a) earlier `sender_timestamp` → (b) smaller hash**.
7. **Iterative authorization replay (Phase 2)**: Sequentially authorize and apply remaining transactions atop the state produced by Step 5, discarding any that fail.

The paper highlights three subtle design mechanisms and trade-offs inside this algorithm:
- **Forgeable timestamps and countermeasures**: Because `sender_timestamp` is self-reported, a malicious node can set a maximal value to sort last and overwrite peers; however, Step 4 prioritizes higher-level honest demotions over timestamps, and as soon as an honest node emits a transaction referencing the malicious event, causal order overrides timestamps.
- **Soft failure (§3.2.2)**: Without finality, a revoked attacker can always attach ordinary message transactions onto ancient historical vertices (where the attacker was legitimately authorized), and the system cannot distinguish malicious backdating from long-running network partitions. Matrix introduces a third state between accept and reject—if a transaction is valid at its old causal attachment point yet invalid under the merged current state across all leaves, it is marked *soft-failed*: retained in the DAG for future state resolution, but neither delivered to clients nor chosen as a causal predecessor by new transactions, dulling the incentive for backdating attacks.
- **"Proof of permission" optimization and the Authorization DAG (`auth_events`, §3.2.3)**: To avoid retaining the entire historical causal graph, real Matrix attaches explicit references to the policy transactions authorizing each event (`auth_events`, termed *proof of permission* in the paper) and executes state resolution over the recursively spanned **Authorization DAG** rather than the full `prev_events` causal DAG. While drastically reducing storage/compute overhead and enabling history pruning, discarding full causal order introduces a new hazard absent from the base model: unconflicted transactions can be inadvertently overwritten, forcing the actual algorithm to append a final pass re-applying the unconflicted set.

## 4. Decentralized Deployment, Byzantine Resilience, and Four Real Vulnerabilities

### 4.1 Quorum-Free Independent Reference Monitors and Byzantine Resilience

In the decentralized architecture (§4.1, Figure 5), every Homeserver subscribed to a topic maintains its own TDAG replica and locally executes identical Conflict Resolution and Reference Monitor logic. When creating a new event, Matrix bounds parent fan-in (selecting the 5 leaves farthest from `creator` plus 5 randomly chosen closer leaves) and broadcasts to all servers in the topic, recursively backfilling missing predecessors by hash.

The paper arrives at a counterintuitive Byzantine result (§4.2.1): classical BFT consensus and blockchains impose fault thresholds on malicious participants (such as $f < n/3$), yet Matrix **uses no voting, no quorums, and no majority rule**—each honest server adjudicates independently from its local TDAG and Reference Monitor. Consequently, provided honest servers remain mutually reachable, honest nodes still converge to a consistent DAG and enforce consistent access control even if *every other server* in the topic is Byzantine. However, this ideal holds only under three implicit assumptions: (1) whenever two conflicting subjects clash, the higher-privileged one is honest (a design axiom); (2) all honest servers run semantically identical policy and conflict-resolution implementations; and (3) no adversarial input can bypass policy/resolution rules to escalate privileges or invert higher-level precedence.

### 4.2 Two Threat Classes and Four Responsibly Disclosed Vulnerabilities

The authors divide real-world threats cleanly into **Class 1 (flaws in the policy specification itself, exploitable even under a TTP)** and **Class 2 (behavioral divergence across implementations, causing some servers to accept events others reject—triggering permanent blockchain-style "hard forks" that shatter eventual consistency)**, reporting four real vulnerabilities discovered in the Matrix spec and Synapse (§4.2.2):

| ID | Vulnerability | Threat Class | Consequence & Remediation |
| :--- | :--- | :--- | :--- |
| **a)** | Spec restricts wire integers to $[-2^{53}+1, 2^{53}-1]$, but Synapse lacked validation and accepted 64-bit signed integers | Class 2 | Attacker sends out-of-range `level` or timestamp, permanently splitting Synapse from spec-compliant implementations (targeted for Room v7) |
| **b)** | Authorization rule for notification-highlight permissions omitted the general invariant "cannot raise required level above sender's own level" | Class 1 + Class 2 | Peer users could strip each other's notification rights; Synapse independently blocked it while compliant implementations allowed it, creating a secondary Class 2 split (fixed in Room v6) |
| **c)** | Spec left `happened_before` parent count limits and selection rules unspecified, whereas Synapse hard-rejected events with >20 parents | Class 2 | Attacker creates >20 leaves to induce compliant servers into emitting valid events rejected by Synapse, stalling sync and breaking eventual consistency (retroactive fix planned for Room v7) |
| **d)** | Server ACLs allowed banning an entire server without checking that the issuer outranks all affected users on that server | Class 1 (and potential Class 2) | Lower-privileged users could ban the Homeserver hosting higher-privileged administrators (mitigated in Synapse by defaulting ACL edits to admins only) |

From these findings, §4.2.3 distills **four core security properties** required of any TDAG access-control and conflict-resolution mechanism: (1) deterministic and dependent solely on DAG contents; (2) privileges never appear out of thin air and trace back to valid grantors; (3) conflicts strictly favor higher privilege levels (with deterministic same-level tie-breaking); and (4) revocations always take precedence over concurrent lower-privileged usage. The authors strongly urge **formalizing authorization policies and conflict resolution in a formal calculus**—both to formally verify security properties (eliminating Class 1 flaws) and to serve as a single source of truth for generating or validating multi-language implementations (eliminating Class 2 split-brain divergences).

## 5. Takeaways for Formal Modeling Boundaries

1. **Extract core conflict adjudication as pure graph algebra free of networking and storage**: This paper demonstrates how to decompose a federated messaging system into "weakly guaranteed TDAG store + pure-function state resolution + local Reference Monitor." The entire authorization and state-resolution semantics can be formally verified inside a single-node TTP abstraction without coupling HTTP transport, signature encoding, or database schemas.
2. **Separate architectural trade-offs from logic defects**: Under finality-free network partitions, there is no objectively unique answer to "who wins when two equal admins concurrently demote each other"—Matrix's deterministic total-level + timestamp + hash heuristic is an explicit **architectural compromise (tolerating a "pluralism of opinions" on transient state)**. By contrast, Server ACLs bypassing level hierarchy or spec/implementation mismatches on integer bounds and parent limits are logic bugs that formal specifications must close completely.
3. **Optimization layers can break core-layer invariants**: Optimizing from the full causal DAG to the Authorization DAG (`auth_events`) dramatically reduces historical storage yet introduces the risk of overwriting unconflicted attributes, requiring a patched final pass. Whenever formal modeling incorporates an engineering optimization, one must verify whether the optimized subgraph reduction preserves exact equivalence or opens new anomaly surfaces—a warning starkly vindicated five years later by CVE-2025-49090 in Project Hydra.
