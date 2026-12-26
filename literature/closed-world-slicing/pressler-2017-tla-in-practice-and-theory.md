# TLA+ in Practice and Theory (Parts 1 & 4): Discrete Dynamical Systems, Nondeterminism as Abstraction, and Refinement Order

> Author: Ron Pressler
> Source: Technical blog series *TLA+ in Practice and Theory*, Part 1: *The Principles of TLA+* (2017-05-25, `https://pron.github.io/posts/tlaplus_part1`) and Part 4: *Order in TLA+* (2017-06-15, `https://pron.github.io/posts/tlaplus_part4`)
> Type: Technical reading notes (original copyright belongs to the author)

These notes synthesize Parts 1 and 4 of Ron Pressler's 2017 essay series *TLA+ in Practice and Theory*. Rather than teaching syntax, the series unpacks the mathematical foundations and engineering philosophy underlying TLA+.

Part 1 opens with Amazon Web Services's industrial experience report and contrasts TLA+'s "ordinary mathematics + discrete dynamical systems" paradigm against programming-language theory and constructive proof assistants (Coq, Isabelle, Lean, dependent types). Part 4 examines TLA+'s module encapsulation, information hiding ($\exists\exists$), open-system contracts, component composition, behavioral equivalence, and the abstraction/refinement partial order ($A \implies B$), placing TLA+ refinement alongside process-algebra simulation, type systems, and Galois connections on one unified mathematical map.

Together, the two essays answer four core questions:
- Why design-level specifications should be decoupled from programming languages, modeling computation as discrete dynamical systems akin to ordinary differential equations rather than computable functions;
- Why the exact mathematical meaning of *abstraction* is behavioral superset and nondeterminism;
- How open-system rely–guarantee contracts and component composition unify into logical conjunction and implication;
- Why first-class abstraction and nondeterminism eliminate the need for intricate subroutine wiring in practice, letting engineers verify isolated components closed by loose nondeterministic environment abstractions.

## 1. Part 1: The Philosophy of TLA+ — Discrete Dynamical Systems Decoupled from Programming Languages

### 1. Engineering Motivation and Three Families of Specification Languages

Pressler begins with AWS's 2015 CACM report: even after deep design reviews, code reviews, static analysis, stress testing, and fault injection, fault-tolerant concurrent systems still hide subtle *design bugs*—code faithfully implementing a design that fails under rare interleavings. Natural-language documents and pseudocode are too vague, while production code buries the core design under millions of details. Engineers need a standalone design-level specification language capturing the essence of an algorithm in a few hundred lines that a model checker (TLC) can test automatically.

Pressler situates TLA+ within three classes of formal specification tools:

| Specification Class | Representative Tools | Strengths | Trade-offs and Limitations |
|---|---|---|---|
| Code-embedded contracts | JML, ACSL, Spec#, Dafny, SPARK | Verifies individual functions/classes tightly coupled to code | Poorly suited to global system properties ("every request eventually receives a response", "global durability") |
| Unified programming & proving systems | Coq, Isabelle, Lean, Agda, Idris | Theoretically enables end-to-end verification from top spec to machine code | Steep proof/learning cost; currently viable only for very small high-assurance kernels |
| Standalone design-level specification languages | Z, VDM, B/Event-B, ASM, TLA+ | Concise, general, scalable; targets concurrency and global design directly | Deliberately gives up compiling to fast executable code and end-to-end code proofs; complements static analysis |

### 2. Discrete Dynamical Systems vs. Computable Functions: Rejecting the Whorfian Syndrome

Part 1's central contrast pits the programming-language-theory tradition (equating computation with computable functions and seeking to unify math and code via constructive mathematics) against Lamport's ordinary-mathematics paradigm:

- Constructive mathematics centers on computable functions—primarily **sequential algorithms**—whereas the hardest software bugs live in **concurrent, interactive, non-terminating systems**.
- Programming languages carry heavy syntax, object models, and memory models to compile efficient machine code and organize million-line codebases; a design specification is tens to hundreds of lines and needs no runtime performance. Just as physicists model continuous dynamical systems with ordinary differential equations (ODEs) rather than inventing a "resistor-capacitor algebra", TLA+ uses ordinary classical mathematics (ZFC set theory + minimal temporal logic of actions) to model all computation uniformly as **discrete dynamical systems** (behaviors as sequences of states). Batch, concurrent, distributed, real-time, and hybrid cyber-physical systems all live in one logic, with zero semantic gap between algorithms and properties—they sit along one continuum of abstraction.

Pressler uses this lens to debunk three persistent myths and invoke Lamport's **"Whorfian syndrome"** (confusing properties of a notation with properties of reality):

1. **"TLA+ is only for distributed systems"**: false—TLA+ has no built-in processes or messages; it simply shines brightest where concurrency and distribution are hardest.
2. **"TLA+ mistakenly treats state as global"** (answering Carl Hewitt's critique): writing a position vector $\mathbf{x} = (x_1, \dots, x_n)$ for $n$ particles does not mean particles instantaneously know each other's positions. Global state notation simplifies assertional proofs and lets us write physically unrealizable high-level specs (such as linearizability—"distributed transactions appear instantaneous") and prove concrete distributed algorithms refine them.
3. **"TLA+ is not higher-order"**: being "higher-order" is a property of a formal system and its domain of discourse, not reality (just as a second-order ODE $\ddot{x} = -x$ reduces to two first-order ODEs, first-order ZFC set theory directly expresses second-order properties over the natural numbers).

## 2. Part 4: Encapsulation, Information Hiding, Open Contracts, and Composition

Part 4 first reviews TLA+'s module mechanics (`EXTENDS`, `INSTANCE ... WITH`, `LOCAL`, Leibniz substitutability of operators, and the subtle non-distributivity of substitution over `ENABLED` and fairness—which can even turn a machine-closed spec into a non-machine-closed one), then addresses three deep semantic pillars:

### 1. Model-Based Specifications Beat Axiomatic Specifications

Axiomatic/algebraic specification tries to define an interface solely by listing property axioms (e.g., stack axioms). Citing Lamport's 1980s experience, Pressler notes that for non-trivial concurrent systems (such as a concurrent B-tree), pure axiomatic specs break down in engineering practice: staring at a pile of axioms, humans cannot reliably tell whether constraints are missing or subtly contradictory.

The practical solution is **model-based specification**: write a minimal reference model (such as a stack `IStack` using an internal sequence `buf`), and hide the internal variable using **temporal existential quantification $\exists\exists$**:

$$\text{Stack} \triangleq \exists\exists\; buf : \text{Internal}(buf)!\text{IStack}$$

External observers see only `in` and `out`; any implementation matching the visible behaviors of that model is legal.

### 2. Open-System Contracts and Composition as Logical Conjunction

A system $M$ and its environment $E$ form the closed system $E \land M$. Specifying an open component (e.g., a service returning half of every even input) via $M$ alone is too strong (implicitly assuming $E = \text{TRUE}$, demanding correctness under every environment), whereas plain implication $E \implies M$ is theoretically slightly too weak—if the environment violates $E$ at step 10 by sending an odd number, $E$ becomes false for the whole behavior, legally permitting $M$ to misbehave back at step 2 by predicting the future violation. Strictly, rely–guarantee requires the specialized operator $E \xrightarrow{+} M$ ($M$ holds on every finite prefix so long as $E$ held on that prefix); in practice, because implementable machine-closed systems cannot predict the future, $E \implies M$ usually suffices.

Pressler then demonstrates that call stacks, sequential composition $a; b$, parallel composition $a \parallel b$, and even fair `ParallelOr` can all be encoded using logical conjunction $\land$ and variable hiding—precisely to show **why you rarely need such low-level plumbing in practice**.

Conjunction $\land$ is universal composition because of **nondeterminism**: each component constrains only its own transitions while leaving the environment completely unconstrained (maximally nondeterministic). Conjoining components ($A \land B$) intersects their allowed behavior sets—**accumulating constraints and narrowing overall nondeterminism**.

## 3. Abstraction Is Nondeterminism: Refinement Order, Auxiliary Variables, and Cross-Paradigm Unity

### 1. Abstraction = Behavioral Superset = Logical Implication ($A \implies B$)

Algorithm $A$ implements/refines abstraction $B$ iff every behavior of $A$ is a behavior of $B$—written in TLA simply as logical implication:

$$A \implies B$$

Behaviors form a Boolean lattice ordered by implication: bottom is `FALSE` (empty behavior set), top is `TRUE` (all behaviors), join is $\lor$, and meet is $\land$. From this perspective, **abstraction—like input and concurrency—is mathematically identical to nondeterminism**: abstraction $B$ is a conservative over-approximation obtained by dropping implementation constraints; any property proved for the broader $B$ automatically holds for every more concrete refinement $A$.

With hidden state, $(\exists\exists w : F) \implies (\exists\exists v : G)$ reduces to $F \implies (\exists\exists v : G)$. Because TLC cannot check $\exists\exists$ directly, practitioners use Abadi and Lamport's (1988/1991) **refinement mapping** theorem: define a state function mapping states of $F$ to states of $G$ (yielding $\bar{G}$) and check $F \implies \bar{G}$. Whenever $F$'s current state lacks information needed for the mapping (e.g., a running average storing only sum and count vs. an abstract spec storing all past inputs, or choosing numbers lazily vs. choosing ten upfront), augmenting $F$ with behavior-preserving **history variables** or **prophecy variables** guarantees existence of a refinement mapping.

### 2. Unifying Process Algebra, Type Systems, Galois Connections, and Parameterization

Pressler aligns TLA's implication order with four major theoretical frameworks:

| Framework | Core Order / Equivalence Notion | Exact Correspondence in TLA+ |
|---|---|---|
| Process algebra (Milner / Hoare) | Forward simulation, backward simulation, bisimulation | Forward simulation corresponds to TLA refinement with **history variables**; backward simulation corresponds to **prophecy variables** |
| Type systems | Subtyping + inhabitation (value has type) | TLA dissolves the type (property) vs. inhabitant (algorithm) split—both sit along one continuous implication order |
| Abstract interpretation (Cousot) | Galois connections between posets | Forward and inverse images induced by a refinement mapping form a Galois connection making abstraction explicit |
| Higher-order parameterization | Quantifying over implementations $\forall G : (G \implies Q) \implies (F \land G \implies P)$ | Collapses by propositional tautology to first-order $F \land Q \implies P$—**nondeterminism *is* parameterization**: substitute abstract property $Q$ directly without quantifying over concrete $G$ |

## 4. Methodological Implications for Local Slicing and Closed-World Modeling

Pressler's two essays provide the strongest mathematical foundation for "cutting 95% of the periphery to verify the 5% core in a closed model":

1. **Replace cut-out peripheral implementations with nondeterministic properties**: because $F \land Q \implies P$ guarantees correctness for *every* concrete component $G$ satisfying $Q$, slicing out a peripheral subsystem never means writing a miniature mock stub—it means replacing it with a loose, nondeterministic environment abstraction $Q$ so the 5% core runs closed and independently.
2. **Use peripheral-stub bloat as a slice-boundary alarm**: because a sound abstraction is a behavioral superset, if silencing spurious errors in the core slice forces you to cram deterministic branches, routing logic, and internal state variables back into the peripheral stand-in, the slice cut was placed inside a tightly coupled pipeline rather than on a real abstraction boundary.
3. **Separate notation from reality and reject the Whorfian syndrome**: freely use global-state invariants and physically unrealizable high-level reference specs as verification yardsticks without mistaking programming-language constraints for domain essence.
