import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { QuintModule } from "../compile/quint";
import { type VdmDefinition, type VdmModule, vdmPosition } from "../compile/vdm";
import { type Diagnostic, type Position, type Subject, assertNever, diag, global } from "../diag";
import { annotatedReqIds } from "../reqrefs";

const ANSWERERS = ["structure", "theory", "contract", "behavior", "code", "unformalized"] as const;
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
const ALLOCATION_PREFIX = /^\s+- (.*)$/;
const ALLOCATION_FORMAT = `expected '- all: <targets>' or '- "<excerpt>": <targets>'`;

function isAnswerer(s: string): s is Answerer {
  return (ANSWERERS as readonly string[]).includes(s);
}

function parseAllocationLine(raw: string): { readonly fragment: Fragment; readonly targetsRaw: string } | null {
  const m = ALLOCATION_PREFIX.exec(raw);
  if (!m) return null;
  const rest = m[1]!;
  if (rest.startsWith("all:")) return { fragment: { kind: "whole" }, targetsRaw: rest.slice("all:".length) };
  if (!rest.startsWith('"')) return null;
  let text = "";
  let i = 1;
  let closed = false;
  while (i < rest.length) {
    const ch = rest[i]!;
    if (ch === "\\") {
      if (i + 1 >= rest.length) return null;
      const next = rest[i + 1]!;
      text += next === '"' || next === "\\" ? next : ch + next;
      i += 2;
      continue;
    }
    if (ch === '"') {
      closed = true;
      i++;
      break;
    }
    text += ch;
    i++;
  }
  if (!closed || text.length === 0 || rest[i] !== ":") return null;
  return { fragment: { kind: "excerpt", text }, targetsRaw: rest.slice(i + 1) };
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
      const parsed = parseAllocationLine(raw);
      if (parsed === null) {
        problems.push({ line, message: `${owner.id}: invalid allocation line; ${ALLOCATION_FORMAT}; got ${JSON.stringify(raw.trim())}` });
        continue;
      }
      const { fragment, targetsRaw } = parsed;
      const names = targetsRaw.split(",").map((s) => s.trim());
      const unknown = names.filter((n) => !isAnswerer(n));
      if (names.some((n) => n === "") || unknown.length > 0) {
        const bad = unknown.filter((n) => n !== "");
        const detail = bad.length > 0
          ? `unknown allocation target(s) ${bad.map((n) => `'${n}'`).join(", ")}`
          : names.every((n) => n === "")
            ? "missing allocation target"
            : "empty allocation target";
        problems.push({
          line,
          message: `${owner.id}: ${detail}; allowed: ${ANSWERERS.join(", ")}`,
        });
        continue;
      }
      if (fragment.kind === "excerpt" && !text.includes(fragment.text)) {
        problems.push({ line, message: `${owner.id}: excerpt ${JSON.stringify(fragment.text)} is not a verbatim substring of ${owner.id}` });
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
        if (first !== undefined) problems.push({ line, message: `duplicate ${id}: already defined at line ${first}` });
        else seen.set(id, line);
        context = { kind: "requirement", id, text: m[2]!, line, body: [] };
        return;
      }
      if (NEAR_MISS_LINE.test(raw)) problems.push({ line, message: `invalid REQ line; expected '- REQ-<n> <text>'; got ${JSON.stringify(raw)}` });
      context = /^-\s/.test(raw) ? { kind: "other" } : { kind: "none" };
      return;
    }
    if (context.kind === "requirement") context.body.push({ line, raw });
  });
  close();
  return { requirements, problems };
}

type AnchorCarrier = "theory" | "contract" | "behavior";

const CARRIER_FILES: Readonly<Record<AnchorCarrier, string>> = {
  theory: "theory/*.vdmsl",
  contract: "contract/*.vdmsl",
  behavior: "behavior/*.qnt",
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
      return d.type.kind === "token" && d.inv === null ? `type ${d.name} = token` : null;
    case "function":
    case "operation":
      return d.kind === "explicit" && d.body === "notYetSpecified" && d.pre === null && d.post === null
        ? `${d.category} ${d.name} is not yet specified`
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
    return reqs.length === 0 ? [] : [{ carrier: "behavior", owner, at, subject, reqs, undecided: null }];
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
      return "all";
    case "excerpt":
      return JSON.stringify(f.text);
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
    ...(i.vdm ?? []).flatMap((m) => vdmAnchors(m, i.theoryModules.has(m.name) ? "theory" : "contract", i.subjectOf(m.name))),
    ...(i.behavior ?? []).flatMap((q) => quintAnchors(q, i.behaviorSubjectOf(q))),
  ];
  const available: ReadonlySet<AnchorCarrier> = new Set<AnchorCarrier>([...(i.vdm !== null ? (["theory", "contract"] as const) : []), ...(i.behavior !== null ? (["behavior"] as const) : [])]);
  const known = new Set(doc.requirements.map((r) => r.id));
  for (const r of doc.requirements) {
    if (r.attributions.length === 0 && !anchors.some((a) => a.reqs.includes(r.id)))
      out.push(diag("hint.requirement-unallocated", global, at(r.line), `${r.id} has no allocation lines; allocate 'all' or verbatim excerpts to ${ANSWERERS.join(", ")}`, "info"));
    const answered = new Set(r.attributions.flatMap((a) => a.answerers));
    for (const carrier of ["theory", "contract", "behavior"] as const) {
      if (!available.has(carrier)) continue;
      const own = anchors.filter((a) => a.carrier === carrier && a.reqs.includes(r.id));
      if (answered.has(carrier) && own.length === 0) {
        const line = r.attributions.find((a) => a.answerers.includes(carrier))!.line;
        out.push(diag("requirement.allocation", global, at(line), `${r.id} allocates to '${carrier}', but no definition or module in ${CARRIER_FILES[carrier]} annotates ${r.id}`));
      }
      const first = own[0];
      if (!answered.has(carrier) && first !== undefined) {
        out.push(diag("requirement.allocation", first.subject, first.at,
          `${r.id}: ${relative(i.root, first.at.file)} ${first.owner} annotates ${r.id}, but requirements.md does not allocate ${r.id} to '${carrier}'`));
      }
    }
    for (const a of r.attributions) {
      if (a.answerers.includes("unformalized"))
        out.push(diag("hint.requirement-unformalized", global, at(a.line), `${r.id} excerpt ${fragmentText(a.fragment)} is marked unformalized`, "info"));
    }
  }
  for (const a of anchors) {
    for (const id of a.reqs) {
      if (!known.has(id))
        out.push(diag("requirement.allocation", a.subject, a.at, `unknown requirement ${id}: ${a.owner} annotates an ID not defined in requirements.md`));
    }
    if (a.undecided !== null)
      out.push(diag("requirement.anchor", a.subject, a.at,
        `${a.reqs.join(", ")}: ${a.owner} carries requirement annotation(s) but is vacuous (${a.undecided}); annotate only constraining definitions`));
  }
  return out;
}
