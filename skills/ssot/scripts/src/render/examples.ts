import type { ExampleCase, ExampleFunction, ExampleModule, ExampleOperation, ExampleOutcome, ExampleResultShape, ExampleShape, ExampleSkip, ExampleValue, ExampleWriteKind } from "../compile/vdm";
import { assertNever } from "../diag";
import type { Locale } from "../locale";
import type { WorkbenchExampleCoverage } from "../viewer/types";

/** 一个字段格：调用前的值，或调用前 → 调用后；changed 时这一格被这次调用改写。 */
export interface ExampleCell {
  readonly text: string;
  readonly changed: boolean;
}

/** 一个允许的结果：返回值与每个字段列的格。 */
export interface ExampleResultRow {
  readonly result: string;
  readonly cells: readonly ExampleCell[];
}

/** 一类情况：区分它的条件、最小的那次调用、契约允许的全部结果。 */
export interface ExampleCaseRow {
  readonly when: string;
  readonly call: string;
  readonly results: readonly ExampleResultRow[];
  readonly note: string | null;
}

/** 一条 pre、post 或 inv 合取项，以及它对应的例子（找不到时为 null）与补充说明。 */
export interface ExampleClauseRow {
  readonly clause: string;
  readonly example: string | null;
  readonly note: string | null;
}

export type ExamplePort =
  | { readonly kind: "skipped"; readonly name: string; readonly reason: string }
  | {
      readonly kind: "port";
      readonly name: string;
      readonly signature: string;
      readonly comment: string;
      readonly access: string;
      readonly columns: readonly string[];
      readonly cases: readonly ExampleCaseRow[];
      readonly hiddenCases: number;
      readonly refusals: readonly ExampleClauseRow[];
      readonly wrongs: readonly ExampleClauseRow[];
      readonly complete: boolean;
    };

export type ExamplesKind = "contract" | "theory";

type OtherVerb = "fails" | "excludes";
type Sign = "zero" | "positive" | "negative";
type Collection = "set" | "seq" | "map";

interface ExamplesText {
  readonly theoryAllowed: (shown: number, more: number, exhaustive: boolean) => string;
  readonly incomplete: string;
  readonly unrestricted: string;
  readonly erroredNote: (count: number, call: string) => string;
  readonly unrestrictedButErrored: (note: string) => string;
  readonly situation: (call: string, shown: readonly string[], hasFields: boolean) => string;
  readonly extra: (field: string, items: string) => string;
  readonly missing: (field: string, items: string) => string;
  readonly isInstead: (subject: string, wrong: string, allowed: string) => string;
  readonly returnsInstead: (wrong: string, allowed: string, fresh: boolean) => string;
  readonly partsJoin: string;
  readonly alternativesJoin: string;
  readonly others: (clauses: readonly number[], verb: OtherVerb) => string;
  readonly sign: Readonly<Record<Sign, string>>;
  readonly sameAs: (name: string) => string;
  readonly freshNoun: (fresh: boolean) => string;
  readonly collectionNoun: (empty: boolean, collection: Collection) => string;
  readonly resultEquals: (name: string) => string;
  readonly resultFresh: (fresh: boolean) => string;
  readonly resultIs: (noun: string) => string;
  readonly fieldChange: (field: string, write: ExampleWriteKind) => string;
  readonly noAllowed: string;
  readonly shapeJoin: string;
  readonly shapeTimes: (text: string, times: number) => string;
  readonly shapeOr: string;
  readonly factsJoin: string;
  readonly factShape: (facts: string, shape: string) => string;
  readonly reads: (fields: readonly string[]) => string;
  readonly writes: (fields: readonly string[]) => string;
  readonly anyPre: string;
  readonly freshResult: (text: string) => string;
  readonly unchangedCell: (before: string) => string;
  readonly noOutcome: (kind: ExamplesKind) => string;
  readonly contractAllowed: (count: number) => string;
  readonly freshNote: string;
  readonly noteJoin: string;
  readonly refusalAlways: string;
  readonly wrongNone: string;
  readonly wrongExample: (situation: string, wrong: string) => string;
  readonly invNone: string;
  readonly invJoin: string;
  readonly skip: (skip: ExampleSkip) => string;
}

