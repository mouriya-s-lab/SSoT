# SSoT Benchmark 操作与扩展指南

[English](README.md) · **简体中文**

`benchmark/ai/` 是用于评估不同大模型与 CLI Harness 在真实复杂代码库上执行 SSoT（Single Source of Truth）逆向形式化建模、独立切片评审与入站热点勘探能力的自动化基准套件。完整的用户视角评分标准、档位锚点与偏差审计口径见 [RUBRIC.zh-CN.md](./RUBRIC.zh-CN.md)。

> **双语 Skill 树说明：** SSoT 现维护两套结构一致的一等 Skill 树——英文版 [`skills/`](../../skills/) 与中文版 [`skills-zh/`](../../skills-zh/)。**英语版 skill（`skills/`）生成英语设计产物更好，中文版 skill（`skills-zh/`）生成中文设计产物也同样更好。** 运行基准时请保持所装 skill 树语言与评测提示词及目标产物语言一致。

---

## 1. 基准架构

### 1.1 三条评测赛道

| 赛道 | 对应命令 | 输入基线 | 评分与产物 |
|---|---|---|---|
| **主基准（Main End-to-End Reverse-Build）** | `run-main` → `cross-eval` | 冻结的真实代码库快照（`duckdb`、`element-im`） | 先运行确定性 `ssot` 工具链门禁（D1，25 分），再由全矩阵候选以只读匿名模式完成 N × N 盲评交叉打分（D2–D6，75 分） |
| **独立评审基准（Standalone `ssot:reviewer`）** | `run-reviewer` | 冻结的 SSoT 评审夹具（含结构 `diagram-only` 与形式切片） | 在严格只读隔离下评定缺陷召回、误报克制、判级归属与隔离合规（100 分） |
| **独立勘探基准（Standalone `ssot:reader` + `ssot:hotspot`）** | `run-reader` | 冻结的真实代码库快照（`duckdb`、`element-im`） | 在严格只读隔离下评定核心支点召回、噪声过滤、入站防火墙纯度与存量遗留约束发现（100 分） |

### 1.2 可插拔 Harness 适配层与矩阵配置

所有赛道均通过统一的 Harness 适配层调度待测代理，隔离不同 CLI 的启动方式、权限边界、超时控制与遥测采集逻辑，既支持跨模型对比，也支持固定模型与推理档位下的跨 Harness 对比。已内置五种 Harness 适配器，配套两份标准矩阵配置（[config/matrix.phase1.json](./config/matrix.phase1.json) 与 [config/matrix.harness-sonnet56.json](./config/matrix.harness-sonnet56.json)）：

| Harness | 鉴权与路由方式 | 关键运行约束 |
|---|---|---|
| `dim` | 经本地透明计量代理对接 `omp auth-gateway` | 隔离配置主目录，仅暴露单一目标模型并开启自适应思考，关闭标题生成等辅助调用；本地代理记录模型、推理档位、TTFT、令牌与费用 |
| `agy` | 本机已登录 `agy` 账号（全默认 CLI） | 保持默认 CLI 行为（不覆盖设置或系统提示词），直接流式采集会话遥测 |
| `claude-code` | 本机已登录的 Claude Code 账号，直连官方（全默认 CLI） | 直接调用原生 Claude Code CLI，不覆盖默认用户配置目录，将子代理锁定至同一目标模型；令牌与费用取自 CLI 自己的结果事件 |
| `omp` | 经本地透明计量代理对接 `omp auth-gateway` | 隔离配置目录并加载 SSoT skills，将主会话与全部角色/子代理统一锁定在同一目标模型与推理档位 |
| `autolith` | 经本地透明计量代理对接 `omp auth-gateway` | 保持全部默认工具与 SSoT skills，自动隔离运行状态并经计量代理确保自适应思考与目标推理档位在线路生效 |

---

## 2. 同模型锁定不变式（Same-Model Pinning Invariant）

主基准与独立角色基准在模型绑定策略上有明确分工，操作或扩展矩阵时必须严格区分：

