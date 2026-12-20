import type { Structure } from "./compile/likec4";
import { type QuintModule, compiledIrOf } from "./compile/quint";
import type { VdmProject } from "./compile/vdm";
import { type Diagnostic, type Subject, assertNever, diag } from "./diag";
import type { ItfState, ItfTrace } from "./itf";
import { type CompositionDiagram, type UnsupportedStep, projectComposition } from "./render/composition";
import { isRunnable, moduleSubject } from "./rules/cross";

export interface Participant {
  readonly id: string;
  readonly name: string;
  readonly actions: readonly string[];
  readonly run: string | null;
}

export type ParticipantProjection =
  | { readonly kind: "ok"; readonly participants: readonly Participant[] }
  | { readonly kind: "invalid"; readonly diagnostics: readonly Diagnostic[] };

const PARTICIPANT = "participant_", RUN = "run_";

function unsupportedStep(module: string, reason: UnsupportedStep): string {
  const forms = "step 只支持两种写法：顶层 any { ... } 分发，每个分支是具名动作调用或 all { 守卫, 具名动作(...) }；或直接调用单个具名动作，如 action step = doTouch";
  switch (reason.kind) {
    case "shape": return `${module}.step 既不是顶层 any { ... } 分发，也不是直接调用单个具名动作；${forms}`;
    case "branch": return `${module}.step 的 any 第 ${reason.index} 个分支既不是具名动作调用，也不是 all { 守卫, 具名动作(...) }；${forms}`;
    case "nested": return `${module}.step 分发到的动作 ${reason.action} 里又有 any，模拟轨迹记下的动作名与 step 的分发对不上；${forms}`;
    default: return assertNever(reason);
  }
}

export function projectParticipants(
  module: QuintModule,
  composition: CompositionDiagram,
  subject: Extract<Subject, { kind: "behavior" }>,
): ParticipantProjection {
  if (composition.dispatch.kind === "unsupported") {
    const at = module.decls.find((d) => d.kind === "action" && d.name === "step")?.at ?? null;
    return { kind: "invalid", diagnostics: [diag("behavior.participant", subject, at, unsupportedStep(module.name, composition.dispatch.reason))] };
  }
  const steps = composition.nodes.flatMap((n) => n.kind === "step" ? [n.id] : []);
  const isStep = new Set(steps);
  const bySource = (a: QuintModule["decls"][number], b: QuintModule["decls"][number]): number => (a.at?.line ?? 0) - (b.at?.line ?? 0) || (a.at?.col ?? 0) - (b.at?.col ?? 0);
  const declared = module.decls.filter((d) => d.name.startsWith(PARTICIPANT)).sort(bySource);
  const diagnostics: Diagnostic[] = [];
  const owner = new Map<string, string>();
  const found: { id: string; name: string; actions: string[] }[] = [];
  for (const d of declared) {
    const id = d.name.slice(PARTICIPANT.length);
    if (d.kind !== "pureval" || d.strings === null || d.strings.length === 0 || id === "") {
      diagnostics.push(diag("behavior.participant", subject, d.at, `${d.name} 必须写成 pure val ${PARTICIPANT}<参与者> = Set("动作名", ...)：值是 ${module.name}.step 里动作名的非空 Set 字面量`));
      continue;
    }
    const actions: string[] = [];
    for (const action of d.strings) {
      const earlier = owner.get(action);
      if (!isStep.has(action)) diagnostics.push(diag("behavior.participant", subject, d.at, `${d.name} 里的 "${action}" 不是 ${module.name}.step 里的动作；step 里的动作是 ${steps.join(", ")}`));
      else if (earlier !== undefined) diagnostics.push(diag("behavior.participant", subject, d.at, `动作 ${action} 同时写在 ${PARTICIPANT}${earlier} 与 ${d.name} 里；一个动作只由一个参与者执行`));
      else {
        owner.set(action, id);
        actions.push(action);
      }
    }
    found.push({ id, name: d.source?.comment[0] ?? id, actions });
  }
  for (const step of steps) {
    if (owner.has(step)) continue;
    const at = module.decls.find((d) => d.kind === "action" && d.name === step)?.at ?? null;
    diagnostics.push(diag("behavior.participant", subject, at, `动作 ${step} 没有参与者：把它写进某个 pure val ${PARTICIPANT}<参与者> = Set(...)，声明是谁执行这一步`));
  }
  const runs = new Map<string, string>();
  for (const d of module.decls.filter((x) => x.name.startsWith(RUN)).sort(bySource)) {
    const id = d.name.slice(RUN.length);
    const target = d.alias === null ? undefined : module.decls.find((x) => x.name === d.alias);
    if (!found.some((p) => p.id === id)) diagnostics.push(diag("behavior.participant", subject, d.at, `${d.name} 没有对应的 ${PARTICIPANT}${id}`));
    else if (d.kind !== "val" || target === undefined || target.kind !== "var" || target.varKind !== "int")
      diagnostics.push(diag("behavior.participant", subject, d.at, `${d.name} 必须写成 val ${RUN}${id} = <int 类型的 var>：值直接是记录该参与者第几次运行的变量，崩溃重启时它变化`));
    else runs.set(id, target.name);
  }
  if (diagnostics.length > 0) return { kind: "invalid", diagnostics };
  return { kind: "ok", participants: found.map((p) => ({ ...p, run: runs.get(p.id) ?? null })) };
}

