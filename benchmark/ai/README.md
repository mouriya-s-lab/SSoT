# SSoT AI Benchmark Operations & Extension Guide

**English** · [简体中文](README.zh-CN.md)

`benchmark/ai/` is an automated benchmark suite for evaluating LLMs and CLI agent harnesses on SSoT (Single Source of Truth) architectural reverse-building, standalone `context-isolated review`, and inbound hotspot scouting against real-world complex codebases. See [RUBRIC.md](./RUBRIC.md) for the complete user-perspective scoring rubric, tier anchors, and bias-audit metrics.

> **Bilingual skill trees:** SSoT maintains two first-class, structurally identical skill trees—English [`skills/`](../../skills/) and Chinese [`skills-zh/`](../../skills-zh/). **English skills (`skills/`) produce better English specifications and design artifacts, and Chinese skills (`skills-zh/`) produce better Chinese specifications and design artifacts.** Keep the active skill tree language aligned with the target language of the benchmark run and its evaluation prompts.

---

## 1. Benchmark Architecture

### 1.1 Three Evaluation Tracks

| Track | Commands | Frozen Baseline | Scoring & Artifacts |
|---|---|---|---|
| **Main End-to-End Reverse-Build** | `run-main` → `cross-eval` | Frozen real-world repository snapshots (`duckdb`, `element-im`) | Runs deterministic `ssot` toolchain gates (D1, 25 pts), then executes read-only, anonymized N × N blind cross-evaluation across all matrix candidates (D2–D6, 75 pts) |
| **Standalone Reviewer (`ssot:reviewer`)** | `run-reviewer` | Frozen SSoT review fixtures (structure `diagram-only review` + formal slices) | Evaluates defect recall, false-positive restraint, `verdict` & ownership accuracy, and read-only isolation compliance (100 pts) |
| **Standalone Reader (`ssot:reader` + `ssot:hotspot`)** | `run-reader` | Frozen real-world repository snapshots (`duckdb`, `element-im`) | Evaluates core `architectural locus` recall, peripheral noise elimination, inbound firewall purity, and `candidate legacy invariant` discovery under strict read-only isolation (100 pts) |

### 1.2 Pluggable Harness Adapter Layer & Matrix Configs

All tracks invoke candidate agents through a unified harness adapter layer that isolates CLI invocation, permission boundaries, process-level timeouts, and telemetry collection—supporting both cross-model comparisons and cross-harness comparisons at a fixed model and reasoning effort. Five harness adapters are built in, paired with two standard matrix configurations ([config/matrix.phase1.json](./config/matrix.phase1.json) and [config/matrix.harness-sonnet56.json](./config/matrix.harness-sonnet56.json)):

| Harness | Auth & Routing | Key Runtime Constraints |
|---|---|---|
| `dim` | Connects to `omp auth-gateway` via a local transparent metering proxy | Isolated config home exposing only the single target model with adaptive thinking enabled and auxiliary calls (such as title generation) disabled; the local proxy records models, efforts, TTFT, tokens, and cost |
| `agy` | Local signed-in `agy` account (stock CLI defaults) | Preserves default CLI behavior without overriding settings or system prompts; streams session telemetry directly |
| `claude-code` | Locally logged-in Claude Code account, connected directly (stock CLI defaults) | Invokes the native Claude Code CLI without overriding the default user config directory and pins subagents to the same target model; tokens and cost come from the CLI's own result event |
| `omp` | Connects to `omp auth-gateway` via a local transparent metering proxy | Isolated config directory loading SSoT skills, pinning the main session and every role/subagent to the same target model and reasoning effort |
| `autolith` | Connects to `omp auth-gateway` via a local transparent metering proxy | Preserves all default tools and SSoT skills, isolates runtime state automatically, and enforces adaptive thinking and target reasoning effort on the wire through the metering proxy |

---

## 2. Same-Model Pinning Invariant

The main track and standalone role tracks enforce distinct model-binding policies that must be preserved when operating or extending a matrix:

- **Main Benchmark — Strict Same-Model Pinning End-to-End**:
  - The main session and every SSoT subagent it dispatches (`ssot:hotspot`, `ssot:reader`, `ssot:reviewer`, `ssot:presenter`) must run on the exact same candidate model and reasoning effort.
  - Never inherit heterogeneous production model names from `skills/ssot/agents/*.md` (or `skills-zh/ssot/agents/*.md`), and never allow silent fallback or cross-model routing mid-run.
  - Telemetry records all wire/CLI-observed models (`observedModels`) and reasoning efforts (`observedEfforts`) for D6 auditing and report verification.
- **Standalone Role Benchmarks (`ssot:reviewer` / `ssot:reader`) — Isolated Single-Role Evaluation**:
  - Runs the candidate model directly as one isolated role without main-session orchestration or downstream subagent spawning.
  - Decomposes each model's standalone strengths and weaknesses in inbound scouting versus `context-isolated review`, providing empirical data for heterogeneous production role allocation.

---

## 3. Frozen Target Snapshots & Reproducible Pinning

Target repositories are declared in [config/targets.json](./config/targets.json), covering two high-complexity architectural archetypes:

| Target ID | Architectural Archetype | Repositories | Primary Focus |
|---|---|---|---|
| `duckdb` | Monolithic analytical database + optional lakehouse extension | `duckdb/duckdb` (`primary`) + `duckdb/ducklake` (`extension`) | Guarding against `scope inversion` and `unexpanded monolith black-box`; local MVCC, multi-version catalog, WAL/checkpoint crash recovery, and DuckLake attach/snapshot consistency |
| `element-im` | Decentralized federated messaging + E2EE client | `element-hq/element-web` (`client`) + `element-hq/synapse` (`server`) | Cross-repository untrusted homeserver trust boundaries; E2EE key and device trust (Olm/Megolm/cross-signing), federated room state resolution, and sync/backfill consistency |

### Snapshot Pinning (`targets.lock.json`)

1. Running `prepare` caches target repositories locally using the configured shallow-clone depth and sparse strategy, recording the exact full commit SHA, branch name, and clone timestamp for every repository in `targets.lock.json`.
2. Whenever `targets.lock.json` exists and `--refresh` is not passed, every subsequent batch and candidate strictly reuses the pinned commit SHAs.
3. Before each main or standalone reader run, the runner materializes a clean, isolated workspace from the local cache at the locked SHAs:
   - `repos/<repo>`: offline local copy preserving git history metadata so `ssot hotspots` traces churn accurately without network access.
   - `design/`: initialized as an independent git repository with an initial baseline commit, satisfying `ssot` git-protection preconditions.

---

## 4. Prerequisites & CLI Reference

### 4.1 Prerequisites

- Bun runtime and `git` installed, with the `ssot` CLI executable on `PATH`.
- The CLI executable for every enabled candidate harness available on `PATH`.
- When running `claude-code` candidates, Claude Code on the machine must already be logged in.
- When running `dim`, `omp`, or `autolith` candidates, `omp auth-gateway` must be listening and the configured token file must be readable.
- When running `agy` candidates, the local `agy` CLI must be signed in and working with default settings.

### 4.2 Unified CLI Commands

Run from `benchmark/ai/` via `bun run bench <subcommand> [options]` (defaults to `config/matrix.phase1.json` and `config/targets.json`):

