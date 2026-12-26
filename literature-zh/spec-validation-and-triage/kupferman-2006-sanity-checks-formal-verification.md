# 形式化验证中的健全性检查：空转检验与覆盖率分析的对偶统一

> 作者：Orna Kupferman（兼及奠基配套：Ilan Beer, Shoham Ben-David, Cindy Eisner, Yoav Rodeh；Orna Kupferman, Moshe Y. Vardi；Hana Chockler, Orna Kupferman, Moshe Y. Vardi）
> 出处：*CONCUR 2006 – Concurrency Theory*, LNCS 4137, pp. 37–51, DOI: `10.1007/11817949_3`（配套论文：Beer et al., *FMSD* 18(2), 2001, pp. 141–162, DOI: `10.1023/A:1008779610539`；Kupferman & Vardi, *STTT* 4(2), 2003, pp. 224–233, DOI: `10.1007/s100090100062`；Chockler, Kupferman & Vardi, *TACAS 2001* / *FMSD* 2006）
> 类型：中文精读整理（原文版权归原作者/出版方所有）

这篇整理以 Orna Kupferman 在 CONCUR 2006 上的特邀综述《Sanity Checks in Formal Verification》为主轴，并完整还原其所统一的两条奠基工作线——Beer 等人（2001）与 Kupferman & Vardi（2003）的空转检验理论，以及 Chockler、Kupferman & Vardi（2001/2006）的模型检查覆盖率理论。传统模型检查工具最大的卖点之一是“当验证失败时能自动吐出反例”，但在验证通过（返回正结果）时，绝大多数工具只给出一句干巴巴的 `True`，不提供任何额外诊断信息。工业界长期的验证实践证明，正结果本身往往比负结果更危险：建模错误、过约束的环境假定、写错的时序公式或完全未被触达的死组件，都会制造出虚假的绿灯通过。本文回答四个具体问题：为什么验证通过后仍需怀疑系统与规格；空转满足（Vacuity）在时序逻辑下如何严格定义并借由极性替换与有趣见证高效判定；覆盖率（Coverage）如何基于状态与逻辑变异度量规格的完备度，以及封闭系统与开放系统在此有何根本区别；为什么 Kupferman 指出空转检验与覆盖率分析本质上是同一变异机制的一对严格对偶。

## 一、为什么“验证通过”最危险：健全性检查的动机

在时序逻辑模型检查中，给定有限状态系统模型 $M$ 与时序逻辑规格 $\varphi$，检查 $M \models \varphi$ 的结果分两种：

- **负结果（$M \not\models \varphi$）**：模型检查器会返回一条具体反例路径，帮助工程师快速定位系统设计或规格中的缺陷。
- **正结果（$M \models \varphi$）**：绝大多数模型检查器直接终止，不附带任何见证或解释。

Beer、Ben-David、Eisner 与 Rodeh（2001）基于 IBM 海法研究实验室多年工业硬件验证经验给出了极具冲击力的实证观察：在新设计的首次形式化验证运行中，**通常有约 20% 的规格公式是空转通过（pass vacuously）的，而且每一次空转通过都指向设计、规格或环境建模中的真实错误**。最经典的例子是活性/响应规格：

$$\varphi = AG(\mathit{req} \to AF\,\mathit{grant})$$

意为“每个请求最终都会得到授权”。若在被测模型 $M$ 中，因为环境约束过强、状态机死锁或信号名拼错，导致 $\mathit{req}$ 永远不会成立，那么 $\varphi$ 依然会在 $M$ 上以全绿通过——但这种通过毫无意义。

为挑战“看似成功实则暗藏建模缺陷”的正结果，形式化验证发展出**健全性检查（Sanity Checks）**：在 $M \models \varphi$ 成立之后，通过自动化的二级推理追问两个互补问题：
1. **空转检验（Vacuity Detection）**：规格 $\varphi$ 是否以某种非预期的平凡方式被满足？（追问规格的每个子公式是否真正在发挥作用。）
2. **覆盖率分析（Coverage Analysis）**：规格 $\varphi$ 是否充分检验了系统 $M$ 的所有部分？（追问系统的每个状态、信号或转移是否真正参与了规格的满足。）

## 二、规格侧的变异：空转检验的形式化与有趣见证

### 1. Beer 等人（2001）的开创工作与 `w-ACTL` 的局限

在早期研究中，Beatty 与 Bryant（1994）首先关注到蕴含公式的前件永不触发问题（antecedent failure）。Beer 等人（2001）将空转检验系统化：若某子公式 $\psi$ 在系统 $M$ 中**不影响** $\varphi$ 的真值，即对任意替代公式 $\xi$ 都有：

$$M \models \varphi[\psi \leftarrow \xi] \iff M \models \varphi$$

