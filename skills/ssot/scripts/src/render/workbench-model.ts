import type { C4DeploymentPlacement, C4Element, C4View, Structure } from "../compile/likec4";
import type { QuintModule } from "../compile/quint";
import type { VdmModule, VdmProject } from "../compile/vdm";
import { type Coverage, type ExampleFunction, type ExampleModule, type ExampleOperation, type ExampleValue, type Explored, type NotRunReason, type ObligationAnswer, type PartialCause, type ProofObligation, obligationStatus } from "../explore/vdm";
import type { BlockedModule } from "../explore/gate";
import type { AuthoredGherkinFeature } from "../explain";
import { type Diagnostic, assertNever } from "../diag";
import type { Locale } from "../locale";
import { CODE_REF_METADATA, TAG_EXTERNAL, elementCodeRefs, hasTag, isBusiness, isExternal, moduleNameOf, parseElementKind, within } from "../model";
import type { Participant } from "../participants";
import { compareReqIds, reqIdsIn, stripReqPrefix } from "../reqrefs";
import type {
  ExplainCoverageSummary,
  ExplainStatus,
  VerificationBadge,
  VerificationPosture,
  WorkbenchAppearance,
  WorkbenchContract,
  WorkbenchContractField,
  WorkbenchContractOp,
  WorkbenchElement,
  WorkbenchExamplePreview,
  WorkbenchModel,
  WorkbenchPO,
  WorkbenchRelation,
  WorkbenchTrace,
  WorkbenchTraceStep,
  WorkbenchWiring,
  WorkbenchWiringStep,
} from "../viewer/types";
import { uiTerms } from "../viewer/ui-terms";
import { projectAccess } from "./access";
import { formatTypeParams, projectBox, vdmTypeName } from "./box";
import { type C4NodeKind, type ExternalPartKind, externalPartKind } from "./c4";
import type { CompositionDiagram } from "./composition";
import { caseLabels, coverageOf, exampleSkipText, sameExampleValue, theoryAllowedNote } from "./examples";
import {
  deriveContractGherkin,
  deriveTheoryGherkin,
  deriveTraceScenario,
  deriveWiringGherkin,
  resolveAuthoredGherkin,
} from "./gherkin";
import { type QuintGlossary, type QuoteScope, type VdmGlossary, extractVdmGlossary, stateQuotes } from "./labels";
import type { LayerTier } from "./layers";
import { extractStateBinderAliases, plainExampleFact, plainExampleSituation, plainExampleValue, plainVdmClauses, plainVdmExpr, plainVdmType, plainWrongOutcome } from "./plain";
import { type TraceDiagram, columnVariable, traceCellText, traceCrashText, traceValueText } from "./trace";
import { projectTypes } from "./types";
import type { PropertiesDiagram } from "./wiring";

export interface WorkbenchWiringInput {
  readonly module: QuintModule;
  readonly composition: CompositionDiagram;
  readonly properties: PropertiesDiagram;
  readonly participants: readonly Participant[];
  readonly glossary: QuintGlossary;
  readonly traces: readonly TraceDiagram[];
  readonly simulated: boolean;
  readonly falsifiedSafety: readonly string[];
  readonly reachedTargets: ReadonlySet<string>;
}

export interface WorkbenchModelInput {
  readonly locale: Locale;
  readonly structure: Structure;
  readonly vdmProject: VdmProject;
  readonly owner: ReadonlyMap<string, string>;
  readonly theoryModules?: ReadonlySet<string>;
  readonly explored: Explored;
  readonly blocked?: ReadonlyMap<string, BlockedModule>;
  readonly examples: readonly ExampleModule[];
  readonly vdmGlossaries: ReadonlyMap<string, VdmGlossary>;
  readonly quoteScope: QuoteScope;
  readonly wirings: readonly WorkbenchWiringInput[];
  readonly diagnostics: readonly Diagnostic[];
  readonly explain?: {
    readonly itemStatus: ReadonlyMap<string, ExplainStatus>;
    readonly coverage: ExplainCoverageSummary;
    readonly authoredGherkin?: ReadonlyMap<string, AuthoredGherkinFeature>;
  };
  readonly icons?: ReadonlyMap<string, string>;
}

interface WorkbenchText {
  readonly kindLabels: Readonly<Record<C4NodeKind, string>>;
  readonly externalParts: Readonly<Record<ExternalPartKind, string>>;
  readonly noObligations: string;
  readonly poFailed: (count: number) => string;
  readonly poPartial: (count: number) => string;
  readonly poProvable: (count: number) => string;
  readonly poMaybe: (count: number) => string;
  readonly poPending: (count: number) => string;
  readonly coverage: (c: Coverage) => string;
  readonly vacuous: string;
  readonly cause: (cause: PartialCause) => string;
  readonly reason: (reason: NotRunReason) => string;
  readonly blocked: (blocked: BlockedModule) => string;
  readonly anyCase: string;
  readonly freshMark: string;
  readonly noAllowedResult: string;
  readonly contractAllowed: (count: number) => string;
  readonly freshNote: string;
  readonly noteJoin: string;
  readonly wrongOutcome: (situation: string, outcome: string) => string;
  readonly stateJoin: string;
  readonly theoryElement: string;
  readonly paramJoin: string;
  readonly noParams: string;
  readonly businessTrack: string;
  readonly faultTrack: string;
  readonly safetyTitle: (index: number, name: string) => string;
  readonly safetyDefault: string;
  readonly initialState: string;
  readonly contractLane: string;
  readonly crashLane: string;
  readonly participantLane: string;
}

const TEXT: { readonly [L in Locale]: WorkbenchText } = {
  zh: {
    kindLabels: {
      person: "角色",
      system: "系统",
      external: "外部系统",
      container: "容器",
      store: "数据存储",
      component: "组件",
      deploymentNode: "部署节点",
    },
    externalParts: { container: "外部容器", store: "外部数据存储", component: "外部组件" },
    noObligations: uiTerms("zh").verification.none.label,
    poFailed: (count) => `${count} 条冲突反例`,
    poPartial: (count) => `${count} 条只试了一部分`,
    poProvable: (count) => `${count} 条逻辑证毕`,
    poMaybe: (count) => `${count} 条抽样通过`,
    poPending: (count) => `${count} 条没有核验结果`,
    coverage: (c) => `候选输入 ${c.total} 组，已试 ${c.tried} 组，其中 ${c.effective} 组满足前提`,
    vacuous: "没有一组满足前提，等于没有查到任何东西",
    cause: (cause) => {
      switch (cause.kind) {
        case "budget": return "候选数量超出预算";
        case "time": return "到达时间上限";
        case "unevaluable": return `求值中断：${cause.message}`;
        default: return assertNever(cause);
      }
    },
    reason: (reason) => {
      switch (reason.kind) {
        case "blocked": return `没有运行：模块 ${reason.root} 的模型检查未通过（${reason.rule}）`;
        case "malformed": return "没有运行：VDMJ 生成的问题自身类型不正确，属于工具限制";
        case "unsupported": return `没有运行：VDMJ 无法求值${reason.message === null ? "" : `（${reason.message}）`}`;
        case "noCandidates": return `没有运行：${reason.names.join("、")} 没有可用的候选值`;
        case "unevaluable": return `没有运行：求值中断（${reason.message}）`;
        case "time": return "没有运行：第一组输入试完之前已到达时间上限";
        default: return assertNever(reason);
      }
    },
    blocked: ({ path, reason }) => `${path.length === 1 ? "本模块的模型检查没有通过" : `依赖的模块 ${path.at(-1)!} 没有通过模型检查（${path.join(" → ")}）`}：${reason.rule}，${reason.message}。因此没有运行推演，也不显示初始值、抽样计数和操作示例。`,
    anyCase: "满足调用前提的任意情况",
    freshMark: `（${uiTerms("zh").common.freshValue}）`,
    noAllowedResult: "在有限示例范围内未找到允许的结果",
    contractAllowed: (count) => `业务规则允许以上 ${count} 种结果任选其一，不限定具体选哪种`,
    freshNote: `「${uiTerms("zh").common.freshValue}」表示调用前不存在的新值`,
    noteJoin: "；",
    wrongOutcome: (situation, outcome) => `${situation}，却${outcome}`,
    stateJoin: "，",
    theoryElement: uiTerms("zh").modelTree.sharedRules,
    paramJoin: "、",
    noParams: "无参数",
    businessTrack: "业务步骤",
    faultTrack: "异常与崩溃",
    safetyTitle: (index, name) => `${uiTerms("zh").common.businessRedLine} ${index}：${name}`,
    safetyDefault: "必须在推演的每一步状态中持续成立。",
    initialState: "初始状态",
    contractLane: uiTerms("zh").common.businessModule,
    crashLane: "会崩溃重启",
    participantLane: "参与者",
  },
  en: {
    kindLabels: {
      person: "Person",
      system: "Software system",
      external: "External system",
      container: "Container",
      store: "Data store",
      component: "Component",
      deploymentNode: "Deployment node",
    },
    externalParts: { container: "External container", store: "External data store", component: "External component" },
    noObligations: uiTerms("en").verification.none.label,
    poFailed: (count) => `${count} ${count === 1 ? "conflict counterexample" : "conflict counterexamples"}`,
    poPartial: (count) => `${count} partly searched`,
    poProvable: (count) => `${count} fully verified`,
    poMaybe: (count) => `${count} sampled passed`,
    poPending: (count) => `${count} not checked`,
    coverage: (c) => `${c.tried} of ${c.total} candidate inputs tried, ${c.effective} satisfied the premises`,
    vacuous: "no input satisfied the premises, so nothing was checked",
    cause: (cause) => {
      switch (cause.kind) {
        case "budget": return "the candidate space exceeds the budget";
        case "time": return "the time limit was reached";
        case "unevaluable": return `evaluation stopped: ${cause.message}`;
        default: return assertNever(cause);
      }
    },
    reason: (reason) => {
      switch (reason.kind) {
        case "blocked": return `Not run: module ${reason.root} failed the model check (${reason.rule})`;
        case "malformed": return "Not run: the obligation VDMJ generated does not typecheck, a tool limitation";
        case "unsupported": return `Not run: VDMJ cannot evaluate it${reason.message === null ? "" : ` (${reason.message})`}`;
        case "noCandidates": return `Not run: no candidate value for ${reason.names.join(", ")}`;
        case "unevaluable": return `Not run: evaluation stopped (${reason.message})`;
        case "time": return "Not run: the time limit was reached before the first input finished";
        default: return assertNever(reason);
      }
    },
    blocked: ({ path, reason }) => `${path.length === 1 ? "This module failed the model check" : `The imported module ${path.at(-1)!} failed the model check (${path.join(" → ")})`}: ${reason.rule}, ${reason.message}. Nothing was explored, so initial values, sample counts and operation examples are not shown.`,
    anyCase: "any situation that meets the call prerequisites",
    freshMark: ` (${uiTerms("en").common.freshValue})`,
    noAllowedResult: "no allowed outcome found within the example range",
    contractAllowed: (count) => `the business rules allow any one of the ${count} outcomes above without fixing which`,
    freshNote: `“${uiTerms("en").common.freshValue}” marks a value that did not exist before the call`,
    noteJoin: "; ",
    wrongOutcome: (situation, outcome) => `${situation}, but ${outcome}`,
    stateJoin: ", ",
    theoryElement: uiTerms("en").modelTree.sharedRules,
    paramJoin: ", ",
    noParams: "no parameters",
    businessTrack: "Business steps",
    faultTrack: "Faults and crashes",
    safetyTitle: (index, name) => `${uiTerms("en").common.businessRedLine} ${index}: ${name}`,
    safetyDefault: "Must hold at every step of the flow.",
    initialState: "Initial state",
    contractLane: uiTerms("en").common.businessModule,
    crashLane: "May crash and restart",
    participantLane: "Participant",
  },
};

