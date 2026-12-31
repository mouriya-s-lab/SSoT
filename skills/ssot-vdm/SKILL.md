---
name: ssot-vdm
description: "SSoT VDM-SL carrier: theory/contract modules, pre/post/inv, frame conditions, single-owner, purity gate, on-demand lowering, ssot eval, hints. Read with ssot."
hide: true
---

# SSoT VDM-SL Carrier Manual: `theory module` and `contract module`

VDM syntax: [`references/vdm/README.md`](references/vdm/README.md); examples: `checkout_ledger`, `checkout_inventory` in [`../ssot/references/example/design/`](../ssot/references/example/design/).

## VDM-0 Redlines and High-Frequency Traps

> [!WARNING]
> 1. **`theory-layer purity gate`**: `theory/*.vdmsl` forbids `state`, `operations`, importing `contract module`s, and `single-owner` IDs or status enums.
> 2. **No state-machine progress**: Forbid phase enums, progress fields, counters, and progress-only booleans in `module state`; hold only authoritative facts read by `exported operation` promises. Cross-module order belongs in `behavior module`s.
> 3. **No `fudge factor`**: For cross-module structural validity, forbid `caller-asserted boolean predicate`s (`isValid: bool`) and unstructured `token` hashes; put stateless value algebras/pure functions in `theory/` and `import` them.
> 4. **No imperative bodies or direct implicit calls**: Forbid `dcl`, `:=`, and loops in explicit bodies; forbid direct application of implicit functions anywhere (`VDM-5`).
> 5. **`arity` limit**: Flat parameter count `<= 4` on functions/ops; group related parameters into a `record`.
> 6. **No parallel fields faking `union type`**: Never split mutually exclusive/coupled facts across maps, sets, or optionals filtered by `inv`; write one `union type` with one `variant` per legal combo (`spec.illegal-states`, `VDM-5`).

> [!CAUTION]
> 1. **Semicolons**: Separate same-block defs/statements only—never after `end M`, between `let` bindings/before `in`, between `cases` branches/before `end`, between `::` fields, before `inv`, between `ext`/`pre`/`post`, after `if..then..else`, or `;;`.
> 2. **Missing `ext wr` branch (unchecked)**: Constrain every `ext wr` `state field` in every `or` branch of `post` (`x = x~` if unchanged), else it may change arbitrarily.
> 3. **Map restrictions (unchecked)**: `-` drops; no `-` keeps. `{1 |-> 2, 3 |-> 4} :-> {2}` = `{3 |-> 4}`; `:> {2}` = `{1 |-> 2}`. Keys left: `{1} <-: m` drops `1`; `{1} <: m` keeps only `1`.

## VDM-1 Two Module Roles: `theory module` and `contract module`

VDM-SL separates two roles (`RAT-3`):

| Construct | `theory module` `design/theory/<M>.vdmsl` | `contract module` `design/contract/<fqn>.vdmsl` |
|---|---|---|
| C4 & naming | Unbound to C4; 1 module matching filename (`^[A-Za-z][A-Za-z0-9_]*$`, no `.`, no clash with contracts/`"contract"`/`"Vdm"`) | 1:1 with leaf `#contract`; 1 module (`.` -> `_` in FQN) |
| `imports` | Other `theory module`s only (acyclic) | `theory`/`contract module`s (acyclic; `foundation-to-domain acyclic dependency`) |
| `types` (+`inv`) | All VDM-SL value types (recursive, function, polymorphic `@T`) | Allowed; Quint-reachable `state`, exports, or exported `operations` must lower (or `opaque type`) |
| `values` | Constants, bounds, algebraic identities | Named constants with unit/source |
| `functions` | Explicit (`measure` if recursive), implicit (`pre`/`post`), polymorphic `[@T]`, `law_* : ... +> bool` (`post RESULT`); no imperative bodies | Allowed (prefer implicit `post` unless unique output is promised) |
| `state` | **Forbidden** (`theory.module` error) | Allowed (`module state` with `inv`, `init`) |
| `operations` (`==>`) | **Forbidden** (`theory.module` error) | Allowed (`exported operation`s) |

