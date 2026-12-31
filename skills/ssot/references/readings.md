# `precisification` and `precisification family` Operations Manual

When a design has unresolved `vagueness`, SSoT follows `supervaluation` by maintaining parallel candidate `precisification`s at the file level (forming a `precisification family`), rather than mixing undecided branches into one file or flattening them into `underspecification`. This manual defines naming, authoring rules, the command matrix, cross-branch diagnostics, and the `resolve` procedure.

## READ-1 Naming, `materialize`, and Validity Rules

### READ-1.1 Naming and Scope

- `@<precisification>` files are recognized only in design source and presentation directories: `structure/*.c4`, `theory/*.vdmsl`, `contract/*.vdmsl`, `behavior/*.qnt`, `explain/**/*.json`, and `diff/**/*.json`.
- Use the filename format `<base>@<precisification>.<ext>` (for example, `structure/core@optimistic.c4`, `theory/Money@banker.vdmsl`).
- `<precisification>` names must match `^[A-Za-z][A-Za-z0-9_]*$` (starting with a letter, containing only ASCII letters, digits, and underscores).
- An `@` in non-source files (images, derived files under `.gen/`) has no special meaning and never defines a `precisification`.
- Dangling symlinks and symlinks to directories inside `<design>` are never followed.
- Never create `@<precisification>` variants of `requirements.md`; all `precisification`s share one requirements ledger.

### READ-1.2 `precisification.name` Error Triggers

Any condition below emits `precisification.name` (`error`) while remaining checks continue:

1. A design source filename contains `@` but does not match `<base>@<precisification>.<ext>` (or the name fails `^[A-Za-z][A-Za-z0-9_]*$`): the file is excluded from all `precisification`s.
2. A `requirements@<precisification>.md` file exists: the file is ignored.
3. Two names differ only in letter case, or collide after conversion to a `ssot serve` page slug: the lexicographically later name is excluded from all commands.

### READ-1.3 `precisification family` Modeling Defects

Before materializing any branch, the tool scans file groups across `structure/`, `theory/`, `contract/`, and `behavior/` and emits the diagnostics below (`warning` unless noted as `error`). Comparisons ignore whitespace, blank lines, and full-line comments while preserving `REQ-*` tokens in comments:

| Diagnostic | Trigger | Remedy |
|---|---|---|
| `precisification.duplicate-variant` | A variant matches its group's shared file, or two or more variants in a group have identical content | Delete variants matching the shared file; collapse duplicate variants into one shared file |
| `precisification.partial-coverage` | A file group has no shared file and omits one or more `<precisification>`s, leaving the file absent when materialized | Add a shared file or the missing variants; for unrelated decision points, follow the row below |
| `precisification.cartesian-product` | Content-varying file groups partition into 2+ independent choices (each choice may span multiple groups) whose option-count product equals the distinct `<precisification>` count (missing file counts as an option) or misses only a subset; multi-choice groups are listed at the end | Ask the user to `resolve` one decision point first, or split into separate designs |

Severity and handling of `precisification.cartesian-product`:

- **`error`**: 3 or more independent choices, or more than 6 distinct `<precisification>`s. `check`, `status`, and `gen` report only this diagnostic and expand no branches; passing `--prec <name>` downgrades it to `warning` and checks that single branch normally.
- **`warning`**: Smaller products, or cases with too many variation patterns for product detection; for the latter, verify individually that every `<precisification>` answers the same decision point.
- Any number of candidate answers to a single decision point is not a product and never triggers this diagnostic.

### READ-1.4 `materialize` and Out-of-Language Generation

- `<precisification>` names are global across the design; all identically named files assemble into one complete candidate specification, while plain files without `@` are shared across all branches.
- During checking or generation, the tool materializes a complete design view per `precisification` (picking `@<name>` when present, otherwise the shared file).
- `ssot gen` writes `.gen/structure@<name>.json` and `.gen/contract@<name>.qnt` for every `precisification` and prunes stale `.gen/*@*` files.
- `precisification family` mechanics stay strictly outside VDM-SL and Quint syntax.

## READ-2 Authoring Rules per Layer

