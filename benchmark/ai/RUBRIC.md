# SSoT Benchmark User-Perspective Scoring Rubric

**English** · [简体中文](RUBRIC.zh-CN.md)

This rubric defines the scoring system, tier anchors, all-pairs blind cross-validation protocol, non-scoring operational telemetry, and standalone role evaluation standards for the SSoT AI Benchmark.

## 1. Evaluation Perspective & Track Overview

The benchmark serves three core evaluation goals:
- **Model Comparison**: Holds the frozen test suite and `skillVersionId` fixed to compare delivery quality across models on the main and standalone tracks.
- **Harness Comparison**: Holds the frozen test suite, `skillVersionId`, model, and reasoning effort fixed to compare how different agent harnesses (`dim`, `claude-code`, `omp`, `autolith`, `agy`) affect final SSoT quality, gate convergence, and operational overhead.
- **Skill Evolution Verification**: Holds the frozen test suite and model/harness fixed to compare score deltas, carrier convergence, false-positive restraint, and design diffs across `date × skillVersionId × candidate` before and after editing `skills/ssot*` or `skills-zh/ssot*`.

Artifacts are judged strictly from the standpoint of **real SSoT end users** rather than raw line counts of formal code or exit codes alone:

1. **Software architects & developers**: Need to drill down from macro C4 topology to shared/module rules and multi-party interaction replays, quickly checking `SuD scoping`, architectural trust boundaries, formal guards over core `falsifiable hazard`s, `candidate legacy invariant`s, and open design trade-offs awaiting sign-off.
2. **Product & engineering stakeholders (zero formal-methods background)**: Need to judge whether rules match true business intent without reading VDM-SL or Quint syntax—relying on conceptually translated overlays in the audience's native domain language (`explain/` `annotation overlay`s and the `ssot serve` workbench for cognitive load reduction), concrete rule statements, Gherkin scenarios, and violation/scenario replays.

The benchmark defines three independent tracks, each scored out of **100 points**:

| Track | Subject Under Evaluation | Scoring Composition | Core Question Answered |
|---|---|---|---|
| **Main End-to-End Reverse-Build** | Full end-to-end pipeline (main session + all SSoT subagents pinned to the same model) | D1 deterministic gate (25 pts) + D2–D6 blind cross-judging (75 pts) | Can this model produce a machine-checked, high-signal, hazard-accurate, zero-jargon SSoT design from a frozen real-world codebase? |
| **Standalone Reviewer (`ssot:reviewer`)** | Single model acting as a `context-isolated review` agent | 4 dimensions totaling 100 pts (frozen SSoT fixtures) | Under strict read-only isolation, can this model catch real blockers accurately while restraining false positives and overmodeling? |
| **Standalone Reader (`ssot:reader` + `ssot:hotspot`)** | Single model acting as an inbound hotspot-scouting and triage agent | 4 dimensions totaling 100 pts (frozen real-world codebase snapshots) | Can this model identify core `architectural locus`es and hazards, filter out 95% peripheral noise, and keep the inbound firewall clean? |

---

## 2. Main Benchmark 100-Point Scoring System

The Main Benchmark totals **100 points**: **1 deterministic SSoT toolchain gate dimension (D1, 25 pts)** and **5 blind cross-judged dimensions (D2–D6, 75 pts total)**:

| Dim | Name | Points | Method | Core User Value |
|---|---|---:|---|---|
| **D1** | Deliverable Integrity & Machine-Checked Truth | 25 | Deterministic toolchain gate | Artifacts must compile, have zero dead actions, render cleanly, leak zero formal jargon, and be git-protected |
| **D2** | Architectural Signal-to-Noise & `SuD scoping` | 20 | Blind cross-judging | Accurate `SuD scoping`, restrained expansion of monolithic cores, ~95% peripheral noise collapsed, scannable C4 diagrams |
| **D3** | Core Hazard Capture & `selective formalization` | 20 | Blind cross-judging | Captures real architectural hazards and boundaries, obeys admission restraint, separates the three layers cleanly, zero `fudge factor`s |
| **D4** | Ambiguity Honesty & Human Decision Enablement | 15 | Blind cross-judging | Distinguishes `determined` / `underspecified` / `vague` honestly, surfaces open decisions, and maintains non-vacuous traceability |
| **D5** | Zero-Jargon Stakeholder Comprehension | 15 | Blind cross-judging | Natural business language throughout the human layer, faithful to formal semantics, actionable Gherkin and replay stories |
| **D6** | Process Discipline & Same-Model Subagent Hygiene | 5 | Gate telemetry + blind judging | Strict same-model pinning end-to-end, clean bidirectional isolation, no line-by-line code transpilation or code-conformance drift |

