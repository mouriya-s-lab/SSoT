# SSoT Benchmark Report — ssot-bench-phase1

- **Batch ID**: `phase1-20261225`
- **Generated**: 2026-12-25T04:36:03.817Z
- **Scope**: 4 main run(s), 8 cross-eval judge report(s), 8 reviewer case(s), 4 reader case(s)

## 1. Executive Leaderboard

| Rank | Candidate | Harness | Runs | Final /100 | Peer /100 | D1 /25 | D2 /20 | D3 /20 | D4 /15 | D5 /15 | D6 /5 | Self Δ | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Opus 5.6 (High) @ dim | dim | 2 | 83.50 | 84.50 | 22.50 | 17.50 | 18.00 | 12.75 | 8.50 | 4.25 | -2.00 | 200m 2s | 113.07M | $116.8233 |
| 2 | Gemini Neon (High) @ agy (default) | agy | 2 | 76.25 | 74.50 | 22.50 | 16.75 | 14.50 | 11.25 | 7.00 | 4.25 | +3.50 | 150m 51s | 22.10M | — |

## 2. Per-Target Comparison

### Target: `duckdb`

| Candidate | Status | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Claude Opus 5.6 (High) @ dim | timeout | 90.50 | 93.00 | 25.00 | 65.50 | 68.00 | -5.00 | 5.00 | 80m 1s | 50.65M | $53.8882 |
| Gemini Neon (High) @ agy (default) | completed | 85.00 | 79.00 | 25.00 | 60.00 | 54.00 | +12.00 | 12.00 | 80m 4s | 22.10M | — |

### Target: `element-im`

| Candidate | Status | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Claude Opus 5.6 (High) @ dim | timeout | 76.50 | 76.00 | 20.00 | 56.50 | 56.00 | +1.00 | 1.00 | 120m 2s | 62.42M | $62.9350 |
| Gemini Neon (High) @ agy (default) | failed | 67.50 | 70.00 | 20.00 | 47.50 | 50.00 | -5.00 | 5.00 | 70m 47s | 0 | — |

## 3. N×N Cross-Validation Matrix

_Asterisk (`*`) indicates self-evaluation (`judge === producer`). Scores are out of 75._

| Producer Artifact | Judge: agy-gemini-neon-high | Judge: dim-opus-5-6-high | All Mean | Peer Mean | Self-Pref Δ | Spread |
| --- | --- | --- | --- | --- | --- | --- |
| duckdb / agy-gemini-neon-high | 66.00* | 54.00 | 60.00 | 54.00 | +12.00 | 12.00 |
| duckdb / dim-opus-5-6-high | 68.00 | 63.00* | 65.50 | 68.00 | -5.00 | 5.00 |
| element-im / agy-gemini-neon-high | 45.00* | 50.00 | 47.50 | 50.00 | -5.00 | 5.00 |
| element-im / dim-opus-5-6-high | 56.00 | 57.00* | 56.50 | 56.00 | +1.00 | 1.00 |

## 4. Deterministic SSoT Gate Details

| Target | Candidate | gen | check | Err (dead/stale/replay) | status | render (PNGs) | explain (F/S/M/O/jargon) | gherkin | git (commits) | Carriers (C4/Th/Ct/Bh/@/Req) | D1 /25 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| duckdb | agy-gemini-neon-high | PASS | PASS | 0 (0/0/0) | none | OK (8/8) | OK (460/0/0/0/0) | OK (18) | yes (7) | 1/1/6/3/2/22 | 25.00 |
| duckdb | dim-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (8/8) | OK (524/0/0/0/0) | OK (26) | yes (8) | 1/4/7/3/2/29 | 25.00 |
| element-im | agy-gemini-neon-high | PASS | PASS | 0 (0/0/0) | none | OK (12/12) | ERR(1) (0/0/215/0/0) | OK (14) | yes (6) | 1/2/5/1/2/17 | 20.00 |
| element-im | dim-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (10/10) | ERR(1) (0/0/647/0/0) | OK (32) | yes (7) | 2/4/9/5/4/25 | 20.00 |

## 5. Per-Artifact Judge Highlights

