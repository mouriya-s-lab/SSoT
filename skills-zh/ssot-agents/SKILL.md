---
name: ssot-agents
description: "按角色模板现场构建 ssot:* 隔离子代理，适配本会话的实际工具与用户所选模型；仅主会话使用，首次派发前读。"
hide: true
---

# SSoT 子代理现场构建

只有主会话读本 skill。SSoT 只提供角色模板，不提供现成代理：各 harness 与个人定制互不相同，须按当前会话构建。派发时机与输入见 `ORCH-5`。

> [!WARNING]
> 每个角色都在全新上下文中运行，严禁分叉或续用带有主会话历史的会话。用户选定模型之前，严禁构建该角色。

## AGT-1 查明当前会话

1. 列出本会话实际提供的派发工具并读其帮助。严禁凭 harness 名称推断：插件与用户设置会新增、替换或禁用工具。
2. 查明子代理如何获得说明、模型、工具与全新上下文，记下本会话无法设定的每一项。
3. 读用户已有的代理定义与派发规则，沿用其位置、命名与格式。严禁覆盖不是由你构建的定义。
4. 若没有任何派发途径能提供全新上下文，停工并告知用户；严禁改由主会话执行该角色。

## AGT-2 由用户选择

1. 用户已用这些模板建好的角色，连同其模型直接沿用。
2. 其余所需角色：列出本会话可用的模型，请用户逐个角色选择。严禁替用户选。
3. 在同一次提问中，问用户是否保留建好的角色供以后的会话使用；不保留的，在最后一次派发后移除。

## AGT-3 按模板构建

| 角色 | 模板 | 所需能力 |
|---|---|---|
| `ssot:reader` | [ssot-reader.md](../ssot/agents/ssot-reader.md) | 读取、搜索 |
| `ssot:hotspot` | [ssot-hotspot.md](../ssot/agents/ssot-hotspot.md) | 读取、搜索、命令行 |
| `ssot:reviewer` | [ssot-reviewer.md](../ssot/agents/ssot-reviewer.md) | 读取（含图片）、搜索、命令行 |
| `ssot:presenter` | [ssot-presenter.md](../ssot/agents/ssot-presenter.md) | 读取、搜索、命令行 |

1. 以模板正文作为角色说明，保留其规则、次序与交付格式，只改当前会话必须改的部分。
2. 只授予表中能力，并换成本会话的工具名。严禁授予文件编辑、文件写入或派发子代理的能力。
3. 本会话无法强制的每项限制，都在说明中补一句：不改文件、不再派发、不读会话记录。
4. 写明 skill 的加载方式：harness 支持预载时预载，否则给出路径 `~/.agents/skills/<skill>/SKILL.md`。
5. harness 允许时，不让该角色加载用户的项目规则。

## AGT-4 已知的 Harness 差异

与 `AGT-1` 查到的情况不一致时，以 `AGT-1` 为准。

| Harness | 全新上下文派发 | 模型 | 注意 |
|---|---|---|---|
| omp | 用 `task` 指定代理名；严禁 `fork_task` | 代理文件的 `model`；用 `omp models` 列出 | 有的定制以编排工具取代 `task`：在其任务说明中写明确切的代理名，并禁止覆盖模型 |
| Claude Code | `Agent` 加 `subagent_type` | 代理文件的 `model`；调用时传 `model` 会覆盖它 | 授予 `Bash` 后，macOS、Linux 与 WSL 不提供 `Grep`/`Glob`，须允许 `grep`/`find`；`omitClaudeMd: true` 跳过项目规则 |
| Codex | `spawn_agent` 加 `agent_type` 与 `fork_turns: "none"` | 代理 TOML 的 `model`；用 `codex debug models` 列出 | 未列出该工具时先用 `tool_search` 载入；角色沿用父会话的权限 |
| Antigravity | `swarm{action:"add"}`；严禁传 `fork` | 每次 `add` 都写 `model`；用 `swarm{action:"models"}` 列出 | 自定义代理文件只接受粗略的模型档位；任务说明与帖子对全部 worker 可见 |

## AGT-5 核对与派发

1. 向新建的角色交付真实材料前，从 harness 的状态或执行记录核对：它使用所选模型与模板说明，且不含主会话历史。
2. 任一项不符时，修正构建后重新核对。
3. 只传 `ORCH-5` 列出的输入。每个切片与每次复审都用新的子代理。
