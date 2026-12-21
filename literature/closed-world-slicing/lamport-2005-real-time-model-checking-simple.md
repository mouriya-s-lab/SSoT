# 实时模型检验其实非常简单：显式时间变量、视图对称与非 Zeno 检查

> 作者：Leslie Lamport
> 出处：*Correct Hardware Design and Verification Methods (CHARME 2005)*, LNCS 3725, pp. 162–175 (2005), DOI: `10.1007/11560548_14`（完整技术报告见 Microsoft Research `MSR-TR-2005-30` *Real Time is Really Simple*）
> 类型：中文精读整理（原文版权归原作者/出版方所有）

这篇精读整理自 Leslie Lamport 于 2005 年发表在 CHARME 会议的论文《Real-Time Model Checking is Really Simple》。面对实时系统验证领域长期流行的专用实时逻辑与时间自动机工具（如 Uppaal），Lamport 提出了一个极度反直觉却极为实用的观点：根本不需要专门的实时建模语言或实时模型检验器，只需在普通离散并发规约中引入一个普通状态变量 `now`、一条推进时间的动作 `Tick` 以及若干计时器变量（timers），就能直接用普通的非实时模型检验器（如 TLA+ 的 TLC、Spin 或 SMV）验证实时系统。

文章具体回答了四个核心问题：
- 如何用显式时间法（explicit-time approach）在普通状态机中精确刻画时间上下界与在途消息延迟；
- `now` 单调递增本会导致无限状态空间，如何借助时间平移对称性（time-translation symmetry）和视图对称（view symmetry）把它折叠为有限状态图；
- 如何用普通模型检验器检查规约是否陷入时间锁死（Zeno / timelock）；
- 在分布式领主选举算法与 Fischer 互斥算法上，TLC/Spin/SMV 对比专用实时工具 Uppaal 的真实性能边界在哪里。

## 一、显式时间法：单变量 `now`、三类计时器与 `Tick` 动作

在 Lamport 的显式时间法中，时间不是语言内置的特殊原语，而只是规约里的一个普通状态变量 `now`，由一条专门的 `Tick` 动作负责推进：连续时间下令 `now' = now + d`（$d \in \mathbb{R}_{>0}$）；离散时间下令 $d = 1$。所有定时约束均由三类普通计时器变量表达：

| 计时器类型 | `Tick` 对它的影响 | 到期判定方式 | 时间平移 $T_d$ 下的变换 |
|---|---|---|---|
| 倒计时器（countdown timer） | 随 `Tick` 递减 $d$ | 减至某阈值（如 `< 0`） | $T_d(s).ct = s.ct$（不变） |
| 正计时器（count-up timer） | 随 `Tick` 递增 $d$ | 增至某阈值 | $T_d(s).ct = s.ct$（不变） |
| 到期时间戳（expiration timer） | `Tick` 不改变它 | 比较 `et - now` 达到某阈值 | $T_d(s).et = s.et + d$ |

实时上下界约束在状态机中呈现出极干净的对称写法：
- **下界约束（动作 $A$ 不得早于某时刻发生）**：写成动作 $A$ 自身的使能条件（如节点 $n$ 的超时动作要求 `timer[n] < 0`）；
- **上界约束（动作 $A$ 必须在截止期前发生）**：写成 **`Tick` 动作的使能条件**，禁止时间继续推进到越过截止期的程度。

### 示例：Radia Perlman 分布式生成树/领主算法的 `Tick`

为凸显高阶语言的优势，Lamport 选取了 Radia Perlman（1985）的分布式生成树/领主选举算法简化版（无故障情形，正确性为“每个节点在固定时间界限内习得最小编号领主”）。算法包含三个时间参数：`Period`（发送 `I'm Leader` 的周期下界）、`MsgDelay`（消息在途传递的最大上界）与 `TODelay`（节点对超时反应的延迟/时钟漂移上界）。

每个节点维护倒计时器 `timer[n]`，在途消息多重集（bag）`msgs` 中的每条消息携带倒计时器字段 `ms.rcvTimer`。其连续时间 `Tick` 动作定义如下：

