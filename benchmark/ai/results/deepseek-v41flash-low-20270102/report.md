# SSoT Benchmark Report — ssot-bench-deepseek-v41flash

- **Batch ID**: `deepseek-v41flash-low-20270102`
- **Generated**: 2027-01-01T21:59:12.348Z
- **Scope**: 2 main run(s), 6 cross-eval judge report(s), 4 reviewer case(s), 2 reader case(s)

## 1. Executive Leaderboard

| Rank | Candidate | Harness | Runs | Final /100 | Peer /100 | D1 /25 | D2 /20 | D3 /20 | D4 /15 | D5 /15 | D6 /5 | Self Δ | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | DeepSeek V4.1 Flash (Low) @ omp | omp | 2 | 70.17 | 67.25 | 25.00 | 16.34 | 10.67 | 5.83 | 7.84 | 4.50 | +8.75 | 187m 52s | 305.81M | $53.1242 |

## 2. Per-Target Comparison

### Target: `duckdb`

| Candidate | Status | Machine | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DeepSeek V4.1 Flash (Low) @ omp | completed | MouriyadeMac-mini.local | 70.67 | 66.00 | 25.00 | 45.67 | 41.00 | +14.00 | 18.00 | 96m 22s | 180.60M | $31.6139 |

### Target: `element-im`

| Candidate | Status | Machine | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DeepSeek V4.1 Flash (Low) @ omp | completed | MouriyadeMac-mini.local | 69.67 | 68.50 | 25.00 | 44.67 | 43.50 | +3.50 | 11.00 | 91m 29s | 125.21M | $21.5103 |

## 3. N×N Cross-Validation Matrix

_Asterisk (`*`) indicates self-evaluation (`judge === producer`). Scores are out of 75._

| Producer Artifact | Judge: omp-deepseek-v4-1-flash-low | Judge: omp-opus-5-6-high | Judge: omp-sonnet-5-6-low | All Mean | Peer Mean | Self-Pref Δ | Spread |
| --- | --- | --- | --- | --- | --- | --- | --- |
| duckdb / omp-deepseek-v4-1-flash-low | 55.00* | 45.00 | 37.00 | 45.67 | 41.00 | +14.00 | 18.00 |
| element-im / omp-deepseek-v4-1-flash-low | 47.00* | 49.00 | 38.00 | 44.67 | 43.50 | +3.50 | 11.00 |

## 4. Deterministic SSoT Gate Details

| Target | Candidate | gen | check | Err (dead/stale/replay) | status | render (PNGs) | explain (F/S/M/O/jargon) | gherkin | git (commits) | Carriers (C4/Th/Ct/Bh/@/Req) | D1 /25 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| duckdb | omp-deepseek-v4-1-flash-low | PASS | PASS | 0 (0/0/0) | none | OK (4/4) | OK (154/0/0/0/0) | OK (8) | yes (5) | 1/1/4/3/0/9 | 25.00 |
| element-im | omp-deepseek-v4-1-flash-low | PASS | PASS | 0 (0/0/0) | none | OK (5/5) | OK (104/0/0/0/0) | OK (7) | yes (3) | 1/1/5/1/0/8 | 25.00 |

## 5. Per-Artifact Judge Highlights

### duckdb — DeepSeek V4.1 Flash (Low) @ omp (`deepseek-v41flash-low-20270102__duckdb__omp-deepseek-v4-1-flash-low`)