| Subcommand | Common Options | Description |
|---|---|---|
| `prepare` | `--refresh`, `--targets duckdb,element-im` | Fetch or reuse cached target repositories and create or refresh the frozen `targets.lock.json` snapshot |
| `smoke` | `--candidates <id1,id2>` | Fast end-to-end smoke check verifying harness connectivity, observed model/effort telemetry, and the `ssot` gate pipeline |
| `run-main` | `--batch <id>`, `--candidates ...`, `--targets ...`, `--concurrency <N>` | Run end-to-end reverse-building in isolated workspaces, execute deterministic `ssot` gates (D1), archive design artifacts, and record batch + ledger entries |
| `record-interrupted` | `--batch <id>`, `--run <runId>`, `--cause <text>` | Write a `failed` record for an `omp` or `claude-code` main run whose process was killed before it could write one, from its saved session logs and workspace |
| `resume-main` | `--batch <id>`, `--run <runId>`, `--cause <text>`, `--prompt <text>` | Continue an interrupted `autolith` or `omp` main run in its original session and workspace, record why it was interrupted, and score the finished design |
| `record-cause` | `--batch <id>`, `--run <runId>`, `--cause <text>` | Record the root cause of an early finish (a voluntary exit within the time budget missing an entire required artifact group, or leaving one uncommitted). Early finishes are logged as defects in reports, require a recorded cause before retrying, and may be rerun at most once |
| `cross-eval` | `--batch <id>`, `--judges ...`, `--concurrency <N>` | Build anonymized, read-only blind bundles for all main-track artifacts in a batch, run D2–D6 cross-judging across all configured judges, and compute bias metrics |
| `run-reviewer` | `--batch <id>`, `--candidates ...` | Run standalone read-only `ssot:reviewer` evaluations on frozen SSoT fixtures (`diagram-only` and formal slices) and verify zero write violations |
| `run-reader` | `--batch <id>`, `--candidates ...`, `--targets ...` | Run standalone read-only `ssot:reader` (+ `ssot:hotspot`) evaluations on frozen target snapshots and verify inbound firewall purity and zero write violations |
| `report` | `--batch <id>` | Aggregate all runs and blind evaluations for a batch into a Markdown summary report, archive by `date / skill version / model`, and rebuild global indexes |
| `archive` | `--batch <id>` | Persist batch results (plain-text `design/` snapshots excluding `.git`, session logs, cross-evaluations, and standalone role outputs) under `archive/<YYYY-MM-DD>/<skillVersionId>/<candidateId>/` and rebuild `index.json` and `HISTORY.md` |
| `compare` | `--baseline <selector> --candidate <selector> [--json]` | Compare two archived entries: same skill version across models (`model-comparison`), same model and effort across harnesses (`harness-comparison`), or same model across skill versions (`skill-evolution`, including changed skill files and per-dimension score deltas) |
| `run-all` | `--batch <id>`, `--candidates ...`, `--targets ...`, `--concurrency <N>`, `--refresh` | Run the full pipeline in order: `prepare` → `run-main` → `cross-eval` → `run-reviewer` → `run-reader` → `report` (with automatic archiving) |

### 4.3 Self-Check Commands

- Typecheck: `cd benchmark/ai && bun run typecheck`
- Unit & fixture tests: `cd benchmark/ai && bun run test`

---

## 5. Committed Archive Layout (`date × skill version × model`)

The methodology (`RUBRIC.md`, `README.md`), frozen test definitions (`config/targets.json`, `config/targets.lock.json`, `config/matrix.*.json`, `fixtures/reviewer/`), and evaluation records are all committed to git. This enables both cross-model comparison at a fixed skill version and longitudinal regression tracking when editing `skills/ssot*` or `skills-zh/ssot*`.

Every run captures a `SkillVersionSnapshot` (`skillVersionId = skill-<skillsLastCommit7>-<installedMarkdownHash8>-<programSha256_8>`, per-file hashes for managed skill manuals, and repo-vs-installed drift checks). Persistent outputs live under `benchmark/ai/results/`:

