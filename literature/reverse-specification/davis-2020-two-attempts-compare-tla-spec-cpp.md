# 用两次案例检验 TLA+ 规范与 C++ 实现是否一致：一次失败，一次成功

这篇整理自 MongoDB 工程师 A. Jesse Jiryu Davis 于 2020 年 8 月 30 日发表在个人博客上的文章《Two attempts to compare a TLA+ spec with a C++ implementation》（两次尝试比较 TLA+ 规范与 C++ 实现），原文 URL：https://emptysqua.re/blog/extreme-modelling-in-practice/ 。文章摘要写道：MongoDB 团队试了两种方法来检验规范是否与代码相符，一种有效，一种无效；详细结果见 VLDB 2020 的论文。这篇整理能回答几个具体问题：MongoDB 为什么担心 TLA+ 规范与 C++ 实现会分叉；团队为此从哪里找到了测试方法；两个案例各用了什么方法，哪个失败、哪个成功；失败与成功的原因在哪里。

## 背景：规范与实现可能会分叉

MongoDB 用 TLA+ 为服务器（MongoDB Server）和 MongoDB Realm Sync 中使用的一些协议编写形式化规范。规范让作者对这些协议的正确性更有信心，但也带来一个新的不确定性：C++ 实现是否真的符合规范。作者指出，规范和实现都会随时间修改，所以即使两者一开始是一致的，之后仍可能逐渐分叉。

## 方法来源：eXtreme Modelling

作者与同事 Max Hirschhorn、Judah Schvimer 想找一种能持续检验一致性的办法。他们找到 2011 年的论文 *Concurrent Development of Model and Implementation*（arXiv:1111.2826）。该文提出了若干测试方法，作为一种名为 "eXtreme Modelling" 的软件开发过程的组成部分。团队从中选取两种方法，各做了一个案例研究。结果写成论文 *eXtreme Modelling in Practice*，发表于 Very Large Databases 会议（VLDB）。

## 案例一：模型追踪检查（失败）

第一个案例尝试检验 MongoDB Server 是否符合其规范，所用方法是 "model-based trace-checking"（基于模型的轨迹检查）。做法是：在对服务器进行模糊测试（fuzz testing）的同时采集服务器的执行轨迹，然后检查这些轨迹是否为规范所允许的行为。

这个案例以失败告终。项目投入的工作量超过了它的价值，于是团队取消了它。论文描述了导致失败的三个因素，以及如果重新来过会怎样做。

## 案例二：模型测试用例生成（成功）

第二个案例检验 MongoDB Realm Sync 是否符合其规范，所用方法是 "model-based test-case generation"（基于模型的测试用例生成）。团队枚举规范的全部行为，再为每一个行为生成一个 C++ 单元测试，用来检验实现是否符合该行为。

这个项目成功了，对被规范的算法达到了 100% 的分支覆盖率。论文把这一案例与模型追踪检查案例做了比较，并解释了它为什么成功。

## 原文的号召与读者对象

作者邀请读者参加 VLDB 2020 上关于这篇论文的报告与讨论。作者认为，这篇文章对所有为工业软件系统编写规范的工程师都有用：读者可以了解两种实用的测试技术，并能通过作者的经历重复成功的做法、避开失败的做法。
