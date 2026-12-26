# Sanity Checks in Formal Verification: The Duality of Vacuity Detection and Coverage Analysis

> Author: Orna Kupferman (incorporating foundational companions: Ilan Beer, Shoham Ben-David, Cindy Eisner, Yoav Rodeh; Orna Kupferman, Moshe Y. Vardi; Hana Chockler, Orna Kupferman, Moshe Y. Vardi)
> Source: *CONCUR 2006 – Concurrency Theory*, LNCS 4137, pp. 37–51, DOI: `10.1007/11817949_3` (companion papers: Beer et al., *FMSD* 18(2), 2001, pp. 141–162, DOI: `10.1023/A:1008779610539`; Kupferman & Vardi, *STTT* 4(2), 2003, pp. 224–233, DOI: `10.1007/s100090100062`; Chockler, Kupferman & Vardi, *TACAS 2001* / *FMSD* 2006)
> Type: Reading Note (original copyright held by the authors/publisher)

This reading note centers on Orna Kupferman's invited CONCUR 2006 survey *"Sanity Checks in Formal Verification,"* reconstructing the two foundational lines of work it unifies: vacuity detection (Beer et al. 2001; Kupferman & Vardi 2003) and model-checking coverage analysis (Chockler, Kupferman & Vardi 2001/2006). A primary selling point of model checkers is automatic counterexample generation on verification failure; yet when verification succeeds (a positive answer), most tools emit nothing beyond a terse `True`. Industrial verification experience has repeatedly shown that positive answers are often far more dangerous than negative ones: modeling errors, over-constrained environment assumptions, malformed temporal formulas, and unreachable dead components all manufacture false green lights. This note addresses four concrete questions: why passing verification still demands skepticism toward both system and specification; how vacuous satisfaction is formalized in temporal logic and decided efficiently via polarity replacement and interesting witnesses; how coverage measures specification completeness via state and logic mutations—and why closed vs. open systems differ fundamentally; and why Kupferman demonstrates that vacuity detection and coverage analysis are exact duals of a single mutation mechanism.

## 1. Why a "Passing" Verification Is Most Dangerous: Motivation for Sanity Checks

In temporal-logic model checking, given a finite-state model $M$ and temporal formula $\varphi$, checking $M \models \varphi$ produces one of two outcomes:

- **Negative answer ($M \not\models \varphi$)**: The checker returns a concrete counterexample trace, helping engineers locate a flaw in the design or specification rapidly.
- **Positive answer ($M \models \varphi$)**: Most model checkers simply halt with no witness or explanation.

Drawing on years of industrial hardware verification at IBM Haifa Research Laboratory, Beer, Ben-David, Eisner, and Rodeh (2001) reported a striking empirical observation: **during the first formal verification runs of a new design, typically around 20% of specifications pass vacuously, and every single vacuous pass points to a genuine bug in the design, the specification, or the environment model**. The canonical liveness/response example is:

$$\varphi = AG(\mathit{req} \to AF\,\mathit{grant})$$

("every request is eventually granted"). If over-constrained environment assumptions, a state-machine deadlock, or a misspelled signal name prevent $\mathit{req}$ from ever becoming true in $M$, then $\varphi$ passes with a green light—yet that pass is meaningless.

To interrogate positive answers that may hide modeling defects, formal verification introduces **Sanity Checks**—automated secondary analyses run after $M \models \varphi$ succeeds, asking two complementary questions:
1. **Vacuity Detection**: Did $\varphi$ pass in some unintended trivial way? (Does every subformula of the specification actually contribute?)
2. **Coverage Analysis**: Did $\varphi$ thoroughly exercise all parts of the system $M$? (Does every state, signal, or transition of the system genuinely matter to satisfying the specification?)

## 2. Mutating the Specification: Formalizing Vacuity Detection and Interesting Witnesses

### 1. Beer et al. (2001) and the Limits of `w-ACTL`

Beatty and Bryant (1994) first highlighted *antecedent failure* in implications. Beer et al. (2001) generalized vacuity systematically: a subformula $\psi$ **does not affect** $\varphi$ in $M$ if, for every replacement formula $\xi$:

$$M \models \varphi[\psi \leftarrow \xi] \iff M \models \varphi$$

Because quantifying universally over all formulas $\xi$ is not directly computable, Beer et al. restricted attention to a fragment of universal branching-time logic $\text{ACTL}$ called **`w-ACTL`**—requiring every binary boolean or temporal operator to have at least one purely propositional operand and designating a single "important subformula" per property. Within `w-ACTL`, they synthesized a single *witness formula* to detect vacuity and produce a witness path at linear model-checking cost. The price was restricted expressiveness: `w-ACTL` excludes general LTL and existential CTL$^*$, and for $AG(\mathit{req} \to AF\,\mathit{grant})$ it checks only whether $\mathit{req}$ ever holds, missing other vacuous passes such as $\mathit{grant}$ being identically true.

### 2. Kupferman & Vardi's (2003) Polarity Replacement Theorem

Kupferman and Vardi (2003) lifted vacuity detection to full LTL, CTL, and CTL$^*$ while checking **all subformulas** for genuine influence. Let $cl(\varphi)$ be the set of non-trivial subformulas of $\varphi$ (excluding constants `true`/`false`). Assuming each subformula occurs once (or analyzing a specific syntactic occurrence), define its **polarity** by the parity of negations enclosing it:

- **Positive polarity**: Under an even number of negations;
- **Negative polarity**: Under an odd number of negations (note that in $\alpha \to \beta \equiv \neg \alpha \vee \beta$, antecedent $\alpha$ has negative polarity).

Define two **extreme replacements**:
- $\varphi[\psi \leftarrow \bot]$: replace positive $\psi$ with `false`, negative $\psi$ with `true` (the strictest/weakening direction);
- $\varphi[\psi \leftarrow \top]$: replace positive $\psi$ with `true`, negative $\psi$ with `false` (the most permissive direction).

By monotonicity of all CTL$^*$ operators other than negation, Kupferman and Vardi prove the central theorem:

> **Theorem (Single-Occurrence Polarity Reduction)**: For every subformula $\psi$ and every replacement $\xi$, the implication $\varphi[\psi \leftarrow \bot] \to \varphi[\psi \leftarrow \xi] \to \varphi[\psi \leftarrow \top]$ is valid. Consequently, $\psi$ does not affect $\varphi$ in $M$ iff $M \models \varphi[\psi \leftarrow \text{true}] \iff M \models \varphi[\psi \leftarrow \text{false}]$. In particular, given $M \models \varphi$, $\varphi$ is satisfied **vacuously** in $M$ iff there exists $\psi \in cl(\varphi)$ such that:
> $$M \models \varphi[\psi \leftarrow \bot]$$

For $\varphi = AG(\mathit{req} \to AF\,\mathit{grant})$:
- $\mathit{req}$ is negative; replacing it with $\bot$ (`true`) yields $AG(\text{true} \to AF\,\mathit{grant}) \equiv AG\,AF\,\mathit{grant}$. If this holds in $M$, grants occur infinitely often regardless of requests, so $\mathit{req}$ exerts no constraint;
- $\mathit{grant}$ is positive; replacing it with $\bot$ (`false`) yields $AG(\mathit{req} \to AF\,\text{false}) \equiv AG(\neg \mathit{req})$. If this holds, requests never occur and the antecedent fails vacuously.

Vacuity detection thus reduces to at most $|\varphi|$ standard model-checking calls in time $O(C_M(|\varphi|) \cdot |\varphi|)$ (where $C_M(n)$ is the cost of checking a length-$n$ formula), or $O(C_M(|\varphi|) \cdot k)$ when checking $k$ user-selected subformulas.

### 3. Syntactic Occurrence vs. Subformula and the Complexity Jump