After `formalization admission criteria`, create a `theory module` only for multi-module stateless value algebras (no single runtime owner: DAG folding, layout derivation, retractable-delta cancellation) or QuickCheck-falsifiable `law_*` laws; otherwise use `contract module`.

## VDM-2 Precision Boundary and 6-Tier Unexpanded Constraint Ladder

Write only `pre`/`post`/`inv` constraints blocking the hazard or fulfilling the requirement. Expanded types, `state field`s, explicit bodies, and expectation comments require provenance (`theory module` hazard must span modules):

```vdm
  -- Only settlement polarity is observable across the boundary.
  Outcome = <Fulfilled> | <Cancelled>;
  …
  -- REQ-8: each ItemId records its terminal Outcome at most once.
  writeOutcome(it : ItemId, out : Outcome)
  ext rd items
      wr outcomes
  pre it in set dom items and it not in set dom outcomes
  post outcomes = outcomes~ munion {it |-> out};
```

Header comments declare `-- @title: <short technical title>` and may state precision bounds without decision rationale:

```vdm
-- @title: Checkout Ledger
-- Authoritative store for orders, items, terminal outcomes, and cancel anchors.
-- Precision stops at write-once settlement facts; payloads remain opaque tokens.
module checkout_ledger
```

### VDM-2.1 6-Tier Unexpanded Constraint Ladder

Pick the simplest tier rejecting every violation; advance only if prior tier cannot express it:

1. **Equality-only IDs**: Keep `token`; express constraints via equalities/maps.
2. **Unexpanded predicates**: Leave unsettled/external predicates as `is not yet specified` functions in `pre`/`post`.
3. **Facts as maps/sets**: Independent facts in `map OrderId to Trigger`, `map ItemId to OrderId`. Merge mutually exclusive/coupled facts on one ID into `map Id to <union type>` (legal combos only, never progress phases).
4. **Caller-branch outcomes**: `quote literal` `union type` listing only `result variant`s legal callers branch on; `()` if none; omit `pre` violations and irrelevant internal errors.
5. **Signature-only stubs**: Unconstrained ops/externals `== is not yet specified`; no speculative `state`.
6. **Constants in `values`**: Timeouts/limits in `values`; enforce timing in `behavior module`s.

Never hide committed constraints in `token`, `is not yet specified`, or `fudge factor`; enforce in `pre`/`post`/`inv` or imported `theory module` types, `inv`, and pure functions.

### VDM-2.2 Sufficiency and `bias-free` Gates

- **Sufficiency ($W, S \vdash R$)**: Spec $S$ + external `domain assumption`s $W$ (environment premises, never in module `inv`) must entail requirement $R$ and reject every violation.
- **`bias-free` (no `implementation bias`)**: Every `module state` distinction needs a `behavioral observer` (two legal states differing only there produce a different result or callability under some `exported operation` sequence); drop unobservable distinctions or revert to `token`.

## VDM-3 Definition Ownership, `single-owner`, and `representation exposure`

Values and actions often have distinct owners; detailed at owner, opaque placeholder elsewhere:

```vdm
SignalColour = <Red> | <Amber> | <FlashingAmber> | <Green>
```

- **`single-owner`**: Define `SignalColour` in signal module; others `import` without copying. Keep IDs/enums (`OrderId`, `SlotId`, `CapVerdict`) in their owning `contract module`—never invent C4 elements or dump in `theory/`.
- **Cross-module concept identity**: Relate types that no `import` connects in the comment above one of them, listing targets with commas: `-- @same-as: <module>\`<Type>`, `-- @subset-of: ...`, or `-- @distinct-from: ...`.
  - `@distinct-from` means no shared value. IF they may overlap, write `@subset-of` for inclusion, else rename or leave unannotated. Subsets inherit distinctness from supersets, never the reverse.
  - Before `@same-as`, confirm both sides count the same things under the same uniqueness rule (per-user unique is not globally unique). Tooling checks consistency among relations and with behavior, not truth.
  - When unsure, leave `hint.concept-*` to review. An alias matches only its base type; two aliases of one base still need a stated relation.
