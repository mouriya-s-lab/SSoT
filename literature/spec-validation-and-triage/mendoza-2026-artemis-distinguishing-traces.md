# ARTEMIS and nl2spec: Automating Requirements Formalization with LLMs and Low-Complexity Balanced Distinguishing Traces

> Authors: Daniel Mendoza, Anastasia Mavridou, Andreas Katis, Caroline Trippel (precursor work nl2spec: Matthias Cosler, Christopher Hahn, Daniel Mendoza, Frederik Schmitt, Caroline Trippel)
> Source: *ICSE 2026 (48th IEEE/ACM International Conference on Software Engineering)*, 13 pages, DOI: `10.1145/3744916.3787815` (precursor nl2spec: *CAV 2023*, LNCS 13965, pp. 383–396, DOI: `10.1007/978-3-031-37703-7_18`, arXiv:`2303.04864`)
> Type: Reading Note (original copyright held by the authors/publisher)

This reading note integrates two successive breakthroughs by Caroline Trippel's group at Stanford University and NASA Ames researchers on LLM-assisted requirements formalization and human–machine semantic validation: the interactive sub-translation framework *"nl2spec: Interactively Translating Unstructured Natural Language to Temporal Logics with Large Language Models"* (*CAV 2023*), and its successor overcoming the validation bottleneck, *"Automating Requirements Formalization: Using LLMs and Low-Complexity Distinguishing Traces for Semantic Validation"* (**ARTEMIS**, *ICSE 2026*). In safety-critical domains such as aerospace, medical devices, and robotics, requirements originate almost exclusively in unstructured natural language (NL), which is inherently ambiguous; combined with LLMs' propensity for semantic mistakes when translating directly into Linear Temporal Logic (LTL), any "generate-and-validate" pipeline requires human expert sign-off. Yet when an LLM must generate dozens or hundreds of candidates to cover true intent, conventional workflows either ask humans to inspect opaque LTL formulas (nearly as hard as writing them by hand) or compare full traces pairwise (worst-case $O(n)$ complex traces stuffed with variables), making validation costlier than manual formalization. This note answers four specific questions: how `nl2spec` pioneered interactive disambiguation via sub-translation decomposition and what two bottlenecks remained; why ARTEMIS switched to structured natural language (FRETish / PSP) as an intermediate representation (IR); how ARTEMIS uses **Standard and Abstract Sub-Specification Proxies** to isolate local semantics and slash trace variables; and how **Balanced Distinguishing Trace Generation (BDTG)** compresses human trace reviews from linear $O(n)$ down to logarithmic $O(\log n)$.

## 1. Precursor Foundation: nl2spec (CAV 2023) Sub-Translation Decomposition and Its Bottlenecks

In 2023, **nl2spec** pioneered LLM-assisted interactive formalization of unstructured NL into LTL (and extensible to STL). Addressing prior neural end-to-end translators that emitted a single opaque formula requiring full rewrites upon error, `nl2spec` introduced **Interactive Few-Shot Prompting over Sub-Translations**:

1. **Sub-translation mapping and consensus confidence**: Driven by few-shot prompts containing chain-of-thought explanation dictionaries, the LLM outputs both the full LTL formula $\psi$ and a dictionary of NL-fragment-to-subformula pairs $(s, \phi)$. Repeated sampling (3 samples at temperature 0.2) computes consensus confidence scores per sub-translation and populates dropdown alternatives in a web UI.
2. **Fine-grained human edit loop**: Upon spotting an ambiguity or mistake, users add, edit, or delete individual sub-translations and feed them back as `Given translations` in the next prompt rather than rewriting the whole formula. The paper categorizes NL ambiguities into two classes: **precedence ambiguity** (e.g., *"a holds until b holds or always a holds"* translated as `a U (b | G a)`, fixed by parenthesizing `(a U b)` to obtain `(a U b) | G a`) and **semantic ambiguity** (e.g., *"b must hold in the next two steps"* translated as `X(X(b))`, fixed by editing the sub-translation to `b | X b`).
3. **Empirical results on 36 expert-authored hard requirements**: On 36 challenging unstructured requirements written by 5 domain experts, rule-based `nl2ltl` (2.7%) and fine-tuned T5 (5.5%) nearly failed outright; `nl2spec` with Codex achieved **44.4% (16/36)** initial accuracy with minimal 2-shot prompting, rose to **58.3% (21/36)** with 4 in-distribution examples, and jumped to **86.11% (31/36)** after an average of only **1.4 rounds** (max 3) of sub-translation editing. A teacher–student experiment further showed that feeding Codex's sub-translations into weaker open-source Bloom 176B rescued 36.4% (4/11) of previously failed items.

