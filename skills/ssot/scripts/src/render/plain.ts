import type { ExampleOutcome, ExampleValue, VdmType } from "../compile/vdm";
import { assertNever } from "../diag";
import type { Locale } from "../locale";
import { isEmptyExample, quoteLabel, sameExampleValue } from "./examples";
import type { VdmGlossary } from "./glossary";

type BaseType = "nat" | "nat1" | "int" | "num" | "bool" | "char" | "token" | "void" | "unknown";
type UnaryWord = "dom" | "rng" | "card" | "len" | "elems" | "dunion" | "dinter" | "merge";

interface PlainText {
  readonly baseType: Readonly<Record<BaseType, string>>;
  readonly quoted: (s: string) => string;
  readonly seqOf: (e: string) => string;
  readonly seq1Of: (e: string) => string;
  readonly setOf: (e: string) => string;
  readonly set1Of: (e: string) => string;
  readonly mapOf: (from: string, to: string) => string;
  readonly optionalOf: (e: string) => string;
  readonly typeList: string;
  readonly typeUnion: string;
  readonly noParams: string;
  readonly nil: string;
  readonly empty: string;
  readonly valueSetJoin: string;
  readonly valueSeqJoin: string;
  readonly valueMapJoin: string;
  readonly valueRecordJoin: string;
  readonly fieldIs: (title: string, value: string) => string;
  readonly stateNote: (items: readonly string[]) => string;
  readonly emptyState: string;
  readonly call: (op: string, args: string, note: string) => string;
  readonly wrongReturn: (wrong: string, allowed: string, fresh: boolean) => string;
  readonly wrongField: (title: string, wrong: string, allowed: string) => string;
  readonly partsJoin: string;
  readonly alternativesJoin: string;
  readonly keysOf: (name: string) => string;
  readonly valuesOf: (name: string) => string;
  readonly factNotIn: (x: string, where: string) => string;
  readonly factIn: (x: string, where: string) => string;
  readonly factIs: (x: string, value: string) => string;
  readonly factIsNot: (x: string, value: string) => string;
  readonly trueText: string;
  readonly falseText: string;
  readonly resultName: string;
  readonly old: (name: string) => string;
  readonly emptySet: string;
  readonly termJoin: string;
  readonly binderJoin: string;
  readonly setCompAll: (domain: string, expr: string) => string;
  readonly setCompWhere: (domain: string, pred: string, binders: string) => string;
  readonly emptySeq: string;
  readonly emptyMap: string;
  readonly mapJoin: string;
  readonly fieldOf: (target: string, title: string) => string;
  readonly lookup: (map: string, key: string) => string;
  readonly unary: Readonly<Record<UnaryWord, (inner: string) => string>>;
  readonly notSentence: (s: string) => string;
  readonly mod: (l: string, r: string) => string;
  readonly rem: (l: string, r: string) => string;
  readonly div: (l: string, r: string) => string;
  readonly and: (l: string, r: string) => string;
  readonly anyOf: (branches: readonly string[]) => string;
  readonly implies: (l: string, r: string) => string;
  readonly iff: (l: string, r: string) => string;
  readonly hasKey: (x: string, map: string) => string;
  readonly hasValue: (x: string, map: string) => string;
  readonly isIn: (x: string, set: string) => string;
  readonly noKey: (x: string, map: string) => string;
  readonly noValue: (x: string, map: string) => string;
  readonly notIn: (x: string, set: string) => string;
  readonly subset: (l: string, r: string) => string;
  readonly divisible: (a: string, b: string, yes: boolean) => string;
  readonly returns: (v: string) => string;
  readonly unchanged: (name: string) => string;
  readonly removeKey: (target: string, key: string) => string;
  readonly addTo: (target: string, v: string) => string;
  readonly removeFrom: (target: string, v: string) => string;
  readonly recordIn: (target: string, v: string) => string;
  readonly clearPointing: (target: string, v: string) => string;
  readonly increase: (target: string, v: string) => string;
  readonly decrease: (target: string, v: string) => string;
  readonly disjoint: (a: string, b: string) => string;
  readonly isEmpty: (l: string) => string;
  readonly equals: (l: string, r: string) => string;
  readonly notEquals: (l: string, r: string) => string;
  readonly lessThan: (l: string, r: string) => string;
  readonly atMost: (l: string, r: string) => string;
  readonly greaterThan: (l: string, r: string) => string;
  readonly atLeast: (l: string, r: string) => string;
  readonly forall: (binder: string, domain: string, body: string) => string;
  readonly exists: (binder: string, domain: string, body: string) => string;
  readonly ifThen: (c: string, t: string, e: string) => string;
  readonly letDef: (name: string, value: string) => string;
  readonly letJoin: string;
  readonly letBody: (defs: string, body: string) => string;
  readonly notHolds: (x: string) => string;
}

const CIRCLED_NUMS = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩"] as const;

