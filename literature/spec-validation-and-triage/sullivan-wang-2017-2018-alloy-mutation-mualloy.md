# Automated Test Generation and Mutation Testing for Declarative Specifications: The AUnit and MuAlloy Frameworks

> Authors: Allison Sullivan, Kaiyuan Wang, Razieh Nokhbeh Zaeem, Sarfraz Khurshid (companion tool papers: Kaiyuan Wang, Allison Sullivan, Sarfraz Khurshid)
> Source: *ICST 2017*, pp. 264–273, DOI: `10.1109/ICST.2017.31` (companion tool papers: MuAlloy — *ICSE Companion 2018*, pp. 29–32, DOI: `10.1145/3183440.3183488`; AUnit Analyzer — *ICST 2018*, pp. 398–403, DOI: `10.1109/ICST.2018.00047`)
> Type: Reading Note (original copyright held by the authors/publisher)

This reading note integrates three foundational papers from Sarfraz Khurshid's group at the University of Texas at Austin on testing declarative specifications: *"Automated Test Generation and Mutation Testing for Alloy"* (ICST 2017) and its two companion tool papers, *"MuAlloy: A Mutation Testing Framework for Alloy"* (ICSE 2018 Companion) and *"AUnit: A Test Automation Tool for Alloy"* (ICST 2018). Although Alloy offers push-button SAT-based simulation (`run`) and assertion checking (`check`), over a decade of teaching and engineering use showed that users—even experts—persistently struggle with one question: *"How do I systematically test my Alloy specification itself?"* Declarative specifications lack imperative entry points, control flow, branches, and return values, preventing direct reuse of JUnit or line coverage; when a specification suffers from **underconstraint** (admitting invalid valuations) or **overconstraint** (rejecting valid valuations, or rendering implication antecedents unsatisfiable so enlarging scopes merely builds false confidence), ad-hoc manual simulation misses bugs easily. These papers answer four concrete questions: how to define unit test cases, execution semantics, and model coverage criteria rigorously for control-flow-free Alloy specifications (**AUnit**); how to generate specification test suites automatically via black-box enumeration, white-box coverage, and mutation; how to define AST mutation operators for Alloy's relational/first-order constructs and eliminate equivalent mutants automatically via SAT / Alloy$^*$ (**MuAlloy**); and how effective each technique is on real buggy models and coursework submissions.

## 1. AUnit Foundations: Bringing Unit Testing and Model Coverage to Declarative Specifications

Imperative testing follows "supply input → execute program → assert output," whereas Alloy executes constraint solving over first-order relational logic. Sullivan et al.'s **AUnit** framework redefines the three pillars of unit testing for declarative specifications:

1. **Test case**: A pair $\langle v, c \rangle$, where $v$ is a **valuation** (a concrete assignment to signatures and relations—either complete or partial, letting SAT fill remaining holes) and $c$ is a **command** naming the predicate, assertion, or `fact` under test and its expected truth value. In ICST 2018's **AUnit Analyzer**, three native constructs formalize this: `val` paragraphs for named valuations, `@Test` annotations for test commands, and `@cmd{...}` to reference locally quantified atoms inside `val` when testing parameterized predicates.
2. **Test execution**: Test $t = \langle v, c \rangle$ passes iff valuation $v$ is a valid solution to command $c$ under the given scope (satisfying model `fact`s and command constraints); otherwise it fails. **Test execution is therefore constraint checking rather than general solving.** Positive tests (expected pass) directly expose **overconstraint**, while negative tests (negating commands such as `!Acyclic`) directly expose **underconstraint**.
3. **Model coverage**: Lacking statements and branches, AUnit defines coverage requirements over value-domain shapes of syntactic constructs (ICST 2017 Table I), ensuring tests exercise representative shapes:

| Alloy Syntactic Construct | Test Requirements | Targeting Constraint Template |
|---|---|---|
| Signature $s$ / relation $r$ / expression $e$ | $\|x\| = 0$, $\|x\| = 1$, $\|x\| \ge 2$ | `{#x = 0}`, `{#x = 1}`, `{#x > 1}` |
| Logical formula $f$ | $f = \text{true}$, $f = \text{false}$ | `{f}`, `{!f}` |
| Quantified formula (domain $d$, body $b$) | $\|d\|=0$ (vacuously true); $\|d\|=1$ with $b$ true/false; $\|d\|\ge 2$ with $b$ all-true, all-false, and mixed true/false | `{#d = 0}`, `{#d = 1 && b}`, `{#d > 1 && some e: d \| b && some e: d \| !b}` (6 items total) |

In ICST 2017's singly linked list example, a buggy `Acyclic` predicate mistakenly uses transitive closure `^link` instead of reflexive transitive closure `*link`:

```alloy
pred Acyclic() {
  some List.head => some n: List.head.^link | no n.link
}
```

On the one-node acyclic valuation `Val2` (`List = L, Node = N, head = L->N, no link`), `List.head.^link` is empty, falsely rejecting the valid list; running `Test2: run { Val2 and Acyclic }` fails immediately and pinpoints the overconstraint.

