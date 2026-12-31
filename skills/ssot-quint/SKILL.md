---
name: ssot-quint
description: "SSoT behavior carrier (Quint): orthogonal state decomposition, contract state variables, FnGraph_<fn>, participants, epoch_<id>, safety, witnesses. Read with ssot and ssot-vdm."
hide: true
---

# ssot-quint: Quint `behavior module` Carrier Manual

Examples: [`../ssot/references/example/design/behavior/cancellation.qnt`](../ssot/references/example/design/behavior/cancellation.qnt).

## QNT-0 Redlines and High-Frequency Traps

> [!WARNING]
> **Four hard redlines:**
> 1. **No state-machine progress**: Forbid phase enums/strings, step counters, and progress-only booleans/optionals; drive `causal step chaining` solely via `causal token` (`handoff set`) vars.
> 2. **No `assume`**: Model all non-assumption environment behavior as explicit `participant` actions and `state variable` transitions.
> 3. **No duplicated contract facts**: Never hand-write `determined` explicit function copies, add extra payload constraints, or cherry-pick one `result variant` when contracts allow several.
> 4. **No conflating `underspecification` with `vagueness`**: Never encode `implementation-defined` freedom as per-step `nondet`, nor flatten unresolved `vague` choices into `FnGraph_<fn>` or `nondet`.

> [!CAUTION]
> **Reserved prefixes & headers:**
> 1. **Four reserved prefixes**: In runnable modules, `participant_`, `epoch_`, `witness`, and `maxSteps_` have tool semantics and fail if malformed; forbid them on helpers (`epoch_helper`, `witnessHelper`).
> 2. **Header directives**: Start with `// @title: <short technical title>`, `// @hazard: <falsifiable hazard>`, `// @contracts: <ModA, ModB>`; sections use `// ---------- <section> ----------`.

## QNT-1 `orthogonal state decomposition` and `causal step chaining`

- **One `falsifiable hazard` per `behavior module`**: Declare title, hazard, and connected contracts in header directives:

```quint
// @title: Cancellation & Crash Recovery
// @hazard: Order item outcome settled before inventory release (REQ-10), or stale in-flight reserve accepted after release (REQ-6).
// @contracts: checkout_ledger, checkout_inventory
module cancellation {
```

- **Partition `state variable`s by `orthogonal state decomposition`**: Each `var` (updated via `primed next-state` `v'`) captures one orthogonal lifecycle dimension. Separate two roles:
  - **`contract module`** (`design/contract/<fqn>.vdmsl`): `contract state variable` uses `.gen/contract.qnt`'s state type and changes only on its `Call variant` (`stuttering invariance` otherwise).
  - **`participant` (incl. `environment actor`)**: Intra-process steps, callers, `in-flight message channel`s, and crash environments declare types/vars locally; never add C4 elements or `contract module`s for them.
- **Minimal contracts & evidenced faults**: Connect only contracts for `// @hazard:`. Add crash, reordering, or reentrancy `environment actor`s only when triggering that `falsifiable hazard` or evidenced by hotspot commits/issues—never assume arbitrary peer hostility.
- **`causal step chaining` & fault-lifecycle split**: Split `var`s by `causal token` handoff and crash survival (`participant-local state`/`handoff set`s clear on crash; `in-flight message channel`s and persistent `contract state variable`s survive). Each step pops from input `handoff set`, calls a contract op, and inserts into next `handoff set`:

```quint
  // Participant-local causal token handoff sets (cleared on Order Service crash).
  var toReserve: Set[Ledger::ItemId]
  var awaiting: Set[(Ledger::ItemId, Inv::HoldId)]
  var toCommit: Set[(Ledger::ItemId, Inv::HoldId)]
  var toSettle: Set[Ledger::ItemId]
  …
  action fulfillCommit(it: Ledger::ItemId, h: Inv::HoldId): bool = all {
    (it, h).in(toCommit),
    active(it),
    toCommit' = toCommit.exclude(Set((it, h))),
    toSettle' = toSettle.union(Set(it)),
    …
    commit(checkout_inventory(Inv::commitHold({ it: it, h: h }))),
  }
```

- **Crash-surviving `in-flight message channel` (`message soup`)**: Hold requests spanning crashes in a crash-surviving set. Reply pops a message, calls contract op, delivers only if caller waits (`epoch` + `awaiting`), and covers every allowed `result variant`:

```quint
  // REQ-6: return Rejected once released; otherwise inventory may still reject (out of stock).
  action answerReserve(it: Ledger::ItemId, h: Inv::HoldId, e: int, accept: bool): bool = all {
    (it, h, e).in(inflight),
    val res = if (it.in(inv.released) or not(accept)) Inv::Reserve_Result_Rejected(Inv::Rejected_Rejected)
              else Inv::Reserve_Result_HoldId(h)
    val waiting = e == epoch and (it, h).in(awaiting)
    …
```

