# SSoT Benchmark

**English** · [简体中文](README.zh-CN.md)

`benchmark/` is split into two independent suites by evaluation target:

| Directory | Evaluation Target | Purpose & Scope |
|---|---|---|
| [`benchmark/program/`](./program/README.md) | The `ssot` CLI program itself | Compares `tsn` native binaries, Bun source execution, Bun 1.5 AOT builds, and historical commits on `help` / `gen` / `check` / `render` / `status` / `gherkin` across latency, CPU perf, process-tree peak memory, leaked child processes, and output/artifact consistency; bundles the AI-authored 10 GB memory stress dataset `duckdb-10g-trace` |
| [`benchmark/ai/`](./ai/README.md) | LLMs and CLI Harnesses | Evaluates end-to-end SSoT reverse-build, standalone `ssot:reviewer`, and standalone `ssot:reader` (+ `ssot:hotspot`) on frozen real-world repositories and SSoT review fixtures, archiving historical scores and design artifacts indexed by `date × skill version × model` |

## Entry Points

- Program benchmark: `cd benchmark/program && bun run bench --help`
- AI benchmark: `cd benchmark/ai && bun run bench --help`
- Self-checks:
  - `cd benchmark/program && bun run typecheck && bun run test`
  - `cd benchmark/ai && bun run typecheck && bun run test`
