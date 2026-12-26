# Forge：面向渐进式形式化方法教学的工具、语言层级与规格测试体系

> 作者：Tim Nelson, Ben Greenman, Siddhartha Prasad, Tristan Dyer, Ethan Bove, Qianfan Chen, Charles Cutting, Thomas Del Vecchio, Sidney LeVine, Julianne Rudner, Ben Ryjikov, Alexander Varga, Andrew Wagner, Luke West, Shriram Krishnamurthi
> 出处：*Proceedings of the ACM on Programming Languages (PACMPL)*, Vol. 8, Issue OOPSLA1, Article 116, April 2024, pp. 116:1–116:29, DOI: `10.1145/3649833`
> 类型：中文精读整理（原文版权归原作者/出版方所有）

这篇整理自布朗大学 Tim Nelson、Shriram Krishnamurthi 与 Ben Greenman 等 15 位作者发表于 OOPSLA 2024 的系统设计论文《Forge: A Tool and Language for Teaching Formal Methods》。论文凝结了团队在布朗大学 *Logic for Systems*（L4S）课程中十余年使用 Alloy 教授轻量级形式化方法（2013 年起用 Alloy，2019 年迁至 Forge，2021–2022 年陆续引入语言层级、时序算子与自定义可视化）的实战教训与大规模实证评估。Alloy 虽以类 Java 语法、一键 SAT 求解与默认图可视化著称，但长期课堂观察暴露了三大顽疾：一是关系语义与聪明语法糖让初学者防不胜防；二是通用有向图可视化在复杂模型上形同“信息灾难”甚至产生误导；三是测试支持薄弱且难以衔接程序员已有的单元测试直觉。Forge 构建在 Racket 语言平台、Pardinus 求解器与 Sterling 可视化器之上，围绕**语言层级（Language Levels）**、**领域自定义可视化（Custom Visualization）**与**一等公民测试原语（Testing Constructs）**三项创新重构了轻量级建模体验。本文回答四个具体问题：Alloy 的哪些语言与测试设计在实践中制造了隐蔽陷阱；Forge 如何以“认识论封闭”的三级语言层逐步释放表达力并刻意剔除全局 `fact`；Forge 的示例、蕴含方向断言、测试块及 Wheat 隐藏参考模型如何构成从单元测试到性质验证的阶梯；以及两年课堂定量与定性评估揭示了哪些成功经验与残余摩擦。

## 一、渐进式形式化方法理念与对 Alloy 的三点批判

Forge 面向的并非立志成为形式化专家的少数人，而是未来要去构建分布式系统、安全协议与基础设施的广大普通软件工程师（课程唯一先修要求仅为入门编程，甚至不要求离散数学）。为此作者提出**渐进式形式化方法（Gradual FM）**的四条原则：以工具而非纸笔教学、拥抱轻量级有界分析（找 bug 而非证明无 bug）、面向具体系统建模、积极复用程序员既有的编程与单元测试直觉。

基于这一立场，论文首先对 Alloy 提出了三类精准批判：

1. **函数直觉与“万物皆集合/关系”的冲突及隐蔽语法糖**：
   - Alloy 把关系连接（join）写成点号 `.`，表面像面向对象字段访问，却允许反向连接如 `mother.Ani = Barbara`，且允许单对象与集合直接判等（`p.friends = p.father`）。
   - **非组合式语法糖**：如 `keys in Room lone -> Key` 中，`lone` 看似修饰叉积 `->`，实则修饰外层 `in`；单独拆出子表达式 `Room lone -> Key` 时 `lone` 毫无语义作用。
   - **高阶量词陷阱**：Alloy 的 `no`、`one` 等简写量词不满足基本量词的分配律或嵌套等价律，例如 `no x, y: A | ...`（不存在满足条件的序对）绝不等价于 `no x: A | no y: A | ...`。
