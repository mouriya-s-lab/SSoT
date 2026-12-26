import { assertNever } from "../diag";
import type { Locale } from "../locale";
import type { GherkinStepKeyword, Section, WorkbenchPO } from "./types";

export type PoVerificationTone = "red" | "amber" | "green" | "gray";
export type PoVerificationState = "failed" | "partial" | "provable" | "sampled" | "unchecked" | "none";
export type BuiltinC4Tag = "contract" | "business" | "untrusted" | "external" | "owned";

export interface PoVerificationDisplay {
  readonly state: PoVerificationState;
  readonly tone: PoVerificationTone;
  readonly label: string;
}

export interface C4TagDisplay {
  readonly label: string;
  readonly hidden: boolean;
}

export interface ModelTreeGroups {
  readonly architecture: string;
  readonly moduleRules: string;
  readonly sharedRules: string;
  readonly collaborationFlows: string;
}

export interface PageTypeNames {
  readonly c4View: string;
  readonly deploymentView: string;
  readonly layers: string;
  readonly contract: string;
  readonly contractExamples: string;
  readonly theory: string;
  readonly theoryExamples: string;
  readonly wirings: string;
  readonly wiring: string;
  readonly violationTrace: string;
  readonly witnessTrace: string;
}

export interface PageTitleGenerators {
  readonly c4View: (title: string) => string;
  readonly deploymentView: (title: string) => string;
  readonly layers: string;
  readonly contract: (title: string) => string;
  readonly contractExamples: (title: string) => string;
  readonly theory: (title: string) => string;
  readonly theoryExamples: (title: string) => string;
  readonly wirings: string;
  readonly wiring: (title: string) => string;
  readonly violationTrace: (title: string) => string;
  readonly witnessTrace: (targetTitle: string) => string;
}

export interface ExplainSyncTerms {
  readonly fresh: string;
  readonly stale: string;
  readonly missing: string;
  readonly orphaned: string;
}

export interface CommonUiTerms {
  readonly rawDetailsSummary: string;
  readonly accessNoOps: string;
  readonly focusCurrentStep: string;
  readonly showAllClearly: string;
  readonly ruleReference: string;
  readonly referencesRules: string;
  readonly referencedByModules: string;
  readonly directRelation: string;
  readonly layersLegend: string;
  readonly edgeLower: string;
  readonly compareVersionsPrefix: string;
  readonly businessRedLine: string;
  readonly redLineConflict: string;
  readonly keyScenario: string;
  readonly reproduced: string;
  readonly notReproduced: string;
  readonly businessModule: string;
  readonly moduleData: string;
  readonly dataConsistencyRules: string;
  readonly valueRules: string;
  readonly businessOperation: string;
  readonly calculationRule: string;
  readonly callPrerequisites: string;
  readonly guaranteedOutcome: string;
  readonly alwaysTrueRules: string;
  readonly automatedRuleChecks: string;
  readonly allowedOutcome: (index: number) => string;
  readonly freshValue: string;
  readonly runNumber: (run: string) => string;
  readonly explainSync: ExplainSyncTerms;
}

export interface UiTermsBundle {
  readonly sections: Readonly<Record<Section, string>>;
  readonly modelTree: ModelTreeGroups;
  readonly pageTypes: PageTypeNames;
  readonly pageTitles: PageTitleGenerators;
  readonly verification: Readonly<Record<PoVerificationState, PoVerificationDisplay>>;
  readonly sampling: (matched: number, excluded: number) => string;
  readonly builtinTags: Readonly<Record<BuiltinC4Tag, C4TagDisplay>>;
  readonly gherkinSteps: Readonly<Record<GherkinStepKeyword, string>>;
  readonly common: CommonUiTerms;
}

