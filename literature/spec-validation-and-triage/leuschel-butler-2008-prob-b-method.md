# ProB: An Automated Analysis Toolset for the B Method

> Authors: Michael Leuschel, Michael J. Butler
> Source: *International Journal on Software Tools for Technology Transfer (STTT)*, Vol. 10, Issue 2, 2008, pp. 185–203, DOI: `10.1007/s10009-007-0063-9` (preceding conference paper: Leuschel & Butler, *FME 2003*, LNCS 2805, pp. 855–874)
> Type: Reading Note (original copyright held by the authors/publisher)

This reading note synthesizes Michael Leuschel and Michael J. Butler's landmark *STTT* 2008 toolset paper *"ProB: An Automated Analysis Toolset for the B Method"* (together with its FME 2003 foundation). The B Method (and later Event-B) is a state-based formal development discipline built on first-order predicate logic, higher-order set theory, and relational algebra, long deployed in railway signaling, aerospace, and safety-critical industries alongside theorem-proving environments such as Atelier B and the B-Toolkit. Pure theorem-proving workflows, however, suffer from acute practical friction: before investing hours in interactive proofs, models frequently harbor unsatisfiable initializations, permanently disabled operation guards, invariant typos, unintended deadlocks, or broken refinements; meanwhile, conventional B animators forced users to guess operation parameters and nondeterministic choices manually, grinding to a halt on complex set-theoretic constraints. Without touching downstream implementation code at all, ProB turns high-level declarative B specifications into living, constraint-solved, interactively animatable, model-checkable artifacts. This note answers four concrete questions: how ProB's Prolog + Constraint Logic Programming (CLP) kernel solves and animates high-level set-theoretic/relational specifications automatically; which automated specification self-checks it provides (initialization satisfiability, invariant consistency, deadlock, well-definedness, and reachability); how it performs automated trace refinement checking without manual gluing invariants; and how it tackles state-space explosion and extends analysis with CSP and temporal logic.

## 1. The B Method Verification Gap and ProB's Role

In Classical B, a system is specified as an **Abstract Machine** composed of:
- **Sets and constants (`SETS`, `CONSTANTS`, `PROPERTIES`)**: Problem-domain deferred sets, enumerated sets, and static axioms;
- **State variables and invariants (`VARIABLES`, `INVARIANT`)**: State declaration and set-theoretic predicates (typing and domain safety invariants) that must hold in every reachable state;
- **Initialization (`INITIALISATION`)**: Legal initial states, permitting nondeterministic substitutions such as `ANY x WHERE P THEN ... END`;
- **Operations (`OPERATIONS`)**: State transitions defined via Generalized Substitutions with preconditions/guards (`PRE`/`SELECT`) and parameters.

In traditional industrial tools (Atelier B, B-Toolkit), verification centers on discharging **Proof Obligations (POs)**—e.g., initialization establishes the invariant, every operation preserves the invariant under its precondition, and a refinement simulates its abstraction via a gluing invariant. While offering mathematical guarantees over infinite state spaces, pure theorem proving hits three major roadblocks during early authoring and iteration:

1. **Failed proofs do not distinguish a buggy model from weak proof tactics**: When an automatic prover stalls on a PO, engineers often spend hours attempting interactive proof strategies before discovering a missing boundary clause in the invariant or a forgotten variable update in an operation.
2. **Formal consistency does not guarantee intent**: Even with every invariant PO discharged, a model can still suffer from **deadlocks**, **unsatisfiable preconditions (operations that can never fire)**, **unsatisfiable initialization**, or omitted behavioral constraints—a theorem prover never warns you that an operation is unreachable across every execution.
3. **High manual animation barrier**: B specifications rely heavily on set comprehensions, relational composition, partial functions, and nondeterministic choice, defeating naive animators that demand hand-entered arguments.