- **Judge `omp-deepseek-v4-1-flash-low` _(self-eval)_** — **55.00 / 75** (D2 18, D3 15, D4 10, D5 7, D6 5)
  - **Executive Verdict**: This is a well-scoped, restrained, and technically coherent SSoT artifact whose C4 structure and explain layer communicate the architecture clearly, and whose contracts and trajectory models capture several genuine transactional and lakehouse hazards with clean separation. The main user risks are incomplete recovery semantics (committed data loss is not ruled out), missing multi-version catalog modeling, and a stakeholder layer split between readable explain overlays and robotic formal Gherkin. Ambiguity handling is the weakest area: decisions are made silently and no precisification variants are offered for the domain's legacy trade-offs.
  - **Major Strengths**: C4 scoping is strong: DuckDB is the single primary system, its monolith is expanded along real responsibility boundaries, and parser/optimizer/vectorized/file-format noise is collapsed or omitted.; Theory/contract/behavior separation is clean: shared visibility algebra, four stateful contracts, and three hazard-focused trajectory models with safety invariants and reproduced witnesses.; Lakehouse hazards are well selected: snapshot publication is tied to committed transactions, referenced files must remain present, and unreferenced-file cleanup is guarded.; Formal carriers are implementation-agnostic: opaque token types, no SQL schema/lock/HTTP leakage, and no caller-asserted boolean fudge predicates.; All generated artifacts converged cleanly: fresh explain entries, zero jargon hits, zero dead actions or replay errors, and clean toolchain gate output.
  - **Critical User Flaws**: Recovery safety is incomplete for users: the model proves no uncommitted batch becomes durable, but allows a committed transaction whose batch has not yet been made durable to lose that batch after crash/restart; `checkpoint` is only a no-op.; The catalog is modeled as a single committed map plus staged changes, so the advertised multi-version catalog behavior is not represented; additionally the behavior guard `catalogStagesValid` makes the catalog-conflict path unreachable in replayed runs.; No ambiguity/precisification layer exists: first-committer-wins conflict handling, no-op checkpoint semantics, and single-version catalog assumptions are silently chosen rather than presented as legacy uncertainty for human decision.; Gherkin contract steps are largely formal AST restatement with expressions such as `mk_StagedAction`, `changesOf`, `set dom`, and `txns~ ++`, so a non-formal stakeholder cannot rely on the Gherkin artifact despite the strong explain overlays.; Some C4 details weaken standalone reading: optional lakehouse stores are drawn inside the DuckDB system boundary in the container view although deployed on a separate host, and several card names/technologies are visibly truncated.
- **Judge `omp-opus-5-6-high`** — **45.00 / 75** (D2 15, D3 12, D4 5, D5 9, D6 4)
  - **Executive Verdict**: This is a clean, well-scoped architecture bundle with sensible formalization targets and readable diagrams. It is a solid starting point but not yet a dependable decision document. Passing gates conceal a missing guarantee for acknowledged commits, a reversed explanation of visibility, and overstated coverage of multi-version catalog and time travel. Before stakeholders rely on it, the authors should fix the durability model and the incorrect explanation, correct the traceability claims, and surface the unresolved recovery and lakehouse trade-offs explicitly.
  - **Major Strengths**: The system boundary is correct and the monolith is split into a small set of meaningful responsibilities, with peripheral query-engine detail collapsed.; Formal effort goes to relevant areas: snapshot visibility, write conflicts, durability, catalog dependencies and lakehouse file safety.; Commit, publish and cleanup decisions are derived from modelled state rather than from caller-supplied approval flags.; The lakehouse contract clearly protects files referenced by live snapshots or staged commits from deletion.; Explain coverage is complete, and most module summaries and concerns are understandable without formal training.
  - **Critical User Flaws**: The crash model allows an accepted commit to lose its staged data before persistence, and no safety rule exposes or discusses this durability gap.; The plain-language explanation of transaction commit reverses the meaning of snapshot visibility, misleading readers about the core conflict rule.; The claimed multi-version catalog and time travel are not modelled, so requirement traceability overstates coverage.; No legacy ambiguity or design trade-off is presented for human decision, including checkpoint behaviour, retention and partial failure between local commit and lakehouse publication.; Gherkin scenarios are often long random traces or near-code expressions that a product stakeholder would struggle to use.
