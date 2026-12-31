import { mkdirSync } from "node:fs";
import { replaceFile } from "./files";
import { join, resolve } from "node:path";
import { format } from "./diag";
import { type Locale, defaultLocale, localeUsage, parseLocale } from "./locale";
import { buildSite } from "./site";
import type { WorkbenchGherkinFeature } from "./viewer/types";

export interface GherkinCliOptions {
  readonly design: string;
  readonly out: string | null;
  readonly module: string | null;
  readonly json: boolean;
  readonly locale: Locale;
}

export type GherkinCliParse =
  | { readonly kind: "ok"; readonly options: GherkinCliOptions }
  | { readonly kind: "usage"; readonly message: string };

export interface GherkinExportEntry {
  readonly carrier: "vdm" | "quint";
  readonly kind: "theory" | "contract" | "behavior";
  readonly module: string;
  readonly title: string;
  readonly source: "authored" | "derived";
  readonly status: "fresh" | "stale" | "missing" | "orphaned";
  readonly rulesCount: number;
  readonly scenariosCount: number;
  readonly file: string | null;
  readonly gherkin: WorkbenchGherkinFeature;
}

export function parseGherkinArgs(args: readonly string[]): GherkinCliParse {
  const [design, ...rest] = args;
  if (!design || design.startsWith("--")) {
    return { kind: "usage", message: "gherkin requires <design>" };
  }
  let out: string | null = null;
  let module: string | null = null;
  let json = false;
  let locale: Locale | null = null;
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i]!;
    if (flag === "--json") {
      json = true;
    } else if (flag === "--out") {
      const value = rest[++i];
      if (value === undefined || value.startsWith("--")) return { kind: "usage", message: "--out requires a directory path" };
      out = resolve(value);
    } else if (flag === "--module") {
      const value = rest[++i];
      if (value === undefined || value.startsWith("--")) return { kind: "usage", message: "--module requires a module name" };
      module = value;
    } else if (flag === "--lang") {
      if (locale !== null) return { kind: "usage", message: "--lang may only be specified once" };
      const value = rest[++i];
      if (value === undefined || value.startsWith("--")) return { kind: "usage", message: "--lang requires a locale (zh or en)" };
      const parsed = parseLocale(value);
      if (parsed === null) return { kind: "usage", message: localeUsage(value) };
      locale = parsed;
    } else {
      return { kind: "usage", message: `gherkin does not recognize argument ${flag}` };
    }
  }
  return { kind: "ok", options: { design: resolve(design), out, module, json, locale: locale ?? defaultLocale() } };
}

export async function runGherkinCommand(options: GherkinCliOptions, precisification: string | null = null): Promise<number> {
  const built = await buildSite(join(options.design, "structure"), options.locale);
  const precField = precisification === null ? {} : { precisification };
  if (built.kind === "failed" || built.skipReasons.length > 0) {
    if (options.json) {
      console.log(JSON.stringify({ ok: false, designDir: options.design, ...precField, error: "design compilation failed", diagnostics: built.diagnostics }, null, 2));
    } else {
      for (const d of built.diagnostics) console.log(format(d));
      console.log("error: design compilation failed; cannot generate Gherkin specs");
    }
    return 1;
  }

  const entries: GherkinExportEntry[] = [];
  const wb = built.workbench;

  for (const mod of Object.keys(wb.contracts).sort()) {
    const c = wb.contracts[mod]!;
    const kind = c.kind === "theory" ? "theory" : "contract";
    if (options.module !== null && c.module !== options.module) continue;
    const scenariosCount = c.gherkin.rules.reduce((sum, r) => sum + r.scenarios.length, 0);
    entries.push({
      carrier: "vdm",
      kind,
      module: c.module,
      title: c.title,
      source: c.gherkin.source,
      status: c.gherkin.status,
      rulesCount: c.gherkin.rules.length,
      scenariosCount,
      file: null,
      gherkin: c.gherkin,
    });
  }

  for (const mod of Object.keys(wb.wirings).sort()) {
    const w = wb.wirings[mod]!;
    if (options.module !== null && w.module !== options.module) continue;
    const scenariosCount = w.gherkin.rules.reduce((sum, r) => sum + r.scenarios.length, 0);
    entries.push({
      carrier: "quint",
      kind: "behavior",
      module: w.module,
      title: w.title,
      source: w.gherkin.source,
      status: w.gherkin.status,
      rulesCount: w.gherkin.rules.length,
      scenariosCount,
      file: null,
      gherkin: w.gherkin,
    });
  }

  if (options.module !== null && entries.length === 0) {
    const message = `no theory, contract, or behavior module named '${options.module}'`;
    if (options.json) {
      console.log(JSON.stringify({ ok: false, designDir: options.design, ...precField, error: message, features: [] }, null, 2));
    } else {
      console.log(`error: ${message}`);
    }
    return 2;
  }

  const written: GherkinExportEntry[] = entries.map((entry) => {
    if (options.out === null) return entry;
    const dir = join(options.out, entry.kind);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${entry.module}.feature`);
    replaceFile(file, entry.gherkin.text);
    return { ...entry, file };
  });

  if (options.json) {
    console.log(JSON.stringify({
      ok: true,
      designDir: options.design,
      ...precField,
      outDir: options.out,
      count: written.length,
      features: written,
    }, null, 2));
    return 0;
  }

  if (options.out !== null) {
    for (const entry of written) {
      const mode = entry.source === "authored" ? (entry.status === "stale" ? "authored:stale" : "authored") : "derived";
      console.log(`${entry.file}\t${entry.kind}:${entry.module}\t${mode}\t${entry.rulesCount} rules / ${entry.scenariosCount} scenarios`);
    }
    return 0;
  }

  if (written.length === 0) {
    console.log("no derivable theory, contract, or behavior modules in design");
    return 0;
  }

  const output = written
    .map((entry) => {
      const banner = `# === ${entry.kind}/${entry.module}.feature (${entry.source}${entry.source === "authored" ? ` · ${entry.status}` : ""}) ===`;
      return `${banner}\n${entry.gherkin.text.trimEnd()}`;
    })
    .join("\n\n");
  console.log(output);
  return 0;
}
