import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { assertNever, RULES } from "../../cli/src/diag";
import { HELP_TOPICS } from "../../cli/src/help";
import { parseYaml } from "../packages";
import { run } from "../process";
import { counted, type Verdict } from "../verdict";

type ManualKind =
  | "core"
  | "reference"
  | "supplementary"
  | "rationale"
  | "carrier"
  | "task-card"
  | "verify-card"
  | "agent";

type SkillRoot = "skills" | "skills-zh";

const SKILL_ROOTS: readonly SkillRoot[] = ["skills", "skills-zh"];

interface BaseManualSpec {
  readonly relPath: string;
  readonly wave: 1 | 2 | 3;
  readonly prefix: string;
  readonly kind: ManualKind;
  readonly requiredSections: readonly string[];
  readonly maxDescChars?: number;
  readonly maxCellChars?: number;
  readonly maxParaChars?: number;
  readonly requireTopWarningLines?: number;
  readonly allowCategoryTheoryTerms?: boolean;
  readonly skillName?: string;
  readonly hide?: boolean;
}

interface ManualSpec extends BaseManualSpec {
  readonly root: SkillRoot;
  readonly path: string;
}

interface ParsedLine {
  readonly lineNo: number;
  readonly raw: string;
  readonly inCodeBlock: boolean;
  readonly inFrontmatter: boolean;
  readonly sectionId: string | null;
}

interface Frontmatter {
  readonly name?: string;
  readonly description?: string;
  readonly hide?: boolean;
  readonly capabilities?: string;
  readonly keys: readonly string[];
}

type FrontmatterParseResult =
  | { readonly kind: "missing" }
  | { readonly kind: "syntax-error"; readonly line: number; readonly message: string }
  | {
      readonly kind: "ok";
      readonly value: Frontmatter;
      readonly truncatedKeys: readonly { readonly key: string; readonly line: number }[];
    };

interface Issue {
  readonly file: string;
  readonly line: number;
  readonly rule: string;
  readonly message: string;
}

type RunOptions =
  | { readonly mode: "all" }
  | { readonly mode: "wave"; readonly wave: 1 | 2 | 3 }
  | { readonly mode: "files"; readonly files: readonly string[] };

interface CliOptions {
  readonly run: RunOptions;
  readonly repoRoot: string;
}

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
const AGENTS_MD_PATH = "AGENTS.md";
const SKILL_EXAMPLE_REL = "ssot/references/example";
const FORBIDDEN_SKILL_DIRS = new Set<string>(["scripts", "native", "tests", "node_modules"]);
const EXAMPLE_README_REL = "ssot/references/example/README.md";
const EXAMPLE_README_PATHS = SKILL_ROOTS.map((r) => `${r}/${EXAMPLE_README_REL}`);
const EXAMPLE_README_SET = new Set<string>(EXAMPLE_README_PATHS);
const PRESENT_CARD_REL = "ssot-present/SKILL.md";
const REVIEWER_AGENT_REL = "ssot/agents/ssot-reviewer.md";
const PRESENTER_AGENT_REL = "ssot/agents/ssot-presenter.md";
const AGENT_TEMPLATE_KEYS = new Set<string>(["name", "description", "capabilities"]);
const AGENT_CAPABILITIES_RE = /^read, search(?:, shell)?$/;
const SERVE_EXPLAIN_REL = "ssot/references/serve-and-explain.md";
const ORCHESTRATION_REL = "ssot/references/orchestration.md";
const EXAMPLE_README_PATH = `skills/${EXAMPLE_README_REL}`;
const PRESENT_CARD_PATH = `skills/${PRESENT_CARD_REL}`;
const PRESENTER_AGENT_PATH = `skills/${PRESENTER_AGENT_REL}`;
const SERVE_EXPLAIN_PATH = `skills/${SERVE_EXPLAIN_REL}`;
const FACADE_DOC_PATHS = [
  "CLAUDE.md",
  "PRODUCT.md",
  "DESIGN.md",
  "README.zh-CN.md",
  "README.md",
] as const;
const FACADE_DOC_SET = new Set<string>(FACADE_DOC_PATHS);
const EXTRA_CHECKED_PATHS = new Set<string>([AGENTS_MD_PATH, ...EXAMPLE_README_PATHS, ...FACADE_DOC_PATHS]);
const HUMAN_JARGON_EXEMPT_RELS = new Set<string>([
  PRESENT_CARD_REL,
  PRESENTER_AGENT_REL,
  SERVE_EXPLAIN_REL,
]);
const ENGLISH_CJK_EXEMPT_RELS = new Set<string>([
  "ssot/references/glossary.md",
  SERVE_EXPLAIN_REL,
  PRESENT_CARD_REL,
  PRESENTER_AGENT_REL,
]);
const CLI_COMMANDS: readonly string[] = Array.from(new Set<string>([...HELP_TOPICS, "diff"]));

