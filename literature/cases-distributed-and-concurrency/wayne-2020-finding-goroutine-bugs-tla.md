# 用 TLA+ 捕获真实的 Go 协程并发死锁：语言并发原语的 PlusCal 降维模板

> 作者：Hillel Wayne
> 出处：个人博客 *Finding Goroutine Bugs with TLA+*（2020 年 9 月 25 日），https://www.hillelwayne.com/post/tla-golang/
> 类型：中文精读整理（原文版权归原作者/出版方所有）

这篇整理自 *Practical TLA+* 作者 Hillel Wayne 发表于个人博客的案例教学文章《Finding Goroutine Bugs with TLA+》（2020 年 9 月 25 日）。文章直接取材自 Chris Siebenmann 在博客《Even in Go, concurrency is still not easy》中披露的一段真实 Go 生产死锁代码（仅 23 行），手把手演示如何将一段包含 `go` 动态协程派生、`defer` 延迟清理、带缓冲信号量通道（buffered channel）和无缓冲握手通道（unbuffered channel）的既有 Go 代码，降维翻译为约 75 行 PlusCal / TLA+ 规约，在完全不写额外安全不变式的情况下，仅凭 TLC 默认的死锁检测就在极小实例（3 协程、2 令牌）上 7 步复现死锁，并逐一验证三种候选修复方案。这篇文章能回答几个具体问题：为什么针对资源阻塞类存量代码有时根本不必手写复杂断言；如何把不支持动态创建进程和延迟回调的静态 PlusCal 映射到 Go 的 `go`、`defer` 与两类通道语义；把状态放在无缓冲通道的发送端而非接收端背后有什么语言语义考量；以及作者为何在成功抓出 bug 之后反而坦诚反思“对 Go 通道建模，Spin 可能比 TLA+ 更顺手”。

## 一、存量 Go 代码现场与死锁机理

文章切入的是一段极短却极具迷惑性的真实 Go 并发代码 `FindAll()`：

```go
func FindAll() []P { // P = process data
    pss, err := ps.Processes()
    [...]
    found := make(chan P)
    limitCh := make(chan struct{}, concurrencyProcesses)

    for _, pr := range pss {
        limitCh <- struct{}{}
        pr := pr
        go func() {
            defer func() { <-limitCh }()
            [... get a P with some error checking ...]
            found <- P
        }()
    }
    [...]

    var results []P
    for p := range found {
        results = append(results, p)
    }
    return results
}
```

这段代码的本意很常见：主协程遍历进程列表 `pss`，用容量为 `concurrencyProcesses` 的带缓冲通道 `limitCh` 当并发信号量限流，每拿到一个配额就 `go` 启动一个工作协程去收集进程数据 `P`，完成后把结果发进无缓冲通道 `found`，并在 `defer` 中归还 `limitCh` 令牌；主协程在循环结束后用 `for p := range found` 收集全部结果。

死锁陷阱正如 Chris Siebenmann 所总结的：**一旦进程数超过并发上限 `concurrencyProcesses`，主协程就会在 `limitCh <- struct{}{}` 处阻塞等待令牌释放；而已经启动的工作协程必须先把结果成功发给无缓冲通道 `found`，才能走到函数退出触发 `defer` 释放 `limitCh`；偏偏唯一的 `found` 消费者就是被卡在 `for` 循环里的主协程自己。** 双方陷入经典循环等待。

## 二、建模前规划：省略什么，以及三大 Go 原语的降维法

在写第一行规约之前，作者先做了清晰的取舍和规划：

1. **属性层极简——直接借助 TLC 默认死锁检测**：形式化规约通常分“描述系统”与“描述性质”两部分。因为这里只找死锁，作者刻意不写任何自定义安全/活性不变式（同时提醒：生产级规约仍应补上类型不变式等健全性检查），完全依赖 TLC 默认内置的死锁检测功能。
2. **载体选择——选用 PlusCal**：由于 Go 代码呈强顺序控制流且 PlusCal 更易让不熟悉纯 TLA+ 的读者看懂，作者选择 PlusCal（虽然提前预判到这会在无缓冲通道建模上带来一点“阻抗失配”，但整体利大于弊）。
3. **砍掉所有业务与非关键语义**：
   - 彻底忽略通道里传输的数据值 `P`、具体计算与错误处理分支（“先写能有效捕获行为的最简规约，再按需增量加细节”）；
   - 不模拟 `for p := range found` 的通道关闭（`close`）机制，直接改写为接收固定次数 `NumRoutines`——因为本次死锁并不依赖关闭通道，避免引入无关复杂度。
