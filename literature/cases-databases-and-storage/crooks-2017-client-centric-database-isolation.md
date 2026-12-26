# Seeing Is Believing: A Client-Centric, State-Based Specification of Database Isolation

> Authors: Natacha Crooks, Youer Pu, Lorenzo Alvisi, Allen Clement (UT Austin / Cornell University / Google, Inc.)
> Venue: *Proceedings of the ACM Symposium on Principles of Distributed Computing (PODC '17)*, July 25–27, 2017, pp. 73–82, DOI: https://doi.org/10.1145/3087801.3087802
> Type: English reading notes (original copyright remains with the respective authors/publishers)

These notes synthesize the foundational PODC 2017 paper *"Seeing is Believing: A Client-Centric Specification of Database Isolation"* by Natacha Crooks, Youer Pu, Lorenzo Alvisi, and Allen Clement. To achieve multicore and geo-distributed scalability, commercial databases and distributed stores routinely forego serializability and default to Read Committed or variants of Snapshot Isolation. Yet both academia and industry have long defined isolation levels through **internal operation-history models**—such as ANSI SQL locking phenomena, Bernstein/Adya's direct/start-ordered serialization graphs (DSG/SSG), version orders, or replica timestamp protocols. This forces application developers to reason about internal mechanisms they cannot observe, while allowing implementation artifacts to leak silently into specifications (for instance, multi-version Oracle 12c claims "serializable" based on single-version ANSI phenomena while actually providing only Snapshot Isolation). This paper introduces the first **purely client-centric, state-based formal specification of database isolation**, answering four core questions: how to discard operation histories, dependency graphs, and version orders altogether and equivalently specify nearly all mainstream isolation levels—including Read Committed, which lacks atomic visibility—via "state sequences + Commit Tests"; why a state-based perspective immediately explains anomalies like write skew; what equivalence classes and strict hierarchy emerge among more than a dozen seemingly distinct Snapshot Isolation variants once implementation artifacts are stripped away; and how this client-centric view unlocks implementation freedom to drastically curb slowdown cascades in large-scale data centers.

## 1. Abstraction Boundary: Eliminating Histories, Dependency Graphs, and Internal Mechanisms

### 1.1 Why History-Based Specifications Create a Semantic Gap

In Adya's (1999) classic framework, isolation levels are defined by forbidding cycle phenomena (`G0`, `G1`, `G2`, `G-SI(a)`, `G-SI(b)`) in a direct serialization graph $\mathrm{DSG}(H)$ (read-write, write-write, and write-read conflict edges) or a start-ordered serialization graph $\mathrm{SSG}(H)$ augmented with logical start/commit timestamps. Crooks et al. identify three structural flaws in centering definitions on internal storage operation orders:

1. **Forcing applications to reason about unobservable internals**: Clients interact with storage as a black box and observe only the values returned by read operations; they cannot observe version chains, lock acquisition orders, or internal logical timestamps.
2. **Specifications contaminated by concrete implementations**: Phenomenon lists drafted for single-version lock-based databases break down on multi-version engines; distributed snapshot protocols bake implementation mechanisms such as "single-datacenter total commit order" or "centralized timestamps" directly into specifications, preventing apples-to-apples comparison across protocols.
3. **Obstruction of end-to-end compositional reasoning**: Concepts tied to the internal operations of a particular storage layer do not compose cleanly up the stack into application-level invariants.

Compared with Cerone et al. (CONCUR 2015), who also pursued declarative abstraction, Crooks et al. take two further steps: first, instead of relying on unobservable inter-transaction `VIS`/`AR` relations, they define isolation directly over **system states**, the exact abstraction developers use when writing application invariants; second, they drop the atomic visibility assumption, enabling full coverage of **Read Committed** and **Read Uncommitted**—the most widespread defaults in commercial databases.

### 1.2 State-Based Formal Model and Read States

In §3, the paper models black-box storage as a minimal key-value state transition system:

- **Key-Value States and Transactions**: Storage is defined over keys $K$ and values $V$. Each state $s$ maps every key to a unique value (initially all keys map to $\bot$). Each write is assumed to produce a globally unique value (analogous to S3/Azure ETags or unique version IDs), so every returned value unambiguously identifies its originating write transaction. A transaction $T = (\Sigma_T, \xrightarrow{\mathrm{to}})$ consists of a totally ordered set of read/write operations $\Sigma_T$ ($r(k, v)$ and $w(k, v)$, assuming for simplicity at most one write per key per transaction), with read key set $R_T$ and write key set $W_T$. A real-time oracle $\mathcal{O}$ assigns distinct start and commit timestamps $T.\mathrm{start}$ and $T.\mathrm{commit}$ to every transaction; if $T_1.\mathrm{commit} < T_2.\mathrm{start}$, we write the real-time precedence relation $T_1 <_s T_2$.
- **State Transitions and Executions (Definition 1)**: Applying transaction $T$ to state $s$ yields state $s'$ (written $s \xrightarrow{T} s'$) iff $s'$ differs from $s$ only on keys in $W_T$ and updates each $k \in W_T$ to the value written by $T$. State $s$ is called $T$'s **parent state** ($s_{p,T}$ or $s_p$), the transaction producing state $s$ is denoted $T_s$, and the set of keys whose values differ between $s$ and $s'$ is denoted $\Delta(s, s')$. An **execution** $e = (S_e, \xrightarrow{T \in \mathcal{T}})$ of a set of committed transactions $\mathcal{T}$ is a **totally ordered sequence of states** produced by sequentially applying some permutation of $\mathcal{T}$ starting from the initial state (with $s \xrightarrow{*} s'$ and $s \xrightarrow{+} s'$ denoting zero-or-more and one-or-more transitions, respectively).
- **Read States (Definition 2)**: An execution $e$ does not fix a single state from which each read executes; instead, in the spirit of Kripke possible-worlds semantics, it associates each read operation $o = r(k, v) \in \Sigma_T$ with the set of candidate states consistent with the client's observation (disallowing reads from the future beyond $s_p$, and incorporating read-your-writes by including all states up to $s_p$ if $T$ previously wrote $(k, v)$):