- **Self-contained files**: Every `@<precisification>` file must be a complete, independently compilable file for that branch; never branch conditionally inside one file or stack competing options into one diagram or module.
- **Differ only at the `vagueness` point**: Keep identical text across branches everywhere except at the unsettled decision point.
- **Reuse names across layers**: IF another file already named `<precisification>` for the same decision point, THEN reuse that exact name.
- **Derive downstream variants only on demand**: Create a downstream `@<precisification>` file only when its own content changes across branches; otherwise keep it shared.
- **Expand one independent choice at a time**: Never multiply independent choices into composite names (such as `ceil_loose`, `floor_strict`); `resolve` one first (`READ-1.3`).
- **Place at lowest cost**: IF a choice reduces to a pure value-algebra difference, THEN author `@<precisification>` files in `theory/` to avoid unnecessary spread into `contract` and `behavior`.
- **Branch-specific laws**: Put `law_*` promised only by some branches exclusively in those branch files, never in shared files.
- **Structure and behavior specifics**:
  - Name structure variants `structure/<base>@<precisification>.c4`.
  - Name behavior variants `behavior/<module>@<precisification>.qnt`, keeping the module name `<module>` and import path `../.gen/contract` (materialization binds the branch's generated contract automatically).
  - Never collapse user-facing `vagueness` into per-step `nondet` or multiple candidate `FnGraph_<fn>` tables in behavior.

## READ-3 Command Matrix in Multi-`precisification` Mode

When a design has at least one `@<precisification>` file, subcommand rules for `--precisification <name>` (short alias `--prec <name>`) are:

| Command | `--precisification` / `--prec` requirement | Multi-`precisification` behavior |
|---|---|---|
| `ssot check` | Optional (omitting runs all) | Materializes each branch and merges identical diagnostics with `[all precisifications]` or `[precisifications: ...]`; stops without expanding on `precisification.cartesian-product` error (`READ-1.3`) |
| `ssot status` | Optional (omitting runs all) | Computes `frontier` per branch; merges identical `{skill, target, reason}` with `"precisifications": "all"` or a list; lists family-level `warning`s alongside |
| `ssot changes` | Optional (omitting runs all) | Compares all branches present on either baseline or working tree and detects `precisification-resolved` / `precisification-added` |
| `ssot gen` | **Forbidden** | Generates `.gen/*@<name>.*` for all branches and prunes stale derived files |
| `ssot render` | **Required** | Exports C4 PNGs for one branch per run; export and label each affected branch for self-check and review |
| `ssot serve` | **Required** | Serves one branch at `html/ssot-<slug>--<name>` (appending `--en` for English); run one main-session terminal per branch |
| `ssot eval` | **Required** | Evaluates expressions or refutes `law_*` in the materialized environment of that branch |
| `ssot gherkin` | **Required** | Exports or prints Gherkin specs for that branch |
| `ssot explain` | **Required** | `ssot:presenter` runs `check`, `write`, or `prune` for that branch |
| `ssot diff` | **Required** | `ssot:presenter` runs `--plan`, writes, or clears `design/diff/` for that branch |

### READ-3.1 Placement Rules for `ssot explain` and `ssot diff`

- **`ssot explain write --prec R`**: IF the target module comes from a `@R` carrier file in branch `R`, or `<module>@R.json` already exists in that locale directory (`explain/<layer>/` or `explain/en/<layer>/`), THEN write `@R.json`; OTHERWISE write shared `<module>.json`. `write` never deletes files.
- **`ssot explain prune --prec R`**: Prunes or empties only overlay files actually loaded under branch `R`; a shared `<module>.json` is deleted only when no carrier matches it under **any** `precisification`.
- **`ssot diff --prec R`**: Always writes `design/diff/[en/]diff@R.json`, affecting only branch `R`'s preview page; both baseline and HEAD are materialized under branch `R` before diffing (`SERVE-6`).

## READ-4 Cross-`precisification` Diagnostics, Distinguishing Evidence, and Review

### READ-4.1 Cross-`precisification` Diagnostic Tags

- `[all precisifications]`: Diagnostic holds across every branch and remains valid regardless of which branch the user later selects via `resolve`.
- `[precisifications: a, b]`: Diagnostic occurs only in the listed branches. Delivery and review reports must preserve branch tags verbatim.
- `precisification.*` diagnostics describe the variant file set itself and always carry `[all precisifications]`; always recheck after `resolve` rather than carrying over prior results.

### READ-4.2 Per-`precisification` Consistency and Fix Discipline

- Every `precisification` must be self-consistent. An `error` tagged `[precisifications: ...]` indicates a defect in those branches; fix it in the affected `@<precisification>` (or shared) file.
- Never make branches identical just to silence an error, and never weaken `safety` or `inv` to hide a violation.
- IF a branch's `error` proves it cannot satisfy a shared `REQ-*`, THEN do not patch around it—present it to the user as elimination evidence for that candidate.

### READ-4.3 Distinguishing Evidence and Review Delivery

- Present three kinds of distinguishing evidence when comparing candidate options for the user:
  1. Branch-specific `info` diagnostics (such as `spec.loose` or `replay.outcome`).
  2. Divergent outputs on the same input from `ssot eval --prec <name>` (and differences shown on `examples:<M>`).
  3. Distinguishing inputs where a branch-specific `law_*` evaluates to `false` under `ssot eval --prec <other>`.
- In multi-`precisification` mode, supply review packages separately per affected branch (C4 images for structure; source and diagnostics for other layers) and verify each branch individually.

## READ-5 Standard `resolve` Procedure

Once the user selects a `precisification` (or eliminates some candidates), execute in order:

1. **Delete eliminated files**: Each owning writing skill deletes all `@<precisification>` files for eliminated branches (`structure/`, `theory/`, `contract/`, `behavior/`), and the main session dispatches `ssot:presenter` to prune matching `explain/` and `diff/` files; leave no decision log in `<design>`.
2. **Check remaining branch count**:
   - IF 2 or more `precisification`s remain, THEN keep their `@<precisification>` filenames.
   - IF only 1 `precisification` remains across the whole design, THEN rename all its `@<precisification>` files to plain shared filenames (overwriting old shared files), eliminating the branch suffix completely.
3. **Refresh generated artifacts**: Run `ssot gen <design>` to regenerate shared `.gen/structure.json` and `.gen/contract.qnt` and automatically prune stale `.gen/*@*` files.
4. **Regression check and presentation sync**: Run `ssot check <design>` to verify zero errors (`ssot changes --base <rev>` classifies removed branches as `precisification-resolved` and new ones as `precisification-added`; see `CLI-3`), then dispatch `ssot:presenter` per `SERVE-4` to sync `explain/` and refresh `ssot serve`.

## READ-6 Split or Waiver for Oversized Views

Execute this procedure whenever any view triggers `struct.view-size`. The user decides how to split, or authorizes keeping a view unsplit; authors only produce candidates. See `C4-4` for the two split methods and when each applies.

> [!WARNING]
> Never write `<design>/.view-size-waiver` without the user's authorization for every view ID added.

### READ-6.1 Authoring Candidates

A single `ssot-write-level` slice (`target`: `index`) authors candidates for the entire structure. Within this procedure, its `Write` scope is all `structure/<filename>@<precisification>.c4` files, including deployment views; shared files stay untouched.

1. **Clear prior vagueness first**: IF the design already has unresolved `precisification`s, THEN ask the user to `resolve` them (`READ-5`) before authoring split candidates.
2. **Author 2 to 3 candidates**: Each candidate is one structure-wide `precisification` resolving every oversized view at once. All oversized views belong to the single decision "how to split"—never multiply choices per view (`READ-1.3`).
3. **Choose split method per view with rationale**: For each oversized view in a candidate, choose either repartitioning child elements or splitting the same element into multiple thematic views. Candidates must differ substantively in partition or theme—no filler candidates.
4. **No gaming**: Never reduce relation counts by re-declaring an alias element (`C4-0`), hiding child relations, or deleting real relations.
5. **Verify and render each candidate**: Run `ssot gen <design>`, then run `ssot check <design> --prec <name>` and `ssot render <design> --prec <name>` for every candidate. Each candidate must have zero `struct.*` and `compile.c4` errors and pass visual self-check per `C4-7`.

> [!NOTE]
> When a candidate changes the FQN of a `#contract` element, `check` emits `contract.module` and attached behaviors emit `compile.quint`. Report these errors truthfully as the candidate's cost; do not edit `theory/`, `contract/`, or `behavior/` before selection. They do not block `ssot render` or `ssot serve` from drawing structure diagrams.

### READ-6.2 Delivering Candidates

Return one entry per candidate; keep rationale and cost in the delivery report only, never inside `<design>`:

```markdown
- Candidate: `<precisification>`; images: <paths in ssot render order>
- Oversized view splits: <original view ID -> repartition / multiple thematic views; rationale>
- Views: <view ID | what it shows | relation count (column 3 of ssot render)>
- Cost: <added/deleted/renamed/moved elements; contract modules with changed FQN and attached behavior modules; or "none">
```

### READ-6.3 User Decision and Closeout

1. The main session starts `ssot serve <design> --prec <name>` for each candidate (`SERVE-1.1`) and hands the user the URLs plus the four fields above.
2. Alongside the candidates, offer "authorize no split", listing each oversized view ID and its relation count. The main session may explain trade-offs but never decides for the user.
3. IF the user authorizes no split for any view, THEN follow `READ-6.4`.
4. IF the user rejects all candidates without authorizing, THEN rewrite candidates per feedback.

Once the user selects a candidate, close out in order. Because the chosen candidate may rename contracts—preventing zero errors at `READ-5` step 4—use only `READ-5` steps 1–3 first:

1. Execute `READ-5` steps 1–3 to delete rejected candidates, rename the winner to plain shared files, and run `ssot gen`. Candidates have no `explain/` or `diff/` files, so do not dispatch `ssot:presenter` yet.
2. Run `ssot check <design>` to verify zero `struct.*` and `compile.c4` errors; defer `contract.module` and downstream errors to step 4.
3. Submit the structure slice for review and iterate until approved.
4. Hand off contract modules with changed FQNs per `WLVL-3`, update imports in attached behavior modules, and review each until `ssot check` reaches zero errors.
5. Finally, dispatch `ssot:presenter` per `ORCH-4`.

### READ-6.4 Authorized Waiver

1. Delete all split-candidate `@<precisification>` files and run `ssot gen <design>`.
2. Add each authorized view ID to `<design>/.view-size-waiver`, one per line.
3. Run `ssot check <design>`.
4. IF unlisted views still report `struct.view-size`, THEN repeat `READ-6.1` for them.
5. OTHERWISE `git commit` and submit the structure slice for review as usual (`ORCH-2`).