4. **把 `go` 和 `defer` 降维成静态 PlusCal 原语**：
   - **动态 `go` 派生 → 静态进程池 + 激活标志位**：PlusCal 要求提前声明全部并发进程，无法运行时动态 spawn。作者用常量集 `Routines == 1..NumRoutines` 预建固定数量的工作协程进程，并新增映射 `initialized = [w \in Routines |-> FALSE]`；每个工作协程第一句执行 `await initialized[self]` 阻塞待命，主协程调用宏 `go(routine)` 把对应标志置为 `TRUE`，即等价模拟动态派生。
   - **`defer` 延迟清理 → 尾部独立标签**：本例中只需把释放令牌语句挪到工作协程末尾的独立标签 `B:`（作者注明，若要更忠实模拟复杂异常退出路径，也可用 PlusCal `procedure`）。

## 三、带缓冲与无缓冲通道的等价建模

Go 通道是整个规约最核心也最值得复用的部分。作者用两个状态变量统一表示全部通道：

```tla
variables
  channels = [limitCh |-> 0, found |-> {}];
  buffered = [limitCh |-> NumTokens];
  initialized = [w \in Routines |-> FALSE];
```

### 1. 带缓冲通道：坍缩为单个有界整数计数器

因为省略了消息内容，带缓冲通道 `limitCh` 只需存当前已占槽位数（初始为 0），最大容量由 `buffered[chan]` 给出：

- 发送（`send_buffered` 宏）：`await channels[chan] < buffered[chan]; channels[chan] := channels[chan] + 1;`
- 接收（`receive_channel` 宏中的缓冲分支）：`await channels[chan] > 0; channels[chan] := channels[chan] - 1;`

### 2. 无缓冲通道：破局 PlusCal 单步限制的两步握手

无缓冲通道要求发送方与接收方必须**同步握手**，否则任一方都阻塞。在纯 TLA+ 动作中可以一步联合修改双方状态，但 PlusCal 假定每一步只是单个进程执行单个动作，因此必须做显式记账——让一方先“登记阻塞”，另一方再完成配对解除阻塞。

作者决定**把等待状态记在发送方集合上**（`channels["found"]` 保存所有正在等待接收者的发送协程 ID），理由很贴合 Go 语言实际：Go 常通过 `select` 同时从多个无缓冲通道读取，把待发送者挂在通道集合上更便于后续扩展。于是无缓冲发送被写成包含两个标签的 `procedure`（允许两步之间被其他进程打断）：

```tla
procedure send_unbuffered(chan) begin
  DeclareSend:
    channels[chan] := channels[chan] \union {self};
  Send:
    await self \notin channels[chan];
    return;
end procedure
```

对应的接收动作（`receive_channel` 宏中的非缓冲分支）则等待集合非空，并用 `with w \in channels[chan]` 非确定性地挑出一名发送者将其移出集合，从而唤醒该发送协程完成握手。（作者在脚注中严谨注明：PlusCal 的 `with` 在集合为空时本身就会阻塞，前面的 `await channels[chan] /= {}` 纯为增强可读性。）

### 3. 拼合工作协程与主协程

有了上述原语，工作协程与主协程的主体逻辑简洁得几乎与 Go 源码逐行呼应：

```tla
process goroutine \in Routines
begin
  A:
    await initialized[self];
    call send_unbuffered("found");
  B:
    receive_channel("limitCh");
end process;

process main = 0
variables i = 1;
begin
  Main:
    while i <= NumRoutines do
      send_buffered("limitCh");
      go(i);
      i := i + 1;
    end while;
  Get:
    while i > 1 do
      i := i - 1;
      receive_channel("found");
    end while;
end process;
```

## 四、7 步复现死锁与三套修复方案的逐一验真

作者用极小参数 `NumRoutines = 3`、`NumTokens = 2` 运行 TLC（文末脚注给出命令行复现参数 `tlacli check channels.tla --constant NumRoutines 3 --constant NumTokens 2 --model-value defaultInitValue`）。无需编写任何自定义不变式，TLC 立刻在 **7 个状态**内命中死锁：

