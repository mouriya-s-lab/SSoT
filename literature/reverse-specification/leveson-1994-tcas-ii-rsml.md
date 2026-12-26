# Requirements Specification for Process-Control Systems: Reverse-Modeling TCAS II Avionics in RSML and the Warning of Missing Intent

> Authors: Nancy G. Leveson, Mats P. E. Heimdahl, Holly Hildreth & Jon Damon Reese
> Source: *IEEE Transactions on Software Engineering*, Vol. 20, No. 9, pp. 684–707, September 1994, DOI: 10.1109/32.317428
> Type: Reading Note (original copyright held by the authors/publisher)

This reading note synthesizes the classic *IEEE Transactions on Software Engineering* industrial case study and methodology paper by Nancy G. Leveson's group (grounded in the paper's published abstract, open RSML / TCAS II technical literature, and verified peer citations). Taking the FAA-mandated commercial airborne collision-avoidance system **TCAS II (Traffic Alert and Collision Avoidance System II)** as a real industrial subject, the paper chronicles the manual reverse-construction of a black-box formal requirements specification language—**RSML (Requirements State Machine Language)**—from existing imperative pseudocode and avionics standards. It addresses four pivotal questions: why existing standards mixing English prose with imperative pseudocode (MOPS) fail as reliable requirements baselines for safety-critical systems; how hierarchical and parallel state machines compress an astronomical state space into graphical models readable by domain experts; why AND/OR decision tables and disciplined communication channels had to be layered onto Statecharts to support human inspection and safety analysis; and why reverse-extracting requirements from existing code or pseudocode inevitably runs into a "missing intent" impasse that reading code alone cannot resolve.

## 1. Legacy Context: Fielded Commercial TCAS II and Pseudocode MOPS

TCAS II is a highly complex real-time airborne process-control system that continuously tracks the altitude, range, and closure rate of nearby intruder aircraft, issuing Traffic Advisories (TAs) and Resolution Advisories (RAs—e.g., climb or descend commands) to the pilot whenever collision risk arises, and coordinating a composite resolution advisory (`Composite_RA`) when multiple intruders threaten simultaneously.

When Leveson's team entered the project, TCAS II was not a greenfield concept; it had been evolving since 1983 and was already deployed on commercial airliners as a safety-critical avionics system. Its official industry specification was RTCA's **MOPS (Minimum Operational Performance Standards, e.g., DO-185)**. Yet that official MOPS mixed sprawling English prose with **imperative pseudocode**—riddled with deeply nested `IF-THEN-ELSE` branches, global state variables, and subroutine call sequences. Over years of operation, this procedural specification appeared detailed on the surface yet made it extraordinarily difficult for FAA certification engineers, airline pilots, and avionics vendors to see "which advisory the system commits to issuing under a given physical flight situation," allowing ambiguities, omissions, and internal contradictions to persist across multiple revisions.

Against this legacy backdrop, the team was tasked with reverse-reconstructing a black-box system requirements specification for TCAS II that was both mathematically rigorous and directly reviewable by non-formalist aviation experts (pilots, FAA engineers, and avionics manufacturers).

## 2. Paradigm Shift: Breaking Free from Imperative Pseudocode to the Black-Box Control Function $F_c$

Confronted with existing imperative pseudocode, the most common mistake in reverse modeling is translating variables, loops, and subroutine call trees line by line. Leveson et al. instead define process-control software requirements strictly as a black-box control function $F_c$:

- **Crisp black-box control boundary**: Process-control software establishes a black-box mapping $F_c$ from physical sensor inputs and communication messages to actuator/display advisory outputs, cleanly separated from physical environment assumptions, hardware interfaces, and internal software design.
- **Stripping implementation noise**: Execution ordering, temporary scratch variables, subroutine decompositions, and control-flow flags introduced in the MOPS pseudocode solely to satisfy imperative execution are stripped away as implementation noise. The model retains only the black-box logical state needed to express own-aircraft status (`Own_Aircraft`), intruder status (`Other_Aircraft`), sensitivity level (`Sensitivity_Level`, governing protected airspace size based on altitude or ground/pilot inputs), and advisory transitions.

## 3. RSML Language Design: Compressing State Space and Optimizing Notation for Review

To reconcile the often competing goals of mathematical analyzability and readability by pilots and avionics specialists, the team designed **RSML (Requirements State Machine Language)** atop David Harel's Statecharts, introducing several targeted refinements for safety review.

### 3.1 Hierarchical Superstates and Orthogonal Parallel Decomposition: From $10^{40}$ Down to ~100 States