- **主基准（Main Benchmark）——强制全程同模型锁定**：
  - 主会话以及本次运行中派发的全部 SSoT 子代理（`ssot:hotspot`、`ssot:reader`、`ssot:reviewer`、`ssot:presenter`）必须全部锁定在同一个待测模型与推理档位上。
  - 严禁沿用 `skills/ssot/agents/*.md`（或 `skills-zh/ssot/agents/*.md`）中面向生产环境预设的异构模型名，也不得在运行中静默降级或跨模型兜底。
  - 遥测系统会记录整次运行中实际观测到的模型列表（`observedModels`）与推理档位（`observedEfforts`），供 D6 维度与报告复核。
- **独立角色基准（Standalone `ssot:reviewer` / `ssot:reader`）——单角色隔离评测**：
  - 将待测模型直接固定为单一孤立角色执行，不启动主会话编排，也不触发其他下游子代理。
  - 用于横向拆解不同模型在「入站勘探」与「独立盲审」单点能力上的长短板，为生产环境下的多角色模型配比提供实证数据。

---

## 3. 冻结目标快照与可复现锁定

目标仓库清单维护在 [config/targets.json](./config/targets.json)，覆盖两种典型高复杂度架构原型：

| 目标 ID | 架构原型 | 包含仓库 | 重点考察方向 |
|---|---|---|---|
| `duckdb` | 单体分析型数据库 + 可选湖仓扩展 | `duckdb/duckdb`（主仓，`primary`）+ `duckdb/ducklake`（扩展，`extension`） | 防止 `scope inversion` 与 `unexpanded monolith black-box`；聚焦本地 MVCC、多版本目录、WAL/checkpoint 崩溃恢复与 DuckLake 挂载/快照一致性 |
| `element-im` | 去中心化联邦即时通讯 + 端到端加密客户端 | `element-hq/element-web`（客户端，`client`）+ `element-hq/synapse`（服务端，`server`） | 跨仓非受信 homeserver 信任边界；聚焦 E2EE 密钥与设备信任（Olm/Megolm/cross-signing）、联邦房间状态消解与同步/历史回填一致性 |

### 快照锁定机制（`targets.lock.json`）

1. 执行 `prepare` 时，基准工具将目标仓库按配置的浅克隆深度与稀疏拉取策略缓存到本地缓存目录，并把每个仓库的精确完整 commit SHA、分支名与克隆时间写入 `targets.lock.json`。
2. 只要 `targets.lock.json` 已存在且未显式传入 `--refresh`，后续所有批次与全部候选模型都会严格复用锁定的同一 commit SHA。
3. 每次运行主基准或独立勘探基准前，系统从本地缓存按锁定 SHA 物化出完全独立的工作区：
   - `repos/<repo>`：本地离线副本，保留 git 历史元数据，确保 `ssot hotspots` 无需联网即可准确溯源。
   - `design/`：自动初始化为独立 git 仓库并建立初始提交，满足 `ssot` 工具链的 git 保护前置条件。

---

## 4. 运行前提与 CLI 命令参考

### 4.1 运行前提

- 已安装 Bun 运行时与 `git`，且 `ssot` CLI 在当前 `PATH` 中可执行。
- 启用的候选对应的 CLI 在当前 `PATH` 中可执行。
- 启用 `claude-code` 候选时，运行机器上的 Claude Code 已完成登录。
- 启用 `dim`、`omp` 或 `autolith` 候选时，`omp auth-gateway` 处于监听状态且配置中指定的令牌文件可读。
- 启用 `agy` 候选时，运行机器上的 `agy` 已完成账号登录且可正常以默认配置执行。

### 4.2 统一 CLI 命令

在 `benchmark/ai/` 目录下通过 `bun run bench <子命令> [选项]` 调用（默认加载 `config/matrix.phase1.json` 与 `config/targets.json`）：

