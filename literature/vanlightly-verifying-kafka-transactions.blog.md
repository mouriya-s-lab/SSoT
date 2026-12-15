# Kafka 事务形式化验证日记（1–5）：用 TLA+ 与 Fizzbee 逆向建模 PID 获取、事务添加分区与 fencing

作者 Jack Vanlightly，系列名为「Verifying Kafka transactions」，共五篇日记，发表于其个人博客 jack-vanlightly.com 的 Analyses 栏目，时间为 2024 年 12 月 2 日至 12 月 22 日。第一篇原文为 https://jack-vanlightly.com/analyses/2024/12/2/verifying-kafka-transactions-diary-entry-1-a-first-step 。这组日记记录作者如何用 TLA+ 和 Fizzbee 两种形式化语言，逆向建模 Apache Kafka 事务协议的一个子集，并讨论建模中的决策、活性与公平性、状态空间控制、验证自身规格的方法，以及两种工具的差异。它能回答的具体问题包括：producer 如何通过 InitPidRequest 获得 PID，并在同一 TID 下被 fence；如何为事务协调器（TC）与事务日志分区写出一个可检查的抽象；活性性质为何需要强公平性；如何确认规格没有因为建模错误而使合法状态不可达；同一模型在 TLA+ 与 Fizzbee 中的写法与性能差异各是什么；以及 AddPartitionsToTxn、事务日志分区选举和回调在规格中如何表达。

五篇原文（按发表顺序）：

- 第一篇（2024-12-02）：Verifying Kafka transactions - Diary entry 1 - A first step，https://jack-vanlightly.com/analyses/2024/12/2/verifying-kafka-transactions-diary-entry-1-a-first-step
- 第二篇（2024-12-03）：Verifying Kafka transactions - Diary entry 2 - Writing an initial TLA+ spec，https://jack-vanlightly.com/analyses/2024/12/3/verifying-kafka-transactions-diary-entry-2-writing-an-initial-tla-spec
- 第三篇（2024-12-04）：Verifying Kafka transactions - Diary entry 3 - Getting confidence in the TLA+ spec，https://jack-vanlightly.com/analyses/2024/12/4/verifying-kafka-transactions-diary-entry-3-getting-confidence-in-the-tla-spec
- 第四篇（2024-12-05）：Verifying Kafka transactions - Diary entry 4 - Writing an initial Fizzbee spec，https://jack-vanlightly.com/analyses/2024/12/5/verifying-kafka-transactions-diary-entry-4-writing-an-initial-fizzbee-spec
- 第五篇（2024-12-22）：Verifying Kafka transactions - Diary entry 5 - AddPartitionsToTxn in TLA+，https://jack-vanlightly.com/analyses/2024/12/22/verifying-kafka-transactions-diary-entry-5-addpartitionstotxn-in-tla

## 第一篇：只建模 producer 获取 PID 的第一步

原题：Verifying Kafka transactions - Diary entry 1 - A first step（2024-12-02）

### 动机与四个目标

作者说，几天前他开始用 TLA+ 和 Fizzbee 形式化验证 Apache Kafka 事务。他决定写一份日记，让对复杂系统形式化验证感兴趣的人可以跟着看他怎么做。

他没有去规格化一个提案，而是把现有 Kafka 事务实现逆向工程成 TLA+ 规格和 Fizzbee 规格。作者承认，这样写出的规格会比为提案而写的更乱，因为他可能需要让规格与实现的某些方面挂钩。

他列出四个目标：

1. 通过这个过程深入理解 Kafka 事务的运作方式，这对将来从工程角度参与事务相关工作，以及与客户和市场交流都有用。
2. 规格本身对将来学习事务机制的人有用，也可在后续 KIP 提出变更时用来验证提案的正确性，在实现之前就做检查。
3. 规格可能发现此前未知的协议缺陷。作者说这不总会发生，但发生得相当频繁。
4. 比较写一份非平凡 TLA+ 规格与写一份 Fizzbee 规格的体验，以及两者在能力上的差异。

### 阅读材料与代码

作者第一天读了一份谷歌文档形式的设计文档，用来弄清涉及的各个角色。该文档较详细地描述了：对外语义；各角色是谁；发生的消息交换；事务从开始到完成或中止的全过程；在各种不利条件下保护一致性的机制。作者推荐先读文档中的动机（Motivation）、保证概述（Summary of Guarantees）和关键概念（Key Concepts）三节。

文档中有一张图，标出主要角色，并用编号指出消息交换的位置。

作者觉得设计文档中有些措辞有歧义，所以在动笔写规格前，先阅读了 TransactionCoordinator 中处理 InitPidRequest 的代码。

### 范围：只建模第一步

事务的第一步是 producer 通过 InitPidRequest 与 InitPidResponse 的交换获得 ProducerId。这一步只涉及三类参与者：

- producer；
- 事务协调器（TC），每个 broker 一个；
- 事务日志，即一个有多个分区的 Kafka 主题。

这一小段协议不包括 producer 开始事务、向事务添加分区、producer 向分区写入数据记录、consumer、consumer group coordinator 等。

### 第一个简单模型的协议步骤

作者建模的交换如下（原文配有快乐路径与失败路径的示意图）：

1. producer 带着它的事务 ID（TID）向某个 broker 发送 InitPidRequest。现实中，producer 应先查明哪个 TC 拥有该 TID 映射到的分区。但该规格省略这一步，允许任何 producer 向任何 broker 发送 InitPidRequest。作者认为这既降低了规格复杂度，又覆盖了请求被发到错误 broker 的情形，而这在某些场景下确实会发生。
2. TC 收到 InitPidRequest 后：
   1. 确定该 TID 映射到哪个事务日志分区；
   2. 若 TC 不负责该分区，返回 NotCoordinator 错误；
   3. 若该 TID 已有待完成的状态转换（即转换已写入事务日志但尚未提交），返回 ConcurrentTransactions 错误；
   4. 否则，若该 TID 没有元数据，则创建新元数据，分配一个新的唯一 PID，producer epoch 设为 -1，并缓存；若已有缓存的元数据，则沿用其中的当前元数据与 PID。
