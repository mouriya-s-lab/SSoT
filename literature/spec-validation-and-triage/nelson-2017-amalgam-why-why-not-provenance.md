# The Power of "Why" and "Why Not": Enriching Scenario Exploration with Provenance (Amalgam)

> Authors: Tim Nelson, Natasha Danas, Daniel J. Dougherty, Shriram Krishnamurthi
> Source: *Proceedings of the 2017 11th Joint Meeting on Foundations of Software Engineering (ESEC/FSE 2017)*, Best Paper Award, pp. 106–116, DOI: `10.1145/3106237.3106272`
> Type: Reading Note (original copyright held by the authors/publisher)

This reading note synthesizes the ESEC/FSE 2017 Best Paper Award–winning work *"The Power of 'Why' and 'Why Not': Enriching Scenario Exploration with Provenance"* by Tim Nelson, Natasha Danas, Daniel J. Dougherty, and Shriram Krishnamurthi. Scenario-finders (model-finders) such as the Alloy Analyzer automatically generate concrete satisfying instances for formal specifications and are widely used in software design exploration, UML semantic differencing, firewall policy analysis, and network protocol verification. Yet the paper pinpoints a fundamental blind spot of inspecting a mere *stream of scenarios*: **a single concrete scenario shows only what is *possible*, never which facts are forced by the specification versus merely picked arbitrarily by the solver within underconstrained degrees of freedom**. To close this gap, the authors establish a formal theory of **Local Necessity** and **Provenance** for scenario finding, implemented as a drop-in extension to Alloy 4.2 named **Amalgam**. This note answers four concrete questions: how "Why (present)" and "Why Not (absent)" are formalized unambiguously over a concrete scenario; why a single fact may have zero, one, or multiple independent provenance explanations; how Amalgam computes structural and literal provenance via bound-aware desugaring and a recursive attribution function $Y(\cdot)$; and what performance, explanation complexity, and inherent limitations emerge across 22 real-world and pedagogical specifications.

## 1. Three Blind Spots of Scenario Streams: The Undirected Colored Tree Example

Adapted from Daniel Jackson's textbook, the paper's running example specifies an undirected colored tree: `Node` carries a symmetric, irreflexive `neighbors` relation and a single `color` (`Red` or `Blue`), subject to global connectivity (`graphIsConnected`) and acyclicity (`treeAcyclic`: removing any edge disconnects its endpoints). Around this compact specification, the authors expose three failure modes invisible to ordinary scenario browsing:

1. **Underconstraint buried by solver enumeration order**: If a modeler forgets the irreflexivity constraint `no iden & neighbors`, the specification permits self-loops. Yet the first several instances emitted by the SAT solver may all be clean acyclic trees, causing the user to stop clicking "Next" before seeing a counterexample. In Amalgam, even on a seemingly innocent one-node tree, the tool flags that the absence of self-loop `Node$0->Node$0` is **not locally necessary**—allowing the user to augment the current scenario immediately with that self-loop and witness the unintended counterexample on the spot.
2. **Hidden overconstraint inside a satisfiable specification**: Conversely, suppose we *intentionally* remove irreflexivity to allow self-loops, only to discover that no tree with more than one node ever has a self-loop! The culprit hides inside `treeAcyclic`, which implicitly assumed `n1 != n2` and forbids self-loops whenever instantiated at `n1 = n2`. Alloy's built-in **unsat core** is powerless here because the overall specification remains satisfiable (a single-node tree with a self-loop still has a model). Amalgam inspects the very first 2-node instance, identifies the absence of self-loops as locally necessary, and highlights the exact subformula and variable bindings forcing it.
3. **Coexisting multiple explanations**: Adding a rule that leaves are blue and internal nodes are red, asking "why is `Node$0` blue?" in a 2-node tree admits two distinct, independent explanations: (1) signature multiplicity demands every node have exactly one color, so blue cannot be dropped alone without changing another fact; and (2) the coloring rule forces `Node$0` to be blue because it has only one neighbor. Different debugging tasks call for different explanations, so the tool must produce a **set of provenances** rather than picking one arbitrarily.

