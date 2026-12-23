import { cacheEnabled } from "../cache";
import type { ProofQuestion, VdmLocation } from "../compile/vdm";
import { DEADLINE_MS, helper, moduleClosures, runBatchedClosures, runHelper } from "../compile/vdm-host";
import { type Diagnostic, assertNever, diag, global } from "../diag";
import type { InitialStates } from "../evaluate";
import type { BlockedModule, Explorable } from "./gate";

export type ObligationErrorPlace =
  | { readonly kind: "expression"; readonly line: number; readonly col: number }
  | { readonly kind: "source"; readonly location: VdmLocation }
  | { readonly kind: "none" };

export interface ObligationError {
  readonly number: number;
  readonly message: string;
  readonly place: ObligationErrorPlace;
}

export interface Coverage {
  readonly total: string;
  readonly tried: number;
  readonly effective: number;
}

export type PartialCause =
  | { readonly kind: "budget" }
  | { readonly kind: "time" }
  | { readonly kind: "unevaluable"; readonly message: string };

export type NotRunReason =
  | { readonly kind: "blocked"; readonly root: string; readonly rule: string }
  | { readonly kind: "malformed"; readonly errors: readonly ObligationError[] }
  | { readonly kind: "unsupported"; readonly message: string | null }
  | { readonly kind: "noCandidates"; readonly names: readonly string[] }
  | { readonly kind: "unevaluable"; readonly message: string }
  | { readonly kind: "time" };

export type ObligationAnswer =
  | { readonly kind: "proved"; readonly by: "types" | "search"; readonly qualifier: string | null }
  | { readonly kind: "refuted"; readonly counterexample: Readonly<Record<string, string>>; readonly message: string | null }
  | { readonly kind: "exhausted"; readonly coverage: Coverage }
  | { readonly kind: "partial"; readonly cause: PartialCause; readonly coverage: Coverage }
  | { readonly kind: "notRun"; readonly reason: NotRunReason };

export type ProofObligation = ProofQuestion & { readonly answer: ObligationAnswer };

export type ObligationStatus = ObligationAnswer["kind"] | "vacuous";

export const obligationStatus = (answer: ObligationAnswer): ObligationStatus =>
  answer.kind === "exhausted" && answer.coverage.effective === 0 ? "vacuous" : answer.kind;

export interface Explored {
  readonly obligations: readonly ProofObligation[];
  readonly samples: PredicateSamples;
  readonly initials: InitialStates;
}

export const blockedObligation = (question: ProofQuestion, blocked: BlockedModule): ProofObligation =>
  ({ ...question, answer: { kind: "notRun", reason: { kind: "blocked", root: blocked.path.at(-1)!, rule: blocked.reason.rule } } });

interface ObligationsOutput {
  readonly ok?: boolean;
  readonly proofObligations?: readonly ProofObligation[];
  readonly kind?: "error";
  readonly message?: string;
}

export type ObligationsResult =
  | { readonly kind: "ok"; readonly obligations: readonly ProofObligation[] }
  | { readonly kind: "failed"; readonly diagnostic: Diagnostic };

export type InvariantMode = "enforced" | "assumed";

export interface ObligationOptions {
  readonly invariants: InvariantMode;
  readonly samples: string | null;
  readonly timeoutMs: number | null;
  readonly laws?: readonly string[];
}

const ENFORCED: ObligationOptions = { invariants: "enforced", samples: null, timeoutMs: null };

const selected = (ready: Explorable, checked: ReadonlySet<string> | null): readonly string[] =>
  [...ready.modules].filter((m) => checked === null || checked.has(m)).sort();

async function perModule<T extends { readonly ok?: boolean; readonly kind?: "error" }>(
  cmd: "obligations" | "samples" | "examples" | "loose",
  ready: Explorable,
  modules: readonly string[],
): Promise<readonly T[] | null> {
  if (!cacheEnabled()) return null;
  const closures = moduleClosures(ready.files);
  return closures === null ? null : runBatchedClosures<T>(cmd, closures.filter((c) => modules.includes(c.module)), DEADLINE_MS);
}

export interface VdmSample {
  readonly trueCount: number;
  readonly falseCount: number;
}

export type PredicateSamples = ReadonlyMap<string, VdmSample>;

export const predicateKey = (module: string, predicate: string): string => `${module}\`${predicate}`;