const TEXT: { readonly [L in Locale]: PlainText } = {
  zh: {
    baseType: { nat: "非负整数", nat1: "正整数", int: "整数", num: "数值", bool: "布尔值", char: "字符", token: "唯一标识", void: "无返回值", unknown: "未知类型" },
    quoted: (s) => `「${s}」`,
    seqOf: (e) => `「${e}」列表`,
    seq1Of: (e) => `非空「${e}」列表`,
    setOf: (e) => `一组「${e}」`,
    set1Of: (e) => `非空一组「${e}」`,
    mapOf: (from, to) => `「${from}」→「${to}」映射`,
    optionalOf: (e) => `可选「${e}」`,
    typeList: "、",
    typeUnion: " 或 ",
    noParams: "无参数",
    nil: "无值",
    empty: "空",
    valueSetJoin: "、",
    valueSeqJoin: "、",
    valueMapJoin: "，",
    valueRecordJoin: "，",
    fieldIs: (title, value) => `${title}为「${value}」`,
    stateNote: (items) => `，当${items.join("、")}时`,
    emptyState: "，当状态为空时",
    call: (op, args, note) => `调用 ${op}(${args})${note}`,
    wrongReturn: (wrong, allowed, fresh) => `错误返回「${wrong}」而非「${allowed}」${fresh ? "（新标识）" : ""}`,
    wrongField: (title, wrong, allowed) => `「${title}」变成 ${wrong} 而非 ${allowed}`,
    partsJoin: "，",
    alternativesJoin: "；或者 ",
    keysOf: (name) => `「${name}」的键`,
    valuesOf: (name) => `「${name}」关联的对象`,
    factNotIn: (x, where) => `${x} 不在${where}中`,
    factIn: (x, where) => `${x} 已在${where}中`,
    factIs: (x, value) => `${x} 为 ${value}`,
    factIsNot: (x, value) => `${x} 不是 ${value}`,
    trueText: "真",
    falseText: "假",
    resultName: "返回值",
    old: (name) => `原有的${name}`,
    emptySet: "空",
    termJoin: "、",
    binderJoin: "、",
    setCompAll: (domain, expr) => `从${domain}中取出的全部 ${expr}`,
    setCompWhere: (domain, pred, binders) => `${domain}中满足（${pred}）的 ${binders}`,
    emptySeq: "空列表",
    emptyMap: "空",
    mapJoin: "，",
    fieldOf: (target, title) => `${target}的${title}`,
    lookup: (map, key) => `${map}中 ${key} 对应的值`,
    unary: {
      dom: (inner) => `${inner}的全部键`,
      rng: (inner) => `${inner}关联的全部对象`,
      card: (inner) => `${inner}的数量`,
      len: (inner) => `${inner}的长度`,
      elems: (inner) => `${inner}的全部元素`,
      dunion: (inner) => `${inner}的并集`,
      dinter: (inner) => `${inner}的交集`,
      merge: (inner) => `合并${inner}`,
    },
    notSentence: (s) => `不满足（${s}）`,
    mod: (l, r) => `${l} 除以 ${r} 的余数`,
    rem: (l, r) => `${l} 除以 ${r} 的余数（符号随被除数）`,
    div: (l, r) => `${l} 除以 ${r} 的整数商`,
    and: (l, r) => `${l}，且${r}`,
    anyOf: (branches) => `以下任一情况：${branches.map((b, i) => `${CIRCLED_NUMS[i] ?? `(${i + 1})`} ${b}`).join("；")}`,
    implies: (l, r) => `当 ${l} 时，必须${r}`,
    iff: (l, r) => `${l} 当且仅当 ${r}`,
    hasKey: (x, map) => `${x} 在${map}中已有记录`,
    hasValue: (x, map) => `${x} 在${map}中有对应记录`,
    isIn: (x, set) => `${x} 已在${set}中`,
    noKey: (x, map) => `${x} 在${map}中尚无记录`,
    noValue: (x, map) => `${x} 在${map}中无对应记录`,
    notIn: (x, set) => `${x} 不在${set}中`,
    subset: (l, r) => `${l}必须全部属于${r}`,
    divisible: (a, b, yes) => `${a} ${yes ? "能" : "不能"}被 ${b} 整除`,
    returns: (v) => `返回 ${v}`,
    unchanged: (name) => `${name}保持不变`,
    removeKey: (target, key) => `从${target}中移除键为 ${key} 的记录`,
    addTo: (target, v) => `将 ${v} 加入${target}`,
    removeFrom: (target, v) => `从${target}中移除 ${v}`,
    recordIn: (target, v) => `在${target}中记录「${v}」`,
    clearPointing: (target, v) => `从${target}中清除指向 ${v} 的全部记录`,
    increase: (target, v) => `${target}增加 ${v}`,
    decrease: (target, v) => `${target}减少 ${v}`,
    disjoint: (a, b) => `${a}与${b}不能有交集`,
    isEmpty: (l) => `${l}为空`,
    equals: (l, r) => `${l}等于 ${r}`,
    notEquals: (l, r) => `${l}不等于 ${r}`,
    lessThan: (l, r) => `${l}小于 ${r}`,
    atMost: (l, r) => `${l}不超过 ${r}`,
    greaterThan: (l, r) => `${l}大于 ${r}`,
    atLeast: (l, r) => `${l}不少于 ${r}`,
    forall: (binder, domain, body) => `对${domain}中的每一项 ${binder}：${body}`,
    exists: (binder, domain, body) => `在${domain}中至少有一项 ${binder} 满足：${body}`,
    ifThen: (c, t, e) => `若${c}，则${t}；否则${e}`,
    letDef: (name, value) => `令 ${name} 为（${value}）`,
    letJoin: "，",
    letBody: (defs, body) => `${defs}：${body}`,
    notHolds: (x) => `${x} 不成立`,
  },
  en: {
    baseType: { nat: "non-negative integer", nat1: "positive integer", int: "integer", num: "number", bool: "boolean", char: "character", token: "unique identifier", void: "no return value", unknown: "unknown type" },
    quoted: (s) => `“${s}”`,
    seqOf: (e) => `list of “${e}”`,
    seq1Of: (e) => `non-empty list of “${e}”`,
    setOf: (e) => `set of “${e}”`,
    set1Of: (e) => `non-empty set of “${e}”`,
    mapOf: (from, to) => `map from “${from}” to “${to}”`,
    optionalOf: (e) => `optional “${e}”`,
    typeList: ", ",
    typeUnion: " or ",
    noParams: "no parameters",
    nil: "no value",
    empty: "empty",
    valueSetJoin: ", ",
    valueSeqJoin: ", ",
    valueMapJoin: ", ",
    valueRecordJoin: ", ",
    fieldIs: (title, value) => `${title} is “${value}”`,
    stateNote: (items) => ` when ${items.join(", ")}`,
    emptyState: " with an empty state",
    call: (op, args, note) => `call ${op}(${args})${note}`,
    wrongReturn: (wrong, allowed, fresh) => `wrongly returns “${wrong}” instead of “${allowed}”${fresh ? " (a new identifier)" : ""}`,
    wrongField: (title, wrong, allowed) => `“${title}” becomes ${wrong} instead of ${allowed}`,
    partsJoin: ", ",
    alternativesJoin: "; or ",
    keysOf: (name) => `the keys of “${name}”`,
    valuesOf: (name) => `the values of “${name}”`,
    factNotIn: (x, where) => `${x} is not in ${where}`,
    factIn: (x, where) => `${x} is in ${where}`,
    factIs: (x, value) => `${x} is ${value}`,
    factIsNot: (x, value) => `${x} is not ${value}`,
    trueText: "true",
    falseText: "false",
    resultName: "the return value",
    old: (name) => `the original ${name}`,
    emptySet: "the empty set",
    termJoin: ", ",
    binderJoin: ", ",
    setCompAll: (domain, expr) => `every ${expr} taken from ${domain}`,
    setCompWhere: (domain, pred, binders) => `the ${binders} in ${domain} such that (${pred})`,
    emptySeq: "the empty list",
    emptyMap: "the empty map",
    mapJoin: ", ",
    fieldOf: (target, title) => `the ${title} of ${target}`,
    lookup: (map, key) => `the value for ${key} in ${map}`,
    unary: {
      dom: (inner) => `the keys of ${inner}`,
      rng: (inner) => `the values of ${inner}`,
      card: (inner) => `the number of ${inner}`,
      len: (inner) => `the length of ${inner}`,
      elems: (inner) => `the elements of ${inner}`,
      dunion: (inner) => `the union of ${inner}`,
      dinter: (inner) => `the intersection of ${inner}`,
      merge: (inner) => `the merge of ${inner}`,
    },
    notSentence: (s) => `not (${s})`,
    mod: (l, r) => `the remainder of ${l} divided by ${r}`,
    rem: (l, r) => `the remainder of ${l} divided by ${r} (sign follows the dividend)`,
    div: (l, r) => `the integer quotient of ${l} divided by ${r}`,
    and: (l, r) => `${l}, and ${r}`,
    anyOf: (branches) => `any of the following: ${branches.map((b, i) => `(${i + 1}) ${b}`).join("; ")}`,
    implies: (l, r) => `whenever ${l}, ${r} must hold`,
    iff: (l, r) => `${l} if and only if ${r}`,
    hasKey: (x, map) => `${map} has an entry for ${x}`,
    hasValue: (x, map) => `${x} is a value in ${map}`,
    isIn: (x, set) => `${x} is in ${set}`,
    noKey: (x, map) => `${map} has no entry for ${x}`,
    noValue: (x, map) => `${x} is not a value in ${map}`,
    notIn: (x, set) => `${x} is not in ${set}`,
    subset: (l, r) => `every element of ${l} must belong to ${r}`,
    divisible: (a, b, yes) => `${a} is ${yes ? "" : "not "}divisible by ${b}`,
    returns: (v) => `returns ${v}`,
    unchanged: (name) => `${name} stays unchanged`,
    removeKey: (target, key) => `the entry for ${key} is removed from ${target}`,
    addTo: (target, v) => `${v} is added to ${target}`,
    removeFrom: (target, v) => `${v} is removed from ${target}`,
    recordIn: (target, v) => `${target} records “${v}”`,
    clearPointing: (target, v) => `every entry pointing to ${v} is cleared from ${target}`,
    increase: (target, v) => `${target} increases by ${v}`,
    decrease: (target, v) => `${target} decreases by ${v}`,
    disjoint: (a, b) => `${a} and ${b} must not overlap`,
    isEmpty: (l) => `${l} is empty`,
    equals: (l, r) => `${l} equals ${r}`,
    notEquals: (l, r) => `${l} does not equal ${r}`,
    lessThan: (l, r) => `${l} is less than ${r}`,
    atMost: (l, r) => `${l} is at most ${r}`,
    greaterThan: (l, r) => `${l} is greater than ${r}`,
    atLeast: (l, r) => `${l} is at least ${r}`,
    forall: (binder, domain, body) => `for every ${binder} in ${domain}: ${body}`,
    exists: (binder, domain, body) => `for at least one ${binder} in ${domain}: ${body}`,
    ifThen: (c, t, e) => `if ${c}, then ${t}; otherwise ${e}`,
    letDef: (name, value) => `let ${name} be (${value})`,
    letJoin: ", ",
    letBody: (defs, body) => `${defs}: ${body}`,
    notHolds: (x) => `${x} does not hold`,
  },
};