- **Crash as `environment actor` + `epoch`**: Crash increments `epoch` (`int`), clears `participant-local state` and `handoff set`s, and keeps `contract state variable`s and `in-flight message channel`s; write restart takeover as a separate `action`.
- **`symmetry reduction`**: Pick smallest bounded domain cardinalities reproducing the interleaving, with minimal representative payloads.

## QNT-2 Module Imports and `contract state variable`

- **Filename & read-only imports**: 1 identically named module per file. Import contracts and reachable `theory` modules from `../.gen/contract`; `ssot gen` writes `.gen/contract.qnt`—never edit manually:

```quint
  import contract.* from "../.gen/contract"
  import Vdm.* from "../.gen/contract"
  import checkout_ledger as Ledger from "../.gen/contract"
  import checkout_inventory as Inv from "../.gen/contract"
```

- **Reachable `theory module` imports**: `theory` types reached from connected contract signatures/`state` enter `module <theory>` in `.gen/contract.qnt` via `on-demand lowering` (`import <theory> as ... from "../.gen/contract"`: value types, `pure def`/`pure val`, `FnGraph_<fn>`; no `initial`/`Call`).
- **No name clashes**: Never shadow contract types, `state`, ops, functions, or exported `theory module` defs (`behavior.names`); define behavior-local concepts once.
- **`precisification` variants**: `behavior/<M>@<precisification>.qnt` (module `<M>`, import `../.gen/contract`; materialized per precisification).
- **Single `Call` var & `initial`**: One `Call` var (`lastCall`): calling actions write matching `Call variant` (args + `result`), others write `NoCall`. Each stateful contract has one generated-state `var` initialized to `<Alias>::initial` (`behavior.init`).
- **Centralized `post` updates**: Update every `contract state variable` in one helper matching `post`; replay verifies `pre`, `post`, `inv`, and `frame condition`s against unmodified VDM (`theory` + `contract`; unconnected ops skip replay):

```quint
  action commit(call: Call): bool = all {
    lastCall' = call,
    ledger' = ledgerAfter(ledger, call),
    inv' = inventoryAfter(inv, call),
  }
```

- **Read contract facts directly**: Read contract state via `contract state variable` (e.g. `inv.released`); never mirror in `participant-local state`. Payload validity stays in contracts; guards/results match `pre`/`post`; never restate `pre` as an invariant (replay checks `pre`). If a value is fixed elsewhere in the contract yet behavior must pick separately, `escalate` to drop the redundant field.

## QNT-3 Functions and `specification determinacy` Mapping

Encode each behavior-side function or outcome by its `specification determinacy`:

| Category | VDM Source | Quint Encoding | Replay & Check Rules |
|---|---|---|---|
| `determined` explicit | Lowerable explicit (`VDM-4`) | Call generated `pure def`/`pure val` via alias (e.g. `Algebra::foldDag(dag, root)`) | Never hand-write copy; fall back to `FnGraph_<fn>` if unlowered |
| `implementation-defined` | Implicit, `is not yet specified`, or unlowered explicit | `var` of generated `FnGraph_<fn>`, fixed via `oneOf()` in `init`, constant across trace | Keys cover queried inputs where `pre` holds; mid-trace change/mismatch -> `replay.fn-graph` |
| `nondeterministic` | Multi-outcome implicit `post` or multi-reply peer | Per-step `nondet`; reply covers every contract-allowed `result variant` (`QNT-1` `answerReserve`) | Simulation samples; drive rare combos via `reachability witness`es |

- **`FnGraph_<fn>` selection & lookup**: Cover candidate `finite function graph`s relevant to the hazard. If skipped per `VDM-4` yet needed here, `escalate` to owning VDM writer to adjust signature/name:

```quint
  import bounds as Bounds from "../.gen/contract"
  // Fixed function interpretation chosen once in init for the entire trace.
  var combineImpl: Bounds::FnGraph_combine
  action init = {
    nondet impl = Set(
      Map((0, 1) -> 1, (1, 0) -> 1, (1, 1) -> 1),
      Map((0, 1) -> 2, (1, 0) -> 1, (1, 1) -> 2),
    ).oneOf()
    all { combineImpl' = impl, … }
  }
  action applyCombine(a: int, b: int): bool = all {
    val r = combineImpl.get((a, b))
    combineImpl' = combineImpl,
    …
  }
```

## QNT-4 Local Knowledge, `participant` Declarations, and `environment closure`

