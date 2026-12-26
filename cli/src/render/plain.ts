import type { VdmType } from "../compile/vdm";
import type { ExampleOutcome, ExampleValue } from "../explore/vdm";
import { assertNever } from "../diag";
import type { Locale } from "../locale";
import { isEmptyExample, quoteLabel, sameExampleValue } from "./examples";
import type { VdmGlossary } from "./labels";

type BaseType = "nat" | "nat1" | "int" | "num" | "bool" | "char" | "token" | "void" | "unknown";
type UnaryWord = "dom" | "rng" | "card" | "len" | "elems" | "inds" | "hd" | "tl" | "dunion" | "dinter" | "merge";

const CJK_OPEN_PUNCT = /^[（「『【]/;
const CJK_CLOSE_PUNCT = /[）」』】，。；：、]$/;
const CJK_FOLLOW_PUNCT = /^[）」』】，。；：、]/;
const CJK_LEAD_PUNCT = /[（「『【]$/;

function spaced(left: string, right: string): string {
  if (left === "") return right;
  if (right === "") return left;
  if (CJK_FOLLOW_PUNCT.test(right) || CJK_LEAD_PUNCT.test(left)) return `${left}${right}`;
  if (CJK_CLOSE_PUNCT.test(left) && CJK_OPEN_PUNCT.test(right)) return `${left}${right}`;
  return /[\x21-\x7e]$/.test(left) || /^[\x21-\x7e]/.test(right) ? `${left} ${right}` : `${left}${right}`;
}

function wrapZh(pre: string, inner: string, post: string): string {
  return spaced(spaced(pre, inner), post);
}

