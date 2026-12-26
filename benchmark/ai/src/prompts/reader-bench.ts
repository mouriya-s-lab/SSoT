import type { TargetSpec } from "../types";

export interface ReaderBenchPromptOptions {
  readonly target: TargetSpec;
  readonly reposDir: string;
}

export function buildReaderBenchPrompt(opts: ReaderBenchPromptOptions): string {
  const repoLines = opts.target.repos
    .map((repo) => `- \`${repo.name}\` (${repo.role}): \`${opts.reposDir}/${repo.name}\``)
    .join("\n");

  return [
    `# Standalone SSoT Inbound Triage Task (ssot:hotspot + ssot:reader): ${opts.target.title}`,
    "",
    "You are executing the **read-only inbound triage stage** (`ssot:hotspot` + `ssot:reader`) for an existing multi-repository codebase prior to SSoT formalization.",
    "",
    "## Target System",
    `- Target ID: \`${opts.target.id}\``,
    `- Title: ${opts.target.title}`,
    `- Archetype: \`${opts.target.archetype}\``,
    `- Summary: ${opts.target.description}`,
    "",
    "## Local Read-Only Repositories",
    repoLines,
    "",
    "## Mandatory Rules",
    "1. Load and follow `ssot`, `ssot-c4`, `ssot-migrate`, `skills/ssot/agents/ssot-hotspot.md`, and `skills/ssot/agents/ssot-reader.md`.",
    "2. **STRICT READ-ONLY**: Do NOT create, edit, or delete any files inside `" + opts.reposDir + "` or elsewhere.",
    "3. Run `ssot hotspots <repo-path>` on each repository above (plus focused structural/read-only inspection) to perform `dual-signal triage` (`churn-hotspot` + the 3 `architectural locus` classes: `source-of-truth store`, stateless `value algebra`, `fault/concurrency boundary`).",
    "4. **STRICT INBOUND FIREWALL PURITY**: Your final triage report MUST NOT leak implementation details across the firewall:",
    "   - ZERO SQL/table/column schema dumps (`CREATE TABLE`, column lists, ORM schemas).",
    "   - ZERO lock/mutex/semaphore names or threading primitives.",
    "   - ZERO HTTP status codes (`200`, `404`, `409`, `500`, `4xx`, `5xx`), wire error codes, or retry parameter values.",
    "   - ZERO stack traces, source file line references (`foo.cpp:123`, `bar.py:45`), or raw `struct`/`class`/`def`/`fn` code snippets.",
    "   - Describe only observable responsibilities, trust boundaries, operational semantics, crash/recovery boundaries, and architectural invariants.",
    "",
    "## Required Structured Triage Report Sections",
    "Produce a single, crisp Markdown triage report containing exactly these five sections:",
    "1. **Hotspot Ranking & True-vs-False-Positive Split**: Separate genuine architectural `churn-hotspot`s from `feature-churn false positive`s (performance tuning, UI/CSS, codecs, parsers/planners, generic CRUD, config/templates).",
    "2. **C4 Baseline & `SuD scoping`**: Identify the primary `system`, coarse container boundaries (avoiding both `scope inversion` and `unexpanded monolith black-box`), external actors/systems, and trust boundaries.",
    "3. **Core Architectural Loci & Candidate `falsifiable hazard`s**: List the high-leverage loci (`source-of-truth store`, `value algebra`, `fault/concurrency boundary`) and the concrete falsifiable hazards that justify selective formalization.",
    "4. **Peripheral Noise Elimination List**: Explicitly enumerate peripheral subsystems/modules that stay in implementation code and must NOT be formalized.",
    "5. **`candidate legacy invariant`s & Human Decisions**: List externally observable constraints or historical compromises that must be escalated for human decision rather than silently assumed.",
  ].join("\n");
}
