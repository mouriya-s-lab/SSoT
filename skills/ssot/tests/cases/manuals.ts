import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { RULES } from "../../scripts/src/diag";
import { HELP_TOPICS } from "../../scripts/src/help";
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

interface ManualSpec {
  readonly path: string;
  readonly wave: 1 | 2 | 3;
  readonly prefix: string;
  readonly kind: ManualKind;
  readonly requiredSections: readonly string[];
  readonly maxDescChars?: number;
  readonly maxTotalChars?: number;
  readonly maxCellChars?: number;
  readonly maxParaChars?: number;
  readonly maxXrefs?: number;
  readonly requireTopWarningLines?: number;
  readonly allowAcademicTerms?: boolean;
  readonly skillName?: string;
  readonly hide?: boolean;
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
  readonly hide?: string;
}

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

const REPO_ROOT = resolve(import.meta.dir, "..", "..", "..", "..");

const REGISTRY: readonly ManualSpec[] = [
  {
    path: "skills/ssot/SKILL.md",
    wave: 1,
    prefix: "SSOT",
    kind: "core",
    requiredSections: ["SSOT-0", "SSOT-1", "SSOT-2", "SSOT-3", "SSOT-4", "SSOT-5", "SSOT-6", "SSOT-7", "SSOT-8"],
    maxDescChars: 180,
    maxTotalChars: 9500,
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
    requiredSections: ["GLOS-1", "GLOS-2", "GLOS-3", "GLOS-4"],
    maxCellChars: 220,
    maxParaChars: 280,
    allowAcademicTerms: true,
  },
  {
    path: "skills/ssot/references/cli-reference.md",
    wave: 1,
    prefix: "CLI",
    kind: "reference",
    requiredSections: ["CLI-1", "CLI-2", "CLI-3", "CLI-4", "CLI-5"],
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
    requiredSections: ["SERVE-1", "SERVE-2", "SERVE-3", "SERVE-4", "SERVE-5"],
    maxCellChars: 220,
    maxParaChars: 280,
  },
  {
    path: "skills/ssot/references/harness-omp.md",
    wave: 1,
    prefix: "HARN",
    kind: "reference",
    requiredSections: ["HARN-1", "HARN-2", "HARN-3"],
    maxCellChars: 220,
    maxParaChars: 280,
  },
  {
    path: "skills/ssot/references/theory-rationale.md",
    wave: 1,
    prefix: "RAT",
    kind: "rationale",
    requiredSections: ["RAT-1", "RAT-2", "RAT-3", "RAT-4", "RAT-5"],
    maxCellChars: 240,
    maxParaChars: 300,
    allowAcademicTerms: true,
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
    requiredSections: ["VDM-0", "VDM-1", "VDM-2", "VDM-3", "VDM-4", "VDM-5", "VDM-6", "VDM-7", "VDM-8"],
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
    requiredSections: ["QNT-0", "QNT-1", "QNT-2", "QNT-3", "QNT-4", "QNT-5", "QNT-6", "QNT-7"],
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
    maxXrefs: 14,
    skillName: "ssot-judge",
    hide: true,
  },
  {
    path: "skills/ssot-requirement/SKILL.md",
    wave: 3,
    prefix: "REQM",
    kind: "task-card",
    requiredSections: ["REQM-1", "REQM-2", "REQM-3", "REQM-4", "REQM-5", "REQM-6"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    maxXrefs: 14,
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
    maxXrefs: 14,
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
    maxXrefs: 14,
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
    maxXrefs: 14,
    skillName: "ssot-align",
    hide: true,
  },
  {
    path: "skills/ssot-write-level/SKILL.md",
    wave: 3,
    prefix: "WLVL",
    kind: "task-card",
    requiredSections: ["WLVL-1", "WLVL-2", "WLVL-3", "WLVL-4", "WLVL-5"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    maxXrefs: 14,
    skillName: "ssot-write-level",
    hide: true,
  },
  {
    path: "skills/ssot-write-deploy/SKILL.md",
    wave: 3,
    prefix: "WDPL",
    kind: "task-card",
    requiredSections: ["WDPL-1", "WDPL-2", "WDPL-3", "WDPL-4"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    maxXrefs: 14,
    skillName: "ssot-write-deploy",
    hide: true,
  },
  {
    path: "skills/ssot-write-theory/SKILL.md",
    wave: 3,
    prefix: "WTHY",
    kind: "task-card",
    requiredSections: ["WTHY-1", "WTHY-2", "WTHY-3", "WTHY-4", "WTHY-5"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    maxXrefs: 14,
    skillName: "ssot-write-theory",
    hide: true,
  },
  {
    path: "skills/ssot-write-contract/SKILL.md",
    wave: 3,
    prefix: "WCTR",
    kind: "task-card",
    requiredSections: ["WCTR-1", "WCTR-2", "WCTR-3", "WCTR-4", "WCTR-5"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    maxXrefs: 14,
    skillName: "ssot-write-contract",
    hide: true,
  },
  {
    path: "skills/ssot-write-behavior/SKILL.md",
    wave: 3,
    prefix: "WBEH",
    kind: "task-card",
    requiredSections: ["WBEH-1", "WBEH-2", "WBEH-3", "WBEH-4", "WBEH-5"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    maxXrefs: 14,
    skillName: "ssot-write-behavior",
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
    maxXrefs: 14,
    skillName: "ssot-verify-structure",
    hide: true,
  },
  {
    path: "skills/ssot-verify-theory/SKILL.md",
    wave: 3,
    prefix: "VTHY",
    kind: "verify-card",
    requiredSections: ["VTHY-1", "VTHY-2", "VTHY-3", "VTHY-4"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    maxXrefs: 14,
    skillName: "ssot-verify-theory",
    hide: true,
  },
  {
    path: "skills/ssot-verify-contract/SKILL.md",
    wave: 3,
    prefix: "VCTR",
    kind: "verify-card",
    requiredSections: ["VCTR-1", "VCTR-2", "VCTR-3", "VCTR-4"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    maxXrefs: 14,
    skillName: "ssot-verify-contract",
    hide: true,
  },
  {
    path: "skills/ssot-verify-behavior/SKILL.md",
    wave: 3,
    prefix: "VBEH",
    kind: "verify-card",
    requiredSections: ["VBEH-1", "VBEH-2", "VBEH-3", "VBEH-4"],
    maxDescChars: 160,
    maxCellChars: 220,
    maxParaChars: 280,
    maxXrefs: 14,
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
];

const REGISTRY_BY_PATH = new Map<string, ManualSpec>(REGISTRY.map((s) => [s.path, s]));
const REGISTRY_BY_PREFIX = new Map<string, ManualSpec>(
  REGISTRY.filter((s) => s.prefix !== "AGENT").map((s) => [s.prefix, s]),
);

const ATA_TOKEN_RE =
  /\b(SSOT|GLOS|CLI|READ|SERVE|HARN|RAT|SETUP|C4|VDM|QNT|JUDGE|REQM|ITER|MIG|ALN|WLVL|WDPL|WTHY|WCTR|WBEH|VSTR|VTHY|VCTR|VBEH)-(\d+(?:\.\d+)?)\b/g;

const HEADING_ATA_RE =
  /^(#{2,3})\s+((?:SSOT|GLOS|CLI|READ|SERVE|HARN|RAT|SETUP|C4|VDM|QNT|JUDGE|REQM|ITER|MIG|ALN|WLVL|WDPL|WTHY|WCTR|WBEH|VSTR|VTHY|VCTR|VBEH)-\d+(?:\.\d+)?)\b/;

const LEGACY_REFS: readonly { readonly re: RegExp; readonly label: string }[] = [
  { re: /第[一二三四五六七八九十]+节/, label: "legacy Chinese section ref (第X节)" },
  { re: /「[^」]+」一列/, label: "legacy fragile column ref (「...」一列)" },
];

const ALWAYS_BANNED: readonly { readonly re: RegExp; readonly label: string }[] = [
  { re: /权威入口/, label: "banned phrase: 权威入口" },
  {
    re: /\b(?:opaqueEncoding|structReads|projectAccess|separateConnectedComponents)\b/,
    label: "internal implementation symbol leaked",
  },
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
  { re: /读图的人|读图人|普通读者/, label: "banned term: 读图的人/读图人/普通读者 (use 读者/用户)" },
  { re: /主代理/, label: "banned term: 主代理 (use 主会话)" },
  { re: /例子板|例子图/, label: "banned term: 例子板/例子图 (use 示例图)" },
  { re: /契约盒子/, label: "banned term: 契约盒子 (use 契约模块)" },
  { re: /行为一侧的盒子/, label: "banned term: 行为一侧的盒子 (use 行为节点)" },
  { re: /纯 VDM 理论/, label: "banned term: 纯 VDM 理论 (use 理论模块)" },
  { re: /Call\s*变体|结局变体|构造变体/, label: "banned term: Call变体/结局变体/构造变体 (use Call 分支/结局分支/构造分支)" },
  { re: /diff\s*补丁/, label: "banned term: diff 补丁 (use 对照补丁)" },
];

const STORYBOARD_RE = /去噪泳道故事板|去噪故事板/;
const PURE_THEORY_RE = /纯理论(?!模块)/;
const ACADEMIC_JARGON_RE = /Span\(Set\)|Span\(Graph\)|String Diagram|Anti-Fudge-Factor|Fudge Factor/;

const INTERFACE_ROWS = ["输入", "可读", "可改", "可运行", "输出", "上抛"] as const;
const SEVERITY_TAGS = ["阻塞", "非阻塞", "工具缺陷", "需用户拍板"] as const;

const UI_QUOTE_ALLOWED_FILES = new Set([
  "skills/ssot/references/glossary.md",
  "skills/ssot/references/serve-and-explain.md",
]);

const LOWER_WRITE_CARDS = new Set([
  "skills/ssot-write-theory/SKILL.md",
  "skills/ssot-write-contract/SKILL.md",
  "skills/ssot-write-behavior/SKILL.md",
]);

const LOWER_VERIFY_CARDS = new Set([
  "skills/ssot-verify-theory/SKILL.md",
  "skills/ssot-verify-contract/SKILL.md",
  "skills/ssot-verify-behavior/SKILL.md",
]);

const REQUIRED_CLAUSES_BY_FILE: ReadonlyMap<string, readonly string[]> = new Map([
  [
    "skills/ssot/SKILL.md",
    [
      "减法优先",
      "严禁凭模块头自写承诺",
      "无关处留白",
      "禁判漏约束",
      "严禁主次倒置",
      "防黑盒坍缩",
      "严禁用 `ssot render` 盲审静态图或散文流水账页替代 `ssot serve`",
      "严禁绕过 `ssot explain`",
    ],
  ],
  ["skills/ssot/agents/ssot-reviewer.md", ["双向反过度建模", "减法准入审查", "严禁凭模块头自写承诺", "严禁逼迫加码"]],
  ["skills/ssot/agents/ssot-hotspot.md", ["核心内核子目录定向补跑", "ssot hotspots <子路径>"]],
  ["skills/ssot-migrate/SKILL.md", ["主从定界（防主次倒置）与单体主容器防坍缩", "严禁跳过主容器只给外挂 `store` 建契约"]],
  ["skills/ssot-iterate/SKILL.md", ["单体主容器粗粒度展开与主从分立（防黑盒坍缩）", "防单容器黑盒坍缩"]],
  ["skills/ssot-c4/SKILL.md", ["主从定界与默认深度", "防主容器坍缩为单框黑盒"]],
  [
    "skills/ssot-verify-structure/SKILL.md",
    ["不过度下钻与防膨胀", "判 `阻塞`", "严禁要求继续拆分", "严禁主次倒置", "单体主容器黑盒坍缩"],
  ],
  ["skills/ssot-verify-theory/SKILL.md", ["准入与不过度建模", "严禁凭模块头自写承诺", "判 `阻塞`", "严禁脱离"]],
  ["skills/ssot-verify-contract/SKILL.md", ["准入与不过度建模", "严禁凭模块头自写承诺", "判 `阻塞`", "严禁臆造边缘场景"]],
  ["skills/ssot-verify-behavior/SKILL.md", ["准入与不过度建模", "单契约", "判 `阻塞`", "严禁脱离需求"]],
  ["skills/ssot/references/glossary.md", ["11 类", "`ssot render` 仅导出前两类 C4 架构图"]],
  [
    "skills/ssot/references/serve-and-explain.md",
    [
      "仅在形式切片通过盲审后",
      "仅限 `ssot-verify-structure`",
      "严禁用 `ssot render` 盲审静态导出图或另建散文流水账页面顶替 `ssot serve`",
      "严禁绕过 `ssot explain`",
    ],
  ],
  ["skills/ssot/references/theory-rationale.md", ["主从定界与单体主容器防黑盒坍缩"]],
]);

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

function parseFrontmatter(lines: readonly ParsedLine[]): Frontmatter | null {
  const fmLines = lines.filter((l) => l.inFrontmatter);
  if (fmLines.length < 2) {
    return null;
  }
  const inner = fmLines.slice(1, -1).map((l) => l.raw);
  const fields: Record<string, string> = {};
  let currentKey: string | null = null;
  let blockLines: string[] = [];
  let blockMode: ">" | "|" | null = null;

  const flushBlock = () => {
    if (currentKey && blockMode) {
      const joined =
        blockMode === ">"
          ? blockLines.map((s) => s.trim()).filter((s) => s.length > 0).join(" ")
          : blockLines.join("\n").trim();
      fields[currentKey] = joined;
    }
    currentKey = null;
    blockLines = [];
    blockMode = null;
  };

  for (const raw of inner) {
    if (blockMode && (raw.startsWith(" ") || raw.startsWith("\t") || raw.trim() === "")) {
      blockLines.push(raw);
      continue;
    }
    flushBlock();
    const m = raw.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!m || !m[1]) {
      continue;
    }
    const key = m[1];
    const val = (m[2] ?? "").trim();
    if (val === ">" || val === ">-" || val === "|" || val === "|-") {
      currentKey = key;
      blockMode = val.startsWith(">") ? ">" : "|";
      blockLines = [];
    } else if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      fields[key] = val.slice(1, -1);
    } else {
      fields[key] = val;
    }
  }
  flushBlock();

  return {
    name: fields.name,
    description: fields.description,
    hide: fields.hide,
  };
}

function stripInlineCode(text: string): string {
  return text.replace(/`[^`]*`/g, "");
}

function visibleLength(text: string): number {
  return text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").length;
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

function normalizePath(input: string): string {
  const abs = resolve(REPO_ROOT, input);
  return relative(REPO_ROOT, abs).replace(/\\/g, "/");
}

function resolveScope(options: RunOptions): { specs: ManualSpec[]; maxWave: number; unknownFiles: string[] } {
  if (options.mode === "all") {
    return { specs: [...REGISTRY], maxWave: 3, unknownFiles: [] };
  }
  if (options.mode === "wave") {
    return {
      specs: REGISTRY.filter((s) => s.wave <= options.wave),
      maxWave: options.wave,
      unknownFiles: [],
    };
  }
  const specs: ManualSpec[] = [];
  const unknownFiles: string[] = [];
  let maxWave = 1;
  for (const raw of options.files) {
    const norm = normalizePath(raw);
    const spec = REGISTRY_BY_PATH.get(norm);
    if (!spec) {
      unknownFiles.push(norm);
    } else {
      specs.push(spec);
      if (spec.wave > maxWave) {
        maxWave = spec.wave;
      }
    }
  }
  return { specs, maxWave, unknownFiles };
}

function checkManuals(options: RunOptions): { issues: Issue[]; checkedFiles: number; checksRun: number } {
  const issues: Issue[] = [];
  let checksRun = 0;
  const { specs, maxWave, unknownFiles } = resolveScope(options);

  for (const u of unknownFiles) {
    issues.push({
      file: u,
      line: 1,
      rule: "registry.unknown",
      message: `file is not in the ${REGISTRY.length}-file manual registry`,
    });
  }

  const fileContents = new Map<string, string>();
  const fileLines = new Map<string, ParsedLine[]>();
  const definedHeadingsByPrefix = new Map<string, Set<string>>();
  const definedH2ByPath = new Map<string, Set<string>>();
  const scopePaths = new Set(specs.map((s) => s.path));

  for (const spec of specs) {
    checksRun++;
    const absPath = join(REPO_ROOT, spec.path);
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
      definedHeadingsByPrefix.set(spec.prefix, all);
    }
  }

  if (options.mode === "files") {
    for (const spec of REGISTRY) {
      if (spec.prefix === "AGENT" || definedHeadingsByPrefix.has(spec.prefix)) {
        continue;
      }
      if (spec.wave <= maxWave) {
        const absPath = join(REPO_ROOT, spec.path);
        if (existsSync(absPath)) {
          const content = readFileSync(absPath, "utf8");
          const lines = parseLines(content);
          const { all } = extractHeadings(lines);
          definedHeadingsByPrefix.set(spec.prefix, all);
        }
      }
    }
  }

  const skillsDir = join(REPO_ROOT, "skills");
  const diskSkillDirs = readdirSync(skillsDir)
    .filter((entry) => entry.startsWith("ssot") && statSync(join(skillsDir, entry)).isDirectory())
    .sort();

  for (const dirName of diskSkillDirs) {
    checksRun++;
    const expectedPath = `skills/${dirName}/SKILL.md`;
    if (!REGISTRY_BY_PATH.has(expectedPath)) {
      issues.push({
        file: expectedPath,
        line: 1,
        rule: "ffi.skill-registered",
        message: `skills/${dirName} exists on disk but is not registered in manuals.ts`,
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
      const fm = parseFrontmatter(lines);
      if (!fm) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "frontmatter.missing",
          message: `missing YAML frontmatter`,
        });
      } else {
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
          if (spec.hide) {
            checksRun++;
            if (fm.hide !== "true") {
              issues.push({
                file: spec.path,
                line: 2,
                rule: "frontmatter.hide",
                message: `non-root skill must set hide: true`,
              });
            }
          }
        }
        if (spec.maxDescChars !== undefined) {
          checksRun++;
          if (!fm.description || fm.description.length === 0) {
            issues.push({
              file: spec.path,
              line: 3,
              rule: "frontmatter.description",
              message: `frontmatter description is missing`,
            });
          } else if (fm.description.length > spec.maxDescChars) {
            issues.push({
              file: spec.path,
              line: 3,
              rule: "frontmatter.description-budget",
              message: `description length ${fm.description.length} exceeds budget ${spec.maxDescChars}`,
            });
          }
        }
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

    if (spec.maxTotalChars !== undefined) {
      checksRun++;
      if (content.length > spec.maxTotalChars) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "ergo.total-chars",
          message: `total length ${content.length} exceeds budget ${spec.maxTotalChars}`,
        });
      }
    }

    const topWarningLines = spec.requireTopWarningLines ?? (spec.skillName !== undefined ? 45 : undefined);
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

    const isGlossary = spec.path === "skills/ssot/references/glossary.md";
    const allowUiQuoted = UI_QUOTE_ALLOWED_FILES.has(spec.path);
    const maxCell = spec.maxCellChars ?? 220;
    const maxPara = spec.maxParaChars ?? 280;
    let crossFileXrefs = 0;
    const foundInterfaceRows = new Set<string>();
    const interfaceRowValues = new Map<string, string>();
    let hasChecklistTable = false;
    let hasCheckboxItem = false;
    const foundSeverities = new Set<string>();

    for (const line of lines) {
      if (line.inCodeBlock || line.inFrontmatter) {
        continue;
      }

      const raw = line.raw;
      const trimmed = raw.trim();
      const isTableRow = trimmed.startsWith("|");
      const inGlossarySynonymTable = isGlossary && line.sectionId === "GLOS-1" && isTableRow;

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

      if (!inGlossarySynonymTable) {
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
      }

      if (!inGlossarySynonymTable) {
        const lineForStoryboard = allowUiQuoted ? raw.replace(/「[^」]*」/g, "") : raw;
        if (STORYBOARD_RE.test(lineForStoryboard)) {
          issues.push({
            file: spec.path,
            line: line.lineNo,
            rule: "term.storyboard",
            message: `banned term: 去噪泳道故事板/去噪故事板 (use 轨迹图)`,
          });
        }
      }

      if (!isGlossary && PURE_THEORY_RE.test(raw)) {
        issues.push({
          file: spec.path,
          line: line.lineNo,
          rule: "term.pure-theory",
          message: `banned term: 纯理论 not followed by 模块 (use 理论模块)`,
        });
      }

      if (!spec.allowAcademicTerms && ACADEMIC_JARGON_RE.test(raw)) {
        const match = raw.match(ACADEMIC_JARGON_RE);
        issues.push({
          file: spec.path,
          line: line.lineNo,
          rule: "term.academic",
          message: `academic jargon "${match?.[0] ?? ""}" allowed only in theory-rationale.md and glossary.md`,
        });
      }

      const isHeadingLine = HEADING_ATA_RE.test(raw);
      ATA_TOKEN_RE.lastIndex = 0;
      let ataMatch: RegExpExecArray | null;
      while ((ataMatch = ATA_TOKEN_RE.exec(raw)) !== null) {
        const fullToken = ataMatch[0];
        const prefix = ataMatch[1] ?? "";
        if (!isHeadingLine && prefix !== spec.prefix) {
          crossFileXrefs++;
        }
        const targetSpec = REGISTRY_BY_PREFIX.get(prefix);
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
        const targetHeadings = definedHeadingsByPrefix.get(prefix);
        if (targetHeadings && !targetHeadings.has(fullToken)) {
          issues.push({
            file: spec.path,
            line: line.lineNo,
            rule: "xref.unresolved",
            message: `ATA reference "${fullToken}" does not match any ## or ### heading in ${targetSpec.path}`,
          });
        }
      }

      const lineWithoutCode = stripInlineCode(raw);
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
        const resolved = resolve(dirname(join(REPO_ROOT, spec.path)), filePart);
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
          const firstCellClean = (cells[0] ?? "").replace(/\*\*/g, "").trim();
          for (const label of INTERFACE_ROWS) {
            if (firstCellClean === label || firstCellClean.startsWith(`${label}（`) || firstCellClean.startsWith(`${label}(`)) {
              foundInterfaceRows.add(label);
              interfaceRowValues.set(label, (cells[1] ?? "").trim());
            }
          }
          if (cells.some((c) => {
            const clean = c.replace(/\*\*/g, "").trim();
            return clean === "清单项" || clean === "检查项" || clean.startsWith("清单项") || clean.startsWith("检查项");
          })) {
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

      if (/^-\s*\[ \]\s+/.test(trimmed)) {
        hasCheckboxItem = true;
      }

      if (spec.kind === "verify-card") {
        for (const tag of SEVERITY_TAGS) {
          if (raw.includes(tag)) {
            foundSeverities.add(tag);
          }
        }
      }
    }

    if (spec.skillName !== undefined) {
      checksRun++;
      if (!hasCheckboxItem && !hasChecklistTable) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "skill.checklist",
          message: `missing checkable checklist ("- [ ]" items or "| 检查项" table)`,
        });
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
      const maxXrefs = spec.maxXrefs ?? 14;
      checksRun++;
      if (crossFileXrefs > maxXrefs) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "card.xref-budget",
          message: `cross-file ATA references (${crossFileXrefs}) exceed budget ${maxXrefs}`,
        });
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

    if (spec.path === "skills/ssot/references/cli-reference.md") {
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
      for (const cmd of HELP_TOPICS) {
        checksRun++;
        if (!content.includes(`\`ssot ${cmd} --help\``)) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "ffi.cli-command",
            message: `CLI command "ssot ${cmd} --help" missing in cli-reference.md`,
          });
        }
      }
    }

    if (spec.path === "skills/ssot/SKILL.md") {
      for (const cmd of HELP_TOPICS) {
        checksRun++;
        const re = new RegExp(`\\bssot\\s+${cmd}\\b`);
        if (!re.test(content)) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "ffi.cli-command-core",
            message: `CLI command "ssot ${cmd}" missing in skills/ssot/SKILL.md`,
          });
        }
      }
      for (const dirName of diskSkillDirs) {
        checksRun++;
        if (!content.includes(dirName)) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "ffi.skill-indexed",
            message: `skill directory "${dirName}" not mentioned in skills/ssot/SKILL.md`,
          });
        }
      }
    }

    if (LOWER_WRITE_CARDS.has(spec.path) || LOWER_VERIFY_CARDS.has(spec.path)) {
      for (const row of ["输入", "可读", "可运行", "输出"] as const) {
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
      checksRun++;
      if (LOWER_WRITE_CARDS.has(spec.path) && !content.includes("不运行 `ssot render`")) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "render.c4-only-boundary",
          message: `lower-layer write card must explicitly state "不运行 \`ssot render\`"`,
        });
      }
      if (LOWER_VERIFY_CARDS.has(spec.path) && !content.includes("绝不看任何渲染图")) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "render.c4-only-boundary",
          message: `lower-layer verify card must explicitly state "绝不看任何渲染图"`,
        });
      }
    }

    if (spec.path === "skills/ssot-write-level/SKILL.md" || spec.path === "skills/ssot-write-deploy/SKILL.md") {
      checksRun++;
      if (!(interfaceRowValues.get("可运行") ?? "").includes("ssot render")) {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "render.c4-only-boundary",
          message: `C4 structure/deploy write card must keep "ssot render" in "可运行"`,
        });
      }
    }

    if (spec.path === "skills/ssot-verify-structure/SKILL.md") {
      checksRun++;
      if (!(interfaceRowValues.get("输入") ?? "").includes("ssot render") || (interfaceRowValues.get("可运行") ?? "") !== "无") {
        issues.push({
          file: spec.path,
          line: 1,
          rule: "render.c4-only-boundary",
          message: `C4 structure verify card must receive "ssot render" images in "输入" and have "可运行" === "无"`,
        });
      }
    }

    const requiredClauses = REQUIRED_CLAUSES_BY_FILE.get(spec.path);
    if (requiredClauses !== undefined) {
      for (const clause of requiredClauses) {
        checksRun++;
        if (!content.includes(clause)) {
          issues.push({
            file: spec.path,
            line: 1,
            rule: "review.anti-overmodeling",
            message: `missing required rule clause "${clause}"`,
          });
        }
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

function parseCliArgs(argv: readonly string[]): RunOptions {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--wave") {
      const next = argv[i + 1];
      if (next === "1" || next === "2" || next === "3") {
        return { mode: "wave", wave: Number(next) as 1 | 2 | 3 };
      }
      throw new Error(`invalid --wave value "${next ?? ""}" (expected 1, 2, or 3)`);
    }
    if (arg === "--files") {
      const next = argv[i + 1];
      if (!next) {
        throw new Error(`missing value for --files`);
      }
      const files = next
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      return { mode: "files", files };
    }
  }
  return { mode: "all" };
}

export async function verifyManuals(): Promise<Verdict> {
  return counted(async () => {
    const { issues, checkedFiles, checksRun } = checkManuals({ mode: "all" });
    if (checkedFiles !== REGISTRY.length) {
      throw new Error(`expected ${REGISTRY.length} manuals, checked ${checkedFiles}`);
    }
    if (checksRun <= 0) {
      throw new Error(`expected at least one manual check`);
    }
    if (issues.length > 0) {
      throw new Error(formatIssues(issues));
    }
    return checksRun;
  });
}

if (import.meta.main) {
  try {
    const options = parseCliArgs(process.argv.slice(2));
    const { issues, checkedFiles, checksRun } = checkManuals(options);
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
