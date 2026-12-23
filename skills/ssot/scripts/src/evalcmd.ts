import type { VdmProject } from "./compile/vdm";
import { type EvalBind, type EvalItem, evaluate } from "./evaluate";
import { type Diagnostic, assertNever } from "./diag";

interface EvalFront {
  readonly diagnostics: readonly Diagnostic[];
  readonly project: VdmProject | null;
  readonly vdmFiles: readonly string[];
}

type Usage = { readonly kind: "usage"; readonly message: string };

function binding(source: string): { readonly kind: "ok"; readonly bind: EvalBind } | Usage {
  const equal = source.indexOf("=");
  const first = source.indexOf(":", equal + 1);
  const last = source.lastIndexOf(":");
  const beforeLast = source.lastIndexOf(":", last - 1);
  if (equal < 1 || first <= equal + 1 || beforeLast <= first + 1 || last <= beforeLast + 1 || last === source.length - 1) {
    return { kind: "usage", message: "--bind requires name=<module>:<expr>:<typeModule>:<typeName>" };
  }
  return { kind: "ok", bind: { name: source.slice(0, equal), module: source.slice(equal + 1, first), expr: source.slice(first + 1, beforeLast), typeModule: source.slice(beforeLast + 1, last), typeName: source.slice(last + 1) } };
}

export function parseEvalArgs(args: readonly string[]): { readonly kind: "ok"; readonly request: EvalItem } | Usage {
  const [module, expr, ...options] = args;
  if (!module || module.startsWith("--") || !expr || expr === "--bind") {
    return { kind: "usage", message: "eval requires <design> <module> <expression> [--bind name=<module>:<expr>:<typeModule>:<typeName>]..." };
  }
  const binds: EvalBind[] = [];
  for (let i = 0; i < options.length; i += 2) {
    const value = options[i + 1];
    if (options[i] !== "--bind" || value === undefined || value.startsWith("--")) {
      return { kind: "usage", message: `Unexpected eval option: ${options[i]}` };
    }
    const parsed = binding(value);
    if (parsed.kind === "usage") return parsed;
    if (binds.some((b) => b.name === parsed.bind.name)) return { kind: "usage", message: `Duplicate binding: ${parsed.bind.name}` };
    binds.push(parsed.bind);
  }
  return { kind: "ok", request: { module, expr, binds } };
}

export async function evalCommand(load: () => Promise<EvalFront>, request: EvalItem): Promise<number> {
  const { module, expr } = request;
  try {
    const front = await load();
    const errors = front.diagnostics.filter((d) => d.severity === "error");
    if (!front.project || errors.length > 0) {
      console.log(JSON.stringify({ kind: "compile-error", diagnostics: errors }, null, 2));
      return 1;
    }
    if (!front.project.modules.some((m) => m.name === module)) {
      console.log(JSON.stringify({ module, expression: expr, kind: "unknown-module", message: `Unknown module: ${module}` }, null, 2));
      return 2;
    }
    const results = await evaluate(front.vdmFiles, [request]);
    const result = results[0];
    if (!result) throw new Error("VDMJ returned no evaluation result");
    switch (result.kind) {
      case "value":
        console.log(JSON.stringify(result, null, 2));
        return 0;
      case "error":
        console.log(JSON.stringify(result, null, 2));
        return 1;
      case "invalidExpression":
        console.log(JSON.stringify({ ...result, kind: "invalid-expression" }, null, 2));
        return 2;
      default:
        return assertNever(result.kind);
    }
  } catch (error: unknown) {
    console.log(JSON.stringify({ kind: "runtime-error", message: error instanceof Error ? error.message : String(error) }, null, 2));
    return 1;
  }
}
