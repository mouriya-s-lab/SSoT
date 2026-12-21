# “为何在此”与“为何不在”的力量：用溯源丰富场景探索（Amalgam）

> 作者：Tim Nelson, Natasha Danas, Daniel J. Dougherty, Shriram Krishnamurthi
> 出处：*Proceedings of the 2017 11th Joint Meeting on Foundations of Software Engineering (ESEC/FSE 2017)*, Best Paper Award, pp. 106–116, DOI: `10.1145/3106237.3106272`
> 类型：中文精读整理（原文版权归原作者/出版方所有）

这篇整理自 Tim Nelson、Natasha Danas、Daniel J. Dougherty 与 Shriram Krishnamurthi 发表于 ESEC/FSE 2017 并获最佳论文奖的代表作《The Power of "Why" and "Why Not": Enriching Scenario Exploration with Provenance》。像 Alloy Analyzer 这类场景发现器（scenario-finder / model-finder）能为形式化规格自动生成满足约束的具体实例，已被广泛用于软件设计探索、UML 语义差分、防火墙策略与网络协议分析。但论文一针见血地指出了“只看实例流（stream of scenarios）”的根本盲区：**单个具体场景只能告诉你“什么情况是可能的”，却无法告诉你“其中哪些事实是规格强迫必须如此的，哪些又仅仅是求解器在欠约束自由度里随手挑出来的值”**。为此，作者建立了场景发现中的**局部必然性（Local Necessity）**与**溯源（Provenance）**形式化理论，并在 Alloy 4.2 上实现了即插即用的扩展工具 **Amalgam**。本文回答四个具体问题：如何在一个具体场景上无歧义地形式化“Why（为何存在）”与“Why Not（为何不存在）”；为什么一个事实可能拥有零条、一条或多条独立溯源解释；Amalgam 如何通过去糖化与递归归因函数 $Y(\cdot)$ 计算结构化溯源与字面量溯源；以及这一方法在 22 个真实与教学规格上的性能、解释复杂度和固有局限。

## 一、只看实例流的三大盲区：从无向着色树说起

论文以改编自 Daniel Jackson 教材的无向着色树规格作为贯穿示例：节点 `Node` 具有邻居关系 `neighbors`（对称且反自反）与单色属性 `color`（`Red` 或 `Blue`），另有全局连通约束 `graphIsConnected` 与无环约束 `treeAcyclic`（删去任一边则端点不再连通）。围绕这一简洁规格，作者展示了仅靠传统实例浏览难以察觉的三类困境：

1. **欠约束（Underconstraint）被实例顺序掩埋**：若建模者漏写了反自反约束 `no iden & neighbors`，规格实际允许自环。然而 SAT 求解器吐出的前几个实例完全可能是干净的无环树，用户在看到反例之前早就停止翻页了。但在 Amalgam 中，哪怕面对一个看似合法的单节点树，工具也会直接标出“缺失自环 `Node$0->Node$0` **并非局部必然**”——用户可以当场点击增强（augment）把自环加进当前场景，立刻得到违背直觉的反例。
2. **可满足规格中的隐蔽过约束（Overconstraint）**：反过来，假如我们**有意**允许树节点带自环而删去反自反约束，结果却发现所有超过 1 个节点的树仍然不允许自环！罪魁祸首藏在 `treeAcyclic` 里：它隐含假定了 `n1 != n2`，对 `n1 = n2` 实例化时会强行禁止自环。Alloy 自带的**不可满足核（unsat core）**对此完全无能为力，因为整个规格依然是可满足的（单节点带自环依然有解）。而 Amalgam 只要看第一个 2 节点实例，就能指出“无自环”是局部必然的，并一步步高亮出导致自环被禁的具体子公式与变量绑定。
3. **多重解释并存（Multiple Explanations）**：若再加入“叶节点为蓝色、内部节点为红色”的规则，在 2 节点树中追问“为什么 `Node$0` 是蓝色”，实际存在两条彼此独立的合法原因：其一，签名声明要求每个节点恰好有一种颜色，因此不能仅删去蓝色而不改动别处；其二，着色规则因 `Node$0` 仅有一个邻居而强迫其为蓝色。不同场景下用户需要的是不同解释，因此工具必须生成**溯源集合**而非随意挑一条。

## 二、形式化基础：局部必然性与溯源