**Two remaining fundamental bottlenecks**: As ARTEMIS (2026) later diagnoses, `nl2spec` (along with successors SynthTL and LTLTalk) still hit two hard walls:
- **Cognitive wall**: Users must still **read and edit LTL subformulas directly**, erecting a steep barrier for non-formalist engineers;
- **Scalability wall**: When NL ambiguity combines with LLM errors to produce $n = n_p + n_e$ candidates ($n_p$ plausible, $n_e$ erroneous), both formula inspection and pairwise distinguishing-trace schemes like LTLTalk incur **$O(n_p + n_e)$ linear worst-case human effort**. On real safety-critical benchmarks, ARTEMIS shows LLMs sometimes need hundreds of unique candidates (up to 726) before hitting a valid specification—rendering linear review untenable.

## 2. ARTEMIS's Three Synergistic Mechanisms: Structured IR, Local Proxies, and Logarithmic Pruning

To beat manual formalization on both accuracy and human effort simultaneously, Mendoza et al. (ICSE 2026) organize **ARTEMIS** into three tightly coupled automated layers (Fig. 2):

### 1. Layer 1: LLM Translation to Structured NL IR and Decomposition Trees

Rather than asking LLMs to emit raw LTL, ARTEMIS translates unstructured requirements into **structured natural language**—specifically NASA's **FRETish** (`scope -> condition -> timing + response`, with a deterministic unambiguous mapping to LTL) and **PSP** (Property Specification Patterns with scopes and occurrence/order patterns)—as its intermediate representation (IR).

In a single zero-shot CoT prompt, the LLM builds a **Decomposition Tree**: each node holds a raw sub-requirement substring from the original NL plus $K$ candidate structured sub-requirements, with parent nodes referencing children via placeholders such as `B` and `C`. For a Lockheed Martin flight-control requirement, for example, node `A` (scope), node `B` (trigger condition: `upon limit, C` vs. `whenever limit, C`), and node `C` (response timing: 9 candidates such as `immediately pullup` and `at next point pullup`) form a 3-node tree.

Next comes a lightweight human **Decomposition Validation** step requiring pure NL reading comprehension: checking that (1) sub-requirements neither omit nor hallucinate information from the original sentence, and (2) each node maps cleanly to a valid structured field (Fig. 3 illustrates both rejection modes). Because every benchmark decomposition tree has fewer than 4 nodes, this check imposes negligible burden. Unlike SynthTL, which forces temporal-logic syntax directly onto natural language, decomposing along structured NL fields preserves far higher requirement coverage.

### 2. Layer 2: Sub-Specification Generation via Two-Tier Semantic Proxies

Existing structured NL formalisms (FRETish / PSP) assign LTL semantics only to *complete* requirements, not individual fields or sub-requirements. Expanding the full tree into $O(K^N)$ complete specifications before generating distinguishing traces would explode both candidate count and per-trace variable clutter.

ARTEMIS's central theoretical advance is automatically deriving **semantic proxies** so each node can be disambiguated **in isolation using minimal variables**:

- **Canonicalization**: For the node $v$ under review, losslessly collapse the tree into two nodes: $v$ and its descendants form child $v^-$, while all ancestors and siblings form parent $v^+$. Let $\Phi_{i,j}$ denote the full LTL obtained by pairing parent candidate $i$ with child candidate $j$.
- **Standard Proxy (Eq. 1)**: For child candidate $j$ of $v^-$, derive an LTL formula $\mathit{proxy}_j^{v^-}$ mentioning *only* $v^-$'s variables such that:
  $$\forall i.\;\exists t_i^{\text{witness}}.\;\forall j.\;\left(t_i^{\text{witness}} \Rightarrow \left(\mathit{proxy}_j^{v^-} \leftrightarrow \Phi_{i,j}\right)\right)$$
  The meaning is airtight: for every parent context $i$, there exists a background witness trace $t_i^{\text{witness}}$ over parent variables $v^+$ under which $\mathit{proxy}_j^{v^-}$ is logically equivalent to the full specification $\Phi_{i,j}$ on $v^-$'s variables. Hence, whenever a human rejects a short trace allowed by the proxy (or accepts one it forbids), every full specification $\Phi_{i,j}$ containing sub-requirement $j$ is **soundly eliminated**—with all ancestor variables stripped away.