- **On-demand `representation exposure`**: Export `struct` only when an external consumer uses an `eliminator`/`projection` (field read, `variant` match, `mk_`); keep pass-through IDs `opaque type`s. Export only consumed symbols.
- **Behavior at actor / rules at holder**: Stopping on red belongs in driver, not signal; transition rules are detailed at holder, summarized elsewhere.
- **External & non-software premises**: Import external software premises as placeholders; expand system-owned ones at their element; omit non-software premises (e.g. power). Expand each concept once only.
- **Persistent relations & self-protection**: Put invariants in `state inv` or producing op's `pre`/`post` (`theory module`: type `inv`/function `pre`/`post`). Ops called by `#business`/externals must block out-of-order calls via parameter types and `pre`/`post`.
- **Names define vocabulary**: Contract names uniquely define concepts; behavior imports via `.gen/contract.qnt`; structure slots (except `metadata group`/`metadata codeRef` values) cannot reuse them (`struct.vocab-leak`, `behavior.names`). All `contract module` defs are checked; `theory module` checks **exports only** so private helpers never collide.

## VDM-4 File Layout and `on-demand lowering`

- **`precisification` variants**: `<file>@<precisification>.vdmsl` in same dir (`theory/retractable_delta@strict.vdmsl`, `contract/checkout.ledger@strict.vdmsl`), same module name (`READ-1`, `READ-2`). Cheapest in `theory/`: write explicit bodies per variant and extract distinguishing inputs via `ssot eval --prec`.
- **`imports` & format**: Import only used names from owner; native `.vdmsl` only (never in Markdown).

### VDM-4.1 `on-demand lowering` and `opaque type` Strategies

`.gen/contract.qnt` emits `state`, `initial`, and `Call` for `contract module`s only; `theory module`s never emit `initial`/`Call` or enter callable modules:

- **Reachable-only**: `theory` types undergo `on-demand lowering` into `module <theory>` of `.gen/contract.qnt` only when transitively reached from contract exports, `state` fields, exported `operations` (`Call` payload/result), or exported function signatures.
- **Skip VDM-only internals**: Recursive types (ASTs), function types, polymorphic types, and internal proof types unexposed by contracts/exports are skipped without `gen.unmappable`.
- **Two `opaque type` (`exports types T` without `struct`) strategies**:
  - **`constructor-argument lowering`**: With exported explicit non-recursive `mkT(args) : T`, lower `T` to arg `record` without unfolding `T` (even if recursive); rebuild via `mkT(...)` in `theory module` on replay. Non-empty values forbidden in `state.initial` (empty `{|->}`, `{}`, `[]`, `nil` ok).
  - **`underlying-type lowering`**: Without public constructor, lower to defining module's underlying type—typically **`uninterpreted token`** (`StreamKey = token` -> `str`)—rebuilt via `mk_token(...)` in defining module on replay to prevent forging opaque IDs.

### VDM-4.2 `function interpretation` and `FnGraph_<fn>`

- **Generation**: Exported monomorphic non-`law_` function `fn` (`theory`/`contract`, explicit/implicit/`is not yet specified`) with >= 1 lowerable param and lowerable result gets `type FnGraph_<fn> = <ArgType> -> <ResultType>` (tuple key if multi-arg).
- **Silent skip**: Skipped silently if signature cannot lower to Quint (lowercase type name, Quint builtin clash, keyword field) or `FnGraph_<fn>` collides.
- **Replay check**: `behavior module` declares trace-constant `FnGraph_<fn>` var; replay checks every entry (even without `Call`): `pre`, `post` (implicit), computed value (explicit), unconstrained (`is not yet specified`); mutation/mismatch -> `replay.fn-graph`.

### VDM-4.3 Explicit Function `Quint lowering` Scope

