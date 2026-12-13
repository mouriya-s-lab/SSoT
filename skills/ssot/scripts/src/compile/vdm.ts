// 编译阶段：VDM-SL。经 java/Vdm.java 调 VDMJ API，读它输出的结构化投影；不读 VDMJ 的人类可读输出。
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { delimiter, join } from "node:path";
import { type Diagnostic, type Position, assertNever, diag, global } from "../diag";
import { DATA, vdmClasspath } from "../install";

const HELPER = join(import.meta.dir, "..", "..", "java", "Vdm.java");

export type VdmType =
  | { readonly kind: "nat" | "nat1" | "int" | "rat" | "real" | "bool" | "char" | "token" | "void" | "unknown" }
  | { readonly kind: "parameter"; readonly name: string }
  | { readonly kind: "quote"; readonly value: string }
  | { readonly kind: "ref"; readonly module: string; readonly name: string }
  | { readonly kind: "record"; readonly module: string; readonly name: string; readonly fields: readonly VdmField[] }
  | { readonly kind: "seq" | "seq1" | "set" | "set1"; readonly element: VdmType }
  | { readonly kind: "map" | "inmap"; readonly from: VdmType; readonly to: VdmType }
  | { readonly kind: "optional"; readonly type: VdmType }
  | { readonly kind: "product" | "union"; readonly types: readonly VdmType[] }
  | { readonly kind: "function"; readonly partial: boolean; readonly params: readonly VdmType[]; readonly result: VdmType }
  | { readonly kind: "operation"; readonly params: readonly VdmType[]; readonly result: VdmType };

export interface VdmField {
  readonly name: string;
  readonly type: VdmType;
}

export interface VdmLocation {
  readonly file: string;
  readonly module: string | null;
  readonly line: number;
  readonly col: number;
}

export interface VdmParam {
  /** null：形参不是标识符模式。 */
  readonly name: string | null;
  readonly pattern: string;
  readonly type: VdmType;
}

/** VDMJ 值的结构化投影（由 Vdm.java 输出）。 */
export type VdmValue =
  | { readonly kind: "bool"; readonly v: boolean }
  | { readonly kind: "int"; readonly v: string }
  | { readonly kind: "char"; readonly v: string }
  | { readonly kind: "quote"; readonly v: string }
  | { readonly kind: "nil" }
  | { readonly kind: "token"; readonly v: VdmValue }
  | { readonly kind: "seq" | "set" | "tuple"; readonly items: readonly VdmValue[] }
  | { readonly kind: "map"; readonly entries: readonly (readonly [VdmValue, VdmValue])[] }
  | { readonly kind: "record"; readonly module: string; readonly name: string; readonly fields: readonly { readonly name: string; readonly value: VdmValue }[] };

/** inv 或 init 子句 `pattern == expression`，两段都是 VDMJ 按检查后的 AST 打印的文本。 */
export interface VdmClause {
  readonly pattern: string;
  readonly expression: string;
}

/** 一个谓词（pre、post、inv）在 QuickCheck 采样上的取值计数；没有采样时为 null。 */
export interface VdmSample {
  readonly trueCount: number;
  readonly falseCount: number;
}

type VdmCallable<Category extends "operation" | "function"> = {
  readonly category: Category;
  readonly name: string;
  readonly location: VdmLocation;
  readonly params: readonly VdmParam[];
  readonly result: { readonly name: string | null; readonly type: VdmType };
  /** pre、post 的文本（VDMJ 按检查后的 AST 打印）；没有该谓词时为 null。 */
  readonly pre: string | null;
  readonly post: string | null;
  /** 显式体里出现 dcl、赋值或循环时的位置；没有时为空。 */
  readonly imperative: readonly VdmLocation[];
  /** pre 的采样计数。 */
  readonly preSample: VdmSample | null;
  /** post 的采样计数。 */
  readonly postSample: VdmSample | null;
  /** 只对操作：ext 子句（rd、wr 的状态分量名）；没有 ext 子句时为 null。函数恒为 null。 */
  readonly ext: { readonly rd: readonly string[]; readonly wr: readonly string[] } | null;
  /** 只对操作：体或 post 里读、写到的状态分量名（由 AST 求出，不解析文本）。函数恒为空。 */
  readonly reads: readonly string[];
  readonly writes: readonly string[];
} & (
  | { readonly kind: "implicit" }
  | { readonly kind: "explicit"; readonly body: "specified" | "notYetSpecified"; readonly bodyText: string }
);

