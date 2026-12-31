# CLAUDE.md — SSoT Skill Manual & Bilingual Repository Norms

The skill manuals under `skills/` (English) and `skills-zh/` (Chinese) follow US airline Ground Operations Manual (GOM / ATA / ASD-STE100) discipline. All 20 `SKILL.md` files, 7 reference and supplementary manuals, and 4 isolated subagent role templates per language (31 managed manuals in `skills/` and 31 in `skills-zh/`, 62 total) are enforced by the static manual compiler [manuals.ts](tests/cases/manuals.ts).

> [!WARNING]
> **Five hard rules before editing `skills/` or `skills-zh/`:**
> 1. Never turn a `SKILL.md` into methodology prose, design commentary, or a full CLI man-page; place every rule strictly according to Section 1.
> 2. Never author manuals detached from source truth: CLI usage, options, exit codes, and signal semantics live solely in `cli/src/help.ts` (`ssot --help`); the 76 diagnostic IDs, 11 view/page IDs, `explain.jargon` firewall, and annotation parsing follow `cli/src/`.
> 3. Never expose internal tool source identifiers (`opaqueEncoding`, `structReads`, `projectAccess`, `separateConnectedComponents`), never claim a file is the sole authoritative entry point, and never leave old-vs-new comparisons or changelogs in docs.
> 4. Keep `skills/` (English) and `skills-zh/` (Chinese) semantically synchronized. Author English manuals in accurate, idiomatic domain-native English—never literal machine translation.
> 5. Never commit or push changes to `skills/` or `skills-zh/` while `bun tests/run.ts --only manuals` fails.

---

## 0. Bilingual Support & Repository Language Policy

SSoT natively supports bilingual users (English and Chinese):

- **Skill language affinity:** **English skills (`skills/`) produce better English specifications and design artifacts, and Chinese skills (`skills-zh/`) produce better Chinese specifications and design artifacts.** Both skill trees are first-class, structurally identical, and jointly validated by `tests/cases/manuals.ts`.
- **Automatic locale detection:** `install.sh`, `ssot setup`, and default CLI `--lang` (`ssot serve`, `ssot explain`, `ssot diff`, `ssot gherkin`) detect the system locale (`SSOT_LANG` > `LC_ALL` > `LC_MESSAGES` > `LANG` > `LANGUAGE`): Chinese locales (`zh*`) install `skills-zh/` and default `--lang` to `zh`; all other locales install `skills/` and default `--lang` to `en`. Users can override via `SSOT_LANG=en|zh`, `SSOT_SKILLS_SOURCE`, or `--lang en|zh`.
- **Repository-wide English default & trustworthy Chinese boundary:** Repository code, tooling diagnostics, scripts, CI workflows, norms (`CLAUDE.md`, `AGENTS.md`), and engineering tests are written in accurate English. Trustworthy Chinese is maintained exclusively in:
  1. The Chinese skill tree (`skills-zh/**`),
  2. Bilingual human-facing showcase and reference docs (`README.zh-CN.md`, `literature-zh/**`, `benchmark/**/*.zh-CN.md`), and
  3. Bilingual workbench presentation dictionaries, jargon-firewall rules, and bilingual UI verification tests (`cli/src/viewer/**`, `cli/src/render/**`, `cli/src/jargon-firewall.ts`, `cli/src/explain.ts`, `tests/cases/{english,locale,serve,explain,manuals}.ts`).

---

## 1. Modular Architecture & Placement Rules

Every rule lives in exactly one place. Readers follow a fixed reading path (for example, authoring behavior reads `ssot`, `ssot-vdm`, `ssot-quint`, `ssot-write-behavior`). Never repeat a rule already stated earlier on the path—rephrasing it as an alert, checklist item, or review row still counts as duplication. Before adding a rule, check whether it already exists, then pick its home in order:

1. Needed only by the main session: `references/orchestration.md`.
2. Needed across two or more carriers: `ssot/SKILL.md`.
3. Needed by both authoring and review of one carrier: that carrier manual.
4. Needed by a single task type: that task or verify card.
5. Needed only in a specific mode: the matching `references/` manual.
6. Already explained with cause and fix in the diagnostic text: list only the rule ID and owner in `CLI-4`.