const TRACK_HINT = { business: "业务步骤", fault: "故障扰动" } as const;

const EMPTY_COVERAGE: ExplainCoverageSummary = {
  fresh: 0,
  stale: 0,
  missing: 0,
  orphaned: 0,
  items: [],
};

function orderViews(views: readonly C4View[]): C4View[] {
  const rank = (v: C4View): number => (v.id === "index" ? 0 : v.type === "deployment" ? 2 : 1);
  return [...views].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.viewOf?.split(".").length ?? 0) - (b.viewOf?.split(".").length ?? 0) ||
      (a.viewOf ?? a.id).localeCompare(b.viewOf ?? b.id) ||
      a.id.localeCompare(b.id),
  );
}

function elementKindOf(e: C4Element): C4NodeKind {
  const kind = parseElementKind(e.kind);
  if (kind === null) return "component";
  switch (kind) {
    case "actor":
      return "person";
    case "system":
      return hasTag(e, TAG_EXTERNAL) ? "external" : "system";
    case "container":
      return "container";
    case "store":
      return "store";
    case "component":
      return "component";
    default:
      return assertNever(kind);
  }
}

function tierOf(structure: Structure, fqn: string): LayerTier {
  const e = structure.elements.get(fqn);
  if (!e) return "architecture";
  if (isBusiness(structure, fqn)) return "business";
  return e.kind === "store" ? "store" : "architecture";
}

function answerNote(t: WorkbenchText, answer: ObligationAnswer): string | null {
  switch (answer.kind) {
    case "proved":
      return null;
    case "refuted":
      return answer.message;
    case "exhausted":
      return answer.coverage.effective === 0 ? `${t.coverage(answer.coverage)}${t.noteJoin}${t.vacuous}` : t.coverage(answer.coverage);
    case "partial":
      return `${t.coverage(answer.coverage)}${t.noteJoin}${t.cause(answer.cause)}`;
    case "notRun":
      return t.reason(answer.reason);
    default:
      return assertNever(answer);
  }
}

function toWorkbenchPO(t: WorkbenchText, po: ProofObligation): WorkbenchPO {
  return {
    number: po.number,
    kind: po.kind,
    name: po.name,
    status: obligationStatus(po.answer),
    location: po.location ? formatDesignLocation(po.location.file, po.location.line) : null,
    counterexample: po.answer.kind === "refuted" ? po.answer.counterexample : {},
    message: answerNote(t, po.answer),
  };
}

function poTextSummary(t: WorkbenchText, obligations: readonly WorkbenchPO[]): string {
  if (obligations.length === 0) return t.noObligations;
  const failed = obligations.filter((o) => o.status === "refuted").length;
  const partial = obligations.filter((o) => o.status === "partial").length;
  const provable = obligations.filter((o) => o.status === "proved").length;
  const maybe = obligations.filter((o) => o.status === "exhausted").length;
  const rest = obligations.length - failed - partial - provable - maybe;
  return [
    failed > 0 ? t.poFailed(failed) : "",
    partial > 0 ? t.poPartial(partial) : "",
    provable > 0 ? t.poProvable(provable) : "",
    maybe > 0 ? t.poMaybe(maybe) : "",
    rest > 0 ? t.poPending(rest) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function callOf(locale: Locale, title: string, args: readonly ExampleValue[], glossary: VdmGlossary): string {
  return `${title}(${args.map((a) => plainExampleValue(locale, a, glossary)).join(", ")})`;
}

function previewOf(locale: Locale, op: Extract<ExampleOperation | ExampleFunction, { readonly skipped: null }>, glossary: VdmGlossary, opTitle: string, mode: WorkbenchExamplePreview["mode"]): WorkbenchExamplePreview {
  const t = TEXT[locale];
  const columns = op.fields.map((f) => ({ id: f, title: glossary.fields.get(f)?.title ?? f }));
  const whens = caseLabels(locale, op, {
    fact: (fact) => plainExampleFact(locale, fact, glossary),
    value: (v) => plainExampleValue(locale, v, glossary),
    field: (f) => glossary.fields.get(f)?.title ?? f,
    any: t.anyCase,
  });
  const allowedCases = op.cases.map((c, ci) => {
    const whenPlain = whens[ci]!;
    const callPlain = callOf(locale, opTitle, c.args, glossary);
    const outcomes = c.outcomes.map((o) => ({
      resultPlain:
        o.result === null
          ? null
          : `${plainExampleValue(locale, o.result, glossary)}${o.fresh && o.result.kind === "token" ? t.freshMark : ""}`,
      diffs: op.fields.map((f, idx) => {
        const w = op.writes.indexOf(f);
        return {
          field: glossary.fields.get(f)?.title ?? f,
          before: plainExampleValue(locale, c.before[idx]!, glossary),
          after: w < 0 ? null : plainExampleValue(locale, o.after[w]!, glossary),
          changed: w >= 0 && !sameExampleValue(c.before[idx]!, o.after[w]!),
        };
      }),
    }));
    const noteParts = [
      c.outcomes.length === 0 ? t.noAllowedResult : "",
      c.outcomes.length + c.more > 1
        ? mode === "contract"
          ? t.contractAllowed(c.outcomes.length + c.more)
          : theoryAllowedNote(locale, c.outcomes.length, c.more, "resultExhaustive" in op ? op.resultExhaustive : true)
        : "",
      c.outcomes.some((o) => o.fresh) ? t.freshNote : "",
    ].filter(Boolean);
    return {
      whenPlain,
      callPlain,
      outcomes,
      note: noteParts.length > 0 ? noteParts.join(t.noteJoin) : null,
    };
  });
  const env = { glossary, aliases: new Map<string, string>(), resultName: op.result };
  const refusals = op.refusals.map((r) => {
    const rawClause = op.pre[r.conjunct]!;
    return {
      plainClause: plainVdmExpr(locale, rawClause, env),
      rawClause,
      counterexample: r.args === null ? null : plainExampleSituation(locale, opTitle, r.args, op.fields, r.before, glossary),
    };
  });
  const wrongs = op.wrongs.map((w) => {
    const rawClause = op.post[w.conjunct]!;
    return {
      plainClause: plainVdmExpr(locale, rawClause, env),
      rawClause,
      counterexample:
        w.args === null
          ? null
          : t.wrongOutcome(plainExampleSituation(locale, opTitle, w.args, op.fields, w.before, glossary), plainWrongOutcome(locale, op.writes, w.allowed, w.wrong, glossary)),
    };
  });
  return { mode, skipped: null, columns, allowedCases, refusals, wrongs };
}

const normalizeToken = (value: string): string => value.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");

const CRASH_STEP_RE = /crash|restart|abort|崩溃|重启|故障/i;

const LATIN_STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "that",
  "this",
  "are",
  "was",
  "not",
  "has",
  "have",
  "all",
  "any",
  "can",
  "may",
  "its",
  "via",
  "per",
]);

const CJK_STOP_BIGRAMS = new Set([
  "一个",
  "一次",
  "每次",
  "以及",
  "可以",
  "进行",
  "通过",
  "用于",
  "或者",
  "所有",
  "已经",
  "不是",
  "没有",
  "其中",
  "作为",
  "如果",
  "需要",
  "之间",
  "这个",
  "那个",
  "其他",
  "之前",
  "之后",
  "仍然",
  "不再",
  "并且",
  "同时",
  "不会",
  "不能",
  "可能",
]);

function relativeDesignPath(file: string): string {
  const norm = file.replace(/\\/g, "/");
  const subdir = /(?:^|\/)((?:structure|theory|contract|behavior|\.gen)\/.+)$/.exec(norm);
  if (subdir) return subdir[1]!;
  const designIdx = norm.lastIndexOf("/design/");
  if (designIdx >= 0) return norm.slice(designIdx + "/design/".length);
  if (norm.startsWith("/") || /^[A-Za-z]:\//.test(norm)) {
    const parts = norm.split("/").filter(Boolean);
    return parts.slice(-2).join("/");
  }
  return norm;
}

function formatDesignLocation(file: string, line: number): string {
  return `${relativeDesignPath(file)}:${line}`;
}

function normalizeLocationText(location: string): string {
  const colon = location.lastIndexOf(":");
  if (colon > 1 && /^\d+$/.test(location.slice(colon + 1))) {
    return `${relativeDesignPath(location.slice(0, colon))}:${location.slice(colon + 1)}`;
  }
  return relativeDesignPath(location);
}

function splitLatinWords(text: string): string[] {
  const separated = text.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  const matches = separated.toLowerCase().match(/[a-z][a-z0-9]{1,}/g) ?? [];
  return [...new Set(matches.filter((w) => !LATIN_STOP_WORDS.has(w)))];
}

function extractCjkBigrams(text: string): Set<string> {
  const out = new Set<string>();
  for (const run of text.match(/[\u4e00-\u9fff]{2,}/g) ?? []) {
    for (let i = 0; i < run.length - 1; i++) {
      const bg = run.slice(i, i + 2);
      if (!CJK_STOP_BIGRAMS.has(bg)) out.add(bg);
    }
  }
  return out;
}

function countOverlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let hits = 0;
  for (const item of a) {
    if (b.has(item)) hits++;
  }
  return hits;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholeTerm(haystack: string, term: string): boolean {
  if (term.length < 2) return false;
  const escaped = escapeRegExp(term);
  if (/^[a-z0-9 ]+$/i.test(term)) {
    return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, "i").test(haystack);
  }
  return haystack.toLowerCase().includes(term.toLowerCase());
}

function mentionedAfterTargetPrep(text: string, term: string): boolean {
  if (term.length < 2) return false;
  const escaped = escapeRegExp(term);
  return new RegExp(`(?:发往|发送至|发送到|写入|推送到|拉取自|向|到|给|对|经|由|请求|调用|to|into|from|via)\\s*${escaped}`, "i").test(text);
}

function specificCallersOf(structure: Structure, targetFqns: readonly string[]): Set<string> {
  if (targetFqns.length === 0) return new Set();
  const targetSet = new Set(targetFqns);
  const direct = [
    ...new Set(
      structure.relations
        .filter(
          (r) =>
            !targetSet.has(r.source) &&
            !targetFqns.some((c) => within(r.source, c)) &&
            targetFqns.some((c) => within(r.target, c)),
        )
        .map((r) => r.source),
    ),
  ];
  const raw =
    direct.length > 0
      ? direct
      : [
          ...new Set(
            structure.relations
              .filter(
                (r) =>
                  !targetSet.has(r.source) &&
                  !targetFqns.some((c) => within(r.source, c)) &&
                  targetFqns.some((c) => within(c, r.target)),
              )
              .map((r) => r.source),
          ),
        ];
  return new Set(raw.filter((fqn) => !raw.some((other) => other !== fqn && within(other, fqn))));
}

interface StaticStepContext {
  readonly stepId: string;
  readonly title: string;
  readonly description: string;
  readonly track: string;
  readonly calledContractFqns: readonly string[];
  readonly calledOpTitles: readonly string[];
  readonly isCrash: boolean;
}

interface ElementProfile {
  readonly element: C4Element;
  readonly leaf: string;
  readonly leafWords: readonly string[];
  readonly titleWords: readonly string[];
  readonly titleLower: string;
  readonly descBigrams: ReadonlySet<string>;
  readonly outgoingRelBigrams: ReadonlySet<string>;
  readonly isLeaf: boolean;
}

function buildElementProfiles(structure: Structure): readonly ElementProfile[] {
  const relBigramsBySource = new Map<string, Set<string>>();
  for (const r of structure.relations) {
    const set = relBigramsBySource.get(r.source) ?? new Set<string>();
    for (const bg of extractCjkBigrams(`${r.title ?? ""} ${r.description}`)) set.add(bg);
    relBigramsBySource.set(r.source, set);
  }
  return [...structure.elements.values()].map((element) => {
    const leaf = (element.fqn.split(".").at(-1) ?? element.fqn).toLowerCase();
    return {
      element,
      leaf,
      leafWords: splitLatinWords(leaf),
      titleWords: splitLatinWords(element.title),
      titleLower: element.title.toLowerCase(),
      descBigrams: extractCjkBigrams(`${element.title} ${element.description}`),
      outgoingRelBigrams: relBigramsBySource.get(element.fqn) ?? new Set<string>(),
      isLeaf: element.children.length === 0,
    };
  });
}

function scoreElementAsActor(
  profile: ElementProfile,
  step: StaticStepContext,
  structure: Structure,
  stepCallers: ReadonlySet<string>,
  wiringCallers: ReadonlySet<string>,
  wiringContractFqns: ReadonlySet<string>,
  trackPreferredFqn: string | null,
): number {
  const fqn = profile.element.fqn;
  if (step.calledContractFqns.includes(fqn)) return -1000;

  let score = 0;
  const idWords = splitLatinWords(step.stepId);
  const idWordSet = new Set(idWords);
  const titleWords = splitLatinWords(step.title);
  const opText = step.calledOpTitles.join(" ");
  const stepText = `${step.title} ${step.description} ${opText}`;
  const strippedDesc = stripReqPrefix(step.description);
  const subjectClause = strippedDesc.split(/[，,；;。]/)[0] ?? "";
  const subjectBigrams = extractCjkBigrams(`${subjectClause} ${opText}`);
  const stepBigrams = extractCjkBigrams(stepText);
  const trackHead = step.track.split(/[：:]/)[0]?.trim() ?? "";
  const trackBigrams = extractCjkBigrams(step.track);

  if (profile.leaf.length >= 3 && idWordSet.has(profile.leaf)) {
    score += 65;
  } else if (profile.leafWords.length > 0) {
    const leafHits = profile.leafWords.filter((w) => w.length >= 3 && idWordSet.has(w)).length;
    if (leafHits > 0) score += leafHits * 26;
  }

  const titleOverlap = profile.titleWords.filter((w) => w.length >= 3 && (idWordSet.has(w) || titleWords.includes(w))).length;
  if (titleOverlap > 0) score += titleOverlap * 20;

  if (profile.titleLower.length >= 3) {
    if (containsWholeTerm(trackHead, profile.element.title) || containsWholeTerm(trackHead, profile.leaf)) {
      score += 55;
    } else if (containsWholeTerm(step.track, profile.element.title)) {
      score += 18;
    }
    if (containsWholeTerm(step.title, profile.element.title)) {
      score += 40;
    } else if (containsWholeTerm(step.description, profile.element.title)) {
      score += mentionedAfterTargetPrep(step.description, profile.element.title) ? -10 : 14;
    }
  }

  if (step.calledContractFqns.length > 0) {
    if (stepCallers.has(fqn)) {
      score += stepCallers.size === 1 ? 55 : 35;
      const hasReturnEdge = structure.relations.some(
        (r) =>
          step.calledContractFqns.some((c) => within(r.source, c)) &&
          r.target === fqn,
      );
      if (hasReturnEdge) score += 10;
      const directRels = structure.relations.filter(
        (r) =>
          r.source === fqn &&
          step.calledContractFqns.some((c) => within(r.target, c) || within(c, r.target)),
      );
      let relScore = 0;
      for (const r of directRels) {
        const rBigrams = extractCjkBigrams(`${r.title ?? ""} ${r.description}`);
        relScore += countOverlap(subjectBigrams, rBigrams) * 14;
        relScore += countOverlap(stepBigrams, rBigrams) * 6;
        relScore += countOverlap(trackBigrams, rBigrams) * 4;
      }
      score += Math.min(54, relScore);
    } else if (wiringContractFqns.has(fqn)) {
      score -= 25;
    }
  } else {
    if (wiringCallers.has(fqn)) score += 12;
    if (wiringContractFqns.has(fqn)) score -= 18;
  }

  score += Math.min(20, countOverlap(subjectBigrams, profile.descBigrams) * 7);
  score += Math.min(20, countOverlap(stepBigrams, profile.descBigrams) * 4);
  score += Math.min(16, countOverlap(trackBigrams, profile.descBigrams) * 3);
  score += Math.min(20, countOverlap(stepBigrams, profile.outgoingRelBigrams) * 5);
  score += Math.min(10, countOverlap(trackBigrams, profile.outgoingRelBigrams) * 2);

  if (trackPreferredFqn === fqn) score += 22;
  if (profile.isLeaf) score += 6;
  if (profile.element.kind === "store") score -= 20;

  return score;
}

function inferStaticStepTarget(
  actorFqn: string,
  step: StaticStepContext,
  structure: Structure,
  profilesByFqn: ReadonlyMap<string, ElementProfile>,
): { readonly target: C4Element; readonly relationTitle: string | null } | null {
  if (step.isCrash) return null;
  const outgoing = structure.relations.filter((r) => r.source === actorFqn && r.target !== actorFqn);
  if (outgoing.length === 0) return null;

  const idWords = new Set(splitLatinWords(step.stepId));
  const stepText = `${step.title} ${step.description}`;
  const stepBigrams = extractCjkBigrams(stepText);
  const trackBigrams = extractCjkBigrams(step.track);

  let best: { readonly target: C4Element; readonly relationTitle: string | null; readonly score: number } | null = null;
  for (const r of outgoing) {
    const profile = profilesByFqn.get(r.target);
    if (!profile) continue;
    let score = 0;
    if (profile.titleLower.length >= 3) {
      if (mentionedAfterTargetPrep(stepText, profile.element.title)) score += 55;
      else if (containsWholeTerm(stepText, profile.element.title)) score += 42;
      else if (containsWholeTerm(step.track, profile.element.title)) score += 18;
    }
    if (profile.leaf.length >= 3 && idWords.has(profile.leaf)) score += 45;
    const titleWordHits = profile.titleWords.filter((w) => w.length >= 3 && idWords.has(w)).length;
    score += titleWordHits * 18;

    const relBigrams = extractCjkBigrams(`${r.title ?? ""} ${r.description}`);
    score += Math.min(36, countOverlap(stepBigrams, relBigrams) * 12);
    score += Math.min(16, countOverlap(trackBigrams, relBigrams) * 5);
    score += Math.min(20, countOverlap(stepBigrams, profile.descBigrams) * 5);
    if (profile.isLeaf) score += 3;

    if (score >= 22 && (best === null || score > best.score)) {
      best = { target: profile.element, relationTitle: r.title, score };
    }
  }
  return best === null ? null : { target: best.target, relationTitle: best.relationTitle };
}

function isHeuristicCrashStep(
  stepId: string,
  title: string,
  description: string,
  track: string,
  hasContractCalls: boolean,
): boolean {
  if (CRASH_STEP_RE.test(stepId) || CRASH_STEP_RE.test(title)) return true;
  if (!hasContractCalls && (CRASH_STEP_RE.test(track) || CRASH_STEP_RE.test(description))) return true;
  return false;
}

