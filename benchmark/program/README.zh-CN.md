# SSoT 程序基准（`benchmark/program/`）

[English](README.md) · **简体中文**

`benchmark/program/` 用于对 `ssot` CLI 进行可复现的性能、整树内存、CPU Perf 与输出一致性对比，重点服务于 Bun 源码直跑、Bun 1.5 AOT（`bun build --compile --aot`）与 `tsn` 预编译原生二进制之间的三方 A/B 对比，以及跨提交/跨版本的回归测试。

## 1. 内置基准数据集（`datasets/manifest.json`）

| 数据集 ID | 特征 | 用途 |
|---|---|---|
| `duckdb-10g-trace`（默认） | 来自 [mouriya-s-lab/SSoT#151](https://github.com/mouriya-s-lab/SSoT/issues/151) 的 DuckDB 完整设计（由 Claude Sonnet 5.6 编写，含 384 行 `decideGraph` 函数图、3 个行为模型、5 份契约、1 份理论与 2 个 `precisification`） | 重负载模拟、回放与渲染压力集；在 `#153` 修复前触发约 10 GB 运行时峰值内存，适合对比 `tsn` 与 Bun 在真实高内存/高 CPU 负载下的耗时、整树峰值内存与一致性 |
| `base` | 仓库最小单 `precisification` 参考设计（`tests/base`） | 快速烟雾验证与 CLI 启动开销基线 |

也可通过 `--design <目录>` 指定任意本地设计目录，或通过 `--design-ref <提交>` 拉取 `omp-config` 的 `design/`。

## 2. 测量口径

- **交替轮转**：每个统计轮次在各待测目标之间交替顺序执行（偶数轮正序、奇数轮逆序），降低机器负载波动造成的顺序偏差。
- **整树与主进程内存曲线（平均 / 峰值 / 释放速度）**：通过独立进程组与定时 `ps` 轮询分别记录主进程与整棵进程树（含独立进程组的 `quint_evaluator`、`ssot-vdm`、`ssot-native`）的时间加权平均 RSS（`avgMB`）、峰值 RSS（`peakMB`）、峰值后释放量与占比（`releasedMB` / `releaseRatioPct`）、峰到谷持续释放速率（`releaseRateMBs`）与最大连续回落速率（`maxDropRateMBs`），并在 macOS 记录 `/usr/bin/time -l` 的 `peak memory footprint`。
- **CPU Perf 与热点剖析**：记录 `user` / `sys` 耗时、CPU 利用率（`cpuUtilPct`）、内核态占比（`sysPct`）、页回收/缺页次数、自愿/非自愿上下文切换次数，以及 macOS Apple Silicon 硬件 PMU 计数器（`instructionsRetired`、`cyclesElapsed` 与 `IPC`）；传入 `--profile` 时在 macOS 额外用 `/usr/bin/sample` 采集主进程 Top 热点符号。
- **残余子进程检查**：每轮命令结束后核查目标进程组内无残留进程；若发现残留则记录数量并标记失败。
- **输出与产物一致性**：对比各目标的退出码、归一化耗时与路径后的标准输出哈希，`gen` 逐文件比对 `.gen/*` SHA-256，`render` 逐张比对 PNG 尺寸与 SHA-256。

## 3. 常用命令

查看完整选项与内置数据集：

```sh
cd benchmark/program
bun run bench --help
bun run bench --list-datasets
```

在默认 `duckdb-10g-trace` 上三方对比本地 Bun 源码、Bun 1.5 AOT 与最新预编译 `tsn` Release（复用本机配套工具以跳过重复下载）：

```sh
cd benchmark/program
bun run bench \
  --target bun=bun:../.. \
  --target bun-aot=bun-aot:../.. \
  --target tsn=release:latest \
  --dataset duckdb-10g-trace \
  --commands gen,check,render \
  --rounds 3 \
  --use-local-tools
```

如需测试裁剪未调用运行时 API 的 Bun AOT 产物，可将目标规格写为 `bun-aot-trim:../..`。

开启主进程 CPU 热点剖析（macOS `/usr/bin/sample`）：

```sh
cd benchmark/program
bun run bench \
  --target bun=bun:../.. \
  --target tsn=release:latest \
  --dataset duckdb-10g-trace \
  --commands check \
  --rounds 1 \
  --warmup 0 \
  --profile \
  --use-local-tools
```

对比两个历史 Release 在 10 GB 案例 `check` 上的整树峰值内存变化：

```sh
cd benchmark/program
bun run bench \
  --target before=release:ssot-6f98cb4f4a78 \
  --target after=release:ssot-8a681aa47c59 \
  --dataset duckdb-10g-trace \
  --commands check \
  --rounds 2 \
  --use-local-tools
```

在隔离容器中运行（Linux amd64 / arm64）：

```sh
docker build -t ssot-program-bench benchmark/program
docker run --rm ssot-program-bench --target bun=commit:main --target tsn=release:latest --dataset duckdb-10g-trace --commands check --rounds 3
```

## 4. 自检

```sh
cd benchmark/program
bun run typecheck
bun run test
```