ProB is designed not to replace theorem proving, but as a **complementary automated validation front end**: prior to expensive interactive proof, automated constraint-based animation, explicit-state model checking, and refinement checking expose the vast majority of modeling bugs, invariant violations, deadlocks, and unreachable operations within finite scopes, accompanied by concrete counterexample traces.

## 2. Constraint-Solving Kernel: Driving High-Level Set Theory with Prolog Coroutining

Unlike bit-vector hardware model checkers (SMV) or imperative protocol checkers (Promela/SPIN), B allows direct set comprehensions, relational images, function overrides, closures, universal/existential quantification, and nondeterministic substitutions. Model-checking such a high-level mathematical notation hinges on **automatically computing valid states and guard-satisfying operation parameters without explicit evaluation steps**.

Implemented in **SICStus Prolog**, ProB's kernel does not naively compile B into imperative code; instead it leverages Prolog's logic variables, backtracking search, **Finite-Domain Constraint Logic Programming (`CLP(FD)`)**, and **coroutining / attributed variables**:

1. **Coroutining for non-constructive constraints**: When evaluating complex formulas (universal quantifiers, set membership, relational inverses, or guarded set comprehensions) whose variables are not yet grounded, ProB suspends (delays) the constraint rather than blindly enumerating the full domain. As soon as sibling conjuncts or operation context narrow or instantiate relevant variables, suspended constraints wake up immediately to propagate and prune illegal branches.
2. **Finite instantiation of deferred sets**: B specifications routinely declare abstract `DEFERRED` sets without fixing their elements or cardinality. To make automated animation and explicit-state checking terminate, ProB assigns each deferred set a small configurable finite cardinality (analogous to the small-scope hypothesis), turning higher-order sets and relations into finite constraint satisfaction problems.
3. **Direct solving of declarative data types**: ProB natively handles sets, binary relations, partial/total functions, injections/surjections/bijections, sequences, and integer arithmetic. On every operation step, ProB automatically solves all input combinations satisfying `PRE`/`SELECT` guards and `ANY` locals, showing the user or model checker exactly which operations and concrete arguments are currently enabled.

This constraint kernel frees specifiers from hand-crafting test inputs: whenever a specification is mathematically consistent, ProB brings it to life automatically across its state space.

## 3. Four Automated Pure-Specification Verification Capabilities

Without touching a single line of target implementation code, ProB provides four interlocking specification analyses over B abstract machines:

### 1. Interactive and Randomized Specification Animation

At startup, ProB solves `PROPERTIES` (static constant axioms) and `INITIALISATION`. If `PROPERTIES` or `INITIALISATION` is self-contradictory, ProB flags it immediately—enforcing the foundational **satisfiability gate** so downstream verification never rests on an empty state space.

From an initial state, the animator computes all enabled operations and legal parameter bindings at each step. Users can step interactively—inspecting state variables and invariants—or run randomized animation to probe deep states and check dynamic behavior against domain intuition.

### 2. Automated Consistency and Deadlock Model Checking

ProB's core model checker systematically explores the state space (using breadth-first or mixed search), performing multiple sanity checks at every newly discovered state:

- **Invariant violation checking**: Evaluates every conjunct of `INVARIANT`; if a legal operation transitions into an invariant-violating state, exploration halts and outputs a shortest counterexample sequence from initialization.
- **Deadlock detection**: Detects any reachable state in which no operation is enabled (all guards/preconditions are unsatisfiable). Unless explicitly intended as a terminal domain state, unexpected deadlocks reveal missing recovery transitions, overly strict guards, or protocol stalls.
- **Assertion and well-definedness errors**: Checks `ASSERTIONS` blocks and catches expression **well-definedness** errors (division by zero, applying a partial function outside its domain, applying a non-functional relation as a function)—subtle faults routinely missed by manual reading.
- **State-space visualization and operation coverage**: ProB builds a directed graph of explored states for visual inspection and reports **which operations and transitions were actually fired**. An operation with zero hits across the entire reachable state space signals an unsatisfiable guard or unreachable precondition state.

### 3. Automated Refinement Checking