```tla
Tick == \E d \in {r \in Real : r > 0} :
        /\ \A n \in Node : timer[n] + TODelay >= d
        /\ \A ms \in BagToSet(msgs) : ms.rcvTimer >= d
        /\ now' = now + d
        /\ timer' = [n \in Node |-> timer[n] - d]
        /\ msgs' = LET Updated(ms) == [ms EXCEPT !.rcvTimer = ms.rcvTimer - d]
                   IN BagOfAll(Updated, msgs)
        /\ UNCHANGED <<ldr, dist>>
```

只需将第一行的 `\E d \in {r \in Real : r > 0} :` 改为 `LET d == 1 IN`，这份连续时间规约就无缝转为可被普通模型检验器穷举的离散时间规约。前两条合取项精准守住所有节点超时与所有在途消息的截止期上界，无需任何 OS 定时器轮或专用实时语法。

## 二、折叠无限时钟：时间平移对称性与视图对称（View Symmetry）

显式引入 `now` 带来一个显而易见的难题：只要时间不断推进，`now` 就会单调递增至无穷，普通显式状态模型检验器的可达状态图将会无限大。Lamport 在第 3 节严格证明了如何利用**视图对称**消除这一障碍。

绝大多数实时系统仅依赖时间流逝的相对间隔而不依赖绝对时刻，即满足**时间平移不变性（invariance under time translation）**：存在状态映射族 $T_d$（满足 $T_d(s).\text{now} = s.\text{now} + d$、$T_0(s) = s$、$T_{d+e} = T_d \circ T_e$），满足：
- **T1**：`Init` 在所有 $T_d$ 下不变，或所有初始状态拥有相同的 `now` 值；
- **T2**：对任意状态 $s, t$ 与实数 $d$，$s \xrightarrow{\text{Next}} t \iff T_d(s) \xrightarrow{\text{Next}} T_d(t)$。

定义等价关系 $s \sim t \iff \exists d : s = T_d(t)$。只要普通变量与倒/正计时器在 $T_d$ 下不变、到期时间戳按 $et + d$ 平移，任何仅通过计时器表达实时约束的规约就天然满足时间平移不变性，且其**时间平移对称性完全等价于以如下元组为投影的视图对称（view symmetry）**：

$$\text{View} = \langle v_1, \dots, v_m,\; et_1 - \text{now},\; \dots,\; et_n - \text{now} \rangle$$

其中 $v_1, \dots, v_m$ 为所有普通变量与倒/正计时器变量，而 `now` 本身被彻底排除在视图之外。显式状态模型检验器（如 TLC）只需对每个状态的 `View` 计算指纹并去重，就能在保持全部对称安全性与活性性质严格等价的前提下，把无限增长的绝对时钟折叠成极小的有限等价类状态图 $E$。

即使待检正确性性质显式依赖绝对时刻（如领主算法中的 `(now > c(n)) => P(n)`），Lamport 也给出同等简洁的解：令 $\Sigma = \max_n c(n)$，在视图元组中把 `now` 替换为截断值 `IF now > \Sigma THEN \Sigma + 1 ELSE now`，即将无限时钟优雅封顶于有限区间 $[0, \Sigma + 1]$。

## 三、反检隐蔽作弊：周期 $\lambda$ 与非 Zeno（Non-Zeno）检查

通过约束 `Tick` 来强制截止期隐藏着一种极危险的建模作弊——**Zeno 行为或时间锁死（timelock）**：如果规约对 `Tick` 施加的截止期约束过紧或彼此冲突，导致在某有限时刻后 `Tick` 永远无法再使能（时间停摆），所有需要时间推进后才会触发的错误都会被悄然藏匿，安全性检查反而会给出虚假的绿灯！

设 $NZ$ 为“时间 `now` 无限增长”的时序性质。一个规约 $S$ 称为 **nonZeno**，当且仅当每条满足 $S$ 的有限行为都能延拓为满足 $S \land NZ$ 的无限行为。难点在于 $NZ$ 本身**不满足时间平移对称性**（把每个状态平移回起点会构造出 `now` 永不增长的等价行为），无法直接套用视图对称检验。

Lamport 借助时间平移不变性提出了一套有限化的两步检验法：

