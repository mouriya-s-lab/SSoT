import type { AuthoredGherkinFeature, ExplainCarrier, ExplainStatus } from "../explain";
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
  trace: Omit<WorkbenchTrace, "gherkinScenario">,
  targetMeta?: { readonly id: string; readonly title: string; readonly description: string },
): WorkbenchGherkinScenario {
  const steps: WorkbenchGherkinStep[] = [];
  const initialRow = trace.rows.find((r) => r.kind === "initial");
  if (initialRow && initialRow.cells.length > 0) {
    const initSummary = initialRow.cells.map((c) => `${c.columnTitle}=${c.valuePlain}`).join("；");
    steps.push({ keyword: "Given", text: `系统处于初始状态（${initSummary}）` });
  } else {
    steps.push({ keyword: "Given", text: "所有参与角色与持久契约处于初始状态" });
  }

  let hasWhen = false;
  let lastChangedCells: readonly { readonly columnTitle: string; readonly prevPlain: string | null; readonly valuePlain: string }[] = [];
  for (const row of trace.rows) {
    if (row.kind === "initial" || row.kind === "folded") continue;
    const kw = hasWhen ? "And" : "When";
    hasWhen = true;
    const stepPrefix = row.stepNumber !== null ? `第 ${row.stepNumber} 步：` : "";
    if (row.kind === "restart") {
      const desc = row.restarts.length > 0
        ? row.restarts.map((r) => `${r.laneTitle} 崩溃重启（#${r.fromRun} → #${r.toRun}，进程内状态丢失，持久契约与在途消息保留）`).join("；")
        : `${row.actionTitle ?? "进程"}崩溃重启`;
      steps.push({ keyword: kw, text: `${stepPrefix}${desc}` });
    } else if (row.call !== null) {
      const actor = `${row.actorName ?? "参与者"}${row.runLabel ? ` #${row.runLabel}` : ""}`;
      const args = row.call.argsPlain.length > 0 ? `(${row.call.argsPlain.join(", ")})` : "";
      const ret = row.call.resultPlain !== null ? `，返回「${row.call.resultPlain}」` : "";
      steps.push({
        keyword: kw,
        text: `${stepPrefix}${actor} 调用「${row.call.contractTitle}」的「${row.call.operationTitle}」${args}${ret}`,
      });
    } else {
      const actor = row.actorName ? `${row.actorName}${row.runLabel ? ` #${row.runLabel}` : ""}` : "系统";
      const sent = row.sentMessages.length > 0
        ? `，投递消息给「${row.sentMessages.map((m) => m.toTitle).join("、")}」（${row.sentMessages.map((m) => m.labelPlain).join("；")}）`
        : "";
      steps.push({ keyword: kw, text: `${stepPrefix}${actor}执行「${row.actionTitle ?? row.actionId ?? "动作"}」${sent}` });
    }
    const changed = row.cells.filter((c) => c.changed);
    if (changed.length > 0) {
      lastChangedCells = changed;
    }
  }

  if (!hasWhen) {
    steps.push({ keyword: "When", text: "沿模型步骤推进状态" });
  }

  if (trace.kind === "violation") {
    steps.push({ keyword: "Then", text: `安全底线被打破：${trace.headline}` });
  } else {
    const goalText = targetMeta?.description?.trim() || trace.detail.trim() || trace.title;
    steps.push({ keyword: "Then", text: `到达目标场景：${goalText}` });
  }

  if (lastChangedCells.length > 0) {
    const diffSummary = lastChangedCells
      .map((c) => `${c.columnTitle} 变为 ${c.valuePlain}`)
      .join("；");
    steps.push({ keyword: "And", text: `最终关键状态收敛为：${diffSummary}` });
  }

  if (trace.inFlightAtEnd.length > 0) {
    const inflightText = trace.inFlightAtEnd
      .map((m) => `${m.fromTitle}→${m.toTitle}（${m.labelPlain}）${m.stale ? `，${m.stale}` : ""}`)
      .join("；");
    steps.push({ keyword: "And", text: `仍有在途消息：${inflightText}` });
  }

  const targetId = targetMeta?.id ?? trace.target;
  return {
    id: `trace:${trace.module}:${targetId}`,
    title: targetMeta?.title ?? trace.title,
    kind: trace.kind === "violation" ? "violation" : "witness",
    tags: trace.kind === "violation" ? ["安全违例", "模拟反例"] : ["关键场景", "已验证可达"],
    steps,
    sourceKeys: trace.kind === "violation" ? ["property:safety"] : [`target:${targetId}`],
    staleKeys: [],
    traceDiagramId: trace.diagramId,
  };
}

