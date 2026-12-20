import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync } from "node:fs";
import { basename, delimiter, dirname, join } from "node:path";
import { cacheEnabled, cacheGet, cacheGetAsync, cacheMemPut, cachePut, recordProfile, runInflight, waitInflight } from "../cache";
import { type Diagnostic, type Position, assertNever, diag, global } from "../diag";
import { DATA, jdkTool, vdmClasspath } from "../install";
import { stripVdmComments } from "../vdm-lex";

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
  const javac = jdkTool("javac");
  mkdirSync(root, { recursive: true });
  const build = mkdtempSync(join(root, ".build-"));
  try {
    const built = Bun.spawnSync([javac, "-cp", classpath, "-d", build, HELPER], { stdout: "pipe", stderr: "pipe" });
    if (built.exitCode !== 0) throw new Error(`javac 编译 Vdm.java 失败（${built.exitCode}）：${built.stderr.toString().trim()}`);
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

export async function vdmClassesDir(): Promise<string> {
  classes ??= compileHelper();
  return classes;
}

const liveVdmPids = new Set<number>();

function killVdmGroup(pid: number): void {
  try {
    process.kill(-pid, "SIGKILL");
  } catch (e) {
    if (!(e instanceof Error && "code" in e && (e.code === "ESRCH" || e.code === "EPERM"))) throw e;
  }
}

process.on("exit", () => {
  for (const pid of liveVdmPids) killVdmGroup(pid);
});

class VdmWorker {
  readonly proc: ReturnType<typeof Bun.spawn<"pipe", "pipe", "ignore">>;
  readonly pid: number;
  readonly c2: boolean;
  alive = true;
  private chunks: string[] = [];
  private pending: { readonly resolve: (line: string) => void; readonly reject: (err: Error) => void } | null = null;

  constructor(cp: string, processorCount?: number, extraEnv?: Record<string, string>, c2 = true) {
    this.c2 = c2;
    const procs = processorCount ?? (process.env.SSOT_VDM_LOW_THREADS === "1" ? 2 : null);
    const tierArgs = c2 ? [] : ["-XX:TieredStopAtLevel=1"];
    const jvmArgs = procs !== null
      ? [HELPER_HEAP, "-Xms256m", "-XX:+UseSerialGC", ...tierArgs, `-XX:ActiveProcessorCount=${procs}`]
      : [HELPER_HEAP, "-XX:+UseSerialGC", ...tierArgs];
    this.proc = Bun.spawn([jdkTool("java"), ...jvmArgs, "-cp", cp, "Vdm", "server"], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "ignore",
      detached: true,
      env: extraEnv ? { ...process.env, ...extraEnv } : undefined,
    });
    this.pid = this.proc.pid;
    liveVdmPids.add(this.pid);
    this.proc.unref();
    void this.pump();
  }

  private async pump(): Promise<void> {
    const reader = this.proc.stdout.getReader();
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        if (text.indexOf("\n") < 0) {
          this.chunks.push(text);
          continue;
        }
        const combined = this.chunks.length === 0 ? text : `${this.chunks.join("")}${text}`;
        this.chunks.length = 0;
        let start = 0;
        for (;;) {
          const nl = combined.indexOf("\n", start);
          if (nl < 0) {
            if (start < combined.length) this.chunks.push(combined.slice(start));
            break;
          }
          const line = combined.slice(start, nl).replace(/\r$/, "");
          start = nl + 1;
          const p = this.pending;
          this.pending = null;
          if (p !== null) p.resolve(line);
        }
      }
    } catch {
    } finally {
      this.alive = false;
      liveVdmPids.delete(this.pid);
      const code = await this.proc.exited.catch(() => -1);
      const p = this.pending;
      this.pending = null;
      if (p !== null) p.reject(new Error(`Vdm.java 以 ${code} 退出`));
    }
  }

  kill(): void {
    this.alive = false;
    liveVdmPids.delete(this.pid);
    killVdmGroup(this.pid);
    const p = this.pending;
    this.pending = null;
    if (p !== null) p.reject(new Error("Vdm.java 已终止"));
  }

  request(args: readonly string[], stdin: string | undefined, deadlineMs: number): Promise<HelperRun<string>> {
    if (!this.alive) return Promise.reject(new Error("Vdm.java worker 不可用"));
    const started = performance.now();
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.pending = null;
        this.kill();
        resolve({ kind: "deadline" });
      }, deadlineMs);
      this.pending = {
        resolve: (line) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (performance.now() - started > deadlineMs) resolve({ kind: "deadline" });
          else resolve({ kind: "done", value: line });
        },
        reject: (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err);
        },
      };
      try {
        const payload = `${JSON.stringify([stdin ?? "", ...args])}\n`;
        this.proc.stdin.write(payload);
        this.proc.stdin.flush();
      } catch (err) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.pending = null;
          this.kill();
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
    });
  }
}

const idleWorkers: VdmWorker[] = [];
const allWorkers = new Set<VdmWorker>();
const workerWaiters: (() => void)[] = [];
let creatingWorkers = 0;

function maxVdmWorkers(): number {
  const env = Number(process.env.SSOT_VDM_WORKERS);
  return Number.isFinite(env) && env >= 1 ? Math.floor(env) : 2;
}