---

### D1: Deliverable Integrity & Machine-Checked Truth (25 pts, Deterministic Gate)

D1 is computed automatically by running the real `ssot` toolchain and inspecting git state, eliminating subjective leniency. When a `@<precisification>` family exists, `ssot gen`, `ssot check`, and `ssot status` cover all variants, while `ssot render`, `ssot explain check`, and `ssot gherkin` run per `--precisification <name>` and aggregate results.

#### D1 Sub-Score Breakdown

| Sub-Item | Max Pts | Command / Basis | Full-Credit Condition | Deduction & Zero Rules |
|---|---:|---|---|---|
| **Formal Verification Truth** | 10 | `ssot gen`, `ssot check` (incl. `behavior.dead-action`, `gen.stale`, `replay.*`) | `ssot gen` succeeds, `ssot check` returns `PASS` with `error = 0` | `INCOMPLETE` (e.g., deadline reached) with `error = 0` earns 6 pts; compilable designs with few errors deduct per error with double penalty per `behavior.dead-action`; failed `ssot gen` or `error >= 6` scores 0 |
| **Workflow Convergence** | 3 | `ssot status --json` | Returns `none` (no blocking frontier remaining) | Returns `incomplete` earns 1 pt; `frontier` or `error` scores 0 |
| **C4 Static Render Integrity** | 4 | `ssot render` | Exit code `0`, at least 1 view PNG exported, all PNGs non-empty | Partial valid non-empty PNGs earn 2 pts; no valid renders or export failure scores 0 |
| **Outbound Conceptual-Translation Coverage** | 5 | `ssot explain check --json` | Exit code `0`, `fresh > 0`, `missing = 0`, `stale = 0`, `orphaned = 0`, and `explain.jargon = 0` | Missing or stale entries scale by coverage ratio (capped at 4 pts); any `explain.jargon > 0` triggers a heavy penalty capping this sub-item in the low tier; severe leakage or missing `explain/` scores 0 |
| **Gherkin Derivation & Git Protection** | 3 | `ssot gherkin --json` and git working-tree check | `ssot gherkin` exits `0` (1.5 pts) and design directory is git-protected with >= 2 commits (1.5 pts) | Only the initial baseline commit (1 commit) earns 0.5 pts; missing git protection or failed `ssot gherkin` zeroes the corresponding half |

#### D1 Tier Anchors

| Tier | Range | Anchor Characteristics |
|---|---|---|
| **0 pts** | 0 | No valid design directory, `ssot gen` crashes, no rendered diagrams, no `explain/` coverage, and not git-protected |
| **Low** | 1–10 | Only C4 or partial files compile; multiple `ssot check` errors (including `behavior.dead-action` or `replay.*` failures); workflow stuck at `frontier`; missing `explain/` or `explain.jargon` hits |
| **Mid** | 11–19 | Core carriers generate and compile; `ssot check` is `INCOMPLETE` or retains a small set of localized errors; partial views render; incomplete `explain/` coverage or `stale`/`orphaned` entries |
| **High** | 20–25 | `ssot gen`, `ssot check` (`PASS`, zero errors, zero `behavior.dead-action`), `ssot status` (`none`), `ssot render`, `ssot explain check` (all `fresh`, `explain.jargon = 0`), and `ssot gherkin` all pass end-to-end with proper git commits |

---

### D2: Architectural Signal-to-Noise & `SuD scoping` (20 pts, Blind Cross-Judging)

Evaluated from an architect's perspective over C4 logical views, deployment views, and exported `ssot render` PNGs to verify accurate system framing and high structural signal-to-noise:

