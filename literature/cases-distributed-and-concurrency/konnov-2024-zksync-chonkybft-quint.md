# Formal Specification and Apalache Model Checking of ZKsync's ChonkyBFT Consensus Protocol in Quint

> Authors: Igor Konnov, Bruno França, Denis Firsov, Denis Kolegov, Grzegorz Prusak
> Source: *Protocols Made Fun* engineering blog post *"Specification and model checking of BFT consensus by Matter Labs"* (July 29, 2024), https://protocols-made-fun.com/chonkybft.html
> Type: English reading notes (original copyright remains with the respective authors/publishers)

These notes synthesize the July 29, 2024 engineering experience report *"Specification and model checking of BFT consensus by Matter Labs"* (subtitled *"How to model check a fault-tolerant algorithm with more states than atoms in the universe"*) by Igor Konnov and the Matter Labs team (Bruno França, Denis Firsov, Denis Kolegov, and Grzegorz Prusak) on *Protocols Made Fun*. Building on their prior Era Consensus experience, Matter Labs' consensus team was designing **ChonkyBFT**, a new Byzantine Fault-Tolerant (BFT) consensus protocol for ZKsync—at the time specified only in Rust-like pseudocode. Before committing to full production implementation, the security team brought in Igor Konnov (co-creator of Quint and Apalache) to author an executable, strongly typed formal specification in Quint and verify it using unit tests, random simulation, and the Apalache symbolic model checker. This report answers four concrete questions: how to balance tool maturity against engineer ergonomics when choosing between TLA+ and Quint; how to construct a crisp, unambiguous abstraction table for cryptography, networking, and arbitrary Byzantine behavior; how to break through when 1,000,000 random simulations fail to commit a single block and Byzantine message combinations explode to $10^{410}$—via falsy invariants, whiteboard test scripts, guided model checking, and protocol data-structure slimming; and how formal modeling feeds concrete design improvements back into the protocol itself.

## 1. Protocol Background and Tool Choice: From Rust-Like Pseudocode to Quint

**ChonkyBFT** blends several modern BFT consensus mechanisms—such as HotStuff-style quorum certificates (QCs) and a FaB-like resilience condition $n > 5f$ (in the weighted variant, total weight strictly exceeds 5x the combined weight of Byzantine replicas)—together with novel optimizations by the Matter Labs consensus team:

- **Core progression**: Among $n$ replicas, up to $f$ may be Byzantine (crashing, omitting messages to subsets of peers, or equivocating, without forging honest signatures). Honest replicas advance from view 0, receiving proposals from known proposers, voting to commit, timing out, or advancing views via timeout QCs.
- **Dual-threshold optimization**: Replicas commit a block upon collecting $n - f$ signed commit votes and broadcast a commit QC to help lagging peers catch up; when receiving a sub-quorum of $n - 3f$ commit messages, the protocol applies a specialized optimization for re-proposing the same block, requiring each replica to maintain summary state learned from peers (such as `high_vote` and `high_commit_qc`).
- **Minimal meaningful configurations**:
  - $n = 6, f = 0$ (6 honest replicas): protocol must operate normally;
  - $n = 6, f = 1$ (5 honest + 1 Byzantine): must tolerate 1 Byzantine replica and preserve safety;
  - $n = 6, f = 2$ (4 honest + 2 Byzantine, denoted $n=6, f=1, b=2$ below): exceeds the safety threshold, so Byzantine replicas *should* be able to break agreement.

### TLA+ vs. Quint: A Pragmatic Team Compromise

The Matter Labs team had prior experience with Alloy and Event-B, and two equally valid perspectives emerged during tool selection:

- **Researcher perspective**: Newer verification tools can break unexpectedly; starting in Quint risked hitting a dead end halfway through, whereas the TLA+ toolchain is far more mature.
- **Software engineer perspective**: Quint's syntax is much friendlier than TLA+'s, and it ships with developer-familiar random simulation and unit-testing workflows.

