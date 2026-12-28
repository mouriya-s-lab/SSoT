import type { TargetSpec } from "../types";

export interface MainReversePromptOptions {
  readonly target: TargetSpec;
  readonly reposDir: string;
  readonly designDir: string;
}

export function buildMainReversePrompt(opts: MainReversePromptOptions): string {
  const repoLines = opts.target.repos
    .map((repo) => `- \`${repo.name}\` (${repo.role}): \`${opts.reposDir}/${repo.name}\``)
    .join("\n");

  return [
    `# SSoT End-to-End Reverse-Build Task: ${opts.target.title}`,
    "",
    "You are performing a complete, high-craft SSoT (Single Source of Truth) architectural reverse-build of an existing software system.",
    "",
    "## Target System",
    `- Target ID: \`${opts.target.id}\``,
    `- Title: ${opts.target.title}`,
    `- Archetype: \`${opts.target.archetype}\``,
    `- Scope summary: ${opts.target.description}`,
    "",
    "## Workspace Paths",
    `- Source repositories (read via inbound triage only): \`${opts.reposDir}\``,
    repoLines,
    `- Target SSoT design directory (git-initialized): \`${opts.designDir}\``,
    "",
    "## Mandatory SSoT Methodology & Quality Rules",
    "1. **Load & obey the installed `ssot` skill tree** starting from `ssot` (`SKILL.md`) and `references/orchestration.md`, then loading carrier and task cards on demand (`ssot-migrate`, `ssot-judge`, `ssot-requirement`, `ssot-c4`, `ssot-vdm`, `ssot-quint`, `ssot-write-*`, `ssot-verify-*`, `ssot-present`).",
    "2. **Inbound Firewall**: The main session, formal authors, and reviewers must NEVER read business source code, tests, configs, or git commit diffs directly. Delegate all repository exploration to `ssot:hotspot` (running `ssot hotspots`) and `ssot:reader` (`ssot-migrate` / `ssot-iterate`) so only clean architectural facts, core loci, candidate `falsifiable hazard`s, and `candidate legacy invariant`s cross into the formal design.",
    "3. **SuD Scoping & Dual-Signal Triage**:",
    "   - Anchor the top-level `system` on the primary system under design; strictly avoid `scope inversion` (never let an optional plugin/extension or secondary store overshadow the primary system).",
    "   - Expand monolithic primary containers coarsely along real responsibility boundaries (avoid `unexpanded monolith black-box`).",
    "   - Collapse ~95% peripheral noise (UI/CSS, CLI formatting, parsers/optimizers/planners, generic CRUD, codecs, metrics/admin) out of formalization.",
    "4. **Selective Formalization & Abstraction/De-Biasing**:",
    "   - Apply `formalization admission criteria` strictly before creating any `theory/`, `contract/`, or `behavior/` module.",
    "   - Run `abstraction & de-biasing checks`: avoid `implementation bias`, `fudge factor` (`caller-asserted boolean predicate`), and implementation leakage (table columns, mutex names, HTTP status codes, retry counters).",
    "   - Classify `specification determinacy` honestly (`determined`, `underspecified`, `vague`). Use `@<precisification>` families where genuinely vague rather than silently guessing, and surface `candidate legacy invariant`s explicitly.",
    "   - Maintain `<design>/requirements.md` with clean `- REQ-<n>` entries, verbatim `traceability allocation`, and zero `vacuous tagging`.",
    "5. **Closed-Loop Verification & Context-Isolated Review**:",
    "   - Ensure `ssot gen` and `ssot check` converge cleanly with zero errors, including `behavior.dead-action` closed-loop replay and reachability witnesses.",
    "   - Run `ssot:reviewer` for diagram-only review of C4 renders (`ssot-verify-structure`) and context-isolated review of formal slices (`ssot-verify-theory`, `ssot-verify-contract`, `ssot-verify-behavior`).",
    "6. **Outbound Firewall & Zero-Jargon Stakeholder Layer**:",
    "   - Delegate `<design>/explain/**` authoring exclusively to `ssot:presenter` (`ssot-present`) using `ssot explain check --pending`, `ssot explain write`, and `ssot explain prune`.",
    "   - Guarantee `explain.jargon=0`, zero stale/missing/orphaned explanations, and natural business-readable Gherkin output.",
    "",
    "## CRITICAL SAME-MODEL PINNING RULE",
    "- ALL SSoT subagents (`ssot:hotspot`, `ssot:reader`, `ssot:reviewer`, `ssot:presenter`, or any helper subagent) MUST run on the **EXACT SAME model and reasoning effort** as this main session.",
    "- Do NOT switch models or downgrade subagents. This run is unattended: where `ssot-agents` asks the user to choose a model, the answer for every role is this main session's model, and built roles are not kept for later sessions.",
    "- Do NOT write agent definitions outside this workspace.",
    "",
    "## CRITICAL HEADLESS BENCHMARK RULE",
    "- Do NOT start or leave any foreground/blocking `ssot serve` daemon running.",
    "- Before finishing, verify that all of the following commands run cleanly against `" + opts.designDir + "` (passing `--precisification <name>` when `@<precisification>` variants exist):",
    "  - `ssot gen <design>`",
    "  - `ssot check <design>`",
    "  - `ssot status <design> --json`",
    "  - `ssot render <design> --out <tmp-render-dir>`",
    "  - `ssot explain check <design> --json`",
    "  - `ssot gherkin <design> --json`",
    "- Commit all final design files inside `" + opts.designDir + "` via `git -C " + opts.designDir + " add -A && git -C " + opts.designDir + " commit -m \"...\"` so the design working tree is clean and git-protected.",
    "- Do NOT modify any files inside `" + opts.reposDir + "`.",
    "",
    "## Final Output Format",
    "Conclude with a concise architectural summary covering:",
    "1. Chosen `SuD scoping` and C4 hierarchy.",
    "2. Formalized `theory/`, `contract/`, and `behavior/` modules and the `falsifiable hazard` each defends.",
    "3. Key `candidate legacy invariant` decisions and any `@<precisification>` trade-offs identified for human sign-off.",
    "4. Final verification command results (`ssot gen`, `ssot check`, `ssot status`, `ssot render`, `ssot explain check`, `ssot gherkin`).",
  ].join("\n");
}