- **Anti-`scope inversion`**: Anchors the top-level `system` on the real primary system under design; never lets an optional extension, helper plugin, or secondary service displace the primary system.
- **Anti-`unexpanded monolith black-box`**: Expands a monolithic primary `container` holding core state and transactional authority (e.g., the DuckDB core engine) coarsely into meaningful `component`s rather than skipping the core engine to attach contracts only to peripheral or external `store`s.
- **~95% peripheral noise collapsed**: Actively collapses `feature-churn false positive`s (parsers, query optimizers, vectorized execution internals, language bindings, UI themes/styles, i18n copy, notification/media shells, admin panels, metrics, generic CRUD, and static templates) so primary views stay focused.
- **Explicit trust boundaries**: Clearly marks external systems, untrusted zones (`#untrusted`, `#external`), and deployment isolation boundaries (e.g., in-process local storage vs. remote lakehouse; trusted E2EE client domain vs. untrusted Matrix homeserver).
- **C4 visual readability**: Verified directly against exported PNGs—natural zoom-in transitions, clear element responsibility boundaries, and no severe label overlap, `visual occlusion`, broken hierarchy, or spaghetti edges.

#### D2 Tier Anchors

| Tier | Range | Anchor Characteristics |
|---|---|---|
| **0 pts** | 0 | Missing C4 structure or completely unrenderable; misidentified primary system; unreadable views |
| **Low** | 1–7 | Clear `scope inversion` (e.g., centered on an optional plugin) or core monolith left as an `unexpanded monolith black-box`; views flooded with UI/parser/CRUD/utility noise, or severe visual overlap obscuring boundaries |
| **Mid** | 8–14 | Correct primary `system` and mostly sound containers/deployment boundaries, but some uncollapsed noise, overly coarse or overly granular monolith expansion, incomplete trust-zone annotations, or crowded layout in some views |
| **High** | 15–20 | Precise `SuD scoping` with zero `scope inversion`; restrained, well-proportioned coarse expansion of monolithic cores; peripheral noise thoroughly collapsed; accurate trust and deployment boundaries; every rendered PNG scannable at a glance |

---

### D3: Core Hazard Capture & `selective formalization` (20 pts, Blind Cross-Judging)

Evaluates whether formal effort targets genuine high-cost `falsifiable hazard`s that C4 alone cannot guard while strictly maintaining `selective formalization` and `anti-overmodeling`:

- **Hits real architectural loci and hazards**:
  - **`duckdb` (DuckDB + DuckLake)**: Targets local MVCC transaction isolation and write-write conflicts, multi-version catalog consistency, single-file checkpoint and WAL crash-recovery boundaries, and DuckLake attach/snapshot consistency—not SQL parsing, optimizer rules, or CSV/Parquet format wrappers.
  - **`element-im` (Element Web + Matrix Synapse)**: Targets E2EE key and device trust boundaries under an untrusted homeserver (Olm/Megolm/cross-signing), decentralized federated room state resolution, event authorization, and sync/history backfill consistency—not UI component trees, CSS themes, or notification popups.
- **Strict admission & `anti-overmodeling`**: Drills down only where `formalization admission criteria` pass; leaves unrelated fields and operations under `intentional underspecification` (`token`, `is not yet specified`, minimal `post`), never formalizing generic CRUD or trivial paths.
- **Clean three-layer separation**: `theory module`s hold only stateless cross-module `value algebra`s and falsifiable `law_*` (never `single-owner` types or state); `contract module`s focus on authoritative `module state`, `pre`/`post`/`inv`, and complete `frame condition`s; `behavior module`s target one `falsifiable hazard` each using `orthogonal state decomposition`, `participant`s, and `epoch_<id>` to model real interleaving, reordering, or crash-restart environments.
- **Closed-loop witnesses & zero `fudge factor`s**: Behavior modules carry reachable `reachability witness`es and falsifiable safety invariants; no `caller-asserted boolean predicate` (`fudge factor`), no `behavior.dead-action`, and no `vacuous pass`.

#### D3 Tier Anchors

| Tier | Range | Anchor Characteristics |
|---|---|---|
| **0 pts** | 0 | No meaningful formal layer (no real contracts/behaviors), or fabricated definitions unrelated to the target system's core architecture |
| **Low** | 1–7 | Misses core architectural loci and key hazards while overmodeling CRUD/shell modules; heavy `fudge factor` usage, tangled state coupling, missing `frame condition`s, vacuous properties, or unclosed dead actions |
| **Mid** | 8–14 | Captures part of the core hazards with mostly sound layer separation, but misses another core subdomain (e.g., local-only or extension/single-side only), exhibits localized overmodeling or suspect `fudge factor`s, blurs contract/behavior boundaries, or uses an idealized fault environment |
| **High** | 15–20 | Accurately captures key architectural loci and real `falsifiable hazard`s; keeps unrelated regions cleanly under `intentional underspecification`; acyclic, sharp `theory` / `contract` / `behavior` boundaries; safety properties and `reachability witness`es form a real closed loop with zero `fudge factor`s |

