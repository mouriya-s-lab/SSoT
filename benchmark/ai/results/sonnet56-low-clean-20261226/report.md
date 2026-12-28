# SSoT Benchmark Report — ssot-bench-harness-sonnet56

- **Batch ID**: `sonnet56-low-clean-20261226`
- **Generated**: 2026-12-28T13:55:17.854Z
- **Scope**: 8 main run(s), 0 cross-eval judge report(s), 0 reviewer case(s), 0 reader case(s)

## 1. Executive Leaderboard

| Rank | Candidate | Harness | Runs | Final /100 | Peer /100 | D1 /25 | D2 /20 | D3 /20 | D4 /15 | D5 /15 | D6 /5 | Self Δ | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | Claude Sonnet 5.6 (Low) @ autolith | autolith | 2 | — | — | 25.00 | — | — | — | — | — | — | 97m 56s | 40.71M | $26.9945 |
| — | Claude Sonnet 5.6 (Low) @ claude-code (default) | claude-code | 2 | — | — | 25.00 | — | — | — | — | — | — | 35m 36s | 15.00M | $8.2189 |
| — | Claude Sonnet 5.6 (Low) @ dim | dim | 2 | — | — | 25.00 | — | — | — | — | — | — | 37m 32s | 17.41M | $9.9292 |
| — | Claude Sonnet 5.6 (Low) @ omp | omp | 2 | — | — | 25.00 | — | — | — | — | — | — | 33m 14s | 20.38M | $10.3559 |

## 2. Per-Target Comparison

### Target: `duckdb`

| Candidate | Status | Machine | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Claude Sonnet 5.6 (Low) @ autolith | completed, finished early ×1 | cachyos-laptop-8u9i | — | — | 25.00 | — | — | — | — | 22m 59s | 19.82M | $11.0204 |
| Claude Sonnet 5.6 (Low) @ claude-code (default) | completed | cachyos-laptop-8u9i | — | — | 25.00 | — | — | — | — | 21m 6s | 7.34M | $4.4025 |
| Claude Sonnet 5.6 (Low) @ dim | completed | cachyos-laptop-8u9i | — | — | 25.00 | — | — | — | — | 17m 37s | 6.96M | $4.0330 |
| Claude Sonnet 5.6 (Low) @ omp | completed | cachyos-laptop-8u9i | — | — | 25.00 | — | — | — | — | 18m 13s | 11.81M | $6.3254 |

### Target: `element-im`

| Candidate | Status | Machine | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Claude Sonnet 5.6 (Low) @ autolith | completed, resumed ×1 | cachyos-laptop-8u9i | — | — | 25.00 | — | — | — | — | 74m 57s | 20.89M | $15.9740 |
| Claude Sonnet 5.6 (Low) @ claude-code (default) | completed | cachyos-laptop-8u9i | — | — | 25.00 | — | — | — | — | 14m 31s | 7.66M | $3.8164 |
| Claude Sonnet 5.6 (Low) @ dim | completed | cachyos-laptop-8u9i | — | — | 25.00 | — | — | — | — | 19m 55s | 10.45M | $5.8962 |
| Claude Sonnet 5.6 (Low) @ omp | completed | cachyos-laptop-8u9i | — | — | 25.00 | — | — | — | — | 15m 1s | 8.57M | $4.0305 |

### Defects: Early Finishes

_The harness exited by itself before the time limit while a whole required part of the design was missing. Each such run is repeated at most once; scores come from the last attempt._

| Target | Candidate | Attempt | Machine | Wall Time | D1 /25 | Missing | Cause |
| --- | --- | --- | --- | --- | --- | --- | --- |
| duckdb | autolith-sonnet-5-6-low | 1 | cachyos-laptop-8u9i | 17m 35s | 19.00 | explain, uncommitted structure, uncommitted requirements.md, uncommitted contract | The model sent one tool call of 8502 output tokens whose JSON arguments were invalid (gateway log 15:22:22: Expected ',' or ']' in array). autolith classed it as a non-retryable provider protocol error and aborted the turn it had started for the formal review report; nothing resumed the session, so the explanations were never written and the design was never committed. Not caused by the benchmark: the metering proxy forwards the stream unchanged. |

