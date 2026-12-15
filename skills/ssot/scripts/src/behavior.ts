// 行为验证阶段：对每个可运行模块用 quint run 模拟，检查 val safety；
// 再对每个覆盖目标（val witness*）做以它为终点的定向模拟。返回全部轨迹供回放阶段使用。
import { join } from "node:path";
import { compiledIrOf, errorDiagnostics, runRustSimulation, type QuintDecl, type QuintModule, type VirtualStage } from "./compile/quint";
import { type Diagnostic, type Subject, assertNever, diag, global } from "./diag";
import { type ItfState, type ItfTrace, type ItfValue, materializeTrace } from "./itf";

export const SIMULATION = { samples: 100, steps: 30, seed: "20261103", deadlineMs: 600_000 } as const;

export interface CoverOptions {
  /** 每个覆盖目标以 samples 为搜索预算；deadlineMs 只作进程保险丝。 */
  readonly samples: number;
  readonly steps: number;
  readonly seed: string;
  readonly deadlineMs: number;
  readonly callModules: ReadonlySet<string> | null;
  readonly nTraces?: number;
  readonly virtual?: VirtualStage;
}

export interface Coverage {
  readonly traces: readonly ItfTrace[];
  readonly diagnostics: readonly Diagnostic[];
  /** 覆盖目标 → 到达它的轨迹长度（状态数）与耗时。 */
  readonly reached: ReadonlyMap<string, { readonly states: number; readonly ms: number; readonly trace: ItfTrace }>;
  readonly violation: ItfTrace | null;
}

/** Only compiler-resolved same-module references participate in scope dependency traversal. */
function relatedToScope(q: QuintModule, witness: QuintDecl, modules: ReadonlySet<string> | null): boolean {
  if (modules === null) return true;
  const decls = new Map(q.decls.map((d) => [d.name, d]));
  const seen = new Set<string>();
  const visit = (d: QuintDecl): boolean => {
    if (seen.has(d.name)) return false;
    seen.add(d.name);
    if (d.modules.some((m) => modules.has(m)) || (d.varType !== null && modules.has(d.varType.module))) return true;
    return d.references.some((name) => {
      const referenced = decls.get(name);
      return referenced !== undefined && visit(referenced);
    });
  };
  return visit(witness);
}

/**
 * 随机模拟不保证走到少见的交错（例如 release 之后才回复的 reserve）。设计在 Quint 里用 `val witness*` 声明必须覆盖的情形；
 * 这里对每个目标做以它为终点的定向模拟（`--invariant safety` 加以目标为停止条件的观察，由 Quint 自己求值）：途中每个状态都检查 safety，
 * 违反即报 behavior.run 且不算到达；全程满足 safety 地到达目标才得到一条覆盖轨迹交给回放。
 * 不用 quint verify：Apalache 在这里会把不可达的目标报成可达（见 REPORT §7），
 * 而且在 B2 的契约上被 Quint 0.33.1 的展平器缺陷挡住。
 */
export async function coverWitnesses(file: string, q: QuintModule, outDir: string, opts: CoverOptions): Promise<Coverage> {
  const witnesses = q.decls.filter((d) => d.kind === "val" && d.name.startsWith("witness") && relatedToScope(q, d, opts.callModules));
  const plans = witnesses.map((witness) => planWitness(q, witness, opts.steps));
  // 各目标的搜索互不依赖（各自的进程、seed 与输出目录），并发运行，并发数由 quint 的进程池限定。进程池按调用先后放行，
  // 所以步数上限大的先启动：最慢的搜索不排在短搜索后面。结果仍按声明次序汇总，输出与回放次序不随启动或完成先后变化。
  const stepsOf = (p: WitnessPlan): number => (p.kind === "search" ? p.steps : 0);
  const searches = new Array<Promise<Search>>(plans.length);
  for (const i of plans.keys().toArray().sort((a, b) => stepsOf(plans[b]!) - stepsOf(plans[a]!))) {
    const plan = plans[i]!;
    switch (plan.kind) {
      case "search":
        searches[i] = searchWitness(file, q, plan, outDir, opts);
        break;
      case "invalid":
        searches[i] = Promise.resolve({ kind: "missed", diagnostic: plan.diagnostic });
        break;
      default:
        assertNever(plan);
    }
  }
  const traces: ItfTrace[] = [];
  const diagnostics: Diagnostic[] = [];
  const reached = new Map<string, { states: number; ms: number; trace: ItfTrace }>();
  let violation: ItfTrace | null = null;
  for (const [i, s] of (await Promise.all(searches)).entries()) {
    switch (s.kind) {
      case "reached":
        traces.push(s.trace);
        reached.set(witnesses[i]!.name, { states: s.trace.states.length, ms: s.ms, trace: s.trace });
        break;
      case "violated":
        traces.push(s.trace);
        diagnostics.push(s.diagnostic);
        if (violation === null || s.trace.states.length < violation.states.length) violation = s.trace;
        break;
      case "missed":
        diagnostics.push(s.diagnostic);
        break;
      default:
        assertNever(s);
    }
  }
  return { traces, diagnostics, reached, violation };
}

