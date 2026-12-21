# 理解 Apache Iceberg 的一致性模型：不可变对象存储、目录原子提交与数据湖跨边界的暧昧责任

这篇整理自 Jack Vanlightly 2024 年发表的系列技术分析《Understanding Apache Iceberg's Consistency Model》（Part 1、Part 2 与 Part 3，其中 Part 3 发表于 2024 年 8 月 6 日，原文 URL：https://jack-vanlightly.com/analyses/2024/8/6/apache-icebergs-consistency-model-part-3 ，并配套他在 GitHub 维护的开源形式化模型仓 `Vanlightly/table-formats-tlaplus`：https://github.com/Vanlightly/table-formats-tlaplus ）。Jack Vanlightly 长期用 TLA+ 与 Fizzbee 对 Kafka、数据湖表格式等工业存储系统做形式化分析。这组文章面向 Apache Iceberg v2 这样横跨对象存储、事务目录（Catalog）与多个计算引擎的庞大存量生态，回答了几个具体问题：面对动辄数十万行的表格式库与计算引擎代码，如何裁剪掉 95% 的文件编码与执行引擎细节，只保留目录原子提交、不可变对象存储、并发写入与 Compaction 的核心一致性模型；Copy-on-Write、Merge-on-Read 与 Compaction 四类核心表操作在并发冲突下如何保障可串行化或快照隔离；为什么并发更新/删除交错中会出现著名的 **Undelete（死而复生）**异常；以及当协议本身把“开启哪些冲突校验”和“孤儿文件垃圾回收”推给外部计算引擎时，逆向建模该如何准确刻画这种跨边界暧昧责任。

## 一、从庞大数据湖生态中裁剪出 5% 一致性核心

### 1.1 砍掉 95% 的存储格式与计算引擎实现

Apache Iceberg 生产落地涉及多层复杂组件：Parquet/ORC/Avro 列式文件编码、分区演化、列统计信息与谓词下推裁剪、Spark/Flink/Trino 等异构计算引擎的分布式任务调度、REST/HMS/Glue 等多样化 Catalog 后端以及复杂的重试与缓存逻辑。如果沿着代码目录逐类建模，状态空间和理解成本会瞬间失控。

Vanlightly 在系列第一部分与第三部分（对应 `table-formats-tlaplus` 与 Fizzbee 形式化模型）中果断做了极致的行为约简，把整个数据湖事务系统裁剪为**三个核心角色**与**一套不可变元数据树抽象**：

1. **不可变对象存储（Object Store）**：只建模数据文件（data files）、位置/等值删除文件（position / equality delete files）以及不可变元数据快照的写入与可见性，彻底砍掉 Parquet 列编码、压缩算法、页统计信息与网络分片传输细节；
2. **原子事务目录（Catalog）**：把复杂的后端数据库或元数据服务坍缩为**单一原子指针交换原语（Compare-And-Swap / 乐观并发原子提交）**——每次提交要么基于当前快照指针成功推进到新快照，要么因指针已被他人推进而触发冲突检查与重试；
3. **并发写入方（Writers）**：用一个类似主键表的极简模型模拟多写入方并发读写，剥离 SQL 解析与分布式算子调度，只保留写入方“读取基准快照 → 在对象存储写入新数据/删除文件 → 校验冲突并向目录发起原子提交”的生命周期。

### 1.2 抽象收敛到四类核心表操作

在如此裁剪之后，数据湖里琳琅满目的 SQL DML 与运维命令被收敛为 Iceberg 的四类代表性核心表操作：

- **`MergeAppend`**：向表追加新的数据文件；
- **`OverwriteFiles`（Copy-on-Write，写时复制）**：把包含修改或删除记录的旧数据文件逻辑标记为 `DELETED`，同时写入重写后的新数据文件；
- **`RowDelta`（Merge-on-Read，读时合并）**：不立即重写原数据文件，而是并发追加新的数据文件以及标记旧行失效的位置/等值删除文件（delete files）；
- **`RewriteFiles`（Compaction，后台合并压缩）**：执行 `REPLACE` 类型提交，将多个零散小文件与删除文件合并重写为更少的大文件，同时将旧源文件标记为 `DELETED`。

这四类操作在对象存储上共同写入不可变文件、在目录上共同争抢快照头指针，构成了数据湖并发一致性问题的真正咽喉。

## 二、冲突检测机制与 Undelete（死而复生）异常

### 2.1 Iceberg 的乐观并发控制与提交校验清单

因为数据写入对象存储时并不持有全局表锁，并发事务提交时必须依据提交前扫描基准快照（starting snapshot）之后新产生的全部快照（post-scan snapshots），判断历史提交是否破坏了当前事务的前提假设。Vanlightly 在 Part 2 与 Part 3 中逐一梳理了 Iceberg 提供的核心冲突校验选项：

- **数据文件仍存在校验（Data files exist / `validateDeletedFiles`）**：检查当前操作所引用的数据文件是否在后续快照中已被其他 `REPLACE`（如 Compaction）或 `OVERWRITE` 操作逻辑删除；当计算引擎显式调用 `validateDeletedFiles()` 时，校验范围进一步扩展到 `DELETE` 类操作产生的清单；
- **无冲突新数据文件校验（`validateNoConflictingDataFiles`）**：结合冲突过滤谓词，检查自基准快照以来是否有并发事务追加了与当前操作读取范围重叠的新数据文件；
- **无冲突新删除文件校验（`validateNoConflictingDeleteFiles`）**：检查并发事务是否新写入了与当前修改/读取范围冲突的删除文件。

