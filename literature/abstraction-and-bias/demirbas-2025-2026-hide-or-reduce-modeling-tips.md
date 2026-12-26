# The Two Abstractions of System Design (Hide vs. Reduce) and a TLA+ Modeling Checklist

These notes synthesize two companion posts from Murat Demirbas's blog *Metadata*: *The Two Abstractions of System Design: Hide or Reduce* (May 8, 2026; URL: https://muratbuffalo.blogspot.com/2026/05/the-two-abstractions-of-system-design.html ) and *TLA+ modeling tips* (December 15, 2025; URL: https://muratbuffalo.blogspot.com/2025/12/tla-modeling-tips.html ). Murat Demirbas is a Principal Research Scientist at MongoDB Research, formerly at AWS and a professor at the University at Buffalo (SUNY), working on distributed systems, databases, and formal methods. The two posts complement each other: the first diagnoses epistemologically why well-trained computer scientists still find *abstraction* the hardest skill in formal specification, while the second provides an 11-point operational checklist for aggressively stripping implementation detail, enforcing local distributed knowledge and concurrency interleaving boundaries, and verifying that a model genuinely works rather than passing vacuously. Together they answer four concrete questions: why slicing formal models along code-module boundaries yields poor specifications; how *modularity abstraction (hide)* and *modeling abstraction (reduce)* diverge in their decomposition axes and treatment of concurrency; what canonical reductive abstractions look like in distributed systems; and how practices such as omission by default, avoiding derived state variables, auditing for illegal global knowledge, thinking in guarded commands, and sabotage testing keep a local model lean, self-contained, and checkable.

## 1. Source of Cognitive Dissonance: One Word, Two Opposite Operations

In *Hide or Reduce*, Demirbas opens with a persistent paradox: whenever he discusses TLA+, he calls *abstraction* the single most important and most difficult skill to acquire. Yet computer science engineers are steeped in abstraction from their earliest coursework—operating systems, networking, software engineering, and abstract data types (ADTs) all rest on it. Why, then, do he and nearly every formal-methods practitioner still observe a massive abstraction gap among engineers?

His answer is that we overload the single word *abstraction* to denote two fundamentally different mental operations:

- **Modularity abstraction**: the abstraction taught in standard CS curricula—ADTs, APIs, layered architectures. Its entire purpose is encapsulation, drawing boundaries, and hiding internal implementation.
- **Modeling abstraction**: the abstraction used by mathematicians and physicists when building models for reasoning, and the one formal specification actually requires. Its goal is to find the simplest, cleanest description that preserves the properties of interest, discarding everything orthogonal to those properties.

Demirbas emphasizes that the two abstractions pull in nearly opposite directions along two key contrasts.

### Modularity Abstraction Hides; Modeling Abstraction Reduces

Modularity abstraction hides implementation details behind an interface: encapsulation draws **vertical boundaries** that conceal underlying machinery beneath an API.

Modeling abstraction is concerned with **behaviors**: it reduces a system to the minimal behavioral skeleton needed to support the target property. Unlike modularity abstraction, modeling abstraction is **crosscutting**—it slices across the system along a behavioral plane, retaining only what is strictly relevant to the property under inspection, and even then stating *what* must hold rather than *how* it is achieved. Consequently, a well-crafted behavioral slice rarely resembles the source code's module hierarchy.

### Modularity Abstraction Hides Concurrency; Modeling Abstraction Exposes Concurrency

Modularity abstraction strives to seal leaks from below. Demirbas cites Joel Spolsky's essay "all abstractions are leaky" and observes that every example Spolsky gave is a modularity abstraction:

- TCP (hiding IP);
- String libraries (hiding character arrays);
- File systems (hiding spinning disks);
- Virtual memory / flat address spaces (hiding MMUs and paging);
- SQL (hiding query plans);
- NFS / SMB (hiding the network);
- C++ string classes (hiding `char*`).

Modularity abstraction tries to conceal concurrency interleavings so operations look atomic. That makes modules ergonomic to consume, at the cost of hiding concurrency and forfeiting opportunities to exploit it safely.

Modeling abstraction does the opposite: it identifies **what should be exposed and leveraged**. It lays fine-grained actions and interleavings bare on the table and proves that invariants hold despite them. The payoff for this modeling effort is safely extracting maximal concurrency from the system.

### Canonical Modeling Abstractions in Distributed Systems

Modeling abstraction pervades distributed systems; nearly every landmark protocol grew out of it. Demirbas lists seven representative examples:

1. **Lamport logical clocks**: discard wall-clock time and retain only the happens-before relation.
2. **Hybrid Logical Clocks**: retain wall-clock time and causality, discarding everything else.
3. **TrueTime**: reduce time to an interval with bounded uncertainty.
4. **Consensus**: reduce agreement to deciding on a single value; Demirbas highlights Lamport's derivation of Paxos—from Consensus to Voting to the final protocol—as a textbook model of reductive abstraction.
5. **Linearizability (and consistency models generally)**: discard replication, caching, and retries, retaining only externally observable consistency semantics.
6. **"Log is the database"**: discard materialized state as the source of truth, retaining only an ordered, append-only sequence of events.
7. **MapReduce / Spark**: discard orchestration, parallel execution, scheduling, and fault-tolerance mechanics, retaining only a deterministic transformation DAG over partitioned data from which the runtime reconstructs the rest.

Demirbas closes by clearing up a common confusion: linearizability, consensus, "log is the database", and MapReduce sometimes appear to blend the two abstractions, but this is **reuse**, not conceptual overlap. A remarkably well-designed artifact can serve both roles simultaneously—acting downward as an encapsulation contract for implementation refinement (modularity abstraction) and upward as a minimal behavioral skeleton for reasoning (modeling abstraction)—while the two roles remain distinct.