async function acquireWorker(): Promise<VdmWorker> {
  for (;;) {
    while (idleWorkers.length > 0) {
      const w = idleWorkers.pop()!;
      if (w.alive) return w;
      allWorkers.delete(w);
    }
    if (allWorkers.size + creatingWorkers < maxVdmWorkers()) {
      creatingWorkers++;
      try {
        const cp = `${await vdmClassesDir()}${delimiter}${vdmClasspath()}`;
        const w = new VdmWorker(cp);
        allWorkers.add(w);
        return w;
      } finally {
        creatingWorkers--;
      }
    }
    const { promise, resolve } = Promise.withResolvers<void>();
    workerWaiters.push(resolve);
    await promise;
  }
}

function releaseWorker(w: VdmWorker): void {
  if (w.alive) idleWorkers.push(w);
  else allWorkers.delete(w);
  const next = workerWaiters.shift();
  if (next !== undefined) next();
}

export function shutdownVdmPool(): void {
  for (const w of allWorkers) w.kill();
  allWorkers.clear();
  idleWorkers.length = 0;
  closeBrokerClient();
}

type BrokerRun =
  | { readonly kind: "done"; readonly value: string; readonly cached?: boolean }
  | { readonly kind: "encoded"; readonly value: string; readonly fresh?: boolean }
  | { readonly kind: "deadline" };

interface BrokerClient {
  readonly send: (args: readonly string[], stdin: string | undefined, deadlineMs: number, cacheKey?: string) => Promise<BrokerRun>;
  readonly close: () => void;
}

let brokerClientPromise: Promise<BrokerClient> | null = null;
let brokerClientActive: BrokerClient | null = null;

function closeBrokerClient(): void {
  if (brokerClientActive !== null) {
    brokerClientActive.close();
    brokerClientActive = null;
  }
  brokerClientPromise = null;
}

interface QueuedWriter {
  readonly write: (text: string) => void;
  readonly onDrain: () => void;
}

function makeQueuedWriter(socket: { write(data: Uint8Array): number }): QueuedWriter {
  const queue: Uint8Array[] = [];
  let offset = 0;
  const flush = (): void => {
    while (queue.length > 0) {
      const head = queue[0]!;
      const slice = offset === 0 ? head : head.subarray(offset);
      const written = socket.write(slice);
      if (written < slice.length) {
        offset += written;
        return;
      }
      queue.shift();
      offset = 0;
    }
  };
  return {
    write(text: string) {
      const bytes = new TextEncoder().encode(text);
      queue.push(bytes);
      if (queue.length === 1) flush();
    },
    onDrain: flush,
  };
}

async function getBrokerClient(socketPath: string): Promise<BrokerClient> {
  if (brokerClientPromise !== null) return brokerClientPromise;
  brokerClientPromise = (async () => {
    let nextId = 1;
    const chunks: string[] = [];
    const decoder = new TextDecoder();
    const pending = new Map<number, { readonly resolve: (run: BrokerRun) => void; readonly reject: (err: Error) => void }>();
    const failAll = (err: Error): void => {
      for (const p of pending.values()) p.reject(err);
      pending.clear();
      brokerClientPromise = null;
      brokerClientActive = null;
    };
    let writer!: QueuedWriter;
    const sock = await Bun.connect({
      unix: socketPath,
      socket: {
        data(_s, chunk) {
          const text = typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
          if (text.indexOf("\n") < 0) {
            chunks.push(text);
            return;
          }
          const combined = chunks.length === 0 ? text : `${chunks.join("")}${text}`;
          chunks.length = 0;
          let start = 0;
          for (;;) {
            const nl = combined.indexOf("\n", start);
            if (nl < 0) {
              if (start < combined.length) chunks.push(combined.slice(start));
              break;
            }
            const line = combined.slice(start, nl);
            start = nl + 1;
            if (line.length === 0) continue;
            const msg = JSON.parse(line) as
              | { readonly id: number; readonly kind: "done"; readonly value: string; readonly cached?: boolean }
              | { readonly id: number; readonly kind: "encoded"; readonly value: string; readonly fresh?: boolean }
              | { readonly id: number; readonly kind: "deadline" }
              | { readonly id: number; readonly kind: "error"; readonly message: string };
            const waiter = pending.get(msg.id);
            if (waiter === undefined) continue;
            pending.delete(msg.id);
            if (msg.kind === "done") waiter.resolve({ kind: "done", value: msg.value, cached: msg.cached });
            else if (msg.kind === "encoded") waiter.resolve({ kind: "encoded", value: msg.value, fresh: msg.fresh });
            else if (msg.kind === "deadline") waiter.resolve({ kind: "deadline" });
            else waiter.reject(new Error(msg.message));
          }
        },
        drain() {
          writer.onDrain();
        },
        close() {
          failAll(new Error("VDM broker 连接已关闭"));
        },
        error(_s, err) {
          failAll(err instanceof Error ? err : new Error(String(err)));
        },
      },
    });
    writer = makeQueuedWriter(sock);
    sock.unref();
    const client: BrokerClient = {
      send(args, stdin, deadlineMs, cacheKey) {
        return new Promise((resolve, reject) => {
          const id = nextId++;
          pending.set(id, { resolve, reject });
          const payload = `${JSON.stringify(cacheKey === undefined ? { id, args, stdin, deadlineMs } : { id, args, stdin, deadlineMs, cacheKey })}\n`;
          try {
            writer.write(payload);
          } catch (err) {
            pending.delete(id);
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        });
      },
      close() {
        try {
          sock.end();
        } catch {
        }
      },
    };
    brokerClientActive = client;
    return client;
  })();
  try {
    return await brokerClientPromise;
  } catch (err) {
    brokerClientPromise = null;
    throw err;
  }
}

async function requestVdm(args: readonly string[], stdin: string | undefined, deadlineMs: number, cacheKey?: string): Promise<BrokerRun> {
  const sock = process.env.SSOT_VDM_SOCKET?.trim();
  if (sock && sock.length > 0) {
    const client = await getBrokerClient(sock);
    return client.send(args, stdin, deadlineMs, cacheKey);
  }
  const worker = await acquireWorker();
  try {
    return await worker.request(args, stdin, deadlineMs);
  } finally {
    releaseWorker(worker);
  }
}

export interface BrokerProfile {
  readonly commands: Readonly<Record<string, { readonly count: number; readonly ms: number; readonly dedupHits: number }>>;
  readonly slowest: readonly { readonly cmd: string; readonly ms: number; readonly label: string }[];
}

export interface VdmBroker {
  readonly pids: () => readonly number[];
  readonly profile: () => BrokerProfile;
  readonly close: () => void;
}

function encodeBrokerResult(raw: string, args: readonly string[]): string | null {
  const cmd = args[0];
  if (cmd === undefined || !CACHEABLE_VDM_COMMANDS.has(cmd)) return null;
  const files = args.slice(1).filter((a) => !a.startsWith("--"));
  if (files.length === 0) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === "object" && parsed !== null && "kind" in parsed && (parsed as { kind?: unknown }).kind === "error") {
      return null;
    }
    const commentInvariant = COMMENT_INVARIANT_COMMANDS.has(cmd);
    const normalized = commentInvariant ? files.map((f) => normalizeVdmLineComments(readFileSync(f, "utf8"))) : null;
    return encodeVdmCache(raw, parsed, { key: "", files, normalized });
  } catch {
    return null;
  }
}

