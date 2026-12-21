---
name: ssot-iterate
description: "日常开发补充 SSoT 或迁移后深入重点区域时使用：派 ssot:hotspot 与 ssot:reader 对照 C4 做 vertical lifecycle slicing，筛出结构变更、待收需求、候选 falsifiable hazard 与 candidate legacy invariant，留实现在代码；只报告不改文件。与 ssot-c4 同读，先读 ssot。"
hide: true
---

# ssot-iterate：日常迭代的增量准入

以 `<design>` 已有 C4 基线为前提，判断局部演进（容器/子系统代码目录、提交/分支改动面或局部设计说明）中什么该进入 SSoT、什么留代码不动；尚无全局 C4 基线时先用 `ssot-migrate`。

| 项 | 内容 |
|---|---|
| Input | `target`（局部代码目录、提交/分支改动面或局部设计说明）；局部材料路径；设计目录路径 |
| Read | `target` 内项目材料及 git 热点统计；`<design>/structure/*.c4`（含 `@<precisification>.c4`）与 `<design>/requirements.md`；本卡、`ssot` 与 `ssot-c4`。严禁读 `theory/`、`contract/`、`behavior/`、`.gen/` |
| Write | 无 |
| Run | `ssot hotspots <局部材料路径>`（由 `ssot:hotspot` 运行）；主会话运行 `git rev-parse HEAD` 与 `ssot changes --base` |
| Output | 本次 `target` 的增量准入报告（含 `candidate legacy invariant` 线索，见 `ITER-4`） |
| Escalate | 局部材料揭示现有 `structure/*.c4` 上层划分（父层容器边界或归属）与实际运行边界失真时，在交付中指明父层视图 id 交 `ssot-write-level` |

> [!WARNING]
> 存量代码仅作挖掘线索而非转译模板，严禁读 `theory/`、`contract/`、`behavior/`、`.gen/`，严禁做模型—代码签名比对或一致性回验；严禁修改任何文件；代码已按某 `precisification` 落地时不替用户选定；`candidate legacy invariant` 严禁私自当成既定需求或私自丢弃；不替 `ssot-judge` 抢先定落点。

## ITER-1 派发与前后变更追踪

1. **记起点**：主会话派发前运行 `git rev-parse HEAD`，记下本次迭代起始提交。
2. **派发勘探**：按 `SSOT-7` 先派 `ssot:hotspot`（范围=局部材料路径），再派 `ssot:reader`（附热点报告；无 `churn-hotspot` 时如实传递，不阻断 `architectural locus` 勘探）。
3. **交接下游与 `resolve`**：按交付末尾 `{skill, target, reason}` 依次接下游 skill；待拍板项交用户；用户在已有 `precisification` 间选定后，按 `READ-5` 由拥有对应文件的写作 skill 执行 `resolve`。
4. **收口变更追踪**：下游切片全部交付后，运行 `ssot changes <design> --base <起始提交>`（`CLI-4`），按 11 项英文 `ChangeKind` 分流重查（本次未审切片按 `sequential dispatch` 交对应 verify skill）：
   - `equivalent`、`sampled-equivalent`、`precisification-resolved`、`added` 不重查；`refinement` 重查 `spec.loose` 的 `non-uniqueness witness pair`（`RAT-2`）。
   - `weakening`、`incomparable`、`breaking`、`inconclusive`、`removed`：重审 `CLI-4` 所列受影响 VDM 与 `behavior` 模块。
   - `precisification-added`（`CLI-4` 不列受影响项）：在新 `precisification` 下（`--precisification <name>` / `--prec <name>`）重审该变体文件所属切片及直接/传递依赖它的下游切片。
5. **出站呈现送审**：重查通过且形式改动已提交后，由主会话按 `SSOT-7` 派发 `ssot:presenter`（按 `ssot-present`）同步 `annotation overlay`（`explain/`）并以起始提交为 `--base` 运行 `ssot diff --base <起始提交>` 生成 `visual semantic diff`，随后附页面链接与受影响视图路由回复用户（本卡严禁运行 `ssot explain write/prune` 或 `ssot diff`）。

## ITER-2 勘探过滤准则

本节与 `ITER-3` 写给 `ssot:reader`（结合 `ssot:hotspot` 溯源结果）：

