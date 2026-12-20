import { type ExampleLimit, type ExampleLoose, type ExampleModule, type ExampleOutcome, type VdmLocation, vdmPosition } from "./compile/vdm";
import { type Diagnostic, type Subject, assertNever, diag } from "./diag";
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

function limitText(limit: ExampleLimit): string {
  switch (limit) {
    case "inputs": return "输入与调用前状态的枚举";
    case "searches": return "需要求结果的情况数";
    case "results": return "结果的枚举";
    default: return assertNever(limit);
  }
}

function incomplete(module: string, name: string, limits: readonly ExampleLimit[]): string {
  return `未知：${module}\`${name} 的未定搜索没有跑完（${limits.map(limitText).join("、")}达到上限），上限之内没有找到同一输入上允许两个不同结果的例子；规格在这里是否允许多个结果未知`;
}

function verdict(subject: Subject, module: string, name: string, location: VdmLocation, loose: ExampleLoose | null, limits: readonly ExampleLimit[], fields: readonly string[], writes: readonly string[]): Diagnostic[] {
  if (loose !== null) return [diag("spec.loose", subject, vdmPosition(location), message(module, name, loose, fields, writes), "info")];
  if (limits.length > 0) return [diag("spec.loose-incomplete", subject, vdmPosition(location), incomplete(module, name, limits), "info")];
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