3. TC 创建一个 producer epoch 递增的新元数据转换，把它写入事务日志，并记录有一个转换正在进行中。
4. 事务日志确认该转换记录后，TC 把事务元数据设为已提交的转换，并以 OK 回复 producer，附带 PID 与 producer epoch。

### 客户端建模

每个客户端都被建模为一个有限状态机。原文用圆圈表示状态、箭头表示转换来展示这一模型。

### 模型省略的内容

以下内容未纳入这个模型，但可能影响这一小段协议：

- 事务日志分区的 leader 迁移。初始状态决定 leader，之后保持不变。
- 事务日志写入失败。模型假设对事务日志的写入总能最终提交。
- producer epoch 耗尽。epoch 是一个短整数，会回绕。实现会在这种情况下签发新的 PID，初始模型不包含这一逻辑。

作者的思路是从简单开始，逐步迭代地加入协议的更多部分。

作者强调，他处于流程的早期，可能对协议有很多误解，这些误解会随进展逐步暴露。日记不应被当作协议的官方指南。下一篇将讲这个模型的 TLA+ 规格。

## 第二篇：编写初始 TLA+ 规格

原题：Verifying Kafka transactions - Diary entry 2 - Writing an initial TLA+ spec（2024-12-03）

作者说，这篇假定读者已经了解 TLA+ 的基础。他推荐先读他此前写的 TLA+ 入门文章，以及关于活性性质的两篇文章。这篇不会详细讲解 TLA+ 语法，而是记录他在建模中考虑过的事情：如何建模 actor 及其通信、如何表达活性性质等。

### 关键建模决策

1. **通信方式**。作者采用显式的消息传递，把网络表示为一个在途消息的集合。集合是无序的，这会对协议设计提出更高的要求。
2. **事务日志怎么表示**。事务日志就是 Kafka 主题。作者此前写过 Kafka 复制协议规格，但那份规格很大很复杂。作者没有把事务纳入那份规格，因为规格会过大、过复杂，状态空间会不切实际。于是他选择抽象：把每个事务日志分区表示为一个未复制的日志（TLA+ 序列），模拟 Kafka 主题对外可见的性质，即持久、有序，且高水位（HWM）单调递增。
3. **TC 是否也通过消息与事务日志通信**。作者决定不通过消息。TC 直接向日志追加条目。在同一个原子动作中，HWM 单调推进，并且对应的 TC 采取相应动作。
4. **是否把整个 PidInitRequest 的处理做成一个原子动作**。作者把它拆成两段：第一段，若请求不满足条件，则拒绝（发送 InitPidResponse）；若满足条件，则写入事务日志。第二段，事务日志分区的 HWM 推进，TC 发送 InitPidResponse。作者认为 TC 的大部分逻辑都基于这种两步式的事务状态变更提交过程，因此在规格中复制这一结构是合理的。

### 状态变量

初始规格维护以下关键变量。每个变量都是一个映射（TLA+ 中称为函数），其键（定义域）是各 actor 的身份：

- **client**：每个客户端的本地状态；
- **tc_txn_metadata**：每个 TC 当前已提交的事务元数据；
- **tc_txn_transition**：每个 TC 尚待提交的事务元数据，即已写入事务日志但尚未提交的转换；
- **tc_part_metadata**：每个 TC 所"拥有"的事务日志分区的元数据；
- **txn_log**：各事务日志分区的数据；
- **txn_log_hwm**：事务日志分区的高水位，作用类似 Raft 日志中的 commit index。

原文配有这些变量的示意图。

### 四个原子动作

作者把逻辑拆成四个动作：

1. SendInitPidRequest(client_id, broker_id)
2. ReceiveInitPidRequest(broker_id, client_id)
3. CompleteInitPidRequest(broker_id, partition)
4. ReceiveInitPidResponse(client_id)

作者把这些动作映射到上一篇的时序图上。在图中，Send 动作表示把消息投递到目标方的网络缓冲区，Receive 动作表示从缓冲区取出消息进行处理。作者说，ReceiveInitPidRequest 与 CompleteInitPidRequest 本可以再拆成更细的原子边界，但这份规格已经足够庞大，他认为这样就够了。

### 模型常量与 Next 公式

模型参数常量决定每类 actor 的数量：

- **TxnLogPartitions**：事务日志分区的集合，例如 {p0}；
- **Brokers**：broker 的集合，例如 {b1, b2}；
- **Clients**：客户端的集合，例如 {c1, c2}；
- **TransactionIds**：TID 的集合，例如 {tid1}。

Next 公式表示，在任意一个时间片内，一个或多个 actor 可能参与上述四个动作之一。

TLC 模型检查器可以用很小的参数探索这一初始模型的全部方面，例如 Clients={c1, c2}、Brokers={b1, b2}、TxnLogPartitions={p1}、TransactionIds={tid1}。这足以覆盖：

- 请求发给错误 broker（两个 broker、一个 TID）；
- 请求发给正确 broker 的三种情况：
  - 情况一：不存在已有的 TID 元数据。TC 创建新的 TID 元数据（生成 PID，producer epoch 从 -1 增至 0），返回 OK 的 InitPidResponse；
  - 情况二：已有 TID 元数据，且没有待完成的转换。TC 复用已有 PID，递增 producer epoch，返回 OK；
  - 情况三：已有 TID 元数据，且存在进行中的转换（因为两个客户端中的一个已经发出过请求）。TC 返回 ConcurrentTransactions。

作者给出了在 VS Code 中运行该规格的步骤：安装 TLA+ 插件；在 cfg 文件中配置模型参数；注释掉活性检查部分，取消注释"without liveness"部分；用 TLC 检查模型，并必须使用 -deadlock 参数，因为客户端在获得 PID 后会停止一切动作，TLC 会把这种情况当作死锁。示例参数为：-workers 4 -deadlock -fpmem 0.75，分别表示使用 4 个专用线程、使用 75% 的可用内存，并且不把"死锁"视为反例。

### 活性：EventuallyAllClientsGetPid