| 子命令 | 常用选项 | 作用说明 |
|---|---|---|
| `prepare` | `--refresh`、`--targets duckdb,element-im` | 拉取或复用目标仓库缓存，生成或刷新 `targets.lock.json` 冻结快照 |
| `smoke` | `--candidates <id1,id2>` | 快速端到端冒烟验证：检查各启用候选的 Harness 连通性、模型与推理档位观测值以及 `ssot` 门禁链路 |
| `run-main` | `--batch <id>`、`--candidates ...`、`--targets ...`、`--concurrency <N>` | 在隔离工作区运行主基准逆向建模、执行确定性 `ssot` 工具链门禁（D1）、归档设计产物并写入批次记录与总账本 |
| `record-interrupted` | `--batch <id>`、`--run <runId>`、`--cause <文本>` | 为进程被杀、没来得及写记录的 `omp` 或 `claude-code` 主基准运行补一条 `failed` 记录，数据取自它留下的会话日志和工作区 |
| `resume-main` | `--batch <id>`、`--run <runId>`、`--cause <文本>`、`--prompt <文本>` | 在原会话和原工作区里继续一次中断的 `autolith` 或 `omp` 主基准运行，写明中断原因，并对完成后的设计计分 |
| `record-cause` | `--batch <id>`、`--run <runId>`、`--cause <文本>` | 写明一次提前收工的原因。提前收工指工具在时限内自行退出、而设计缺了整块必需产物，或整块产物没有提交；它记为缺陷并列入报告，查明原因后才能重跑，且最多重跑一次 |
| `cross-eval` | `--batch <id>`、`--judges ...`、`--concurrency <N>` | 为指定批次的全部主基准产物构建脱敏匿名盲评包，驱动所有指定裁判执行 D2–D6 交叉打分并记录偏差指标 |
| `run-reviewer` | `--batch <id>`、`--candidates ...` | 在冻结 SSoT 夹具上以只读模式执行独立 `ssot:reviewer` 评测（含 `diagram-only` 与形式切片），校验零写入违例 |
| `run-reader` | `--batch <id>`、`--candidates ...`、`--targets ...` | 在冻结真实目标快照上以只读模式执行独立 `ssot:reader`（+ `ssot:hotspot`）评测，校验防火墙纯度与零写入违例 |
| `report` | `--batch <id>` | 聚合指定批次全部运行与盲评记录，生成汇总 Markdown 报告，并同步按 `日期 / skill 版本 / 模型` 归档与重建全局索引 |
| `archive` | `--batch <id>` | 将指定批次结果（含不含 `.git` 的纯文本 `design/` 产物、会话日志、盲评与独立角色结果）按 `archive/<YYYY-MM-DD>/<skillVersionId>/<candidateId>/` 入库，并重建 `index.json` 与 `HISTORY.md` |
| `compare` | `--baseline <选择器> --candidate <选择器> [--json]` | 横向对比两条归档记录：支持同 skill 版本比模型（`model-comparison`）、同模型与推理档位比 Harness（`harness-comparison`）以及同模型比 skill 版本演进（`skill-evolution`，附变更的 skill 文件清单与各维度分差） |
| `run-all` | `--batch <id>`、`--candidates ...`、`--targets ...`、`--concurrency <N>`、`--refresh` | 按序一键执行 `prepare` → `run-main` → `cross-eval` → `run-reviewer` → `run-reader` → `report`（含自动归档）全流程 |

### 4.3 套件自检命令

- 静态类型检查：在 `benchmark/ai/` 目录下运行 `bun run typecheck`。
- 自动化单元测试：在 `benchmark/ai/` 目录下运行 `bun run test`。

---

## 5. 入库记录布局（按日期 × Skill 版本 × 模型）

测试方法（`RUBRIC.md` / `RUBRIC.zh-CN.md`、`README.md` / `README.zh-CN.md`）、测试集（`config/targets.json`、`config/targets.lock.json`、`config/matrix.*.json`、`fixtures/reviewer/`）与全部评测结果均随 git 入库，既支持同 skill 版本下比较不同模型，也支持固定模型下验证修改 `skills/ssot*` 或 `skills-zh/ssot*` 后的行为演进。

每次运行自动采集并记录 `SkillVersionSnapshot`（`skillVersionId = skill-<skillsLastCommit前7位>-<实装markdown内容哈希前8位>-<programSha256前8位>`、受管 skill 逐文件哈希与仓库/本机实装漂移检查）。持久化记录统一落在 `benchmark/ai/results/` 下：

