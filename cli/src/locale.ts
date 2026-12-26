export type Locale = "zh" | "en";

export const LOCALES: readonly Locale[] = ["zh", "en"];

const LOCALE_ENV_KEYS = ["SSOT_LANG", "LC_ALL", "LC_MESSAGES", "LANG", "LANGUAGE"] as const;
const ZH_LOCALE_RE = /^zh(?:[._@:-]|$)/i;

export function detectLocale(env: NodeJS.ProcessEnv = process.env): Locale {
  for (const key of LOCALE_ENV_KEYS) {
    const raw = env[key]?.trim();
    if (raw) return ZH_LOCALE_RE.test(raw) ? "zh" : "en";
  }
  return "en";
}

export function defaultLocale(env: NodeJS.ProcessEnv = process.env): Locale {
  return detectLocale(env);
}

export const DEFAULT_LOCALE: Locale = defaultLocale();

export function parseLocale(value: string): Locale | null {
  return LOCALES.find((l) => l === value) ?? null;
}

export function localeUsage(value: string): string {
  return `--lang accepts only ${LOCALES.join(" or ")}, got ${value}`;
}
