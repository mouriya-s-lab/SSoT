import { type QuintError, typecheckSource } from "../compile/quint";
import { type VdmProject } from "../compile/vdm";
import { type Diagnostic, type Position, type Subject, diag, global } from "../diag";
import type { InitialStates } from "../evaluate";
import { type ContractGen, generateContract } from "./contract";

export interface SettledContract {
  readonly contract: ContractGen;
  readonly errors: readonly QuintError[];
}

function culprit(contract: ContractGen, error: QuintError): string | undefined {
  for (const loc of error.locs) {
    const key = contract.pureLines.get(loc.start.line + 1);
    if (key !== undefined) return key;
  }
  return undefined;
}

async function settleContract(
  generate: (dropped: ReadonlyMap<string, string>) => ContractGen,
  typecheck: (text: string) => Promise<readonly QuintError[]>,
): Promise<SettledContract> {
  const dropped = new Map<string, string>();
  for (;;) {
    const contract = generate(dropped);
    const errors = await typecheck(contract.text);
    const rejected = new Map<string, string>();
    const rest: QuintError[] = [];
    for (const error of errors) {
      const key = culprit(contract, error);
      if (key === undefined) rest.push(error);
      else if (!rejected.has(key)) rejected.set(key, error.explanation.trim());
    }
    if (rejected.size === 0) return { contract, errors: rest };
    for (const [key, text] of rejected) dropped.set(key, `generated Quint failed typechecking: ${text}`);
  }
}

export function generateSettled(
  project: VdmProject,
  contractModules: ReadonlySet<string>,
  subjectOf: (module: string) => Subject,
  initials: InitialStates,
  theoryModules: ReadonlySet<string>,
): Promise<SettledContract> {
  return settleContract(
    (dropped) => generateContract(project, contractModules, subjectOf, initials, theoryModules, dropped),
    (text) => typecheckSource(text, "contract.qnt"),
  );
}

const NAME_ERROR = /^\[(?:QNT101|QNT102|QNT404)\]/;

export function contractErrorDiagnostics(contract: ContractGen, errors: readonly QuintError[], subjectOf: (module: string) => Subject, file: string): Diagnostic[] {
  const seen = new Set<string>();
  const out: Diagnostic[] = [];
  for (const error of errors) {
    const loc = error.locs[0];
    const line = loc ? loc.start.line + 1 : 0;
    const origin = contract.origins.get(line);
    const text = error.explanation.trim();
    const generated: Position | null = loc ? { file, line, col: loc.start.col + 1 } : null;
    const subject = origin ? subjectOf(origin.module) : global;
    const d = NAME_ERROR.test(text)
      ? diag("gen.names", subject, origin ? origin.at : generated, `generated Quint name collision or unresolved name (conflicts with Quint reserved word, built-in, or generated name): ${text}`)
      : diag("compile.quint", subject, generated, text);
    const key = `${d.rule}|${d.at?.file}:${d.at?.line}:${d.at?.col}|${d.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}