Verify cards state only review-specific inspection methods and severity grading; never rewrite carrier rules as questions. Cite rules the reader may not have read yet by exact ATA section ID.

Content boundaries by manual type (paths apply identically under `skills/` and `skills-zh/`):

| Manual Type | Path (`<root>` = `skills` \| `skills-zh`) | Role | Allowed / Forbidden Content |
|---|---|---|---|
| **Core** | `<root>/ssot/SKILL.md` | Mandatory first read for main session and all subagents | Bidirectional isolation red lines, 3-layer model & admission, requirement allocation, `verdict`, slice SOP, diagnostic triage; **forbid** routing/dispatch, command tables, multi-`precisification` edge cases, academic derivations |
| **Orchestration** | `<root>/ssot/references/orchestration.md` | Main session only | Task routing, orchestration, CLI quick index, preview & presentation handoff, subagent dispatch |
| **Supplementary** | `<root>/ssot/references/readings.md`, `serve-and-explain.md` | Loaded on demand (`precisification family`, live preview & `explain/` + `diff/`) | Read only when triggered; never expand their edge cases on the main path |
| **Reference** | `<root>/ssot/references/cli-reference.md`, `glossary.md`, `setup.md` | Lookup tables (CLI constraints / 76 diagnostics, glossary / 11 page IDs / `target`, installation) | Never duplicate usage, options, exit codes, or signal semantics from `ssot --help`; never pack prose into giant table cells |
| **Rationale** | `<root>/ssot/references/theory-rationale.md`, `sources.md` | Theoretical background and literature citations | Category-theory notation (`Span(Set)`, `Span(Graph)`, `String Diagram`) is allowed **only** here, in `glossary.md`, and in `ssot-present`/`ssot-presenter` jargon-firewall lists |
| **Carrier** | `<root>/ssot-{c4,vdm,quint}/SKILL.md` | Single-carrier syntax, common traps, `on-demand lowering`, and judgment criteria not in error text | Focus on formal authoring rules and hard constraints; **never** ask formal authors to mix narrative conceptual translations into `.vdmsl`/`.qnt`; omit workbench tour and diagnostic trigger repeats |
| **Task / Verify Card** | 15 operational, judgment, verify, and presentation `<root>/ssot-*/SKILL.md` | Slice-specific procedure, boundaries, and delivery format | Must contain 6-row English interface table and copyable delivery template; verify cards also require an inline checklist table; obey `explain.outbound-isolation`; **forbid** repeating Core or Carrier rules |
| **Role Template** | `<root>/ssot/agents/ssot-{reviewer,reader,hotspot,presenter}.md` | Harness-neutral instructions of each isolated role (2 inbound + 1 review + 1 outbound) | Frontmatter holds only `name` (`ssot:*`) and `description`; **never** name a model or a harness tool; cite rules by ATA section ID |
| **Subagent Construction** | `<root>/ssot-agents/SKILL.md` | Main session builds roles from the templates for its own session | Harness differences live only here; **never** ship or install preset agents; leave dispatch timing and input to `ORCH-5` |

---

## 2. Uniform GOM Skeleton Across All `SKILL.md` Files

All 20 `SKILL.md` files in each language enforce one structural skeleton:

1. **YAML Frontmatter:**
   - `name` must equal the parent directory name; every non-root skill (all 19 except `ssot`) must set `hide: true`.
   - Wrap `description` in double quotes `"..."` (prevents `#contract` from being truncated as a YAML comment), state only "when to use + what it does + companion reads", and stay within the visible-width budget (`ssot` <= 180, all others <= 160).
2. **Top Alert Block (within first 45 lines):**
   - `ssot/SKILL.md` must contain `> [!WARNING]` within its first 45 lines; the 3 carrier manuals and `orchestration.md` must contain `> [!WARNING]` or `> [!CAUTION]` within their first 45 lines. Cards include alerts only for slice-specific red lines.
   - **Alert severity:** `WARNING` for isolation red lines and irreversible errors; `CAUTION` for frequent syntax/semantic traps (VDM semicolons, missing `ext wr` constraints, Quint reserved prefixes, `explain.jargon`); `NOTE` for background context and exceptions. Place alerts **before** the action items they guard.