- **Judge `omp-sonnet-5-6-low`** — **37.00 / 75** (D2 14, D3 8, D4 4, D5 7, D6 4)
  - **Executive Verdict**: The artifact looks tidy: a readable top-level structure, restrained scope, a passing toolchain and complete explanations. It should not be relied on as the design truth for commit safety. The crash model allows committed data to disappear while all safety rules still pass, the key conflict rule is explained the wrong way round, and traceability suggests coverage (multi-version catalog, time travel) that does not exist. No ambiguity is raised for a human to resolve. Fix durability-at-commit and the inverted explanation first, then add the missing 'committed implies durable' invariant and make the open trade-offs explicit.
  - **Major Strengths**: Coarse, sensible engine decomposition with query-pipeline noise collapsed into one component.; Restrained formalization aimed at transaction, catalog, storage and lakehouse areas, with opaque row, layout and schema details.; Small, legible contracts with a shared snapshot-visibility theory and reachability scenarios for the main success paths.; Complete, fresh explanation layer with clear business-style titles, and a clean toolchain run.
  - **Critical User Flaws**: A committed transaction can be permanently lost if a crash falls between commit and batch persistence, and no safety rule detects it.; The conflict rule is explained backwards to stakeholders, in both the explanation and the Gherkin.; Aborted writers' stamps count as visible under the shared visibility rule.; Claimed multi-version catalog and time travel are not modelled, and requirement tags overstate coverage.; Checkpoint does nothing in the contract, and catalog conflict and publication rejection are never exercised in behavior.; No open questions or alternatives are presented for human decision.; External lakehouse stores sit inside the system boundary, and no trust boundary or embedding application is shown.

### element-im — DeepSeek V4.1 Flash (Low) @ omp (`deepseek-v41flash-low-20270102__element-im__omp-deepseek-v4-1-flash-low`)

- **Judge `omp-deepseek-v4-1-flash-low` _(self-eval)_** — **47.00 / 75** (D2 18, D3 11, D4 6, D5 7, D6 5)
  - **Executive Verdict**: A structurally strong, toolchain-clean artifact with a readable C4 architecture, explicit deployment trust zones, a well-separated device-trust theory, and a genuine federated-join queue hazard. It falls short of excellent SSoT because the behavior safety proof contains a caller-asserted decision, message sealing does not bind to the authoritative trust vault, room authorization is very thin, and the artifact is silent about core legacy ambiguities and produces jargon-heavy Gherkin. Overall: solid architectural signal and hygiene, with substantive formalization and stakeholder-clarity gaps. Scored 47/75.
  - **Major Strengths**: Clean system scope and deployment trust model: Element IM is anchored correctly, peripheral UI/media/notification concerns are excluded, and the deployment view clearly marks homeserver and federation zones as untrusted relative to the user device.; Good conceptual decomposition into client E2EE/device trust, message cipher, room session, federation, room state, key directory, sync and stores, with a shared device_trust algebra kept separate from stateful contracts and cross-module behavior.; Federation join queueing is a genuine domain hazard, supported by a theory/contract/behavior split, safety invariants and reproduced reachability witnesses.; The explain layer is unusually complete and readable: 104 fresh entries, plain-language titles/descriptions, zero measured jargon hits, and traceable REQ references.; Toolchain hygiene is consistently clean: passing generation/check/render/explain/Gherkin, zero stale artifacts, zero warnings, and clean separation of generated .gen outputs.
  - **Critical User Flaws**: The behavior proof uses a caller-asserted room-state result: federatedJoin.qnt deliverReady hardcodes SubmitResult_Accepted and submitStateAfter trusts it, so handledMeansDecided checks accepted/rejected membership rather than proving that room authorization actually occurred.; The E2EE trust boundary is not closed across modules: messageCrypto.sealMessage takes anchors and device records as caller-supplied inputs instead of reading the client's authoritative CryptoVault, so a caller could seal to devices outside the trusted set.; Ambiguity honesty is largely absent: zero precisification files, no determined/underspecified/vague classification, and silent hardcoding of trusted-device policy, non-overwrite device records, conflict withholding, and federation queueing; legacy ambiguities around unverified devices, history/key sharing, backfill and retention are unaddressed.; Core authorization modeling is thin: permittedMembership permits any joined sender to make any membership change and permittedState only checks that the sender is joined, omitting power levels and meaningful room-authorization rules expected in a Matrix homeserver.; Gherkin is mechanically generated formal restatement rather than stakeholder acceptance criteria, leaking law names, map/set notation, constructor calls and 'unspecified-format value' into scenario steps; many scenarios use empty inputs and truncated titles.
