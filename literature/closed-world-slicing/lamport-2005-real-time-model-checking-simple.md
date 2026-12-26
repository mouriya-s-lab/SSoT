# Real-Time Model Checking Is Really Simple: Explicit Time Variables, View Symmetry, and Non-Zeno Checking

> Author: Leslie Lamport
> Source: *Correct Hardware Design and Verification Methods (CHARME 2005)*, LNCS 3725, pp. 162–175 (2005), DOI: `10.1007/11560548_14` (full technical report: Microsoft Research `MSR-TR-2005-30`, *Real Time is Really Simple*)
> Type: Technical reading notes (original copyright belongs to the author/publisher)

These notes summarize Leslie Lamport's CHARME 2005 paper *Real-Time Model Checking is Really Simple*. Challenging the orthodoxy of specialized real-time logics and timed-automata checkers (such as Uppaal), Lamport makes a remarkably counterintuitive yet practical claim: real-time verification needs neither a special real-time language nor a dedicated real-time model checker. Simply add one ordinary state variable `now`, one time-advancing action `Tick`, and ordinary timer variables to a standard discrete concurrency specification, and verify the real-time system directly with ordinary untimed model checkers (TLA+'s TLC, SPIN, or SMV).

The paper answers four core questions:
- How the *explicit-time approach* cleanly expresses lower/upper timing bounds and in-flight message delays in ordinary state machines;
- How *time-translation symmetry* and *view symmetry* collapse the infinite state graph induced by monotonically growing `now` into a finite state graph;
- How an ordinary model checker verifies that a real-time specification is free of Zeno behavior and timelocks (*non-Zeno* checking);
- Where ordinary checkers (TLC/SPIN/SMV) outperform or trail specialized timed tools (Uppaal) on distributed leader election and Fischer's mutual exclusion protocol.

## 1. The Explicit-Time Approach: `now`, Three Timer Idioms, and `Tick`

In Lamport's explicit-time style, time is not a language primitive—it is just a state variable `now` advanced by a dedicated `Tick` action: `now' = now + d` ($d \in \mathbb{R}_{>0}$) for continuous time, or $d = 1$ for discrete time. All timing constraints are encoded using three ordinary timer variable idioms:

| Timer Kind | Effect of `Tick` | Expiration Condition | Behavior Under Time Translation $T_d$ |
|---|---|---|---|
| Countdown timer (`ct`) | Decremented by $d$ | Reaches threshold (e.g., `< 0`) | $T_d(s).ct = s.ct$ (invariant) |
| Count-up timer (`ct`) | Incremented by $d$ | Reaches threshold | $T_d(s).ct = s.ct$ (invariant) |
| Expiration timestamp (`et`) | Unchanged by `Tick` | Comparing `et - now` against threshold | $T_d(s).et = s.et + d$ |

Lower and upper real-time bounds take an unmistakably symmetric form:
- **Lower bound (action $A$ cannot happen earlier than some delay)**: written in $A$'s own enabling guard (e.g., node $n$'s timeout requires `timer[n] < 0`);
- **Upper bound (action $A$ must happen before some deadline)**: written in **`Tick`'s enabling guard**, blocking time from advancing past the deadline.

### Example: `Tick` in Radia Perlman's Distributed Spanning-Tree / Leader Algorithm

To demonstrate the power of high-level specification, Lamport models a simplified failure-free version of Radia Perlman's (1985) distributed spanning-tree / leader-election algorithm (correctness: every node learns the smallest-ID leader within a fixed time bound). Three timing parameters govern the protocol: `Period` (minimum interval between `I'm Leader` broadcasts), `MsgDelay` (maximum in-flight message delivery latency), and `TODelay` (upper bound on timeout reaction delay / clock drift).

Each node holds a countdown timer `timer[n]`, and every message in the in-flight multiset (bag) `msgs` carries a countdown field `ms.rcvTimer`. The continuous-time `Tick` action is:

```tla
Tick == \E d \in {r \in Real : r > 0} :
        /\ \A n \in Node : timer[n] + TODelay >= d
        /\ \A ms \in BagToSet(msgs) : ms.rcvTimer >= d
        /\ now' = now + d
        /\ timer' = [n \in Node |-> timer[n] - d]
        /\ msgs' = LET Updated(ms) == [ms EXCEPT !.rcvTimer = ms.rcvTimer - d]
                   IN BagOfAll(Updated, msgs)
        /\ UNCHANGED <<ldr, dist>>
```

Changing just the first line from `\E d \in {r \in Real : r > 0} :` to `LET d == 1 IN` turns this continuous-time specification directly into a discrete-time specification exhaustively checkable by TLC. The first two conjuncts cleanly enforce every node timeout and every in-flight message deadline without OS timer wheels or timed-automata syntax.

## 2. Folding an Unbounded Clock: Time-Translation Symmetry and View Symmetry

Explicit `now` poses an obvious obstacle: because `now` increases monotonically forever, the reachable state graph of an explicit-state checker would be infinite. Section 3 proves how **view symmetry** solves this cleanly.

Most real-time systems depend only on relative elapsed intervals, not absolute wall time—meaning they satisfy **invariance under time translation**: there exists a family of bijections $T_d$ on states ($T_d(s).\text{now} = s.\text{now} + d$, $T_0(s) = s$, $T_{d+e} = T_d \circ T_e$) satisfying:
- **T1**: `Init` is invariant under every $T_d$, or all initial states share the same value of `now`;
- **T2**: for all states $s, t$ and real $d$, $s \xrightarrow{\text{Next}} t \iff T_d(s) \xrightarrow{\text{Next}} T_d(t)$.

Define $s \sim t \iff \exists d : s = T_d(t)$. Whenever ordinary variables and countdown/count-up timers are $T_d$-invariant and expiration timers shift by $+d$, any timer-based specification is time-translation invariant, and its **time-translation symmetry is exactly equivalent to view symmetry with projection**:

$$\text{View} = \langle v_1, \dots, v_m,\; et_1 - \text{now},\; \dots,\; et_n - \text{now} \rangle$$

where $v_1, \dots, v_m$ are all ordinary variables and countdown/count-up timers, while `now` itself is omitted from `View`. An explicit-state checker such as TLC simply fingerprints each state's `View`, collapsing the infinite absolute clock into a small finite equivalence-class graph $E$ while preserving all symmetric safety and liveness properties.

