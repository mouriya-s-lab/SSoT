export const widthOf = (value: string): number => [...value].reduce((width, char) => width + (char.codePointAt(0)! > 255 ? 15 : 8.5), 0);

export type WordBreak = "anywhere" | "between-words";

const PIECES = /\s+|(?:[^\x00-\xff]|[^\s\u0100-\u{10ffff}]+)[、，。；：！？）」』》】]*/gu;

export function wrap(value: string, maxWidth: number, words: WordBreak = "anywhere"): string[] {
  const lines: string[] = [];
  let line = "";
  const pieces = words === "between-words" ? value.split(/(\s+)/) : value.match(PIECES) ?? [];
  for (const piece of pieces) {
    if (line && widthOf(line + piece) > maxWidth) { lines.push(line.trimEnd()); line = ""; }
    const next = line ? piece : piece.trimStart();
    if (words === "between-words" || widthOf(line + next) <= maxWidth) { line += next; continue; }
    for (const char of next) {
      if (line && widthOf(line + char) > maxWidth) { lines.push(line); line = ""; }
      line += char;
    }
  }
  if (line) lines.push(line.trimEnd());
  return lines.length > 0 ? lines : [""];
}