Stepwise refinement is central to the B Method: starting from a clean abstract machine and progressively introducing concrete data structures and control details. Traditional B tools require authoring a correct **gluing invariant** before attempting refinement POs—and gluing invariants are notoriously difficult to get right on the first try.

ProB introduces **automated trace refinement checking requiring no manual gluing invariant**: it runs abstract machine $M_A$ and concrete machine $M_C$ in lockstep, verifying that every sequence of operation calls and return values observable in $M_C$ is permitted by $M_A$. Whenever $M_C$ deviates, ProB returns a concrete refinement counterexample trace, dramatically lowering iteration cost during refinement.

### 4. CSP Integration, Temporal Properties, and State-Space Reduction

As the toolset matured, Leuschel and Butler's *STTT* 2008 paper added key capabilities for concurrent and industrial-scale models:

- **Combined CSP and B (`CSP-B`)**: B excels at data-rich state and set-theoretic invariants but is awkward for explicit control flow and concurrent process synchronization, whereas CSP (Communicating Sequential Processes) is the exact complement. ProB lets a CSP process guide a B machine's control flow, jointly animating and model-checking their synchronized product to verify protocol orderings and data invariants together.
- **Temporal-logic checking**: Beyond single-state safety invariants and deadlocks, ProB checks multi-step temporal properties (liveness and response), catching livelocks and paths that fail to reach goals.
- **Symmetry reduction**: Because B models rely heavily on symmetric deferred sets (e.g., `USER`, `PID`), permuting element names generates huge numbers of isomorphic states. ProB implements multiple symmetry-reduction strategies—**permutation flooding**, canonicalization via the graph-isomorphism tool **`nauty`**, and hash markers—compressing explored states by orders of magnitude without missing invariant violations.

## 4. Cooperative Workflow: Dividing Labor Among Animation, Model Checking, and Proof

Leuschel and Butler emphasize a pragmatic formal-engineering philosophy: **automated model checking and interactive theorem proving are not rivals, but sequential relays**:

1. **Drafting**: Interactive animation and initial-state solving immediately confirm satisfiability of static axioms/initialization and verify that operations fire as intended;
2. **Self-checking**: Automated consistency and deadlock checking over small deferred-set scopes clears out the bulk of missing invariants, over-strict guards, well-definedness faults, and unreachable operations;
3. **Refinement**: Automated trace refinement checking confirms behavioral alignment between abstract and refined machines, guiding construction of the gluing invariant;
4. **Closure**: The battle-tested, clean specification is handed to theorem provers such as Atelier B for final mathematical proof across unbounded scopes.

Empirically, this "ProB animation + bounded model checking first, theorem proving second" loop avoids wasted proof attempts on broken specifications and makes B specifications vastly more accessible to non-prover domain reviewers.

## 5. Methodological Takeaways for Pure-Specification Validation Loops

Though born in the B ecosystem, ProB's architecture for turning declarative set-theoretic specifications into executable self-checking loops supplies four concrete gates for any state-machine and contract-based specification workflow:

1. **Initialization and static-axiom satisfiability gate**: Before checking any safety invariant, verify that `PROPERTIES ∧ INITIALISATION ∧ INVARIANT` has at least one witness; an empty initial set makes all universal properties pass vacuously.
2. **Unexpected deadlock / sink-state gate**: Explore reachable states automatically to confirm that—outside explicitly declared domain terminal states—no state disables all operation guards simultaneously, returning shortest counterexample traces whenever one does.
3. **100% in-model reachability of operation guards and branches**: Rely on constraint solving rather than hand-fed inputs to verify that every modeled operation and guard branch actually fires from initialization; zero hits indicate a dead guard or broken internal state path.
4. **Layered "bounded automated bug-finding → refinement/proof closure" discipline**: Do not defer design validation until code or complete manual proofs exist; finite-domain constraint solving, symmetry reduction, and visual counterexamples establish a deterministic, reproducible pure-specification verification loop at minimal cost.
