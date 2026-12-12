import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { QuintModule } from "../compile/quint";
import { type VdmDefinition, type VdmModule, vdmPosition } from "../compile/vdm";
import { type Diagnostic, type Position, type Subject, assertNever, diag, global } from "../diag";
import { annotatedReqIds } from "../reqrefs";

const ANSWERERS = ["结构", "理论", "契约", "接线", "代码", "尚未形式化"] as const;
export type Answerer = (typeof ANSWERERS)[number];

export type Fragment = { readonly kind: "whole" } | { readonly kind: "excerpt"; readonly text: string };

export interface Attribution {
  readonly fragment: Fragment;
  readonly answerers: readonly Answerer[];
  readonly line: number;
}

export interface Requirement {
  readonly id: string;
  readonly text: string;
  readonly line: number;
  readonly attributions: readonly Attribution[];
}

interface FormatProblem {
  readonly line: number;
  readonly message: string;
}

export interface RequirementsDoc {
  readonly requirements: readonly Requirement[];
  readonly problems: readonly FormatProblem[];
}

const REQ_LINE = /^- (REQ-\d+) (\S.*)$/;
const NEAR_MISS_LINE = /^[-*+]\s+REQ(?![A-Za-z])/i;
const LIST_ITEM_LINE = /^\s+(?:[-*+]|\d+[.)])\s/;
const ATTRIBUTION_LINE = /^\s+- (全部|「(.+)」)：(.*)$/;
const ATTRIBUTION_FORMAT = "应为 `- 全部：<回答方>` 或 `- 「<原文片段>」：<回答方>`，冒号用全角 `：`，回答方之间用 `、`";

function isAnswerer(s: string): s is Answerer {
  return (ANSWERERS as readonly string[]).includes(s);
}

interface BodyLine {
  readonly line: number;
  readonly raw: string;
}

type Context =
  | { readonly kind: "none" }
  | { readonly kind: "other" }
  | { readonly kind: "requirement"; readonly id: string; readonly text: string; readonly line: number; readonly body: BodyLine[] };

export function parseRequirements(source: string): RequirementsDoc {
  const requirements: Requirement[] = [];
  const problems: FormatProblem[] = [];
  const seen = new Map<string, number>();
  let context: Context = { kind: "none" };
  const close = (): void => {
    if (context.kind !== "requirement") return;
    const owner = context;
    const text = [owner.text, ...owner.body.filter((b) => !LIST_ITEM_LINE.test(b.raw)).map((b) => b.raw.trim())].join(" ");
    const attributions: Attribution[] = [];
    for (const { line, raw } of owner.body) {
      if (!LIST_ITEM_LINE.test(raw)) continue;
      const m = ATTRIBUTION_LINE.exec(raw);
      if (!m) {
        problems.push({ line, message: `${owner.id} 的归属行格式不对：${ATTRIBUTION_FORMAT}；收到 ${JSON.stringify(raw.trim())}` });
        continue;
      }
      const fragment: Fragment = m[1] === "全部" ? { kind: "whole" } : { kind: "excerpt", text: m[2]! };
      const names = m[3]!.split("、").map((s) => s.trim());
      const unknown = names.filter((n) => !isAnswerer(n));
      if (names.some((n) => n === "") || unknown.length > 0) {
        problems.push({
          line,
          message: `${owner.id} 的归属行回答方不对：${unknown.filter((n) => n !== "").map((n) => `「${n}」`).join("、") || "缺少回答方"}；回答方只能是 ${ANSWERERS.join("、")}，之间用 \`、\``,
        });
        continue;
      }
      if (fragment.kind === "excerpt" && !text.includes(fragment.text)) {
        problems.push({ line, message: `${owner.id} 的归属行片段「${fragment.text}」不是该需求原文的逐字片段` });
        continue;
      }
      attributions.push({ fragment, answerers: names.filter(isAnswerer), line });
    }
    requirements.push({ id: owner.id, text, line: owner.line, attributions });
  };
  source.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    if (raw.trim() === "") return;
    if (!/^\s/.test(raw)) {
      close();
      const m = REQ_LINE.exec(raw);
      if (m) {
        const id = m[1]!;
        const first = seen.get(id);
        if (first !== undefined) problems.push({ line, message: `${id} 重复：第 ${first} 行已有同一编号的条目` });
        else seen.set(id, line);
        context = { kind: "requirement", id, text: m[2]!, line, body: [] };
        return;
      }
      if (NEAR_MISS_LINE.test(raw)) problems.push({ line, message: `REQ 行格式不对：应为 \`- REQ-<编号> <原文>\`，收到 ${JSON.stringify(raw)}` });
      context = /^-\s/.test(raw) ? { kind: "other" } : { kind: "none" };
      return;
    }
    if (context.kind === "requirement") context.body.push({ line, raw });
  });
  close();
  return { requirements, problems };
}

type AnchorCarrier = "理论" | "契约" | "接线";

const CARRIER_FILES: Readonly<Record<AnchorCarrier, string>> = {
  理论: "theory/*.vdmsl",
  契约: "contract/*.vdmsl",
  接线: "behavior/*.qnt",
};

interface Anchor {
  readonly carrier: AnchorCarrier;
  readonly owner: string;
  readonly at: Position;
  readonly subject: Subject;
  readonly reqs: readonly string[];
  readonly undecided: string | null;
}

function definitionName(d: VdmDefinition): string {
  return d.category === "value" ? (d.name ?? d.names.join(", ")) : d.name;
}