由于模型极其简单，作者设定了一个简单的活性性质："最终，每个客户端都会进入 HasPid 状态"。写成 TLA+ 即：

```
EventuallyAllClientsGetPid ==
    <>[](\A c \in Clients : client[c].state = HasPid)
```

其中 <> 表示"最终"，[] 表示"始终"。作者解释说，这个性质要求：最终所有客户端都进入并永久保持 HasPid 状态。

该性质应当成立，因为处于 Ready 状态的客户端会向随机 broker 发送 InitPidRequest。成功响应后，客户端转入 HasPid 并永远不再动作。若收到错误响应，客户端回到 Ready，并再向另一个随机 broker 发送请求。只要客户端没有获得 PID，就会一直重复。即使另一个客户端已经用同一 TID 获得过 PID，后来的客户端也只会拿到递增后的 epoch，从而 fence 掉先前的客户端。不过这一模型中尚未包含 fencing。

若模型检查器找到某个历史中有客户端永远无法获得 PID，活性性质就会被违反。作者说，这很有用：规格初期通常有很多 bug，使模型检查器无法到达合法的可达状态。他这次就有几个低级错误，导致客户端无法进入 HasPid。他的结论是，活性性质是很好的测试。

### 公平性

作者说，接下来是难点：公平性。

公平性限制系统如何推进。对一个能够推进的系统来说，什么也不做是合法的。模型检查器会穷尽状态空间，其中可能存在这样一个状态：某个 TC 从未处理过客户端发给它的消息。消息没有丢失，只是 TC 一直没有去处理。换言之，能发生并不等于一定会发生。如果不指定公平性，模型检查器就会判定上述活性性质不成立。

作者先设定为不指定公平性，并使用最小参数：TxnLogPartitions = {p0}，Brokers = {b1}，Clients = {c1}，TransactionIds = {tid1}。模型检查器给出违反活性的反例：

1. 初始状态；
2. SendInitPidRequest(c1, b1)；
3. ReceiveInitPidRequest(b1, c1)；
4. CompleteInitPidRequest(b1, p1)。

此时，有一条发给客户端 c1 的消息在途，但它从未被处理。

因此作者要设定公平性。他介绍了两种：

- **弱公平**（weak fairness）：如果一个动作持续使能，它最终一定会发生。这是最常见的公平性形式。
- **强公平**（strong fairness）：如果一个动作无限次使能，它最终一定会发生。想象一个动作反复地使能、禁用、再使能，强公平要求它最终发生。

作者解释了为什么动作要带参数，即指明涉及哪些客户端、broker 和分区。如果把非确定性的选择放在动作内部，Next 就会写成四个无参数的动作，而每个动作内部以 \E 选择客户端与 broker。这时若对每个动作施加弱公平，问题就来了。例如，只有一个客户端、两个 broker 的情况下，模型检查器也会报错，因为存在如下循环：

- 第一步：c1 向 b2 所在的 TC 发送 InitPidRequest；
- 第二步：b2 的 TC 收到请求，但它不是正确的 TC，返回 NotCoordinator 错误；
- 第三步：c1 收到错误响应，回到 Ready 状态；
- 然后回到第一步。

c1 一直不选择正确的 broker，固执地发给错误的那个。作者认为这种情况理论上不太可能发生，但它确实构成一条违反活性的无限路径。

作者说，将来还可能出现其他例子。假设有两个客户端，各自使用不会冲突的不同 TID。若没有包含客户端身份的弱公平，c1 和 c2 都可能有使能的动作，但只有 c1 在推进，c2 的某个动作虽然一直使能，却从未被执行。这同样可能违反活性性质。

因此，活性应当按涉及的客户端、broker 与分区来表达，确保每一方都有推进的机会。作者的做法是：

- 对所有客户端的 ReceiveInitPidResponse 施加弱公平；
- 对所有 broker 与客户端组合的 SendInitPidRequest、ReceiveInitPidRequest 施加弱公平；
- 对所有 broker 与分区组合的 CompleteInitPidRequest 施加弱公平。

这保证了：如果客户端能向某个 broker 发送 InitPidRequest，它最终会这样做。于是，客户端不会一直选择同一个（错误的）broker，而必须最终在所有 broker 中做出选择，直到进入 HasPid 状态为止；并且每个客户端、broker 和分区都有推进的机会。

但是，问题仍然存在。模型检查器仍然报告活性性质被违反，轨迹与之前完全一样。作者的解释是：每当客户端发出 InitPidRequest，SendInitPidRequest 对该客户端就被禁用。因此 ReceiveInitPidRequest(b, c) 是无限次使能，而不是持续使能。这种情况需要强公平。作者把 WF_vars(ReceiveInitPidRequest(b, c)) 改为 SF_vars(ReceiveInitPidRequest(b, c))，之后模型检查器不再发现问题。

### 运行规格与状态数

作者使用 VS Code 中的 TLA+ 插件运行规格。cfg 文件中有两段需要注意：模型参数，以及 WITH LIVENESS 与 WITHOUT LIVENESS 两段，两者只启用其一。

开启活性检查、参数为 partitions=1、TIDs=1、clients=2、brokers=2 时，最长轨迹为 18，唯一可达状态为 968，约 1 秒。作者给出几组数据（使用 16 个 worker、32 GB 内存）：

- partitions=1，TIDs=1，clients=2，brokers=2：最长 18，唯一状态 968，约 1 秒；
- partitions=2，TIDs=2，clients=2，brokers=2：最长 18，唯一状态 23312，约 1 秒；
- partitions=2，TIDs=2，clients=2，brokers=3：最长 24，唯一状态 322596，用时 8 分 33 秒，其中大部分时间花在最后的活性检查上。

作者指出，活性检查较慢，原因有两点：活性检查部分是单线程的，TLC 会先用全部线程探索状态，然后进入单线程的活性检查阶段，最后还有一次耗时很长的最终活性检查；并且在做活性检查时，无法使用两种关键的状态空间缩减技术：

