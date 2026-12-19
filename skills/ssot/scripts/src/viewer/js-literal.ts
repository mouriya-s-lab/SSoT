const escape = (quote: string) => (text: string): string =>
  text.replace(/[\\\n\r\u2028\u2029]/g, (c) => c === "\\" ? "\\\\" : `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`).replaceAll(quote, `\\${quote}`)
    .replace(/[^\x00-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);

export const jsSingle = escape("'");
export const jsDouble = escape("\"");