const PO_KIND_LABELS: { readonly [L in Locale]: Readonly<Record<string, string>> } = {
  zh: {
    FUNC_POST_CONDITION: "结果承诺冲突",
    OP_POST_CONDITION: "结果承诺冲突",
    OP_SATISFIABILITY: "操作规则无解",
    FUNC_SATISFIABILITY: "操作规则无解",
    STATE_INVARIANT: "数据一致性冲突",
    STATE_INIT: "数据一致性冲突",
    TYPE_INVARIANT: "取值规则冲突",
    INVARIANT: "取值规则冲突",
    SUB_TYPE: "数值或类型越界",
    MAP_APPLY: "查表键可能不存在",
    MAP_COMPATIBLE: "对照表键值冲突",
    MAP_COMPOSE: "查表键可能不存在",
    MAP_ITERATE: "查表键可能不存在",
    MAP_SEQ_OF_COMPATIBLE: "对照表键值冲突",
    MAP_SET_OF_COMPATIBLE: "对照表键值冲突",
    SEQ_APPLY: "列表下标可能越界",
    CASES_EXHAUSTIVE: "分支情况未覆盖完",
    NON_EMPTY_SET: "数据可能为空",
    NON_EMPTY_SEQ: "数据可能为空",
    NON_ZERO: "除数可能为零",
    FINITE_SET: "数据范围可能无限",
    FINITE_MAP: "数据范围可能无限",
    UNIQUE_EXISTENCE: "满足条件的项不唯一",
    FUNC_APPLY: "调用参数越界",
    RECURSIVE: "递归终止检查",
    LET_BE_EXISTS: "可能找不到符合条件的项",
    VALUE_BINDING: "数据结构不匹配",
    TUPLE_SELECT: "数据结构不匹配",
  },
  en: {
    FUNC_POST_CONDITION: "Outcome conflict",
    OP_POST_CONDITION: "Outcome conflict",
    OP_SATISFIABILITY: "Unsatisfiable operation",
    FUNC_SATISFIABILITY: "Unsatisfiable operation",
    STATE_INVARIANT: "Consistency conflict",
    STATE_INIT: "Consistency conflict",
    TYPE_INVARIANT: "Value-rule conflict",
    INVARIANT: "Value-rule conflict",
    SUB_TYPE: "Out-of-range value",
    MAP_APPLY: "Missing lookup key",
    MAP_COMPATIBLE: "Conflicting lookup entries",
    MAP_COMPOSE: "Missing lookup key",
    MAP_ITERATE: "Missing lookup key",
    MAP_SEQ_OF_COMPATIBLE: "Conflicting lookup entries",
    MAP_SET_OF_COMPATIBLE: "Conflicting lookup entries",
    SEQ_APPLY: "Index out of bounds",
    CASES_EXHAUSTIVE: "Incomplete cases",
    NON_EMPTY_SET: "Potentially empty",
    NON_EMPTY_SEQ: "Potentially empty",
    NON_ZERO: "Possible division by zero",
    FINITE_SET: "Potentially unbounded collection",
    FINITE_MAP: "Potentially unbounded collection",
    UNIQUE_EXISTENCE: "Non-unique match",
    FUNC_APPLY: "Argument out of range",
    RECURSIVE: "Termination check",
    LET_BE_EXISTS: "No matching item exists",
    VALUE_BINDING: "Data structure mismatch",
    TUPLE_SELECT: "Data structure mismatch",
  },
};

const PO_KIND_FALLBACK: { readonly [L in Locale]: string } = {
  zh: "规则核验风险",
  en: "Rule check issue",
};

