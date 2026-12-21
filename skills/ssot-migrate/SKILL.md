---
name: ssot-migrate
description: "面对尚无 SSoT 的存量项目、旧设计文档或未建入子系统时使用：派 ssot:hotspot 与 ssot:reader 勘探骨架，以 dual-signal triage 筛出 C4 基线、全局需求与区域分流表；只报告不改文件。与 ssot-c4 同读，先读 ssot。"
hide: true
---

# ssot-migrate：存量项目的全局准入分流

面对尚无 C4 基线的存量项目、整批旧设计文档或未建入 SSoT 的大型子系统做全局第一刀：立全系统 C4 基线、大面积裁剪外围停在 C4，并按 `dual-signal triage`（`architectural locus` + `churn-hotspot`）排定后续 `ssot-iterate` 队列。

| 项 | 内容 |
|---|---|
| Input | `target`（整个项目仓库、一批旧设计文档或未建入 SSoT 的大型子系统）；存量材料路径；设计目录路径（若已存在） |
| Read | `target` 内顶层材料（顶层目录、模块清单、构建与容器编排配置、进程入口、存储与通道配置、文档总览）及 `ssot hotspots` 全仓输出；已有 `structure/*.c4` 与 `requirements.md`；本卡、`ssot` 与 `ssot-c4`。严禁读局部业务代码及 `theory/`、`contract/`、`behavior/`、`.gen/` |
| Write | 无 |
| Run | `ssot hotspots <存量材料路径>`（由 `ssot:hotspot` 运行）；主会话运行 `git rev-parse HEAD` 与 `ssot check --view index --guard-base` |
| Output | 全局 C4 基线事实、全局待收需求与基于 `dual-signal triage` 的区域分流表（见 `MIG-4`） |
| Escalate | 存量材料揭示现有 `structure/*.c4` 顶层划分与真实运行边界不符时，在交付中指明交 `ssot-write-level`（`target` 为 `index`） |

> [!WARNING]
> 本卡只看全局骨架、不读局部业务代码、不拆 `component`、不标 `#contract`、不为共享 `value algebra` 捏造 C4 元素；严禁按代码目录树 1:1 切框，严禁从源码转译生成规格；未选定边界拆分不替用户拍板；严禁修改任何文件。

## MIG-1 派发与基线闭环

1. **记起点**：主会话派发前运行 `git rev-parse HEAD` 记下基线起始提交，用于追踪基线落地后的变更范围。
2. **派发勘探**：按 `SSOT-7` 先派 `ssot:hotspot`（范围=整个仓库/存量根目录），再派 `ssot:reader`（附全仓热点报告；无 `churn-hotspot` 时同样派发以识别 `architectural locus`）。
3. **依次落地基线**：按 `precondition gating`（`SSOT-3`）依次接 `ssot-write-level` / `ssot-write-deploy`（立 `index`、容器层与部署视图并通过 `diagram-only review`）与 `ssot-requirement`（收全局需求）。
4. **基线核对与局部深入**：基线切片交付后，按 `SSOT-4` 运行 `ssot check <design> --view index --guard-base <起始提交>` 做 `write-scope guard` 核对（`ssot changes` 不比较 LikeC4，留待后续 `ssot-iterate` 引入 VDM 后使用）；全局 C4 基线立稳并过审后，按 `dual-signal triage` 优先级逐个对重点区域接 `ssot-iterate`。

## MIG-2 全局骨架勘探与 `dual-signal triage` 准则

本节与 `MIG-3` 写给 `ssot:reader`（结合 `ssot:hotspot` 全仓热点报告）：

- **只看骨架，禁目录 1:1 切框与源码转译**：只看顶层目录、模块/包清单、构建与编排配置、进程入口、存储与通道配置、文档目录总览及全仓热点统计；按独立运行单元、持久化源头、外部依赖与信任域归束，严禁按目录树 1:1 切框，严禁从源码转译，不读局部业务代码或单章旧文档细节。
- **按 C4 容器层级收束**：默认领域架构模式全局基线只立到 `actor`、`system`（含 `#external`）、`container`、`store` 与 `deploymentNode`，不拆 `component`、不标 `#contract`；仅用户显式选用 `mechanism-boundary mode`（`C4-8`）时，可按机制与信任边界定有界 `index` 并附关键元素的源码路径映射供 `metadata codeRef` 落位。单张数据库表归入所属 `store`，非独立运行代码包归入所属 `container`。
- **共享 `value algebra` 不捏造 C4 元素**：跨容器共用的无状态 `value algebra` 不单独画成 C4 元素；若属无中心协调时的共用判定底座或带 `churn-hotspot`，在区域分流表标为重点线索，留待后续 `ssot-iterate` 与 `ssot-judge` 决定是否立 `theory module`。
- **`system-under-design (SuD) scoping` 与防 `unexpanded monolith black-box`**：面对「主体系统 + 可选插件/外挂存储扩展」时，顶层 `system` 与建模重心须锚定主体系统本身，外挂扩展归为宿主容器内的可插拔子块及配套可选 `store`，严禁以外挂扩展命名或取代主体系统（`scope inversion`）。主体核心集中于单进程单体主 `container` 时，全局基线仍立在容器层，但须在区域分流表将该主 `container` 排在首位交 `ssot-iterate` 展开粗粒度 `component`，严禁跳过主容器只给外挂 `store` 建契约而令主系统沦为 `unexpanded monolith black-box`。
- **`dual-signal triage`（`architectural locus` + `churn-hotspot`）**：打破对单一 `git` 改动的排他依赖；区域命中以下任一信号即排入 `ssot-iterate`：
  - **三类 `architectural locus`**（即使核心底座近期 commit 少、代码已稳定亦须排入）：① `source-of-truth store`（唯一持久化权威源头）；② 跨多模块共用的无状态 `value algebra`；③ `fault/concurrency boundary`（跨崩溃恢复、跨信任域或并发争用边界）。
  - **`churn-hotspot`**：`ssot:hotspot` 揭示的高频修复 commit、跨边界协同修复或关联 issue 暴露的跨进程交错、崩溃重启失步、多方并发写权威源头或跨边界不变量反复击穿。
