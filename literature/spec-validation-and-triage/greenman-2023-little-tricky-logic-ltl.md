# Little Tricky Logic: A Systematic Taxonomy of Human Misconceptions in Infinite-Trace and Finite-Trace Linear Temporal Logic (LTL / $\text{LTL}_f$)

> Authors: Ben Greenman, Sam Saarinen, Tim Nelson, Shriram Krishnamurthi (FM 2024 follow-up: Ben Greenman, Siddhartha Prasad, Antonio Di Stasio, Shufang Zhu, Giuseppe De Giacomo, Shriram Krishnamurthi, Marco Montali, Tim Nelson, Milda Zizyte)
> Source: *The Art, Science, and Engineering of Programming*, Vol. 7, No. 2, 2023, Article 7, 37 pages, DOI: `10.22152/programming-journal.org/2023/7/7`, arXiv:`2211.01677` (follow-up paper: *Misconceptions in Finite-Trace and Infinite-Trace Linear Temporal Logic*, *FM 2024*, LNCS 14935, pp. 579–599, DOI: `10.1007/978-3-031-71162-6_30`)
> Type: Reading Note (original copyright held by the authors/publisher)

This reading note integrates two companion empirical studies by Ben Greenman, Shriram Krishnamurthi, Tim Nelson, and collaborators on human cognitive misconceptions in Linear Temporal Logic (LTL) and Linear Temporal Logic over finite traces ($\text{LTL}_f$): the foundational paper *"Little Tricky Logic: Misconceptions in the Understanding of LTL"* (*Programming* 2023) and its extension to finite-trace semantics and international research experts, *"Misconceptions in Finite-Trace and Infinite-Trace Linear Temporal Logic"* (*FM* 2024). As LTL and $\text{LTL}_f$ spread rapidly from hardware model checking into reactive synthesis, robotic task planning, business-process modeling, reinforcement learning, and web acceptance testing, a foundational premise remained empirically untested: **do the humans who author and review temporal specifications actually understand the semantics of these operators accurately?** Whenever a human writes a formula that diverges from intent, verifiers and synthesizers emit no warning—they faithfully pass or synthesize the wrong system. Drawing on thousands of real responses collected over multiple years from both students and domain experts, the two papers answer four concrete questions: among formula-to-English (reading), English-to-formula (writing), and trace satisfaction (semantics), which direction is most error-prone; what recurring systematic misconceptions afflict infinite-trace LTL (an 11-code taxonomy); what new boundary misconceptions emerge under finite-trace $\text{LTL}_f$ (6 additional codes); and how these findings directly reshaped Alloy's grammar, operator naming, and interactive remediation tools.

## 1. Study Design: A Multi-Round Empirical Pipeline Avoiding the "Expert Blind Spot"

Borrowing the **Concept Inventory** paradigm from physics education, the authors distinguish accidental **mistakes** from entrenched **misconceptions**. Conventional concept inventories authored solely by experts suffer from the **expert blind spot**, missing genuine sources of confusion among novices. Across both papers, the authors built a disciplined multi-round empirical pipeline:

### 1. *Programming* 2023 (Standard Infinite-Trace LTL, 4 Rounds over Two Years)

