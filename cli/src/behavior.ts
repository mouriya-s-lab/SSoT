import { join } from "node:path";
import { replaceFile } from "./files";
import { compiledIrOf, errorDiagnostics, runRustSimulation, type QuintDecl, type QuintModule, type TraceSpool, type VirtualStage } from "./compile/quint";
import { type Diagnostic, type Subject, assertNever, diag, global } from "./diag";
import { type ItfState, type ItfValue, type StoredTrace, loadTrace, materializeTrace } from "./itf";

/**
 * [SPECIAL COMMENT] Why SSoT uses Quint random simulation instead of exhaustive BFS model checking.
 *
 * Quint's Rust `quint-evaluator` is built as a simulator, not a model checker.
 * Adding exhaustive BFS is not wrapping a queue around `runRustSimulation`; only
 * pure expression evaluation (without `'`) can be shared, while three architectural
 * gaps force rewriting the engine itself:
 *
 * 1. Evaluation model (single-path function vs. relational branch enumeration):
 *    `CompiledExpr(Rc<dyn Fn(&mut Env) -> EvalResult>)` returns one `Value` and
 *    mutates `env.var_storage.next_vars` in place. `actionAny` shuffles branches
 *    and returns the first enabled one; `oneOf` samples one element and stops
 *    retrying when set size exceeds `QUINT_RETRY_NONDET_SMALLER_THAN` (100).
 *    Because Quint allows `any`, `oneOf`, `ite`, and `matchVariant` arbitrarily
 *    nested inside `actionAll`, exhaustive checking must carry every partial state
 *    branch forward as a product expansion. That requires rewriting the action
 *    evaluator into a CPS/backtracking relational engine (`State -> Stream<NextState>`)
 *    with scope pushdown for hoisted `nondet` to avoid Cartesian blowup.
 *
 * 2. Memory and concurrency model (thread-local `Rc` vs. global state space):
 *    `Value` uses single-word tagged pointers with non-atomic `Rc` (`!Send + !Sync`,
 *    backed by `imbl::RcK`) so parallel simulations run isolated paths at high
 *    throughput. BFS needs a global seen-set, frontier queue, and path
 *    reconstruction, which forces either single-core BFS or a separate compact
 *    state encoding / cross-thread fingerprint merge. Lazy huge/infinite sets
 *    (`PowerSet`, `CrossProduct`, `InfInt`, `InfNat`) allow O(1) random `pick()`
 *    in simulation, but BFS must explicitly reject unenumerable sets.
 *
 * 3. Correctness contract ("no false positives" vs. "no false negatives"):
 *    A simulator may miss paths as long as reported counterexamples are real.
 *    An exhaustive checker claims the entire reachable state space satisfies the
 *    property when it reports no error; any flaw in nested backtracking, snapshot
 *    restoration, or `Value` `Hash/Eq` canonicalization causes a silent false
 *    green. Because upstream already maintains Apalache, TLC, and Veil, it is
 *    unlikely to absorb a fourth verification kernel whose completeness it must
 *    guarantee.
 *
 * Beyond safety BFS, supporting Liveness + Fairness (`WF_`/`SF_`, Buchi tableau,
 * Tarjan SCC fair lassos) or JVM-free symbolic checking would amount to rewriting
 * a large portion of TLC/Manyan in Rust.
 */
export const SIMULATION = { samples: 100, steps: 30, seed: "20261103", deadlineMs: 600_000 } as const;

export interface CoverOptions {
  readonly spool: TraceSpool;
  readonly samples: number;
  readonly steps: number;
  readonly seed: string;
  readonly deadlineMs: number;
  readonly callModules: ReadonlySet<string> | null;
  readonly nTraces?: number;
  readonly virtual?: VirtualStage;
}

export interface Coverage {
  readonly traces: readonly StoredTrace[];
  readonly diagnostics: readonly Diagnostic[];
  readonly reached: ReadonlyMap<string, { readonly states: number; readonly ms: number; readonly trace: StoredTrace }>;
  readonly violation: StoredTrace | null;
}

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

