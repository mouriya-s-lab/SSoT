import type { ExampleCase, ExampleFunction, ExampleModule, ExampleOperation, ExampleOutcome, ExampleResultShape, ExampleShape, ExampleValue, ExampleWriteKind } from "../compile/vdm";
import { assertNever } from "../diag";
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

export const theoryAllowedNote = (shown: number, more: number, exhaustive: boolean): string =>
  `${exhaustive ? "" : "在例子范围内，"}规格允许以上 ${shown} 种结果任选其一${more > 0 ? `，另有 ${more} 种没有列出` : ""}，规格不规定选哪个`;

export interface ExampleErroredCall {
  readonly count: number;
  readonly call: string;
}

export function coverageOf(complete: boolean, errored: ExampleErroredCall | null): WorkbenchExampleCoverage {
  const incomplete = complete ? null : "例子不完整：输入或结果的枚举达到了上限，以上只是上限之内的例子";
  if (errored === null) return { incomplete, errored: null, unrestricted: "无前置限制：任何输入均可调用。" };
  const note = `例子范围内有 ${errored.count} 个输入求值出错，例如 ${errored.call}`;
  return { incomplete, errored: note, unrestricted: `无前置限制，但${note}。` };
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
function situation(op: string, args: readonly ExampleValue[], fields: readonly string[], before: readonly ExampleValue[], clause: string): string {
  const shown = fields.flatMap((f, i) => mentions(clause, f) || !isEmptyExample(before[i]!) ? [`${f} = ${exampleText(before[i]!)}`] : []);
  return `${op}(${args.map(exampleText).join(", ")})${shown.length > 0 ? `，${shown.join("，")}` : fields.length > 0 ? "，状态为空" : ""}`;
}

/** 两个值的差：集合与映射按元素说多了什么、少了什么、哪一项不同，其余值整体比较。 */
function difference(field: string, allowed: ExampleValue, wrong: ExampleValue): string[] {
  if (sameExampleValue(allowed, wrong)) return [];
  switch (allowed.kind) {
    case "set": {
      if (wrong.kind !== "set") break;
      const extra = wrong.items.filter((x) => !allowed.items.some((y) => sameExampleValue(x, y))).map(exampleText);
      const missing = allowed.items.filter((x) => !wrong.items.some((y) => sameExampleValue(x, y))).map(exampleText);
      return [...(extra.length > 0 ? [`${field} 多了 ${extra.join(", ")}`] : []), ...(missing.length > 0 ? [`${field} 少了 ${missing.join(", ")}`] : [])];
    }
    case "map": {
      if (wrong.kind !== "map") break;
      const find = (entries: typeof allowed.entries, key: ExampleValue) => entries.find(([k]) => sameExampleValue(k, key));
      const entryText = ([k, v]: readonly [ExampleValue, ExampleValue]): string => `${exampleText(k)}↦${exampleText(v)}`;
      const extra = wrong.entries.filter(([k]) => find(allowed.entries, k) === undefined).map(entryText);
      const missing = allowed.entries.filter(([k]) => find(wrong.entries, k) === undefined).map(entryText);
      const changed = wrong.entries.flatMap(([k, v]) => {
        const match = find(allowed.entries, k);
        return match !== undefined && !sameExampleValue(match[1], v) ? [`${field}(${exampleText(k)}) 是 ${exampleText(v)} 而不是 ${exampleText(match[1])}`] : [];
      });
      return [...(extra.length > 0 ? [`${field} 多了 ${extra.join(", ")}`] : []), ...(missing.length > 0 ? [`${field} 少了 ${missing.join(", ")}`] : []), ...changed];
    }
    case "seq": case "tuple": case "record": case "token": case "quote": case "bool": case "nil": case "other": break;
    default: return assertNever(allowed);
  }
  return [`${field} 是 ${exampleText(wrong)} 而不是 ${exampleText(allowed)}`];
}

/** 错误结果与一个允许结果的差；离它同样近的允许结果有几个，就用“或者”并列几种说法。 */
function wrongText(writes: readonly string[], allowed: readonly ExampleOutcome[], wrong: ExampleOutcome): string {
  return allowed.map((a) => {
    const parts: string[] = [];
    if (a.result !== null && wrong.result !== null && !sameExampleValue(a.result, wrong.result))
      parts.push(`返回 ${exampleText(wrong.result)} 而不是 ${exampleText(a.result)}${a.fresh && a.result.kind === "token" ? "（新）" : ""}`);
    writes.forEach((f, i) => parts.push(...difference(f, a.after[i]!, wrong.after[i]!)));
    return parts.join("，");
  }).join("；或者 ");
}

const others = (alsoFalse: readonly number[], verb: string): string | null =>
  alsoFalse.length === 0 ? null : `${alsoFalse.map((i) => `第 ${i + 1} 条`).join("、")}${verb}`;

export interface CaseWording {
  readonly fact: (fact: string) => string;
  readonly value: (value: ExampleValue) => string;
  readonly field: (name: string) => string;
  readonly any: string;
}

const SIGN_TEXT: Readonly<Record<"zero" | "positive" | "negative", string>> = { zero: "0", positive: "正数", negative: "负数" };
const COLLECTION_TEXT: Readonly<Record<"set" | "seq" | "map", string>> = { set: "集合", seq: "序列", map: "映射" };
const WRITE_TEXT: Readonly<Record<ExampleWriteKind, string>> = { same: "不变", grew: "增加", shrank: "减少", both: "有增有减", changed: "被改写" };

const spaced = (left: string, right: string): string =>
  /[\x21-\x7e]$/.test(left) || /^[\x21-\x7e]/.test(right) ? `${left} ${right}` : `${left}${right}`;

function shapeNoun(s: ExampleResultShape, w: CaseWording): string {
  switch (s.kind) {
    case "param": return spaced("与", `${s.name} 相同`);
    case "sign": return SIGN_TEXT[s.sign];
    case "quote": return w.value({ kind: "quote", text: s.value });
    case "bool": return w.value({ kind: "bool", text: String(s.value) });
    case "nil": return w.value({ kind: "nil", text: "nil" });
    case "fresh": return s.fresh ? "新身份" : "已有身份";
    case "collection": return `${s.empty ? "空" : "非空"}${COLLECTION_TEXT[s.collection]}`;
    case "tuple": return `(${s.items.map((x) => shapeNoun(x, w)).join(", ")})`;
    case "record": return `${s.name}(${s.fields.map((x) => shapeNoun(x, w)).join(", ")})`;
    case "other": return s.text;
    default: return assertNever(s);
  }
}

function resultShapeText(s: ExampleResultShape, w: CaseWording): string {
  switch (s.kind) {
    case "param": return spaced("结果等于", s.name);
    case "fresh": return s.fresh ? "结果含新身份" : "结果不含新身份";
    case "sign": case "quote": case "bool": case "nil": case "collection": case "tuple": case "record": case "other": return spaced("结果为", shapeNoun(s, w));
    default: return assertNever(s);
  }
}

function shapeText(shapes: readonly ExampleShape[], writes: readonly string[], w: CaseWording): string {
  if (shapes.length === 0) return "例子范围内没有允许的结果";
  const texts = shapes.map((s) => [...(s.result === null ? [] : [resultShapeText(s.result, w)]), ...s.writes.map((k, i) => spaced(w.field(writes[i]!), WRITE_TEXT[k]))].join("，"));
  return [...new Set(texts)].map((t) => {
    const times = texts.filter((x) => x === t).length;
    return times > 1 ? `${t}（${times} 种）` : t;
  }).join("；或");
}

export function caseLabels(op: { readonly cases: readonly ExampleCase[]; readonly writes: readonly string[] }, w: CaseWording): readonly string[] {
  const facts = op.cases.map((c) => c.facts.map(w.fact).join("，"));
  if (op.cases.length === 1) return [facts[0] || w.any];
  return op.cases.map((c, i) => {
    const f = facts[i]!;
    if (f !== "" && facts.filter((x) => x === f).length === 1) return f;
    const shape = shapeText(c.shape, op.writes, w);
    return f === "" ? shape : `${f}，${shape}`;
  });
}

function port(op: ExampleOperation | ExampleFunction, kind: ExamplesKind): ExamplePort {
  if (op.skipped !== null) return { kind: "skipped", name: op.name, reason: op.skipped };
  const writes = new Set(op.writes);
  const reads = op.fields.filter((f) => !writes.has(f));
  const access = [reads.length > 0 ? `读 ${reads.join("、")}` : "", op.writes.length > 0 ? `写 ${op.writes.join("、")}` : ""].filter((s) => s !== "").join(" · ");
  const signature = `${op.name}(${op.params.join(", ")})${op.result === null ? "" : ` → ${op.result}`}`;
  const whens = caseLabels(op, { fact: (f) => f, value: exampleText, field: (f) => f, any: "满足 pre 的任何调用" });
  const cases = op.cases.map((c, ci): ExampleCaseRow => ({
    when: whens[ci]!,
    call: `${op.name}(${c.args.map(exampleText).join(", ")})`,
    results: c.outcomes.map((o) => ({
      result: o.result === null ? "" : `${exampleText(o.result)}${o.fresh && o.result.kind === "token" ? "（新）" : ""}`,
      cells: op.fields.map((f, i) => {
        const before = exampleText(c.before[i]!), w = op.writes.indexOf(f);
        if (w < 0) return { text: before, changed: false };
        const after = exampleText(o.after[w]!);
        return sameExampleValue(c.before[i]!, o.after[w]!) ? { text: `${before} （不变）`, changed: false } : { text: `${before} → ${after}`, changed: true };
      }),
    })),
    note: c.outcomes.length === 0
      ? `在例子范围内找不到${kind === "theory" ? "规格" : "契约"}允许的结果`
      : [c.outcomes.length + c.more > 1 ? (kind === "theory" ? theoryAllowedNote(c.outcomes.length, c.more, "resultExhaustive" in op ? op.resultExhaustive : true) : `契约允许以上 ${c.outcomes.length + c.more} 种结果中的任何一种，不规定选哪个`) : "", c.outcomes.some((o) => o.fresh) ? "（新）表示调用前没有的身份；换成别的新身份也同样允许" : ""].filter((s) => s !== "").join("；") || null,
  }));
  const refusals = op.refusals.map((r): ExampleClauseRow => {
    const clause = op.pre[r.conjunct]!;
    return r.args === null
      ? { clause, example: null, note: "不变式与前面各条成立时，这一条在例子范围内总成立" }
      : { clause, example: situation(op.name, r.args, op.fields, r.before, clause), note: others(r.alsoFalse, "也不成立") };
  });
  const wrongs = op.wrongs.map((w): ExampleClauseRow => {
    const clause = op.post[w.conjunct]!;
    return w.args === null
      ? { clause, example: null, note: "在例子范围内找不到只被这一条排除的结果" }
      : { clause, example: `${situation(op.name, w.args, op.fields, w.before, clause)}：${wrongText(op.writes, w.allowed, w.wrong)}`, note: others(w.alsoFalse, "也排除它") };
  });
  return { kind: "port", name: op.name, signature, comment: op.comment, access, columns: op.fields, cases, hiddenCases: Math.max(0, op.groups - op.cases.length), refusals, wrongs, complete: op.complete };
}

export function projectExamples(module: ExampleModule, kind: ExamplesKind = "contract"): ExamplesDiagram {
  if (kind === "theory") return { kind, module: module.name, element: module.name, skipped: null, ports: module.functions.map((f) => port(f, kind)), state: null };
  const element = module.name.replaceAll("_", ".");
  if (module.skipped !== null) return { kind, module: module.name, element, skipped: module.skipped, ports: [], state: null };
  const inv = module.inv.map((c): ExampleClauseRow => {
    const state = c.state;
    return state === null
      ? { clause: c.text, example: null, note: "在例子范围内找不到违反它的状态" }
      : { clause: c.text, example: module.fields.flatMap((f, i) => mentions(c.text, f) || !isEmptyExample(state[i]!) ? [`${f} = ${exampleText(state[i]!)}`] : []).join("，"), note: others(c.alsoFalse, "也不成立") };
  });
  return {
    kind, module: module.name, element, skipped: null,
    ports: module.operations.map((op) => port(op, kind)),
    state: module.inv.length === 0 ? null : { comment: module.stateComment ?? "", inv },
  };
}
