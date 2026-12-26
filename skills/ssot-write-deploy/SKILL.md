---
name: ssot-write-deploy
description: "Author LikeC4 deployment nodes, instances, trust boundaries, and deployment view, check via --view index, and deliver rendered diagrams for diagram-only review; target is deployment view ID. Read ssot and ssot-c4 first."
hide: true
---

# ssot-write-deploy: Author a Deployment View

`target` is deployment view `D`'s ID (created if absent). This slice owns deployment nodes in `D`'s `include` and all nested contents, denoted `N`. Deployment specifies container placement and trust boundaries without altering logical nesting or relations.

| Field | Value |
|---|---|
| Input | ID of `D`; `reason` (review findings or new deployment topology) |
| Read | `structure/*.c4`; `ssot check`/`render` output. **Never read** `theory/`, `contract/`, `behavior/`, `.gen/contract*.qnt` |
| Write | Definitions of `N`, view `D`, required `deploymentNode` kinds/tags in `structure/*.c4` & `@<precisification>.c4` |
| Run | `ssot gen`; `ssot check --view index`; `ssot render <design>` |
| Output | `SSOT-4` template; state review `target` as `D`'s ID |
| Escalate | See `WDPL-2` |

## WDPL-1 Author Nodes, Instances & View

Author per `C4-5` and enforce:

1. **Instances**: Write one `instanceOf` per `container` and `store` running in `N` (existing logical elements only); external systems may occupy host nodes. In `D`, write `include <node>.**` per node in `N` to show all nested contents.
2. **Trust boundaries**: Draw on real trust splits (reachability, held credentials), tag nodes, and explain each boundary in node `description`.
3. **Diagnostic ownership**: IF `D` hits `struct.view-size`, halt and return to main session (`READ-6`); fix `N`/`D` `compile.c4` and other `struct.*` here and hand off the rest. In `--guard-base`, keep only deployment edits owned by `ssot-write-deploy` for `D`.
4. **Diagram self-check**: Confirm from `D`'s diagram alone that every node's host location, instances, and trust boundaries are clear.

## WDPL-2 `Escalation` Stop Conditions

- Logical element missing, or one container mixes two separately hosted responsibilities: `ssot-write-level` with parent view ID.
- A node in `N` belongs inside deployment node `Q` outside `D`: `ssot-write-deploy` with view ID showing `Q`.