- **Local knowledge only**: Guards/payloads use only input `handoff set`s, own `participant-local state`, or prior return values; external reads require architectural permission.
- **Port-boundary `contract state` reads**: If any action of a `participant` calls a contract op, all its actions may read that contract's `state`. Direct reads without calling raise `behavior.nonlocal-read` (pass-through identity and `safety`/`witness*` exempt). Pass values via `handoff set`s, `in-flight message channel`s, or return values.
- **Exhaustive `result variant`s**: Every `union type` `result variant` needs a producing step and consumer path.
- **Bounded sets & types**: Finite domains as constants (`pure val ORDERS = Set("o1", "o2")`). Unordered `str` for IDs/`uninterpreted token`s—never `int`. `int` only for natural orders/quantities (`epoch`, counts), never entity step counters.
- **`participant_<id>` & `epoch_<id>`**: Map every named action in `step` to one `participant_<id>`. For crash-restarting `participant`s, add `val epoch_<id> = <int var>`. Crash/fault `environment actor`s are also `participant`s:

```quint
  // @element: buyer
  pure val participant_buyer = Set("placeOrder", "requestCancel")
  // @element: checkout.service
  pure val participant_orderService = Set("startItem", "sendReserve", "fulfillCommit", "fulfillSettle",
    "beginCancel", "serviceLost", "cancelRelease", "cancelSettle", "cancelAnchor")
  val epoch_orderService = epoch
  // @environment
  pure val participant_crashEnv = Set("crash")
```

- **C4 anchor**: Above each new `participant_<id>`, state who performs all its actions: `// @element: <fqn>` for any C4 element or its internals, `// @environment` for an actor C4 does not draw.
- **Top-level `step` forms**: Only two: top-level `any { ... }` whose branches are named actions or `all { guard, namedAction(...) }`, or one direct named action (`action step = doTouch`). Reject `all { a, b }`, `if ... else`, inline `all` assignments, wrapping inside another `any`, or `participant_* = Set("step")`.
- **Action-name matching**: `participant_<id>` names must match the first action in each `step` `any` branch (`requestCancel` in `all { roll == 1, requestCancel(o) }`), matching ITF `mbt::actionTaken`.
- **`zero dead-action closure`**: Full check only: every named action in `step` must fire >= 1 time across simulation and `reachability witness` traces. Fix 0-hit `dead action`s by removing them, fixing unsatisfiable guards, or adding a `val witness*`.
- **`environment closure` & `environment abstraction`**: Abstract pruned peripheral subsystems/queues as per-step `nondeterministic environment` (`nondet`/`havoc`) or monotonic `message soup`—never an `operational clone` (`executable toy implementation`), and never block environment moves for a `vacuous pass` (`vacuity`). On `environment complexity inversion`, `escalate` to redraw boundaries or step up.

## QNT-5 `safety` on `observable state` and `reachability witness`

- **`safety` on `observable state`**: Define `val safety` as a parameterless conjunction over `contract state variable`s or cross-entity `observable state`. Never restate single-action guards or add invariant-only shadow vars:

```quint
  // REQ-10: no unreleased inventory hold remains once an item outcome is settled.
  val noHoldAfterOutcome = inv.held.keys().forall(h => not(settled(inv.held.get(h))))
  // REQ-10: every settled item has already closed its inventory release window.
  val outcomeAfterRelease = ledger.outcomes.keys().forall(it => it.in(inv.released))
  val safety = noHoldAfterOutcome and outcomeAfterRelease
```

- **Anti-`vacuity` (`reachability witness`)**: Pair every key interleaving behind `safety` with a `reachability witness` (inert models score `vacuous pass`). `behavior.witness` requires >= 1 `val witness*`; authors/reviewers verify per-property coverage.
- **`val witness*` & step caps**: `false` in `init`, reachable via transitions, over `observable state`. If default steps fall short, set `pure val maxSteps_<witness> = <positive integer literal>`:

```quint
  // REQ-6: stale in-flight reserve from a prior epoch arrives after item release.
  val witnessLateReserveAfterRelease = inflight.exists(p => p._3 < epoch and p._1.in(inv.released))
  pure val maxSteps_witnessLateReserveAfterRelease = 40
```

- **`sampling-weight throttling` & anchors**: In high-branching `nondet` models, throttle external events/crashes via `nondet roll = 1.to(8).oneOf()` or raise step caps. Place `// REQ-<n>` directly above fulfilling declarations (`safety` conjuncts, `witness*`, `action`).

## QNT-6 Diagnostic Judgment

Diagnostics state their triggers; below are judgment criteria absent from the message.

- `behavior.run`: Violating `safety` during directed simulation is a violation, not a `witness*` hit.
- `behavior.call`: `contract state variable` changed while `lastCall` was not that module's `Call variant`—missing call record or broken `stuttering invariance`.
- `replay.pre`/`replay.post`/`replay.inv`/`replay.frame`: Check called op's `pre`/`post`/`ext` and fix behavior first; `escalate` only if contract itself is wrong.
- `replay.incomplete`: Opaque value failed VDM reconstruction or contract state var missing; trace is unchecked.
- `replay.outcome`: Check each uncovered `result variant`: genuinely unreachable here, or missing handler step.
