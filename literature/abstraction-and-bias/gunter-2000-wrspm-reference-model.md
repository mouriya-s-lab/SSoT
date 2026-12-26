# A Reference Model for Requirements and Specifications (The WRSPM Model)

> Authors: Carl A. Gunter, Elsa L. Gunter, Michael Jackson, Pamela Zave
> Source: *IEEE Software*, Vol. 17, No. 3, May/June 2000, pp. 37–43, DOI: `10.1109/52.896248`
> Type: Technical reading notes (original copyright belongs to the authors/publishers)

This concise yet seminal paper by four formal-methods and requirements-engineering researchers introduces the widely cited **WRSPM Reference Model** (World / Domain Knowledge, Requirements, Specifications, Programs, and Programming Platform / Machine). Building directly on Zave and Jackson's *Four Dark Corners of Requirements Engineering* (1997), it extends the boundary analysis from requirements engineering across the entire software development pipeline, establishing a uniform, notation-independent formal framework for the interfaces among requirements, specifications, programs, and execution platforms. These notes answer four concrete questions: what semantic role and vocabulary belong to each of the five core artifacts ($W, R, S, P, M$); how all environment and system phenomena partition into four mutually exclusive quadrants by *control × visibility* ($e_h, e_v, s_v, s_h$); why the specification $S$ must bridge the problem and implementation worlds while strictly excluding $s_h$ vocabulary; and what exact logical proof obligations—domain consistency, adequacy, relative consistency, and implementability—govern system satisfaction of requirements.

## 1. Why a Notation-Independent Reference Model Is Needed

In software engineering practice, different methods and notations (state machines, Z, VDM, temporal logic, object-oriented modeling, use cases) each define *requirement*, *specification*, *design*, and *program* differently. Teams routinely talk past one another across handoffs: requirements degenerate into pseudocode, specifications drift into high-level business wishes, and engineers argue over whether a property belongs to hardware, software, or operational procedure.

Gunter et al. argue that just as networking relies on the OSI reference model, requirements and specifications need a **notation-independent reference model**: rather than prescribing a particular specification language, it uses higher-order logic and relational semantics to define **what each artifact describes, which phenomenon vocabularies it may mention, and which proof obligations link them**.

## 2. The Four-Quadrant Partition of Phenomena: Control and Visibility

WRSPM divides the universe into two domains: the **Environment ($E$)** and the **System ($S_{\text{sys}}$**, comprising the software and its machine platform). All interaction occurs across their shared interface.

Every phenomenon (event, state, or variable) is classified along two orthogonal axes:

1. **Control**: is the phenomenon controlled by the environment ($e$) or by the system ($s$)?
2. **Visibility**: is the phenomenon visible to the other party? Phenomena visible only to their controller are *hidden* (subscript $h$); phenomena shared across the interface are *visible* (subscript $v$).

This yields four mutually disjoint sets of phenomena:

| Category | Symbol | Controller | Visibility | Semantic Meaning | Patient Monitoring Example |
|---|---|---|---|---|---|
| **Environment-hidden** | $e_h$ | Environment | Environment only (invisible to system) | Purely external world phenomena unreachable directly by sensors | The patient's true heartbeat / cardiac arrest; the nurse's awareness and physical response |
| **Environment-visible** | $e_v$ | Environment | Shared by environment and system | Interface phenomena driven by the environment and observable by sensors/inputs | Acoustic chest signals captured by the patient's microphone/sensor |
| **System-visible** | $s_v$ | System | Shared by environment and system | Output interface phenomena driven by the system and perceivable by the environment | Buzzer alarm sounded at the nursing station; alert displayed on the monitor |
| **System-hidden** | $s_h$ | System | System only (invisible to environment) | Private internal state and mechanics of the program and platform | Internal program variables, signal-filtering buffers, memory registers, thread states |

Combining the quadrants defines the key boundaries:

- **All environment-controlled phenomena**: $e = e_h \cup e_v$;
- **All system-controlled phenomena**: $s = s_v \cup s_h$;
- **Shared interface phenomena**: $e_v \cup s_v$.

The paper's running **Patient Monitoring System** example makes the split unmistakable: the hospital cares that a nurse is warned promptly if a patient's heart stops (concepts in $e_h$), yet the computer can neither observe the patient's heart directly nor inject knowledge into the nurse's brain. The computer interacts solely through the chest acoustic sensor input ($e_v$) and the nursing-station buzzer output ($s_v$), while its sampling loops, buffers, and noise filters lie entirely inside $s_h$.

## 3. The Five Artifacts ($W, R, S, P, M$) and Their Vocabulary Boundaries

Grounded in these four quadrants (plus a designation table anchoring primitive terms to reality), WRSPM organizes development descriptions into five artifacts:

1. **$W$ (World / Domain Knowledge)**
   - **Mood**: indicative (describing how the environment behaves).
   - **Vocabulary**: environment phenomena ($e_h, e_v$) and environment laws touching the shared interface ($e_v, s_v$), never depending on private program state $s_h$.
   - **Patient monitoring example**: a beating heart produces characteristic chest sounds, which cease upon cardiac arrest; a working microphone converts chest sounds to input signals; a sounding buzzer is audible to the duty nurse.
2. **$R$ (Requirements)**
   - **Mood**: optative (what stakeholders desire of the problem world).
   - **Vocabulary**: environment-hidden and environment-visible phenomena ($e_h, e_v$, and where appropriate $s_v$)—the external outcomes stakeholders actually care about, **never referencing $s_h$**.
   - **Patient monitoring example**: if a patient's heart stops beating, the nurse shall be alerted within the required time bound.