3. **ATA Numeric Section Numbering:**
   - Every `##` heading starts with the file's prefix (`## <PREFIX>-<N> Title`); every `###` heading uses `### <PREFIX>-<N>.<M> Title`.
   - Cross-file references always use exact ATA IDs (e.g., `SSOT-4`, `VDM-5`, `CLI-2`, `PRES-3`)—never fragile prose anchors.
   - `REQ-` is reserved for requirement IDs `REQ-<n>` in `requirements.md`; the requirement card uses `REQM-`.

   | Prefix | File | Prefix | File |
   |---|---|---|---|
   | `SSOT` | `<root>/ssot/SKILL.md` | `C4` / `VDM` / `QNT` | `<root>/ssot-{c4,vdm,quint}/SKILL.md` |
   | `GLOS` / `CLI` | `references/glossary.md`, `cli-reference.md` | `JUDGE` / `REQM` | `<root>/ssot-{judge,requirement}/SKILL.md` |
   | `READ` / `SERVE` | `references/readings.md`, `serve-and-explain.md` | `ITER` / `MIG` / `ALN` | `<root>/ssot-{iterate,migrate,align}/SKILL.md` |
   | `AGT` / `RAT` / `SETUP` | `<root>/ssot-agents/SKILL.md`, `references/{theory-rationale,setup}.md` | `WLVL`/`WDPL`/`WTHY`/`WCTR`/`WBEH` | 5 `<root>/ssot-write-*/SKILL.md` cards |
   | `PRES` | `<root>/ssot-present/SKILL.md` | `VSTR`/`VTHY`/`VCTR`/`VBEH` | 4 `<root>/ssot-verify-*/SKILL.md` cards |
   | `ORCH` | `references/orchestration.md` | | |

4. **Checklists:**
   - The 4 verify cards (`ssot-verify-*`) use an inline checklist table (`| Check Item | ... |` in English; `| 检查项 | ... |` in Chinese). Other manuals treat their numbered steps directly as the checklist and omit trailing `- [ ]` lists.
5. **Task & Verify Card Requirements (15 cards per language):**
   - Begin with the 6-row English interface table: `Input`, `Read`, `Write`, `Run`, `Output`, `Escalate`.
   - Write cards inherit the shared delivery template in `SSOT-4`, verify cards inherit the shared template in `ssot-reviewer.md`, adding only extra fields; all other cards end with a numbered delivery section and fenced Markdown template.
   - `ssot-reviewer.md` defines shared severity grading, ownership, and item-by-item `info` triage, and must include all 4 English `verdict` tags: `blocker`, `non-blocking`, `tooling-bug`, `human-decision`.
   - **Outbound isolation gate (`explain.outbound-isolation`):** Except `ssot-present/SKILL.md`, no card's `Write` or `Run` row may reference `explain write`, `explain prune`, `explain patch`, or `ssot diff`. `ssot-present/SKILL.md` may only list `<design>/explain/**` and `<design>/diff/**` in `Write` (never `.c4`, `.vdmsl`, `.qnt`, or `requirements.md`) and only `ssot explain`, `ssot diff`, `ssot gherkin` in `Run` (never `ssot serve`, `ssot check`, `ssot gen`, `ssot render`, or `ssot eval`).

---

## 3. Width Budgets & Writing Style (ASD-STE100)

### Static Width Budgets (Enforced by `manuals.ts`)

`manuals.ts` computes `visibleLength()` after stripping Markdown link URLs (`[label](url) -> label`): each non-ASCII / CJK character counts as `1`, each ASCII word or identifier `[A-Za-z0-9_./-]+` counts as `Math.ceil(word.length / 4)`, and each space or punctuation character counts as `1`. This puts accurate English technical manuals and Chinese manuals on a single comparable density scale:

| Constraint | Max Visible Width | Purpose |
|---|---:|---|
| Reading-path total width | `READING_PATHS` in `manuals.ts` | Sum of all manuals read for one task; merge duplicate rules rather than raising budgets |
| `description` width | <= 180 (`ssot`) / <= 160 (others) | 3-second scannable trigger index |
| Markdown table cell width | <= 220 (`theory-rationale.md` <= 240) | Never pack paragraphs into table cells |
| Prose line / list item width | <= 280 (`theory-rationale.md` <= 300) | Eliminate walls of text; split long rules into numbered items or lookup tables |

### Style Rules

- **Imperative voice & exact terminology:** Start every procedural step with an imperative verb, one action per step; express conditional branches explicitly (`IF ... THEN ...`); use exact formal-methods, type-theory, and compiler terminology—never literal machine translation or invented metaphors.
- **Separate procedure from rationale:** Steps state only what to do; move rationale into `> [!NOTE]` or `references/theory-rationale.md`.
- **Consistent modal verbs:** Hard prohibitions use `Never` / `Must not` (`严禁` / `不得` in `skills-zh/`); mandatory actions use `Must` (`必须` / `须`); optional guidance uses `May` / `Prefer` (`可` / `优先`); avoid double negatives and deeply nested parentheticals.
- **Reference views by ID:** Use `index`, `layers`, `contract:<M>`, `examples:<M>`, `wiring:<M>`, `trace:<M>:*` rather than hardcoded `.png` filenames.

---

## 4. Standard Formal Terminology & Disallowed Metaphors / Pseudo-Translations

The formal inner core (`skills/**`, `skills-zh/**`, `CLAUDE.md`, `ssot` CLI, and all 76 diagnostics) is consumed by AI agents and formal verification tools and uses exact formal-methods and PL/compiler terminology. The outer human workbench (`ssot serve` and `ssot:presenter` overlays in `explain/**`, `diff/**`) performs conceptual translation (`概念转译`)—translating high-dimensional abstract mathematical notation into the audience's native domain language for cognitive load reduction (`认知降载`), gated by `explain.jargon`. The following disallowed metaphors, colloquialisms, and Chinese pseudo-translations are statically blocked by `manuals.ts` across managed manuals and facade docs (except inside `glossary.md` disallowed columns, this table's disallowed column, and explicit jargon-firewall examples):

| Standard Inner Term | Disallowed Metaphors / Pseudo-Translations / Ambiguous Terms | Semantic Scope |
|---|---|---|
| `precisification` / `precisification family` / `supervaluation` / `resolve` / `materialize` | `解释变体`, `解释族`, `--reading` | `@<precisification>` variant file families and design-time resolution |
| `specification determinacy` (`determined` / `underspecified` [`implementation-defined` \| `nondeterministic`] / `vague`) | `三种状态`, `四种问题状态` | Distinguishes determinacy from VDM `state` and everyday ambiguity |
| `on-demand lowering` / `opaque type` (`constructor-argument lowering` vs `underlying-type lowering` / `uninterpreted token`) | `按需降级`, `结构编码` | Compiler IR lowering and opaque-type translation strategy |
| `quote literal` / `quote type` / `union type` / `tagged union` / `variant` | `引号值`, `引号类型`, `并类型`, `Call 变体`, `结局变体` | ISO VDM-SL and Quint standard type terminology |
| `function interpretation` / `finite function graph` (`FnGraph_<fn>`) | `模型表`, `Model_<f>` | Trace-constant finite function graph |
| `proof obligation (PO)` / `frame condition` / `implementation bias` (`bias-free`) | `证明义务`, `不得改变的分量`, `契约偏差`, `消极约束` | Aligns with `po.*`, `replay.frame`, and Jones (1990) |
| `theory module` / `contract module` / `behavior module` / `module state` / `contract state variable` / `participant` / `epoch_<id>` | `The Box Layer`, `Contract Box`, `Composable Skill Boxes`, `契约盒子`, `盒子层`, `Skill 盒子`, `反馈线`, `带延迟的线`, `拆线`, `凭据线`, `传递线`, `在途线`, `可观察线`, `线上数据`, `行为节点`, `行为一侧的盒子`, `run_<id>` | Eliminates plumber/box metaphors and aligns with `orthogonal state decomposition` |
| `stuttering invariance` / `fudge factor` (`caller-asserted boolean predicate`) / `vacuous tagging` | `口吃不变`, `反凑数`, `自报布尔` | Distinguishes Jackson's `fudge factor` and `requirement.anchor` |
| `nondeterministic environment` vs `test oracle` / `domain assumption` / `reachability witness` / `dead action` / `vacuity` (`vacuous pass`) | `环境神谕`, `预言机`, `悬空动作`, `悬空死动作`, `凑绿灯` | Separates peripheral nondeterministic environments from test oracles |
| `selective formalization` / `formalization admission criteria` / `SuD scoping` / `scope inversion` / `unexpanded monolith black-box` / `dual-signal triage` / `abstraction & de-biasing checks` / `candidate legacy invariant` / `TCB` | `黑盒坍缩`, `主从定界`, `去具体化`, `双信号掐尖`, `存量暧昧`, `折叠底座` | Standard engineering terms for selective formalization and reverse admission |
| `annotation overlay` (`explain/`) / `visual semantic diff` (`ssot diff`) / `user` (`用户`) / `main session` (`主会话`) | `storyboard`, `diff 补丁`, `使用者`, `决策人`, `读图的人`, `读图人`, `普通读者`, `主代理`, `例子板`, `例子图`, `去噪泳道故事板`, `去噪故事板`, `权威入口` | Unified presentation terms, actor naming, and no self-declared sole entry point |