Kupferman and Vardi also expose a sharp divide between a single *occurrence* and multiple occurrences of the same *subformula*: if $\psi$ appears in $\varphi$ with mixed polarities (both positive and negative), extreme constant replacement no longer suffices. They prove that deciding whether a multi-occurrence subformula $\psi$ affects $\varphi$ in $M$ for CTL is **co-NP-complete** (its complement is NP-complete by reduction from SAT). Practical tools therefore operate per syntactic **occurrence**, staying polynomial while pinpointing the exact redundant clause.

### 4. Constructing Interesting Witnesses

Even when $M$ satisfies $\varphi$ non-vacuously overall, $M$ may still contain many vacuous paths. Engineers want a concrete execution trace demonstrating *non-vacuous* satisfaction. Kupferman and Vardi define a path $\pi$ to be an **interesting witness** iff $\pi$ itself satisfies $\varphi$ non-vacuously, constructing a uniform witness formula (quadratic in $|\varphi|$) for general LTL and CTL$^*$:

$$\mathit{witness}(\varphi) = \varphi \wedge \bigwedge_{\psi \in cl(\varphi)} \neg \varphi[\psi \leftarrow \bot]$$

Querying a model checker with $\neg \mathit{witness}(\varphi)$ (dropping path quantifiers to universal linear form $A\neg\mathit{witness}(\varphi)^d$ in branching time) produces a counterexample path $\pi$ satisfying $\mathit{witness}(\varphi)$—satisfying $\varphi$ while ensuring every subformula $\psi$ actively contributes along $\pi$. Deciding the existence of an interesting witness (and synthesizing it in linear space) for LTL and CTL$^*$ is **PSPACE-complete**, yet directly implementable atop existing symbolic model checkers such as SMV and VIS.

## 3. Mutating the System: Coverage Metrics and the Closed vs. Open Boundary

While vacuity asks "does the specification contain dead clauses?", coverage asks the converse: "does the system contain components or behaviors unchecked by the specification?" Early work by Katz, Geist, and Grumberg (1999) compared system and specification tableaux via bisimulation, which proved overly strict for abstract specifications. Hoskote et al. (1999) pioneered perturbation-based coverage: in a Kripke structure $K = \langle AP, W, R, w_0, L \rangle$, flipping observable proposition $q$ at state $w$ yields dual structure $\tilde{K}_{w,q}$; state $w$ is **$q$-covered** by $\varphi$ iff $\tilde{K}_{w,q} \not\models \varphi$.

Chockler, Kupferman, and Vardi (2001/2006) systematically developed this theory around two core distinctions and a three-tier coverage hierarchy:

### 1. Two Foundational Distinctions