- **存量代码仅作线索，禁转译与一致性回验**：严禁将源码当规格转译模板，严禁做模型—代码签名比对或一致性回验；不读 `theory/`、`contract/`、`behavior/`、`.gen/`，已有模块仅在出现新需求（交 `ssot-requirement`）或新 `falsifiable hazard` 与双信号依据（交 `ssot-judge`）时由下游决定更新。
- **`vertical lifecycle slicing` 与 `trusted computing base (TCB)`**：按单一完整生命周期（创建→推进→异常/故障→收束）或正交控制面做 `vertical lifecycle slicing`，确保切片后续能在纯模型内自足闭环；将本次不怀疑内部正确性的底层设施（互斥锁、底层共识、密码原语、传输通道）归入 `trusted computing base (TCB)`，不展开其内部协议或代码实现。
- **`SuD scoping` 与防 `unexpanded monolith black-box`**：当 `target` 指向承载主体核心 `architectural locus` 的单进程单体主 `container` 时，须将主体原生核心与可选外挂扩展分立主次（防 `scope inversion`），并将非风险外围（解析、优化、执行算子、加载外壳）合并为少数粗粒度 `component` 停在 C4（不按目录 1:1 切框、不标 `#contract`），严禁把单体主容器留作 `unexpanded monolith black-box` 而仅给外围或外挂 `store` 建契约。
- **`information hiding` 滤纯内部改动**：元素对外连接、操作承诺结果关系与数据 `inv` 未变时，内部换算法、改表字段、拆合内部类函数、增删锁/缓存/重试策略一律留代码，SSoT 不动。
- **`dual-signal triage` 区分真隐患与空想**：不对普通代码凭空猜并发；结合 `churn-hotspot` 与三类 `architectural locus`（`source-of-truth store`、跨模块 `value algebra`、`fault/concurrency boundary`）识别真正边界隐患，剔除 `feature-churn false positive`。
- **`defense-stripping` 还原边界错误**：代码或热点 commit 靠锁、状态枚举、轮询或补偿任务防御的问题，执行 `defense-stripping`，不把机制带进报告，还原为“拿掉防御后连接上会观察到什么错误结果”。
- **`mechanism-boundary mode` 补充**（仅用户显式选用 `C4-8` 时适用）：在不泄露 CRUD/DTO/锁实现与调用栈的前提下，提炼宿主类型与静态门禁基座、跨进程信任通道与降级边界、并发与长短生命周期进程边界，以及供 `ssot-write-level` 落位 `metadata codeRef` 的源码路径映射（不写入职责描述）。

## ITER-3 `4-way triage` 增量分流

按 `ssot` 与 `ssot-c4` 准则，将本次 `target` 的内容对照 `<design>/structure/*.c4` 与 `<design>/requirements.md` 分流进 4 类（空项写“无”）。结构存在 `@<precisification>.c4` 时（`READ-2`），逐 `precisification` 对照，仅关部分者标明名称；代码已按某 `precisification` 落地时不替用户选定，列入交付第 1 项交用户拍板。

1. **C4 结构变更（交 `ssot-write-level` / `ssot-write-deploy`）**：
   - 新增、删除或调整职责/关系的 `actor`、`#external` 外部系统、`container`、`store`、跨元素调用（`->`）或部署节点；
   - 或已有 `container` 内部复杂到须看清功能块划分（尤指承载主体 `architectural locus` 或挂载可选扩展的单体主 `container`，须展开一层粗粒度 `component` 分清主体核心、合并外围与可选扩展主次边界以防 `unexpanded monolith black-box`；常规容器默认不拆 `component`；此处不标 `#contract`）；
   - 每项标明归属视图 id（或需新建视图的父元素 fqn）。
2. **新增系统级需求与 `domain assumption`（交 `ssot-requirement`）**：
   - 材料明确写出、`requirements.md` 未收录且具明确意图背书的对外可观察要求：一条一项原话摘录附出处；删去夹带的表名、字段、格式、技术选型与具体做法并标 `……`（仅原文把格式/数值当外部硬要求时保留）；
   - 配套外部世界事实（`domain assumption`，附出处，不冒充系统 `inv`）；已收录需求不再摘录；外部可观察但疑似源于性能优化、历史兼容或缺失意图背书的硬限制不得冒充既定需求，归入下类 `candidate legacy invariant`；
   - 材料使已有需求某片段可能变更 `allocation target` 时（如 `unformalized` 已落地或 `code` 成 `churn-hotspot`），写出需求 id、逐字片段、现标 `allocation target` 与出处，交 `ssot-requirement` 重判。
