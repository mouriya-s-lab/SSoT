---
name: ssot-iterate
description: "日常开发补充 SSoT 或迁移后深入重点区域时使用：派 ssot:hotspot 与 ssot:reader 对照 C4 做 vertical lifecycle slicing，筛出结构变更、待收需求、候选 falsifiable hazard 与 candidate legacy invariant，留实现在代码；只报告不改文件。与 ssot-c4 同读，先读 ssot。"
hide: true
---

# ssot-iterate：日常迭代的增量准入

以 `<design>` 已有 C4 基线为前提，判断局部演进中什么该进入 SSoT、什么留代码不动；没有基线时先用 `ssot-migrate`。

| 项 | 内容 |
|---|---|
| Input | `target`（局部代码目录、提交/分支改动面或局部设计说明）；材料路径；设计目录路径；热点报告 |
| Read | `target` 内项目材料；`<design>/structure/*.c4` 与 `<design>/requirements.md`。严禁读 `theory/`、`contract/`、`behavior/`、`.gen/` |
| Write | 无 |
| Run | 主会话运行 `git rev-parse HEAD` 与 `ssot changes --base`；`ssot:hotspot` 运行 `ssot hotspots <局部材料路径>` |
| Output | 增量准入报告（`ITER-4`） |
| Escalate | 现有上层划分与实际运行边界失真：指明父层视图 id 交 `ssot-write-level` |

## ITER-1 主会话流程

1. `git rev-parse HEAD` 记下起始提交，先派 `ssot:hotspot`，再带热点报告派 `ssot:reader`。没有热点也照派。
2. 按报告末尾的 `{skill, target, reason}` 依次接下游，待拍板项交用户。
3. 下游全部交付后运行 `ssot changes <design> --base <起始提交>`，按 `ChangeKind` 重查：
   - `equivalent`、`sampled-equivalent`、`precisification-resolved`、`added`：不重查。
   - `refinement`：重查 `spec.loose` 的 `non-uniqueness witness pair`。
   - `weakening`、`incomparable`、`breaking`、`inconclusive`、`removed`：重审所列受影响模块。
   - `concept-relation`（不列受影响项）：按 `VDM-3` 重审被标注的类型，再逐条判断留下的 `hint.concept-flow`。
   - `precisification-added`（不列受影响项）：在新 `precisification` 下重审该变体所属切片，及直接/传递依赖它的下游切片。
4. 本次尚未评审的切片交对应 verify skill；重查与评审通过并提交后，按 `ORCH-4` 同步呈现，以起始提交为 `--base` 生成变更对照。

## ITER-2 勘探准则（`ssot:reader` 执行）

- **`vertical lifecycle slicing`**：按单一完整生命周期（创建→推进→异常/故障→收束）或正交控制面切分，使切片能在模型内自足闭环。本次不怀疑内部正确性的底层设施（互斥锁、底层共识、密码原语、传输通道）归入 `trusted computing base (TCB)`，不展开。
- **单体主 `container`**：承载核心 `architectural locus` 时按 `C4-1` 展开粗粒度 `component`，分清主体核心、合并外围与可选扩展。
- **已有模块不主动重写**：只有新需求或通过 `dual-signal triage` 的新 `falsifiable hazard` 才交下游更新它。
- **纯内部改动留代码**：对外连接、操作承诺与数据 `inv` 未变时，换算法、改表字段、拆合类函数、增删锁/缓存/重试一律不动 SSoT。
- **`defense-stripping`**：代码或热点提交靠锁、状态枚举、轮询或补偿任务防御的问题，还原为“拿掉防御后连接上会观察到什么错误结果”，不把机制带进报告。
- **`mechanism-boundary mode`**（仅用户显式选用 `C4-8`）：另提炼宿主类型与静态门禁、跨进程信任通道与降级边界、并发与进程生命周期边界，以及供 `metadata codeRef` 用的源码路径映射。

## ITER-3 `4-way triage`

对照现有结构与需求分进 4 类，空项写“无”；结构有变体时逐 `precisification` 对照并标名称。

1. **C4 结构变更**：新增、删除或调整元素、职责、调用或部署节点，或已有 `container` 内部须看清功能块划分。每项标明视图 id（或需新建视图的父元素 fqn）；此处不标 `#contract`。
2. **需求与 `domain assumption`**：
   - 材料明确写出、有意图背书且未收录的对外可观察要求，一条一项原话摘录附出处。删去表名、字段、格式、选型与做法并标 `……`，仅原文把格式或数值当外部硬要求时保留。
   - 配套外部世界事实附出处。
   - 已有需求片段的归属可能变化时（如 `unformalized` 已落地，或 `code` 成了热点），写出需求 id、逐字片段、现标归属与出处。
3. **候选 hazard 与 `candidate legacy invariant`**（不替 `ssot-judge` 定落点）：
   - 候选 hazard（跨进程交错、崩溃重启失步、晚到或重入、多方并发写 `source-of-truth store` 等）写清**位置**、**一句可证伪陈述**、**信号依据**（locus 类别，或热点文件、修复 commit 短 hash 与主题、issue 编号与故障摘要）、**现有定位手段**。
   - 跨边界共用、需要 `inv`/折叠推导/`law_*` 证伪非法值的 `value algebra` 也列在这里，不为它捏造 C4 元素。
   - `candidate legacy invariant` 写明位置、外部可观察的限制现象与意图缺失依据。
4. **留在代码里的部分**：一句话写明不进前三类的理由。

## ITER-4 交付模板

表名、字段名、DTO/Schema、进度枚举、锁、缓存、重试参数、状态码与调用栈一律不写进报告。前三类均空时，结论写“本次迭代属连接与承诺不变的内部实现演进，SSoT 无需改动”。

```markdown
### 1. 范围与未决问题
- 实读路径、纵切范围、TCB 前提、热点概览：<…>
- 待用户裁决（材料冲突、未覆盖问题、代码已按某 precisification 落地）：<无 / 逐项>

### 2. C4 结构变更
- <无 / 事实 + {skill: ssot-write-level|ssot-write-deploy, target: <视图 id>, reason}>

### 3. 待收需求
- 摘录与 domain assumption：<无 / 原文 + 出处>
- 归属可能变化的片段：<无 / REQ-id + 逐字片段 + 现标归属 + 出处 + {skill: ssot-requirement, target: <REQ-id>, reason}>

### 4. 候选 hazard 与 candidate legacy invariant
- <无 / ITER-3 要求的各要素 + {skill: ssot-judge, target: <位置>, reason}>

### 5. 留在代码里的部分
- <归类与理由，含 TCB>
```