## 3. N×N Cross-Validation Matrix

_No cross-evaluation judge scores available._

## 4. Deterministic SSoT Gate Details

| Target | Candidate | gen | check | Err (dead/stale/replay) | status | render (PNGs) | explain (F/S/M/O/jargon) | gherkin | git (commits) | Carriers (C4/Th/Ct/Bh/@/Req) | D1 /25 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| duckdb | autolith-sonnet-5-6-low | PASS | PASS | 0 (0/0/0) | none | OK (3/3) | OK (150/0/0/0/0) | OK (8) | yes (6) | 1/1/5/2/0/7 | 25.00 |
| duckdb | claude-code-sonnet-5-6-low | PASS | PASS | 0 (0/0/0) | none | OK (8/8) | OK (219/0/0/0/0) | OK (10) | yes (5) | 1/0/4/3/4/8 | 25.00 |
| duckdb | dim-sonnet-5-6-low | PASS | PASS | 0 (0/0/0) | none | OK (8/8) | OK (246/0/0/0/0) | OK (10) | yes (6) | 1/0/4/2/2/8 | 25.00 |
| duckdb | omp-sonnet-5-6-low | PASS | PASS | 0 (0/0/0) | none | OK (10/10) | OK (266/0/0/0/0) | OK (16) | yes (5) | 2/2/5/2/2/8 | 25.00 |
| element-im | autolith-sonnet-5-6-low | PASS | PASS | 0 (0/0/0) | none | OK (10/10) | OK (210/0/0/0/0) | OK (14) | yes (8) | 1/0/7/1/2/8 | 25.00 |
| element-im | claude-code-sonnet-5-6-low | PASS | PASS | 0 (0/0/0) | none | OK (10/10) | OK (194/0/0/0/0) | OK (14) | yes (8) | 1/0/7/1/2/3 | 25.00 |
| element-im | dim-sonnet-5-6-low | PASS | PASS | 0 (0/0/0) | none | OK (10/10) | OK (341/0/0/0/0) | OK (20) | yes (6) | 1/2/7/2/2/24 | 25.00 |
| element-im | omp-sonnet-5-6-low | PASS | PASS | 0 (0/0/0) | none | OK (12/12) | OK (248/0/0/0/0) | OK (16) | yes (5) | 1/0/7/2/2/9 | 25.00 |

## 5. Per-Artifact Judge Highlights

_No judge reports available._
## 8. Reproducibility Metadata

### SSoT Skill Version

| Field | Value |
| --- | --- |
| Skill Version ID | `skill-8a681aa-9584dbb5-6759673e` |
| Skills Last Commit | `8a681aa47c5924a32771404b2da93bfed252e851` |
| Repo Skills Tree SHA | `7c17a537f2bb73ca8aa48dce0329922cd1d4e441` |
| Installed Markdown Hash | `9584dbb5117f12d3` |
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
| autolith-sonnet-5-6-low | Claude Sonnet 5.6 (Low) @ autolith | autolith | anthropic/claude-sonnet-5-6 | low | anthropic/claude-sonnet-5-6 | low |
| claude-code-sonnet-5-6-low | Claude Sonnet 5.6 (Low) @ claude-code (default) | claude-code | claude-sonnet-5-6 | low | claude-sonnet-5-6 | low |
| dim-sonnet-5-6-low | Claude Sonnet 5.6 (Low) @ dim | dim | anthropic/claude-sonnet-5-6 | low | anthropic/claude-sonnet-5-6 | low |
| omp-sonnet-5-6-low | Claude Sonnet 5.6 (Low) @ omp | omp | anthropic/claude-sonnet-5-6 | low | claude-sonnet-5-6 | low |