interface SamplesOutput {
  readonly ok?: boolean;
  readonly samples?: readonly { readonly module: string; readonly name: string; readonly sample: VdmSample | null }[];
  readonly kind?: "error";
  readonly message?: string;
}

export async function samplePredicates(ready: Explorable, checked: ReadonlySet<string> | null): Promise<PredicateSamples> {
  const modules = selected(ready, checked);
  if (modules.length === 0) return new Map();
  const parts = await perModule<SamplesOutput>("samples", ready, modules) ?? [await helper<SamplesOutput>(["samples", `--check=${modules.join(",")}`, ...ready.files])];
  return new Map(parts.flatMap((p) => {
    if (p.samples === undefined) throw new Error(`VDM predicate sampling failed: ${p.message ?? "specification failed typecheck"}`);
    return p.samples.flatMap((s) => (s.sample === null ? [] : [[predicateKey(s.module, s.name), s.sample] as const]));
  }));
}

export async function checkObligations(ready: Explorable, checked: ReadonlySet<string> | null, options: ObligationOptions = ENFORCED): Promise<ObligationsResult> {
  const modules = selected(ready, checked);
  if (modules.length === 0) return { kind: "ok", obligations: [] };
  if (options.invariants === "enforced" && options.samples === null && options.timeoutMs === null && options.laws === undefined) {
    const parts = await perModule<ObligationsOutput>("obligations", ready, modules);
    if (parts !== null && parts.every((p) => p.proofObligations !== undefined)) {
      return { kind: "ok", obligations: parts.flatMap((p) => p.proofObligations!).map((po, i) => ({ ...po, number: i + 1 })) };
    }
  }
  const out = await helper<ObligationsOutput>([
    "obligations",
    `--check=${modules.join(",")}`,
    ...(options.laws === undefined ? [] : [`--laws=${[...options.laws].sort().join(",")}`]),
    ...(options.invariants === "assumed" ? ["--assume-invariants"] : []),
    ...(options.samples === null ? [] : [`--samples=${options.samples}`]),
    ...(options.timeoutMs === null ? [] : [`--timeout=${options.timeoutMs}`]),
    ...ready.files,
  ]);
  if (out.kind === "error") return { kind: "failed", diagnostic: diag("compile.vdm", global, null, `VDM PO check failed: ${out.message ?? ""}`) };
  return { kind: "ok", obligations: out.proofObligations ?? [] };
}

/** 例子里的一个值（Vdm.java 的 ex）：令牌与引号值只留名字。 */
export type ExampleValue =
  | { readonly kind: "token" | "quote" | "bool" | "nil" | "other"; readonly text: string }
  | { readonly kind: "set" | "seq" | "tuple"; readonly items: readonly ExampleValue[] }
  | { readonly kind: "map"; readonly entries: readonly (readonly [ExampleValue, ExampleValue])[] }
  | { readonly kind: "record"; readonly name: string; readonly fields: readonly { readonly name: string; readonly value: ExampleValue }[] };

/** 一次调用的一个结果：返回值（没有返回时为 null）与每个写字段的新值；fresh：用到了调用前没有的身份。 */
export interface ExampleOutcome {
  readonly result: ExampleValue | null;
  readonly after: readonly ExampleValue[];
  readonly fresh: boolean;
}

export type ExampleWriteKind = "same" | "grew" | "shrank" | "both" | "changed";

export type ExampleResultShape =
  | { readonly kind: "param"; readonly name: string }
  | { readonly kind: "sign"; readonly sign: "zero" | "positive" | "negative" }
  | { readonly kind: "quote"; readonly value: string }
  | { readonly kind: "bool"; readonly value: boolean }
  | { readonly kind: "nil" }
  | { readonly kind: "fresh"; readonly fresh: boolean }
  | { readonly kind: "collection"; readonly collection: "set" | "seq" | "map"; readonly empty: boolean }
  | { readonly kind: "tuple"; readonly items: readonly ExampleResultShape[] }
  | { readonly kind: "record"; readonly name: string; readonly fields: readonly ExampleResultShape[] }
  | { readonly kind: "other"; readonly text: string };

export interface ExampleShape {
  readonly result: ExampleResultShape | null;
  readonly writes: readonly ExampleWriteKind[];
}

