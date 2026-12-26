# CICS Project Report: Experiences and Results from the Use of Z in IBM

> Authors: Iain S. C. Houston & Steve King (incorporating B. P. Collins, J. E. Nicholls & I. H. Sørensen; and Steve King's companion reports in *Specification Case Studies*, 2nd ed.)
> Source: *VDM '91: Formal Software Development Methods*, LNCS 551, pp. 588–596, Springer, 1991, DOI: 10.1007/3-540-54834-3_34 (companion reports: IBM Hursley TR 12.260, 1987 / *Mathematical Structures for Software Engineering*, Clarendon Press, pp. 153–164, 1991; and Steve King's first-person accounts in Ian Hayes, ed., *Specification Case Studies*, 2nd ed., Prentice Hall, 1992, Ch. 14–15, pp. 183–202)
> Type: Reading Note (original copyright held by the authors/publisher)

This reading note synthesizes the landmark industrial reports from the decade-long collaboration between IBM UK's Hursley Laboratory and the Oxford University Programming Research Group (PRG), drawing primarily on Houston & King's (1991) VDM '91 CICS project summary, the preliminary report by Collins, Nicholls & Sørensen, and co-author Steve King's firsthand chapters in Ian Hayes's *Specification Case Studies* (2nd ed.): Chapter 14 (CICS internal restructuring) and Chapter 15 (post-hoc formal specification of the existing CICS API). Together, these industrial accounts answer the central questions of introducing formal specification into a massive legacy commercial codebase: how to selectively scope formalization—rather than modeling everything—on a decade-old mainframe transaction-processing system exceeding 800,000 lines of code; how to embed Z specifications into a mature industrial review process without expensive mechanical theorem proving and still achieve measurable quality and cost gains; and, in **pure post-hoc reverse specification of an existing public API (generating no new code)**, how to distinguish **promised contractual behavior** from **accidental historical behavior** across ambiguous manuals, legacy source code, and veteran maintainers' mental models while coping with cross-module coupling and non-atomic concurrency.

## 1. Legacy Context: An 800k+ LOC Veteran Transaction Monitor

IBM's CICS (Customer Information Control System) is a flagship online transaction processing (OLTP) system for System/370 mainframes, underpinning mission-critical banking, airline reservation, and insurance workloads across more than 30,000 commercial licenses worldwide. Originating in 1968, CICS had grown by the early 1980s to **over 800,000 lines of code** (partly System/370 assembly, mostly IBM's internal systems language PLAS), shipping major releases roughly every two years under strict backward-compatibility obligations.

More than a decade of incremental feature additions left internal architecture deeply tangled and module boundaries blurred. In 1982, the CICS technical office concluded that an upcoming major release (CICS/ESA Version 3 Release 1) would have to restructure and rewrite selected core internal components while interoperating seamlessly with untouched legacy modules. At the same time, C. A. R. Hoare of Oxford PRG advocated testing mathematical specification methods on industrial-scale problems. Starting in 1981, IBM Hursley and Oxford PRG launched a joint research project, first piloting Z against IBM's internal design language CDL on small CICS modules and API fragments. The team chose **Z** on pragmatic grounds: Z specifications were cleaner and more concise than CDL, captured core requirements more faithfully, and paired mathematical schemas with explanatory English prose—a document format far more approachable for engineers, testers, and technical writers without formal-methods backgrounds.

## 2. Phase 1 (CICS/ESA V3R1 Restructuring): Selective Scoping, Lightweight Tooling, and Process Embedding

### 2.1 Rejecting Full Formalization: Targeting Restructuring Choke Points

CICS/ESA V3R1 was IBM's largest CICS release to date, encompassing roughly **268,000 lines of new and modified code** (alongside over 500,000 lines of untouched legacy code). IBM did not naively attempt to write Z specifications for the entire legacy base or even all new code. Instead, Z was applied selectively to restructured core components and critical interfaces: roughly **37,000 lines of code (14% of new/modified code)** were produced wholly from Z specifications and designs, and another **~11,000 lines (4%)** were partially specified in Z, totaling roughly **2,000 pages** of formal specification and design documentation.

### 2.2 Embedding into a Mature 13-Stage Process and Adding an Early Review Gate

IBM Hursley already operated a mature 13-stage programming process (from REQ through PLD, CLD, MLD, CODE, UT, FVT, PVT, SVT to GA) with formal human inspections (`I0` and `I1`) at CLD and MLD. Rather than inventing a parallel workflow, the team made targeted substitutions and hooks:

- **High-level specification (PLD)**: Replaced pure English prose with Z and added a dedicated **DR0 review gate** at the end of PLD—precisely because, for the first time, specifications were exact enough to catch requirements ambiguities before coding began.
- **Low-level design (CLD / MLD)**: Replaced English plus informal pseudocode with **Z + Dijkstra's Guarded Command Language** (supported by David Gries's textbook and his on-site workshops at Hursley), bridging state-based abstract specifications and procedural low-level code.
- **Foregoing heavyweight formal refinement and mechanical proofs**: Although limited refinement training was offered, the team pragmatically recognized that formal refinement lacked production-ready tooling and was too costly for commercial delivery. Z was therefore positioned squarely as **abstract specification and high-level design documentation paired with rigorous human inspection**. Even so, refinement obstacles encountered by Hursley engineers fed back into Oxford PRG research, motivating the generalization of overly narrow "retrieve functions" into "retrieve relations" and upward/downward simulation theory.

### 2.3 Training, Lightweight Tooling, and Embedded Consultants

Team experience ranged from six months to 17 years, with zero prior formal-methods background. IBM ran three-day Z authoring courses (~130 engineers trained by 1985), "Z reader" courses for testers and documentation authors (~30 attendees), and refinement courses (~50 attendees), incurring roughly 3 months of one-time ramp-up cost. Oxford researchers remained embedded on site as consultants, preventing novices from abandoning Z when hitting their first non-trivial module.

Tooling was strikingly lightweight: early on, there was not even a mature Z typechecker—only custom IBM 3800 fonts, SCRIPT/GML typesetting macros, and an intern-built cross-reference tool to navigate large specifications. Even with such minimal tooling, this pragmatic combination delivered substantial returns.

### 2.4 Qualitative and Quantitative Empirical Results

Steve King explicitly cautions that this was not a controlled scientific experiment (module complexity and staff skill varied across components), yet IBM's process metrics showed clear trends:

- **Defect shift-left**: Defect-density curves showed **higher defect counts in Z-specified code during PLD (the DR0 gate)** than in non-Z code, followed by dramatically lower defect counts during system test (SYSTEST). English prose masks divergent interpretations between author and reader until system test; Z's mathematical precision forced edge cases into the open at the cheapest stage to fix them.
- **Development cost and field defect rate**: Based on programmer-days saved fixing defects during development and testing, IBM estimated a **~9% reduction in total development cost** across the 37,000 lines of Z-specified code. In the first 18 months after CICS/ESA V3R1.1 shipped in June 1990, **customer-reported defect rates in Z-specified code were roughly 2.5× lower** than in non-Z code, with noticeably lower severity.
- **Practical power of the schema calculus**: Engineers consistently praised Z's schema calculus for cleanly separating the "normal success path" from "error handling / exceptional cases" and combining them via schema disjunction, sharply improving the clarity of complex industrial operations.

In April 1992, IBM Hursley and the Oxford University Computing Laboratory jointly received the **Queen's Award for Technological Achievement** for this industrial-academic collaboration.

## 3. Phase 2 (Post-Hoc Reverse Specification of the Existing CICS API): Separating "Promises" from "Accidents"

In November 1989, following the restructuring release, IBM Hursley launched a purely **post-hoc reverse formal specification project** (Steve King, Chapter 15). Its goal was neither code generation nor academic exercise, but a concrete commercial imperative: authoring an authoritative Z specification for the existing CICS command-level API running across five operating systems (CICS/ESA, OS/VS, MVS, OS/2, VSE), distilling a cross-platform common baseline of ~60 commands out of 91 total commands, 312 options, and 60 error responses.

### 3.1 Commercial Motivation: Severing Customer Reliance on "Accidental Behaviour"

Customer manuals written in informal prose are inevitably incomplete and ambiguous. When application developers hit an undocumented edge case, they write test programs to probe how CICS actually responds. Across 30,000+ customer installations, virtually every undesigned **"accidental behaviour"** ends up depended upon by some customer's application, locking IBM into preserving historical quirks across future releases. The core business value of post-hoc API formalization was drawing a bright contractual line: **explicitly declaring which behaviors CICS promises to preserve, and which are unguaranteed incidental artifacts of a particular implementation**.

