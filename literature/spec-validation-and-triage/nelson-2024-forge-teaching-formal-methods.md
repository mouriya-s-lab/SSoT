# Forge: A Tool and Language for Teaching Formal Methods — Epistemic Closure, Language Levels, and Specification Testing

> Authors: Tim Nelson, Ben Greenman, Siddhartha Prasad, Tristan Dyer, Ethan Bove, Qianfan Chen, Charles Cutting, Thomas Del Vecchio, Sidney LeVine, Julianne Rudner, Ben Ryjikov, Alexander Varga, Andrew Wagner, Luke West, Shriram Krishnamurthi
> Source: *Proceedings of the ACM on Programming Languages (PACMPL)*, Vol. 8, Issue OOPSLA1, Article 116, April 2024, pp. 116:1–116:29, DOI: `10.1145/3649833`
> Type: Reading Note (original copyright held by the authors/publisher)

This reading note synthesizes the OOPSLA 2024 system-design paper *"Forge: A Tool and Language for Teaching Formal Methods"* by 15 authors at Brown University led by Tim Nelson, Shriram Krishnamurthi, and Ben Greenman. It distills over a decade of classroom lessons and large-scale empirical evaluations from Brown's *Logic for Systems* (L4S) course—teaching lightweight formal methods with Alloy from 2013, migrating to Forge in 2019, and introducing language levels, temporal operators, and custom visualization in 2021–2022. While Alloy is celebrated for its Java-like syntax, push-button SAT solving, and default graph visualization, prolonged classroom use exposed three persistent hazards: relational semantics and clever syntactic sugar trip up newcomers; generic directed-graph layouts turn complex models into visual clutter or outright illusions; and weak testing support fails to connect with programmers' existing unit-testing instincts. Built atop the Racket language platform, the Pardinus solver, and the Sterling visualizer, Forge rebuilds lightweight modeling around three pillars: **Language Levels**, **Custom Visualization**, and **first-class Testing Constructs**. This note answers four concrete questions: which Alloy language and testing designs create hidden traps in practice; how Forge's three epistemically closed language levels stage expressiveness while deliberately eliminating global `fact`s; how `example`, directional `assert`, `test expect`, and hidden reference models (**Wheat**) build a ladder from unit testing to property verification; and what two years of quantitative and qualitative classroom evaluations revealed about wins and remaining friction.

## 1. Gradual Formal Methods Philosophy and Three Critiques of Alloy

Forge targets not the small minority training to become formal-methods specialists, but everyday software engineers who will build distributed systems, security protocols, and infrastructure (the sole prerequisite for L4S is introductory programming—not even discrete mathematics). The authors articulate four principles of **Gradual Formal Methods (Gradual FM)**: teach with tools rather than paper-and-pencil proofs, embrace lightweight bounded analysis (bug-finding over full proof), model concrete systems, and leverage programmers' existing coding and unit-testing habits.

From this vantage point, the paper raises three sharp critiques of Alloy:

1. **Clash between functional intuition and "everything is a set/relation," plus clever syntactic sugar**:
   - Alloy writes relational join as dot `.`, mimicking object-oriented field dereference yet allowing reverse joins such as `mother.Ani = Barbara` and direct equality between singletons and sets (`p.friends = p.father`).
   - **Non-compositional syntactic sugar**: In `keys in Room lone -> Key`, `lone` appears to modify the cross product `->` but actually modifies the enclosing `in`; lifting `Room lone -> Key` out as a standalone subexpression renders `lone` semantically inert.
   - **Higher-order quantifier traps**: Alloy shorthand quantifiers (`no`, `one`) violate standard quantifier distribution and nesting laws—e.g., `no x, y: A | ...` (no pair satisfies the body) is *not* equivalent to `no x: A | no y: A | ...`.
2. **Cognitive failure of default graph visualizations**:
   - In cryptographic protocols, default node-link graphs (even with projection and magic layout) overflow with clutter compared to clean "Alice-and-Bob" sequence diagrams;
   - In river-crossing puzzles, force-directed layouts scatter same-bank entities far apart while placing opposite-bank entities side by side, creating spatial illusions;
   - In Pamela Zave's multi-definition network reachability model, default layout renders triples `(hdr, src, dst)` as "header pointing to destination with the true source hidden as an edge label"—prompting even Alloy experts to confess they never use the default visualizer and debug by sketching on paper.
3. **Semantically overloaded and incomplete testing primitives**:
   - In Alloy 6.1.0, `expect 1` / `expect 0` conflated two unrelated roles—stating expected satisfiability *and* secretly toggling symmetry breaking (`expect 1` off, `expect 0` on)—so turning a `run` into a test altered solver output;
   - Alloy lacked single-file grouped test suites and lightweight local named instances (global `one sig` pollutes sibling tests in the same file, while local `some disj` is verbose and degrades solving speed);
   - Nor could users run their tests against a hidden known-good reference specification (**Wheat**) to catch requirement misunderstandings early.

