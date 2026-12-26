# Lightweight Modeling of Chord: Refuting Seven Original Invariants and Reconstructing Correctness in Identifier Spaces

> Author: Pamela Zave
> Source: *ACM SIGCOMM Computer Communication Review* 42(2), pp. 49–57 (2012), DOI: `10.1145/2185376.2185383`; sequel: *Reasoning about Identifier Spaces: How to Make Chord Correct*, *IEEE Transactions on Software Engineering* 43(12), pp. 1144–1156 (2017), DOI: `10.1109/TSE.2017.2655056` (with earlier preprint `arXiv:1502.06461v2` and public version `arXiv:1610.01140v2`)
> Type: Technical reading notes (original copyright belongs to the author/publisher)

These notes synthesize Pamela Zave's two landmark papers on the classic Chord distributed hash table (DHT) protocol: *Using Lightweight Modeling to Understand Chord* (SIGCOMM CCR 2012) and *Reasoning about Identifier Spaces: How to Make Chord Correct* (IEEE TSE 2017), tracking the inductive-invariant evolution from `StableBase` in the 2015 preprint (`arXiv:1502.06461v2`) to `SufficientPrincipals` in the final 2017 proof.

Celebrated as one of the most cited papers in computer science for its "simplicity, provable correctness, and provable performance", Chord had never been formally verified. Using the lightweight relational model finder Alloy on a vertical slice of Chord's ring-maintenance protocol, Zave proved that **not one of the seven invariants claimed in the original Chord papers holds**, and that no published version of Chord satisfies *eventual reachability* under its original operating assumptions.

Together, the two papers answer four concrete questions:
- How to slice a full DHT stack down to its ring-maintenance core and close it under a shared-state abstraction;
- Why every one of original Chord's seven claimed invariants breaks under concrete counterexamples;
- Why single-node initialization and intuitive topological predicates fail to close an inductive proof;
- How a two-conjunct minimal inductive invariant (`OneLiveSuccessor` and `SufficientPrincipals`) closes the corrected protocol, uniting bounded automated Alloy verification with an unbounded manual progress proof.

## 1. Aggressive Vertical Slicing: Stripping 95% of the Stack to Keep Ring Maintenance

The full Chord literature covers key-value storage, data migration, lookup routing, finger tables for $O(\log N)$ routing acceleration, concurrent join/leave/fail, and underlying RPC layers. Zave begins with disciplined **vertical slicing**:

- **Explicitly cut out**: key-value storage and consistency, the lookup protocol itself, and finger tables. As Zave notes, finger tables are purely a routing optimization built atop successor lists whose correctness depends entirely on successor-list correctness; lookup similarly depends on ring maintenance as its sole prerequisite.
- **The retained 5% core state**: on an $m$-bit circular identifier space (wrapping $2^m - 1$ back to $0$), each live member maintains just three variables: `myIdent` (unique hashed IP identifier), `prdc` (predecessor pointer), and a fixed-length-$r$ successor list `succList` (whose head `head(succList)` is the first successor). Because a ring has no binary partial order, all ordering reduces to the ternary predicate `between(n1, nb, n2)`:

```text
between(n1, nb, n2) ==
  if (n1 < n2) then (n1 < nb && nb < n2)
  else              (n1 < nb || nb < n2)
```

- **Shared-state abstraction in place of an RPC message stack**: to avoid intractable message-queue interleavings, both the 2012 and 2017 models abstract inter-node queries into **atomic interleaved operations over shared global state**—each atomic step is executed by one node, reads at most one other node's state, and mutates only its own state. Section III-B of the 2017 paper specifies three exact implementation rules preserving this abstraction in real distributed deployments:
  1. Between issuing a query and completing the local update, the querying node's state is undefined and it must not answer state-reading queries from peers;
  2. During delayed replies, send provisional "response pending" messages so peers do not falsely time out and declare the node dead;
  3. Pure liveness probes (not reading state) may be answered immediately.
- **Closure via nondeterministic churn and quiescent convergence**: the environment collapses to two nondeterministic events—any node may `join` or fail-stop (`fail`, detected via timeouts yielding perfect failure detection)—paired with the core operating assumption that successor-list length $r$ and stabilization rate keep at least one live node in every member's `succList`.

Correctness is stated as **quiescent convergence**: from any reachable state, if `join` and `fail` cease, the network must eventually enter and remain in `Ideal`—all pointers reference live nodes, every successor and predecessor is globally exact, and each node's successor-list tail equals its first successor's successor list minus the last entry.

## 2. The 2012 Bombshell: All Seven Original Chord Invariants Refuted