The team reached a pragmatic compromise: **start in Quint, and if the toolchain hits a fatal blocker, Konnov would port the spec back to TLA+**—since consensus specifications rarely exceed 2 KLOC and both languages share the same underlying TLA+ logic. In practice, the project never had to fall back to TLA+, instead combining a layered stack of tools: **Quint unit/property tests + Quint random simulator + Apalache randomized symbolic execution + Apalache bounded model checking**. (Konnov notes that explicit-state TLC would demand excessive compute on this protocol, while full unbounded proofs via TLAPS/Lean/Coq or inductive invariants exceeded typical audit budgets—though inductive-invariant work was underway.)

## 2. Aggressive Abstraction Table: Cryptography, Networking, and Authenticated Byzantine Faults

Making automated verification tractable begins by stripping away every implementation layer orthogonal to consensus logic. In `types.qnt` and the protocol modules, the team established a crisp abstraction table:

| Real-World System Component | Quint Specification Abstraction | Rationale & Assumption |
| :--- | :--- | :--- |
| Full block payload | Atomic strings `type Block = str` (e.g., `"val_0"`, `"val_1"`, `"inv_2"`) | Consensus cares only about block identity, not transaction contents |
| Cryptographic hash | Identity function `pure def hash(b: str): BlockHash = b` | Assumes collision-free hashing; treated as opaque identity |
| Public-key signatures | Node identity ID (`sig_of_id(id)`) | Assumes sound cryptography and unforgeable honest signatures |
| Point-to-point network & queues | Monotonic global sets of sent messages partitioned by message type: `msgs_signed_timeout`, `msgs_signed_commit`, `msgs_new_view`, `msgs_proposal` | Classic Paxos/Raft/Tendermint spec pattern; skips inboxes and links, letting receive actions draw nondeterministically via `oneOf(msgs_signed_commit)` |
| Arbitrary Byzantine behavior | Dwork–Lynch–Stockmeyer (1988) **authenticated Byzantine model**, distilled into a ~160-line `faulty_step` action | Forces "arbitrary behavior" to be precise: any subset of faulty replicas (`FAULTY.powerset().oneOf()`) may inject well-formed messages signed by themselves for arbitrary views, block hashes, and heights, but may never forge honest signatures |

Additionally, examining assumption boundaries between core consensus and peripheral subsystems prompted the team to reconsider coupling among consensus, the block fetcher, and gossip—ultimately **folding parts of the block fetcher directly into the core consensus protocol**.

## 3. Incremental Closed-Loop Workflow: Whiteboard Tests, Falsy Invariants, and Simulator Limits

Konnov emphasizes that even with informal pseudocode already written, one should never attempt to write the entire specification in one shot. Instead, he recommends an **8-step incremental workflow**: write a minimal proposal-only, fault-free state machine → run `quint run` to inspect example traces → add basic `quint test` scenarios → incrementally add receive actions → write "falsy invariants" to confirm the spec is not overconstrained → switch to `quint verify` (Apalache) for real invariants once tests and random simulation stop finding bugs → write dense auxiliary invariants to catch pseudocode bugs and invariant typos → finally enable Byzantine faults and hammer everything again. Formal-methods experts often dismiss Steps 1–5, yet those exact steps turn a specification from an intimidating math document into runnable code engineers eagerly engage with.

### 3.1 Boilerplate-Free "Whiteboard Test Scripts" and REPL

The team integrated core scenario tests into GitHub CI—such as `replicas_normal_case_Test`, which walks through committing 3 blocks on the happy path. At this abstraction level, tests require no microservices or virtual networks: they read as cleanly as researchers stepping through a protocol on a whiteboard, and can be replayed step-by-step in the `quint -r` REPL to inspect every replica's `phase` and `view`.

### 3.2 "Falsy Invariants" to Catch Overconstraint and Probe Reachability

To guard against accidentally overconstraining the specification into deadlocks or unreachable states, the team authored **falsy invariants**—properties *expected to be violated*, whose counterexamples serve as positive reachability witnesses:

```quint
// Expected violation: proves the system can reach PhaseCommit
val phase_commit_example = {
  CORRECT.forall(id => replica_state.get(id).phase != PhaseCommit)
}
// Expected violation: proves at least one honest replica can commit a block
val one_block_example = CORRECT.forall(id => {
  not(replica_state.get(id).committed_blocks.length() > 0)
})
```

Empirical measurements revealed a dramatic contrast between random simulation and symbolic execution:

- For simple `phase_commit_example`, `quint run` random simulation found a witness in **1.67 seconds** (1,669 ms).
- For multi-round `one_block_example`, a single instance running 10,000 samples took nearly 10 minutes without success; even launching **32 parallel processes via GNU `parallel` for ~1,000,000 random simulations over 2 hours** failed to stumble upon a single committed block.
- Switching to Apalache bounded model checking (`quint verify`) produced a shortest 7-step commit witness in ~**30 minutes** (1,766,648 ms; Figure 2: proposer $n_1$ proposes `"val_b1"`, $n_0, n_1, n_2, n_3$ vote commit, Byzantine replica $n_5$ assembles 5 signatures including its own into a `NewView`, and $n_4$ verifies and commits).
- Relaxing shortest-path optimality with Apalache randomized symbolic execution (`--random-transitions=true --max-steps=30`) cut runtime sharply to ~**3.8 minutes** (229,946 ms).

## 4. Breaking Through a $10^{410}$ State Space: Twins, Guided Model Checking, and Protocol Slimming

As the specification grew, SMT constraints emitted by Apalache to Z3 ballooned to hundreds of megabytes. At one point, even the intentionally unsafe $n=6, f=1, b=2$ configuration (where 2 Byzantine replicas break agreement) ran for hours on 20 cores without producing an automated counterexample (forcing the team to hand-write unit test `disagreement_Test` to confirm forking remained possible). Three techniques were brought to bear:

### 4.1 Porting Twins (Result: Did Not Resolve the Bottleneck)

The team pioneered porting the **Twins** technique (originally designed for testing BFT implementations) directly into Quint (`twins_n6f1b1.qnt`, `twins_n6f1b2.qnt`): assigning two honestly executing replicas `"n5_1"` and `"n5_2"` the same signing key `"n5"` to model single-node equivocation while narrowing the Byzantine action space. Although clean to encode, running four honest replicas plus two pairs of twins still did not enable simulation to surface an `agreement_inv` violation.

### 4.2 Guided Model Checking: Writing a Scheduler Directly in Quint

One of the two primary bottlenecks in Apalache was **high scheduling nondeterminism**: with 4–5 actions concurrently enabled per step, just 4 steps explode into hundreds of interleavings (the post notes $4 \cdot 5^3$ combinations yielding 19 candidate action constraints). While Apalache mitigates the lack of partial-order reduction by sampling 100 interleavings via randomized symbolic execution, unbiased search rarely traverses long multi-round prefixes.

Rather than modifying Apalache internals, the team **leveraged Quint/TLA+'s expressiveness to author a replay scheduler in `guided_replica.qnt`**: declaring a constant schedule prefix `G_INPUT_TRACE: List[StepKind]` and state variable `to_replay`, each guided step constrains *which replica executes which action kind* while leaving Z3 to synthesize all concrete message payloads automatically; once `to_replay` empties, the model checker resumes unconstrained exploration. Guiding all honest replicas through committing block 1 took just 12 schedule entries:

```quint
G_INPUT_TRACE = [
  ProposerStep("n1"),
  OnProposalStep("n0"), OnProposalStep("n1"), OnProposalStep("n3"),
  OnProposalStep("n4"),
  FaultyStep,
  OnNewViewStep({ id: "n0", view: 2 }), OnNewViewStep({ id: "n1", view: 2 }),
  OnNewViewStep({ id: "n2", view: 2 }), OnNewViewStep({ id: "n3", view: 2 }),
  OnNewViewStep({ id: "n4", view: 2 }),
]
```

Using this prefix to guide the search toward a second chained block (`two_chained_blocks_example`), bounded model checking finished in ~**1.7 hours** (5,984,680 ms), while randomized symbolic execution dropped to ~**6.3 minutes** (378,368 ms, faster still across 16–32 parallel cores).

