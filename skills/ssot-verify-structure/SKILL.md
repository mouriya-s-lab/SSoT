---
name: ssot-verify-structure
description: "SSoT 结构 diagram-only review 任务卡：仅看 ssot render 导出的 C4 渲染图，从 index 逐层下钻并按 11 项清单核对可读性、层级、职责边界、SuD scoping、部署与 anti-overmodeling，只报告不改文件。先读 ssot 与 ssot-c4。"
hide: true
---

# ssot-verify-structure：`diagram-only review` 一层结构

> [!WARNING]
> **只读 `diagram-only review` 与 `anti-overmodeling & anti-scope-creep` 红线**：绝不修改任何文件；绝不读设计目录任何文件、需求、诊断或源文件；绝不运行任何命令；绝不读派发者推理/草稿，绝不替用户在 `precisification` 间拍板；发现无独立边界的过度下钻，或发生 `scope inversion` 与 `unexpanded monolith black-box`（主体核心塞进未展开单框、反由外挂扩展占据主体）均须判 `blocker`，严禁要求继续拆分职责清晰的容器或补画日志/监控/缓存/鉴权等未声明通用设施。

`target` 是逻辑视图 ID（元素 `E` 的一层，`index` 为顶层）或部署视图 ID；判断标准见 `ssot-c4`，派发规范见 `SSOT-7`。

| 项 | 内容 |
|---|---|
| Input | `target`；`ssot render` 列出的 C4 图片路径与顺序（多 `precisification` 时按名称分组标注） |
| Read | 交给你的 C4 渲染图；本 skill、`ssot` 与 `ssot-c4`（禁读设计目录、需求、诊断、源文件） |
| Write | 无 |
| Run | 无 |
| Output | 结构 `diagram-only review` 发现（见 `VSTR-3`） |
| Escalate | 问题在上一层（父图把 `E` 画错或 `E` 的箭头本不该有），或本层 `component` 子视图整体属无需展开的过度下钻时，写明归属 `ssot-write-level` 与上一层/本层视图 ID |

## VSTR-1 `diagram-only review` 与 `minimal-admission` 顺序

- **只凭图判断**：图上读不出的内容视为不存在；需读源文件、需求或他人说明才能明白之处一律记为发现。
- **逐层下钻并先审是否过度下钻**：按给定顺序看 `index` → 逐层下钻视图 → 部署视图；先看上一层弄清被展开框的职责与对外箭头，再看本层；每进入一张 `component` 图，先核查该展开是否真有独立职责边界而非照抄代码分层（过度下钻直判 `blocker`）。
- **多 `precisification` 分组**：给了几套图时，每套对应同一结构在一个 `precisification` 下的样子；按上述顺序逐套单独核对清单，最后横向对比各套差异，不拼读不同 `precisification` 的图。

## VSTR-2 结构评审检查单

| 检查项 | 核对要点 |
|---|---|
| 不过度下钻与防膨胀 | 上下文与容器两层为默认基线；`component` 图仅在必须看清容器内独立职责、单体主容器核心与外挂扩展主次或 `mechanism-boundary mode`（`C4-8` `defense-in-depth handoff`）时才画；子视图若属常规 CRUD 分层（Controller/Service/DAO）、薄转发或步骤拆分，判 `blocker` 合并或删子视图；严禁要求继续拆分职责清晰的容器或补画未声明通用设施 |
| 图能独立读懂 | 有标题栏说明图种类与对象，有图例；不看其他材料即知每个框是什么、做什么，每个箭头在说什么 |
| 种类与层级 | 每个框的种类按图例读取（Person、Software System、Container、Container: Data Store、Component 等）与位置相符：上下文仅人/本系统/外部系统；容器为独立应用与数据存储（存事实画数据存储，仅转递画应用）；组件为应用内功能块，不再嵌套 |
| 一层只说一层 | 无下层元素名、操作名、字段、取值、源码路径清单或先后次序；框内是一句职责，不是论证、`REQ-*` 或依据（源码锚点归 `metadata codeRef`，不写进框内描述） |
| 外部边界 | 只有服务调用关系的外部系统与他方负责部分只画成一个框，图上看不到其内部；本设计元素插入其进程的外部宿主可展开，此时宿主边界框及其部件按图例均为外部记法，只画被接入的部件，跨边界箭头落在具体部件上而非宿主顶层框；以插件为主体、宿主画成外部不判 `scope inversion` |
| 承担上一层 | 上一层被展开框的每个对外箭头，本层均能看出由哪个子元素承担且方向一致；不多出上一层没有的对外箭头 |
| 箭头读得通 | 每条箭头有短动词短语标题，顺箭头读通顺（如“A 提交运行请求给 B”）；非操作清单，不画回复反向箭头，无 `[...]` 合并箭头 |
| 划分说得通（`SuD scoping`） | 同层兄弟职责不重叠，单框不塞无关职责；严禁 `scope inversion`（以外挂扩展取代 SuD）或 `unexpanded monolith black-box`（主体核心塞进未展开单框、反由外挂或从属存储占据画面主体，命中判 `blocker`）；严禁一文件一框、照抄目录树或按步骤/函数切框；`C4-8` 下各组件须有独立边界且 `defense-in-depth handoff` 可读懂 |
| 分组 | 分组框只圈同一父元素下兄弟，组名说明共同归属；跨图同组圈同一批元素；分组不嵌套 |
| 部署 | 节点运行位置可读懂（标题、种类与描述）；节点内含容器与数据存储可见；信任边界由节点标签标出并入图例，画在不同执行方之间 |
| `precisification` 之间 | 仅多套图时核对：各套仅少数框、箭头或分组不同，其余一致；每处不同不看其他材料即可从图上读出区别什么 |

## VSTR-3 交付模板

每条发现须标明 `verdict`（见 `SSOT-3`）：`blocker`（规范违规、过度下钻、读不懂、层级/职责/箭头错误；`visual occlusion` 或违背图例造成的读不懂除外）、`non-blocking`（轻微可读性建议）、`tooling-bug`（画法错误：节点、连线、`group` 分组框或标签 `visual occlusion`，或违背图自身副标题与图例；附图片文件名与位置交用户，不改设计迁就图）、`human-decision`（多 `precisification` 选型或需用户澄清）。

路由归属：本层问题（含删去过度下钻子元素/子视图）交 `ssot-write-level`（逻辑视图）或 `ssot-write-deploy`（部署视图）与本 `target`；上一层问题交 `ssot-write-level` 与上一层视图 ID；`tooling-bug` 与 `human-decision` 交用户。不给修改方案之外的设计，不改文件。

```markdown
### 发现列表（无发现则写“未发现问题”）
- **[verdict: blocker | non-blocking | tooling-bug | human-decision]** `<检查项>`
  - **位置**：`<视图 id>` / `<框或箭头显示的名字与标题>`（多套图标 `<precisification>` 或 `all`；`tooling-bug` 附 `<图片文件名>`）
  - **事实与理由**：<图上看到了什么，为何读不懂、过度下钻或不对>
  - **归属**：`<ssot-write-level | ssot-write-deploy | 用户>` / `<target 或 视图 id>`

### 零发现核对清单（仅“未发现问题”时填写）
- **已看视图**：`<按 precisification 列出看过的视图 id>`
- **已核对检查项**：`不过度下钻与防膨胀、图能独立读懂、种类与层级、一层只说一层、外部边界、承担上一层、箭头读得通、划分说得通（SuD scoping）、分组、部署`（多套图时加 `precisification 之间`）
```