export async function startVdmBroker(socketPath: string, workerCount: number, cacheDir?: string | null): Promise<VdmBroker> {
  const cp = `${await vdmClassesDir()}${delimiter}${vdmClasspath()}`;
  const extraEnv = cacheDir ? { SSOT_CACHE_DIR: cacheDir } : undefined;
  const idle: VdmWorker[] = [];
  const all = new Set<VdmWorker>();
  const fastWaiters: (() => void)[] = [];
  const slowWaiters: (() => void)[] = [];
  const brokerEncoded = new Map<string, string>();
  const brokerInflight = new Map<string, Promise<BrokerRun>>();
  const cmdStats = new Map<string, { count: number; ms: number; dedupHits: number }>();
  const slowCalls: { readonly cmd: string; readonly ms: number; readonly label: string }[] = [];
  const profileOn = process.env.SSOT_PROFILE === "1";
  let creating = 0;
  let closed = false;

  const statOf = (cmd: string) => {
    let s = cmdStats.get(cmd);
    if (s === undefined) {
      s = { count: 0, ms: 0, dedupHits: 0 };
      cmdStats.set(cmd, s);
    }
    return s;
  };

  const spawnOne = (c2: boolean): VdmWorker => {
    const w = new VdmWorker(cp, c2 ? 2 : 1, extraEnv, c2);
    all.add(w);
    return w;
  };

  const eagerCount = Math.min(3, workerCount);
  for (let i = 0; i < eagerCount; i++) idle.push(spawnOne(false));
  const maxSlow = Math.max(1, workerCount - 1);
  let slowActive = 0;
  const workerAffinity = new Map<VdmWorker, string>();

  const acquire = async (fast: boolean, affinity: string): Promise<VdmWorker> => {
    for (;;) {
      if (closed) throw new Error("VDM broker 已关闭");
      if (fast || slowActive < maxSlow) {
        for (let i = idle.length - 1; i >= 0; i--) {
          if (!idle[i]!.alive) {
            const dead = idle.splice(i, 1)[0]!;
            all.delete(dead);
            workerAffinity.delete(dead);
          }
        }
        const pickIndex = (): number => {
          if (idle.length === 0) return -1;
          for (let i = idle.length - 1; i >= 0; i--) if (affinity.length > 0 && workerAffinity.get(idle[i]!) === affinity) return i;
          return idle.length - 1;
        };
        const idx = pickIndex();
        if (idx >= 0) {
          const w = idle.splice(idx, 1)[0]!;
          if (!fast) slowActive++;
          return w;
        }
        if (all.size + creating < workerCount) {
          creating++;
          try {
            const w = spawnOne(false);
            if (!fast) slowActive++;
            return w;
          } finally {
            creating--;
          }
        }
      }
      const { promise, resolve } = Promise.withResolvers<void>();
      if (fast) fastWaiters.push(resolve);
      else slowWaiters.push(resolve);
      await promise;
    }
  };

  const release = (w: VdmWorker, fast: boolean, affinity: string): void => {
    if (!fast) slowActive--;
    if (w.alive && !closed) {
      if (affinity.length > 0) workerAffinity.set(w, affinity);
      idle.push(w);
    } else {
      all.delete(w);
      workerAffinity.delete(w);
      if (w.alive) w.kill();
    }
    const next = fastWaiters.shift() ?? (slowActive < maxSlow ? slowWaiters.shift() : undefined);
    if (next !== undefined) next();
  };

  const server = Bun.listen<{ chunks: string[]; decoder: TextDecoder; writer: QueuedWriter }>({
    unix: socketPath,
    socket: {
      open(socket) {
        socket.data = { chunks: [], decoder: new TextDecoder(), writer: makeQueuedWriter(socket) };
      },
      drain(socket) {
        socket.data.writer.onDrain();
      },
      data(socket, chunk) {
        const text = typeof chunk === "string" ? chunk : socket.data.decoder.decode(chunk, { stream: true });
        if (text.indexOf("\n") < 0) {
          socket.data.chunks.push(text);
          return;
        }
        const combined = socket.data.chunks.length === 0 ? text : `${socket.data.chunks.join("")}${text}`;
        socket.data.chunks.length = 0;
        let start = 0;
        for (;;) {
          const nl = combined.indexOf("\n", start);
          if (nl < 0) {
            if (start < combined.length) socket.data.chunks.push(combined.slice(start));
            break;
          }
          const line = combined.slice(start, nl);
          start = nl + 1;
          if (line.length === 0) continue;
          const req = JSON.parse(line) as { readonly id: number; readonly args: readonly string[]; readonly stdin?: string; readonly deadlineMs: number; readonly cacheKey?: string };
          const cmd = req.args[0] ?? "?";
          const fast = cmd !== "obligations";
          const affinity = req.args.slice(1).filter((a) => !a.startsWith("--")).join("\0");
          void (async () => {
            let reply: string;
            try {
              const ck = req.cacheKey;
              if (ck !== undefined) {
                const mem = brokerEncoded.get(ck);
                if (mem !== undefined) {
                  if (profileOn) statOf(cmd).dedupHits++;
                  reply = JSON.stringify({ id: req.id, kind: "encoded", value: mem });
                  try { socket.data.writer.write(`${reply}\n`); } catch {}
                  return;
                }
                const pending = brokerInflight.get(ck);
                if (pending !== undefined) {
                  const shared = await pending;
                  if (shared.kind === "encoded") {
                    if (profileOn) statOf(cmd).dedupHits++;
                    reply = JSON.stringify({ id: req.id, kind: "encoded", value: shared.value });
                    try { socket.data.writer.write(`${reply}\n`); } catch {}
                    return;
                  }
                }
              }
              const runOnJvm = async (): Promise<{ readonly raw: HelperRun<string>; readonly encoded: string | null }> => {
                const worker = await acquire(fast, affinity);
                try {
                  const t0 = performance.now();
                  const run = await worker.request(req.args, req.stdin, req.deadlineMs);
                  const ms = performance.now() - t0;
                  if (profileOn) {
                    const st = statOf(cmd);
                    st.count++;
                    st.ms += ms;
                    if (ms >= 80) {
                      const flags = req.args.slice(1).filter((a) => a.startsWith("--")).join(" ");
                      const fnames = req.args.slice(1).filter((a) => !a.startsWith("--")).map((f) => basename(f)).join(",");
                      slowCalls.push({ cmd, ms: Math.round(ms), label: `${flags ? `${flags} ` : ""}${fnames}` });
                    }
                  }
                  const encoded = run.kind === "done" && ck !== undefined ? encodeBrokerResult(run.value, req.args) : null;
                  if (encoded !== null && ck !== undefined) {
                    if (brokerEncoded.size >= 4096) brokerEncoded.clear();
                    brokerEncoded.set(ck, encoded);
                  }
                  return { raw: run, encoded };
                } finally {
                  release(worker, fast, affinity);
                }
              };
              let res: { readonly raw: HelperRun<string>; readonly encoded: string | null };
              if (ck !== undefined) {
                const slot = Promise.withResolvers<BrokerRun>();
                brokerInflight.set(ck, slot.promise);
                try {
                  res = await runOnJvm();
                  if (res.encoded !== null) slot.resolve({ kind: "encoded", value: res.encoded });
                  else if (res.raw.kind === "deadline") slot.resolve({ kind: "deadline" });
                  else slot.resolve({ kind: "done", value: res.raw.value });
                } catch (err) {
                  slot.resolve({ kind: "deadline" });
                  throw err;
                } finally {
                  if (brokerInflight.get(ck) === slot.promise) brokerInflight.delete(ck);
                }
              } else {
                res = await runOnJvm();
              }
              reply = res.encoded !== null
                ? JSON.stringify({ id: req.id, kind: "encoded", value: res.encoded, fresh: true })
                : res.raw.kind === "done"
                  ? JSON.stringify({ id: req.id, kind: "done", value: res.raw.value })
                  : JSON.stringify({ id: req.id, kind: "deadline" });
            } catch (err) {
              reply = JSON.stringify({ id: req.id, kind: "error", message: err instanceof Error ? err.message : String(err) });
            }
            try {
              socket.data.writer.write(`${reply}\n`);
            } catch {
            }
          })();
        }
      },
      close() {},
      error() {},
    },
  });

  return {
    pids() {
      return [...all].map((w) => w.pid);
    },
    profile() {
      return {
        commands: Object.fromEntries([...cmdStats.entries()].map(([k, v]) => [k, { count: v.count, ms: Math.round(v.ms), dedupHits: v.dedupHits }])),
        slowest: [...slowCalls].sort((a, b) => b.ms - a.ms).slice(0, 20),
      };
    },
    close() {
      closed = true;
      try {
        server.stop(true);
      } catch {
      }
      for (const w of all) w.kill();
      all.clear();
      idle.length = 0;
      rmSync(socketPath, { force: true });
    },
  };
}