export type VdmDefinition =
  | {
      readonly category: "type";
      readonly name: string;
      readonly location: VdmLocation;
      readonly type: VdmType;
      /** 没有 inv 时为 null。 */
      readonly inv: VdmClause | null;
      readonly invSample: VdmSample | null;
    }
  | {
      readonly category: "state";
      readonly name: string;
      readonly location: VdmLocation;
      readonly fields: readonly VdmField[];
      /** 没有该子句时为 null。 */
      readonly inv: VdmClause | null;
      readonly init: VdmClause | null;
      readonly invReads: readonly string[];
      /** 状态 inv 的采样计数。 */
      readonly invSample: VdmSample | null;
      /** init 执行后的状态值（VDMJ 求得）；求不出时为 null，并由 compile.vdm 报原因。 */
      readonly initial: VdmValue | null;
    }
  | {
      readonly category: "value";
      readonly name: string | null;
      readonly names: readonly string[];
      readonly location: VdmLocation;
      readonly type: VdmType;
      readonly expression: string;
      readonly pattern?: string;
      readonly source?: VdmExpr;
    }
  | VdmCallable<"operation">
  | (VdmCallable<"function"> & { readonly typeParams?: readonly string[]; readonly paramGroups?: readonly (readonly VdmParam[])[]; readonly source?: VdmFunctionSource });

export interface VdmFunctionSource {
  readonly curried: boolean;
  readonly measure: { readonly kind: "variable"; readonly name: string } | { readonly kind: "other"; readonly text: string } | null;
  readonly pre: VdmExpr | null;
  readonly body: VdmExpr | null;
}

export type VdmBinaryOperator =
  | "Plus" | "Subtract" | "Times" | "Div" | "Rem" | "Mod" | "StarStar"
  | "Less" | "LessEqual" | "Greater" | "GreaterEqual" | "Equals" | "NotEqual"
  | "And" | "Or" | "Implies" | "Equivalent"
  | "InSet" | "NotInSet" | "SetUnion" | "SetIntersect" | "SetDifference" | "Subset" | "ProperSubset"
  | "MapUnion" | "PlusPlus" | "DomainResTo" | "DomainResBy" | "RangeResTo" | "RangeResBy" | "SeqConcat";

export type VdmUnaryOperator =
  | "Not" | "UnaryMinus" | "UnaryPlus" | "Absolute" | "Cardinality" | "Len" | "MapDomain" | "MapRange"
  | "Indices" | "Elements" | "Head" | "Tail" | "DistUnion" | "DistConcat" | "DistIntersect" | "DistMerge" | "Reverse" | "Floor" | "PowerSet";

export type VdmPattern =
  | { readonly kind: "identifier"; readonly name: string }
  | { readonly kind: "ignore" }
  | { readonly kind: "record"; readonly type: VdmType | null; readonly fields: readonly VdmPattern[] }
  | { readonly kind: "tuple"; readonly items: readonly VdmPattern[] }
  | { readonly kind: "quote"; readonly value: string }
  | { readonly kind: "int"; readonly value: string }
  | { readonly kind: "bool"; readonly value: boolean }
  | { readonly kind: "unsupported"; readonly construct: string; readonly text: string };

export type VdmBind =
  | { readonly kind: "set"; readonly patterns: readonly VdmPattern[]; readonly set: VdmExpr }
  | { readonly kind: "unsupported"; readonly construct: string; readonly text: string };

export type VdmSingleBind =
  | { readonly kind: "set"; readonly pattern: VdmPattern; readonly set: VdmExpr }
  | { readonly kind: "seq"; readonly pattern: VdmPattern; readonly sequence: VdmExpr }
  | { readonly kind: "unsupported"; readonly construct: string; readonly text: string };

export type VdmLetDefinition =
  | { readonly kind: "value"; readonly pattern: VdmPattern; readonly type: VdmType | null; readonly value: VdmExpr }
  | { readonly kind: "unsupported"; readonly construct: string; readonly text: string };