## 2. Three Epistemically Closed Language Levels

Inspired by *How to Design Programs* in DrRacket, Forge does not rely on learners self-policing a syntactic subset; instead, each tier is implemented as a distinct `#lang` language enforcing **epistemic closure**—every error message, static check, and semantic feedback stays strictly within the concepts introduced up to that level (for instance, mistyping `Ani.population` in Level 1 directly reports "sig has no such field," never a baffling "relational join is always empty").

| Language Feature | Froglet (Level 1) | Relational Forge (Level 2) | Temporal Forge (Level 3) | Alloy 6 |
|---|---|---|---|---|
| Partial-function fields (`pfunc`), `some`/`all` quantifiers | Supported | Supported | Supported | Supported |
| Dedicated structured testing constructs (`example`, `assert`, etc.) | Supported | Supported | Supported (no `example`) | Unsupported |
| Arbitrary relational fields & set/relation operators (`+`, `^`, `~`, etc.) | Disabled | Supported | Supported | Supported |
| `one`, `lone`, `no` quantifier shorthands | Disabled | Supported | Supported | Supported |
| Scriptability via Racket `#lang forge/core` | Disabled | Supported | Supported | Unsupported |
| LTL temporal operators, `'` next-state, infinite lasso traces | Disabled | Disabled | Supported | Supported |
| Non-compositional sugar (e.g., `A lone -> B`) | **Removed** | **Removed** | **Removed** | Supported |
| **Global constraints (`fact`) and appended sig facts** | **Removed** | **Removed** | **Removed** | Supported |

The final row is especially noteworthy: **all Forge language levels deliberately remove Alloy's global `fact` and inline signature facts**. Every constraint must be authored as a named predicate and referenced explicitly in commands, eliminating silent state-space pruning by hidden global axioms at the language level. Each tier has a clear pedagogical role:
- **Froglet**: Restricts fields to partial functions (`pfunc`) and singleton dereferencing, supplying a built-in `reachable` helper before transitive closure so modelers master first-order quantifiers cleanly;
- **Relational Forge**: Introduces sets and relational algebra once multi-arity domains (e.g., weighted graphs) demand them, and opens underlying Racket macros and scripting (for instance counting or counterexample-guided synthesis);
- **Temporal Forge**: Adds Alloy 6–style LTL operators and `var` fields atop Pardinus only after relational logic is solid, isolating the challenges of infinite lasso traces and deadlock modeling.

## 3. First-Class Specification Testing Primitives and the Wheat Mechanism

Forge elevates software unit-testing habits into first-class specification constructs across four specialized forms (Sec. 5.2, Fig. 7):

```forge
inst wellformed_instance {
  Board = `Board0
  Player = `X + `O
  X = `X
  O = `O
  `Board0.board = (1, 1) -> `X + (1, 2) -> `O
}
example moveMiddleFirst is { wellformed } for wellformed_instance
test expect { { someMoveTaken } for wellformed_instance is sat }
test suite for winning {
  assert fullFirstRow is sufficient for winning for 1 Board
  assert someMoveTaken is necessary for winning for 1 Board
}
```

