# Specifying Software Requirements for Complex Systems: New Techniques and Their Application to the A-7E Operational Flight Program

> Author: Kathryn L. Heninger
> Source: *IEEE Transactions on Software Engineering*, Vol. SE-6, No. 1, pp. 2–13, January 1980, DOI: 10.1109/TSE.1980.230208 (companion engineering report: NRL Memorandum Report 3876, *Software Requirements for the A-7E Aircraft*)
> Type: Reading Note (original copyright held by the author/publisher)

This reading note synthesizes the foundational *IEEE Transactions on Software Engineering* paper by Kathryn L. Heninger (later Kathryn Heninger Britton) of the U.S. Naval Research Laboratory (NRL), grounded in the paper's structure, the NRL 3876 / SCR archival record, and verified peer citations. It documents how David L. Parnas's "Software Cost Reduction (SCR)" team retroactively reconstructed a black-box requirements specification for the already-fielded Operational Flight Program (OFP) of the U.S. Navy's A-7E attack aircraft. The paper answers four pivotal questions for reverse-modeling complex legacy real-time systems: when a deployed system has only assembly code and stale manuals, how to demote code to an information source without copying its program structure; how to express intricate real-time control logic unambiguously and reviewably using hardware-interface catalogs, system modes, and tabular notation; how to systematically uncover and specify **Undesired Events** that programmers otherwise handle ad hoc; and how to manage knowledge gaps during reverse specification via explicit `TBD` markers and domain-expert (pilot and maintenance engineer) review.

## 1. Legacy Context: Why a Fielded Flight Program Needed Its Requirements Rewritten

The U.S. Navy A-7E Operational Flight Program (OFP) was a tightly constrained hard real-time embedded system running on a memory-starved 16-bit airborne computer (IBM System/4 Pi Model TC-2) wired directly to dozens of sensors, cockpit displays, weapons-delivery systems, and navigation peripherals. When the SCR project began, the A-7E OFP had already been in fleet service and active maintenance for years, yet existing documentation was either badly outdated or saturated with assembly-level implementation details. Maintenance engineers could no longer tell which behaviors were genuinely mandated by flight missions and which were historical workarounds written to appease hardware quirks or save a few bytes of memory.

NRL's goal was not an academic toy example, but a **complete requirements document for the real A-7E flight software from which an independent team could re-implement the system from scratch and which pilots and maintenance personnel could review line by line** (NRL Memorandum Report 3876). The paper unfolds in four parts:

1. **A-7 Program Characteristics**: Establishes the hard real-time, tight-memory, multi-peripheral reality to prove that rigorous requirements engineering scales beyond trivial systems.
2. **Requirements Document Objectives**: Defines the document as a long-term reference manual and maintenance baseline—precise, concise, unambiguous, easy to check for completeness and consistency, and structured for localized updates under change.
3. **Requirements Document Design Principles**: Establishes strict black-box boundaries and separation of concerns.
4. **Hardware Interface and Software Function Techniques**: Introduces the external variable catalog, mode transition tables, condition tables, event tables, bracketing conventions, and undesired-events taxonomy that later became the core of the SCR method.

## 2. Core Scoping Principles: Demoting Legacy Code to Clues and Holding the Black-Box Boundary

The strongest temptation when reverse-specifying a running legacy system is to organize the specification around the existing code's subroutines, polling cycles, or data structures. Heninger flatly rejects this and enforces three hard scoping rules:

- **Specify externally observable behavior only—never internal program structure**: The specification must treat the software as a **black box** connecting physical environment inputs to outputs. Whenever externally observable quantities and interface behavior suffice to state "under what conditions the system produces which output," the specification excludes the assembly code's module breakdown, subroutine call order, polling schedules, and memory layout. The litmus test is direct: **could a second team of engineers who have never seen the old code independently design and implement the system from this document alone?**
- **Separate hardware representation details from functional logic**: The A-7E OFP performed heavy low-level bit manipulation (e.g., which bits in a 16-bit hardware output word are ignored, which must be zeroed, and how binary bits convert into engineering units such as angles). Heninger isolates every fact tied to device registers, bit-field encodings, and signal formats inside a dedicated **hardware interface section**; the software functions section refers exclusively to abstract engineering quantities and symbolic value names, preventing hardware changes from contaminating functional requirements.
- **Isolate likely changes**: Guided by Parnas's information-hiding principle, design assumptions likely to change in the future are never scattered across functional prose, but concentrated in dedicated sections and a central dictionary.

## 3. Notation and Structure: Tables, Modes, and a Central Dictionary Instead of Sprawling Prose

Confronted with entangled multi-sensor, multi-tactical-mode logic, conventional prose quickly succumbs to missing cases, conflicting clauses, and nested ambiguity. Aiming for a notation that is simultaneously mathematically precise and readable by pilots, Heninger introduced a structured semi-formal/formal notation system:

### 3.1 System Modes and Mode Transition Tables

To avoid repeating lengthy historical preconditions in every functional requirement, Heninger introduces **modes** as equivalence classes of system execution history (mutually exclusive operational states forming a mode class, such as alignment and flight modes of the navigation subsystem). External outputs and function availability depend directly on the current mode; all rules governing transitions from one mode to another are gathered in **Mode Transition Tables**.

