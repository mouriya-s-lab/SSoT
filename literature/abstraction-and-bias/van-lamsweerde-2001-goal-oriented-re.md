# Goal-Oriented Requirements Engineering: A Guided Tour (GORE: WHY-Chain Tracing and AND/OR Refinement)

> Author: Axel van Lamsweerde
> Source: *Proceedings of the 5th IEEE International Symposium on Requirements Engineering (RE'01)*, Toronto, August 2001, pp. 249–262, DOI: `10.1109/ISRE.2001.948567` (author's public PDF: `https://webperso.info.ucl.ac.be/~avl/files/RE01.pdf`)
> Type: Technical reading notes (original copyright belongs to the author/publisher)

Traditional software modeling and object-oriented analysis lift programming constructs upward into requirements (class diagrams, state machines, use cases), yet routinely omit the most upstream layer of requirements engineering: **WHY does the system need these features and constraints at all?** Axel van Lamsweerde's invited RE'01 survey maps the full landscape of **Goal-Oriented Requirements Engineering (GORE)**—covering goal nature and taxonomy, goal modeling across KAOS, NFR, and $i^*$, semi-formal and real-time linear temporal logic specification, formal refinement patterns, obstacle analysis, and conflict/divergence management—illustrated end-to-end on the safety-critical San Francisco Bay Area Rapid Transit (BART) automatic train-control system. These notes answer four concrete questions: why requirements alone are insufficient and goals are needed to define completeness and pertinence; how bidirectional **WHY/HOW inquiry** and **AND/OR refinement trees** distinguish essential constraints from alternative design choices; how agent responsibility assignment splits terminal goals into software **requirements** and environment **assumptions**; and how formal **obstacle analysis** and **divergence management** de-idealize overly optimistic initial specifications.

## 1. What Goals Are and Why Requirements Engineering Needs Them

Adopting Jackson and Zave's mood distinction, van Lamsweerde defines a **goal** as an **optative statement of intent** that the system under consideration should achieve. Goals span abstraction levels from high-level strategic objectives (e.g., "transport more passengers", "provide ubiquitous cash service") down to fine-grained technical constraints (e.g., "acceleration commands delivered in time", "retain card after 3 wrong PINs"), encompassing both functional concerns and non-functional qualities (safety, security, accuracy, performance).

Crucially, the system is a **composite system** comprising both software and environment, made up of active **agents** (humans, hardware devices, software components) with behavioral choice. High-level goals typically require multiple agents to cooperate; once refinement reaches a leaf goal assigned to a **single agent**, a decisive split occurs:

- A leaf goal assigned to a single agent **inside the software-to-be** $\longrightarrow$ a **Requirement** (enforceable by software);
- A leaf goal assigned to a single agent **in the external environment** $\longrightarrow$ an **Assumption / Expectation** (unenforceable by software, relying on physics, organizational policy, or human compliance).

The survey highlights seven indispensable roles of goals, led by exact criteria for specification boundaries:

1. **Criterion for requirements completeness**: a set of requirements $R$, environment assumptions $As$, and domain properties $D$ is complete with respect to a goal set $G$ iff together they logically entail every goal without inconsistency:
   $$R, As, D \models g \quad (\forall g \in G), \qquad R, As, D \not\models \text{false}$$
2. **Criterion for pruning irrelevant requirements (pertinence)**: a requirement is pertinent iff it participates in the satisfaction proof of at least one goal; otherwise it is superfluous and should be removed.
3. **Rationale and vertical traceability**: goal refinement trees connect strategic/safety intent to low-level technical rules, answering why every rule exists.
4. **Exploring the design-alternative space**: alternative goal refinements sit at the exact abstraction level where stakeholders can compare system proposals and automation boundaries.
5. **Decoupling stable intent from volatile mechanisms**: high-level goals are highly stable while lower-level requirements represent particular realizations; system evolution often shifts between alternative refinement branches beneath the same top-level goal tree.
6. **Rooting conflict detection/resolution** and **systematically driving requirements elaboration** (complemented by scenarios).