export type VdmExprNode =
  | { readonly kind: "int"; readonly value: string }
  | { readonly kind: "bool"; readonly value: boolean }
  | { readonly kind: "quote"; readonly value: string }
  | { readonly kind: "nil" }
  | {
      readonly kind: "variable";
      readonly module: string;
      readonly name: string;
      readonly target: { readonly kind: "function"; readonly module: string; readonly name: string } | { readonly kind: "other" };
    }
  | { readonly kind: "apply"; readonly root: VdmExpr; readonly args: readonly VdmExpr[]; readonly rootKind: "map" | "seq" | "function" | "other" }
  | { readonly kind: "field"; readonly object: VdmExpr; readonly field: string }
  | { readonly kind: "tupleField"; readonly tuple: VdmExpr; readonly index: number }
  | { readonly kind: "record"; readonly module: string; readonly name: string; readonly args: readonly VdmExpr[] }
  | { readonly kind: "tuple"; readonly args: readonly VdmExpr[] }
  | {
      readonly kind: "if";
      readonly condition: VdmExpr;
      readonly then: VdmExpr;
      readonly elseIfs: readonly { readonly condition: VdmExpr; readonly then: VdmExpr }[];
      readonly else: VdmExpr;
    }
  | { readonly kind: "cases"; readonly subject: VdmExpr; readonly alternatives: readonly { readonly pattern: VdmPattern; readonly result: VdmExpr }[]; readonly others: VdmExpr | null }
  | { readonly kind: "let"; readonly definitions: readonly VdmLetDefinition[]; readonly body: VdmExpr }
  | { readonly kind: "mu"; readonly record: VdmExpr; readonly modifiers: readonly { readonly field: string; readonly value: VdmExpr }[] }
  | { readonly kind: "setEnum" | "seqEnum"; readonly members: readonly VdmExpr[] }
  | { readonly kind: "mapEnum"; readonly members: readonly { readonly key: VdmExpr; readonly value: VdmExpr }[] }
  | { readonly kind: "setRange"; readonly first: VdmExpr; readonly last: VdmExpr }
  | { readonly kind: "setComp"; readonly element: VdmExpr; readonly binds: readonly VdmBind[]; readonly predicate: VdmExpr | null }
  | { readonly kind: "mapComp"; readonly key: VdmExpr; readonly value: VdmExpr; readonly binds: readonly VdmBind[]; readonly predicate: VdmExpr | null }
  | { readonly kind: "seqComp"; readonly element: VdmExpr; readonly bind: VdmSingleBind; readonly predicate: VdmExpr | null }
  | { readonly kind: "forall" | "exists"; readonly binds: readonly VdmBind[]; readonly predicate: VdmExpr }
  | { readonly kind: "exists1"; readonly bind: VdmSingleBind; readonly predicate: VdmExpr }
  | { readonly kind: "binary"; readonly operator: VdmBinaryOperator; readonly left: VdmExpr; readonly right: VdmExpr }
  | { readonly kind: "unary"; readonly operator: VdmUnaryOperator; readonly operand: VdmExpr }
  | { readonly kind: "unsupported"; readonly construct: string; readonly text: string };

export type VdmExpr = VdmExprNode & { readonly type: VdmType | null };

export type VdmImportItem =
  | { readonly kind: "all"; readonly name: null; readonly renamed: null }
  | { readonly kind: "type" | "operation" | "function" | "value"; readonly name: string; readonly renamed: string | null };

export type VdmExport =
  | { readonly kind: "all" }
  | { readonly kind: "type"; readonly name: string; readonly struct: boolean }
  | { readonly kind: "operation" | "function" | "value"; readonly name: string };

export interface VdmModule {
  readonly name: string;
  readonly file: string;
  readonly location: VdmLocation;
  readonly imports: readonly { readonly module: string; readonly items: readonly VdmImportItem[] }[];
  readonly exports: readonly VdmExport[];
  readonly definitions: readonly VdmDefinition[];
  /** 本模块表达式里读到的记录字段，形如 `模块\`类型.字段`（由 AST 求出）。 */
  readonly fieldReads: readonly string[];
  /** 本模块表达式或模式里依赖其他模块类型结构的使用，形如 `模块\`类型`（由 AST 求出）。 */
  readonly structReads?: readonly string[];
  /** 本模块引用到的其他模块定义，形如 `模块\`名字`。 */
  readonly references: readonly string[];
  readonly implicitCalls?: readonly VdmImplicitCall[];
}

export interface VdmImplicitCall {
  readonly module: string;
  readonly name: string;
  readonly location: VdmLocation;
}