type Search =
  | { readonly kind: "reached"; readonly trace: ItfTrace; readonly ms: number }
  | { readonly kind: "violated"; readonly trace: ItfTrace; readonly diagnostic: Diagnostic }
  | { readonly kind: "missed"; readonly diagnostic: Diagnostic };

type WitnessPlan =
  | { readonly kind: "search"; readonly witness: QuintDecl; readonly steps: number }
  | { readonly kind: "invalid"; readonly diagnostic: Diagnostic };

/** 目标的步数上限：`pure val maxSteps_<目标>` 的正整数字面量，没有时用默认步数。 */
function planWitness(q: QuintModule, witness: QuintDecl, defaultSteps: number): WitnessPlan {
  const bound = q.decls.find((d) => d.name === `maxSteps_${witness.name}`);
  if (bound && (bound.kind !== "pureval" || bound.intLiteral === null || !Number.isSafeInteger(bound.intLiteral) || bound.intLiteral <= 0))
    return { kind: "invalid", diagnostic: diag("behavior.call", global, bound.at, `maxSteps_${witness.name} 必须是 pure val 的正整数字面量`) };
  return { kind: "search", witness, steps: bound?.intLiteral ?? defaultSteps };
}

async function searchWitness(file: string, q: QuintModule, plan: { readonly witness: QuintDecl; readonly steps: number }, outDir: string, opts: CoverOptions): Promise<Search> {
  const { witness, steps } = plan;
  const w = witness.name;
  const at = witness.at;
  const dir = join(outDir, `${q.name}.cover.${w}`);
  const out = await runRustSimulation({
    file,
    stage: q.stage,
    virtual: opts.virtual,
    main: q.name,
    invariant: "safety",
    stopWhen: w,
    maxSamples: opts.samples,
    nTraces: opts.nTraces && opts.nTraces > 1 ? opts.nTraces : 1,
    maxSteps: steps,
    seed: opts.seed,
    mbt: true,
    outItfDir: dir,
    workDir: outDir,
    deadlineMs: opts.deadlineMs,
  });
  const ms = out.ms;
  switch (out.kind) {
    case "timeout":
      return { kind: "missed", diagnostic: diag("resource.deadline", global, at, `${q.name} 的覆盖目标 ${w} 搜索超过截止 ${opts.deadlineMs / 1000}s 被终止；验证未完成（${ms}ms）`, "warning") };
    case "ok":
      return { kind: "missed", diagnostic: diag("replay.incomplete", global, at, `验证不完整：覆盖目标 ${w} 在定向模拟 ${opts.samples} 次 × ${steps} 步内没有到达（${out.kind}，${ms}ms）`) };
    case "violation": {
      const bad = out.traces.filter((t) => t.status === "violation").sort((a, b) => a.states.length - b.states.length)[0]!;
      materializeTrace(bad);
      const path = bad.states.map((s) => s.action ?? "?").join(" → ");
      return {
        kind: "violated",
        trace: bad,
        diagnostic: diag("behavior.run", global, at, `${q.name} 的 safety 在覆盖目标 ${w} 的定向模拟（${steps} 步上限）中被违反，不算到达该目标；轨迹 ${bad.file}：${path}；ssot render 与 ssot serve 把它画成 trace:${q.name}:violation`),
      };
    }
    case "observed": {
      const found = out.traces[0]!;
      if (found.states.length < 2)
        return { kind: "missed", diagnostic: diag("behavior.call", global, at, `覆盖目标 ${w} 在 init 初态已成立，未经过任何 step；覆盖目标必须经状态推进到达`) };
      return { kind: "reached", trace: found, ms };
    }
    case "failed":
      return { kind: "missed", diagnostic: diag("behavior.run", global, at, `${q.name} 的覆盖目标 ${w} 定向模拟出错（${out.status}）：${out.errors.map((e) => e.explanation.trim()).filter((e) => e !== "").join("；") || "Quint 没有给出错误说明"}`) };
    default:
      return assertNever(out);
  }
}