export async function participantRules(
  s: Structure,
  behavior: readonly QuintModule[],
  project: VdmProject,
  importers: ReadonlyMap<string, readonly string[]> = new Map(),
): Promise<Diagnostic[]> {
  const out: Diagnostic[] = [];
  for (const module of behavior.filter(isRunnable)) {
    const projection = projectParticipants(module, projectComposition(compiledIrOf(module), module, project), moduleSubject(s, module, importers));
    if (projection.kind === "invalid") out.push(...projection.diagnostics);
  }
  return out;
}

export function deadActionRules(
  s: Structure,
  module: QuintModule,
  project: VdmProject,
  traces: readonly ItfTrace[],
  importers: ReadonlyMap<string, readonly string[]> = new Map(),
): Diagnostic[] {
  const subject = moduleSubject(s, module, importers);
  const composition = projectComposition(compiledIrOf(module), module, project);
  const projection = projectParticipants(module, composition, subject);
  if (projection.kind !== "ok") return [];
  const stepNodes = composition.nodes.filter((node) => node.kind === "step");
  const resolveAction = (state: ItfState): string | null =>
    state.action === "step" && stepNodes.length === 1 ? stepNodes[0]!.id : state.action;
  const taken = new Set<string>();
  for (const trace of traces) {
    for (let k = 1; k < trace.states.length; k++) {
      const hit = resolveAction(trace.states[k]!);
      if (hit !== null) taken.add(hit);
    }
  }
  const bySource = (a: string, b: string): number => {
    const da = module.decls.find((d) => d.kind === "action" && d.name === a)?.at;
    const db = module.decls.find((d) => d.kind === "action" && d.name === b)?.at;
    return (da?.line ?? 0) - (db?.line ?? 0) || (da?.col ?? 0) - (db?.col ?? 0);
  };
  return stepNodes
    .map((node) => node.id)
    .filter((id) => !taken.has(id))
    .sort(bySource)
    .map((action) => {
      const at = module.decls.find((d) => d.kind === "action" && d.name === action)?.at ?? null;
      return diag(
        "behavior.dead-action",
        subject,
        at,
        `${module.name}.step 分发的动作 ${action} 在模拟与覆盖轨迹中 0 次命中；删除悬空动作、修正永假守卫或补充到达它的覆盖目标（val witness…）`,
      );
    });
}