Even when a property explicitly mentions absolute time (such as `(now > c(n)) => P(n)` in Perlman's algorithm), Lamport's fix is just as simple: let $\Sigma = \max_n c(n)$ and include the capped value `IF now > \Sigma THEN \Sigma + 1 ELSE now` in `View`, bounding the clock cleanly within $[0, \Sigma + 1]$.

## 3. Catching Hidden Specification Cheating: Period $\lambda$ and Non-Zeno Checking

Enforcing upper bounds by guarding `Tick` introduces a notorious modeling trap—**Zeno behavior or timelocks**: if conflicting or overly tight guards on `Tick` stop time from ever advancing past some point, every bug that only surfaces after time progresses is silently hidden, producing a **vacuous pass** on safety invariants!

Let $NZ$ denote the temporal property that `now` grows without bound. A specification $S$ is **nonZeno** iff every finite behavior satisfying $S$ can be extended to an infinite behavior satisfying $S \land NZ$. Because $NZ$ itself is **not** time-translation symmetric (shifting states back to time 0 yields an equivalent behavior where `now` never grows), view symmetry cannot check $NZ$ directly.

Lamport solves this with a finite two-step criterion using time-translation invariance:

1. **Bound the specification's period $\lambda$**: assume every initial state has `now = 0`. For each reachable state $s$, let $\text{LeastTime}(s)$ be the infimum of `now` across all states time-translation equivalent to $s$; the specification's *period* is the supremum of $\text{LeastTime}(s)$ over all reachable states. A period $\le \lambda$ means every distinct behavior appears within the first $\lambda$ time units. During breadth-first exploration of $E$ under view symmetry, the maximum `now` seen in $E$ (or verifying the invariant `now <= \lambda` under symmetry) directly supplies an upper bound $\lambda$.
2. **Verify bounded time progress $NZ_\lambda$**: define $NZ_\lambda$ as "every finite behavior ending in a state with $s.\text{now} \le \lambda$ can be extended to some state with $t.\text{now} \ge \lambda + 1$". Lamport proves that any time-translation-invariant specification with period $\le \lambda$ satisfying $NZ_\lambda$ is guaranteed to be nonZeno.
3. **Check in an LTL model checker**: impose the state constraint `now <= \lambda + 1` (ignoring successors beyond $\lambda + 1$). In an LTL checker like TLC, add appropriate fairness on next-state subactions and check $\Diamond(\text{now} \ge \lambda + 1)$ under `now <= \lambda + 1`. On Perlman's algorithm, non-Zeno checking cost roughly the same order of magnitude as correctness checking (~2× for 3 nodes, nearly equal for 4 nodes).

## 4. Empirical Benchmarks: Untimed Checkers (TLC/SPIN/SMV) vs. Uppaal

Section 4 benchmarks the explicit-time approach against the dedicated timed-automata checker Uppaal on two standard problems:

### 1. Perlman's Distributed Leader Algorithm (TLC vs. Uppaal)

- **Expressiveness gap**: Uppaal's lower-level language could not directly represent unbounded message multisets; Arne Skou et al. had to encode in-flight messages into fixed-length arrays and separately verify against overflow.
- **Parameter sensitivity and scaling cliff**: Uppaal's runtime depends only on parameter *ratios*, outperforming TLC when `MsgDelay/Period` is well below `0.6`. However, once `MsgDelay/Period` rises into `0.6`–`2.0`, multiple concurrent in-flight messages multiply active clocks, causing Uppaal to exhaust memory (`fail`) even on a 30-node cluster (and even after rewriting the Uppaal model, ratios above ~`1` still failed). TLC, though sensitive to absolute parameter magnitudes, completed all 25 test cases across 3 and 4 nodes (ratios from `0.3` to `2.0`). As Lamport observes, for catching design flaws, checking wide ratios like `1:2` and `2:1` matters far more than distinguishing `1:2` from `11:20`.

### 2. Fischer's Mutual Exclusion Protocol (6 Threads: TLC / SPIN / SMV / Uppaal)

On the 6-thread Fischer benchmark parameterized by a single delay bound $K \in [2, 10]$, interpreted TLC ran slower than compiled SPIN (written by Holzmann) and BDD-based SMV (written by McMillan), while Uppaal's time was invariant to $K$. Even so, all ordinary checkers easily verified safety for practical $K$ values (with SPIN and SMV also fast on liveness), and Lamport cautions against extrapolating toy benchmarks like Fischer to complex distributed protocols.

## 5. Methodological Implications for Local Slicing and Closed-World Modeling

Lamport's paper gives two direct operational rules for behavioral slices involving timeouts, leases, heartbeats, and retry windows:

1. **Replace 95% of timing infrastructure with one abstract clock variable**: never drag OS timer wheels, NTP synchronization, or specialized timed-automata formalisms into a behavioral slice; one `now` variable, one deadline-guarded `Tick` action, and protocol-level countdown timers—paired with view projection to fold absolute time—suffice for exhaustive untimed model checking.
2. **Enforce non-Zeno / timelock freedom as a closed-loop health check**: any model that buys green safety checks by over-constraining `Tick` or freezing environment clocks is a vacuous closed loop; always verify bounded time progression ($NZ_\lambda$) to ensure time can keep advancing.