2. **默认图可视化的认知灾难**：
   - 在密码学协议中，默认图（即便开启投影与 magic layout）塞满无关中间项，远不如“Alice-and-Bob”时序消息图清晰；
   - 在过河谜题中，通用力导向布局把同岸实体画得老远、把对岸实体画在一起，甚至造成空间错觉；
   - 在 Pamela Zave 提出的多定义网络可达性模型中，三元组 `(hdr, src, dst)` 被默认画成“头标指向终点、真起点变成边标签”，连 Alloy 专家本人都坦言“从不用默认可视化，只能手画图调试”。
3. **测试原语的语义过载与表达缺口**：
   - Alloy 6.1.0 中 `expect 1` / `expect 0` 竟然同时承担两项职责——既标记可满足性预期，又暗中开关对称性破缺（`expect 1` 关闭、`expect 0` 开启），把一条 `run` 改成测试反而会改变求解输出；
   - Alloy 无法在单文件内按测试套件分组执行，也没有轻量语法定义局部具名实例（全局 `one sig` 会污染同文件其他测试，局部 `some disj` 既繁琐又拖慢求解）；
   - 更无法把用户写的测试针对隐藏的已知正确参考规格（**Wheat**）运行以提前暴露需求理解偏差。

## 二、认识论封闭的三级语言层（Language Levels）

借鉴 *How to Design Programs* 在 DrRacket 中的语言层级思想，Forge 不是只给初学者划定“自觉遵守的语法子集”，而是把不同阶段实现为彼此独立的 `#lang` 语言，确保**认识论封闭（epistemic closure）**——所有报错信息、检查器与语义反馈都严格限制在当前层级已引入的概念之内（例如误写 `Ani.population` 时，第一层直接报错“sig 没有该字段”，而绝不吐出令人困惑的“关系 join 恒为空集”）。

| 语言特性 | Froglet（第 1 层） | Relational Forge（第 2 层） | Temporal Forge（第 3 层） | Alloy 6 |
|---|---|---|---|---|
| 偏函数字段（`pfunc`）、`some`/`all` 量词 | 支持 | 支持 | 支持 | 支持 |
| 专属结构化测试构造（`example`、`assert` 等） | 支持 | 支持 | 支持（不含 `example`） | 不支持 |
| 任意关系字段与集合/关系算子（`+`、`^`、`~` 等） | 禁用 | 支持 | 支持 | 支持 |
| `one`、`lone`、`no` 简写量词 | 禁用 | 支持 | 支持 | 支持 |
| 依托 Racket `#lang forge/core` 的可脚本化能力 | 禁用 | 支持 | 支持 | 不支持 |
| LTL 时序算子、`' ` 下一状态与无限套索迹 | 禁用 | 禁用 | 支持 | 支持 |
| 非组合式简写（如 `A lone -> B`） | **彻底移除** | **彻底移除** | **彻底移除** | 支持 |
| **全局约束（`fact`）与签名附带约束** | **彻底移除** | **彻底移除** | **彻底移除** | 支持 |

尤为值得关注的是最后一行：**Forge 全系列语言层刻意移除了 Alloy 的全局 `fact` 与签名内联约束**。所有限制都必须写成具名谓词并在分析命令中显式引用，从语言设计源头杜绝了隐式全局公理静默剪死状态空间的风险。三层演进职责明确：
- **Froglet**：限制为偏函数（`pfunc`）与单元素字段访问，提供内置 `reachable` 辅助谓词避免过早引入传递闭包，迫使建模者先扎实掌握一阶量词；
- **Relational Forge**：在遇到加权图等需要多元关系的场景后引入集合与关系代数，并开放底层 Racket 宏与脚本能力（可用于计数实例或反例引导合成）；
- **Temporal Forge**：基于 Pardinus 引入 Alloy 6 风格的 LTL 时序算子与 `var` 状态字段，在建模者已熟悉关系逻辑后再单独面对无限套索迹（lasso traces）与死锁表达等难点。

## 三、面向规格自检的一等公民测试原语与 Wheat 机制