- **Abstract Proxy (Eq. 2)**: Extending the Standard Proxy, collapse each child $u \in Ch(v)$ and its subtree into a single atomic proposition $p_u$ subject to:
  $$\bigwedge_{u \in Ch(v)} \bigwedge_{j'} G\left(\mathit{proxy}_{j'}^{u^-} \leftrightarrow p_u\right)$$
  Whenever satisfiable, descendant variables disappear as well—so in Fig. 2, node `B`'s traces display just two variables (`limit` and placeholder `C`), and node `C`'s traces involve only a single variable (`pullup`).
- **One-time offline precomputation**: Because structured NL template libraries are finite, ARTEMIS precomputes standard proxies offline via `Proxy Guess` + `Proxy Check` across the entire language (just **134 seconds** for all FRETish templates and **231 seconds** for all PSP templates), leaving only variable substitution at runtime with zero recomputation cost.

### 3. Layer 3: Balanced Distinguishing Trace Generation (BDTG) for $O(\log n)$ Pruning

Given node $v$'s candidate proxy set $S = \{\phi_1, \dots, \phi_n\}$ and any trace $t$, let $n_{\text{allow}}(t)$ be the number of candidates permitting $t$ and $n_{\text{disallow}}(t)$ the number forbidding $t$. Regardless of whether the human answers "allow" or "disallow," at least $\min(n_{\text{allow}}(t), n_{\text{disallow}}(t))$ candidates are eliminated. BDTG optimizes for the **most balanced distinguishing trace $t^*$** (Eq. 3):

$$\max_{t^* \in \phi_1 \vee \dots \vee \phi_n} \min\left(n_{\text{allow}}(t^*),\, n_{\text{disallow}}(t^*)\right)$$

