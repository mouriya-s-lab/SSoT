# SSoT Program Benchmark (`benchmark/program/`)

**English** · [简体中文](README.zh-CN.md)

`benchmark/program/` provides reproducible latency, process-tree memory, CPU perf, and output-consistency benchmarking for the `ssot` CLI. It focuses on three-way A/B comparisons between direct Bun source execution, Bun 1.5 AOT (`bun build --compile --aot`), and prebuilt `tsn` native binaries, as well as cross-commit and cross-release regression tracking.

## 1. Built-in Datasets (`datasets/manifest.json`)

| Dataset ID | Characteristics | Purpose |
|---|---|---|
| `duckdb-10g-trace` (default) | Complete DuckDB SSoT design from [mouriya-s-lab/SSoT#151](https://github.com/mouriya-s-lab/SSoT/issues/151) (authored by Claude Sonnet 5.6; includes a 384-line `decideGraph` `finite function graph`, 3 `behavior module`s, 5 `contract module`s, 1 `theory module`, and 2 `precisification`s) | Heavy-load simulation, replay, and rendering stress dataset; triggered ~10 GB runtime peak memory prior to `#153`, ideal for comparing `tsn` vs. Bun latency, process-tree peak memory, and consistency under realistic high-CPU/high-memory workloads |
| `base` | Minimal single-`precisification` reference design in this repository (`tests/base`) | Fast smoke verification and CLI startup overhead baseline |

You can also target any local design directory with `--design <dir>`, or pull `design/` from `omp-config` at a specific commit with `--design-ref <ref>`.

## 2. Measurement Methodology

- **Alternating order**: Each measured round alternates target execution order (forward on even rounds, reverse on odd rounds) to reduce order bias from host load fluctuations.
- **Main-process and process-tree memory curves (avg / peak / release rate)**: Uses an isolated process group and periodic `ps` polling to record both the main process and the full process tree (including detached child process groups such as `quint_evaluator`, `ssot-vdm`, and `ssot-native`): time-weighted average RSS (`avgMB`), peak RSS (`peakMB`), post-peak memory released and share (`releasedMB` / `releaseRatioPct`), sustained peak-to-trough release rate (`releaseRateMBs`), and maximum contiguous drop rate (`maxDropRateMBs`). On macOS, also captures `/usr/bin/time -l` `peak memory footprint`.
- **CPU perf and hotspot profiling**: Records `user` / `sys` time, CPU utilization (`cpuUtilPct`), kernel-time share (`sysPct`), page reclaims/faults, voluntary/involuntary context switches, and macOS Apple Silicon hardware PMU counters (`instructionsRetired`, `cyclesElapsed`, and `IPC`). Passing `--profile` on macOS additionally attaches `/usr/bin/sample` to capture top active main-process CPU symbols.
- **Leaked child-process check**: After every command exits, checks that zero processes remain in the target process group; any leftover processes are counted, killed, and flagged as a benchmark failure.
- **Output and artifact consistency**: Compares exit codes and normalized stdout digests (stripping variable durations and temp paths) across targets; `gen` hashes every `.gen/*` file (SHA-256) and `render` checks dimensions and SHA-256 digests of every exported PNG.

## 3. Common Commands

Inspect all CLI options and built-in datasets:

```sh
cd benchmark/program
bun run bench --help
bun run bench --list-datasets
```

Run a three-way comparison of local Bun source, Bun 1.5 AOT, and the latest prebuilt `tsn` release on `duckdb-10g-trace` (reusing local companion tools to skip redundant downloads):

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

To benchmark a trimmed Bun AOT build that strips unused runtime APIs, use `bun-aot-trim:../..` as the target spec.

Enable main-process CPU hotspot profiling (macOS `/usr/bin/sample`):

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

Compare process-tree peak memory across two historical releases on the 10 GB `check` workload:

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

Run inside an isolated container (Linux amd64 / arm64):

```sh
docker build -t ssot-program-bench benchmark/program
docker run --rm ssot-program-bench --target bun=commit:main --target tsn=release:latest --dataset duckdb-10g-trace --commands check --rounds 3
```

## 4. Self-Checks

```sh
cd benchmark/program
bun run typecheck
bun run test
```