1. **计算规约周期（period）的上界 $\lambda$**：不妨设所有初始状态满足 `now = 0`。对任意可达状态 $s$，令 $\text{LeastTime}(s)$ 为与 $s$ 时间平移等价的所有状态中 `now` 的下确界；规约周期即所有可达状态 $\text{LeastTime}(s)$ 的上确界。若周期 $\le \lambda$，意味着系统的全部可能行为都在最初 $\lambda$ 秒内完整展现过。在时间平移对称性下用广度优先构造等价图 $E$ 时，图 $E$ 中所有节点的最大 `now` 值（或在对称检查下验证不变式 `now <= \lambda`）直接给出周期上界 $\lambda$。
2. **检验有界推进条件 $NZ_\lambda$**：定义 $NZ_\lambda$ 为“每条以 $s.\text{now} \le \lambda$ 结尾的有限行为，都可延拓至某个满足 $t.\text{now} \ge \lambda + 1$ 的状态”。Lamport 指出：只要时间平移不变的规约周期 $\le \lambda$ 且满足 $NZ_\lambda$，它必然是 nonZeno 的。
3. **在线性时序模型检验器中落地**：给模型检验器施加状态约束 `now <= \lambda + 1`（忽略超出该界的后继状态）。对仅支持 LTL 的 TLC，为下一步动作的合适子动作加上公平性假设，并在约束 `now <= \lambda + 1` 下验证 $\Diamond(\text{now} \ge \lambda + 1)$ 即可。领主算法实测显示，nonZeno 检查耗时与原正确性检查同量级（3 节点约 2 倍，4 节点几乎相等）。

## 四、实测对比：普通模型检验器（TLC/Spin/SMV）vs. 专用实时工具 Uppaal

第 4 节在两类基准算法上对显式时间法与专业实时模型检验器 Uppaal 做了系统实测：

### 1. Perlman 分布式领主算法（TLC vs. Uppaal）

- **表达力落差**：Uppaal 语言远不如 TLA+ 高层，无法直接表达无界消息多重集；Arne Skou 等人在翻译为 Uppaal 时不得不改用定长数组编码在途消息，并额外检验数组不会溢出。
- **参数敏感度与成败分野**：Uppaal 耗时仅依赖参数**比值**而非绝对数值，当 `MsgDelay/Period` 显著小于 `0.6` 时，Uppaal 明显快于 TLC；但一旦 `MsgDelay/Period` 升高至 `0.6`–`2.0`，在途消息数增加导致并发运行的计时器数量激增，Uppaal 在单机乃至 30 节点集群上纷纷内存耗尽（`fail`；即便后续重写优化 Uppaal 模型，比值超约 `1` 依然失败）。相反，TLC 虽然对参数绝对值敏感，却成功跑通了 3 节点和 4 节点全部 25 组用例（比值覆盖 `0.3` 至 `2.0`）。Lamport 总结道：为了抓出设计漏洞，能检验 `1:2` 和 `2:1` 这样宽跨度的比例，往往比能区分 `1:2` 与 `11:20` 更有工程价值。

### 2. Fischer 互斥算法（6 线程，TLC / Spin / SMV / Uppaal）

在带单一上下界参数 $K \in [2, 10]$ 的 6 线程 Fischer 算法中，由于模型极简单而 TLC 需解释执行，TLC 慢于编译型的 Spin（Holzmann 编写）与基于 BDD 的 SMV（McMillan 编写），而 Uppaal 耗时完全与 $K$ 无关。尽管如此，对于足以提供合理设计置信度的 $K$ 值，所有普通模型检验器均能完成安全性检验（Spin 与 SMV 在活性上也很迅速）。Lamport 同时警示，绝不能从极简的 Fischer 算法草率推论 Uppaal 或 SMV 在复杂分布式算法上同样胜出。

## 五、对局部切片与封闭建模的方法论启示

Lamport 的这篇论文为带有超时、租约、心跳与重试窗口的系统切片提供了两条直接行动守则：

1. **用 1 个抽象时钟变量取代 95% 定时基础设施**：建模超时与租约时，绝不把操作系统定时器轮、物理时钟同步或重型专用实时逻辑拖入模型；仅需单变量 `now`、单条受截止期守卫的 `Tick` 动作与若干紧贴协议语义的倒计时变量，再配合视图投影折叠绝对时间，就能在普通离散模型检验器里完成穷举。
2. **将“无时间锁死 / nonZeno”作为闭环健康检查**：任何通过过紧的 `Tick` 守卫或限制环境自由动作把外部时间“冻住”来换取安全性绿灯的模型，都是假闭环；必须用有限周期推进检查（$NZ_\lambda$）反检环境时间能否持续前进。
