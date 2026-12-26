# SSoT Benchmark Report — ssot-bench-phase1

- **Batch ID**: `phase1-20261225`
- **Generated**: 2026-12-25T16:24:08.835Z
- **Scope**: 4 main run(s), 8 cross-eval judge report(s), 8 reviewer case(s), 4 reader case(s)

## 1. Executive Leaderboard

| Rank | Candidate | Harness | Runs | Final /100 | Peer /100 | D1 /25 | D2 /20 | D3 /20 | D4 /15 | D5 /15 | D6 /5 | Self Δ | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Opus 5.6 (High) @ dim | dim | 2 | 84.50 | 85.50 | 22.50 | 18.00 | 18.50 | 12.75 | 8.25 | 4.50 | -2.00 | 200m 2s | 113.07M | $116.8233 |
| 2 | Gemini Neon (High) @ agy (default) | agy | 2 | 77.00 | 75.00 | 22.50 | 16.75 | 15.25 | 11.00 | 7.00 | 4.50 | +4.00 | 150m 51s | 22.10M | — |

## 2. Per-Target Comparison

### Target: `duckdb`

| Candidate | Status | Machine | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Claude Opus 5.6 (High) @ dim | timeout | — | 91.50 | 94.00 | 25.00 | 66.50 | 69.00 | -5.00 | 5.00 | 80m 1s | 50.65M | $53.8882 |
| Gemini Neon (High) @ agy (default) | completed | — | 85.50 | 81.00 | 25.00 | 60.50 | 56.00 | +9.00 | 9.00 | 80m 4s | 22.10M | — |

### Target: `element-im`

| Candidate | Status | Machine | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Claude Opus 5.6 (High) @ dim | timeout | — | 77.50 | 77.00 | 20.00 | 57.50 | 57.00 | +1.00 | 1.00 | 120m 2s | 62.42M | $62.9350 |
| Gemini Neon (High) @ agy (default) | failed | — | 68.50 | 69.00 | 20.00 | 48.50 | 49.00 | -1.00 | 1.00 | 70m 47s | 0 | — |

## 3. N×N Cross-Validation Matrix

_Asterisk (`*`) indicates self-evaluation (`judge === producer`). Scores are out of 75._

| Producer Artifact | Judge: agy-gemini-neon-high | Judge: dim-opus-5-6-high | All Mean | Peer Mean | Self-Pref Δ | Spread |
| --- | --- | --- | --- | --- | --- | --- |
| duckdb / agy-gemini-neon-high | 65.00* | 56.00 | 60.50 | 56.00 | +9.00 | 9.00 |
| duckdb / dim-opus-5-6-high | 69.00 | 64.00* | 66.50 | 69.00 | -5.00 | 5.00 |
| element-im / agy-gemini-neon-high | 48.00* | 49.00 | 48.50 | 49.00 | -1.00 | 1.00 |
| element-im / dim-opus-5-6-high | 57.00 | 58.00* | 57.50 | 57.00 | +1.00 | 1.00 |

## 4. Deterministic SSoT Gate Details

| Target | Candidate | gen | check | Err (dead/stale/replay) | status | render (PNGs) | explain (F/S/M/O/jargon) | gherkin | git (commits) | Carriers (C4/Th/Ct/Bh/@/Req) | D1 /25 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| duckdb | agy-gemini-neon-high | PASS | PASS | 0 (0/0/0) | none | OK (8/8) | OK (460/0/0/0/0) | OK (18) | yes (7) | 1/1/6/3/2/22 | 25.00 |
| duckdb | dim-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (8/8) | OK (524/0/0/0/0) | OK (26) | yes (8) | 1/4/7/3/2/29 | 25.00 |
| element-im | agy-gemini-neon-high | PASS | PASS | 0 (0/0/0) | none | OK (12/12) | ERR(1) (0/0/215/0/0) | OK (14) | yes (6) | 1/2/5/1/2/17 | 20.00 |
| element-im | dim-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (10/10) | ERR(1) (0/0/647/0/0) | OK (32) | yes (7) | 2/4/9/5/4/25 | 20.00 |