export async function coverWitnesses(file: string, q: QuintModule, outDir: string, opts: CoverOptions): Promise<Coverage> {
  const witnesses = q.decls.filter((d) => d.kind === "val" && d.name.startsWith("witness") && relatedToScope(q, d, opts.callModules));
  const plans = witnesses.map((witness) => planWitness(q, witness, opts.steps));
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
  const traces: StoredTrace[] = [];
  const diagnostics: Diagnostic[] = [];
  const reached = new Map<string, { states: number; ms: number; trace: StoredTrace }>();
  let violation: StoredTrace | null = null;
  for (const [i, s] of (await Promise.all(searches)).entries()) {
    switch (s.kind) {
      case "reached":
        traces.push(s.trace);
        reached.set(witnesses[i]!.name, { states: s.trace.actions.length, ms: s.ms, trace: s.trace });
        break;
      case "violated":
        traces.push(s.trace);
        diagnostics.push(s.diagnostic);
        if (violation === null || s.trace.actions.length < violation.actions.length) violation = s.trace;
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
  | { readonly kind: "reached"; readonly trace: StoredTrace; readonly ms: number }
  | { readonly kind: "violated"; readonly trace: StoredTrace; readonly diagnostic: Diagnostic }
  | { readonly kind: "missed"; readonly diagnostic: Diagnostic };

type WitnessPlan =
  | { readonly kind: "search"; readonly witness: QuintDecl; readonly steps: number }
  | { readonly kind: "invalid"; readonly diagnostic: Diagnostic };

function planWitness(q: QuintModule, witness: QuintDecl, defaultSteps: number): WitnessPlan {
  const bound = q.decls.find((d) => d.name === `maxSteps_${witness.name}`);
  if (bound && (bound.kind !== "pureval" || bound.intLiteral === null || !Number.isSafeInteger(bound.intLiteral) || bound.intLiteral <= 0))
    return { kind: "invalid", diagnostic: diag("behavior.witness", global, bound.at, `maxSteps_${witness.name} must be a positive integer 'pure val' literal`) };
  return { kind: "search", witness, steps: bound?.intLiteral ?? defaultSteps };
}

async function searchWitness(file: string, q: QuintModule, plan: { readonly witness: QuintDecl; readonly steps: number }, outDir: string, opts: CoverOptions): Promise<Search> {
  const { witness, steps } = plan;
  const w = witness.name;
  const at = witness.at;
  const dir = join(outDir, `${q.name}.cover.${w}`);
  const out = await runRustSimulation({
    spool: opts.spool,
    file,
    stage: q.stage,
    virtual: opts.virtual,
    main: q.name,
    invariant: "safety",
    stopWhen: { observation: w, traces: opts.nTraces ?? 1 },
    maxSamples: opts.samples,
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
      return { kind: "missed", diagnostic: diag("resource.deadline", global, at, `${q.name} directed search for witness ${w} exceeded deadline ${opts.deadlineMs / 1000}s; verification incomplete (${ms}ms)`, "warning") };
    case "ok":
      return { kind: "missed", diagnostic: diag("behavior.witness", global, at, `${q.name}: witness ${w} not reached within ${opts.samples} x ${steps} directed simulation steps (${ms}ms)`) };
    case "violation": {
      const bad = out.traces.filter((t) => t.status === "violation").sort((a, b) => a.actions.length - b.actions.length)[0]!;
      materializeTrace(bad);
      const path = bad.actions.map((action) => action ?? "?").join(" -> ");
      return {
        kind: "violated",
        trace: bad,
        diagnostic: diag("behavior.run", global, at, `${q.name}: safety violated during directed search for witness ${w} (maxSteps=${steps}); witness not counted as reached; trace: ${bad.file} (${path}); inspect at trace:${q.name}:violation`),
      };
    }
    case "observed": {
      const found = out.traces[0]!;
      if (found.actions.length < 2)
        return { kind: "missed", diagnostic: diag("behavior.witness", global, at, `witness ${w} already holds in init; must be reached via step`) };
      return { kind: "reached", trace: found, ms };
    }
    case "failed":
      return { kind: "missed", diagnostic: diag("behavior.run", global, at, `${q.name}: directed simulation for witness ${w} failed (${out.status}): ${out.errors.map((e) => e.explanation.trim()).filter((e) => e !== "").join("; ") || "no error details from Quint"}`) };
    default:
      return assertNever(out);
  }
}

interface ProbeIr {
  readonly modules: readonly { readonly name: string; readonly declarations: readonly { readonly kind: string; readonly name?: string; readonly qualifier?: string; readonly protoName?: string; readonly fromSource?: string }[] }[];
}

export async function probeConjuncts(spool: TraceSpool, behaviorDir: string, module: QuintModule, state: ItfState, names: readonly string[], materialize?: () => void): Promise<boolean[]> {
  materialize?.();
  const ir = compiledIrOf<ProbeIr>(module);
  const self = ir.modules.find((m) => m.name === module.name);
  if (!self) throw new Error(`module ${module.name} not found in IR`);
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
        if (found.length !== 1) throw new Error(`trace variant '${v.tag}' has ${found.length === 0 ? "no matching constructor" : "multiple constructors"} visible from ${module.name}`);
        const c = found[0]!;
        return c.unit ? `${c.prefix}${v.tag}` : `${c.prefix}${v.tag}(${literal(v.value)})`;
      }
      default: return assertNever(v);
    }
  };
  const vars = [...state.vars.keys()];
  const probe = `__ssot_probe_${module.name}`;
  const file = join(behaviorDir, `${probe}.qnt`);
  replaceFile(file, [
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
    spool,
    file,
    main: probe,
    init: "ssotProbeInit",
    step: "ssotProbeStep",
    invariant: null,
    maxSamples: 1,
    maxSteps: 1,
    seed: "1",
    mbt: false,
    outItfDir: dir,
    workDir: behaviorDir,
    deadlineMs: 300_000,
  });
  if (out.kind === "timeout") throw new Error(`property evaluation for ${module.name} exceeded deadline`);
  if (out.kind !== "ok") {
    const errs = out.kind === "failed" ? out.errors.map((e) => e.explanation).join("; ") : "";
    throw new Error(`property evaluation for ${module.name} failed (${out.kind === "failed" ? out.status : out.kind}): ${errs}`);
  }
  const [trace] = out.traces;
  const result = trace === undefined ? undefined : loadTrace(trace).states.at(-1)?.vars.get("ssotProbe");
  if (result?.t !== "list" || result.items.length !== names.length) throw new Error(`property evaluation for ${module.name} did not return ${names.length} results`);
  return result.items.map((x) => {
    if (x.t !== "bool") throw new Error(`property evaluation for ${module.name} returned non-boolean value`);
    return x.v;
  });
}

export interface RunOptions {
  readonly spool: TraceSpool;
  readonly samples: number;
  readonly steps: number;
  readonly seed: string;
  readonly deadlineMs: number;
}

export interface BehaviorRun {
  readonly module: string;
  readonly traces: readonly StoredTrace[];
  readonly violation: StoredTrace | null;
  readonly diagnostics: readonly Diagnostic[];
  readonly ms: number;
}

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
    spool: opts.spool,
    file,
    stage,
    virtual,
    main: module,
    invariant: "safety",
    maxSamples: opts.samples,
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
      return { module, traces: [], violation: null, ms, diagnostics: [diag("resource.deadline", global, null, `${module} simulation exceeded deadline ${opts.deadlineMs / 1000}s; verification incomplete`, "warning")] };
    case "ok":
    case "observed":
      return { module, traces: out.traces, violation: null, ms, diagnostics: [] };
    case "violation": {
      const bad = out.traces.find((t) => t.status === "violation") ?? out.traces.at(-1);
      if (bad !== undefined) materializeTrace(bad);
      const calls = callVar && bad ? loadTrace(bad).states.map((s) => callModuleOf(s.vars.get(callVar))).filter((m): m is string => m !== null) : [];
      const last = calls.at(-1);
      const steps = bad ? bad.actions.map((action) => action ?? "?").join(" -> ") : "(no trace)";
      return {
        module,
        traces: out.traces,
        violation: bad ?? null,
        ms,
        diagnostics: [
          diag("behavior.run", last ? subjectOfModules([last]) : global, null, `${module}: safety violated; trace: ${bad?.file ?? "-"} (${steps}); inspect at trace:${module}:violation`),
        ],
      };
    }
    case "failed":
      return {
        module,
        traces: [],
        violation: null,
        ms,
        diagnostics: out.errors.length > 0 ? errorDiagnostics(out.errors, mapFile).map((d) => ({ ...d, rule: "behavior.run" as const })) : [diag("behavior.run", global, null, `${module}: simulation failed (${out.status})`)],
      };
    default:
      return assertNever(out);
  }
}
