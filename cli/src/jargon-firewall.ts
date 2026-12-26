export type JargonCategory =
  | "tool-engine"
  | "formal-verification"
  | "type-operator"
  | "banned-metaphor"
  | "internal-key";

export interface JargonViolation {
  readonly module: string;
  readonly key: string;
  readonly field: string;
  readonly match: string;
  readonly category: JargonCategory;
  readonly hint: string;
}

interface JargonRule {
  readonly category: JargonCategory;
  readonly pattern: RegExp;
  readonly hint: string;
}

const TOOL_ENGINE_HINT = "Do not mention modeling tools, verification engines, or IR names; use plain business rules or workflow language";
const FORMAL_VERIFICATION_HINT = "Do not use formal-verification jargon; use everyday terms such as call requirements, outcome guarantees, data consistency rules, or business guardrails";
const TYPE_OPERATOR_HINT = "Do not expose type-theory jargon or formal operators; use fixed options, yes/no, empty (unset), or plain prose";
const BANNED_METAPHOR_HINT = "Do not use internal architecture metaphors or legacy jargon; use business rule module, collaboration flow, flow replay, data consistency rules, or business guardrails";
const INTERNAL_KEY_HINT = "Do not expose internal keys or raw tags; replace them with business names";

const JARGON_RULES: readonly JargonRule[] = [
  {
    category: "tool-engine",
    pattern: /(?<![A-Za-z0-9_])(?:VDM-SL|VDMJ|VDM|QuickCheck|Quint|LikeC4|String\s+Diagram)(?![A-Za-z0-9_])/gi,
    hint: TOOL_ENGINE_HINT,
  },
  {
    category: "tool-engine",
    pattern: /(?<![A-Za-z0-9_])Span\s*\([^)]+\)/gi,
    hint: TOOL_ENGINE_HINT,
  },
  {
    category: "tool-engine",
    pattern: /(?<![A-Za-z0-9_])(?:ITF|AST|IR)(?![A-Za-z0-9_])/g,
    hint: TOOL_ENGINE_HINT,
  },
  {
    category: "formal-verification",
    pattern: /(?<![A-Za-z0-9_])(?:Proof\s+Obligations?|preconditions?|postconditions?|invariants?|ext\s+(?:rd|wr)|post\s+RESULT|stuttering|precisifications?|supervaluation|underspecification|refinement|vacuity|frame\s+conditions?|uninterpreted\s+functions?|function\s+graphs?|dead\s+actions?|causal\s+slices?|predicates?|conjuncts?)(?![A-Za-z0-9_])/gi,
    hint: FORMAL_VERIFICATION_HINT,
  },
  {
    category: "formal-verification",
    pattern: /(?<![A-Za-z0-9_])PO(?![A-Za-z0-9_])/g,
    hint: FORMAL_VERIFICATION_HINT,
  },
  {
    category: "formal-verification",
    pattern: /(?<![A-Za-z0-9_])(?:pre|post|inv)_[A-Za-z][A-Za-z0-9_]*/g,
    hint: FORMAL_VERIFICATION_HINT,
  },
  {
    category: "formal-verification",
    pattern: /`(?:pre|post|inv|safety)`/g,
    hint: FORMAL_VERIFICATION_HINT,
  },
  {
    category: "formal-verification",
    pattern: /证明义务|不变量|不变式|前置条件|后置条件|因果切片|谓词|合取项/g,
    hint: FORMAL_VERIFICATION_HINT,
  },
  {
    category: "type-operator",
    pattern: /(?<![A-Za-z0-9_])(?:union\s+variants?|tagged\s+unions?|quote\s+literals?|quote\s+types?|quote\s*(?:值|字面量|类型|枚举)|token|inmap|munion|bool|nil|witness(?:es)?)(?![A-Za-z0-9_])/gi,
    hint: TYPE_OPERATOR_HINT,
  },
  {
    category: "type-operator",
    pattern: /`quote`|(?<=[\p{Script=Han}]\s*)quote(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])quote(?=\s*[\p{Script=Han}])/gu,
    hint: TYPE_OPERATOR_HINT,
  },
  {
    category: "type-operator",
    pattern: /不透明标识|布尔值|<-:|:->|(?<![A-Za-z])\+\+|↦|∅/g,
    hint: TYPE_OPERATOR_HINT,
  },
  {
    category: "banned-metaphor",
    pattern: /契约盒子|盒子|反馈线|接线|故事板|去噪|状态铁律|铁律底线|安全底线|安全违例|理论代数|归约|纯值|组合空间超限|担心/g,
    hint: BANNED_METAPHOR_HINT,
  },
  {
    category: "internal-key",
    pattern: /(?<![A-Za-z0-9_])(?:op|fn|val|value|inv|property|target|participant):[A-Za-z_][A-Za-z0-9_]*/g,
    hint: INTERNAL_KEY_HINT,
  },
  {
    category: "internal-key",
    pattern: /(?<![A-Za-z0-9_])#(?:contract|business|untrusted|external)(?![A-Za-z0-9_-])/g,
    hint: INTERNAL_KEY_HINT,
  },
];