const spaced = (left: string, right: string): string =>
  /[\x21-\x7e]$/.test(left) || /^[\x21-\x7e]/.test(right) ? `${left} ${right}` : `${left}${right}`;

const ZH_COLLECTION: Readonly<Record<Collection, string>> = { set: "集合", seq: "序列", map: "映射" };
const ZH_WRITE: Readonly<Record<ExampleWriteKind, string>> = { same: "不变", grew: "增加", shrank: "减少", both: "有增有减", changed: "被改写" };
const EN_COLLECTION: Readonly<Record<Collection, string>> = { set: "set", seq: "list", map: "map" };
const EN_WRITE: Readonly<Record<ExampleWriteKind, string>> = { same: "stays unchanged", grew: "grows", shrank: "shrinks", both: "both gains and loses entries", changed: "changes" };

const TEXT: { readonly [L in Locale]: ExamplesText } = {
  zh: {
    theoryAllowed: (shown, more, exhaustive) => `${exhaustive ? "" : "在例子范围内，"}规格允许以上 ${shown} 种结果任选其一${more > 0 ? `，另有 ${more} 种没有列出` : ""}，规格不规定选哪个`,
    incomplete: "例子不完整：输入或结果的枚举达到了上限，以上只是上限之内的例子",
    unrestricted: "无前置限制：任何输入均可调用。",
    erroredNote: (count, call) => `例子范围内有 ${count} 个输入求值出错，例如 ${call}`,
    unrestrictedButErrored: (note) => `无前置限制，但${note}。`,
    situation: (call, shown, hasFields) => `${call}${shown.length > 0 ? `，${shown.join("，")}` : hasFields ? "，状态为空" : ""}`,
    extra: (field, items) => `${field} 多了 ${items}`,
    missing: (field, items) => `${field} 少了 ${items}`,
    isInstead: (subject, wrong, allowed) => `${subject} 是 ${wrong} 而不是 ${allowed}`,
    returnsInstead: (wrong, allowed, fresh) => `返回 ${wrong} 而不是 ${allowed}${fresh ? "（新）" : ""}`,
    partsJoin: "，",
    alternativesJoin: "；或者 ",
    others: (clauses, verb) => `${clauses.map((n) => `第 ${n} 条`).join("、")}${verb === "fails" ? "也不成立" : "也排除它"}`,
    sign: { zero: "0", positive: "正数", negative: "负数" },
    sameAs: (name) => spaced("与", `${name} 相同`),
    freshNoun: (fresh) => fresh ? "新身份" : "已有身份",
    collectionNoun: (empty, collection) => `${empty ? "空" : "非空"}${ZH_COLLECTION[collection]}`,
    resultEquals: (name) => spaced("结果等于", name),
    resultFresh: (fresh) => fresh ? "结果含新身份" : "结果不含新身份",
    resultIs: (noun) => spaced("结果为", noun),
    fieldChange: (field, write) => spaced(field, ZH_WRITE[write]),
    noAllowed: "例子范围内没有允许的结果",
    shapeJoin: "，",
    shapeTimes: (text, times) => `${text}（${times} 种）`,
    shapeOr: "；或",
    factsJoin: "，",
    factShape: (facts, shape) => `${facts}，${shape}`,
    reads: (fields) => `读 ${fields.join("、")}`,
    writes: (fields) => `写 ${fields.join("、")}`,
    anyPre: "满足 pre 的任何调用",
    freshResult: (text) => `${text}（新）`,
    unchangedCell: (before) => `${before} （不变）`,
    noOutcome: (kind) => `在例子范围内找不到${kind === "theory" ? "规格" : "契约"}允许的结果`,
    contractAllowed: (count) => `契约允许以上 ${count} 种结果中的任何一种，不规定选哪个`,
    freshNote: "（新）表示调用前没有的身份；换成别的新身份也同样允许",
    noteJoin: "；",
    refusalAlways: "不变式与前面各条成立时，这一条在例子范围内总成立",
    wrongNone: "在例子范围内找不到只被这一条排除的结果",
    wrongExample: (situation, wrong) => `${situation}：${wrong}`,
    invNone: "在例子范围内找不到违反它的状态",
    invJoin: "，",
    skip: (skip) => {
      switch (skip.kind) {
        case "recursiveType": return "递归类型不能枚举例子";
        case "unenumerableType": return `类型 ${skip.type} 不能枚举例子`;
        case "polymorphic": return "多态函数不能枚举例子";
        case "curried": return "柯里化函数不能枚举例子";
        case "notYetSpecified": return "函数体尚未规定（is not yet specified），没有可计算的结果";
        case "other": return skip.text;
        default: return assertNever(skip);
      }
    },
  },
  en: {
    theoryAllowed: (shown, more, exhaustive) => `${exhaustive ? "The spec allows" : "Within the example range, the spec allows"} any one of the ${shown} results above${more > 0 ? ` (${more} more not listed)` : ""}; it does not specify which`,
    incomplete: "Examples incomplete: enumerating inputs or results hit the limit, so only examples within the limit are shown",
    unrestricted: "No precondition: any input may be used to call it.",
    erroredNote: (count, call) => `${count === 1 ? "1 input" : `${count} inputs`} in the example range failed to evaluate, e.g. ${call}`,
    unrestrictedButErrored: (note) => `No precondition, but ${note}.`,
    situation: (call, shown, hasFields) => `${call}${shown.length > 0 ? `, ${shown.join(", ")}` : hasFields ? ", with an empty state" : ""}`,
    extra: (field, items) => `${field} has extra ${items}`,
    missing: (field, items) => `${field} is missing ${items}`,
    isInstead: (subject, wrong, allowed) => `${subject} is ${wrong} instead of ${allowed}`,
    returnsInstead: (wrong, allowed, fresh) => `returns ${wrong} instead of ${allowed}${fresh ? " (new)" : ""}`,
    partsJoin: ", ",
    alternativesJoin: "; or ",
    others: (clauses, verb) => clauses.length === 1
      ? `Clause ${clauses[0]} also ${verb === "fails" ? "fails" : "excludes it"}`
      : `Clauses ${clauses.join(", ")} also ${verb === "fails" ? "fail" : "exclude it"}`,
    sign: { zero: "0", positive: "positive", negative: "negative" },
    sameAs: (name) => `the same as ${name}`,
    freshNoun: (fresh) => fresh ? "a new identity" : "an existing identity",
    collectionNoun: (empty, collection) => `${empty ? "an empty" : "a non-empty"} ${EN_COLLECTION[collection]}`,
    resultEquals: (name) => `result equals ${name}`,
    resultFresh: (fresh) => fresh ? "result contains a new identity" : "result contains no new identity",
    resultIs: (noun) => `result is ${noun}`,
    fieldChange: (field, write) => `${field} ${EN_WRITE[write]}`,
    noAllowed: "no allowed result within the example range",
    shapeJoin: ", ",
    shapeTimes: (text, times) => `${text} (${times} variants)`,
    shapeOr: "; or ",
    factsJoin: ", ",
    factShape: (facts, shape) => `${facts}, ${shape}`,
    reads: (fields) => `reads ${fields.join(", ")}`,
    writes: (fields) => `writes ${fields.join(", ")}`,
    anyPre: "any call that satisfies pre",
    freshResult: (text) => `${text} (new)`,
    unchangedCell: (before) => `${before} (unchanged)`,
    noOutcome: (kind) => `No result allowed by the ${kind === "theory" ? "spec" : "contract"} within the example range`,
    contractAllowed: (count) => `The contract allows any one of the ${count} results above, without specifying which`,
    freshNote: "(new) marks an identity that did not exist before the call; any other new identity is allowed as well",
    noteJoin: "; ",
    refusalAlways: "Whenever the invariant and the earlier clauses hold, this clause always holds within the example range",
    wrongNone: "No result within the example range is excluded by this clause alone",
    wrongExample: (situation, wrong) => `${situation}: ${wrong}`,
    invNone: "No state within the example range violates it",
    invJoin: ", ",
    skip: (skip) => {
      switch (skip.kind) {
        case "recursiveType": return "Recursive types cannot be enumerated into examples";
        case "unenumerableType": return `Type ${skip.type} cannot be enumerated into examples`;
        case "polymorphic": return "Polymorphic functions cannot be enumerated into examples";
        case "curried": return "Curried functions cannot be enumerated into examples";
        case "notYetSpecified": return "The function body is still “is not yet specified”, so there is no result to compute";
        case "other": return skip.text;
        default: return assertNever(skip);
      }
    },
  },
};

