---
name: ssot
description: "Core SSoT manual: bidirectional isolation, top-down DAG, formalization admission, traceability allocation, verdicts, slice SOP, diagnostics. Read first; main session also reads orchestration."
---

# SSoT Core Manual

Rules govern all tasks; companion manuals omit repeats. Main session reads [orchestration.md](references/orchestration.md) next; subagents read assigned carrier + card. Bilingual: `skills/` yields better English, `skills-zh/` better Chinese; install/default `--lang` auto-detect locale (`SETUP-1`).

## SSOT-0 Safety Red Lines and Bidirectional Isolation

> [!WARNING]
> 1. Inbound Isolation: Main session, authors, reviewers read only `<design>`, user notes, skill tree, `ssot:hotspot`/`ssot:reader` reports. Never read code, tests, configs, legacy docs, git history, diffs, or issue stacks (code/docs->`ssot:reader`; churn/issues->`ssot:hotspot`).
> 2. Outbound Isolation: Only `ssot:presenter` writes `<design>/explain/**` and `<design>/diff/**` via CLI; never hand-edit. Keep formal sources/comments in exact English terms—no narrative translations. Only main session runs `ssot serve`.
> 3. No Process State: Never store confirmed/reviewed/judged logs or workbench comments in `<design>`.
> 4. Git Protection: `<design>` must sit in a git worktree and be `git commit`ted after every edit; else `ssot` refuses. Run `git init` only with user approval.
> 5. Slice Scope: Edit only files in card `Write`; preserve others' uncommitted edits.

## SSOT-1 Three-Layer Model and Formalization Admission

```text
LikeC4 (structure/*.c4) ─gen▶ .gen/structure.json (leaf #contract 1:1 contract/<fqn>.vdmsl)
VDM theory (theory/<M>.vdmsl, zero state/ops) ─acyclic import▶ VDM contract (contract/<fqn>.vdmsl)
  ─gen▶ .gen/contract.qnt (read-only) ─import▶ Quint behavior (behavior/<M>.qnt) ─replay▶ unmodified VDM
```

- `top-down DAG`: Escalate missing upstream defs to owning slice; upstream never bends downstream (LikeC4: no `import` edges or fake `theory` elements; VDM never bends to Quint). Unattached contracts need no traces. Write only interface-invariant duties, constraints, order; omit mechanics, volatile details, rationale.
- `foundation-to-domain acyclic dependency`: VDM `import`s follow `theory ← foundation/store contract ← #business contract`, acyclic; C4 arrows unrestricted.
- `formalization admission criteria`: Default to C4; never formalize CRUD/trivial paths. Context/container views skip 3 gates; add `component`s on demand. Creating `theory`/`contract`/`behavior` must pass all 3 gates—stop on failure:
  1. Concrete `falsifiable hazard` exists (`REQ-*`/`ssot:hotspot`)?
  2. Localizable by C4 + ordinary compilation? IF yes, STOP.
  3. What invalid value, faulty module, or interleaving defect will formalization expose?
- Precision convergence: Model only minimal distinctions blocking `falsifiable hazard`, fulfilling `REQ-*`, or covering hotspot boundaries. State hotspots solely via calls/returns, crash/restart, persistence divergence—never columns, locks, status codes, stacks.
- Legacy code = clues only: Ban transpilation and model-to-code checks. Anchor top level on subject `system`; ban `scope inversion`. Expand monolithic primary `container`s holding core pivots (`C4-1`); never skip them to formalize only peripheral `store`s. Observable limits from optimization, trade-offs, compatibility, or missing intent = `candidate legacy invariant`s—neither codify nor drop without user sign-off.
- `dual-signal triage`: Deepen legacy loci only on: (1) `churn-hotspot` (repeated/cross-boundary fixes), or (2) 3 `architectural locus` classes (even low churn): `source-of-truth store`, shared `value algebra`, `fault/concurrency boundary` (crash, cross-trust, contention). Tuning, codecs, UI adapters, CRUD, config, templates = `feature-churn false positive`.

