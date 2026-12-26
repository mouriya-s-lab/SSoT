# A Unified Framework for Transactional Consistency Models with Atomic Visibility: Abstract Executions, Axiom Hierarchy, and Operational Equivalence

> Authors: Andrea Cerone, Giovanni Bernardi, Alexey Gotsman (IMDEA Software Institute)
> Venue: *26th International Conference on Concurrency Theory (CONCUR 2015)*, LIPIcs Vol. 42, pp. 58–71, DOI: https://doi.org/10.4230/LIPIcs.CONCUR.2015.58
> Type: English reading notes (original copyright remains with the respective authors/publishers)

These notes synthesize the classic CONCUR 2015 paper *"A Framework for Transactional Consistency Models with Atomic Visibility"* by Andrea Cerone, Giovanni Bernardi, and Alexey Gotsman. To achieve high availability and throughput, modern large-scale replicated databases—including geo-distributed cloud stores and mobile databases supporting offline synchronization—commonly abandon classical serialisability in favor of weaker consistency models such as Read Atomic, Causal Consistency, Parallel Snapshot Isolation, Prefix Consistency, and Snapshot Isolation. Historically, however, these models were presented either in informal prose or as operational specifications tightly coupled to concrete replication algorithms, making them hard to compare systematically and harder still to use for verifying client applications. This paper answers four concrete questions: how to borrow the axiomatic style of weak memory models and event structures to build an implementation-independent declarative framework for transactional consistency; how to exploit **atomic visibility**—a property widely shared by modern weakly consistent databases—to lift relations from individual read/write events to **whole-transaction granularity**, dramatically compressing specification complexity; how to characterize and strictly order six mainstream consistency models (and discover new ones) using just a handful of axioms, while deriving exact observational refinement criteria for sound intra-transaction optimizations; and how to prove exact equivalence between these concise declarative axioms and realistic message-passing replication algorithms.

## 1. Abstraction Boundary: Extracting Transaction-Level Relational Algebra from Replicated Databases

### 1.1 Discarding 95% of Implementation Mechanisms and Internal Events

Real distributed transactional databases involve lock tables, multi-version concurrency control (MVCC) version chains, timestamp allocators, write-ahead logs (WALs), buffer pools, asynchronous inter-replica message queues, and commit coordination protocols. Cerone et al. strip away all of these mechanisms, retaining only the external client-database interface: a set of integer-valued objects $\mathrm{Obj} = \{x, y, \dots\}$ and a set of read/write operations $\mathrm{Op} = \{\mathrm{read}(x, n), \mathrm{write}(x, n) \mid x \in \mathrm{Obj}, n \in \mathbb{Z}\}$.

An even more decisive second abstraction comes from assuming **atomic visibility**: all updates made by a transaction across multiple objects become either **entirely visible** or **entirely invisible** to another transaction. Under this assumption, anomalies arise not from torn intra-transaction writes, but from when whole transactions become visible at different replicas. Consequently, rather than densely populating dependency graphs between individual events as in Adya (1999) or weak memory models, the framework requires only two binary relations over **committed transactions**. The paper explicitly demarcates the scope boundaries of this abstraction:

- **Committed transactions only**: Histories contain only committed transactions; the framework does not constrain values read by aborted or ongoing transactions.
- **Models without atomic visibility excluded**: Classical isolation levels such as Read Committed, which allow a transaction to observe a proper subset of another transaction's writes, fall outside this framework.
- **Sessions and mixed consistency deferred**: The CONCUR 2015 framework does not yet include cross-transaction session order or per-transaction selectable isolation levels; the authors note these as natural extensions by layering additional constraints on top of `VIS`/`AR`.

### 1.2 Formal Definitions of Histories and Abstract Executions

The paper defines database behavior via a two-layer mathematical structure (§2):