- **对称集（symmetry sets）**：告诉 TLC 某些集合参数是对称的。对称性会把仅在可互换元素上有区别的状态合并为一个。例如，若 b1 作为初始 leader，没有对称性时，TLC 会为 b1、b2、b3 各自作为 leader 的情况分别生成一个初始状态；有了对称性，TLC 只需选一个 broker 作为初始 leader 并只探索由它出发的状态。
- **视图（views）**：告诉 TLC 计算状态指纹时包含哪些变量。可以省略那些不影响"唯一状态"判定的变量，从而减少要探索的状态数。

### 不做活性检查时的状态缩减

作者说，可以只检查不变式，并对客户端、broker、TID 与事务日志分区使用对称集。在 cfg 中，活性段被注释掉，取消 SPECIFICATION Spec 与 SYMMETRY Symmetry 的注释即可。数据如下：

- partitions=2，TIDs=2，clients=2，brokers=3：唯一状态 7052，约 10 秒；
- partitions=2，TIDs=2，clients=3，brokers=3：唯一状态 492040，约 1 分 6 秒。

作者还可以用视图让 TLC 在状态指纹中不包含某些变量。他的视图包含除"已处理消息集合"之外的全部变量。原因是：已处理消息集合不影响当前状态，却会改变指纹。当 TLC 把它纳入指纹时，状态空间会形成很长的链，即一连串失败的尝试，最终才到达成功的那次尝试。这是因为已处理消息也成了指纹的一部分，使得"之前发生过什么"渗入了状态的指纹。

作者用一个示意图解释这个差异：去掉已处理消息后，最大长度 5、唯一状态 10；包含已处理消息后，最大长度 11、唯一状态 33。

他的模型把已处理消息从 messages 集合移入 messages_discard 集合。这样做是为了让 trace 更容易阅读，可以清楚看到哪条消息被处理。

加入视图后，结果为：

- partitions=2，TIDs=2，clients=2，brokers=3：最长 16，唯一状态 1839，约 10 秒；
- partitions=2，TIDs=2，clients=3，brokers=3：最长 24，唯一状态 37546，约 20 秒。

作者总结，对称与视图对状态空间的缩减作用很大。随着模型变得更复杂，穷举检查大概只能做安全性检查。活性检查与对称性不兼容，与视图一起使用有时也会出问题，因为它可能检测出虚假的环。活性检查将来只能借助模拟模式进行。

### 本篇结尾的决策清单

作者列出这份初始规格中做出的决策：

- actor 之间如何通信；
- actor 状态如何用变量表示；
- 行为如何拆分为离散的原子动作；
- 如何设置公平性以支持所需的活性检查；
- 如何使用对称与视图进行状态空间缩减。

下一篇将讲 Fizzbee 规格的初步写法，并与 TLA+ 做初步比较。

## 第三篇：如何对 TLA+ 规格建立信心

原题：Verifying Kafka transactions - Diary entry 3 - Getting confidence in the TLA+ spec（2024-12-04）

作者说，前一天忘了写如何确认 TLA+ 规格确实在做他期望的事情。模型检查要探索数百万甚至数十亿个状态，因此你无法总能看到某些本应可达的状态确实被到达。规格中常见的一类错误，是让状态空间中合法的部分变得不可达，而你对此毫不知情。TLA+ 的实践者因此都很多疑，对早期的成功持保留态度。下面是他为这份初始规格建立信心的做法。

### 度量一：使用活性性质

上一篇中的活性性质 EventuallyAllClientsGetPid 表明，最终所有客户端都能获得 PID。活性问题对于确认"你期望最终发生的事情确实会发生"非常有用。

### 度量二：用一个会被违反的不变式强制触发 ConcurrentTransactions

如果客户端 c1 向正确的 broker 发送了有效的 InitPidRequest，TC 会在事务日志中写入一条记录。若客户端 c2 随后向同一个 broker 发送 InitPidRequest，它应当收到 ConcurrentTransactions 错误。

作者定义了一个 TestInv 不变式，内容是"不存在 code 为 ConcurrentTransactions 的 InitPidResponse"。这表示不存在这样一个 InitPidResponse。作者故意把这个不变式写成会被违反的形式，以便让 TLC 给出能到达该状态的轨迹。

这需要两个客户端和一个 broker 作为最小参数。TLC 找到了违反该不变式的反例，轨迹为：

1. 初始状态；
2. SendInitPidRequest(c2, b1)；
3. SendInitPidRequest(c1, b1)；
4. ReceiveInitPidRequest(b1, c1)；
5. ReceiveInitPidRequest(b1, c2)。

原文配有该轨迹的示意图。

### 度量三：用一个会被违反的不变式强制触发 NotCoordinator

作者把 TestInv 改为"不存在 code 为 NotCoordinatorForTransactionalId 的 InitPidResponse"。这需要一个客户端、两个 broker、一个分区和一个 TID 作为最小参数。TLC 找到的反例为：

1. 初始状态；
2. SendInitPidRequest(c1, b1)；
3. ReceiveInitPidRequest(b1, c1)。

检查第 3 步的状态，可以看到 TID 映射到了 p1（t_to_p_mapping），而 p1 归 b2 所有（tc_part_metadata）。因此 b1 拒绝了该请求。原文配有对应的示意图。

作者说，有了这三项度量，他对规格的正确性已经相当有信心。

### 对初始状态的修改：从 \E 改为 CHOOSE

在初始状态中，TID 到事务日志分区的映射，以及 broker 到分区的映射，原先都使用存在量词（\E，即"存在"）。这使 TLC 会探索每一种起始映射组合。随着模型参数变大，状态空间因此膨胀得很厉害。

作者决定把初始状态限定为一种组合：TID 到分区、分区到 broker 的映射都均匀分布。为此，他把 \E 替换为 CHOOSE。

作者解释了两者的区别。如果映射的集合有两个成员，使用存在量词时，模型检查器会先选择其中一个进行探索，再选择另一个进行探索，也就是沿两条替代路径（两个"平行宇宙"，即两种选择都做了）分别探索。CHOOSE 则基本上是从多个中做出单一选择。因此 CHOOSE 常常是一个糟糕的选择，因为它会阻止完整的状态探索。作者在这里愿意接受这种缩减，之后可能会把存在量词放回去。