- **Generation**: Lowerable exported explicit functions + helpers emit `pure def`; zero-arg explicit functions + `values` emit `pure val`. `law_*` runs in QuickCheck only—never lowered, no `gen.function`.
- **Supported**:
  - Literals, arithmetic/comparisons, bool, `quote literal`, `mk_`, field select, record `cases`, `if`, `let`, calls;
  - Set/map/seq ops & comprehensions (seq: `in seq` or ascending `in set` over int sets), set `forall`/`exists`/`exists1`, `dinter`, `merge`, seq `++`;
  - Self-recursion only: `measure` is one `nat` param; other args passed verbatim identically.
- **Fallback & rename**: Unsupported constructs, Quint builtin/keyword clashes, overlapping `quote type`s across `union type`s, or Quint type errors (verbatim) skip function + dependents with `gen.function` (info; use `FnGraph_<fn>` in behavior). Param/local keyword clashes auto-rename without editing VDM.
- **Equivalence**: Where VDMJ succeeds, generated Quint returns the same value (or Quint runtime error), never a different value. VDMJ runtime errors (incomplete `cases`, map-merge clash, `nat`/`inv` failure) are covered by `PO`s.

### VDM-4.4 Quint-Facing Naming and Type Limits

- **Parameters**: `exported operation` params must be identifiers (no `-`/patterns); names become `Call` payload fields.
- **Naming**: Exported type names capitalized, never `Call`. Exported types, ops, params, and record fields forbid Quint keywords/builtins (`all`, `any`, `if`, `run`, `val`, `def`, `type`, `import`, `action`, `nondet`, `temporal`, `Set`, `List`, `Map`) and `result` (`gen.names`).
- **Lowerable types**: Types directly reached from contract `Call` payload/`state` (incl. directly exposed `theory` types) must lower to Quint. `real`, `rat`, standalone `char`, function types, and bare recursive types without opaque constructors raise `gen.unmappable` on referencing contract. `inv` subtypes lower to base types; replay checks `inv` in unmodified VDM.

## VDM-5 Core VDM-SL Idioms and `law_*` Algebraic Laws

- **Module header**: List public symbols in `exports`; without `struct`, external modules cannot construct, read fields, or match variants:

```vdm
module checkout_inventory
imports
  from checkout_ledger
    types ItemId
exports
  types
    HoldId; struct Rejected
  operations
    reserve : checkout_ledger`ItemId * HoldId ==> HoldId | Rejected;
    commitHold : checkout_ledger`ItemId * HoldId ==> ();
    release : checkout_ledger`ItemId ==> ()
```

- **Types & values**: `token` is unstructured; `inv` adds invariants; `::` defines `record` (no `;` between fields); `|` builds `union type`; `<Rejected>` is a `quote literal` (singleton `quote type`). Put constants in `values` with unit/source; never add timer/counter state.
- **`module state`**: `record` with `inv` and `init` (`s == s = mk_<State>(...)` so tooling derives `initial`). Hold only authoritative facts with a `behavioral observer`; maps/sets for independent facts, pure functions for derived values:

```vdm
state Reservations of
  released : set of checkout_ledger`ItemId
  held     : map HoldId to checkout_ledger`ItemId
inv mk_Reservations(rs, hs) ==
  rng hs inter rs = {}
init s == s = mk_Reservations({}, {|->})
end
```

- **Mutually exclusive/coupled facts -> `union type`**: Check if `inv` excludes combos on one entity. Below, 3 maps allow 7 combos while `inv` allows 3; rewriting removes illegal states and `inv`:

```vdm
-- rejected by spec.illegal-states
state Slots of
  queued : map SlotId to Job
  running : map SlotId to Job
  finished : map SlotId to Outcome
inv mk_Slots(q, r, f) ==
  dom q inter dom r = {} and dom q inter dom f = {} and dom r inter dom f = {}
-- accepted
  Queued :: job : Job;
  Running :: job : Job;
  Finished :: outcome : Outcome;
  Slot = Queued | Running | Finished
state Slots of
  slots : map SlotId to Slot