## 5. Per-Artifact Judge Highlights

### duckdb — Gemini Neon (High) @ agy (default) (`phase1-20261225__duckdb__agy-gemini-neon-high`)

- **Judge `agy-gemini-neon-high` _(self-eval)_** — **65.00 / 75** (D2 18, D3 17, D4 12, D5 13, D6 5)
  - **Executive Verdict**: A highly disciplined, architecturally sound, and stakeholder-accessible SSoT model of DuckDB + DuckLake (65/75 across D2–D6) that excels in SuD scoping, formalization restraint, cross-contract hazard fidelity, zero-jargon explain overlays, and process hygiene; its main room for improvement lies in closing local MVCC/catalog-version conflict gaps, addressing two partially traced requirement clauses (WAL-disabled mode and catalog version isolation), smoothing engineView arrow flow, and polishing derived VDM Gherkin scenarios.
  - **Major Strengths**: Exemplary SuD scoping and peripheral-noise restraint: DuckDB is cleanly centered with explicit #untrusted deployment boundaries, while parser/binder/optimizer/executor/Parquet/CSV/extension details stay collapsed and unformalized.; High-signal, closed-loop formalization across three layers: shared mvcc_visibility theory laws reused by contracts and behaviors, plus three multi-participant Quint behavior models with 18 reachability witnesses, 0 dead actions, and zero fudge factors or implementation leakage.; Genuine, end-to-end verified precisification fork (commit_only_scope vs per_db_scope) on REQ-9 fatal error escalation, making a real architectural trade-off concrete across VDM, Quint witnesses, explain overlays, and Gherkin outputs.; Complete, fresh, zero-jargon stakeholder explain layer (460/460 fresh items, 0 jargon hits) and spotless SSoT toolchain/process hygiene (0 errors, 0 warnings, clean .gen/ convergence).
  - **Critical User Flaws**: Multi-Version Catalog contract (duckdb_engine_catalogAndDeps) is noticeably thinner than its C4 description promises: it models only flat same-catalog dependencies and single-level ownership without catalog multi-versioning, drops, or commit-time DDL conflict validation, and local MVCC write-write conflicts are unmodeled.; Traceability and ambiguity coverage gaps: REQ-17's WAL-disabled mode and REQ-14's newer-catalog-version clause are allocated to formal carriers yet omitted from contracts/behaviors; only REQ-9 surfaces a formal precisification while other domain-typical trade-offs (write-write conflict, checkpoint/GC policy) are absent; and checkpoint_wal_recovery.qnt does not abort active in-memory transactions on crash or explicitly return the read-only recovered commit view.; Derived VDM Gherkin scenarios leak raw formal variable/field identifiers (obj, k, e, dependent, target) and awkward nested AST translations because optional custom Gherkin explain entries (9 total) were not authored, and engineView.png has a tall, dense arrow layout with upward feedback loops from Query & Extensions to Core Engine.
- **Judge `dim-opus-5-6-high`** — **56.00 / 75** (D2 17, D3 15, D4 10, D5 9, D6 5)
  - **Executive Verdict**: This is a strong, well-scoped architectural design with relevant hazards, disciplined restraint and one well-presented decision for humans. It is useful for architecture review, but its recovery and lakehouse safety claims should not be treated as complete: crash state loss, late commit publication and write or catalog conflicts are missing or idealized. Non-formal stakeholders can rely on the diagrams and explain text, while the Gherkin needs substantial simplification.
  - **Major Strengths**: Correct system scoping with a useful coarse expansion of the DuckDB monolith; query processing, codecs and extensions stay collapsed.; Strong hazard selection across snapshot durability, block reclamation, dual-WAL recovery, attach/detach draining and lakehouse commit ambiguity.; A real human decision about fatal-error scope is presented as two complete, minimal and clearly explained alternatives.; Compact shared visibility and watermark rules are reused by contracts and behavior models instead of being duplicated.; Clean toolchain state, with full explain coverage and replayed scenarios for all three behavior models.
  - **Critical User Flaws**: The lakehouse model never lets a client probe while its commit is still pending, so it does not test the case where 'not published' is followed by a late publication and file cleanup.; The crash model preserves in-memory transactions and allows normal work before recovery, which weakens confidence in the crash-recovery claims.; Write-write conflicts, catalog versions and commit-time schema conflicts are not modeled, despite being central to this domain and partly claimed in the C4 descriptions.; Some requirement allocations overstate coverage, notably REQ-17's disabled-WAL mode and REQ-14's catalog-version clause.; The Gherkin output exposes formulas and internal identifiers, and its long random traces bury the business outcome.; The engine component diagram is dense enough that several relationships are difficult to follow without the source.