将规格抽象为有限关系语言 $L$ 上的理论 $T$，将有界场景发现问题表示为五元组 $(L, T, U, LB, UB)$，其中 $U$ 为有限论域，$LB(R) \subseteq R^M \subseteq UB(R)$ 给出各关系 $R$ 的上下界。在论域 $U$ 与上下界固定后，所有元组归属 $t \in R$ 与否定 $t \notin R$ 构成**字面量（literal）**，模型 $M$ 中所有为真的字面量集合记作其**图（diagram）** $\Delta(M)$。蕴含关系 $\models_U$ 均限定在遵守 $U, LB, UB$ 的模型范围内。

### 1. $L$-替代模型与局部必然性

> **定义（$L$-替代模型与局部必然性）**：设字面量 $L$ 在 $M \models T$ 中为真。将 $M$ 中仅翻转 $L$ 真值得到的同论域结构记为 **$L$-替代模型 $M_L$**，其图为 $\Delta(M_L) = (\Delta(M) \setminus \{L\}) \cup \{\neg L\}$。若 $M_L \not\models T$，则称 $L$ 在 $M$ 中关于理论 $T$ 是**局部必然的（locally necessary）**。

这一定义精确地区分了三种模态状态：
- **全局逻辑推论**：$T \models_U L$（在一切模型中都必然成立）；
- **局部必然（有原因）**：$T \not\models_U L$ 但 $M_L \not\models T$——在当前场景其余事实不变的上下文中，$L$ 无法被单独撤销而不破坏规格；
- **非局部必然（无原因 / 建模自由）**：$M_L \models T$——规格并未强迫 $L$，翻转它依然得到合法模型，它只是求解器在欠约束空间中的自由选择。

论文证明了等价刻画定理（Theorem 3.4）：$L$ 在 $M$ 中关于 $T$ 局部必然，当且仅当 $T \cup (\Delta(M) \setminus \{L\}) \models_U L$。

### 2. 溯源（Provenance）的严格定义

> **定义（溯源，Definition 3.5）**：给定 $M \models T$ 与 $L \in \Delta(M)$，称一组闭公式 $\{\alpha_1, \dots, \alpha_n\}$（$n \ge 0$）是 $L$ 在 $M$ 中关于 $T$ 的一条**溯源**，若满足：
> 1. 每条 $\alpha_i$ 在 **$M$ 与 $M_L$ 中均为真**；
> 2. $T \cup \{\alpha_1, \dots, \alpha_n\} \models_U L$。

条件（1）的设计极为精妙：要求 $\alpha_i$ 在 $M$ 中成立，把解释锚定在当前场景；同时要求 $\alpha_i$ 在 **$M_L$ 中也成立**，则彻底排除了“拿 $L$ 自己或等价于 $L$ 的循环论证去解释 $L$”的平凡解（因为 $L$ 在 $M_L$ 中为假）。由定理 3.4 立即得到引理 3.7：**$L$ 存在溯源，当且仅当 $L$ 是局部必然的**。且算法收集的每条 $\alpha_i$ 都是原理论 $T$ 中某条公理子公式的实例化，从而能精确回指规格源码位置。

## 三、溯源计算算法：去糖化、递归归因与字面量展开

当 $M \models T$ 而 $M_L \not\models T$ 时，必然存在至少一条顶层约束在 $M$ 中为真而在 $M_L$ 中变为假。Amalgam 通过两步核心机制把这一语义变化转化为可读的演绎解释树：

### 1. 基于上界的语法去糖化（Desugaring）

Alloy 的丰富语法（全称/存在量化、关系包含 `in`、传递闭包 `^`、关系连接 `.`、基数 `#` 等）借助问题上界 $UB(\cdot)$ 被按需展开（Fig. 4）：
- $\text{desugar}(\forall x:\phi \mid \alpha(x)) = \bigwedge \{ t \in \phi \Rightarrow \alpha(t) \mid t \in UB(\phi) \}$
- $\text{desugar}(\exists x:\phi \mid \alpha(x)) = \bigvee \{ t \in \phi \wedge \alpha(t) \mid t \in UB(\phi) \}$
- $\text{desugar}((a_1, a_n) \in {^\wedge}\phi)$ 展开为 $UB(\phi)$ 上所有可达路径的析取合取；
- 基数等式 `#\phi = c` 展开为刻画 $M$ 与 $M_L$ 成员集合差异的蕴含式。

