import { assertNever } from "../diag";
import type { AuthoredGherkinFeature, ExplainCarrier, ExplainStatus } from "../explain";
import type { Locale } from "../locale";
import type {
  GherkinScenarioKind,
  WorkbenchContract,
  WorkbenchGherkinFeature,
  WorkbenchGherkinRule,
  WorkbenchGherkinScenario,
  WorkbenchGherkinStep,
  WorkbenchTrace,
  WorkbenchWiring,
} from "../viewer/types";
import { type PoVerificationState, classifyPoVerification } from "../viewer/ui-terms";

interface GherkinText {
  readonly titled: (title: string, id: string) => string;
  readonly contractMetaTags: readonly string[];
  readonly theoryMetaTags: readonly string[];
  readonly wiringMetaTags: readonly string[];
  readonly traceInitial: (cells: readonly string[]) => string;
  readonly traceInitialAll: string;
  readonly stepPrefix: (step: number) => string;
  readonly restartOne: (lane: string, from: string, to: string) => string;
  readonly restartJoin: string;
  readonly restartFallback: (action: string | null) => string;
  readonly crashEffect: (note: string) => string;
  readonly defaultActor: string;
  readonly actorWithRun: (actor: string, run: string | null) => string;
  readonly callStep: (actor: string, contract: string, operation: string, args: string, result: string | null) => string;
  readonly systemActor: string;
  readonly actionStep: (actor: string, action: string | null, recipients: readonly string[], labels: readonly string[]) => string;
  readonly advance: string;
  readonly safetyBroken: (headline: string) => string;
  readonly targetReached: (goal: string) => string;
  readonly finalState: (changes: readonly { readonly column: string; readonly value: string }[]) => string;
  readonly inFlight: (messages: readonly { readonly from: string; readonly to: string; readonly label: string; readonly stale: string | null }[]) => string;
  readonly violationTags: readonly string[];
  readonly witnessTags: readonly string[];
  readonly stateBackground: (contract: string, state: string, fields: readonly string[]) => string;
  readonly invRejectTitle: (clause: string) => string;
  readonly invRejectTags: readonly string[];
  readonly invRejectGiven: (counterexample: string) => string;
  readonly invRejectWhen: (state: string) => string;
  readonly invRejectThen: (clause: string) => string;
  readonly invAlwaysGiven: (state: string) => string;
  readonly invAlwaysWhen: string;
  readonly invAlwaysThen: (clause: string) => string;
  readonly invAlwaysTitle: string;
  readonly invTags: readonly string[];
  readonly invRuleTitle: string;
  readonly caseGiven: (when: string) => string;
  readonly caseWhen: (call: string) => string;
  readonly caseNoResult: string;
  readonly returns: (result: string) => string;
  readonly fieldUpdated: (field: string, before: string, after: string) => string;
  readonly stateUnchanged: string;
  readonly callUnchanged: string;
  readonly anyOutcome: (count: number) => string;
  readonly fieldBecomes: (field: string, after: string) => string;
  readonly partJoin: string;
  readonly outcomeUnchanged: string;
  readonly option: (index: number, parts: readonly string[]) => string;
  readonly behaviorTags: readonly string[];
  readonly refusalTitle: (clause: string) => string;
  readonly refusalTags: readonly string[];
  readonly refusalGiven: (counterexample: string) => string;
  readonly refusalWhen: (operation: string) => string;
  readonly refusalThen: (clause: string) => string;
  readonly wrongTitle: (clause: string) => string;
  readonly wrongTags: readonly string[];
  readonly wrongGiven: (counterexample: string) => string;
  readonly wrongWhen: (operation: string) => string;
  readonly wrongThen: (clause: string) => string;
  readonly specGiven: string;
  readonly specWhen: (operation: string, signature: string) => string;
  readonly specThen: string;
  readonly specTitle: (operation: string) => string;
  readonly specTags: readonly string[];
  readonly typeRuleTitle: (type: string) => string;
  readonly typeRuleDescription: (type: string, inv: string) => string;
  readonly typeScenarioTitle: (type: string) => string;
  readonly typeTags: readonly string[];
  readonly typeGiven: (type: string) => string;
  readonly typeWhen: string;
  readonly typeThen: (inv: string) => string;
  readonly lawFailed: (count: number) => string;
  readonly lawPartial: (count: number) => string;
  readonly lawUnchecked: string;
  readonly lawProved: (count: number) => string;
  readonly lawSampled: string;
  readonly lawNone: string;
  readonly lawGiven: (signature: string) => string;
  readonly lawWhen: (law: string) => string;
  readonly lawThen: (name: string) => string;
  readonly lawStatus: (status: string) => string;
  readonly lawTags: (state: PoVerificationState) => readonly string[];
  readonly fnGiven: (signature: string) => string;
  readonly fnWhen: (title: string, name: string) => string;
  readonly fnThen: string;
  readonly fnTitle: (title: string) => string;
  readonly fnTags: readonly string[];
  readonly participantsBackground: (participants: readonly { readonly name: string; readonly crashRestart: boolean }[]) => string;
  readonly contractsBackground: (contracts: readonly string[]) => string;
  readonly safetyTitle: (property: string) => string;
  readonly safetyTags: (passed: boolean) => readonly string[];
  readonly safetyGiven: string;
  readonly safetyWhen: string;
  readonly safetyRuleTitle: (property: string) => string;
  readonly witnessFallbackTags: (missed: boolean) => readonly string[];
  readonly witnessGiven: string;
  readonly witnessWhen: string;
  readonly witnessThen: (title: string) => string;
  readonly witnessRuleTitle: string;
  readonly witnessRuleDescription: string;
}

const enQuoted = (text: string): string => `“${text}”`;