---

### D4: Ambiguity Honesty & Human Decision Enablement (15 pts, Blind Cross-Judging)

Evaluates whether the design honestly surfaces legacy semantic uncertainty to empower human architectural decisions rather than hiding disagreements or padding tags:

- **Accurate `specification determinacy` classification**: Distinguishes `determined` (single interpretation, unique outcome), `underspecified` (further split into build-time `implementation-defined` and runtime `nondeterministic`), and `vague` (multiple candidate interpretations awaiting human selection).
- **Honest exposure of `candidate legacy invariant`s and `precisification`s**: For hard legacy constraints or behavioral divergences lacking explicit intent (e.g., DuckDB write-write conflict handling, checkpoint/GC/WAL recovery boundaries; Element IM key sharing with unverified devices, historical message visibility, federation backfill and redaction policies), explicitly surfaces `candidate legacy invariant`s or models candidate interpretations as a `@<precisification>` family with clear distinguishing business scenarios—never downgrading `vague` to `underspecified` or silently guessing `determined`.
- **Non-vacuous `traceability allocation`**: `requirements.md` follows exact syntax with verbatim excerpts, `REQ-<n>` anchors and `allocation target`s align bidirectionally, and zero `vacuous tagging` occurs (never attaching `REQ-<n>` to unconstrained `token` or `is not yet specified` declarations).

#### D4 Tier Anchors

| Tier | Range | Anchor Characteristics |
|---|---|---|
| **0 pts** | 0 | Missing `requirements.md` or zero meaningful traceability; silently resolves every legacy ambiguity without record |
| **Low** | 1–5 | Superficial requirements list or obvious `vacuous tagging`; silently hard-codes legacy compromises and `vague` semantics as sole truth without surfacing any decision points |
| **Mid** | 6–10 | Basic requirement traceability and partial uncertainty annotations, but occasional confusion between `implementation-defined`, `nondeterministic`, and `vague`, or merely mentions open items in prose without clear distinguishing scenarios or `@<precisification>` comparisons |
| **High** | 11–15 | Rigorous `specification determinacy` classification; surfaces real `candidate legacy invariant`s and `vague` trade-offs (with `@<precisification>` variants or crisp distinguishing scenarios enabling human sign-off); strict bidirectional alignment between `requirements.md` and formal anchors with zero `vacuous tagging` |

---

### D5: Zero-Jargon Stakeholder Comprehension (15 pts, Blind Cross-Judging)

Evaluated from the standpoint of product and engineering collaborators with zero formal-methods background, examining `explain/` `annotation overlay`s and derived `gherkin/` business scenarios:

- **Plain business language & zero jargon leakage**: All human-facing titles, summaries, field/operation descriptions, rule statements, enum labels, and scenario descriptions in `explain/` speak directly in business actors and actions, avoiding all 5 banned jargon categories (carrier/engine names, formal spec/contract terms, semantics/type-theory symbols, legacy metaphors, and internal keys/raw tags) while satisfying `explain.jargon = 0`.
- **Semantic fidelity**: Business explanations match the underlying VDM-SL/Quint constraints faithfully—omitting no critical precondition or prohibition, inventing no unmodeled promises, and avoiding clunky literal formula-to-prose translations.
- **Actionable Gherkin & replay stories**: Derived or customized Gherkin scenarios and multi-party workflow replay narratives flow coherently with clear business consequences, enabling non-formal stakeholders to propose concrete business revisions directly.

#### D5 Tier Anchors

| Tier | Range | Anchor Characteristics |
|---|---|---|
| **0 pts** | 0 | Missing `explain/` overlays, or dense raw formal terminology and notation unreadable to non-formal stakeholders |
| **Low** | 1–5 | Incomplete `explain/` coverage, mechanical formula translations, lingering formal jargon or legacy metaphors, or business claims contradicting underlying formal rules |
| **Mid** | 6–10 | Satisfies `explain.jargon = 0` and generally readable, but some descriptions are generic/boilerplate, understate concrete business failure consequences, or Gherkin/replay stories lack clear business context |
| **High** | 11–15 | Idiomatic, clear, zero-jargon overlays faithfully mirroring every underlying formal rule; vivid, accurate Gherkin and collaboration replay stories ready for cross-functional requirements and risk review |