1. **State 1**：初始状态，`limitCh = 0`、`found = {}`、`i = 1`，主协程在 `Main`，3 个工作协程均卡在 `A` 等激活。
2. **State 2–3**：主协程循环两次，消耗完全部 2 个令牌（`limitCh = 2`），先后激活协程 1 和 2（`initialized = <<TRUE, TRUE, FALSE>>`），进入第 3 轮（`i = 3`）时因 `limitCh = 2` 满额而被 `send_buffered` 阻塞在 `Main`。
3. **State 4–5**：协程 1、2 跨过 `A` 调用 `send_unbuffered("found")`，分别进入 `DeclareSend`。
4. **State 6–7**：协程 1、2 依次把自己放进 `found` 等待集（`found = {1, 2}`），双双停在 `Send` 标签等待接收者移出。此时：主协程卡在 `Main` 等令牌、协程 1 与 2 卡在 `Send` 等消费 `found`、协程 3 尚未初始化——**系统全员阻塞，TLC 报告死锁**。

紧接着，作者把 Chris Siebenmann 原文给出的**三套候选修复方案**逐一放进同一份 PlusCal 模型验真：

| 修复方案 | Go / 模型改动要点 | TLC 验证结果与工程备注 |
| :--- | :--- | :--- |
| 方案 1：工作协程自己抢令牌 | 把 `write_buffered("limitCh")` 从主协程 `while` 循环移入 `goroutine` 的标签 `A:`（`await initialized[self]` 之后），主协程无阻塞启动全部协程并立刻进入 `Get` 消费 `found` | **通过** |
| 方案 2：先归还令牌再发结果 | 在 `goroutine` 中对调两步顺序：先在 `A:` 调用 `receive_channel("limitCh")`，再到 `B:` 调用 `send_unbuffered("found")` | **通过**（但原文也指出：在真实 Go 代码中因为涉及错误处理，把归还令牌留在 `defer` 里更简单可靠） |
| 方案 3：把派生循环拆进独立协程 | 新增进程 `for_loop = -1` 并在 `initialized` 中加入 `-1`；主协程 `main = 0` 在 `Main:` 只执行 `go(-1)`，随即直接进入 `Get:` 并发消费 `found` | **通过** |

## 五、成本账与工具反思：TLA+ 与 Spin 的边界

全篇写完，作者算了一笔很清醒的工程账：

- **投入产出比**：整份规约约 **75 行**，用来检验 **20 行** Go 代码；其中过半篇幅是可跨项目复用的通道建模原语。扣除通道模板后，规约体量已相当接近源码本身（作者也坦承真实项目规约会更长，因为还需补全健全性性质）。即便如此，写规约的投入并不比写代码本身多多少，只要在上线前抓出一个生产死锁就净赚时间。
- **诚实面对工具适配度——TLA+ 未必是最适合 Go 通道的工具**：虽然作者以教授 TLA+ 为生，但他主动指出另一种形式化工具 **Spin** 在语义上远比 TLA+ 贴近 Go，甚至原生内置通道作为一等数据类型。作者同时引出一个颇具警示意义的真实史料：**Go 运行时调度器本身过去曾有过一份 Spin 规约，但后来因逐渐与代码库失同步（fell out of sync）而被移除了**（文中还附了 Damian Gryski 用 Spin 写的同题规约 `findall.pml` 供对照）。

## 六、对存量系统逆向建模的工程启示

1. **编程语言并发原语有一套标准“无语言依赖”降维模板**：动态协程/线程派生折成“固定小进程池 + 激活映射”，`defer` 折成尾标签，带缓冲信号量折成有界计数器，无缓冲握手折成“发送者登记集 + 非确定移除”。不需要在规约里复刻运行时调度器，就能保真抓住并发死锁。
2. **极小常量集 + 默认死锁检测就是极低门槛的抓虫利器**：只要把阻塞语义（`await`）建实且不掺入假环境动作，哪怕一条自定义不变式都不写，$N=3, C=2$ 这样几乎瞬间算完的极小规模也能 7 步击穿真实生产死锁，并能低成本横向比对多套修复方案的安全性。
3. **规约与代码分离维护的漂移风险**：文末提及 Go 调度器 Spin 规约因与代码失同步被删除，恰恰提醒我们——为存量代码做并发切片建模，核心价值在于**厘清设计逻辑、验证关键变更与排查顽固缺陷**，而不是把整套语言级源码机械镜像一份永远追不上的副本。