const REQ_EXEMPT_RE = /(?<![A-Za-z0-9_])REQ-\d+(?![A-Za-z0-9_])/g;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function maskExemptions(text: string): string {
  return text.replace(REQ_EXEMPT_RE, (m) => " ".repeat(m.length));
}

interface TextHit {
  readonly start: number;
  readonly end: number;
  readonly match: string;
  readonly category: JargonCategory;
  readonly hint: string;
}

function scanText(
  module: string,
  key: string,
  field: string,
  text: string,
  out: JargonViolation[],
): void {
  if (text.trim() === "") return;
  const masked = maskExemptions(text);
  const claimed: { readonly start: number; readonly end: number }[] = [];
  const hits: TextHit[] = [];

  for (const rule of JARGON_RULES) {
    rule.pattern.lastIndex = 0;
    for (const m of masked.matchAll(rule.pattern)) {
      const start = m.index;
      if (start === undefined) continue;
      const rawMatch = m[0];
      const end = start + rawMatch.length;
      if (claimed.some((span) => start < span.end && end > span.start)) continue;
      claimed.push({ start, end });
      hits.push({
        start,
        end,
        match: text.slice(start, end),
        category: rule.category,
        hint: rule.hint,
      });
    }
  }

  hits.sort((a, b) => a.start - b.start || a.end - b.end);
  for (const hit of hits) {
    out.push({
      module,
      key,
      field,
      match: hit.match,
      category: hit.category,
      hint: hit.hint,
    });
  }
}

function scanGherkin(
  module: string,
  key: string,
  gherkin: Readonly<Record<string, unknown>>,
  out: JargonViolation[],
): void {
  if (typeof gherkin.feature === "string") {
    scanText(module, key, "gherkin.feature", gherkin.feature, out);
  }
  if (typeof gherkin.narrative === "string") {
    scanText(module, key, "gherkin.narrative", gherkin.narrative, out);
  }
  if (Array.isArray(gherkin.background)) {
    for (let i = 0; i < gherkin.background.length; i++) {
      const step = gherkin.background[i];
      if (isRecord(step) && typeof step.text === "string") {
        scanText(module, key, `gherkin.background[${i}].text`, step.text, out);
      }
    }
  }
  if (Array.isArray(gherkin.rules)) {
    for (let ri = 0; ri < gherkin.rules.length; ri++) {
      const rule = gherkin.rules[ri];
      if (!isRecord(rule)) continue;
      if (typeof rule.title === "string") {
        scanText(module, key, `gherkin.rules[${ri}].title`, rule.title, out);
      }
      if (typeof rule.description === "string") {
        scanText(module, key, `gherkin.rules[${ri}].description`, rule.description, out);
      }
      if (!Array.isArray(rule.scenarios)) continue;
      for (let si = 0; si < rule.scenarios.length; si++) {
        const scenario = rule.scenarios[si];
        if (!isRecord(scenario)) continue;
        if (typeof scenario.title === "string") {
          scanText(module, key, `gherkin.rules[${ri}].scenarios[${si}].title`, scenario.title, out);
        }
        if (!Array.isArray(scenario.steps)) continue;
        for (let ti = 0; ti < scenario.steps.length; ti++) {
          const step = scenario.steps[ti];
          if (isRecord(step) && typeof step.text === "string") {
            scanText(module, key, `gherkin.rules[${ri}].scenarios[${si}].steps[${ti}].text`, step.text, out);
          }
        }
      }
    }
  }
}

export function scanExplainJargon(
  module: string,
  items: Readonly<Record<string, unknown>>,
): readonly JargonViolation[] {
  const out: JargonViolation[] = [];
  for (const key of Object.keys(items).sort()) {
    const item = items[key];
    if (!isRecord(item)) continue;
    if (typeof item.title === "string") scanText(module, key, "title", item.title, out);
    if (typeof item.summary === "string") scanText(module, key, "summary", item.summary, out);
    if (typeof item.description === "string") scanText(module, key, "description", item.description, out);
    if (Array.isArray(item.concern)) {
      for (let i = 0; i < item.concern.length; i++) {
        const line = item.concern[i];
        if (typeof line === "string") scanText(module, key, `concern[${i}]`, line, out);
      }
    }
    if (typeof item.section === "string") scanText(module, key, "section", item.section, out);
    if (isRecord(item.quotes)) {
      for (const qKey of Object.keys(item.quotes).sort()) {
        const qVal = item.quotes[qKey];
        if (typeof qVal === "string") scanText(module, key, `quotes.${qKey}`, qVal, out);
      }
    }
    const gherkin = isRecord(item.gherkin)
      ? item.gherkin
      : key === "gherkin" && typeof item.feature === "string"
        ? item
        : null;
    if (gherkin !== null) scanGherkin(module, key, gherkin, out);
  }
  return out;
}
