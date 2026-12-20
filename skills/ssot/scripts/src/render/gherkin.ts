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

interface GherkinText {
  readonly titled: (title: string, id: string) => string;
  readonly traceInitial: (cells: readonly string[]) => string;
  readonly traceInitialAll: string;
  readonly stepPrefix: (step: number) => string;
  readonly restartOne: (lane: string, from: string, to: string) => string;
  readonly restartJoin: string;
  readonly restartFallback: (action: string | null) => string;
  readonly crashEffect: (note: string) => string;
  readonly defaultActor: string;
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
  readonly lawExploded: (count: number) => string;
  readonly lawProved: (count: number) => string;
  readonly lawSampled: string;
  readonly lawGiven: (signature: string) => string;
  readonly lawWhen: (law: string) => string;
  readonly lawThen: (name: string) => string;
  readonly lawStatus: (status: string) => string;
  readonly lawTags: (failed: boolean) => readonly string[];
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

const TEXT: { readonly [L in Locale]: GherkinText } = {
  zh: {
    titled: (title, id) => `${title}（${id}）`,
    traceInitial: (cells) => `系统处于初始状态（${cells.join("；")}）`,
    traceInitialAll: "所有参与角色与持久契约处于初始状态",
    stepPrefix: (step) => `第 ${step} 步：`,
    restartOne: (lane, from, to) => `${lane} 崩溃重启（#${from} → #${to}）`,
    restartJoin: "；",
    restartFallback: (action) => `${action ?? "进程"}崩溃重启`,
    crashEffect: (note) => `，${note}`,
    defaultActor: "参与者",
    callStep: (actor, contract, operation, args, result) => `${actor} 调用「${contract}」的「${operation}」${args}${result !== null ? `，返回「${result}」` : ""}`,
    systemActor: "系统",
    actionStep: (actor, action, recipients, labels) =>
      `${actor}执行「${action ?? "动作"}」${recipients.length > 0 ? `，投递消息给「${recipients.join("、")}」（${labels.join("；")}）` : ""}`,
    advance: "沿模型步骤推进状态",
    safetyBroken: (headline) => `安全底线被打破：${headline}`,
    targetReached: (goal) => `到达目标场景：${goal}`,
    finalState: (changes) => `最终关键状态收敛为：${changes.map((c) => `${c.column} 变为 ${c.value}`).join("；")}`,
    inFlight: (messages) => `仍有在途消息：${messages.map((m) => `${m.from}→${m.to}（${m.label}）${m.stale ? `，${m.stale}` : ""}`).join("；")}`,
    violationTags: ["安全违例", "模拟反例"],
    witnessTags: ["关键场景", "已验证可达"],
    stateBackground: (contract, state, fields) => `「${contract}」维护状态「${state}」，包含：${fields.map((f) => `「${f}」`).join("、")}`,
    invRejectTitle: (clause) => `拒绝违反不变量的非法状态：${clause}`,
    invRejectTags: ["状态铁律", "拒绝非法状态"],
    invRejectGiven: (counterexample) => `尝试构造数据组合：${counterexample}`,
    invRejectWhen: (state) => `校验「${state}」状态铁律`,
    invRejectThen: (clause) => `状态被契约拒绝，因为必须满足：${clause}`,
    invAlwaysGiven: (state) => `「${state}」处于任意合法状态`,
    invAlwaysWhen: "执行任意契约端口操作",
    invAlwaysThen: (clause) => `状态持续满足：${clause}`,
    invAlwaysTitle: "任意操作前后状态铁律均持续成立",
    invTags: ["状态铁律"],
    invRuleTitle: "状态铁律（每一步状态必须同时满足）",
    caseGiven: (when) => `当前状态满足：${when}`,
    caseWhen: (call) => `调用 ${call}`,
    caseNoResult: "在最小例子范围内无允许结果",
    returns: (result) => `返回「${result}」`,
    fieldUpdated: (field, before, after) => `「${field}」从 ${before} 更新为 ${after}`,
    stateUnchanged: "持久化状态保持不变",
    callUnchanged: "调用成功且状态保持不变",
    anyOutcome: (count) => `允许以下 ${count} 种结果中的任一种（契约不规定具体选择）`,
    fieldBecomes: (field, after) => `「${field}」变为 ${after}`,
    partJoin: "，",
    outcomeUnchanged: "状态不变",
    option: (index, parts) => `方案 ${index}：${parts.join("，")}`,
    behaviorTags: ["正常行为"],
    refusalTitle: (clause) => `拒绝调用：违反「${clause}」`,
    refusalTags: ["拒绝调用", "前置条件"],
    refusalGiven: (counterexample) => `调用上下文为：${counterexample}`,
    refusalWhen: (operation) => `尝试执行「${operation}」`,
    refusalThen: (clause) => `调用被契约拒绝，因为未满足前置前提：${clause}`,
    wrongTitle: (clause) => `禁止错误实现：违反「${clause}」`,
    wrongTags: ["禁止错误", "后置底线"],
    wrongGiven: (counterexample) => `在具体调用下出现错误结果：${counterexample}`,
    wrongWhen: (operation) => `校验「${operation}」的后置承诺`,
    wrongThen: (clause) => `该实现被契约禁止，因为违反：${clause}`,
    specGiven: "满足模块状态铁律",
    specWhen: (operation, signature) => `调用 ${operation}（${signature}）`,
    specThen: "遵循端口签名与边界约束",
    specTitle: (operation) => `${operation} 的端口承诺`,
    specTags: ["端口承诺"],
    typeRuleTitle: (type) => `类型不变量 · ${type}`,
    typeRuleDescription: (type, inv) => `类型 ${type} 必须满足不变式：${inv}`,
    typeScenarioTitle: (type) => `任何「${type}」值必须满足类型不变量`,
    typeTags: ["类型不变量"],
    typeGiven: (type) => `构造一个「${type}」类型的纯值实例`,
    typeWhen: "校验类型不变量",
    typeThen: (inv) => `必须满足：${inv}`,
    lawFailed: (count) => `发现反例（${count} 条）`,
    lawExploded: (count) => `组合空间超限（${count} 条）`,
    lawProved: (count) => `已证明（${count} 条证明义务）`,
    lawSampled: `QuickCheck 采样通过`,
    lawGiven: (signature) => `任意满足 ${signature} 的输入值`,
    lawWhen: (law) => `校验代数定律「${law}」`,
    lawThen: (name) => `定律 ${name} 恒为真`,
    lawStatus: (status) => `形式校验态势：${status}`,
    lawTags: (failed) => ["代数定律", failed ? "发现反例" : "QuickCheck已验"],
    fnGiven: (signature) => `给定合法输入：${signature}`,
    fnWhen: (title, name) => `计算纯函数「${title}」（${name}）`,
    fnThen: "确定性返回纯值结果",
    fnTitle: (title) => `${title} 的纯值规则`,
    fnTags: ["纯值函数"],
    participantsBackground: (participants) => `参与协作的角色包括：${participants.map((p) => `${p.name}${p.crashRestart ? "（可崩溃重启）" : ""}`).join("、")}`,
    contractsBackground: (contracts) => `接入的持久契约盒子包括：${contracts.map((c) => `「${c}」`).join("、")}`,
    safetyTitle: (property) => `${property} 在所有可达交错路径中持续成立`,
    safetyTags: (passed) => ["安全底线", passed ? "模拟已通过" : "待模拟"],
    safetyGiven: "系统处于任意可达并发状态（包含乱序、重试与故障扰动）",
    safetyWhen: "任一参与角色推进协作步骤或调用契约端口",
    safetyRuleTitle: (property) => `底线 · ${property}`,
    witnessFallbackTags: (missed) => ["关键场景", missed ? "未到达" : "待模拟"],
    witnessGiven: "系统从初始状态启动",
    witnessWhen: "各参与角色按交错路径推进协作",
    witnessThen: (title) => `到达场景：${title}`,
    witnessRuleTitle: "关键业务场景与并发交错验证",
    witnessRuleDescription: "每一条场景均由 Quint 定向模拟求得最短因果切片轨迹并回放校验 VDM 契约。",
  },
  en: {
    titled: (title, id) => `${title} (${id})`,
    traceInitial: (cells) => `the system is in its initial state (${cells.join("; ")})`,
    traceInitialAll: "every participant and persistent contract is in its initial state",
    stepPrefix: (step) => `in step ${step}, `,
    restartOne: (lane, from, to) => `${lane} crashes and restarts (#${from} → #${to})`,
    restartJoin: "; ",
    restartFallback: (action) => `${action ?? "the process"} crashes and restarts`,
    crashEffect: (note) => `; the crash ${note}`,
    defaultActor: "a participant",
    callStep: (actor, contract, operation, args, result) => `${actor} calls ${enQuoted(operation)}${args} on ${enQuoted(contract)}${result !== null ? `, which returns ${enQuoted(result)}` : ""}`,
    systemActor: "the system",
    actionStep: (actor, action, recipients, labels) =>
      `${actor} performs ${enQuoted(action ?? "an action")}${recipients.length > 0 ? `, sending messages to ${recipients.map(enQuoted).join(", ")} (${labels.join("; ")})` : ""}`,
    advance: "the state advances along the model steps",
    safetyBroken: (headline) => `a safety property is broken: ${headline}`,
    targetReached: (goal) => `the target scenario is reached: ${goal}`,
    finalState: (changes) => `the key state finally settles as: ${changes.map((c) => `${c.column} becomes ${c.value}`).join("; ")}`,
    inFlight: (messages) => `messages are still in flight: ${messages.map((m) => `${m.from}→${m.to} (${m.label})${m.stale ? `, ${m.stale}` : ""}`).join("; ")}`,
    violationTags: ["safety-violation", "simulation-counterexample"],
    witnessTags: ["key-scenario", "verified-reachable"],
    stateBackground: (contract, state, fields) => `${enQuoted(contract)} keeps the state ${enQuoted(state)}, which holds ${fields.map(enQuoted).join(", ")}`,
    invRejectTitle: (clause) => `Reject an illegal state that breaks the invariant: ${clause}`,
    invRejectTags: ["state-invariant", "reject-illegal-state"],
    invRejectGiven: (counterexample) => `an attempt to build the data combination ${counterexample}`,
    invRejectWhen: (state) => `the state invariant of ${enQuoted(state)} is checked`,
    invRejectThen: (clause) => `the contract rejects the state, because it must satisfy: ${clause}`,
    invAlwaysGiven: (state) => `${enQuoted(state)} is in any legal state`,
    invAlwaysWhen: "any contract port operation runs",
    invAlwaysThen: (clause) => `the state still satisfies: ${clause}`,
    invAlwaysTitle: "The state invariant holds before and after every operation",
    invTags: ["state-invariant"],
    invRuleTitle: "State invariant (every state must satisfy all of these)",
    caseGiven: (when) => `the current state satisfies: ${when}`,
    caseWhen: (call) => `${call} is called`,
    caseNoResult: "no allowed result exists within the smallest examples",
    returns: (result) => `it returns ${enQuoted(result)}`,
    fieldUpdated: (field, before, after) => `${enQuoted(field)} changes from ${before} to ${after}`,
    stateUnchanged: "the persisted state stays unchanged",
    callUnchanged: "the call succeeds and the state stays unchanged",
    anyOutcome: (count) => `any one of the following ${count} results is allowed (the contract does not say which)`,
    fieldBecomes: (field, after) => `${enQuoted(field)} becomes ${after}`,
    partJoin: ", ",
    outcomeUnchanged: "the state is unchanged",
    option: (index, parts) => `option ${index}: ${parts.join(", ")}`,
    behaviorTags: ["normal-behavior"],
    refusalTitle: (clause) => `Refused call: violates ${enQuoted(clause)}`,
    refusalTags: ["refused-call", "precondition"],
    refusalGiven: (counterexample) => `the call context is ${counterexample}`,
    refusalWhen: (operation) => `${enQuoted(operation)} is attempted`,
    refusalThen: (clause) => `the contract refuses the call, because the precondition is not met: ${clause}`,
    wrongTitle: (clause) => `Forbidden wrong implementation: violates ${enQuoted(clause)}`,
    wrongTags: ["forbidden-error", "postcondition"],
    wrongGiven: (counterexample) => `a concrete call produces a wrong result: ${counterexample}`,
    wrongWhen: (operation) => `the postcondition of ${enQuoted(operation)} is checked`,
    wrongThen: (clause) => `the contract forbids this implementation, because it violates: ${clause}`,
    specGiven: "the state invariant of the module holds",
    specWhen: (operation, signature) => `${operation} (${signature}) is called`,
    specThen: "the port signature and its boundary constraints are respected",
    specTitle: (operation) => `Port promise of ${operation}`,
    specTags: ["port-promise"],
    typeRuleTitle: (type) => `Type invariant · ${type}`,
    typeRuleDescription: (type, inv) => `Type ${type} must satisfy the invariant: ${inv}`,
    typeScenarioTitle: (type) => `Every ${enQuoted(type)} value satisfies the type invariant`,
    typeTags: ["type-invariant"],
    typeGiven: (type) => `a pure value of type ${enQuoted(type)} is built`,
    typeWhen: "the type invariant is checked",
    typeThen: (inv) => `it must satisfy: ${inv}`,
    lawFailed: (count) => `counterexamples found (${count})`,
    lawExploded: (count) => `combination space exceeded (${count})`,
    lawProved: (count) => `proved (${count} proof ${count === 1 ? "obligation" : "obligations"})`,
    lawSampled: "QuickCheck sampling passed",
    lawGiven: (signature) => `any input that fits ${signature}`,
    lawWhen: (law) => `the algebraic law ${enQuoted(law)} is checked`,
    lawThen: (name) => `law ${name} is always true`,
    lawStatus: (status) => `formal check status: ${status}`,
    lawTags: (failed) => ["algebraic-law", failed ? "counterexample-found" : "quickcheck-verified"],
    fnGiven: (signature) => `a valid input ${signature}`,
    fnWhen: (title, name) => `the pure function ${enQuoted(title)} (${name}) is evaluated`,
    fnThen: "it deterministically returns a pure value",
    fnTitle: (title) => `Pure value rule of ${title}`,
    fnTags: ["pure-function"],
    participantsBackground: (participants) => `the collaborating participants are ${participants.map((p) => `${p.name}${p.crashRestart ? " (may crash and restart)" : ""}`).join(", ")}`,
    contractsBackground: (contracts) => `the connected persistent contracts are ${contracts.map(enQuoted).join(", ")}`,
    safetyTitle: (property) => `${property} holds on every reachable interleaving`,
    safetyTags: (passed) => ["safety-property", passed ? "simulation-passed" : "pending-simulation"],
    safetyGiven: "the system is in any reachable concurrent state (including reordering, retries and faults)",
    safetyWhen: "any participant takes a step or calls a contract port",
    safetyRuleTitle: (property) => `Safety property · ${property}`,
    witnessFallbackTags: (missed) => ["key-scenario", missed ? "not-reached" : "pending-simulation"],
    witnessGiven: "the system starts from its initial state",
    witnessWhen: "the participants advance along interleaved paths",
    witnessThen: (title) => `the scenario is reached: ${title}`,
    witnessRuleTitle: "Key business scenarios and interleaving checks",
    witnessRuleDescription: "Each scenario is the shortest causal trace found by targeted Quint simulation, replayed against the VDM contracts.",
  },
};

function compactText(text: string, maxLen = 84): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1)}…`;
}

function sanitizeTag(raw: string): string {
  const cleaned = raw.trim().replace(/^@+/, "").replace(/\s+/g, "_");
  return cleaned === "" ? "spec" : cleaned;
}

function uniqueStrings(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function kindDefaultTag(kind: GherkinScenarioKind): string {
  switch (kind) {
    case "behavior": return "behavior";
    case "refusal": return "refusal";
    case "forbidden": return "forbidden";
    case "invariant": return "invariant";
    case "law": return "law";
    case "witness": return "witness";
    case "violation": return "violation";
  }
}

export function formatGherkinFeatureText(
  feature: Omit<WorkbenchGherkinFeature, "text">,
  metaTags: readonly string[] = [],
): string {
  const lines: string[] = [];
  const headerTags = uniqueStrings([...metaTags, feature.source].map(sanitizeTag));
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
      const scTags = uniqueStrings([kindDefaultTag(scenario.kind), ...scenario.tags].map(sanitizeTag));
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
      const actor = `${row.actorName ?? t.defaultActor}${row.run ? ` #${row.run}` : ""}`;
      const args = row.call.argsPlain.length > 0 ? `(${row.call.argsPlain.join(", ")})` : "";
      steps.push({
        keyword: kw,
        text: `${stepPrefix}${t.callStep(actor, row.call.contractTitle, row.call.operationTitle, args, row.call.resultPlain)}`,
      });
    } else {
      const actor = row.actorName ? `${row.actorName}${row.run ? ` #${row.run}` : ""}` : t.systemActor;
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
  metaTags: readonly string[] = ["vdm", "contract"],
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
  return { ...base, text: formatGherkinFeatureText(base, [...metaTags, contract.module]) };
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
    const failed = law.obligations.filter((o) => o.status === "FAILED");
    const exploded = law.obligations.filter((o) => o.status === "EXPLODED");
    const statusText = failed.length > 0
      ? t.lawFailed(failed.length)
      : exploded.length > 0
        ? t.lawExploded(exploded.length)
        : law.obligations.length > 0 && law.obligations.every((o) => o.status === "PROVABLE")
          ? t.lawProved(law.obligations.length)
          : t.lawSampled;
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
          tags: [...t.lawTags(failed.length > 0)],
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
  return { ...base, text: formatGherkinFeatureText(base, ["vdm", "theory", theory.module]) };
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
  return { ...base, text: formatGherkinFeatureText(base, ["quint", "behavior", wiring.module]) };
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
  const { carrier, kindTag, moduleName, status, itemStatus, traceDiagramIds } = options;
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
  return { ...base, text: formatGherkinFeatureText(base, [carrier, kindTag, moduleName]) };
}
