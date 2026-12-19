export type Locale = "zh" | "en";

export const LOCALES: readonly Locale[] = ["zh", "en"];

export const DEFAULT_LOCALE: Locale = "zh";

export function parseLocale(value: string): Locale | null {
  return LOCALES.find((l) => l === value) ?? null;
}

export function localeUsage(value: string): string {
  return `--lang 只接受 ${LOCALES.join(" 或 ")}，收到 ${value}`;
}