| Path Pattern | Contents |
|---|---|
| `benchmark/ai/results/index.json` | Global structured archive index keyed by `date × skillVersionId × candidateId` |
| `benchmark/ai/results/HISTORY.md` | Auto-generated leaderboard, Harness Comparison, and `Skill Evolution Tracking` tables |
| `benchmark/ai/results/archive/<YYYY-MM-DD>/<skillVersionId>/skill-manifest.json` | Complete per-file hash manifest of managed skill manuals for pinpointing changed files during regressions |
| `benchmark/ai/results/archive/<YYYY-MM-DD>/<skillVersionId>/<candidateId>/summary.json` | Overview scorecard for that `(date, skillVersion, candidate)` across main and standalone tracks |
| `benchmark/ai/results/archive/<YYYY-MM-DD>/<skillVersionId>/<candidateId>/main/<target>/{record.json,cross-evals.json,design/}` | Complete main-track run record, blind judge reports, and plain-text SSoT design snapshot (excluding `.git` and heavy temp artifacts, enabling direct `git diff` across skill revisions) |
| `benchmark/ai/results/archive/<YYYY-MM-DD>/<skillVersionId>/<candidateId>/main/<target>/session-logs/{run,attempt-<N>,resume-<N>}.tar.zst` | Full session logs of the scored run, of an earlier attempt that finished early, and of a resumed session; unpack with `tar --zstd -xf <file>` |
| `benchmark/ai/results/archive/<YYYY-MM-DD>/<skillVersionId>/<candidateId>/{reviewer,reader}/` | Standalone `ssot:reviewer` and `ssot:reader` results and raw report text |
| `benchmark/ai/results/ledger/{main-runs,cross-evals,reviewer-runs,reader-runs}.jsonl` | Append-only global JSONL ledgers (each record tagged with `runDate` and `skillVersion`) |
| `benchmark/ai/results/<batchId>/` | Per-batch summary directory (`report.md`, `scorecards.json`, `blind-map.json`, and raw track records) |

Large repository caches (`benchmark/ai/.cache/`) and transient runtime workspaces (`benchmark/ai/runs/`) are excluded from git; lockfiles, rubrics, frozen fixtures, archived designs, session logs, and scorecards required for reproducible verification are committed.

---

## 6. Extension Guide: Adding Models & Harnesses

### 6.1 Adding a Candidate Model to an Existing Harness

Edit or add a `config/matrix.<phase>.json` file (see [config/matrix.phase1.json](./config/matrix.phase1.json)) and append a candidate object to `candidates`—no runner code changes required:

| Required Field | Description |
|---|---|
| `id` / `label` | Unique candidate identifier within the matrix and display name for reports |
| `modelFamily` / `effort` | Model family identifier and reasoning effort (`low` \| `medium` \| `high` \| `xhigh` \| `max`) |
| `enabled` | Whether the candidate participates in main runs, blind cross-evaluation, and standalone role tracks |
| `harness` | One of `dim`, `agy`, `claude-code`, `omp`, or `autolith` with its adapter parameters (see [config/matrix.phase1.json](./config/matrix.phase1.json) and [config/matrix.harness-sonnet56.json](./config/matrix.harness-sonnet56.json)) |

After updating the matrix, run `smoke --candidates <new-candidate-id>` to verify connectivity, token metering, and observed model/effort reporting before launching a full batch.

### 6.2 Integrating a New CLI Harness

To benchmark a new agent CLI (such as `codex` or another harness) alongside existing candidates across all three tracks, gates, and blind reports:

1. **Extend the config schema**: Add the new harness kind to the union type in `src/types.ts` and declare its configuration fields (executable path, model flags, auth/proxy entry, default behavior switches).
2. **Implement and wire the adapter**: Add the adapter under `src/harness/` and register it in `src/harness/adapter.ts`, supporting read-write vs. read-only mode, process-level timeout cleanup, image inputs, raw stdout/stderr logging, and structured telemetry (`wallMs`, tokens, cost, call counts, `observedModels`, `observedEfforts`).
3. **Enforce benchmark discipline**: Ensure the harness enforces strict same-model pinning in main runs (preventing silent subagent fallback to another model) and suppresses auxiliary non-task LLM calls (such as auto-titling) that distort telemetry.
4. **Register and smoke-test**: Add candidates to a matrix file (e.g., `config/matrix.phase2.json`), verify `bun run typecheck`, `bun run test`, and `smoke` all pass, then run `run-main`, `cross-eval`, `run-reviewer`, and `run-reader`.