|Layer|`intentional underspecification` (off-hazard)|Boundary guard (`falsifiable hazard`/`REQ-*`/hotspot)|
|---|---|---|
|`theory module`|Omit; keep `single-owner` IDs/enums in `contract module`|Minimal types/`inv`/pure fns/`law_*` for shared algebras/falsifiable laws, replacing `fudge factor`s|
|`contract module`|Signatures only; `token`, `is not yet specified`, minimal `post`|Required `state`/`pre`/`post`/`inv`; `import` shared algebras from `theory/`; ban `caller-asserted boolean predicate`s|
|`behavior module`|Omit unrelated modules; minimal `state variable`s; IDs as `str`|Involved contracts + interleaving/hotspot `participant`s (crash, reordering, reentrancy)|

Classify every def by `specification determinacy` first. Never collapse `vague` into `underspecified` or guess `determined`:

|`specification determinacy`|Meaning & owner|Notation|
|---|---|---|
|`determined`|Single interpretation, unique value (design-time)|Explicit bodies, `struct`, `post` fixing unique post-state|
|`underspecified` (`implementation-defined`)|Single interpretation, multi-value (build-time choice)|Implicit `pre`/`post` fns, `token`, `opaque type`, `FnGraph_<fn>`|
|`underspecified` (`nondeterministic`)|Single interpretation, multi-value (per-call; unresolved; callers hold for all)|Implicit ops, `or` `post`; per-step `nondet`|
|`vague`|Candidate `precisification`s (user runs `resolve`)|`@<precisification>` family (`READ-1`/`READ-2`); unwritten->`unformalized`|

## SSOT-2 Requirements Ledger and `traceability allocation`

`<design>/requirements.md` is non-carrier, shared across `precisification`s (`requirements@*.md`->`precisification.name`); omit req checks if absent.

- Syntax: Top-level `- REQ-<n> <text>` (`*`/`+`->`requirement.format`), verbatim text, indented non-list continuations. Children: `- all: <targets>` or `- "<verbatim excerpt>": <targets>` (ASCII `:`/`,`), no rationale; targets: `structure`/`theory`/`contract`/`behavior`/`code`/`unformalized`:
  ```text
  - REQ-7 Cancel order releases reserved stock permanently.
    - "releases reserved stock permanently": contract, behavior
  ```
- Anchors: Contiguous `--`/`//` comments (no blank line) directly above fulfilling VDM/Quint decl (or `module`), listing full `REQ-<n>` tokens (word-boundary, no ranges); never in LikeC4. Ban `vacuous tagging` on unconstrained `= token` (no `inv`) or `is not yet specified` (no `pre`/`post`): drop anchor or add constraint.
- Sync & ownership: Allocations/anchors match bidirectionally per `precisification`; unsettled excerpts need anchored defs in every branch. Writing slices edit only own `allocation target` (`unformalized` if emptied), never text/excerpts; route splits, `structure`/`code`/`unformalized`, missing allocations, or unmatched excerpts to `ssot-requirement`.

## SSOT-3 Verdicts and Remedies

|`verdict`|Criteria|Action|Blocking|
|---|---|---|---|
|`blocker`|Hard-rule breach, overmodeling, missing `REQ-*`/hazard constraint, vacuous property, logic/state/boundary bug, illegible/wrong C4 hierarchy/edges, in-slice error|Return to writing slice to fix/prune and recheck (`escalate` if upstream)|Yes|
|`non-blocking`|Naming/readability suggestions, minor tweaks|Note in summary; do not reject|No|
|`tooling-bug`|Valid source, bad diagram (mismatch/`visual occlusion`/legend breach), or checker/`ssot eval`/replay contradicts spec|Escalate to user with diagram ID/cmd output + location; never warp design|No|
|`human-decision`|`vague` choice, oversized view split (`READ-6`), unsourced/conflicting comment vs. def, `candidate legacy invariant`, clarification|Escalate with `minimal distinguishing trace` + options; never decide for user|Suspend|

- `minimal-admission` first: Verify provenance first. Defs without `REQ-*`, admitted `falsifiable hazard`, or observer/consumer = `blocker`: delete, unexport, or demote to `token`/`is not yet specified`. Never self-justify via header promises or fabricated downstream refs.
- `anti-overmodeling & anti-scope-creep`: Never invent faults outside `REQ-*`/hazards, demand expanding off-hazard `token`/`is not yet specified`, add undeclared infra, or reject `intentional underspecification` as missing constraints/vagueness. Never fabricate elements/exports/guards/constraints to silence diagnostics.
- Comment vs. def conflict: Keep sourced side, fix other; IF unsourced/conflicting, THEN `human-decision`.