Comprehension was decomposed into three independent tasks: (1) **Trace Sat.** (deciding whether a lasso trace—a 4-step prefix plus a 5th-step infinite loop—satisfies a formula); (2) **$\text{LTL} \triangleright \text{Eng}$** (reading: paraphrasing a formula into English); and (3) **$\text{Eng} \triangleright \text{LTL}$** (writing: translating an English requirement into LTL). Data collection spanned four rounds:
- **Round 1 (Spring 2020, 90 students)**: Using the crowdsourced learning platform **Quizius** (students authored questions and answered peers' questions while a multi-armed bandit prioritized high-disagreement items), just 8 pairs of expert seed questions catalyzed 90 reading questions (901 answers) and 87 writing questions (886 answers), yielding 15 preliminary misconception hypotheses;
- **Round 2 (Spring 2021, 57 students)**: Administered on Qualtrics over a red/green/blue three-light panel domain using Electrum's English-like syntax (`always`, `eventually`, `after`, `until`), covering 19 items (5 reading + 5 writing + 9 trace);
- **Round 3 (Summer 2021, 29 researchers with LTL experience)**: Spanning formal methods/verification (22), AI/ML (14), and robotics (3), each answering 9 randomized items (4 trace + 3 reading + 2 writing) to test whether experts fall into the same traps;
- **Round 4 (Spring 2022, 11 students)**: Zoom think-aloud interviews over a fresh "steam locomotive (engine, doors, headlight)" domain to confirm underlying mental models, renaming `after` to `next_state`.

Two coders applied grounded theory across 8 iterations and 18 revisions to construct an **Abstract Code Book**, achieving very high inter-rater reliability (**Cohen's $\kappa = 0.91$**).

### 2. *FM* 2024 (Finite-Trace $\text{LTL}_f$ vs. Infinite-Trace LTL, 5 Cohorts, >3,000 Responses)

$\text{LTL}_f$ shares LTL's syntax, yet its semantics diverges subtly on finite traces $\sigma_N = s_0 s_1 \dots s_N$: strong next $X\varphi$ requires a next state to exist ($1 \le N \wedge \sigma_N(1) \models \varphi$), whereas weak next $X_W\varphi$ holds trivially at the final state; the infinite-trace equivalence $\neg X(a) \equiv X(\neg a)$ fails in $\text{LTL}_f$; and finite traces concisely express "completion before termination" (e.g., "if a philosopher wants ice cream, they eat it before it melts" is simply $G(w \Rightarrow F(e))$ in $\text{LTL}_f$, whereas infinite-trace LTL requires an explicit melting flag $m$).

FM 2024 added two new question types—**Explain Mismatches** (explaining why a formula rejects a finite trace) and **Check Equations** (deciding whether an LTL equivalence remains valid on non-empty $\text{LTL}_f$ traces)—across four populations in five deployments: **$\alpha$'23 (22 students, 1,132 responses)** and **$\alpha$'24 (18 students, 693 responses)** (UK senior/MSc course on autonomous agents and $\text{LTL}_f$ synthesis), **FTAI (24 participants, 455 responses)** (attendees of an international workshop on $\text{LTL}_f$ and AI, 11 of whom self-rated as $\text{LTL}_f$ experts), and U.S. embedded-systems beginners **$\beta_1$ (31)** and **$\beta_2$ (24)**. Inter-rater reliability reached $\kappa = 0.79$ (finite-trace) and $0.83$ (introductory LTL).

## 2. Core Empirical Findings: Writing Specifications Is Most Dangerous—and Experts Fall Too

Both studies sound the same quantitative alarm:

1. **$\text{Eng} \triangleright \text{LTL}$ (writing specifications) has by far the highest error rate**: In the 2023 study, reading ($\text{LTL} \triangleright \text{Eng}$) error rates were **23%** (R2), **15%** (R3 researchers), and **24%** (R4), whereas writing ($\text{Eng} \triangleright \text{LTL}$) error rates surged to **47%** (R2), **28%** (R3 researchers), and **47%** (R4). As the authors stress, this is the single most dangerous direction because virtually all verification and synthesis tools assume the user's written formula faithfully encodes intent.
2. **$\text{LTL}_f$ trips up specialists too**: In FM 2024 (Table 2), even the FTAI workshop expert cohort suffered a **33.68% error rate on Write Formulas**, 22.22% on Explain Mismatches, 20.83% on Check Equations, and 19.79% on Describe Formulas; embedded-systems beginners $\beta_1 / \beta_2$ reached 66.13% / 63.33% errors when writing formulas.

## 3. Complete Misconception Taxonomy: 11 Base Codes + 6 Extended Codes

Combining the 2023 Abstract Code Book (Fig. 4) and the FM 2024 extended catalog (Fig. 3 & Sec. 7) yields a taxonomy of 3 meta-labels and 14 core semantic misconceptions:

### 1. Base Code Book (*Programming* 2023, 11 Codes)

- **3 meta-labels**:
  1. **`Precedence`** (writing only): Ambiguity caused solely by missing parentheses, e.g., writing `x and y => z` for `(x and y) => z`;
  2. **`ReasonableVariant`** (writing only): Natural language admits multiple defensible readings—e.g., "Blue will turn on" can be read either as $F(\text{Blue})$ or as a rising edge $(\neg \text{Blue}) \wedge F(\text{Blue})$;
  3. **`Unlabeled`**: Intertwined errors or responses too opaque for a single code.
- **8 core semantic misconceptions**:

| Misconception Code | Core Failure Mechanism | Representative Empirical Example |
|---|---|---|
| **`ImplicitG`** | Omitting or hallucinating an outer global quantifier $G$ (most frequent writing error: 47 times in R2, 7 among R3 researchers) | Reading bare `R => X(X(X(R)))` as "whenever red is on…"; or writing $G(x \Rightarrow y)$ instead of $G(x \Rightarrow G(y))$ |
| **`ImplicitF`** | Omitting or hallucinating an eventually quantifier $F$ | Reading single-step `Red` as $F(\text{Red})$ (assuming prefixes can be skipped) |
| **`WeakU`** | Confusing strong `Until` ($U$, requiring $y$ to hold eventually) with weak `Until` ($W$, permitting $x$ forever without $y$) | Hit 29 students on R2 traces, 26 on R2 reading, 9/11 in R4, and even 2 R3 researchers (or writing redundant `(x U y) and F(y)`) |
| **`ExclusiveU`** | Assuming `x U y` requires $x$ to turn false the instant $y$ becomes true (in fact $x$ and $y$ may hold simultaneously) | Confusing $x\,U\,y$ with $x\,U\,(\neg x \wedge y)$ (15 R2 reading, 9 R2 trace; also observed among R3 researchers) |
| **`BadStateIndex`** | Right constraint, wrong time step ("and then" drift or miscounted $X$ nesting) | Assuming the RHS of `and`/`=>` automatically refers to the next state; writing $(x\,U\,y) \wedge F(z)$ instead of $x\,U\,(y \wedge F(z))$ |
| **`BadStateQuantification`** | Swapping or redundantly stacking temporal operators ($F, G, U$) | Writing unsatisfiable $G(\text{Red})\,U\,(\neg \text{Red})$ |
| **`BadProp`** | Misusing propositional connectives or atomic propositions | Translating "if $x$ then $y$" as "$x \wedge y$" |
| **`OtherImplicit`** | Other implicit mental constraints (e.g., "Eager-$F$," implicit frame assumptions, confirmation bias) | Writing "Red turns on exactly once" as $F(\text{Red} \wedge X(G(\neg \text{Red})))$ (failing to forbid earlier flashes); or assuming $G(\text{Red} \Rightarrow X(\neg \text{Red}) \wedge XX(\text{Red}))$ forces perpetual blinking (ignoring the vacuous trace where Red is never on) |

### 2. Finite-Trace and Refined Extensions (*FM* 2024, 6 New Core Codes)

| New Code | Scope | Core Mechanism and Empirical Examples |
|---|---|---|
| **`Length`** | $\text{LTL}_f$ only | Confusing strong vs. weak next so too many or too few finite trace lengths are accepted (31 total instances—the #1 finite-trace misconception). E.g., thinking $G(\text{red} \Rightarrow X(\neg \text{red} \wedge X(\text{red})))$ requires ≥ 3 steps (in fact unsatisfiable on any finite trace where red ever holds); or using $X_W$ for alternation while omitting the "at least 2 steps" requirement |
| **`Last`** | $\text{LTL}_f$/LTL contrast | Assuming infinite-trace LTL can express "green holds in the last state," writing $F(G(\text{green}))$ instead of recognizing non-expressibility on infinite traces (1 in $\alpha$'23, 5 in $\alpha$'24) |
| **`Implicit Prefix`** | Both | Refined from `OtherImplicit`: accurately constraining a valid suffix while leaving the prefix unconstrained—e.g., $F(\text{red} \wedge X(G(\neg \text{red})))$ for "red holds exactly once" (8 each in $\alpha$'23 and FTAI; 4 each in $\alpha$'24 and $\beta_2$) |
| **`Cycle G`** | Both | Assuming $G$ skips past the states spanned by an inner $X$ and reapplies periodically—e.g., writing $G(\text{blue} \wedge X(\neg \text{blue}))$ for alternating blinks (immediately unsatisfiable at step 2) |
| **`Trace-Split U`** | Both | Assuming the left and right operands of `p U q` evaluate independently over a prefix and suffix split—e.g., $F(\text{blue})\,U\,F(\text{blue})$ for "blue holds at least twice" (satisfied by once), or $G(\text{green})\,U\,G(\neg \text{green})$ for "always on then always off" |
| **`Spreading X`** | Both | Beginners misreading a single $X$ as constraining both current and next state, and nested $X(X(X(\text{red})))$ as "red for 3 consecutive steps" (8 in $\beta_1$, 3 in $\beta_2$, confirming a prior expert blind spot) |

## 4. Empirically Driven Language and Tool Improvements

Greenman et al.'s findings went beyond diagnosis to drive real changes in formal specification languages and tooling:

1. **Eliminating vernacular misconceptions—renaming `after` to `next_state`**: In Round 2, multiple students read Electrum's unary `after` ($X$) as an English binary operator analogous to `until`, writing `always (Red after (not Red) and (not Red) after Red)`. Because Electrum allowed whitespace as an **implicit-and**, the formula parsed cleanly while meaning something completely unintended.
2. **Changing Alloy's "implicit-and" grammar rule**: After the authors reported this finding to the **Alloy Board**, the committee revised Alloy's grammar so that **implicit-and applies only across line breaks, never across spaces or tabs**, turning binary `after` into an immediate syntax error; Forge likewise renamed the operator to `next_state`.
3. **Exposing temporal-logic ergonomic gaps**:
   - **Eager-$F$**: Two formal-methods researchers and 15 students independently wrote `eventually(Red and after(always(not Red)))`, mentally expecting "jump to the **first** Red and check always-not-Red thereafter" rather than "there exists *some* Red." The authors recommend first-occurrence (cut) variants or domain pattern shorthands in practical property languages;
   - **Explicit state indexing and suffix connectives**: Frequent `BadStateIndex` errors ("and then" drift, and top-level `and` combining `until` and `eventually` so each matches a *different* Red state) corroborate the industrial rationale for non-overlapping suffix implication in PSL and highlight the value of explicit state labels;
   - **Vacuity and confirmation bias**: On the blinking-light reading task, 6 R2 students and 1 researcher overlooked that `G(Red => ...)` holds vacuously when Red never turns on, underscoring the danger of eyeballing formulas without positive and negative example traces. The team subsequently built the adaptive interactive trainer **LTL Tutor** (`ltl-tutor.xyz`) directly around this taxonomy.

## 5. Methodological Takeaways for AI Candidate-Invariant Ambiguity Detection and Precisification Families

This misconception catalog serves not only pedagogy, but also as a ready-made **Ambiguity Rubric** for human–AI collaborative specification review:

1. **Forbid AI from silently taking sides in high-frequency misconception slots**: When an AI extracts temporal or state invariants from prose docs, PRs, or legacy code, whenever a requirement touches any high-risk semantic slot in this taxonomy—(1) initial-state vs. global scope (`ImplicitG` / `ImplicitF`); (2) whether prefix repetitions are allowed before a trigger (`Implicit Prefix` / Eager-$F$); (3) whether obligations still hold on finite-trace termination/crash/timeout (`WeakU` vs. strong `U`, `Length` strong/weak `X`); (4) whether old and new conditions may overlap at a handoff instant (`ExclusiveU`); or (5) whether a consequence applies in the current or next step (`BadStateIndex`)—the system must never guess silently, but split the candidate into a named **precisification family** for human resolution.
2. **Validate human intent with positive/negative boundary traces instead of pure formula translation**: Empirically, even formal-methods experts suffer 15%–34% error rates reading and writing formulas, while performing markedly better on trace satisfaction (especially visually). Reviewing any critical temporal invariant should therefore auto-synthesize boundary witness traces targeting these misconception slots (vacuous antecedent-never-true traces, flicker-before-stabilize traces, strong/weak final-step truncations, simultaneous-overlap `Until` traces) to force explicit confirmation on concrete examples.
