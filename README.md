# SSoT

**English** · [简体中文](README.zh-CN.md)

## Installation

```sh
npx github:mouriya-s-lab/SSoT
```

Run the zero-argument command above on macOS arm64, Linux x64, or Linux arm64; without Node, run the zero-argument shell installer directly:

```sh
curl -fsSL https://raw.githubusercontent.com/mouriya-s-lab/SSoT/main/install.sh | sh
```

A single run installs all 19 pure-Markdown skills into `~/.agents/skills/` (selecting English [`skills/`](skills/) on non-Chinese locales and Chinese [`skills-zh/`](skills-zh/) on Chinese locales automatically; set `SSOT_LANG=en` or `SSOT_LANG=zh` to override), symlinks them into detected global agent skill directories (clearing any legacy program subdirectories), downloads the prebuilt `ssot` binary (with LikeC4 and Quint) to `~/.local/bin/ssot`, and runs `ssot setup` to install the VDM program (VDMJ and QuickCheck), the rendering program, and the Quint evaluator. Bun, Node, and Java are not required at runtime. Re-run the same zero-argument command or run `ssot setup` to refresh global skills and companion programs. See [`setup.md`](skills/ssot/references/setup.md) for environment requirements and directory layout.

> **Bilingual support:** SSoT supports both English and Chinese users. **English skills (`skills/`) produce better English specifications and design artifacts, and Chinese skills (`skills-zh/`) produce better Chinese specifications and design artifacts.** Both `install.sh` / `ssot setup` and the default `--lang` of `ssot serve`, `ssot explain`, and `ssot diff` detect your system locale automatically (`zh*` -> Chinese; all other locales -> English).

