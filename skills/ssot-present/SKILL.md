---
name: ssot-present
description: "SSoT outbound conceptual-translation card: run explain check --pending, explain write/prune, 5-category explain.jargon gate, and ssot diff --plan. Read ssot first."
hide: true
---

# ssot-present: Outbound Presentation and Visual Semantic Diff

Run by `ssot:presenter`. Pass `--prec <name>` when `@<precisification>` variants exist; pass `--lang en` or `--lang zh` to match user language.

| Field | Value |
|---|---|
| Input | `<design>`; `target` (module, `all`, or `diff`); language (`en` \| `zh`); optional `precisification`; optional `--base <rev>` |
| Read | `<design>/` formal carriers, `requirements.md`, `explain/**`, `diff/**` |
| Write | `<design>/explain/**` and `<design>/diff/**` only, via CLI |
| Run | `ssot explain check`, `ssot explain write`, `ssot explain prune`, `ssot diff`, `ssot gherkin` |
| Output | see `PRES-5` |
| Escalate | Formal definitions contradict `REQ-<n>`, missing business context, formal compile error (exit `2`), or dirty worktree / invalid `<rev>` on `ssot diff` (exit `2`): stop and return to main session |

## PRES-1 Probe Pending Items

Run `ssot explain check <design> --pending --json`; inspect only `missing`, `stale`, `orphaned`, `jargonViolations`, and `nameConflicts`. Add `--module <module>` for one module; for `all`, process module by module across `theory`, `contract`, and `behavior`. Read only pending modules, imported signatures, and attached verbatim `REQ-<n>` entries.

## PRES-2 Write and Re-Verify Overlays

1. Assemble annotation JSON for each pending module and write it:
   ```sh
   ssot explain write <design> <theory|contract|behavior> <module> (--stdin | --file <json>)
   ```
   - Cover all human-visible labels: module title/summary, types, fields, operations, functions, constants (`value:<name>`), enum `quotes`, participants (`participant:<id>`), rules, and scenario titles; customize `gherkin` only when needed (auto-derived otherwise).
   - Read each type's `knownNames` before naming it: copy the title and shared enum labels of `same-concept` types exactly; use `imported` names in prose. IF an existing name is wrong, THEN change it in every module of the group.
   - Keep `REQ-<n>` in descriptions for requirement links; never alter machine keys (`version`, `sourceKeys`, `traceTarget`).
   - Pass `--prec <name>` on every command for multi-`precisification` designs; see `READ-3.1` for variant vs. shared placement.
2. IF `explain write` exits `2` on jargon, THEN rewrite flagged fields and re-run. Run `ssot gherkin <design> --module <module>` to verify derived scenarios.
3. Run `ssot explain prune <design> --json` to remove stale entries for deleted definitions or modules.
4. Re-run `ssot explain check <design> --json`; confirm `missing`, `stale`, `orphaned`, `summary.jargon`, and `summary.naming` all equal `0`.

## PRES-3 Five-Category explain.jargon Firewall and Conceptual-Translation Whitelist

> [!CAUTION]
> `explain.jargon` scans `title`, `summary`, `description`, `concern[]`, `section`, `quotes` values, and `gherkin` on `ssot explain write` (exit `2`) and `ssot explain check` (exit `1`). Zero hits are required.

Translate high-dimensional mathematical notation into the audience's native domain language for cognitive load reduction:

| Category | Forbidden Terms in Human-Readable Fields (Rejected) | Native Domain Whitelist |
|---|---|---|
| 1. Carriers & engines | `VDM`, `VDM-SL`, `VDMJ`, `QuickCheck`, `Quint`, `LikeC4`, `ITF`, `AST`, `IR`, `Span(Set)`, `Span(Graph)`, `String Diagram` | Omit carrier names; use `Automated rule checks`, `Automated exploration` |
| 2a. Spec & contract terms | `PO`, `Proof Obligation`, `invariant`, `precondition`, `postcondition`, `ext rd`, `ext wr`, `post RESULT`, `frame condition`, `(pre\|post\|inv)_*`, `` `pre` ``/`` `post` ``/`` `inv` ``/`` `safety` `` | `Call prerequisites`, `Guaranteed outcome`, `Data consistency rules`, `Value rules`, `Always-true rules`, `Data read/write permissions`, `Business red-line rule` |
| 2b. Semantics & verification | `stuttering`, `precisification`, `supervaluation`, `underspecification`, `refinement`, `vacuity`, `uninterpreted function`, `function graph`, `dead action`, `causal slice`, `predicate`, `conjunct` | `Design option`, `Process crash & restart`, `Shortest reproduction path`, `Rule-constrained calculation` |
| 3. Types & formal operators | `token`, `quote literal`, `quote type`, `union variant`, `tagged union`, `inmap`, `munion`, `bool`, `nil`, `witness`, `<-:`, `:->`, `++`, `↦`, `∅` | `Unspecified-format value`, `Fixed option`, `One of`, `One-to-one mapping`, `yes/no`, `none`, `Key business scenario` |
| 4. Legacy metaphors & slogans | Box/wiring/feedback-line metaphors, film/lane metaphors, engineering slogans (state law, safety violation, theory algebra, reduction, pure value, state-space overflow) | `Shared business rules`, `Module business rules`, `Business operation`, `Stored data`, `Collaboration flow`, `Violation replay`, `Scenario replay`, `Business red-line conflict`, `Search limit reached (no conflict found)` |
| 5. Internal keys & raw tags | `(op\|fn\|val\|value\|inv\|property\|target\|participant):<id>`, `#contract`, `#business`, `#untrusted`, `#external` | Natural business names; C4 tags as `Has rules`, `Business domain`, `Untrusted zone`, `External system` |

- **No metaphors**: Never use physical objects, wiring, film terms, or engineering slogans for business rules or flows, including unlisted equivalents.
- **Module names**: `theory` = `Shared business rules`, `contract` = `Module business rules`, `behavior` = `Collaboration flow`.
- **Conceptual-translation rules**:
  1. Translate mathematical predicates into domain subjects and actions in the audience's native language (e.g., "Once an order item closes its lock window, reject later reservation requests"); never transcribe formulas symbol-by-symbol ("if X is in dom Y...").
  2. Write multi-outcome results as `Allowed outcome 1 / 2 (implementation chooses one)`, `precisification`s as `Design option (<name>)`, restarts as `Process crash & restart (run N)`.
  3. Keep technical IDs only in machine keys (`version`, `sourceKeys`, `traceTarget`) and `REQ-<n>`.

## PRES-4 Visual Semantic Diff (`ssot diff`)

> [!CAUTION]
> Diff units are atomic: nodes/relations in C4/deployment, modules/dependencies in `layers`, items/sections in HTML pages. Pure removals go to `removed`, pure additions to `added`, modified units once to `changed`; all three arrays are strictly disjoint.

Run when the main session requests comparison of committed changes:

1. Run `ssot diff <design> --base <rev> --plan --json` for affected diagram IDs and units to classify.
2. Build `{ "<diagram-id>": { "removed": [...], "added": [...], "changed": [...] } }` matching the plan.
3. Write via `ssot diff <design> --base <rev> (--stdin | --file <json>)`; IF exit `1`, THEN fix reported mismatches and re-run.
4. Run `ssot diff <design> --clear` when the main session ends comparison.

## PRES-5 Delivery Template

```markdown
- Slice: `ssot-present` / target=`<module | all | diff>` / lang=`<en | zh>` / precisification=`<name | none>`
- `explain`: write=`<modules or none>`; prune=`<count>`; `explain check --json` exit & summary=`<...>`
- `diff`: base=`<rev | none>`; diagrams=`<IDs or none>`; artifact=`<path or none>`
- `gherkin`: `<verified modules or unchanged>`
- Escalations: `<none / REQ contradiction, missing context, dirty worktree>`
```