1. **Concrete instance tests (`example` + partial `inst`)**: The unit-test analog, checking whether a concrete object graph satisfies (or violates) a predicate ("I think this should be valid/invalid—does my model agree?"). Lowered directly to partial-instance solver bounds, it vastly outperforms `some disj` encodings (though in the paper's version, `example` did not yet support Temporal Forge because Pardinus bounds applied uniformly across whole traces rather than single states).
2. **Directional implication assertions (`assert ... is sufficient for ...` and `assert ... is necessary for ...`)**: The property-test analog, narrowing assertion syntax to two explicit directions so modelers distinguish **sufficient conditions** ($A \Rightarrow B$, e.g., filling the first row suffices for winning) from **necessary conditions** ($B \Rightarrow A$, e.g., at least one move is necessary for winning), blocking classic reversed-implication bugs.
3. **General test blocks (`test expect`)**: Check arbitrary commands for `is sat` / `is unsat` / `is theorem`, covering **non-vacuity** sanity checks that implication assertions cannot express (e.g., "can my transition system execute at all?"; later Forge releases also added `is consistent with` to assert joint satisfiability of two predicates directly).
4. **Named test suites (`test suite for <pred>`)**: Organize and run tests per predicate within one file; Forge actively warns if a test inside a suite never even mentions `<pred>`.

**Test-first modeling and Wheat (hidden reference specifications)**: Adapting Examplar's Wheat (correct implementation) and Chaff (subtly buggy implementation) framework from programming education, Forge lets modelers run their `example`, `test expect`, and `assert` blocks against a hidden known-good reference specification (**Wheat**) *before* authoring their own model; any disagreement returns a concrete counterexample exposing requirement misunderstandings. Footnote 3 notes that while the team retained the Wheat/Chaff terminology, the L4S classroom deployment **used only a single Wheat (and no Chaffs)** because abstract specifications carry less implementation-detail interference than imperative code—yet the evaluation uncovered a subtle risk of relying on a single Wheat.

## 4. Two-Year Classroom Empirical Evaluation (2022–2023)

Across Spring 2022 (92 students) and Spring 2023 (64 students)—analyzing homework, open-ended midterm/final projects, and multi-wave surveys—the authors report rich quantitative and qualitative evidence:

### 1. Language Levels (Sec. 7.1)

- **Broad reach of Level 1**: Out of 77 open-ended midterm projects over two years, **59 (~77%) were completed entirely in Froglet** (board games, chemical reactions, data structures, algorithms); only domains like weighted graphs (Dijkstra) required early upgrades to Relational Forge. Final projects split evenly between Relational Forge (26/59, 44%) and Temporal Forge (26/59, 44%).
- **Cognitive seams across levels**: Moving from Froglet to Relational Forge, many students strongly wanted strict typing and loud errors over silent `unsat` (56% in 2022 and 33% in 2023 requested type errors for mixing singletons with sets; 27%/10% disliked reverse joins). Entering Temporal Forge, students praised eliminating manual `State` signatures, yet struggled with expressing deadlocks in infinite lasso traces, scoping the next-state prime `'` (surprised that `Person'.Name != Person.Name'`), and misreading temporal operators as eager boolean function calls.

### 2. Custom Visualization (Sec. 7.2)

Without any requirement in 2023, **18 of 26 final-project teams voluntarily built custom visualizations** (6 each using D3FX, raw D3, and div-based layouts; the Rust borrow-checker team declared they could not have built their model without custom visualization). Crucially, consumer feedback surfaced a universal engineering warning—**visualization scripts must remain robust on buggy models**: a TA's river-crossing script authored against a correct reference model drew inverted, misleading arrows when run on buggy student drafts (e.g., an empty boat crossing). For authors, top hurdles were development time (21/85 responses) and JavaScript debugging friction.

### 3. Testing Primitives and Wheat (Sec. 7.3)

- **High Wheat adoption—and accidental Wheat overconstraint**: In the `river` and `memory` assignments, ~**90%** of submissions invoked Wheat; fewer than 20 opt-in telemetry students generated 760 (`river`) and 1,168 (`memory`) Wheat-conflict runs (shifting from mostly `example` early on to 77% `assert` in `memory`). Remarkably, via a channel inviting students to challenge Wheat, students caught genuine flaws in the TAs' own Wheat (e.g., constraining flashlight location in a winning predicate that depended only on people crossing), proving empirically that **even a single reference model can overconstrain**.
- **Uneven voluntary adoption of testing constructs (Fig. 12)**: In ungraded open-ended projects, over half of teams voluntarily wrote `test expect` (19/32 midterms, 20/26 finals, median 6–8 tests) and `example` was widespread in midterms (30/32), yet `is necessary for` and `is sufficient for` went almost completely unused voluntarily (2/32 and 0/32 midterms; 0/26 and 0/26 finals)—prompting the authors to conclude that syntax alone is insufficient without a structured modeling "testing recipe" and graphical instance authoring.

## 5. Methodological Takeaways for Specification Self-Validation and Human–AI Review Cards

Though created for teaching, Forge's error-proofing design and structured testing constructs transfer directly to industrial and AI-assisted specification engineering:

1. **Eliminate implicit global `fact`s—make every premise named and toggleable**: Forge's ban on global `fact`s across all levels aligns directly with Hillel Wayne's warning: writing premises as named predicates allows non-vacuity checks (`is sat` / `is consistent with`) and adversarial stress tests to be composed on demand.
2. **Build candidate-invariant review cards from "non-vacuity + directional implication + positive/negative instance pairs"**: Auditing any candidate invariant can mirror Forge's primitives across four checks: (1) **non-vacuity consistency witness** (premise and invariant jointly satisfiable); (2) **sufficiency vs. necessity check** (explicitly pinning implication direction to block inversions); (3) **minimal positive/negative instance pair** (one admitted valid scenario + one rejected invalid scenario, echoing Wheat/Chaff contrast); and (4) **domain-native visualization robust to invalid states** (rendering violations faithfully without scripts silently swallowing or distorting buggy states).
3. **Never canonize a single reference candidate**: Students refuting the TAs' Wheat demonstrates that specification disambiguation must treat conflicting instances as shared evidence to calibrate domain boundaries rather than treating any prior candidate as infallible ground truth.
