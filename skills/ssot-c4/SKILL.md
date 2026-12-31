---
name: ssot-c4
description: "SSoT structure carrier (LikeC4): 5 C4 kinds, SuD scoping, elements, relations, logical/deployment views, bans, diagram checks. Read with ssot."
hide: true
---

# ssot-c4: LikeC4 Structure Carrier Manual

Sources: `<design>/structure/*.c4`; example: [`structure/checkout.c4`](../ssot/references/example/design/structure/checkout.c4); `precisification` variants: `structure/<file>@<precisification>.c4` (`READ-1`).

## C4-0 Safety Redlines and Prohibitions

> [!WARNING]
> 1. **No lower-layer/non-structural content**: Forbid op/type names, `state field`s, payloads, values, order, `REQ-*`, rationale, decision logs, or comments.
> 2. **No fake theory elements**: Never invent components, utility containers, or `#theory` tags for shared value algebras; place them in `design/theory/<M>.vdmsl` (`ssot-vdm`).
> 3. **No view styling/layout**: Forbid `group`, `rank`, `autoLayout`, `style`, and `global style` in views/`views`; `ssot render` computes shapes, colors, legend, groups, and order.
> 4. **No dynamic views**: Temporal behavior belongs in Quint `behavior module`s.
> 5. **Single declaration**: Declare each real object once in its owning `system` and reference by FQN elsewhere; forbid copies, stand-ins, renamed twins, or placeholders. `ssot check` cannot detect duplicates—verify manually.

- If a requirement/excerpt appears on a structure diagram, set `allocation target` to `structure` in `requirements.md` only.
- Keep each C4 diagram self-contained: show composition, responsibilities, and links without leaking lower internals (`information hiding`).

## C4-1 Five Element Kinds and Strict C4 Hierarchy

Use strictly five C4 kinds, each with fixed level and child rules:

| Kind | Meaning | Level & Children |
|---|---|---|
| `actor` | Human user or external role | Top level only; leaf |
| `system` | Software system (this SuD or direct external) | Top level only |
| `container` | Independently runnable unit (process, service, relay-only queue) | Inside `system` only |
| `store` | Persistent `source-of-truth store` (DB, file store, cache, replayable event-log topic) | Inside `system` only; leaf |
| `component` | Cohesive functional unit behind a clear interface inside a `container`; not standalone | Inside `container` only; leaf |

- **Top level, `SuD scoping`, depth**: Top level is system context (primary `system`, `actor`s, direct externals). Ban `scope inversion`—never replace primary `system` with an extension. Default: context + container views.
- **`component` layer**: Add only when internal split matters, or a monolith `container` holds multiple core `architectural locus` units or optional extensions (prevent `unexpanded monolith black-box`): merge low-risk periphery into coarse `component`s; never mirror directory trees 1:1.
- **Externals & managed storage**: Call-only externals and third-party parts stay one box. System-owned DB/storage hosted elsewhere is our `store`, not external.
- **Inserted external hosts**: When owned code runs inside a third-party process (plugin, extension, kernel module), keep host top-level `#external` `system`. Ownership follows primary exchange, not host: declare host-centric parts inside host tagged `#owned` (touching several host parts -> declare once in primary); keep our-system-centric parts in our `system` linked to host parts.
- **Host expansion cap**: Expand external host only to `#owned` and attached host parts. Any external without `#owned` parts or direct links from our `system` (`actor` excluded) stays one box.
- **Plugin-only designs**: Owned plugins are the SuD (not `scope inversion`); never drop `#external` from host to expand it.
- **Sibling grouping**: Subsystems, layers, roles, and teams are not levels; when needed, give same-parent siblings identical `metadata group`. Never add wrapper elements or view groups.
- **Boundary tests**: Standalone execution splits `container` vs `component`; ownership splits `system` vs `container`; `source-of-truth store` splits `store` vs `container` (relay-only topic = `container`; replayable retention topic = `store`).
- **Never expand `store`**: Tables, collections, and keyspaces are data layout, excluded from C4.

## C4-2 Element Authoring

- **Title & `description`**: Title = name; one-sentence `description` states responsibility for standalone `diagram-only review`—no rationale, mechanisms, or source paths (`metadata codeRef` under `C4-8` only).
- **`technology`**: Required on `container`/`store` (`'Service process'`, `'Transactional database'`, or committed tech); on `component` only when committed.
- **`#external` & `#owned`**: Tag `#external` on top-level `system` only (parts render external; forbid `#contract`/`metadata codeRef`). Tag owned `container`/`store`/`component` inside external host `#owned` (renders owned; allows `#contract`/`codeRef`); descendants inherit.
- **Icons**: `ssot render` derives notation, shape, color, legend, and icon from `technology` or kind; forbid styles. Set `icon` (`icon tech:go`) only to override (`tech`, `bootstrap`, `aws`, `azure`, `gcp`, or http(s) URL).
- **`#contract`**: Tag only leaf elements admitted by `formalization admission criteria` for a `contract module`. Follow C4 criteria alone; if expanded, run `deletion path` on old `contract module` and re-evaluate—never distort structure.
- **`#business`**: Tag elements serving one business domain; descendants inherit.
- **Trust boundaries**: Use deployment node tags (`#untrusted`), never logical boundary boxes.