他的写法如下。原式是对所有映射取存在量词，形式为：对每一个 TID 到分区的映射，再对每一个 broker 到分区子集的映射，满足若干约束。新式是用 LET 声明两个 CHOOSE：

- tid_to_part_mapping 为满足 BalancedTidToPartSpread(mapping) 的一个 TID 到分区映射；
- b_partitions 为满足 BalancedBrokerToPartLeadership(mapping) 的一个 broker 到分区子集映射。

作者把约束放在独立的公式中，并加上"映射必须均衡"的要求。具体细节他留给读者去规格中查看。这进一步减小了状态空间。

## 第四篇：编写初始 Fizzbee 规格

原题：Verifying Kafka transactions - Diary entry 4 - Writing an initial Fizzbee spec（2024-12-05）

作者说，他写了一份与 TLA+ 规格等价的 Fizzbee 规格，并在这里讲解他做出的决策，以及两种工具之间的比较。Fizzbee 与 TLA+ 在许多方面很像，但它不限于原子动作，并且有自己的一套写法与运行方式。

### 决策一：原子动作

Fizzbee 与 TLA+ 在许多方面相似，但一个重要差别是：Fizzbee 不要求动作必须是原子的。若需要原子性，就必须把动作以及它调用的函数标为 atomic。否则，模型检查器会探索动作执行到一半就让出控制权的状态空间。

作者的第一个决策点是：是否让动作原子化。他选择了原子化，理由是：否则他就必须为存在临界区的地方建模锁，而这份规格本身已经足够复杂。原子动作默认就是最合理的选择。

作者的 Fizzbee 版本与 TLA+ 设计保持一致，使用相同的四个动作，覆盖相同的行为，存储相同的状态。他说，将来可能不总能保持一致，因为 Fizzbee 与 TLA+ 不同，最好的设计未必是完全对齐的。

### 决策二：角色（role）

Fizzbee 有一个角色（role）的概念，类似于类：

- 可以实例化多个角色；
- 每个实例可以持有私有的局部状态；
- 每个实例都有方法。在 Fizzbee 中，方法分为动作（action，由模型检查器调用）和函数（func，可被动作或其他函数调用）。

这份 Fizzbee 规格有三个角色，并包含如下动作或函数：

- Client（角色）
  - SendInitPidRequest（动作）
  - ReceiveInitPidResponse（动作）
- TransactionLogPartition
  - Append（函数）
  - AdvanceHwmAndReturnEntry（函数）
- TransactionCoordinator
  - ReceiveInitPidRequest（动作）
  - CompleteInitPidRequest（动作）

初始状态按照与 TLA+ 规格相同的模型参数实例化各个角色。模型参数在文件顶部定义和设置，这里没有单独的 cfg 文件。原文中的参数为：broker 数 2、客户端数 2、事务日志分区数 1、TID 数 1。

### 决策三：网络

网络的建模方式与 TLA+ 非常相似。TLA+ 中是一个集合，每条消息包含源与目的地；作者的 Fizzbee 规格则是一个映射（map of sets）：键是接收方（客户端与 TC），值是该接收方的无序在途消息集合。

作者也不需要 Fizzbee 中的已处理消息集合，因为轨迹本身就能清楚看出哪些消息已被处理，不必再加这个额外的集合。这一点有好处：Fizzbee 没有视图（View）功能，无法像在 TLC 中那样把它从状态指纹中隐去。而在 TLC 中，这个集合若参与指纹会让状态空间膨胀。

网络相关的三个原子函数为：

- NetReply：把应答消息放入它接收方的缓冲区，并从源方缓冲区移除已处理的消息；
- NetSend：把消息放入目标方的缓冲区；
- NetMsgProcessed：从源方缓冲区移除已处理的消息。

各动作的逻辑与 TLA+ 等价，用 Starlark 书写。Starlark 是 Python 的一个子集，并加上 Fizzbee 自己的 DSL。作者没有逐一解释每个动作，而是请读者自行阅读并与 TLA+ 对照，判断两者是否等价。

### 与 TLA+ 的初步比较

作者在比较中提出了几点值得注意的地方，除了 Fizzbee 的学习曲线更浅之外。

**其一，Fizzbee 不必原子。** 作者已经讲过这一点，它是两者最大的区别之一。他选择原子动作，是因为它更易推理，避免了锁的需要，并减小了状态空间。但在更简单的规格中，他认为非原子是非常好的特性。

关于锁，作者说，实际上并不建模锁，只是把代码块标记为原子，例如：

```
action DoSomething:
    atomic:
        self.x = self.x + 1
        self.y = self.y + 1

    atomic:
        self.a = self.a + 1
        self.b = self.b + 1
```

上面的代码先原子地使 x 与 y 各加一，再原子地使 a 与 b 各加一。

**其二，如何知道状态何时改变。** 在 TLA+ 中，一步会把系统从一个状态带到另一个状态。当前状态中的变量值是不可变的，只能给下一状态的撇号变量（primed variables）赋值，例如 ctr' = ctr + 1。这使状态何时被改变非常清楚。

在 TLA+ 中，同一步的同一个撇号变量只能赋值一次。如果要在一步中多次递增计数器，需要借助中间值，再把最终值赋给撇号变量。例如用 LET 写成：

```
LET ctr1 == ctr + 1
    ctr2 == ctr1 + 1
IN ctr' = ctr2 + 1
```

Fizzbee 没有这种限制，写起来可以简单得多。例如：

```
role Counter:
    action Init:
        self.ctr = 0

    atomic fair action IncTwice:
        self.ctr = self.ctr + 1
        self.ctr = self.ctr + 1
```

但它是一把双刃剑：有时你会在不自知的情况下改变了状态。