export function exampleSkipText(locale: Locale, skip: ExampleSkip): string {
  return TEXT[locale].skip(skip);
}

export function theoryAllowedNote(locale: Locale, shown: number, more: number, exhaustive: boolean): string {
  return TEXT[locale].theoryAllowed(shown, more, exhaustive);
}

export interface ExampleErroredCall {
  readonly count: number;
  readonly call: string;
}

export function coverageOf(locale: Locale, complete: boolean, errored: ExampleErroredCall | null): WorkbenchExampleCoverage {
  const t = TEXT[locale];
  const incomplete = complete ? null : t.incomplete;
  if (errored === null) return { incomplete, errored: null, unrestricted: t.unrestricted };
  const note = t.erroredNote(errored.count, errored.call);
  return { incomplete, errored: note, unrestricted: t.unrestrictedButErrored(note) };
}

export interface ExamplesDiagram {
  readonly kind: ExamplesKind;
  readonly module: string;
  readonly element: string;
  readonly skipped: string | null;
  readonly ports: readonly ExamplePort[];
  readonly state: { readonly comment: string; readonly inv: readonly ExampleClauseRow[] } | null;
}

export const quoteLabel = (name: string, translation: string | undefined): string => translation ?? `<${name}>`;

export function exampleText(value: ExampleValue): string {
  switch (value.kind) {
    case "quote": return quoteLabel(value.text, undefined);
    case "token": case "bool": case "nil": case "other": return value.text;
    case "set": return value.items.length === 0 ? "∅" : `{${value.items.map(exampleText).sort().join(", ")}}`;
    case "seq": return `[${value.items.map(exampleText).join(", ")}]`;
    case "tuple": return `(${value.items.map(exampleText).join(", ")})`;
    case "map": return value.entries.length === 0 ? "∅" : `{${value.entries.map(([k, v]) => `${exampleText(k)}↦${exampleText(v)}`).sort().join(", ")}}`;
    case "record": return `${value.name}(${value.fields.map((f) => `${f.name} = ${exampleText(f.value)}`).join(", ")})`;
    default: return assertNever(value);
  }
}

