---
name: ssot-agents
description: "Build the isolated ssot:* subagents on the spot from role templates, fitted to this session's real tools and user-chosen models; main session, before first dispatch."
hide: true
---

# SSoT Subagent Construction

Main session only. SSoT ships role templates, not ready-made agents: harnesses and personal setups differ, so build each subagent for the session you are in. `ORCH-5` defines when to dispatch and what each role receives.

> [!WARNING]
> Every role runs in a fresh context: never fork or resume a session that holds main-session history. Never build a role before the user has chosen its model.

## AGT-1 Inspect the Session

1. List the delegation tools this session actually offers and read their help. Never infer them from the harness name: plugins and user settings add, replace, or disable tools. A tool whose call is refused is not available.
2. Find out how a subagent receives its instructions, model, and fresh context.
3. Read the user's existing agent definitions and delegation rules, then follow their location, naming, and format. Never overwrite a definition you did not build.
4. IF no delegation path gives a fresh context, THEN stop and tell the user; never run the role in the main session instead.

## AGT-2 Let the User Choose

1. Reuse a role the user already built from these templates, together with its model.
2. For every other role you need, list the models this session accepts, then ask the user two things together: which model each role uses, and whether to keep the built roles for later sessions. Never choose for the user.
3. IF the user does not keep them, THEN remove the definitions after the last dispatch.

## AGT-3 Build from the Template

| Role | Template |
|---|---|
| `ssot:reader` | [ssot-reader.md](../ssot/agents/ssot-reader.md) |
| `ssot:hotspot` | [ssot-hotspot.md](../ssot/agents/ssot-hotspot.md) |
| `ssot:reviewer` | [ssot-reviewer.md](../ssot/agents/ssot-reviewer.md) |
| `ssot:presenter` | [ssot-presenter.md](../ssot/agents/ssot-presenter.md) |

1. Take the template body as the role's instructions. Keep its rules, order, and delivery format; change only what this session requires.
2. Write the definition in the harness's own format, in a directory it loads agents from (`AGT-4`): it loads no definition stored elsewhere.
3. Never restrict the role's tools.
4. State how to load skills: preload them where the harness supports it, otherwise give the path `~/.agents/skills/<skill>/SKILL.md`.
5. Leave the user's project rules out of the role where the harness allows it.

## AGT-4 Known Harness Differences

What `AGT-1` shows takes precedence over this table.

| Harness | Definition | Fresh-context dispatch | Watch for |
|---|---|---|---|
| omp | `.omp/agents/*.md` (project) or `~/.omp/agent/agents/*.md` (user): `name`, `description`, `model`; list models with `omp models` | `task` with the agent name; never `fork_task`. IF only `subagent_swarm` is offered, THEN brief its orchestrator to dispatch that agent name with `task`, pass no model, and not answer itself | `agent://<id>` holds only the output. Read `session_init` in the `.jsonl` beside its resolved path: `agent` is the agent name, `resolvedModel` the model |
| Claude Code | `.claude/agents/*.md` or `~/.claude/agents/*.md`: `name` without `:`, `description`, `model` | `Agent` with `subagent_type`; never pass `model`, which overrides the file | `omitClaudeMd: true` skips project rules |
| Codex | `.codex/agents/*.toml` or `~/.codex/agents/*.toml`: `name`, `description`, `developer_instructions`, `model`; list models with `codex debug models` | `spawn_agent` with `agent_type` and `fork_turns: "none"` | Load the tool with `tool_search` when it is not listed |
| Antigravity | No file: custom agent files accept only coarse model tiers. Put the instructions in the worker's brief | `swarm{action:"add"}` with an explicit `model`; never pass `fork`; list models with `swarm{action:"models"}` | Briefs and posts are visible to all workers |

## AGT-5 Confirm and Dispatch

1. Dispatch every newly built role once without real material: have it return the first sentence of its instructions and any main-session content it can see.
2. Read the harness's status or transcript for the agent name and model that actually ran. A definition file or the role's own statement does not prove its model.
3. Check four things: the agent name and the model match the choice, the first sentence matches the template body, and no main-session content is visible. IF any fails, THEN fix the build and repeat step 1. Never pass real material before all four pass.
4. Pass only the `ORCH-5` input. Use a new subagent for every slice and every re-review.