### 3.2 Periodic vs. Demand Functions: Condition Tables and Event Tables

All software output functions are partitioned by trigger character and documented with distinct mathematical tables:

- **Periodic Functions**: Outputs computed continuously or at fixed rates over a mode interval (e.g., refreshing cockpit displays or routine sensor calculations), specified by **Condition Tables**—rows correspond to system modes, columns to mutually exclusive and exhaustive environment conditions, and cells to output formulas or values.
- **Demand Functions**: Actions triggered only at the instant a specific external event or pilot action occurs (e.g., toggling a scale or pressing a switch for a one-shot command), specified by **Event Tables**.

To eliminate confusion between a condition holding over an interval and a condition just becoming true, the document strictly separates **Conditions** (predicates over time intervals) from **Events** (instants when a condition's truth value changes), introducing the event operator `@T(...)` for "the instant a condition changes from false to true" (e.g., `@T(!latitude! > 70)`). The immediate payoff of tabular structure is **systematic completeness and disjointness checking**: a reviewer can see at a glance whether a mode omits a combination of conditions or whether two rules assign contradictory outputs under overlapping conditions.

### 3.3 Bracketing Conventions and the Alphabetical Dictionary

To prevent synonyms and implicit dependencies across hundreds of pages, Heninger introduced visual **Bracketing Conventions** backed by a single document-wide **Alphabetical Dictionary**:

- **`!term!` (exclamation-mark text macros)**: Denote derived concepts or compound conditions that affect software outputs but cannot be read directly from a single raw hardware input (e.g., `!ground track angle!`, `!latitude!`). The A-7E document defines over 200 such text macros, each with one exact definition in the dictionary.
- **`$value$` (dollar-sign symbolic constants)**: Mark discrete enumerated values of parameters or modes (e.g., `/IMSMODE/ = $Gndal$` for ground inertial alignment), distinguishing controlled specification symbols from ordinary English words at a glance.

Every special symbol, hardware data item, mode, and `!term!` macro has a single authoritative definition in the dictionary, enabling bidirectional cross-referencing and preventing the local redefinition and semantic drift endemic to prose documents.

## 4. Handling Ambiguity in Legacy Reverse Specification: Undesired Events and `TBD` Discipline

While reverse-engineering the A-7E assembly code and flight manuals, the team uncovered numerous thorny real-world edge cases never mentioned in old documents or buried in cryptic assembly branches. Heninger established two engineering disciplines that became foundational across requirements engineering:

1. **Systematic specification of Undesired Events (UEs)**: A dedicated chapter catalogs all possible abnormal events under a systematic classification (e.g., hardware/sensor malfunctions, temporary recoverable resource faults vs. permanent device failures, abnormal pilot inputs). Through structured interviews with pilots and maintenance staff, the specification records the **acceptable degraded or safe response** for every undesired event—pulling fault-tolerance decisions out of programmers' ad-hoc coding choices and into explicit, reviewed domain policy.
2. **Explicit `TBD` (To Be Determined) markers and expert interrogation**: Whenever legacy assembly code exhibited puzzling behavior, contradicted old manuals, or lacked documented rationale, specifiers were strictly forbidden from inventing a post-hoc rationalization or silently copying the legacy code. Instead, they inserted an explicit **`TBD` marker** paired with a concrete domain question for pilots or systems engineers, tracking it as an open completeness debt until resolved by expert review.

Because tables, modes, and the dictionary purged assembly and computer jargon, pilots and avionics maintenance engineers could inspect the requirements document line by line—uncovering missing tactical details, flawed assumptions, and legacy program behaviors that disagreed with actual flight operations.

## 5. Methodological Takeaways for Post-Hoc Reverse Specification

Heninger (1980) is the seminal work on post-hoc black-box reverse specification of deployed software, leaving four enduring operational rules for modern formal reverse modeling:

1. **Resist replicating code structure**: Legacy code should serve solely as a clue repository for uncovering external input-output relations, never as the skeleton of the specification. Organizing a specification around old call trees, polling loops, or data layouts permanently ossifies technical debt as contractual requirements.
2. **Define environment boundaries and a controlled dictionary before dynamic rules**: Isolating hardware/protocol encoding details at the interface layer and unifying all inputs, outputs, modes, and derived terms in a central dictionary keeps reverse specifications of complex systems from degenerating into "yet another ambiguous prose document."
3. **Tabular representation with disjointness/completeness checks beats prose**: Compressing complex branching into mode-indexed condition tables, event tables, and mode transition tables enables domain experts to review specifications without formal-logic training while immediately exposing the two most insidious legacy flaws: uncovered cases and conflicting branches.
4. **"Undesired Events + explicit `TBD`" is the honesty mechanism of reverse specification**: Facing unexplained branches or missing fallback logic in legacy systems, separating nominal flows from temporary and permanent failure flows—and flagging uncertain behavior as explicit `TBD` items for human domain experts—is far safer than fabricating rationalizations for historical code.