则称 $\psi$ 在 $M$ 中不影响 $\varphi$。然而直接对“所有公式 $\xi$”做量化无法直接计算。Beer 等人为此限制在通用分支时间逻辑 $\text{ACTL}$ 的一个受限片段 **`w-ACTL`** 上——要求所有二元布尔与时序算子至少有一个操作数是纯命题公式，且每条规格只关联单一“重要子公式（important subformula）”。在此片段上，他们能够构造单一的见证公式（witness formula），在线性于模型检查的代价内检测空转并生成见证路径。但其代价是表达力受限：既无法处理一般 LTL 与含存在量词的 CTL$^*$，对 $AG(\mathit{req} \to AF\,\mathit{grant})$ 这类公式也只查 $\mathit{req}$ 是否曾成立，而忽略了 $\mathit{grant}$ 恒真等其他空转情形。

### 2. Kupferman & Vardi（2003）的极性替换定理

Kupferman 与 Vardi（2003）将空转检验推广至完整的 LTL、CTL 与 CTL$^*$，并要求检查**全部子公式**是否都对真值有实质影响。设 $cl(\varphi)$ 为 $\varphi$ 的非平凡子公式集合（不含常量 `true`/`false`）。在假定每个子公式只出现一次（或针对单个语法出现位置）时，他们按子公式所处否定作用域的奇偶性定义**极性（Polarity）**：

- **正极性（positive）**：落在偶数层否定之下；
- **负极性（negative）**：落在奇数层否定之下（注意蕴含前件 $\alpha \to \beta \equiv \neg \alpha \vee \beta$ 中的 $\alpha$ 处于负极性）。

据此定义两种极端替换（extreme replacements）：
- $\varphi[\psi \leftarrow \bot]$：若 $\psi$ 为正极性则替换为 `false`，若为负极性则替换为 `true`（最弱化/最严苛的方向）；
- $\varphi[\psi \leftarrow \top]$：若 $\psi$ 为正极性则替换为 `true`，若为负极性则替换为 `false`（最强/最宽松的方向）。

基于 CTL$^*$ 算子（除否定外）的语义单调性，Kupferman & Vardi 证明了核心引理与定理：

> **定理（单出现极性约简）**：对任意子公式 $\psi$ 及任意替换公式 $\xi$，蕴含式 $\varphi[\psi \leftarrow \bot] \to \varphi[\psi \leftarrow \xi] \to \varphi[\psi \leftarrow \top]$ 恒有效。因此，$\psi$ 不影响 $\varphi$ 在 $M$ 中的真值，当且仅当 $M \models \varphi[\psi \leftarrow \text{true}] \iff M \models \varphi[\psi \leftarrow \text{false}]$。特别地，在已知 $M \models \varphi$ 时，$\varphi$ 在 $M$ 中**空转满足**，当且仅当存在 $\psi \in cl(\varphi)$ 使得：
> $$M \models \varphi[\psi \leftarrow \bot]$$

以 $\varphi = AG(\mathit{req} \to AF\,\mathit{grant})$ 为例：
- $\mathit{req}$ 处于负极性，将其替换为 $\bot$（即 `true`）得 $AG(\text{true} \to AF\,\mathit{grant}) \equiv AG\,AF\,\mathit{grant}$；若该式在 $M$ 上仍成立，说明无论有没有请求，$\mathit{grant}$ 都无限次成立，$\mathit{req}$ 并未起约束作用；
- $\mathit{grant}$ 处于正极性，将其替换为 $\bot$（即 `false`）得 $AG(\mathit{req} \to AF\,\text{false}) \equiv AG(\neg \mathit{req})$；若该式成立，说明请求永不发生，前件彻底空转。

该定理将空转检验直接归约为最多 $|\varphi|$ 次标准模型检查，总时间复杂度为 $O(C_M(|\varphi|) \cdot |\varphi|)$（其中 $C_M(n)$ 为检验长度 $n$ 公式的模型检查代价），且支持用户指定关心的 $k$ 个子公式在 $O(C_M(|\varphi|) \cdot k)$ 内完成检查。

### 3. 语法出现 vs. 子公式与复杂性跃迁

Kupferman & Vardi 还揭示了“单次出现”与“同一子公式多次出现”之间的关键差异：若同一子公式 $\psi$ 在 $\varphi$ 中以混合极性出现多次（既有正极性又有负极性），上述极端常量替换定理不再成立。他们证明了：在 CTL 中，判定一个允许多次出现的子公式 $\psi$ 是否不影响 $\varphi$ 在 $M$ 中的真值，是 **co-NP-complete** 问题（其补问题通过规约 SAT 证明为 NP-complete）。因此工程实现通常针对子公式的**具体出现位置（occurrence）**做判定，既保持多项式开销，又能精确定位到哪一处语法项多余。

