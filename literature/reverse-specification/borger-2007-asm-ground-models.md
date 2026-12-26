# Construction and Analysis of Ground Models and Their Refinements as a Foundation for Validating Computer Based Systems: The ASM Method

> Author: Egon Börger
> Source: *Formal Aspects of Computing*, Vol. 19, No. 2, pp. 225–241, 2007, DOI: 10.1007/s00165-006-0019-y (based on the author's accepted manuscript `VstteFacJ06.pdf` from the University of Pisa; incorporating the foundational companions *The ASM Ground Model Method as a Foundation of Requirements Engineering*, LNCS 2772, pp. 145–160, 2003, DOI: 10.1007/978-3-540-39910-0_6, and *The ASM Refinement Method*, *Formal Aspects of Computing*, Vol. 15, pp. 237–257, 2003)
> Type: Reading Note (original copyright held by the author/publisher)

This reading note synthesizes Egon Börger's methodology paper in *Formal Aspects of Computing*, together with his two 2003 foundational papers on Abstract State Machine (ASM) ground models and ASM refinement. Directly answering Tony Hoare and Jayadev Misra's "Verifying Compiler / Verified Software Grand Challenge," Börger argues that confining verification to assertion-annotated program code cannot answer the fundamental question of whether the code actually satisfies real-world requirements. The paper addresses five core questions: why source code itself cannot serve as a system's semantic definition; what constitutes a **Ground Model** and which semantic and methodological properties it must satisfy; how ASMs resolve the communication, verification, and validation problems simultaneously through state-location classification and transition rules; how generalized `(m, n)` refinement links high-level requirements models losslessly to executable code while tracking requirements change; and how, when confronting existing industrial standards or legacy systems, a reverse-abstracted ground model functions as a falsifiable system blueprint.

## 1. Background and Thesis: Why Code Alone Cannot Anchor Reality

Hoare's original "Verifying Compiler" challenge and the broader "Verified Software Grand Challenge" treat typed, assertion-annotated source code as the primary object of verification. In the introduction and Section 2, Börger delivers a sharp critique: reading tens of thousands of lines of compilable code tells you at most **what the code does**, and almost never communicates clearly **what the code should do**.

He anchors this thesis in classic arguments from philosophy of science and software engineering:

- **Correspondence between theory and reality**: Drawing on Carnap's analysis of scientific theories, compilable programs lack the semantic bridge mapping non-logical theoretical terms in code to empirical reality. Echoing Peter Naur's (1985) *"Programming as Theory Building,"* program correctness expresses a relation between the program and "the real-world affair it is meant to assist," not merely syntactic compliance of program text with embedded assertions.
- **The post-hoc verification trap**: Citing Thomas Ball's warning, starting verification with an already-written program puts the verifier on the defensive from the outset, when leverage over design is nearly zero; reliability cannot be "injected after the fact" by verification tools.
- **Conceptual construct**: Corresponding to Fred Brooks's "essence" of software and the hardware industry's "Golden Model," a complex system requires—before code—a precise blueprint written in application-domain terminology: the **Ground Model**, accompanied by a chain of **Refinements** that progressively elaborate it into compilable code.

Börger deliberately avoids the narrow term "specification," which academic usage often restricts to purely declarative property lists. A ground model characterizes data structures and their dynamic evolution under operations, making it natural to speak of internal state, events, and state transitions.

## 2. The Ground Model Property Matrix: CoCoCo, CVV, and Methodological Criteria

Requirements elicitation is fundamentally a process of knowledge acquisition and partial formalization that turns loose natural-language problems into a contract binding all stakeholders. Börger organizes the evaluation of a ground model into three mutually reinforcing frameworks.

### 2.1 Three Basic Semantic Properties (CoCoCo)

1. **Consistency**: Encompasses both internal consistency of the model and cross-view consistency across different system perspectives, ensuring that conflicting objectives in the raw requirements are resolved explicitly during modeling.
2. **Correctness**: Not mechanical translation of natural language into mathematical formulas, but—by Naur's criterion—the ability to explain for every part of the model text and its overall structural features "which real-world affair or activity it corresponds to."
3. **Completeness**: All semantically relevant features, contractual obligations, and implicit domain knowledge must be explicitly present, with no hidden clauses. Completeness requires constructing a **"closed" model**—yet minimality allows explicitly delimited **"holes"** whose assumptions are documented at the abstract layer (guaranteed by external hardware if a hole represents a device, or discharged in downstream refinements if it represents an internal software component). Closing the model prevents programmers from being forced to make domain decisions ad hoc during coding.

### 2.2 Three Methodological Challenges (CVV)

Because a ground model sits at the very top of the modeling chain, no higher formal model exists from which it can be mathematically derived; its CoCoCo properties must be established directly against reality. A modeling framework must therefore solve three problems at once:

- **Communication**: The ground model serves as a shared medium among domain experts, customers, architects, programmers, and testers. Most domain experts neither write code nor read specialized logical calculi, so the notation must let authors **calibrate the degree of precision** to the problem at hand—focusing attention on domain content rather than syntactic encoding, and blending formulas, tables, diagrams, and prose as in applied mathematics.
- **Verification**: This is an epistemological problem. As Aristotle observed in the *Posterior Analytics*, theoretical foundations cannot regress infinitely: the first model in the chain (originally termed the "primary model") cannot be proved faithful to informal reality by a mathematical theorem. Confidence must instead be established through **domain-expert inspection**—augmented by Socratic "ignorant questions" that probe each mapping to real-world semantics—combined with domain or formal reasoning for internal and cross-view consistency.
- **Validation**: Börger invokes Karl Popper's criterion of **falsifiability**. Because computer systems are embedded in the real world, a ground model must support repeatable experiments and scenario (use-case) simulation so that domain experts can systematically attempt to "falsify" the model against domain intuition. Simultaneously, these executable runs yield system acceptance test plans and test oracles prior to coding, letting the ground model serve as both requirements specification and test model.

### 2.3 Three Methodological Attributes and Reverse Engineering of Legacy Systems

To avoid over-constraining implementations or hurting readability, a ground model must also satisfy three methodological criteria:

- **Precise at the appropriate level of detailing**: Precision is calibrated pragmatically to current modeling and validation goals—sharp enough to support consistency checking and validation, without adding unnecessary definitions that rule out legitimate implementations.
- **Minimal / Abstract**: Strips away downstream implementation decisions and irrelevant domain details; independent of specific programming languages, data structures, or scheduling strategies so the solution space is not artificially narrowed.
- **Simple / Concise**: Avoids gratuitous encoding wrappers and mirrors the structure of the problem domain directly, staying compact enough to serve as a signed contract among stakeholders.

Notably, at the end of Section 2.2, Börger explicitly addresses **legacy system reengineering**: when code already exists, that code serves de facto as the starting point, and the engineering task is often to **reverse-abstract a high-level ground model** from the code (verifying at least on critical parts that the existing code is a correct refinement of the abstract model), and then refine anew from the clean ground model to new code. In Section 5's research milestones, he includes a dedicated "Reengineering Methods Milestone," citing a medium-scale industrial Siemens railway control reengineering project (Börger, Päppinghaus & Schmid 2000) to demonstrate the feasibility of extracting ground models from legacy code.

## 3. ASM Notation: State-Vocabulary Partitioning and Abstract Pseudocode Semantics

Börger rejects confining ground models either to purely declarative axiomatic specifications (which ban computational concepts) or to concrete programming languages. He adopts **Abstract State Machines (ASMs)**—essentially generalizing finite state machines (FSMs) over arbitrary Tarski mathematical structures into "pseudocode over abstract data structures."

### 3.1 Rules and Interface Boundary Classification

ASM dynamics are expressed as rules of the form `if Event then Actions`, where each step fires simultaneously all updates `f(t1, ..., tn) := t` whose guards hold. To separate the system cleanly from its environment, the ASM framework (combining Börger's 2003 refinement and ground-model papers) partitions dynamic functions / state locations strictly into four classes:

| Location Class | Read/Write Permissions | Modeling Responsibility |
|---|---|---|
| `controlled` | Read and written exclusively by the machine | Internal controlled state and control modes (e.g., modes of control-state ASMs) |
| `monitored` / `in` | Updated exclusively by the environment (or other agents); read-only to the machine | Sensor inputs, user actions, clocks, and other external inputs, paired with explicit environment assumptions |
| `shared` / `interaction` | Read and written by both machine and environment | Explicit interaction points, typically paired with a consistency protocol to prevent update conflicts |
| `out` | Written by the machine; read-only to the environment | Output signals directed to actuators or external observers |

ASMs further distinguish `static` vs. `dynamic` and `basic` vs. `derived` functions. Isolating `monitored` and `shared` locations decouples **computation logic from communication mechanisms**, avoiding premature commitment to specific channels or message protocols at the ground-model stage. Combining declarative guards with operational location updates supports both static inspection by domain experts and direct simulation via execution engines such as CoreASM, AsmL, ASM Workbench, AsmGofer, XASM, and Asm2C++.

### 3.2 Generalized `(m, n)` Refinement

Moving from a ground model to compilable code often triggers an explosion of derived requirements. Börger's ASM refinement framework (Figure 1) deliberately breaks free from rigid syntax-directed or strict 1-to-1 data refinement, allowing the modeler to choose five ingredients relating an abstract machine $M$ and a refined machine $M^*$:

1. The refined state signature and semantics;
2. The states of interest and their correspondence (typically covering initial and final states);
3. The correspondence between abstract computation segments $\tau_1 \cdots \tau_m$ and refined computation segments $\sigma_1 \cdots \sigma_n$—the **`(m, n)`-refinement diagram**;
4. The locations of interest and their correspondence;
5. The equivalence relation $\equiv$ over data at locations of interest.

Refinement holds if and only if every (finite or infinite) run of the refined machine $M^*$ can be simulated by a run of the abstract machine $M$ over corresponding states of interest with respect to $\equiv$. This mechanism permits simultaneous changes to state signature and control flow and enables layered encapsulation of **orthogonal concerns** (such as security, concurrency, and exception handling). When requirements change incrementally, maintainers locate the relevant abstraction layer and propagate updates downward through the refinement chain without rewriting the entire codebase.

## 4. Purification of Industrial Standards and Existing Systems

Section 4 surveys large-scale validations of ASM ground models and refinement against real-world industrial standards and complex systems:

- **Post-hoc modeling of language and virtual-machine standards**: The ISO Prolog standard (which first established the ASM ground-model paradigm), IEEE VHDL'93 hardware description standard, ITU-T SDL-2000 telecommunications standard, BPEL4WS business process standard, and most notably **Java / JVM (the Jbook)** and **ECMA C# / .NET CLR**. In the Java/JVM and C#/.NET projects, the authors constructed ASM ground models and refinement chains in orthogonal layers for the language interpreter, virtual machine, bytecode verifier, and compiler, proving correctness of the Java-to-JVM compiler and building a prototype certifying compiler with type annotations.
- **Multi-technique verification and validation**: Rather than locking into a single logical tool, verification combines human proof sketches, traditional mathematical proofs, model checkers, and theorem provers such as KIV and PVS as needed; validation uses ASM execution engines for scenario simulation, test-case generation, and runtime oracle comparators.
- **Method integration**: At the close of the paper, Börger explicitly disavows ASM exclusivity, recommending integration with domain-specific front-end requirements techniques—specifically naming **SCR** (Heitmeyer) and **RSML** process-control requirements state machines (Leveson) for exposing missing, erroneous, or ambiguous requirements—and suggesting pairing ASM with Event-B / Rodin on the back end to leverage proof-obligation tooling.

## 5. Methodological Takeaways for Post-Hoc Reverse Specification

Although the paper's main narrative addresses forward engineering from ground models to verified code, it provides piercing top-level coordinates for **post-hoc reverse formalization of existing and legacy systems**:

1. **Redefine the artifact of reverse specification**: A formal model of an existing system must never be a line-by-line mathematical transcription of legacy source code; it must be a **Ground Model reverse-purified** from existing code, documentation, and operational reality—written in problem-domain vocabulary rather than internal code-module jargon, honoring minimality and appropriate granularity while leaving implementation details to refinement layers or code.
2. **Seal boundaries with explicit holes and location classification**: The first step in reverse-analyzing an existing system is partitioning its state vocabulary into `monitored / controlled / shared / out` and listing all environment assumptions. Unexpanded external dependencies or internal black boxes should neither be fabricated nor glossed over; they must be recorded at the ground-model boundary as **explicit "holes" with documented assumptions**.
3. **Accept that the initial mapping is unprovable and close the gap with a dual-track loop**: Crossing from legacy reality and informal artifacts to a ground model is an epistemological step with no automatic mathematical proof. The only reliable safeguard is a dual-track loop of **Socratic domain-expert inspection (to expose omissions and ambiguities) plus executable scenario falsification within the model (Popperian validation)**—running the model against business expectations and abnormal scenarios before freezing it as a shared contract for evolution, refactoring, and test oracles.