The original Chord papers (SIGCOMM 2001, ToN 2003, and PODC 2002 adding fault-tolerance details) split ring maintenance into `join`, `stabilize`, `notified`, and failure-recovery actions `reconcile`, `update`, and `flush` (seven async events including `fail`), asserting seven invariants in PODC 2002.

Formalizing those scattered prose claims in Alloy, Zave defines a member's **best successor** as the first live node in its `succList`; nodes able to reach themselves along best-successor chains are **ring members**, and all others are **appendage members**. The seven claimed invariants fall into two groups:

| Group | Invariant Name | Meaning and Consequence of Violation |
|---|---|---|
| Useful invariants (support key-value consistency) | `OrderedMerges` | Appendages merge into the ring in identifier order; violations self-heal but disrupt lookups |
| Useful invariants (support key-value consistency) | `OrderedAppendages` | Successor pointers along appendages stay identifier-ordered; violations self-heal but disrupt lookups |
| Useful invariants (support key-value consistency) | `ValidSuccessorList` | Successor lists stay valid without improperly skipping members; violations hurt data consistency |
| Correctness invariants (govern reachability) | `AtLeastOneRing` | At least one ring member exists; violation collapses the ring irrecoverably |
| Correctness invariants (govern reachability) | `AtMostOneRing` | All ring members can reach one another; violation splits the network into multiple disconnected rings |
| Correctness invariants (govern reachability) | `OrderedRing` | The unique ring is strictly identifier-ordered; violation breaks lookups and never self-heals |
| Correctness invariants (govern reachability) | `ConnectedAppendages` | Every appendage reaches the ring via best-successor chains; violation creates permanent isolated fragments |

Bounded exhaustive checking in Alloy delivered a stunning verdict: **none of the seven properties is actually an invariant**. Counterexamples traced the failures to three systemic design flaws:

1. **Over-fragmented actions leaving half-populated successor lists**: splitting `join` from `reconcile`, and `stabilize` from `reconcile`/`update`, lets failures hit before a node fills all $r$ slots, losing its last live successor and breaking `ConnectedAppendages`.
2. **Blind pointer overwrites without liveness checks**: overwriting pointers without confirming the new target is alive lets dead nodes overwrite live ones under concurrent failures, causing ring collapse (`AtLeastOneRing`), loopy/unordered rings (`OrderedRing`), or twin disconnected rings (`AtMostOneRing`).
3. **Zero redundancy in single-node initialization**: the 2015/2017 papers expose another subtle bug—starting from a single-node ring with $r=2$, two joining appendages (e.g., `62` and `37`) fill *both* slots of their successor lists with duplicates of the sole initial node `48`; when `48` fails, zero redundancy exists and live nodes `62` and `37` are stranded.

## 3. From `StableBase` to `SufficientPrincipals`: Reconstructing a Two-Conjunct Inductive Invariant

To repair the protocol, Zave first restructures the fragmented handlers into atomic steps that always maintain full $r$-element lists and probe liveness before overwriting:

| Original Async Chord Events | Corrected Chord Operations | Key Fix |
|---|---|---|
| `join` + `reconcile` | `join` | Single atomic step queries `newPrdc` and immediately obtains a full $r$-entry successor list |
| `stabilize` + `reconcile` + `update` | `stabilize` (two atomic steps) | Split into `StabilizeFromSuccessor` and `StabilizeFromPredecessor`; dropping a dead head pads the tail with `last+1` to avoid skipping critical nodes |
| `notified` + `flush` | `rectify` | Probes the old predecessor first; updates only if the newcomer is strictly better or the old predecessor is dead |

Fixing the operations alone still did not close an inductive proof. When Zave conjoined the four correctness invariants with intuitive `NoDuplicates` (extended successor list ESL = `[n] ++ n.succList` has distinct entries) and `OrderedSuccessorLists`, Alloy immediately returned a counterexample ($r=2$): starting from a state satisfying all six properties, node `3` fails and `52` runs one `stabilize`, instantly creating an unordered ring.

The root obstacle is that "ring member vs. appendage member" is a fragile, context-dependent classification—one failure flips appendages into rings and vice versa. Attempts in Appendix A of the 2015 preprint (`NoConflictingDates`, `NoEjects`) fell into a diverging loop where each patch eliminated old pre-state counterexamples while creating new post-state counterexamples.

The breakthrough came from capturing the hidden small-ring boundary assumption directly as a topological invariant, evolving across two stages:

### 1. 2015 Preprint (`arXiv:1502.06461v2`): `StableBase` and `BaseNotSkipped`

