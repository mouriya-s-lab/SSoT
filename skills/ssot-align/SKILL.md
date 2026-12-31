---
name: ssot-align
description: "Align an existing SSoT design to current manuals and CLI using current design files only (no SSoT history or code): assess upstream compile gating, run 6-dimension conformance audit, emit DAG wave orders; read-only. Read ssot and all three carrier manuals first."
hide: true
---

# ssot-align: Current-Standard Alignment for SSoT Designs

> [!WARNING]
> Evaluate `<design>` solely from current artifacts against current manuals and `ssot`. Never read SSoT's git history, changelogs, or old assumptions, and never read production code or non-SSoT docs.

| Field | Value |
|---|---|
| Input | `<design>`; optional local scope (default: full design) |
| Read | All files under `<design>/`; all 3 carrier manuals & reference manuals |
| Write | None |
| Run | `ssot check <design>`, `ssot explain check <design> --json` (read-only), `ssot render <design>`; `git rev-parse HEAD` & `ssot changes --base` before/after |
| Output | See `ALN-5` |
| Escalate | Flattened/hard-coded `vagueness` or ungrounded requirement-carrier conflict: user; placement re-check: `ssot-judge` |

## ALN-1 Inventory & `upstream compile gating`

1. Record baseline commit via `git rev-parse HEAD`.
2. List all `@<precisification>` files and any stray files outside current layout (`requirements.md`, `structure/`, `theory/`, `contract/`, `behavior/`, `.gen/`, `explain/`, `diff/`).
3. Run `ssot check` with generous `--deadline` and read-only `ssot explain check`. IF exit `3`, raise `--deadline` and rerun; never treat exit `3` as clean.
4. IF upstream errors block downstream (`precisification.*`, upper `compile.*`, `struct.*`, `theory.module`, `contract.module`, `gen.stale`), skip `ssot render` (ignores `.gen/`, cannot replace `check`), output Wave 1 only with preliminary Wave 2 notes, and re-enter after Wave 1 clears. For local scope, proceed if audited layers compile, simulate, and replay cleanly.
5. When unblocked, run `ssot render` with sufficient timeout to verify C4 export completeness, then clean temp output.

Wave 1 dispatch order (ownership in `CLI-4`): `precisification.*` → `compile.c4` & `struct.*` → `.gen/structure*` `gen.stale` → theory errors → contract errors → `.gen/contract*` `gen.stale` → behavior errors → requirement errors.

## ALN-2 `6-dimension conformance audit`

Once unblocked, audit norm drift the CLI may not flag as `error`:

| Dimension | Audit Focus | Owner |
|---|---|---|
| 1. Requirements | `requirement.allocation`, `hint.requirement-unallocated`; `REQ-*` leaked in `.c4`; abused anchors | `ssot-requirement` + write skill |
| 2. Cross-layer dedup | Diff `.gen/contract*.qnt` `pure def`/`pure val`/`FnGraph_<fn>` vs handwritten behavior copies; triage each `gen.function` (make lowerable, use `FnGraph_<fn>`, or keep) | `ssot-write-behavior`; theory/contract write skill if needed |
| 3. Layering & overmodeling | Fake C4 elements/`#theory`; over-split `component`s; unadmitted modules; single-business items in theory; `fudge factor` ops; progress fields in `state`/behavior `var`s | `ssot-judge` or write skill |
| 4. `specification determinacy` | Proper `spec.loose`, implicit defs, `token`, `is not yet specified`, ungrounded explicit bodies, per-step `nondet`; complete variants differing only at ambiguity | Write skill; user if flattened or choice unclear |
| 5. Unchecked rules | `ext wr` unconstrained in an `or` branch; `safety` conjuncts missing `val witness*`; explicit functions missing or contradicting expected-spec comments | Write skill |
| 6. Directives & presentation | `@title`/`@hazard`/`@contracts`, `epoch_<id>`; narrative translations mixed into formal sources; `explain/` freshness, `explain.jargon`, missing `REQ-*` links | Directives: write skill; `explain/`: `ALN-4` |

## ALN-3 Wave 2 Ordering

- Order: structure & deploy → requirement excerpts → theory → contract → `ssot gen` → behavior. Route splits/merges, `#contract` removals, and ownership shifts via `ssot-judge` first.
- Require zero upstream `error`s before launching dependent slices.
- In `reason`, cite only exact location, violated rule, and factual source.
- Let `ssot gen` prune stale `.gen/*@*`; list stray non-SSoT docs for user confirmation before removal.

## ALN-4 Closure

1. Run `ssot changes <design> --base <start-rev>`. Deltas should be `equivalent`, `sampled-equivalent`, or intended `refinement`; audit unexpected `weakening`, `incomparable`, `breaking`, `inconclusive`, or `removed`.
2. Dispatch `ssot:reviewer` across every view and module (changed or not); route `blocker`s to write skills or `ssot-judge` and re-verify until zero `blocker`s remain.
3. Commit, then sync presentation per `ORCH-4`.

## ALN-5 Delivery Template

Translate user-decision items into the audience's native domain language: state scenario, current behavior, and option differences without identifiers, enum names, or line numbers.

```markdown
### 1. Inventory & Gating
- Start: `<hash>`; Artifacts: structure=<n> / theory=<n> / contract=<n> / behavior=<n> / variants=<list> / legacy=<list>
- `ssot check` exit=<code>; Blocked=<none / layer & reason>; `explain check`=<fresh/stale/missing/orphaned/jargon/naming>
- Clear Wave 1 before re-entry: <yes / no>

### 2. Wave 1
- <none / ordered {skill, target, reason}>

### 3. Wave 2 (6-Dimension Work Order)
- Order: <...>
- Dimensions 1..6: <each: none / {skill, target, reason}>
- Info routed to review: <by slice>

### 4. Full Review Slices
- Structure: <view IDs>; Theory: <modules>; Contract: <FQNs>; Behavior: <modules>

### 5. Pending Presentation Sync
- <missing/stale/orphaned/jargon counts; modules needing REQ-* links or rewrites>

### 6. User Decisions
- <none / ID + business question + current behavior + A/B/C outcome differences>
```