作者特别指出：若某次去糖化产生了空合取或空析取，说明问题本身的**作用域上界设置过小或不兼容**——这是传统实例流完全无法向用户揭示的元信息。

### 2. 递归解释函数 $Y(\cdot)$ 与并积组合

对任意在 $M$ 中为真、在 $M_L$ 中为假的公式，定义递归函数 $Y(\cdot)$（以及处理“$M$ 假、$M_L$ 真”的对偶函数 $Y_\neg(\cdot)$，Fig. 5）：

$$
\begin{aligned}
Y(t \in R) &\equiv \{\emptyset\} \quad (\text{若 } L = (t \in R)) \\
Y(\alpha_1 \wedge \dots \wedge \alpha_n) &\equiv \bigcup \{ Y(\alpha_i) \mid M \models \alpha_i,\; M_L \not\models \alpha_i \} \\
Y(\rho_1 \vee \dots \vee \rho_n \vee \gamma_1 \vee \dots \vee \gamma_m) &\equiv \{ \{\neg \rho_1, \dots, \neg \rho_n\} \cup p \mid p \in Y(\gamma_1) \times_\cup \dots \times_\cup Y(\gamma_m) \} \\
Y(\neg \alpha) &\equiv Y_\neg(\alpha), \qquad Y(\alpha) \equiv Y(\text{desugar}(\alpha)) \;\text{（其余算子）}
\end{aligned}
$$

其中在析取分支里，所有 $\rho_i$ 是在 $M$ 与 $M_L$ 中均保持为假的分支，所有 $\gamma_j$ 是在 $M$ 为真、在 $M_L$ 变为假的分支。把析取视为蕴含 $\neg\rho_1 \wedge \dots \wedge \neg\rho_n \Rightarrow \gamma_1 \vee \dots \vee \gamma_m$ 便一目了然：正是诸 $\neg\rho_i$（在 $M, M_L$ 中同真）逼迫至少一个 $\gamma_j$ 成立，而为了解释整体失败，每个失败的 $\gamma_j$ 都必须各交出一条完整溯源并通过**并积（union-product）** $A \times_\cup B = \{a \cup b \mid a \in A, b \in B\}$ 合并，而不是取交集（取交集会丢失必要前提）。论文经结构归纳证明了算法的**完备性与正确性**（Theorem 4.1）：若算法输出 $\{\alpha_1, \dots, \alpha_n\}$，则必有 $T \cup \{\alpha_1 \wedge \dots \wedge \alpha_n\} \models_U L$。

### 3. 字面量溯源（Literal Provenance）与应急消解

高层次公式 $\alpha_i$ 往往简短可读，但有时用户希望把责任彻底压实到当前场景里的具体原子事实，即只含字面量的**字面量溯源**（Definition 4.2）。为此，Amalgam 把非字面量 $\alpha$ 化为否定范式反向求解使其为真的字面量合取。这里存在一个微妙的**权变推理（contingent reasoning）**陷阱：某个公式 $\alpha$ 在 $M$ 中靠包含 $L$ 的合取 $L \wedge \beta$ 成立，在 $M_L$ 中却靠包含 $\neg L$ 的另一分支 $\neg L \wedge \gamma$ 成立；若任选其一都会把 $L$ 或 $\neg L$ 混进溯源从而违反定义。Amalgam 采用并行搜索并在两者分别依赖 $L$ 与 $\neg L$ 时应用消解律（由 $L \wedge \beta \Rightarrow \alpha$ 且 $\neg L \wedge \gamma \Rightarrow \alpha$ 推出 $\beta \wedge \gamma \Rightarrow \alpha$），删去 $L$ 与 $\neg L$ 后合并 $\beta \wedge \gamma$，既保持严格正确又不引入循环论证。

## 四、工具实现、22 个规格实证评估与边界讨论

Amalgam 以无侵入方式扩展 Alloy 4.2 的求值器（Evaluator）与界面：用户既可以一键列出当前场景中全部局部必然的字面量、逐个浏览其多条溯源树（鼠标悬停某演绎步骤即可在左侧高亮对应 Alloy 源码，黄色标出强制必然性的子公式集合，绿色标出递归下降路径），也可以对**非局部必然**的字面量执行**双向场景增强（augmentation）**——既可向场景中添加缺失元组，也可删除多余元组（超越此前仅支持对极小场景做添加的 Aluminum）。

