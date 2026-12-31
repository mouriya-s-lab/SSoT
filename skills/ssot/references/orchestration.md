# SSoT Main-Session Orchestration Manual

Main session only: routing, dispatch, preview, closeout. Slice rules live in `ssot` and task cards.

> [!WARNING]
> Never attach main-session reasoning, drafts, or expected verdicts when dispatching subagents. Only main session runs persistent `ssot serve`; never substitute `ssot render` PNGs or prose pages for the user.

## ORCH-1 Task Routing

Executors read `ssot` first, then companions and card. Cards compose via 6-row interfaces (`Input`/`Read`/`Write`/`Run`/`Output`/`Escalate`); skill tree is always readable.

|Scenario|Skill/Command|`target`|Companions beyond `ssot`|
|---|---|---|---|
|Structure/Deploy|`ssot-write-level`/`ssot-write-deploy`|View(`index`)/deploy(`index`)|`ssot-c4`|
|Theory/Contract|`ssot-write-theory`/`ssot-write-contract`|`theory module`/fqn(`global` for `gen.stale`)|`ssot-vdm`|
|Behavior|`ssot-write-behavior`|`behavior module`|`ssot-vdm`+`ssot-quint`|
|Verify|`ssot-verify-structure`/`ssot-verify-theory`/`ssot-verify-contract`/`ssot-verify-behavior`|View/module/fqn|Matching carrier (+`ssot-vdm` for behavior)|
|Presentation|`ssot-present` (`ssot:presenter`)|Module/`all`/`diff`|None|
|Req/Judge|`ssot-requirement`/`ssot-judge`|`REQ-<n>`/locus or `falsifiable hazard`|+`ssot-judge` for req|
|Iterate/Migrate|`ssot-iterate`/`ssot-migrate`|Changed path/repo root|`ssot-c4`|
|Alignment|`ssot-align`|`<design>`|All 3 carriers|

Users may opt into `mechanism-boundary mode` (`C4-8`) for deep host/runtime/compiler analysis (mutually exclusive with default).

On-demand: [readings.md](readings.md) (multi-`precisification`), [serve-and-explain.md](serve-and-explain.md) (preview/comments/`explain`/`ssot diff`), [cli-reference.md](cli-reference.md) (exits/`changes`/owners), [glossary.md](glossary.md) (terms/pages), [ssot-agents](../../ssot-agents/SKILL.md) (build subagents), [setup.md](setup.md) (install), [theory-rationale.md](theory-rationale.md) & [sources.md](sources.md) (rationale/lit).

## ORCH-2 Orchestration and Gating

Skills never call each other; handoffs emit `{skill, target, reason}` for main-session routing:

- `sequential dispatch`: Judge->write->verify. Run `ssot render` before review for structure/deploy only; on `struct.view-size`, run `READ-6` first, then review once split or user-waived.
- `review-fix loop`: Dispose per `SSOT-3`; pass on clean checks + zero in-slice `blocker`s—never chase zero findings.
- `parallel dispatch`: Run slices with disjoint write files concurrently.
- `escalation`: Route upstream defects to owning upstream write skill.
- `precondition gating`: Iterate/req/judge need C4 baseline (`ssot-migrate` if absent); contract needs leaf `#contract` + error-free `theory`; behavior needs error-free attached contracts + `theory`.

Use `ssot status <design>` for next step (`frontier` `{kind, skill, target, reason}`); `frontier: none` implies neither fulfilled reqs nor sufficient C4 depth. Run `ssot changes <design> --base <rev>` (`CLI-3`) for impact.

## ORCH-3 Command Quick Reference

Usage, options, exits, signals: `ssot --help` and `ssot <cmd> --help`.

|Command|Purpose|
|---|---|
|`ssot setup`|Sync skills, install VDM/render/Quint evaluator, verify PATH (`SETUP-1`..`SETUP-3`)|
|`ssot gen`|Regenerate `.gen/structure*.json` + `.gen/contract*.qnt`|
|`ssot check`|Verify reqs, compile, `gen.stale`, sim, replay, POs, `spec.loose`; `--view`/`--guard-base`|
|`ssot render`|Compile LikeC4 only; export C4 PNGs as `<path>\t<id>\t<relation-count>`|
|`ssot serve`|Human workbench, comment hooks, hot reload|
|`ssot gherkin`|Derive Gherkin from compiled modules + `explain/`|
|`ssot explain`|`ssot:presenter` only: check/write/prune `explain/`|
|`ssot diff`|`ssot:presenter` only: tri-state `visual semantic diff` in `diff/`|
|`ssot eval`|Evaluate unmodified VDM (counterexamples, boundaries, `law_*`)|
|`ssot status`|Full check + highest-priority `frontier`|
|`ssot changes --base`|Diff vs. `<rev>` into 12 English `ChangeKind` values + affected downstream|
|`ssot hotspots`|Rank git churn/co-change pairs; trace fix commits + issues/PRs|

## ORCH-4 Preview and Presentation Closeout

1. Run persistent `ssot serve` in background (one per `precisification`); attach URL in every reply and cite route + title per diagram. Missing `adeck`: `SERVE-1`.
2. Handle comments via `adeck comment list/reply`; `resolve` only after user confirms (`SERVE-2`).
3. After `context-isolated review` pass + `git commit`, dispatch `ssot:presenter` to sync `explain/`; add `--base <rev>` for `visual semantic diff`. `ssot serve` hot-reloads automatically.

## ORCH-5 Subagent Dispatch

`agents/` holds 4 role templates. Before the first dispatch, build the roles you need for this session with [ssot-agents](../../ssot-agents/SKILL.md) (`AGT-1`..`AGT-5`).

|Subagent|Dispatch input|
|---|---|
|`ssot:reviewer`|Verify skill, `target`, review package below|
|`ssot:reader`|`ssot-iterate`/`ssot-migrate`, `target`, source paths, `<design>` (if any), hotspot report|
|`ssot:hotspot`|`target` (local path for iterate; repo root for migrate) + `<design>` (if any); run first, pass report verbatim to `ssot:reader`|
|`ssot:presenter`|`<design>`, `target`, language, optional `precisification`, optional `--base <rev>`|

|Review type|Package for `ssot:reviewer`|
|---|---|
|Structure (`diagram-only review`)|Ordered C4 PNGs from `ssot render`; withhold `<design>`, diags, reqs, commentary|
|Theory/contract/behavior|`<design>` + `ssot check --view` diags per view in V (full `check` if V empty); withhold rendered images|

Label packages per branch in multi-`precisification` mode. Forward subagent reports verbatim.
