import { type ExampleLoose, type ExampleModule, type ExampleOutcome, vdmPosition } from "./compile/vdm";
import { type Diagnostic, type Subject, diag } from "./diag";
import { exampleText } from "./render/examples";

function outcomeText(o: ExampleOutcome, writes: readonly string[]): string {
  const parts = [...(o.result === null ? [] : [`返回 ${exampleText(o.result)}`]), ...writes.map((f, i) => `${f} = ${exampleText(o.after[i]!)}`)];
  return parts.join("，") || "（无可见变化）";
}

function message(module: string, name: string, loose: ExampleLoose, fields: readonly string[], writes: readonly string[]): string {
  const call = `${name}(${loose.args.map(exampleText).join(", ")})`;
  const before = fields.length === 0 ? "" : `（调用前 ${fields.map((f, i) => `${f} = ${exampleText(loose.before[i]!)}`).join("，")}）`;
  const [a, b] = loose.outcomes;
  return `未定：${module}\`${name} 在输入 ${call}${before} 上允许两个不同的结果：${a === undefined ? "" : outcomeText(a, writes)}；${b === undefined ? "" : outcomeText(b, writes)}。规格不规定选哪个`;
}

export function looseRules(modules: readonly ExampleModule[], subjectOf: (module: string) => Subject): Diagnostic[] {
  return modules.flatMap((m) => [
    ...(m.skipped === null ? m.operations : []).flatMap((op) =>
      op.skipped === null && op.loose !== null
        ? [diag("spec.loose", subjectOf(m.name), vdmPosition(op.location), message(m.name, op.name, op.loose, op.fields, op.writes), "info")]
        : []),
    ...m.functions.flatMap((fn) =>
      fn.skipped === null && fn.kind === "implicit" && fn.loose !== null
        ? [diag("spec.loose", subjectOf(m.name), vdmPosition(fn.location), message(m.name, fn.name, fn.loose, [], []), "info")]
        : []),
  ]);
}