export type POStatus = "UNPROVED" | "PROVABLE" | "MAYBE" | "UNCHECKED" | "FAILED" | "TIMEOUT";

export interface ProofObligation {
  readonly number: number;
  readonly kind: string;
  readonly name: string;
  readonly module: string;
  readonly status: POStatus;
  readonly location: VdmLocation;
  readonly counterexample: Readonly<Record<string, string>>;
  readonly emptyBindings: readonly string[];
  readonly message: string | null;
  readonly qualifier: string | null;
  readonly checkable: boolean;
}

interface Message {
  readonly severity: "error" | "warning";
  readonly number: number;
  readonly message: string;
  readonly file: string;
  readonly line: number;
  readonly col: number;
}

interface InitFailureOutput {
  readonly cause: number;
  readonly diagnostic: Message;
}

interface ProjectOutput {
  readonly ok: boolean;
  readonly parseDiagnostics: readonly Message[];
  readonly typecheckDiagnostics: readonly Message[];
  readonly modules?: readonly VdmModule[];
  readonly initFailure?: InitFailureOutput | null;
  readonly kind?: "error";
  readonly message?: string;
}

interface ObligationsOutput {
  readonly ok?: boolean;
  readonly proofObligations?: readonly ProofObligation[];
  readonly kind?: "error";
  readonly message?: string;
}

export interface VdmProject {
  readonly modules: readonly VdmModule[];
}

export interface VdmInitFailure {
  readonly cause: number;
  readonly location: VdmLocation;
  readonly diagnostic: Diagnostic;
}

export type VdmResult =
  | { readonly kind: "ok"; readonly project: VdmProject; readonly diagnostics: readonly Diagnostic[]; readonly initFailure: VdmInitFailure | null }
  | { readonly kind: "failed"; readonly diagnostics: readonly Diagnostic[] };

export type ObligationsResult =
  | { readonly kind: "ok"; readonly obligations: readonly ProofObligation[] }
  | { readonly kind: "failed"; readonly diagnostic: Diagnostic };

export interface EvalResult {
  readonly module: string;
  readonly expression: string;
  readonly kind: "value" | "error" | "invalidExpression";
  readonly text?: string;
  readonly value?: { readonly kind: string; readonly value?: unknown };
  readonly message?: string;
  readonly number?: number;
  readonly location?: VdmLocation;
}

/** VDMJ 调用的截止：回放求值可能遇到不终止的递归，超时即失败而不是死等。 */
const DEADLINE_MS = 300_000;

/**
 * Vdm.java 编译出的 class 目录。它是派生副本：源头是 Vdm.java 与 VDMJ、QuickCheck 两个 jar，目录名是三者内容的 sha256，
 * 任何一个变了就落到另一个目录，旧目录不再被读，所以不会用到过期的 class。缺了才用 javac 编译到临时目录再整体改名进位；
 * 并发的 check 同时编译时，改名失败的一方删掉自己的临时目录，用已经进位的那份（内容相同）。
 * 省掉的是源文件模式每次调用约 0.65s 的编译（checkout：1.2s → 0.6s）。同一进程只算一次。
 */
let classes: Promise<string> | null = null;

async function compileHelper(): Promise<string> {
  const classpath = vdmClasspath();
  const hasher = new Bun.CryptoHasher("sha256");
  for (const file of [HELPER, ...classpath.split(delimiter)]) hasher.update(await Bun.file(file).arrayBuffer());
  const root = join(DATA, "vdm-classes");
  const dir = join(root, hasher.digest("hex"));
  if (existsSync(dir)) return dir;
  mkdirSync(root, { recursive: true });
  const build = mkdtempSync(join(root, ".build-"));
  try {
    const javac = Bun.spawnSync(["javac", "-cp", classpath, "-d", build, HELPER], { stdout: "pipe", stderr: "pipe" });
    if (javac.exitCode !== 0) throw new Error(`javac 编译 Vdm.java 失败（${javac.exitCode}）：${javac.stderr.toString().trim()}`);
    try {
      renameSync(build, dir);
    } catch (e) {
      if (!existsSync(dir)) throw e;
    }
    return dir;
  } finally {
    rmSync(build, { recursive: true, force: true });
  }
}

const HELPER_HEAP = "-Xmx2g";

type HelperRun<T> = { readonly kind: "done"; readonly value: T } | { readonly kind: "deadline" };