Forge 把软件工程里的单元测试思维正式纳入形式化建模语言，设计了四类职责分明的测试构造（论文 Sec. 5.2, Fig. 7）：

```forge
inst wellformed_instance {
  Board = `Board0
  Player = `X + `O
  X = `X
  O = `O
  `Board0.board = (1, 1) -> `X + (1, 2) -> `O
}
example moveMiddleFirst is { wellformed } for wellformed_instance
test expect { { someMoveTaken } for wellformed_instance is sat }
test suite for winning {
  assert fullFirstRow is sufficient for winning for 1 Board
  assert someMoveTaken is necessary for winning for 1 Board
}
```

1. **具体实例测试（`example` + `inst` 部分实例）**：对应单元测试，检查某具体对象图是否满足（或不满足）指定谓词（“我认为这应该合法/非法，我的模型同意吗？”）。底层经由部分实例上下界直接传入求解器，性能远胜 `some disj` 编码（但也因 Pardinus 当前的上下界作用于全迹而非单步状态，论文版本中 `example` 暂未支持 Temporal Forge）。
2. **定向蕴含断言（`assert ... is sufficient for ...` 与 `assert ... is necessary for ...`）**：对应性质测试，刻意将断言语法收窄为两类清晰的蕴含方向，强迫建模者显式区分**充分条件**（$A \Rightarrow B$，例如“第一行填满足以获胜”）与**必要条件**（$B \Rightarrow A$，例如“至少落子一步是获胜的必要前提”），直接堵死逻辑方向写反的经典错误。
3. **通用测试块（`test expect`）**：检查任意命令的可满足性（`is sat` / `is unsat` / `is theorem`），专门覆盖蕴含断言无法表达的**非空转（non-vacuity）自检**（例如“我的状态转移系统到底能不能跑起来？”；在 Forge 后续版本语言文档中，断言家族亦进一步配齐了 `is consistent with` 原语以直接陈述两个谓词的联合可满足性）。
4. **具名测试套件（`test suite for <pred>`）**：在单文件内按目标谓词分组组织并局部运行测试；若套件内的测试压根未引用所声明的 `<pred>`，Forge 还会主动发出告警。

**提前测试与 Wheat（隐藏已知正确规格）**：借鉴编程教学系统 Examplar 的 Wheat（正确实现）与 Chaff（含细微缺陷实现）机制，Forge 允许在建模者动笔写模型之前，先把自己编写的 `example`、`test expect` 与 `assert` 跑在隐藏的已知正确参考模型（Wheat）上。若某条测试与 Wheat 产生分歧，Forge 立即返回一个具体反例实例揭示理解偏差。论文注脚 3 特别说明：尽管团队沿用了 Wheat/Chaff 术语，但在 L4S 课程实证中**只向学生部署了单一 Wheat（未引入 Chaff）**——因为相比命令式程序，抽象规格受实现细节干扰较小；不过实证也敏锐地暴露出单一 Wheat 的潜在风险。

## 四、两年课堂实证评估（2022–2023）的核心发现

作者基于 2022 春季（92 人）与 2023 春季（64 人）两学期的作业、期中/期末自由选题项目与多轮问卷，从三个维度给出了扎实的定量与定性证据：

### 1. 语言层级评估（Sec. 7.1）

- **低层级表达力足够广**：两年共 77 个自由选题期中项目中，**59 个（约 77%）完全用 Froglet 完成**（覆盖棋类游戏、化学反应、数据结构与算法等）；仅加权图算法（如 Dijkstra）等少数主题需要提前切换 Relational Forge。期末项目中，Relational Forge（26/59，44%）与 Temporal Forge（26/59，44%）平分秋色。
- **跨层级迁移的认知断层**：从 Froglet 升入 Relational Forge 时，大量学生强烈希望保持类型严格性并偏好“响亮报错而非静默 unsat”（56% in 2022、33% in 2023 呼吁对单元素与集合混用报类型错；27%/10% 强烈抵触反向 join）。升入 Temporal Forge 后，学生虽盛赞无需手工维护 `State` 签名，却普遍困惑于无限套索迹如何表达死锁，以及下一状态撇号 `'` 的作用范围（例如惊讶于 `Person'.Name != Person.Name'`），甚至把时序算子当成先求布尔值再传参的函数调用。