TCAS II's state combinations are vast. The authors observe that flattening the underlying Requirements State Machine (RSM) would yield at least **$10^{40}$** states—utterly unreadable and undrawable by humans. Using RSML's **hierarchical superstates** and **orthogonal parallel states** (separating own-aircraft state, multiple tracked intruder states, sensitivity level, and advisory decision logic orthogonally), the team compressed the entire core logic into roughly **100 graphical states** spanning only about **5 pages of diagrams**, allowing domain experts to grasp the global architecture quickly.

### 3.2 AND/OR Decision Tables and Macros: Eliminating Nested Boolean Readability Nightmares

In real avionics, firing a single transition frequently depends on a dozen physical comparisons and mode predicates. Written as a parenthesized boolean expression (`A ∧ (B ∨ (C ∧ ¬D))`), precedence errors easily slip past both authors and reviewers.

RSML replaces complex transition guards with **AND/OR decision tables (disjunctive-normal-form truth tables)**: each row is an atomic predicate, each column is a conjunction (cells hold `T`, `F`, or don't-care `.`), and columns combine disjunctively (satisfying any column fires the transition), paired with **Macros** encapsulating frequently reused physical concepts under intuitive names. In practice, pilots and FAA engineers could read AND/OR tables with virtually no mathematical training and immediately spot omitted conditions in a column or conflicting pairs of columns.

### 3.3 Tightening Statecharts Semantics: Directed Channels and Disciplined Steps Instead of Global Broadcast

Classical Statecharts permit unrestricted global event broadcasting, creating hidden cascading triggers and race conditions that make it hard for reviewers to trace the blast radius of an input. RSML tightens these semantics substantially:

- Components exchange directed messages over explicit **unidirectional communication channels**;
- Input/output variables and synchronous evaluation steps (microsteps / steps) follow strict semantic rules, reducing nondeterminism and hidden side effects to enable deterministic inspection and automated consistency analysis.

## 4. Verification Loop and Real Defects Uncovered

The RSML specification was not a static archival blueprint, but the anchor for a safety-critical "automated analysis + simulation + expert committee review" loop:

1. **Static and dynamic automated analysis**: Leveraging RSML's formal semantics and tabular guards, the team systematically checked state transitions for **completeness**, **consistency**, and **determinism**, pinpointing unhandled cases and mutually conflicting enabled transitions.
2. **Executable encounter simulation**: Executing the RSML model on two-aircraft and multi-aircraft encounter scenarios displayed sensitivity transitions and advisory trajectories, turning abstract logic into intuitive flight evolutions.
3. **Joint FAA / RTCA / pilot review**: Compact graphical hierarchy and readable AND/OR tables enabled FAA and RTCA working groups and operational pilots to review the RSML specification directly. This loop exposed contradictions, omissions, and hazardous edge cases in the long-fielded official TCAS II MOPS that years of flight testing and manual walkthroughs had missed, directly driving official standard revisions.

## 5. Core Warning and Methodological Takeaways for Post-Hoc Reverse Specification

Leveson et al.'s TCAS II reverse-engineering experience yields a sobering insight applicable to every legacy reverse-modeling effort: **reading existing code or pseudocode alone cannot recover the missing Intent Hierarchy**:

1. **Code records "what," never "why"**: From MOPS pseudocode, reverse engineers could painstakingly reconstruct a hardcoded threshold, advisory-inhibition guard, or state priority—yet the pseudocode carries zero audit trail showing whether that rule stems from an **inviolable physical/safety law** or a **historical implementation workaround** for noisy legacy radar or CPU limits. If reverse specifiers fabricate rationalizations and promote historical workarounds into permanent invariants, they plant latent hazards for future evolution. Every legacy rule lacking documented intent must therefore be surfaced through a readable specification to domain experts and regulators for adjudication (this exact impasse directly motivated Leveson's subsequent "Intent Specifications" framework).
2. **Readability is not cosmetic polish—it is the lifeline of domain validation**: If only mathematicians can read the formal notation, domain experts cannot step in to resolve "behavior observed in code, intent unknown." Using hierarchical parallel states to control cognitive load and AND/OR decision tables to flatten complex predicates makes domain experts true first-line reviewers.
3. **Establish the black-box control view before running automated analysis**: Before checking any formal property, break completely free from the legacy procedural control flow and recast the system as a clean input–state–output black box; otherwise automated analyzers merely inspect incidental coding artifacts of the old program rather than genuine system-level requirements defects.