function zhLawTags(state: PoVerificationState): readonly string[] {
  switch (state) {
    case "failed": return ["通用恒等规则", "发现冲突反例"];
    case "partial": return ["通用恒等规则", "只试了一部分"];
    case "unchecked": return ["通用恒等规则", "没有核验结果"];
    case "provable": return ["通用恒等规则", "全部逻辑证毕"];
    case "sampled": return ["通用恒等规则", "抽样核验通过"];
    case "none": return ["通用恒等规则", "无需额外核验"];
    default: return assertNever(state);
  }
}

function enLawTags(state: PoVerificationState): readonly string[] {
  switch (state) {
    case "failed": return ["always-true-rule", "conflict-found"];
    case "partial": return ["always-true-rule", "partly-searched"];
    case "unchecked": return ["always-true-rule", "not-checked"];
    case "provable": return ["always-true-rule", "fully-verified"];
    case "sampled": return ["always-true-rule", "sampled-passed"];
    case "none": return ["always-true-rule", "no-extra-checks"];
    default: return assertNever(state);
  }
}

const TEXT: { readonly [L in Locale]: GherkinText } = {
  zh: {
    titled: (title, id) => `${title}（${id}）`,
    contractMetaTags: ["业务规则"],
    theoryMetaTags: ["通用规则"],
    wiringMetaTags: ["协作流程"],
    traceInitial: (cells) => `系统处于初始状态（${cells.join("；")}）`,
    traceInitialAll: "所有参与者与业务模块处于初始状态",
    stepPrefix: (step) => `第 ${step} 步：`,
    restartOne: (lane, from, to) => `${lane} 崩溃重启（第 ${from} 次运行 → 第 ${to} 次运行）`,
    restartJoin: "；",
    restartFallback: (action) => `${action ?? "进程"}崩溃重启`,
    crashEffect: (note) => `，${note}`,
    defaultActor: "参与者",
    actorWithRun: (actor, run) => run ? `${actor}（第 ${run} 次运行）` : actor,
    callStep: (actor, contract, operation, args, result) => `${actor} 调用「${contract}」的「${operation}」${args}${result !== null ? `，返回「${result}」` : ""}`,
    systemActor: "系统",
    actionStep: (actor, action, recipients, labels) =>
      `${actor}执行「${action ?? "动作"}」${recipients.length > 0 ? `，发送消息给「${recipients.join("、")}」（${labels.join("；")}）` : ""}`,
    advance: "推进协作步骤",
    safetyBroken: (headline) => `触发业务红线冲突：${headline}`,
    targetReached: (goal) => `到达目标场景：${goal}`,
    finalState: (changes) => `结束时关键数据变为：${changes.map((c) => `${c.column} 变为 ${c.value}`).join("；")}`,
    inFlight: (messages) => `仍有在途消息：${messages.map((m) => `${m.from} → ${m.to}（${m.label}）${m.stale ? `，${m.stale}` : ""}`).join("；")}`,
    violationTags: ["红线冲突", "推演反例"],
    witnessTags: ["关键场景", "已复现"],
    stateBackground: (contract, state, fields) => `「${contract}」维护模块数据「${state}」，包含：${fields.map((f) => `「${f}」`).join("、")}`,
    invRejectTitle: (clause) => `拒绝违反数据一致性规则的异常数据：${clause}`,
    invRejectTags: ["数据一致性规则", "拒绝异常数据"],
    invRejectGiven: (counterexample) => `当构造如下异常数据时：${counterexample}`,
    invRejectWhen: (state) => `校验「${state}」的数据一致性规则`,
    invRejectThen: (clause) => `系统拒绝该数据，因为必须满足：${clause}`,
    invAlwaysGiven: (state) => `「${state}」处于任意合法数据状态`,
    invAlwaysWhen: "执行任意业务操作",
    invAlwaysThen: (clause) => `模块数据持续满足：${clause}`,
    invAlwaysTitle: "任意业务操作前后数据一致性规则均持续成立",
    invTags: ["数据一致性规则"],
    invRuleTitle: "数据一致性规则",
    caseGiven: (when) => `当前数据满足：${when}`,
    caseWhen: (call) => `执行 ${call}`,
    caseNoResult: "在有限示例范围内未找到允许的结果",
    returns: (result) => `返回「${result}」`,
    fieldUpdated: (field, before, after) => `「${field}」从 ${before} 更新为 ${after}`,
    stateUnchanged: "模块数据保持不变",
    callUnchanged: "调用成功且模块数据保持不变",
    anyOutcome: (count) => `允许以下 ${count} 种结果中的任一种（规则不规定具体选择）`,
    fieldBecomes: (field, after) => `「${field}」变为 ${after}`,
    partJoin: "，",
    outcomeUnchanged: "模块数据保持不变",
    option: (index, parts) => `允许结果 ${index}：${parts.join("，")}`,
    behaviorTags: ["正常行为"],
    refusalTitle: (clause) => `拒绝调用：违反「${clause}」`,
    refusalTags: ["拒绝调用", "调用前提"],
    refusalGiven: (counterexample) => `在以下条件下发起调用：${counterexample}`,
    refusalWhen: (operation) => `尝试执行「${operation}」`,
    refusalThen: (clause) => `调用被系统拒绝，因为未满足调用前提：${clause}`,
    wrongTitle: (clause) => `禁止错误结果：违反「${clause}」`,
    wrongTags: ["禁止错误", "结果承诺"],
    wrongGiven: (counterexample) => `在具体调用下出现错误结果：${counterexample}`,
    wrongWhen: (operation) => `核对「${operation}」的结果承诺`,
    wrongThen: (clause) => `该结果不被允许，因为违反：${clause}`,
    specGiven: "满足模块数据一致性规则",
    specWhen: (operation, signature) => `执行业务操作 ${operation}（${signature}）`,
    specThen: "满足接口输入输出约定",
    specTitle: (operation) => `「${operation}」的业务规则`,
    specTags: ["业务规则"],
    typeRuleTitle: (type) => `取值规则 · ${type}`,
    typeRuleDescription: (type, inv) => `「${type}」必须满足取值规则：${inv}`,
    typeScenarioTitle: (type) => `任意「${type}」数据必须满足取值规则`,
    typeTags: ["取值规则"],
    typeGiven: (type) => `构造一个「${type}」数据`,
    typeWhen: "校验取值规则",
    typeThen: (inv) => `必须满足：${inv}`,
    lawFailed: (count) => `发现冲突反例（${count} 项）`,
    lawPartial: (count) => `只试了一部分（未发现冲突，${count} 项）`,
    lawUnchecked: "没有核验结果",
    lawProved: (count) => `全部逻辑证毕（${count} 项）`,
    lawSampled: "抽样核验通过",
    lawNone: "无需额外核验",
    lawGiven: (signature) => `任意满足 ${signature} 的输入数据`,
    lawWhen: (law) => `核验通用恒等规则「${law}」`,
    lawThen: (name) => `规则「${name}」对所有合法输入始终成立`,
    lawStatus: (status) => `自动核验结论：${status}`,
    lawTags: zhLawTags,
    fnGiven: (signature) => `给定合法输入：${signature}`,
    fnWhen: (title, name) => `按计算规则「${title}」（${name}）计算`,
    fnThen: "相同输入始终得出相同结果（不修改外部数据）",
    fnTitle: (title) => `「${title}」的计算规则`,
    fnTags: ["计算规则"],
    participantsBackground: (participants) => `协作参与者包括：${participants.map((p) => `${p.name}${p.crashRestart ? "（可崩溃重启）" : ""}`).join("、")}`,
    contractsBackground: (contracts) => `协作涉及的业务模块包括：${contracts.map((c) => `「${c}」`).join("、")}`,
    safetyTitle: (property) => `${property} 在所有可达并发路径中持续成立`,
    safetyTags: (passed) => ["业务红线", passed ? "推演未发现冲突" : "待推演"],
    safetyGiven: "系统处于任意可达并发状态（包含乱序、重试与异常崩溃）",
    safetyWhen: "任一参与者推进协作步骤或执行业务操作",
    safetyRuleTitle: (property) => `业务红线 · ${property}`,
    witnessFallbackTags: (missed) => ["关键场景", missed ? "推演未复现" : "待推演"],
    witnessGiven: "系统从初始状态启动",
    witnessWhen: "各参与者按并发交错路径推进协作",
    witnessThen: (title) => `到达场景：${title}`,
    witnessRuleTitle: "关键业务场景与并发交错核验",
    witnessRuleDescription: "每条场景均由自动推演生成的最短复现路径导出，并已逐步骤核对各模块业务规则。",
  },
  en: {
    titled: (title, id) => `${title} (${id})`,
    contractMetaTags: ["business-rules"],
    theoryMetaTags: ["shared-rules"],
    wiringMetaTags: ["collaboration-flow"],
    traceInitial: (cells) => `the system is in its initial state (${cells.join("; ")})`,
    traceInitialAll: "every participant and business module is in its initial state",
    stepPrefix: (step) => `in step ${step}, `,
    restartOne: (lane, from, to) => `${lane} crashes and restarts (Run #${from} → Run #${to})`,
    restartJoin: "; ",
    restartFallback: (action) => `${action ?? "the process"} crashes and restarts`,
    crashEffect: (note) => `; the crash ${note}`,
    defaultActor: "a participant",
    actorWithRun: (actor, run) => run ? `${actor} (Run #${run})` : actor,
    callStep: (actor, contract, operation, args, result) => `${actor} calls ${enQuoted(operation)}${args} on ${enQuoted(contract)}${result !== null ? `, which returns ${enQuoted(result)}` : ""}`,
    systemActor: "the system",
    actionStep: (actor, action, recipients, labels) =>
      `${actor} performs ${enQuoted(action ?? "an action")}${recipients.length > 0 ? `, sending messages to ${recipients.map(enQuoted).join(", ")} (${labels.join("; ")})` : ""}`,
    advance: "the collaboration steps advance",
    safetyBroken: (headline) => `a business red-line conflict occurred: ${headline}`,
    targetReached: (goal) => `the target scenario is reached: ${goal}`,
    finalState: (changes) => `at the end, key data becomes: ${changes.map((c) => `${c.column} becomes ${c.value}`).join("; ")}`,
    inFlight: (messages) => `messages are still in flight: ${messages.map((m) => `${m.from} → ${m.to} (${m.label})${m.stale ? `, ${m.stale}` : ""}`).join("; ")}`,
    violationTags: ["red-line-conflict", "counterexample"],
    witnessTags: ["key-scenario", "reproduced"],
    stateBackground: (contract, state, fields) => `${enQuoted(contract)} maintains module data ${enQuoted(state)}, containing ${fields.map(enQuoted).join(", ")}`,
    invRejectTitle: (clause) => `Reject invalid data that breaks data consistency rules: ${clause}`,
    invRejectTags: ["data-consistency", "reject-invalid-data"],
    invRejectGiven: (counterexample) => `the following invalid data is constructed: ${counterexample}`,
    invRejectWhen: (state) => `the data consistency rules of ${enQuoted(state)} are checked`,
    invRejectThen: (clause) => `the system rejects the data because it must satisfy: ${clause}`,
    invAlwaysGiven: (state) => `${enQuoted(state)} holds valid data`,
    invAlwaysWhen: "any business operation runs",
    invAlwaysThen: (clause) => `module data continues to satisfy: ${clause}`,
    invAlwaysTitle: "Data consistency rules hold before and after every business operation",
    invTags: ["data-consistency"],
    invRuleTitle: "Data consistency rules",
    caseGiven: (when) => `current data satisfies: ${when}`,
    caseWhen: (call) => `${call} is executed`,
    caseNoResult: "no allowed outcome found within the finite example range",
    returns: (result) => `it returns ${enQuoted(result)}`,
    fieldUpdated: (field, before, after) => `${enQuoted(field)} changes from ${before} to ${after}`,
    stateUnchanged: "module data stays unchanged",
    callUnchanged: "the call succeeds and module data stays unchanged",
    anyOutcome: (count) => `any one of the following ${count} outcomes is allowed (the rule does not mandate which)`,
    fieldBecomes: (field, after) => `${enQuoted(field)} becomes ${after}`,
    partJoin: ", ",
    outcomeUnchanged: "module data stays unchanged",
    option: (index, parts) => `allowed outcome ${index}: ${parts.join(", ")}`,
    behaviorTags: ["normal-behavior"],
    refusalTitle: (clause) => `Refused call: violates ${enQuoted(clause)}`,
    refusalTags: ["refused-call", "call-prerequisite"],
    refusalGiven: (counterexample) => `the call is made under the following conditions: ${counterexample}`,
    refusalWhen: (operation) => `${enQuoted(operation)} is attempted`,
    refusalThen: (clause) => `the system refuses the call because the call prerequisite is not met: ${clause}`,
    wrongTitle: (clause) => `Forbidden outcome: violates ${enQuoted(clause)}`,
    wrongTags: ["forbidden-outcome", "guaranteed-outcome"],
    wrongGiven: (counterexample) => `a concrete call produces a wrong result: ${counterexample}`,
    wrongWhen: (operation) => `the guaranteed outcome of ${enQuoted(operation)} is checked`,
    wrongThen: (clause) => `this outcome is forbidden because it violates: ${clause}`,
    specGiven: "the module data consistency rules hold",
    specWhen: (operation, signature) => `business operation ${operation} (${signature}) runs`,
    specThen: "the input and output rules of the operation are respected",
    specTitle: (operation) => `Business rules of ${enQuoted(operation)}`,
    specTags: ["business-rule"],
    typeRuleTitle: (type) => `Value rules · ${type}`,
    typeRuleDescription: (type, inv) => `${enQuoted(type)} must satisfy the value rule: ${inv}`,
    typeScenarioTitle: (type) => `Every ${enQuoted(type)} value satisfies its value rules`,
    typeTags: ["value-rules"],
    typeGiven: (type) => `a ${enQuoted(type)} value is constructed`,
    typeWhen: "its value rules are checked",
    typeThen: (inv) => `it must satisfy: ${inv}`,
    lawFailed: (count) => `conflict counterexamples found (${count})`,
    lawPartial: (count) => `partly searched (no conflict found, ${count})`,
    lawUnchecked: "not checked",
    lawProved: (count) => `fully verified (${count})`,
    lawSampled: "sampled checks passed",
    lawNone: "no extra checks needed",
    lawGiven: (signature) => `any input that fits ${signature}`,
    lawWhen: (law) => `the always-true rule ${enQuoted(law)} is checked`,
    lawThen: (name) => `rule ${enQuoted(name)} holds for all valid inputs`,
    lawStatus: (status) => `automated check result: ${status}`,
    lawTags: enLawTags,
    fnGiven: (signature) => `given valid input: ${signature}`,
    fnWhen: (title, name) => `the calculation rule ${enQuoted(title)} (${name}) is evaluated`,
    fnThen: "the same input always yields the same result without modifying external data",
    fnTitle: (title) => `Calculation rule of ${enQuoted(title)}`,
    fnTags: ["calculation-rule"],
    participantsBackground: (participants) => `the collaborating participants are ${participants.map((p) => `${p.name}${p.crashRestart ? " (may crash and restart)" : ""}`).join(", ")}`,
    contractsBackground: (contracts) => `the business modules involved are ${contracts.map(enQuoted).join(", ")}`,
    safetyTitle: (property) => `${property} holds across all reachable concurrent paths`,
    safetyTags: (passed) => ["business-red-line", passed ? "no-conflict-found" : "pending-check"],
    safetyGiven: "the system is in any reachable concurrent state (including reordering, retries and crashes)",
    safetyWhen: "any participant takes a step or runs a business operation",
    safetyRuleTitle: (property) => `Business red line · ${property}`,
    witnessFallbackTags: (missed) => ["key-scenario", missed ? "not-reproduced" : "pending-check"],
    witnessGiven: "the system starts from its initial state",
    witnessWhen: "the participants advance along interleaved paths",
    witnessThen: (title) => `the scenario is reached: ${title}`,
    witnessRuleTitle: "Key business scenarios and concurrency checks",
    witnessRuleDescription: "Each scenario is derived from the shortest automatically reproduced path and checked step by step against each module's business rules.",
  },
};