## 2. Formal Foundations: Local Necessity and Provenance

Abstract a specification as a theory $T$ over a finite relational language $L$, and formulate bounded scenario finding as a five-tuple $(L, T, U, LB, UB)$, where $U$ is a finite universe and $LB(R) \subseteq R^M \subseteq UB(R)$ bound each relation $R$. With $U$ and bounds fixed, tuple memberships $t \in R$ and negations $t \notin R$ form **literals**, and the set of all literals true in model $M$ is its **diagram** $\Delta(M)$. Entailment $\models_U$ is restricted to models respecting $U, LB, UB$.

### 1. $L$-Alternate Model and Local Necessity

> **Definition ($L$-Alternate Model and Local Necessity)**: Let literal $L$ hold in $M \models T$. The **$L$-alternate model** $M_L$ is the structure over the same universe obtained by flipping only the truth value of $L$, with diagram $\Delta(M_L) = (\Delta(M) \setminus \{L\}) \cup \{\neg L\}$. Literal $L$ is **locally necessary** in $M$ with respect to $T$ iff $M_L \not\models T$.

This crisply separates three modal statuses:
- **Global logical consequence**: $T \models_U L$ (forced in every model);
- **Locally necessary (has a reason)**: $T \not\models_U L$ yet $M_L \not\models T$—holding all other facts in the current scenario fixed, $L$ cannot be flipped without violating the specification;
- **Not locally necessary (no reason / modeling freedom)**: $M_L \models T$—the specification does not force $L$; flipping it still yields a valid model, exposing an underconstrained solver choice.

Theorem 3.4 proves the exact equivalence: $L$ is locally necessary in $M$ w.r.t. $T$ iff $T \cup (\Delta(M) \setminus \{L\}) \models_U L$.

### 2. Formal Definition of Provenance

> **Definition (Provenance, Definition 3.5)**: Given $M \models T$ and $L \in \Delta(M)$, a set of closed formulas $\{\alpha_1, \dots, \alpha_n\}$ ($n \ge 0$) is a **provenance** for $L$ in $M$ w.r.t. $T$ iff:
> 1. Every $\alpha_i$ is true in **both $M$ and $M_L$**;
> 2. $T \cup \{\alpha_1, \dots, \alpha_n\} \models_U L$.

Condition (1) is remarkably clean: requiring $\alpha_i$ to hold in $M$ anchors the explanation to the current scenario, while requiring $\alpha_i$ to also hold in **$M_L$** rules out circular trivial explanations that cite $L$ itself or an equivalent (since $L$ is false in $M_L$). By Theorem 3.4, Lemma 3.7 follows immediately: **$L$ has a provenance iff $L$ is locally necessary**. Moreover, every $\alpha_i$ collected by Amalgam is an instantiation of an axiom subformula in $T$, mapping directly back to specification source locations.

## 3. Provenance Computation: Desugaring, Recursive Attribution, and Literal Expansion

Whenever $M \models T$ and $M_L \not\models T$, at least one top-level constraint holds in $M$ and becomes false in $M_L$. Amalgam transforms this semantic shift into readable deductive explanation trees in two core stages:

### 1. Bound-Aware Syntactic Desugaring

Alloy's rich constructs (universal/existential quantification, relational inclusion `in`, transitive closure `^`, relational join `.`, cardinality `#`) are expanded on demand using problem upper bounds $UB(\cdot)$ (Fig. 4):
- $\text{desugar}(\forall x:\phi \mid \alpha(x)) = \bigwedge \{ t \in \phi \Rightarrow \alpha(t) \mid t \in UB(\phi) \}$
- $\text{desugar}(\exists x:\phi \mid \alpha(x)) = \bigvee \{ t \in \phi \wedge \alpha(t) \mid t \in UB(\phi) \}$
- $\text{desugar}((a_1, a_n) \in {^\wedge}\phi)$ expands to the disjunction/conjunction of reachable paths over $UB(\phi)$;
- Cardinality `#\phi = c` expands to implications capturing membership differences between $M$ and $M_L$.