### 3.2 Reverse-Engineering Workflow and Dual-Track Inspection

Each API domain was authored by a single Z specialist consulting four tiers of evidence in order:

1. Studying customer manuals and early-1980s prototype specifications;
2. Submitting targeted questionnaires to senior Hursley CICS experts—where King made a sharp observation: **front-line experts' answers almost always came from detailed memory of source code rather than an explicit abstract model in their heads**;
3. Reading legacy source code directly to verify boundary behaviors;
4. As a last resort, writing small probe programs to test live runtime behavior.

Once an initial state model and operation outline took shape, a **joint review between Z specialists and CICS domain experts** calibrated the semantics, followed by full-draft review and formal Hursley inspection prior to publication as technical reports (ultimately covering 11 API areas: Automatic Transaction Initiation, Basic Mapping Support, Condition Handling, Interval Control, Program Control, Storage Control, Task Control, Temporary Storage, Terminal Control, Transactions & Principal Facilities, and Transient Data). Mid-project, a Z parser and typechecker running on an IBM PS/2 was introduced and transformed formal reviews: with syntax and type noise cleared before inspection, reviewers devoted their entire attention to mathematical semantics.

### 3.3 Four Deep Architectural Challenges Exposed by Post-Hoc Reverse Specification

Abstracting the existing CICS API into modular Z specifications surfaced four recurring architectural challenges:

1. **Abstraction level and intent adjudication**: Specifiers constantly had to decide whether an observed behavior reflected genuine design intent or historical accident so they knew what to abstract away. For resource-management APIs, **promotion** proved exceptionally effective—specifying a single anonymous resource instance (e.g., one temporary storage queue) first, then promoting it via a framing schema to a named collection.
2. **Module composition breaking naive divide-and-conquer**: The team initially assumed functional domains were independent and could simply be conjoined. When specifying **Interval Control**, however, intricate bindings between transactions and terminals forced a ~5-month pause to write an unscheduled foundational **Transaction Management** specification corresponding to no single API command. Similarly, suspension interactions in Condition Handling and cross-resource-manager `SYNCPOINT` / `SYNCPOINT ROLLBACK` forced global commands to be decomposed across resource managers and recombined by conjunction.
3. **Clash between low-level memory models and high-level abstraction**: Storage Control (`GETMAIN`/`FREEMAIN`) required modeling memory as a partial function from addresses to bytes, yet propagating explicit addresses into other data-returning commands would have ruined abstraction across the entire specification. The team made a pragmatic cut: wherever a value-returning option (`INTO`) already existed, the pointer-returning variant (`SET`) was deliberately omitted from the specification.
4. **Non-atomic concurrency and distributed boundaries**: Because standard Z operations are atomic and cannot directly express "suspend awaiting another transaction's action, then resume," the team introduced non-atomic operation notation `Op = Op_atomic [] Op_front_end -> Op_back_end` (given formal semantics via action systems at Oxford). Multi-system distributed execution across multiple CICS instances was decisively ruled out of scope from project inception.

## 4. Methodological Takeaways for Post-Hoc Reverse Specification

IBM CICS's dual journey—internal restructuring plus pure post-hoc API specification—yields four battle-tested rules for reverse-formalizing massive legacy systems:

1. **Never formalize a massive legacy base wholesale—scope selectively to choke points**: Whether covering 14% of restructured code in CICS/ESA V3R1 or targeting 60 cross-platform API commands while explicitly dropping `SET` pointer variants and distributed extensions, success depends on concentrating modeling effort on high-churn, high-coupling, and external-contract boundaries.
2. **Explicitly separate contractual promises from accidental historical behavior**: Veteran maintainers naturally recite what the code happens to do rather than an abstract contract. Reverse specification requires dual-track interrogation ("formalizer + domain expert") to strip away incidental implementation artifacts so legacy workarounds are never ossified as permanent contracts.
3. **Lightweight automated checking plus early semantic inspection outperforms heavyweight full proof**: Syntax/typechecking and cross-referencing clear mechanical noise, freeing human experts for DR0-level early semantic inspection—the exact lever behind CICS's 9% cost drop and 2.5× lower field defect rate.
4. **Allow reverse specification to surface missing foundational shared concepts**: Just as Interval Control forced a 5-month detour to articulate the underlying Transaction Management model, discovering tangled cross-module state during API reverse engineering is a signal to pause and extract the missing shared core domain model rather than patching around it.