/** 一类情况：最小的那次调用、契约允许的全部结果、区分这一类的事实。 */
export interface ExampleCase {
  readonly args: readonly ExampleValue[];
  readonly before: readonly ExampleValue[];
  readonly outcomes: readonly ExampleOutcome[];
  readonly more: number;
  readonly facts: readonly string[];
  readonly shape: readonly ExampleShape[];
  readonly scenarios: number;
}

/** pre 的第 conjunct 条拒绝的最小调用；args 为 null 时在例子范围内找不到。alsoFalse：同时不成立的其他条。 */
export type ExampleRefusal =
  | { readonly conjunct: number; readonly args: null; readonly before: null; readonly alsoFalse: readonly number[] }
  | { readonly conjunct: number; readonly args: readonly ExampleValue[]; readonly before: readonly ExampleValue[]; readonly alsoFalse: readonly number[] };

/** post 的第 conjunct 条排除的错误结果，和离它最近的全部允许结果。 */
export type ExampleWrong =
  | { readonly conjunct: number; readonly args: null; readonly before: null; readonly allowed: null; readonly wrong: null; readonly alsoFalse: readonly number[] }
  | {
      readonly conjunct: number;
      readonly args: readonly ExampleValue[];
      readonly before: readonly ExampleValue[];
      readonly allowed: readonly ExampleOutcome[];
      readonly wrong: ExampleOutcome;
      readonly alsoFalse: readonly number[];
    };

export interface ExampleLoose {
  readonly args: readonly ExampleValue[];
  readonly before: readonly ExampleValue[];
  readonly outcomes: readonly ExampleOutcome[];
}

export type ExampleLimit = "inputs" | "searches" | "results";

export type ExampleSkip =
  | { readonly kind: "recursiveType" }
  | { readonly kind: "unenumerableType"; readonly type: string }
  | { readonly kind: "polymorphic" }
  | { readonly kind: "curried" }
  | { readonly kind: "notYetSpecified" }
  | { readonly kind: "other"; readonly text: string };

type WireExampleSkip =
  | { readonly code: "recursiveType" | "polymorphic" | "curried" | "notYetSpecified" }
  | { readonly code: "unenumerableType"; readonly type: string }
  | { readonly code: "other"; readonly text: string };

function parseExampleSkip(wire: WireExampleSkip): ExampleSkip {
  switch (wire.code) {
    case "recursiveType": return { kind: "recursiveType" };
    case "polymorphic": return { kind: "polymorphic" };
    case "curried": return { kind: "curried" };
    case "notYetSpecified": return { kind: "notYetSpecified" };
    case "unenumerableType": return { kind: "unenumerableType", type: wire.type };
    case "other": return { kind: "other", text: wire.text };
    default: return assertNever(wire);
  }
}

type ExampleOperationOf<S> =
  | { readonly name: string; readonly location: VdmLocation; readonly skipped: S }
  | ({ readonly name: string; readonly skipped: null } & ExampleBody);

export type ExampleOperation = ExampleOperationOf<ExampleSkip>;

export interface ExampleErrored {
  readonly count: number;
  readonly args: readonly ExampleValue[];
}

type ExampleFunctionOf<S> =
  | { readonly name: string; readonly location: VdmLocation; readonly skipped: S }
  | ({ readonly name: string; readonly skipped: null; readonly kind: "explicit" | "implicit"; readonly errored: ExampleErrored | null; readonly resultExhaustive: boolean } & ExampleBody);

export type ExampleFunction = ExampleFunctionOf<ExampleSkip>;

type ExampleBody = {
      readonly location: VdmLocation;
      readonly comment: string;
      readonly params: readonly string[];
      readonly result: string | null;
      /** ext 里的字段（按状态声明顺序）；before 与它一一对应。 */
      readonly fields: readonly string[];
      /** wr 字段；after 与它一一对应。 */
      readonly writes: readonly string[];
      readonly pre: readonly string[];
      readonly post: readonly string[];
      readonly cases: readonly ExampleCase[];
      readonly groups: number;
      readonly refusals: readonly ExampleRefusal[];
      readonly wrongs: readonly ExampleWrong[];
      readonly limits: readonly ExampleLimit[];
      readonly loose: ExampleLoose | null;
    };

