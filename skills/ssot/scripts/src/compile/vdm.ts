import { cacheEnabled } from "../cache";
import { type Diagnostic, type Position, diag, global } from "../diag";
import { fileSetDigest, healthyFileSets, helper } from "./vdm-host";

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

export async function compileVdm(files: readonly string[], subjectOf: (file: string) => Diagnostic["subject"], checked: ReadonlySet<string> | null): Promise<VdmResult> {
  if (files.length === 0) return { kind: "ok", project: { modules: [] }, diagnostics: [], initFailure: null };
  const out = await helper<ProjectOutput>(["project", ...(checked === null ? [] : [`--check=${[...checked].sort().join(",")}`]), ...files]);
  if (out.kind === "error") return { kind: "failed", diagnostics: [diag("compile.vdm", global, null, `VDM projection failed: ${out.message ?? ""}`)] };
  const toDiagnostic = (m: Message): Diagnostic =>
    diag("compile.vdm", subjectOf(m.file), { file: m.file, line: m.line, col: m.col }, m.number === 0 ? m.message : `VDMJ ${m.number}: ${m.message}`, m.severity);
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

export function vdmPosition(l: VdmLocation): Position {
  return { file: l.file, line: l.line, col: l.col };
}