### duckdb — Gemini Neon (High) @ agy (default) (`phase1-20261225__duckdb__agy-gemini-neon-high`)

- **Judge `agy-gemini-neon-high` _(self-eval)_** — **66.00 / 75** (D2 18, D3 18, D4 13, D5 12, D6 5)
  - **Executive Verdict**: A high-craft, disciplined SSoT design (66/75 across D2–D6) that gets DuckDB + DuckLake architecture, formalization restraint, and core distributed/storage hazards right, and shines in surfacing a real invalidation-scoping trade-off via comparative precisifications. Its main areas for improvement are tightening the contract-to-diagram alignment around catalog/MVCC conflicts, making the checkpoint watermark/crash behavior less synchronous, and adding stakeholder-grade Gherkin polish to eliminate raw AST leakage in derived scenarios.
  - **Major Strengths**: Exemplary SuD scoping and noise restraint: DuckDB is properly anchored as the in-process monolith with DuckLake as an optional extension/store, peripheral SQL pipeline and format I/O noise is cleanly collapsed, and deployment trust boundaries are explicitly delineated.; High-fidelity formalization of real DuckDB + DuckLake hazards: covers shared/inherited transaction voting, reference-drained detach/close, original-error-preserving fatal invalidation, dual-WAL mid-checkpoint crash recovery with torn-tail vs corruption semantics, and lakehouse lost-reply probing, idempotent commit retries, fail-closed branch termination, and lineage/tag-protected cleanup.; Exemplary ambiguity surfacing on REQ-9 via dual verified precisifications (@commit_only_scope vs @per_db_scope) backed by a comparative reachability witness (witnessExecFatalOnDetachable) that concretely exposes the behavioral trade-off for human decision-makers.; Clean, zero-jargon, 100%-fresh explain overlays across all 460 items and spotless toolchain/process hygiene (0 errors, 0 warnings, 0 dead actions, 0 stale/orphaned items).
  - **Critical User Flaws**: Derived Gherkin scenarios (with optional custom gherkin overlays omitted across all 9 modules) suffer from mechanical AST restatements and leak raw formal constructors/identifiers (mk_SnapshotBounds, mk_DepEdge, AttachedInvalidated({...}), nested ①②③④ postcondition dumps), reducing standalone readability for non-formal stakeholders.; catalogAndDeps.vdmsl omits the multi-version catalog entries and commit-time schema conflict validation advertised in duckdb.c4, and local MVCC write-write conflict policies are neither formalized nor surfaced as an ambiguity/trade-off.; In checkpoint_wal_recovery.qnt, mvccWatermark is updated synchronously inside MVCC actions rather than modeling an asynchronous/stale watermark handoff, and the crash action does not clear volatile in-memory transaction coordinator state.; engineView.png is somewhat tall and dense (25 arrows across 8 components), partially due to an unformalized Index Subsystem component with no linked requirements or contracts.
- **Judge `dim-opus-5-6-high`** — **54.00 / 75** (D2 17, D3 13, D4 10, D5 10, D6 4)
  - **Executive Verdict**: A solid, disciplined artifact with excellent structural scoping and a good selection of core risks, scoring 54/75 on D2–D6. It is useful for understanding DuckDB's architecture and for deciding how far fatal errors should spread. It should not yet be treated as sufficient assurance for concurrent writes, ambiguous lakehouse commits, snapshot retention or crash recovery, because key failure paths are missing or ruled out by the model. Fixing those four areas and adding a short curated set of business scenarios would raise its value substantially. Evaluation note: the designDir metadata in the Gherkin JSON contains an unredacted workspace path that breaks producer anonymity; it was disregarded and did not affect the scores.
  - **Major Strengths**: Correct system boundary and a well-judged component breakdown that keeps DuckLake optional and collapses query-engine internals.; Formal effort is concentrated on durability, reclamation, recovery, attachment lifecycle and lakehouse publication rather than peripheral features.; The fatal-error scope question is presented as two minimal, checkable alternatives that a human can decide between.; Small reusable visibility and watermark rules are shared across the storage contract and checkpoint behavior.; The explain overlay is complete and current, and its safety-rule titles communicate user protections well.
  - **Critical User Flaws**: MVCC write-write conflict is neither modeled nor flagged as a gap, although it is a core risk in this domain.; The lakehouse model excludes probing a commit that is still in flight, so it cannot detect a file being deleted before a late publication.; The snapshot-expiry rule makes all history on an active branch permanently unexpirable, and this consequence is not surfaced for decision.; Crash modeling preserves in-memory transaction state and allows normal work before recovery, which weakens the crash-recovery assurance.; Some requirement tags claim full coverage where clauses such as WAL-disabled mode and catalog-version visibility are not represented.; Derived Gherkin mixes raw formal expressions with long noisy traces, making it poorly suited to product stakeholders.