interface ProbeIr {
  readonly modules: readonly { readonly name: string; readonly declarations: readonly { readonly kind: string; readonly name?: string; readonly qualifier?: string; readonly protoName?: string; readonly fromSource?: string }[] }[];
}

export async function probeConjuncts(behaviorDir: string, module: QuintModule, state: ItfState, names: readonly string[], materialize?: () => void): Promise<boolean[]> {
  materialize?.();
  const ir = compiledIrOf<ProbeIr>(module);
  const self = ir.modules.find((m) => m.name === module.name);
  if (!self) throw new Error(`IR 里没有模块 ${module.name}`);
  const imports = self.declarations.flatMap((d) => d.kind === "import" && d.protoName !== undefined && d.fromSource !== undefined ? [[d.protoName, d.fromSource] as const] : []);
  const constructors = new Map<string, { readonly prefix: string; readonly unit: boolean }[]>();
  const scan = (owner: string, prefix: string): void => {
    for (const d of ir.modules.find((m) => m.name === owner)?.declarations ?? []) {
      if (d.kind !== "def" || d.name === undefined || (d.qualifier !== "val" && d.qualifier !== "def")) continue;
      (constructors.get(d.name) ?? constructors.set(d.name, []).get(d.name)!).push({ prefix, unit: d.qualifier === "val" });
    }
  };
  scan(module.name, "");
  for (const [proto] of imports) scan(proto, `Q_${proto}::`);
  const literal = (v: ItfValue): string => {
    switch (v.t) {
      case "str": return JSON.stringify(v.v);
      case "int": return v.v.toString();
      case "bool": return String(v.v);
      case "tup": return `(${v.items.map(literal).join(", ")})`;
      case "list": return `[${v.items.map(literal).join(", ")}]`;
      case "set": return `Set(${v.items.map(literal).join(", ")})`;
      case "map": return `Map(${v.entries.map(([k, x]) => `${literal(k)} -> ${literal(x)}`).join(", ")})`;
      case "rec": return `{ ${[...v.fields].map(([k, x]) => `${k}: ${literal(x)}`).join(", ")} }`;
      case "variant": {
        const found = constructors.get(v.tag) ?? [];
        if (found.length !== 1) throw new Error(`轨迹里的变体 ${v.tag} 在 ${module.name} 可见的模块里${found.length === 0 ? "找不到构造子" : "有多个同名构造子"}`);
        const c = found[0]!;
        return c.unit ? `${c.prefix}${v.tag}` : `${c.prefix}${v.tag}(${literal(v.value)})`;
      }
      default: return assertNever(v);
    }
  };
  const vars = [...state.vars.keys()];
  const probe = `__ssot_probe_${module.name}`;
  const file = join(behaviorDir, `${probe}.qnt`);
  await Bun.write(file, [
    `module ${probe} {`,
    `  import ${module.name}.* from "./${module.name}"`,
    ...imports.map(([proto, from]) => `  import ${proto} as Q_${proto} from "${from}"`),
    "  var ssotProbe: List[bool]",
    `  action ssotProbeInit = all { ${vars.map((name) => `${name}' = ${literal(state.vars.get(name)!)}`).join(", ")}, ssotProbe' = [] }`,
    `  action ssotProbeStep = all { ${vars.map((name) => `${name}' = ${name}`).join(", ")}, ssotProbe' = [${names.join(", ")}] }`,
    "}",
    "",
  ].join("\n"));
  const dir = join(behaviorDir, `${probe}.itf`);
  const out = await runRustSimulation({
    file,
    main: probe,
    init: "ssotProbeInit",
    step: "ssotProbeStep",
    invariant: null,
    maxSamples: 1,
    nTraces: 1,
    maxSteps: 1,
    seed: "1",
    mbt: false,
    outItfDir: dir,
    workDir: behaviorDir,
    deadlineMs: 300_000,
  });
  if (out.kind === "timeout") throw new Error(`${module.name} 的性质求值超过截止`);
  if (out.kind !== "ok") {
    const errs = out.kind === "failed" ? out.errors.map((e) => e.explanation).join("；") : "";
    throw new Error(`${module.name} 的性质求值失败（${out.kind === "failed" ? out.status : out.kind}）：${errs}`);
  }
  const result = out.traces[0]?.states.at(-1)?.vars.get("ssotProbe");
  if (result?.t !== "list" || result.items.length !== names.length) throw new Error(`${module.name} 的性质求值没有给出 ${names.length} 个结果`);
  return result.items.map((x) => {
    if (x.t !== "bool") throw new Error(`${module.name} 的性质求值给出了非布尔值`);
    return x.v;
  });
}