export function sameExampleValue(a: ExampleValue, b: ExampleValue): boolean {
  switch (a.kind) {
    case "token": case "quote": case "bool": case "nil": case "other": return b.kind === a.kind && b.text === a.text;
    case "set": return b.kind === "set" && a.items.every((x) => b.items.some((y) => sameExampleValue(x, y))) && b.items.every((y) => a.items.some((x) => sameExampleValue(x, y)));
    case "seq": case "tuple": return b.kind === a.kind && a.items.length === b.items.length && a.items.every((x, i) => sameExampleValue(x, b.items[i]!));
    case "map": return b.kind === "map" && a.entries.every(([k, v]) => hasEntry(b.entries, k, v)) && b.entries.every(([k, v]) => hasEntry(a.entries, k, v));
    case "record": return b.kind === "record" && a.name === b.name && a.fields.length === b.fields.length && a.fields.every((f, i) => f.name === b.fields[i]!.name && sameExampleValue(f.value, b.fields[i]!.value));
    default: return assertNever(a);
  }
}

const hasEntry = (entries: readonly (readonly [ExampleValue, ExampleValue])[], key: ExampleValue, value: ExampleValue): boolean =>
  entries.some(([k, v]) => sameExampleValue(k, key) && sameExampleValue(v, value));

export const isEmptyExample = (value: ExampleValue): boolean =>
  (value.kind === "set" || value.kind === "seq") ? value.items.length === 0 : value.kind === "map" ? value.entries.length === 0 : false;

