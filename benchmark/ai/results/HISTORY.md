# SSoT Benchmark Longitudinal Registry (Date × Skill Version × Model)

- **Generated**: 2027-01-01T21:59:15.560Z
- **Total Archived Evaluations**: 9

## 1. All Archived Evaluations

| Date | Skill Version | Skills Commit | Candidate | Harness | Main Final /100 | Main Peer /100 | DuckDB /100 | Element IM /100 | Reviewer /100 | Reader /100 | Archive |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 2027-01-01 | `skill-1a1622d-afa4b688-431a04da` | `1a1622d` | DeepSeek V4.1 Flash (Low) @ omp | omp | 70.17 | 67.25 | 70.67 | 69.67 | 96.50 | 80.87 | `archive/2027-01-01/skill-1a1622d-afa4b688-431a04da/omp-deepseek-v4-1-flash-low` |
| 2026-12-28 | `skill-ea4c1a7-dc1c0cf8-de06318a` | `ea4c1a7` | Claude Opus 5.6 (High) @ claude-code (default) | claude-code | 83.00 | 83.00 | 74.00 | 92.00 | 95.75 | 58.66 | `archive/2026-12-28/skill-ea4c1a7-dc1c0cf8-de06318a/claude-code-opus-5-6-high` |
| 2026-12-28 | `skill-ea4c1a7-dc1c0cf8-de06318a` | `ea4c1a7` | Claude Opus 5.6 (High) @ omp | omp | 83.00 | 83.00 | 90.00 | 76.00 | 95.75 | 71.93 | `archive/2026-12-28/skill-ea4c1a7-dc1c0cf8-de06318a/omp-opus-5-6-high` |
| 2026-12-26 | `skill-8a681aa-9584dbb5-6759673e` | `8a681aa` | Claude Sonnet 5.6 (Low) @ dim | dim | 76.50 | 76.84 | 76.75 | 76.25 | 77.25 | 75.18 | `archive/2026-12-26/skill-8a681aa-9584dbb5-6759673e/dim-sonnet-5-6-low` |
| 2026-12-26 | `skill-8a681aa-9584dbb5-6759673e` | `8a681aa` | Claude Sonnet 5.6 (Low) @ omp | omp | 76.00 | 76.16 | 76.25 | 75.75 | 89.75 | 76.50 | `archive/2026-12-26/skill-8a681aa-9584dbb5-6759673e/omp-sonnet-5-6-low` |
| 2026-12-26 | `skill-8a681aa-9584dbb5-6759673e` | `8a681aa` | Claude Sonnet 5.6 (Low) @ claude-code (default) | claude-code | 76.00 | 75.84 | 77.75 | 74.25 | 79.00 | 60.24 | `archive/2026-12-26/skill-8a681aa-9584dbb5-6759673e/claude-code-sonnet-5-6-low` |
| 2026-12-26 | `skill-8a681aa-9584dbb5-6759673e` | `8a681aa` | Claude Sonnet 5.6 (Low) @ autolith | autolith | 72.25 | 71.84 | 70.50 | 74.00 | 77.50 | 73.83 | `archive/2026-12-26/skill-8a681aa-9584dbb5-6759673e/autolith-sonnet-5-6-low` |
| 2026-12-24 | `skill-c812518-d0d48114` | `c812518` | Claude Opus 5.6 (High) @ dim | dim | 84.50 | 85.50 | 91.50 | 77.50 | 95.75 | 74.11 | `archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high` |
| 2026-12-24 | `skill-c812518-d0d48114` | `c812518` | Gemini Neon (High) @ agy (default) | agy | 77.00 | 75.00 | 85.50 | 68.50 | 100.00 | 87.38 | `archive/2026-12-24/skill-c812518-d0d48114/agy-gemini-neon-high` |

## 2. Skill Evolution Tracking (Same Model Across Skill Versions)

_Baseline skill version established. After modifying `skills/ssot*`, run a new batch and `archive` to populate Skill Evolution deltas automatically._

## 3. Harness Comparison (Same Model, Effort & Skill Version Across Harnesses)

| Skill Version | Model | Effort | Harness | Date | Main Final /100 | Main Peer /100 | Reviewer /100 | Reader /100 | Candidate |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| `skill-8a681aa-9584dbb5-6759673e` | `claude-sonnet-5-6` | `low` | `dim` | 2026-12-26 | 76.50 | 76.84 | 77.25 | 75.18 | `dim-sonnet-5-6-low` |
| `skill-8a681aa-9584dbb5-6759673e` | `claude-sonnet-5-6` | `low` | `omp` | 2026-12-26 | 76.00 | 76.16 | 89.75 | 76.50 | `omp-sonnet-5-6-low` |
| `skill-8a681aa-9584dbb5-6759673e` | `claude-sonnet-5-6` | `low` | `claude-code` | 2026-12-26 | 76.00 | 75.84 | 79.00 | 60.24 | `claude-code-sonnet-5-6-low` |
| `skill-8a681aa-9584dbb5-6759673e` | `claude-sonnet-5-6` | `low` | `autolith` | 2026-12-26 | 72.25 | 71.84 | 77.50 | 73.83 | `autolith-sonnet-5-6-low` |
| `skill-ea4c1a7-dc1c0cf8-de06318a` | `claude-opus-5-6` | `high` | `claude-code` | 2026-12-28 | 83.00 | 83.00 | 95.75 | 58.66 | `claude-code-opus-5-6-high` |
| `skill-ea4c1a7-dc1c0cf8-de06318a` | `claude-opus-5-6` | `high` | `omp` | 2026-12-28 | 83.00 | 83.00 | 95.75 | 71.93 | `omp-opus-5-6-high` |
