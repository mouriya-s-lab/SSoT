export const RULES = {
  "compile.c4": "likec4",
  "compile.vdm": "vdm",
  "compile.quint": "quint",
  "struct.kinds": "likec4",
  "struct.nesting": "likec4",
  "struct.external": "likec4",
  "struct.group": "likec4",
  "struct.code-ref": "likec4",
  "struct.layering": "likec4",
  "struct.views": "likec4",
  "struct.view-size": "likec4",
  "struct.ids": "likec4",
  "struct.vocab-leak": "likec4",
  "requirement.format": "requirement",
  "requirement.allocation": "requirement",
  "requirement.anchor": "requirement",
  "hint.requirement-unallocated": "requirement",
  "hint.requirement-unformalized": "requirement",
  "contract.module": "vdm",
  "theory.module": "vdm",
  "vdm.import-cycle": "vdm",
  "contract.layering": "vdm",
  "po.failed": "vdm",
  "po.inconclusive": "vdm",
  "po.blocked": "vdm",
  "gen.unmappable": "vdm",
  "gen.names": "vdm",
  "gen.function": "vdm",
  "gen.stale": "gen",
  "precisification.name": "precisification",
  "precisification.duplicate-variant": "precisification",
  "precisification.partial-coverage": "precisification",
  "precisification.cartesian-product": "precisification",
  "behavior.names": "quint",
  "behavior.spec": "quint",
  "behavior.witness": "quint",
  "behavior.call": "quint",
  "behavior.assume": "quint",
  "behavior.run": "quint",
  "behavior.participant": "quint",
  "behavior.anchor": "quint",
  "behavior.dead-action": "quint",
  "behavior.nonlocal-read": "quint",
  "behavior.concept-mix": "quint",
  "replay.pre": "quint",
  "replay.post": "quint",
  "replay.inv": "quint",
  "replay.eval": "quint",
  "replay.incomplete": "quint",
  "replay.fn-graph": "quint",
  "contract.body": "vdm",
  "spec.implicit": "vdm",
  "spec.arity": "vdm",
  "spec.illegal-states": "vdm",
  "spec.split-record": "vdm",
  "spec.concept-relation": "vdm",
  "replay.frame": "quint",
  "replay.initial": "quint",
  "behavior.init": "quint",
  "resource.deadline": "runtime",
  "replay.outcome": "quint",
  "hint.export": "vdm",
  "hint.single-business": "vdm",
  "hint.struct-unread": "vdm",
  "hint.string": "vdm",
  "hint.sampled": "vdm",
  "hint.state-unused": "vdm",
  "hint.no-ext": "vdm",
  "hint.unstated-relation": "vdm",
  "hint.unjudged-inv": "vdm",
  "hint.concept-homonym": "vdm",
  "hint.concept-relation": "vdm",
  "hint.concept-flow": "quint",
  "hint.participant-anchor": "quint",
  "spec.loose": "vdm",
  "spec.loose-incomplete": "vdm",
} as const;

export type RuleId = keyof typeof RULES;
export type ExplorationRuleId = "po.failed" | "po.inconclusive" | "po.blocked" | "hint.sampled" | "spec.loose" | "spec.loose-incomplete";
export type StaticRuleId = Exclude<RuleId, ExplorationRuleId>;

const MODEL_RULES: readonly RuleId[] = ["compile.vdm", "vdm.import-cycle", "contract.body", "spec.arity", "spec.implicit", "spec.illegal-states"] satisfies readonly StaticRuleId[];

export const isModelError = (d: Diagnostic): boolean => d.severity === "error" && MODEL_RULES.includes(d.rule);

export type Carrier = (typeof RULES)[RuleId];
export type Severity = "error" | "warning" | "info";

export interface Position {
  readonly file: string;
  readonly line: number;
  readonly col: number;
}

export type Subject =
  | { readonly kind: "element"; readonly fqn: string }
  | { readonly kind: "elements"; readonly fqns: readonly string[] }
  | { readonly kind: "behavior"; readonly module: string; readonly fqns: readonly string[] }
  | { readonly kind: "theory"; readonly module: string; readonly fqns: readonly string[] }
  | { readonly kind: "relation"; readonly source: string; readonly target: string }
  | { readonly kind: "view"; readonly id: string }
  | { readonly kind: "global" };

export interface Diagnostic {
  readonly rule: RuleId;
  readonly severity: Severity;
  readonly subject: Subject;
  readonly at: Position | null;
  readonly message: string;
}

export const element = (fqn: string): Subject => ({ kind: "element", fqn });
export const theory = (module: string, fqns: readonly string[] = []): Subject => ({ kind: "theory", module, fqns });
export const relation = (source: string, target: string): Subject => ({ kind: "relation", source, target });
export const view = (id: string): Subject => ({ kind: "view", id });
export const global: Subject = { kind: "global" };

export function diag(rule: StaticRuleId, subject: Subject, at: Position | null, message: string, severity: Severity = "error"): Diagnostic {
  return { rule, severity, subject, at, message };
}

export function finding(rule: ExplorationRuleId, subject: Subject, at: Position | null, message: string, severity: Severity): Diagnostic {
  return { rule, severity, subject, at, message };
}

export function carrierOf(d: Diagnostic): Carrier {
  return RULES[d.rule];
}

function subjectText(s: Subject): string {
  switch (s.kind) {
    case "element":
      return `element ${s.fqn}`;
    case "elements":
      return `elements ${s.fqns.join(", ")}`;
    case "behavior":
      return `behavior ${s.module}`;
    case "theory":
      return `theory ${s.module}`;
    case "relation":
      return `relation ${s.source} -> ${s.target}`;
    case "view":
      return `view ${s.id}`;
    case "global":
      return "global";
    default:
      return assertNever(s);
  }
}

export function formatAt(d: Diagnostic, places: readonly Position[]): string {
  const at = places.length === 0 ? "-" : places.map((p) => `${p.file}:${p.line}:${p.col}`).join(", ");
  return `${d.severity} [${carrierOf(d)}/${d.rule}] ${subjectText(d.subject)} @ ${at}\n    ${d.message}`;
}

export const format = (d: Diagnostic): string => formatAt(d, d.at ? [d.at] : []);

export function assertNever(x: never): never {
  throw new Error(`unhandled variant: ${JSON.stringify(x)}`);
}