const mentions = (text: string, name: string): boolean => new RegExp(`(?<![\\w\`'])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w'])`).test(text);

/** 一次调用连同读到的状态：只列条件提到的字段和非空字段，全空时写“状态为空”。 */
function situation(t: ExamplesText, op: string, args: readonly ExampleValue[], fields: readonly string[], before: readonly ExampleValue[], clause: string): string {
  const shown = fields.flatMap((f, i) => mentions(clause, f) || !isEmptyExample(before[i]!) ? [`${f} = ${exampleText(before[i]!)}`] : []);
  return t.situation(`${op}(${args.map(exampleText).join(", ")})`, shown, fields.length > 0);
}

/** 两个值的差：集合与映射按元素说多了什么、少了什么、哪一项不同，其余值整体比较。 */
function difference(t: ExamplesText, field: string, allowed: ExampleValue, wrong: ExampleValue): string[] {
  if (sameExampleValue(allowed, wrong)) return [];
  switch (allowed.kind) {
    case "set": {
      if (wrong.kind !== "set") break;
      const extra = wrong.items.filter((x) => !allowed.items.some((y) => sameExampleValue(x, y))).map(exampleText);
      const missing = allowed.items.filter((x) => !wrong.items.some((y) => sameExampleValue(x, y))).map(exampleText);
      return [...(extra.length > 0 ? [t.extra(field, extra.join(", "))] : []), ...(missing.length > 0 ? [t.missing(field, missing.join(", "))] : [])];
    }
    case "map": {
      if (wrong.kind !== "map") break;
      const find = (entries: typeof allowed.entries, key: ExampleValue) => entries.find(([k]) => sameExampleValue(k, key));
      const entryText = ([k, v]: readonly [ExampleValue, ExampleValue]): string => `${exampleText(k)}↦${exampleText(v)}`;
      const extra = wrong.entries.filter(([k]) => find(allowed.entries, k) === undefined).map(entryText);
      const missing = allowed.entries.filter(([k]) => find(wrong.entries, k) === undefined).map(entryText);
      const changed = wrong.entries.flatMap(([k, v]) => {
        const match = find(allowed.entries, k);
        return match !== undefined && !sameExampleValue(match[1], v) ? [t.isInstead(`${field}(${exampleText(k)})`, exampleText(v), exampleText(match[1]))] : [];
      });
      return [...(extra.length > 0 ? [t.extra(field, extra.join(", "))] : []), ...(missing.length > 0 ? [t.missing(field, missing.join(", "))] : []), ...changed];
    }
    case "seq": case "tuple": case "record": case "token": case "quote": case "bool": case "nil": case "other": break;
    default: return assertNever(allowed);
  }
  return [t.isInstead(field, exampleText(wrong), exampleText(allowed))];
}