3. **$S$ (Specification)**
   - **Mood**: optative (the exact behavioral contract at the system's external interface).
   - **Strict vocabulary boundary**: **exclusively shared interface phenomena $e_v \cup s_v$**. It may neither reference $e_h$ (which the program cannot observe directly) nor reference $s_h$ (which would freeze implementation internals into the contract).
   - **Patient monitoring example**: whenever sensor input $e_v$ shows no heartbeat pulse for longer than the threshold interval, the system shall activate the nursing-station buzzer $s_v$.
4. **$P$ (Program)**
   - **Role**: software code executing on the computing platform.
   - **Vocabulary**: system-accessible phenomena $e_v, s_v, s_h$ (reading $e_v$, maintaining internal state $s_h$, driving $s_v$).
5. **$M$ (Machine / Programming Platform)**
   - **Role**: hardware, OS, compiler, and sensor/actuator drivers that interpret and execute $P$, giving operational meaning to $P$ in terms of $e_v, s_v, s_h$.

As the authors highlight, **$S$ is the pivot linking the two worlds**. Looking upward toward the problem world ($W$ and $R$), $S$ must be proved strong enough to satisfy user requirements under domain assumptions. Looking downward toward the implementation world ($P$ and $M$), $P$ running on $M$ must be proved to meet $S$. This two-sided isolation cleanly decouples requirements validation from software construction.

## 4. Core Logical Properties and Proof Obligations

WRSPM states the exact proof obligations relating the five artifacts (with $e$ ranging over environment trajectories and $s$ over system trajectories):

### 1. Domain Consistency
$$\exists e\, s.\; W$$
Domain knowledge and assumptions must be logically consistent; if $W$ were unsatisfiable, any requirement would follow vacuously, invalidating all downstream reasoning.

### 2. Adequacy (End-to-End Satisfaction)
For the deployed system ($P$ executing on $M$):
$$\forall e\, s.\; (W \land M \land P) \Rightarrow R$$
Introducing the specification $S$ decomposes this end-to-end obligation into two independent verification stages:

- **Specification adequacy (requirements side)**:
  $$\forall e\, s.\; (W \land S) \Rightarrow R$$
  Assuming domain knowledge $W$ holds, any system conforming to interface specification $S$ necessarily satisfies requirements $R$.
- **Program correctness / implementation satisfaction (development side)**:
  $$\forall e\, s.\; (M \land P) \Rightarrow S$$
  (or under the interface semantics constrained by $W$) the program $P$ running on platform $M$ fulfills the shared-interface contract $S$.

### 3. Relative Consistency and Avoiding Vacuous Satisfaction
Checking $(W \land S) \Rightarrow R$ alone harbors a notorious trap: if $S$ contradicts $W$ (making $W \land S$ identically false), the implication holds vacuously. Worse, $S$ might secretly constrain environment-controlled phenomena $e$ (for instance, "require that the patient's heart never stop"), satisfying the implication absurdly and unimplementably.

WRSPM therefore imposes **Relative Consistency**:
$$\forall e.\; (\exists s.\; W) \Rightarrow (\exists s.\; W \land M \land P)$$
and correspondingly at the specification level:
$$\forall e.\; (\exists s.\; W) \Rightarrow (\exists s.\; W \land S)$$

The meaning is profound: **for every environment behavior $e$ permitted by domain laws $W$, the system ($S$, or $M \land P$) must admit at least one compatible system response $s$**. A specification cannot cheat by outlawing legitimate environment inputs or introducing a contradiction with $W$.

### 4. Implementability
Even when $S$ uses only $e_v \cup s_v$, a real program $P$ executes on a physical machine $M$. Hence $S$ must also be **implementable**: it must not require the machine to anticipate future $e_v$ (anti-causality), sense $e_h$, or react faster than platform $M$ permits. Separating $W, R, S, P, M$ exposes such vocabulary and causality violations before coding begins.

## 5. Methodological Implications for Specification Design and Legacy Reverse Modeling

WRSPM's sharpest engineering payoff is a **syntactic anti-leakage gate**, particularly effective during reverse specification of legacy codebases:

1. **Four-Quadrant Vocabulary Screening**: before admitting a candidate rule extracted from code or docs into a module specification, classify every term it uses into $\{e_h, e_v, s_v, s_h\}$.
   - Any rule mentioning $s_h$ terms (e.g., "the local LRU cache stays in sync with the primary database", "internal retry queue length never exceeds 100", "read-write locks are acquired in fixed order") belongs to program $P$ and **must not enter specification $S$**. If it underlies a genuine external promise (such as read freshness bounds or explicit overload rejection), first rewrite it purely in $e_v \cup s_v$ vocabulary; if it cannot be so rewritten, it is purely an implementation invariant.
   - Any rule mentioning $e_h$ terms (such as true user intent or unmeasured physical world state) belongs in $W$ or $R$ as an upstream requirement or domain assumption, not as a directly decidable module interface contract.
2. **Audit Hidden Environment Assumptions via Relative Consistency**: legacy code frequently works only under undocumented calling sequences. Reverse specification must verify that for every legal environment input $e$ permitted by $W$, the contract $S$ defines a well-formed response $s$ rather than silently excluding valid inputs through unstated preconditions.
3. **Freeze the Interface at $S$ to Liberate Implementation Evolution**: keeping $S$ strictly within $e_v \cup s_v$ allows replacing data structures, concurrency models, or even platform $M$ by re-proving only $(M \land P) \Rightarrow S$, without disturbing the problem-domain argument $(W \land S) \Rightarrow R$.
