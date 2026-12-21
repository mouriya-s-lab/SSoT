# SSoT Harness 与隔离子代理配置

本文档说明 `skills/ssot/agents/` 下四个隔离子代理（入站 `ssot:reader`、`ssot:hotspot`，评审 `ssot:reviewer`，出站 `ssot:presenter`）在 omp 与其他 harness 中的部署、模型回退与最小工具权限。派发时机与材料清单见 SSOT-7。

## HARN-1 omp 代理拷贝与派发

> [!WARNING]
> 派发隔离子代理必须使用 `task`，**严禁使用 `fork_task`**。`fork_task` 会携带主会话上下文，破坏入站勘探、`context-isolated review` 与出站人类呈现隔离。

1. 将 `skills/ssot/agents/` 下所需的预置定义文件（`ssot-reader.md`、`ssot-hotspot.md`、`ssot-reviewer.md`、`ssot-presenter.md`）原样拷贝到当前会话所在项目向上最近查找目录的 `.omp/agents/` 中。
2. 通过 `task` 派发对应代理，在任务说明中传入 SSOT-7 要求的全部上下文与材料路径。
3. 代理返回结果后，立即删除拷入 `.omp/agents/` 的临时文件，不在工作区残留代理副本。

## HARN-2 模型候选列表与工具权限

- **模型有序回退**：代理定义中的 `model` 字段是 omp 有序候选列表（格式 `provider/模型:思考档`），运行时选用第一个本机可用的模型。
- **缺省回退与覆盖**：若列表中模型均不可用，不报错，自动改用主会话模型；可通过 omp 的 `task.agentModelOverrides` 为单个代理指定本机模型。
- **工具权限与派生限制**：四个代理均固定设 `spawns: false`（禁止自行再派发子代理），工具权限按职责最小化授予，且全部不授予直接文件编辑/写入工具：

| 代理名称 | 定义文件与工卡 | 职责 | 授予工具（omp） | `spawns` |
|---|---|---|---|---|
| `ssot:reader` | `ssot-reader.md`（`ssot-iterate` / `ssot-migrate`） | 入站勘探代码、配置、旧文档与结构材料（只读） | `read`、`grep`、`glob`、`find` | `false` |
| `ssot:hotspot` | `ssot-hotspot.md`（配合 `ssot-judge`） | 入站运行 `ssot hotspots`、`git` 与 `gh` 溯源改动热点与历史折衷 | `read`、`grep`、`glob`、`find`、`bash` | `false` |
| `ssot:reviewer` | `ssot-reviewer.md`（4 张 `ssot-verify-*`） | 执行 `context-isolated review`（结构仅做 `diagram-only review`） | `read`、`grep`、`glob`、`find`、`bash` | `false` |
| `ssot:presenter` | `ssot-presenter.md`（`ssot-present`） | 出站人类呈现制作：仅经 `ssot explain`/`ssot diff`/`ssot gherkin` 写 `explain/` 与 `diff/`，严禁改形式载体或启 `ssot serve` | `read`、`grep`、`glob`、`find`、`bash` | `false` |

## HARN-3 其他 Harness 等效配置

非 omp 的 harness 不读取 `.omp/agents/` 目录，按以下规则做等效隔离承载：

1. 使用该 harness 提供的**独立上下文子代理**（不继承主会话历史）。
2. 将对应 `skills/ssot/agents/*.md` 的定义正文作为子代理的系统说明或任务说明。
3. 仅授予与 HARN-2 等效的最小工具集合，绝不授予原始文件写入或编辑工具（物理杜绝 `ssot:presenter` 误改形式载体）：
   - **Claude Code 等效映射**：`ssot:reader` 仅授 `Read`、`Grep`、`Glob`；`ssot:hotspot`、`ssot:reviewer` 与 `ssot:presenter` 仅授 `Read`、`Grep`、`Glob`、`Bash`。
4. 子代理完成任务后按对应勘探、评审或 `ssot-present` 工卡的交付格式返回结果，由主会话统一编排与维护常驻 `ssot serve`。