const UI_TERMS: { readonly [L in Locale]: UiTermsBundle } = {
  zh: {
    sections: {
      c4: "系统架构",
      deployment: "部署拓扑",
      contract: "业务规则",
      wiring: "协作流程",
    },
    modelTree: {
      architecture: "系统架构",
      moduleRules: "模块业务规则",
      sharedRules: "共享业务规则",
      collaborationFlows: "多方协作流程",
    },
    pageTypes: {
      c4View: "系统架构图",
      deploymentView: "部署拓扑图",
      layers: "规则依赖全景",
      contract: "模块业务规则页",
      contractExamples: "操作示例页",
      theory: "通用规则页",
      theoryExamples: "计算示例页",
      wirings: "协作流程总览页",
      wiring: "协作流程详情页",
      violationTrace: "违规回放页",
      witnessTrace: "场景回放页",
    },
    pageTitles: {
      c4View: (title) => title,
      deploymentView: (title) => title,
      layers: "规则依赖全景",
      contract: (title) => `业务规则 · ${title}`,
      contractExamples: (title) => `操作示例 · ${title}`,
      theory: (title) => `通用数据与计算规则 · ${title}`,
      theoryExamples: (title) => `计算示例 · ${title}`,
      wirings: "多方协作流程",
      wiring: (title) => `协作流程 · ${title}`,
      violationTrace: (title) => `违规回放 · ${title}`,
      witnessTrace: (targetTitle) => `场景回放 · ${targetTitle}`,
    },
    verification: {
      failed: { state: "failed", tone: "red", label: "发现冲突反例" },
      partial: { state: "partial", tone: "amber", label: "只试了一部分（未发现冲突）" },
      unchecked: { state: "unchecked", tone: "gray", label: "没有核验结果" },
      provable: { state: "provable", tone: "green", label: "全部逻辑证毕" },
      sampled: { state: "sampled", tone: "green", label: "抽样核验通过" },
      none: { state: "none", tone: "gray", label: "无需额外核验" },
    },
    sampling: (matched, excluded) => `抽样验证：命中 ${matched} 次 / 排除 ${excluded} 次`,
    builtinTags: {
      contract: { label: "含业务规则", hidden: false },
      business: { label: "核心业务", hidden: false },
      untrusted: { label: "外部非受信区", hidden: false },
      external: { label: "外部非受信区", hidden: true },
      owned: { label: "本方提供 · 运行在外部系统内", hidden: false },
    },
    gherkinSteps: {
      Given: "前提",
      When: "当",
      Then: "结果",
      And: "且",
      But: "但",
    },
    common: {
      rawDetailsSummary: "查看形式源码与核验明细",
      accessNoOps: "暂无读写数据的业务操作",
      focusCurrentStep: "仅突出当前步",
      showAllClearly: "全部正常显示",
      ruleReference: "规则引用",
      referencesRules: "引用规则",
      referencedByModules: "被以下模块引用",
      directRelation: "直接往来",
      layersLegend: "依赖关系 · 引用方 → 被引用方（线上标注引用的规则或数据类型）",
      edgeLower: "下层",
      compareVersionsPrefix: "对比版本：",
      businessRedLine: "业务红线规则",
      redLineConflict: "触发业务红线冲突",
      keyScenario: "关键业务场景",
      reproduced: "已复现",
      notReproduced: "推演未复现",
      businessModule: "业务规则模块",
      moduleData: "模块数据",
      dataConsistencyRules: "数据一致性规则",
      valueRules: "取值规则",
      businessOperation: "业务操作",
      calculationRule: "计算规则",
      callPrerequisites: "调用前提",
      guaranteedOutcome: "结果承诺",
      alwaysTrueRules: "通用恒等规则",
      automatedRuleChecks: "自动规则核验",
      allowedOutcome: (index) => `允许结果 ${index}：`,
      freshValue: "新生成的值",
      runNumber: (run) => `第 ${run} 次运行`,
      explainSync: {
        fresh: "已同步",
        stale: "待更新",
        missing: "缺说明",
        orphaned: "已失效",
      },
    },
  },
  en: {
    sections: {
      c4: "Architecture",
      deployment: "Deployment",
      contract: "Business rules",
      wiring: "Collaboration flows",
    },
    modelTree: {
      architecture: "Architecture",
      moduleRules: "Module business rules",
      sharedRules: "Shared business rules",
      collaborationFlows: "Collaboration flows",
    },
    pageTypes: {
      c4View: "Architecture diagram",
      deploymentView: "Deployment diagram",
      layers: "Rule dependency map",
      contract: "Module business rules",
      contractExamples: "Operation examples",
      theory: "Shared business rules",
      theoryExamples: "Calculation examples",
      wirings: "Collaboration flows",
      wiring: "Collaboration flow",
      violationTrace: "Red-line violation replay",
      witnessTrace: "Scenario replay",
    },
    pageTitles: {
      c4View: (title) => title,
      deploymentView: (title) => title,
      layers: "Rule dependency map",
      contract: (title) => `Business rules · ${title}`,
      contractExamples: (title) => `Operation examples · ${title}`,
      theory: (title) => `Shared rules · ${title}`,
      theoryExamples: (title) => `Calculation examples · ${title}`,
      wirings: "Collaboration flows",
      wiring: (title) => `Collaboration flow · ${title}`,
      violationTrace: (title) => `Red-line violation replay · ${title}`,
      witnessTrace: (targetTitle) => `Scenario replay · ${targetTitle}`,
    },
    verification: {
      failed: { state: "failed", tone: "red", label: "Conflict counterexample found" },
      partial: { state: "partial", tone: "amber", label: "Partly searched (no conflict found)" },
      unchecked: { state: "unchecked", tone: "gray", label: "Not checked" },
      provable: { state: "provable", tone: "green", label: "Fully verified" },
      sampled: { state: "sampled", tone: "green", label: "Sampled checks passed" },
      none: { state: "none", tone: "gray", label: "No extra checks needed" },
    },
    sampling: (matched, excluded) => `Sampled: ${matched} matched / ${excluded} excluded`,
    builtinTags: {
      contract: { label: "Has rules", hidden: false },
      business: { label: "Business domain", hidden: false },
      untrusted: { label: "Untrusted zone", hidden: false },
      external: { label: "Untrusted zone", hidden: true },
      owned: { label: "Ours · runs inside an external system", hidden: false },
    },
    gherkinSteps: {
      Given: "Given",
      When: "When",
      Then: "Then",
      And: "And",
      But: "But",
    },
    common: {
      rawDetailsSummary: "View formal source and check details",
      accessNoOps: "No operations read or write stored data",
      focusCurrentStep: "Focus current step",
      showAllClearly: "Show all clearly",
      ruleReference: "Rule reference",
      referencesRules: "References rules",
      referencedByModules: "Referenced by",
      directRelation: "Direct interaction",
      layersLegend: "Dependencies · importer → imported module (edge shows referenced rules or data types)",
      edgeLower: "nested",
      compareVersionsPrefix: "Comparing ",
      businessRedLine: "Business red-line rule",
      redLineConflict: "Red-line conflict",
      keyScenario: "Key business scenario",
      reproduced: "Reproduced",
      notReproduced: "Not reproduced",
      businessModule: "Module business rules",
      moduleData: "Module data",
      dataConsistencyRules: "Data consistency rules",
      valueRules: "Value rules",
      businessOperation: "Business operation",
      calculationRule: "Calculation rule",
      callPrerequisites: "Call prerequisites",
      guaranteedOutcome: "Guaranteed outcome",
      alwaysTrueRules: "Always-true rules",
      automatedRuleChecks: "Automated rule checks",
      allowedOutcome: (index) => `allowed outcome ${index}: `,
      freshValue: "newly generated value",
      runNumber: (run) => `Run #${run}`,
      explainSync: {
        fresh: "Synced",
        stale: "Needs update",
        missing: "Missing note",
        orphaned: "Obsolete",
      },
    },
  },
};