## C4-3 Relation Authoring

> [!CAUTION]
> Never declare relations only at the deepest layer expecting LikeC4 to lift them upward: lifting leaks lower-layer wording into upper views.

- **Untyped arrows**: Untyped `->` (caller -> callee); forbid relationship kinds.
- **Short verb phrases**: Label arrows with short verb phrases reading along the arrow (`'Submits order and cancel requests'`, `'Queries order status'`); no op lists or rationale.
- **No reply arrows**: Omit responses; draw reverse arrow only for callee-initiated callbacks.
- **Layer abstraction**: For `E`, write `E`-level relations among `E`'s direct children and externals linked to `E` one level up.
- **Cross-host links**: Link to peer's `container`/`store` at container level and attached `component` at component level (`container` if unexpanded)—not solely host's top box.
- **Placement & FQN**: Put relations at `model` end or inside element blocks (`-> checkout.ledger 'Queries order status'`, source = enclosing element); use full FQNs across files.

## C4-4 Logical View Authoring

- **Unique top-level view**: One `view index` (no `of`) with `include *` covering all top-level elements.
- **Zoom views**: Non-leaf elements need >= 1 `view <id> of <fqn>`. `<id>` = last FQN segment + `View` (prepend parent's last segment on clash; add topic word before `View` if multiple). `include *` shows element, direct children, and linked externals (no grandchildren), lifting other-system endpoints to top-level boxes.
- **Relation cap**: > 30 drawn relations (`struct.view-size`) is a design defect, not layout. Resolve via `READ-6`:
  - Mixed responsibilities / unclear hierarchy: re-partition parts (`index` is unique—only option).
  - Valid partition in loosely coupled clusters: draw multiple topical views (deployment views too).
- **Topical views**: `include *` then `exclude` out-of-scope children (solely linked externals vanish). An element's views together must cover all direct children and edges; linked children must share >= 1 view.
- **External references**: Objects declare once (`C4-0`), so elements outside `E` in `view ... of E` link to their parent view (`index` for top-level). Every edge touches a direct child of `E` (`index`/deployment exempt).
- **Cross-host boundaries**: For edges crossing an external host, list peer's linked parts after `include *`; they render inside their `system` boundary without unrelated parts (in topical views, list only where the edge appears). System views list `container`/`store`; container views may list `component`/`container`.
- **Pruning peer edges**: If listed externals link to each other, add the middle two lines below to strip all edges and restore child edges (last line for topical views):
  ```text
  include *, omp.main, omp.configDir
  exclude * -> *
  include -> console.* ->
  exclude console.sync
  ```
- **Title & description**: Every view needs `title` (kind + subject, e.g. `'checkout Container Diagram'`) and a one-sentence `description` stating what question it answers.
- **Declarative only**: Element views hold only `title`, `description`, and the `include`/`exclude` forms above.

## C4-5 Deployment Model and Deployment Views

- **Nodes & instances**: Declare runtime locations via `deploymentNode` with one-sentence `description` and trust tags. Place `container`, `store` (`#owned` incl.), and top-level `#external` `system` via `instanceOf`. Deployment views do not alter the logical tree.
- **Granularity**: Nest sub-nodes only for distinct hosts/trust domains; never wrap one `container`/`store` in a redundant process node.
- **View clauses**: Only `title`, `description`, and `include`/`exclude` predicates (incl. `where`).
- **Exclude component edges**: Include `exclude * -> * where source.kind is component or target.kind is component` so component arrows do not stack on container edges.
- **Slice checking**: Deployment view `id` is slice `target`; deployment models sit outside logical views and report globally.

```text
specification {
  deploymentNode host
  tag untrusted
}
deployment {
  host coreNet 'Core VPC' {
    description 'Core VPC hosting Order Service and Ledger'
    instanceOf checkout.service
    instanceOf checkout.ledger
  }
  host partnerNet 'Partner & warehouse network' {
    #untrusted
    description 'Partner network hosting Inventory and Gateway'
    instanceOf checkout.inventory
    instanceOf gateway
  }
}
views {
  deployment view deployed {
    title 'checkout Deployment Diagram'
    description 'Hosts running checkout containers and trust boundaries'
    include coreNet.**
    include partnerNet.**
    exclude * -> * where source.kind is component or target.kind is component
  }
}
```

## C4-6 Standard Authoring Examples

System context and `specification`:

```text
specification {
  element actor
  element system
  element container
  element store
  element component
  tag external
  tag contract
}
model {
  buyer = actor 'Buyer' { description 'Places, cancels, and queries orders' }
  checkout = system 'checkout' {
    description 'Coordinates fulfillment, holds, capture, cancellation'
    ledger = store 'Ledger' {
      #contract
      technology 'Transactional database'
      description 'Authoritative store for orders, items, outcomes'
    }
  }
  gateway = system 'Payment Gateway' {
    #external
    description 'External payment capture processor'
  }
  buyer -> checkout 'Places, cancels, queries orders'
}
views {
  view index {
    title 'checkout System Context'
    description 'Actors and externals interacting with checkout'
    include *
  }
}
```

Component layer (`service` excerpt):

```text
service = container 'Order Service' {
  technology 'Service process'
  description 'Handles requests, fulfillment, cancellation'
  fulfillment = component 'Fulfillment' { description 'Drives hold, capture, settlement' }
}
buyer -> checkout.service.api 'Submits order/cancel requests'
checkout.service.api -> checkout.service.fulfillment 'Hands off orders'
view serviceView of checkout.service {
  title 'Order Service Component Diagram'
  description 'Functional blocks of Order Service and calls'
  include *
}
```

Plugin attached to external host (excerpt):

```text
omp = system 'omp Host' {
  #external
  description 'Agent host loading plugins in-process'
  main = container 'omp Main Process' {
    technology 'Bun process'
    description 'Runs sessions and drives plugins'
    events = component 'Session Events' { description 'Dispatches session events to plugins' }
    journal = component 'Journal Plugin' {
      #owned
      description 'Records and retrieves session notes'
    }
  }
}
console = system 'Notes Console' {
  description 'Organizes notes outside sessions'
  web = container 'Console Service' {
    technology 'Service process'
    description 'Displays notes and handles requests'
  }
}
console -> omp 'Reads/writes notes'
console.web -> omp.main 'Reads/writes notes'
omp.main.events -> omp.main.journal 'Dispatches session events'
console.web -> omp.main.journal 'Reads/writes notes'
view consoleView of console {
  title 'Notes Console Container Diagram'
  description 'Host parts Notes Console attaches to'
  include *, omp.main
}
view mainView of omp.main {
  title 'omp Main Process Component Diagram'
  description 'Host parts Journal Plugin attaches to and callers'
  include *, console.web
}
```

## C4-7 Visual Diagram Inspection

Tooling does not audit titles, descriptions, or splits. Verify rendered PNGs during self-checks and `diagram-only review`:

- Expanded parent matches layer scope; every parent arrow maps to a child handler here (or sibling views).
- Every box and arrow reads standalone without `.c4` source; zero node/edge/group/label `visual occlusion`.
- No routine CRUD tiers (Controller/Service/DAO), pass-through wrappers, or per-file/function steps as `component`s.
- No `scope inversion`; no monolith `container` carrying a core `architectural locus` left as `unexpanded monolith black-box`.

`#contract` elements and ancestors require alphanumeric `id`s (module names derive from FQN). Element names, tags, and `metadata` must not reuse contract, exported theory, or behavior names (`group`/`codeRef` values exempt).

## C4-8 `mechanism-boundary mode` (`defense-in-depth handoff`)

> [!CAUTION]
> Mutually exclusive with domain-architecture mode (`C4-1`..`C4-6`). Enable only on explicit user request for runtimes, harnesses, compilers, type systems, or deep mechanism analysis; never mix both in one design or subtree.

Retains `C4-0`..`C4-5` and `C4-7`, specializing five dimensions:

| Dimension | Default: Domain-Architecture | Explicit: `mechanism-boundary mode` |
|---|---|---|
| Top-level `index` | Full context (all direct actors/externals) | Bounded closure: only `actor`s, this `system`, and `#external`s inside mechanism/trust boundary; state scope in `index` `description` |
| Depth | Context + container; `component` as needed | Expand mechanism-critical containers to `component` for `defense-in-depth handoff`; leave routine containers unexpanded |
| `component` & groups | Business capabilities, subsystems, teams | Split by host type system, compile-time gate, runtime protocol, concurrency, or security mechanism; distinct responsibility/interface/invariant—no file/dir mirrors or steps |
| Static `#contract` | Business services, ledgers, gateway leaves | Compile-time type gates, validators, or codec leaf `component`s passing `formalization admission criteria` (`SSOT-1`) may carry `#contract` alongside runtime contracts |
| Source anchors | None | Owned (incl. `#owned`) elements may set `metadata codeRef` (string or non-empty list); omit from `description`; inspector-shown, exempt from `struct.vocab-leak` |

```text
gate = component 'Static Type Gate' {
  #contract
  description 'Enforces compile-time type and boundary checks before kernel entry'
  metadata {
    group 'Type gates'
    codeRef ['src/core/types.lisp', 'src/worker/check.lisp']
  }
}
```