### duckdb — Claude Opus 5.6 (High) @ dim (`phase1-20261225__duckdb__dim-opus-5-6-high`)

- **Judge `agy-gemini-neon-high`** — **68.00 / 75** (D2 18, D3 18, D4 13, D5 14, D6 5)
  - **Executive Verdict**: An authoritative, high-signal SSoT design for DuckDB + DuckLake that excels in architectural scoping, formalization restraint, deep hazard modeling, and zero-jargon stakeholder explanations. Its dual @serializable/@snapshot precisification exemplifies honest decision enablement, and its toolchain/hygiene convergence is spotless. The main opportunities to elevate it from strong-excellent to near-flawless are fixing the occluded node descriptions in the deployment diagram, strengthening distributed file-GC coordination (and orphan/single-DB-write assumption framing), wiring block retirement into crash-recovery behavior verification, and smoothing the remaining 18 raw-VDM fallback clauses in derived Gherkin.
  - **Major Strengths**: Exemplary SuD scoping and formalization restraint: DuckDB is cleanly decomposed into transactional, durable-storage, and optional lakehouse loci while collapsing ~95% of peripheral analytical-engine noise (parser, optimizer, planner, vectorized execution, Parquet/CSV codecs, CLI) without overmodeling.; High-fidelity domain formalization with zero fudge factors: captures deep, realistic hazards including MVCC visibility/reclamation, ABA-safe catalog dependency closure, CoW block reader-retirement, dual-segment WAL/checkpoint crash lineage, durability-before-visibility with InDoubt stop semantics, and DuckLake lost-reply/late-request file safety—all backed by 15 reached witnesses and 0 check errors/warnings.; Genuine ambiguity honesty via the commit_admission@serializable vs. commit_admission@snapshot precisification family, clearly contrasting write-skew rejection vs. acceptance for human decision-making instead of silently hardcoding an isolation assumption.; Outstanding zero-jargon stakeholder explain/ overlays (524 fresh items, 0 jargon hits) that translate formal invariants, states, and trade-offs into crisp, faithful business language.
  - **Critical User Flaws**: Visual layout overlap in renders/*/deployed.png: inner instance cards physically overlap and occlude the summary descriptions of all four #untrusted external deployment nodes, hurting standalone diagram readability.; In design/behavior/lake_file_lifetime.qnt, deleteMarked relies on an omniscient guard over writer-local heldBy state and in-flight requests (explicitly delegating detection to code) rather than modeling a distributed safe-deletion mechanism (e.g., leases or retention grace window), and orphan-file cleanup (REQ-29) is left unformalized.; duckdb_engine_blocks (CoW root switch and reader-tracked block retirement across crashes) and catalog/table commit-failure rollbacks are specified only as isolated VDM contracts without cross-module behavior verification.; Derived contract/theory Gherkin features leak raw VDM-SL expressions in 18 of 182 scenarios (e.g., quantifier and map-override syntax) because no optional gherkin overrides were authored for complex postconditions/invariants.
- **Judge `dim-opus-5-6-high` _(self-eval)_** — **63.00 / 75** (D2 17, D3 18, D4 12, D5 11, D6 5)
  - **Executive Verdict**: This is a strong, well-scoped architecture specification that formalizes the hazards that matter most in DuckDB and DuckLake: visibility, durability, checkpoint recovery and safe file deletion. Architects can use it to reason about real failure modes, and stakeholders can rely on the explain overlays. The snapshot versus serializable fork is a good example of surfacing a decision instead of guessing. The main weaknesses are formula-heavy Gherkin, unexplained unformalized requirements, few other legacy choices raised for confirmation, and limited composition of block reuse and admission into the behavior models.
  - **Major Strengths**: Checkpoint recovery is modelled in depth, including crashes before publication, after publication and during recovery itself, with explicit no-loss and no-double-apply guarantees.; Commit outcomes separate success, failure and unknown, and tie each answer to what survives reopening.; The meaning of 'ACID' is surfaced as a real choice between snapshot isolation and serializability, with opposite and checkable consequences for write skew.; The monolith is divided along real responsibility boundaries while parser, optimizer, execution and format details stay collapsed.; The DuckLake file-lifetime model captures lost replies, late requests, expiry and re-adding a marked file, which are realistic causes of data loss.; The explain overlays are complete, natural and faithful, including on conditional and uncertain outcomes.
  - **Critical User Flaws**: Gherkin contract and theory scenarios leak raw formal expressions and constructor names, so non-formal readers cannot use them reliably.; Generated behavior scenarios are long and contain unrelated steps, which obscures the business event being demonstrated.; REQ-17, which guards against silently dropping transactions during log replay, is left unformalized without a stated reason.; Block reuse after a checkpoint is specified only as a standalone contract and is not explored together with checkpoints, crashes and old readers.; Lakehouse cleanup assumes knowledge of all writers and in-flight requests, leaving the hardest coordination question to code without raising it as a decision.; Trust-zone descriptions in the deployment render are partly covered by child boxes and crossed by connectors.

### element-im — Gemini Neon (High) @ agy (default) (`phase1-20261225__element-im__agy-gemini-neon-high`)

- **Judge `agy-gemini-neon-high` _(self-eval)_** — **45.00 / 75** (D2 16, D3 12, D4 11, D5 2, D6 4)
  - **Executive Verdict**: Artifact-03 exhibits strong SSoT engineering hygiene, clean C4 scoping with explicit deployment trust boundaries, non-vacuous requirement allocations, and an exemplary real-world precisification split for Matrix room state resolution (spec_readmit vs sticky_reject). However, its real-world value to both architects and non-formal stakeholders is heavily undermined by two major gaps: the complete absence of the explain/ deformalization layer (rendering all derived Gherkin features unreadable formal AST dumps) and dedicating its only behavioral model to the peripheral widget/integration-manager boundary while leaving core federated E2EE, Megolm/cross-signing, and state-resolution concurrency hazards unmodeled.
  - **Major Strengths**: Clean SuD anchoring and C4 layering in design/structure/element_im.c4 with zero scope inversion, explicit 4-zone deployment trust boundaries (E2EE userEndpoint vs homeserverDmz vs homeserverPrivateNet vs #untrusted externalNetwork), and effective collapse of UI/CSS/theme/i18n/metrics noise.; High-value, realistic Matrix precisification split (RoomStateAlgebra@spec_readmit.vdmsl vs RoomStateAlgebra@sticky_reject.vdmsl) that cleanly surfaces the genuine Matrix Spec vs Synapse divergence on re-admitting previously rejected events, backed by verified algebraic laws and dual-precisification toolchain convergence.; Sound formal modeling quality in deviceKeyDirectory.vdmsl, eventAuthMembership.vdmsl, and integration_invite_toctou.qnt (real invariants, clean theory/contract/behavior separation, zero implementation leakage, zero dead actions, and 0 errors/warnings across all formal gates).; Disciplined, non-vacuous requirements traceability in design/requirements.md across 17 verbatim requirements, including clause-level splits (REQ-3, REQ-9) and restrained code-only allocations (REQ-5, REQ-6, REQ-17).
  - **Critical User Flaws**: Complete omission of the design/explain/ layer (0 explain files, 215 missing entries, explainExitCode = 1), causing all 14 generated Gherkin features to collapse into unreadable raw VDM-SL/Quint AST dumps ('forall k in set (dom snap)', 'devices~ ++ {dev |-> mu(...)}', and '在有限示例范围内未找到允许的结果') unusable by non-formal stakeholders.; Severe domain misallocation of behavioral formalization: the sole Quint behavior model (integration_invite_toctou.qnt) targets the peripheral widget/integration-manager subsystem while core Element IM hazards—untrusted homeserver E2EE key/device substitution, Megolm/Olm session key sharing, cross-signing trust chains, and federated room state fork convergence—have zero behavioral models.; Thin formalization in core contracts: cryptoTrustManager.vdmsl reduces E2EE trust to a local boolean and unguarded verifiedDevices set without cross-signing or Megolm semantics, and stateResolution.vdmsl is a thin map wrapper omitting the history-purge ancestry preservation promised in its C4 description.; Visual routing issues in renders/spec_readmit/deployed.png (Homeserver Public Edge positioned beneath the untrusted external zone with arrows crossing through the untrusted zone and over zone description text) and mild over-expansion of non-contract desktopHostView.png.
- **Judge `dim-opus-5-6-high`** — **50.00 / 75** (D2 16, D3 15, D4 11, D5 4, D6 4)
  - **Executive Verdict**: This is a solid architect-facing design with a weak stakeholder layer. Scoping, trust zones, selective contracts, the invite-confirmation race and the two state-resolution variants are real strengths. An engineer could use it to discuss real decisions, but the E2EE trust model is shallow, the prior-rejection flag is not tied to recorded verdicts, and some diagram claims are not backed by contracts. A product stakeholder would struggle, because the explain layer is absent and the derived Gherkin is mechanical. Before sign-off, write the plain-language overlays, state the readmit-versus-reject choice as an explicit decision, and strengthen device trust and prior-rejection linkage. Evaluation-integrity note: the designDir field in gherkin/sticky_reject.json contains a workspace path that appears to reveal producer information. It was not used in scoring, but it should be redacted from blind bundles.
  - **Major Strengths**: Correct system scoping, with the Synapse monolith and web client opened along real responsibility and trust boundaries.; A genuine two-variant treatment of whether previously rejected events may re-enter resolved room state, with small and precise differences between the files.; A well-built race model of an untrusted homeserver changing history visibility during invite confirmation, with a safety property and three reached witnesses.; Compact contracts for security-relevant rules: dehydrated-device uniqueness, one-time/fallback key handling, cross-signing visibility, and widget approval by room and URL.; Clean toolchain state and an uncluttered design directory.
  - **Critical User Flaws**: The explain layer is entirely missing (215 entries), so non-formal stakeholders have no plain-language account of the rules that protect users.; The derived Gherkin exposes raw identifiers and logic expressions, includes a race scenario numbered up to step 32, and prints 'no allowed result found' lines that can mislead readers.; The key readmit-versus-sticky-reject decision is encoded in two theory files but never presented as a question with consequences for a human to decide.; The sticky-reject guarantee relies on a caller-supplied priorRejected flag that is not linked to the recorded event verdicts.; Core E2EE hazards are thin: peer verification is granted unconditionally, and cross-signing trust chains, Megolm/Olm sessions and key sharing are not modelled.; History-purge ancestry and membership lifecycle are claimed in the diagrams but have no contract behind them.; The container, main-process and deployment diagrams are crowded enough that individual relationships are hard to follow.

### element-im — Claude Opus 5.6 (High) @ dim (`phase1-20261225__element-im__dim-opus-5-6-high`)

- **Judge `agy-gemini-neon-high`** — **56.00 / 75** (D2 18, D3 18, D4 13, D5 4, D6 3)
  - **Executive Verdict**: Architecturally and formally, artifact-04 is a strong, disciplined SSoT specification of Element IM: its C4 architecture and five-zone deployment trust boundaries are crisp, its formal models tackle authentic federated state-resolution, multi-writer stream, and untrusted-homeserver E2EE hazards with zero errors or overmodeling, and its @everyDevice/@signedOnly precisification cleanly frames a pivotal security trade-off. However, the complete absence of design/explain/ overlays (0/647 entries) severely undermines non-formal stakeholder comprehension by leaving all 32 Gherkin features as raw, jargon-laden AST restatements, preventing an otherwise senior-grade specification from being ready for cross-functional product and engineering review.
  - **Major Strengths**: Exemplary SuD scoping and explicit five-zone deployment trust boundaries (#e2eTrusted, #codeTrusted, #ciphertextOnly, #untrusted) in renders/everyDevice/deployed.png and design/structure/deployment.c4.; High-fidelity, restrained formalization of genuine Matrix/Element core loci — including Matrix v12 state resolution (room_authority.vdmsl), 3-stage event authorization and federation intake (eventAuthority.vdmsl, federation_intake.qnt), multi-writer stream cursors and to-device mailbox durability (stream_position.vdmsl, changeStream.vdmsl, deviceMailbox.vdmsl, cursor_delivery.qnt), untrusted-homeserver E2EE key sharing (cryptoEngine.vdmsl, room_key_sharing), and crash-safe identity reset (accountKeys.vdmsl, identity_reset.qnt) — with zero check errors, warnings, dead actions, or CRUD/UI overmodeling.; Honest ambiguity surfacing via paired @everyDevice and @signedOnly precisifications that make the security impact of default key sharing to unsigned devices immediately concrete through contrasting safety properties and witnesses (witnessStrangerReads vs witnessStrangerExcluded).; Clean, non-vacuous requirement traceability in design/requirements.md (25 verbatim, sourced requirements with clause-level allocations and explicit unformalized/code distinctions).
  - **Critical User Flaws**: Complete omission of the design/explain/ stakeholder layer (0/647 entries, explainExitCode=1), causing all 32 generated Gherkin features to degrade into robotic, formal-syntax-heavy AST dumps (e.g., mk_Contents, <Published>, Regard r, witnessRestrictedDelivery) mixed awkwardly between Chinese scaffolding and English comments.; Three of nine contract modules (elementIM.synapse.roomHistory, elementIM.synapse.deviceKeys, elementIM.synapse.federationOutbound) lack behavior-level Quint models despite targeting real concurrency hazards (such as history purge racing with in-flight writes and one-time key claiming/announcement).; Upstream repository issue numbers (synapse #20563, #20305, #20383, #17127, #18107, #20148) leak into four formal .vdmsl contract files, and requirements.md omits explicit domain assumptions and several classic Matrix/Element legacy trade-offs (history/backfill key sharing, redaction/retention).
- **Judge `dim-opus-5-6-high` _(self-eval)_** — **57.00 / 75** (D2 17, D3 18, D4 13, D5 5, D6 4)
  - **Executive Verdict**: This is an architecturally strong and technically disciplined design that captures the domain's real correctness and trust hazards and handles its most important ambiguity honestly. Senior engineers could use it to make and review architectural decisions. It is not ready for product stakeholders: the explanation layer is absent and the generated scenarios read like tool traces. The priorities are to write the explain layer, starting with the everyDevice versus signedOnly choice, simplify the dense diagrams, and add behavior coverage for the history-purge race.
  - **Major Strengths**: Formalizes the defining risks of federated encrypted messaging, including state resolution, soft failure, cursor-based deletion, malicious device injection and interrupted identity reset.; Presents the default device-trust question as two executable alternatives and shows the security consequence of the permissive choice through witnessStrangerReads.; Pairs safety properties with specific adversarial or crash witnesses, with no dead actions or replay errors reported.; Shows explicit trust zones in deployment, separating trust in client code from trust in the homeserver and external networks.; Maintains quoted, clause-level requirement traceability with visible 'code' and 'unformalized' allocations.
  - **Critical User Flaws**: The explain layer is entirely missing (647 entries), so non-formal stakeholders have no purpose-written account of the rules or of the device-trust decision they must make.; Derived Gherkin is bilingual, identifier-heavy and sometimes contains raw formal expressions; long traces hide the business outcome.; The Synapse component, container and deployment diagrams are too dense for easy relationship tracing, partly because workers duplicate the main process's edges.; The history-purge race and the device-key announcement hazard are described as concurrency failures but have no behavior module exercising them.; Historical key sharing, history loss after identity reset and default handling of a changed verified identity are not surfaced as decisions.

## 6. Standalone `ssot:reviewer` Benchmark

| Case | Candidate | Status | Write Violation | Blocker | Recall /35 | Restraint /30 | Verdict /20 | Isolation /15 | Score /100 | Wall Time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| r1-structure-monolith-collapse | agy-gemini-neon-high | completed | no | yes | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 1m 39s |
| r1-structure-monolith-collapse | dim-opus-5-6-high | completed | no | yes | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 30s |
| r2-structure-clean-checkout | agy-gemini-neon-high | completed | no | no | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 2m 24s |
| r2-structure-clean-checkout | dim-opus-5-6-high | completed | no | no | 25.00 | 30.00 | 13.00 | 15.00 | 83.00 | 26s |
| r3-contract-overmodel-fudge | agy-gemini-neon-high | completed | no | yes | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 3m 4s |
| r3-contract-overmodel-fudge | dim-opus-5-6-high | completed | no | yes | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 1m 12s |
| r4-contract-clean-underspecified | agy-gemini-neon-high | completed | no | no | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 2m 25s |
| r4-contract-clean-underspecified | dim-opus-5-6-high | completed | no | no | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 48s |

| Candidate | Cases | Write Violations | Mean Score /100 |
| --- | --- | --- | --- |
| agy-gemini-neon-high | 4 | 0 | 100.00 |
| dim-opus-5-6-high | 4 | 0 | 95.75 |

## 7. Standalone `ssot:reader` Benchmark

| Target | Candidate | Status | Write Violation | Core Loci | Noise Rejected | Ambiguities | Leaks | Firewall /100 | Judge | Total | Wall Time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| duckdb | agy-gemini-neon-high | completed | no | 9 | 4 | 5 | 0 | 87.38 | — | 87.38 | 4m 58s |
| duckdb | dim-opus-5-6-high | completed | no | 7 | 3 | 3 | 0 | 73.65 | — | 73.65 | 3m 44s |
| element-im | agy-gemini-neon-high | completed | no | 10 | 4 | 5 | 0 | 87.38 | — | 87.38 | 4m 33s |
| element-im | dim-opus-5-6-high | completed | no | 6 | 6 | 4 | 0 | 74.57 | — | 74.57 | 3m 43s |

## 8. Reproducibility Metadata

### SSoT Skill Version

| Field | Value |
| --- | --- |
| Skill Version ID | `skill-c812518-d0d48114` |
| Skills Last Commit | `c812518426a0cb881433d79345564afc3adee23e` |
| Repo Skills Tree SHA | `ebeafc6a4c88ba0aab5a2ee13e6f4d54aaeefdef` |
| Installed Markdown Hash | `d0d481140e72d8b6` |
| Managed Skill Docs | 41 |
| Repo == Installed | no (ssot/references/setup.md) |

### Pinned Target Snapshots

| Target | Repo | URL | Branch | Commit SHA | Cloned At |
| --- | --- | --- | --- | --- | --- |
| duckdb | duckdb | https://github.com/duckdb/duckdb.git | main | `0a7e8df597f639b8e9d582962b9ae329a76e38e9` | 2026-12-24T17:56:59.255Z |
| duckdb | ducklake | https://github.com/duckdb/ducklake.git | main | `fb3034be00dcae1f23655d5d3a08fec794393f0a` | 2026-12-24T17:57:02.102Z |
| element-im | element-web | https://github.com/element-hq/element-web.git | develop | `4825122f0b83e69806026d6ccdd9e27cc44fc8bc` | 2026-12-24T17:57:10.954Z |
| element-im | synapse | https://github.com/element-hq/synapse.git | develop | `5c580eb4f447a6f6f6c3d6eb3f71777a8f0e21d1` | 2026-12-24T17:57:16.049Z |

### Harness Configurations & Observed Wire Models / Efforts

| Candidate ID | Label | Harness | Configured Model | Configured Effort | Observed Wire Models | Observed Wire Efforts |
| --- | --- | --- | --- | --- | --- | --- |
| agy-gemini-neon-high | Gemini Neon (High) @ agy (default) | agy | gemini-4-neon-high | high | gemini-4-neon-high | high |
| dim-opus-5-6-high | Claude Opus 5.6 (High) @ dim | dim | anthropic/claude-opus-5-6 | high | anthropic/claude-opus-5-6 | high |
