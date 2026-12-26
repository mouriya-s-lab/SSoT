# Four Dark Corners of Requirements Engineering

> Authors: Pamela Zave, Michael Jackson
> Source: *ACM Transactions on Software Engineering and Methodology (TOSEM)*, Vol. 6, No. 1, January 1997, pp. 1–30, DOI: `10.1145/237432.237434`
> Type: Technical reading notes (original copyright belongs to the authors/publishers)

This landmark paper provides a foundational theoretical critique of Requirements Engineering (RE). Pamela Zave and Michael Jackson argue that despite abundant practical experience and formal notations, the discipline suffers from four foundational "dark corners" that remain chronically muddled: how formal symbols are grounded in physical reality, how implementation bias is rigorously defined and eliminated, why action control information is indispensable, and how domain knowledge relates logically to requirements refinement. Rather than proposing yet another monolithic specification language, the authors use ordinary first-order predicate logic as a neutral vehicle to examine each dark corner and establish minimal semantic criteria for when requirements engineering is complete, consistent, and free of implementation bias. These notes answer four concrete questions: why all requirements-engineering descriptions are ultimately descriptions of the environment; why **designations** must be separated from **definitions** and **indicative mood** from **optative mood**; why describing states and events without action control produces unimplementable specifications; and what exact proof obligations connect specification $S$, domain knowledge $K$, and requirements $R$.

## 1. Core Stance: When It Comes to Requirements, the Environment Is Everything

The paper's defining aphorism states: **"When it comes to requirements, the environment is not the most important thing—it is the only thing."**

Zave and Jackson refer to the computer software to be built (together with its hardware host) as the **machine**, and to the external physical or social world it affects as the **environment**. The two intersect only at a set of **shared phenomena**—such as sensor signals, keystrokes, and lock commands. Software engineering's traditional slogan ("requirements state *what*, not *how*") is far too vague because it never locates an objective boundary between *what* and *how*.

Zave and Jackson replace that slogan with a sharp criterion: **every description produced in requirements engineering—domain knowledge, user requirements, and machine specifications alike—must be a description of the environment, expressed solely in the vocabulary of environmental phenomena**. A machine has value solely through the observable effects it induces in its environment once installed; private internal machine states (memory layout, data structures, internal events) have no counterpart in the environment, and mentioning them during requirements engineering automatically injects unauthorized constraints on implementation.

## 2. First Dark Corner: Grounding Formal Representations in Reality

A formal notation is merely a syntactic calculus; its symbols carry no intrinsic real-world meaning. If a formal specification lists axioms without anchoring its primitive predicates to real-world phenomena, there is no objective way to determine whether those statements are true or false in reality.

### 1. Strict Separation of Designations and Definitions

Through a dialogue between two fictional engineers, **Able and Baker**, the authors expose a classic pitfall around the predicates `student(x)` and `enrolled(s, c)` in a course-registration domain:

- Baker asks: "Is it really true that only students enroll in courses? That seems doubtful in reality."
- Able replies: "Oh, by `student` I just *mean* someone enrolled in a course!"

Zave and Jackson diagnose this as a fatal conflation of **designations** and **definitions**:

- **Designation**: an **informal yet exact bridge** anchoring a primitive formal symbol (constant, predicate, or action name) to an identifiable physical or social phenomenon in the environment (e.g., precisely what observable real-world fact constitutes "person $s$ being enrolled in course $c$"). Designations are neither true nor false; they are the prerequisite that gives formal propositions empirical truth values.
- **Definition**: a purely linguistic shorthand introducing a new derived term inside the formal language out of already-designated primitives (e.g., defining an auxiliary predicate as a logical combination of designated phenomena). Definitions cannot ground primitives in reality.

Conflating designations with definitions lets specifiers smuggle falsifiable empirical assertions about the world into tautological word definitions, insulating faulty domain assumptions from stakeholder challenge.

### 2. Refutability

Grounded by designations, requirements-engineering descriptions must be **refutable**: every statement must make a definite enough claim about environmental behavior that a concrete real-world counterexample can objectively falsify it. Grandiose statements that cannot be falsified under any observable world state do not qualify as valid requirements or domain descriptions—at best they are informal preliminary notes.

## 3. Second Dark Corner: An Exact Criterion for Implementation Bias

"Avoiding implementation bias" is an engineering commonplace, yet usually treated intuitively. Zave and Jackson locate its exact source: **crossing the shared interface between machine and environment to smuggle machine-private phenomena or unnecessary internal structure into requirements or specifications**.

Implementation bias appears in two principal forms:

1. **Directly prescribing machine internals**: specifying that the machine must maintain a particular data structure (e.g., an ordered list of blocked users instead of a set, or specific internal buffers, tables, and algorithmic steps). Such details are invisible to the environment yet prematurely exclude valid alternative implementations.
2. **Substituting machine internal state for environmental history**: requirements should relate environmental phenomena directly, yet developers reflexively picture an internal state machine and write its state variables into requirements. While requirements may introduce logical definitions built out of designated environmental phenomena, **any state assumption that cannot be reduced to observable environmental phenomena is implementation bias**.

The only reliable cure is enforcing the **pure environment vocabulary** boundary: requirements ($R$) may reference any environmental phenomena (including environment-private phenomena the machine cannot sense), whereas the machine specification ($S$) may reference **only phenomena shared between environment and machine**; machine-private phenomena are barred from requirements engineering altogether.

## 4. Third Dark Corner: Classifying Action Control

Treating a system as an unowned stream of events or states leads straight into the third dark corner: **omitting who controls which actions**.