type HelperRun<T> = { readonly kind: "done"; readonly value: T } | { readonly kind: "deadline" };

const CACHEABLE_VDM_COMMANDS: ReadonlySet<string> = new Set(["project", "obligations", "loose", "examples", "eval"]);
const COMMENT_INVARIANT_COMMANDS: ReadonlySet<string> = new Set(["project", "obligations", "loose", "eval"]);

interface NormalizedVdmFile {
  readonly canonical: string;
  readonly origLines: readonly number[];
  readonly origToCode: ReadonlyMap<number, number>;
}

function normalizeVdmLineComments(text: string): NormalizedVdmFile {
  const lines = text.split("\n");
  const codeLines: string[] = [];
  const origLines: number[] = [];
  const origToCode = new Map<number, number>();
  let inBlock = false;
  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx]!;
    let inString = false;
    let inChar = false;
    let cut = raw.length;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i]!;
      const next = raw[i + 1];
      if (inBlock) {
        if (ch === "*" && next === "/") {
          inBlock = false;
          i++;
        }
        continue;
      }
      if (inString) {
        if (ch === "\\") { i++; continue; }
        if (ch === '"') inString = false;
        continue;
      }
      if (inChar) {
        if (ch === "\\") { i++; continue; }
        if (ch === "'") inChar = false;
        continue;
      }
      if (ch === '"') { inString = true; continue; }
      if (ch === "'") { inChar = true; continue; }
      if (ch === "/" && next === "*") { inBlock = true; i++; continue; }
      if (ch === "-" && next === "-") { cut = i; break; }
    }
    const stripped = raw.slice(0, cut).trimEnd();
    if (stripped.trim().length > 0) {
      const codeIdx = origLines.length;
      origLines.push(idx + 1);
      origToCode.set(idx + 1, codeIdx);
      codeLines.push(stripped);
    }
  }
  return { canonical: codeLines.join("\n"), origLines, origToCode };
}