function undecided(d: VdmDefinition): string | null {
  switch (d.category) {
    case "type":
      return d.type.kind === "token" && d.inv === null ? `类型 ${d.name} = token` : null;
    case "function":
    case "operation":
      return d.kind === "explicit" && d.body === "notYetSpecified" && d.pre === null && d.post === null
        ? `${d.category === "function" ? "函数" : "操作"} ${d.name} 的体是 is not yet specified`
        : null;
    case "state":
    case "value":
      return null;
    default:
      return assertNever(d);
  }
}

function readLines(file: string): readonly string[] {
  return readFileSync(file, "utf8").split(/\r?\n/);
}

function vdmAnchors(m: VdmModule, carrier: AnchorCarrier, subject: Subject): Anchor[] {
  const lines = readLines(m.file);
  const anchors: Anchor[] = [
    { carrier, owner: m.name, at: vdmPosition(m.location), subject, reqs: annotatedReqIds(lines, m.location.line, "--"), undecided: null },
    ...m.definitions.map((d): Anchor => ({
      carrier,
      owner: `${m.name}.${definitionName(d)}`,
      at: vdmPosition(d.location),
      subject,
      reqs: annotatedReqIds(lines, d.location.line, "--"),
      undecided: undecided(d),
    })),
  ];
  return anchors.filter((a) => a.reqs.length > 0);
}

function quintAnchors(q: QuintModule, subject: Subject): Anchor[] {
  const lines = readLines(q.file);
  const anchorAt = (owner: string, at: Position | null): Anchor[] => {
    if (at === null) return [];
    const reqs = annotatedReqIds(lines, at.line, "//");
    return reqs.length === 0 ? [] : [{ carrier: "接线", owner, at, subject, reqs, undecided: null }];
  };
  return [...anchorAt(q.name, q.at), ...q.decls.flatMap((d) => anchorAt(`${q.name}.${d.name}`, d.at))];
}

export interface RequirementInput {
  readonly root: string;
  readonly vdm: readonly VdmModule[] | null;
  readonly theoryModules: ReadonlySet<string>;
  readonly behavior: readonly QuintModule[] | null;
  readonly subjectOf: (module: string) => Subject;
  readonly behaviorSubjectOf: (q: QuintModule) => Subject;
}

function fragmentText(f: Fragment): string {
  switch (f.kind) {
    case "whole":
      return "全部";
    case "excerpt":
      return `「${f.text}」`;
    default:
      return assertNever(f);
  }
}

export function requirementRules(i: RequirementInput): Diagnostic[] {
  const file = join(i.root, "requirements.md");
  if (!existsSync(file)) return [];
  const doc = parseRequirements(readFileSync(file, "utf8"));
  const at = (line: number): Position => ({ file, line, col: 1 });
  const out: Diagnostic[] = doc.problems.map((p) => diag("requirement.format", global, at(p.line), p.message));
  const anchors: Anchor[] = [
    ...(i.vdm ?? []).flatMap((m) => vdmAnchors(m, i.theoryModules.has(m.name) ? "理论" : "契约", i.subjectOf(m.name))),
    ...(i.behavior ?? []).flatMap((q) => quintAnchors(q, i.behaviorSubjectOf(q))),
  ];
  const available: ReadonlySet<AnchorCarrier> = new Set<AnchorCarrier>([...(i.vdm !== null ? (["理论", "契约"] as const) : []), ...(i.behavior !== null ? (["接线"] as const) : [])]);
  const known = new Set(doc.requirements.map((r) => r.id));
  for (const r of doc.requirements) {
    if (r.attributions.length === 0) {
      out.push(diag("hint.requirement-unanswered", global, at(r.line), `${r.id} 没有任何归属行：在条目下逐个片段写明由谁回答（${ANSWERERS.join("、")}）`, "info"));
      continue;
    }
    const answered = new Set(r.attributions.flatMap((a) => a.answerers));
    for (const carrier of ["理论", "契约", "接线"] as const) {
      if (!available.has(carrier)) continue;
      const own = anchors.filter((a) => a.carrier === carrier && a.reqs.includes(r.id));
      if (answered.has(carrier) && own.length === 0) {
        const line = r.attributions.find((a) => a.answerers.includes(carrier))!.line;
        out.push(diag("requirement.answer", global, at(line), `${r.id} 标了「${carrier}」，但 ${CARRIER_FILES[carrier]} 里没有任何定义或模块带 ${r.id} 编号注释`));
      }
      const first = own[0];
      if (!answered.has(carrier) && first !== undefined) {
        out.push(diag("requirement.answer", first.subject, first.at,
          `${r.id}：${relative(i.root, first.at.file)} 的 ${first.owner} 带 ${r.id} 编号注释，但 requirements.md 里 ${r.id} 的归属行没有任何片段标「${carrier}」`));
      }
    }
    for (const a of r.attributions) {
      if (a.answerers.includes("尚未形式化"))
        out.push(diag("hint.requirement-unformalized", global, at(a.line), `${r.id} 的片段${fragmentText(a.fragment)}尚未形式化`, "info"));
    }
  }
  for (const a of anchors) {
    for (const id of a.reqs) {
      if (!known.has(id))
        out.push(diag("requirement.answer", a.subject, a.at, `${id}：${a.owner} 的编号注释引用了 requirements.md 里不存在的需求`));
    }
    if (a.undecided !== null)
      out.push(diag("requirement.anchor", a.subject, a.at,
        `${a.reqs.join("、")}：${a.owner} 带需求编号注释，但它什么也没决定（${a.undecided}）；编号只附在确实兑现需求的定义上`));
  }
  return out;
}
