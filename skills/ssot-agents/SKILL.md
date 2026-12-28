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

1. List the delegation tools this session actually offers and read their help. Never infer them from the harness name: plugins and user settings add, replace, or disable tools.
2. Find out how a subagent receives its instructions, model, tools, and fresh context. Note every item the session cannot set.
3. Read the user's existing agent definitions and delegation rules, then follow their location, naming, and format. Never overwrite a definition you did not build.
4. IF no delegation path gives a fresh context, THEN stop and tell the user; never run the role in the main session instead.

## AGT-2 Let the User Choose

1. Reuse a role the user already built from these templates, together with its model.
2. For every other role you need, list the models this session accepts and ask the user for one per role. Never choose for the user.
3. In the same question, ask whether to keep the built roles for later sessions. IF not, THEN remove them after the last dispatch.

## AGT-3 Build from the Template

| Role | Template | Capabilities |
|---|---|---|
| `ssot:reader` | [ssot-reader.md](../ssot/agents/ssot-reader.md) | Read, search |
| `ssot:hotspot` | [ssot-hotspot.md](../ssot/agents/ssot-hotspot.md) | Read, search, shell |
| `ssot:reviewer` | [ssot-reviewer.md](../ssot/agents/ssot-reviewer.md) | Read (including images), search, shell |
| `ssot:presenter` | [ssot-presenter.md](../ssot/agents/ssot-presenter.md) | Read, search, shell |

1. Take the template body as the role's instructions. Keep its rules, order, and delivery format; change only what this session requires.
2. Grant only the listed capabilities, mapped to this session's tool names. Never grant file editing, file writing, or delegation.
3. For every limit the session cannot enforce, add one sentence to the instructions: no file changes, no further delegation, no reading of session transcripts.
4. State how to load skills: preload them where the harness supports it, otherwise give the path `~/.agents/skills/<skill>/SKILL.md`.
5. Leave the user's project rules out of the role where the harness allows it.

## AGT-4 Known Harness Differences

What `AGT-1` shows takes precedence over this table.

| Harness | Fresh-context dispatch | Model | Watch for |
|---|---|---|---|
| omp | `task` with the agent name; never `fork_task` | `model` in the agent file; list with `omp models` | Some setups replace `task` with an orchestrator tool: name the exact agent in its brief and forbid a model override |
| Claude Code | `Agent` with `subagent_type` | `model` in the agent file; a `model` argument overrides it | With `Bash` granted, macOS, Linux, and WSL withhold `Grep`/`Glob`: allow `grep`/`find`. `omitClaudeMd: true` skips project rules |
| Codex | `spawn_agent` with `agent_type` and `fork_turns: "none"` | `model` in the agent TOML; list with `codex debug models` | Load the tool with `tool_search` when it is not listed. Roles inherit the parent's permissions |
| Antigravity | `swarm{action:"add"}`; never pass `fork` | `model` on every `add`; list with `swarm{action:"models"}` | Custom agent files accept only coarse model tiers. Briefs and posts are visible to all workers |

## AGT-5 Confirm and Dispatch

1. Before passing real material to a newly built role, confirm from the harness's status or transcript that it runs on the chosen model, with the template's instructions and without main-session history.
2. IF any of these fails, THEN fix the build and confirm again.
3. Pass only the `ORCH-5` input. Use a new subagent for every slice and every re-review.
