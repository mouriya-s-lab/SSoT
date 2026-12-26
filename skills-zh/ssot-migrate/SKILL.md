---
name: ssot-migrate
description: "面对尚无 SSoT 的存量项目、旧设计文档或未建入子系统时使用：派 ssot:hotspot 与 ssot:reader 勘探骨架，以 dual-signal triage 筛出 C4 基线、全局需求与区域分流表；只报告不改文件。与 ssot-c4 同读，先读 ssot。"
hide: true
---

# ssot-migrate：存量项目的全局准入分流

面对尚无 C4 基线的存量项目、整批旧设计文档或未建入 SSoT 的大型子系统：立全系统 C4 基线，外围停在 C4，按 `dual-signal triage` 排出后续 `ssot-iterate` 队列。

| 项 | 内容 |
|---|---|
| Input | `target`（仓库根、旧设计文档目录或大型子系统）；材料路径；设计目录路径（若已存在）；全仓热点报告 |
| Read | 顶层目录、模块/包清单、构建与编排配置、进程入口、存储与通道配置、文档总览；已有 `structure/*.c4` 与 `requirements.md`。严禁读局部业务代码、单章旧文档细节及 `theory/`、`contract/`、`behavior/`、`.gen/` |
| Write | 无 |
| Run | 主会话运行 `git rev-parse HEAD` 与 `ssot check --view index --guard-base`；`ssot:hotspot` 运行 `ssot hotspots` |
| Output | 见 `MIG-4` |
| Escalate | 现有顶层划分与真实运行边界不符：交 `ssot-write-level`（`target` 为 `index`） |

## MIG-1 主会话流程

1. `git rev-parse HEAD` 记下起始提交，先派 `ssot:hotspot`（整个仓库），再带报告派 `ssot:reader`。没有热点也照派。
2. 依次接 `ssot-write-level`/`ssot-write-deploy`（立 `index`、容器层与部署视图并过审）与 `ssot-requirement`。
3. 运行 `ssot check <design> --view index --guard-base <起始提交>` 核对越界（`ssot changes` 不比较 LikeC4）。
4. 基线过审后，按分流表优先级逐个接 `ssot-iterate`。

## MIG-2 勘探准则（`ssot:reader` 执行）

- **只立到容器层**：按独立运行单元、持久化源头、外部依赖与信任域归束，不按目录树 1:1 切框；不拆 `component`、不标 `#contract`。单张数据库表归入所属 `store`，非独立运行的代码包归入所属 `container`。
- **`mechanism-boundary mode`**（仅用户显式选用 `C4-8`）：可按机制与信任边界定有界 `index`，并附关键元素的源码路径映射。
- **主体优先**：外挂扩展归为宿主容器内的可插拔子块及配套可选 `store`。主体核心集中于单体主 `container` 时，基线仍停在容器层，但在分流表把它排在首位。
- **裁剪外围**：执行与性能手段（查询优化、物理算子、索引与缓存淘汰）、语法与协议编解码外壳、多端 UI 与平台适配、标准 CRUD 与其他标准范式、管理后台、单步转发、普通 DTO/工具库，直接停在 C4 或留代码。
- **共用 `value algebra`**：不画成 C4 元素；属共用判定底座或带热点时，在分流表标为理论线索，是否建 `theory module` 由 `ssot-judge` 定。

## MIG-3 `3-way triage`

1. **全局 C4 基线事实**：
   - 系统上下文：`actor`、本 `system`、直接交互的 `#external` 系统及调用方向。
   - 容器层：全部 `container` 与 `store`，各自 `technology`、一句话职责、`metadata group`、`#business`，以及相互调用。
   - 部署：不同主机或信任域的节点、其中运行的实例与信任边界标签。
2. **全局需求与 `domain assumption`**：只收总览文档明确写出、横跨全系统的对外可观察要求与配套 `domain assumption`，一条一项原文摘录附出处；删去表字段、格式与做法并标 `……`。局部需求留给 `ssot-iterate`。
3. **区域分流表**：停在 C4 或留代码的区域各写一句职责与理由；排入 `ssot-iterate` 的区域写名称、局部路径、命中信号与不变量线索，按优先级排序。

同一处边界有多种未选定拆分时，逐个列出候选与差异，由用户选定，或交 `ssot-write-level` 写成 `@<precisification>.c4`。

## MIG-4 交付模板

表名、字段名、DTO/Schema、进度枚举、锁、缓存、重试参数、状态码与调用栈一律不写进报告。

```markdown
### 1. 范围与未决问题
- 实看目录、配置与文档：<…>
- architectural locus 与热点概览：<…>
- 待用户裁决（边界问题与未选定拆分）：<无 / 候选与差异>

### 2. 全局 C4 基线事实
- `index`（`ssot-write-level`，`target: index`）：<…>
- 容器视图（`ssot-write-level`，`target: <系统 fqn 或视图 id>`）：<…>
- 部署视图（`ssot-write-deploy`，`target: <部署视图 id>`）：<无 / …>

### 3. 全局待收需求与 Domain Assumption
- <无 / 原文摘录 + 出处，交 ssot-requirement>

### 4. 区域分流表
- 停在 C4 或留代码：<区域 + 职责 + 理由>
- 排入 `ssot-iterate`（按优先级）：
  1. <区域>｜`target`: `<路径>`｜信号：<locus 类别 / 文件 → commit → issue>｜线索：<…>
```
