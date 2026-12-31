# SSoT CLI Invocation Constraints and Diagnostic Ownership

Authoritative usage, options, exit codes, temporary directories, and signal handling live in `ssot --help` and `ssot <cmd> --help`. See `ORCH-3` for the command summary and `SSOT-5` for diagnostic triage.

## CLI-1 Invocation Constraints

- **Entry point**: `ssot` is a prebuilt binary installed to `~/.local/bin/ssot` alongside all 20 global skills by the zero-argument `npx github:mouriya-s-lab/SSoT` or `install.sh` installer (`SETUP-1`..`SETUP-3`).
- **Check help first**: Run `ssot <cmd> --help` before using any command or flag for the first time.
- **Fix rejected arguments**: Invalid arguments exit `2` with no diagnostics; fix the command per the `usage error:` line or JSON `usage-error` and rerun—never modify the design.
- **Git-protection refusal**: IF a command prints `refused:` (`eval` emits JSON `kind: "refused"`) and exits `2`, THEN `<design>` is outside a git worktree or is git-ignored; obtain authorization per `SSOT-0` instead of retrying.

## CLI-2 Orchestration Handling of Exit Codes

| Condition | Action |
|---|---|
| `check` or `status` exits `3` | Report verbatim; optionally rerun with a larger `--deadline` |
| `check` exits `2` | `usage-error` or unknown `--view` ID; correct the command |
| `render` exits `1` | LikeC4 compilation or structure rule failure (or empty export); route to `ssot-write-level` / `ssot-write-deploy`; route `struct.view-size` to `READ-6` |
| `eval` exits `2` or `1` | On `2`, fix expression or flags; on `1`, inspect spec compilation or VDMJ evaluation error |
| `explain check` exits `1` | `missing`, `stale`, `orphaned`, or `explain.jargon` entries exist, or `@same-as` types have different business names; dispatch `ssot:presenter` |
| `diff` exits `2` listing dirty files | Main session runs `git commit` first, then redispatches `ssot:presenter`; all other cases follow `PRES-4` |
| Multi-`precisification` `check` | Exit code is the severest across branches; inspect each verdict line and branch tag (`READ-4`) |

## CLI-3 `ssot changes` Refinement Classification and Impact Propagation

`ssot changes <design> --base <rev> [--json] [--precisification <name> | --prec <name>]` compares `<rev>` against the working tree and classifies every delta into 11 categories (12 English `ChangeKind` values):

| `ChangeKind` | Classification criteria | `affected` downstream impact |
|---|---|---|
| `refinement` | `pre_old => pre_new` and `pre_old /\ post_new => post_old`; `inv_new => inv_old`; `token` concretized; `struct` export added (forward only) | `null` (backward-compatible) |
| `weakening` | Reverse refinement holds while forward is refuted (`pre` tightened or `post`/`inv` relaxed) | Lists downstream VDM and `behavior` modules |
| `equivalent` | Both directions proved, or 0-arg `value` evaluates identically | `null` |
| `sampled-equivalent` | Both directions pass QuickCheck finite sampling (non-empty bindings) with no counterexample; not a full proof | `null` |
| `incomparable` | Counterexamples found in both directions, or `value` evaluations differ | Lists downstream VDM and `behavior` modules |
| `breaking` | Definition kind, parameter/return signature, `state` shape, or `init` changed, or `struct` export removed | Lists downstream VDM and `behavior` modules |
| `inconclusive` | Unsamplable type, polymorphic/curried function, explicit operation body, partial sampling, not run, or empty bindings | Conservatively lists downstream VDM and `behavior` modules |
| `precisification-resolved` | A `precisification` branch was removed (design space converged) | `null` |
| `precisification-added` | A new `precisification` branch was added (new open candidate) | `null` |
| `concept-relation` | A type's concept relations (`VDM-3`) were added or removed; a definition edited alongside gets its own entry | `null` |
| `added` / `removed` | Module or exported definition added or deleted | `added`: `null`; `removed`: lists downstream |

- **Evaluation rule & sampling boundary**: `explicit function`s are classified as `post RESULT = <body>`; counterexample search runs only over inputs (`state_before`/`state_after`/`result`/`value`) satisfying both old and new type `inv` predicates.
- **Scope**: `ssot changes` compares VDM definitions, type concept relations, and the `precisification` set only (not LikeC4 or Quint source text); omitting `--precisification`/`--prec` compares every `precisification` present on either side.

## CLI-4 Full Diagnostic Ownership (76 Rules)

Exact triggers and locations are printed in the raw diagnostic message. For judgment criteria, see `SSOT-5`, `VDM-7`, `QNT-6`, and `READ-1.3`.

| Owner | Diagnostics |
|---|---|
| `ssot-write-level` (`ssot-write-deploy` for deployment views/nodes) | `compile.c4`, `struct.kinds`, `struct.nesting`, `struct.external`, `struct.group`, `struct.code-ref`, `struct.layering`, `struct.views`, `struct.ids`, `struct.vocab-leak` |
| User decides split or waiver (`READ-6`) | `struct.view-size` |
| Owning `ssot-write-theory` / `ssot-write-contract` | `compile.vdm`, `vdm.import-cycle`, `contract.layering`, `contract.body`, `spec.implicit`, `spec.arity`, `spec.illegal-states`, `spec.split-record`, `spec.concept-relation`, `po.failed`, `gen.unmappable`, `gen.names`, `requirement.anchor` |
| `ssot-write-theory` | `theory.module` |
| `ssot-write-contract` | `contract.module` (`ssot-write-level` when `#contract` tags a non-leaf element) |
| `.gen/structure*` -> `ssot-write-level` (`index`); `.gen/contract*` -> `ssot-write-contract` (`global`) | `gen.stale` |
| `ssot-write-behavior` | `compile.quint`, `behavior.names`, `behavior.spec`, `behavior.witness`, `behavior.call`, `behavior.assume`, `behavior.init`, `behavior.participant`, `behavior.anchor`, `behavior.dead-action`, `behavior.concept-mix`, `behavior.run` |
| `ssot-write-behavior` | `replay.initial`, `replay.pre`, `replay.post`, `replay.inv`, `replay.frame`, `replay.fn-graph`, `replay.eval`, `replay.incomplete` |
| `ssot-requirement` | `requirement.format`, `hint.requirement-unallocated`, `hint.requirement-unformalized`; `requirement.allocation` (bad anchor goes to owning write skill) |
| Owning carrier write skill (`ssot-requirement` for `requirements@*`) | `precisification.name`, `precisification.duplicate-variant`, `precisification.partial-coverage` |
| User `resolve`, or `ssot-judge` re-triage | `precisification.cartesian-product` |
| Fix listed root-cause error first | `po.blocked` |
| Increase `--deadline` or reduce sampling and rerun | `resource.deadline` |
| Reviewer evaluates per item; route confirmed defects to owning write skill | `behavior.nonlocal-read`, `replay.outcome`, `po.inconclusive`, `gen.function`, `spec.loose`, `spec.loose-incomplete` |
| Reviewer evaluates per item; route confirmed defects to owning write skill | `hint.export`, `hint.single-business`, `hint.struct-unread`, `hint.string`, `hint.sampled`, `hint.state-unused`, `hint.no-ext`, `hint.unstated-relation`, `hint.unjudged-inv`, `hint.concept-homonym`, `hint.concept-relation`, `hint.concept-flow`, `hint.participant-anchor` |