### 2. 自定义可视化评估（Sec. 7.2）

2023 年在非强制要求下，26 个期末项目中有 **18 个主动编写了自定义可视化**（D3FX 辅助库、原生 D3 与 div-based 各 6 组；如 Rust 生命周期借用模型团队直言“没有自定义可视化我们根本做不出来”）。同时，消费者反馈揭示了一条极具普遍性的警示——**可视化脚本必须对“有 bug 的模型”具备鲁棒性**：助教按正确参考模型写的过河可视化脚本，在套用到学生尚未修好的半成品模型（如空船过河）上时，画出了方向错乱的箭头，反而误导了调试。编写者的首要障碍则是时间成本（21/85 反馈）与 JavaScript 调试门槛。

### 3. 测试原语与 Wheat 评估（Sec. 7.3）

- **Wheat 广泛启用但可能意外过约束**：在 `river`（过河谜题）与 `memory`（内存管理）两次作业中，约 **90%** 的提交引用了 Wheat，选择加入遥测的不到 20 名学生就产生了 760 次（`river`）与 1,168 次（`memory`）与 Wheat 冲突的试探运行（从早期以 `example` 为主转向后期 `memory` 上 77% 为 `assert`）。更有趣的是，学生在允许质疑 Wheat 的反馈通道中精准揪出了助教 Wheat 自身的瑕疵（例如获胜条件本来只取决于人过河，助教 Wheat 却多约束了手电筒位置，反证了“单一参考模型本身也可能过约束”）。
- **测试构造的自发采用分化（Fig. 12）**：在无强制要求的期中/期末自由项目里，超过半数小组广泛自发使用了 `test expect`（19/32 期中，20/26 期末，中位数 6–8 条），`example` 在期中很常见（30/32），但 `is necessary for` 与 `is sufficient for` 几乎无人自发使用（期中 2/32 与 0/32，期末 2/26 与 0/26）——作者反思称，仅提供测试语法不够，还必须辅以结构化的“建模测试方法论（testing recipe）”和图形化实例编辑器。

## 五、对规格自检闭环与人机审核单的方法论启示

Forge 虽以教学工具面世，其沉淀的语言防呆与结构化自检机制对工业级与 AI 辅助规格工程具有极强迁移价值：

1. **废除隐式全局 `fact`，把一切前提显式化与可开关化**：Forge 全层级砍掉全局 `fact` 的决定与 Hillel Wayne 的警示不谋而合——一旦前提写成具名谓词，非空转检查（`is sat` / `is consistent with`）与反向冲击测试才能按需组合。
2. **用“非空转 + 双向蕴含 + 具体正反实例”构成候选不变量审核卡片**：评估单条待审候选不变量时，可照搬 Forge 的检验原语拆分四项核查：① **非空转一致性见证**（前件与不变量联合可满足）；② **充分性 vs. 必要性核对**（明确它究竟是推导前提还是必然推论，严防蕴含写反）；③ **最小正反实例对**（一条被放行的预期合法场景 + 一条被精准拦下的非法场景，借鉴 Wheat/Chaff 区分思想）；④ **领域化呈现且对异常态鲁棒**（以人类秒懂的领域视图而非原始图/公式呈现反例，并确保异常违例态不被可视化脚本静默吞掉或歪曲）。
3. **警惕把单一“标准答案”神圣化**：Forge 课堂上学生反杀助教 Wheat 的经历说明，在规格消歧中不应把某个先验候选当作唯一真理，而应把分歧实例当作校准问题边界的共同证据。