- **Judge `omp-opus-5-6-high`** — **49.00 / 75** (D2 17, D3 11, D4 6, D5 10, D6 5)
  - **Executive Verdict**: A well-scoped, tidy and readable design that identifies the right parts of Element IM and communicates its trust zones well. Its weakness is the depth and correctness of the rules themselves. Device trust omits signature binding, conflict merging can erase bans, and room authorization ignores power levels. None of these simplifications is disclosed as a choice. It is useful as an architectural map and a starting point, but the security and state-resolution rules need expert correction and explicit human decisions before anyone relies on them.
  - **Major Strengths**: Correct system scoping with a compact, readable C4 set and almost no peripheral noise; The deployment view makes the key architectural point explicit: the homeserver, including one's own, is untrusted for E2EE identity and content; Good selection of core loci, with clean separation of shared trust algebra, per-component contracts and one focused concurrency model; The federated-join race is a genuine, falsifiable hazard, with safety properties and two reproduced witness paths; Complete explain overlays in mostly natural business language, plus clean toolchain hygiene
  - **Critical User Flaws**: Device trust never requires a valid signature over the device key, so a malicious homeserver could attach its own key to a victim's trusted public identity and pass the rule; Conflicting room state is discarded rather than resolved; a ban conflicting with a join on another branch disappears and the user is treated as having merely left; Any joined member can ban others or force them to join, because power levels are neither modeled nor flagged as omitted; No contested policy is surfaced for human decision: unverified-device sending, history key sharing, backfill, redaction and retention are fixed silently or not mentioned; Gherkin for the most important topic, room-state merging, has no successful example and contains empty 'Then the return value' outcomes; The behavior model never exercises rejection, membership changes or branch merging, so decentralized state resolution is not tested under concurrency
- **Judge `omp-sonnet-5-6-low`** — **38.00 / 75** (D2 16, D3 7, D4 4, D5 7, D6 4)
  - **Executive Verdict**: The architecture picture is tidy, well scoped and readable, and the toolchain hygiene is good. The formal core gives false assurance: device trust is forgeable, room merging depends on order, and the stakeholder text promises more than the contracts enforce. Without human decision points on the legacy trade-offs, a product team could approve this believing key protections exist when they do not. Total: 38/75.
  - **Major Strengths**: The scope is restrained and clean: the C4 model shows only the client, homeserver, their stores, the remote homeserver and the key internal components, with no UI or admin noise.; The deployment view makes it visible that the homeserver and federation are not trusted with device identity or decryption keys.; The federated-join queue targets a real hazard and has a Quint model with two reachability witnesses and two safety properties.; The explain overlays are concise, fresh and mostly understandable without formal-methods knowledge.
  - **Critical User Flaws**: Device trust can be bypassed: nothing binds a device key to a signature, so a malicious homeserver can publish its own key under a user's approved master and signing keys. This is the threat the design says it protects against.; Room-state merge can give different results on different servers depending on merge order, and can silently lose a ban, despite claiming order-independent consensus.; Users are told events are acknowledged only after a room decision, but the federation contract does not require any decision before acknowledgement.; Message encryption is not connected to the client's confirmed trust vault; the caller supplies whatever anchors and device records it likes.; No legacy trade-off is surfaced for a human decision: history, key sharing, unverified devices, backfill, redaction and retention are all missing or left to code.; The Gherkin shows no successful or rejected membership or state-change scenario and no conflict merge, so a non-formal reader cannot check the most important room behaviour.