Notably, when desugaring produces an empty conjunction or disjunction, it directly exposes that **scope upper bounds are too small or incompatible**—meta-information completely hidden in standard scenario streams.

### 2. Recursive Explanation Function $Y(\cdot)$ and Union-Product Combination

For any formula true in $M$ and false in $M_L$, Amalgam defines recursive attribution $Y(\cdot)$ (paired with dual $Y_\neg(\cdot)$ for formulas false in $M$ and true in $M_L$, Fig. 5):

$$
\begin{aligned}
Y(t \in R) &\equiv \{\emptyset\} \quad (\text{if } L = (t \in R)) \\
Y(\alpha_1 \wedge \dots \wedge \alpha_n) &\equiv \bigcup \{ Y(\alpha_i) \mid M \models \alpha_i,\; M_L \not\models \alpha_i \} \\
Y(\rho_1 \vee \dots \vee \rho_n \vee \gamma_1 \vee \dots \vee \gamma_m) &\equiv \{ \{\neg \rho_1, \dots, \neg \rho_n\} \cup p \mid p \in Y(\gamma_1) \times_\cup \dots \times_\cup Y(\gamma_m) \} \\
Y(\neg \alpha) &\equiv Y_\neg(\alpha), \qquad Y(\alpha) \equiv Y(\text{desugar}(\alpha)) \;\text{(all other operators)}
\end{aligned}
$$

In a disjunction, every $\rho_i$ remains false in both $M$ and $M_L$, while every $\gamma_j$ holds in $M$ and turns false in $M_L$. Reading the disjunction as $\neg\rho_1 \wedge \dots \wedge \neg\rho_n \Rightarrow \gamma_1 \vee \dots \vee \gamma_m$ makes the logic transparent: the $\neg\rho_i$ (true in both $M$ and $M_L$) force at least one $\gamma_j$ to hold, and explaining overall failure requires collecting a provenance from *every* failing $\gamma_j$ via the **union-product** $A \times_\cup B = \{a \cup b \mid a \in A, b \in B\}$ (taking intersections would drop necessary premises). Structural induction establishes soundness (Theorem 4.1): if Amalgam outputs $\{\alpha_1, \dots, \alpha_n\}$, then $T \cup \{\alpha_1 \wedge \dots \wedge \alpha_n\} \models_U L$.

### 3. Literal Provenance and Resolution of Contingent Reasoning

High-level formulas $\alpha_i$ are compact and readable, yet users sometimes want attribution grounded completely in atomic facts of the scenario—a **literal provenance** containing only literals (Definition 4.2). Amalgam converts non-literal $\alpha$ to negation normal form and backtracks for justifying literal conjunctions. Here lurks a subtle **contingent reasoning** trap: $\alpha$ may hold in $M$ via $L \wedge \beta$ and in $M_L$ via an alternate branch $\neg L \wedge \gamma$; picking either branch leaks $L$ or $\neg L$ into the provenance, violating Definition 3.5. Amalgam searches in parallel and applies resolution whenever the two models depend on $L$ and $\neg L$ respectively (from $L \wedge \beta \Rightarrow \alpha$ and $\neg L \wedge \gamma \Rightarrow \alpha$, conclude $\beta \wedge \gamma \Rightarrow \alpha$), dropping $L$ and $\neg L$ and merging $\beta \wedge \gamma$ soundly without circularity.

## 4. Implementation, Empirical Evaluation on 22 Specs, and Limitations

Amalgam extends Alloy 4.2's Evaluator and GUI non-invasively: users can list all locally necessary literals in a scenario, step through multiple provenance trees (hovering a deductive step highlights source Alloy code—yellow for necessity-forcing subformulas, green for the recursive descent path), and perform **bidirectional scenario augmentation** on any *non-locally-necessary* literal—either adding an absent tuple or removing a present one (generalizing Aluminum, which supported only addition atop minimal scenarios).

