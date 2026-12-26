# SSoT Literature Library

**English** · [简体中文](../literature-zh/README.md)

This directory collects primary engineering blog posts, academic papers, and interviews referenced in the design of SSoT and its reverse-specification methodology for existing systems. Materials are organized into 7 topic directories; all figures and vector diagrams are archived under [assets/](assets/) (organized by article slug). The original Chinese reading notes are maintained in [../literature-zh/](../literature-zh/README.md).

- **Full Reprint**: Original works published under open licenses (CC BY / CC BY-NC-ND), reproduced verbatim with no alterations to the body text beyond Markdown conversion.
- **Reading Notes**: Structured technical distillations of all-rights-reserved works or multi-part series, preserving core definitions, formal mechanisms, counterexamples, and engineering takeaways.

For rule-by-rule citations mapping these sources to SSoT's design decisions and skill norms, see [skills/ssot/references/sources.md](../skills/ssot/references/sources.md).

## Directory Overview

| Directory | Count | Scope |
|---|---:|---|
| [foundations/](#1-foundations-foundations-c4-and-lightweight-formal-methods) | 12 | C4 architectural boundaries, lightweight formal methods, concept design, and modeling primers |
| [abstraction-and-bias/](#2-abstraction-and-bias-abstraction-boundaries-debiasing-and-intent-traceability) | 9 | Hide vs. Reduce, WRSPM four-quadrant vocabulary, trace equivalence, hidden algebra, non-executable specs, and intent traceability |
| [closed-world-slicing/](#3-closed-world-slicing-local-slicing-closed-world-modeling-and-state-space-reduction) | 9 | Local core slicing, closed-system axioms, message soup and abstract clock reduction, optimistic composition, and adversarial environments |
| [reverse-specification/](#4-reverse-specification-reverse-specification-of-legacy-systems-and-empirical-studies) | 12 | Post-hoc reverse specification of existing/legacy systems (ASM, A-7E, CICS, TCAS II, NASA, COM, VDM++, B/Event-B) and spec-to-implementation boundaries |
| [spec-validation-and-triage/](#5-spec-validation-and-triage-specification-self-checks-anti-vacuity-and-human-in-the-loop-disambiguation) | 8 | Vacuity/coverage duality, pure model animation and mutation testing, Amalgam provenance, Forge testing primitives, LTL misconception taxonomy, and ARTEMIS distinguishing traces |
| [cases-databases-and-storage/](#6-cases-databases-and-storage-database-isolation-storage-crash-consistency-and-data-lakes) | 9 | Transactional isolation axioms and client-centric models, MVCC/SSI, single-node async disk crash consistency, S3/MongoDB/CockroachDB, and Apache Iceberg |
| [cases-distributed-and-concurrency/](#7-cases-distributed-and-concurrency-federation-protocols-consensus-cluster-coordination-and-concurrency) | 9 | Matrix federation DAG / state resolution / E2EE, Kafka transactions, Elasticsearch, Azure DNS, ZKsync BFT, glibc, and Go concurrency |

---

## 1. `foundations/`: Foundations, C4, and Lightweight Formal Methods

| File | Author & Year | Format | Key Takeaways |
|---|---|---|---|
| [brown-2024-c4-model-misconceptions.md](foundations/brown-2024-c4-model-misconceptions.md) | Simon Brown (2024) | Reading Notes (with figures) | Common C4 misuses: no nested components, groupings are not extra levels, do not expand external systems, Context + Containers often suffice |
| [moreira-can-we-trust-ai-written-code.md](foundations/moreira-can-we-trust-ai-written-code.md) | Gabriela Moreira (Interview) | Reading Notes (with figures) | Correctness is defined by behavior; run specifications rather than merely reading them; build an adversarial surface around a single hazard |
| [jackson-wing-1996-lightweight-formal-methods.md](foundations/jackson-wing-1996-lightweight-formal-methods.md) | Daniel Jackson & Jeannette Wing (1996) | Reading Notes | Lightweight formal methods trade completeness for analyzability and practicality via partiality in language, modeling, analysis, and composition |
| [jackson-2021-essence-of-software-concept-design.md](foundations/jackson-2021-essence-of-software-concept-design.md) | Daniel Jackson (2021) | Reading Notes | Structuring software design around independent, reusable "concepts" composed via synchronization while preserving specificity, familiarity, and integrity |
| [brooker-2022-formal-methods-only-solve-half-my-problems.md](foundations/brooker-2022-formal-methods-only-solve-half-my-problems.md) | Marc Brooker (2022) | Full Reprint (CC BY 4.0) | Formal methods solve correctness (safety/liveness) rather than performance or probabilistic modeling; delineates the boundary clearly |
| [brooker-2024-formal-methods-good-engineering-practice.md](foundations/brooker-2024-formal-methods-good-engineering-practice.md) | Marc Brooker (2024) | Full Reprint (CC BY 4.0) | Rework cost and Hyrum's Law make upfront formal design sound engineering practice that also unlocks aggressive optimizations |
| [brooker-2026-spec-driven-development-isnt-waterfall.md](foundations/brooker-2026-spec-driven-development-isnt-waterfall.md) | Marc Brooker (2026) | Full Reprint (CC BY 4.0) | Distinguishes iterative specification-driven development from rigid waterfall processes |
| [wayne-2019-using-formal-methods-at-work.md](foundations/wayne-2019-using-formal-methods-at-work.md) | Hillel Wayne (2019) | Reading Notes | Practical premises for workplace specifications, six incremental entry points, and when not to specify |
| [wayne-2026-what-tla-can-and-cant-check.md](foundations/wayne-2026-what-tla-can-and-cant-check.md) | Hillel Wayne (2026) | Reading Notes | Boundaries of what TLA+ can and cannot express or check; why it cannot serve as a catch-all safety net for AI-generated intent |
| [vanlightly-2023-primer-formal-verification-tla.md](foundations/vanlightly-2023-primer-formal-verification-tla.md) | Jack Vanlightly (2023) | Reading Notes | Primer on TLA+: states, discrete-time behaviors, safety vs. liveness, TLC model checking, and property-driven design documentation |
| [vanlightly-2024-to-be-atomic-or-non-atomic.md](foundations/vanlightly-2024-to-be-atomic-or-non-atomic.md) | Jack Vanlightly (2024) | Reading Notes | Comparing atomic vs. non-atomic action granularity, implicit channels, concurrency bounds, and counterexample readability with FizzBee |
| [fitzgerald-2008-vdmtools-advances.md](foundations/fitzgerald-2008-vdmtools-advances.md) | John Fitzgerald, Peter Gorm Larsen & Shin Sahara (2008) | Reading Notes | VDMTools architecture, three VDM dialects (VDM-SL, VDM++, VICE), proof obligations, execution, and industrial deployments such as TradeOne |

---

## 2. `abstraction-and-bias/`: Abstraction Boundaries, Debiasing, and Intent Traceability

| File | Author & Year | Format | Key Takeaways |
|---|---|---|---|
| [demirbas-2025-2026-hide-or-reduce-modeling-tips.md](abstraction-and-bias/demirbas-2025-2026-hide-or-reduce-modeling-tips.md) | Murat Demirbas (2025–2026) | Reading Notes | Distinguishes modular abstraction (Hide) from modeling abstraction (Reduce), with an 11-point TLA+ modeling checklist |
| [zave-jackson-1997-four-dark-corners.md](abstraction-and-bias/zave-jackson-1997-four-dark-corners.md) | Pamela Zave & Michael Jackson (1997) | Reading Notes | Four dark corners of requirements engineering: grounding designations, implementation bias, control allocation, and indicative vs. optative mood |
| [gunter-2000-wrspm-reference-model.md](abstraction-and-bias/gunter-2000-wrspm-reference-model.md) | Carl A. Gunter, Elsa L. Gunter, Michael Jackson & Pamela Zave (2000) | Reading Notes | WRSPM five-artifact reference model and $e_h/e_v/s_v/s_h$ phenomenon quadrants, keeping $s_h$ out of specifications |
| [bartussek-parnas-1978-trace-assertion-method.md](abstraction-and-bias/bartussek-parnas-1978-trace-assertion-method.md) | Wolfram Bartussek & David L. Parnas (1978) / Parnas & Madey (1995) | Reading Notes | Trace assertion method ($L/V/\equiv$ quotient minimal state) and the system-level four-variable model |
| [goguen-malcolm-2000-hidden-agenda.md](abstraction-and-bias/goguen-malcolm-2000-hidden-agenda.md) | Joseph A. Goguen & Grant Malcolm (2000) / Sannella & Tarlecki (1987) | Reading Notes | Hidden algebra, visible vs. hidden sort separation, behavioral satisfaction, and hidden coinduction |
| [hayes-jones-1989-specs-not-necessarily-executable.md](abstraction-and-bias/hayes-jones-1989-specs-not-necessarily-executable.md) | Ian J. Hayes & Cliff B. Jones (1989) / Nipkow (1986) | Reading Notes | Refutes the claim that specifications must be executable; advocates implicit relations and nondeterminism to preserve implementation freedom |
| [meyer-1985-formalism-in-specifications.md](abstraction-and-bias/meyer-1985-formalism-in-specifications.md) | Bertrand Meyer (1985) / Liskov & Zilles (1975) | Reading Notes | Seven sins of the specifier, relational refactoring of text formatting, and ADT minimality criteria |
| [van-lamsweerde-2001-goal-oriented-re.md](abstraction-and-bias/van-lamsweerde-2001-goal-oriented-re.md) | Axel van Lamsweerde (2001) | Reading Notes | GORE/KAOS WHY-chain traceability, AND/OR refinement, obstacle analysis, and conflict management |
| [swartout-balzer-1982-intertwining-spec-impl.md](abstraction-and-bias/swartout-balzer-1982-intertwining-spec-impl.md) | William Swartout & Robert Balzer (1982) / Hyrum's Law (2020–2021) | Reading Notes | Inevitable intertwining of specification and implementation, Hyrum's Law, and an empirical study of 2.2M Maven dependencies |

---

## 3. `closed-world-slicing/`: Local Slicing, Closed-World Modeling, and State-Space Reduction

| File | Author & Year | Format | Key Takeaways |
|---|---|---|---|
| [boukhari-2025-quint-message-soup-consensus.md](closed-world-slicing/boukhari-2025-quint-message-soup-consensus.md) | Yassine Boukhari, Josef Widder & Gabriela Moreira (2025) | Reading Notes | The "Message Soup" state-space reduction pattern in Quint consensus specifications |
| [zave-2012-2017-lightweight-modeling-chord.md](closed-world-slicing/zave-2012-2017-lightweight-modeling-chord.md) | Pamela Zave (2012 / 2017) | Reading Notes | Vertical slicing of Chord ring maintenance refutes 7 original invariants, closed via `OneLiveSuccessor` + `SufficientPrincipals` |
| [zave-2008-2015-understanding-sip-model-checking.md](closed-world-slicing/zave-2008-2015-understanding-sip-model-checking.md) | Pamela Zave (2008 / 2015) | Reading Notes | Vertical slicing of SIP by single INVITE lifecycle uncovers 5 standard flaws, with an empirical Alloy vs. Spin comparison |
| [abrial-2010-event-b-closed-system-modeling.md](closed-world-slicing/abrial-2010-event-b-closed-system-modeling.md) | Jean-Raymond Abrial (2010) / Abrial & Hallerstede (2007) | Reading Notes | Event-B closed-system modeling axioms, four-layer bridge-controller refinement, and shared-variable/event decomposition |
| [lamport-2005-real-time-model-checking-simple.md](closed-world-slicing/lamport-2005-real-time-model-checking-simple.md) | Leslie Lamport (2005) | Reading Notes | Single `now` variable + `Tick` + view symmetry collapsing real-time state spaces and non-Zeno checking |
| [pressler-2017-tla-in-practice-and-theory.md](closed-world-slicing/pressler-2017-tla-in-practice-and-theory.md) | Ron Pressler (2017) | Reading Notes | Discrete dynamical systems perspective, abstraction as nondeterministic behavior superset, and unification via refinement partial order |
| [de-alfaro-henzinger-2001-interface-automata.md](closed-world-slicing/de-alfaro-henzinger-2001-interface-automata.md) | Luca de Alfaro & Thomas A. Henzinger (2001) | Reading Notes | Optimistic composition of interface automata, two-player safety games for the most general helpful environment, and alternating refinement |
| [dolev-yao-1983-public-key-protocols.md](closed-world-slicing/dolev-yao-1983-public-key-protocols.md) | Danny Dolev & Andrew C. Yao (1983) | Reading Notes | Collapsing an untrusted network into a single active adversary and a free algebra of idealized cryptography |
| [holzmann-1997-model-checker-spin.md](closed-world-slicing/holzmann-1997-model-checker-spin.md) | Gerard J. Holzmann (1997) | Reading Notes | Asynchronous process modeling in SPIN, Wolper's three-color environment closure, and eliminating spurious counterexamples |

---

## 4. `reverse-specification/`: Reverse Specification of Legacy Systems and Empirical Studies

| File | Author & Year | Format | Key Takeaways |
|---|---|---|---|
| [borger-2007-asm-ground-models.md](reverse-specification/borger-2007-asm-ground-models.md) | Egon Börger (2003 / 2007) | Reading Notes | Distilling ASM ground models, CoCoCo/CVV criteria, and `(m, n)` refinement |
| [heninger-1980-a7e-software-requirements.md](reverse-specification/heninger-1980-a7e-software-requirements.md) | Kathryn L. Heninger (1980) | Reading Notes | Reverse-specifying black-box requirements for A-7E flight software: mode/condition/event tables, undesired events, and `TBD` discipline |
| [houston-king-1991-ibm-cics-z.md](reverse-specification/houston-king-1991-ibm-cics-z.md) | Iain S. C. Houston & Steve King (1991 / 1992) | Reading Notes | Selective Z modeling in IBM CICS refactoring and post-hoc API reverse specification separating contractual guarantees from accidental behavior |
| [leveson-1994-tcas-ii-rsml.md](reverse-specification/leveson-1994-tcas-ii-rsml.md) | Nancy G. Leveson et al. (1994) | Reading Notes | Reverse-specifying TCAS II avionics with RSML and AND/OR decision tables; shows code reading alone cannot recover intent hierarchy |
| [easterbrook-1998-nasa-lightweight-formal-methods.md](reverse-specification/easterbrook-1998-nasa-lightweight-formal-methods.md) | Steve Easterbrook et al. (1998) | Reading Notes | Three NASA ISS and Cassini fault-protection case studies: risk/volatility slicing and two-axis defect triage |
| [jackson-sullivan-2000-com-revisited-alloy.md](reverse-specification/jackson-sullivan-2000-com-revisited-alloy.md) | Daniel Jackson & Kevin J. Sullivan (2000) | Reading Notes | Remodeling Microsoft COM in Alloy; warns of "formalization intent bias" and simplifies models via small-scope positive and negative instances |
| [verhoef-larsen-2006-vdmpp-distributed-embedded.md](reverse-specification/verhoef-larsen-2006-vdmpp-distributed-embedded.md) | Marcel Verhoef, Peter Gorm Larsen & Jozef Hooman (2006) / Kurita et al. (2008) | Reading Notes | Three-tier VDM++ separation (functional/environment/deployment) and Mobile FeliCa 100k-LOC external protocol slicing |
| [leuschel-2020-automotive-classical-b-event-b.md](reverse-specification/leuschel-2020-automotive-classical-b-event-b.md) | Michael Leuschel, Mareike Mutz & Michelle Werth (2020) / Hansen et al. (2017) | Reading Notes | Three-phase Mercedes-Benz automotive ECU modeling in B/Event-B, lightweight VisB visualization, and reference trace replay (plus landing gear case) |
| [oda-2023-implementation-first-vdm-sl.md](reverse-specification/oda-2023-implementation-first-vdm-sl.md) | Tomohiro Oda et al. (2023) | Full Reprint (CC BY 4.0, with figures) | Implementation-first formalization of VDM-SL semantics (RE:MOBIDYC case study) |
| [davis-2020-two-attempts-compare-tla-spec-cpp.md](reverse-specification/davis-2020-two-attempts-compare-tla-spec-cpp.md) | A. Jesse Jiryu Davis (2020) | Reading Notes | Comparative reference: MongoDB's two attempts to verify conformance between a TLA+ spec and its C++ implementation |
| [ouyang-2025-multi-grained-specifications.md](reverse-specification/ouyang-2025-multi-grained-specifications.md) | Lingzhi Ouyang et al. (EuroSys '25) | Full Reprint (CC BY 4.0, with figures) | Comparative reference: multi-grained specification model checking and implementation trace alignment for distributed systems |
| [cheng-2026-specular-push-button-model-checking.md](reverse-specification/cheng-2026-specular-push-button-model-checking.md) | Qian Cheng et al. (2026) | Full Reprint (CC BY 4.0, with figures) | Comparative reference: Specular push-button model checking for real systems and boundaries of automatic spec extraction |

---

## 5. `spec-validation-and-triage/`: Specification Self-Checks, Anti-Vacuity, and Human-in-the-Loop Disambiguation

| File | Author & Year | Format | Key Takeaways |
|---|---|---|---|
| [wayne-2024-alloy-facts-make-specs-fiction.md](spec-validation-and-triage/wayne-2024-alloy-facts-make-specs-fiction.md) | Hillel Wayne (2024) | Reading Notes | Warns against encoding environment assumptions as global `fact`s that prune bad worlds and produce vacuous passes |
| [kupferman-2006-sanity-checks-formal-verification.md](spec-validation-and-triage/kupferman-2006-sanity-checks-formal-verification.md) | Orna Kupferman (2006) / Beer et al. (2001) / Kupferman & Vardi (2003) | Reading Notes | Unifies vacuity detection and model coverage analysis as dual two-sided mutation checks |
| [leuschel-butler-2008-prob-b-method.md](spec-validation-and-triage/leuschel-butler-2008-prob-b-method.md) | Michael Leuschel & Michael J. Butler (2008) | Reading Notes | ProB constraint-solving animation, initialization satisfiability, deadlock/well-definedness checks, and glue-invariant-free trace refinement |
| [sullivan-wang-2017-2018-alloy-mutation-mualloy.md](spec-validation-and-triage/sullivan-wang-2017-2018-alloy-mutation-mualloy.md) | Allison Sullivan, Kaiyuan Wang et al. (2017–2018) | Reading Notes | Declarative specification unit testing (AUnit) and SAT-based mutation testing with equivalence detection (MuAlloy) |
| [nelson-2017-amalgam-why-why-not-provenance.md](spec-validation-and-triage/nelson-2017-amalgam-why-why-not-provenance.md) | Tim Nelson, Natasha Danas, Daniel J. Dougherty & Shriram Krishnamurthi (2017) | Reading Notes | Amalgam local necessity and Why/Why-Not provenance separating hard constraint consequences from modeling freedom |
| [nelson-2024-forge-teaching-formal-methods.md](spec-validation-and-triage/nelson-2024-forge-teaching-formal-methods.md) | Tim Nelson, Ben Greenman, Shriram Krishnamurthi et al. (2024) | Reading Notes | Forge's three epistemically closed language levels, removal of global `fact`s, first-class spec tests, and Wheats |
| [greenman-2023-little-tricky-logic-ltl.md](spec-validation-and-triage/greenman-2023-little-tricky-logic-ltl.md) | Ben Greenman et al. (2023 / FM 2024) | Reading Notes | Empirical taxonomy of 17 human misconceptions in infinite-trace LTL and finite-trace $\text{LTL}_f$ |
| [mendoza-2026-artemis-distinguishing-traces.md](spec-validation-and-triage/mendoza-2026-artemis-distinguishing-traces.md) | Daniel Mendoza et al. (ICSE 2026) / Cosler et al. (CAV 2023) | Reading Notes | ARTEMIS structured IR, local proxies, and balanced distinguishing traces for $O(\log n)$ human-in-the-loop disambiguation |

---

## 6. `cases-databases-and-storage/`: Database Isolation, Storage Crash Consistency, and Data Lakes

| File | Author & Year | Format | Key Takeaways |
|---|---|---|---|
| [cerone-2015-atomic-visibility-transactional-consistency.md](cases-databases-and-storage/cerone-2015-atomic-visibility-transactional-consistency.md) | Andrea Cerone, Giovanni Bernardi & Alexey Gotsman (2015) | Reading Notes | Six-axiom `VIS/AR` transactional consistency spectrum under atomic visibility, observational refinement, and operational equivalence |
| [crooks-2017-client-centric-database-isolation.md](cases-databases-and-storage/crooks-2017-client-centric-database-isolation.md) | Natacha Crooks, Youer Pu, Lorenzo Alvisi & Allen Clement (2017) | Reading Notes | Client-centric state-sequence and Commit Test isolation definitions, Snapshot Isolation collapse, and 175× dependency reduction |
| [hochstein-2024-mvcc-and-virtual-threads-tla.md](cases-databases-and-storage/hochstein-2024-mvcc-and-virtual-threads-tla.md) | Lorin Hochstein (2024) | Reading Notes | 100-line post-hoc TLA+ models of MVCC/SSI contract divergence and Java 21 virtual-thread deadlocks |
| [hance-2020-veribetrkv-storage-distributed.md](cases-databases-and-storage/hance-2020-veribetrkv-storage-distributed.md) | Travis Hance et al. (OSDI '20) | Reading Notes | VeriBetrKV: modeling single-node storage as a distributed "volatile memory + async disk" system with multi-layer transposed refinement |
| [vanlightly-2024-apache-iceberg-consistency.md](cases-databases-and-storage/vanlightly-2024-apache-iceberg-consistency.md) | Jack Vanlightly (2024) | Reading Notes | Apache Iceberg data-lake consistency model, MOR undelete anomaly, and ambiguous cross-boundary responsibility between catalog and engine |
| [vanbenschoten-2019-cockroachdb-parallel-commits-tla.md](cases-databases-and-storage/vanbenschoten-2019-cockroachdb-parallel-commits-tla.md) | Nathan VanBenschoten (2019) | Reading Notes | CockroachDB Parallel Commits `STAGING` state decoupled from externally observable `AckImpliesCommit` |
| [bornholt-2021-amazon-s3-shardstore.md](cases-databases-and-storage/bornholt-2021-amazon-s3-shardstore.md) | James Bornholt et al. (SOSP '21) | Full Reprint (CC BY-NC-ND 4.0, with figures) | Lightweight formal verification in practice on Amazon S3 ShardStore |
| [davis-2020-mongodb-extreme-modelling.md](cases-databases-and-storage/davis-2020-mongodb-extreme-modelling.md) | A. Jesse Jiryu Davis, Max Hirschhorn & Judah Schvimer (PVLDB 2020) | Full Reprint (CC BY-NC-ND 4.0, with figures) | Incremental modeling and evolution of MongoDB's replication protocol (eXtreme Modelling) |
| [schultz-2021-mongodb-raft-reconfig.md](cases-databases-and-storage/schultz-2021-mongodb-raft-reconfig.md) | William Schultz, Ian Dardik & Stavros Tripakis (2021/2022) | Reading Notes | Logless dynamic reconfiguration in `MongoRaftReconfig`: OSM/CSM decoupling and TLAPS proofs |

---

## 7. `cases-distributed-and-concurrency/`: Federation Protocols, Consensus, Cluster Coordination, and Concurrency

| File | Author & Year | Format | Key Takeaways |
|---|---|---|---|
| [jacob-2020-matrix-decomposition-sacmat.md](cases-distributed-and-concurrency/jacob-2020-matrix-decomposition-sacmat.md) | Florian Jacob, Luca Becker, Jan Grashöfer & Hannes Hartenstein (2020) | Reading Notes | LeABAC access control over finality-free TDAGs, State Resolution v2, and 4 real-world vulnerabilities |
| [jacob-2021-matrix-event-graph-crdt.md](cases-distributed-and-concurrency/jacob-2021-matrix-event-graph-crdt.md) | Florian Jacob, Carolin Beer, Norbert Henze & Hannes Hartenstein (2021) | Reading Notes | Matrix Event Graph (MEG) CRDT convergence, $n>f$ Byzantine tolerance, unicast gaps, and Markov analysis of DAG width |
| [matrix-2023-2025-hydra-state-resolution-and-e2ee.md](cases-distributed-and-concurrency/matrix-2023-2025-hydra-state-resolution-and-e2ee.md) | Matrix.org & Albrecht et al. (IEEE S&P 2023–2024 / 2025) | Reading Notes | Project Hydra (CVE-2025-49090 / MSC4297) and E2EE under untrusted servers (Nebuchadnezzar / DOGM) |
| [vanlightly-2024-verifying-kafka-transactions.md](cases-distributed-and-concurrency/vanlightly-2024-verifying-kafka-transactions.md) | Jack Vanlightly (2024) | Reading Notes | Five-part diary on verifying Kafka transactions: reverse-modeling PID/epoch fencing in TLA+ and FizzBee |
| [turner-welsch-2019-elasticsearch-cluster-coordination.md](cases-distributed-and-concurrency/turner-welsch-2019-elasticsearch-cluster-coordination.md) | David Turner & Yannick Welsch (2019) | Reading Notes | Elasticsearch 7.0 replacing Zen Discovery: single-rewritable-register `ZenWithTerms.tla` decoupling safety core from liveness layer |
| [helwer-2023-azure-dns-ringmaster-tla.md](cases-distributed-and-concurrency/helwer-2023-azure-dns-ringmaster-tla.md) | Andrew Helwer (2023) | Reading Notes | Modeling Azure DNS RingMaster by collapsing the Paxos substrate; a 12-step counterexample refutes a "harmless optimization" |
| [konnov-2024-zksync-chonkybft-quint.md](cases-distributed-and-concurrency/konnov-2024-zksync-chonkybft-quint.md) | Igor Konnov et al. (2024) | Reading Notes | ZKsync ChonkyBFT Quint abstraction table, guided model checking, and trimming a $10^{410}$-state message payload back into protocol design |
| [skarupke-2020-tla-real-world-glibc-bug.md](cases-distributed-and-concurrency/skarupke-2020-tla-real-world-glibc-bug.md) | Malte Skarupke (2020) | Reading Notes | Reducing a real glibc condition-variable lost-wakeup bug to TLA+ and refuting an ad-hoc patch |
| [wayne-2020-finding-goroutine-bugs-tla.md](cases-distributed-and-concurrency/wayne-2020-finding-goroutine-bugs-tla.md) | Hillel Wayne (2020) | Reading Notes | Reducing Go goroutines, `defer`, and buffered/unbuffered channels to PlusCal to catch a deadlock in 7 steps |