Ideally, each short trace cuts the candidate pool in half (in Fig. 5, node `C`'s 9 candidates require up to 8 traces in LTLTalk, but only **3 traces** in ARTEMIS to isolate `at next point pullup`). To avoid naive $O(2^n)$ enumeration of sign combinations, BDTG combines three techniques:
1. **Per-node decomposition**: Drops global $O(2^{K^N})$ to per-node $O(2^K)$;
2. **Partial-order pruning (Sec. 6.1)**: Precomputes pairwise containment ($\phi_i \subseteq \phi_j$, pruning all unsatisfiable combinations with $\phi_i \wedge \neg\phi_j$) and mutual exclusion (pruning combinations with $\phi_i \wedge \phi_j$);
3. **Bounded subgrouping ($d$)**: Partitions candidates into groups of size $\le d$ ($d = 10$ in experiments) maximizing intra-group partial-order relations, searches balanced splits per group, and conjoins solutions—reducing complexity to polynomial **$O(n^2 + d n 2^d) = O(n^2)$** ($O(K^2)$ per node).

A binomial-tail proof (Sec. 6.2) further establishes that as $n \to \infty$ with $d \ge n$, the fraction of $2^n$ trace formulas eliminating at least $(\frac{1}{2} - \delta)n$ candidates approaches 1—so outside rare pathological (pairwise mutually exclusive) sets, BDTG converges in **$O(\log n)$** queries ($O(N \log K)$ across the full tree).

## 3. Empirical Evaluation Across Five Real Safety-Critical Benchmarks

Implemented in ~5,000 lines of Python atop **Spot** and **nuXmv** (Spot first, falling back to nuXmv after a 1-second timeout; max trace length 20), ARTEMIS was evaluated with both `gemini-2.5-flash` and `gpt-4.1` across five real-world datasets (plus `-H` hard subsets containing $> 5$ symbols):

| Dataset | Domain | Total Reqs (`-H` Hard) | Plausible Specs / Req | IR |
|---|---|---|---|---|
| **Ventilator** | Medical ventilator safety control | 121 (89) | 1–64 | FRETish |
| **Robotics** | Nuclear human–robot explainability | 46 (21) | 1–10 | FRETish |
| **LMCPS** | Lockheed Martin flight control | 15 (4) | 1–20 | FRETish |
| **DeepSTL** | Driving / robotics / electronics (discretized) | 14 (5) | 1 | FRETish |
| **Thales** | Industrial MANET indoor localization | 22 (15) | 1 | PSP |

### 1. Translation Accuracy (RQ1, $k = 10$ Candidates, Zero-Shot ARTEMIS vs. Few-Shot/Fine-Tuned Baselines)

- **Large overall lead**: Against `directTL`, `directTL-t` (prompted directly with LTL templates), `nl2spec`, `NL2TL+`, `SynthTL`, and fine-tuned DeepSTL, zero-shot ARTEMIS beats the strongest baseline by **1.57× (Gemini) / 1.43× (GPT)** overall. Outperforming `directTL-t` proves that gains come from the *structured NL grammar itself*, not merely showing LTL templates.
- **Overwhelming advantage on hard requirements (`-H`)**: Where multiple baselines drop to 0%, ARTEMIS outperforms the best baseline by **3.19× / 3.43× (Ventilator-H)**, **7× / 0% vs. 38% under GPT (Robotics-H)**, **4× / 2× (LMCPS-H)**, and **1.67× / 10× (Thales-H)**.
- **Breaking SynthTL's expressiveness wall**: On 101 requirements with scope/condition fields that cannot decompose into standalone LTL subformulas, SynthTL scored **0% / 0%**, whereas ARTEMIS achieved **61.39% (Gemini) / 26.73% (GPT)**.

### 2. Human Validation Cost (RQ2, vs. LTLTalk)

- **Huge candidate pools are the norm**: Sampling unique LLM candidates (capped at 1,000) until hitting a valid specification still left 14.22% exceeding 1,000; among hits, max (99th percentile) total candidates reached **994 (854)** and unique candidates reached **726 (690)**.
- **Drastic drop in human trace reviews**: On identical candidate sets, ARTEMIS closely tracks $\log_2(n)$: worst-case traces per requirement plummeted from **93** (LTLTalk) to **11 (an 8.45× reduction)**, with per-requirement reductions up to **10.83×** (1.74× average overall; **2.52×** average when candidates $> 10$).
- **Dramatically simpler traces**: Local proxies cut variables per trace by up to **6×** vs. LTLTalk (1.40× average, averaging just **3.33 variables** per trace) with an average trace length of only **3.1 steps**. Average automated generation took **18.89 seconds** (vs. 7.08s for LTLTalk)—pure machine time buying an order-of-magnitude reduction in human cognitive load.

## 4. Methodological Takeaways for Human–AI Specification Disambiguation and Precisification Families

The trajectory from `nl2spec` (CAV 2023) to `ARTEMIS` (ICSE 2026) charts a clear paradigm shift for human–AI specification review:

1. **Free humans from auditing abstract formulas to judging tiny concrete scenarios**: `nl2spec` showed structured decomposition beats whole-formula rewriting, yet still required reading LTL; ARTEMIS proves that deciding whether a concrete 3-step trace over 2–3 variables is domain-legal is an order of magnitude easier than comparing two nearly identical logical predicates.
2. **Resolve precisification families via semantic-proxy dimensionality reduction + binary-search distinguishing traces**: When reverse modeling or requirements extraction surfaces $k$ competing interpretations (strong vs. weak obligations, boundary triggers, fault fallbacks), the optimal review protocol is never pasting $k$ formal snippets side by side; instead: (1) **isolate irrelevant context variables** (proxy reduction, one local decision at a time); (2) **synthesize the shortest, most balanced distinguishing trace** splitting the pool roughly 50/50; and (3) **converge losslessly in $\lceil \log_2 k \rceil$ intuitive "allow / disallow" clicks**.
3. **Raise the AI accuracy ceiling with a constrained structured IR**: LLMs excel at structured natural-language pattern matching yet stumble assembling deeply nested temporal logic directly; placing a template/pattern layer with deterministic formal semantics between prose and logic cuts erroneous candidates sharply while providing the exact algebraic structure needed for offline proxy synthesis and localized validation.
