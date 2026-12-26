# What TLA+ Can and Can't Check: Why It Won't Serve as a Catch-All Safety Net for AI

These reading notes are distilled from Hillel Wayne's *Computer Things* newsletter issue *"What TLA+ can and can't check"* (published September 30, 2026, https://buttondown.com/hillelwayne/archive/what-tla-can-and-cant-check/). As a longtime TLA+ educator, textbook author, and maintainer of LearnTLA, Wayne responds to a wave of hype sparked when Claude Code creator Boris Cherny noted that Opus could use TLA+ to catch race conditions—leading commentators to claim formal verification would permanently solve agentic software development. Setting aside the well-known spec-to-code gap, Wayne focuses on a more fundamental constraint: to verify a property, you must first be able to express it in TLA+. The essay answers four concrete questions: which classes of properties TLA+ expresses natively; which properties lie outside its expressive scope (multi-step properties, reachability, hyperproperties, and global state-space properties); what workarounds practitioners use and what they cost; and when alternative tools are needed.

## Opening: Tempering the Hype Around AI + TLA+

While excited to see renewed interest in TLA+, Wayne pushes back against unrealistic claims that formal methods will eliminate the pitfalls of agentic coding. Setting aside the fact that a verified design does not automatically yield bug-free code (covered in his earlier essays), he focuses purely on expressiveness: what properties can TLA+ not even *state*, let alone check? (The piece assumes basic familiarity with TLA+.)

## What TLA+ Can Check

TLA+ models a system as a set of **behaviors**, where each behavior is a sequence of states (e.g., "light 1 is green, then yellow, then red"). Within any state, standard boolean predicates hold (e.g., "light 4 is green"). Three temporal operators lift state predicates across behaviors:

- `[]P` ("always P"): true iff `P` holds in the current state and every subsequent state—for example, `[](at_most_one_green)`.
- `P'` ("P prime"): true iff `P` holds in the next state—for example, `light = "green" /\ light' = "red"` describes a transition from green to red.
- `<>P` ("eventually P"): true iff `P` holds in the current state or at least one future state—for example, `<>(light4 = "yellow")`.

A formula `P` is a **property of the system** if it holds at the initial state of every behavior. Consequently:

- **Invariants** (`[]P`): `P` holds in every state of every behavior—the most fundamental and widely checked class of TLA+ properties.
- **Action properties** (transition properties): combining `[]` with primed variables expresses single-step constraints such as `[](x' >= x)` (monotonicity) or `[](P => P')` (stability). (TLA+'s exact semantics also enforce **stuttering invariance**, omitted here for simplicity.) Both invariants and action properties are **safety** properties ("nothing bad ever happens").
- **Liveness** properties ("something good eventually happens"): built on `<>`. Standalone `<>P` ("`P` happens at least once per behavior") is usually too weak, so practical liveness combines operators:
  - `[]<>P` (infinitely often `P`): useful for recurring recovery, e.g., after leader elections nodes repeatedly converge on a single leader.
  - `<>[]P` (eventually always `P`): useful for termination with a stable correct result.
  - `[](P => <>Q)`, sugared as `P ~> Q` ("`P` leads to `Q`"): every state where `P` holds is eventually followed by a state where `Q` holds (e.g., every enqueued message eventually appears in a reader's history).

Operators such as `ENABLED` and `<<A>>_v` enable additional idioms, and **refinement** combines safety and liveness, but the vast majority of practical TLA+ verification consists of invariants, action properties, and liveness properties.

## What TLA+ Cannot Check

First and most obviously: **unformalizable properties**. Like any formal method, TLA+ cannot help if you cannot write the property in logic—for instance, proving that an app correctly recognizes a "bird." Unfortunately, many properties users care most about fall into this category.

Second: **overly specific or quantitative properties**. Native TLA+ safety properties inspect a single state (invariants) or a single step (action properties). You cannot natively state multi-step properties of two or more transitions—such as *"pressing delete followed by undo restores the previous state"* or *"after pressing power, the computer boots within 10 steps."* Nor can TLA+ natively check floating-point arithmetic or real wall-clock time (only logical time).

Third—and most fundamentally—**TLA+ properties implicitly universally quantify over individual behaviors**. Checking `[]P` means *"for all behaviors, `[]P` holds at the initial state."* Any property checked by TLA+ must therefore be a trace property evaluated on each behavior in isolation. This excludes three major classes of properties:

1. **Reachability (existential) properties**: You cannot express *"there exists a behavior in which `P` holds"* (e.g., proving a game is winnable), nor stronger variants like *"from every initial state, `P` is reachable"* or *"from every `Q`-state, `P` is reachable."* Without reachability checks, a spec can vacuously satisfy safety while never reaching the intended states.
2. **Hyperproperties**: Properties over *sets* of behaviors rather than single behaviors. For example, verifying that a phone's power-saving mode always consumes less energy than normal mode requires comparing *two* behaviors executing identical action sequences from different initial modes. A single behavior cannot falsify a hyperproperty. Far from niche, hyperproperties encompass major security properties (such as non-interference) and all statistical/distributional properties (such as "p95 latency is 5 ms").
3. **Global state-space (meta-)properties**: Properties of the entire state graph—for example, *"there is a unique path from state X to state Y."* Wayne notes these are mostly academic and their practical utility remains unclear.

### What About Workarounds?

Strictly speaking, the limitations above apply to specifications written directly as faithful models of the system. Practitioners have invented encodings to simulate some of these properties:

- **Auxiliary variables** (history variables): recording state transitions in a `state_history` sequence turns multi-step properties into invariants over the history.
- **Self-composition**: pairing two copies of the system inside one spec so each single behavior represents two behaviors of the original system, enabling some hyperproperties.
- **TLC extensions**: TLC's `REACHABLE` keyword (TLA+ issue #860) checks basic reachability, and `TLCGet` exposes limited state-space introspection.
- **Fairness + machine closure tricks**: Andrew Helwer demonstrated a clever encoding using fairness and machine closure to simulate "always reachable."

Wayne emphasizes that these remain brittle workarounds with steep downsides: auxiliary variables break refinement mappings; self-composition blows up the state space exponentially; none compose cleanly with other TLA+ features; and all distort the spec into something awkward and disconnected from the actual system design.

Alternative tools target different slices of the expressiveness trade-off—CTL expresses branching-time reachability, PRISM expresses probabilistic properties—at the cost of being weaker where TLA+ shines, while still remaining unable to check properties that cannot be formalized in logic.

## Conclusion

TLA+ excels at harvesting high-value low-hanging fruit: invariants and liveness properties capture a huge share of critical concurrency and distributed-systems bugs. Applying TLA+ to validate "vibe-coded" software has real potential alongside serious traps (see [LLMs are bad at vibing specifications](https://buttondown.com/hillelwayne/archive/llms-are-bad-at-vibing-specifications/)). Yet vast classes of properties cannot even be expressed in TLA+, let alone verified by it.

## Notes and Further Reading

In the footnotes, Wayne notes that TLA+ stands for *Temporal Logic of Actions* and mentions an upcoming post explaining why a formal-methods advocate joined the autonomous testing company Antithesis. Two companion essays are referenced at the end:
- *LLMs are bad at vibing specifications* (March 10, 2026) — *"When it doesn't do the thinking for you."*
- *Three ways formally verified code can go wrong in practice* (October 10, 2025) — *"Correct isn't always correct; it's all about using the word 'correct' correctly."*
