# Specifications Are Not (Necessarily) Executable

> Authors: Ian J. Hayes, Cliff B. Jones (companion theoretical extension: Tobias Nipkow)
> Source: *Software Engineering Journal*, Vol. 4, No. 6, November 1989, pp. 330–338, DOI: `10.1049/sej.1989.0045`; companion bias-free nondeterminism theory: T. Nipkow (1986), *Non-deterministic Data Types: Models and Implementations*, *Acta Informatica*, Vol. 22, No. 6, pp. 629–661, DOI: `10.1007/BF00264291`
> Type: Technical reading notes (original copyright belongs to the authors/publishers)

This paper is one of the most famous polemics in the history of formal methods. In the late 1980s, anxiety over how to validate formal specifications with users fueled enthusiasm for *executable specification languages*—the idea of writing specifications as directly runnable prototypes and checking requirements by running test cases. Ian Hayes (a leading contributor to Z) and Cliff Jones (founder of VDM) joined forces to dismantle the dogma that specifications ought to be executable. They argue that crippling a specification language's expressiveness to guarantee executability systematically forces specifiers into premature algorithmic construction and arbitrary deterministic choices, degrading clear statements of *what* into bloated, implementation-biased descriptions of *how*. In companion work, Tobias Nipkow (1986) formalized bias-free refinement and implementation correctness for nondeterministic data types using multialgebras and simulation relations. These notes answer four questions: why non-executable, implicit specifications surpass executable ones in expressiveness and clarity; how classic examples (integer square root, sorting, and maximum/set selection) expose how executability destroys nondeterminism; how non-executable specifications are validated and turned into code; and what mathematical relation governs refining a nondeterministic specification into a deterministic implementation.

## 1. Core Thesis: Why Executability Is the Enemy of Abstraction

Hayes and Jones do not deny the localized value of rapid prototyping for exploring fuzzy requirements, nor do they object when a simple specification happens to be executable (hence the parenthetical *necessarily* in the title). Their target is **making executability a design premise or mandatory gate for specification languages**.

Specifications and programs serve fundamentally different roles in software development:

- **A specification's goal is communication and contract**: it must state which outcomes are acceptable in the clearest, most concise form amenable to human comprehension and mathematical reasoning, while intentionally **preserving implementer freedom** (choice of data structure, algorithm, and nondeterministic discretion).
- **An executable program's goal is constructive computation**: to produce an output on a machine, it must supply a finite, deterministic, step-by-step evaluation strategy.

Requiring specifications to be executable triggers three immediate pathologies:

1. **Outlawing the most natural mathematical tools**: infinite sets, real numbers, unbounded universal/existential quantification, and implicit inverse relations (characterizing an answer by the property it satisfies rather than a recipe to compute it) are generally impossible to execute efficiently and are banned or severely restricted.
2. **Destroying nondeterminism and underspecification**: real contracts often care only that a result satisfies a property, not which of several valid answers is chosen. Forced executability compels the specifier to commit to a deterministic policy (such as traversing in insertion order or breaking ties by smallest key), freezing implementer freedom into a contractual obligation.
3. **Systematically injecting implementation bias**: the more a specification looks like runnable code, the harder it becomes for readers and future maintainers to tell genuine requirements apart from algorithmic scaffolding and data-structure layout added merely to make the prototype run.

## 2. Classic Counterexamples: Implicit Specification vs. Executable Construction

Through elementary yet devastating examples, the paper exposes the gap between implicit pre-/post-condition specifications and executable encodings.

### 1. Integer Square Root and Inverse Definitions
In VDM/Z style, an implicit post-condition defines the integer square root $r$ of a natural number $n$ in a single pure mathematical line:
$$r \in \mathbb{N} \land r^2 \le n < (r + 1)^2$$
(or for real square roots, directly via $r^2 = x$ within tolerance $|r^2 - x| \le \varepsilon$).

This line derives its power from using the **inverse operation** to state the acceptance criterion directly; any reader can verify its correctness at a glance without knowing how to compute it. Making it executable forces the specification to encode Newton iteration, binary search, or brute-force search—multiplying its length and binding complexity and numerical approximation choices into the specification.

### 2. Sorting
A declarative sorting specification characterizes the relation between input sequence $in$ and output sequence $out$ with two transparent properties:
- **Orderedness**: elements of $out$ are arranged in non-decreasing order;
- **Permutation**: $out$ and $in$ contain the exact same elements with identical multiplicities (equal as bags/multisets).

This implicit specification favors neither quicksort, mergesort, nor heapsort. Executing it literally forces an exponential generate-and-test enumeration over all permutations of $in$; rewriting it into a recursive divide-and-conquer function to make it fast turns the specification into a specific sorting algorithm, forfeiting its role as the shared contract for all valid sorting implementations.

### 3. Maximum and Nondeterministic Selection from Sets or Multisets
Consider selecting a maximum element (`max`) from a non-empty set of records compared by a key, or selecting any element satisfying a predicate:

- In predicate logic, this is simply $m \in S \land (\forall x \in S.\; key(x) \le key(m))$.
- When **multiple records share the maximum key**, the implicit specification is naturally **nondeterministic**: returning any tied maximum is legal.
- Yet making the specification executable forces representing the set as an ordered collection (list or array) and specifying "return the first (or last) maximum encountered during traversal". That seemingly innocuous step injects **implementation bias**: a contract that only required returning *one* highest-scoring record is silently narrowed to returning the earliest under an arbitrary traversal order, ruling out future parallel reductions or hash-table implementations.

## 3. Validating and Implementing Non-Executable Specifications

Answering the objection "if you cannot run a specification, how do you know it is right?", Hayes and Jones outline two complementary practices:

1. **Property derivation and theorem proving (instead of sample execution)**: to validate whether an abstract specification matches intent, derive its **logical consequences (theorems)** and review them with domain experts (e.g., proving invariant preservation, existence of outputs, or boundary behavior). Unlike execution tests that sample isolated inputs, inspecting derived consequences exposes logical flaws at the right level of abstraction.
2. **Data reification and algorithmic refinement**: in VDM and related methods, the bridge from abstract mathematical models (sets, maps, relations, implicit post-conditions) to executable code is **stepwise refinement**, not turning specifications into pseudocode. One first writes *what* using bias-free abstract types, then introduces concrete data structures (arrays, trees, hash tables) during design, proving that concrete operations simulate the abstract specification while legally **reducing nondeterminism** within the post-condition.

*(Note: This paper sparked a decades-long scholarly debate—notably Norbert E. Fuchs's 1992 response, "Specifications are (preferably) executable", arguing that logic programming and animation tools can animate specification subsets without losing abstraction, later inspiring animators such as ProB. Even with modern model checking and animation, however, Hayes and Jones's warning—never compromise abstraction or introduce spurious determinism merely to satisfy executability—remains a core rule.)*

## 4. Companion Theory: Nipkow (1986) on Nondeterministic Data Types and Simulation

Cliff Jones's treatment of bias-freedom in VDM (1990, §9.3) focused largely on retrieve functions for deterministic operations. When specifications embrace **nondeterminism** as Hayes and Jones advocate (allowing multiple legal outcomes from the same state), how do we formally define when a concrete implementation faithfully realizes a nondeterministic abstract specification?

Tobias Nipkow's *Non-deterministic Data Types: Models and Implementations* (1986) provides the classic answer:

- **Multialgebra semantics**: generalizes universal-algebra operations from single-valued functions to operations returning **sets of possible outcomes** (powerdomain-like structures), giving nondeterministic abstract data types an exact model-theoretic foundation.
- **Simulation in place of single-valued equality**: because a concrete implementation is typically *more deterministic* than its abstract specification (often fully deterministic—which is valid refinement narrowing implementer freedom), one cannot demand equality of output sets. Instead, a model-theoretic **simulation relation** requires that every observable output produced by the concrete implementation lies within the set permitted by the abstract specification and that concrete state transitions are simulated by abstract ones.
- **Distinguishing valid refinement from illegal implementation bias**: Nipkow's framework mathematically grounds Hayes and Jones's engineering insight—**preserving nondeterminism in the specification is good, picking one deterministic branch in an implementation is valid refinement, and elevating an implementation's chosen branch into the sole contractual requirement is implementation bias**.

## 5. Methodological Implications for Specification Design and Legacy Reverse Modeling

When authoring a specification greenfield, the temptation to "run it and see" pulls authors toward code-like specs. When **reverse-modeling a specification from legacy code**, that gravitational pull is ten times stronger—because **existing code is inherently executable and deterministic**. Every tie-break, hash iteration order, and multi-error precedence already yields a single concrete result in the code.

Hayes–Jones (1989) and Nipkow (1986) therefore translate into a **De-determinization Relaxation Rule** for legacy reverse modeling:

1. **De-determinization Test**: for any deterministic behavior observed in legacy code (breaking ties by minimum ID, reporting validation error A before error B, round-robin load balancing, returning elements in insertion order), ask: **"If an implementation chose another valid result satisfying the same goal, or chose nondeterministically across implementations or calls, would the external contract actually break?"**
2. **Prefer Implicit `pre`/`post` Relations Over Transcribed Function Bodies**: when lifting contracts from legacy code, default to implicit `pre`/`post` predicates rather than translating the code's imperative steps into explicit specification functions. Tighten an implicit relation into a uniquely determined rule only when there is affirmative evidence that alternative outputs violate an external commitment.
3. **Explicitly Separate Determined Commitments from Implementer Freedom**: code can exhibit only one concrete deterministic branch; a sound specification uses implicit relations and nondeterminism (or explicit `implementation-defined` / `nondeterministic` determinacy classifications) to keep the floor every implementation must obey cleanly separated from the particular strategy the current codebase happens to use.