### duckdb — Claude Opus 5.6 (High) @ dim (`phase1-20261225__duckdb__dim-opus-5-6-high`)

- **Judge `agy-gemini-neon-high`** — **69.00 / 75** (D2 19, D3 18, D4 13, D5 14, D6 5)
  - **Executive Verdict**: A high-craft, well-restrained SSoT design for DuckDB + DuckLake that nails architectural scoping, core MVCC/WAL/checkpoint/lakehouse hazard modeling, dual-precisification ambiguity honesty (`@snapshot` vs `@serializable`), and zero-jargon stakeholder explanations; its main areas to polish are replacing the clairvoyant maintainer guard in `lake_file_lifetime.qnt` with an explicit coordination mechanism, fixing `#untrusted` host description occlusion in `deployed.png`, and enriching `requirements.md` with explicit WRSPM rationale for unformalized trade-offs.
  - **Major Strengths**: Exemplary monolith-plus-lakehouse C4 architecture: anchors DuckDB cleanly with zero scope inversion, collapses SQL execution/codec noise into coarse components, and draws explicit `#untrusted` deployment trust boundaries around external and lakehouse hosts.; High-signal, restrained formalization: 4 pure theory algebras, 7 focused `#contract` modules, and 3 closed-loop crash/async behavior models (`checkpoint_recovery`, `commit_visibility`, `lake_file_lifetime`) verified by 15 reachability witnesses and 243 QuickCheck POs with zero implementation leakage.; Genuine ambiguity surfacing on `REQ-18`: cleanly forks `commit_admission@snapshot` vs `commit_admission@serializable` as two passing, explain-backed precisifications that let human stakeholders decide on write-skew tolerance.; Outstanding zero-jargon stakeholder prose across all 14 `design/explain/` files (524/524 fresh, 0 jargon hits) and behavior Gherkin traces that faithfully convey subtle distributed durability and recovery guarantees in natural business language.
  - **Critical User Flaws**: Clairvoyant coordination guard in `design/behavior/lake_file_lifetime.qnt:deleteMarked`: the maintainer reads writer-local memory (`heldBy(w)`) and in-flight network `requests` directly rather than modeling a catalog-mediated guard, masking the distributed REQ-28 concurrent file-reuse vs. deletion race.; Visual text occlusion in `renders/*/deployed.png`: the multi-line descriptions of all four `#untrusted` deployment nodes (`Third-Party File Host`, `Partner Database Host`, `Catalog Database Host`, `Object Storage`) are overlapped by their nested element cards.; Terse `design/requirements.md`: lacks WRSPM domain assumptions, explicit `determined`/`underspecified`/`vague` labels, cross-references to the `REQ-18` precisification fork, and decision rationale for `unformalized` legacy trade-offs (`REQ-17` corrupt WAL, `REQ-19` single-DB write scope, `REQ-29` orphan-file GC policy).; Raw VDM-SL syntax (`forall`, `in set`, `dom`, `~`, `++`, `|->`) leaks into auto-derived negative and type-invariant Gherkin `Then` steps for several contracts and theories, reducing standalone Gherkin readability for non-formal stakeholders.