export interface PlainEnv {
  readonly glossary: VdmGlossary;
  readonly aliases: ReadonlyMap<string, string>;
  readonly resultName: string | null;
}

export function plainVdmType(locale: Locale, type: VdmType, glossary: VdmGlossary): string {
  const t = TEXT[locale];
  const inner = (x: VdmType): string => plainVdmType(locale, x, glossary);
  switch (type.kind) {
    case "nat": return t.baseType.nat;
    case "nat1": return t.baseType.nat1;
    case "int": return t.baseType.int;
    case "rat": case "real": return t.baseType.num;
    case "bool": return t.baseType.bool;
    case "char": return t.baseType.char;
    case "token": return t.baseType.token;
    case "void": return t.baseType.void;
    case "unknown": return t.baseType.unknown;
    case "parameter": return type.name;
    case "quote": return t.quoted(glossary.quotes.get(type.value) ?? type.value);
    case "ref": case "record": return glossary.types.get(type.name)?.title ?? type.name;
    case "seq": return t.seqOf(inner(type.element));
    case "seq1": return t.seq1Of(inner(type.element));
    case "set": return t.setOf(inner(type.element));
    case "set1": return t.set1Of(inner(type.element));
    case "map": case "inmap": return t.mapOf(inner(type.from), inner(type.to));
    case "optional": return t.optionalOf(inner(type.type));
    case "product": return type.types.map(inner).join(t.typeList);
    case "union": return type.types.map(inner).join(t.typeUnion);
    case "function": case "operation": return `(${type.params.map(inner).join(t.typeList) || t.noParams}) → ${inner(type.result)}`;
    default: return assertNever(type);
  }
}

