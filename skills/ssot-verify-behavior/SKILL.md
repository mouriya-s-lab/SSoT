---
name: ssot-verify-behavior
description: "SSoT behavior module context-isolated review card: verify hazard admission, environment abstraction, zero dead-action closure, safety, and witnesses, and report verdicts. Read ssot, ssot-quint, and ssot-vdm first."
hide: true
---

# ssot-verify-behavior: Context-Isolated Review of a Behavior Module

`target` is `behavior module` `Q`; review `behavior/<Q>.qnt` and its `@<precisification>.qnt` variants (`M` = contracts referenced by `Q`).

| Field | Value |
|---|---|
| Input | `Q`; design directory path; `ssot check --view` diagnostics for each view in `V` (full diagnostics if `V` empty) |
| Read | `Q`, variants, and imported non-generated behavior modules; `.gen/contract*.qnt`; exported signatures, `pre`/`post`, and explicit bodies of `M` and imported theories; `M` descriptions/relations in `structure/*.c4`; attached verbatim `REQ-*` and `traceability allocation`; diagnostics |
| Write | none |
| Run | `ssot check` if diagnostics omitted |
| Output | `ssot:reviewer` delivery template with diagnostics; on zero findings, list verified `safety`, `witness*`, and `FnGraph_*` |
| Escalate | Module unneeded: `ssot-judge` or `ssot-write-behavior` (`deletion path`) |

## VBEH-1 Behavior Review Checklist

Determine minimal cross-module ordering and convergence required by `// @hazard:`, who each `participant` is, and what each knows. Read source per `QNT-0`..`QNT-5`, then audit:

| Check Item | Criteria |
|---|---|
| Behavior admission | Vague/unfalsifiable hazard, happy-path rehearsal only, or preventable by single-contract `pre`/`post`/`inv` → `blocker` |
| Minimal scope | Wired contracts just cover the hazard; every `environment actor` needed to trigger it; no extra steps; minimal identity payloads |
| Environment abstraction | `operational clone`, `environment complexity inversion`, internal pipeline steps, or blocking env actions for `vacuous pass` → `blocker` (re-scope) |
| Participant partitioning | No mega-participant bundling multiple processes; near-global read/write actions restricted to crash actors and shutdown-takeover convergence; true anchors |
| `mutation / vacuity check` | For each `safety`, construct a faulty module or misordered call it must catch (e.g., accepting reserve after release); if impossible, property is likely vacuous → `blocker` |
| Action reachability | Every named action hit by simulation or witness traces (`behavior.dead-action`); dead branches kept for form → `blocker` |
| `witness*` coverage | Every key interleaving per property has a `val witness*` genuinely reaching target state |
| Function modeling | Check every call site per `QNT-3`; `FnGraph_<fn>` candidates cover implementations relevant to the hazard |
| Violation localization | From counterexample trace, pinpoint exact step breaking `safety`, citing `precisification` and property |

## VBEH-2 Diagnostic Judgment

- **`behavior.nonlocal-read`**: IF C4 has no direct access relation between `participant` and read contract, OR value belongs in an in-flight message or return, THEN `blocker`; IF architecture permits direct read, cite C4 relation as non-issue.
- **`replay.outcome` count 0**: Check only hazard-relevant operations to verify callers handle each `result variant` (handled = schedule unreachable; unhandled = missing path). Ignore unrelated variants; never add actions, `witness*`, or delete contract outcomes to inflate counts.