export function deriveContractGherkin(
  contract: Omit<WorkbenchContract, "gherkin">,
  metaTags: readonly string[] = ["vdm", "contract"],
): WorkbenchGherkinFeature {
  const rules: WorkbenchGherkinRule[] = [];
  const featureName = contract.title.trim() === contract.module.trim()
    ? contract.module
    : `${contract.title}（${contract.module}）`;
  const background: WorkbenchGherkinStep[] = [];
  if (contract.state !== null && contract.state.fields.length > 0) {
    const fieldNames = contract.state.fields.map((f) => `「${f.title}」`).join("、");
    background.push({ keyword: "Given", text: `「${contract.title}」维护状态「${contract.state.title}」，包含：${fieldNames}` });
  }

  if (contract.state !== null && (contract.state.invPlain.length > 0 || contract.state.invCounterexamples.length > 0)) {
    const st = contract.state;
    const invScenarios: WorkbenchGherkinScenario[] = [];
    const concreteCex = st.invCounterexamples.filter((c) => c.counterexample !== null);
    if (concreteCex.length > 0) {
      concreteCex.forEach((c, idx) => {
        invScenarios.push({
          id: `inv:${idx + 1}`,
          title: `拒绝违反不变量的非法状态：${compactText(c.plainClause, 56)}`,
          kind: "invariant",
          tags: ["状态铁律", "拒绝非法状态"],
          steps: [
            { keyword: "Given", text: `尝试构造数据组合：${c.counterexample}` },
            { keyword: "When", text: `校验「${st.title}」状态铁律` },
            { keyword: "Then", text: `状态被契约拒绝，因为必须满足：${c.plainClause}` },
          ],
          sourceKeys: ["inv:state"],
          staleKeys: [],
          traceDiagramId: null,
        });
      });
    } else {
      const steps: WorkbenchGherkinStep[] = [
        { keyword: "Given", text: `「${st.title}」处于任意合法状态` },
        { keyword: "When", text: "执行任意契约端口操作" },
      ];
      st.invPlain.forEach((clause, idx) => {
        steps.push({ keyword: idx === 0 ? "Then" : "And", text: `状态持续满足：${clause}` });
      });
      invScenarios.push({
        id: "inv:always",
        title: "任意操作前后状态铁律均持续成立",
        kind: "invariant",
        tags: ["状态铁律"],
        steps,
        sourceKeys: ["inv:state"],
        staleKeys: [],
        traceDiagramId: null,
      });
    }
    rules.push({
      id: "rule:inv:state",
      title: st.invTitle?.trim() || "状态铁律（每一步状态必须同时满足）",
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
          { keyword: "Given", text: `当前状态满足：${c.whenPlain}` },
          { keyword: "When", text: `调用 ${c.callPlain}` },
        ];
        if (c.outcomes.length === 0) {
          steps.push({ keyword: "Then", text: "在最小例子范围内无允许结果" });
        } else if (c.outcomes.length === 1) {
          const o = c.outcomes[0]!;
          const changes = o.diffs.filter((d) => d.changed && d.after !== null);
          if (o.resultPlain !== null) {
            steps.push({ keyword: "Then", text: `返回「${o.resultPlain}」` });
            if (changes.length > 0) {
              for (const d of changes) {
                steps.push({ keyword: "And", text: `「${d.field}」从 ${d.before} 更新为 ${d.after}` });
              }
            } else {
              steps.push({ keyword: "And", text: "持久化状态保持不变" });
            }
          } else if (changes.length > 0) {
            changes.forEach((d, di) => {
              steps.push({ keyword: di === 0 ? "Then" : "And", text: `「${d.field}」从 ${d.before} 更新为 ${d.after}` });
            });
          } else {
            steps.push({ keyword: "Then", text: "调用成功且状态保持不变" });
          }
        } else {
          steps.push({ keyword: "Then", text: `允许以下 ${c.outcomes.length} 种结果中的任一种（契约不规定具体选择）` });
          c.outcomes.forEach((o, oi) => {
            const parts: string[] = [];
            if (o.resultPlain !== null) parts.push(`返回「${o.resultPlain}」`);
            const changes = o.diffs.filter((d) => d.changed && d.after !== null);
            if (changes.length > 0) {
              parts.push(changes.map((d) => `「${d.field}」变为 ${d.after}`).join("，"));
            } else {
              parts.push("状态不变");
            }
            steps.push({ keyword: "And", text: `方案 ${oi + 1}：${parts.join("，")}` });
          });
        }
        if (c.note) {
          steps.push({ keyword: "And", text: c.note });
        }
        scenarios.push({
          id: `${op.name}:case:${idx + 1}`,
          title: `${op.title} — ${compactText(c.whenPlain, 52)}`,
          kind: "behavior",
          tags: ["正常行为"],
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
          title: `拒绝调用：违反「${compactText(r.plainClause, 52)}」`,
          kind: "refusal",
          tags: ["拒绝调用", "前置条件"],
          steps: [
            { keyword: "Given", text: `调用上下文为：${r.counterexample}` },
            { keyword: "When", text: `尝试执行「${op.title}」` },
            { keyword: "Then", text: `调用被契约拒绝，因为未满足前置前提：${r.plainClause}` },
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
          title: `禁止错误实现：违反「${compactText(w.plainClause, 52)}」`,
          kind: "forbidden",
          tags: ["禁止错误", "后置底线"],
          steps: [
            { keyword: "Given", text: `在具体调用下出现错误结果：${w.counterexample}` },
            { keyword: "When", text: `校验「${op.title}」的后置承诺` },
            { keyword: "Then", text: `该实现被契约禁止，因为违反：${w.plainClause}` },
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
        steps.push({ keyword: "Given", text: "满足模块状态铁律" });
      }
      steps.push({ keyword: "When", text: `调用 ${op.title}（${op.signaturePlain}）` });
      if (op.postPlain.length > 0) {
        op.postPlain.forEach((p, idx) => {
          steps.push({ keyword: idx === 0 ? "Then" : "And", text: p });
        });
      } else if (op.description.trim() !== "") {
        steps.push({ keyword: "Then", text: op.description.trim() });
      } else {
        steps.push({ keyword: "Then", text: "遵循端口签名与边界约束" });
      }
      scenarios.push({
        id: `${op.name}:spec`,
        title: `${op.title} 的端口承诺`,
        kind: "behavior",
        tags: ["端口承诺"],
        steps,
        sourceKeys: [sourceKey],
        staleKeys: [],
        traceDiagramId: null,
      });
    }

    rules.push({
      id: `rule:${sourceKey}`,
      title: op.title.trim() === op.name.trim() ? op.name : `${op.title}（${op.name}）`,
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
  theory: Omit<WorkbenchContract, "gherkin">,
): WorkbenchGherkinFeature {
  const rules: WorkbenchGherkinRule[] = [];
  const featureName = theory.title.trim() === theory.module.trim()
    ? theory.module
    : `${theory.title}（${theory.module}）`;

  const ownInvTypes = theory.types.nodes.filter((n) => n.module === theory.module && n.category === "type" && n.inv !== null);
  for (const t of ownInvTypes) {
    rules.push({
      id: `rule:type:${t.name}`,
      title: `类型不变量 · ${t.name}`,
      description: `类型 ${t.name} 必须满足不变式：${t.inv!.text}`,
      sourceKeys: [`type:${t.name}`],
      staleKeys: [],
      scenarios: [
        {
          id: `type:${t.name}:inv`,
          title: `任何「${t.name}」值必须满足类型不变量`,
          kind: "invariant",
          tags: ["类型不变量"],
          steps: [
            { keyword: "Given", text: `构造一个「${t.name}」类型的纯值实例` },
            { keyword: "When", text: "校验类型不变量" },
            { keyword: "Then", text: `必须满足：${t.inv!.text}` },
          ],
          sourceKeys: [`type:${t.name}`],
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
      ? `发现反例（${failed.length} 条）`
      : exploded.length > 0
        ? `组合空间超限（${exploded.length} 条）`
        : law.obligations.length > 0 && law.obligations.every((o) => o.status === "PROVABLE")
          ? `已证明（${law.obligations.length} 条证明义务）`
          : `QuickCheck 采样通过`;
    const steps: WorkbenchGherkinStep[] = [];
    if (law.prePlain.length > 0) {
      law.prePlain.forEach((p, idx) => {
        steps.push({ keyword: idx === 0 ? "Given" : "And", text: p });
      });
    } else {
      steps.push({ keyword: "Given", text: `任意满足 ${law.signaturePlain} 的输入值` });
    }
    steps.push({ keyword: "When", text: `校验代数定律「${law.title}」` });
    steps.push({ keyword: "Then", text: law.description.trim() || `定律 ${law.name} 恒为真` });
    steps.push({ keyword: "And", text: `形式校验态势：${statusText}` });
    rules.push({
      id: `rule:fn:${law.name}`,
      title: law.title,
      description: law.description,
      sourceKeys: [`fn:${law.name}`],
      staleKeys: [],
      scenarios: [
        {
          id: `law:${law.name}`,
          title: `${law.title}（${law.name}）`,
          kind: "law",
          tags: ["代数定律", failed.length > 0 ? "发现反例" : "QuickCheck已验"],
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
      steps.push({ keyword: "Given", text: `给定合法输入：${fn.signaturePlain}` });
    }
    steps.push({ keyword: "When", text: `计算纯函数「${fn.title}」（${fn.name}）` });
    if (fn.postPlain.length > 0) {
      fn.postPlain.forEach((p, idx) => {
        steps.push({ keyword: idx === 0 ? "Then" : "And", text: p });
      });
    } else {
      steps.push({ keyword: "Then", text: fn.description.trim() || "确定性返回纯值结果" });
    }
    rules.push({
      id: `rule:fn:${fn.name}`,
      title: fn.title.trim() === fn.name.trim() ? fn.name : `${fn.title}（${fn.name}）`,
      description: fn.description,
      sourceKeys: [`fn:${fn.name}`],
      staleKeys: [],
      scenarios: [
        {
          id: `fn:${fn.name}`,
          title: `${fn.title} 的纯值规则`,
          kind: "behavior",
          tags: ["纯值函数"],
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
  wiring: Omit<WorkbenchWiring, "gherkin">,
): WorkbenchGherkinFeature {
  const featureName = wiring.title.trim() === wiring.module.trim()
    ? wiring.module
    : `${wiring.title}（${wiring.module}）`;
  const background: WorkbenchGherkinStep[] = [];
  if (wiring.participants.length > 0) {
    const names = wiring.participants.map((p) => `${p.name}${p.crashRestart ? "（可崩溃重启）" : ""}`).join("、");
    background.push({ keyword: "Given", text: `参与协作的角色包括：${names}` });
  }
  if (wiring.contracts.length > 0) {
    const names = wiring.contracts.map((c) => `「${c.title}」`).join("、");
    background.push({ keyword: background.length === 0 ? "Given" : "And", text: `接入的持久契约盒子包括：${names}` });
  }

  const rules: WorkbenchGherkinRule[] = [];
  for (const prop of wiring.safety) {
    const violTrace = prop.status === "failed" ? (wiring.traces.violation ?? null) : null;
    const scenario: WorkbenchGherkinScenario = violTrace !== null
      ? deriveTraceScenario(violTrace)
      : {
          id: `safety:${prop.id}`,
          title: `${prop.title} 在所有可达交错路径中持续成立`,
          kind: "invariant",
          tags: ["安全底线", prop.status === "passed" ? "模拟已通过" : "待模拟"],
          steps: [
            { keyword: "Given", text: "系统处于任意可达并发状态（包含乱序、重试与故障扰动）" },
            { keyword: "When", text: "任一参与角色推进协作步骤或调用契约端口" },
            { keyword: "Then", text: prop.description.trim() || prop.title },
          ],
          sourceKeys: [`property:${prop.id}`],
          staleKeys: [],
          traceDiagramId: null,
        };
    rules.push({
      id: `rule:property:${prop.id}`,
      title: `底线 · ${prop.title}`,
      description: prop.description,
      sourceKeys: [`property:${prop.id}`],
      staleKeys: [],
      scenarios: [scenario],
    });
  }

  if (wiring.targets.length > 0) {
    const witnessScenarios: WorkbenchGherkinScenario[] = wiring.targets.map((t) => {
      const trace = wiring.traces[t.id];
      if (trace !== undefined) {
        return deriveTraceScenario(trace, { id: t.id, title: t.title, description: t.description });
      }
      return {
        id: `target:${t.id}`,
        title: t.title,
        kind: "witness",
        tags: ["关键场景", t.status === "missed" ? "未到达" : "待模拟"],
        steps: [
          { keyword: "Given", text: "系统从初始状态启动" },
          { keyword: "When", text: "各参与角色按交错路径推进协作" },
          { keyword: "Then", text: t.description.trim() || `到达场景：${t.title}` },
        ],
        sourceKeys: [`target:${t.id}`],
        staleKeys: [],
        traceDiagramId: t.traceDiagramId,
      };
    });
    rules.push({
      id: "rule:witnesses",
      title: "关键业务场景与并发交错验证",
      description: "每一条场景均由 Quint 定向模拟求得最短因果切片轨迹并回放校验 VDM 契约。",
      sourceKeys: wiring.targets.map((t) => `target:${t.id}`),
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