export function plainExampleValue(locale: Locale, value: ExampleValue, glossary: VdmGlossary): string {
  const t = TEXT[locale];
  const inner = (x: ExampleValue): string => plainExampleValue(locale, x, glossary);
  switch (value.kind) {
    case "quote": return quoteLabel(value.text, glossary.quotes.get(value.text));
    case "token": case "bool": case "other": return value.text;
    case "nil": return t.nil;
    case "set": return value.items.length === 0 ? t.empty : value.items.map(inner).sort().join(t.valueSetJoin);
    case "seq": return value.items.length === 0 ? t.empty : `[${value.items.map(inner).join(t.valueSeqJoin)}]`;
    case "tuple": return `(${value.items.map(inner).join(", ")})`;
    case "map": return value.entries.length === 0 ? t.empty : value.entries.map(([k, v]) => `${inner(k)} ↦ ${inner(v)}`).sort().join(t.valueMapJoin);
    case "record": return value.fields.map((f) => `${glossary.fields.get(f.name)?.title ?? f.name}=${inner(f.value)}`).join(t.valueRecordJoin);
    default: return assertNever(value);
  }
}

export function plainExampleSituation(locale: Locale, opTitle: string, args: readonly ExampleValue[], fields: readonly string[], before: readonly ExampleValue[], glossary: VdmGlossary): string {
  const t = TEXT[locale];
  const argsText = args.map((a) => plainExampleValue(locale, a, glossary)).join(", ");
  const nonEmpty = fields.flatMap((f, i) => isEmptyExample(before[i]!) ? [] : [t.fieldIs(glossary.fields.get(f)?.title ?? f, plainExampleValue(locale, before[i]!, glossary))]);
  const stateNote = nonEmpty.length > 0 ? t.stateNote(nonEmpty) : fields.length > 0 ? t.emptyState : "";
  return t.call(opTitle, argsText, stateNote);
}

export function plainWrongOutcome(locale: Locale, writes: readonly string[], allowed: readonly ExampleOutcome[], wrong: ExampleOutcome, glossary: VdmGlossary): string {
  const t = TEXT[locale];
  return allowed.map((a) => {
    const parts: string[] = [];
    if (a.result !== null && wrong.result !== null && !sameExampleValue(a.result, wrong.result))
      parts.push(t.wrongReturn(plainExampleValue(locale, wrong.result, glossary), plainExampleValue(locale, a.result, glossary), a.fresh && a.result.kind === "token"));
    writes.forEach((f, i) => {
      if (sameExampleValue(a.after[i]!, wrong.after[i]!)) return;
      parts.push(t.wrongField(glossary.fields.get(f)?.title ?? f, plainExampleValue(locale, wrong.after[i]!, glossary), plainExampleValue(locale, a.after[i]!, glossary)));
    });
    return parts.join(t.partsJoin);
  }).filter(Boolean).join(t.alternativesJoin);
}