| 路径模式 | 内容说明 |
|---|---|
| `benchmark/ai/results/index.json` | 全局结构化归档索引，按 `日期 × skillVersionId × candidateId` 登记所有入库评测 |
| `benchmark/ai/results/HISTORY.md` | 自动生成的纵向总榜与同模型跨 skill 版本演进对比表（`Skill Evolution Tracking`） |
| `benchmark/ai/results/archive/<YYYY-MM-DD>/<skillVersionId>/skill-manifest.json` | 该 skill 版本的完整受管文档哈希清单，供后续回归定位改动文件 |
| `benchmark/ai/results/archive/<YYYY-MM-DD>/<skillVersionId>/<candidateId>/summary.json` | 该 `(日期, skill版本, 模型)` 组合在主基准与独立角色基准上的总览评分卡 |
| `benchmark/ai/results/archive/<YYYY-MM-DD>/<skillVersionId>/<candidateId>/main/<target>/{record.json,cross-evals.json,design/}` | 主基准单目标完整记录、盲评报告与纯文本 SSoT 设计产物快照（不含 `.git` 与大体积临时文件，可直接 `git diff` 追踪 skill 改动对产出模型的影响） |
| `benchmark/ai/results/archive/<YYYY-MM-DD>/<skillVersionId>/<candidateId>/main/<target>/session-logs/{run,attempt-<N>,resume-<N>}.tar.zst` | 完整会话日志：计分的那次运行、提前收工的前一次尝试、恢复后的会话；用 `tar --zstd -xf <文件>` 解开 |
| `benchmark/ai/results/archive/<YYYY-MM-DD>/<skillVersionId>/<candidateId>/{reviewer,reader}/` | 独立 `ssot:reviewer` 与 `ssot:reader` 评测结果与原始报告文本 |
| `benchmark/ai/results/ledger/{main-runs,cross-evals,reviewer-runs,reader-runs}.jsonl` | 全局追加写入账本（每条记录均带 `runDate` 与 `skillVersion`） |
| `benchmark/ai/results/<batchId>/` | 单批次汇总目录（`report.md`、`scorecards.json`、`blind-map.json` 与分赛道原始记录） |

大体积目标仓库缓存（`benchmark/ai/.cache/`）与运行期临时工作区（`benchmark/ai/runs/`）不入库；最终可复现验证所需的锁文件、评分方法、冻结夹具、归档设计、会话日志与评分记录全部入库。

---

## 6. 扩展指南：接入新模型与新 Harness

### 6.1 在已有 Harness 下新增候选模型

只需新增或编辑 `config/matrix.<phase>.json`（参考 [config/matrix.phase1.json](./config/matrix.phase1.json)），在 `candidates` 数组中追加一条候选配置即可，无需修改基准执行流程：

| 必填配置字段 | 说明 |
|---|---|
| `id` / `label` | 矩阵内唯一候选标识与报告展示名称 |
| `modelFamily` / `effort` | 模型族标识与推理档位（`low` \| `medium` \| `high` \| `xhigh` \| `max`） |
| `enabled` | 是否参与当前批次的主基准、交叉盲评与独立角色评测 |
| `harness` | 选定 `dim`、`agy`、`claude-code`、`omp` 或 `autolith` 并填写对应参数（参考 [config/matrix.phase1.json](./config/matrix.phase1.json) 与 [config/matrix.harness-sonnet56.json](./config/matrix.harness-sonnet56.json)） |

配置完成后，先执行 `smoke --candidates <新候选ID>` 确认连通性、令牌采集与观测模型无误，再纳入正式批次。

### 6.2 接入新的 CLI Harness

若需把新的代理运行器（例如 `codex` 或其他 CLI）纳入横向对比，按以下四个步骤扩展适配层即可与现有三条赛道、门禁与盲评报告无缝衔接：

1. **声明配置模式**：在基准类型定义中扩展 Harness 种类枚举，并为新运行器声明对应的配置参数结构（可执行路径、模型参数、鉴权或代理入口、默认行为开关）。
2. **实现适配与分发**：在 Harness 适配目录新增对应适配器并接入统一分发入口，确保完整支持读写/只读权限切换、进程级超时清理、图片输入传递、原始标准输出与错误日志落盘，以及结构化遥测字段（墙钟耗时、令牌、费用、调用数、实际观测模型与档位）汇总。
3. **验证基准纪律**：确认新运行器在主基准中能够强制执行同模型锁定（禁止子代理静默回退到其他模型），并屏蔽非任务相关的辅助调用（如自动标题生成），避免遥测失真。
4. **矩阵启用与冒烟核验**：在新的矩阵配置文件（如 `config/matrix.phase2.json`）中登记候选，运行 `bun run typecheck`、`bun run test` 与 `smoke` 全部通过后，即可直接与既有候选同台参与 `run-main`、`cross-eval`、`run-reviewer` 与 `run-reader`。