const BASE_REGISTRY_RAW: readonly (Omit<BaseManualSpec, "relPath"> & { readonly path: string })[] = [
  {
    path: "skills/ssot/SKILL.md",
    wave: 1,
    prefix: "SSOT",
    kind: "core",
    requiredSections: ["SSOT-0", "SSOT-1", "SSOT-2", "SSOT-3", "SSOT-4", "SSOT-5"],
    maxDescChars: 180,
    maxCellChars: 220,
    maxParaChars: 280,
    requireTopWarningLines: 45,
    skillName: "ssot",
    hide: false,
  },
  {
    path: "skills/ssot/references/glossary.md",
    wave: 1,
    prefix: "GLOS",
    kind: "reference",
    requiredSections: ["GLOS-1", "GLOS-2", "GLOS-3"],
    maxCellChars: 220,
    maxParaChars: 280,
    allowCategoryTheoryTerms: true,
  },
  {
    path: "skills/ssot/references/cli-reference.md",
    wave: 1,
    prefix: "CLI",
    kind: "reference",
    requiredSections: ["CLI-1", "CLI-2", "CLI-3", "CLI-4"],
    maxCellChars: 220,
    maxParaChars: 280,
  },
  {
    path: "skills/ssot/references/readings.md",
    wave: 1,
    prefix: "READ",
    kind: "supplementary",
    requiredSections: ["READ-1", "READ-2", "READ-3", "READ-4", "READ-5"],
    maxCellChars: 220,
    maxParaChars: 280,
  },
  {
    path: "skills/ssot/references/serve-and-explain.md",
    wave: 1,
    prefix: "SERVE",
    kind: "supplementary",
    requiredSections: ["SERVE-1", "SERVE-2", "SERVE-3", "SERVE-4", "SERVE-5", "SERVE-6"],
    maxCellChars: 220,
    maxParaChars: 280,
  },
  {
    path: `skills/${ORCHESTRATION_REL}`,
    wave: 1,
    prefix: "ORCH",
    kind: "supplementary",
    requiredSections: ["ORCH-1", "ORCH-2", "ORCH-3", "ORCH-4", "ORCH-5"],
    maxCellChars: 220,
    maxParaChars: 280,
    requireTopWarningLines: 45,
  },
  {
    path: "skills/ssot-agents/SKILL.md",
    wave: 1,
    prefix: "AGT",
    kind: "supplementary",
    requiredSections: ["AGT-1", "AGT-2", "AGT-3", "AGT-4", "AGT-5"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    requireTopWarningLines: 45,
    skillName: "ssot-agents",
    hide: true,
  },
  {
    path: "skills/ssot/references/theory-rationale.md",
    wave: 1,
    prefix: "RAT",
    kind: "rationale",
    requiredSections: ["RAT-1", "RAT-2", "RAT-3", "RAT-4", "RAT-5"],
    maxCellChars: 240,
    maxParaChars: 300,
    allowCategoryTheoryTerms: true,
  },
  {
    path: "skills/ssot/references/setup.md",
    wave: 1,
    prefix: "SETUP",
    kind: "reference",
    requiredSections: ["SETUP-1", "SETUP-2", "SETUP-3"],
    maxCellChars: 220,
    maxParaChars: 280,
  },
  {
    path: "skills/ssot-c4/SKILL.md",
    wave: 2,
    prefix: "C4",
    kind: "carrier",
    requiredSections: ["C4-0", "C4-1", "C4-2", "C4-3", "C4-4", "C4-5", "C4-6", "C4-7", "C4-8"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    requireTopWarningLines: 45,
    skillName: "ssot-c4",
    hide: true,
  },
  {
    path: "skills/ssot-vdm/SKILL.md",
    wave: 2,
    prefix: "VDM",
    kind: "carrier",
    requiredSections: ["VDM-0", "VDM-1", "VDM-2", "VDM-3", "VDM-4", "VDM-5", "VDM-6", "VDM-7"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    requireTopWarningLines: 45,
    skillName: "ssot-vdm",
    hide: true,
  },
  {
    path: "skills/ssot-quint/SKILL.md",
    wave: 2,
    prefix: "QNT",
    kind: "carrier",
    requiredSections: ["QNT-0", "QNT-1", "QNT-2", "QNT-3", "QNT-4", "QNT-5", "QNT-6"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    requireTopWarningLines: 45,
    skillName: "ssot-quint",
    hide: true,
  },
  {
    path: "skills/ssot-judge/SKILL.md",
    wave: 3,
    prefix: "JUDGE",
    kind: "task-card",
    requiredSections: ["JUDGE-1", "JUDGE-2", "JUDGE-3", "JUDGE-4", "JUDGE-5"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-judge",
    hide: true,
  },
  {
    path: "skills/ssot-requirement/SKILL.md",
    wave: 3,
    prefix: "REQM",
    kind: "task-card",
    requiredSections: ["REQM-1", "REQM-2", "REQM-3", "REQM-4", "REQM-5"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-requirement",
    hide: true,
  },
  {
    path: "skills/ssot-iterate/SKILL.md",
    wave: 3,
    prefix: "ITER",
    kind: "task-card",
    requiredSections: ["ITER-1", "ITER-2", "ITER-3", "ITER-4"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-iterate",
    hide: true,
  },
  {
    path: "skills/ssot-migrate/SKILL.md",
    wave: 3,
    prefix: "MIG",
    kind: "task-card",
    requiredSections: ["MIG-1", "MIG-2", "MIG-3", "MIG-4"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-migrate",
    hide: true,
  },
  {
    path: "skills/ssot-align/SKILL.md",
    wave: 3,
    prefix: "ALN",
    kind: "task-card",
    requiredSections: ["ALN-1", "ALN-2", "ALN-3", "ALN-4", "ALN-5"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-align",
    hide: true,
  },
  {
    path: "skills/ssot-write-level/SKILL.md",
    wave: 3,
    prefix: "WLVL",
    kind: "task-card",
    requiredSections: ["WLVL-1", "WLVL-2", "WLVL-3", "WLVL-4"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-write-level",
    hide: true,
  },
  {
    path: "skills/ssot-write-deploy/SKILL.md",
    wave: 3,
    prefix: "WDPL",
    kind: "task-card",
    requiredSections: ["WDPL-1", "WDPL-2"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-write-deploy",
    hide: true,
  },
  {
    path: "skills/ssot-write-theory/SKILL.md",
    wave: 3,
    prefix: "WTHY",
    kind: "task-card",
    requiredSections: ["WTHY-1", "WTHY-2", "WTHY-3"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-write-theory",
    hide: true,
  },
  {
    path: "skills/ssot-write-contract/SKILL.md",
    wave: 3,
    prefix: "WCTR",
    kind: "task-card",
    requiredSections: ["WCTR-1", "WCTR-2", "WCTR-3"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-write-contract",
    hide: true,
  },
  {
    path: "skills/ssot-write-behavior/SKILL.md",
    wave: 3,
    prefix: "WBEH",
    kind: "task-card",
    requiredSections: ["WBEH-1", "WBEH-2", "WBEH-3"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-write-behavior",
    hide: true,
  },
  {
    path: PRESENT_CARD_PATH,
    wave: 3,
    prefix: "PRES",
    kind: "task-card",
    requiredSections: ["PRES-1", "PRES-2", "PRES-3", "PRES-4", "PRES-5"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-present",
    hide: true,
  },
  {
    path: "skills/ssot-verify-structure/SKILL.md",
    wave: 3,
    prefix: "VSTR",
    kind: "verify-card",
    requiredSections: ["VSTR-1", "VSTR-2", "VSTR-3"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-verify-structure",
    hide: true,
  },
  {
    path: "skills/ssot-verify-theory/SKILL.md",
    wave: 3,
    prefix: "VTHY",
    kind: "verify-card",
    requiredSections: ["VTHY-1"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-verify-theory",
    hide: true,
  },
  {
    path: "skills/ssot-verify-contract/SKILL.md",
    wave: 3,
    prefix: "VCTR",
    kind: "verify-card",
    requiredSections: ["VCTR-1"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-verify-contract",
    hide: true,
  },
  {
    path: "skills/ssot-verify-behavior/SKILL.md",
    wave: 3,
    prefix: "VBEH",
    kind: "verify-card",
    requiredSections: ["VBEH-1", "VBEH-2"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    skillName: "ssot-verify-behavior",
    hide: true,
  },
  {
    path: "skills/ssot/agents/ssot-reviewer.md",
    wave: 3,
    prefix: "AGENT",
    kind: "agent",
    requiredSections: [],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
  },
  {
    path: "skills/ssot/agents/ssot-reader.md",
    wave: 3,
    prefix: "AGENT",
    kind: "agent",
    requiredSections: [],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
  },
  {
    path: "skills/ssot/agents/ssot-hotspot.md",
    wave: 3,
    prefix: "AGENT",
    kind: "agent",
    requiredSections: [],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
  },
  {
    path: PRESENTER_AGENT_PATH,
    wave: 3,
    prefix: "AGENT",
    kind: "agent",
    requiredSections: [],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
  },
];

const BASE_REGISTRY: readonly BaseManualSpec[] = BASE_REGISTRY_RAW.map(({ path, ...rest }) => ({
  ...rest,
  relPath: path.replace(/^skills\//, ""),
}));

const REGISTRY: readonly ManualSpec[] = SKILL_ROOTS.flatMap((root) =>
  BASE_REGISTRY.map((spec) => ({
    ...spec,
    root,
    path: `${root}/${spec.relPath}`,
  })),
);

const REGISTRY_BY_PATH = new Map<string, ManualSpec>(REGISTRY.map((s) => [s.path, s]));
const REGISTRY_BY_ROOT_PREFIX = new Map<string, ManualSpec>(
  REGISTRY.filter((s) => s.prefix !== "AGENT").map((s) => [`${s.root}:${s.prefix}`, s]),
);

const ATA_PREFIX_PATTERN = BASE_REGISTRY.filter((s) => s.prefix !== "AGENT")
  .map((s) => s.prefix)
  .join("|");

const ATA_TOKEN_RE = new RegExp(`\\b(${ATA_PREFIX_PATTERN})-(\\d+(?:\\.\\d+)?)\\b`, "g");

const HEADING_ATA_RE = new RegExp(`^(#{2,3})\\s+((?:${ATA_PREFIX_PATTERN})-\\d+(?:\\.\\d+)?)\\b`);

const LEGACY_REFS: readonly { readonly re: RegExp; readonly label: string }[] = [
  { re: /第\s*[0-9一二三四五六七八九十]+\s*节/, label: "legacy section ref (第X节)" },
  { re: /「[^」]+」一?列(?!出|举|入|明|为|表)/, label: "legacy fragile column ref (「...」列)" },
];

const ALWAYS_BANNED: readonly { readonly re: RegExp; readonly label: string }[] = [
  { re: /权威入口/, label: "banned phrase: 权威入口" },
  {
    re: /\b(?:opaqueEncoding|structReads|projectAccess|separateConnectedComponents)\b/,
    label: "internal implementation symbol leaked",
  },
  { re: /\bssot-site-/, label: "internal staging directory prefix leaked (ssot-site-)" },
  {
    re: /\b(?:box|promises|types|access|composition|properties):/,
    label: "deleted review-only diagram ID prefix",
  },
  { re: /盒子图|承诺图|类型图|读写图|性质图/, label: "deleted review-only diagram name" },
  {
    re: /评审专用图|先图后码|评审仍以 render 导出的 PNG 为准/,
    label: "removed lower-layer screenshot-review rule",
  },
  { re: /模块头承诺边界/, label: "removed self-justifying module-header over-modeling loophole" },
];

const SYNONYM_BANNED: readonly { readonly re: RegExp; readonly label: string }[] = [
  { re: /使用者/, label: "banned term: 使用者 (use 用户)" },
  { re: /决策人/, label: "banned term: 决策人 (use 用户)" },
  { re: /读图的人|读图人|普通读者/, label: "banned term: 读图的人/读图人/普通读者 (use 读者/用户)" },
  { re: /主代理/, label: "banned term: 主代理 (use 主会话)" },
  { re: /例子板|例子图/, label: "banned term: 例子板/例子图 (use examples:<M>)" },
  { re: /纯 VDM 理论/, label: "banned term: 纯 VDM 理论 (use theory module)" },
];

const PSEUDO_TRANSLATION_BANNED: readonly { readonly re: RegExp; readonly label: string }[] = [
  { re: /解释变体|解释族/, label: "pseudo-translation: 解释变体/解释族 (use precisification / precisification family)" },
  { re: /口吃不变/, label: "pseudo-translation: 口吃不变 (use stuttering invariance)" },
  { re: /按需降级/, label: "pseudo-translation: 按需降级 (use on-demand lowering)" },
  { re: /结构编码/, label: "pseudo-translation: 结构编码 (use underlying-type lowering / uninterpreted token)" },
  { re: /引号值|引号类型/, label: "pseudo-translation: 引号值/引号类型 (use quote literal / quote type)" },
  { re: /并类型/, label: "pseudo-translation: 并类型 (use union type / tagged union)" },
  { re: /模型表/, label: "pseudo-translation: 模型表 (use function interpretation / FnGraph_<fn>)" },
  { re: /契约偏差/, label: "pseudo-translation: 契约偏差 (use implementation bias)" },
  { re: /消极约束/, label: "pseudo-translation: 消极约束 (use safety constraint)" },
  {
    re: /反馈线|带延迟的线|拆线|凭据线|传递线|在途线|可观察线|线上数据/,
    label: "plumber metaphor: 反馈线/拆线/在途线等 (use module state / orthogonal state decomposition / causal token / in-flight message channel)",
  },
  {
    re: /行为节点|行为一侧的盒子|契约盒子/,
    label: "plumber metaphor: 行为节点/行为一侧的盒子/契约盒子 (use participant / contract module)",
  },
  { re: /环境神谕|预言机/, label: "pseudo-translation: 环境神谕/预言机 (use nondeterministic environment / test oracle)" },
  { re: /反凑数|自报布尔/, label: "colloquial jargon: 反凑数/自报布尔 (use fudge factor / caller-asserted boolean predicate)" },
  { re: /悬空死动作|悬空动作/, label: "colloquial jargon: 悬空死动作/悬空动作 (use dead action)" },
  { re: /凑绿灯/, label: "colloquial jargon: 凑绿灯 (use vacuous pass / vacuity)" },
  { re: /黑盒坍缩|主从定界/, label: "colloquial jargon: 黑盒坍缩/主从定界 (use unexpanded monolith black-box / SuD scoping)" },
  { re: /去具体化/, label: "colloquial jargon: 去具体化 (use abstraction & de-biasing checks)" },
  { re: /双信号掐尖/, label: "colloquial jargon: 双信号掐尖 (use dual-signal triage)" },
  { re: /存量暧昧/, label: "colloquial jargon: 存量暧昧 (use candidate legacy invariant)" },
  { re: /折叠底座/, label: "colloquial jargon: 折叠底座 (use trusted computing base / TCB)" },
];

const FACADE_BANNED: readonly { readonly re: RegExp; readonly label: string }[] = [
  { re: /契约盒子/, label: "deprecated facade term: 契约盒子" },
  { re: /盒子层/, label: "deprecated facade term: 盒子层" },
  { re: /Skill\s*盒子/i, label: "deprecated facade term: Skill 盒子" },
  { re: /\bThe Box Layer\b/i, label: "deprecated facade term: The Box Layer" },
  { re: /\bContract Box(?:es)?\b/i, label: "deprecated facade term: Contract Box" },
  { re: /\bComposable Skill Boxes\b/i, label: "deprecated facade term: Composable Skill Boxes" },
  { re: /\bstoryboards?\b/i, label: "deprecated facade term: storyboard" },
  { re: /口吃不变/, label: "deprecated facade term: 口吃不变" },
  { re: /契约偏差/, label: "deprecated facade term: 契约偏差" },
  { re: /权威入口/, label: "deprecated facade term: 权威入口" },
];

const STORYBOARD_RE = /去噪泳道故事板|去噪故事板/;
const PURE_THEORY_RE = /纯理论(?!模块)/;
const CATEGORY_THEORY_ONLY_IN_RATIONALE_RE = /Span\(Set\)|Span\(Graph\)|String Diagram/;
const OUTBOUND_EXPLAIN_WRITE_RE = /\bexplain\s+(?:write|prune|patch)\b|\bssot\s+diff\b/;
const FORMAL_CARRIER_WRITE_RE = /\.(?:c4|vdmsl|qnt)\b|\brequirements(?:@[^`\s,，、；;)]*)?\.md\b/;
const FORMAL_CLI_RUN_RE = /\bssot\s+(?:serve|check|gen|render|eval)\b/;
const HUMAN_JARGON_CONTEXT_RE = /禁词|防火墙|黑话|explain\.jargon|概念转译|认知降载|conceptual[- ]translation|jargon\s*firewall|forbidden\s*terms|disallowed\s*terms/i;

const INTERFACE_ROWS = ["Input", "Read", "Write", "Run", "Output", "Escalate"] as const;
const SEVERITY_TAGS = ["blocker", "non-blocking", "tooling-bug", "human-decision"] as const;

const UI_QUOTE_ALLOWED_RELS = new Set([
  "ssot/references/glossary.md",
  SERVE_EXPLAIN_REL,
]);

const LOWER_CARD_RELS = new Set([
  "ssot-write-theory/SKILL.md",
  "ssot-write-contract/SKILL.md",
  "ssot-write-behavior/SKILL.md",
  "ssot-verify-theory/SKILL.md",
  "ssot-verify-contract/SKILL.md",
  "ssot-verify-behavior/SKILL.md",
]);

interface ReadingPath {
  readonly name: string;
  readonly files: readonly string[];
  readonly maxWidth: number;
}

const skillPath = (name: string, root: SkillRoot = "skills"): string => `${root}/${name}/SKILL.md`;
const agentPath = (name: string, root: SkillRoot = "skills"): string => `${root}/ssot/agents/ssot-${name}.md`;

const READING_PATHS: readonly ReadingPath[] = SKILL_ROOTS.flatMap((root) => {
  const sp = (name: string) => skillPath(name, root);
  const ap = (name: string) => agentPath(name, root);
  const reviewBase = [ap("reviewer"), sp("ssot")] as const;
  return [
    { name: `${root}:main-session`, files: [sp("ssot"), `${root}/${ORCHESTRATION_REL}`], maxWidth: 8_400 },
    { name: `${root}:write-level`, files: ["ssot", "ssot-c4", "ssot-write-level"].map(sp), maxWidth: 15_300 },
    { name: `${root}:write-deploy`, files: ["ssot", "ssot-c4", "ssot-write-deploy"].map(sp), maxWidth: 14_400 },
    { name: `${root}:write-theory`, files: ["ssot", "ssot-vdm", "ssot-write-theory"].map(sp), maxWidth: 18_300 },
    { name: `${root}:write-contract`, files: ["ssot", "ssot-vdm", "ssot-write-contract"].map(sp), maxWidth: 18_500 },
    { name: `${root}:write-behavior`, files: ["ssot", "ssot-vdm", "ssot-quint", "ssot-write-behavior"].map(sp), maxWidth: 25_600 },
    { name: `${root}:verify-structure`, files: [...reviewBase, ...["ssot-c4", "ssot-verify-structure"].map(sp)], maxWidth: 16_700 },
    { name: `${root}:verify-theory`, files: [...reviewBase, ...["ssot-vdm", "ssot-verify-theory"].map(sp)], maxWidth: 19_900 },
    { name: `${root}:verify-contract`, files: [...reviewBase, ...["ssot-vdm", "ssot-verify-contract"].map(sp)], maxWidth: 20_300 },
    { name: `${root}:verify-behavior`, files: [...reviewBase, ...["ssot-vdm", "ssot-quint", "ssot-verify-behavior"].map(sp)], maxWidth: 27_300 },
    { name: `${root}:present`, files: [`${root}/${PRESENTER_AGENT_REL}`, sp("ssot"), `${root}/${PRESENT_CARD_REL}`], maxWidth: 9_900 },
    { name: `${root}:read-migrate`, files: [ap("reader"), ...["ssot", "ssot-c4", "ssot-migrate"].map(sp)], maxWidth: 16_000 },
    { name: `${root}:read-iterate`, files: [ap("reader"), ...["ssot", "ssot-c4", "ssot-iterate"].map(sp)], maxWidth: 16_400 },
    { name: `${root}:hotspot`, files: [ap("hotspot"), sp("ssot")], maxWidth: 7_100 },
    { name: `${root}:requirement`, files: ["ssot", "ssot-judge", "ssot-requirement"].map(sp), maxWidth: 10_600 },
  ];
});

function parseLines(content: string): ParsedLine[] {
  const rawLines = content.split(/\r?\n/);
  const result: ParsedLine[] = [];
  let inFrontmatter = false;
  let frontmatterClosed = false;
  let fenceChar = "";
  let fenceLen = 0;
  let sectionId: string | null = null;

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i] ?? "";
    const lineNo = i + 1;

    if (i === 0 && raw.trim() === "---") {
      inFrontmatter = true;
      result.push({ lineNo, raw, inCodeBlock: false, inFrontmatter: true, sectionId: null });
      continue;
    }

    if (inFrontmatter) {
      const isEnd = raw.trim() === "---";
      result.push({ lineNo, raw, inCodeBlock: false, inFrontmatter: true, sectionId: null });
      if (isEnd) {
        inFrontmatter = false;
        frontmatterClosed = true;
      }
      continue;
    }

    if (fenceLen === 0) {
      const openMatch = raw.match(/^\s{0,3}(`{3,}|~{3,})/);
      if (openMatch && openMatch[1]) {
        fenceChar = openMatch[1][0] ?? "`";
        fenceLen = openMatch[1].length;
        result.push({ lineNo, raw, inCodeBlock: true, inFrontmatter: false, sectionId });
        continue;
      }
    } else {
      const closeRe = new RegExp(`^\\s{0,3}${fenceChar}{${fenceLen},}\\s*$`);
      result.push({ lineNo, raw, inCodeBlock: true, inFrontmatter: false, sectionId });
      if (closeRe.test(raw)) {
        fenceChar = "";
        fenceLen = 0;
      }
      continue;
    }

    const headingMatch = raw.match(HEADING_ATA_RE);
    if (headingMatch && headingMatch[1] === "##" && headingMatch[2]) {
      sectionId = headingMatch[2];
    }

    result.push({
      lineNo,
      raw,
      inCodeBlock: false,
      inFrontmatter: false,
      sectionId: frontmatterClosed || i > 0 ? sectionId : null,
    });
  }

  return result;
}

function parseFrontmatter(lines: readonly ParsedLine[]): FrontmatterParseResult {
  const fmLines = lines.filter((l) => l.inFrontmatter);
  if (fmLines.length < 2) {
    return { kind: "missing" };
  }
  const inner = fmLines.slice(1, -1);
  const truncatedKeys: { readonly key: string; readonly line: number }[] = [];
  let inBlockScalar = false;

  for (const item of inner) {
    const raw = item.raw;
    if (inBlockScalar) {
      if (raw.startsWith(" ") || raw.startsWith("\t") || raw.trim() === "") {
        continue;
      }
      inBlockScalar = false;
    }
    const m = raw.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!m || !m[1]) {
      continue;
    }
    const key = m[1];
    const val = (m[2] ?? "").trim();
    if (val === ">" || val === ">-" || val === "|" || val === "|-") {
      inBlockScalar = true;
      continue;
    }
    const isQuoted =
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2);
    if (!isQuoted && (val.startsWith("#") || /\s#/.test(val))) {
      truncatedKeys.push({ key, line: item.lineNo });
    }
  }

  let rawParsed: unknown;
  try {
    rawParsed = parseYaml(inner.map((l) => l.raw).join("\n"), { logLevel: "error", prettyErrors: false, uniqueKeys: false });
  } catch (error) {
    return {
      kind: "syntax-error",
      line: inner[0]?.lineNo ?? 2,
      message: error instanceof Error ? error.message : String(error),
    };
  }
  if (typeof rawParsed !== "object" || rawParsed === null || Array.isArray(rawParsed)) {
    return {
      kind: "syntax-error",
      line: inner[0]?.lineNo ?? 2,
      message: "frontmatter YAML must decode to a mapping",
    };
  }
  const rec = rawParsed as Record<string, unknown>;
  return {
    kind: "ok",
    value: {
      name: typeof rec.name === "string" ? rec.name : undefined,
      description: typeof rec.description === "string" ? rec.description : undefined,
      hide: typeof rec.hide === "boolean" ? rec.hide : undefined,
      capabilities: typeof rec.capabilities === "string" ? rec.capabilities : undefined,
      keys: Object.keys(rec),
    },
    truncatedKeys,
  };
}

function stripInlineCode(text: string): string {
  return text.replace(/`[^`]*`/g, "");
}

const VISIBLE_TOKEN_RE = /[A-Za-z0-9_./-]+|[^\x00-\x7f]|[\x00-\x7f]/gu;
const ASCII_WORD_TOKEN_RE = /^[A-Za-z0-9_./-]+$/;

function visibleLength(text: string): number {
  const stripped = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  let width = 0;
  for (const match of stripped.matchAll(VISIBLE_TOKEN_RE)) {
    const token = match[0];
    width += ASCII_WORD_TOKEN_RE.test(token) ? Math.ceil(token.length / 4) : 1;
  }
  return width;
}

function extractHeadings(lines: readonly ParsedLine[]): { h2: Set<string>; all: Set<string> } {
  const h2 = new Set<string>();
  const all = new Set<string>();
  for (const line of lines) {
    if (line.inCodeBlock || line.inFrontmatter) {
      continue;
    }
    const m = line.raw.match(HEADING_ATA_RE);
    if (m && m[1] && m[2]) {
      all.add(m[2]);
      if (m[1] === "##") {
        h2.add(m[2]);
      }
    }
  }
  return { h2, all };
}

function isTableSeparator(trimmed: string): boolean {
  return /^\|[\s:|-]+\|$/.test(trimmed);
}

function splitTableCells(trimmed: string): string[] {
  let inner = trimmed;
  if (inner.startsWith("|")) {
    inner = inner.slice(1);
  }
  if (inner.endsWith("|")) {
    inner = inner.slice(0, -1);
  }
  return inner.split(/(?<!\\)\|/);
}

function normalizePath(repoRoot: string, input: string): string {
  const abs = resolve(repoRoot, input);
  return relative(repoRoot, abs).replace(/\\/g, "/");
}

function resolveScope(
  options: RunOptions,
  repoRoot: string,
): {
  specs: ManualSpec[];
  maxWave: number;
  unknownFiles: string[];
  checkAgentsMd: boolean;
  exampleReadmes: readonly string[];
  facadeFiles: readonly string[];
} {
  if (options.mode === "all") {
    return {
      specs: [...REGISTRY],
      maxWave: 3,
      unknownFiles: [],
      checkAgentsMd: true,
      exampleReadmes: [...EXAMPLE_README_PATHS],
      facadeFiles: [...FACADE_DOC_PATHS],
    };
  }
  if (options.mode === "wave") {
    return {
      specs: REGISTRY.filter((s) => s.wave <= options.wave),
      maxWave: options.wave,
      unknownFiles: [],
      checkAgentsMd: options.wave === 1,
      exampleReadmes: options.wave >= 2 ? [...EXAMPLE_README_PATHS] : [],
      facadeFiles: options.wave === 1 ? [...FACADE_DOC_PATHS] : [],
    };
  }
  const specs: ManualSpec[] = [];
  const unknownFiles: string[] = [];
  const facadeFiles: string[] = [];
  const exampleReadmes: string[] = [];
  let maxWave = 1;
  let checkAgentsMd = false;
  for (const raw of options.files) {
    const norm = normalizePath(repoRoot, raw);
    if (norm === AGENTS_MD_PATH) {
      checkAgentsMd = true;
      continue;
    }
    if (EXAMPLE_README_SET.has(norm)) {
      if (!exampleReadmes.includes(norm)) {
        exampleReadmes.push(norm);
      }
      continue;
    }
    if (FACADE_DOC_SET.has(norm)) {
      if (!facadeFiles.includes(norm)) {
        facadeFiles.push(norm);
      }
      continue;
    }
    const spec = REGISTRY_BY_PATH.get(norm);
    if (!spec) {
      unknownFiles.push(norm);
    } else if (!EXTRA_CHECKED_PATHS.has(norm)) {
      specs.push(spec);
      if (spec.wave > maxWave) {
        maxWave = spec.wave;
      }
    }
  }
  return { specs, maxWave, unknownFiles, checkAgentsMd, exampleReadmes, facadeFiles };
}

function checkFacadeDocs(repoRoot: string, facadeFiles: readonly string[], issues: Issue[]): number {
  let checks = 0;
  for (const relPath of facadeFiles) {
    checks++;
    const absPath = join(repoRoot, relPath);
    if (!existsSync(absPath)) {
      issues.push({
        file: relPath,
        line: 1,
        rule: "file.exists",
        message: "required facade document does not exist",
      });
      continue;
    }
    const isClaudeMd = relPath === "CLAUDE.md";
    const lines = parseLines(readFileSync(absPath, "utf8"));
    let inClaudeSec4 = false;
    let inSec4Table = false;
    let bannedColIndices = new Set<number>();

    for (const line of lines) {
      if (line.inCodeBlock || line.inFrontmatter) {
        continue;
      }
      const trimmed = line.raw.trim();
      if (isClaudeMd) {
        if (/^##\s+4\b/.test(trimmed)) {
          inClaudeSec4 = true;
          inSec4Table = false;
          bannedColIndices = new Set<number>();
        } else if (/^##\s+/.test(trimmed)) {
          inClaudeSec4 = false;
          inSec4Table = false;
          bannedColIndices = new Set<number>();
        }
      }

      const isTableRow = trimmed.startsWith("|");
      if (!isTableRow) {
        inSec4Table = false;
        bannedColIndices = new Set<number>();
      }

      if (isClaudeMd && inClaudeSec4 && isTableRow) {
        if (isTableSeparator(trimmed)) {
          continue;
        }
        const cells = splitTableCells(trimmed);
        if (!inSec4Table) {
          inSec4Table = true;
          for (let c = 0; c < cells.length; c++) {
            const header = (cells[c] ?? "").trim();
            if (/严禁|禁用|伪译|黑话|旧|disallowed|banned|forbidden|deprecated|pseudo-translation/i.test(header)) {
              bannedColIndices.add(c);
            }
          }
          continue;
        }
        for (let c = 0; c < cells.length; c++) {
          if (bannedColIndices.has(c)) {
            continue;
          }
          const cellText = stripInlineCode(cells[c] ?? "");
          for (const ban of FACADE_BANNED) {
            checks++;
            if (ban.re.test(cellText)) {
              issues.push({
                file: relPath,
                line: line.lineNo,
                rule: "facade.banned-term",
                message: ban.label,
              });
            }
          }
        }
        continue;
      }

      const targetText = isClaudeMd
        ? stripInlineCode(line.raw).replace(/(?:严禁|禁止|不得|无)[^，。；;\n]{0,8}[“「]权威入口[”」]/g, "")
        : line.raw;
      for (const ban of FACADE_BANNED) {
        checks++;
        if (ban.re.test(targetText)) {
          issues.push({
            file: relPath,
            line: line.lineNo,
            rule: "facade.banned-term",
            message: ban.label,
          });
        }
      }
    }
  }
  return checks;
}

function checkExtraFiles(
  repoRoot: string,
  checkAgentsMd: boolean,
  exampleReadmes: readonly string[],
  facadeFiles: readonly string[],
  issues: Issue[],
): number {
  let checks = checkFacadeDocs(repoRoot, facadeFiles, issues);
  if (checkAgentsMd) {
    checks++;
    const absAgents = join(repoRoot, AGENTS_MD_PATH);
    if (!existsSync(absAgents)) {
      issues.push({
        file: AGENTS_MD_PATH,
        line: 1,
        rule: "agents.exists",
        message: "AGENTS.md must exist at repository root and reference CLAUDE.md",
      });
    } else {
      const content = readFileSync(absAgents, "utf8");
      checks++;
      if (!/\[CLAUDE\.md\]\((?:\.\/)?CLAUDE\.md\)/.test(content)) {
        issues.push({
          file: AGENTS_MD_PATH,
          line: 1,
          rule: "agents.claude-ref",
          message: "AGENTS.md must link to CLAUDE.md",
        });
      }
      for (const line of parseLines(content)) {
        if (line.inCodeBlock || line.inFrontmatter) {
          continue;
        }
        for (const ban of ALWAYS_BANNED) {
          if (ban.re.test(line.raw)) {
            issues.push({
              file: AGENTS_MD_PATH,
              line: line.lineNo,
              rule: "term.banned",
              message: ban.label,
            });
          }
        }
        const stripped = stripInlineCode(line.raw);
        for (const pseudo of PSEUDO_TRANSLATION_BANNED) {
          if (pseudo.re.test(stripped)) {
            issues.push({
              file: AGENTS_MD_PATH,
              line: line.lineNo,
              rule: "term.pseudo-translation",
              message: pseudo.label,
            });
          }
        }
      }
    }
  }

  for (const exReadmePath of exampleReadmes) {
    checks++;
    const absEx = join(repoRoot, exReadmePath);
    if (!existsSync(absEx)) {
      issues.push({
        file: exReadmePath,
        line: 1,
        rule: "file.exists",
        message: "required example README file does not exist",
      });
    } else {
      const lines = parseLines(readFileSync(absEx, "utf8"));
      for (const line of lines) {
        if (line.inCodeBlock || line.inFrontmatter) {
          continue;
        }
        checks++;
        const stripped = stripInlineCode(line.raw);
        if (/盒子/.test(stripped)) {
          issues.push({
            file: exReadmePath,
            line: line.lineNo,
            rule: "term.banned",
            message: "banned term: 盒子 in example/README.md (use contract module / 业务规则模块)",
          });
        }
        for (const ban of ALWAYS_BANNED) {
          if (ban.re.test(line.raw)) {
            issues.push({
              file: exReadmePath,
              line: line.lineNo,
              rule: "term.banned",
              message: ban.label,
            });
          }
        }
        for (const syn of SYNONYM_BANNED) {
          if (syn.re.test(line.raw)) {
            issues.push({
              file: exReadmePath,
              line: line.lineNo,
              rule: "term.synonym",
              message: syn.label,
            });
          }
        }
        for (const pseudo of PSEUDO_TRANSLATION_BANNED) {
          if (pseudo.re.test(stripped)) {
            issues.push({
              file: exReadmePath,
              line: line.lineNo,
              rule: "term.pseudo-translation",
              message: pseudo.label,
            });
          }
        }
      }
    }
  }

  return checks;
}

function isExemptSkillPath(relPath: string): boolean {
  return SKILL_ROOTS.some(
    (root) => relPath === `${root}/${SKILL_EXAMPLE_REL}` || relPath.startsWith(`${root}/${SKILL_EXAMPLE_REL}/`),
  );
}

function checkSkillPureMarkdownPath(relPath: string, issues: Issue[]): boolean {
  if (!/^skills(?:-zh)?\/ssot[^/]*\//.test(relPath) || isExemptSkillPath(relPath)) {
    return false;
  }
  const parts = relPath.split("/");
  const root = parts[0] ?? "skills";
  const forbiddenSeg = parts.slice(2).find((seg) => FORBIDDEN_SKILL_DIRS.has(seg));
  if (forbiddenSeg !== undefined) {
    issues.push({
      file: relPath,
      line: 1,
      rule: "skill.pure-markdown",
      message: `forbidden directory "${forbiddenSeg}" under ${root}/ssot*: ${relPath}`,
    });
    return true;
  }
  if (!relPath.endsWith(".md")) {
    issues.push({
      file: relPath,
      line: 1,
      rule: "skill.pure-markdown",
      message: `non-Markdown file under ${root}/ssot* (only .md files allowed outside ${root}/${SKILL_EXAMPLE_REL}/): ${relPath}`,
    });
    return true;
  }
  return false;
}

function checkSkillPureMarkdownTree(
  repoRoot: string,
  root: SkillRoot,
  diskSkillDirs: readonly string[],
  issues: Issue[],
): number {
  let checks = 0;
  const walk = (absDir: string): void => {
    const entries = readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const absEntry = join(absDir, entry.name);
      const relEntry = relative(repoRoot, absEntry).replace(/\\/g, "/");
      if (isExemptSkillPath(relEntry)) {
        continue;
      }
      checks++;
      if (entry.isDirectory()) {
        if (FORBIDDEN_SKILL_DIRS.has(entry.name)) {
          issues.push({
            file: relEntry,
            line: 1,
            rule: "skill.pure-markdown",
            message: `forbidden directory "${entry.name}" under ${root}/ssot*: ${relEntry}`,
          });
          if (entry.name === "node_modules") {
            continue;
          }
        }
        walk(absEntry);
      } else if (FORBIDDEN_SKILL_DIRS.has(entry.name) || !entry.name.endsWith(".md")) {
        issues.push({
          file: relEntry,
          line: 1,
          rule: "skill.pure-markdown",
          message: `non-Markdown file under ${root}/ssot* (only .md files allowed outside ${root}/${SKILL_EXAMPLE_REL}/): ${relEntry}`,
        });
      }
    }
  };
  for (const dirName of diskSkillDirs) {
    walk(join(repoRoot, root, dirName));
  }
  return checks;
}

function checkManuals(
  options: RunOptions,
  repoRoot: string = REPO_ROOT,
): { issues: Issue[]; checkedFiles: number; checksRun: number } {
  const issues: Issue[] = [];
  let checksRun = 0;
  const { specs, maxWave, unknownFiles, checkAgentsMd, exampleReadmes, facadeFiles } = resolveScope(options, repoRoot);

  for (const u of unknownFiles) {
    checksRun++;
    if (checkSkillPureMarkdownPath(u, issues)) {
      continue;
    }
    issues.push({
      file: u,
      line: 1,
      rule: "registry.unknown",
      message: `file is not in the ${REGISTRY.length}-file manual registry`,
    });
  }

  checksRun += checkExtraFiles(repoRoot, checkAgentsMd, exampleReadmes, facadeFiles, issues);

  const fileContents = new Map<string, string>();
  const fileLines = new Map<string, ParsedLine[]>();
  const definedHeadingsByRootPrefix = new Map<string, Set<string>>();
  const definedH2ByPath = new Map<string, Set<string>>();
  const scopePaths = new Set(specs.map((s) => s.path));

  for (const spec of specs) {
    checksRun++;
    const absPath = join(repoRoot, spec.path);
    if (!existsSync(absPath)) {
      issues.push({
        file: spec.path,
        line: 1,
        rule: "file.exists",
        message: `required manual file does not exist`,
      });
      continue;
    }
    const content = readFileSync(absPath, "utf8");
    const lines = parseLines(content);
    fileContents.set(spec.path, content);
    fileLines.set(spec.path, lines);
    const { h2, all } = extractHeadings(lines);
    definedH2ByPath.set(spec.path, h2);
    if (spec.prefix !== "AGENT") {
      definedHeadingsByRootPrefix.set(`${spec.root}:${spec.prefix}`, all);
    }
  }

  if (options.mode === "files") {
    for (const spec of REGISTRY) {
      const key = `${spec.root}:${spec.prefix}`;
      if (spec.prefix === "AGENT" || definedHeadingsByRootPrefix.has(key)) {
        continue;
      }
      if (spec.wave <= maxWave) {
        const absPath = join(repoRoot, spec.path);
        if (existsSync(absPath)) {
          const content = readFileSync(absPath, "utf8");
          const lines = parseLines(content);
          const { all } = extractHeadings(lines);
          definedHeadingsByRootPrefix.set(key, all);
        }
      }
    }
  }

  const diskSkillDirsByRoot = new Map<SkillRoot, readonly string[]>();
  for (const root of SKILL_ROOTS) {
    const rootDir = join(repoRoot, root);
    const dirs = existsSync(rootDir)
      ? readdirSync(rootDir)
          .filter((entry) => entry.startsWith("ssot") && statSync(join(rootDir, entry)).isDirectory())
          .sort()
      : [];
    diskSkillDirsByRoot.set(root, dirs);
    if (options.mode === "all") {
      for (const dirName of dirs) {
        checksRun++;
        const expectedPath = `${root}/${dirName}/SKILL.md`;
        if (!REGISTRY_BY_PATH.has(expectedPath)) {
          issues.push({
            file: expectedPath,
            line: 1,
            rule: "ffi.skill-registered",
            message: `${root}/${dirName} exists on disk but is not registered in manuals.ts`,
          });
        }
      }
      checksRun += checkSkillPureMarkdownTree(repoRoot, root, dirs, issues);
    }
  }

  for (const path of READING_PATHS) {
    const contents = path.files.map((file) => fileContents.get(file)).filter((text) => text !== undefined);
    if (contents.length !== path.files.length) {
      continue;
    }
    checksRun++;
    const width = contents.reduce((sum, text) => sum + visibleLength(text), 0);
    if (width > path.maxWidth) {
      issues.push({
        file: path.files[path.files.length - 1] ?? path.name,
        line: 1,
        rule: "ergo.path-budget",
        message: `reading path "${path.name}" width ${width} exceeds budget ${path.maxWidth}`,
      });
    }
  }

  for (const spec of specs) {
    const content = fileContents.get(spec.path);
    const lines = fileLines.get(spec.path);
    if (content === undefined || lines === undefined) {
      continue;
    }

    if (spec.skillName !== undefined || spec.kind === "agent") {
      checksRun++;
      const fmRes = parseFrontmatter(lines);
      switch (fmRes.kind) {
        case "missing":
          issues.push({
            file: spec.path,
            line: 1,
            rule: "frontmatter.missing",
            message: "missing YAML frontmatter",
          });
          break;
        case "syntax-error":
          issues.push({
            file: spec.path,
            line: fmRes.line,
            rule: "frontmatter.yaml-syntax",
            message: `invalid YAML frontmatter: ${fmRes.message}`,
          });
          break;
        case "ok": {
          const fm = fmRes.value;
          for (const tk of fmRes.truncatedKeys) {
            issues.push({
              file: spec.path,
              line: tk.line,
              rule: "frontmatter.yaml-comment-truncation",
              message: `frontmatter field "${tk.key}" contains unquoted "#" comment truncation; wrap value in quotes`,
            });
          }
          if (spec.skillName !== undefined) {
            checksRun++;
            if (fm.name !== spec.skillName) {
              issues.push({
                file: spec.path,
                line: 2,
                rule: "frontmatter.name",
                message: `frontmatter name "${fm.name ?? ""}" must equal "${spec.skillName}"`,
              });
            }
            checksRun++;
            if (spec.hide) {
              if (fm.hide !== true) {
                issues.push({
                  file: spec.path,
                  line: 2,
                  rule: "frontmatter.hide",
                  message: "non-root skill must set hide: true",
                });
              }
            } else if (fm.hide === true) {
              issues.push({
                file: spec.path,
                line: 2,
                rule: "frontmatter.hide",
                message: "root skill ssot must not set hide: true",
              });
            }
          }
          if (spec.kind === "agent") {
            checksRun++;
            const roleName = spec.relPath.replace(/^ssot\/agents\/ssot-(.+)\.md$/, "ssot:$1");
            const foreignKeys = fm.keys.filter((key) => !AGENT_TEMPLATE_KEYS.has(key));
            if (fm.name !== roleName || !AGENT_CAPABILITIES_RE.test(fm.capabilities ?? "") || foreignKeys.length > 0) {
              issues.push({
                file: spec.path,
                line: 2,
                rule: "frontmatter.agent-fields",
                message: `role template frontmatter must hold only name "${roleName}", description, and capabilities (read, search[, shell])${foreignKeys.length > 0 ? `; remove ${foreignKeys.join(", ")}` : ""}`,
              });
            }
          }
          if (spec.maxDescChars !== undefined) {
            checksRun++;
            if (!fm.description || fm.description.length === 0) {
              issues.push({
                file: spec.path,
                line: 3,
                rule: "frontmatter.description",
                message: "frontmatter description is missing",
              });
            } else {
              const descWidth = visibleLength(fm.description);
              if (descWidth > spec.maxDescChars) {
                issues.push({
                  file: spec.path,
                  line: 3,
                  rule: "frontmatter.description-budget",
                  message: `description visible width ${descWidth} exceeds budget ${spec.maxDescChars}`,
                });
              }
            }
          }
          break;
        }
        default:
          assertNever(fmRes);
      }
    }

    const h2 = definedH2ByPath.get(spec.path) ?? new Set<string>();
    for (const req of spec.requiredSections) {
      checksRun++;
      if (!h2.has(req)) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "ata.required-section",
          message: `missing required heading "## ${req}"`,
        });
      }
    }

    const topWarningLines = spec.requireTopWarningLines;
    if (topWarningLines !== undefined) {
      checksRun++;
      const topLines = lines.slice(0, topWarningLines);
      const alertRe = spec.kind === "core" ? /^>\s*\[!WARNING\]/ : /^>\s*\[!(?:WARNING|CAUTION)\]/;
      const hasAlert = topLines.some((l) => !l.inCodeBlock && !l.inFrontmatter && alertRe.test(l.raw.trim()));
      if (!hasAlert) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "ergo.top-warning",
          message:
            spec.kind === "core"
              ? `missing "> [!WARNING]" within first ${topWarningLines} lines`
              : `missing "> [!WARNING]" or "> [!CAUTION]" within first ${topWarningLines} lines`,
        });
      }
    }

    const isGlossary = spec.relPath === "ssot/references/glossary.md";
    const isHumanJargonDoc = HUMAN_JARGON_EXEMPT_RELS.has(spec.relPath);
    const allowUiQuoted = UI_QUOTE_ALLOWED_RELS.has(spec.relPath);
    const maxCell = spec.maxCellChars ?? 220;
    const maxPara = spec.maxParaChars ?? 280;
    const foundInterfaceRows = new Set<string>();
    const interfaceRowValues = new Map<string, string>();
    let hasChecklistTable = false;
    const foundSeverities = new Set<string>(SEVERITY_TAGS.filter((tag) => new RegExp(`\\b${tag}\\b`).test(content)));
    let currentH2Id: string | null = null;
    let seenActionInSection = false;
    let inJargonH2 = false;
    let inJargonH3 = false;
    let inJargonBlock = false;
    const h2FormatRe = new RegExp(`^(${spec.prefix}-\\d+)\\s+\\S`);
    const h3FormatRe = new RegExp(`^(${spec.prefix}-\\d+)\\.(\\d+)\\s+\\S`);

    for (const line of lines) {
      if (line.inCodeBlock || line.inFrontmatter) {
        continue;
      }

      const raw = line.raw;
      const trimmed = raw.trim();
      const isTableRow = trimmed.startsWith("|");
      const inGlossarySynonymTable = isGlossary && line.sectionId === "GLOS-1" && isTableRow;

      if (/^#\s+/.test(raw)) {
        seenActionInSection = false;
        inJargonH2 = false;
        inJargonH3 = false;
        inJargonBlock = false;
      } else {
        const headingAny = raw.match(/^(#{2,6})\s+(.*)$/);
        if (headingAny) {
          seenActionInSection = false;
          inJargonBlock = false;
          const hashes = headingAny[1] ?? "";
          const titleBody = headingAny[2] ?? "";
          if (isHumanJargonDoc) {
            if (hashes === "##") {
              inJargonH2 = HUMAN_JARGON_CONTEXT_RE.test(titleBody);
              inJargonH3 = false;
            } else if (hashes === "###") {
              inJargonH3 = HUMAN_JARGON_CONTEXT_RE.test(titleBody);
            }
          }
          if (spec.prefix !== "AGENT") {
            checksRun++;
            if (hashes === "##") {
              const m2 = titleBody.match(h2FormatRe);
              if (!m2 || !m2[1]) {
                issues.push({
                  file: spec.path,
                  line: line.lineNo,
                  rule: "ata.heading-format",
                  message: `## heading must start with "${spec.prefix}-<N> ": ${trimmed.slice(0, 80)}`,
                });
              } else {
                currentH2Id = m2[1];
              }
            } else if (hashes === "###") {
              const m3 = titleBody.match(h3FormatRe);
              if (!m3 || !m3[1] || m3[1] !== currentH2Id) {
                issues.push({
                  file: spec.path,
                  line: line.lineNo,
                  rule: "ata.heading-format",
                  message: `### heading must start with "${currentH2Id ?? `${spec.prefix}-<N>`}.<M> ": ${trimmed.slice(0, 80)}`,
                });
              }
            } else {
              issues.push({
                file: spec.path,
                line: line.lineNo,
                rule: "ata.heading-format",
                message: `heading level ${hashes.length} is not allowed; use ## ${spec.prefix}-<N> or ### ${spec.prefix}-<N>.<M>`,
              });
            }
          }
        } else if (isHumanJargonDoc) {
          if (HUMAN_JARGON_CONTEXT_RE.test(raw)) {
            inJargonBlock = true;
          } else if (trimmed.length === 0) {
            inJargonBlock = false;
          } else if (!/^\s{2,}/.test(raw) && !isTableRow && /^\d+\.\s+/.test(trimmed)) {
            inJargonBlock = false;
          }
        }
      }

      const inHumanJargonContext = isHumanJargonDoc && (inJargonH2 || inJargonH3 || inJargonBlock);

      const alertMatch = trimmed.match(/^>\s*\[!([A-Z]+)\]/);
      if (alertMatch) {
        checksRun++;
        const alertKind = alertMatch[1] ?? "";
        if (alertKind !== "WARNING" && alertKind !== "CAUTION" && alertKind !== "NOTE") {
          issues.push({
            file: spec.path,
            line: line.lineNo,
            rule: "ergo.alert-kind",
            message: `unsupported alert kind "[!${alertKind}]" (only WARNING, CAUTION, NOTE are allowed)`,
          });
        } else if ((alertKind === "WARNING" || alertKind === "CAUTION") && seenActionInSection) {
          issues.push({
            file: spec.path,
            line: line.lineNo,
            rule: "ergo.alert-placement",
            message: `[!${alertKind}] must be placed before action list items in its section`,
          });
        }
      } else if (/^(?:[-*]\s+|\d+\.\s+)/.test(trimmed)) {
        seenActionInSection = true;
      }

      if (spec.relPath === SERVE_EXPLAIN_REL && /\b(?:SIGINT|SIGTERM)\b/.test(raw)) {
        issues.push({
          file: spec.path,
          line: line.lineNo,
          rule: "help.duplicate-signals",
          message: "do not duplicate ssot serve --help signal/exit-code details in serve-and-explain.md",
        });
      }

      if (spec.root === "skills" && !ENGLISH_CJK_EXEMPT_RELS.has(spec.relPath) && /\p{Script=Han}/u.test(raw)) {
        issues.push({
          file: spec.path,
          line: line.lineNo,
          rule: "lang.cjk-leak",
          message: `unexpected CJK text in English skill manual: ${trimmed.slice(0, 80)}`,
        });
      }

      for (const leg of LEGACY_REFS) {
        if (leg.re.test(raw)) {
          issues.push({
            file: spec.path,
            line: line.lineNo,
            rule: "xref.legacy",
            message: `${leg.label}: ${trimmed.slice(0, 80)}`,
          });
        }
      }

      for (const ban of ALWAYS_BANNED) {
        if (ban.re.test(raw)) {
          issues.push({
            file: spec.path,
            line: line.lineNo,
            rule: "term.banned",
            message: `${ban.label}`,
          });
        }
      }

      const lineWithoutCode = stripInlineCode(raw);

      if (!inGlossarySynonymTable && !inHumanJargonContext) {
        for (const syn of SYNONYM_BANNED) {
          if (syn.re.test(raw)) {
            issues.push({
              file: spec.path,
              line: line.lineNo,
              rule: "term.synonym",
              message: `${syn.label}`,
            });
          }
        }
        for (const pseudo of PSEUDO_TRANSLATION_BANNED) {
          if (pseudo.re.test(lineWithoutCode)) {
            issues.push({
              file: spec.path,
              line: line.lineNo,
              rule: "term.pseudo-translation",
              message: `${pseudo.label}`,
            });
          }
        }
      }

      if (!inGlossarySynonymTable && !inHumanJargonContext) {
        const lineForStoryboard = allowUiQuoted ? raw.replace(/「[^」]*」/g, "") : raw;
        if (STORYBOARD_RE.test(lineForStoryboard)) {
          issues.push({
            file: spec.path,
            line: line.lineNo,
            rule: "term.storyboard",
            message: `banned term: 去噪泳道故事板/去噪故事板 (use trace:<M>:* / 流程回放)`,
          });
        }
      }

      if (!isGlossary && !inHumanJargonContext && PURE_THEORY_RE.test(raw)) {
        issues.push({
          file: spec.path,
          line: line.lineNo,
          rule: "term.pure-theory",
          message: `banned term: 纯理论 not followed by 模块 (use theory module)`,
        });
      }

      if (!spec.allowCategoryTheoryTerms && !inHumanJargonContext && CATEGORY_THEORY_ONLY_IN_RATIONALE_RE.test(raw)) {
        const match = raw.match(CATEGORY_THEORY_ONLY_IN_RATIONALE_RE);
        issues.push({
          file: spec.path,
          line: line.lineNo,
          rule: "term.category-theory",
          message: `category-theory symbol "${match?.[0] ?? ""}" allowed only in theory-rationale.md, glossary.md, sources.md, and human jargon-firewall rules`,
        });
      }

      ATA_TOKEN_RE.lastIndex = 0;
      let ataMatch: RegExpExecArray | null;
      while ((ataMatch = ATA_TOKEN_RE.exec(raw)) !== null) {
        const fullToken = ataMatch[0];
        const prefix = ataMatch[1] ?? "";
        const targetSpec = REGISTRY_BY_ROOT_PREFIX.get(`${spec.root}:${prefix}`);
        if (!targetSpec) {
          issues.push({
            file: spec.path,
            line: line.lineNo,
            rule: "xref.unknown-prefix",
            message: `unknown ATA prefix in "${fullToken}"`,
          });
          continue;
        }
        if (targetSpec.wave > maxWave && !scopePaths.has(targetSpec.path)) {
          continue;
        }
        const targetHeadings = definedHeadingsByRootPrefix.get(`${spec.root}:${prefix}`);
        if (targetHeadings && !targetHeadings.has(fullToken)) {
          issues.push({
            file: spec.path,
            line: line.lineNo,
            rule: "xref.unresolved",
            message: `ATA reference "${fullToken}" does not match any ## or ### heading in ${targetSpec.path}`,
          });
        }
      }

      const linkRe = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
      let linkMatch: RegExpExecArray | null;
      while ((linkMatch = linkRe.exec(lineWithoutCode)) !== null) {
        const target = linkMatch[1] ?? "";
        if (
          target.startsWith("http://") ||
          target.startsWith("https://") ||
          target.startsWith("mailto:") ||
          target.startsWith("#") ||
          target.includes("<") ||
          target.includes(">")
        ) {
          continue;
        }
        const filePart = target.split("#")[0]?.split("?")[0] ?? "";
        if (filePart.length === 0) {
          continue;
        }
        const resolved = resolve(dirname(join(repoRoot, spec.path)), filePart);
        checksRun++;
        if (!existsSync(resolved)) {
          issues.push({
            file: spec.path,
            line: line.lineNo,
            rule: "link.broken",
            message: `broken relative link "${target}"`,
          });
        }
      }

      if (isTableRow) {
        if (!isTableSeparator(trimmed)) {
          const cells = splitTableCells(trimmed);
          for (let c = 0; c < cells.length; c++) {
            const cell = (cells[c] ?? "").trim();
            const vlen = visibleLength(cell);
            if (vlen > maxCell) {
              issues.push({
                file: spec.path,
                line: line.lineNo,
                rule: "ergo.cell-length",
                message: `table cell ${c + 1} visible length ${vlen} exceeds ${maxCell}`,
              });
            }
          }
          const firstCellClean = (cells[0] ?? "").replace(/\*\*/g, "").replace(/`/g, "").trim();
          for (const label of INTERFACE_ROWS) {
            if (
              firstCellClean === label ||
              firstCellClean.startsWith(`${label}（`) ||
              firstCellClean.startsWith(`${label}(`) ||
              firstCellClean.startsWith(`${label} `)
            ) {
              foundInterfaceRows.add(label);
              interfaceRowValues.set(label, (cells[1] ?? "").trim());
            }
          }
          if (
            cells.some((c) => {
              const clean = c.replace(/\*\*/g, "").trim();
              return (
                clean === "清单项" ||
                clean === "检查项" ||
                clean.startsWith("清单项") ||
                clean.startsWith("检查项") ||
                /^check\s*item$/i.test(clean)
              );
            })
          ) {
            hasChecklistTable = true;
          }
        }
      } else if (!/^#+\s/.test(trimmed) && !/^---+$/.test(trimmed) && trimmed.length > 0) {
        const vlen = visibleLength(raw);
        if (vlen > maxPara) {
          issues.push({
            file: spec.path,
            line: line.lineNo,
            rule: "ergo.line-length",
            message: `line visible length ${vlen} exceeds ${maxPara}`,
          });
        }
      }

    }

    if (spec.kind === "task-card" || spec.kind === "verify-card") {
      checksRun++;
      for (const label of INTERFACE_ROWS) {
        if (!foundInterfaceRows.has(label)) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "card.interface-row",
            message: `missing interface table row "${label}"`,
          });
        }
      }
      if (spec.relPath === PRESENT_CARD_REL) {
        checksRun++;
        const writeVal = interfaceRowValues.get("Write") ?? "";
        const writeMatch = writeVal.match(FORMAL_CARRIER_WRITE_RE);
        if (writeMatch) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "explain.outbound-isolation",
            message: `ssot-present interface row "Write" must not reference formal carrier "${writeMatch[0]}"`,
          });
        }
        checksRun++;
        const runVal = interfaceRowValues.get("Run") ?? "";
        const runMatch = runVal.match(FORMAL_CLI_RUN_RE);
        if (runMatch) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "explain.outbound-isolation",
            message: `ssot-present interface row "Run" must not reference formal CLI command "${runMatch[0]}"`,
          });
        }
        checksRun++;
        if (!lines.some((l) => l.sectionId === "PRES-5" && l.inCodeBlock)) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "card.delivery-template",
            message: `ssot-present section "## PRES-5" must include a fenced Markdown delivery template`,
          });
        }
      } else {
        for (const row of ["Write", "Run"] as const) {
          checksRun++;
          const cellVal = interfaceRowValues.get(row) ?? "";
          const match = cellVal.match(OUTBOUND_EXPLAIN_WRITE_RE);
          if (match) {
            issues.push({
              file: spec.path,
              line: 1,
              rule: "explain.outbound-isolation",
              message: `formal card interface row "${row}" must not reference "${match[0]}" (outbound presentation belongs exclusively to ssot-present)`,
            });
          }
        }
      }
    }

    if (spec.kind === "verify-card") {
      checksRun++;
      if (!hasChecklistTable) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "verify.checklist",
          message: `missing inline checklist table (| 清单项 or | 检查项)`,
        });
      }
    }

    if (spec.relPath === REVIEWER_AGENT_REL) {
      checksRun++;
      for (const tag of SEVERITY_TAGS) {
        if (!foundSeverities.has(tag)) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "verify.severity-tag",
            message: `missing severity tag "${tag}"`,
          });
        }
      }
    }

    if (spec.relPath === "ssot/references/cli-reference.md") {
      for (const ruleId of Object.keys(RULES)) {
        checksRun++;
        if (!content.includes(ruleId)) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "ffi.diag-rule",
            message: `diagnostic rule "${ruleId}" from diag.ts missing in cli-reference.md`,
          });
        }
      }
    }

    if (spec.relPath === ORCHESTRATION_REL) {
      for (const cmd of CLI_COMMANDS) {
        checksRun++;
        const re = new RegExp(`\\bssot\\s+${cmd}\\b`);
        if (!re.test(content)) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "ffi.cli-command-core",
            message: `CLI command "ssot ${cmd}" missing in ${spec.path}`,
          });
        }
      }
      const rootDiskDirs = diskSkillDirsByRoot.get(spec.root) ?? [];
      for (const dirName of rootDiskDirs) {
        checksRun++;
        if (!content.includes(dirName)) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "ffi.skill-indexed",
            message: `skill directory "${dirName}" not mentioned in ${spec.path}`,
          });
        }
      }
    }

    if (LOWER_CARD_RELS.has(spec.relPath)) {
      for (const row of ["Input", "Read", "Run", "Output"] as const) {
        checksRun++;
        const cellVal = interfaceRowValues.get(row) ?? "";
        if (/\brender\b/.test(cellVal)) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "render.c4-only-boundary",
            message: `lower-layer card interface row "${row}" must not reference render: ${cellVal}`,
          });
        }
      }
    }

    if (spec.relPath === "ssot-write-level/SKILL.md" || spec.relPath === "ssot-write-deploy/SKILL.md") {
      checksRun++;
      if (!(interfaceRowValues.get("Run") ?? "").includes("ssot render")) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "render.c4-only-boundary",
          message: `C4 structure/deploy write card must keep "ssot render" in "Run"`,
        });
      }
    }

    if (spec.relPath === "ssot-verify-structure/SKILL.md") {
      checksRun++;
      const runVal = (interfaceRowValues.get("Run") ?? "").trim();
      const isNoRun = runVal === "无" || /^(?:none|无)(?:[（(].*[)）])?$/i.test(runVal);
      if (!(interfaceRowValues.get("Input") ?? "").includes("ssot render") || !isNoRun) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "render.c4-only-boundary",
          message: `C4 structure verify card must receive "ssot render" images in "Input" and have "Run" === "无" or "none"`,
        });
      }
    }
  }

  return { issues, checkedFiles: specs.length, checksRun };
}

function formatIssues(issues: readonly Issue[]): string {
  const byFile = new Map<string, Issue[]>();
  for (const issue of issues) {
    const list = byFile.get(issue.file) ?? [];
    list.push(issue);
    byFile.set(issue.file, list);
  }
  const out: string[] = [];
  for (const [file, list] of byFile) {
    out.push(`${file} (${list.length})`);
    for (const item of list) {
      out.push(`  ${item.file}:${item.line} [${item.rule}] ${item.message}`);
    }
  }
  out.push(`FAIL: ${issues.length} issue(s) across ${byFile.size} file(s)`);
  return out.join("\n");
}

function parseCliArgs(argv: readonly string[]): CliOptions {
  let run: RunOptions = { mode: "all" };
  let repoRoot = REPO_ROOT;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--root") {
      const next = argv[i + 1];
      if (!next) {
        throw new Error("missing value for --root");
      }
      repoRoot = resolve(next);
      i++;
      continue;
    }
    if (arg === "--wave") {
      const next = argv[i + 1];
      if (next === "1" || next === "2" || next === "3") {
        run = { mode: "wave", wave: Number(next) as 1 | 2 | 3 };
        i++;
        continue;
      }
      throw new Error(`invalid --wave value "${next ?? ""}" (expected 1, 2, or 3)`);
    }
    if (arg === "--files") {
      const next = argv[i + 1];
      if (!next) {
        throw new Error("missing value for --files");
      }
      const files = next
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      run = { mode: "files", files };
      i++;
      continue;
    }
  }
  return { run, repoRoot };
}

type CliSelfTestExpect =
  | { readonly kind: "fail"; readonly rule: string; readonly includes?: readonly string[] }
  | { readonly kind: "pass" };

interface CliSelfTestCase {
  readonly label: string;
  readonly args: readonly string[];
  readonly expect: CliSelfTestExpect;
  readonly mutate: (tmpRoot: string) => void;
  readonly restore: (tmpRoot: string) => void;
}

async function runCliCheck(repoRoot: string, extraArgs: readonly string[]): Promise<{ readonly code: number; readonly out: string }> {
  const { code, stdout, stderr } = await run([process.execPath, import.meta.filename, "--root", repoRoot, ...extraArgs]);
  return { code, out: `${stdout}${stderr}` };
}

async function verifyNegativeCliCases(): Promise<number> {
  const tmpRoot = mkdtempSync("/tmp/ssot-manuals-neg-");
  try {
    cpSync(join(REPO_ROOT, AGENTS_MD_PATH), join(tmpRoot, AGENTS_MD_PATH));
    for (const facadePath of FACADE_DOC_PATHS) {
      if (existsSync(join(REPO_ROOT, facadePath))) {
        cpSync(join(REPO_ROOT, facadePath), join(tmpRoot, facadePath));
      }
    }
    for (const root of SKILL_ROOTS) {
      cpSync(join(REPO_ROOT, root), join(tmpRoot, root), { recursive: true });
    }

    const restoreFromRepo = (relPath: string) => {
      cpSync(join(REPO_ROOT, relPath), join(tmpRoot, relPath));
    };

    const cases: readonly CliSelfTestCase[] = [
      {
        label: "missing AGENTS.md",
        args: ["--files", AGENTS_MD_PATH],
        expect: { kind: "fail", rule: "agents.exists" },
        mutate: (root) => unlinkSync(join(root, AGENTS_MD_PATH)),
        restore: () => restoreFromRepo(AGENTS_MD_PATH),
      },
      {
        label: "unquoted YAML #contract comment truncation",
        args: ["--files", "skills/ssot-write-contract/SKILL.md"],
        expect: { kind: "fail", rule: "frontmatter.yaml-comment-truncation" },
        mutate: (root) => {
          const p = join(root, "skills/ssot-write-contract/SKILL.md");
          const raw = readFileSync(p, "utf8").replace(
            /^description:\s*"?([^"\n]+)"?/m,
            (_m, d: string) => `description: ${d.includes("#") ? d : `${d} #contract`}`,
          );
          writeFileSync(p, raw);
        },
        restore: () => restoreFromRepo("skills/ssot-write-contract/SKILL.md"),
      },
      {
        label: "model pinned in a role template",
        args: ["--files", "skills/ssot/agents/ssot-reviewer.md"],
        expect: { kind: "fail", rule: "frontmatter.agent-fields" },
        mutate: (root) => {
          const p = join(root, "skills/ssot/agents/ssot-reviewer.md");
          writeFileSync(p, readFileSync(p, "utf8").replace("capabilities:", "model: opus\ncapabilities:"));
        },
        restore: () => restoreFromRepo("skills/ssot/agents/ssot-reviewer.md"),
      },
      {
        label: "unnumbered ### subsection in ATA manual",
        args: ["--files", "skills/ssot-vdm/SKILL.md"],
        expect: { kind: "fail", rule: "ata.heading-format" },
        mutate: (root) => {
          const p = join(root, "skills/ssot-vdm/SKILL.md");
          const raw = readFileSync(p, "utf8");
          const mutated = /^### VDM-\d+\.\d+\s+/m.test(raw)
            ? raw.replace(/^### VDM-\d+\.\d+\s+/m, "### ")
            : `${raw}\n### Unnumbered subsection\n`;
          writeFileSync(p, mutated);
        },
        restore: () => restoreFromRepo("skills/ssot-vdm/SKILL.md"),
      },
      {
        label: "Arabic numeral legacy section ref (skills-zh)",
        args: ["--files", "skills-zh/ssot-align/SKILL.md"],
        expect: { kind: "fail", rule: "xref.legacy" },
        mutate: (root) => {
          const p = join(root, "skills-zh/ssot-align/SKILL.md");
          writeFileSync(p, `${readFileSync(p, "utf8")}\n补充见第 3 节与「评审」列。\n`);
        },
        restore: () => restoreFromRepo("skills-zh/ssot-align/SKILL.md"),
      },
      {
        label: "unexpected CJK leak in English skill manual",
        args: ["--files", "skills/ssot-align/SKILL.md"],
        expect: { kind: "fail", rule: "lang.cjk-leak" },
        mutate: (root) => {
          const p = join(root, "skills/ssot-align/SKILL.md");
          writeFileSync(p, `${readFileSync(p, "utf8")}\n意外残留中文。\n`);
        },
        restore: () => restoreFromRepo("skills/ssot-align/SKILL.md"),
      },
      {
        label: "alert placed after action list items",
        args: ["--files", "skills/ssot-c4/SKILL.md"],
        expect: { kind: "fail", rule: "ergo.alert-placement" },
        mutate: (root) => {
          const p = join(root, "skills/ssot-c4/SKILL.md");
          writeFileSync(p, `${readFileSync(p, "utf8")}\n- Perform an extra action.\n\n> [!CAUTION]\n> Trailing alert test.\n`);
        },
        restore: () => restoreFromRepo("skills/ssot-c4/SKILL.md"),
      },
      {
        label: "reading path grows past its budget",
        args: ["--files", `${agentPath("hotspot")},${skillPath("ssot")}`],
        expect: { kind: "fail", rule: "ergo.path-budget" },
        mutate: (root) => {
          const p = join(root, skillPath("ssot"));
          writeFileSync(p, `${readFileSync(p, "utf8")}${"\n- Repeat a rule already stated earlier in the reading path.".repeat(220)}\n`);
        },
        restore: () => restoreFromRepo(skillPath("ssot")),
      },
      {
        label: "leaked ssot-site-* prefix and SIGTERM duplication",
        args: ["--files", SERVE_EXPLAIN_PATH],
        expect: { kind: "fail", rule: "term.banned" },
        mutate: (root) => {
          const p = join(root, SERVE_EXPLAIN_PATH);
          writeFileSync(p, `${readFileSync(p, "utf8")}\nOn SIGTERM delete ssot-site-* directories.\n`);
        },
        restore: () => restoreFromRepo(SERVE_EXPLAIN_PATH),
      },
      {
        label: "bare 盒子 in skills-zh example/README.md",
        args: ["--files", `skills-zh/${EXAMPLE_README_REL}`],
        expect: { kind: "fail", rule: "term.banned" },
        mutate: (root) => {
          const p = join(root, `skills-zh/${EXAMPLE_README_REL}`);
          writeFileSync(p, `${readFileSync(p, "utf8")}\n两个盒子各自独立。\n`);
        },
        restore: () => restoreFromRepo(`skills-zh/${EXAMPLE_README_REL}`),
      },
      {
        label: "pseudo-translation banned (口吃不变 / 反馈线) in skills-zh",
        args: ["--files", "skills-zh/ssot-vdm/SKILL.md"],
        expect: { kind: "fail", rule: "term.pseudo-translation" },
        mutate: (root) => {
          const p = join(root, "skills-zh/ssot-vdm/SKILL.md");
          writeFileSync(p, `${readFileSync(p, "utf8")}\n保持口吃不变并更新反馈线。\n`);
        },
        restore: () => restoreFromRepo("skills-zh/ssot-vdm/SKILL.md"),
      },
      {
        label: "category-theory symbol outside rationale",
        args: ["--files", "skills/ssot-vdm/SKILL.md"],
        expect: { kind: "fail", rule: "term.category-theory" },
        mutate: (root) => {
          const p = join(root, "skills/ssot-vdm/SKILL.md");
          writeFileSync(p, `${readFileSync(p, "utf8")}\nOrganize modules via Span(Graph).\n`);
        },
        restore: () => restoreFromRepo("skills/ssot-vdm/SKILL.md"),
      },
      {
        label: "outbound isolation violation on formal write card",
        args: ["--files", "skills/ssot-write-contract/SKILL.md"],
        expect: { kind: "fail", rule: "explain.outbound-isolation" },
        mutate: (root) => {
          const p = join(root, "skills/ssot-write-contract/SKILL.md");
          const raw = readFileSync(p, "utf8").replace(
            /^(\|\s*\*{0,2}`?Run`?(?:[（(][^|]*[)）])?\*{0,2}\s*\|)(.+)\|\s*$/m,
            "$1$2; ssot diff <design> --base HEAD |",
          );
          writeFileSync(p, raw);
        },
        restore: () => restoreFromRepo("skills/ssot-write-contract/SKILL.md"),
      },
      {
        label: "outbound isolation violation on ssot-present Write",
        args: ["--files", PRESENT_CARD_PATH],
        expect: { kind: "fail", rule: "explain.outbound-isolation" },
        mutate: (root) => {
          const p = join(root, PRESENT_CARD_PATH);
          const raw = readFileSync(p, "utf8").replace(
            /^(\|\s*\*{0,2}`?Write`?(?:[（(][^|]*[)）])?\*{0,2}\s*\|)(.+)\|\s*$/m,
            "$1$2, contract/foo.vdmsl |",
          );
          writeFileSync(p, raw);
        },
        restore: () => restoreFromRepo(PRESENT_CARD_PATH),
      },
      {
        label: "outbound isolation violation on ssot-present Run",
        args: ["--files", PRESENT_CARD_PATH],
        expect: { kind: "fail", rule: "explain.outbound-isolation" },
        mutate: (root) => {
          const p = join(root, PRESENT_CARD_PATH);
          const raw = readFileSync(p, "utf8").replace(
            /^(\|\s*\*{0,2}`?Run`?(?:[（(][^|]*[)）])?\*{0,2}\s*\|)(.+)\|\s*$/m,
            "$1$2; ssot serve <design> |",
          );
          writeFileSync(p, raw);
        },
        restore: () => restoreFromRepo(PRESENT_CARD_PATH),
      },
      {
        label: "deprecated facade term in README.md",
        args: ["--files", "README.md"],
        expect: { kind: "fail", rule: "facade.banned-term" },
        mutate: (root) => {
          const p = join(root, "README.md");
          writeFileSync(p, `${readFileSync(p, "utf8")}\nThe Box Layer connects Contract Box storyboards.\n`);
        },
        restore: () => restoreFromRepo("README.md"),
      },
      {
        label: "exact English formal terms pass without false positive (skills)",
        args: ["--files", "skills/ssot-vdm/SKILL.md"],
        expect: { kind: "pass" },
        mutate: (root) => {
          const p = join(root, "skills/ssot-vdm/SKILL.md");
          writeFileSync(
            p,
            `${readFileSync(p, "utf8")}\nCheck Fudge Factor, precisification, stuttering invariance, on-demand lowering, Call variant, and vacuous pass.\n`,
          );
        },
        restore: () => restoreFromRepo("skills/ssot-vdm/SKILL.md"),
      },
      {
        label: "exact English formal terms pass without false positive (skills-zh)",
        args: ["--files", "skills-zh/ssot-vdm/SKILL.md"],
        expect: { kind: "pass" },
        mutate: (root) => {
          const p = join(root, "skills-zh/ssot-vdm/SKILL.md");
          writeFileSync(
            p,
            `${readFileSync(p, "utf8")}\n按 Fudge Factor、precisification、stuttering invariance、on-demand lowering、Call variant 与 vacuous pass 核对。\n`,
          );
        },
        restore: () => restoreFromRepo("skills-zh/ssot-vdm/SKILL.md"),
      },
      {
        label: "clean full check passes without arguments",
        args: [],
        expect: { kind: "pass" },
        mutate: () => {},
        restore: () => {},
      },
      {
        label: "forbidden scripts directory and ts file under skills/ssot",
        args: [],
        expect: { kind: "fail", rule: "skill.pure-markdown", includes: ["skills/ssot/scripts/leak.ts"] },
        mutate: (root) => {
          const dir = join(root, "skills/ssot/scripts");
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, "leak.ts"), "export const leaked = true;\n");
        },
        restore: (root) => rmSync(join(root, "skills/ssot/scripts"), { recursive: true, force: true }),
      },
      {
        label: "non-Markdown shell script under skills/ssot-c4",
        args: [],
        expect: { kind: "fail", rule: "skill.pure-markdown", includes: ["skills/ssot-c4/leak.sh"] },
        mutate: (root) => {
          writeFileSync(join(root, "skills/ssot-c4/leak.sh"), "#!/bin/sh\necho leaked\n");
        },
        restore: (root) => rmSync(join(root, "skills/ssot-c4/leak.sh"), { force: true }),
      },
      {
        label: "non-Markdown file passed via --files triggers skill.pure-markdown",
        args: ["--files", "skills/ssot-c4/leak.sh"],
        expect: { kind: "fail", rule: "skill.pure-markdown", includes: ["skills/ssot-c4/leak.sh"] },
        mutate: (root) => {
          writeFileSync(join(root, "skills/ssot-c4/leak.sh"), "#!/bin/sh\necho leaked\n");
        },
        restore: (root) => rmSync(join(root, "skills/ssot-c4/leak.sh"), { force: true }),
      },
    ];

    let checks = 0;
    for (const tc of cases) {
      tc.mutate(tmpRoot);
      try {
        const res = await runCliCheck(tmpRoot, tc.args);
        checks++;
        switch (tc.expect.kind) {
          case "fail":
            if (
              res.code !== 1 ||
              !res.out.includes(`[${tc.expect.rule}]`) ||
              (tc.expect.includes ?? []).some((needle) => !res.out.includes(needle))
            ) {
              throw new Error(
                `negative case "${tc.label}" expected exit 1 with [${tc.expect.rule}]${tc.expect.includes ? ` and ${tc.expect.includes.join(", ")}` : ""}, got exit ${res.code}:\n${res.out}`,
              );
            }
            break;
          case "pass":
            if (res.code !== 0) {
              throw new Error(`positive case "${tc.label}" expected exit 0, got exit ${res.code}:\n${res.out}`);
            }
            break;
          default:
            assertNever(tc.expect);
        }
      } finally {
        tc.restore(tmpRoot);
      }
    }
    return checks;
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function verifyVisibleLengthUnits(): number {
  const cases: readonly { readonly input: string; readonly expected: number }[] = [
    { input: "契约模块", expected: 4 },
    { input: "VDM", expected: 1 },
    { input: "Quint", expected: 2 },
    { input: "precisification", expected: 4 },
    { input: "a/b_c-d.1", expected: 3 },
    { input: "[参考手册](references/cli-reference.md)", expected: 4 },
    { input: "采用 precisification 方案", expected: 10 },
  ];
  for (const tc of cases) {
    const actual = visibleLength(tc.input);
    if (actual !== tc.expected) {
      throw new Error(`visibleLength(${JSON.stringify(tc.input)}) expected ${tc.expected}, got ${actual}`);
    }
  }
  return cases.length;
}

export async function verifyManuals(): Promise<Verdict> {
  return counted(async () => {
    const unitChecks = verifyVisibleLengthUnits();
    const { issues, checkedFiles, checksRun } = checkManuals({ mode: "all" });
    if (checkedFiles !== REGISTRY.length) {
      throw new Error(`expected ${REGISTRY.length} manuals, checked ${checkedFiles}`);
    }
    if (checksRun <= 0) {
      throw new Error("expected at least one manual check");
    }
    if (issues.length > 0) {
      throw new Error(formatIssues(issues));
    }
    const negChecks = await verifyNegativeCliCases();
    return unitChecks + checksRun + negChecks;
  });
}

if (import.meta.main) {
  try {
    const { run, repoRoot } = parseCliArgs(process.argv.slice(2));
    const { issues, checkedFiles, checksRun } = checkManuals(run, repoRoot);
    if (issues.length === 0) {
      console.log(`PASS: ${checkedFiles} manual(s), ${checksRun} check(s)`);
      process.exit(0);
    }
    console.log(formatIssues(issues));
    process.exit(1);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }
}
