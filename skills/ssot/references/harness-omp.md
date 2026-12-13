# SSoT Harness 与隔离子代理配置

本文档说明 `skills/ssot/agents/` 下三个隔离子代理（`ssot:reviewer`、`ssot:reader`、`ssot:hotspot`）在 omp 与其他 harness 中的部署、模型回退与工具权限。派发时机与评审材料清单见 SSOT-7。

## HARN-1 omp 代理拷贝与派发

> [!WARNING]
> 派发隔离子代理必须使用 `task`，**严禁使用 `fork_task`**。`fork_task` 会携带主会话上下文，破坏评审与勘探的上下文隔离。

1. 将 `skills/ssot/agents/` 下所需的预置定义文件原样拷贝到当前会话所在项目向上最近查找目录的 `.omp/agents/` 中。
2. 通过 `task` 派发对应代理，在任务说明中传入 SSOT-7 要求的全部上下文与材料路径。
3. 代理返回结果后，立即删除拷入 `.omp/agents/` 的临时文件，不在工作区残留代理副本。

## HARN-2 模型候选列表与工具权限

- **模型有序回退**：代理定义中的 `model` 字段是 omp 有序候选列表（格式 `provider/模型:思考档`），运行时选用第一个本机可用的模型。
- **缺省回退与覆盖**：若列表中模型均不可用，不报错，自动改用主会话模型；可通过 omp 的 `task.agentModelOverrides` 为单个代理指定本机模型。
- **工具权限与派生限制**：三个代理均固定设 `spawns: false`（禁止自行再派发子代理），工具权限严格按职责最小化授予：

| 代理名称 | 职责 | 授予工具（omp） | `spawns` |
|---|---|---|---|
| `ssot:reader` | 勘探代码、配置、旧文档与结构材料（只读） | `read`、`grep`、`glob`、`find` | `false` |
| `ssot:hotspot` | 运行 `ssot hotspots`、`git` 与 `gh` 溯源改动热点 | `read`、`grep`、`glob`、`find`、`bash` | `false` |
| `ssot:reviewer` | 盲审结构、理论、契约或行为切片，运行 verify skill 允许的 `ssot` 命令 | `read`、`grep`、`glob`、`find`、`bash` | `false` |

## HARN-3 其他 Harness 等效配置

非 omp 的 harness 不读取 `.omp/agents/` 目录，按以下规则做等效隔离承载：

1. 使用该 harness 提供的**独立上下文子代理**（不继承主会话历史）。
2. 将对应 `skills/ssot/agents/*.md` 的定义正文作为子代理的系统说明或任务说明。
3. 仅授予与 HARN-2 等效的最小工具集合，不授予文件写入或编辑工具：
   - **Claude Code 等效映射**：`ssot:reader` 仅授 `Read`、`Grep`、`Glob`；`ssot:hotspot` 与 `ssot:reviewer` 仅授 `Read`、`Grep`、`Glob`、`Bash`。
4. 子代理完成任务后按对应 verify 或勘探 skill 的交付格式返回结果，由主会话统一编排。