Zave and Jackson illustrate this with the classic **zoo turnstile** problem: paying visitors push through a turnstile to enter the zoo while unpaid visitors are blocked. The relevant actions are a visitor inserting a coin (`pay`), pushing the turnstile (`push`), physically entering the zoo (`enter`), and the controller locking (`lock`) or unlocking (`unlock`) the mechanism.

Every action in requirements engineering must belong to exactly one of **three disjoint classes**:

| Action Class | Controller | Shared with Machine? | Turnstile Example |
|---|---|---|---|
| **Environment-controlled, shared** | Environment | Shared (observable by machine) | Visitor inserts coin (`pay`); sensor detects turnstile push (`push`) |
| **Environment-controlled, unshared** | Environment | Unshared (invisible to machine) | Visitor physically enters the zoo (`enter`) |
| **Machine-controlled (and shared)** | Machine | Shared (acts on environment) | Controller actuates mechanical `lock` or `unlock` |

*(Machine-private unshared actions fall completely outside requirements engineering.)*

Why must control be declared explicitly? Because **the machine can constrain only actions it controls; it can never directly forbid or compel environment-controlled actions**. In the turnstile example:

- "While the turnstile is locked, pushing through to enter does not occur" is a physical **domain property** (indicative mood) of the mechanical latch—not a software specification commanding visitors not to push.
- If a machine specification asserts "at least $T$ seconds elapse between consecutive pushes" or "visitors insert coins only while unlocked", it attempts to constrain **environment-controlled actions**—either misclassifying a domain assumption as a software requirement or issuing an unimplementable demand that software cannot unilaterally enforce.

Real-time and causal boundaries likewise depend on control: minimum physical intervals between `push` events and physical latch-locking latencies are domain laws; without control annotations, one cannot check whether a specification demands that the machine act before sensing an input or illegally block environmental initiative.

## 5. Fourth Dark Corner: Indicative vs. Optative Mood, Domain Knowledge, and Refinement

Requirements engineering long treated "domain modeling" and "requirements refinement" as loosely connected activities. In the fourth dark corner, Zave and Jackson unite them via grammatical **mood** and logical **entailment**.

### 1. Indicative Mood vs. Optative Mood

- **Indicative mood**: states **facts and laws that hold in the environment independently of the machine**—physical laws, mechanical properties, institutional regulations, and behavioral assumptions. Denoted as domain knowledge $K$ (also $D$ or $W$ in later literature). For example, the turnstile hardware prevents rotation while locked, or a telephone handset alternates between off-hook and on-hook.
- **Optative mood**: states **desired properties we wish the machine to bring about in the environment**—both high-level requirements $R$ and the machine specification $S$. For example, "no unpaid visitor enters the zoo" or "play a timeout tone after dialing stalls". Once a compliant machine is installed, optative properties become actual environmental facts.

Confusing moods is one of the subtlest defects in requirements documents: writing an indicative environmental fact into an optative software specification saddles software with impossible obligations, while mistaking an optative requirement for an indicative assumption leaves safety holes unguarded.

### 2. Exact Logical Relationship Among $S$, $K$, and $R$

Zave and Jackson define the three core artifacts and the minimal completion criteria for requirements engineering:

- **$K$ (Domain Knowledge)**: written in indicative mood; may use all environmental phenomena (shared and unshared).
- **$R$ (Requirements)**: written in optative mood; expresses stakeholder desires over the environment, again over all environmental phenomena (including unshared ones such as "visitor physically enters the zoo").
- **$S$ (Specification)**: written in optative mood; a special subset of requirements that **mentions only shared phenomena and constrains only machine-controlled actions**, making it directly implementable by software engineers.

**Requirements refinement** is therefore not ad-hoc prose elaboration; it is the rigorous derivation—using domain knowledge $K$—of a shared-interface specification $S$ from requirements $R$ that may involve unshared environmental phenomena. The minimal mathematical criteria for completion are:

1. **Consistency without constraining the environment**: $K$ is internally consistent, $S \land K$ is consistent ($S \land K \not\vdash \text{false}$), and $S$ does not secretly rule out legal environment-controlled actions permitted by $K$.
2. **Satisfaction entailment**:
   $$S, K \vdash R$$
   Whenever the machine implements $S$ and the environment obeys domain knowledge $K$, the stakeholder requirements $R$ logically follow.

In reactive systems such as telephone switching, users care about end-to-end calling experience (dialing, ringback, busy tone, error tone in $R$), whereas software senses only line signals and timers (shared phenomena in $S$); bridging them depends explicitly on domain knowledge $K$ about handset hardware, audio paths, and subscriber dialing timing. Without $K$, deriving $S$ from $R$ is impossible.

## 6. Methodological Implications for Specification Design and Legacy Reverse Modeling

The Four Dark Corners translate into three sharp screening tests for specification authoring and legacy code reverse modeling:

1. **Designation Test**: when extracting a candidate rule or field constraint from legacy code, test whether every noun and predicate can be grounded directly in an observable problem-domain or module-interface phenomenon independent of in-memory structures. Terms meaningful only inside code data structures do not belong in a module contract.
2. **Indicative vs. Optative Separation Test**: legacy code is packed with defensive assertions, retry thresholds, and fallback guards that tangle "what the code assumes about callers or the external world" (indicative $K$) with "what the module promises externally" (optative $S$). Reverse specification must disentangle them, or else caller behavior gets frozen as module duty or hidden domain assumptions go unrecorded.
3. **Action-Control Test**: verify whose controlled actions each constraint restricts. A module contract $S$ may restrict only its own shared outputs and responses, never unilaterally forbidding caller- or environment-controlled inputs; constraints on environment-controlled inputs belong either in domain assumptions $K$ or as explicit operation preconditions scoping applicability.