---

## 5. Code Synchronization & Large-Scale Revision Workflow

1. **Keep manuals synchronized with tool source code (both `skills/` and `skills-zh/`):**
   - Adding, removing, or renaming any of the 76 `RULES` in `cli/src/diag.ts` requires updating `cli-reference.md` (`CLI-4`) in both `skills/` and `skills-zh/` (`manuals.ts` blocks omissions); add carrier or card judgment notes only when the diagnostic message itself is insufficient.
   - Changing CLI options, exit codes, or signal semantics edits only `cli/src/help.ts`; never duplicate them in manuals.
   - Changing CLI subcommands (including `ssot diff`) or the 11 view/page IDs requires updating `help.ts`, `ORCH-3`, `glossary.md` (`GLOS-2`), and affected cards in both skill trees.
   - Adding or removing skill directories, `references/*.md`, or `agents/*.md` requires updating `REGISTRY`, `READING_PATHS`, and `ORCH-1`/`ORCH-5` across both trees.
2. **Keep the outbound firewall aligned:**
   - When changing `jargon-firewall.ts`, `explain.ts`, or `ssot diff`, verify `SERVE-3`/`SERVE-4`/`SERVE-6` and `ssot-present` (`PRES-1`..`PRES-4`) in both `skills/` and `skills-zh/`.
3. **Multi-file revision loop:**
   - For structural revisions touching >= 3 manuals, follow: verify source truth -> freeze section IDs and glossary -> revise by dependency wave (Core & References -> Carriers -> Cards & Agents) -> run `bun tests/run.ts --only manuals` and semantic spot-checks.

---

## 6. Verification Commands & Pre-Commit Checklist

After modifying any file under `skills/**`, `skills-zh/**`, or top-level facade docs, run in order:

```sh
# 1. Run the static manual compiler (supports --wave 1|2|3 or --files <path1,path2>)
bun tests/cases/manuals.ts

# 2. Run the official manuals test fixture (and related fixtures if CLI/rules changed)
bun tests/run.ts --only manuals
```

### Pre-Commit Checklist

- [ ] `bun tests/run.ts --only manuals` passes with exit code `0` across both `skills/` and `skills-zh/`
- [ ] Every added or updated rule lives in one manual per language with no cross-manual duplication or drift between `skills/` and `skills-zh/`
- [ ] No duplication of `ssot --help` usage, options, exit codes, or signal details; all 76 diagnostics and 11 view/page IDs match source
- [ ] Zero leaked internal symbols, zero banned metaphors or pseudo-translations, zero fragile prose anchors, zero self-declared sole entry points, and `explain.outbound-isolation` passes
- [ ] No stray temporary files and no unrelated edits clobbered