$$\mathrm{RS}_e(o) = \{ s \in S_e \mid s \xrightarrow{*} s_p \land ((k, v) \in s \lor (\exists w(k, v) \in \Sigma_T : w(k, v) \xrightarrow{\mathrm{to}} r(k, v))) \}$$

By convention, the read states of a write operation include all states up to $s_p$. One can show that $\mathrm{RS}_e(o)$ always forms a contiguous subsequence in $e$, whose first and last states are denoted $sf_o$ and $sl_o$. This yields two core predicates:

- **Preread (Definition 3)**: $\mathrm{PREREAD}_e(T) \equiv \forall o \in \Sigma_T : \mathrm{RS}_e(o) \neq \emptyset$ (every read operation has at least one consistent state preceding $T$).
- **Complete State (Definition 4)**: $\mathrm{COMPLETE}_{e,T}(s) \equiv s \in \bigcap_{o \in \Sigma_T} \mathrm{RS}_e(o)$ (all operations in $T$ can simultaneously be explained by the **same** historical state $s$—i.e., reading from a consistent snapshot).

## 2. Commit Tests and Equivalence to Classical Isolation Levels

Under the state-based model, an isolation level $I$ does only two things: it constrains which candidate read states a transaction's operations may read from, and it constrains which states may serve as that transaction's parent state. Both constraints are packaged into a **Commit Test** $\mathrm{CT}_I(T, e)$, yielding a clean necessary and sufficient condition for a system to satisfy isolation level $I$ (Definition 5):

$$\exists e : \forall T \in \mathcal{T} : \mathrm{CT}_I(T, e)$$

### 2.1 Commit Test Summary for Seven Mainstream Isolation Levels

Table 1 of the paper gives exact Commit Tests for seven major isolation levels, and Theorems 1–6 prove full equivalence to Adya's definitions, PSI, and Read Atomic (where $\mathrm{NO\text{-}CONF}_T(s) \equiv \Delta(s, s_p) \cap W_T = \emptyset$; for PSI, direct precedence is defined as $\mathrm{D\text{-}PREC}_e(\hat{T}) = \{T \mid \exists o \in \Sigma_{\hat{T}} : T = T_{sf_o}\} \cup \{T \mid s_T \xrightarrow{+} s_{\hat{T}} \land W_{\hat{T}} \cap W_T \neq \emptyset\}$, written $\blacktriangleright$, with transitive closure $\triangleright$):

