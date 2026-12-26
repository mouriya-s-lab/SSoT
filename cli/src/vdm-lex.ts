import { assertNever } from "./diag";

export type VdmToken =
  | { readonly kind: "word"; readonly text: string }
  | { readonly kind: "space"; readonly text: string }
  | { readonly kind: "punct"; readonly text: string }
  | { readonly kind: "string"; readonly text: string }
  | { readonly kind: "char"; readonly text: string }
  | { readonly kind: "lineComment"; readonly text: string }
  | { readonly kind: "blockComment"; readonly text: string };

const SPACE = /\s+/y;
const WORD = /[\p{L}\p{N}_][\p{L}\p{N}_']*/uy;
const CHAR = /'(?:\\(?:x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[^])|[^'\\])'/y;

function matchAt(re: RegExp, text: string, at: number): string | null {
  re.lastIndex = at;
  const m = re.exec(text);
  return m === null ? null : m[0];
}

function quoted(text: string, at: number): string {
  let i = at + 1;
  while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
  return text.slice(at, Math.min(i + 1, text.length));
}

export function scanVdm(text: string): VdmToken[] {
  const out: VdmToken[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    const space = matchAt(SPACE, text, i);
    if (space !== null) {
      out.push({ kind: "space", text: space });
      i += space.length;
    } else if (text.startsWith("--", i)) {
      const end = text.indexOf("\n", i);
      const comment = text.slice(i, end < 0 ? text.length : end);
      out.push({ kind: "lineComment", text: comment });
      i += comment.length;
    } else if (text.startsWith("/*", i)) {
      const end = text.indexOf("*/", i + 2);
      const comment = text.slice(i, end < 0 ? text.length : end + 2);
      out.push({ kind: "blockComment", text: comment });
      i += comment.length;
    } else if (c === '"') {
      const literal = quoted(text, i);
      out.push({ kind: "string", text: literal });
      i += literal.length;
    } else {
      const word = matchAt(WORD, text, i);
      const char = word === null ? matchAt(CHAR, text, i) : null;
      const piece = word ?? char ?? c;
      out.push({ kind: word !== null ? "word" : char !== null ? "char" : "punct", text: piece });
      i += piece.length;
    }
  }
  return out;
}

export function stripVdmComments(text: string): string {
  return scanVdm(text)
    .map((t) => {
      switch (t.kind) {
        case "lineComment":
          return "";
        case "blockComment":
          return t.text.replace(/[^\n]/g, " ");
        case "word":
        case "space":
        case "punct":
        case "string":
        case "char":
          return t.text;
        default:
          return assertNever(t);
      }
    })
    .join("");
}

export function renameVdmModules(text: string, rename: ReadonlyMap<string, string>): string {
  const tokens = scanVdm(text);
  const out: string[] = [];
  let previous: VdmToken | null = null;
  tokens.forEach((t, i) => {
    let piece = t.text;
    if (t.kind === "word") {
      const qualified = tokens[i + 1]?.kind === "punct" && tokens[i + 1]!.text === "`";
      const declared = previous !== null && previous.kind === "word" && (previous.text === "module" || previous.text === "end" || previous.text === "from");
      const direct = rename.get(t.text);
      if ((declared || qualified) && direct !== undefined) piece = direct;
      else if (qualified) {
        const prefix = t.text.startsWith("mk_") || t.text.startsWith("is_") ? t.text.slice(0, 3) : null;
        const inner = prefix === null ? undefined : rename.get(t.text.slice(3));
        if (prefix !== null && inner !== undefined) piece = `${prefix}${inner}`;
      }
    }
    out.push(piece);
    if (t.kind !== "space" && t.kind !== "lineComment" && t.kind !== "blockComment") previous = t;
  });
  return out.join("");
}

type ModulePart = "outside" | "header" | "exports" | "body";

export function exportAllVdm(text: string): string {
  const out: string[] = [];
  let part: ModulePart = "outside";
  let dropped = "";
  for (const t of scanVdm(text)) {
    if (t.kind === "word") {
      if (t.text === "module") part = "header";
      else if (t.text === "exports" && part === "header") {
        part = "exports";
        dropped = "";
        continue;
      } else if (t.text === "definitions" && (part === "header" || part === "exports")) {
        const lines = dropped.replace(/[^\n]/g, "");
        out.push(part === "header" ? "exports all " : `exports all${lines === "" ? " " : lines}`);
        part = "body";
      } else if (t.text === "end" && part === "exports") {
        out.push(`exports all${dropped.replace(/[^\n]/g, "")}\n`);
        part = "outside";
      } else if (t.text === "end") part = "outside";
    }
    if (part === "exports") dropped += t.text;
    else out.push(t.text);
  }
  return out.join("");
}