## SSOT-4 Slice Verification and Delivery SOP

Compute view set V from `.gen/structure*.json` (`parent`, `contract`, view `of`) + `import`s; write/review share V. Parent view = parent's view showing element (lexicographically first `id` if multiple), or `index` for top-level:

|Slice|View set V|
|---|---|
|`ssot-write-level`/`ssot-write-deploy`|Level view (`target`)/`index` (`--guard-base` lists all deploy edits)|
|`ssot-write-theory`(T)/`ssot-write-contract`(E)|Parent views of contracts importing T (direct/transitive; may be empty)/parent view of E|
|`ssot-write-behavior`(Q)|Parent views of Q's contracts (from `reason` if uncreated; may be empty)|

Execute writing slices in order:

1. Baseline: `git rev-parse HEAD`.
2. Gen & check: `ssot gen <design>`, then `ssot check <design> --view <V>` per view (full `check` if V empty). Fix in-slice errors, hand off rest (exit `1` allows handoff); fix confirmed in-slice `info` per carrier manual, pass rest to review.
3. Render: Structure/deploy slices only run `ssot render` to inspect PNGs; theory/contract/behavior never inspect images/screenshots.
4. `write-scope guard`: `ssot check <design> --view <V> --guard-base <baseline>` (`--view index` if V empty; lists out-of-scope edits only, never replaces full checks). Keep `Write`+`.gen/` edits; revert only own out-of-scope edits; rerun `ssot render` if structure/deploy reverted.
5. Deliver: Use template below; cards add only extra fields.

```markdown
- Slice: `<skill>` / target=`<target>`
- Changes: <files; @<precisification>; deletion path>
- Requirements: <REQ-* anchors, allocation edits, IDs for ssot-requirement>
- Verification: <cmd & exit>; warning/info: <items/none>; handed-off errors: <diag -> skill/target>
- Write-scope guard: <per item: kept / reverted / third-party>
- Review package: <design path & diags; structure: ordered C4 PNGs by precisification>
```

- `deletion path` (module ruled unjustified by `ssot-judge`/review): Delete module + all `@<precisification>` files; list callers for their write skills; drop `allocation target` in `requirements.md`, route emptied excerpts to `ssot-requirement`; flag stale `explain/` for `ssot:presenter`.
- Upstream defect: Revert faulty edits (keep/report valid unrelated edits), `escalate` facts to owning skill/`target`; never work around downstream.
- Multi-`precisification`: `gen` builds all, rejects selection flags; `check`/`status` default to all; `render`/`serve`/`eval`/`gherkin`/`explain`/`diff` require `--precisification <name>` (`--prec <name>`). Slice `Write` covers all `@<precisification>` variants; run `resolve` (`READ-5`) once decided.
- Deadlines: `check`/`status`/`render` may take minutes; set timeout, never pass `--verbosity 1`. Exit `3` (`resource.deadline`) = incomplete, not rejection/error: authors report verbatim; reviewers never approve past it.

## SSOT-5 Diagnostic Triage

Read raw diagnostic text first; owners in `CLI-4`.

- `error` (must fix): Route to owner. `gen.stale`: rerun `ssot gen` only; blocked downstream has no verdict until rechecked. `replay.*`: `ssot-write-behavior` first; escalate only if contract proven wrong.
- `warning` (non-failing): Only `resource.deadline` exits `3`. `po.blocked`: fix root-cause error first; `behavior.nonlocal-read`: per-item review.
- `info` (not errors to zero out): Reviewer judges each with rationale:
  - `po.inconclusive` = `epistemic unknown` (unproved/unrefuted, not multi-value license). `exhausted` = all candidates tried (not full domain); `vacuous` = none met premise (unchecked); `partial` = subset tried; `not run` states why. Latter two -> `warning` if `variant`s uncovered.
  - Probe key `vacuous`/`partial`/`not run` via `ssot eval`: counterexample->finding; else log tried instances + unproved status. Type error in VDMJ-generated `PO` = `tooling-bug`.
  - `spec.loose` = `semantic underspecification` (multi-output allowed); `non-uniqueness witness pair` satisfies all `inv`. Check only `REQ-*`/hazard-questioned items for `vague` miscast as `underspecified`.
