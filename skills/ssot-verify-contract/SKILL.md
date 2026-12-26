---
name: ssot-verify-contract
description: "SSoT contract module context-isolated review card: check admission and anti-overmodeling, audit source/diagnostics, test counterexamples via ssot eval, and report verdicts. Read ssot and ssot-vdm first."
hide: true
---

# ssot-verify-contract: Context-Isolated Review of a Contract Module

`target` is leaf `#contract` element `E`'s FQN; review `contract/<fqn>.vdmsl` and its `@<precisification>` variants (module `<M>` replaces `.` with `_`).

| Field | Value |
|---|---|
| Input | `E` FQN; design directory path; `ssot check --view <V>` diagnostics |
| Read | `M` and variants; `E`'s description, relations, and tags in `structure/*.c4`; attached verbatim `REQ-*` and `traceability allocation`; imported modules' exported signatures; call sites referencing `M` (do not review them); diagnostics |
| Write | none |
| Run | `ssot eval <design> <M> '<expr>'`; `ssot check` if diagnostics omitted |
| Output | `ssot:reviewer` delivery template; on zero findings, list `pre`/`post`/`inv` and explicit functions tested via `ssot eval` |
| Escalate | Module unneeded (re-judge `#contract`) or `value algebra` needs extraction/relocation: `ssot-judge`; `E` misowns definition, mixes roles, or mismatches kind/`#business` layering: `ssot-write-level` with `E` parent view |

## VCTR-1 Contract Review Checklist

Derive minimal required operations, state, and constraints for `E` from attached `REQ-*` and `falsifiable hazard`s. Read source per `VDM-0`..`VDM-5`, then audit:

| Check Item | Criteria |
|---|---|
| Implementation leakage | Routine input validation, schemas, status codes, locks, retry params, or implementation steps → `blocker` |
| `implementation bias` | Code byproducts copied into explicit bodies/unique `post`, `state inv` encoding storage layout without `behavioral observer`, or external `domain assumption` as module `inv` → `blocker` (trim/relax) |
| Legacy compromises | `candidate legacy invariant` hard-coded as `determined` without user decision → `human-decision`, route to `ssot-judge` for `invariant classification sheet` |
| Per-branch `ext wr` | Unchecked by tooling: manually verify every `or` branch constrains every `ext wr` field's change |
| Minimal ops & state | Keep only required ops and authoritative facts; minimal `ext` read/write surface, no unread/unwritten fields (`hint.export`, `hint.state-unused`, `hint.struct-unread`); stateless defs as functions (`hint.no-ext`) |
| Illegal states | Check `spec.illegal-states`, `hint.unstated-relation`, `hint.unjudged-inv`; `frame condition` isolation never justifies parallel coupled fields |
| Call ordering | No phase field gating callability; `pre` never encodes cross-module order; interfaces self-protect via `pre` and types |
| Ownership & layering | Layering matches `E`'s C4 kind and `#business` tag; move single-domain defs to that domain (`hint.single-business`); separate universal guarantees from business conditions |
| Constraint effectiveness | No vacuous clauses or over-tight guards blocking legal calls (`hint.sampled`) |
| Counterexamples & boundaries | Test every `pre`, `post`, `inv`, and explicit function via `ssot eval` per `VDM-6` |
