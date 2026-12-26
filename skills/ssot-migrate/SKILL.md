---
name: ssot-migrate
description: "Onboard a legacy repo, old design docs, or unmodeled subsystem: dispatch ssot:hotspot and ssot:reader via dual-signal triage for C4 baseline, global requirements, and area queue; read-only. Read ssot and ssot-c4 first."
hide: true
---

# ssot-migrate: Global Admission Triage for Legacy Systems

For legacy projects without a C4 baseline, batches of old design docs, or large unmodeled subsystems: build a global C4 baseline, stop peripherals at C4, and rank the `ssot-iterate` queue via `dual-signal triage`.

| Field | Value |
|---|---|
| Input | `target` (repo root, legacy doc dir, or large subsystem); material path; design dir (if any); repo-wide hotspot report |
| Read | Top-level dirs, manifests, build/orchestration configs, process entrypoints, storage/channel configs, overview docs; existing `structure/*.c4`, `requirements.md`. Never read local business code, detailed chapters, `theory/`, `contract/`, `behavior/`, `.gen/` |
| Write | None |
| Run | Main session: `git rev-parse HEAD`, `ssot check --view index --guard-base`; `ssot:hotspot`: `ssot hotspots` |
| Output | See `MIG-4` |
| Escalate | Top-level partition diverges from runtime boundaries: `ssot-write-level` (`target: index`) |

## MIG-1 Main Session Procedure

1. Record start commit via `git rev-parse HEAD`. Dispatch `ssot:hotspot` (whole repo), then `ssot:reader` with report (even with zero hotspots).
2. Hand off to `ssot-write-level`/`ssot-write-deploy` (land & pass review on `index`, container, and deployment views) and `ssot-requirement`.
3. Run `ssot check <design> --view index --guard-base <start-rev>` to check scope (`ssot changes` skips LikeC4).
4. After baseline review passes, dispatch `ssot-iterate` in triage-queue priority order.

## MIG-2 Scouting Rules (`ssot:reader`)

- **Stop at container level**: Group by independent runtime units, persistent sources of truth, external dependencies, and trust domains—not 1:1 directory trees; never split `component`s or add `#contract`. Fold tables into owning `store` and libraries into owning `container`.
- **`mechanism-boundary mode`** (only when user selects `C4-8`): Define a bounded `index` along mechanism/trust boundaries with key source-path mappings.
- **Subject-first**: Fold plugins into pluggable host sub-blocks with optional `store`s. IF core logic sits in a monolithic main `container`, stay at container level and rank it first in the triage queue.
- **Prune peripherals**: Stop execution/perf machinery (planners, operators, index/cache eviction), codecs, multi-platform UI, standard CRUD/patterns, admin UIs, single-hop forwarders, and DTO/utility libraries at C4 or code.
- **Shared `value algebra`**: Never draw a C4 element; IF shared decision kernel or hotspot, flag as a theory lead for `ssot-judge`.

## MIG-3 `3-way triage`

1. **Global C4 baseline facts**:
   - System context: `actor`s, subject `system`, direct `#external` systems, call directions.
   - Container level: all `container`s & `store`s with `technology`, 1-sentence role, `metadata group`, `#business`, calls.
   - Deployment: host/trust-domain nodes, hosted instances, trust-boundary tags.
2. **Global requirements & `domain assumption`s**: System-wide observable requirements and companion `domain assumption`s stated in overview docs only; verbatim excerpt + citation per item, eliding columns/formats/mechanisms with `...`. Defer local requirements to `ssot-iterate`.
3. **Area triage table**: 1-sentence role & rationale for C4/code areas; ranked list (name, local path, signal, invariant leads) for `ssot-iterate` areas.

IF one boundary has undecided partitions, list candidates & differences for user choice, or hand off to `ssot-write-level` for `@<precisification>.c4`.

## MIG-4 Delivery Template

Omit tables, columns, DTOs/schemas, progress enums, locks, caches, retry params, status codes, stack traces.

```markdown
### 1. Scope & Open Questions
- Dirs, configs, docs inspected: <...>
- Architectural loci & hotspot summary: <...>
- User decisions (boundaries & undecided partitions): <none / candidates & differences>

### 2. Global C4 Baseline Facts
- `index` (`ssot-write-level`, `target: index`): <...>
- Container view (`ssot-write-level`, `target: <system FQN or view ID>`): <...>
- Deployment view (`ssot-write-deploy`, `target: <deployment view ID>`): <none / ...>

### 3. Global Requirements & Domain Assumptions
- <none / verbatim excerpt + citation -> ssot-requirement>

### 4. Area Triage Table
- Stop at C4 / code: <area + role + rationale>
- Queued for `ssot-iterate` (priority order):
  1. <area> | `target`: `<path>` | Signal: <locus / file -> commit -> issue> | Leads: <...>
```