## 2. Three Automated Specification Test-Generation Strategies

Building atop AUnit's definitions and Kodkod's evaluator API, Sullivan et al. (ICST 2017) introduce three fully automated test-generation algorithms:

### 1. Black-Box Enumeration (`AGenBB`)

`AGenBB` adapts bounded-exhaustive testing to Alloy: execute the empty command $\varepsilon$ (`run {}`) to enumerate all non-isomorphic instances up to scope $S$, then evaluate every `pred` and `assert` on each instance purely via Kodkod's `eval` API without extra SAT calls (pairing true outcomes with `P` and false outcomes with `!P`). To cover `fact` violations as well, `AGenBB` constructs a variant model $M'$ (`negateFacts(M)`) replacing all `fact`s with the disjunction of their negations, picking one instance per size $k \in [0, S]$ with `run {} expect 0`. Its drawbacks are huge suite sizes and explosion in the negated-`fact` space.

### 2. White-Box Coverage-Driven Generation (`AGenCov`)

`AGenCov` reduces targeted generation to a SAT-solving feedback loop: extract the full list of model coverage requirements `criteria`, and iteratively conjoin targeting constraints (table above) as temporary `fact`s. Two assembly modes are compared:
- **Unique-targeting**: Solves one requirement at a time, wasting one SAT call per infeasible criterion;
- **Multi-targeting**: Disjoins all remaining uncovered targeting constraints (`c1 || c2 || ... || cn`) in a single SAT query. Whenever satisfiable, Kodkod's evaluator marks off every criterion incidentally satisfied by the returned instance; if unsatisfiable under model `fact`s, `AGenCov` strips `fact`s and retries to distinguish "blocked by `fact`s" from "infeasible at this scope."