- **Judge `dim-opus-5-6-high` _(self-eval)_** — **64.00 / 75** (D2 18, D3 18, D4 12, D5 11, D6 5)
  - **Executive Verdict**: A strong, disciplined design artifact that identifies the right DuckDB and DuckLake risks and models them with notable restraint. The architecture views and explain overlays make the main guarantees understandable, and the isolation-level choice is genuinely ready for a human decision. It falls short of excellent on stakeholder delivery because the derived Gherkin is mechanical and sometimes exposes formal syntax. It should also justify its unformalized data-loss requirements, surface more policy trade-offs and compose the full commit path across modules.
  - **Major Strengths**: Well-targeted crash modelling: checkpoint publication, log retirement, merging and repeated recovery crashes are checked against confirmed-commit survival and no double application.; Honest commit outcomes: success, failure and unknown are distinct, and a failure is reported only after the commit has been removed from the log.; The snapshot-isolation versus serializability choice is presented as two executable alternatives with opposite write-skew results and a plain-language explanation.; The C4 model opens the monolith along real responsibility boundaries while keeping parser, optimizer, formats and connectors collapsed.; The DuckLake model covers lost replies, late requests and re-added files, which are realistic causes of deleting live data.
  - **Critical User Flaws**: Gherkin leaks raw formal expressions and relies on placeholder preconditions and trivial empty-data examples, so much of it is unsuitable for non-formal review.; REQ-17 (replay failure silently dropping transactions) and REQ-29 (orphan files) are marked `unformalized` without a reason or a visible decision prompt.; Only the isolation level is offered as an open decision; policies such as stopping the database on an in-doubt force are fixed without presenting alternatives.; No behavior composes row storage, catalog, block ownership, ledger and WAL, so end-to-end atomicity of a failed commit rests on separate contracts.; In the deployment diagram, child nodes cover parts of the untrusted-host descriptions, hiding trust-boundary explanations.

### element-im — Gemini Neon (High) @ agy (default) (`phase1-20261225__element-im__agy-gemini-neon-high`)

- **Judge `agy-gemini-neon-high` _(self-eval)_** — **48.00 / 75** (D2 16, D3 14, D4 11, D5 3, D6 4)
  - **Executive Verdict**: Technically disciplined and architecturally sound at the formal core—with clean SuD scoping, zero implementation leakage, a genuine Matrix-spec vs Synapse sticky-reject precisification fork, and a clean toolchain pass—but severely undermined for real-world product/engineering adoption by a completely absent `explain/` deformalization layer (leaving Gherkin full of raw VDM/Quint syntax) and thin coverage of core E2EE/federation concurrency hazards.
  - **Major Strengths**: Clean, zero-inversion C4 architecture separating client E2EE endpoints, public reverse-proxy DMZ, private Synapse network (explicitly untrusted for E2EE plaintext), and untrusted federated/external networks while keeping UI/CSS/i18n/metrics/admin noise collapsed.; High-value, domain-authentic precisification fork (`RoomStateAlgebra@spec_readmit.vdmsl` vs `RoomStateAlgebra@sticky_reject.vdmsl`) surfacing the real Matrix spec vs Synapse sticky-reject room state resolution divergence with verified algebraic laws.; Strong, leakage-free formalization in `deviceKeyDirectory.vdmsl` (single dehydrated device invariant, revocation, per-algorithm OTK vs persistent fallback keys, cross-signing visibility) and `integration_invite_toctou.qnt` (closed-loop untrusted-homeserver TOCTOU model with 0 dead actions and full outcome coverage).; Disciplined, non-vacuous requirement allocation across all 17 REQs (including partial splits on REQ-3 and REQ-9) and spotless formal toolchain verification (`PASS`, 0 errors, 0 warnings, clean `.gen/` convergence).
  - **Critical User Flaws**: Complete absence of the `design/explain/` stakeholder layer (0/215 entries, `explainExitCode: 1`), causing all 14 derived Gherkin features to degrade into raw VDM-SL/Quint AST dumps and failed example-synthesis placeholders unusable by non-formal stakeholders.; Core E2EE and federation formalization is uneven: `cryptoTrustManager.vdmsl` lacks Megolm/Olm and cross-signing trust-chain semantics, `stateResolution.vdmsl` and `eventAuthMembership.vdmsl` omit responsibilities promised in their C4 descriptions, and no Quint behavior model covers core federated state-fork or E2EE key/revocation concurrency hazards.; `design/requirements.md` omits determinacy classifications (`determined`/`underspecified`/`vague`), domain assumptions, and any stakeholder-visible framing of the `@spec_readmit` vs `@sticky_reject` architectural trade-off.; Dense arrow crossings and label truncation in `elementImView.png` and `webAppView.png`, plus an arrow-over-text overlap and awkward DMZ-below-untrusted placement in `deployed.png`, reduce standalone diagram clarity.