### 4. 有趣见证（Interesting Witnesses）的构造

即便确认 $M$ 非空转地满足 $\varphi$，系统 $M$ 内部仍可能包含大量空转路径。工程师希望看到一条真正展示“非空转满足”的执行轨迹。Kupferman & Vardi 将路径 $\pi$ 定义为**有趣见证（interesting witness）**，当且仅当 $\pi$ 本身非空转地满足 $\varphi$。为此他们为一般 LTL 与 CTL$^*$ 构造统一的见证公式（长度关于 $|\varphi|$ 为二次方）：

$$\mathit{witness}(\varphi) = \varphi \wedge \bigwedge_{\psi \in cl(\varphi)} \neg \varphi[\psi \leftarrow \bot]$$

只需向模型检查器查询 $\neg \mathit{witness}(\varphi)$（在分支时间下先去除路径量词转为普遍线性式 $A\neg\mathit{witness}(\varphi)^d$），工具返回的任意反例路径 $\pi$ 就必然满足 $\mathit{witness}(\varphi)$——既满足原规格 $\varphi$，又保证每个子公式 $\psi$ 在该路径上都切实参与了求值。从理论复杂度看，对 LTL 和 CTL$^*$ 判定是否存在有趣见证（以及在线性空间内生成它）是 **PSPACE-complete**，但可复用 SMV、VIS 等既有符号模型检查引擎直接实现。

## 三、系统侧的变异：覆盖率度量与封闭/开放系统边界

空转检验追问的是“规格里有没有白写的子句”，而覆盖率分析追问的是反面问题：“系统里有没有根本没被规格管到的组件或行为？”早期 Katz、Geist 与 Grumberg（1999）尝试把系统与规格的 tableau 做双模拟比较，但要求规格几乎与系统双模拟等价，对抽象规格过于严苛。Hoskote 等人（1999）则开创性地提出基于系统扰动的覆盖率：若在 Kripke 结构 $K = \langle AP, W, R, w_0, L \rangle$ 中，把状态 $w$ 上某个可观察命题 $q$ 的真值取反得到对偶结构 $\tilde{K}_{w,q}$，且 $\tilde{K}_{w,q} \not\models \varphi$，则称状态 $w$ 被 $\varphi$ 在信号 $q$ 上覆盖（$q$-covered）。

Chockler、Kupferman 与 Vardi（2001/2006）系统推进了这套理论，提出两项核心设计原则与多粒度覆盖度谱系：

### 1. 两项基础区分原则

- **基于状态的覆盖（State-based）vs. 基于逻辑的覆盖（Logic-based）**：
  - 基于状态的覆盖在 Kripke 结构或电路的单一状态 $w$ 上翻转某信号 $q$ 的值（构造局部扰动结构 $\tilde{K}_{w,q}$），检查规格是否因此失守；若扰动的是控制信号，还需把指向原状态的转移改道至其 $x$-孪生状态（$x$-twin）。
  - 基于逻辑的覆盖不局限于单个状态，而是将电路中的控制信号 $x$ 全局固定为常量 `0` 或 `1`（对应固定型故障模型，并与硬件合成中的“可观测无关项 observability don't cares”直接对应），检验该信号对规格是否冗余。
- **封闭系统（Closed）vs. 开放系统（Open）的边界**：
  - 在封闭系统中，所有信号都由系统内部决定，因此对所有信号谈覆盖均有意义；但若仅定义“删除某状态导致规格失败”，对全称安全性质（如 $AG\,p$）而言删状态永远保持性质成立，会导致“无任何状态被覆盖”的荒谬结论。
  - 在开放系统中，输入信号由外部环境非确定性决定，系统对输入没有控制权。因此**绝不能对环境输入信号或强迫环境锁死的状态做覆盖率翻转**，覆盖率只能针对系统可控的输出与内部控制信号定义。

### 2. 三种结构粒度的覆盖率谱系

当把“翻转信号 $q$”从单状态推广到系统的整个计算树 $T_K$ 时，Chockler、Kupferman 与 Vardi 刻画了三种不同强度的覆盖率（对应于翻转发生的频率）：

| 覆盖度量 | 变异方式（直觉） | 形式含义 | 蕴含关系 |
|---|---|---|---|
| **结构覆盖（Structure Coverage, SC）** | 始终翻转（Flipping Always） | 在系统 $K$ 的**所有**状态中同时翻转 $q$，检验 $\varphi$ 是否失败 | $SC \subseteq TC$ |
| **节点覆盖（Node Coverage, NC）** | 单次翻转（Flipping Once） | 仅在某条展开路径的**单一**节点出现处翻转 $q$，检验 $\varphi$ 是否失败 | $NC \subseteq TC$ |
| **树覆盖（Tree Coverage, TC）** | 有时翻转（Flipping Sometimes） | 在计算树 $T_K$ 的**某些**选定节点子集上翻转 $q$，检验 $\varphi$ 是否失败 | 最宽，严格包含 $SC$ 与 $NC$ |

