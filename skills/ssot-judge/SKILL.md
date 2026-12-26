---
name: ssot-judge
description: "Run formalization admission criteria and abstraction & de-biasing checks on a location or candidate hazard; set placement, determinacy, and precisification family; read-only. Read ssot first."
hide: true
---

# ssot-judge: Formalization Admission & Placement

| Field | Value |
|---|---|
| Input | Location (element FQN or two-FQN link), or upstream candidate `falsifiable hazard`, hotspot trace, `candidate legacy invariant` |
| Read | `structure/*.c4`; `ssot render` C4 diagrams; existing VDM `exports` & `REQ-*`; behavior names & contracts; `@<precisification>` files; `requirements.md`; `ssot:hotspot` report |
| Write | None (decisions materialize in downstream carriers once adopted) |
| Run | `ssot render <design>` |
| Output | See `JUDGE-5` |
| Escalate | Missing/misplaced location, or non-leaf/untagged `#contract` target: hand off to `ssot-write-level` with level view ID |

## JUDGE-1 Verify Legacy Signals

IF legacy location lacks a hotspot report, dispatch `ssot:hotspot` first. IF neither `churn-hotspot` nor any of the 3 `architectural locus` classes applies, halt. Greenfield designs start at `JUDGE-2`.

## JUDGE-2 Admission Gates & Legacy De-biasing

1. **Locate**: Identify box/arrow, responsibility, and neighbors on C4; list all boxes and arrows traversed by cross-link behavior.
2. **Evaluate 3 `formalization admission criteria` (`SSOT-1`) in order**; halt on first failure:
   - **Gate 1**: State one falsifiable claim (e.g., "late reserve locks inventory after order item release"). Vague claims ("complex", "race risk") fail.
   - **Gate 2**: IF C4 boundaries and compilation localize it, state why and stop here.
   - **Gate 3**: State the detectable counterexample: invalid value breaking `inv`/`law_*`, `post` admitting illegal output, or illegal cross-module interleaving. IF none, do not formalize.
3. **Run 5 `abstraction & de-biasing checks` on legacy candidates**:
   - **`boundary vocabulary`**: Boundary-observable terms only. Strip/reject locks, caches, columns, retry counts, or `domain assumption`s posed as `inv`.
   - **`observational equivalence`**: Each `state field`/`inv` must separate two public call histories differing in legality/result under a later exported op; else reject.
   - **`nondeterministic relaxation`**: IF relaxing to implicit `pre`/`post` or `token` only admits algorithmically equivalent good implementations, forbid explicit bodies or unique post-states.
   - **`requirement provenance`**: Separate domain prerequisites, replaceable trade-offs, and internal-limit artifacts; reject internal-limit artifacts.
   - **`accidental/legacy coupling isolation`**: Split leaked trade-offs and welded contracts/migration/fallback rules into the `invariant classification sheet` (`JUDGE-4`).

## JUDGE-3 Placement & Precision

| Placement (composable) | Applicability | Handoff |
|---|---|---|
| `theory module` | Shared stateless `value algebra` or falsifiable `law_*` with no single owner, preventing `fudge factor`s or raw `token` hashes; keep utilities in contracts/code | `ssot-write-theory`; never invent a C4 element |
| `contract module` | Leaf's `exported operation` guarantees, owned `module state`, or `single-owner` IDs/enums | `ssot-write-contract`; IF not a `#contract` leaf, hand off to `ssot-write-level` first (`reason`: make `#contract` leaf) |
| `behavior module` | Multi-element ordering, interleaving, crash recovery, or shutdown convergence | `ssot-write-behavior`; list ops & `participant`s. Uncontracted peers get contracts only if they pass admission |

- **Precision**: Specify signature-only/`token` ops vs `state`/`pre`/`post`/`inv` ops; in behavior, list only hazard- or hotspot-justified `environment actor`s.
- **Legacy `closed-world reachability`**: Stateful contracts and cross-boundary flows must close full lifecycle (create → progress → fault → convergence) inside the model so every action is reachable. IF closing requires internal pipelines or peripheral complexity exceeds the core state machine, mark `misplaced abstraction boundary` and re-slice or drop.

## JUDGE-4 `specification determinacy` & Decisions

Classify every queried outcome or property via `SSOT-1`:

- **`determined`**: Only when requirement or `falsifiable hazard` fixes one outcome.
- **`implementation-defined` vs `vague`**: Permitted choice → `implementation-defined`; requirement cares but undecided → `vague`.
- **`precisification family`**: One independent divergence per family (never multiply). Name each candidate and list variant files; place shared `value algebra` divergences in `theory/` first. IF no candidate exists, mark `unformalized`.
- **`invariant classification sheet`**: For each `candidate legacy invariant`, give rule, `essential vs accidental invariant` provenance, `positive/negative witness pair`, and `minimal distinguishing trace` for user choice (`determined` / `underspecified` / `precisification family` / `drop`).

## JUDGE-5 Delivery Template

```markdown
### 1. Location & Diagram Form
- <FQN or link; responsibility, neighbors; all traversed boxes/arrows>

### 2. Admission
- Signal: <greenfield / architectural locus / churn-hotspot file -> commit -> issue / halted>
- Gate 1 / 2 / 3: <1 sentence each; stopping gate & reason>
- 5 abstraction & de-biasing checks (legacy): <each: pass / strip / reject + reason>

### 3. Placement & Precision
- Verdict: <stop / layer & module / misplaced abstraction boundary>
- Precision: <constrained vs underspecified; behavior participants & env boundary>
- Closed-world check (stateful): <lifecycle endpoints & env complexity>

### 4. Determinacy & Escalations
- Determinacy: <each: determined / implementation-defined / nondeterministic / vague>
- Precisification family: <none / names, answers, divergence, files>
- Invariant classification sheet: <none / each:
  rule & provenance; good case, bad case, relaxation freedom;
  minimal distinguishing trace (1 input/shortest trace, one accepts & one rejects, for user allow/forbid);
  options: determined / underspecified / precisification family / drop>
- Mark `unformalized`: <none / excerpts>

### 5. Handoff
- <none / {skill, target, reason}>
```
