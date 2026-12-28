# SSoT Benchmark

[English](README.md) · **简体中文**

`benchmark/` 按评估对象拆分为两套独立套件：

| 目录 | 评估对象 | 用途与说明 |
|---|---|---|
| [`benchmark/program/`](./program/README.zh-CN.md) | `ssot` CLI 程序本身 | 对比 `tsn` 原生二进制、Bun 运行源码、Bun 1.5 AOT 编译产物与历史提交在 `help` / `gen` / `check` / `render` / `status` / `gherkin` 上的耗时、CPU、整树峰值内存、残余子进程与输出/产物一致性；内置 AI 编写的 10 GB 内存压力案例 `duckdb-10g-trace` |
| [`benchmark/ai/`](./ai/README.zh-CN.md) | 大模型与 CLI Harness | 在冻结真实代码库与 SSoT 评审夹具上评估主基准逆向建模、独立 `ssot:reviewer` 与独立 `ssot:reader`（+ `ssot:hotspot`）能力，归档按 `日期 × Skill 版本 × 模型` 追踪的历史成绩与设计产物 |

## 常用入口

- 程序基准：`cd benchmark/program && bun run bench --help`
- AI 基准：`cd benchmark/ai && bun run bench --help`
- 自检测试：
  - `cd benchmark/program && bun run typecheck && bun run test`
  - `cd benchmark/ai && bun run typecheck && bun run test`