The visual workbench of `ssot serve` currently depends on [Artideck](https://artideck.dev). SSoT does not install Artideck: install it from the Artideck website so that `adeck` is on `PATH`; `ssot setup` and `ssot serve` point there when `adeck` is missing. For page comments to wake the main session, also install Artideck's integration for that agent there; `ssot serve` registers the session that started it through that integration.

## Usage

SSoT is carried out by an agent that has the skills installed. Ask it to design with `ssot`: the main session reads the core manual, picks the next slice, dispatches writing and review, and keeps the workbench running. The design directory must live inside a git worktree; otherwise `ssot` refuses to run.

Choose a starting point by what you already have:

| Situation | Start with | Result |
|---|---|---|
| A new system | Describe the requirements to the agent | System context and container views, with requirements recorded verbatim in `requirements.md`; contract and behavior modules only where a location passes admission |
| Existing code, no design | `ssot-migrate` | A C4 baseline, global requirements, and a prioritized list of areas to deepen |
| An existing design, with changed code or a new local proposal | `ssot-iterate` | Each change sorted into one of four groups: C4 structure, requirements, candidate hazards, or stays in code |
| A suspected race, crash, or data-consistency problem | `ssot-judge` | Whether it needs formalizing, and at which layer |
| An existing SSoT design to align with the current manuals and tools | `ssot-align` | A six-dimension audit and an ordered list of fixes |

Every slice then goes through the same loop:

1. **Write**: one `ssot-write-*` card edits a single view or module and runs `ssot gen` and `ssot check`.
2. **Review**: `ssot:reviewer` reviews the slice in a fresh context. A `blocker` goes back for fixing; a `human-decision` comes to you.
3. **Commit and present**: after review passes and the slice is committed, `ssot:presenter` updates the business-language descriptions and the workbench follows.
4. **Feedback**: you read and comment in the workbench, and the agent makes changes and replies. You decide when a comment is resolved.

`ssot status <design>` names the next slice to work on. `frontier: none` means only that no errors or missing contract files remain, not that every requirement is covered.

The default mode describes the architecture of a business system. To analyze low-level mechanisms such as a runtime, compiler, or type system, ask explicitly for `mechanism-boundary mode`: the top-level diagram shows only what lies inside the mechanism boundary, key containers expand to components, and elements may carry source paths.

The repository includes an example design you can check right away:

```sh
git clone https://github.com/mouriya-s-lab/SSoT && cd SSoT
ssot check skills/ssot/references/example/design
ssot serve skills/ssot/references/example/design
```

## Workbench

`ssot serve <design>` turns a design into web pages that readers can drill into without knowing any formal language. Pages fall into four navigation sections, each present when the design has content for it:

| Section | Pages | What readers see |
|---|---|---|
| Architecture | C4 views at each level | What the system is made of and who calls whom; clicking an element opens the next level or its business rules |
| Deployment | Deployment views | Where each part runs and where the trust boundaries are |
| Business rules | Rule dependency map, module business rules, shared rules, operation examples, calculation examples | Call prerequisites and guaranteed outcomes for each operation, plus data consistency rules; example pages use concrete data to list allowed results and rejected counterexamples |
| Collaboration flows | Flow overview and details, scenario replays, red-line violation replays | How participants work together; replays use swimlanes to step through how a key scenario or a red-line violation is reached, folding unrelated steps and marking crash restarts and stale messages |

- **Comments**: a comment can be attached to a specific node, arrow, or rule card. With the Artideck integration installed, submitting one wakes the main session directly.
- **Before and after**: once `ssot diff` has written a comparison, a toggle at the top right switches between Before, Compare, and After. If the design changes again, the page marks the comparison as out of date.
- **Check status**: rule pages distinguish proved, passed on samples, only partly tried, counterexample found, and no result.
- **Formal source**: pages show business language by default; formal source and check details stay folded under "View formal source and check details".
- **Hot reload and partial failure**: pages rebuild when a design file is saved. If one layer fails to compile, only that layer and the pages depending on it are skipped; if structure fails, the previous pages stay up.
- **Export**: architecture diagrams can be exported from the page as SVG; `ssot render` exports architecture and deployment diagrams as PNG.

## Verification Pipeline

`ssot check <design>` runs these checks in order:

1. **Compilation and rules**: compiles the structure, theory, contract, and behavior files, then checks naming, hierarchy, dependency direction, requirement allocation, and whether `.gen/` is stale.
2. **Single-module exploration**: uses QuickCheck to search for counterexamples to each `proof obligation`, and finds definitions that allow several results for the same input.
3. **Behavior simulation**: runs only when no errors have been found so far. By default each behavior module gets 100 random traces of up to 30 steps, with `safety` checked at every step; each `witness*` also gets its own directed search of up to 1,000 traces. The random seed is fixed, so the same design produces the same traces every time.
4. **Replay**: evaluates every contract call in those traces against the unmodified VDM specification, checking `pre`, `post`, `inv`, and `frame condition`s.

The verdict is `PASS`, `FAIL`, or `INCOMPLETE` when `--deadline` expires before the work is done. Steps 2 and 3 are finite searches: `PASS` means no error was found in what was tried, not that the design is proved correct. `--samples`, `--steps`, and `--seed` adjust the search, and `--view <V>` limits simulation, replay, and exploration to the modules a single view involves.

---

Software engineering design routinely fails at two opposite extremes. At one end lies natural-language design prose: architectural topology, database columns, local retry policies, and interface promises coexist in the same document, unchecked by any compiler and porous to implementation detail, decaying into stale commentary the moment code evolves. At the other end lies upfront full-system formal modeling: specifying global behavior in a state-machine language and proving safety properties before writing code, which contradicts a basic engineering reality—formal verification presupposes a stable target, whereas during domain exploration and early design the model itself is the least stable hypothesis in the system.

Before a system settles into stable boundaries and exposes genuine complexity hotspots, domain partitions shift. Forcing the entire system into a state-transition model at that stage builds formal deductions on fragile guesses; a single revision to domain understanding invalidates both the state space and its proofs. Conversely, abandoning formal constraints for natural language because early understanding is unstable strips system boundaries of any machine-checkable criterion.

Resolving this dilemma requires recognizing that **different layers of knowledge in a software system decay at different half-lives**, and separating modeling and verification across three carriers ordered by when that knowledge stabilizes:

1. **Macro topology and authority ownership stabilize first**—which runtime units compose the system, which unit is the single `source-of-truth store` for a class of facts, and where trust boundaries fall. These partitions host all formal contracts, stop strictly at the `container` or `component` level (never drilling down to code), and depend on `architectural role classification` judged through hierarchical `information hiding` and visual density (**LikeC4**).
2. **Single-boundary `safety constraint`s stabilize second**—which exported operations and functions a `contract module` exposes, and which data `invariant`s and `pre`/`post` relations it refuses to violate. This layer replaces traditional module design documents, provided the specification language natively supports `intentional underspecification` alongside first-order logic predicates so unsettled internal structures and replaceable mechanisms remain `opaque` (**VDM-SL**).
3. **Cross-boundary serial and parallel composition stabilizes last**—races, out-of-order asynchronous messages, and crash recovery occur almost entirely at the seams between modules. Only after individual `contract module` invariants stand firm does SSoT connect modules with genuine interleaving risk in a `behavior module`, using bounded simulation and cross-layer trace replay to verify that boundary contracts hold under concurrent composition (**Quint**).

SSoT (Single Source of Truth) organizes these three carriers into a `top-down DAG` generation and verification chain under **`selective formalization`**. Every location defaults to a single element or arrow on the C4 diagram. A location formalizes one layer deeper only when it passes the 3-gate `formalization admission criteria`: a concrete `falsifiable hazard` exists (from requirements or `ssot:hotspot` reverse-tracing), structural boundaries and ordinary compilation cannot localize it, and formalizing it will expose an invalid value, faulty module, or interleaving defect. Precision converges to the minimum distinctions needed to block that hazard while leaving unrelated details under `intentional underspecification`.

Design-time tooling helps classify every question asked of the design by its **`specification determinacy`** (3 categories, 4 states), each with its own notation and resolution owner:

| `specification determinacy` | Meaning | Written as | Who resolves it |
|---|---|---|---|
| `determined` | Single interpretation, unique allowed value | Explicit function bodies, `struct` definitions, unique post-state `post` | Already resolved at design time |
| `underspecified` (`implementation-defined`) | Single interpretation, multiple allowed values; each implementation fixes one at build time | Implicit functions (`pre`/`post` only), `token` types, `FnGraph_<fn>` | Implementer at build time |
| `underspecified` (`nondeterministic`) | Single interpretation, multiple allowed values; each call may differ | Implicit operations with `or` `post`; per-step `nondet` in behavior | Never; callers must hold for every value |
| `vague` | Designer has not yet chosen among candidate `precisification`s | `precisification family` (`supervaluation`): `@<precisification>` variant files; unwritten excerpts marked `unformalized` | User at design time via `resolve` |

`vagueness` is never collapsed into `underspecification` (turning a human decision into an implementer choice) nor prematurely guessed as `determined`. The checker evaluates and verifies `determined` definitions; searches a finite set of candidate inputs for counterexamples and multiple outcomes in `underspecified` ones, reporting how much was tried and never treating the absence of a counterexample as a proof; and materializes each `precisification` independently for `vague` designs. After a design changes, `ssot changes --base <rev>` classifies every delta into 11 orthogonal `ChangeKind` values (`refinement`, `weakening`, `equivalent`, `sampled-equivalent`, `incomparable`, `breaking`, `inconclusive`, `precisification-resolved`, `precisification-added`, `added`, `removed`) and lists affected downstream modules.

---

## 1. The Structure Layer (LikeC4): Why Architecture Diagrams Cannot Be Reviewed Like Code

Formal contracts cannot exist without a host. Before writing a precondition or invariant, a design must establish which architectural unit owns the contract. Deciding at the macro level what deserves its own element is an `architectural role classification` judgment that syntax rules cannot pre-formalize: is a unit an independent operating-system process (`container`), a functional module behind an interface inside a container (`component`), or the persistent `source-of-truth store` for domain facts (`store`)? Labeling a managed service storing core domain records as `#external` from surface network calls rather than as the system's own `store` distorts authority ownership and fault boundaries across the design.

Early versions of SSoT tried to review LikeC4 like code by feeding `.c4` source files, requirements, and Markdown review bundles to reviewers. Three empirical failures proved that architecture diagrams cannot be gated by text review and drove structural verification to **`diagram-only review`**.

First, source and text review turn diagrams into text dumps. Reviewing `.c4` like code pushes authors to stuff `description` fields with citations, requirement IDs, and incident stats: in observed runs, descriptions exceeded 768 characters, a single `ledger` element accumulated 22 requirement IDs, and one degenerate model sliced a pipeline into 84 components wired with 23 `callback` edges. It compiled cleanly and passed text review, yet rendered as an unreadable 6,887–11,927 px canvas.

Second, mechanical text-review rules actively induce bad architecture. Layer-by-layer text review missed deleted edges while emitting `0.413` false positives per layer; when a mechanical rule demanded same-direction child edges for every parent edge, modeling agents fabricated a bogus dependency piercing the `Inventory` boundary—and syntax plus text rules let it pass.

Third, source inspection hides rendering defects. Switching to pure `diagram-only review` over `ssot render` PNGs immediately exposed 7 defects invisible in source: missing title bars, collapsed `[...]` deployment arrows, silently ignored `global style` rules, and static arrows smuggling temporal sequencing into structure.

SSoT therefore splits structural verification cleanly in two. The deterministic compiler (`ssot check`) enforces formal structure rules: restricting elements to five C4 kinds (`actor`, `system`, `container`, `store`, `component`; never drilling to code or expanding `store`), allowing `#external` only on top-level `system` elements, which may be expanded only when they contain parts this design owns (tagged `#owned`) or when this design's own elements attach directly to their parts (`struct.external`), requiring at least one `view of` for every non-leaf element, whose views together show all its children and their relations (`struct.views`), rejecting any diagram that draws more than 30 relations (`struct.view-size`), and blocking VDM/Quint identifier leaks in structural metadata (`struct.vocab-leak`). Meanwhile, `ssot-verify-structure` runs pure `diagram-only review` via `ssot:reviewer`: LikeC4's `view of` scoping turns `information hiding` and cross-layer coupling conservation into visible geometric constraints, and any illegible element or `visual occlusion` fails as a structural defect.

---

## 2. The Theory & Contract Layer (VDM-SL): Replacing Module Design Docs with First-Order Logic Supporting `intentional underspecification`

When a leaf C4 element passes the 3-gate `formalization admission criteria` and receives `#contract`, its `contract module` replaces traditional module design prose. Most code inside a module exists solely to uphold an externally observable invariant—mutexes, lock-free queues, retries, and caches are replaceable mechanisms. Encoding synchronization primitives into a specification hard-codes **`implementation bias`** (Cliff Jones 1990). The specification should lock down only externally observable result relations and data invariants.

| Carrier Type | Limitations as a Module-Boundary Specification |
|---|---|
| Natural-language design docs | No syntactic boundary; mixes in locks, retries, caches, and scratch fields; cannot be type-checked or counterexample-tested; silently rots |
| DDD tools / Schema DSLs | Field inventories forcing early storage layout commitment while lacking first-order quantifiers and set/map algebra for invariants |
| Proof-centric verifiers (Dafny / Lean / Event-B) | Elision (`{:axiom}`, `sorry`, undischarged POs) is treated as warning debt in a proof-completion workflow, pressuring authors to pull synchronization and algorithms back into specs |
| Z (via ProB / ProZ) | Requires LaTeX extraction, Fuzz type-checking, and B translation with fixed schema conventions and no generic definitions |
| Alloy | Strong bounded relational search, but lacks implicit operations with `frame condition`s (`ext rd`/`wr`) and `is not yet specified`; records and `union type`s do not map 1:1 to Quint |
| **VDM-SL (SSoT Theory & Contract Carrier)** | **Combines first-order logic ($\forall, \exists$) and set/sequence/map algebra with native `intentional underspecification` (`token`, `is not yet specified`, implicit operations) and QuickCheck counterexample search (unproved is non-fatal)** |

Within VDM-SL, SSoT separates two clean module roles without adding a fourth formal carrier:

- **`theory module` (`design/theory/<M>.vdmsl`)**: optional stateless, operationless value algebras (`types` + `inv`, `values`, pure `functions`, and QuickCheck-tested algebraic laws `law_*` with `post RESULT`; zero `state`, zero `operations`, never bound to a C4 element). Introduced only under the `theory-layer purity gate` when a `falsifiable hazard` spans multiple modules without a single runtime owner—eliminating Michael Jackson's **`fudge factor`** (`caller-asserted boolean predicate`) without inventing fake C4 components. `single-owner` (`module-local type`) identities and enums remain in their owning `contract module`. Reachable `theory` types undergo **`on-demand lowering`** into `.gen/contract.qnt`, while unreached VDM-only types (recursive ASTs, higher-order functions) are skipped; `opaque type`s use **`constructor-argument lowering`** (when an explicit non-recursive `mkT` is exported) or **`underlying-type lowering`** (most commonly `uninterpreted token`: `token -> str`).
- **`contract module` (`design/contract/<fqn>.vdmsl`)**: strictly 1:1 with leaf `#contract` elements. Exported operations and functions define the boundary, `module state` stores authoritative cross-call facts, and `ext rd`/`ext wr` declare `frame condition`s. Module imports obey acyclicity (`vdm.import-cycle`) and `foundation-to-domain acyclic dependency` (`theory ← foundation/store contract ← #business contract`, `contract.layering`).

Unrelated identities stay `opaque` `token`s and unconstrained operations stay `is not yet specified`. `ssot check` rejects imperative bodies (`dcl`/`:=`/loops, `contract.body`), flat parameter lists exceeding the `arity` limit of 4 (`spec.arity`), and direct application of implicit functions (`spec.implicit`, use `post_<fn>(args, result)`). It also compares how many field combinations a type can express with how many its `inv` allows: mutually exclusive or coupled facts spread over parallel maps, sets, or optional fields must become one `union type` (`spec.illegal-states`). Unresolved `vagueness` is authored as `@<precisification>` variants—cheapest at the `theory` layer where differing outputs under `ssot eval --prec` directly yield distinguishing inputs.

To prevent elision from becoming vacuous without demanding exhaustive proofs, the model check and value exploration are separate: a module with a model error, and every module importing it, is not explored (`po.blocked`). Exploration reports unproved/unrefuted `proof obligation (PO)`s as `po.inconclusive` (`epistemic unknown`), stating how many candidate inputs exist, how many were tried, and how many met the premises; it raises `po.failed` error on concrete counterexamples, and reports multi-outcome definitions as `spec.loose` with a `non-uniqueness witness pair` (`semantic underspecification`). Every contract must pass two criteria: **Sufficiency ($W, S \vdash R$)** combining spec $S$ with external `domain assumption`s $W$ plus concrete rejected counterexamples verified via `ssot eval`, and **`bias-free`** requiring a `behavioral observer` for every distinction in `module state`.

---

## 3. The Behavior Layer (Quint): Cross-Boundary Concurrency and Crash Composition via `orthogonal state decomposition`

Once single-module invariants hold in VDM-SL, the subtlest bugs arise **at module seams**: a process crashes mid-flight, a stale asynchronous response arrives after a release window closes, or concurrent workflows race on authoritative state.

Encoding concurrency as a global phase-enum transition table ($S_1 \to S_2 \to S_3$) breaks down under composition: a phase label is an empty tag carrying neither upstream credentials nor invariants, and adding orthogonal distributed dimensions (volatile `participant-local state`, crash-surviving `in-flight message channel`s, persistent `contract state variable`s, and restart `epoch`s) explodes the Cartesian transition table.

Inspired by Di Lavore et al.'s open-transition feedback algebra (*Span(Graph): a Canonical Feedback Algebra of Open Transition Systems*, arXiv:2010.10069), SSoT's third layer models each `falsifiable hazard` in typed **Quint** using **`orthogonal state decomposition`**:

- Each `contract state variable` uses the generated state type from `.gen/contract.qnt`, initializes to `<Alias>::initial` (`behavior.init`), and changes only on that module's `Call variant`, enforcing **`stuttering invariance`** on all other steps (`behavior.call`).
- Sequential intra-process steps form **`causal step chaining`** via `causal token` `handoff set`s—a step fires only when the preceding step placed a token in its input set; crash-surviving requests live in an explicit `in-flight message channel` (`message soup`); process crashes are modeled as an `environment actor` incrementing `epoch_<id>` while clearing `participant-local state` and preserving persistent contract state and in-flight messages.

Because VDM-SL `post` predicates are relational while Quint requires executable transitions, `ssot check` runs bounded simulation (checking `val safety` on `observable state` and reaching every `val witness*` `reachability witness` to rule out `vacuous pass`) and then **automatically replays every contract call in the ITF trace in VDMJ against unmodified VDM**, checking `pre`, `post`, `inv`, and `frame condition`s (`replay.*`). Full checks enforce **`zero dead-action closure`** (`behavior.dead-action`), and pruned peripheral subsystems must use `environment abstraction` (`nondeterministic environment` or monotonic `message soup`)—never an `operational clone` or `environment complexity inversion`.

VDM functions used in behavior follow `specification determinacy`: `determined` explicit functions lower to `pure def`/`pure val` (unlowered ones emit `gen.function`; `law_*` stays QuickCheck-only); `implementation-defined` functions (implicit, `is not yet specified`, or unlowered explicit) use a generated `FnGraph_<fn>` `finite function graph` variable fixed in `init` and checked entry-by-entry during replay (`replay.fn-graph`); `nondeterministic` peer replies sample via per-step `nondet`.

---

## 4. Bidirectional Isolation Firewalls and Composable Skills

When LLMs assist formal design, the primary threat is **bidirectional audience and context contamination**: inbound exposure to production code and raw git diffs leaks schemas, locks, and retries into specifications; outbound multitasking where the formal session also writes lay-reader prose breeds invented pseudo-translations and leaked formal jargon.

SSoT enforces a **symmetric bidirectional isolation architecture**:

```text
Legacy Code / Docs / Git History
   ──▶ [Inbound Firewall] ssot:hotspot + ssot:reader (strips schemas / locks / retries / stacks)
   ──▶ [Pure Formal Core] Main Session + ssot-write-* + ssot:reviewer (100% exact English formal terms; .c4/.vdmsl/.qnt/requirements.md only)
   ──▶ [Outbound Firewall] ssot:presenter + ssot-present + explain.jargon=0 (de-formalized explain/** & diff/** only)
   ──▶ [Human Workbench] Main-session exclusive ssot serve (plain business language by default; formal source and check details folded at the bottom)
```

1. **Inbound isolation (`ssot-iterate` / `ssot-migrate` + `ssot:hotspot` + `ssot:reader`)**: The main session never touches code, configs, legacy docs, or git diffs. `ssot:hotspot` traces high-churn files → fix commits → issues/PRs; `ssot:reader` performs **`dual-signal triage`** (`churn-hotspot` + three `architectural locus` classes: `source-of-truth store`, shared `value algebra`, `fault/concurrency boundary`), filtering out CRUD and implementation mechanics on the spot.
2. **One-way spec/code isolation + `context-isolated review` (`ssot:reviewer`)**: Writing and review never read code or tests. Each slice undergoes `context-isolated review` (`diagram-only review` over `ssot render` PNGs for structure; formal source, scoped diagnostics, and `ssot eval` for theory/contract/behavior), opening with `minimal-admission` and `anti-overmodeling & anti-scope-creep` checks and reporting 4-level `verdict`s (`blocker` / `non-blocking` / `tooling-bug` / `human-decision`).
3. **Hand-written conceptual distillation for legacy systems**: Working backwards from legacy code is bound by the same permanent boundary as Section 7: no automated source transpilation and no model-to-code conformance checking. Legacy candidates must pass 5 **`abstraction & de-biasing checks`** (`boundary vocabulary`, `observational equivalence`, `nondeterministic relaxation`, `requirement provenance`, `accidental/legacy coupling isolation`); any `candidate legacy invariant` is escalated with a `positive/negative witness pair` and `minimal distinguishing trace` for human decision.
4. **Outbound isolation (`ssot:presenter` + `ssot-present` + `explain.jargon`)**: Once formal slices pass review and `git commit`, the main session dispatches `ssot:presenter` (no raw file writes, strictly forbidden from starting `ssot serve`), which translates formal specs one-way via `ssot explain` and `ssot diff` into de-formalized `<design>/explain/**` and `<design>/diff/**` gated by the 5-category `explain.jargon = 0` firewall. The main session's long-running `ssot serve` hot-reloads the workbench automatically.

Every one of the 15 task/verify cards declares a strict 6-row English interface (**`Input`, `Read`, `Write`, `Run`, `Output`, `Escalate`**). Before delivery, the 5 write cards validate their write boundaries via `ssot check <design> --view <V> --guard-base <start-rev>`, and `ssot-migrate` uses the same command to check the scope of the C4 baseline edits. Upstream gaps are never patched out of scope; they are escalated back to their owning slice.

---

## 5. One-Way Verification Chain, Bidirectional Isolation, and Repository Overview

### Three Carriers and the `top-down DAG` Chain

| Layer | Carrier | Files | Question Answered |
|---|---|---|---|
| Structure | LikeC4 | `design/structure/*.c4` | C4 zoom-in architecture views: `actor`, `system`, `container`, `store`, `component`, call direction, deployment, and trust boundaries |
| Theory & Contract | VDM-SL | `design/theory/<M>.vdmsl` & `design/contract/<fqn>.vdmsl` | `theory module`: stateless multi-module value algebras, type `inv`, pure functions, and `law_*` (zero `state`/`operations`, unbound to C4); `contract module`: leaf `#contract` (1:1) exported operations/functions, `module state`, `frame condition`s, and `pre`/`post`/`inv` |
| Behavior | Quint | `design/behavior/<M>.qnt` | Single-hazard `orthogonal state decomposition`, `causal step chaining`, crash `epoch_<id>`, `safety` on `observable state`, and `reachability witness`es |

```text
LikeC4 (structure/*.c4) ──gen──▶ .gen/structure.json (element tree, views, #contract leaves & module names)
                                      │ 1:1 #contract leaf ↔ contract/<fqn>.vdmsl
VDM theory (theory/<M>.vdmsl, pure types/inv/values/functions/law_*, zero state/operations, unbound to C4)
  │ import (acyclic: theory imports theory only; contracts obey foundation-to-domain acyclic dependency)
  ▼
VDM contract (contract/<fqn>.vdmsl) ──gen──▶ .gen/contract.qnt (state/Call, on-demand lowered theory types, FnGraph_<fn>, lowered explicit functions; read-only)
                                      │ import
Quint behavior (behavior/*.qnt) ──replay──▶ Every Call and FnGraph_<fn> in ITF traces evaluated in VDMJ against unmodified VDM (pre / post / inv, frame conditions, function values)
```

`design/requirements.md` sits outside the three carriers: each top-level `- REQ-<n> <text>` entry records verbatim requirements, with indented `traceability allocation` lines (`- all: <targets>` or `- "<verbatim excerpt>": <targets>`) targeting `structure`, `theory`, `contract`, `behavior`, `code`, or `unformalized`:

```markdown
- REQ-7 Buyers can cancel an order; inventory must be released and the buyer notified.
  - "inventory must be released": contract, behavior
  - "the buyer notified": unformalized
```

`REQ-<n>` annotations attach only above constraining VDM/Quint declarations (`vacuous tagging` raises `requirement.anchor`) and are cross-checked bidirectionally (`requirement.allocation`). See [`skills/ssot/references/example/`](skills/ssot/references/example/README.md) for a worked example and [`sources.md`](skills/ssot/references/sources.md) for literature references.

### `precisification family` (`supervaluation`)

Unsettled `vague` choices are authored as `@<precisification>` files (`<base>@<precisification>.<ext>`) across `structure/`, `theory/`, `contract/`, `behavior/`, and `explain/` (`requirements.md` is shared; variants raise `precisification.name`). The toolchain materializes the whole design per `precisification`:

- `ssot check` and `ssot status` run every `precisification` automatically, merging identical diagnostics with `[all precisifications]` or `[precisifications: ...]`; pass `--precisification <name>` (`--prec <name>`) to target one.
- Independent choices multiplied into one family are detected before any variant is materialized. Three or more choices, or more than six `precisification`s, are an error that stops `check`, `status`, and `gen` there.
- `ssot gen` writes `.gen/structure@<name>.json` and `.gen/contract@<name>.qnt` and prunes stale artifacts.
- `ssot render`, `ssot serve`, `ssot eval`, `ssot gherkin`, `ssot explain`, and `ssot diff` require `--precisification <name>` (`--prec <name>`).
- When the user chooses, `resolve` deletes losing variants and renames the sole survivor back to plain filenames; `ssot changes` classifies these as `precisification-resolved` / `precisification-added`.

### 69 Diagnostics

`ssot check` emits three severities: **`error`** (must fix) covers compilation, `requirement.{format,allocation,anchor}`, `precisification.{name,cartesian-product}`, `struct.*` (including `struct.vocab-leak`), `theory.module`, `contract.{module,layering,body}`, `vdm.import-cycle`, `po.failed`, `gen.{unmappable,names,stale}`, `spec.{implicit,arity,illegal-states}`, `behavior.{names,spec,witness,call,assume,run,participant,dead-action,init}`, and `replay.{pre,post,inv,eval,incomplete,fn-graph,frame,initial}`; **`warning`** is non-failing and includes `po.blocked` (a module left unexplored because of a model error), `spec.split-record` (parallel maps that always share the same keys), `spec.illegal-states` (when illegal combinations do not outnumber legal ones), `po.inconclusive` (when the search was partial or not run and some `variant`s are uncovered), `behavior.nonlocal-read` (a `participant` reading the `state` of a contract it never calls) and `precisification.{duplicate-variant,partial-coverage,cartesian-product}` (duplicated variants, a missing shared file, a small product of independent choices), with only `resource.deadline` (carrier `runtime`) returning exit code `3`; **`info`** goes to review, covering `hint.*` (`hint.requirement-unallocated`, etc.), `gen.function`, `replay.outcome`, every other `po.inconclusive` (`epistemic unknown`), and `spec.loose` / `spec.loose-incomplete` (`semantic underspecification`).

### Skill Tree & 4 Isolated Subagents

| Layer | Skill / Agent | Role |
|---|---|---|
| Core | [`ssot`](skills/ssot/SKILL.md) | Core charter: `specification determinacy`, `top-down DAG`, bidirectional isolation, `selective formalization`, slice procedure, and diagnostic triage; the main session also reads [`orchestration.md`](skills/ssot/references/orchestration.md) for routing, dispatch, and preview |
| Judgment & Intake | [`ssot-judge`](skills/ssot-judge/SKILL.md), [`ssot-requirement`](skills/ssot-requirement/SKILL.md), [`ssot-iterate`](skills/ssot-iterate/SKILL.md), [`ssot-migrate`](skills/ssot-migrate/SKILL.md), [`ssot-align`](skills/ssot-align/SKILL.md) | `formalization admission criteria`, `abstraction & de-biasing checks`, `traceability allocation`, `dual-signal triage` for iteration/migration, and 6-dimension alignment audit |
| Carriers | [`ssot-c4`](skills/ssot-c4/SKILL.md), [`ssot-vdm`](skills/ssot-vdm/SKILL.md), [`ssot-quint`](skills/ssot-quint/SKILL.md) | Syntax, idioms, `on-demand lowering`, and diagnostic judgment for the three formal carriers |
| Write | [`ssot-write-level`](skills/ssot-write-level/SKILL.md), [`ssot-write-deploy`](skills/ssot-write-deploy/SKILL.md), [`ssot-write-theory`](skills/ssot-write-theory/SKILL.md), [`ssot-write-contract`](skills/ssot-write-contract/SKILL.md), [`ssot-write-behavior`](skills/ssot-write-behavior/SKILL.md) | Authors a single C4 level, deployment view, `theory module`, `contract module`, or `behavior module` slice |
| Verify | [`ssot-verify-structure`](skills/ssot-verify-structure/SKILL.md), [`ssot-verify-theory`](skills/ssot-verify-theory/SKILL.md), [`ssot-verify-contract`](skills/ssot-verify-contract/SKILL.md), [`ssot-verify-behavior`](skills/ssot-verify-behavior/SKILL.md) | Executed by [`ssot:reviewer`](skills/ssot/agents/ssot-reviewer.md) for `context-isolated review` (`diagram-only review` for C4; source + `ssot eval` for VDM/Quint) with `minimal-admission` and 4-level `verdict`s |
| Outbound Presentation | [`ssot-present`](skills/ssot-present/SKILL.md) + [`ssot:presenter`](skills/ssot/agents/ssot-presenter.md) | Outbound isolated subagent: read-only on formal carriers, authors de-formalized `explain/**` and `diff/**` via `ssot explain`/`ssot diff`/`ssot gherkin` with `explain.jargon = 0` |
| Inbound Scouting | [`ssot:hotspot`](skills/ssot/agents/ssot-hotspot.md), [`ssot:reader`](skills/ssot/agents/ssot-reader.md) | Inbound isolated subagents: reverse-trace git churn hotspots and strip implementation details from legacy code/docs |

### CLI Commands

`ssot --help` and `ssot <command> --help` document full usage, options, argument validation, and exit codes:

| Command | Purpose |
|---|---|
| `ssot setup` | Syncs all 19 global skills, downloads the VDM, rendering, and Quint evaluator programs, and checks that `PATH` resolves to this `ssot` |
| `ssot gen` | Regenerates `.gen/structure*.json` and `.gen/contract*.qnt` from structure, theory, and contract sources |
| `ssot check` | Full or `--view <V>` slice verification (with `--guard-base <rev>` write-scope guard and `--prec <name>`) |
| `ssot render` | Compiles LikeC4 only and exports C4 logical and deployment view PNGs for `diagram-only review` |
| `ssot serve` | Main-session exclusive: serves the de-formalized Artideck human workbench with hot reload (`--lang en\|zh`, auto-detected from locale; `--prec <name>`) |
| `ssot gherkin` | Derives Gherkin specifications from compiled modules and `explain/` overlays |
| `ssot explain` | Maintains the business-language descriptions: the main session may also run the read-only `check`; `write <theory\|contract\|behavior>` and `prune` are `ssot:presenter` only, and writes must pass the `explain.jargon` gate |
| `ssot diff` | `ssot:presenter` only: `--base <rev> --plan --json` diff planning and 3-state `{removed, added, changed}` snapshots in `design/diff/` |
| `ssot eval` | Evaluates VDM expressions against unmodified specs (counterexamples, explicit `test oracle` checks, `law_*`) |
| `ssot status` | Runs full verification and emits structured `frontier` (`{kind, skill, target, reason}`, supports `--json`) |
| `ssot changes` | Classifies changes against `--base <rev>` into 11 English `ChangeKind` values and lists affected downstream modules |
| `ssot hotspots` | Ranks high-churn files and co-change pairs and traces them to fix commits and issues/PRs |

---

## 6. Open Domain Problems

SSoT's verification chain closes a one-way loop from macro topology and single-module `safety constraint`s to single-hazard concurrent composition, while several open research problems remain (see [`sources.md`](skills/ssot/references/sources.md)):

- **Trace replay is bounded safety refinement, not exhaustive refinement proof:** `behavior.call` enforces `stuttering invariance` on each `contract state variable` during non-matching steps, and `replay.*` checks VDM `pre`/`post`/`inv` and `frame condition`s along sampled traces. This verifies bounded trace-level safety refinement rather than an exhaustive proof across the entire reachable state space, and implicit `post` relations still require executable Quint transitions verified post-hoc by replay.
- **Liveness, fairness, and convergence blind spots:** Many cross-boundary hazards are liveness properties—requiring eventual convergence after crash, cancellation, or retraction under every admissible schedule. `safety` + `reachability witness` cannot rule out livelock, starvation, or infinite retries; composing liveness requires explicit fairness and machine-closure assumptions.
- **Composing behavior specifications and reusing open sub-protocols:** Composing multiple Quint `behavior module`s—or factoring shared interaction patterns into reusable open sub-protocols closed under a standalone harness and composed while preserving properties—remains open.

---

## 7. Permanent Boundary: Model-to-Test Alignment Only, Never Model-to-Code Alignment

SSoT verifies the one-way internal consistency of the design model. Its relation to production code is a permanent boundary across the whole lifecycle: in greenfield design, day-to-day iteration, and working backwards from legacy code, SSoT **never performs model-to-code alignment of any kind and only ever performs model-to-test alignment**. Model-to-code alignment covers 1:1 formal code verification, generating code from the model, extracting the model from source, model-to-code conformance checking, and refinement relations that bind specifications to code types or ASTs. The absence of these capabilities is a design decision, not a gap waiting to be filled.

The boundary rests on two fundamental grounds:

1. **Software design may only design externally observable behavior and must never design the code.** Specifications lock down externally observable relations and `invariant`s (*what*); data layouts, synchronization primitives, caches, retries, and scheduling (*how*) belong to the implementer. Any mechanical code alignment requires the specification to name the code's internal structure, turning a design specification into a prescription for the implementation. Black-box contract tests, BDD acceptance tests, and fault-injection integration tests observe only external behavior and share SSoT's abstraction boundary.
2. **The type systems of formal specification languages and engineering programming languages always diverge structurally.** VDM-SL's finite sets, mathematical maps, `inv` subtypes with first-order predicates, `opaque` `token`s, and nondeterministic `union type`s have no equivalent types in mainstream engineering languages. The divergence comes from the different purposes of the two kinds of language and does not disappear when a translation layer becomes reliable; a code-level type binding either weakens the specification or constrains the implementation. A test boundary needs only a thin adapter that binds identities, inputs, and relational `test oracle`s, without requiring the types on both sides to correspond.

Black-box test specifications are therefore the only alignment surface that preserves implementation freedom and introduces no `implementation bias`. Because tests run against real code, they also expose what code proofs cannot cover: broken `domain assumption`s, omissions in the specification, integration mismatches, and performance degradation. `ssot gherkin` is the existing first step of model-to-test alignment.

SSoT holds partial design specifications with `intentional underspecification` (`token`, `is not yet specified`, implicit `pre`/`post`, `po.inconclusive`, `spec.loose`, and single-hazard behavior models), and their **`specification determinacy`** projects losslessly onto test specifications:

| `specification determinacy` | Role in a Test Specification |
|---|---|
| `determined` (explicit functions, unique `post`) | Exact expected-value assertions |
| `implementation-defined` (`token`, implicit `pre`/`post`, `law_*`) | Relational `test oracle`s and algebraic property checks—allowing any valid implementation choice satisfying `post` and laws |
| `nondeterministic` (implicit `or` branches, crash/reordering `environment actor`s) | Peer stubs and fault-injection matrices driving every observable `result variant` and failure branch |
| `vague` (`precisification family`) | Distinguishing inputs and open acceptance boundaries explicitly awaiting human `resolve` |

Along this boundary, SSoT's downstream target is three high-signal test specification artifacts projected directly from formal carriers: contract boundary & negative test matrices from operation examples sheets, property-based testing (PBT) input constraints & universal laws from `theory module` `inv` and `law_*`, and deterministic concurrency & fault-injection schedules from Quint shortest causally-sliced ITF traces carrying `epoch_<id>` crash boundaries and stale in-flight messages.

---

## 8. License

SSoT (including its CLI, renderer, VDM bridge, skill manuals, and benchmark suites) is licensed under the **GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`)**; see [`LICENSE`](LICENSE).

- **User design artifacts are not affected:** Design specifications (`.c4`, `.vdmsl`, `.qnt`, `requirements.md`, `explain/`, `diff/`) authored with SSoT, together with outputs generated by `ssot gen`, `ssot render`, `ssot gherkin`, and `ssot diff`, remain under their authors' own copyrights and licenses and are not covered by AGPLv3.
- **Third-party components:** `ssot-vdm` combines [`mouriya-s-lab/vdmj`](https://github.com/mouriya-s-lab/vdmj) (`GPL-3.0-or-later`) with this repository's Java sources pursuant to Section 13 of GPL-3.0 and AGPL-3.0; `ssot-native` (`elk-layout`) and `ssot` (`elkjs`) elect the `GPL-3.0-or-later` branch of their `EPL-2.0 OR GPL-3.0-or-later` dual license on the same basis. The vendored skill under `.github/skills/impeccable/` retains its upstream `Apache-2.0` license.
- **Literature reading notes:** Original academic papers summarized or cited under `literature/` remain copyrighted by their respective authors and publishers; `AGPL-3.0-or-later` applies only to the original notes authored in this repository.