Zave first introduced an explicit operating assumption: the network initializes and maintains a **`StableBase`** of at least $r+1$ permanent ring members that never fail. Defining "skips"—a node's ESL skips `n2` iff some adjacent pair `(n1, n3)` in its ESL satisfies `between(n1, n2, n3)`—adding `BaseNotSkipped` (no member's ESL skips any member of `StableBase`) to the four core invariants closes the induction.

Crucially, for typical $r \in [2, 5]$, `StableBase` requires only 3–6 nodes even in a million-node DHT—proving that every counterexample blocking correctness is a **small-ring wraparound anomaly**, and large deployments need no permanent fixed base.

### 2. 2017 IEEE TSE Final Paper: `OneLiveSuccessor` and `SufficientPrincipals`

In the 2017 paper, Zave eliminates the impractical "immortal nodes" assumption entirely, defining a **principal node** purely from state: any live member skipped by *no* member's ESL. The entire inductive invariant collapses to just **two conjuncts**:

- `OneLiveSuccessor`: every member's successor list contains at least one live node (the original operating assumption itself);
- `SufficientPrincipals`: the network currently contains $\ge r + 1$ principal nodes.

Using only ternary identifier-space theorems (`AnyBetweenAny`, `IncludedReversesBetween`) and the `splitBestSucc` graph construction (splitting each principal $p$ into pure-outdegree $p_s$ and pure-indegree $p_d$, proving the graph is an inverted forest rooted at $p_d$ with a bijection $p_s \to p_d$), Zave deduces all six structural properties directly from those two axioms: `NoDuplicates`, `OrderedSuccessorLists`, `AtLeastOneRing`, `AtMostOneRing`, `OrderedRing`, and `ConnectedAppendages`.

Even better, no normal protocol action (`join`, either `stabilize` step, `rectify`, or non-principal `fail`) can ever demote a principal node; principals decrease only when a principal itself fails, and replenish automatically once a new node survives $r$ stabilization rounds. Two engineering bonuses follow immediately:
- Crashed nodes can reboot and rejoin safely without waiting out stale pointers;
- Runtime health checks require no global invariant monitoring—each node merely checks `NoDuplicates` and `OrderedSuccessorLists` locally.

## 4. Complementarity of Bounded Alloy Checking and Unbounded Three-Phase Progress Proof

The 2017 paper exemplifies a clean division of labor between automated model finding and manual proof:

- **Bounded automated Alloy checking (`r <= 3, n <= 9`)**: automatically verifies inductive preservation across all operations plus two liveness preconditions—`Valid && !Ideal => NetworkIsImprovable` (every non-ideal state enables a state-changing repair step) and `Valid && Ideal => !NetworkIsImprovable` (`Ideal` is a fixed point). Zave reports that for $r=2$, increasing $n$ from 5 to 6 uncovered many new counterexamples, whereas raising $n$ from 6 to 7 or $r$ from 2 to 3 produced none—confirming that small-scope checking catches the topological corner cases.
- **Unbounded three-phase progress proof**: compensating for Alloy's inability to prove unbounded global convergence directly, Zave defines a non-negative integer error measure and proves quiescent convergence to `Ideal` in three phases:
  1. **Evict dead heads**: `StabilizeFromSuccessor` pops dead list heads until every first successor is the best successor;
  2. **Eliminate all appendage merges**: measuring total distance of first successors and predecessors from ideal positions, case analysis over the three relative predecessor orderings at any merge node `n3` in the `bestSucc` graph shows an enabled step always strictly decreases error without ever increasing it, converging to a single ordered ring;
  3. **Propagate list-tail repairs backward**: once first successors are exact, tail error $e$ drops to $\max(e-1, 0)$ per backward `stabilize`, reaching `Ideal` globally within at most $r - 1$ propagation rounds.

## 5. Methodological Implications for Local Slicing and Closed-World Modeling

Zave's Chord investigation sets three strict rules for local slicing and closed verification of legacy distributed systems:

1. **Slice vertically around the core self-healing loop**: strip upper-layer storage, finger-table optimizations, and RPC queues, trading implementation messaging for an atomic shared-state model backed by explicit realization rules.
2. **Triage counterexamples into real protocol defects vs. hidden environment bounds**: when a minimal nondeterministic environment (`join`/`fail`) breaks claimed invariants, neither drag peripheral code back in nor pile up diverging ad-hoc constraints—separate action-level protocol bugs (half-empty lists, unprobed overwrites) from minimal hidden environment prerequisites (such as minimum redundancy captured by `StableBase` / `SufficientPrincipals`).
3. **Distrust fragile surface classifications**: intuitive state labels that flip under churn ("ring member" vs. "appendage") rarely close an induction; look instead for conserved underlying quantities (such as unskipped `principal` nodes).