/** 错误结果与一个允许结果的差；离它同样近的允许结果有几个，就用“或者”并列几种说法。 */
function wrongText(t: ExamplesText, writes: readonly string[], allowed: readonly ExampleOutcome[], wrong: ExampleOutcome): string {
  return allowed.map((a) => {
    const parts: string[] = [];
    if (a.result !== null && wrong.result !== null && !sameExampleValue(a.result, wrong.result))
      parts.push(t.returnsInstead(exampleText(wrong.result), exampleText(a.result), a.fresh && a.result.kind === "token"));
    writes.forEach((f, i) => parts.push(...difference(t, f, a.after[i]!, wrong.after[i]!)));
    return parts.join(t.partsJoin);
  }).join(t.alternativesJoin);
}

const others = (t: ExamplesText, alsoFalse: readonly number[], verb: OtherVerb): string | null =>
  alsoFalse.length === 0 ? null : t.others(alsoFalse.map((i) => i + 1), verb);

export interface CaseWording {
  readonly fact: (fact: string) => string;
  readonly value: (value: ExampleValue) => string;
  readonly field: (name: string) => string;
  readonly any: string;
}

function shapeNoun(t: ExamplesText, s: ExampleResultShape, w: CaseWording): string {
  switch (s.kind) {
    case "param": return t.sameAs(s.name);
    case "sign": return t.sign[s.sign];
    case "quote": return w.value({ kind: "quote", text: s.value });
    case "bool": return w.value({ kind: "bool", text: String(s.value) });
    case "nil": return w.value({ kind: "nil", text: "nil" });
    case "fresh": return t.freshNoun(s.fresh);
    case "collection": return t.collectionNoun(s.empty, s.collection);
    case "tuple": return `(${s.items.map((x) => shapeNoun(t, x, w)).join(", ")})`;
    case "record": return `${s.name}(${s.fields.map((x) => shapeNoun(t, x, w)).join(", ")})`;
    case "other": return s.text;
    default: return assertNever(s);
  }
}

function resultShapeText(t: ExamplesText, s: ExampleResultShape, w: CaseWording): string {
  switch (s.kind) {
    case "param": return t.resultEquals(s.name);
    case "fresh": return t.resultFresh(s.fresh);
    case "sign": case "quote": case "bool": case "nil": case "collection": case "tuple": case "record": case "other": return t.resultIs(shapeNoun(t, s, w));
    default: return assertNever(s);
  }
}

function shapeText(t: ExamplesText, shapes: readonly ExampleShape[], writes: readonly string[], w: CaseWording): string {
  if (shapes.length === 0) return t.noAllowed;
  const texts = shapes.map((s) => [...(s.result === null ? [] : [resultShapeText(t, s.result, w)]), ...s.writes.map((k, i) => t.fieldChange(w.field(writes[i]!), k))].join(t.shapeJoin));
  return [...new Set(texts)].map((text) => {
    const times = texts.filter((x) => x === text).length;
    return times > 1 ? t.shapeTimes(text, times) : text;
  }).join(t.shapeOr);
}

export function caseLabels(locale: Locale, op: { readonly cases: readonly ExampleCase[]; readonly writes: readonly string[] }, w: CaseWording): readonly string[] {
  const t = TEXT[locale];
  const facts = op.cases.map((c) => c.facts.map(w.fact).join(t.factsJoin));
  if (op.cases.length === 1) return [facts[0] || w.any];
  return op.cases.map((c, i) => {
    const f = facts[i]!;
    if (f !== "" && facts.filter((x) => x === f).length === 1) return f;
    const shape = shapeText(t, c.shape, op.writes, w);
    return f === "" ? shape : t.factShape(f, shape);
  });
}