| Isolation Level | Commit Test $\mathrm{CT}_I(T, e)$ | Equivalence Theorem |
| :--- | :--- | :--- |
| **Serializability** | $\mathrm{COMPLETE}_{e,T}(s_p)$ | $\equiv \neg G1 \land \neg G2$ (Theorem 1) |
| **Strict Serializability** | $\mathrm{COMPLETE}_{e,T}(s_p) \land \forall T' \in \mathcal{T} : T' <_s T \implies s_{T'} \xrightarrow{*} s_T$ | Adds real-time precedence |
| **Snapshot Isolation (Adya SI)** | $\exists s \in S_e.\; \mathrm{COMPLETE}_{e,T}(s) \land \mathrm{NO\text{-}CONF}_T(s)$ | $\equiv \neg G1 \land \neg G\text{-}SI$ (Theorem 2) |
| **Parallel Snapshot Isolation (PSI)** | $\mathrm{PREREAD}_e(T) \land \forall T' \triangleright T : \forall o \in \Sigma_T : o.k \in W_{T'} \implies s_{T'} \xrightarrow{*} sl_o$ | $\equiv \mathrm{PSI}$ (Theorem 5) |
| **Read Atomic (RA)** | $\forall r_1(k_1, v_1), r_2(k_2, v_2) \in \Sigma_T \land k_2 \in W_{T_{sf_{r_1}}} \implies sf_{r_1} \xrightarrow{*} sf_{r_2}$ | $\equiv \mathrm{RA}$ (Theorem 6) |
| **Read Committed (RC)** | $\mathrm{PREREAD}_e(T)$ | $\equiv \neg G1$ (Theorem 3) |
| **Read Uncommitted (RU)** | $\mathrm{True}$ | $\equiv \neg G0$ (Theorem 4) |

Notably, the Commit Test for **Read Uncommitted collapses to `True`**. The authors candidly explain the boundary behind this counterintuitive fact: traditional database isolation models consider only committed transactions, so a purely black-box client observer cannot distinguish "reading a value written by an aborted transaction" from "reading a value written by a future transaction that has not yet occurred." Rather than a defect of the state-based model, this honestly exposes the expressive limit of the classic "committed transactions only" assumption at the RU level.

### 2.2 Seeing Through Write Skew at a Glance

Comparing rows 1 and 3 of the table makes the gap between Serializability and Snapshot Isolation crystal clear: Serializability requires a transaction to read a complete snapshot from its **parent state $s_p$**, whereas SI requires only **some earlier complete state $s$** such that no intervening transaction between $s$ and $s_p$ modified $T$'s write set $W_T$.

Section 5.1 illustrates this with a joint bank account (Figure 3): Alice and Bob hold checking account $C$ and savings account $S$ with \$30 each under the invariant $C + S \ge 0$, and both concurrently attempt to withdraw \$40. Under Serializability, $T_2$ must read its parent state $s_2$ (reflecting $T_1$'s withdrawal, $C=-10, S=30$) and must abort. Under SI, because $T_1$ writes $C$ and $T_2$ writes $S$ (disjoint write sets, $\Delta(s_1, s_2) \cap W_{T_2} = \emptyset$), both transactions legally read the same stale yet complete state $s_1$ and commit to the invalid final state $s_3$ with $C=-10, S=-10$. Compared to Adya's cryptic formulation ("forbidding cycles in the SSG containing exactly one anti-dependency edge"), the state-based view maps the root cause directly onto a state fork that application developers immediately grasp.

## 3. Stripping Implementation Artifacts: Collapsing and Ordering the Snapshot Isolation Zoo

Over two decades, the literature accumulated a bewildering proliferation of Snapshot Isolation variants—Strong SI, Strong Session SI, Prefix-Consistent SI (PC-SI), ANSI SI, Generalized SI (GSI), Adya SI, PSI, and PL-2+ (Lazy Consistency)—each defined via distinct timestamp assignment schemes, primary-backup replication rules, or per-site snapshot protocols, making direct comparison nearly impossible.

In §5.2, Crooks et al. strip away these implementation shells using the client-centric lens and demonstrate that all snapshot-based isolation guarantees differ along just **three orthogonal dimensions**:

1. **Time semantics**: Whether isolation uses logical ordering or binds to real-time commit ordering ($\mathrm{C\text{-}ORD}(T_{s_p}, T) \equiv T_{s_p}.\mathrm{commit} < T.\mathrm{commit}$ and $T_s <_s T$).
2. **Snapshot recency**: Whether the observed snapshot must include all transactions committed earlier in real time, only preceding transactions within the same session, or may be arbitrarily stale.
3. **State completeness**: Whether a transaction must observe a single complete state (`COMPLETE`), or only a causally consistent view (`CAUS-VIS`: every operation observes writes of its transitive predecessors, though different operations may fall on different states).

From these three axes, Table 2 and Figure 4 establish a strictly linear, decreasing **Snapshot Isolation hierarchy** and prove **three unexpected equivalence theorems spanning a decade of literature** (Theorems 7–10):

| Level (Strongest to Weakest) | Collapsed Equivalent Protocols | Core State Constraint (Table 2 Summary) |
| :--- | :--- | :--- |
| **1. Strong SI** | Strong SI | Respects real-time commit order + exists complete conflict-free state $s$ + $s$ includes all transactions real-time preceding $T$ |
| **2. Strong Session SI** | **Strong Session SI $\equiv$ PC-SI** (Theorem 9) | Respects real-time commit order + exists complete conflict-free state $s$ + $s$ includes all preceding transactions in the same session (prevents intra-session inversion) |
| **3. ANSI SI** | **ANSI SI $\equiv$ GSI** (Theorem 8) | Respects real-time commit order + exists complete conflict-free state $s$ with $T_s <_s T$ (allows stale snapshots) |
| **4. Adya SI** | Adya SI | Drops real-time commit order and $T_s <_s T$ completely; requires only an existing complete conflict-free state $s$ |
| **5. PSI** | **PSI $\equiv$ PL-2+ (Lazy Consistency)** (Theorem 10) | Drops state completeness; requires only `PREREAD` and `CAUS-VIS(e, T)` for all $T' \triangleright T$ |

This taxonomy resolves two long-standing misconceptions. First, GSI—proposed as a more scalable alternative to ANSI SI—is in fact observationally identical to ANSI SI from the client's perspective; likewise, Sovran et al.'s geo-replicated PSI is observationally identical to Adya and Liskov's 1997 Lazy Consistency (PL-2+). Second, both ANSI SI and Strong Session SI smuggle in real-time total commit order (`C-ORD`) and the prohibition against reading transactions committed after start—implementation baggage that forces coordination across unrelated objects and forecloses optimizations like early exposure of uncommitted writes under high contention. Adya SI strips away both clauses at the state layer, preserving the core write-conflict-free snapshot semantics while maximizing implementation flexibility.

## 4. Performance Dividends of the Client-Centric Lens and Model Boundaries

### 4.1 Removing Implementation Artifacts: 175x Fewer Dependencies in PSI and Resilience Against Slowdown Cascades

Section 5.3 presents a striking engineering proof-by-counterexample using PSI. Sovran et al.'s original PSI specification baked "enforce single-site Snapshot Isolation inside each datacenter" directly into its abstract reference code. Consequently, transactions executing inside the same datacenter on completely disjoint keys were forced into a total commit order with artificial dependencies between them; whenever a single partition node slowed down, all artificially dependent transactions stalled from replicating to other sites, triggering large-scale **slowdown cascades**.

Under Crooks et al.'s client-centric state definition, PSI $\equiv$ PL-2+ requires no intra-datacenter total commit order at all—a transaction's dependency set needs to include only the read-write and write-write conflicts genuinely observable to clients. Evaluating this in the asynchronously replicated key-value store **TARDiS** (3-replica local cluster, 10,000 objects under uniform access, 3 reads and 3 writes per transaction), the authors measured that tracking "true" client-observable dependencies reduced per-transaction dependencies by **two orders of magnitude (175x)** compared to the traditional PSI specification. Similarly, Non-Monotonic Snapshot Isolation (NMSI, Ardekani et al.) reduces write-write conflict aborts by logically advancing snapshots, which works precisely because client-centric state equivalence shows that earlier and later snapshots are indistinguishable with respect to the transaction's read set.

### 4.2 Two Explicitly Acknowledged Model Limitations

Section 7 clearly delineates two boundaries of the state-based model:

1. **No constraints on ongoing or aborted transactions**: The model cannot specify **opacity** or virtual world consistency as required in software transactional memory (STM), because database applications are assumed not to trigger irreversible external side effects based on uncommitted data.
2. **Restricted to read/write primitives**: It does not directly capture abstract data types (ADTs) with higher-level semantics and commutativity; the authors suggest bridging high-level operations down to low-level reads and writes via Weikum's multi-level serializability framework.

## 5. Takeaways for Formal Modeling Boundaries

1. **Observer indistinguishability is the litmus test of a bias-free contract**: Treating "whether a black-box client can distinguish two executions by return values" as the sole criterion of isolation semantics aligns directly with the principle of **implementation-bias-free** formal specification. Whenever a database transaction contract mentions lock tables, version numbers, per-site total orders, or internal timestamps, implementation mechanisms have likely leaked into external guarantees.
2. **Implementation details leaked into specifications hurt both clarity and performance**: Hardcoding "intra-site SI total order" into PSI's original definition directly caused 175x superfluous dependencies and slowdown cascade risk. Conversely, anchoring specifications strictly to client-observable state transitions both collapses superficially distinct protocol variants and preserves legal optimization headroom for concurrency control and replication schedulers.
3. **Explicitly document what the model does not promise**: The paper's candid analysis of why Read Uncommitted degenerates to `True` and why ongoing transactions are unconstrained reminds modelers that every abstraction boundary has blind spots; explicitly declaring those blind spots (such as aborted-transaction visibility or high-level ADT commutativity) is far more trustworthy than pretending a model covers everything.