- **Events and Transactions (Definition 1)**: An event has the form $(\iota, o)$, where $\iota \in \mathrm{EventId}$ is a unique identifier and $o \in \mathrm{Op}$. A transaction $T = (E, \mathrm{po})$ consists of a finite non-empty set of events $E$ equipped with a total program order $\mathrm{po}$. A history $H$ is a (finite or infinite) set of transactions whose event identifiers are pairwise disjoint.
- **Abstract Executions (Definition 2)**: An abstract execution is a triple $A = (H, \mathrm{VIS}, \mathrm{AR})$ that augments a history $H$ with two transaction-level binary relations:
  1. **Visibility** $\mathrm{VIS} \subseteq H \times H$: prefix-finite (every transaction has only finitely many predecessors under the transitive closure) and acyclic. Intuitively, $T \xrightarrow{\mathrm{VIS}} S$ means that transaction $S$ perceives the updates of transaction $T$ (e.g., $T$'s update log has reached the replica executing $S$). Two transactions unrelated by $\mathrm{VIS}$ are concurrent.
  2. **Arbitration** $\mathrm{AR} \subseteq H \times H$: a prefix-finite total order satisfying $\mathrm{AR} \supseteq \mathrm{VIS}$. $T \xrightarrow{\mathrm{AR}} S$ means that object versions written by $S$ supersede those written by $T$ (typically determined by transaction timestamps in implementations). Requiring $\mathrm{AR} \supseteq \mathrm{VIS}$ ensures that a subsequent transaction's writes always supersede historical writes it has observed, so the primary role of $\mathrm{AR}$ is to arbitrate write order among concurrent transactions.

A consistency model is specified by a set of axioms $\Phi$ over abstract executions; the set of histories admitted by the model is defined via existential witnesses:

$$\mathrm{Hist}_\Phi = \{ H \mid \exists \mathrm{VIS}, \mathrm{AR}.\; (H, \mathrm{VIS}, \mathrm{AR}) \models \Phi \}$$

To decouple the axioms completely from intra-transaction event details, the paper introduces two **transaction-level read/write summary judgments** (§3):

- $T \vdash \mathrm{Write}\; x : n$: transaction $T$ writes to $x$, and its **last write** to $x$ in program order $\mathrm{po}$ is $\mathrm{write}(x, n)$.
- $T \vdash \mathrm{Read}\; x : n$: transaction $T$ performs an **external read** of $x$ (a read before any write to $x$ in $T$), and the first such read in $\mathrm{po}$ returns $n$.

## 2. Core Axioms, Six Consistency Models, and the Anomaly Matrix

### 2.1 The Six Foundational Axioms

Using these summary judgments, Figure 2 of the paper characterizes the entire spectrum from Read Atomic to Serialisability with just six first-order axioms:

1. **Internal Consistency (`Int`)**: Sequential semantics hold within each transaction—if a read event $e = (\_, \mathrm{read}(x, n))$ is preceded in $\mathrm{po}$ by another read or write on the same object $x$, it must return the value of the most recent preceding operation on $x$ (jointly guaranteeing read-your-writes and repeatable reads).
2. **External Consistency (`Ext`)**: If $T \vdash \mathrm{Read}\; x : n$, let $W = \mathrm{VIS}^{-1}(T) \cap \{S \mid S \vdash \mathrm{Write}\; x : \_ \}$ be the set of transactions visible to $T$ that write to $x$. If $W = \emptyset$, then $n = 0$ (the initial value); otherwise, $n$ equals the final value written to $x$ by $\max_{\mathrm{AR}}(W)$. `Ext` simultaneously encodes **no dirty reads** (uncommitted transactions are absent from $H$, and only final writes are exposed) and **atomic visibility** (whole transactions enter $\mathrm{VIS}^{-1}(T)$ atomically).
3. **Transitive Visibility (`TransVis`)**: $\mathrm{VIS}$ is transitive ($\mathrm{VIS}; \mathrm{VIS} \subseteq \mathrm{VIS}$).
4. **Prefix Visibility (`Prefix`)**: $\mathrm{AR}; \mathrm{VIS} \subseteq \mathrm{VIS}$—if $T$ observes $S$, then $T$ must also observe every transaction preceding $S$ in $\mathrm{AR}$ (since $\mathrm{AR} \supseteq \mathrm{VIS}$, `Prefix` is strictly stronger than `TransVis`).
5. **No Write Conflicts (`NoConflict`)**: For any two distinct transactions $T \neq S$ writing to the same object $x$, either $T \xrightarrow{\mathrm{VIS}} S$ or $S \xrightarrow{\mathrm{VIS}} T$ (disallowing concurrent write-write conflicts).
6. **Total Visibility (`TotalVis`)**: $\mathrm{VIS}$ is a total order (combined with $\mathrm{AR} \supseteq \mathrm{VIS}$, this is equivalent to $\mathrm{VIS} = \mathrm{AR}$).

### 2.2 Consistency Model Axioms and Anomaly Matrix

Layering different subsets of these axioms atop the Read Atomic baseline (`Int` + `Ext`) yields unified declarative definitions for six established models and draws exact boundaries across five classic anomalies (Figures 1 and 3):

| Model | Axiom Set | Fractured reads | Causality violation | Lost update | Long fork | Write skew |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **RA** (Read Atomic) | `Int`, `Ext` | Forbidden | Allowed | Allowed | Allowed | Allowed |
| **CC** (Causal Consistency) | `Int`, `Ext`, `TransVis` | Forbidden | Forbidden | Allowed | Allowed | Allowed |
| **PSI** (Parallel Snapshot Isolation) | `Int`, `Ext`, `TransVis`, `NoConflict` | Forbidden | Forbidden | Forbidden | Allowed | Allowed |
| **PC** (Prefix Consistency) | `Int`, `Ext`, `Prefix` | Forbidden | Forbidden | Allowed | Forbidden | Allowed |
| **SI** (Snapshot Isolation) | `Int`, `Ext`, `Prefix`, `NoConflict` | Forbidden | Forbidden | Forbidden | Forbidden | Allowed |
| **SER** (Serialisability) | `Int`, `Ext`, `TotalVis` | Forbidden | Forbidden | Forbidden | Forbidden | Forbidden |

In Figure 3, minimal counterexamples capture each of the five anomalies and directly establish the strict partial-order inclusion hierarchy (Proposition 3): $\mathrm{RA} \subset \mathrm{CC} \subset \mathrm{PC} \subset \mathrm{SI} \subset \mathrm{SER}$ and $\mathrm{CC} \subset \mathrm{PSI} \subset \mathrm{SI}$ (with `PSI` and `PC` incomparable):

- **Fractured reads**: $T_1$ writes mutual friendship links for Alice and Bob, while $T_2$ reads only one direction—directly ruled out by `Ext`.
- **Causality violation**: $T_1$ posts $x=\mathrm{post}$, $T_2$ reads $x=\mathrm{post}$ and writes comment $y=\mathrm{comment}$, and $T_3$ observes $T_2$ without observing $T_1$ (seeing the comment without the original post)—ruled out by `TransVis`.
- **Lost update**: Two concurrent deposit transactions each read balance $0$ and write $50$ and $25$ respectively—allowed by RA/CC/PC due to the absence of write-write coordination, and ruled out by `NoConflict`.
- **Long fork**: Concurrent transactions $T_1$ (writing $x=\mathrm{post}_1$) and $T_2$ (writing $y=\mathrm{post}_2$) are observed asymmetrically by $T_3$ (seeing only $T_1$) and $T_4$ (seeing only $T_2$)—observers perceive concurrent updates taking effect in divergent orders; allowed by CC and PSI, and ruled out by `Prefix`.
- **Write skew**: Two accounts start at $60$ each; $T_1$ and $T_2$ both check that total balance $> 100$ and withdraw $100$ from `acct1` and `acct2` respectively, leaving a negative total balance—since their write sets are disjoint, both `NoConflict` and `Prefix` allow it; only `TotalVis` (SER) forbids it.

### 2.3 Newly Exposed Models and the Narrow Design Trade-Off Band

Because the specification collapses into a small set of orthogonal axioms, gaps in the design space become immediately visible: the authors note that prior literature lacked the combination `RA + NoConflict`, which they name **Update Atomic**. Update Atomic prevents lost updates without incurring the metadata and tracking overhead of Causal Consistency (`TransVis`), making it particularly attractive in hybrid schemes with Read Atomic where developers enable `NoConflict` only on critical transactions.

At the same time, the table lays bare the **narrow trade-off band** of distributed databases: both RA and CC can be implemented coordination-free, preserving high availability across network partitions; adding `NoConflict` (entering PSI/SI) to prevent lost updates immediately necessitates cross-replica commit coordination; and stepping from SI to SER merely strengthens `Prefix + NoConflict` to `TotalVis`, yet forces the system to eliminate asynchronous propagation lag at a steep throughput cost.

## 3. Atomic Visibility and Intra-Transaction Observational Refinement

To demonstrate the meta-theoretical power of lifting relations to whole-transaction granularity, the end of §3 borrows testing preorders from process algebra to define transaction-level **observational refinement**, characterizing exactly which internal optimizations a database may safely perform on a transaction without violating an external consistency model $\Phi$ (Theorem 4).

Let a context $X = (H \cup \{[\;]\}, \mathrm{VIS}, \mathrm{AR})$ be an abstract execution containing a transaction hole $[\;]$, and let $X[T]$ denote filling the hole with transaction $T$. We write $T_1 \sqsubseteq_\Phi T_2$ if for every context $X$, $X[T_1] \models \Phi \implies X[T_2] \models \Phi$. For two transactions $T_1, T_2$ satisfying `Int`, Theorem 4 establishes necessary and sufficient conditions that uncover **surprisingly subtle differences across models**:

- **$\Phi = \mathrm{RA}$**: $T_2$ may not read additional objects or change read values relative to $T_1$ (though it may read fewer objects), and $T_1$ and $T_2$ must have identical final write summaries ($T_1 \vdash \mathrm{Write}\; x : n \iff T_2 \vdash \mathrm{Write}\; x : n$).
- **$\Phi \in \{\mathrm{CC}, \mathrm{PC}, \mathrm{SER}\}$**: Two additional freedoms related to "read-then-write-same-value" become sound—if $T_1$ reads $x=n$ and writes back the same value $n$, $T_2$ may omit that redundant write; conversely, if $T_1$ reads $x=n$ without writing $x$, $T_2$ may safely synthesize a write $x=n$ without invalidating reads in any surrounding context.
- **$\Phi \in \{\mathrm{SI}, \mathrm{PSI}\}$**: On top of the CC conditions, refinement must additionally require $\neg(T_1 \vdash \mathrm{Write}\; x : n) \implies \neg(T_2 \vdash \mathrm{Write}\; x : n)$. The reason is that `NoConflict` is sensitive to write sets: synthesizing a same-value write for a read-only object expands the write set, which can trigger previously absent write-write conflicts and invalidate contexts.

## 4. Operational Equivalence: Grounding the Axioms in Replication Algorithms

Axiomatic frameworks are concise, but how do we ensure they faithfully correspond to industrial replicated databases? In §4, the authors construct an idealized multi-replica message-passing algorithm modeled after real systems (such as RAMP, COPS, GSP, and Walter/PSI) and prove exact equivalence with the axiomatic models (Theorem 6).

### 4.1 Base Operational State Machine for Read Atomic

The system consists of an unbounded set of replicas $\mathrm{RId} = \{r_0, r_1, \dots\}$ (supporting dynamic replica creation) and a pool of in-flight messages $M \in \mathrm{LogSet}$. Each replica maintains state $(D, l)$, where $D$ is the set of committed or received transaction logs at that replica (each entry having the form $t : \rho$ with a globally unique timestamp $t \in \mathbb{N}$ and update sequence $\rho$), and $l$ is either the update buffer of a locally executing transaction or $\mathrm{idle}$. Executing transactions serially at each individual replica causes no loss of generality, because every anomaly induced by single-replica concurrency is already reproduced by asynchronous inter-replica propagation.

The six transition rules in Figure 4 (`Start`, `Write`, `Read`, `Abort`, `Commit`, `Receive`) capture the minimal operational machinery:
- `Read` evaluates $\mathrm{lastval}(x, D \cup \{\infty : \rho\})$, consulting the local buffer $\rho$ first and otherwise returning the value from the highest-timestamp log in $D$ that writes $x$—naturally guaranteeing that each transaction observes a replica snapshot from its start with repeatable reads.
- `Commit` picks a globally unique timestamp $t$ strictly greater than all timestamps currently in local $D$, and atomically adds the complete log entry $t : \rho$ to both local $D$ and the global message pool $M$—single-message packaging enforces atomic visibility, and $t > t'$ corresponds to $\mathrm{AR} \supseteq \mathrm{VIS}$.
- `Receive` incorporates a complete log entry from $M$ into $D$ only when the replica is `idle`.

### 4.2 Exact Correspondence Between Communication Constraints and Axioms

For stronger models, the paper leaves local read/write transitions untouched and instead imposes four abstract distributed communication constraints on concrete execution traces $C = (E, \prec)$ (Figure 5), proving $\mathrm{history}(\mathrm{ConcExec}_\Phi) = \mathrm{Hist}_\Phi$ in Theorem 6:

| Concrete Execution Constraint | Meaning (Abstracted Distributed Protocol Mechanism) | Corresponding Declarative Axiom | Models |
| :--- | :--- | :--- | :--- |
| None | Replicas commit freely; messages arrive asynchronously in arbitrary order | `Int`, `Ext` | RA |
| `CausalDeliv` | Replicas deliver transaction logs in causal order | `TransVis` | CC, PSI |
| `MonTS` + `TotalDeliv` | Commit timestamps agree with commit order; a replica's snapshot at transaction start is closed under smaller timestamps (e.g., a central sequencer broadcasting in timestamp order) | `Prefix` | PC, SI |
| `ConflictCheck` | Before committing a transaction that modifies $x$, a replica must have received all previously committed logs from other replicas that modify $x$ (commit-time conflict detection, triggering `Abort` on failure) | `NoConflict` | PSI, SI |

Beyond validating the axioms, this equivalence proof clarifies the division of labor between abstraction layers: operational specifications feel concrete to systems engineers, yet require tracking per-replica logs, in-flight message pools, and vast interleaving spaces; declarative axioms distill all underlying protocol machinery into local constraints on `VIS` and `AR`, making application-level correctness reasoning tractable.

## 5. Takeaways for Formal Modeling Boundaries

Cerone et al.'s work offers a clear abstraction template for formally modeling database transactional semantics:

1. **Decouple pure value/relational algebra from implementation state machines**: When defining transaction isolation contracts, resist stuffing MVCC version chains, undo buffers, timestamp allocators, or message queues into the top-level specification. Extract observable transactional semantics first as a pure relational algebra free of runtime bindings (such as `VIS`/`AR` and transaction read/write summaries), then bridge to lower-level operational models via equivalence or refinement.
2. **Expose architectural trade-offs explicitly through single-axiom deltas**: RA, CC, PSI, PC, SI, and SER often differ by just a single axiom (such as `NoConflict` or `Prefix`), yet those deltas correspond to sharply different availability, latency, and anomaly envelopes. Formal specifications earn their keep by making subtle boundaries explicit—such as SI allowing write skew, or Update Atomic trading causality for lost-update prevention—rather than obscuring them behind vague "strong vs. weak consistency" labels.
3. **State abstraction assumptions and exclusions honestly**: The paper achieves remarkable axiomatic conciseness by assuming atomic visibility and restricting scope to committed transactions, while candidly excluding Read Committed and ongoing-transaction semantics. Explicitly documenting *why* a specification is concise and *what* it leaves out is the baseline standard for trustworthy formal modeling.