This loop produces remarkably compact, non-isomorphic suites suitable for human oracle labeling (supported visually in ICST 2018's AUnit Analyzer).

### 3. Mutation-Driven Generation (`AGenMu`)

`AGenMu` directly harvests counterexamples from bounded equivalence checks during mutation testing: any counterexample proving a mutant non-equivalent to the original model is automatically a test case killing that mutant. A greedy set-cover pass (Algorithm 6) records all unkilled mutants incidentally killed by each selected test, yielding a near-minimal suite achieving 100% mutation score.

## 3. MuAlloy: Declarative Mutation Testing and Automated Equivalent-Mutant Detection

Bringing mutation testing to Alloy hinges on a pivotal conceptual advantage: **whereas detecting equivalent mutants in imperative code is undecidable, in bounded-scope Alloy specifications equivalence reduces directly to SAT solving (or higher-order solving via Alloy$^*$)**.

### 1. Alloy AST Mutation Operators

From the initial 9 operators in ICST 2017 (Table II), the open-source Java CLI **MuAlloy** (ICSE 2018, backed by strongly typed `AlloyParser` separating expression/formula AST nodes and flattening `&&`/`||` lists) standardizes 9 AST mutation operators:

| Code | Operator Name | Representative Mutation |
|---|---|---|
| **MOR** | Multiplicity Operator Replacement | `lone sig` $\to$ `one sig` (signature or field multiplicity) |
| **QOR** | Quantifier Operator Replacement | `all` $\to$ `some`, `no`, `one`, `lone` |
| **UOR** | Unary Operator Replacement | `a.*b` $\to$ `a.^b` |
| **BOR** | Binary Operator Replacement | `a => b` $\to$ `a <=> b`; swapping set/logic binary operators |
| **LOR** (2017: **IID** integer inc/dec) | Formula List Operator Replacement | `a && b` $\to$ `a || b` |
| **UOI** (2017: **IOBU**) | Unary Operator Insertion | `a.b` $\to$ `a.~b` |
| **UOD** (2017: **OD**) | Unary Operator Deletion | `a.*~b` $\to$ `a.*b` |
| **BOE** | Binary Operand Exchange | `a => b` $\to$ `b => a` |
| **IEOE** | Imply-Else Operand Exchange | `a => b else c` $\to$ `a => c else b` |

### 2. SAT-Based Equivalent-Mutant Checking with Signature Canonicalization

For each warning-free compiling AST mutant $mu$, MuAlloy runs a **localized bounded equivalence assertion** against original model $m$ scoped only to the mutated paragraph (ICST 2017 Alg. 5 / ICSE 2018 Sec. 3B):
- **Mutation inside a `sig`**: First applies **canonicalization** to both original and mutant signatures—lifting signature multiplicities and field cardinality constraints out into standalone predicates (e.g., relaxing `one sig S { r: T lone->one U }` to `sig S { r: T -> U }` plus `pred sigFact()`), then checks equivalence of the two extracted constraint predicates;
- **Mutation inside a `fact`**: Converts both original and mutant `fact`s into ordinary `pred`s and checks equivalence;
- **Mutation inside a `pred` / `fun` / `assert`**: Compares original and mutant definitions directly within one equivalence-check module.

Because higher-order relational equivalence occasionally exceeds standard Alloy 4.2's first-order fragment, ICST 2017 uses **Alloy$^*$** for higher-order equivalence checks. If no counterexample exists within scope, the mutant is discarded as **equivalent**; otherwise, the counterexample valuation is encoded as a killing AUnit test case (deliberately omitting `expect`, since the original model may itself be buggy and human oracle confirmation is required).

During mutation testing (Alg. 4 / ICSE 2018 Alg. 2), MuAlloy executes test suite $T$ on both original model $M$ and each non-equivalent mutant: a mutant is killed iff at least one test flips satisfiability between $M$ and the mutant, reporting the overall **Mutation Score**.

## 4. Empirical Evaluation: Coverage, Mutation Score, and Real Bug Detection

### 1. Coverage and Mutation Scores on Correct Models (ICST 2017, 7 Benchmarks)

Across `List`, `BinaryTree`, `FullTree`, `Handshake`, `N-Queens`, `Farmers`, and `Dijkstra` (scope 5 equivalence checks):
- **Suite size and model coverage**: `AGenCov` produced tiny suites (8–18 tests) yet achieved the highest model coverage overall (87.4%–100.0%). `AGenBB` generated thousands of tests (86–5,004) while lagging sharply on `Farmers` (57.7%) and `Dijkstra` (64.7%). `AGenMu` produced compact suites (10–40 tests) with the fastest generation/execution, achieving 63.0%–73.4% coverage since it optimizes mutation kill rather than coverage.
- **Equivalent mutants exposing redundancy**: On `Handshake`, **43 of 121** valid mutants (>1/3) proved equivalent—because overlapping constraints between signatures and `fact`s left numerous syntactic mutations semantically inert.
- **Mutation score**: `AGenMu` achieves 100% by construction; `AGenBB` generally outscored `AGenCov` (e.g., `Handshake` 76.9% vs. 11.5%), though both dropped to 2.0% on `Farmers` where most argument combinations for parameterized predicates are trivially unsatisfiable.

### 2. Real Bug-Detection Effectiveness (ICST 2017)

Tested against two real fault suites:
- **Two genuine bugs shipped in the official Alloy 4.1.10 distribution**: Underconstrained `Farmers` (`CrossRiver` checked eating rules on only one bank) and overconstrained `Dijkstra` (`GrabbedInOrder` restricted solutions to trivial instances). Both `AGenBB` (9,769 / 287,004 tests) and `AGenCov` (only 15 / 61 tests) caught both bugs; `AGenMu` caught `Farmers` but missed `Dijkstra`.
- **20 graduate coursework submissions (singly linked ordered circular list; 19 genuinely buggy)**:
  - `AGenCov` caught **all 19/19 bugs** using just 16–47 tests per submission—even uncovering compound formula interaction faults missed during manual grading;
  - `AGenMu` caught **17/19** (10–35 tests; one missed submission had an empty predicate skeleton leaving nothing to mutate);
  - `AGenBB` caught only **16/19** despite exploding to 26,296–83,753 tests (requiring a 500-instance cap) and struggled on `fact` faults.

### 3. MuAlloy Performance (ICSE 2018, 13 Benchmarks)

Across 13 Alloy models spanning access control, data structures, and mutual exclusion (35–385 AST nodes), MuAlloy generated all non-equivalent mutants and deduplicated killing tests in **1.0–8.2 seconds**, and ran full mutation testing in **1.8–39.0 seconds**—demonstrating full interactive practicality.

## 5. Methodological Takeaways for Specification Quality Review and Filtering Redundant Invariants

Sullivan, Wang, and Khurshid's work transplants structural coverage and mutation testing rigorously into code-free specifications, offering three direct lessons for specification admission and AI candidate-invariant triage:

1. **Use equivalent mutants to detect redundant and vacuous constraints**: The `Handshake` result highlights a direct payoff—if mutating an operator, relaxing a multiplicity, or dropping a clause from a candidate invariant produces an **equivalent mutant** within bounded scope (SAT finds zero distinguishing instances), that constraint is already entailed by existing declarations/axioms or exerts no independent force and should be flagged as redundant.
2. **Pair `AGenCov` with `AGenMu` to cover each other's blind spots**: Mutation testing (`AGenMu`) cannot catch *missing* constraints (empty skeletons or `Dijkstra`'s overconstraint) and must be paired with coverage-driven positive/negative valuation tests (`AGenCov`): mutation catches weak assertions and dead clauses, while coverage forces empty-set, singleton, multi-element, and vacuous-quantification boundary shapes before a human test oracle.
3. **Never treat the model under review as its own oracle**: MuAlloy deliberately omits `expect` when generating killing tests so a buggy specification never certifies itself. In human–AI specification review, the solver synthesizes the minimal valuation separating two specification variants, while the judgment of whether that valuation should be permitted or forbidden stays strictly with the human domain expert or established safety invariants.
