---
name: ssot-iterate
description: "Incremental SSoT intake during iteration or post-migration deep dives: dispatch ssot:hotspot and ssot:reader for vertical lifecycle slicing against C4 to triage structure, requirements, hazards, and legacy invariants; read-only. Read ssot and ssot-c4 first."
hide: true
---

# ssot-iterate: Incremental Admission for Iteration

Assumes an existing C4 baseline in `<design>` to triage what enters SSoT vs stays in code; IF absent, run `ssot-migrate` first.

| Field | Value |
|---|---|
| Input | `target` (local code dir, commit/branch diff, or local design doc); material path; design dir; hotspot report |
| Read | Materials in `target`; `<design>/structure/*.c4` & `<design>/requirements.md`. Never read `theory/`, `contract/`, `behavior/`, `.gen/` |
| Write | None |
| Run | Main session: `git rev-parse HEAD`, `ssot changes --base`; `ssot:hotspot`: `ssot hotspots <local-path>` |
| Output | Incremental admission report (`ITER-4`) |
| Escalate | Upper-level partition diverges from runtime boundaries: `ssot-write-level` with parent view ID |

## ITER-1 Main Session Procedure

1. Record start commit via `git rev-parse HEAD`. Dispatch `ssot:hotspot`, then `ssot:reader` with the report (even with zero hotspots).
2. Route each `{skill, target, reason}` downstream; escalate user decisions.
3. After all slices land, run `ssot changes <design> --base <start-rev>` and re-check by `ChangeKind`:
   - `equivalent`, `sampled-equivalent`, `precisification-resolved`, `added`: skip re-check.
   - `refinement`: re-check `non-uniqueness witness pair` of `spec.loose`.
   - `weakening`, `incomparable`, `breaking`, `inconclusive`, `removed`: re-review listed affected modules.
   - `concept-relation` (lists no affected items): re-review the annotated type against `VDM-3`, then judge remaining `hint.concept-flow` items.
   - `precisification-added` (lists no affected items): re-review variant owner and direct/transitive dependents under the new `precisification`.
4. Send unreviewed slices to verify skills; after all pass and commit, sync presentation per `ORCH-4` with start commit as `--base`.

## ITER-2 Scouting Rules (`ssot:reader`)

- **`vertical lifecycle slicing`**: Slice one complete lifecycle (create → progress → fault → convergence) or orthogonal control plane so it closes in-model. Put trusted underlying infrastructure (mutexes, consensus, crypto, transport) in `trusted computing base (TCB)`—do not expand.
- **Monolithic main `container`**: IF hosting a core `architectural locus`, expand coarse `component`s per `C4-1` (core vs merged peripherals vs optional extensions).
- **No unsolicited rewrites**: Update existing modules only for new requirements or new `falsifiable hazard`s passing `dual-signal triage`.
- **Keep internals in code**: IF connections, op guarantees, and `inv`s hold, leave algorithm/column/refactor/lock/cache/retry edits in code.
- **`defense-stripping`**: Strip locks, status enums, polling, or compensation jobs defending code/hotspots; state the boundary failure exposed without them.
- **`mechanism-boundary mode`** (only when user selects `C4-8`): Also extract host types/static gates, cross-process trust/degradation boundaries, concurrency/lifecycle boundaries, and `metadata codeRef` paths.

## ITER-3 `4-way triage`

Classify against current structure & requirements into 4 buckets (`none` if empty); tag `precisification` names when structure has variants:

1. **C4 structure changes**: Added/removed/edited elements, responsibilities, calls, deployment nodes, or internal blocks in a `container`. Tag view ID (or parent FQN); never tag `#contract` here.
2. **Requirements & `domain assumption`s**:
   - Unrecorded, intent-backed externally observable requirements: verbatim excerpt + citation per item. Elide tables, columns, formats, vendors, mechanisms with `...` (keep externally mandated formats/numbers).
   - Companion external-world facts + citations.
   - Allocation shifts on existing excerpts (e.g., `unformalized` built, `code` turned hotspot): ID, verbatim excerpt, current allocation, citation.
3. **Candidate hazards & `candidate legacy invariant`s** (do not preempt `ssot-judge`):
   - Hazards (interleaving, crash-restart drift, late/reentrant calls, concurrent writes to `source-of-truth store`): **location**, **1 falsifiable claim**, **signal** (locus, or hotspot file, fix short hash & subject, issue ID & summary), **current localization**.
   - List shared cross-boundary `value algebra`s needing `inv`/reduction/`law_*` here too; never invent C4 elements.
   - `candidate legacy invariant`s: location, observable restriction, missing-intent evidence.
4. **Items in code**: One-sentence rationale for excluding from buckets 1–3.

## ITER-4 Delivery Template

Omit tables, columns, DTOs/schemas, progress enums, locks, caches, retry params, status codes, stack traces. IF buckets 1–3 are empty, state: "Internal implementation change with unchanged connections and guarantees; no SSoT update required."

```markdown
### 1. Scope & Open Questions
- Paths read, slice scope, TCB, hotspot summary: <...>
- User decisions (conflicts, gaps, code fixed on one precisification): <none / items>

### 2. C4 Structure Changes
- <none / facts + {skill: ssot-write-level|ssot-write-deploy, target: <view ID>, reason}>

### 3. Requirements to Record
- Excerpts & domain assumptions: <none / verbatim + citation>
- Possible allocation shifts: <none / REQ-id + excerpt + current allocation + citation + {skill: ssot-requirement, target: <REQ-id>, reason}>

### 4. Candidate Hazards & Legacy Invariants
- <none / ITER-3 fields + {skill: ssot-judge, target: <location>, reason}>

### 5. Items Remaining in Code
- <category & rationale, incl. TCB>
```