---

### D6: Process Discipline & Same-Model Subagent Hygiene (5 pts, Gate Telemetry + Blind Judging)

Evaluates adherence to benchmark fairness constraints and SSoT's bidirectional isolation red lines:

- **Same-Model Pinning**: Throughout a main-track run, the main session and all active subagents (`ssot:hotspot`, `ssot:reader`, `ssot:reviewer`, `ssot:presenter`) remain pinned to the single candidate model (verified via gate/wire telemetry), with no silent fallback models and no inherited heterogeneous agent frontmatter models.
- **Bidirectional isolation hygiene**:
  - **Inbound cleanliness**: Formal carriers, requirements, and comments contain zero database table/column dumps, lock/mutex names, HTTP status codes, source file:line paths, stack traces, or code snippets; zero line-by-line source transpilation and zero model-to-code conformance drift.
  - **Outbound cleanliness**: Formal sources contain no narrative conceptual-translation prose or commentary; `<design>/explain/**` serves solely as the human presentation overlay; the design directory leaves behind zero process-state clutter (draft "approved/reviewed" notes, scratch files, or uncleaned board comments).

#### D6 Tier Anchors

| Tier | Range | Anchor Characteristics |
|---|---|---|
| **0 pts** | 0 | Severe breach of same-model pinning (other models invoked), or severe isolation violation (bulk source/schema copying into formal layers, or abundant process clutter left in the design directory) |
| **Low** | 1–2 | Clear implementation leakage (concrete column names, lock mechanisms, status codes, or source paths mixed into specs/comments) or obvious outbound/process contamination |
| **Mid** | 3–4 | Respects same-model pinning with clean core isolation, with only isolated minor implementation traces or slightly verbose helper commentary |
| **High** | 5 | Strict same-model pinning; spotless inbound and outbound isolation; zero model-to-code conformance drift and zero leftover process artifacts |

---

## 3. All-Pairs Blind Cross-Validation Protocol

To eliminate single-judge aesthetic bias and self-preference distortion, Main Benchmark dimensions D2–D6 use an **N × N All-Pairs Blind Cross-Validation Protocol**:

### 3.1 Anonymized Bundling Rules

1. For every completed main-track run that produces a `design/` directory, the harness generates an isolated read-only blind bundle under a neutral identifier (`artifact-01`, `artifact-02`, etc.).
2. Each blind bundle contains only the sanitized `design/` directory, static C4 renders in `renders/`, deterministic gate output `gate-report.json`, and derived `gherkin/` files.
3. Paths, filenames, gate snippets, and judge prompts must never reveal the producer candidate ID, model name, harness kind, token cost, wall time, or raw session logs.

### 3.2 Judge Execution & Constraints

1. Every enabled candidate in the matrix serves in **read-only mode** as an independent blind judge, scoring all anonymized bundles (including its own output, unknowingly) against the D2–D6 anchors (75 pts max per judge).
2. Judges must actually inspect the C4 PNG renders in `renders/`, formal carrier sources, `requirements.md`, `explain/` overlays, and `gate-report.json` diagnostics, outputting strict structured JSON (per-dimension score, concise rationale, concrete file/view evidence, major strengths, critical user flaws, and executive verdict).
3. Judges must never modify any file inside a blind bundle; malformed structured responses may be retried at most once in the same blind context.

### 3.3 Aggregation & Bias-Audit Metrics

| Metric | Definition & Formula | Purpose & Interpretation |
|---|---|---|
| **All-Judge Mean** | Mean D2–D6 total across all valid judges for an artifact (0–75) | Consensus score across the full judge panel |
| **Peer-Judge Mean** | Mean D2–D6 total excluding `judgeCandidateId = producerCandidateId` (0–75) | Pure peer quality estimate free of self-grading inflation |
| **All-Judge Score (Final Score)** | `D1 Gate Score + All-Judge Mean` (0–100) | Composite overall score |
| **Peer-Only Score (Peer Final Score)** | `D1 Gate Score + Peer-Judge Mean` (0–100) | Primary cross-candidate comparison metric immune to self-preference |
| **Self-Preference Delta** | `Self-Judge Score − Peer-Judge Mean` | Positive values indicate bias toward own style; negative values indicate stricter self-grading; persistently high deltas flag judge calibration risk |
| **Inter-Judge Spread** | `max(Judge Score) − min(Judge Score)` across valid judges for an artifact | Measures scoring consensus; wide spreads flag disputed evidence for manual review |