值得注意的是，**结构覆盖（SC）与节点覆盖（NC）彼此不可比较**（$SC \not\subseteq NC$ 且 $NC \not\subseteq SC$）：全局翻转可能因对称抵消或同步偏移而仍满足规格，单点翻转也可能被全局容错掩盖。在算法上，朴素地逐状态重新模型检查需要 $O(|K| \cdot |\varphi| \cdot |W|)$ 时间；Chockler 等人借助对偶状态对集合 $P(\psi) = \{ (w, v) : \tilde{K}_{v,q}, w \models \psi \}$ 的符号化 OBDD 计算与重叠子结构复用，显著摊薄了多变异体检验的开销。

## 四、CONCUR 2006 的核心洞见：空转与覆盖率的严格对偶

Kupferman 在 CONCUR 2006 特邀论文中将此前看似分属“规格质量”与“验证充分性”的两大研究领域收束为一个统一范式：

> **空转检验与覆盖率分析本质上是同一个机制的一体两面——两者都通过对验证问题 $(M, \varphi)$ 的输入施加“变异（mutant）”并重复检验，判断被变异的要素是否对正结果 $M \models \varphi$ 具有真实的因果贡献。**

这一严格对偶结构可以清晰对照如下：

| 对比维度 | 空转检验（Vacuity） | 覆盖率分析（Coverage） |
|---|---|---|
| 变异对象 | **规格 $\varphi$**（将子公式 $\psi$ 替换为 $\bot$ 或 $\xi$） | **系统 $M$**（翻转状态标记 $q$、增删转移、固定控制信号） |
| 检验判据 | 变异规格 $\varphi[\psi \leftarrow \bot]$ 是否仍被 $M$ 满足 | 原规格 $\varphi$ 是否仍被变异系统 $\tilde{M}$ 满足 |
| 变异体存活含义 | 子公式 $\psi$ 未起作用（前件永假、后件恒真或子句冗余） | 系统部件/状态/转移对满足 $\varphi$ 毫无因果贡献（规格欠完备或系统冗余） |
| 变异体被杀含义 | $\psi$ 对规格满足具有实质贡献 | 该部件/状态在当前规格下被真正覆盖 |
| 诊断产出 | 有趣见证（非空转执行路径） | 未覆盖状态/信号集合与补写规格线索 |

正因为二者共享完全相同的“变异—复检—因果灵敏度判定”内核，为其中一方设计的符号算法、极性/单调性剪枝、重叠变异共享加速以及基于 Halpern–Pearl 因果责任（causality and responsibility）的定量刻画，都可以直接对偶迁移到另一方。

此外，Kupferman 与 Vardi（2003）也顺带提醒了健全性检查的边界：空转检验无法捕获所有平凡通过——例如**重言式有效规格（valid specification）**（如 $p \vee \neg p$）或**局部有效子句**需要额外的有效性/可满足性检查配合；而对 LTL 而言，由于模型检查本身已经构建了 $\neg \varphi$ 的自动机 $A_{\neg \varphi}$，顺带检查 $A_{\neg \varphi}$ 语言是否为空即可低成本拦截恒真规格。

## 五、对规格自检闭环的方法论启示

Kupferman 这条从 1997/2001 延伸至 2006 年的理论主线，为任何不依赖业务代码即可运转的纯规格自检闭环奠定了两条不可省略的对偶硬门槛：

1. **规格侧反空转门槛（向内拷问不变式与契约）**：凡带前件或蕴含结构的性质（如 `pre => post`、带条件触发的不变式或理论定律），绝不能只满足于模型检查“无反例通过”。必须自动或显式执行 $\varphi[\psi \leftarrow \bot]$ 式的极端消融：一方面要求产出非空转的**有趣见证**（证明前件确实在模型中发生、后件也并非无条件恒真），另一方面通过删去或极性弱化单个子句检验绿灯是否变红，从而拦截摆设性质与前件死锁。
2. **模型侧覆盖门槛（向内拷问状态机与操作分支）**：反过来，也要对规格模型自身做覆盖率自检——若某个状态、迁移、操作分支或结局在被屏蔽/翻转后，所有已声明的安全与活性性质依然全绿通过，则只有两种可能：要么是规格漏写了约束它的关键性质（欠约束），要么是模型中存在永远无法触达或毫无观察效应的“死肉”。唯有区分清楚系统可控动作与不可控环境输入，并在系统侧要求双侧变异皆可被杀，形式化规格的“绿灯”才真正具备工程可信度。