```

- **Implicit ops & `frame condition`s**: Write `ext`, `pre`, `post` only. `ext rd` = read-only, `ext wr` = writable (unlisted fields unchanged); `x~` = pre-call value:

```vdm
  -- REQ-6: once an ItemId is in released, subsequent reserve calls return <Rejected>.
  reserve(it : checkout_ledger`ItemId, h : HoldId) r : HoldId | Rejected
  ext rd released
      wr held
  pre h not in set dom held
  post (it in set released => r = <Rejected>) and
       ((r = h and it not in set released and held = held~ munion {h |-> it}) or
        (r = <Rejected> and held = held~));
```

- **Functions & `law_*` laws**: Stateless defs are functions. Explicit bodies only when `determined` (unique output promised; `measure` if recursive); else signature + `post`. Never write hazard-unrelated sorting/comparison/traversal algorithms—state properties or leave unexpanded.
- Write QuickCheck-falsifiable algebraic laws in `theory module`s as **exported boolean functions**:

```vdm
law_retractCancelsPlus(log : map nat to ObsEntry, s : StreamKey, p1 : nat, p2 : nat) ==
  ... -- boolean algebraic law
pre p1 < p2 and ...
post RESULT;
```

  Silences VDMJ unused warnings, exempts `hint.export`, keeps `post_law_*(args, RESULT)` on `bool` (no false `hint.sampled`), and emits `FUNC_POST_CONDITION` `PO` checked by QuickCheck (counterexample -> `po.failed`).
- **No direct application of implicit functions**: Implicit functions lack bodies (VDMJ 4051). Direct calls forbidden everywhere (`pre`/`post`/`inv`, `state init`, `values`, explicit/op bodies incl. `cases` `others`, implicit `errs`, `law_*`) except `pre_<fn>`/`post_<fn>`. Use `post_<fn>(args, result)` (export `fn`, import `post_<fn>` cross-module). Write laws over implicit functions as implications:

```vdm
law_combineBounded : nat * nat * nat +> bool
law_combineBounded(a, b, r) ==
  post_combine(a, b, r) => r >= a and r >= b
post RESULT;
```

  Two-call equational laws (commutativity, associativity) on implicit functions are neither theorems nor executable: narrow `post` if needed, or write explicit body if uniqueness is required.
- **Explicit ops**: Unconstrained ops only (`== is not yet specified`); no multi-op scenarios (`behavior module` owns ordering).
- **Expectation comments & `REQ-*`**: Above explicit functions, optionally write brief English expectation comment as independent `test oracle` for `VDM-6` `ssot eval` (in `@<precisification>` variants, state variant's answer); referenced params/fields/distinctions must exist.

## VDM-6 Violation Instances and Explicit-Function Boundary Checks

- **Violation scope**: Only `pre`, `post`, `inv`, `law_*`. Test one violating instance per constraint via `ssot eval` to confirm rejection. For multi-outcome defs (`spec.loose` `non-uniqueness witness pair`), confirm openness is intentional. With variants, test each diverging precisification.
- **Explicit-function boundaries**: Explicit bodies yield one value; skip body violations (still test `pre`). Run `ssot eval <design> <module> '<fn>(<args>)'` on boundary inputs, taking expected outputs from `REQ-*` and `test oracle` comments—never from the body.
- **`ssot eval` usage**: Prefer boundary values; `pre_op(args, s_before)`, `post_op(args, result, s_before, s_after)`, `pre_<fn>(...)`, `post_<fn>(..., result)` are callable (`--prec <name>` for multiple precisifications):

```sh
# state inv: ItemId referencing nonexistent OrderId rejected (VDMJ 4079)
ssot eval <design> checkout_ledger \
  'mk_Records({}, {mk_token("i1") |-> mk_token("o1")}, {|->}, {|->})'
# pre_writeOutcome: second outcome for same ItemId evaluates to false
ssot eval <design> checkout_ledger \
  'pre_writeOutcome(mk_token("i1"), <Fulfilled>, mk_Records({mk_token("o1")}, {mk_token("i1") |-> mk_token("o1")}, {mk_token("i1") |-> <Fulfilled>}, {|->}))'
```

- **Binding opaque IDs**: Imported opaque IDs cannot be built inline via `mk_token(...)`. Use `--bind name=<module>:<expr>:<typeModule>:<typeName>` (4 parts) to build in defining module, then reference `name`. Never export `struct` or move defs just to write instances:

```sh
# pre_commitHold: committing an unheld HoldId evaluates to false
ssot eval <design> checkout_inventory \
  'pre_commitHold(i1, h9, mk_Reservations({}, {h1 |-> i1}))' \
  --bind 'h1=checkout_inventory:mk_token("h1"):checkout_inventory:HoldId' \
  --bind 'h9=checkout_inventory:mk_token("h9"):checkout_inventory:HoldId' \
  --bind 'i1=checkout_ledger:mk_token("i1"):checkout_ledger:ItemId'
```

- **Exit codes & verdicts**: Confirm `false` is a real counterexample; accepting invalid instances means a leaked constraint:
  - `pre_*`/`post_*`/`law_*` & explicit functions: exit `0` (`kind: "value"`) only.
  - Constructor `inv` rejection (`mk_<Record>`): VDMJ exits `1` (`kind: "error"`, e.g. `4079` `Type invariant violated...`); verify error stems from that `inv`—never count `compile-error`, `runtime-error`, or unrelated errors.
  - Exit `2`: `usage-error`, `refused`, `unknown-module`, `invalid-expression`.

## VDM-7 Diagnostic Judgment

Diagnostics state their triggers; below are judgment criteria absent from the message.

> [!NOTE]
> Model checks precede exploration: `compile.vdm`, `spec.implicit`, `spec.arity`, `spec.illegal-states`, `contract.body`, or `vdm.import-cycle` errors skip `PO`s, sampling, and looseness on that module and importers, emitting `po.blocked` (warning). Fix root errors first.

- `spec.illegal-states`: Rewrite mutually exclusive sets as `map Id to <union type>`.
- `po.failed`: Op `PO`s vary only `ext wr` fields and hold others equal; read counterexamples accordingly.
- `spec.split-record` (`warning`): Merge co-keyed maps into `map Id to <record>`; single-field updates write `t = t~ ++ {i |-> mu(t~(i), f |-> v)}`.
- `hint.unstated-relation`: `inv` states no relation between same-ID fields; judge missing constraint vs independence. `hint.unjudged-inv`: `inv` has an unanalyzed predicate possibly excluding combos; judge `union type` manually (with `spec.illegal-states`, allowed-combo counts may be high).
- `spec.loose-incomplete`: Enumeration capped without finding two outcomes for one input. If requirements/hazard care about determinism, probe via `ssot eval` for two valid outcomes from one input + pre-state: judge as `spec.loose` if found, else list tried instances.
- `hint.export`: Export has no consumer (modules, behavior, externals). Keep only with named external caller (downstream compile errors do not justify export). Exempt: exported `theory module` `law_*` boolean laws with `post`, and active opaque constructors used in Quint.
- `hint.single-business`: Check single-`#business` leakage; move back if so.
- `hint.struct-unread`: Judge across VDM/Quint. VDM `.field`, `mk_M\`R(...)`, record patterns, `is_`, and structural ops on `struct` `union type`s/`quote type`s/sets count as `eliminator`/`projection` reads; bare `import`, type annotations, or partial open-record mentions do not.
  - Quint field reads, `variant` matching/construction, alias reads, or reads on matching anonymous records/`tagged union`s/local types count as reads.
  - Inferred anonymous record/`tagged union` reads in lambda params, `fold` accumulators, function results, or record updates credit every exported type with identical fields and `variant`s.
- `hint.string`: Replace strings for IDs, closed enums, or structured data with `token`/structured types. `hint.sampled`: Check degenerate/unsatisfiable condition. `hint.state-unused`: Check redundant state. `hint.no-ext`: Check missing read/write bounds.