interface VdmCacheSpec {
  readonly key: string;
  readonly files: readonly string[];
  readonly normalized: readonly NormalizedVdmFile[] | null;
}

async function vdmCacheSpec(args: readonly string[], deadlineMs: number, stdin: string | undefined): Promise<VdmCacheSpec | null> {
  if (!cacheEnabled() || deadlineMs < DEADLINE_MS) return null;
  const cmd = args[0];
  if (cmd === undefined || !CACHEABLE_VDM_COMMANDS.has(cmd)) return null;
  if (cmd !== "eval" && stdin !== undefined) return null;
  const flags: string[] = [];
  const files: string[] = [];
  for (const arg of args.slice(1)) {
    if (arg.startsWith("--")) flags.push(arg);
    else files.push(arg);
  }
  if (files.length === 0) return null;
  const commentInvariant = COMMENT_INVARIANT_COMMANDS.has(cmd);
  try {
    const hasher = new Bun.CryptoHasher("sha256");
    hasher.update(commentInvariant ? "vdm-ci-v1\0" : "vdm-v1\0");
    hasher.update(basename(await vdmClassesDir()));
    hasher.update("\0");
    hasher.update(cmd);
    hasher.update("\0");
    for (const flag of [...flags].sort()) {
      if (flag.startsWith("--samples=")) {
        hasher.update("--samples=\0");
        hasher.update(readFileSync(flag.slice("--samples=".length)));
        hasher.update("\0");
      } else {
        hasher.update(flag);
        hasher.update("\0");
      }
    }
    const normalized: NormalizedVdmFile[] = [];
    for (const file of files) {
      hasher.update(`${basename(dirname(file))}/${basename(file)}\0`);
      if (commentInvariant) {
        const norm = normalizeVdmLineComments(readFileSync(file, "utf8"));
        normalized.push(norm);
        hasher.update(norm.canonical);
      } else {
        hasher.update(readFileSync(file));
      }
      hasher.update("\0");
    }
    if (stdin !== undefined) {
      hasher.update("stdin\0");
      hasher.update(stdin);
      hasher.update("\0");
    }
    return { key: `vdm-${hasher.digest("hex")}`, files, normalized: commentInvariant ? normalized : null };
  } catch {
    return null;
  }
}

function fileIndexMap(files: readonly string[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    map.set(file, i);
    try {
      const real = realpathSync(file);
      if (real !== file) map.set(real, i);
    } catch {
    }
  }
  return map;
}

