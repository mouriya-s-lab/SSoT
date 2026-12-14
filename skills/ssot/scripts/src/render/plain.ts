import type { ExampleOutcome, ExampleValue, VdmType } from "../compile/vdm";
import { assertNever } from "../diag";
import { isEmptyExample, quoteLabel, sameExampleValue } from "./examples";
import type { VdmGlossary } from "./glossary";

export interface PlainEnv {
  readonly glossary: VdmGlossary;
  readonly aliases: ReadonlyMap<string, string>;
  readonly resultName: string | null;
}

export function plainVdmType(type: VdmType, glossary: VdmGlossary): string {
  switch (type.kind) {
    case "nat": return "非负整数";
    case "nat1": return "正整数";
    case "int": return "整数";
    case "rat": case "real": return "数值";
    case "bool": return "布尔值";
    case "char": return "字符";
    case "token": return "唯一标识";
    case "void": return "无返回值";
    case "unknown": return "未知类型";
    case "parameter": return type.name;
    case "quote": return `「${glossary.quotes.get(type.value) ?? type.value}」`;
    case "ref": case "record": return glossary.types.get(type.name)?.title ?? type.name;
    case "seq": return `「${plainVdmType(type.element, glossary)}」列表`;
    case "seq1": return `非空「${plainVdmType(type.element, glossary)}」列表`;
    case "set": return `一组「${plainVdmType(type.element, glossary)}」`;
    case "set1": return `非空一组「${plainVdmType(type.element, glossary)}」`;
    case "map": case "inmap": return `「${plainVdmType(type.from, glossary)}」→「${plainVdmType(type.to, glossary)}」映射`;
    case "optional": return `可选「${plainVdmType(type.type, glossary)}」`;
    case "product": return type.types.map((t) => plainVdmType(t, glossary)).join("、");
    case "union": return type.types.map((t) => plainVdmType(t, glossary)).join(" 或 ");
    case "function": return `(${type.params.map((t) => plainVdmType(t, glossary)).join("、") || "无参数"}) → ${plainVdmType(type.result, glossary)}`;
    case "operation": return `(${type.params.map((t) => plainVdmType(t, glossary)).join("、") || "无参数"}) → ${plainVdmType(type.result, glossary)}`;
    default: return assertNever(type);
  }
}

export function plainExampleValue(value: ExampleValue, glossary: VdmGlossary): string {
  switch (value.kind) {
    case "quote": return quoteLabel(value.text, glossary.quotes.get(value.text));
    case "token": case "bool": case "other": return value.text;
    case "nil": return "无值";
    case "set": return value.items.length === 0 ? "空" : value.items.map((x) => plainExampleValue(x, glossary)).sort().join("、");
    case "seq": return value.items.length === 0 ? "空" : `[${value.items.map((x) => plainExampleValue(x, glossary)).join("、")}]`;
    case "tuple": return `(${value.items.map((x) => plainExampleValue(x, glossary)).join(", ")})`;
    case "map": return value.entries.length === 0 ? "空" : value.entries.map(([k, v]) => `${plainExampleValue(k, glossary)} ↦ ${plainExampleValue(v, glossary)}`).sort().join("，");
    case "record": return value.fields.map((f) => `${glossary.fields.get(f.name)?.title ?? f.name}=${plainExampleValue(f.value, glossary)}`).join("，");
    default: return assertNever(value);
  }
}

export function plainExampleSituation(opTitle: string, args: readonly ExampleValue[], fields: readonly string[], before: readonly ExampleValue[], glossary: VdmGlossary): string {
  const argsText = args.map((a) => plainExampleValue(a, glossary)).join(", ");
  const nonEmpty = fields.flatMap((f, i) => isEmptyExample(before[i]!) ? [] : [`${glossary.fields.get(f)?.title ?? f}为「${plainExampleValue(before[i]!, glossary)}」`]);
  const stateNote = nonEmpty.length > 0 ? `，当${nonEmpty.join("、")}时` : fields.length > 0 ? "，当状态为空时" : "";
  return `调用 ${opTitle}(${argsText})${stateNote}`;
}