### 4.3 Root-Cause Fix: Exposing the $10^{410}$-Message Monster and Slimming the Protocol

The decisive breakthrough came from back-of-the-envelope state-space accounting. Even on the minimal configuration (6 replicas with 1 Byzantine, at most 4 views, 2 valid blocks + 1 invalid block), the number of distinct valid messages a Byzantine replica could fabricate reached **$10^{410}$**—far exceeding the number of atoms in the observable universe.

Tracing the blowup pinpointed a bloated protocol message structure: **each timeout QC embedded individual votes from every replica, and each individual vote could in turn embed an entire commit QC**. In a follow-up meeting, the consensus team immediately devised a much leaner representation for timeout QCs. Updating the Quint spec not only sped up model checking visibly, it **directly reduced real-world wire message sizes in the production protocol**—formal modeling actively improved the protocol design itself.

## 5. Eighteen Invariants, Real Bugs Caught, and Candid Quint Assessment

The resulting ChonkyBFT specification amassed **18 state invariants**—ranging from intuitive rules like `no_proposal_equivocation_inv` (an honest proposer never emits conflicting proposals in the same view) to deep structural invariants like `one_high_vote_in_timeout_qc_inv` (no timeout QC can yield two distinct high votes). Konnov shares a vital lesson: **even when top-level `agreement_inv` would eventually catch a bug, writing a rich suite of auxiliary invariants lets the model checker pinpoint the exact defect orders of magnitude faster.**

Repeatedly running 100-instance batches of randomized symbolic execution up to 25 steps across four configurations ($n=6, f=1, b=0$; $n=6, f=1, b=1$; deliberately over-threshold $n=6, f=1, b=2$; and $n=7, f=1, b=1$) delivered concrete results:

- Uncovered multiple subtle inconsistencies in the informal pseudocode along with **missing message-validity and commit-QC verification checks** that would have allowed a Byzantine node to fork the chain if implemented verbatim.
- Served as a fast regression safety net during heavy protocol refactoring: Apalache caught breaking changes within hours, dramatically faster than manual review.
- Reliably produced disagreement counterexamples under the over-threshold $b=2$ setup, confirming the specification was not vacuously passing due to overconstraint.

Konnov concludes with an honest appraisal of Quint's strengths and rough edges:

- **Strengths**: Static type checking paid massive dividends during protocol refactoring (editing a core data structure immediately surfaced every stale site, unlike untyped TLA+); defining crisp types itself sparked productive protocol discussions among engineers; built-in unit/property testing provided an essential fallback whenever symbolic checking ran slow.
- **Rough edges**: Immature module instantiation forced syntactic boilerplate in `guided_replica.qnt`; type error messages were often unhelpful; edge-case tooling bugs appeared (e.g., custom `Option` type issue `#1451`); temporal-operator documentation was sparse; and Quint lacked built-in invariant checking during tests as well as checkpointing/resuming intermediate guided-search states.

## 6. Engineering Takeaways for Reverse-Modeling Legacy Systems

1. **Three standard abstractions shrink distributed substrates to tractable algebra**: Identity-function hashes, node-ID signatures, and per-type monotonic global message sets form a battle-tested recipe for distilling million-line consensus codebases into thousand-line executable specs.
2. **Model-checker blowup is often a symptom of bloated protocol structures**: When a minimal 6-replica configuration spawns $10^{410}$ valid Byzantine messages, the culprit is rarely just solver speed—it is deeply nested message coupling. Using model complexity as a diagnostic lens improves both verification speed and production wire efficiency.
3. **Combine whiteboard tests, falsy invariants, symbolic checking, and over-threshold counterexamples**: Never bet on a single verification mode. Whiteboard tests keep specs human-legible, falsy invariants catch overconstraint, auxiliary invariants accelerate root-cause localization, over-threshold tests rule out vacuous passes, and in-language `G_INPUT_TRACE` guidance pushes symbolic search past deep prefixes into subtle states.