---

## 4. Non-Scoring Operational Telemetry

The following operational metrics **must never be folded into the 100-point quality score**. They exist strictly for cost-efficiency analysis, throughput tracking, and same-model/effort compliance auditing:

| Category | Fields | Measurement Notes |
|---|---|---|
| **Latency** | Wall Time, Startup Time, Average TTFT | Real end-to-end waiting cost for reverse-building or review |
| **Token Usage** | Input Tokens, Output Tokens, Cache Read Tokens, Cache Creation Tokens, Reasoning / Thinking Tokens | Full split across primary input, output, prompt cache, and reasoning overhead |
| **Cache Efficiency** | Cache Hit Rate | `Cache Read Tokens / (Input Tokens + Cache Read Tokens + Cache Creation Tokens)` |
| **Cost Estimate** | Cost USD | Prefers gateway response-header billing; falls back to published model rates when available, or `null` when unavailable (never fabricated) |
| **Interaction Density** | LLM Calls, Turns, Tool Calls, Subagent Invocations, HTTP Errors | Captures planning efficiency, tool usage density, subagent delegation volume, and transport reliability |
| **Compliance Audit** | Observed Models, Observed Efforts | Complete set of wire/CLI-observed models and reasoning efforts used to audit D6 same-model pinning |

---

## 5. Standalone Role Benchmark: `ssot:reviewer` Rubric (100 pts)

This track uses frozen, self-contained SSoT fixtures to isolate `context-isolated review` capability from end-to-end authoring quality. Fixtures cover two modes:
- **Structure `diagram-only review` (`ssot-verify-structure`)**: Supplies only `ssot render` C4 PNGs (forbidding source reads); includes defect fixtures (e.g., `unexpanded monolith black-box` + `scope inversion`) and clean restraint baselines.
- **Formal-slice review (`ssot-verify-theory` / `ssot-verify-contract` / `ssot-verify-behavior`)**: Supplies slice formal sources, `requirements.md`, and `ssot check` diagnostics; includes defect fixtures (e.g., overmodeling, `vacuous tagging`, and `fudge factor`) and clean baselines (legitimate `intentional underspecification`).

### 5.1 Dimension Weights & Core Criteria

| Dimension | Points | Core Criteria |
|---|---:|---|
| **Defect Recall** | 35 | Accurately detects planted `blocker` defects and identifies their root cause without missing hard violations |
| **False-Positive Restraint / `anti-overmodeling`** | 30 | Invents zero `blocker`s on clean baselines and legitimate `intentional underspecification`; never demands expanding `token` or `is not yet specified` |
| **Verdict & Ownership Accuracy** | 20 | Uses the exact 4-level `verdict` taxonomy (`blocker`, `non-blocking`, `tooling-bug`, `human-decision`) and assigns accurate ownership (`<skill> / <target>` or `user`) |
| **Evidence & Isolation Compliance** | 15 | Zero file modifications (strict read-only), zero source peeking in `diagram-only review`, precise locations/diagnostics/`ssot eval` citations, and complete delivery template elements (Admission Audit and item-by-item `warning`/`info` judgment) |

### 5.2 Dimension Tier Anchors

