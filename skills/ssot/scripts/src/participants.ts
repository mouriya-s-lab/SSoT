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

const PARTICIPANT = "participant_", EPOCH = "epoch_";

function unsupportedStep(module: string, reason: UnsupportedStep): string {
  const forms = "step supports two forms: a top-level 'any { ... }' dispatch where each branch is a named action call or 'all { guard, namedAction(...) }', or a single direct named action call such as 'action step = doTouch'";
  switch (reason.kind) {
    case "shape": return `${module}.step is neither a top-level 'any { ... }' dispatch nor a direct call to a single named action; ${forms}`;
    case "branch": return `${module}.step branch #${reason.index} of 'any' is neither a named action call nor 'all { guard, namedAction(...) }'; ${forms}`;
    case "nested": return `${module}.step dispatches to action '${reason.action}' containing a nested 'any', so trace action names cannot match step dispatch; ${forms}`;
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
      diagnostics.push(diag("behavior.participant", subject, d.at, `${d.name} must be declared as 'pure val ${PARTICIPANT}<id> = Set("<action>", ...)' with a non-empty Set literal of action names from ${module.name}.step`));
      continue;
    }
    const actions: string[] = [];
    for (const action of d.strings) {
      const earlier = owner.get(action);
      if (!isStep.has(action)) diagnostics.push(diag("behavior.participant", subject, d.at, `"${action}" in ${d.name} is not an action in ${module.name}.step; step actions are: ${steps.join(", ")}`));
      else if (earlier !== undefined) diagnostics.push(diag("behavior.participant", subject, d.at, `action '${action}' is assigned to both ${PARTICIPANT}${earlier} and ${d.name}; each action must belong to exactly one participant`));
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
    diagnostics.push(diag("behavior.participant", subject, at, `action '${step}' has no participant; assign it to a 'pure val ${PARTICIPANT}<id> = Set(...)' declaration`));
  }
  const epochs = new Map<string, string>();
  for (const d of module.decls.filter((x) => x.name.startsWith(EPOCH)).sort(bySource)) {
    const id = d.name.slice(EPOCH.length);
    const target = d.alias === null ? undefined : module.decls.find((x) => x.name === d.alias);
    if (!found.some((p) => p.id === id)) diagnostics.push(diag("behavior.participant", subject, d.at, `${d.name} has no matching ${PARTICIPANT}${id}`));
    else if (d.kind !== "val" || target === undefined || target.kind !== "var" || target.varKind !== "int")
      diagnostics.push(diag("behavior.participant", subject, d.at, `${d.name} must be declared as 'val ${EPOCH}${id} = <int var>' aliasing the int state var tracking this participant's crash-restart epoch`));
    else epochs.set(id, target.name);
  }
  if (diagnostics.length > 0) return { kind: "invalid", diagnostics };
  return { kind: "ok", participants: found.map((p) => ({ ...p, run: epochs.get(p.id) ?? null })) };
}

function nonlocalReads(
  module: QuintModule,
  composition: CompositionDiagram,
  participants: readonly Participant[],
  subject: Extract<Subject, { kind: "behavior" }>,
): Diagnostic[] {
  return participants.flatMap((p) => {
    const own = new Set(p.actions);
    const called = new Set(composition.edges.flatMap((e) => e.kind === "call" && own.has(e.step) ? [e.contract] : []));
    return composition.edges.flatMap((e) => {
      if (e.kind !== "read" || !own.has(e.step) || called.has(e.contract)) return [];
      const at = module.decls.find((d) => d.kind === "action" && d.name === e.step)?.at ?? null;
      return [diag(
        "behavior.nonlocal-read",
        subject,
        at,
        `action '${e.step}' of ${PARTICIPANT}${p.id} reads the state of contract '${e.contract}', but no action of ${PARTICIPANT}${p.id} calls '${e.contract}'; carry the value in a handoff set, an in-flight message or a call result`,
        "warning",
      )];
    });
  });
}

export async function participantRules(
  s: Structure,
  behavior: readonly QuintModule[],
  project: VdmProject,
  importers: ReadonlyMap<string, readonly string[]> = new Map(),
): Promise<Diagnostic[]> {
  const out: Diagnostic[] = [];
  for (const module of behavior.filter(isRunnable)) {
    const subject = moduleSubject(s, module, importers);
    const composition = projectComposition(compiledIrOf(module), module, project);
    const projection = projectParticipants(module, composition, subject);
    switch (projection.kind) {
      case "invalid":
        out.push(...projection.diagnostics);
        break;
      case "ok":
        out.push(...nonlocalReads(module, composition, projection.participants, subject));
        break;
      default:
        assertNever(projection);
    }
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
        `${module.name}.step action '${action}' had 0 hits across simulation and witness traces; remove dead action, fix unsatisfiable guard, or add a reaching 'val witness*'`,
      );
    });
}