async function runHelper<T>(args: readonly string[], deadlineMs: number, stdin?: string): Promise<HelperRun<T>> {
  classes ??= compileHelper();
  const proc = Bun.spawn(["java", HELPER_HEAP, "-cp", `${await classes}${delimiter}${vdmClasspath()}`, "Vdm", ...args], {
    stdin: stdin === undefined ? "ignore" : new TextEncoder().encode(stdin),
    stdout: "pipe",
    stderr: "pipe",
    timeout: deadlineMs,
    killSignal: "SIGKILL",
  });
  const [out, , code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (proc.signalCode !== null) return { kind: "deadline" };
  if (code !== 0) throw new Error(`Vdm.java 以 ${code} 退出`);
  return { kind: "done", value: JSON.parse(out) as T };
}

async function helper<T>(args: readonly string[], stdin?: string): Promise<T> {
  const run = await runHelper<T>(args, DEADLINE_MS, stdin);
  switch (run.kind) {
    case "done":
      return run.value;
    case "deadline":
      throw new Error(`Vdm.java 超过截止 ${DEADLINE_MS / 1000}s 被终止`);
    default:
      return assertNever(run);
  }
}

/**
 * 文件 → 元素归属由调用方给出；这里只把 VDMJ 消息变成诊断。
 * checked：只对这些模块做谓词采样（`--scope` 的切片闭包）；null 为全部模块。编译与投影总是全量。
 */
export async function compileVdm(files: readonly string[], subjectOf: (file: string) => Diagnostic["subject"], checked: ReadonlySet<string> | null): Promise<VdmResult> {
  if (files.length === 0) return { kind: "ok", project: { modules: [] }, diagnostics: [], initFailure: null };
  const out = await helper<ProjectOutput>(["project", ...(checked === null ? [] : [`--check=${[...checked].sort().join(",")}`]), ...files]);
  if (out.kind === "error") return { kind: "failed", diagnostics: [diag("compile.vdm", global, null, `VDMJ 投影失败：${out.message}`)] };
  const toDiagnostic = (m: Message): Diagnostic =>
    diag("compile.vdm", subjectOf(m.file), { file: m.file, line: m.line, col: m.col }, `VDMJ ${m.number}: ${m.message}`, m.severity);
  const diagnostics = [...out.parseDiagnostics, ...out.typecheckDiagnostics].map(toDiagnostic);
  if (!out.ok || !out.modules) return { kind: "failed", diagnostics };
  const failure = out.initFailure ?? null;
  const initFailure: VdmInitFailure | null =
    failure === null
      ? null
      : { cause: failure.cause, location: { file: failure.diagnostic.file, module: null, line: failure.diagnostic.line, col: failure.diagnostic.col }, diagnostic: toDiagnostic(failure.diagnostic) };
  if (initFailure !== null) diagnostics.push(initFailure.diagnostic);
  return { kind: "ok", project: { modules: out.modules }, diagnostics, initFailure };
}

export type InvariantMode = "enforced" | "assumed";

export interface ObligationOptions {
  readonly invariants: InvariantMode;
  readonly samples: string | null;
  readonly timeoutMs: number | null;
}

const ENFORCED: ObligationOptions = { invariants: "enforced", samples: null, timeoutMs: null };

/**
 * 证明义务与 QuickCheck，单独一个进程，调用方可与行为模拟并行。只在 compileVdm 成功之后调用；checked 同上。
 * 编译与类型检查的诊断由 compileVdm 报告，这里不重复。
 */
export async function checkObligations(files: readonly string[], checked: ReadonlySet<string> | null, options: ObligationOptions = ENFORCED): Promise<ObligationsResult> {
  if (files.length === 0) return { kind: "ok", obligations: [] };
  const out = await helper<ObligationsOutput>([
    "obligations",
    ...(checked === null ? [] : [`--check=${[...checked].sort().join(",")}`]),
    ...(options.invariants === "assumed" ? ["--assume-invariants"] : []),
    ...(options.samples === null ? [] : [`--samples=${options.samples}`]),
    ...(options.timeoutMs === null ? [] : [`--timeout=${options.timeoutMs}`]),
    ...files,
  ]);
  if (out.kind === "error") return { kind: "failed", diagnostic: diag("compile.vdm", global, null, `VDMJ 证明义务检查失败：${out.message}`) };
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

export type ExampleOperation =
  | { readonly name: string; readonly location: VdmLocation; readonly skipped: string }
  | ({ readonly name: string; readonly skipped: null } & ExampleBody);

export interface ExampleErrored {
  readonly count: number;
  readonly args: readonly ExampleValue[];
}

export type ExampleFunction =
  | { readonly name: string; readonly location: VdmLocation; readonly skipped: string }
  | ({ readonly name: string; readonly skipped: null; readonly kind: "explicit" | "implicit"; readonly errored: ExampleErrored | null; readonly resultExhaustive: boolean } & ExampleBody);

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
      /** 是否枚举完了全部情况；false 时达到了数量上限。 */
      readonly complete: boolean;
      readonly loose: ExampleLoose | null;
    };

export type ExampleModule = { readonly name: string; readonly functions: readonly ExampleFunction[] } & (
  | { readonly skipped: string }
  | {
      readonly skipped: null;
      readonly fields: readonly string[];
      readonly stateComment: string | null;
      /** 每条不变式合取项与违反它的最小状态（全部字段，按声明顺序）。 */
      readonly inv: readonly { readonly text: string; readonly state: readonly ExampleValue[] | null; readonly alsoFalse: readonly number[] }[];
      readonly operations: readonly ExampleOperation[];
    }
);

/** 每个契约模块的例子：Vdm.java examples 在小范围内枚举状态与参数求出，见其中的说明。 */
export async function contractExamples(files: readonly string[]): Promise<readonly ExampleModule[]> {
  if (files.length === 0) return [];
  const out = await helper<{ ok?: boolean; modules?: readonly ExampleModule[]; kind?: "error"; message?: string }>(["examples", ...files]);
  if (out.kind === "error" || !out.modules) throw new Error(`VDMJ 例子枚举失败：${out.message ?? "规格未通过类型检查"}`);
  return out.modules;
}

export type LooseResult =
  | { readonly kind: "ok"; readonly modules: readonly ExampleModule[] }
  | { readonly kind: "failed"; readonly diagnostic: Diagnostic }
  | { readonly kind: "deadline"; readonly diagnostic: Diagnostic };

export async function looseExamples(files: readonly string[], checked: ReadonlySet<string> | null, deadlineMs: number): Promise<LooseResult> {
  if (files.length === 0) return { kind: "ok", modules: [] };
  const run = await runHelper<{ ok?: boolean; modules?: readonly ExampleModule[]; kind?: "error"; message?: string }>(
    ["loose", ...(checked === null ? [] : [`--check=${[...checked].sort().join(",")}`]), ...files],
    deadlineMs,
  );
  switch (run.kind) {
    case "deadline":
      return { kind: "deadline", diagnostic: diag("resource.deadline", global, null, `语义未定枚举超过截止 ${deadlineMs / 1000}s 被终止；验证未完成`, "warning") };
    case "done":
      if (run.value.kind === "error") return { kind: "failed", diagnostic: diag("compile.vdm", global, null, `VDMJ 语义未定枚举失败：${run.value.message ?? ""}`) };
      return { kind: "ok", modules: run.value.modules ?? [] };
    default:
      return assertNever(run);
  }
}

/** 一个不透明值：在 module 里求 expr 得到，以 typeModule`typeName 的类型绑定为 name（见 java/Vdm.java 的 Bind）。 */
export interface EvalBind {
  readonly name: string;
  readonly module: string;
  readonly expr: string;
  readonly typeModule: string;
  readonly typeName: string;
}

export interface EvalItem {
  readonly module: string;
  readonly expr: string;
  readonly binds: readonly EvalBind[];
}

export async function evaluate(files: readonly string[], items: readonly EvalItem[]): Promise<readonly EvalResult[]> {
  if (items.length === 0) return [];
  const rows = items.map((i) => [i.module, i.expr, ...i.binds.flatMap((b) => [b.name, b.module, b.expr, b.typeModule, b.typeName])]);
  const out = await helper<{ ok: boolean; results?: EvalResult[]; message?: string }>(["eval", ...files], JSON.stringify(rows));
  if (!out.ok || !out.results) throw new Error(`VDMJ 求值未能开始：${out.message ?? "规格未通过类型检查"}`);
  return out.results;
}

export function vdmPosition(l: VdmLocation): Position {
  return { file: l.file, line: l.line, col: l.col };
}