function compactText(text: string, maxLen = 84): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1)}…`;
}

function sanitizeTag(raw: string): string {
  const cleaned = raw.trim().replace(/^@+/, "").replace(/\s+/g, "_");
  return cleaned === "" ? "rule" : cleaned;
}

function uniqueStrings(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

function kindDefaultTag(kind: GherkinScenarioKind): string {
  switch (kind) {
    case "behavior": return "normal-behavior";
    case "refusal": return "refused-call";
    case "forbidden": return "forbidden-outcome";
    case "invariant": return "data-consistency";
    case "law": return "always-true-rule";
    case "witness": return "key-scenario";
    case "violation": return "red-line-conflict";
    default: return assertNever(kind);
  }
}

export function formatGherkinFeatureText(
  feature: Omit<WorkbenchGherkinFeature, "text">,
  metaTags: readonly string[] = [],
): string {
  const lines: string[] = [];
  const headerTags = uniqueStrings(
    (metaTags.length > 0 ? metaTags : [feature.source]).map(sanitizeTag),
  );
  if (headerTags.length > 0) {
    lines.push(headerTags.map((t) => `@${t}`).join(" "));
  }
  lines.push(`Feature: ${feature.feature}`);
  if (feature.narrative.trim() !== "") {
    for (const part of feature.narrative.trim().split(/\r?\n/)) {
      lines.push(`  ${part.trim()}`);
    }
  }
  if (feature.background.length > 0) {
    lines.push("");
    lines.push("  Background:");
    for (const step of feature.background) {
      lines.push(`    ${step.keyword} ${step.text}`);
    }
  }
  for (const rule of feature.rules) {
    lines.push("");
    lines.push(`  Rule: ${rule.title}`);
    if (rule.sourceKeys.length > 0) {
      lines.push(`    # source: ${rule.sourceKeys.join(", ")}`);
    }
    if (rule.description.trim() !== "") {
      for (const part of rule.description.trim().split(/\r?\n/)) {
        lines.push(`    ${part.trim()}`);
      }
    }
    for (const scenario of rule.scenarios) {
      lines.push("");
      const rawTags = scenario.tags.length > 0 ? scenario.tags : [kindDefaultTag(scenario.kind)];
      const scTags = uniqueStrings(rawTags.map(sanitizeTag));
      if (scTags.length > 0) {
        lines.push(`    ${scTags.map((t) => `@${t}`).join(" ")}`);
      }
      lines.push(`    Scenario: ${scenario.title}`);
      if (scenario.sourceKeys.length > 0) {
        lines.push(`      # source: ${scenario.sourceKeys.join(", ")}`);
      }
      for (const step of scenario.steps) {
        lines.push(`      ${step.keyword} ${step.text}`);
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

export function deriveTraceScenario(
  locale: Locale,
  trace: Omit<WorkbenchTrace, "gherkinScenario">,
  targetMeta?: { readonly id: string; readonly title: string; readonly description: string },
): WorkbenchGherkinScenario {
  const t = TEXT[locale];
  const steps: WorkbenchGherkinStep[] = [];
  const initialRow = trace.rows.find((r) => r.kind === "initial");
  if (initialRow && initialRow.cells.length > 0) {
    steps.push({ keyword: "Given", text: t.traceInitial(initialRow.cells.map((c) => `${c.columnTitle}=${c.valuePlain}`)) });
  } else {
    steps.push({ keyword: "Given", text: t.traceInitialAll });
  }

  let hasWhen = false;
  let lastChangedCells: readonly { readonly columnTitle: string; readonly prevPlain: string | null; readonly valuePlain: string }[] = [];
  for (const row of trace.rows) {
    if (row.kind === "initial" || row.kind === "folded") continue;
    const kw = hasWhen ? "And" : "When";
    hasWhen = true;
    const stepPrefix = row.stepNumber !== null ? t.stepPrefix(row.stepNumber) : "";
    if (row.kind === "restart") {
      const desc = row.restarts.length > 0
        ? row.restarts.map((r) => t.restartOne(r.laneTitle, r.fromRun, r.toRun)).join(t.restartJoin)
        : t.restartFallback(row.actionTitle);
      const crash = row.crashNote === "" ? "" : t.crashEffect(row.crashNote);
      steps.push({ keyword: kw, text: `${stepPrefix}${desc}${crash}` });
    } else if (row.call !== null) {
      const actor = t.actorWithRun(row.actorName ?? t.defaultActor, row.run);
      const args = row.call.argsPlain.length > 0 ? `(${row.call.argsPlain.join(", ")})` : "";
      steps.push({
        keyword: kw,
        text: `${stepPrefix}${t.callStep(actor, row.call.contractTitle, row.call.operationTitle, args, row.call.resultPlain)}`,
      });
    } else {
      const actor = row.actorName ? t.actorWithRun(row.actorName, row.run) : t.systemActor;
      steps.push({
        keyword: kw,
        text: `${stepPrefix}${t.actionStep(actor, row.actionTitle ?? row.actionId, row.sentMessages.map((m) => m.toTitle), row.sentMessages.map((m) => m.labelPlain))}`,
      });
    }
    const changed = row.cells.filter((c) => c.changed);
    if (changed.length > 0) {
      lastChangedCells = changed;
    }
  }

  if (!hasWhen) {
    steps.push({ keyword: "When", text: t.advance });
  }

  if (trace.kind === "violation") {
    steps.push({ keyword: "Then", text: t.safetyBroken(trace.headline) });
  } else {
    const goalText = targetMeta?.description?.trim() || trace.detail.trim() || trace.title;
    steps.push({ keyword: "Then", text: t.targetReached(goalText) });
  }

  if (lastChangedCells.length > 0) {
    steps.push({ keyword: "And", text: t.finalState(lastChangedCells.map((c) => ({ column: c.columnTitle, value: c.valuePlain }))) });
  }

  if (trace.inFlightAtEnd.length > 0) {
    steps.push({
      keyword: "And",
      text: t.inFlight(trace.inFlightAtEnd.map((m) => ({ from: m.fromTitle, to: m.toTitle, label: m.labelPlain, stale: m.stale }))),
    });
  }

  const targetId = targetMeta?.id ?? trace.target;
  return {
    id: `trace:${trace.module}:${targetId}`,
    title: targetMeta?.title ?? trace.title,
    kind: trace.kind === "violation" ? "violation" : "witness",
    tags: [...(trace.kind === "violation" ? t.violationTags : t.witnessTags)],
    steps,
    sourceKeys: trace.kind === "violation" ? ["property:safety"] : [`target:${targetId}`],
    staleKeys: [],
    traceDiagramId: trace.diagramId,
  };
}

export function deriveContractGherkin(
  locale: Locale,
  contract: Omit<WorkbenchContract, "gherkin">,
  metaTags?: readonly string[],
): WorkbenchGherkinFeature {
  const t = TEXT[locale];
  const rules: WorkbenchGherkinRule[] = [];
  const featureName = contract.title.trim() === contract.module.trim()
    ? contract.module
    : t.titled(contract.title, contract.module);
  const background: WorkbenchGherkinStep[] = [];
  if (contract.state !== null && contract.state.fields.length > 0) {
    background.push({ keyword: "Given", text: t.stateBackground(contract.title, contract.state.title, contract.state.fields.map((f) => f.title)) });
  }

  if (contract.state !== null && (contract.state.invPlain.length > 0 || contract.state.invCounterexamples.length > 0)) {
    const st = contract.state;
    const invScenarios: WorkbenchGherkinScenario[] = [];
    const concreteCex = st.invCounterexamples.filter((c) => c.counterexample !== null);
    if (concreteCex.length > 0) {
      concreteCex.forEach((c, idx) => {
        invScenarios.push({
          id: `inv:${idx + 1}`,
          title: t.invRejectTitle(compactText(c.plainClause, 56)),
          kind: "invariant",
          tags: [...t.invRejectTags],
          steps: [
            { keyword: "Given", text: t.invRejectGiven(c.counterexample!) },
            { keyword: "When", text: t.invRejectWhen(st.title) },
            { keyword: "Then", text: t.invRejectThen(c.plainClause) },
          ],
          sourceKeys: ["inv:state"],
          staleKeys: [],
          traceDiagramId: null,
        });
      });
    } else {
      const steps: WorkbenchGherkinStep[] = [
        { keyword: "Given", text: t.invAlwaysGiven(st.title) },
        { keyword: "When", text: t.invAlwaysWhen },
      ];
      st.invPlain.forEach((clause, idx) => {
        steps.push({ keyword: idx === 0 ? "Then" : "And", text: t.invAlwaysThen(clause) });
      });
      invScenarios.push({
        id: "inv:always",
        title: t.invAlwaysTitle,
        kind: "invariant",
        tags: [...t.invTags],
        steps,
        sourceKeys: ["inv:state"],
        staleKeys: [],
        traceDiagramId: null,
      });
    }
    rules.push({
      id: "rule:inv:state",
      title: st.invTitle?.trim() || t.invRuleTitle,
      description: st.invDescription?.trim() || st.description || "",
      sourceKeys: ["inv:state"],
      staleKeys: [],
      scenarios: invScenarios,
    });
  }

  for (const op of contract.operations) {
    const sourceKey = `${op.kind === "operation" ? "op" : "fn"}:${op.name}`;
    const scenarios: WorkbenchGherkinScenario[] = [];
    const ex = op.examples;

    if (ex !== null && (ex.allowedCases.length > 0 || ex.refusals.length > 0 || ex.wrongs.length > 0)) {
      ex.allowedCases.forEach((c, idx) => {
        const steps: WorkbenchGherkinStep[] = [
          { keyword: "Given", text: t.caseGiven(c.whenPlain) },
          { keyword: "When", text: t.caseWhen(c.callPlain) },
        ];
        if (c.outcomes.length === 0) {
          steps.push({ keyword: "Then", text: t.caseNoResult });
        } else if (c.outcomes.length === 1) {
          const o = c.outcomes[0]!;
          const changes = o.diffs.filter((d) => d.changed && d.after !== null);
          if (o.resultPlain !== null) {
            steps.push({ keyword: "Then", text: t.returns(o.resultPlain) });
            if (changes.length > 0) {
              for (const d of changes) {
                steps.push({ keyword: "And", text: t.fieldUpdated(d.field, d.before, d.after!) });
              }
            } else {
              steps.push({ keyword: "And", text: t.stateUnchanged });
            }
          } else if (changes.length > 0) {
            changes.forEach((d, di) => {
              steps.push({ keyword: di === 0 ? "Then" : "And", text: t.fieldUpdated(d.field, d.before, d.after!) });
            });
          } else {
            steps.push({ keyword: "Then", text: t.callUnchanged });
          }
        } else {
          steps.push({ keyword: "Then", text: t.anyOutcome(c.outcomes.length) });
          c.outcomes.forEach((o, oi) => {
            const parts: string[] = [];
            if (o.resultPlain !== null) parts.push(t.returns(o.resultPlain));
            const changes = o.diffs.filter((d) => d.changed && d.after !== null);
            if (changes.length > 0) {
              parts.push(changes.map((d) => t.fieldBecomes(d.field, d.after!)).join(t.partJoin));
            } else {
              parts.push(t.outcomeUnchanged);
            }
            steps.push({ keyword: "And", text: t.option(oi + 1, parts) });
          });
        }
        if (c.note) {
          steps.push({ keyword: "And", text: c.note });
        }
        scenarios.push({
          id: `${op.name}:case:${idx + 1}`,
          title: `${op.title} — ${compactText(c.whenPlain, 52)}`,
          kind: "behavior",
          tags: [...t.behaviorTags],
          steps,
          sourceKeys: [sourceKey],
          staleKeys: [],
          traceDiagramId: null,
        });
      });

      ex.refusals.forEach((r, idx) => {
        if (r.counterexample === null) return;
        scenarios.push({
          id: `${op.name}:refusal:${idx + 1}`,
          title: t.refusalTitle(compactText(r.plainClause, 52)),
          kind: "refusal",
          tags: [...t.refusalTags],
          steps: [
            { keyword: "Given", text: t.refusalGiven(r.counterexample) },
            { keyword: "When", text: t.refusalWhen(op.title) },
            { keyword: "Then", text: t.refusalThen(r.plainClause) },
          ],
          sourceKeys: [sourceKey],
          staleKeys: [],
          traceDiagramId: null,
        });
      });

      ex.wrongs.forEach((w, idx) => {
        if (w.counterexample === null) return;
        scenarios.push({
          id: `${op.name}:wrong:${idx + 1}`,
          title: t.wrongTitle(compactText(w.plainClause, 52)),
          kind: "forbidden",
          tags: [...t.wrongTags],
          steps: [
            { keyword: "Given", text: t.wrongGiven(w.counterexample) },
            { keyword: "When", text: t.wrongWhen(op.title) },
            { keyword: "Then", text: t.wrongThen(w.plainClause) },
          ],
          sourceKeys: [sourceKey],
          staleKeys: [],
          traceDiagramId: null,
        });
      });
    } else {
      const steps: WorkbenchGherkinStep[] = [];
      if (op.prePlain.length > 0) {
        op.prePlain.forEach((p, idx) => {
          steps.push({ keyword: idx === 0 ? "Given" : "And", text: p });
        });
      } else {
        steps.push({ keyword: "Given", text: t.specGiven });
      }
      steps.push({ keyword: "When", text: t.specWhen(op.title, op.signaturePlain) });
      if (op.postPlain.length > 0) {
        op.postPlain.forEach((p, idx) => {
          steps.push({ keyword: idx === 0 ? "Then" : "And", text: p });
        });
      } else if (op.description.trim() !== "") {
        steps.push({ keyword: "Then", text: op.description.trim() });
      } else {
        steps.push({ keyword: "Then", text: t.specThen });
      }
      scenarios.push({
        id: `${op.name}:spec`,
        title: t.specTitle(op.title),
        kind: "behavior",
        tags: [...t.specTags],
        steps,
        sourceKeys: [sourceKey],
        staleKeys: [],
        traceDiagramId: null,
      });
    }

    rules.push({
      id: `rule:${sourceKey}`,
      title: op.title.trim() === op.name.trim() ? op.name : t.titled(op.title, op.name),
      description: op.description,
      sourceKeys: [sourceKey],
      staleKeys: [],
      scenarios,
    });
  }

  const base = {
    source: "derived" as const,
    status: "fresh" as const,
    feature: featureName,
    narrative: contract.summary,
    background,
    rules,
  };
  const tags = metaTags !== undefined ? [...metaTags, contract.module] : [...t.contractMetaTags, contract.module];
  return { ...base, text: formatGherkinFeatureText(base, tags) };
}

function formatLawStatus(t: GherkinText, state: PoVerificationState, obligations: readonly { readonly status: string }[]): string {
  switch (state) {
    case "failed":
      return t.lawFailed(obligations.filter((o) => o.status === "refuted").length);
    case "partial":
      return t.lawPartial(obligations.filter((o) => o.status === "partial").length);
    case "unchecked":
      return t.lawUnchecked;
    case "provable":
      return t.lawProved(obligations.length);
    case "sampled":
      return t.lawSampled;
    case "none":
      return t.lawNone;
    default:
      return assertNever(state);
  }
}

export function deriveTheoryGherkin(
  locale: Locale,
  theory: Omit<WorkbenchContract, "gherkin">,
): WorkbenchGherkinFeature {
  const t = TEXT[locale];
  const rules: WorkbenchGherkinRule[] = [];
  const featureName = theory.title.trim() === theory.module.trim()
    ? theory.module
    : t.titled(theory.title, theory.module);

  const ownInvTypes = theory.types.nodes.filter((n) => n.module === theory.module && n.category === "type" && n.inv !== null);
  for (const ty of ownInvTypes) {
    rules.push({
      id: `rule:type:${ty.name}`,
      title: t.typeRuleTitle(ty.name),
      description: t.typeRuleDescription(ty.name, ty.inv!.text),
      sourceKeys: [`type:${ty.name}`],
      staleKeys: [],
      scenarios: [
        {
          id: `type:${ty.name}:inv`,
          title: t.typeScenarioTitle(ty.name),
          kind: "invariant",
          tags: [...t.typeTags],
          steps: [
            { keyword: "Given", text: t.typeGiven(ty.name) },
            { keyword: "When", text: t.typeWhen },
            { keyword: "Then", text: t.typeThen(ty.inv!.text) },
          ],
          sourceKeys: [`type:${ty.name}`],
          staleKeys: [],
          traceDiagramId: null,
        },
      ],
    });
  }

  const laws = theory.operations.filter((o) => Boolean(o.isLaw));
  for (const law of laws) {
    const verificationState = classifyPoVerification(law.obligations);
    const statusText = formatLawStatus(t, verificationState, law.obligations);
    const steps: WorkbenchGherkinStep[] = [];
    if (law.prePlain.length > 0) {
      law.prePlain.forEach((p, idx) => {
        steps.push({ keyword: idx === 0 ? "Given" : "And", text: p });
      });
    } else {
      steps.push({ keyword: "Given", text: t.lawGiven(law.signaturePlain) });
    }
    steps.push({ keyword: "When", text: t.lawWhen(law.title) });
    steps.push({ keyword: "Then", text: law.description.trim() || t.lawThen(law.name) });
    steps.push({ keyword: "And", text: t.lawStatus(statusText) });
    rules.push({
      id: `rule:fn:${law.name}`,
      title: law.title,
      description: law.description,
      sourceKeys: [`fn:${law.name}`],
      staleKeys: [],
      scenarios: [
        {
          id: `law:${law.name}`,
          title: t.titled(law.title, law.name),
          kind: "law",
          tags: [...t.lawTags(verificationState)],
          steps,
          sourceKeys: [`fn:${law.name}`],
          staleKeys: [],
          traceDiagramId: null,
        },
      ],
    });
  }

  const pureFns = theory.operations.filter((o) => !o.isLaw);
  for (const fn of pureFns) {
    const steps: WorkbenchGherkinStep[] = [];
    if (fn.prePlain.length > 0) {
      fn.prePlain.forEach((p, idx) => {
        steps.push({ keyword: idx === 0 ? "Given" : "And", text: p });
      });
    } else {
      steps.push({ keyword: "Given", text: t.fnGiven(fn.signaturePlain) });
    }
    steps.push({ keyword: "When", text: t.fnWhen(fn.title, fn.name) });
    if (fn.postPlain.length > 0) {
      fn.postPlain.forEach((p, idx) => {
        steps.push({ keyword: idx === 0 ? "Then" : "And", text: p });
      });
    } else {
      steps.push({ keyword: "Then", text: fn.description.trim() || t.fnThen });
    }
    rules.push({
      id: `rule:fn:${fn.name}`,
      title: fn.title.trim() === fn.name.trim() ? fn.name : t.titled(fn.title, fn.name),
      description: fn.description,
      sourceKeys: [`fn:${fn.name}`],
      staleKeys: [],
      scenarios: [
        {
          id: `fn:${fn.name}`,
          title: t.fnTitle(fn.title),
          kind: "behavior",
          tags: [...t.fnTags],
          steps,
          sourceKeys: [`fn:${fn.name}`],
          staleKeys: [],
          traceDiagramId: null,
        },
      ],
    });
  }

  const base = {
    source: "derived" as const,
    status: "fresh" as const,
    feature: featureName,
    narrative: theory.summary,
    background: [],
    rules,
  };
  return { ...base, text: formatGherkinFeatureText(base, [...t.theoryMetaTags, theory.module]) };
}

export function deriveWiringGherkin(
  locale: Locale,
  wiring: Omit<WorkbenchWiring, "gherkin">,
): WorkbenchGherkinFeature {
  const t = TEXT[locale];
  const featureName = wiring.title.trim() === wiring.module.trim()
    ? wiring.module
    : t.titled(wiring.title, wiring.module);
  const background: WorkbenchGherkinStep[] = [];
  if (wiring.participants.length > 0) {
    background.push({ keyword: "Given", text: t.participantsBackground(wiring.participants) });
  }
  if (wiring.contracts.length > 0) {
    background.push({ keyword: background.length === 0 ? "Given" : "And", text: t.contractsBackground(wiring.contracts.map((c) => c.title)) });
  }

  const rules: WorkbenchGherkinRule[] = [];
  for (const prop of wiring.safety) {
    const violTrace = prop.status === "failed" ? (wiring.traces.violation ?? null) : null;
    const scenario: WorkbenchGherkinScenario = violTrace !== null
      ? deriveTraceScenario(locale, violTrace)
      : {
          id: `safety:${prop.id}`,
          title: t.safetyTitle(prop.title),
          kind: "invariant",
          tags: [...t.safetyTags(prop.status === "passed")],
          steps: [
            { keyword: "Given", text: t.safetyGiven },
            { keyword: "When", text: t.safetyWhen },
            { keyword: "Then", text: prop.description.trim() || prop.title },
          ],
          sourceKeys: [`property:${prop.id}`],
          staleKeys: [],
          traceDiagramId: null,
        };
    rules.push({
      id: `rule:property:${prop.id}`,
      title: t.safetyRuleTitle(prop.title),
      description: prop.description,
      sourceKeys: [`property:${prop.id}`],
      staleKeys: [],
      scenarios: [scenario],
    });
  }

  if (wiring.targets.length > 0) {
    const witnessScenarios: WorkbenchGherkinScenario[] = wiring.targets.map((target) => {
      const trace = wiring.traces[target.id];
      if (trace !== undefined) {
        return deriveTraceScenario(locale, trace, { id: target.id, title: target.title, description: target.description });
      }
      return {
        id: `target:${target.id}`,
        title: target.title,
        kind: "witness",
        tags: [...t.witnessFallbackTags(target.status === "missed")],
        steps: [
          { keyword: "Given", text: t.witnessGiven },
          { keyword: "When", text: t.witnessWhen },
          { keyword: "Then", text: target.description.trim() || t.witnessThen(target.title) },
        ],
        sourceKeys: [`target:${target.id}`],
        staleKeys: [],
        traceDiagramId: target.traceDiagramId,
      };
    });
    rules.push({
      id: "rule:witnesses",
      title: t.witnessRuleTitle,
      description: t.witnessRuleDescription,
      sourceKeys: wiring.targets.map((target) => `target:${target.id}`),
      staleKeys: [],
      scenarios: witnessScenarios,
    });
  }

  const base = {
    source: "derived" as const,
    status: "fresh" as const,
    feature: featureName,
    narrative: wiring.concern.join(" "),
    background,
    rules,
  };
  return { ...base, text: formatGherkinFeatureText(base, [...t.wiringMetaTags, wiring.module]) };
}

export function resolveAuthoredGherkin(
  authored: AuthoredGherkinFeature,
  options: {
    readonly carrier: ExplainCarrier;
    readonly kindTag: "theory" | "contract" | "behavior";
    readonly moduleName: string;
    readonly status: ExplainStatus;
    readonly itemStatus: ReadonlyMap<string, ExplainStatus>;
    readonly traceDiagramIds?: ReadonlyMap<string, string>;
  },
): WorkbenchGherkinFeature {
  const { carrier, moduleName, status, itemStatus, traceDiagramIds } = options;
  const staleOf = (keys: readonly string[]): string[] =>
    keys.filter((k) => {
      const s = itemStatus.get(`${carrier}:${moduleName}:${k}`);
      return s === "stale" || s === "orphaned";
    });

  const rules: WorkbenchGherkinRule[] = authored.rules.map((r, ri) => {
    const ruleSourceKeys = r.sourceKeys ?? [];
    const scenarios: WorkbenchGherkinScenario[] = r.scenarios.map((s, si) => {
      const scSourceKeys = s.sourceKeys ?? [];
      const traceDiagramId = s.traceTarget !== undefined
        ? (traceDiagramIds?.get(s.traceTarget) ?? null)
        : null;
      return {
        id: s.id ?? `r${ri + 1}-s${si + 1}`,
        title: s.title,
        kind: s.kind,
        tags: s.tags ?? [],
        steps: s.steps,
        sourceKeys: scSourceKeys,
        staleKeys: staleOf(scSourceKeys),
        traceDiagramId,
      };
    });
    return {
      id: r.id ?? `r${ri + 1}`,
      title: r.title,
      description: r.description ?? "",
      sourceKeys: ruleSourceKeys,
      staleKeys: staleOf(ruleSourceKeys),
      scenarios,
    };
  });

  const base = {
    source: "authored" as const,
    status,
    feature: authored.feature,
    narrative: authored.narrative ?? "",
    background: authored.background ?? [],
    rules,
  };
  return { ...base, text: formatGherkinFeatureText(base, [moduleName]) };
}