function resolveParticipantFqn(
  participant: Participant,
  structure: Structure,
  calledContractFqns: readonly string[],
): string | null {
  if (structure.elements.has(participant.id)) return participant.id;
  const allElements = [...structure.elements.values()];
  const idLower = participant.id.toLowerCase();
  const nameLower = participant.name.toLowerCase();
  const idNorm = normalizeToken(participant.id);
  const nameNorm = normalizeToken(participant.name);

  const byModuleName = allElements.filter((e) => moduleNameOf(e.fqn).toLowerCase() === idLower);
  if (byModuleName.length === 1) return byModuleName[0]!.fqn;

  const byLeaf = allElements.filter((e) => (e.fqn.split(".").at(-1) ?? "").toLowerCase() === idLower);
  if (byLeaf.length === 1) return byLeaf[0]!.fqn;
  if (byLeaf.length > 1) {
    const connected = byLeaf.filter((cand) =>
      structure.relations.some(
        (r) =>
          (within(r.source, cand.fqn) && calledContractFqns.some((c) => within(r.target, c) || within(c, r.target))) ||
          calledContractFqns.some((c) => structure.elements.get(c)?.parent === cand.parent),
      ),
    );
    if (connected.length === 1) return connected[0]!.fqn;
  }

  const byTitle = allElements.filter(
    (e) =>
      e.title.toLowerCase() === nameLower ||
      e.title.toLowerCase() === idLower ||
      (idNorm !== "" && normalizeToken(e.title) === idNorm) ||
      (nameNorm !== "" && normalizeToken(e.title) === nameNorm),
  );
  if (byTitle.length === 1) return byTitle[0]!.fqn;

  const calledSet = new Set(calledContractFqns);
  if (calledContractFqns.length > 0) {
    const directCallers = [
      ...new Set(
        structure.relations
          .filter(
            (r) =>
              !calledSet.has(r.source) &&
              calledContractFqns.some((c) => within(r.target, c) || within(c, r.target)),
          )
          .map((r) => r.source),
      ),
    ];
    const specificCallers = directCallers.filter(
      (fqn) => !directCallers.some((other) => other !== fqn && within(other, fqn)),
    );
    if (specificCallers.length === 1) return specificCallers[0]!;
    const actorHint = /^(customer|user|operator|client|buyer|admin|actor|member|owner)$/.test(idLower);
    if (actorHint) {
      const actorCallers = specificCallers.filter((fqn) => structure.elements.get(fqn)?.kind === "actor");
      if (actorCallers.length === 1) return actorCallers[0]!;
      const allActors = allElements.filter((e) => e.kind === "actor");
      if (allActors.length === 1) return allActors[0]!.fqn;
    }
  }

  return null;
}

function chooseRecommendedView(orderedViews: readonly C4View[], participatingFqns: readonly string[]): string | null {
  const elementViews = orderedViews.filter((v) => v.type === "element");
  if (elementViews.length === 0) return null;
  if (participatingFqns.length === 0) return elementViews[0]!.id;
  let bestView: C4View = elementViews[0]!;
  let bestScore = -1;
  for (const view of elementViews) {
    let exactCount = 0;
    const coveredNodes = new Set<string>();
    for (const fqn of participatingFqns) {
      if (view.nodes.includes(fqn)) {
        exactCount++;
        coveredNodes.add(fqn);
        continue;
      }
      const ancestor = view.nodes
        .filter((n) => within(fqn, n))
        .sort((a, b) => b.length - a.length)[0];
      if (ancestor !== undefined) coveredNodes.add(ancestor);
    }
    const depthBonus = view.viewOf === null ? 0 : view.viewOf.split(".").length;
    const score = exactCount * 12 + coveredNodes.size * 4 + (coveredNodes.size >= 2 ? 3 : 0) + depthBonus;
    if (score > bestScore) {
      bestScore = score;
      bestView = view;
    }
  }
  return bestView.id;
}

function hostDeploymentInfo(
  placement: Extract<C4DeploymentPlacement, { readonly kind: "instance" }>,
  viewPlacements: readonly C4DeploymentPlacement[],
  allDeployments: ReadonlyMap<string, C4DeploymentPlacement>,
): { readonly hostTitle: string | null; readonly untrusted: boolean } {
  const localMap = new Map(viewPlacements.map((p) => [p.id, p]));
  const titles: string[] = [];
  let untrusted = placement.tags.includes("untrusted");
  let current = placement.parent;
  while (current !== null) {
    const node = localMap.get(current) ?? allDeployments.get(current);
    if (!node) break;
    if (node.kind === "node") {
      titles.unshift(node.title);
      if (node.tags.includes("untrusted")) untrusted = true;
    }
    current = node.parent;
  }
  return {
    hostTitle: titles.length > 0 ? titles.join(" / ") : null,
    untrusted,
  };
}

function homeViewOf(orderedViews: readonly C4View[], structure: Structure, fqn: string): string | null {
  const parent = structure.elements.get(fqn)?.parent ?? null;
  const showing = orderedViews.filter((v) => v.type === "element" && v.viewOf !== fqn && v.nodes.includes(fqn));
  const depth = (v: C4View): number => (v.viewOf === null ? 0 : v.viewOf.split(".").length);
  const best =
    showing.find((v) => v.viewOf === parent) ??
    showing.reduce<C4View | null>((a, v) => (a === null || depth(v) > depth(a) ? v : a), null);
  return best?.id ?? null;
}

function diagnosticTouchesElement(d: Diagnostic, fqn: string, wiringModules: readonly string[]): boolean {
  const s = d.subject;
  switch (s.kind) {
    case "element":
      return within(s.fqn, fqn);
    case "elements":
      return s.fqns.some((x) => within(x, fqn));
    case "behavior":
      return s.fqns.some((x) => within(x, fqn)) || wiringModules.includes(s.module);
    case "theory":
      return s.fqns.some((x) => within(x, fqn));
    case "relation":
      return within(s.source, fqn) || within(s.target, fqn);
    case "view":
    case "global":
      return false;
    default:
      return assertNever(s);
  }
}