- **State-based vs. Logic-based coverage**:
  - *State-based coverage* flips observable signal $q$ at a single state $w$ of a Kripke structure or circuit (constructing $\tilde{K}_{w,q}$; for control signals, redirecting incoming transitions to an **$x$-twin** state) and checks whether $\varphi$ breaks.
  - *Logic-based coverage* globally fixes a circuit control signal $x$ to constant `0` or `1` (matching stuck-at fault models and hardware synthesis **observability don't cares**) to test whether the signal is redundant for $\varphi$.
- **Closed vs. Open system boundaries**:
  - In a *closed system*, all signals are controlled internally, so coverage over all signals is meaningful (note, however, that defining coverage by *deleting* states fails absurdly for universal safety properties like $AG\,p$, which remain true under any state deletion, leaving zero states covered).
  - In an *open system*, external environment inputs are nondeterministic and outside system control. Coverage must **never flip environment input signals or lock environment choices**; it is defined strictly over system-controlled outputs and internal control signals.

### 2. Three Structural Coverage Granularities

Extending single-state flipping of $q$ to the system's computation tree $T_K$, Chockler, Kupferman, and Vardi define three coverage strengths by mutation frequency:

| Coverage Metric | Mutation Intuition | Formal Meaning | Inclusion |
|---|---|---|---|
| **Structure Coverage (SC)** | Flipping Always | Flip $q$ simultaneously in **every** state of $K$ and test whether $\varphi$ fails | $SC \subseteq TC$ |
| **Node Coverage (NC)** | Flipping Once | Flip $q$ at a **single** node occurrence along an unwound path and test whether $\varphi$ fails | $NC \subseteq TC$ |
| **Tree Coverage (TC)** | Flipping Sometimes | Flip $q$ on **some** chosen subset of nodes in computation tree $T_K$ and test whether $\varphi$ fails | Broadest; strictly subsumes $SC$ and $NC$ |

Notably, **Structure Coverage (SC) and Node Coverage (NC) are incomparable** ($SC \not\subseteq NC$ and $NC \not\subseteq SC$): global flips can cancel out by symmetry or synchronization shifts, while single-point flips can be masked by fault tolerance. Algorithmically, naive per-state re-checking takes $O(|K| \cdot |\varphi| \cdot |W|)$; Chockler et al. amortize mutant checking dramatically via symbolic OBDD computation over dual state-pair sets $P(\psi) = \{ (w, v) : \tilde{K}_{v,q}, w \models \psi \}$ and shared sub-structures.

## 4. The Core Insight of CONCUR 2006: Strict Duality of Vacuity and Coverage

Kupferman's CONCUR 2006 invited paper unifies these seemingly separate disciplines—"specification quality" and "verification completeness"—into one framework:

> **Vacuity detection and coverage analysis are exact duals of the same mechanism: both apply a mutation to one input of the verification problem $(M, \varphi)$ and re-check whether the mutated element makes a genuine causal contribution to the positive result $M \models \varphi$.**

| Dimension | Vacuity Detection | Coverage Analysis |
|---|---|---|
| Mutated object | **Specification $\varphi$** (replace subformula $\psi$ with $\bot$ or $\xi$) | **System $M$** (flip state label $q$, add/remove transitions, fix control signal) |
| Check criterion | Does $M$ still satisfy mutated spec $\varphi[\psi \leftarrow \bot]$? | Does mutated system $\tilde{M}$ still satisfy original spec $\varphi$? |
| Mutant survives | Subformula $\psi$ is inert (false antecedent, tautologous consequent, or redundant clause) | System element/state/transition makes zero causal contribution to $\varphi$ (underspecification or dead system logic) |
| Mutant killed | $\psi$ contributes materially to satisfaction | Element/state is genuinely covered by the specification |
| Diagnostic artifact | Interesting witness (non-vacuous execution path) | Uncovered states/signals and clues for missing properties |

Because both share the exact same *mutate → re-check → causal-sensitivity* kernel, symbolic algorithms, polarity/monotonicity pruning, overlapping-mutant sharing, and quantitative formulations based on Halpern–Pearl **causality and responsibility** transfer directly from one side to the other.

Kupferman & Vardi (2003) also note a boundary of sanity checks: vacuity detection alone does not catch **valid (tautological) specifications** (such as $p \vee \neg p$) or locally valid clauses, which require complementary validity/satisfiability checks. For LTL, because model checking already builds the automaton $A_{\neg \varphi}$ for $\neg \varphi$, testing emptiness of $A_{\neg \varphi}$ catches tautological specifications almost for free.

## 5. Methodological Takeaways for Self-Checking Specification Loops

Kupferman's arc from 1997/2001 to 2006 establishes two non-negotiable dual gates for any pure-specification self-validation loop running without business code:

1. **Specification-side anti-vacuity gate (interrogating invariants and contracts)**: For any property containing preconditions or implications (`pre => post`, guarded invariants, or theory laws), never stop at a counterexample-free pass. Run $\varphi[\psi \leftarrow \bot]$-style extreme ablations: demand non-vacuous **interesting witnesses** (proving preconditions actually fire and consequents are not trivially constant) and verify that removing or weakening an individual clause flips green to red, catching decorative properties and dead antecedents.
2. **Model-side coverage gate (interrogating state machines and operation branches)**: Conversely, run coverage checks against the specification model itself—if disabling or flipping a state, transition, operation branch, or outcome still leaves every safety and liveness property green, then either the specification is missing a key property (underspecification) or the model harbors unreachable/unobservable dead code. Only by separating system-controlled actions from uncontrolled environment inputs and requiring mutants on both sides to be killable does a formal "green light" earn engineering trust.