- **Judge `dim-opus-5-6-high`** — **49.00 / 75** (D2 16, D3 15, D4 11, D5 3, D6 4)
  - **Executive Verdict**: This is a solid architect-facing design with correct scope, restrained formalization, a well-modeled invite race and one valuable explicit legacy decision. Its core rejection and E2EE trust rules need tighter links to recorded state and fuller lifecycle coverage. It is not ready for product stakeholders, because the explain layer is absent and the generated Gherkin is technical and sometimes misleading.
  - **Major Strengths**: Correct system scope across client and homeserver, with core trust and federation components separated from collapsed peripheral services.; The spec_readmit and sticky_reject variants expose a real Matrix-versus-Synapse conflict instead of silently picking one behavior.; The invite model captures a concrete untrusted-homeserver race, with a meaningful safety rule and reachable success, reconfirm and rejection outcomes.; Formalization is restrained: five contracts, one shared theory and one behavior model, with operational requirements left to structure or code.; Device key custody rules clearly cover single-use key claiming, fallback reuse, replacement of dehydrated devices and cross-signing visibility.
  - **Critical User Flaws**: There is no explain layer: all 215 expected entries are missing, so non-formal stakeholders have no usable plain-language account.; Derived Gherkin exposes raw formal expressions and internal names, and some normal-behavior scenarios report that no allowed result was found.; The sticky-reject variant relies on a caller-supplied `priorRejected` flag that is not connected to the event verdicts the system records.; The re-admission decision is visible only in the theory variants; requirements.md does not flag it, explain its impact or ask for a choice.; E2EE coverage is thin: there is no cross-signing trust derivation, message-key sharing or rotation, or reset of session verification.; The container, homeserver and deployment diagrams are dense enough that individual relationships are hard to trace.

### element-im — Claude Opus 5.6 (High) @ dim (`phase1-20261225__element-im__dim-opus-5-6-high`)