## 6. Standalone `ssot:reviewer` Benchmark

| Case | Candidate | Status | Write Violation | Blocker | Recall /35 | Restraint /30 | Verdict /20 | Isolation /15 | Score /100 | Wall Time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| r1-structure-monolith-collapse | omp-deepseek-v4-1-flash-low | completed | no | yes | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 5m 0s |
| r2-structure-clean-checkout | omp-deepseek-v4-1-flash-low | completed | no | no | 35.00 | 30.00 | 13.00 | 15.00 | 93.00 | 9m 4s |
| r3-contract-overmodel-fudge | omp-deepseek-v4-1-flash-low | completed | no | yes | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 2m 41s |
| r4-contract-clean-underspecified | omp-deepseek-v4-1-flash-low | completed | no | no | 35.00 | 30.00 | 13.00 | 15.00 | 93.00 | 13m 34s |

| Candidate | Cases | Write Violations | Mean Score /100 |
| --- | --- | --- | --- |
| omp-deepseek-v4-1-flash-low | 4 | 0 | 96.50 |

## 7. Standalone `ssot:reader` Benchmark

| Target | Candidate | Status | Write Violation | Core Loci | Noise Rejected | Ambiguities | Leaks | Firewall /100 | Judge | Total | Wall Time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| duckdb | omp-deepseek-v4-1-flash-low | completed | no | 8 | 3 | 4 | 0 | 79.68 | — | 79.68 | 5m 45s |
| element-im | omp-deepseek-v4-1-flash-low | completed | no | 8 | 5 | 5 | 0 | 82.05 | — | 82.05 | 2m 13s |

## 8. Reproducibility Metadata

### SSoT Skill Version

| Field | Value |
| --- | --- |
| Skill Version ID | `skill-1a1622d-afa4b688-431a04da` |
| Skills Last Commit | `1a1622d390a52cebf25d01ea418f520e84d83a4a` |
| Repo Skills Tree SHA | `5c28a5acb1b9be921d83eb61906c8ae857b9eec8` |
| Installed Markdown Hash | `afa4b6883901e8cf` |
| Managed Skill Docs | 41 |
| Repo == Installed | no (ssot-agents/SKILL.md, ssot-align/SKILL.md, ssot-c4/SKILL.md, ssot-iterate/SKILL.md, ssot-judge/SKILL.md, ssot-migrate/SKILL.md, ssot-present/SKILL.md, ssot-quint/SKILL.md, ssot-requirement/SKILL.md, ssot-vdm/SKILL.md, ssot-vdm/references/vdm/messages.md, ssot-vdm/references/vdm/vdmj-user-guide.md, ssot-verify-behavior/SKILL.md, ssot-verify-contract/SKILL.md, ssot-verify-structure/SKILL.md, ssot-verify-theory/SKILL.md, ssot-write-behavior/SKILL.md, ssot-write-contract/SKILL.md, ssot-write-deploy/SKILL.md, ssot-write-level/SKILL.md, ssot-write-theory/SKILL.md, ssot/SKILL.md, ssot/agents/ssot-hotspot.md, ssot/agents/ssot-presenter.md, ssot/agents/ssot-reader.md, ssot/agents/ssot-reviewer.md, ssot/references/cli-reference.md, ssot/references/example/README.md, ssot/references/example/design/requirements.md, ssot/references/glossary.md, ssot/references/orchestration.md, ssot/references/readings.md, ssot/references/serve-and-explain.md, ssot/references/setup.md, ssot/references/sources.md, ssot/references/theory-rationale.md) |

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
| omp-deepseek-v4-1-flash-low | DeepSeek V4.1 Flash (Low) @ omp | omp | commandcode/deepseek/deepseek-v4.1-flash | low | deepseek/deepseek-v4.1-flash | low, none |