3. **新增候选 `falsifiable hazard`、`dual-signal triage` 溯源与 `candidate legacy invariant`（交 `ssot-judge`）**：
   - **候选 `falsifiable hazard`**：命中三类 `architectural locus` 或 `churn-hotspot` 的跨进程交错、崩溃重启失步、晚到/重入、多方并发写 `source-of-truth store`，或跨边界共用、需 `inv`/折叠推导/`law_*` 证伪非法值的 `value algebra`；不为 `value algebra` 捏造 C4 元素；不替 `ssot-judge` 抢先定落点；按 `vertical lifecycle slicing` 切分并标明归入 `TCB` 的前提。
   - 每项写清四要素：**位置**（fqn、两端连接或共享 `value algebra` 及涉及 fqn）、**`falsifiable hazard`**（一句可证伪陈述）、**`dual-signal triage` 依据**（`architectural locus` 类别，或热点文件、修复 commit 短 hash 与主题、关联 issue `#编号` 与故障摘要；禁带表字段/锁/状态码/调用栈）、**现有定位手段**（C4 与常规编译能否定位）。
   - **`candidate legacy invariant`**：外部可观察但疑似源于性能优化、资源折衷、历史兼容或缺失意图背书的硬限制，单独标出交 `ssot-judge` 输出 `invariant classification sheet`，严禁写死或私删；每项写明**位置**、**外部可观察限制现象**及**疑似 `accidental invariant` / 意图缺失依据**。
4. **留在代码里的实现部分（SSoT 不动）**：
   - 列出连接与承诺未变的内部重构、归入 `TCB` 的底层设施、标准 CRUD、普通业务规则、表字段/普通 DTO/工具库改动、状态机进度枚举、锁/缓存/重试调整及 `feature-churn false positive`，一句话写明不进前三类理由。

## ITER-4 交付模板

不写任何文件。前三类均为空时，结论写明“本次迭代属连接与承诺不变的内部实现演进，SSoT 无需改动”。交付前逐项勾选：

- [ ] 已按单一生命周期或正交控制面做 `vertical lifecycle slicing` 并划清 `TCB`，结合 `dual-signal triage` 区分真隐患与 `feature-churn false positive`
- [ ] 未读 `theory/`、`contract/`、`behavior/`、`.gen/`，未做源码转译或模型—代码一致性回验，未替 `ssot-judge` 抢先定落点
- [ ] `candidate legacy invariant` 已单列交 `ssot-judge`，未私自写死或丢弃
- [ ] 表字段、DTO/Schema、状态机进度枚举、锁/缓存/重试参数、状态码与调用栈已全部拦下，未创建或修改任何设计文件

```markdown
### 1. 勘探范围与未决问题
- 实读路径、vertical lifecycle slicing、TCB 与 dual-signal triage 概览：<路径、纵切范围、TCB 前提与热点概览>
- 待用户裁决（`human-decision`：材料冲突或未覆盖问题、含代码已落地的 precisification）：<无 / 逐项列出>

### 2. C4 结构变更
- <无 / 逐项事实 + {skill: ssot-write-level|ssot-write-deploy, target: <视图 id>, reason: <…>}>

### 3. 待收需求与 Domain Assumption
- 新增需求摘录与 domain assumption：<无 / 逐条原文摘录 + 出处 + 配套 domain assumption，交 ssot-requirement>
- Allocation target 可能变化的已有需求片段：<无 / REQ-id + 逐字片段 + 现标 allocation target + 出处，交 ssot-requirement>

### 4. 候选 Falsifiable Hazard、Dual-Signal Triage 与 Candidate Legacy Invariant
- 候选 falsifiable hazard：<无 / 位置 + 纵切与 TCB + falsifiable hazard + dual-signal triage 依据 + 现有定位手段 + {skill: ssot-judge, target: <位置>, reason: <…>}>
- Candidate legacy invariant：<无 / 位置 + 外部可观察限制 + 疑似折衷/兼容/意图缺失依据 + {skill: ssot-judge, target: <位置>, reason: <…>}>

### 5. 留在代码里的实现部分
- <归类说明（含 TCB）与不进前三类理由；前三类均空时写“本次迭代属连接与承诺不变的内部实现演进，SSoT 无需改动”>
```