在 Fizzbee 中，数据像 Python 一样按值或按引用传递。一个 actor（A）有可能拿到另一个 actor（B）数据的引用，并无意中修改 B 的状态。作者说，这在他写 Paimon 或 Iceberg 规格时（他不记得是哪一个）发生过：一个客户端角色从对象存储角色取得一个对象，修改后准备作为新对象写回，结果修改同时改变了对象存储中的原始对象，因为两者持有的是同一个引用。JP 为他提供了 deepcopy 函数，让对象存储角色返回副本而非引用。作者给出的例子为：

```
role ObjectStore:
    atomic func Read(file_id):
        if file_id in self.objects:
            obj = self.objects[file_id]
            obj_copy = deepcopy(obj)
            return obj_copy
        else:
            return None
```

在角色内部，按值与按引用传递也可能让你出问题，尤其当你习惯了 TLA+ 中状态变更必须显式书写的语义时。作者给出了一个例子：

```
invariants:
  always c.ctr <= 3  # This statement is always true
  always len(c.arr) <= 3

action Init:
    c = Counter()

role Counter:
    action Init:
        self.ctr = 0
        self.arr = []

    atomic func Inc(ctr, val):
        ctr = ctr + val

    atomic fair action IncTwice:
        self.Inc(self.ctr, 1)
        self.Inc(self.ctr, 1)

    atomic func Append(ar, val):
        ar.append(val)

    atomic fair action AppendTwice:
        self.Append(self.arr, 1)
        self.Append(self.arr, 1)
```

在 playground 中运行，结果是模型检查失败，输出 Invariant 报错及如下轨迹。轨迹依次为：Init 后状态 arr 为空、ctr 为 0；经过 AppendTwice 后 arr 为 [1, 1]；再经过一次 AppendTwice 后 arr 为 [1, 1, 1, 1]。作者指出，ctr 从未被递增，因为整数是按值传递的；而列表被追加，因为列表是按引用传递的。

作者的结论是：这不是对 Fizzbee 的重大批评，只是提醒要小心如何修改状态。与现实中的编程一样，要清楚你在按值还是按引用传递。若角色之间交换的数据不应被接收方修改，就要确保它是副本，否则就使用 deepcopy。

### 运行规格

可以在 Fizzbee 的 playground 中运行规格。作者则是在本机运行，一台是他的 macOS 工作机，另一台是 Windows 工作站上的 Linux 虚拟机。

运行方法为：安装 Bazel，克隆 Fizzbee 仓库，在仓库目录中执行 bazel build //…，然后用 ./fizz path/to/spec.fizz 运行规格。

与 TLA+ 相比，运行时还有一些差别：

- **内存与溢出**。TLC 内存耗尽时会把状态溢出到磁盘，而 Fizzbee 不会。因此对于非平凡的规格，需要大量内存，或者足够的交换空间（swap）用于虚拟内存增长。作者在 VMware Workstation 中的 Linux 虚拟机默认只有 2 GB swap，他通常将其增至至少 2–30 GB，以留出余量，避免被 OOM Killer 杀掉。但他说，依赖更大的 swap 不太实用，它会显著拖慢 Fizzbee，还会损耗 SSD。
- **并行**。TLC 是多线程的，而写作时 Fizzbee 是单线程的。它可能难以暴力检查大型状态空间，这是一个很大的差距。
- **活性检查**。Fizzbee 的活性检查与 TLC 略有不同，作者会在单独的文章中讨论。本篇只做常规的安全性检查。
- **对称性**。Fizzbee 支持对称性。作者通过把角色设为对称或不对称来开启或关闭它。他刚写过一篇关于对称性的博文，并为测试对称性另外制作了一份 Fizzbee 规格的对称版本。
- **视图**。Fizzbee 没有视图。这份规格不需要视图，因为它完全不需要已处理消息集合。

### 与 TLC 的基准对比

作者比较了 Fizzbee 与 TLC 的运行时间，并记录了唯一状态数。作者期望，在当前阶段，两者的唯一状态数应当相同，因为规格本质上等价。

测试环境为：16 个 CPU 线程、64 GB 内存、1 TB 的三星 970 Pro 硬盘。结果如下（每格为"状态数 / 用时"）：

| 配置 | TLC（无对称） | TLC（对称） | Fizzbee（无对称） | Fizzbee（对称） |
|---|---|---|---|---|
| Parts=1, TIDs=1, Clients=1, Brokers=1 | 5 / 4s | 5 / 4s | 5 / 1ms | 5 / 1ms |
| Parts=1, TIDs=1, Clients=2, Brokers=2 | 316 / 7s | 163 / 7s | 316 / 1s | 162 / 1s |
| Parts=1, TIDs=1, Clients=3, Brokers=3 | 15,498 / 8s | 1919 / 8s | 15,498 / 1m 4s | 1802 / 39s |
| Parts=1, TIDs=1, Clients=4, Brokers=4 | 1,023,928 / 23s | 18,707 / 10s | 见注 1 | 见注 2 |
| Parts=2, TIDs=2, Clients=4, Brokers=4 | 17,002,489 / 2m 27s | 150,557 / 1m 12s | - | - |
| Parts=2, TIDs=2, Clients=4, Brokers=4 | 77,440,456 / 10m 35s | 713,859 / 16m | - | - |

- 注 1：作者在 5 小时后终止了该进程，它此时已经用掉了几乎全部剩余的交换空间（180 GB）。
- 注 2：对称性的前期计算花了 41 分钟，之后运行非常慢，作者将其终止。

作者的观察是：在较小的参数下，无对称时两者的唯一状态数相同，符合预期。开启对称后两者存在轻微差异，例如 162 与 163、1802 与 1919，作者说当时没有时间深究。

在 4 个客户端、4 个 broker 的情形下，Fizzbee 计算对称排列需要 41 分钟。作者指出，TLC 总体上处理对称排列也会吃力，不过集合要稍大一些（见作者此前关于对称性的文章）。作者的 TLC 在 4 个客户端、4 个 broker 的对称排列上表现得相当轻松。他的结论是，Fizzbee 在 4 个客户端、4 个 broker 时，无论有无对称性都无法应付。

