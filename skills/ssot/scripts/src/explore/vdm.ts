import { cacheEnabled } from "../cache";
import type { VdmLocation } from "../compile/vdm";
import { DEADLINE_MS, fileSetDigest, healthyFileSets, helper, moduleClosures, runBatchedClosures, runHelper } from "../compile/vdm-host";
import { type Diagnostic, assertNever, diag, global } from "../diag";

export type POStatus = "UNPROVED" | "PROVABLE" | "MAYBE" | "UNCHECKED" | "FAILED" | "TIMEOUT" | "EXPLODED";

export type ObligationErrorPlace =
  | { readonly kind: "expression"; readonly line: number; readonly col: number }
  | { readonly kind: "source"; readonly location: VdmLocation }
  | { readonly kind: "none" };

export interface ObligationError {
  readonly number: number;
  readonly message: string;
  readonly place: ObligationErrorPlace;
}

interface ObligationCommon {
  readonly number: number;
  readonly kind: string;
  readonly name: string;
  readonly module: string;
  readonly location: VdmLocation;
  readonly counterexample: Readonly<Record<string, string>>;
  readonly emptyBindings: readonly string[];
  readonly message: string | null;
  readonly qualifier: string | null;
  readonly checkable: boolean;
}

export type ProofObligation =
  | (ObligationCommon & { readonly status: Exclude<POStatus, "UNCHECKED"> })
  | (ObligationCommon & { readonly status: "UNCHECKED"; readonly expression: string; readonly errors: readonly ObligationError[] });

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

export async function checkObligations(files: readonly string[], checked: ReadonlySet<string> | null, options: ObligationOptions = ENFORCED): Promise<ObligationsResult> {
  if (files.length === 0) return { kind: "ok", obligations: [] };
  if (
    cacheEnabled() &&
    options.invariants === "enforced" &&
    options.samples === null &&
    options.timeoutMs === null &&
    options.laws === undefined
  ) {
    const digest = fileSetDigest(files);
    if (digest !== null && healthyFileSets.has(digest)) {
      if (checked !== null && checked.size === 0) return { kind: "ok", obligations: [] };
      const closures = moduleClosures(files);
      if (closures !== null) {
        const selected = checked === null ? closures : closures.filter((c) => checked.has(c.module));
        if (selected.length === 0) return { kind: "ok", obligations: [] };
        const parts = await runBatchedClosures<ObligationsOutput>(
          "obligations",
          files,
          selected,
          DEADLINE_MS,
          (out, mod) => ({ ok: true, proofObligations: (out.proofObligations ?? []).filter((po) => po.module === mod) }),
        );
        if (parts !== null && parts.every((p) => p.proofObligations !== undefined)) {
          const merged: ProofObligation[] = [];
          for (const p of parts) {
            for (const po of p.proofObligations!) merged.push({ ...po, number: merged.length + 1 });
          }
          return { kind: "ok", obligations: merged };
        }
      }
    }
  }
  const out = await helper<ObligationsOutput>([
    "obligations",
    ...(checked === null ? [] : [`--check=${[...checked].sort().join(",")}`]),
    ...(options.laws === undefined ? [] : [`--laws=${[...options.laws].sort().join(",")}`]),
    ...(options.invariants === "assumed" ? ["--assume-invariants"] : []),
    ...(options.samples === null ? [] : [`--samples=${options.samples}`]),
    ...(options.timeoutMs === null ? [] : [`--timeout=${options.timeoutMs}`]),
    ...files,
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

export async function contractExamples(files: readonly string[]): Promise<readonly ExampleModule[]> {
  if (files.length === 0) return [];
  if (cacheEnabled()) {
    const digest = fileSetDigest(files);
    if (digest !== null && healthyFileSets.has(digest)) {
      const closures = moduleClosures(files);
      if (closures !== null) {
        const parts = await runBatchedClosures<{ ok?: boolean; modules?: readonly WireExampleModule[]; kind?: "error"; message?: string }>(
          "examples",
          files,
          closures,
          DEADLINE_MS,
          (out, mod) => ({ ok: true, modules: (out.modules ?? []).filter((m) => m.name === mod) }),
        );
        if (parts !== null && parts.every((p) => p.modules !== undefined)) {
          return parts.flatMap((p) => p.modules!).map(parseExampleModule);
        }
      }
    }
  }
  const out = await helper<{ ok?: boolean; modules?: readonly WireExampleModule[]; kind?: "error"; message?: string }>(["examples", ...files]);
  if (out.kind === "error" || !out.modules) throw new Error(`VDM example enumeration failed: ${out.message ?? "specification failed typecheck"}`);
  return out.modules.map(parseExampleModule);
}

export type LooseResult =
  | { readonly kind: "ok"; readonly modules: readonly ExampleModule[] }
  | { readonly kind: "failed"; readonly diagnostic: Diagnostic }
  | { readonly kind: "deadline"; readonly diagnostic: Diagnostic };

export async function looseExamples(files: readonly string[], checked: ReadonlySet<string> | null, deadlineMs: number): Promise<LooseResult> {
  if (files.length === 0) return { kind: "ok", modules: [] };
  if (cacheEnabled() && deadlineMs >= DEADLINE_MS) {
    const digest = fileSetDigest(files);
    if (digest !== null && healthyFileSets.has(digest)) {
      if (checked !== null && checked.size === 0) return { kind: "ok", modules: [] };
      const closures = moduleClosures(files);
      if (closures !== null) {
        const selected = checked === null ? closures : closures.filter((c) => checked.has(c.module));
        if (selected.length === 0) return { kind: "ok", modules: [] };
        const parts = await runBatchedClosures<{ ok?: boolean; modules?: readonly WireExampleModule[]; kind?: "error"; message?: string }>(
          "loose",
          files,
          selected,
          deadlineMs,
          (out, mod) => ({ ok: true, modules: (out.modules ?? []).filter((m) => m.name === mod) }),
        );
        if (parts !== null && parts.every((p) => p.modules !== undefined)) {
          return { kind: "ok", modules: parts.flatMap((p) => p.modules!).map(parseExampleModule) };
        }
      }
    }
  }
  const tightDeadline = deadlineMs < DEADLINE_MS;
  const useBroker = (process.env.SSOT_VDM_SOCKET?.trim().length ?? 0) > 0;
  const args = [
    "loose",
    ...(checked === null ? [] : [`--check=${[...checked].sort().join(",")}`]),
    ...(tightDeadline ? [`--timeout=${Math.max(1, Math.round(deadlineMs))}`] : []),
    ...files,
  ];
  const run = await runHelper<{ ok?: boolean; deadline?: boolean; modules?: readonly WireExampleModule[]; kind?: "error"; message?: string }>(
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