作者在 **22 个规格**（涵盖 Alloy 官方示例、访问控制策略、课程实验、SDN 编译器 Flowlog 生成的 `flow`、UML 语义差分 `cddif1`/`cddif2` 及 Web 认证模型 `authn` 等机器编译规格）上，对前两个场景中每个合法字面量同时问“Why?”和“Why Not?”，得到以下关键量化结论（Fig. 6）：

- **计算开销**：溯源计算对场景生成本身零开销，且在绝大多数规格上生成全部溯源只需数毫秒至数十毫秒，通常不慢于甚至远快于求解场景本身（如 `authn` 平均 11 ms 对比求解 1.4 s）；唯一耗时超过求解的是 `flow`（135 ms 对比 53 ms，约 2.55 倍，因单个网络包字面量牵连多达 41 条独立溯源）。最坏峰值内存为 1547 MB（`flow`），较场景生成（1201 MB）高约 29%。
- **解释复杂度**：绝大多数规格的溯源树中位数量仅为 **1–2 棵**，平均递归深度不超过 7（最大深度 17 出现在深层辅助谓词嵌套的 `tclab`），源码高亮大多在百字符以内。
- **高阶溯源 vs. 字面量溯源的权衡**：在大量使用传递闭包的规格（如 `gwh`、`gclab`）上，路径枚举会让高阶溯源叶节点膨胀（如 `gclab` 最大 66 项），转为字面量溯源后重叠事实合并，大幅压缩至 16 项；但在包含全称量词或逻辑程序大析取的机器编译规格（如 `flow`、`authn`、`cddif2`）上，字面量展开反而会剧烈膨胀（`cddif2` 最大从 38 膨至 202 项）。因此两种粒度应按需切换。

论文第 8 节坦诚剖析了**局部必然性的两处理论局限**：
1. **过度局部性（Excessive Locality）**：因为只翻转单个字面量，有时无法一步指向深层矛盾。例如在无向树里误用了有向无环约束 `no iden & ^edge`，与对称性联手把图锁死在最多 1 个节点；问“为何不能多加一个节点”时，单字面量局部必然性只会回答“加了孤立节点不连通”，而无法自动联合“加节点 + 加连边”整体溯源到真正的错误约束。
2. **局部必然性 $\neq$ 场景极小性（Minimality）**：在极小场景工具（如 Aluminum、Razor）中，正字面量存在当且仅当不能在不增加其他正字面量的前提下移除它；极小场景中的每个正字面量都必然是局部必然的，但反之不成立。例如对理论 $T = \{p \iff q, r\}$ 与场景 $M = \{p, q, r\}$，$M$ 并非极小（$\{r\}$ 也是模型），但 $p$ 和 $q$ 因彼此牵制在 $M$ 中都是局部必然的。Amalgam 放弃强制极小化，换来了对**任意场景**及**负字面量（Why Not）**均可溯源的通用能力。

## 五、对规格审查与模糊点裁决的方法论启示

Amalgam 揭示的“区分硬约束必然与欠约束自由”正是高质量规格审查的核心痛点，具有三项直接的方法论价值：

1. **终结“看单个例子脑补全局规律”的审查误区**：无论是人类审阅见证迹，还是 AI 从实例中提炼候选不变量，都不能因为某个性质在当前例子里恰好成立就断言它被规格保证。必须追问局部必然性：翻转这一事实后，模型是否依然合法？
2. **用 Why / Why-Not 溯源直接给候选不变量三分类**：对任何待审候选约束，按局部必然性可立即分流——(a) 若已被既有公理逻辑强迫，则该候选属于冗余推论，并可展示其全部独立溯源链；(b) 若与某条既有公理联手封死了本应合法的行为（如 `treeAcyclic` 意外禁绝自环），溯源树能不依赖全局不可满足就精准定位过约束冲突源；(c) 若翻转真假均合法，则它真正落在了当前规格的**未定自由 / 待拍板模糊区**，值得交由人类裁决是否收紧。
3. **保留多解释与双向增强的交互闭环**：遇到多重独立约束共同支撑同一现象时，只吐单条原因（如单一 unsat core）容易遮蔽架构耦合；而对非必然事实提供一键增删增强，则能把“模型居然允许这样”的抽象风险在数秒内具象为无可辩驳的反例场景。