## 2. Turning Reduction into Practice: An 11-Point TLA+ Modeling Checklist

Where *Hide or Reduce* explains what modeling abstraction is, *TLA+ modeling tips* breaks that philosophy into 11 concrete operational checks covering slicing, declarative de-implementation, distributed visibility audits, property formulation, and self-checking closed-loop validation.

### 1. Model Minimalistically

Start from a tiny core and keep the model runnable at every incremental extension. **Make omission the default policy**: include a component only when you can articulate why deleting it breaks the model.

Most models should target a **single behavioral slice** (such as leader election, repair, or reconfiguration) rather than transcribing an entire system. Cut entire layers and components that do not affect the slice. As Demirbas puts it: "Abstraction is the art of knowing what to remove. Deleting should spark joy."

### 2. Model Specification, Not Implementation

Write declaratively: state *what* must hold, not *how* to compute it. If a specification starts mirroring code control flow, loops, or helper routines, you are simulating code—strip it out.

**Every state variable must earn its keep.** Redundant state variables multiply the state space, slow model checking, and obscure real bugs. Constantly ask whether a value can be derived from existing variables instead of stored separately. For instance, if a composite set can be written as a state function of existing variables:

```tla
WholeSet == provisionalItems \union nonProvisionalItems
```

then `WholeSet` should not be maintained as an additional state variable.

### 3. Review the Model for Illegal Global Knowledge

After drafting a model, do a dedicated pass verifying what each process can genuinely observe in reality. Because TLA+ notation offers a global view of state, it is dangerously easy for an action to read global state or another process's private variables—information a real distributed process cannot atomically inspect. Demirbas notes this is one of the most frequent mistakes in distributed modeling and warrants an explicit audit pass.

### 4. Check Atomicity Granularity

Make actions as fine-grained as correctness permits. Packing too many steps into a coarse atomic action masks real race conditions and invalidates concurrency reasoning; only sufficiently fine-grained actions expose the interleavings the real protocol must survive.

### 5. Think in Guarded Commands, Not Procedures

Express each action as a guarded command capturing one logical step, ideally with the guard itself defining the action's semantics. Put all enabling preconditions into the guard; whenever the guard holds, the action may fire in an event-driven manner.

Demirbas uses this point to explain why he now prefers native TLA+ over PlusCal: TLA+ forces you to think in guarded-command actions, which is how distributed algorithms ought to be designed. PlusCal feels friendlier to imperative programmers, yet subtly pulls authors back into sequential, implementation-shaped thinking. Modern tooling such as Spectacle has also made sharing and interactively exploring native TLA+ specifications much easier.

### 6. Step Back and Ask What You Forgot to Model

No tool substitutes for deep thinking about the system itself. TLA+ is an aid to rigorous thought, not a replacement for it. Deliberately step back to check whether critical real-world phenomena relevant to the slice were omitted—such as node failures, message reordering, repair, and reconfiguration.

### 7. Write `TypeOK` Invariants Early

Because TLA+ is untyped, state every variable's domain explicitly in a `TypeOK` invariant from the beginning. A clean `TypeOK` serves both as executable documentation and as an inexpensive safeguard that saves hours of sifting through counterexample traces for trivial runtime errors.

### 8. Write as Many Safety Invariants as You Can

State every important safety property explicitly and early, expanding and tightening them as understanding grows. Also record what you discover to be *non-invariants*. Demirbas stresses that a TLA+ specification is primarily a communication artifact for human readers, not merely input to TLC—clarity beats cleverness, even if the formulas look plain or "boring".

### 9. Write Progress (Liveness) Properties

Safety invariants alone are never enough. You must also verify that good things eventually happen—requests complete, a leader is elected, goals are reached. Many models that appear "completely correct" under safety checks silently stall in states that do nothing forever; only liveness/progress properties expose such dead or stalled paths.

### 10. Be Suspicious of Success

A green TLC run proves nothing unless the model actually explores meaningful system behaviors. Low coverage or a suspiciously small state space typically signals an over-constrained or broken specification.

Demirbas recommends **sabotage** as the sharpest pure-model self-check: deliberately break the specification by injecting bugs and confirm that the model catches them rather than passing vacuously. If an injected bug fails to violate your safety invariants, either the invariants are too weak or the enabling paths leading to that bug are never reached.

### 11. Optimize Model Checking Efficiency Last

Keep the specification cleanly separated from model-checker tuning. Never distort the mathematical clarity of the specification to appease the checker; put performance optimizations in the `.cfg` file—adjusting parameters, adding state constraints, bounding counters, and declaring symmetry sets.

## 3. Methodological Thread Across Both Posts

Read together, the late-2025 checklist and mid-2026 abstraction essay form a coherent modeling discipline:

1. **Do not slice along code directories**: modularity abstraction draws vertical encapsulation boundaries to hide implementation, so copying module boundaries into a formal model hides the cross-component concurrency interleavings that actually cause hazards. Instead, slice crosscuttingly around a single behavioral concern (leader election, repair, reconfiguration) and cut irrelevant layers and imperative control flow wholesale.
2. **Separate essential behavior from implementation redundancy**: every state variable must justify its existence; derived quantities (such as `WholeSet`) and procedural loops do not belong in state. Refining coarse actions, writing guarded commands instead of scripts, and auditing for illegal global knowledge prevent mistaking an accidental implementation artifact for an intrinsic protocol invariant.
3. **Build an anti-vacuity closed loop inside the model**: without touching external code, lock down state domains with `TypeOK`, pair tight safety invariants with liveness/progress properties to catch do-nothing vacuous passes, run deliberate sabotage (bug injection) to verify invariant and transition lethality, and reserve bounding and symmetry tuning for the `.cfg` layer at the very end.