export function plainExampleFact(locale: Locale, fact: string, glossary: VdmGlossary): string {
  const t = TEXT[locale];
  const fieldLabel = (raw: string): string => {
    const trimmed = raw.trim();
    const domMatch = /^dom\s+([A-Za-z_][A-Za-z0-9_]*)$/.exec(trimmed);
    if (domMatch) return t.keysOf(glossary.fields.get(domMatch[1]!)?.title ?? domMatch[1]!);
    const rngMatch = /^rng\s+([A-Za-z_][A-Za-z0-9_]*)$/.exec(trimmed);
    if (rngMatch) return t.valuesOf(glossary.fields.get(rngMatch[1]!)?.title ?? rngMatch[1]!);
    return t.quoted(glossary.fields.get(trimmed)?.title ?? trimmed);
  };
  const notIn = /^([A-Za-z_][A-Za-z0-9_]*)\s*∉\s*(.+)$/.exec(fact.trim());
  if (notIn) return t.factNotIn(notIn[1]!, fieldLabel(notIn[2]!));
  const isIn = /^([A-Za-z_][A-Za-z0-9_]*)\s*∈\s*(.+)$/.exec(fact.trim());
  if (isIn) return t.factIn(isIn[1]!, fieldLabel(isIn[2]!));
  const eq = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(fact.trim());
  if (eq) return t.factIs(eq[1]!, glossary.quotes.get(eq[2]!.trim()) ?? eq[2]!.trim());
  const neq = /^([A-Za-z_][A-Za-z0-9_]*)\s*[≠!=]+\s*(.+)$/.exec(fact.trim());
  if (neq) return t.factIsNot(neq[1]!, glossary.quotes.get(neq[2]!.trim()) ?? neq[2]!.trim());
  return fact;
}

type Token =
  | { readonly k: "id"; readonly v: string }
  | { readonly k: "num"; readonly v: string }
  | { readonly k: "quote"; readonly v: string }
  | { readonly k: "sym"; readonly v: string };

const MULTI_SYMS = ["{|->}", "<=>", "=>", "|->", ":->", "<-:", "<:", ":>", "<>", "<=", ">=", "++", "=="] as const;