type ExampleModuleOf<S> = { readonly name: string; readonly functions: readonly ExampleFunctionOf<S>[] } & (
  | { readonly skipped: S }
  | {
      readonly skipped: null;
      readonly fields: readonly string[];
      readonly stateComment: string | null;
      /** 每条不变式合取项与违反它的最小状态（全部字段，按声明顺序）。 */
      readonly inv: readonly { readonly text: string; readonly state: readonly ExampleValue[] | null; readonly alsoFalse: readonly number[] }[];
      readonly operations: readonly ExampleOperationOf<S>[];
    }
);

export type ExampleModule = ExampleModuleOf<ExampleSkip>;

type WireExampleModule = ExampleModuleOf<WireExampleSkip>;

function parseExampleFunction(fn: ExampleFunctionOf<WireExampleSkip>): ExampleFunction {
  return fn.skipped === null ? fn : { ...fn, skipped: parseExampleSkip(fn.skipped) };
}

function parseExampleOperation(op: ExampleOperationOf<WireExampleSkip>): ExampleOperation {
  return op.skipped === null ? op : { ...op, skipped: parseExampleSkip(op.skipped) };
}

function parseExampleModule(module: WireExampleModule): ExampleModule {
  const functions = module.functions.map(parseExampleFunction);
  return module.skipped === null
    ? { ...module, functions, operations: module.operations.map(parseExampleOperation) }
    : { ...module, functions, skipped: parseExampleSkip(module.skipped) };
}

interface ExamplesOutput {
  readonly ok?: boolean;
  readonly deadline?: boolean;
  readonly modules?: readonly WireExampleModule[];
  readonly kind?: "error";
  readonly message?: string;
}

export async function contractExamples(ready: Explorable): Promise<readonly ExampleModule[]> {
  const modules = selected(ready, null);
  if (modules.length === 0) return [];
  const parts = await perModule<ExamplesOutput>("examples", ready, modules);
  if (parts !== null && parts.every((p) => p.modules !== undefined)) return parts.flatMap((p) => p.modules!).map(parseExampleModule);
  const out = await helper<ExamplesOutput>(["examples", `--check=${modules.join(",")}`, ...ready.files]);
  if (out.kind === "error" || !out.modules) throw new Error(`VDM example enumeration failed: ${out.message ?? "specification failed typecheck"}`);
  return out.modules.map(parseExampleModule);
}

export type LooseResult =
  | { readonly kind: "ok"; readonly modules: readonly ExampleModule[] }
  | { readonly kind: "failed"; readonly diagnostic: Diagnostic }
  | { readonly kind: "deadline"; readonly diagnostic: Diagnostic };

export async function looseExamples(ready: Explorable, checked: ReadonlySet<string> | null, deadlineMs: number): Promise<LooseResult> {
  const modules = selected(ready, checked);
  if (modules.length === 0) return { kind: "ok", modules: [] };
  if (deadlineMs >= DEADLINE_MS) {
    const parts = await perModule<ExamplesOutput>("loose", ready, modules);
    if (parts !== null && parts.every((p) => p.modules !== undefined)) {
      return { kind: "ok", modules: parts.flatMap((p) => p.modules!).map(parseExampleModule) };
    }
  }
  const tightDeadline = deadlineMs < DEADLINE_MS;
  const useBroker = (process.env.SSOT_VDM_SOCKET?.trim().length ?? 0) > 0;
  const args = [
    "loose",
    `--check=${modules.join(",")}`,
    ...(tightDeadline ? [`--timeout=${Math.max(1, Math.round(deadlineMs))}`] : []),
    ...ready.files,
  ];
  const run = await runHelper<ExamplesOutput>(
    args,
    tightDeadline && useBroker ? Math.max(deadlineMs + 5_000, 10_000) : deadlineMs,
  );
  switch (run.kind) {
    case "deadline":
      return { kind: "deadline", diagnostic: diag("resource.deadline", global, null, `VDM looseness enumeration exceeded deadline ${deadlineMs / 1000}s; verification incomplete`, "warning") };
    case "done":
      if (run.value.deadline === true) {
        return { kind: "deadline", diagnostic: diag("resource.deadline", global, null, `VDM looseness enumeration exceeded deadline ${deadlineMs / 1000}s; verification incomplete`, "warning") };
      }
      if (run.value.kind === "error") return { kind: "failed", diagnostic: diag("compile.vdm", global, null, `VDM looseness enumeration failed: ${run.value.message ?? ""}`) };
      return { kind: "ok", modules: (run.value.modules ?? []).map(parseExampleModule) };
    default:
      return assertNever(run);
  }
}
