---
name: ssot-migrate
description: 面对尚未建立 SSoT 的存量项目、整批旧设计文档或未建入 SSoT 的大型子系统时使用：派 ssot:hotspot 与 ssot:reader 勘探全局骨架，筛出 C4 基线事实、全局需求与热点区域分流表（停在 C4 vs 排入 ssot-iterate）；只报告不修改。与 ssot-c4 同读，先读 ssot。
hide: true
---

# ssot-migrate：存量项目的全局准入分流

面对尚无 C4 基线的存量项目、整批旧设计文档或未建入 SSoT 的大型子系统做全局第一刀：立全系统 C4 基线、当场把常规区域判为停在 C4，并按全仓热点排定后续 `ssot-iterate` 队列。

| 项 | 内容 |
|---|---|
| 输入 | `scope`（整个项目仓库、一批旧设计文档或未建入 SSoT 的大型子系统）；存量材料路径；设计目录路径（若已存在） |
| 可读 | `scope` 内顶层材料（顶层目录、模块清单、构建与容器编排配置、进程入口、存储与通道配置、文档总览）及 `ssot hotspots` 全仓输出；已有 `structure/*.c4` 与 `requirements.md`；本卡、`ssot` 与 `ssot-c4`。严禁读局部业务代码及 `theory/`、`contract/`、`behavior/`、`.gen/` |
| 可改 | 无 |
| 可运行 | `ssot hotspots <存量材料路径>`（由 `ssot:hotspot` 运行）；主会话运行 `git rev-parse HEAD` 与 `ssot check --scope index --base` |
| 输出 | 全局 C4 基线事实、全局待收需求与基于热点溯源的区域分流表（见 `MIG-4`） |
| 上抛 | 存量材料揭示现有 `structure/*.c4` 顶层划分与真实运行边界不符时，在交付中指明交 `ssot-write-level`（`scope` 为 `index`） |

> [!WARNING]
> 本卡只看全局骨架、不读局部业务代码、不拆 `component`、不标 `#contract`、不为共享纯值代数捏造 C4 元素；对未选定的边界拆分不替用户拍板；不修改任何文件。

## MIG-1 派发与基线闭环

1. **记起点**：主会话派发前运行 `git rev-parse HEAD` 记下基线建立前的提交，用于追踪基线落地后的变更范围。
2. **派发勘探**：按 `SSOT-7` 先派 `ssot:hotspot`（范围=整个仓库/存量根目录），再派 `ssot:reader`（附全仓热点报告）。
3. **依次落地基线**：按输入先决（`SSOT-3`）依次接 `ssot-write-level` / `ssot-write-deploy`（立 `index`、容器层与部署视图并通过结构盲审）与 `ssot-requirement`（收全局需求）。
4. **基线核对与局部深入**：基线切片交付后，按 `SSOT-4` 运行 `ssot check <design> --scope index --base <起始提交>` 核对基线改动边界（`ssot changes` 不比较 LikeC4，留待后续 `ssot-iterate` 引入 VDM 后使用）；全局 C4 基线立稳并过审后，按热点严重度逐个对重点区域接 `ssot-iterate`。

## MIG-2 全局骨架勘探准则

本节与 `MIG-3` 写给 `ssot:reader`（结合 `ssot:hotspot` 全仓热点报告）：

- **只看骨架不下探局部**：只看顶层目录、模块/包清单、构建与容器编排配置、进程入口、数据库与消息通道配置、文档目录总览及全仓热点统计；摸清独立运行单元、持久化存储源头、外部依赖与信任域，不读局部业务代码或单章旧文档细节。
- **按 C4 容器层级收束**：默认领域架构模式全局基线只立到 `actor`、`system`（含 `#external`）、`container`、`store` 与 `deploymentNode`，不拆 `component`、不标 `#contract`；仅用户显式选用机制与代码边界模式（`C4-8`）时，可按机制与信任边界范围定有界 `index` 并附关键元素的源码路径映射供 `metadata codeRef` 落位。单张数据库表归入所属 `store`，非独立运行代码包归入所属 `container`。
- **共享纯值代数不捏造 C4 元素**：跨容器共用的纯值代数/领域类型库不单独画成 C4 元素；若带高频修复热点或跨边界合法性不变量，在区域分流表标为重点区域线索，留待后续 `ssot-iterate` 与 `ssot-judge` 决定是否立理论模块。
- **区域粒度热点初筛**：对每个容器或业务区域结合热点溯源链判断是否存在高频修复 commit、跨边界协同修复或关联 issue 暴露的跨进程交错、崩溃重启失步、多方并发写权威事实，或跨边界共享值代数/不变量反复被击穿；没有（改动少，或仅顺次增删标准 CRUD、普通页面、普通 DTO/工具库、同步请求响应、单步转发），当场归入“停在 C4，不再下探”。

