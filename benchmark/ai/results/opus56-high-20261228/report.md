# SSoT Benchmark Report — ssot-bench-baseline-opus56

- **Batch ID**: `opus56-high-20261228`
- **Generated**: 2026-12-28T17:54:30.004Z
- **Scope**: 4 main run(s), 0 cross-eval judge report(s), 0 reviewer case(s), 0 reader case(s)

## 1. Executive Leaderboard

| Rank | Candidate | Harness | Runs | Final /100 | Peer /100 | D1 /25 | D2 /20 | D3 /20 | D4 /15 | D5 /15 | D6 /5 | Self Δ | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | Claude Opus 5.6 (High) @ claude-code (default) | claude-code | 2 | — | — | 22.50 | — | — | — | — | — | — | 132m 10s | 62.03M | $45.5993 |
| — | Claude Opus 5.6 (High) @ omp | omp | 2 | — | — | 22.50 | — | — | — | — | — | — | 194m 47s | 140.47M | $150.3412 |

## 2. Per-Target Comparison

### Target: `duckdb`

| Candidate | Status | Machine | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Claude Opus 5.6 (High) @ claude-code (default) | failed | cachyos-laptop-8u9i | — | — | 20.00 | — | — | — | — | 48m 53s | 21.02M | — |
| Claude Opus 5.6 (High) @ omp | completed, resumed ×1 | cachyos-laptop-8u9i | — | — | 25.00 | — | — | — | — | 74m 45s | 75.28M | $74.6512 |

### Target: `element-im`

| Candidate | Status | Machine | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Claude Opus 5.6 (High) @ claude-code (default) | completed | cachyos-laptop-8u9i | — | — | 25.00 | — | — | — | — | 83m 18s | 41.01M | $45.5993 |
| Claude Opus 5.6 (High) @ omp | timeout, resumed ×1 | cachyos-laptop-8u9i | — | — | 20.00 | — | — | — | — | 120m 2s | 65.19M | $75.6900 |

## 3. N×N Cross-Validation Matrix

_No cross-evaluation judge scores available._

## 4. Deterministic SSoT Gate Details

| Target | Candidate | gen | check | Err (dead/stale/replay) | status | render (PNGs) | explain (F/S/M/O/jargon) | gherkin | git (commits) | Carriers (C4/Th/Ct/Bh/@/Req) | D1 /25 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| duckdb | claude-code-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (8/8) | ERR(1) (0/0/352/0/0) | OK (22) | yes (4) | 1/1/6/5/2/19 | 20.00 |
| duckdb | omp-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (10/10) | OK (600/0/0/0/0) | OK (26) | yes (15) | 1/3/8/3/2/41 | 25.00 |
| element-im | claude-code-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (24/24) | OK (731/0/0/0/0) | OK (48) | yes (11) | 5/6/9/3/3/37 | 25.00 |
| element-im | omp-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (14/14) | ERR(1) (0/0/677/0/0) | OK (28) | yes (6) | 1/4/6/5/2/44 | 20.00 |

## 5. Per-Artifact Judge Highlights

_No judge reports available._
## 8. Reproducibility Metadata

### SSoT Skill Version

| Field | Value |
| --- | --- |
| Skill Version ID | `skill-ea4c1a7-dc1c0cf8-de06318a` |
| Skills Last Commit | `ea4c1a75921de54bd22ce922dd1a1648168ac13c` |
| Repo Skills Tree SHA | `3ff784e7ec6c9dcf25ded022b128dc5a1493f5b5` |
| Installed Markdown Hash | `dc1c0cf8098da616` |
| Managed Skill Docs | 41 |
| Repo == Installed | yes |

### Pinned Target Snapshots

| Target | Repo | URL | Branch | Commit SHA | Cloned At |
| --- | --- | --- | --- | --- | --- |
| duckdb | duckdb | https://github.com/duckdb/duckdb.git | main | `0a7e8df597f639b8e9d582962b9ae329a76e38e9` | 2026-12-24T17:56:59.255Z |
| duckdb | ducklake | https://github.com/duckdb/ducklake.git | main | `fb3034be00dcae1f23655d5d3a08fec794393f0a` | 2026-12-24T17:57:02.102Z |
| element-im | element-web | https://github.com/element-hq/element-web.git | develop | `4825122f0b83e69806026d6ccdd9e27cc44fc8bc` | 2026-12-24T17:57:10.954Z |
| element-im | synapse | https://github.com/element-hq/synapse.git | develop | `5c580eb4f447a6f6f6c3d6eb3f71777a8f0e21d1` | 2026-12-24T17:57:16.049Z |

### Harness Configurations & Observed Wire Models / Efforts

| Candidate ID | Label | Harness | Configured Model | Configured Effort | Observed Wire Models | Observed Wire Efforts |
| --- | --- | --- | --- | --- | --- | --- |
| claude-code-opus-5-6-high | Claude Opus 5.6 (High) @ claude-code (default) | claude-code | claude-opus-5-6 | high | claude-opus-5-6 | high |
| omp-opus-5-6-high | Claude Opus 5.6 (High) @ omp | omp | anthropic/claude-opus-5-6 | high | claude-opus-5-6 | high, low |