Evaluating across **22 specifications** (Alloy built-in examples, access-control policies, coursework, machine-compiled specs including SDN compiler Flowlog's `flow`, UML semantic differencing `cddif1`/`cddif2`, and web authentication `authn`), asking both "Why?" and "Why Not?" for every valid literal in the first two scenarios yielded crisp measurements (Fig. 6):

- **Computational overhead**: Zero overhead on scenario generation itself; computing all provenances takes milliseconds to tens of milliseconds on nearly every spec—typically no slower and often much faster than solving the scenario (e.g., `authn` averages 11 ms vs. 1.4 s solving). The sole spec exceeding solve time is `flow` (135 ms vs. 53 ms, ~2.55×, where a single network-packet literal triggers up to 41 distinct provenances). Peak worst-case memory is 1,547 MB (`flow`), ~29% above scenario generation (1,201 MB).
- **Explanation complexity**: Median provenance count is just **1–2 trees** across almost all specs; mean recursion depth stays ≤ 7 (max depth 17 in deeply nested predicate helper spec `tclab`), and highlighted source spans are mostly under 100 characters.
- **High-level vs. literal provenance trade-off**: On closure-heavy specs (`gwh`, `gclab`), path enumeration inflates high-level leaves (up to 66 in `gclab`), while collapsing to literal provenance merges overlapping facts down to 16 items. Conversely, on machine-compiled specs with universal quantifiers or large logic-program disjunctions (`flow`, `authn`, `cddif2`), literal expansion explodes (`cddif2` jumps from max 38 to 202 items). Switching granularities on demand is therefore essential.

Section 8 candidly analyzes two theoretical limitations of local necessity:
1. **Excessive locality**: Flipping one literal at a time can miss multi-fact root causes. For instance, accidentally using directed acyclicity `no iden & ^edge` in an undirected tree collides with symmetry to cap graphs at ≤ 1 node; asking "why not add another node?" answers only "an isolated node breaks connectivity," without automatically pairing "add node + add edge" to point at the bad acyclicity axiom.
2. **Local necessity $\neq$ scenario minimality**: In minimal-scenario finders (Aluminum, Razor), a positive literal is present iff it cannot be removed without adding another positive literal; every positive literal in a minimal model is locally necessary, but the converse fails. For $T = \{p \iff q, r\}$ and $M = \{p, q, r\}$, $M$ is not minimal ($\{r\}$ is also a model), yet $p$ and $q$ are each locally necessary because they lock each other in. By foregoing mandatory minimality, Amalgam gains universal provenance support across **arbitrary scenarios** and **negative literals ("Why Not?")**.

## 5. Methodological Takeaways for Specification Review and Ambiguity Triage

Amalgam's core distinction—"forced by constraints vs. accidental solver freedom"—targets a central failure mode in specification review and yields three actionable principles:

1. **End "generalizing from one example" during review**: Whether a human reads a witness trace or an AI abstracts candidate invariants from instances, a property holding in one example proves nothing about specification guarantees. Always test local necessity: if you flip this fact, does the model remain legal?
2. **Use Why / Why-Not provenance to triage candidate invariants into three buckets**: For any candidate constraint under review: (a) if already forced by existing axioms, it is a redundant consequence—and Amalgam exposes every independent derivation chain; (b) if it colludes with an existing axiom to kill legitimate behaviors (like `treeAcyclic` secretly banning self-loops), provenance pinpoints the overconstraint culprit without needing global unsatisfiability; (c) if both truth values remain legal, the candidate sits squarely in the specification's **open freedom / ambiguity zone**, warranting explicit human adjudication.
3. **Preserve multiple explanations and bidirectional augmentation**: Returning only a single reason (like one unsat core) hides architectural coupling when multiple constraints reinforce one fact; pairing multi-provenance with one-click add/remove augmentation turns abstract "the model might allow this" worries into indisputable counterexample scenarios in seconds.