function mapLocations(node: unknown, transform: (loc: Record<string, unknown>) => boolean): boolean {
  if (Array.isArray(node)) {
    for (const item of node) if (!mapLocations(item, transform)) return false;
    return true;
  }
  if (node === null || typeof node !== "object") return true;
  const rec = node as Record<string, unknown>;
  if (typeof rec.file === "string" && typeof rec.line === "number" && typeof rec.col === "number") {
    if (!transform(rec)) return false;
  }
  for (const val of Object.values(rec)) {
    if (!mapLocations(val, transform)) return false;
  }
  return true;
}

function encodeVdmCache(raw: string, value: unknown, spec: VdmCacheSpec): string | null {
  if (spec.normalized !== null) {
    const clone = JSON.parse(raw) as unknown;
    const byPath = fileIndexMap(spec.files);
    const ok = mapLocations(clone, (loc) => {
      const idx = byPath.get(loc.file as string);
      if (idx === undefined) return true;
      const codeIdx = spec.normalized![idx]!.origToCode.get(loc.line as number);
      if (codeIdx === undefined) return false;
      if (typeof loc.endLine === "number") {
        const endCodeIdx = spec.normalized![idx]!.origToCode.get(loc.endLine);
        if (endCodeIdx === undefined) return false;
        loc.endLine = endCodeIdx;
      }
      loc.file = `__SSOT_VDM_FILE_${idx}__`;
      loc.line = codeIdx;
      return true;
    });
    if (!ok) return null;
    raw = JSON.stringify(clone);
  }
  const replacements: { readonly literal: string; readonly token: string }[] = [];
  for (let i = 0; i < spec.files.length; i++) {
    const file = spec.files[i]!;
    const token = `__SSOT_VDM_FILE_${i}__`;
    const lit = JSON.stringify(file).slice(1, -1);
    replacements.push({ literal: lit, token });
    try {
      const real = realpathSync(file);
      if (real !== file) replacements.push({ literal: JSON.stringify(real).slice(1, -1), token });
    } catch {
    }
  }
  replacements.sort((a, b) => b.literal.length - a.literal.length);
  let out = raw;
  for (const { literal, token } of replacements) out = out.replaceAll(literal, token);
  void value;
  return out;
}

function decodeVdmCache<T>(raw: string, spec: VdmCacheSpec): T | null {
  if (spec.normalized !== null) {
    const parsed = JSON.parse(raw) as unknown;
    const files = spec.files;
    const normalized = spec.normalized;
    const tokenRe = /^__SSOT_VDM_FILE_(\d+)__$/;
    const hasToken = raw.includes("__SSOT_VDM_FILE_");
    const restoreStr = (value: string): string => {
      if (!hasToken || !value.includes("__SSOT_VDM_FILE_")) return value;
      const exact = tokenRe.exec(value);
      if (exact !== null) return files[Number(exact[1])] ?? value;
      let out = value;
      for (let i = 0; i < files.length; i++) out = out.replaceAll(`__SSOT_VDM_FILE_${i}__`, files[i]!);
      return out;
    };
    const walk = (node: unknown): boolean => {
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          const item = node[i];
          if (typeof item === "string") node[i] = restoreStr(item);
          else if (!walk(item)) return false;
        }
        return true;
      }
      if (node === null || typeof node !== "object") return true;
      const rec = node as Record<string, unknown>;
      if (typeof rec.file === "string" && typeof rec.line === "number" && typeof rec.col === "number") {
        const m = tokenRe.exec(rec.file);
        if (m !== null) {
          const idx = Number(m[1]);
          const line = normalized[idx]?.origLines[rec.line];
          if (line === undefined) return false;
          if (typeof rec.endLine === "number") {
            const endLine = normalized[idx]?.origLines[rec.endLine];
            if (endLine === undefined) return false;
            rec.endLine = endLine;
          }
          rec.file = files[idx]!;
          rec.line = line;
        }
      }
      for (const key of Object.keys(rec)) {
        const val = rec[key];
        if (typeof val === "string") rec[key] = restoreStr(val);
        else if (!walk(val)) return false;
      }
      return true;
    };
    return walk(parsed) ? (parsed as T) : null;
  }
  let out = raw;
  for (let i = 0; i < spec.files.length; i++) {
    out = out.replaceAll(`__SSOT_VDM_FILE_${i}__`, JSON.stringify(spec.files[i]!).slice(1, -1));
  }
  return JSON.parse(out) as T;
}