export interface RunOptions {
  readonly samples: number;
  readonly steps: number;
  readonly seed: string;
  /** quint run 的截止（毫秒）。 */
  readonly deadlineMs: number;
}

export interface BehaviorRun {
  readonly module: string;
  readonly traces: readonly ItfTrace[];
  readonly violation: ItfTrace | null;
  readonly diagnostics: readonly Diagnostic[];
  /** 模拟进程本身的运行时间（不含排队）。 */
  readonly ms: number;
}

/** Call 值（contract::Call）里的模块名；NoCall 返回 null。 */
export function callModuleOf(v: ItfValue | undefined): string | null {
  if (!v || v.t !== "variant" || v.tag === "NoCall") return null;
  return v.tag;
}

export async function runBehavior(
  file: string,
  module: string,
  callVar: string | null,
  outDir: string,
  opts: RunOptions,
  mapFile: (f: string) => string,
  subjectOfModules: (mods: readonly string[]) => Subject,
  stage?: unknown,
  virtual?: VirtualStage,
): Promise<BehaviorRun> {
  const itfDir = join(outDir, `${module}.itf`);
  const out = await runRustSimulation({
    file,
    stage,
    virtual,
    main: module,
    invariant: "safety",
    maxSamples: opts.samples,
    nTraces: opts.samples,
    maxSteps: opts.steps,
    seed: opts.seed,
    mbt: true,
    outItfDir: itfDir,
    workDir: outDir,
    deadlineMs: opts.deadlineMs,
  });
  const ms = out.ms;
  switch (out.kind) {
    case "timeout":
      return { module, traces: [], violation: null, ms, diagnostics: [diag("resource.deadline", global, null, `${module} 的模拟超过截止 ${opts.deadlineMs / 1000}s 被终止；验证未完成`, "warning")] };
    case "ok":
    case "observed":
      return { module, traces: out.traces, violation: null, ms, diagnostics: [] };
    case "violation": {
      const bad = out.traces.find((t) => t.status === "violation") ?? out.traces.at(-1);
      if (bad !== undefined) materializeTrace(bad);
      const calls = callVar && bad ? bad.states.map((s) => callModuleOf(s.vars.get(callVar))).filter((m): m is string => m !== null) : [];
      const last = calls.at(-1);
      const steps = bad ? bad.states.map((s) => s.action ?? "?").join(" → ") : "（没有轨迹）";
      return {
        module,
        traces: out.traces,
        violation: bad ?? null,
        ms,
        diagnostics: [
          diag("behavior.run", last ? subjectOfModules([last]) : global, null, `${module} 的 safety 被违反；轨迹 ${bad?.file ?? "-"}：${steps}；ssot render 与 ssot serve 把它画成 trace:${module}:violation`),
        ],
      };
    }
    case "failed":
      return {
        module,
        traces: [],
        violation: null,
        ms,
        diagnostics: out.errors.length > 0 ? errorDiagnostics(out.errors, mapFile).map((d) => ({ ...d, rule: "behavior.run" as const })) : [diag("behavior.run", global, null, `${module} 模拟失败，状态 ${out.status}`)],
      };
    default:
      return assertNever(out);
  }
}
