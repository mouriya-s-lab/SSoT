export const REQ_TOKEN = "\\bREQ[-–—]\\d+\\b";
export const REQ_ID_SOURCE = "\\bREQ[-–—](\\d+)\\b";
export const REQ_LIST_SOURCE = `${REQ_TOKEN}(?:[\\s,、，]+${REQ_TOKEN})*`;

const REQ_PREFIX = new RegExp(`^${REQ_LIST_SOURCE}\\s*[：:]\\s*`, "i");

export function stripReqPrefix(text: string): string {
  return text.replace(REQ_PREFIX, "");
}

export type CommentPrefix = "--" | "//";

export function reqIdsIn(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(new RegExp(REQ_ID_SOURCE, "gi"))) {
    const id = `REQ-${match[1]!}`;
    if (!found.includes(id)) found.push(id);
  }
  return found;
}

export function compareReqIds(a: string, b: string): number {
  return Number(a.slice(4)) - Number(b.slice(4)) || a.localeCompare(b);
}

export function precedingComments(lines: readonly string[], lineIndex: number, prefix: CommentPrefix): string[] {
  const out: string[] = [];
  for (let i = lineIndex - 1; i >= 0; i--) {
    const trimmed = (lines[i] ?? "").trim();
    if (!trimmed.startsWith(prefix)) break;
    const text = trimmed.slice(prefix.length).trim();
    if (/^-{3,}/.test(text) || /^={3,}/.test(text)) break;
    if (text !== "") out.unshift(text);
  }
  return out;
}

export function annotatedReqIds(lines: readonly string[], line: number, prefix: CommentPrefix): string[] {
  return reqIdsIn(precedingComments(lines, line - 1, prefix).join("\n"));
}