Fizzbee 在较大状态空间上吃力的原因有三点：模型检查器仍然是单线程的；内存耗尽时不溢出到磁盘（必须保证有足够的交换空间，而交换空间很慢）；使用对称性时需要更小的集合。

### 模拟模式

作者说，并非一切都没有希望。TLC 与 Fizzbee 都支持模拟模式（simulation mode）。

BFS 的暴力模型检查会穷尽探索全部可达状态，覆盖完整；而模拟模式则是随机采样状态空间中的路径，因此更快，但不穷尽。模拟模式的并行性很好，因为每个工作线程都独立地探索随机路径，不存在多个线程共享的 BFS 栈。它也不需要保存状态指纹，存储需求更低。模拟模式也不需要对称性，因此可以使用更大的集合作为模型参数。缺点是它不是穷尽的。不过，作者常将其用于无法暴力检查的大模型，它依然能有效地发现缺陷，有时还非常快。

Fizzbee 是单线程的，但作者比较了 TLC 使用 14 个 worker 完成 14000 次模拟与 Fizzbee 一个进程完成 1000 次模拟的时间，参数为 Brokers=4、clients=4、TIDs=2、partitions=2：

- TLC 使用 14 个 worker，在 20 秒内完成 14000 次模拟；
- Fizzbee 在 4 分 4 秒内完成 1000 次模拟（作者假设，14 个进程各自完成 1000 次模拟也会用大约相同的时间）。

作者使用 Fizzbee 的模拟模式时，通常会启动与 CPU 线程数相当的多个 Fizzbee 进程（留出几个线程作为余量）。

作者说，这与他运行 Fizzbee 的主观体验相符：它比 TLC 慢。但这并不意外，因为 Fizzbee 仍然较新，只有一位开发者，优化模型检查器在路线图上。他说，这一性能差距他还会多次提到。

### 结语

作者的最后看法是：Fizzbee 落后于 TLC。但 Fizzbee 的主要价值在于，它允许用 Python 写形式化模型，同时保留 TLA+ 的语义。他认为，人们之所以选择 Fizzbee，很可能是因为不喜欢 TLA+ 的语法。在愿意为模型检查投入更多硬件的前提下，它可能让人更高效，这是一个有效的取舍。作者将把读者交给当前的 TLA+ 规格与 Fizzbee 规格，让读者自行判断。活性检查的话题留待后文。作者说写这些日记让他慢了下来，因此要先埋头推进规格，下周再汇报最新进展以及关于活性的那篇文章。

## 第五篇：TLA+ 中的 AddPartitionsToTxn

原题：Verifying Kafka transactions - Diary entry 5 - AddPartitionsToTxn in TLA+（2024-12-22）

作者在开头说明，他是从 Kafka 代码中逆向工程出 TLA+ 规格的，因此过程中可能出现错误，或误解协议的某些方面，这些会在之后修正。他还说，自己混淆了几个 KIP，之后会在更深入理解后把它们厘清。

这一篇讲的是第二版 TLA+ 规格，新增了以下内容：

- AddPartitionsToTxn 的请求与应答；
- 事务协调器（TC）选举，使事务日志分区的 leader 可以在 broker 之间迁移；
- producer fencing，以及部分中止事务的逻辑。

作者提醒，message、entry 与 record 基本是同一回事，他之后大多使用 record 这个词。

### AddPartitionsToTxn 的语义

AddPartitionsToTxn 请求告诉 TC：一个或多个普通主题分区（注意不是事务日志分区）已被加入某个事务。事务提交或中止时，应向这些分区中的每一个写入一条事务标记（transaction marker）记录。这些标记构成记录可见性逻辑的一部分。

作者提醒，Kafka 为高吞吐做了优化，因此无论事务最终是提交还是中止，一批批记录都会被写入日志。事务控制的是这些记录的可见性，而不是决定它们是否写入日志。

### 快乐路径与 fencing 路径

对于开启事务的 producer，作者给出了当前的快乐路径（原文配有示意图）：producer 获取 PID，并把第一批分区添加到事务中。

作者说，客户端一旦添加完所有主题分区，就不再做任何事情，因为目前还没有建模其他逻辑。

当然，事情也可能出错。在快乐路径之后，另一个 producer 可能用同一个 TID 发送 InitPidRequest，导致原来的 producer 被 fence，其打开的事务被中止。原文给出了这条路径的示意图：另一个 producer 用与第一个 producer 相同的 TID 获取 PID。

还有其他异常路径。例如，事务日志分区的一次选举会导致 NotCoordinator 错误。作者说，这只是一个小插曲：一个拥有未完成事务的客户端，只需要找到新的 TC，并使用新的 TC 恢复其事务活动即可。

### 当前规格已包含的内容

作者总结，规格已经变得大了很多，目前包括：

- InitPidRequest/response：
  - 通过 producer epoch 递增实现 fencing；
  - 中止被 fence 的 producer 的事务。
- AddPartitionsToTxnRequest/response：
  - 包括拒绝被 fence 的 producer。
- 事务日志分区选举：
  - 把某个 TC 选为事务日志分区的新 leader；
  - 使当前 leader 变为 follower，从而使那些在该 TC 上有未提交的在途条目的客户端收到错误响应。

作者说，ReceiveInitPidRequest 动作正在变得很大，并且还会继续变大，因为它可能引发一系列与 producer fencing 和中止进行中事务相关的动作。

### 本轮的四项建模决策

作者在这一版中面临四个问题：

1. 如何建模回调（callback）？
2. 如何建模复杂的子系统？例如，每个事务日志分区都在运行 Kafka 复制协议，但作者不想把复制协议纳入这份规格。TC 的选举由 KRaft 控制器控制，他也不想在这份规格中建模 Raft。
3. 如何设计规格，既能支持有效的活性性质，又能限制状态空间？
4. 在 producer 尚未写入记录的阶段，有哪些安全性性质可以验证？

### 如何建模回调与 future

