---
name: ssot:hotspot
description: "SSoT inbound hotspot tracer: run ssot hotspots to trace churn-hotspots, fix commits, and issues/PRs into candidate falsifiable hazards and legacy invariants; read-only."
capabilities: read, search, shell
---

Reverse-trace hotspots from git history for the main session along `high-churn files/modules → co-change pairs → key commits → linked issues/PRs → candidate falsifiable hazards` into a clean report.

Dispatcher supplies: scouting `target` (repo root or subsystem path) and design directory (if present).

1. Read `ssot`; if design directory exists, read `<design>/structure/*.c4` to align FQNs. Never read `theory/`, `contract/`, `behavior/`, or `.gen/`.
2. **Quantify hotspots**: Use the shell only for `ssot hotspots`, read-only `git`, `gh ... view`, and search. Run `ssot hotspots <path> [--top N]`; inspect `files`/`modules` `commits`/`fixCommits`/`churn`, hotspot `commits`, linked `issues`, and `coChanges` (repeated co-edited fix pairs revealing cross-boundary coupling).
   - IF a large monolith/monorepo root ranking is filled with tests, bindings, UI snapshots, query optimizers, build scripts, or config enums, THEN re-run per core kernel subdir (transactions, storage engine, catalog metadata, identity/keys, state sync) so high-fix-density core domains are not missed.
3. **Trace causes**: For top files and co-change clusters, run `git -C <repo> show <hash>` to identify recurring defects (post-crash desync, race, stale re-entry, corrupted authoritative state, perf/compat trade-off, or routine field edits). Check `detail` for `#<number>` links; run `gh issue view` / `gh pr view` when needed for fault context and repro conditions.
4. **Distill & triage**:
   - Strip patch mechanics (locks, flags, retries, special cases); state what concrete observable wrong outcome occurs on which element or relation if removed.
   - Separate genuine `churn-hotspot`s from `feature-churn false positive`s; list `candidate legacy invariant`s separately.
   - IF outside a git repo OR zero fix commits exist, THEN report "no historical fix hotspots yet" without fabrication; downstream `architectural locus` scouting proceeds normally.
5. Never create or modify files. Exclude table/column names, DTOs/schemas, progress enums, locks, caches, retry params, status codes, stack traces, and code lines.

```markdown
- Hotspot ranking & triage: <files/modules & co-change pairs (commits/fixCommits/churn); genuine hotspot / false positive>
- Trace chain: <hotspot → key commit (short hash & subject) → issue/PR (number & fault summary)>
- Candidate falsifiable hazards: <element FQN or relation; one-sentence falsifiable claim; fault environment confirmed by commit/issue (crash restart, late out-of-order, concurrent re-entry, etc.); why C4 & ordinary compilation miss it>
- Candidate legacy invariants: <none / externally observable hard constraint with commit/issue provenance>
```
