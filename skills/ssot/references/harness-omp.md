# SSoT Harness and Isolated Subagent Configuration

This reference specifies deployment, model fallback, and least-privilege tool permissions for the four isolated subagents under `skills/ssot/agents/` (inbound `ssot:reader` and `ssot:hotspot`, verification `ssot:reviewer`, outbound `ssot:presenter`) in omp and other harnesses. See `ORCH-5` for dispatch timing and input packages.

## HARN-1 Copying and Dispatching Agents in omp

> [!WARNING]
> Always dispatch isolated subagents with `task`—**never use `fork_task`**. `fork_task` inherits main-session history and breaks inbound scouting, `context-isolated review`, and outbound presentation isolation.

1. Copy the required preset definition files from `skills/ssot/agents/` (`ssot-reader.md`, `ssot-hotspot.md`, `ssot-reviewer.md`, `ssot-presenter.md`) verbatim into `.omp/agents/` at the nearest enclosing project lookup directory of the current session.
2. Dispatch the agent via `task`, passing all required context and input paths listed in `ORCH-5`.
3. Immediately delete the temporary copies from `.omp/agents/` once the agent returns; leave no residual agent files in the workspace.

## HARN-2 Model Fallback Lists and Tool Permissions

- **Ordered model fallback**: The `model` field in each agent definition is an ordered omp candidate list (`provider/model:thinking-tier`); at runtime omp selects the first locally available model.
- **Default fallback and overrides**: IF none of the listed models are available, THEN omp falls back silently to the main session's model; override per agent locally via omp's `task.agentModelOverrides`.
- **Tool permissions and spawn lock**: All four agents set `spawns: false` (no recursive subagent spawning), receive minimal role-scoped tools, and never receive raw file edit or write tools:

| Agent name | Definition file and card | Role | Granted tools (omp) | `spawns` |
|---|---|---|---|---|
| `ssot:reader` | `ssot-reader.md` (`ssot-iterate` / `ssot-migrate`) | Inbound scouting of code, configs, legacy docs, and structure material (read-only) | `read`, `grep`, `glob`, `find` | `false` |
| `ssot:hotspot` | `ssot-hotspot.md` | Inbound tracing of churn hotspots and historical trade-offs via `ssot hotspots`, `git`, and `gh` | `read`, `grep`, `glob`, `find`, `bash` | `false` |
| `ssot:reviewer` | `ssot-reviewer.md` (4 `ssot-verify-*` cards) | Executes `context-isolated review` (`diagram-only review` for structure) | `read`, `grep`, `glob`, `find`, `bash` | `false` |
| `ssot:presenter` | `ssot-presenter.md` (`ssot-present`) | Outbound authoring of the human presentation layer | `read`, `grep`, `find`, `bash` | `false` |

## HARN-3 Equivalent Setup in Other Harnesses

Harnesses other than omp do not load `.omp/agents/`; configure equivalent isolation as follows:

1. Launch a **fresh-context subagent** supported by the harness (never inheriting main-session history).
2. Pass the body of the corresponding `skills/ssot/agents/*.md` file as the subagent's system or task instructions.
3. Grant only the least-privilege tool set equivalent to `HARN-2` and never grant raw file write or edit tools (physically preventing `ssot:presenter` from editing formal carriers):
   - **Claude Code mapping**: grant `Read`, `Grep`, `Glob` to `ssot:reader`; `Read`, `Grep`, `Glob`, `Bash` to `ssot:hotspot` and `ssot:reviewer`; `Read`, `Grep`, `Bash` to `ssot:presenter`.
4. Have the subagent return the exact delivery format of its scouting, review, or `ssot-present` card; the main session retains all orchestration and persistent `ssot serve` ownership.