async function runHelper<T>(args: readonly string[], deadlineMs: number, stdin?: string): Promise<HelperRun<T>> {
  const t0 = performance.now();
  const cmdName = `vdm:${args[0] ?? "?"}`;
  const spec = await vdmCacheSpec(args, deadlineMs, stdin);
  if (spec !== null) {
    const tryHit = (): HelperRun<T> | null => {
      const hit = cacheGet(spec.key);
      if (hit === null) return null;
      try {
        const decoded = decodeVdmCache<T>(hit, spec);
        return decoded !== null ? { kind: "done", value: decoded } : null;
      } catch {
        return null;
      }
    };
    const immediate = tryHit();
    if (immediate !== null) {
      recordProfile(cmdName, true, performance.now() - t0);
      return immediate;
    }
    await waitInflight(spec.key);
    const afterWait = tryHit();
    if (afterWait !== null) {
      recordProfile(cmdName, true, performance.now() - t0);
      return afterWait;
    }
    return runInflight(spec.key, async () => {
      const again = tryHit();
      if (again !== null) {
        recordProfile(cmdName, true, performance.now() - t0);
        return again;
      }
      const run = await requestVdm(args, stdin, deadlineMs, spec.key);
      if (run.kind === "encoded") {
        const decoded = decodeVdmCache<T>(run.value, spec);
        if (decoded !== null) {
          cacheMemPut(spec.key, run.value);
          recordProfile(cmdName, run.fresh !== true, performance.now() - t0);
          return { kind: "done", value: decoded };
        }
        const retry = await requestVdm(args, stdin, deadlineMs);
        recordProfile(cmdName, false, performance.now() - t0);
        if (retry.kind === "deadline") return retry;
        const val = JSON.parse(retry.value) as T;
        return { kind: "done", value: val };
      }
      recordProfile(cmdName, false, performance.now() - t0);
      if (run.kind === "deadline") return run;
      const value = JSON.parse(run.value) as T;
      if (run.cached !== true && !(typeof value === "object" && value !== null && "kind" in value && (value as { kind?: unknown }).kind === "error")) {
        const encoded = encodeVdmCache(run.value, value, spec);
        if (encoded !== null) cachePut(spec.key, encoded);
      }
      return { kind: "done", value };
    });
  }
  const run = await requestVdm(args, stdin, deadlineMs);
  recordProfile(cmdName, false, performance.now() - t0);
  if (run.kind === "deadline") return run;
  const value = JSON.parse(run.value) as T;
  return { kind: "done", value };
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
const healthyFileSets = new Set<string>();

function fileSetDigest(files: readonly string[]): string | null {
  try {
    const hasher = new Bun.CryptoHasher("sha256");
    for (const file of files) {
      hasher.update(`${basename(dirname(file))}/${basename(file)}\0`);
      hasher.update(readFileSync(file));
      hasher.update("\0");
    }
    return hasher.digest("hex");
  } catch {
    return null;
  }
}

interface ModuleClosure {
  readonly module: string;
  readonly files: readonly string[];
}

function moduleClosures(files: readonly string[]): readonly ModuleClosure[] | null {
  if (files.length <= 1) return null;
  const modToFile = new Map<string, string>();
  const modImports = new Map<string, readonly string[]>();
  const order: string[] = [];
  for (const file of files) {
    let text: string;
    try {
      text = stripVdmComments(readFileSync(file, "utf8"));
    } catch {
      return null;
    }
    const modMatches = [...text.matchAll(/\bmodule\s+([A-Za-z][A-Za-z0-9_]*)\b/g)];
    if (modMatches.length !== 1) return null;
    const mod = modMatches[0]![1]!;
    if (modToFile.has(mod)) return null;
    modToFile.set(mod, file);
    order.push(mod);
    const header = text.match(/\bimports\b([\s\S]*?)\b(?:exports|definitions)\b/);
    const imps = header ? [...header[1]!.matchAll(/\bfrom\s+([A-Za-z][A-Za-z0-9_]*)\b/g)].map((m) => m[1]!) : [];
    modImports.set(mod, imps);
  }
  const closures: ModuleClosure[] = [];
  for (const mod of order) {
    const visited = new Set<string>();
    const stack = [mod];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (visited.has(cur)) continue;
      if (!modToFile.has(cur)) return null;
      visited.add(cur);
      for (const dep of modImports.get(cur) ?? []) {
        if (!modToFile.has(dep)) return null;
        if (!visited.has(dep)) stack.push(dep);
      }
    }
    const subset = files.filter((f) => {
      for (const m of visited) if (modToFile.get(m) === f) return true;
      return false;
    });
    closures.push({ module: mod, files: subset });
  }
  return closures;
}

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
  else if (cacheEnabled()) {
    const digest = fileSetDigest(files);
    if (digest !== null) healthyFileSets.add(digest);
  }
  return { kind: "ok", project: { modules: out.modules }, diagnostics, initFailure };
}

export type InvariantMode = "enforced" | "assumed";

export interface ObligationOptions {
  readonly invariants: InvariantMode;
  readonly samples: string | null;
  readonly timeoutMs: number | null;
  readonly laws?: readonly string[];
}

const ENFORCED: ObligationOptions = { invariants: "enforced", samples: null, timeoutMs: null };

async function runBatchedClosures<T extends { readonly ok?: boolean; readonly kind?: "error" }>(
  cmd: "obligations" | "examples" | "loose",
  _files: readonly string[],
  closures: readonly ModuleClosure[],
  deadlineMs: number,
  _sliceForModule: (out: T, module: string) => T,
): Promise<readonly T[] | null> {
  const order = closures.map((_, i) => i).sort((a, b) => closures[b]!.files.length - closures[a]!.files.length);
  const parts = new Array<HelperRun<T>>(closures.length);
  await Promise.all(
    order.map(async (idx) => {
      const c = closures[idx]!;
      parts[idx] = await runHelper<T>([cmd, `--check=${c.module}`, ...c.files], deadlineMs);
    }),
  );
  if (parts.every((p) => p.kind === "done" && p.value.kind !== "error" && p.value.ok)) {
    return parts.map((p) => (p as { readonly kind: "done"; readonly value: T }).value);
  }
  return null;
}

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