## MIG-3 三桶全局分流

1. **全局 C4 基线事实（交 `ssot-write-level` / `ssot-write-deploy`）**：
   - **系统上下文（`index`）**：顶层 `actor`、本 `system`、直接交互的 `#external` 外部系统及调用方向（`->` 与短动词短语）。
   - **容器层**：全部 `container`（应用进程、转递通道）与 `store`（持久化事实源头），各自 `technology`、一句话职责、同层兄弟逻辑分组（`metadata group`）、业务标记（`#business`），以及容器间、容器与外部间调用（`->`）。
   - **部署与信任边界（如有）**：不同主机或信任域的 `deploymentNode`、节点内运行的容器/存储实例与信任边界标签（如 `#untrusted`）。
2. **全局系统级需求与领域性质（如有，交 `ssot-requirement`）**：
   - 顶层总览文档中明确写出、横跨全系统的对外可观察要求（一条一项，原文摘录，删去夹带的表字段、格式与具体做法标 `……`，附出处）及配套领域性质；局部需求留给该区域的 `ssot-iterate` 提取。
   - 只交原文与出处，不写归属行；每条需求的回答方由 `ssot-requirement` 按 `SSOT-2` 写入 `requirements.md`。
3. **区域分流表（停在 C4 vs 排入 `ssot-iterate`）**：
   - **直接停在 C4 的区域（迁移到此结束）**：列出所有属于标准范式、普通 CRUD、内部管理后台、单纯转发，或无修复热点（及仅常规功能扩展）的容器/模块/旧文档章节，一句话写明职责与不再下探理由。
   - **排入 `ssot-iterate` 的重点热点区域队列**：只挑出少数握有核心事实源头且在 commit/issue 历史中反复暴露并发/崩溃/不变量隐患、需下探局部材料的容器、子系统或旧文档区域；每项写区域名称、局部材料路径 `scope`、`ssot:hotspot` 反推的「高频改动文件 → 关键修复 commit → 关联 issue」热点摘要及并发/崩溃/权威不变量线索，按“核心事实源头优先、修复 commit 与 issue 密度最高的热点区优先”排序。

## MIG-4 交付模板

不写任何文件。材料对同一处边界给出未选定的多种拆分时，逐个列出候选答案与差异，不替用户挑一个：由用户当场选定，或交 `ssot-write-level` 写成解释变体（`READ-2`）。交付前逐项勾选：

- [ ] 仅勘探全局骨架与全仓热点，未下探局部业务代码，未拆分 `component` 或标 `#contract`
- [ ] 未为跨容器纯值代数捏造假 C4 元素，常规 CRUD 与伪热点已归入“直接停在 C4”
- [ ] 重点热点区域队列已按核心事实源头与修复密度排序，并附热点 commit/issue 依据
- [ ] 未创建或修改任何设计文件

```markdown
### 1. 勘探范围、全仓热点概览与未决问题
- 实看顶层目录、配置与文档总览：<…>
- 全仓高频改动文件/模块与关联 issue 概览：<…>
- 需用户拍板的边界问题与未选定候选拆分：<无 / 逐项列出候选答案与差异>

### 2. 全局 C4 基线事实
- `index`（交 `ssot-write-level`，`scope: index`）：<actor / system / #external / -> 事实>
- 容器视图（交 `ssot-write-level`，`scope: <系统 fqn 或视图 id>`）：<container / store / technology / 职责 / group / #business / -> 事实>
- 部署视图（交 `ssot-write-deploy`，`scope: <部署视图 id>`）：<无 / deploymentNode / 实例 / 信任边界>

### 3. 全局待收需求与领域性质
- <无 / 逐条原文摘录 + 出处 + 配套领域性质，交 ssot-requirement>

### 4. 区域分流表
- 直接停在 C4 的区域：<区域名称 + 职责 + 不再下探理由>
- 排入 `ssot-iterate` 的重点热点区域队列（按优先级排序）：
  1. <区域名称>｜`scope`: `<局部材料路径>`｜热点依据：<文件 → commit → issue 摘要与线索>
```