在 Scala 代码中，当 TC 写入一条日志条目时，它会同时定义该条目被提交之后应执行的代码，例如发送回复、更新事务元数据。这段代码只在条目提交成功或失败之后才执行，而且很可能是由另一个线程在稍后执行。在此期间，许多事情可能已经发生变化：写入可能成功了，TC 可能已经失去了该事务日志分区的 leadership，producer 可能已被 fence，等等。同时，可能需要执行的动作也有多种：向客户端发送响应、更新事务元数据、写入事务标记、向事务日志分区追加另一条条目，等等。

编程中，我们可以通过回调、promise/future、completable future、协程等方式，编写在异步工作结果出来后再执行的代码。TLA+ 没有这些机制。因此作者的做法是：把足够的数据写入每一条事务日志条目，使得一个单独定义的动作（即"回调逻辑"）能够利用这些数据完成必要的工作，例如向客户端发送回复或修改状态。其中一部分数据，就是回调要发送给 producer 的成功或失败响应。

据此，规格中有一个动作 CommitTxnLogAppend。它把一条日志条目复制到 follower 副本，推进 HWM，并执行该已提交条目对应的回调逻辑。CommitTxnLogAppend 包含几个子公式：

- HandleInitPid
- HandleAddPartitions
- HandlePrepareAbortOrCommit
- HandleCompleteAbortOrCommit

因此，作者预计 CommitTxnLogAppend 会相当大，因为它要容纳许多不同的回调。另外，ReceiveInitPidRequest 也会很大，因为它可能引发较大的扰动，例如中止事务等。

### 如何建模复杂子系统

TLA+ 的一个优点是可以自由选择抽象层次。作者为事务日志分区选择的抽象是：每个 TC 对应一个数组（TLA+ 中称为序列）。作者从他的 Kafka 复制协议规格中知道，一个分区具有以下关键性质：

- 时间顺序；
- 支持 MinISR−1 个故障而不丢失已提交的条目；
- （有效的）HWM 单调。

作者说，他可以让这个复制数组以简单的方式运行，同时满足这些性质。于是事务日志分区被建模如下：

- 当 TC 需要写入一条日志条目时，它把该条目写入自己的本地分区数组；
- CommitTxnLogAppend 动作原子地把本地事务日志分区的一条条目复制到所有 follower 副本，并推进 HWM；
- leader 选举直接发生。变成 follower 的原 leader 会把其本地日志（即事务日志分区）截断到 HWM。在这个极其简化的抽象中，这是安全的，因为本规格中 HWM 是单调的。

作者说，这个模型极度简化，若将来看到必要，他可能会让它更复杂，但目前尽量保持简单。

至于 KRaft 控制器，作者也做了很大程度的抽象。它不是规格中的复制组件，只是表现为：它负责的任何状态变更都是一致的。在这里，它可以把任何担任事务日志分区 follower 的 TC 选为新 leader。之所以可以这样做，是因为复制与 HWM 的推进都是原子的，因此它不可能选错 TC 作为分区 leader。

### 如何设计规格以支持有效的活性性质

作者说，他在两篇关于活性性质的文章中讨论过其中的细微之处。在第二篇中，他讨论了如何在不破坏活性性质的前提下约束一个无限的状态空间。他的总体思路是："控制扰动（stones），而不是控制恢复（ripples）"。

限制状态空间的常用办法，是限制某些动作发生的次数。例如在 Raft 规格中，限制可以触发多少次选举，以及可以写入多少条条目。但对于选举次数这种限制，反而可能破坏活性性质。例如，一个 Raft 集群本来运行正常，但几个节点同时触发选举，结果打成平局，这时必须再来一次选举，集群才能继续推进。如果限制了触发选举的次数，活性性质就可能被违反。

作者的做法是：只限制引起扰动的动作，绝不限制恢复动作。在 Raft 中，选举本身就是一种恢复。因此，作者对 Raft 的建模方式是：限制节点崩溃的次数，或节点可见性丢失的次数，然后让随之而来的选举运行，直到选出新的 leader。

回到 Kafka 事务规格。若没有任何控制，它的状态空间是无限的，原因有两个：

1. 每次事务日志分区选举都会使该分区的 leader epoch（也称 coordinator epoch）递增。若可以无限选举，它就会无限递增。
2. 当建模了多个客户端时，两个客户端可能陷入"互相斗争"的局面，它们不断使对方被 fence，导致 producer epoch 无限增长。

作者用以下控制来避免这两种情况：

- 限制事务日志分区选举的次数。作者目前尚未建模 TC 崩溃或死亡，因此选举是扰动，而不是恢复；
- 当客户端收到 ProducerFenced 错误码的应答时，它会永久停止。这防止了无限的客户端互相斗争。对于 ConcurrentTransactions 或 NotCoordinator 之类的其他错误，客户端仍可重试，因为这些错误可以归为恢复。这依然允许测试多个客户端并发地执行事务，只需在 Clients 常量中包含足够多的客户端，即可覆盖你想测试的事务尝试次数。

有了这些控制，作者得到以下两条活性性质：

1. 每个客户端最终都会在某个时刻获得 PID；
2. 至少有一个客户端最终能把所有主题分区都添加到事务中。有些客户端可能因为被 fence 而提前终止，但至少应该有一个客户端能成功把所有分区添加到事务中。

### 在这一阶段可以建模的安全性性质

由于 producer 尚未向主题分区写入任何记录，作者能验证的安全性性质包括：

- 对同一事务日志分区而言，不可能有两个 TC 在同一个 coordinator epoch 下都是其 leader。两个不同的 TC 可以同时认为自己是某个事务日志分区的 leader，但它们的 epoch 必须不同；
- 两个客户端不可能拿到相同的 PID 与 producer epoch 组合。允许两者拿到相同的 PID，但 epoch 必须不同。

### 下一步

作者接下来要在 Fizzbee 规格中实现同样的逻辑。之后，他计划加入以下协议部分：

- producer（客户端）可以向主题分区写入记录；
- Log Stable Offset（LSO），它控制主题分区的记录可见性；
- 事务标记（transaction markers），它同样控制可见性。

作者说，他会暂时不讨论客户端结束事务（即提交或中止由客户端发起的事务），只实现因 fencing 而中止事务的逻辑。