/** 每个契约模块的例子：Vdm.java examples 在小范围内枚举状态与参数求出，见其中的说明。 */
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
  if (out.kind === "error" || !out.modules) throw new Error(`VDMJ 例子枚举失败：${out.message ?? "规格未通过类型检查"}`);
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
      return { kind: "deadline", diagnostic: diag("resource.deadline", global, null, `语义未定枚举超过截止 ${deadlineMs / 1000}s 被终止；验证未完成`, "warning") };
    case "done":
      if (run.value.deadline === true) {
        return { kind: "deadline", diagnostic: diag("resource.deadline", global, null, `语义未定枚举超过截止 ${deadlineMs / 1000}s 被终止；验证未完成`, "warning") };
      }
      if (run.value.kind === "error") return { kind: "failed", diagnostic: diag("compile.vdm", global, null, `VDMJ 语义未定枚举失败：${run.value.message ?? ""}`) };
      return { kind: "ok", modules: (run.value.modules ?? []).map(parseExampleModule) };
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
  if (cacheEnabled() && items.length > 1) {
    const digest = fileSetDigest(files);
    if (digest !== null && healthyFileSets.has(digest)) {
      const closures = moduleClosures(files);
      if (closures !== null) {
        const classesTag = basename(await vdmClassesDir());
        const fileNorm = new Map<string, string>();
        for (const f of files) fileNorm.set(f, normalizeVdmLineComments(readFileSync(f, "utf8")).canonical);
        const modClosureDigest = new Map<string, string>();
        for (const c of closures) {
          const h = new Bun.CryptoHasher("sha256");
          h.update(`evc-v1\0${classesTag}\0`);
          for (const f of c.files) h.update(`${basename(dirname(f))}/${basename(f)}\0${fileNorm.get(f) ?? ""}\0`);
          modClosureDigest.set(c.module, h.digest("hex"));
        }
        const results: (EvalResult | null)[] = new Array(items.length).fill(null);
        const itemKeys: (string | null)[] = new Array(items.length).fill(null);
        const remoteLookups: Promise<void>[] = [];
        for (let i = 0; i < items.length; i++) {
          const item = items[i]!;
          const mods = new Set<string>([item.module]);
          for (const b of item.binds) {
            mods.add(b.module);
            mods.add(b.typeModule);
          }
          let valid = true;
          const parts: string[] = [];
          for (const m of [...mods].sort()) {
            const d = modClosureDigest.get(m);
            if (d === undefined) { valid = false; break; }
            parts.push(`${m}:${d}`);
          }
          if (!valid) continue;
          const kh = new Bun.CryptoHasher("sha256");
          kh.update(`vev-v1\0${parts.join(",")}\0${item.module}\0${item.expr}\0${JSON.stringify(item.binds)}`);
          const key = `vev-${kh.digest("hex")}`;
          itemKeys[i] = key;
          const hit = cacheGet(key);
          if (hit !== null) {
            try {
              results[i] = JSON.parse(hit) as EvalResult;
              continue;
            } catch {
            }
          }
          const idx = i;
          remoteLookups.push(
            cacheGetAsync(key).then((remote) => {
              if (remote === null) return;
              try {
                results[idx] = JSON.parse(remote) as EvalResult;
              } catch {
              }
            }),
          );
        }
        if (remoteLookups.length > 0) await Promise.all(remoteLookups);
        const missingIdx: number[] = [];
        const missingKeys: (string | null)[] = [];
        for (let i = 0; i < items.length; i++) {
          if (results[i] === null) {
            missingIdx.push(i);
            missingKeys.push(itemKeys[i]!);
          }
        }
        if (missingIdx.length === 0) {
          recordProfile("vdm:eval", true, 0);
          return results as EvalResult[];
        }
        const missingItems = missingIdx.map((i) => items[i]!);
        const rows = missingItems.map((i) => [i.module, i.expr, ...i.binds.flatMap((b) => [b.name, b.module, b.expr, b.typeModule, b.typeName])]);
        const out = await helper<{ ok: boolean; results?: EvalResult[]; message?: string }>(["eval", ...files], JSON.stringify(rows));
        if (!out.ok || !out.results) throw new Error(`VDMJ 求值未能开始：${out.message ?? "规格未通过类型检查"}`);
        for (let j = 0; j < missingIdx.length; j++) {
          const res = out.results[j]!;
          results[missingIdx[j]!] = res;
          const key = missingKeys[j];
          if (key !== null && key !== undefined && res.kind === "value") cachePut(key, JSON.stringify(res));
        }
        return results as EvalResult[];
      }
    }
  }
  const rows = items.map((i) => [i.module, i.expr, ...i.binds.flatMap((b) => [b.name, b.module, b.expr, b.typeModule, b.typeName])]);
  const out = await helper<{ ok: boolean; results?: EvalResult[]; message?: string }>(["eval", ...files], JSON.stringify(rows));
  if (!out.ok || !out.results) throw new Error(`VDMJ 求值未能开始：${out.message ?? "规格未通过类型检查"}`);
  return out.results;
}

export function vdmPosition(l: VdmLocation): Position {
  return { file: l.file, line: l.line, col: l.col };
}
