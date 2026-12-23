import { type VdmLocation, vdmPosition } from "./compile/vdm";
import type { ExampleLimit, ExampleLoose, ExampleModule, ExampleOutcome } from "./explore/vdm";
import { type Diagnostic, type Subject, finding } from "./diag";
import { exampleText } from "./render/examples";

function outcomeText(o: ExampleOutcome, writes: readonly string[]): string {
  const parts = [...(o.result === null ? [] : [`return ${exampleText(o.result)}`]), ...writes.map((f, i) => `${f} = ${exampleText(o.after[i]!)}`)];
  return parts.join(", ") || "(no visible change)";
}

function message(module: string, name: string, loose: ExampleLoose, fields: readonly string[], writes: readonly string[]): string {
  const call = `${name}(${loose.args.map(exampleText).join(", ")})`;
  const before = fields.length === 0 ? "" : ` (before: ${fields.map((f, i) => `${f} = ${exampleText(loose.before[i]!)}`).join(", ")})`;
  const [a, b] = loose.outcomes;
  return `loose (underspecified): ${module}\`${name} on ${call}${before} admits distinct outcomes: ${a === undefined ? "" : outcomeText(a, writes)} vs ${b === undefined ? "" : outcomeText(b, writes)}`;
}

function incomplete(module: string, name: string, limits: readonly ExampleLimit[]): string {
  return `inconclusive looseness check for ${module}\`${name}: search hit limit (${limits.join(", ")}) without finding multiple outcomes`;
}

function verdict(subject: Subject, module: string, name: string, location: VdmLocation, loose: ExampleLoose | null, limits: readonly ExampleLimit[], fields: readonly string[], writes: readonly string[]): Diagnostic[] {
  if (loose !== null) return [finding("spec.loose", subject, vdmPosition(location), message(module, name, loose, fields, writes), "info")];
  if (limits.length > 0) return [finding("spec.loose-incomplete", subject, vdmPosition(location), incomplete(module, name, limits), "info")];
  return [];
}

export function looseRules(modules: readonly ExampleModule[], subjectOf: (module: string) => Subject): Diagnostic[] {
  return modules.flatMap((m) => [
    ...(m.skipped === null ? m.operations : []).flatMap((op) =>
      op.skipped === null ? verdict(subjectOf(m.name), m.name, op.name, op.location, op.loose, op.limits, op.fields, op.writes) : []),
    ...m.functions.flatMap((fn) =>
      fn.skipped === null && fn.kind === "implicit" ? verdict(subjectOf(m.name), m.name, fn.name, fn.location, fn.loose, fn.limits, [], []) : []),
  ]);
}