export function plainWrongOutcome(writes: readonly string[], allowed: readonly ExampleOutcome[], wrong: ExampleOutcome, glossary: VdmGlossary): string {
  return allowed.map((a) => {
    const parts: string[] = [];
    if (a.result !== null && wrong.result !== null && !sameExampleValue(a.result, wrong.result))
      parts.push(`错误返回「${plainExampleValue(wrong.result, glossary)}」而非「${plainExampleValue(a.result, glossary)}」${a.fresh && a.result.kind === "token" ? "（新标识）" : ""}`);
    writes.forEach((f, i) => {
      if (sameExampleValue(a.after[i]!, wrong.after[i]!)) return;
      parts.push(`「${glossary.fields.get(f)?.title ?? f}」变成 ${plainExampleValue(wrong.after[i]!, glossary)} 而非 ${plainExampleValue(a.after[i]!, glossary)}`);
    });
    return parts.join("，");
  }).filter(Boolean).join("；或者 ");
}

export function plainExampleFact(fact: string, glossary: VdmGlossary): string {
  const fieldLabel = (raw: string): string => {
    const trimmed = raw.trim();
    const domMatch = /^dom\s+([A-Za-z_][A-Za-z0-9_]*)$/.exec(trimmed);
    if (domMatch) {
      const name = glossary.fields.get(domMatch[1]!)?.title ?? domMatch[1]!;
      return `「${name}」的键`;
    }
    const rngMatch = /^rng\s+([A-Za-z_][A-Za-z0-9_]*)$/.exec(trimmed);
    if (rngMatch) {
      const name = glossary.fields.get(rngMatch[1]!)?.title ?? rngMatch[1]!;
      return `「${name}」关联的对象`;
    }
    return `「${glossary.fields.get(trimmed)?.title ?? trimmed}」`;
  };
  const notIn = /^([A-Za-z_][A-Za-z0-9_]*)\s*∉\s*(.+)$/.exec(fact.trim());
  if (notIn) return `${notIn[1]} 不在${fieldLabel(notIn[2]!)}中`;
  const isIn = /^([A-Za-z_][A-Za-z0-9_]*)\s*∈\s*(.+)$/.exec(fact.trim());
  if (isIn) return `${isIn[1]} 已在${fieldLabel(isIn[2]!)}中`;
  const eq = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(fact.trim());
  if (eq) return `${eq[1]} 为 ${glossary.quotes.get(eq[2]!.trim()) ?? eq[2]!.trim()}`;
  const neq = /^([A-Za-z_][A-Za-z0-9_]*)\s*[≠!=]+\s*(.+)$/.exec(fact.trim());
  if (neq) return `${neq[1]} 不是 ${glossary.quotes.get(neq[2]!.trim()) ?? neq[2]!.trim()}`;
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
  | { readonly kind: "quant"; readonly q: "forall" | "exists"; readonly binder: string; readonly domain: VdmExpr; readonly body: VdmExpr }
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
    return { kind: "quant", q, binder: binders.join("、"), domain, body };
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

function resolveName(name: string, env: PlainEnv): string {
  const aliased = env.aliases.get(name) ?? name;
  const field = env.glossary.fields.get(aliased);
  if (field) return `「${field.title}」`;
  if (aliased === "true") return "真";
  if (aliased === "false") return "假";
  if (aliased === "nil") return "无值";
  if (env.resultName !== null && aliased === env.resultName) return "返回值";
  return aliased;
}

function sameId(a: VdmExpr, b: VdmExpr): boolean {
  return a.kind === "id" && b.kind === "id" && a.name === b.name;
}

function isEmptyCollection(e: VdmExpr): boolean {
  return (e.kind === "set" && e.items.length === 0) || (e.kind === "map" && e.entries.length === 0) || (e.kind === "seq" && e.items.length === 0);
}

function renderTerm(e: VdmExpr, env: PlainEnv): string {
  switch (e.kind) {
    case "id": return e.old ? `原有的${resolveName(e.name, env)}` : resolveName(e.name, env);
    case "num": return e.value;
    case "quote": return `「${env.glossary.quotes.get(e.value) ?? e.value}」`;
    case "set": return e.items.length === 0 ? "空" : e.items.map((x) => renderTerm(x, env)).join("、");
    case "setComp": {
      const domText = renderTerm(e.domain, env);
      const bText = e.binders.join("、");
      if (e.pred === null) return `从${domText}中取出的全部 ${renderTerm(e.expr, env)}`;
      return `${domText}中满足（${renderSentence(e.pred, env)}）的 ${bText}`;
    }
    case "seq": return e.items.length === 0 ? "空列表" : `[${e.items.map((x) => renderTerm(x, env)).join("、")}]`;
    case "map": return e.entries.length === 0 ? "空" : e.entries.map(([k, v]) => `${renderTerm(k, env)} → ${renderTerm(v, env)}`).join("，");
    case "field": return `${renderTerm(e.target, env)}的${env.glossary.fields.get(e.name)?.title ?? e.name}`;
    case "call": {
      if (e.fn.kind === "id" && e.args.length === 1 && env.glossary.fields.has(env.aliases.get(e.fn.name) ?? e.fn.name)) {
        return `${resolveName(e.fn.name, env)}中 ${renderTerm(e.args[0]!, env)} 对应的值`;
      }
      return `${renderTerm(e.fn, env)}(${e.args.map((a) => renderTerm(a, env)).join(", ")})`;
    }
    case "unary": {
      const inner = renderTerm(e.expr, env);
      switch (e.op) {
        case "dom": return `${inner}的全部键`;
        case "rng": return `${inner}关联的全部对象`;
        case "card": return `${inner}的数量`;
        case "len": return `${inner}的长度`;
        case "elems": return `${inner}的全部元素`;
        case "dunion": return `${inner}的并集`;
        case "dinter": return `${inner}的交集`;
        case "merge": return `合并${inner}`;
        case "not": return `不满足（${renderSentence(e.expr, env)}）`;
        default: return `${e.op}(${inner})`;
      }
    }
    case "binary": {
      switch (e.op) {
        case "mod": return `${renderTerm(e.left, env)} 除以 ${renderTerm(e.right, env)} 的余数`;
        case "rem": return `${renderTerm(e.left, env)} 除以 ${renderTerm(e.right, env)} 的余数（符号随被除数）`;
        case "div": return `${renderTerm(e.left, env)} 除以 ${renderTerm(e.right, env)} 的整数商`;
        default: return renderSentence(e, env);
      }
    }
    case "quant": case "if": case "let": return renderSentence(e, env);
    case "raw": return e.text;
    default: return assertNever(e);
  }
}

function flattenOr(expr: VdmExpr): VdmExpr[] {
  return expr.kind === "binary" && expr.op === "or" ? [...flattenOr(expr.left), ...flattenOr(expr.right)] : [expr];
}

const CIRCLED_NUMS = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩"] as const;

function numberedChoice(index: number): string {
  return CIRCLED_NUMS[index] ?? `(${index + 1})`;
}

function renderSentence(e: VdmExpr, env: PlainEnv): string {
  switch (e.kind) {
    case "binary": {
      const { op, left, right } = e;
      if (op === "and") return `${renderSentence(left, env)}，且${renderSentence(right, env)}`;
      if (op === "or") {
        const branches = flattenOr(e);
        return `以下任一情况：${branches.map((b, i) => `${numberedChoice(i)} ${renderSentence(b, env)}`).join("；")}`;
      }
      if (op === "=>") return `当 ${renderSentence(left, env)} 时，必须${renderSentence(right, env)}`;
      if (op === "<=>") return `${renderSentence(left, env)} 当且仅当 ${renderSentence(right, env)}`;
      if (op === "in set") {
        if (right.kind === "unary" && right.op === "dom") return `${renderTerm(left, env)} 在${renderTerm(right.expr, env)}中已有记录`;
        if (right.kind === "unary" && right.op === "rng") return `${renderTerm(left, env)} 在${renderTerm(right.expr, env)}中有对应记录`;
        return `${renderTerm(left, env)} 已在${renderTerm(right, env)}中`;
      }
      if (op === "not in set") {
        if (right.kind === "unary" && right.op === "dom") return `${renderTerm(left, env)} 在${renderTerm(right.expr, env)}中尚无记录`;
        if (right.kind === "unary" && right.op === "rng") return `${renderTerm(left, env)} 在${renderTerm(right.expr, env)}中无对应记录`;
        return `${renderTerm(left, env)} 不在${renderTerm(right, env)}中`;
      }
      if (op === "subset") return `${renderTerm(left, env)}必须全部属于${renderTerm(right, env)}`;
      if ((op === "=" || op === "<>") && left.kind === "binary" && left.op === "mod" && right.kind === "num" && right.value === "0") {
        return `${renderTerm(left.left, env)} ${op === "=" ? "能" : "不能"}被 ${renderTerm(left.right, env)} 整除`;
      }
      if (op === "=") {
        if (left.kind === "id" && !left.old && env.resultName !== null && left.name === env.resultName) {
          return `返回 ${renderTerm(right, env)}`;
        }
        if (left.kind === "id" && !left.old && right.kind === "id" && right.old && sameId(left, right)) {
          return `${resolveName(left.name, env)}保持不变`;
        }
        if (left.kind === "id" && !left.old && right.kind === "binary" && right.op === "<-:" && right.right.kind === "id" && right.right.old && sameId(left, right.right)) {
          const target = resolveName(left.name, env);
          return `从${target}中移除键为 ${renderTerm(right.left, env)} 的记录`;
        }
        if (left.kind === "id" && !left.old && right.kind === "binary" && right.left.kind === "id" && right.left.old && sameId(left, right.left)) {
          const target = resolveName(left.name, env);
          if (right.op === "union") return `将 ${renderTerm(right.right, env)} 加入${target}`;
          if (right.op === "\\") return `从${target}中移除 ${renderTerm(right.right, env)}`;
          if (right.op === "munion" || right.op === "++") return `在${target}中记录「${renderTerm(right.right, env)}」`;
          if (right.op === ":->") return `从${target}中清除指向 ${renderTerm(right.right, env)} 的全部记录`;
          if (right.op === "<-:") return `从${target}中移除键为 ${renderTerm(right.right, env)} 的记录`;
          if (right.op === "+") return `${target}增加 ${renderTerm(right.right, env)}`;
          if (right.op === "-") return `${target}减少 ${renderTerm(right.right, env)}`;
        }
        if (left.kind === "binary" && left.op === "inter" && isEmptyCollection(right)) {
          return `${renderTerm(left.left, env)}与${renderTerm(left.right, env)}不能有交集`;
        }
        if (isEmptyCollection(right)) return `${renderTerm(left, env)}为空`;
        return `${renderTerm(left, env)}等于 ${renderTerm(right, env)}`;
      }
      if (op === "<>") return `${renderTerm(left, env)}不等于 ${renderTerm(right, env)}`;
      if (op === "<") return `${renderTerm(left, env)}小于 ${renderTerm(right, env)}`;
      if (op === "<=") return `${renderTerm(left, env)}不超过 ${renderTerm(right, env)}`;
      if (op === ">") return `${renderTerm(left, env)}大于 ${renderTerm(right, env)}`;
      if (op === ">=") return `${renderTerm(left, env)}不少于 ${renderTerm(right, env)}`;
      return `${renderTerm(left, env)} ${op} ${renderTerm(right, env)}`;
    }
    case "quant": {
      const lead = e.q === "forall" ? "对" : "存在";
      if (e.q === "forall") return `${lead}${renderTerm(e.domain, env)}中的每一项 ${e.binder}：${renderSentence(e.body, env)}`;
      return `在${renderTerm(e.domain, env)}中至少有一项 ${e.binder} 满足：${renderSentence(e.body, env)}`;
    }
    case "if": return `若${renderSentence(e.cond, env)}，则${renderSentence(e.thenExpr, env)}；否则${renderSentence(e.elseExpr, env)}`;
    case "let": {
      const defs = e.bindings.map(([name, val]) => `令 ${name} 为（${renderSentence(val, env)}）`).join("，");
      return `${defs}：${renderSentence(e.body, env)}`;
    }
    case "unary":
      if (e.op === "not") {
        if (e.expr.kind === "id") return `${renderTerm(e.expr, env)} 不成立`;
        return `不满足（${renderSentence(e.expr, env)}）`;
      }
      return renderTerm(e, env);
    default: return renderTerm(e, env);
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

export function plainVdmClauses(text: string, env: PlainEnv): string[] {
  const parsed = new Parser(tokenize(text)).parse();
  if (parsed === null) return [text];
  return flattenAnd(parsed).map((clause) => renderSentence(clause, env));
}

export function plainVdmExpr(text: string, env: PlainEnv): string {
  const parsed = new Parser(tokenize(text)).parse();
  if (parsed === null) return text;
  return renderSentence(parsed, env);
}