export function buildWorkbenchModel(input: WorkbenchModelInput): WorkbenchModel {
  const { locale, structure, vdmProject, owner, explored, examples, vdmGlossaries, quoteScope, wirings, diagnostics } = input;
  const t = TEXT[locale];
  const theoryModules = input.theoryModules ?? new Set<string>();
  const orderedViews = orderViews(structure.views);
  const moduleOfFqn = new Map<string, string>([...owner].map(([mod, fqn]) => [fqn, mod]));
  const rawCoverage = input.explain?.coverage ?? EMPTY_COVERAGE;
  const coverage: ExplainCoverageSummary = {
    ...rawCoverage,
    items: rawCoverage.items.map((item) => ({
      ...item,
      location: item.location !== null ? normalizeLocationText(item.location) : null,
    })),
  };
  const coverageIndex = new Map<string, ExplainStatus>(
    coverage.items.map((item) => [`${item.carrier}:${item.module}:${item.key}`, item.status]),
  );
  const explainStatusOf = (carrier: "vdm" | "quint", moduleName: string, key: string): ExplainStatus =>
    input.explain?.itemStatus.get(`${carrier}:${moduleName}:${key}`) ??
    input.explain?.itemStatus.get(`${moduleName}:${key}`) ??
    coverageIndex.get(`${carrier}:${moduleName}:${key}`) ??
    "missing";
  const effectiveItemStatus = input.explain?.itemStatus ?? coverageIndex;
  const authoredGherkinMap = input.explain?.authoredGherkin ?? new Map<string, AuthoredGherkinFeature>();

  const vdmModules = vdmProject.modules
    .filter((m) => owner.has(m.name) || theoryModules.has(m.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  const glossaryByModule = new Map<string, VdmGlossary>(
    vdmModules.map((m) => {
      const existing = vdmGlossaries.get(m.name);
      if (existing) return [m.name, existing] as const;
      const fqn = owner.get(m.name);
      const title = fqn !== undefined ? (structure.elements.get(fqn)?.title ?? null) : null;
      return [m.name, extractVdmGlossary(m, title)] as const;
    }),
  );

  const contractNames = new Map<string, string>([...glossaryByModule].map(([k, g]) => [k, g.moduleTitle]));
  const contractOps = new Map<string, string>();
  const globalFieldLabels = new Map<string, string>();
  for (const [mod, g] of glossaryByModule) {
    for (const [op, info] of g.callables) contractOps.set(`${mod}.${op}`, info.title);
    for (const [field, info] of g.fields) {
      if (!globalFieldLabels.has(field)) globalFieldLabels.set(field, info.title);
    }
  }

  const moduleKindOf = (name: string): "contract" | "theory" =>
    !owner.has(name) && theoryModules.has(name) ? "theory" : "contract";

  const importedByMap = new Map<string, { readonly module: string; readonly title: string; readonly names: readonly string[]; readonly kind: "contract" | "theory" }[]>();
  for (const m of vdmModules) {
    const kind = moduleKindOf(m.name);
    for (const imp of m.imports) {
      const names = imp.items.map((item) => (item.kind === "all" ? "all" : item.name));
      const list = importedByMap.get(imp.module) ?? [];
      list.push({
        module: m.name,
        title: contractNames.get(m.name) ?? m.name,
        names,
        kind,
      });
      importedByMap.set(imp.module, list);
    }
  }

  const exampleByModule = new Map<string, ExampleModule>(examples.map((e) => [e.name, e]));

  const contractsRecord: Record<string, WorkbenchContract> = {};
  for (const m of vdmModules) {
    const isTheory = moduleKindOf(m.name) === "theory";
    const fqn = isTheory ? null : owner.get(m.name)!;
    const elementTitle = fqn !== null ? (structure.elements.get(fqn)?.title ?? fqn) : t.theoryElement;
    const glossary = glossaryByModule.get(m.name)!;
    const box = projectBox(m, explored, isTheory ? "theory" : undefined);
    const types = projectTypes(vdmProject, m.name, explored, isTheory ? "theory" : undefined);
    const access = isTheory ? null : projectAccess(m);
    const modPOs = explored.obligations
      .filter((o) => o.module === m.name)
      .sort((a, b) => a.number - b.number)
      .map((o) => toWorkbenchPO(t, o));
    const poFor = (name: string): WorkbenchPO[] =>
      modPOs.filter((o) => o.name.split(";")[0]!.trim() === name);

    const rawExample = exampleByModule.get(m.name);
    const stateDef = m.definitions.find((d) => d.category === "state");
    const callableMap = new Map(
      m.definitions.flatMap((d) =>
        d.category === "operation" || d.category === "function" ? [[d.name, d] as const] : [],
      ),
    );

    let state: WorkbenchContract["state"] = null;
    if (box.state !== null && stateDef?.category === "state") {
      const aliases =
        stateDef.inv !== null
          ? extractStateBinderAliases(
              stateDef.inv.pattern,
              stateDef.fields.map((f) => f.name),
            )
          : new Map<string, string>();
      const stateEnv = { glossary, aliases, resultName: null };
      const fields: WorkbenchContractField[] = stateDef.fields.map((f) => {
        const info = glossary.fields.get(f.name);
        return {
          name: f.name,
          title: info?.title ?? f.name,
          plainType: plainVdmType(locale, f.type, glossary),
          rawType: vdmTypeName(f.type),
          description: info?.description ?? "",
          explainStatus: explainStatusOf("vdm", m.name, `field:${f.name}`),
        };
      });
      const invPlain = stateDef.inv !== null ? plainVdmClauses(locale, stateDef.inv.expression, stateEnv) : [];
      const invCounterexamples =
        rawExample !== undefined && rawExample.skipped === null
          ? rawExample.inv.map((c) => ({
              plainClause: plainVdmExpr(locale, c.text, stateEnv),
              rawClause: c.text,
              counterexample:
                c.state === null
                  ? null
                  : rawExample.fields
                      .map((f, i) => `${glossary.fields.get(f)?.title ?? f} = ${plainExampleValue(locale, c.state![i]!, glossary)}`)
                      .join(t.stateJoin),
            }))
          : [];
      state = {
        name: stateDef.name,
        title: glossary.stateTitle ?? stateDef.name,
        description: glossary.stateDescription,
        explainStatus: explainStatusOf("vdm", m.name, `state:${stateDef.name}`),
        invExplainStatus: stateDef.inv !== null ? explainStatusOf("vdm", m.name, "inv:state") : "fresh",
        ...(glossary.stateInv?.title ? { invTitle: glossary.stateInv.title } : {}),
        ...(glossary.stateInv?.description ? { invDescription: glossary.stateInv.description } : {}),
        fields,
        invPlain,
        invRaw: box.state.inv?.text ?? null,
        invSample: box.state.inv?.sample ?? null,
        initRaw: box.state.init ? (box.state.init.value ?? box.state.init.clause) : null,
        obligations: poFor(stateDef.name),
        invCounterexamples,
      };
    }

    const operations: WorkbenchContractOp[] = box.ports.map((port) => {
      const def = callableMap.get(port.name);
      const info = glossary.callables.get(port.name);
      const opTitle = info?.title ?? port.name;
      const paramText = def
        ? def.params
            .map((p) => {
              const typeText = plainVdmType(locale, p.type, glossary);
              return p.name !== null ? `${typeText} ${p.name}` : typeText;
            })
            .join(t.paramJoin)
        : port.inputs.join(t.paramJoin);
      const retText = def ? plainVdmType(locale, def.result.type, glossary) : port.output;
      const tpSuffix = formatTypeParams(port.typeParams);
      const signaturePlain = `${port.name}${tpSuffix}(${paramText || t.noParams})${def?.result.type.kind === "void" ? "" : ` → ${retText}`}`;
      const signatureRaw = `${port.name}${tpSuffix}: ${port.inputs.join(" * ") || "()"} ${port.kind === "operation" ? "==>" : "->"} ${port.output}`;
      const isLaw = isTheory && port.kind === "function" && port.name.startsWith("law_") && def?.result.type.kind === "bool" && port.post !== null;
      const env = { glossary, aliases: new Map<string, string>(), resultName: def?.result.name ?? null };
      const prePlain = port.pre !== null ? plainVdmClauses(locale, port.pre.text, env) : [];
      const postPlain = port.post !== null ? plainVdmClauses(locale, port.post.text, env) : [];
      const rdList = port.ext?.rd ?? def?.reads ?? [];
      const wrList = port.ext?.wr ?? def?.writes ?? [];
      const exOp =
        !isTheory && rawExample !== undefined && rawExample.skipped === null
          ? rawExample.operations.find((o) => o.name === port.name)
          : undefined;
      const exFn = isTheory && !isLaw ? rawExample?.functions.find((f) => f.name === port.name) : undefined;
      return {
        name: port.name,
        kind: port.kind,
        ...(port.typeParams && port.typeParams.length > 0 ? { typeParams: port.typeParams } : {}),
        ...(isLaw ? { isLaw: true } : {}),
        title: opTitle,
        description: info?.description ?? "",
        explainStatus: explainStatusOf("vdm", m.name, `${port.kind === "operation" ? "op" : "fn"}:${port.name}`),
        signaturePlain,
        signatureRaw,
        reads: rdList.map((id) => ({ id, title: glossary.fields.get(id)?.title ?? id })),
        writes: wrList.map((id) => ({ id, title: glossary.fields.get(id)?.title ?? id })),
        prePlain,
        preRaw: port.pre?.text ?? null,
        preSample: port.pre?.sample ?? null,
        postPlain,
        postRaw: port.post?.text ?? null,
        postSample: port.post?.sample ?? null,
        obligations: poFor(port.name),
        examples: exOp !== undefined
          ? exOp.skipped !== null ? null : previewOf(locale, exOp, glossary, opTitle, "contract")
          : exFn === undefined ? null
          : exFn.skipped !== null ? { mode: "implicit", skipped: exampleSkipText(locale, exFn.skipped), columns: [], allowedCases: [], refusals: [], wrongs: [] }
          : {
              ...previewOf(locale, exFn, glossary, opTitle, exFn.kind),
              coverage: coverageOf(locale, exFn.limits.length === 0, exFn.errored === null ? null : { count: exFn.errored.count, call: callOf(locale, opTitle, exFn.errored.args, glossary) }),
            },
      };
    });

    const values = m.definitions.flatMap((d) =>
      d.category === "value"
        ? d.names.map((name) => {
            const title = glossary.values.get(name)?.title;
            return {
              name,
              ...(title !== undefined && title !== "" ? { title } : {}),
              plainType: plainVdmType(locale, d.type, glossary),
              rawType: vdmTypeName(d.type),
            };
          })
        : [],
    );

    const rawLines: string[] = [];
    if (isTheory) {
      const ownTypes = types.nodes.filter((n) => n.module === m.name && n.category === "type");
      if (ownTypes.length > 0) {
        rawLines.push("types");
        for (const n of ownTypes) {
          if (n.shape.kind === "record") {
            rawLines.push(`  ${n.name} :: ${n.shape.fields.map((f) => `${f.name} : ${f.type}`).join(" ")}`);
          } else if (n.shape.kind === "union") {
            rawLines.push(`  ${n.name} = ${n.shape.alternatives.join(" | ")}`);
          } else if (n.shape.kind === "quote") {
            rawLines.push(`  ${n.name} = ${n.shape.value}`);
          } else {
            rawLines.push(`  ${n.name} = ${n.shape.type}`);
          }
          if (n.inv) rawLines.push(`    inv ${n.inv.text}`);
        }
      }
      if (values.length > 0) {
        if (rawLines.length > 0) rawLines.push("");
        rawLines.push("values");
        for (const v of values) rawLines.push(`  ${v.name} : ${v.rawType}`);
      }
    }
    if (box.state !== null) {
      rawLines.push(`state ${box.state.name} (${poTextSummary(t, poFor(box.state.name))}):`);
      for (const f of box.state.fields) rawLines.push(`  ${f}`);
      if (box.state.inv) rawLines.push(`  inv ${box.state.inv.text}`);
      if (box.state.init) rawLines.push(`  init ${box.state.init.value ?? box.state.init.clause}`);
    }
    for (const p of box.ports) {
      rawLines.push("");
      rawLines.push(
        `${p.name}${formatTypeParams(p.typeParams)}: ${p.inputs.join(" * ") || "()"} ${p.kind === "operation" ? "==>" : "->"} ${p.output} (${poTextSummary(t, poFor(p.name))})`,
      );
      if (p.ext) rawLines.push(`  ext rd ${p.ext.rd.join(", ") || "—"} | wr ${p.ext.wr.join(", ") || "—"}`);
      if (p.pre) rawLines.push(`  pre ${p.pre.text}`);
      if (p.post) rawLines.push(`  post ${p.post.text}`);
    }

    const baseContract: Omit<WorkbenchContract, "gherkin"> = {
      kind: isTheory ? "theory" : "contract",
      module: m.name,
      title: glossary.moduleTitle,
      summary: glossary.moduleSummary,
      blocked: input.blocked?.has(m.name) === true ? t.blocked(input.blocked.get(m.name)!) : null,
      explainStatus: explainStatusOf("vdm", m.name, "module"),
      elementFqn: fqn,
      elementTitle,
      homeViewId: fqn !== null ? homeViewOf(orderedViews, structure, fqn) : null,
      tier: fqn !== null ? tierOf(structure, fqn) : "theory",
      imports: m.imports.map((imp) => ({
        module: imp.module,
        title: contractNames.get(imp.module) ?? imp.module,
        names: imp.items.map((it) => (it.kind === "all" ? "all" : it.name)),
        kind: moduleKindOf(imp.module),
      })),
      importedBy: importedByMap.get(m.name) ?? [],
      state,
      operations,
      ...(values.length > 0 ? { values } : {}),
      obligations: modPOs,
      types,
      access,
      rawSummary: rawLines.join("\n").trim(),
    };
    const authoredVdmGherkin = authoredGherkinMap.get(`vdm:${m.name}`);
    const gherkin = authoredVdmGherkin !== undefined
      ? resolveAuthoredGherkin(authoredVdmGherkin, {
          carrier: "vdm",
          kindTag: isTheory ? "theory" : "contract",
          moduleName: m.name,
          status: explainStatusOf("vdm", m.name, "gherkin"),
          itemStatus: effectiveItemStatus,
        })
      : isTheory
        ? deriveTheoryGherkin(locale, baseContract)
        : deriveContractGherkin(locale, baseContract);
    contractsRecord[m.name] = { ...baseContract, gherkin };
  }

  const elementProfiles = buildElementProfiles(structure);
  const profilesByFqn = new Map(elementProfiles.map((p) => [p.element.fqn, p] as const));

  const wiringsRecord: Record<string, WorkbenchWiring> = {};
  const directWiringsByFqn = new Map<string, Set<string>>();
  const addFqnWiring = (fqn: string, mod: string): void => {
    const set = directWiringsByFqn.get(fqn) ?? new Set<string>();
    set.add(mod);
    directWiringsByFqn.set(fqn, set);
  };

  for (const w of [...wirings].sort((a, b) => a.module.name.localeCompare(b.module.name))) {
    const { module: mod, composition, properties, participants, glossary, traces, simulated, falsifiedSafety, reachedTargets } = w;
    const participantTitleOf = (p: Participant): string => glossary.participants.get(p.id)?.title ?? p.name;
    const actorByStep = new Map<string, Participant>();
    for (const p of participants) {
      for (const a of p.actions) actorByStep.set(a, p);
    }
    const runVars = new Set(participants.flatMap((p) => (p.run === null ? [] : [p.run])));
    const crashStepSet = new Set(
      composition.edges.flatMap((e) => ((e.kind === "put" || e.kind === "update") && runVars.has(e.wire) ? [e.step] : [])),
    );
    const callsByStep = new Map<
      string,
      { readonly kind: "call" | "read"; readonly contract: string; readonly ops: readonly string[] }[]
    >();
    const addCall = (
      step: string,
      entry: { readonly kind: "call" | "read"; readonly contract: string; readonly ops: readonly string[] },
    ): void => {
      callsByStep.set(step, [...(callsByStep.get(step) ?? []), entry]);
    };
    for (const e of composition.edges) {
      if (e.kind === "call") addCall(e.step, { kind: "call", contract: e.contract, ops: e.operations });
      else if (e.kind === "read") addCall(e.step, { kind: "read", contract: e.contract, ops: [] });
    }

    const participantFqnById = new Map<string, string | null>();
    for (const p of participants) {
      const calledContracts = [
        ...new Set(
          p.actions.flatMap((a) => (callsByStep.get(a) ?? []).map((c) => owner.get(c.contract)).filter((x): x is string => x !== undefined)),
        ),
      ];
      participantFqnById.set(p.id, resolveParticipantFqn(p, structure, calledContracts));
    }

    const contractList = [
      ...new Set([
        ...composition.nodes.flatMap((n) => (n.kind === "contract" ? [n.id] : [])),
        ...composition.edges.flatMap((e) => (e.kind === "call" || e.kind === "read" ? [e.contract] : [])),
      ]),
    ]
      .sort()
      .map((c) => ({
        module: c,
        title: contractNames.get(c) ?? c,
        elementFqn: owner.get(c) ?? null,
      }));

    const lineOf = new Map(mod.decls.filter((d) => d.kind === "action").map((d) => [d.name, d.at?.line ?? 0] as const));
    const allSteps = composition.nodes
      .flatMap((n) => (n.kind === "step" ? [n.id] : []))
      .sort((a, b) => (lineOf.get(a) ?? 0) - (lineOf.get(b) ?? 0) || a.localeCompare(b));

    if (participants.length === 0 || crashStepSet.size === 0) {
      for (const stepId of allSteps) {
        const meta = glossary.actions.get(stepId);
        const actor = actorByStep.get(stepId);
        const rawTrack = meta?.section ?? (actor ? participantTitleOf(actor) : TRACK_HINT.business);
        const hasContractCalls = (callsByStep.get(stepId) ?? []).length > 0;
        if (isHeuristicCrashStep(stepId, meta?.title ?? stepId, meta?.description ?? "", rawTrack, hasContractCalls)) {
          crashStepSet.add(stepId);
        }
      }
    }

    const wiringContractFqns = new Set(contractList.flatMap((c) => (c.elementFqn !== null ? [c.elementFqn] : [])));
    const wiringCallers = specificCallersOf(structure, [...wiringContractFqns]);

    const stepContextOf = (stepId: string, trackName: string, isCrash: boolean): StaticStepContext => {
      const meta = glossary.actions.get(stepId);
      const rawStepCalls = callsByStep.get(stepId) ?? [];
      const calledContractFqns = [
        ...new Set(
          rawStepCalls
            .map((c) => owner.get(c.contract))
            .filter((x): x is string => x !== undefined),
        ),
      ];
      const calledOpTitles = rawStepCalls.flatMap((c) =>
        c.ops.map((opId) => contractOps.get(`${c.contract}.${opId}`) ?? opId),
      );
      return {
        stepId,
        title: meta?.title ?? stepId,
        description: meta?.description ?? "",
        track: trackName,
        calledContractFqns,
        calledOpTitles,
        isCrash,
      };
    };

    const pickBestActor = (
      ctx: StaticStepContext,
      trackPreferredFqn: string | null,
    ): { readonly fqn: string; readonly score: number } | null => {
      const stepCallers = specificCallersOf(structure, ctx.calledContractFqns);
      let best: { readonly fqn: string; readonly score: number } | null = null;
      for (const profile of elementProfiles) {
        const score = scoreElementAsActor(
          profile,
          ctx,
          structure,
          stepCallers,
          wiringCallers,
          wiringContractFqns,
          trackPreferredFqn,
        );
        if (best === null || score > best.score) {
          best = { fqn: profile.element.fqn, score };
        }
      }
      return best !== null && best.score >= 16 ? best : null;
    };

    const normalSteps = allSteps.filter((s) => !crashStepSet.has(s));
    const trackGroups = new Map<string, { readonly title: string; readonly steps: readonly string[] }>();
    for (const s of normalSteps) {
      const meta = glossary.actions.get(s);
      const actor = actorByStep.get(s);
      const authored = meta?.section ?? (actor ? participantTitleOf(actor) : null);
      const hint = authored ?? TRACK_HINT.business;
      const group = trackGroups.get(hint);
      trackGroups.set(hint, { title: group?.title ?? authored ?? t.businessTrack, steps: [...(group?.steps ?? []), s] });
    }

    const trackDominantActor = new Map<string, string | null>();
    const wiringActorVotes = new Map<string, number>();
    for (const [trackHint, { steps: stepIds }] of trackGroups) {
      const votes = new Map<string, number>();
      for (const stepId of stepIds) {
        if (actorByStep.has(stepId)) continue;
        const ctx = stepContextOf(stepId, trackHint, false);
        const picked = pickBestActor(ctx, null);
        if (picked !== null && (ctx.calledContractFqns.length > 0 || picked.score >= 30)) {
          votes.set(picked.fqn, (votes.get(picked.fqn) ?? 0) + picked.score);
          wiringActorVotes.set(picked.fqn, (wiringActorVotes.get(picked.fqn) ?? 0) + picked.score);
        }
      }
      const winner = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      trackDominantActor.set(trackHint, winner);
    }
    const wiringDominantActor = [...wiringActorVotes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    const toWiringStep = (stepId: string, index: number, trackHint: string, trackTitle: string, isCrash: boolean): WorkbenchWiringStep => {
      const actor = actorByStep.get(stepId) ?? null;
      const meta = glossary.actions.get(stepId);
      const rawCalls = callsByStep.get(stepId) ?? [];
      const calls = rawCalls.map((c) => ({
        kind: c.kind,
        contract: c.contract,
        contractTitle: contractNames.get(c.contract) ?? c.contract,
        elementFqn: owner.get(c.contract) ?? null,
        operations: c.ops.map((opId) => ({
          id: opId,
          title: contractOps.get(`${c.contract}.${opId}`) ?? opId,
        })),
      }));

      let actorName: string | null = actor ? participantTitleOf(actor) : null;
      let actorElementFqn: string | null = actor ? (participantFqnById.get(actor.id) ?? null) : null;
      const ctx = stepContextOf(stepId, trackHint, isCrash);
      if (actor === null) {
        const preferred = isCrash
          ? wiringDominantActor
          : ctx.calledContractFqns.length === 0
            ? (trackDominantActor.get(trackHint) ?? null)
            : null;
        const inferred = pickBestActor(ctx, preferred);
        if (inferred !== null) {
          actorElementFqn = inferred.fqn;
          actorName = structure.elements.get(inferred.fqn)?.title ?? inferred.fqn;
        }
      }

      if (calls.length === 0 && actorElementFqn !== null && !isCrash) {
        const inferredTarget = inferStaticStepTarget(actorElementFqn, ctx, structure, profilesByFqn);
        if (inferredTarget !== null) {
          const targetFqn = inferredTarget.target.fqn;
          const targetMod = moduleOfFqn.get(targetFqn) ?? targetFqn;
          const opLabel = inferredTarget.relationTitle ?? (meta?.title ?? stepId);
          calls.push({
            kind: "call",
            contract: targetMod,
            contractTitle: inferredTarget.target.title,
            elementFqn: targetFqn,
            operations: [{ id: stepId, title: opLabel }],
          });
        }
      }

      return {
        id: stepId,
        seq: String(index + 1).padStart(2, "0"),
        title: meta?.title ?? stepId,
        description: meta?.description ?? "",
        explainStatus: explainStatusOf("quint", mod.name, `action:${stepId}`),
        track: trackTitle,
        isCrash,
        actorId: actor?.id ?? null,
        actorName,
        actorElementFqn,
        calls,
      };
    };

    const tracks = [...trackGroups.entries()].map(([hint, group]) => ({
      title: group.title,
      steps: group.steps.map((id, i) => toWiringStep(id, i, hint, group.title, false)),
    }));
    const crashSteps = allSteps
      .filter((s) => crashStepSet.has(s))
      .map((id, i) => toWiringStep(id, i, TRACK_HINT.fault, t.faultTrack, true));

    const participatingSet = new Set<string>();
    for (const c of contractList) {
      if (c.elementFqn !== null) {
        participatingSet.add(c.elementFqn);
        addFqnWiring(c.elementFqn, mod.name);
      }
    }
    for (const p of participants) {
      const fqn = participantFqnById.get(p.id) ?? null;
      if (fqn !== null) {
        participatingSet.add(fqn);
        addFqnWiring(fqn, mod.name);
      }
    }
    for (const st of [...tracks.flatMap((tr) => tr.steps), ...crashSteps]) {
      if (st.actorElementFqn !== null) {
        participatingSet.add(st.actorElementFqn);
        addFqnWiring(st.actorElementFqn, mod.name);
      }
      for (const c of st.calls) {
        if (c.elementFqn !== null) {
          participatingSet.add(c.elementFqn);
          addFqnWiring(c.elementFqn, mod.name);
        }
      }
    }
    const participatingFqns = [...participatingSet].sort();

    const falsifiedSet = new Set(falsifiedSafety);
    const safetyCards = properties.conjuncts.length > 0 ? properties.conjuncts : properties.safety !== null ? [properties.safety] : [];
    const safety = safetyCards.map((c, idx) => {
      const info = glossary.properties.get(c.name);
      const title = info?.title && info.title !== c.name ? info.title : t.safetyTitle(idx + 1, c.name);
      const description = info?.description || c.comment.join(" ") || t.safetyDefault;
      const bad = simulated && (falsifiedSet.has(c.name) || falsifiedSet.has("safety"));
      const status: "passed" | "failed" | "pending" = !simulated ? "pending" : bad ? "failed" : "passed";
      return {
        id: c.name,
        title,
        description,
        rawFormula: c.text,
        status,
        explainStatus: explainStatusOf("quint", mod.name, `property:${c.name}`),
        violationDiagramId: status === "failed" ? `trace:${mod.name}:violation` : null,
      };
    });

    const targets = properties.targets.map((t) => {
      const info = glossary.properties.get(t.name);
      const title = info?.title && info.title !== t.name ? info.title : (t.comment[0] ?? t.name);
      const description = info?.description || t.comment.join(" ");
      const status: "reached" | "missed" | "pending" = !simulated ? "pending" : reachedTargets.has(t.name) ? "reached" : "missed";
      return {
        id: t.name,
        title,
        description,
        rawFormula: t.text,
        maxSteps: t.maxSteps,
        status,
        explainStatus: explainStatusOf("quint", mod.name, `target:${t.name}`),
        traceDiagramId: status === "reached" ? `trace:${mod.name}:${t.name}` : null,
      };
    });

    const localFieldLabels = new Map(globalFieldLabels);
    for (const decl of mod.decls) {
      if (decl.kind === "var" && decl.varType !== null) {
        const cg = glossaryByModule.get(decl.varType.module);
        if (cg) {
          for (const [f, info] of cg.fields) localFieldLabels.set(`${decl.name}.${f}`, info.title);
        }
      }
    }
    const propFormula = new Map<string, string>();
    if (properties.safety) propFormula.set("safety", properties.safety.text);
    for (const c of properties.conjuncts) propFormula.set(c.name, c.text);
    for (const t of properties.targets) propFormula.set(t.name, t.text);
    const varQuotes = stateQuotes(mod, quoteScope);

    const tracesRecord: Record<string, WorkbenchTrace> = {};
    for (const trace of traces) {
      const laneById = new Map(trace.lanes.map((l) => [l.id, l] as const));
      const laneTitleOf = (id: string): string => {
        const lane = laneById.get(id);
        if (!lane) return id;
        return lane.kind === "contract"
          ? (contractNames.get(lane.id) ?? lane.title)
          : (glossary.participants.get(lane.id)?.title ?? lane.title);
      };
      const laneFqnOf = (id: string): string | null => {
        const lane = laneById.get(id);
        if (!lane) return participantFqnById.get(id) ?? owner.get(id) ?? null;
        return lane.kind === "contract" ? (owner.get(lane.id) ?? null) : (participantFqnById.get(lane.id) ?? null);
      };
      const actionTitleOf = (action: string): string => glossary.actions.get(action)?.title ?? action;
      const colTitleOf = (col: string): string => {
        const direct = localFieldLabels.get(col) ?? glossary.vars.get(col)?.title;
        if (direct) return direct;
        const dot = col.indexOf(".");
        if (dot >= 0) return localFieldLabels.get(col.slice(dot + 1)) ?? col;
        return col;
      };
      const msgPlainOf = (label: string): string => {
        const space = label.indexOf(" ");
        if (space < 0) return traceCellText(locale, label, quoteScope.shared);
        const ch = label.slice(0, space);
        const payload = label.slice(space + 1);
        return `${colTitleOf(ch)} ${traceCellText(locale, payload, quoteScope.shared)}`;
      };
      const columnQuotes = trace.columns.map((c) => varQuotes.get(columnVariable(c)) ?? quoteScope.shared);

      const sentAt = new Map<number, (typeof trace.messages)[number][]>();
      const recvAt = new Map<number, (typeof trace.messages)[number][]>();
      const inFlight = trace.messages.filter((m) => m.to.step === null);
      for (const m of trace.messages) {
        sentAt.set(m.from.step, [...(sentAt.get(m.from.step) ?? []), m]);
        if (m.to.step !== null) recvAt.set(m.to.step, [...(recvAt.get(m.to.step) ?? []), m]);
      }

      let nextStepNum = 1;
      let prevCellValues: string[] | null = null;
      const rows: WorkbenchTraceStep[] = trace.rows.map((row): WorkbenchTraceStep => {
        switch (row.kind) {
          case "initial": {
            const values = trace.columns.map((_, i) => traceCellText(locale, row.cells[i]!.text, columnQuotes[i]!));
            prevCellValues = values;
            return {
              kind: "initial",
              stepNumber: 0,
              displaySeq: 0,
              actorLaneId: null,
              actorName: null,
              actorElementFqn: null,
              run: null,
              actionId: null,
              actionTitle: t.initialState,
              call: null,
              sentMessages: [],
              recvMessages: [],
              restarts: [],
              crashNote: "",
              foldedItems: [],
              cells: trace.columns.map((c, i) => ({
                columnId: c,
                columnTitle: colTitleOf(c),
                valuePlain: values[i]!,
                prevPlain: null,
                changed: false,
              })),
              isFinal: false,
            };
          }
          case "folded": {
            const foldedItems = row.steps.map((rawStep, i) => {
              const step = Math.max(nextStepNum, rawStep);
              nextStepNum = step + 1;
              const actionId = row.actions[i] ?? "?";
              return { step, actionId, actionTitle: actionTitleOf(actionId) };
            });
            return {
              kind: "folded",
              stepNumber: foldedItems[0]?.step ?? null,
              displaySeq: null,
              actorLaneId: null,
              actorName: null,
              actorElementFqn: null,
              run: null,
              actionId: null,
              actionTitle: null,
              call: null,
              sentMessages: [],
              recvMessages: [],
              restarts: [],
              crashNote: "",
              foldedItems,
              cells: [],
              isFinal: false,
            };
          }
          case "restart": {
            const stepNum = Math.max(nextStepNum, row.step);
            nextStepNum = stepNum + 1;
            const values = trace.columns.map((_, i) => traceCellText(locale, row.cells[i]!.text, columnQuotes[i]!));
            const prior = prevCellValues;
            prevCellValues = values;
            const firstRestart = row.restarts[0] ?? null;
            return {
              kind: "restart",
              stepNumber: stepNum,
              displaySeq: stepNum,
              actorLaneId: firstRestart?.lane ?? null,
              actorName: firstRestart ? laneTitleOf(firstRestart.lane) : null,
              actorElementFqn: firstRestart ? laneFqnOf(firstRestart.lane) : null,
              run: firstRestart?.to ?? null,
              actionId: row.action,
              actionTitle: actionTitleOf(row.action),
              call: null,
              sentMessages: [],
              recvMessages: [],
              restarts: row.restarts.map((r) => ({
                laneId: r.lane,
                laneTitle: laneTitleOf(r.lane),
                elementFqn: laneFqnOf(r.lane),
                fromRun: r.from,
                toRun: r.to,
              })),
              crashNote: traceCrashText(locale, row.crash, colTitleOf),
              foldedItems: [],
              cells: trace.columns.map((c, i) => ({
                columnId: c,
                columnTitle: colTitleOf(c),
                valuePlain: values[i]!,
                prevPlain: prior ? prior[i]! : null,
                changed: row.cells[i]!.changed,
              })),
              isFinal: row.final,
            };
          }
          case "step": {
            const stepNum = Math.max(nextStepNum, row.step);
            nextStepNum = stepNum + 1;
            const values = trace.columns.map((_, i) => traceCellText(locale, row.cells[i]!.text, columnQuotes[i]!));
            const prior = prevCellValues;
            prevCellValues = values;
            const callQuotes = row.call ? (quoteScope.modules.get(row.call.contract) ?? quoteScope.shared) : quoteScope.shared;
            return {
              kind: "step",
              stepNumber: stepNum,
              displaySeq: stepNum,
              actorLaneId: row.lane,
              actorName: laneTitleOf(row.lane),
              actorElementFqn: laneFqnOf(row.lane),
              run: row.run ? row.run : null,
              actionId: row.action,
              actionTitle: actionTitleOf(row.action),
              call:
                row.call === null
                  ? null
                  : {
                      contract: row.call.contract,
                      contractTitle: contractNames.get(row.call.contract) ?? row.call.contract,
                      elementFqn: owner.get(row.call.contract) ?? null,
                      operationId: row.call.operation ?? null,
                      operationTitle: row.call.operation
                        ? (contractOps.get(`${row.call.contract}.${row.call.operation}`) ?? row.call.operation)
                        : row.call.label,
                      argsPlain: (row.call.args ?? []).map((a) => traceValueText(locale, a, callQuotes)),
                      resultPlain: row.call.result === null ? null : traceCellText(locale, row.call.result, callQuotes),
                    },
              sentMessages: (sentAt.get(row.step) ?? []).map((m) => ({
                toLaneId: m.to.lane,
                toTitle: laneTitleOf(m.to.lane),
                toElementFqn: laneFqnOf(m.to.lane),
                labelPlain: msgPlainOf(m.label),
                stale: m.stale,
              })),
              recvMessages: (recvAt.get(row.step) ?? []).map((m) => ({
                fromLaneId: m.from.lane,
                fromTitle: laneTitleOf(m.from.lane),
                fromElementFqn: laneFqnOf(m.from.lane),
                labelPlain: msgPlainOf(m.label),
                stale: m.stale,
              })),
              restarts: [],
              crashNote: "",
              foldedItems: [],
              cells: trace.columns.map((c, i) => ({
                columnId: c,
                columnTitle: colTitleOf(c),
                valuePlain: values[i]!,
                prevPlain: prior ? prior[i]! : null,
                changed: row.cells[i]!.changed,
              })),
              isFinal: row.final,
            };
          }
          default:
            return assertNever(row);
        }
      });

      const targetMeta = glossary.properties.get(trace.target);
      const title =
        trace.kind === "violation"
          ? trace.headline
          : targetMeta?.title && targetMeta.title !== trace.target
            ? targetMeta.title
            : trace.headline;
      const detail =
        trace.kind === "witness" && targetMeta?.description ? targetMeta.description : trace.detail.join(" ");
      const rawFormula =
        trace.kind === "violation"
          ? falsifiedSafety
              .map((n) => propFormula.get(n))
              .filter((s): s is string => s !== undefined)
              .join("\n") ||
            propFormula.get("safety") ||
            null
          : (propFormula.get(trace.target) ?? null);

      const baseTrace: Omit<WorkbenchTrace, "gherkinScenario"> = {
        diagramId: `trace:${trace.module}:${trace.target}`,
        module: trace.module,
        target: trace.target,
        kind: trace.kind,
        title,
        headline: trace.headline,
        detail,
        question: trace.question,
        source: trace.source,
        rawFormula,
        focus: trace.focus,
        lanes: trace.lanes.map((l) => ({
          id: l.id,
          kind: l.kind,
          title: laneTitleOf(l.id),
          sub: l.kind === "contract" ? t.contractLane : participants.some((p) => p.id === l.id && p.run !== null) ? t.crashLane : t.participantLane,
          elementFqn: laneFqnOf(l.id),
          contractModule: l.kind === "contract" ? l.id : null,
        })),
        columns: trace.columns.map((c) => ({ id: c, title: colTitleOf(c) })),
        rows,
        inFlightAtEnd: inFlight.map((m) => ({
          fromTitle: laneTitleOf(m.from.lane),
          toTitle: laneTitleOf(m.to.lane),
          labelPlain: msgPlainOf(m.label),
          stale: m.stale,
        })),
      };
      const matchedTarget = targets.find((x) => x.id === trace.target);
      tracesRecord[trace.target] = {
        ...baseTrace,
        gherkinScenario: deriveTraceScenario(
          locale,
          baseTrace,
          matchedTarget ? { id: matchedTarget.id, title: matchedTarget.title, description: matchedTarget.description } : undefined,
        ),
      };
    }

    const baseWiring: Omit<WorkbenchWiring, "gherkin"> = {
      module: mod.name,
      title: glossary.title,
      concern: glossary.concern,
      explainStatus: explainStatusOf("quint", mod.name, "module"),
      simulated,
      hasViolation: falsifiedSafety.length > 0,
      recommendedViewId: chooseRecommendedView(orderedViews, participatingFqns),
      participatingFqns,
      contracts: contractList,
      participants: participants.map((p) => ({
        id: p.id,
        name: participantTitleOf(p),
        crashRestart: p.run !== null,
        elementFqn: participantFqnById.get(p.id) ?? null,
        actions: p.actions,
        explainStatus: explainStatusOf("quint", mod.name, `participant:${p.id}`),
      })),
      tracks,
      crashSteps,
      safety,
      targets,
      composition,
      traces: tracesRecord,
    };
    const traceDiagramIds = new Map<string, string>(
      Object.entries(tracesRecord).map(([k, v]) => [k, v.diagramId] as const),
    );
    const authoredQuintGherkin = authoredGherkinMap.get(`quint:${mod.name}`);
    const wiringGherkin = authoredQuintGherkin !== undefined
      ? resolveAuthoredGherkin(authoredQuintGherkin, {
          carrier: "quint",
          kindTag: "behavior",
          moduleName: mod.name,
          status: explainStatusOf("quint", mod.name, "gherkin"),
          itemStatus: effectiveItemStatus,
          traceDiagramIds,
        })
      : deriveWiringGherkin(locale, baseWiring);
    wiringsRecord[mod.name] = { ...baseWiring, gherkin: wiringGherkin };
  }

  const relationsRecord: Record<string, WorkbenchRelation> = {};
  for (const r of structure.relations) {
    relationsRecord[r.id] = {
      id: r.id,
      source: r.source,
      target: r.target,
      title: r.title,
      description: r.description,
      kind: r.kind,
      tags: r.tags,
      location: r.at ? formatDesignLocation(r.at.file, r.at.line) : null,
    };
  }

  const elementsRecord: Record<string, WorkbenchElement> = {};
  for (const e of [...structure.elements.values()].sort((a, b) => a.fqn.localeCompare(b.fqn))) {
    const kind = elementKindOf(e);
    const externalPart = externalPartKind(kind, isExternal(structure, e.fqn));
    const metaGroup = e.metadata["group"];
    const group = typeof metaGroup === "string" ? metaGroup : null;
    const ownViewId = orderedViews.find((v) => v.type === "element" && v.viewOf === e.fqn)?.id ?? null;
    const homeViewId = homeViewOf(orderedViews, structure, e.fqn);

    const appearances: WorkbenchAppearance[] = [];
    for (const v of orderedViews) {
      if (v.type === "element" && v.nodes.includes(e.fqn)) {
        appearances.push({
          viewId: v.id,
          viewTitle: v.title ?? v.id,
          viewKind: "view",
          nodeId: e.fqn,
          hostTitle: null,
          untrusted: false,
        });
      } else if (v.type === "deployment" && v.deployment !== null) {
        for (const p of v.deployment.placements) {
          if (p.kind === "instance" && p.element === e.fqn) {
            const host = hostDeploymentInfo(p, v.deployment.placements, structure.deployments);
            appearances.push({
              viewId: v.id,
              viewTitle: v.title ?? v.id,
              viewKind: "deployment",
              nodeId: p.id,
              hostTitle: host.hostTitle,
              untrusted: host.untrusted,
            });
          }
        }
      }
    }

    const directRelationsOut = structure.relations.filter((r) => r.source === e.fqn).map((r) => r.id);
    const directRelationsIn = structure.relations.filter((r) => r.target === e.fqn).map((r) => r.id);
    const lowerRelationsOut = structure.relations
      .filter((r) => r.source !== e.fqn && within(r.source, e.fqn) && !within(r.target, e.fqn))
      .map((r) => r.id);
    const lowerRelationsIn = structure.relations
      .filter((r) => r.target !== e.fqn && within(r.target, e.fqn) && !within(r.source, e.fqn))
      .map((r) => r.id);

    const ownContractModule = moduleOfFqn.get(e.fqn) ?? null;
    const subtreeFqns = [...structure.elements.keys()].filter((k) => within(k, e.fqn));
    const subtreeContractModules = [
      ...new Set(subtreeFqns.flatMap((k) => { const m = moduleOfFqn.get(k); return m !== undefined ? [m] : []; })),
    ];
    const wiringModulesSet = new Set<string>();
    for (const sub of subtreeFqns) {
      for (const wm of directWiringsByFqn.get(sub) ?? []) wiringModulesSet.add(wm);
    }
    const wiringModules = [...wiringModulesSet].sort();

    let poTotal = 0;
    let poProvable = 0;
    let poMaybe = 0;
    let poFailed = 0;
    let poPartial = 0;
    for (const modName of subtreeContractModules) {
      const c = contractsRecord[modName];
      if (!c) continue;
      for (const po of c.obligations) {
        poTotal++;
        if (po.status === "proved") poProvable++;
        else if (po.status === "exhausted") poMaybe++;
        else if (po.status === "refuted") poFailed++;
        else if (po.status === "partial") poPartial++;
      }
    }

    let wiringPassCount = 0;
    let wiringViolationCount = 0;
    let wiringPendingCount = 0;
    for (const wm of wiringModules) {
      const wbWiring = wiringsRecord[wm];
      if (!wbWiring) continue;
      if (!wbWiring.simulated) wiringPendingCount++;
      else if (wbWiring.hasViolation) wiringViolationCount++;
      else wiringPassCount++;
    }

    let diagnosticErrorCount = 0;
    let diagnosticWarningCount = 0;
    for (const d of diagnostics) {
      if (!diagnosticTouchesElement(d, e.fqn, wiringModules)) continue;
      if (d.severity === "error") diagnosticErrorCount++;
      else if (d.severity === "warning") diagnosticWarningCount++;
    }

    const status: VerificationPosture =
      poFailed > 0 || wiringViolationCount > 0
        ? "violation"
        : poPartial > 0 || diagnosticErrorCount > 0 || diagnosticWarningCount > 0
          ? "warning"
          : poProvable > 0 || poMaybe > 0 || wiringPassCount > 0
            ? "verified"
            : wiringPendingCount > 0 || poTotal > 0
              ? "pending"
              : "none";

    const verification: VerificationBadge = {
      status,
      hasOwnContract: ownContractModule !== null,
      contractModule: ownContractModule,
      poTotal,
      poProvable,
      poMaybe,
      poFailed,
      poPartial,
      wiringModules,
      wiringPassCount,
      wiringViolationCount,
      wiringPendingCount,
      diagnosticErrorCount,
      diagnosticWarningCount,
    };

    const reqSources: string[] = [e.description];
    for (const [k, v] of Object.entries(e.metadata)) {
      if (k === CODE_REF_METADATA) continue;
      if (typeof v === "string") reqSources.push(v);
      else reqSources.push(...v);
    }
    if (ownContractModule !== null) {
      const cg = glossaryByModule.get(ownContractModule);
      if (cg) {
        reqSources.push(cg.moduleSummary, cg.stateDescription);
        for (const info of cg.fields.values()) reqSources.push(info.description);
        for (const info of cg.callables.values()) reqSources.push(info.description);
      }
    }
    for (const wm of directWiringsByFqn.get(e.fqn) ?? []) {
      const wbWiring = wiringsRecord[wm];
      if (!wbWiring) continue;
      reqSources.push(...wbWiring.concern);
      for (const s of wbWiring.safety) reqSources.push(s.description);
      for (const t of wbWiring.targets) reqSources.push(t.description);
      for (const tr of wbWiring.tracks) {
        for (const step of tr.steps) reqSources.push(step.description);
      }
    }

    elementsRecord[e.fqn] = {
      fqn: e.fqn,
      title: e.title,
      kind,
      kindLabel: externalPart === null ? t.kindLabels[kind] : t.externalParts[externalPart],
      technology: e.technology,
      description: e.description,
      tags: e.tags,
      group,
      codeRefs: elementCodeRefs(e),
      parent: e.parent,
      children: e.children,
      iconSvg: input.icons?.get(e.fqn) ?? null,
      ownViewId,
      homeViewId,
      appearances,
      directRelationsOut,
      directRelationsIn,
      lowerRelationsOut,
      lowerRelationsIn,
      contractModule: ownContractModule,
      wiringModules,
      reqIds: [...new Set(reqSources.flatMap(reqIdsIn))].sort(compareReqIds),
      verification,
    };
  }

  return {
    elements: elementsRecord,
    relations: relationsRecord,
    contracts: contractsRecord,
    wirings: wiringsRecord,
    explain: coverage,
  };
}