在更高隔离级别（**可串行化 Serializable Isolation**）下，计算引擎必须启用更严格的冲突校验组合（如同时拦截冲突数据文件与删除文件），以阻断并发事务绕过读阶段过滤条件造成写偏斜或幻读；而在**快照隔离（Snapshot Isolation）**下，则允许放宽部分校验以换取更高的多写入吞吐。

### 2.2 Undelete（死而复生）异常如何发生

Vanlightly 的形式化模型重点检验了多写入方在 Merge-on-Read（`RowDelta`）和后台 Compaction（`RewriteFiles`）并发交错时的安全性，其中最著名的反例场景就是 **Undelete（死而复生）异常**（以及与之相关的行级冲突丢失）：

设想两个并发写入方基于同一基准快照操作同一行记录：
1. **Writer 1** 执行一次 `UPDATE`（以 Merge-on-Read 的 `RowDelta` 方式实现）：它读出该行旧值，准备向对象存储写入一个指向旧行的删除文件，并追加一个包含更新后新值的新数据文件；
2. **Writer 2** 并发针对同一行执行了 `DELETE`，并抢先在目录完成原子提交，把该行正式删除；
3. 如果 **Writer 1** 在随后重试提交时没有启用完备的冲突校验（例如未检查并发写入的删除文件或已修改数据文件），目录指针原子交换仍会放行 Writer 1 的提交——结果 Writer 1 追加的新数据文件把 Writer 2 刚刚删掉的记录重新带回了最新快照，造成记录**“死而复生”**。

同样，当后台 **Compaction（`RewriteFiles`）** 与并发的 `RowDelta` 或 `OverwriteFiles` 交错运行时，如果旧数据文件已被 Compaction 合并替换并标记为 `DELETED`，而并发写入方未严格核对所引用文件的存续状态与冲突过滤条件，就会出现删除文件悬空、引用失效或数据静默损坏的安全违例。

## 三、数据湖最经典的跨边界暧昧责任

通过对比 Apache Iceberg 与其他表格式（如 Delta Lake、Hudi），Vanlightly 在系列文章中点出了一个极具代表性的架构级发现——**跨边界的责任切分暧昧**：

在传统单机数据库甚至部分竞品表格式中，事务隔离级别对应的冲突校验规则由存储引擎内部强制兜底执行；而 Apache Iceberg 的核心表格式库采取了一种截然不同的边界设计——**Iceberg 目录协议与核心 API 只提供一组可选的冲突校验方法，却把“对哪条 SQL 语句、在什么隔离级别下究竟调用哪些 `validate*` 方法”的责任委托给了上层计算引擎（如 Apache Spark、Trino 等）**。

这种跨边界委托在形式化建模中暴露出两类无法单靠读 Iceberg 核心代码消除的暧昧地带：

1. **校验开关的归属暧昧**：仅看 Iceberg 协议层，无法回答“一条 `RowDelta` 提交到底保证可串行化还是只保证快照隔离，甚至是否容忍特定并发异常”，因为真正生效的一致性契约取决于调用方引擎是否正确拼装了 `validateNoConflictingDataFiles`、`validateNoConflictingDeleteFiles` 与 `validateDeletedFiles`。只要某个计算引擎在某条多写入删除或合并路径上漏调了一个校验开关，整条端到端一致性承诺就会被击穿。
2. **异步垃圾回收（孤儿文件清理与快照过期）的边界暧昧**：对象存储的不可变性意味着提交失败或已被 Compaction 替换的文件会滞留为孤儿文件（orphan files）。清理进程（GC / Expire Snapshots）何时可以物理删除旧文件，与慢速活跃写入方/读者仍持有旧快照引用的时间窗之间存在天然张力——这部分安全边界横跨目录协议、对象存储保留期与外部定时维护作业，往往缺乏单一模块内的显式锁保护，成为数据湖系统的高危模糊区。

## 四、纯模型内闭环验证与对存量逆向建模的启示

在 Part 3 中，Vanlightly 将写入方、对象存储、原子目录与后台 Compaction 全部闭合进同一份可执行形式化模型中（在 2024 年的系列验证中采用 Fizzbee 进行穷举模型检查，同时在 `table-formats-tlaplus` 仓保留对应的表格式形式化建模实践），不依赖真实的 Spark 集群或 S3 环境，仅在纯模型内就穷举验证了多写入方并发提交、冲突重试、Compaction 替换与快照读取之间的全部交错，并直接在模型内比对不同校验组合下的安全性不变量是否成立。

这组工作对存量存储与数据湖系统的逆向规格建模提供了三条直接方法论启示：

1. **把底层基础设施坍缩为最小原语**：百万行数据湖栈的本质并发问题，只需要“不可变文件集 + 单指针原子 CAS 目录 + 四类表操作”就能完整复现；列存编码、统计裁剪与执行计划优化属于应直接砍掉的 95% 外围实现。
2. **把“协议选项委托给调用方”显式建模为契约分支或解释族**：面对类似 Iceberg 这种“库提供机制、引擎决定策略”的存量系统，逆向建模绝不能默认假设所有调用方都开启了最强校验，也不能把某一引擎的默认配置私自写死为协议不变量；必须把不同校验组合（如 `Serializable` vs `SnapshotIsolation`、是否包含 Compaction 交错）显式建出边界或交由人工裁决契约归属。
3. **后台运维动作必须纳入并发闭环**：像 Compaction（`RewriteFiles`）和快照清理这类“非业务主路径”的后台维护动作，往往正是击穿并发一致性不变量的导火索；逆向切片必须把这类共享同一目录与对象存储边界的异步动作一并拉进封闭模型内回放，才能真正暴露跨边界竞争缺陷。