function port(locale: Locale, op: ExampleOperation | ExampleFunction, kind: ExamplesKind): ExamplePort {
  const t = TEXT[locale];
  if (op.skipped !== null) return { kind: "skipped", name: op.name, reason: t.skip(op.skipped) };
  const writes = new Set(op.writes);
  const reads = op.fields.filter((f) => !writes.has(f));
  const access = [reads.length > 0 ? t.reads(reads) : "", op.writes.length > 0 ? t.writes(op.writes) : ""].filter((s) => s !== "").join(" · ");
  const signature = `${op.name}(${op.params.join(", ")})${op.result === null ? "" : ` → ${op.result}`}`;
  const whens = caseLabels(locale, op, { fact: (f) => f, value: exampleText, field: (f) => f, any: t.anyPre });
  const cases = op.cases.map((c, ci): ExampleCaseRow => ({
    when: whens[ci]!,
    call: `${op.name}(${c.args.map(exampleText).join(", ")})`,
    results: c.outcomes.map((o) => ({
      result: o.result === null ? "" : o.fresh && o.result.kind === "token" ? t.freshResult(exampleText(o.result)) : exampleText(o.result),
      cells: op.fields.map((f, i) => {
        const before = exampleText(c.before[i]!), w = op.writes.indexOf(f);
        if (w < 0) return { text: before, changed: false };
        const after = exampleText(o.after[w]!);
        return sameExampleValue(c.before[i]!, o.after[w]!) ? { text: t.unchangedCell(before), changed: false } : { text: `${before} → ${after}`, changed: true };
      }),
    })),
    note: c.outcomes.length === 0
      ? t.noOutcome(kind)
      : [c.outcomes.length + c.more > 1 ? (kind === "theory" ? t.theoryAllowed(c.outcomes.length, c.more, "resultExhaustive" in op ? op.resultExhaustive : true) : t.contractAllowed(c.outcomes.length + c.more)) : "", c.outcomes.some((o) => o.fresh) ? t.freshNote : ""].filter((s) => s !== "").join(t.noteJoin) || null,
  }));
  const refusals = op.refusals.map((r): ExampleClauseRow => {
    const clause = op.pre[r.conjunct]!;
    return r.args === null
      ? { clause, example: null, note: t.refusalAlways }
      : { clause, example: situation(t, op.name, r.args, op.fields, r.before, clause), note: others(t, r.alsoFalse, "fails") };
  });
  const wrongs = op.wrongs.map((w): ExampleClauseRow => {
    const clause = op.post[w.conjunct]!;
    return w.args === null
      ? { clause, example: null, note: t.wrongNone }
      : { clause, example: t.wrongExample(situation(t, op.name, w.args, op.fields, w.before, clause), wrongText(t, op.writes, w.allowed, w.wrong)), note: others(t, w.alsoFalse, "excludes") };
  });
  return { kind: "port", name: op.name, signature, comment: op.comment, access, columns: op.fields, cases, hiddenCases: Math.max(0, op.groups - op.cases.length), refusals, wrongs, complete: op.limits.length === 0 };
}

export function projectExamples(locale: Locale, module: ExampleModule, kind: ExamplesKind = "contract"): ExamplesDiagram {
  const t = TEXT[locale];
  if (kind === "theory") return { kind, module: module.name, element: module.name, skipped: null, ports: module.functions.map((f) => port(locale, f, kind)), state: null };
  const element = module.name.replaceAll("_", ".");
  if (module.skipped !== null) return { kind, module: module.name, element, skipped: t.skip(module.skipped), ports: [], state: null };
  const inv = module.inv.map((c): ExampleClauseRow => {
    const state = c.state;
    return state === null
      ? { clause: c.text, example: null, note: t.invNone }
      : { clause: c.text, example: module.fields.flatMap((f, i) => mentions(c.text, f) || !isEmptyExample(state[i]!) ? [`${f} = ${exampleText(state[i]!)}`] : []).join(t.invJoin), note: others(t, c.alsoFalse, "fails") };
  });
  return {
    kind, module: module.name, element, skipped: null,
    ports: module.operations.map((op) => port(locale, op, kind)),
    state: module.inv.length === 0 ? null : { comment: module.stateComment ?? "", inv },
  };
}