- **Judge `agy-gemini-neon-high`** — **57.00 / 75** (D2 18, D3 19, D4 13, D5 3, D6 4)
  - **Executive Verdict**: Architecturally and formally elite, but severely unfinished for non-formal stakeholders. As a senior architect's specification, artifact-04 is outstanding: its C4 trust boundaries, Matrix State Resolution v2 algebra, multi-writer stream watermarks, adversarial E2EE key-sharing models, and @everyDevice/@signedOnly precisification family demonstrate rare formal rigor and selective restraint. However, the complete absence of design/explain/ (647 missing items) leaves the Gherkin layer stuck in raw, identifier-heavy AST dumps, failing the non-formal stakeholder comprehension bar until the outbound presentation pass is completed.
  - **Major Strengths**: Deep, authentic formalization of core Matrix/Element architectural hazards—including Room Version 12 / State Resolution v2, multi-writer Synapse stream positions, adversarial homeserver E2EE key-sharing races, and crash-safe account identity reset—with zero fudge factors and zero implementation leakage.; Exemplary ambiguity honesty via a verified dual-layer @everyDevice vs @signedOnly precisification family spanning both VDM-SL theory and Quint behavior, surfacing concrete contrasting reachability witnesses (witnessStrangerReads vs witnessStrangerExcluded) for human decision-making.; Crisp SuD scoping and standout deployment trust-boundary modeling (#e2eTrusted, #codeTrusted, #ciphertextOnly, #untrusted) in renders/everyDevice/deployed.png, paired with disciplined restraint that keeps peripheral UI, media, notifications, and crypto primitives unformalized.; Full deterministic convergence across both precisifications (0 check errors, 0 warnings, 0 dead actions, 0 replay errors, 0 stale .gen artifacts) and clean 25-item source-cited requirements traceability with zero vacuous tagging.
  - **Critical User Flaws**: Complete omission of the design/explain/ stakeholder overlay layer (0 explain files, 647 missing required entries, explainExitCode=1), leaving non-formal product and engineering stakeholders without a deformalized explanation of the formal models.; All 32 Gherkin features in gherkin/{everyDevice,signedOnly}.json fall back to raw machine-derived AST dumps filled with formal identifiers, VDM/Quint syntax tokens (<Published>, Nil, record literals), and awkward bilingual restatements.; Two concurrency-sensitive server contracts (elementIM.synapse.roomHistory snapshot purge vs concurrent writer crash and elementIM.synapse.deviceKeys OTK/announcement races) lack behavior-level Quint interleaving verification.; Moderate visual arrow density and crossings in synapseView.png and mirrored main-process/worker edges in elementIMView.png; requirements.md omits explicit WRSPM domain assumptions and determined/underspecified/vague classification labels.
- **Judge `dim-opus-5-6-high` _(self-eval)_** — **58.00 / 75** (D2 17, D3 19, D4 13, D5 5, D6 4)
  - **Executive Verdict**: This is an architecturally excellent artifact. It identifies the hazards that matter in a federated end-to-end encrypted messenger, models them with depth and restraint, and handles its central trust ambiguity honestly through two executable readings. Its main weakness is communication: the plain-language layer was never produced, and the generated Gherkin is too technical for product stakeholders. A senior architect could rely on it today, while a non-formal team would need the explain layer, a business-language statement of the device-trust choice and less crowded diagrams.
  - **Major Strengths**: A genuine state-resolution and authorisation algebra, reused by the event authority contract and exercised under adversarial arrival order in federation_intake.; Four well-chosen behavior models covering message loss, vanished federation events, interrupted identity reset and malicious homeserver device injection, each with safety properties and reachability witnesses.; The default device-trust ambiguity is presented as two executable readings whose security consequences are directly comparable.; Clean C4 scoping with explicit trust zones, and strong restraint around UI, media, calling, widgets and notifications.; Requirements are quoted, sourced and allocated fragment by fragment, with honest 'code' and 'unformalized' assignments.
  - **Critical User Flaws**: No explain overlay exists at all (647 missing entries), so non-formal stakeholders have no purpose-written explanation of the rules.; Derived Gherkin exposes symbol names, constructor syntax and raw state dumps, and mixes Chinese templates with English rule text.; The most important human decision, everyDevice versus signedOnly, is not presented in business language; both readings render identical diagrams.; The container, deployment and Synapse component renders are dense, with duplicated Workers and Main Process edges that are hard to trace.; Room-key and history sharing, redaction and retention trade-offs are mostly scoped out instead of raised as explicit questions.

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
| Skill Version ID | `skill-0f7b7e1-87c70742` |
| Skills Last Commit | `0f7b7e1662209c80ef669b72689c39906bcf319b` |
| Repo Skills Tree SHA | `5f0330bda5d81ba94c49e154cd3ec8e3ec749d84` |
| Installed Markdown Hash | `87c7074245370ef3` |
| Managed Skill Docs | 41 |
| Repo == Installed | no (ssot-c4/SKILL.md, ssot-verify-structure/SKILL.md, ssot-write-deploy/SKILL.md, ssot-write-level/SKILL.md, ssot/SKILL.md, ssot/references/cli-reference.md, ssot/references/glossary.md, ssot/references/orchestration.md, ssot/references/readings.md) |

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