- **大面积裁剪外围（`selective formalization`）**：将以下非核心面直接归入“停在 C4 或留代码”，严禁铺开建模：① 执行与性能手段（查询优化、物理算子、索引与缓存淘汰）；② 语法与协议编解码外壳（解析器、序列化与协议适配）；③ 多端 UI、页面视图与平台适配层；④ 标准 CRUD、管理后台、单步转发、普通 DTO/工具库及 `feature-churn false positive`。

## MIG-3 `3-way triage` 全局分流

1. **全局 C4 基线事实（交 `ssot-write-level` / `ssot-write-deploy`）**：
   - **系统上下文（`index`）**：顶层 `actor`、本 `system`（锚定 SuD 本身，防 `scope inversion`）、直接交互的 `#external` 外部系统及调用方向（`->` 与短动词短语）。
   - **容器层**：全部 `container`（应用进程、转递通道）与 `store`（持久化源头），各自 `technology`、一句话职责、同层兄弟逻辑分组（`metadata group`）、业务标记（`#business`），以及容器间、容器与外部间调用（`->`）。
   - **部署与信任边界（如有）**：不同主机或信任域的 `deploymentNode`、节点内运行的容器/存储实例与信任边界标签（如 `#untrusted`）。
2. **全局系统级需求与 `domain assumption`（如有，交 `ssot-requirement`）**：
   - 顶层总览文档中明确写出、横跨全系统的对外可观察要求（一条一项，原文摘录，删去表字段、格式与具体做法标 `……`，附出处）及配套 `domain assumption`；局部需求留给对应区域的 `ssot-iterate` 提取。
   - 只交原文与出处，不写 `traceability allocation`；每条需求的 `allocation target` 由 `ssot-requirement` 按 `SSOT-2` 写入 `requirements.md`。
3. **区域分流表（停在 C4 / 留代码 vs 排入 `ssot-iterate`）**：
   - **直接停在 C4 或留代码的区域（迁移到此结束）**：列出执行与性能手段、编解码外壳、多端 UI 与平台适配、标准范式、普通 CRUD、管理后台、单纯转发及 `feature-churn false positive`，一句话写明职责与裁剪理由。
   - **排入 `ssot-iterate` 的重点区域队列**：只挑出命中三类 `architectural locus`（含已稳定低改动底座）或 `churn-hotspot` 的少数核心区域；承载主体核心的单体主 `container` 须排在首位交 `ssot-iterate` 展开粗粒度 `component`，严禁跳过主容器只排外挂 `store`；每项写名称、局部路径 `target`、命中信号（`architectural locus` 类别或「文件 → commit → issue」摘要）及不变量线索，按优先级排序。

## MIG-4 交付模板

不写任何文件。材料对同一处边界给出未选定的多种拆分时，逐个列出候选答案与差异，不替用户挑一个：由用户当场选定，或交 `ssot-write-level` 写成 `@<precisification>.c4`（`READ-2`）。交付前逐项勾选：

- [ ] 仅勘探全局骨架与全仓热点，未读局部业务代码，未按目录树 1:1 切框、未从源码转译，未拆 `component` 或标 `#contract`
- [ ] 已执行 `SuD scoping`（无 `scope inversion`）与 `dual-signal triage`，单体主 `container` 排在首位（防 `unexpanded monolith black-box`）且未漏三类 `architectural locus`
- [ ] 未为跨容器 `value algebra` 捏造假 C4 元素；执行/性能、编解码外壳、多端 UI/适配及 `feature-churn false positive` 已归入停在 C4 或留代码
- [ ] 未创建或修改任何设计文件

```markdown
### 1. 勘探范围、Dual-Signal Triage 概览与未决问题
- 实看顶层目录、配置与文档总览：<…>
- 全仓 architectural locus 识别与 churn-hotspot / issue 概览：<…>
- 待用户裁决（`human-decision`：边界问题与未选定候选拆分）：<无 / 逐项列出候选答案与差异>

### 2. 全局 C4 基线事实
- `index`（交 `ssot-write-level`，`target: index`）：<actor / system / #external / -> 事实>
- 容器视图（交 `ssot-write-level`，`target: <系统 fqn 或视图 id>`）：<container / store / technology / 职责 / group / #business / -> 事实>
- 部署视图（交 `ssot-write-deploy`，`target: <部署视图 id>`）：<无 / deploymentNode / 实例 / 信任边界>

### 3. 全局待收需求与 Domain Assumption
- <无 / 逐条原文摘录 + 出处 + 配套 domain assumption，交 ssot-requirement>

### 4. 区域分流表
- 直接停在 C4 或留代码的区域：<区域名称 + 职责 + 裁剪理由>
- 排入 `ssot-iterate` 的重点区域队列（按优先级排序）：
  1. <区域名称>｜`target`: `<局部材料路径>`｜命中信号：<architectural locus 类别 / churn-hotspot 文件 → commit → issue 摘要与线索>
```