export function uiTerms(locale: Locale): UiTermsBundle {
  return UI_TERMS[locale];
}

export function sectionName(locale: Locale, section: Section): string {
  switch (section) {
    case "c4":
    case "deployment":
    case "contract":
    case "wiring":
      return UI_TERMS[locale].sections[section];
    default:
      return assertNever(section);
  }
}

export function pageTitles(locale: Locale): PageTitleGenerators {
  return UI_TERMS[locale].pageTitles;
}

export function humanPoKind(locale: Locale, kind: string): string {
  const normalized = kind.trim().toUpperCase().replace(/[\s-]+/g, "_");
  return PO_KIND_LABELS[locale][normalized] ?? PO_KIND_FALLBACK[locale];
}

export function classifyPoVerification(
  obligations: readonly Pick<WorkbenchPO, "status">[],
): PoVerificationState {
  if (obligations.length === 0) return "none";
  if (obligations.some((o) => o.status === "refuted")) return "failed";
  if (obligations.some((o) => o.status === "partial")) return "partial";
  if (obligations.every((o) => o.status === "proved")) return "provable";
  return obligations.some((o) => o.status === "proved" || o.status === "exhausted") ? "sampled" : "unchecked";
}

export function poVerificationDisplay(locale: Locale, state: PoVerificationState): PoVerificationDisplay {
  switch (state) {
    case "failed":
    case "partial":
    case "provable":
    case "sampled":
    case "unchecked":
    case "none":
      return UI_TERMS[locale].verification[state];
    default:
      return assertNever(state);
  }
}

export function summarizePoVerification(
  locale: Locale,
  obligations: readonly Pick<WorkbenchPO, "status">[],
): PoVerificationDisplay {
  return poVerificationDisplay(locale, classifyPoVerification(obligations));
}

export function formatSamplingBadge(locale: Locale, matched: number, excluded: number): string {
  return UI_TERMS[locale].sampling(matched, excluded);
}

export function humanC4Tag(locale: Locale, rawTag: string): C4TagDisplay | null {
  const normalized = rawTag.trim().replace(/^#+/, "");
  switch (normalized) {
    case "contract":
    case "business":
    case "untrusted":
    case "external":
    case "owned":
      return UI_TERMS[locale].builtinTags[normalized];
    default:
      return null;
  }
}

export function humanGherkinStep(locale: Locale, keyword: GherkinStepKeyword): string {
  switch (keyword) {
    case "Given":
    case "When":
    case "Then":
    case "And":
    case "But":
      return UI_TERMS[locale].gherkinSteps[keyword];
    default:
      return assertNever(keyword);
  }
}