interface PlainText {
  readonly baseType: Readonly<Record<BaseType, string>>;
  readonly quoted: (s: string) => string;
  readonly seqOf: (e: string) => string;
  readonly seq1Of: (e: string) => string;
  readonly setOf: (e: string) => string;
  readonly set1Of: (e: string) => string;
  readonly mapOf: (from: string, to: string) => string;
  readonly inmapOf: (from: string, to: string) => string;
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
  readonly setCompWhere: (domain: string, pred: string, expr: string) => string;
  readonly emptySeq: string;
  readonly emptyMap: string;
  readonly mapJoin: string;
  readonly fieldOf: (target: string, title: string) => string;
  readonly lookup: (map: string, key: string) => string;
  readonly entryCount: (map: string) => string;
  readonly unary: Readonly<Record<UnaryWord, (inner: string) => string>>;
  readonly notSentence: (s: string) => string;
  readonly mod: (l: string, r: string) => string;
  readonly rem: (l: string, r: string) => string;
  readonly div: (l: string, r: string) => string;
  readonly setUnionExpr: (l: string, r: string) => string;
  readonly setInterExpr: (l: string, r: string) => string;
  readonly setDiffExpr: (l: string, r: string) => string;
  readonly mapMunionExpr: (l: string, r: string) => string;
  readonly mapOverrideExpr: (l: string, r: string) => string;
  readonly domSubExpr: (keys: string, map: string) => string;
  readonly rngSubExpr: (map: string, values: string) => string;
  readonly domResExpr: (keys: string, map: string) => string;
  readonly rngResExpr: (map: string, values: string) => string;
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
  readonly psubset: (l: string, r: string) => string;
  readonly divisible: (a: string, b: string, yes: boolean) => string;
  readonly returns: (v: string) => string;
  readonly unchanged: (name: string) => string;
  readonly removeKey: (target: string, key: string) => string;
  readonly keepKeys: (target: string, keys: string) => string;
  readonly keepValues: (target: string, values: string) => string;
  readonly addTo: (target: string, v: string) => string;
  readonly removeFrom: (target: string, v: string) => string;
  readonly addEntries: (target: string, v: string) => string;
  readonly upsertEntries: (target: string, v: string) => string;
  readonly clearPointing: (target: string, v: string) => string;
  readonly increase: (target: string, v: string) => string;
  readonly decrease: (target: string, v: string) => string;
  readonly disjoint: (a: string, b: string) => string;
  readonly isEmpty: (l: string) => string;
  readonly isNotEmpty: (l: string) => string;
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
    baseType: { nat: "非负整数", nat1: "正整数", int: "整数", num: "数值", bool: "是/否", char: "字符", token: "未限定格式的值", void: "无返回值", unknown: "未知类型" },
    quoted: (s) => `「${s}」`,
    seqOf: (e) => `「${e}」列表`,
    seq1Of: (e) => `非空「${e}」列表`,
    setOf: (e) => `「${e}」集合`,
    set1Of: (e) => `至少一项「${e}」`,
    mapOf: (from, to) => `「${from}」到「${to}」的对照表`,
    inmapOf: (from, to) => `「${from}」与「${to}」的一对一对照表`,
    optionalOf: (e) => `可选「${e}」`,
    typeList: "、",
    typeUnion: " 或 ",
    noParams: "无参数",
    nil: "空（未设置）",
    empty: "空",
    valueSetJoin: "、",
    valueSeqJoin: "、",
    valueMapJoin: "，",
    valueRecordJoin: "，",
    fieldIs: (title, value) => `${spaced(title, "为")}「${value}」`,
    stateNote: (items) => `${spaced(spaced("当", items.join("、")), "时，")}`,
    emptyState: "当数据为空时，",
    call: (op, args, note) => `${note}执行 ${op}(${args})`,
    wrongReturn: (wrong, allowed, fresh) => `错误返回「${wrong}」而非「${allowed}」${fresh ? "（须为新生成的值）" : ""}`,
    wrongField: (title, wrong, allowed) => `「${title}」变成 ${wrong} 而非 ${allowed}`,
    partsJoin: "，",
    alternativesJoin: "；或者 ",
    keysOf: (name) => `「${name}」已记录的键`,
    valuesOf: (name) => `「${name}」中的全部值`,
    factNotIn: (x, where) => spaced(x, wrapZh("不在", where, "中")),
    factIn: (x, where) => spaced(x, wrapZh("已在", where, "中")),
    factIs: (x, value) => spaced(spaced(x, "为"), value),
    factIsNot: (x, value) => spaced(spaced(x, "不是"), value),
    trueText: "是",
    falseText: "否",
    resultName: "返回值",
    old: (name) => spaced("调用前的", name),
    emptySet: "空集合",
    termJoin: "、",
    binderJoin: "、",
    setCompAll: (domain, expr) => spaced(wrapZh("从", domain, "中取出的全部"), expr),
    setCompWhere: (domain, pred, expr) => spaced(`${wrapZh("从", domain, "中筛选出满足")}「${pred}」的`, expr),
    emptySeq: "空列表",
    emptyMap: "空对照表",
    mapJoin: "，",
    fieldOf: (target, title) => spaced(spaced(target, "的"), title),
    lookup: (map, key) => spaced(spaced(spaced(map, "中"), key), "对应的值"),
    entryCount: (map) => spaced(map, "的记录数"),
    unary: {
      dom: (inner) => spaced(inner, "已记录的键"),
      rng: (inner) => spaced(inner, "中的全部值"),
      card: (inner) => spaced(inner, "的数量"),
      len: (inner) => spaced(inner, "的长度"),
      elems: (inner) => spaced(inner, "的全部元素"),
      inds: (inner) => spaced(inner, "的全部位置序号"),
      hd: (inner) => spaced(inner, "的第一项"),
      tl: (inner) => spaced(inner, "去掉第一项后的其余项"),
      dunion: (inner) => wrapZh("合并", inner, "中的全部项"),
      dinter: (inner) => spaced(inner, "的共同项"),
      merge: (inner) => wrapZh("合并", inner, "中的对照表"),
    },
    notSentence: (s) => `不满足（${s}）`,
    mod: (l, r) => spaced(spaced(spaced(l, "除以"), r), "的余数"),
    rem: (l, r) => spaced(spaced(spaced(l, "除以"), r), "的余数（保留被除数正负号）"),
    div: (l, r) => spaced(spaced(spaced(l, "除以"), r), "的整数部分"),
    setUnionExpr: (l, r) => spaced(spaced(l, "与"), spaced(r, "合并后的集合")),
    setInterExpr: (l, r) => spaced(spaced(l, "与"), spaced(r, "的共同项")),
    setDiffExpr: (l, r) => spaced(wrapZh("从", l, "中排除"), r),
    mapMunionExpr: (l, r) => spaced(wrapZh("在", l, "中新增记录"), r),
    mapOverrideExpr: (l, r) => spaced(wrapZh("在", l, "中新增或更新"), r),
    domSubExpr: (keys, map) => spaced(spaced(wrapZh("从", map, "中移除键"), keys), "后的记录"),
    rngSubExpr: (map, values) => spaced(spaced(wrapZh("从", map, "中移除值为"), values), "后的记录"),
    domResExpr: (keys, map) => spaced(spaced(spaced(map, "中仅保留键属于"), keys), "的记录"),
    rngResExpr: (map, values) => spaced(spaced(spaced(map, "中仅保留值为"), values), "的记录"),
    and: (l, r) => `${l}，${spaced("且", r)}`,
    anyOf: (branches) => `以下任一情况：${branches.map((b, i) => `${CIRCLED_NUMS[i] ?? `(${i + 1})`} ${b}`).join("；")}`,
    implies: (l, r) => `若 ${l}，则 ${r}`,
    iff: (l, r) => spaced(spaced(l, "与"), spaced(r, "同时成立或同时不成立")),
    hasKey: (x, map) => spaced(x, wrapZh("在", map, "中已有记录")),
    hasValue: (x, map) => spaced(x, wrapZh("在", map, "中有对应记录")),
    isIn: (x, set) => spaced(x, wrapZh("已在", set, "中")),
    noKey: (x, map) => spaced(x, wrapZh("在", map, "中尚无记录")),
    noValue: (x, map) => spaced(x, wrapZh("在", map, "中无对应记录")),
    notIn: (x, set) => spaced(x, wrapZh("不在", set, "中")),
    subset: (l, r) => spaced(l, wrapZh("均包含在", r, "中")),
    psubset: (l, r) => spaced(spaced(l, wrapZh("均包含在", r, "中且不等于")), r),
    divisible: (a, b, yes) => spaced(spaced(spaced(a, yes ? "能被" : "不能被"), b), "整除"),
    returns: (v) => spaced("返回", v),
    unchanged: (name) => spaced(name, "保持不变"),
    removeKey: (target, key) => spaced(spaced(wrapZh("从", target, "中移除键为"), key), "的记录"),
    keepKeys: (target, keys) => spaced(spaced(wrapZh("在", target, "中仅保留键属于"), keys), "的记录"),
    keepValues: (target, values) => spaced(spaced(wrapZh("在", target, "中仅保留值为"), values), "的记录"),
    addTo: (target, v) => spaced(spaced("将", v), spaced("加入", target)),
    removeFrom: (target, v) => spaced(wrapZh("从", target, "中移除"), v),
    addEntries: (target, v) => spaced(wrapZh("在", target, "中新增记录"), v),
    upsertEntries: (target, v) => spaced(wrapZh("在", target, "中新增或更新"), v),
    clearPointing: (target, v) => spaced(spaced(wrapZh("从", target, "中清除值为"), v), "的全部记录"),
    increase: (target, v) => spaced(spaced(target, "增加"), v),
    decrease: (target, v) => spaced(spaced(target, "减少"), v),
    disjoint: (a, b) => spaced(spaced(a, "与"), spaced(b, "没有重叠项")),
    isEmpty: (l) => spaced(l, "为空"),
    isNotEmpty: (l) => spaced(l, "不为空"),
    equals: (l, r) => spaced(spaced(l, "等于"), r),
    notEquals: (l, r) => spaced(spaced(l, "不等于"), r),
    lessThan: (l, r) => spaced(spaced(l, "小于"), r),
    atMost: (l, r) => spaced(spaced(l, "不超过"), r),
    greaterThan: (l, r) => spaced(spaced(l, "大于"), r),
    atLeast: (l, r) => spaced(spaced(l, "不少于"), r),
    forall: (binder, domain, body) => `${spaced(wrapZh("对", domain, "中的每一项"), binder)}：${body}`,
    exists: (binder, domain, body) => `${spaced(spaced(wrapZh("在", domain, "中至少有一项"), binder), "满足")}：${body}`,
    ifThen: (c, t, e) => `${spaced("若", c)}，${spaced("则", t)}；${spaced("否则", e)}`,
    letDef: (name, value) => `${name} 为 ${value}`,
    letJoin: "、",
    letBody: (defs, body) => `先记 ${defs}，再满足：${body}`,
    notHolds: (x) => spaced(x, "不成立"),
  },
  en: {
    baseType: { nat: "non-negative integer", nat1: "positive integer", int: "integer", num: "number", bool: "yes/no", char: "character", token: "unspecified-format value", void: "no return value", unknown: "unknown type" },
    quoted: (s) => `“${s}”`,
    seqOf: (e) => `list of “${e}”`,
    seq1Of: (e) => `non-empty list of “${e}”`,
    setOf: (e) => `set of “${e}”`,
    set1Of: (e) => `at least one “${e}”`,
    mapOf: (from, to) => `lookup table from “${from}” to “${to}”`,
    inmapOf: (from, to) => `one-to-one lookup table between “${from}” and “${to}”`,
    optionalOf: (e) => `optional “${e}”`,
    typeList: ", ",
    typeUnion: " or ",
    noParams: "no parameters",
    nil: "none",
    empty: "empty",
    valueSetJoin: ", ",
    valueSeqJoin: ", ",
    valueMapJoin: ", ",
    valueRecordJoin: ", ",
    fieldIs: (title, value) => `${title} is “${value}”`,
    stateNote: (items) => `when ${items.join(", ")}, `,
    emptyState: "with empty data, ",
    call: (op, args, note) => `${note}execute ${op}(${args})`,
    wrongReturn: (wrong, allowed, fresh) => `wrongly returns “${wrong}” instead of “${allowed}”${fresh ? " (must be a newly generated value)" : ""}`,
    wrongField: (title, wrong, allowed) => `“${title}” becomes ${wrong} instead of ${allowed}`,
    partsJoin: ", ",
    alternativesJoin: "; or ",
    keysOf: (name) => `the recorded keys of “${name}”`,
    valuesOf: (name) => `the values in “${name}”`,
    factNotIn: (x, where) => `${x} is not in ${where}`,
    factIn: (x, where) => `${x} is in ${where}`,
    factIs: (x, value) => `${x} is ${value}`,
    factIsNot: (x, value) => `${x} is not ${value}`,
    trueText: "yes",
    falseText: "no",
    resultName: "the return value",
    old: (name) => `${name} before the call`,
    emptySet: "the empty set",
    termJoin: ", ",
    binderJoin: ", ",
    setCompAll: (domain, expr) => `every ${expr} taken from ${domain}`,
    setCompWhere: (domain, pred, expr) => `every ${expr} from ${domain} where (${pred})`,
    emptySeq: "the empty list",
    emptyMap: "the empty lookup table",
    mapJoin: ", ",
    fieldOf: (target, title) => `the ${title} of ${target}`,
    lookup: (map, key) => `the value for ${key} in ${map}`,
    entryCount: (map) => `the number of entries in ${map}`,
    unary: {
      dom: (inner) => `the recorded keys of ${inner}`,
      rng: (inner) => `the values in ${inner}`,
      card: (inner) => `the number of ${inner}`,
      len: (inner) => `the length of ${inner}`,
      elems: (inner) => `the elements of ${inner}`,
      inds: (inner) => `the valid indices of ${inner}`,
      hd: (inner) => `the first item of ${inner}`,
      tl: (inner) => `the remaining items of ${inner} after the first`,
      dunion: (inner) => `the combined elements of ${inner}`,
      dinter: (inner) => `the common elements of ${inner}`,
      merge: (inner) => `the merged lookup tables in ${inner}`,
    },
    notSentence: (s) => `not (${s})`,
    mod: (l, r) => `the remainder of ${l} divided by ${r}`,
    rem: (l, r) => `the remainder of ${l} divided by ${r} (keeps the sign of ${l})`,
    div: (l, r) => `the whole-number quotient of ${l} divided by ${r}`,
    setUnionExpr: (l, r) => `${l} combined with ${r}`,
    setInterExpr: (l, r) => `items common to ${l} and ${r}`,
    setDiffExpr: (l, r) => `${l} excluding ${r}`,
    mapMunionExpr: (l, r) => `${l} with new entries ${r}`,
    mapOverrideExpr: (l, r) => `${l} with entries ${r} added or updated`,
    domSubExpr: (keys, map) => `${map} without keys in ${keys}`,
    rngSubExpr: (map, values) => `${map} without entries whose value is in ${values}`,
    domResExpr: (keys, map) => `entries in ${map} restricted to keys in ${keys}`,
    rngResExpr: (map, values) => `entries in ${map} whose value is in ${values}`,
    and: (l, r) => `${l}, and ${r}`,
    anyOf: (branches) => `any of the following: ${branches.map((b, i) => `(${i + 1}) ${b}`).join("; ")}`,
    implies: (l, r) => `if ${l}, then ${r}`,
    iff: (l, r) => `${l} and ${r} hold together or neither holds`,
    hasKey: (x, map) => `${map} has an entry for ${x}`,
    hasValue: (x, map) => `${x} is a value in ${map}`,
    isIn: (x, set) => `${x} is in ${set}`,
    noKey: (x, map) => `${map} has no entry for ${x}`,
    noValue: (x, map) => `${x} is not a value in ${map}`,
    notIn: (x, set) => `${x} is not in ${set}`,
    subset: (l, r) => `every element of ${l} is in ${r}`,
    psubset: (l, r) => `every element of ${l} is in ${r} and ${l} is not equal to ${r}`,
    divisible: (a, b, yes) => `${a} is ${yes ? "" : "not "}divisible by ${b}`,
    returns: (v) => `returns ${v}`,
    unchanged: (name) => `${name} stays unchanged`,
    removeKey: (target, key) => `the entry for ${key} is removed from ${target}`,
    keepKeys: (target, keys) => `${target} keeps only entries with keys in ${keys}`,
    keepValues: (target, values) => `${target} keeps only entries with values in ${values}`,
    addTo: (target, v) => `${v} is added to ${target}`,
    removeFrom: (target, v) => `${v} is removed from ${target}`,
    addEntries: (target, v) => `adds new entries ${v} to ${target}`,
    upsertEntries: (target, v) => `adds or updates ${v} in ${target}`,
    clearPointing: (target, v) => `every entry with value ${v} is cleared from ${target}`,
    increase: (target, v) => `${target} increases by ${v}`,
    decrease: (target, v) => `${target} decreases by ${v}`,
    disjoint: (a, b) => `${a} and ${b} have no overlap`,
    isEmpty: (l) => `${l} is empty`,
    isNotEmpty: (l) => `${l} is not empty`,
    equals: (l, r) => `${l} equals ${r}`,
    notEquals: (l, r) => `${l} does not equal ${r}`,
    lessThan: (l, r) => `${l} is less than ${r}`,
    atMost: (l, r) => `${l} is at most ${r}`,
    greaterThan: (l, r) => `${l} is greater than ${r}`,
    atLeast: (l, r) => `${l} is at least ${r}`,
    forall: (binder, domain, body) => `for every ${binder} in ${domain}: ${body}`,
    exists: (binder, domain, body) => `for at least one ${binder} in ${domain}: ${body}`,
    ifThen: (c, t, e) => `if ${c}, then ${t}; otherwise ${e}`,
    letDef: (name, value) => `${name} as ${value}`,
    letJoin: ", ",
    letBody: (defs, body) => `taking ${defs}, then ${body}`,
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
    case "map": return t.mapOf(inner(type.from), inner(type.to));
    case "inmap": return t.inmapOf(inner(type.from), inner(type.to));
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
    case "bool": return value.text === "true" ? t.trueText : value.text === "false" ? t.falseText : value.text;
    case "token": case "other": return value.text;
    case "nil": return t.nil;
    case "set": return value.items.length === 0 ? t.empty : value.items.map(inner).sort().join(t.valueSetJoin);
    case "seq": return value.items.length === 0 ? t.empty : `[${value.items.map(inner).join(t.valueSeqJoin)}]`;
    case "tuple": return `(${value.items.map(inner).join(", ")})`;
    case "map": return value.entries.length === 0 ? t.empty : value.entries.map(([k, v]) => `${inner(k)} → ${inner(v)}`).sort().join(t.valueMapJoin);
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
  const scalarLabel = (raw: string): string => {
    const trimmed = raw.trim();
    if (trimmed === "true") return t.trueText;
    if (trimmed === "false") return t.falseText;
    if (trimmed === "nil") return t.nil;
    return glossary.quotes.get(trimmed) ?? trimmed;
  };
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
  if (eq) return t.factIs(eq[1]!, scalarLabel(eq[2]!));
  const neq = /^([A-Za-z_][A-Za-z0-9_]*)\s*[≠!=]+\s*(.+)$/.exec(fact.trim());
  if (neq) return t.factIsNot(neq[1]!, scalarLabel(neq[2]!));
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
      const exprText = term(e.expr);
      if (e.pred === null) return t.setCompAll(domText, exprText);
      return t.setCompWhere(domText, renderSentence(t, e.pred, env), exprText);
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
      if (e.op === "card" && e.expr.kind === "unary" && e.expr.op === "dom") {
        return t.entryCount(term(e.expr.expr));
      }
      const inner = term(e.expr);
      switch (e.op) {
        case "dom": case "rng": case "card": case "len": case "elems": case "inds": case "hd": case "tl": case "dunion": case "dinter": case "merge":
          return t.unary[e.op](inner);
        case "not": return t.notSentence(renderSentence(t, e.expr, env));
        default: return `${e.op}(${inner})`;
      }
    }
    case "binary": {
      switch (e.op) {
        case "mod": return t.mod(term(e.left), term(e.right));
        case "rem": return t.rem(term(e.left), term(e.right));
        case "div": return t.div(term(e.left), term(e.right));
        case "union": return t.setUnionExpr(term(e.left), term(e.right));
        case "inter": return t.setInterExpr(term(e.left), term(e.right));
        case "\\": return t.setDiffExpr(term(e.left), term(e.right));
        case "munion": return t.mapMunionExpr(term(e.left), term(e.right));
        case "++": return t.mapOverrideExpr(term(e.left), term(e.right));
        case "<-:": return t.domSubExpr(term(e.left), term(e.right));
        case ":->": return t.rngSubExpr(term(e.left), term(e.right));
        case "<:": return t.domResExpr(term(e.left), term(e.right));
        case ":>": return t.rngResExpr(term(e.left), term(e.right));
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
      if (op === "psubset") return t.psubset(term(left), term(right));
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
        if (left.kind === "id" && !left.old && right.kind === "binary" && right.right.kind === "id" && right.right.old && sameId(left, right.right)) {
          const target = resolveName(t, left.name, env);
          if (right.op === "<-:") return t.removeKey(target, term(right.left));
          if (right.op === "<:") return t.keepKeys(target, term(right.left));
        }
        if (left.kind === "id" && !left.old && right.kind === "binary" && right.left.kind === "id" && right.left.old && sameId(left, right.left)) {
          const target = resolveName(t, left.name, env);
          if (right.op === "union") return t.addTo(target, term(right.right));
          if (right.op === "\\") return t.removeFrom(target, term(right.right));
          if (right.op === "munion") return t.addEntries(target, term(right.right));
          if (right.op === "++") return t.upsertEntries(target, term(right.right));
          if (right.op === ":->") return t.clearPointing(target, term(right.right));
          if (right.op === ":>") return t.keepValues(target, term(right.right));
          if (right.op === "<-:") return t.removeKey(target, term(right.right));
          if (right.op === "+") return t.increase(target, term(right.right));
          if (right.op === "-") return t.decrease(target, term(right.right));
        }
        if (left.kind === "binary" && left.op === "inter" && isEmptyCollection(right)) {
          return t.disjoint(term(left.left), term(left.right));
        }
        if (isEmptyCollection(right)) return t.isEmpty(term(left));
        if (isEmptyCollection(left)) return t.isEmpty(term(right));
        return t.equals(term(left), term(right));
      }
      if (op === "<>") {
        if (isEmptyCollection(right)) return t.isNotEmpty(term(left));
        if (isEmptyCollection(left)) return t.isNotEmpty(term(right));
        return t.notEquals(term(left), term(right));
      }
      if (op === "<") return t.lessThan(term(left), term(right));
      if (op === "<=") return t.atMost(term(left), term(right));
      if (op === ">") return t.greaterThan(term(left), term(right));
      if (op === ">=") return t.atLeast(term(left), term(right));
      if (op === "mod") return t.mod(term(left), term(right));
      if (op === "rem") return t.rem(term(left), term(right));
      if (op === "div") return t.div(term(left), term(right));
      if (op === "union") return t.setUnionExpr(term(left), term(right));
      if (op === "inter") return t.setInterExpr(term(left), term(right));
      if (op === "\\") return t.setDiffExpr(term(left), term(right));
      if (op === "munion") return t.mapMunionExpr(term(left), term(right));
      if (op === "++") return t.mapOverrideExpr(term(left), term(right));
      if (op === "<-:") return t.domSubExpr(term(left), term(right));
      if (op === ":->") return t.rngSubExpr(term(left), term(right));
      if (op === "<:") return t.domResExpr(term(left), term(right));
      if (op === ":>") return t.rngResExpr(term(left), term(right));
      return `${term(left)} ${op} ${term(right)}`;
    }
    case "quant": {
      const binder = e.binders.join(t.binderJoin);
      if (e.q === "forall") return t.forall(binder, term(e.domain), sentence(e.body));
      return t.exists(binder, term(e.domain), sentence(e.body));
    }
    case "if": return t.ifThen(sentence(e.cond), sentence(e.thenExpr), sentence(e.elseExpr));
    case "let": return t.letBody(e.bindings.map(([name, val]) => t.letDef(name, term(val))).join(t.letJoin), sentence(e.body));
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