function tokenize(input: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i]!;
    if (/\s/.test(ch)) { i++; continue; }
    let matched: string | null = null;
    for (const sym of MULTI_SYMS) {
      if (input.startsWith(sym, i)) { matched = sym; break; }
    }
    if (matched !== null) { out.push({ k: "sym", v: matched }); i += matched.length; continue; }
    if (ch === "<") {
      const m = /^<([A-Za-z_][A-Za-z0-9_]*)>/.exec(input.slice(i));
      if (m) { out.push({ k: "quote", v: m[1]! }); i += m[0].length; continue; }
    }
    if (/[0-9]/.test(ch)) {
      const m = /^[0-9]+/.exec(input.slice(i))!;
      out.push({ k: "num", v: m[0] }); i += m[0].length; continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_`]*(?:~)?/.exec(input.slice(i))!;
      out.push({ k: "id", v: m[0] }); i += m[0].length; continue;
    }
    out.push({ k: "sym", v: ch }); i++;
  }
  return out;
}

type VdmExpr =
  | { readonly kind: "id"; readonly name: string; readonly old: boolean }
  | { readonly kind: "num"; readonly value: string }
  | { readonly kind: "quote"; readonly value: string }
  | { readonly kind: "set"; readonly items: readonly VdmExpr[] }
  | { readonly kind: "setComp"; readonly expr: VdmExpr; readonly binders: readonly string[]; readonly domain: VdmExpr; readonly pred: VdmExpr | null }
  | { readonly kind: "map"; readonly entries: readonly (readonly [VdmExpr, VdmExpr])[] }
  | { readonly kind: "seq"; readonly items: readonly VdmExpr[] }
  | { readonly kind: "unary"; readonly op: string; readonly expr: VdmExpr }
  | { readonly kind: "binary"; readonly op: string; readonly left: VdmExpr; readonly right: VdmExpr }
  | { readonly kind: "call"; readonly fn: VdmExpr; readonly args: readonly VdmExpr[] }
  | { readonly kind: "field"; readonly target: VdmExpr; readonly name: string }
  | { readonly kind: "quant"; readonly q: "forall" | "exists"; readonly binders: readonly string[]; readonly domain: VdmExpr; readonly body: VdmExpr }
  | { readonly kind: "if"; readonly cond: VdmExpr; readonly thenExpr: VdmExpr; readonly elseExpr: VdmExpr }
  | { readonly kind: "let"; readonly bindings: readonly (readonly [string, VdmExpr])[]; readonly body: VdmExpr }
  | { readonly kind: "raw"; readonly text: string };

class Parser {
  private pos = 0;
  constructor(private readonly tokens: readonly Token[]) {}
  private peek(offset = 0): Token | undefined { return this.tokens[this.pos + offset]; }
  private next(): Token | undefined { return this.tokens[this.pos++]; }
  private isId(word: string, offset = 0): boolean { const t = this.peek(offset); return t?.k === "id" && t.v === word; }
  private isSym(sym: string, offset = 0): boolean { const t = this.peek(offset); return t?.k === "sym" && t.v === sym; }
  private consumeSym(sym: string): boolean { if (!this.isSym(sym)) return false; this.pos++; return true; }
  private consumeId(word: string): boolean { if (!this.isId(word)) return false; this.pos++; return true; }

  parse(): VdmExpr | null {
    const expr = this.parseIff();
    return this.pos === this.tokens.length ? expr : null;
  }

  private parseIff(): VdmExpr {
    let left = this.parseImplies();
    while (this.consumeSym("<=>")) left = { kind: "binary", op: "<=>", left, right: this.parseImplies() };
    return left;
  }

  private parseImplies(): VdmExpr {
    const left = this.parseOr();
    if (this.consumeSym("=>")) return { kind: "binary", op: "=>", left, right: this.parseImplies() };
    return left;
  }

  private parseOr(): VdmExpr {
    let left = this.parseAnd();
    while (this.consumeId("or")) left = { kind: "binary", op: "or", left, right: this.parseAnd() };
    return left;
  }

  private parseAnd(): VdmExpr {
    let left = this.parseNot();
    while (this.consumeId("and")) left = { kind: "binary", op: "and", left, right: this.parseNot() };
    return left;
  }

  private parseNot(): VdmExpr {
    if (this.isId("forall") || this.isId("exists")) return this.parseQuant();
    if (this.isId("if")) return this.parseIf();
    if (this.isId("let")) return this.parseLet();
    if (this.consumeId("not")) {
      return { kind: "unary", op: "not", expr: this.parseNot() };
    }
    return this.parseCompare();
  }

  private parseBinders(): string[] {
    const names: string[] = [];
    const first = this.next();
    names.push(first?.k === "id" ? first.v : "_");
    while (this.consumeSym(",")) {
      const nextTok = this.next();
      names.push(nextTok?.k === "id" ? nextTok.v : "_");
    }
    return names;
  }

  private parseQuant(): VdmExpr {
    const q = this.next()!.v as "forall" | "exists";
    const binders = this.parseBinders();
    this.consumeId("in");
    this.consumeId("set");
    const domain = this.parseAdd();
    this.consumeSym("&");
    const body = this.parseIff();
    return { kind: "quant", q, binders, domain, body };
  }

  private parseIf(): VdmExpr {
    this.next();
    const cond = this.parseIff();
    this.consumeId("then");
    const thenExpr = this.parseIff();
    this.consumeId("else");
    const elseExpr = this.parseIff();
    return { kind: "if", cond, thenExpr, elseExpr };
  }

  private parseLet(): VdmExpr {
    this.next();
    const bindings: [string, VdmExpr][] = [];
    do {
      const nameTok = this.next();
      const name = nameTok?.k === "id" ? nameTok.v : "_";
      this.consumeSym("=");
      const value = this.parseIff();
      bindings.push([name, value]);
    } while (this.consumeSym(","));
    this.consumeId("in");
    const body = this.parseIff();
    return { kind: "let", bindings, body };
  }

  private parseCompare(): VdmExpr {
    let left = this.parseAdd();
    if (this.isId("not") && this.isId("in", 1) && this.isId("set", 2)) {
      this.pos += 3;
      return { kind: "binary", op: "not in set", left, right: this.parseAdd() };
    }
    if (this.isId("in") && this.isId("set", 1)) {
      this.pos += 2;
      return { kind: "binary", op: "in set", left, right: this.parseAdd() };
    }
    for (const kw of ["subset", "psubset"] as const) {
      if (this.consumeId(kw)) return { kind: "binary", op: kw, left, right: this.parseAdd() };
    }
    for (const sym of ["=", "<>", "<=", ">=", "<", ">"] as const) {
      if (this.consumeSym(sym)) return { kind: "binary", op: sym, left, right: this.parseAdd() };
    }
    return left;
  }

  private parseAdd(): VdmExpr {
    let left = this.parseMul();
    while (true) {
      if (this.consumeId("union")) left = { kind: "binary", op: "union", left, right: this.parseMul() };
      else if (this.consumeId("inter")) left = { kind: "binary", op: "inter", left, right: this.parseMul() };
      else if (this.consumeId("munion")) left = { kind: "binary", op: "munion", left, right: this.parseMul() };
      else if (this.consumeSym("++")) left = { kind: "binary", op: "++", left, right: this.parseMul() };
      else if (this.consumeSym(":->")) left = { kind: "binary", op: ":->", left, right: this.parseMul() };
      else if (this.consumeSym("<-:")) left = { kind: "binary", op: "<-:", left, right: this.parseMul() };
      else if (this.consumeSym("<:")) left = { kind: "binary", op: "<:", left, right: this.parseMul() };
      else if (this.consumeSym(":>")) left = { kind: "binary", op: ":>", left, right: this.parseMul() };
      else if (this.consumeSym("\\")) left = { kind: "binary", op: "\\", left, right: this.parseMul() };
      else if (this.consumeSym("+")) left = { kind: "binary", op: "+", left, right: this.parseMul() };
      else if (this.consumeSym("-")) left = { kind: "binary", op: "-", left, right: this.parseMul() };
      else break;
    }
    return left;
  }

  private parseMul(): VdmExpr {
    let left = this.parsePrefix();
    while (true) {
      if (this.consumeSym("*")) left = { kind: "binary", op: "*", left, right: this.parsePrefix() };
      else if (this.consumeSym("/")) left = { kind: "binary", op: "/", left, right: this.parsePrefix() };
      else if (this.consumeId("mod")) left = { kind: "binary", op: "mod", left, right: this.parsePrefix() };
      else if (this.consumeId("rem")) left = { kind: "binary", op: "rem", left, right: this.parsePrefix() };
      else if (this.consumeId("div")) left = { kind: "binary", op: "div", left, right: this.parsePrefix() };
      else break;
    }
    return left;
  }

  private parsePrefix(): VdmExpr {
    for (const op of ["dom", "rng", "card", "elems", "inds", "len", "hd", "tl", "dunion", "dinter", "merge"] as const) {
      if (this.consumeId(op)) return { kind: "unary", op, expr: this.parsePrefix() };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): VdmExpr {
    let expr = this.parseAtom();
    while (true) {
      if (this.consumeSym("(")) {
        const args: VdmExpr[] = [];
        if (!this.isSym(")")) {
          do { args.push(this.parseIff()); } while (this.consumeSym(","));
        }
        this.consumeSym(")");
        expr = { kind: "call", fn: expr, args };
      } else if (this.consumeSym(".")) {
        const field = this.next();
        expr = { kind: "field", target: expr, name: field?.v ?? "?" };
      } else break;
    }
    return expr;
  }

  private parseAtom(): VdmExpr {
    if (this.consumeSym("(")) {
      const inner = this.parseIff();
      this.consumeSym(")");
      return inner;
    }
    if (this.consumeSym("{|->}")) return { kind: "map", entries: [] };
    if (this.consumeSym("{")) {
      if (this.consumeSym("}")) return { kind: "set", items: [] };
      const first = this.parseIff();
      if (this.consumeSym("|")) {
        const binders = this.parseBinders();
        this.consumeId("in");
        this.consumeId("set");
        const domain = this.parseAdd();
        const pred = this.consumeSym("&") ? this.parseIff() : null;
        this.consumeSym("}");
        return { kind: "setComp", expr: first, binders, domain, pred };
      }
      if (this.consumeSym("|->")) {
        const firstVal = this.parseIff();
        const entries: [VdmExpr, VdmExpr][] = [[first, firstVal]];
        while (this.consumeSym(",")) {
          const k = this.parseIff();
          this.consumeSym("|->");
          entries.push([k, this.parseIff()]);
        }
        this.consumeSym("}");
        return { kind: "map", entries };
      }
      const items = [first];
      while (this.consumeSym(",")) items.push(this.parseIff());
      this.consumeSym("}");
      return { kind: "set", items };
    }
    if (this.consumeSym("[")) {
      const items: VdmExpr[] = [];
      if (!this.isSym("]")) {
        do { items.push(this.parseIff()); } while (this.consumeSym(","));
      }
      this.consumeSym("]");
      return { kind: "seq", items };
    }
    const tok = this.next();
    if (!tok) return { kind: "raw", text: "" };
    if (tok.k === "quote") return { kind: "quote", value: tok.v };
    if (tok.k === "num") return { kind: "num", value: tok.v };
    if (tok.k === "id") {
      const old = tok.v.endsWith("~");
      const name = old ? tok.v.slice(0, -1) : tok.v;
      return { kind: "id", name, old };
    }
    return { kind: "raw", text: tok.v };
  }
}

function resolveName(t: PlainText, name: string, env: PlainEnv): string {
  const aliased = env.aliases.get(name) ?? name;
  const field = env.glossary.fields.get(aliased);
  if (field) return t.quoted(field.title);
  if (aliased === "true") return t.trueText;
  if (aliased === "false") return t.falseText;
  if (aliased === "nil") return t.nil;
  if (env.resultName !== null && aliased === env.resultName) return t.resultName;
  return aliased;
}

function sameId(a: VdmExpr, b: VdmExpr): boolean {
  return a.kind === "id" && b.kind === "id" && a.name === b.name;
}

function isEmptyCollection(e: VdmExpr): boolean {
  return (e.kind === "set" && e.items.length === 0) || (e.kind === "map" && e.entries.length === 0) || (e.kind === "seq" && e.items.length === 0);
}

function renderTerm(t: PlainText, e: VdmExpr, env: PlainEnv): string {
  const term = (x: VdmExpr): string => renderTerm(t, x, env);
  switch (e.kind) {
    case "id": return e.old ? t.old(resolveName(t, e.name, env)) : resolveName(t, e.name, env);
    case "num": return e.value;
    case "quote": return t.quoted(env.glossary.quotes.get(e.value) ?? e.value);
    case "set": return e.items.length === 0 ? t.emptySet : e.items.map(term).join(t.termJoin);
    case "setComp": {
      const domText = term(e.domain);
      if (e.pred === null) return t.setCompAll(domText, term(e.expr));
      return t.setCompWhere(domText, renderSentence(t, e.pred, env), e.binders.join(t.binderJoin));
    }
    case "seq": return e.items.length === 0 ? t.emptySeq : `[${e.items.map(term).join(t.termJoin)}]`;
    case "map": return e.entries.length === 0 ? t.emptyMap : e.entries.map(([k, v]) => `${term(k)} → ${term(v)}`).join(t.mapJoin);
    case "field": return t.fieldOf(term(e.target), env.glossary.fields.get(e.name)?.title ?? e.name);
    case "call": {
      if (e.fn.kind === "id" && e.args.length === 1 && env.glossary.fields.has(env.aliases.get(e.fn.name) ?? e.fn.name)) {
        return t.lookup(resolveName(t, e.fn.name, env), term(e.args[0]!));
      }
      return `${term(e.fn)}(${e.args.map(term).join(", ")})`;
    }
    case "unary": {
      const inner = term(e.expr);
      switch (e.op) {
        case "dom": case "rng": case "card": case "len": case "elems": case "dunion": case "dinter": case "merge": return t.unary[e.op](inner);
        case "not": return t.notSentence(renderSentence(t, e.expr, env));
        default: return `${e.op}(${inner})`;
      }
    }
    case "binary": {
      switch (e.op) {
        case "mod": return t.mod(term(e.left), term(e.right));
        case "rem": return t.rem(term(e.left), term(e.right));
        case "div": return t.div(term(e.left), term(e.right));
        default: return renderSentence(t, e, env);
      }
    }
    case "quant": case "if": case "let": return renderSentence(t, e, env);
    case "raw": return e.text;
    default: return assertNever(e);
  }
}

function flattenOr(expr: VdmExpr): VdmExpr[] {
  return expr.kind === "binary" && expr.op === "or" ? [...flattenOr(expr.left), ...flattenOr(expr.right)] : [expr];
}

function renderSentence(t: PlainText, e: VdmExpr, env: PlainEnv): string {
  const term = (x: VdmExpr): string => renderTerm(t, x, env);
  const sentence = (x: VdmExpr): string => renderSentence(t, x, env);
  switch (e.kind) {
    case "binary": {
      const { op, left, right } = e;
      if (op === "and") return t.and(sentence(left), sentence(right));
      if (op === "or") return t.anyOf(flattenOr(e).map(sentence));
      if (op === "=>") return t.implies(sentence(left), sentence(right));
      if (op === "<=>") return t.iff(sentence(left), sentence(right));
      if (op === "in set") {
        if (right.kind === "unary" && right.op === "dom") return t.hasKey(term(left), term(right.expr));
        if (right.kind === "unary" && right.op === "rng") return t.hasValue(term(left), term(right.expr));
        return t.isIn(term(left), term(right));
      }
      if (op === "not in set") {
        if (right.kind === "unary" && right.op === "dom") return t.noKey(term(left), term(right.expr));
        if (right.kind === "unary" && right.op === "rng") return t.noValue(term(left), term(right.expr));
        return t.notIn(term(left), term(right));
      }
      if (op === "subset") return t.subset(term(left), term(right));
      if ((op === "=" || op === "<>") && left.kind === "binary" && left.op === "mod" && right.kind === "num" && right.value === "0") {
        return t.divisible(term(left.left), term(left.right), op === "=");
      }
      if (op === "=") {
        if (left.kind === "id" && !left.old && env.resultName !== null && left.name === env.resultName) {
          return t.returns(term(right));
        }
        if (left.kind === "id" && !left.old && right.kind === "id" && right.old && sameId(left, right)) {
          return t.unchanged(resolveName(t, left.name, env));
        }
        if (left.kind === "id" && !left.old && right.kind === "binary" && right.op === "<-:" && right.right.kind === "id" && right.right.old && sameId(left, right.right)) {
          return t.removeKey(resolveName(t, left.name, env), term(right.left));
        }
        if (left.kind === "id" && !left.old && right.kind === "binary" && right.left.kind === "id" && right.left.old && sameId(left, right.left)) {
          const target = resolveName(t, left.name, env);
          if (right.op === "union") return t.addTo(target, term(right.right));
          if (right.op === "\\") return t.removeFrom(target, term(right.right));
          if (right.op === "munion" || right.op === "++") return t.recordIn(target, term(right.right));
          if (right.op === ":->") return t.clearPointing(target, term(right.right));
          if (right.op === "<-:") return t.removeKey(target, term(right.right));
          if (right.op === "+") return t.increase(target, term(right.right));
          if (right.op === "-") return t.decrease(target, term(right.right));
        }
        if (left.kind === "binary" && left.op === "inter" && isEmptyCollection(right)) {
          return t.disjoint(term(left.left), term(left.right));
        }
        if (isEmptyCollection(right)) return t.isEmpty(term(left));
        return t.equals(term(left), term(right));
      }
      if (op === "<>") return t.notEquals(term(left), term(right));
      if (op === "<") return t.lessThan(term(left), term(right));
      if (op === "<=") return t.atMost(term(left), term(right));
      if (op === ">") return t.greaterThan(term(left), term(right));
      if (op === ">=") return t.atLeast(term(left), term(right));
      return `${term(left)} ${op} ${term(right)}`;
    }
    case "quant": {
      const binder = e.binders.join(t.binderJoin);
      if (e.q === "forall") return t.forall(binder, term(e.domain), sentence(e.body));
      return t.exists(binder, term(e.domain), sentence(e.body));
    }
    case "if": return t.ifThen(sentence(e.cond), sentence(e.thenExpr), sentence(e.elseExpr));
    case "let": return t.letBody(e.bindings.map(([name, val]) => t.letDef(name, sentence(val))).join(t.letJoin), sentence(e.body));
    case "unary":
      if (e.op === "not") {
        if (e.expr.kind === "id") return t.notHolds(term(e.expr));
        return t.notSentence(sentence(e.expr));
      }
      return term(e);
    default: return term(e);
  }
}

function flattenAnd(expr: VdmExpr): VdmExpr[] {
  return expr.kind === "binary" && expr.op === "and" ? [...flattenAnd(expr.left), ...flattenAnd(expr.right)] : [expr];
}

export function extractStateBinderAliases(pattern: string, fields: readonly string[]): Map<string, string> {
  const aliases = new Map<string, string>();
  const match = /^mk_[A-Za-z_][A-Za-z0-9_]*\(([^)]+)\)$/.exec(pattern.trim());
  if (!match) return aliases;
  const names = match[1]!.split(",").map((s) => s.trim());
  names.forEach((name, i) => {
    const field = fields[i];
    if (field !== undefined && name !== "" && name !== field) aliases.set(name, field);
  });
  return aliases;
}

export function plainVdmClauses(locale: Locale, text: string, env: PlainEnv): string[] {
  const parsed = new Parser(tokenize(text)).parse();
  if (parsed === null) return [text];
  return flattenAnd(parsed).map((clause) => renderSentence(TEXT[locale], clause, env));
}

export function plainVdmExpr(locale: Locale, text: string, env: PlainEnv): string {
  const parsed = new Parser(tokenize(text)).parse();
  if (parsed === null) return text;
  return renderSentence(TEXT[locale], parsed, env);
}