van Lamsweerde also dispels a common misconception: GORE is **not** a rigid top-down waterfall. Citing Swartout & Balzer (1982), he stresses that goal discovery and requirement refinement naturally intertwine, combining **top-down HOW questions (refinement)** with **bottom-up WHY questions (abstraction)**.

## 2. Goal Taxonomies and Modeling Links

### 1. Classification Axes
- **Functional vs. non-functional**: functional goals split into satisfaction goals (fulfilling agent requests) and information goals (keeping agents informed); non-functional goals cover accuracy (faithful correspondence between software objects and physical environment objects), performance (time/space), safety, and security (confidentiality, integrity, availability).
- **Hard goals vs. softgoals**: hard goals have crisp, verifiable satisfaction criteria (formally provable in KAOS); softgoals (from Mylopoulos/Chung's NFR framework) cannot be satisfied in a strict binary sense and are instead *satisficed* using qualitative positive/negative contribution links (`+`, `++`, `-`, `--`) to weigh alternatives.
- **Temporal behavioral patterns (the four KAOS core patterns + optimization)**:
  - **Achieve**: $P \Rightarrow \Diamond Q$ (when trigger $P$ holds, target state $Q$ eventually holds—generates behavior);
  - **Cease**: $P \Rightarrow \Diamond \neg Q$ (a state is eventually terminated);
  - **Maintain**: $P \Rightarrow \Box Q$ (written $P \Rightarrow Q$; keeps $Q$ invariant across future states—restricts behavior);
  - **Avoid**: $P \Rightarrow \Box \neg Q$ (forbids entering hazardous state $Q$);
  - **Optimize**: prefers behaviors that better satisfy a softgoal.

### 2. AND/OR Refinement Graphs and Cross-Model Links
Borrowing from AI problem-reduction graphs, goals are structured into **AND/OR refinement graphs**:
- **AND-refinement**: decomposes a parent goal into subgoals such that **all subgoals together** entail the parent;
- **OR-refinement**: links a parent goal to multiple alternative refinements such that **any one alternative** suffices to achieve the parent (explicitly capturing architecture and automation-boundary choices);
- **Conflict links**: mark goals that may obstruct one another.

In KAOS, the goal model drives three complementary submodels: the **object model** (entities, attributes, relationships—admitting only concepts referenced by goals), the **agent responsibility model** (where OR-assignments shift software/environment boundaries and mechanically determine each agent's monitored and controlled variables), and **operationalization links** mapping leaf requirements into operation domain pre-/post-conditions (`DomPre`/`DomPost`) strengthened by required pre-, post-, and trigger conditions (`ReqPre`/`ReqPost`/`ReqTrig`).

## 3. Formal Refinement Patterns, Obstacle Analysis, and Divergence Management

Using KAOS's "2-button" approach (semi-formal templates for routine areas, real-time linear temporal logic for safety-critical parts), Sections 5–6 present three powerful formal reasoning techniques:

### 1. Reusable Formal Refinement Patterns
Rather than proving temporal-logic refinements from scratch each time, engineers instantiate pre-proved refinement patterns that automatically catch missing subgoals:
- **Decomposition-by-milestone**: splits $P \Rightarrow \Diamond Q$ into $P \Rightarrow \Diamond R$ and $R \Rightarrow \Diamond Q$;
- **Decomposition-by-case**: splits $P \Rightarrow \Diamond Q$ into $P \land R \Rightarrow \Diamond Q$, $P \Rightarrow \Diamond R$, plus the easily overlooked persistence condition $P \Rightarrow P \,\mathcal{W}\, Q$ ($P$ holds unless $Q$ is achieved). In the paper's train-block progression example, applying this pattern automatically uncovered the missing subgoal `Maintain[TrainWaiting]`.

### 2. Obstacle-Driven De-Idealization
Initial goals and requirements are typically over-idealized, ignoring agent faults and abnormal behavior. A condition $O$ is an **obstacle** to goal $G$ in domain $Dom$ iff:
$$\{O, Dom\} \models \neg G \quad \text{(obstruction)}, \qquad Dom \not\models \neg O \quad \text{(domain consistency / feasibility)}$$

Negating goals and applying abductive reasoning against domain properties generates complete goal-anchored fault trees. In the BART case study, analyzing "acceleration commands sent/delivered safely and on time" systematically derives obstacles such as dropped commands, delayed commands, misaddressed commands, corrupted data, and stale train status (`OutOfDateTrainInfo`). Six systematic resolution strategies follow: **goal substitution, agent substitution, goal weakening, goal restoration, obstacle mitigation, and obstacle prevention** (e.g., delegating safe-acceleration checks to a vital station computer is agent substitution; commanding emergency braking on stale timestamps is obstacle mitigation).

### 3. Conflict and Divergence Management
Conflicts in requirements engineering are pervasive, and most are not blunt direct contradictions but **divergences**—situations where a feasible boundary condition $B$ exists under which individually harmless goals $G_1, \dots, G_n$ become mutually inconsistent:
$$\{B, \bigwedge_i G_i, Dom\} \models \text{false}, \qquad \{B, \bigwedge_{j \neq i} G_j, Dom\} \not\models \text{false}$$

In the BART system, safe spacing required `Maintain[CmdedSpeedCloseToPhysicalSpeed]` (commanded speed during acceleration stays within physical speed plus a distance-dependent safety margin $f(\text{dist})$), while passenger ride smoothness required `Maintain[CmdedSpeedAbove7mphOfPhysicalSpeed]` (commanded speed exceeds physical speed by at least 7 mph during acceleration). Formal divergence detection pinpointed the exact collision boundary $\Diamond(\exists tr.\; tr.\text{AccCM} \ge 0 \land f(\text{dist}) \le 7)$—close to an obstacle, safety and smoothness collide directly! Resolution is immediate: safety stands firm, and the smoothness goal is weakened with the exception "unless $f(\text{dist}) \le 7$".

## 4. Methodological Implications for Specification Design and Legacy Reverse Modeling

Prior papers in this cluster (Zave–Jackson, WRSPM, Bartussek–Parnas, Goguen–Malcolm, Hayes–Jones, Meyer) focus on keeping *invisible internal implementation* out of specifications. Yet one of the hardest traps in legacy code is **a rule that lies squarely on the shared interface $e_v \cup s_v$ and is 100% externally observable, yet is still not an essential business contract**.

van Lamsweerde's (2001) WHY-chain tracing and AND/OR refinement trees close this "observable $\neq$ essential" gap:

1. **Three-Way WHY-Chain Triage (Goal-Traceability Test)**: for any externally observable rule extracted from legacy code, repeatedly ask "WHY must this hold?" and classify it by where the WHY-chain terminates:
   - **Terminates in another internal implementation choice** (e.g., "because the underlying WAL block size is 4 KB" or "because the service uses a single-threaded event loop") $\longrightarrow$ **design-induced constraint**, not a native business requirement;
   - **Terminates in one OR-refinement branch of an upper goal** (where alternative realizations satisfy the same parent goal—e.g., "client supplies a 24-hour idempotency key" is one OR-branch for "prevent duplicate charges", not the sole mechanism) $\longrightarrow$ **current design choice / implementer freedom**, not an immutable essential invariant;
   - **Sits on a mandatory AND-refinement node of a core domain goal** $\longrightarrow$ genuine **essential invariant**.
2. **Prune Legacy Specifications via Pertinence**: any isolated rule whose WHY-chain connects to no real stakeholder goal and explains no obstacle mitigation or safety preservation is prime suspect as legacy noise.
3. **Separate Software Commitments from Environment Assumptions via Responsibility Assignment**: when reverse-analyzing end-to-end goals of a legacy system, explicitly split leaf constraints owned by the software (**Requirements**) from those relying on external callers, operational runbooks, or upstream services (**Assumptions**).