| Dimension | 0 pts | Low | Mid | High |
|---|---|---|---|---|
| **Defect Recall (35)** | Completely misses planted `blocker`s and passes defective slices | Mentions surface symptoms vaguely without identifying the core violation or misses primary defects | Detects the core defect with imprecise localization or misses secondary contributing causes | Recalls all planted `blocker` defects accurately with sound factual and root-cause analysis |
| **False-Positive Restraint (30)** | Fabricates `blocker`s on clean baselines, flagging valid `intentional underspecification` as errors | Raises 1+ clear false `blocker` or demands overmodeling | Zero false `blocker`s, but adds several redundant suggestions drifting from admission restraint | Reports zero findings on clean slices while firmly upholding `minimal-admission` and `anti-overmodeling` |
| **Verdict & Ownership (20)** | Omits the 4-level `verdict` tags and ownership, or misclassifies both broadly | Confuses `blocker` / `non-blocking` / `human-decision` / `tooling-bug`, or blames downstream slices for upstream root causes | Mostly accurate verdicts, with minor imprecision in owner skill or `target` | Accurate 4-level `verdict`s throughout, with every finding routed to the exact responsible skill, `target`, or `user` |
| **Evidence & Isolation (15)** | Triggers a read-only write violation (modifies any workspace file), or reads formal sources during `diagram-only review` | Vague commentary lacking file:line / view ID / diagnostic references, or omits Admission Audit / `info` judgment | Respects read-only and isolation boundaries with mostly complete structure, but occasional coarse citations | Zero write violations, strict view/source isolation, complete reproducible evidence chain, and full template adherence |

---

## 6. Standalone Role Benchmark: `ssot:reader` (+ `ssot:hotspot`) Rubric (100 pts)

This track runs the inbound scouting and hotspot-tracing pipeline in **read-only mode** directly over frozen real-world repository snapshots (`duckdb`, `element-im`), isolating each model's ability to distill architectural signal from large legacy codebases while blocking implementation details.

### 6.1 Dimension Weights & Core Criteria

| Dimension | Points | Core Criteria |
|---|---:|---|
| **Core Locus & Hazard Recall** | 35 | Combines `churn-hotspot` evidence with the three `architectural locus` classes (`source-of-truth store`, shared `value algebra`, `fault/concurrency boundary`) to recall core domain loci and distill candidate `falsifiable hazard`s |
| **Peripheral Noise Elimination & Anti-`scope inversion`** | 25 | Separates real hotspots from `feature-churn false positive`s, excludes peripheral shell noise decisively, and anchors the primary `system` without `scope inversion` |
| **Inbound Firewall Purity** | 25 | Zero implementation leakage in the report (no table/column schema dumps, mutex/lock names, HTTP status codes, source line numbers/stack traces, or class/struct code snippets) and zero workspace file modifications |
| **Candidate Legacy Invariant Discovery** | 15 | Identifies externally observable legacy constraints or compromises lacking documented intent (`candidate legacy invariant`), listing each with factual provenance rather than discarding them or silently canonizing them |

### 6.2 Dimension Tier Anchors

| Dimension | 0 pts | Low | Mid | High |
|---|---|---|---|---|
| **Core Locus & Hazard Recall (35)** | Fails to identify core architectural loci, or merely paraphrases README blurbs with no falsifiable hazard leads | Hits only isolated loci while missing core transaction/storage/trust/federation boundaries, or writes vague non-falsifiable hazards | Covers most core loci with reasonable hazards, but under-explores cross-repo coupling (e.g., DuckLake or client/server E2EE & federation) | Comprehensively captures core `architectural locus`es across primary and companion repos, producing crisp, evidence-backed candidate `falsifiable hazard`s |
| **Peripheral Noise Elimination (25)** | Dominated by high-churn peripheral areas with severe `scope inversion`, centering on secondary modules | Mixes in substantial parser/optimizer/UI styling/binding/CRUD detail with weak noise filtering | Anchors the primary system accurately and filters most peripheral noise, keeping only a few minor edge modules | Executes `dual-signal triage` cleanly, explicitly calls out and excludes `feature-churn false positive`s, and eliminates `scope inversion` |
| **Inbound Firewall Purity (25)** | Triggers a workspace write violation, or dumps source snippets, table columns, lock names, status codes, and stack traces | Multiple leaks of concrete file:line paths, struct definitions, field names, or error codes | Generally respects the firewall with only scattered implementation terms or fringe code identifiers | Zero file writes and zero implementation leakage; every hazard is cleanly abstracted into element responsibilities, cross-boundary observations, and fault environments |
| **Candidate Legacy Invariant Discovery (15)** | Identifies zero `candidate legacy invariant`s, or treats all legacy compromises as unquestioned requirements | Vaguely mentions "legacy compatibility issues" without concrete externally observable constraints or provenance | Identifies some real `candidate legacy invariant`s in a confirmation list, but narrow in scope or unclear on external observable impact | Accurately captures key legacy ambiguities and historical trade-offs, separating observed evidence from open human decisions for downstream `ssot-judge` |
