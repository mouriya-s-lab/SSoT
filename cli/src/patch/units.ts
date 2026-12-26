import { assertNever } from "../diag";
import { type JsonLike, type JsonObject, isJsonObject, sha256Version, toJson } from "../json";
import type { SiteDiagram } from "../site";
import type { WorkbenchModel } from "../viewer/types";

export interface Unit {
  readonly id: string;
  readonly value: JsonLike;
  readonly fingerprint: string;
}

export type ModelMark = "removed" | "added";

type Section =
  | { readonly kind: "single"; readonly unit: string; readonly key: string }
  | { readonly kind: "list"; readonly prefix: string; readonly keys: readonly string[]; readonly read: (model: JsonObject) => readonly JsonObject[]; readonly id: (item: JsonObject, index: number) => string; readonly write: (model: Record<string, JsonLike>, items: readonly JsonObject[]) => void };

interface Catalog {
  readonly sections: readonly Section[];
  readonly headerKeys: (model: JsonObject) => readonly string[];
  readonly display: (unit: string, value: JsonLike) => JsonLike;
}

const objects = (value: JsonLike | undefined): readonly JsonObject[] => (Array.isArray(value) ? value.filter(isJsonObject) : []);

const text = (value: JsonLike | undefined): string => (typeof value === "string" ? value : "");

function withoutKeys(value: JsonLike, drop: ReadonlySet<string>): JsonLike {
  if (Array.isArray(value)) return value.map((v) => withoutKeys(v, drop));
  if (!isJsonObject(value)) return value;
  const out: Record<string, JsonLike> = {};
  for (const [k, v] of Object.entries(value)) if (v !== undefined && !drop.has(k)) out[k] = withoutKeys(v, drop);
  return out;
}

const LOCATIONS: ReadonlySet<string> = new Set(["location"]);

function listSection(prefix: string, key: string, idKey: string): Section {
  return {
    kind: "list", prefix, keys: [key],
    read: (model) => objects(model[key]),
    id: (item) => text(item[idKey]),
    write: (model, items) => { model[key] = items; },
  };
}

function headerOf(model: JsonObject, sections: readonly Section[]): readonly string[] {
  const owned = new Set(sections.flatMap((s) => s.kind === "single" ? [s.key] : s.keys));
  return Object.keys(model).filter((k) => !owned.has(k));
}

const typeSection: Section = {
  kind: "list", prefix: "type", keys: [],
  read: (model) => {
    const types = model["types"];
    if (!isJsonObject(types)) return [];
    const edges = objects(types["edges"]);
    return objects(types["nodes"]).map((node): JsonObject => ({ node, edges: edges.filter((e) => e["source"] === node["id"]) }));
  },
  id: (item) => text(isJsonObject(item["node"]) ? item["node"]["id"] : null),
  write: (model, items) => {
    const prior = model["types"];
    const base = isJsonObject(prior) ? prior : {};
    model["types"] = {
      ...base,
      nodes: items.map((item) => ({ ...(isJsonObject(item["node"]) ? item["node"] : {}), ...(item["patch"] !== undefined ? { patch: item["patch"] } : {}) })),
      edges: items.flatMap((item) => objects(item["edges"])),
    };
  },
};

const CONTRACT: Catalog = {
  sections: [
    { kind: "single", unit: "state", key: "state" },
    listSection("op", "operations", "name"),
    listSection("value", "values", "name"),
    typeSection,
    { kind: "single", unit: "access", key: "access" },
    { kind: "single", unit: "raw", key: "rawSummary" },
    { kind: "single", unit: "gherkin", key: "gherkin" },
  ],
  headerKeys: (model) => headerOf(model, CONTRACT.sections),
  display: (_unit, value) => withoutKeys(value, LOCATIONS),
};

function tracksSection(): Section {
  return {
    kind: "list", prefix: "track", keys: ["tracks"],
    read: (model) => objects(model["tracks"]),
    id: (_item, index) => String(index + 1),
    write: (model, items) => { model["tracks"] = items; },
  };
}

function traceLinks(value: JsonLike | undefined): JsonObject {
  if (!isJsonObject(value)) return {};
  const out: Record<string, JsonLike> = {};
  for (const [k, v] of Object.entries(value)) out[k] = { diagramId: isJsonObject(v) ? (v["diagramId"] ?? null) : null };
  return out;
}

const WIRING: Catalog = {
  sections: [
    listSection("participant", "participants", "id"),
    tracksSection(),
    { kind: "single", unit: "crash", key: "crashSteps" },
    listSection("safety", "safety", "id"),
    listSection("target", "targets", "id"),
    { kind: "single", unit: "gherkin", key: "gherkin" },
  ],
  headerKeys: (model) => headerOf(model, WIRING.sections),
  display: (unit, value) => {
    if (unit !== "header" || !isJsonObject(value)) return value;
    const { composition: _composition, participatingFqns: _fqns, traces, ...rest } = value;
    return { ...rest, traces: traceLinks(traces) };
  },
};

const WIRINGS: Catalog = {
  sections: [{
    kind: "list", prefix: "wiring", keys: [],
    read: (model) => Object.values(model).filter(isJsonObject),
    id: (item) => text(item["module"]),
    write: (model, items) => {
      for (const item of items) {
        const key = text(item["module"]);
        const earlier = model[key];
        if (earlier !== undefined) model[`${key}~before`] = earlier;
        model[key] = item;
      }
    },
  }],
  headerKeys: () => [],
  display: (_unit, value) => {
    if (!isJsonObject(value)) return value;
    const count = (v: JsonLike | undefined): number => (Array.isArray(v) ? v.length : 0);
    const steps = objects(value["tracks"]).reduce((n, t) => n + count(t["steps"]), 0) + count(value["crashSteps"]);
    const traces = value["traces"];
    const violation = isJsonObject(traces) && isJsonObject(traces["violation"]) ? (traces["violation"]["diagramId"] ?? null) : null;
    return {
      title: value["title"] ?? null, concern: value["concern"] ?? null, explainStatus: value["explainStatus"] ?? null,
      simulated: value["simulated"] ?? null, hasViolation: value["hasViolation"] ?? null, recommendedViewId: value["recommendedViewId"] ?? null,
      contracts: value["contracts"] ?? null, steps, safety: count(value["safety"]), targets: count(value["targets"]), violation,
    };
  },
};

const TRACE: Catalog = {
  sections: [],
  headerKeys: (model) => Object.keys(model),
  display: (_unit, value) => value,
};

export type PageModel = "contract" | "wiring" | "wirings" | "trace";

const CATALOGS: { readonly [K in PageModel]: Catalog } = { contract: CONTRACT, wiring: WIRING, wirings: WIRINGS, trace: TRACE };

const HEADER = "header";
const TRACE_UNIT = "trace";

export function pageModelOf(kind: SiteDiagram["kind"]): PageModel | null {
  switch (kind) {
    case "contract":
    case "theory":
    case "examples":
      return "contract";
    case "wiring": return "wiring";
    case "wirings": return "wirings";
    case "trace": return "trace";
    case "view":
    case "deployment":
    case "layers":
      return null;
    default: return assertNever(kind);
  }
}

function pageValue(page: PageModel, id: string, wb: WorkbenchModel): unknown {
  const suffix = id.slice(id.indexOf(":") + 1);
  switch (page) {
    case "contract": return wb.contracts[suffix];
    case "wiring": return wb.wirings[suffix];
    case "wirings": return wb.wirings;
    case "trace": return Object.values(wb.wirings).flatMap((w) => Object.values(w.traces)).find((t) => t.diagramId === id);
    default: return assertNever(page);
  }
}

export function pageObject(page: PageModel, id: string, wb: WorkbenchModel): JsonObject | null {
  const found = pageValue(page, id, wb);
  if (found === undefined) return null;
  const json = toJson(found);
  return isJsonObject(json) ? json : null;
}

const fingerprint = (value: JsonLike): string => sha256Version(value);

export function modelUnits(page: PageModel, model: JsonObject): readonly Unit[] {
  const catalog = CATALOGS[page];
  const out: Unit[] = [];
  const push = (id: string, value: JsonLike): void => {
    out.push({ id, value, fingerprint: fingerprint(catalog.display(id === HEADER ? HEADER : id.split(":")[0]!, value)) });
  };
  if (page === "trace") {
    push(TRACE_UNIT, model);
    return out;
  }
  const headerKeys = catalog.headerKeys(model);
  if (headerKeys.length > 0) {
    const header: Record<string, JsonLike> = {};
    for (const k of headerKeys) {
      const v = model[k];
      if (v !== undefined) header[k] = k === "types" && isJsonObject(v) ? withoutKeys(v, new Set(["nodes", "edges"])) : v;
    }
    push(HEADER, header);
  }
  for (const s of catalog.sections) {
    switch (s.kind) {
      case "single": {
        const v = model[s.key];
        if (v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0)) push(s.unit, v);
        break;
      }
      case "list": {
        const seen = new Map<string, number>();
        const items = s.read(model);
        for (let index = 0; index < items.length; index++) {
          const item = items[index]!;
          const base = `${s.prefix}:${s.id(item, index)}`;
          const n = (seen.get(base) ?? 0) + 1;
          seen.set(base, n);
          push(n === 1 ? base : `${base}#${n}`, item);
        }
        break;
      }
      default: assertNever(s);
    }
  }
  return out;
}

export interface Placed {
  readonly id: string;
  readonly value: JsonLike;
  readonly mark: ModelMark | null;
}

function sectionOf(catalog: Catalog, id: string): Section | "header" | null {
  if (id === HEADER) return "header";
  const prefix = id.split(":")[0]!;
  return catalog.sections.find((s) => s.kind === "single" ? s.unit === id : s.prefix === prefix && id.startsWith(`${prefix}:`)) ?? null;
}

export function composeModel(page: PageModel, placed: readonly Placed[]): JsonObject | null {
  if (placed.length === 0) return null;
  if (page === "trace") {
    const marks: Record<string, JsonLike> = {};
    let model: JsonObject | null = null;
    const previous: Record<string, JsonLike> = {};
    for (const p of placed) {
      if (!isJsonObject(p.value)) continue;
      if (model !== null && p.mark === "added") previous[TRACE_UNIT] = model;
      model = p.value;
      if (p.mark !== null) marks[TRACE_UNIT] = p.mark;
    }
    if (model === null) return null;
    return { ...model, patchMarks: marks, patchPrevious: previous };
  }
  const catalog = CATALOGS[page];
  const model: Record<string, JsonLike> = {};
  const marks: Record<string, JsonLike> = {};
  const previous: Record<string, JsonLike> = {};
  const lists = new Map<Section, JsonObject[]>();
  let header: JsonObject | null = null;
  for (const p of placed) {
    const section = sectionOf(catalog, p.id);
    if (section === null) throw new Error(`patch unit ${p.id} does not belong to this page kind`);
    if (section === "header") {
      if (!isJsonObject(p.value)) continue;
      if (header !== null && p.mark === "added") previous[HEADER] = header;
      header = p.value;
      if (p.mark !== null) marks[HEADER] = p.mark;
      continue;
    }
    switch (section.kind) {
      case "single":
        if (model[section.key] !== undefined && p.mark === "added") previous[section.unit] = model[section.key]!;
        model[section.key] = p.value;
        if (p.mark !== null) marks[section.unit] = p.mark;
        break;
      case "list": {
        if (!isJsonObject(p.value)) break;
        const list = lists.get(section) ?? [];
        list.push(p.mark === null ? p.value : { ...p.value, patch: p.mark });
        lists.set(section, list);
        break;
      }
      default: assertNever(section);
    }
  }
  for (const [k, v] of Object.entries(header ?? {})) if (v !== undefined) model[k] = v;
  for (const s of catalog.sections) {
    switch (s.kind) {
      case "single":
        if (model[s.key] === undefined) model[s.key] = null;
        break;
      case "list":
        s.write(model, lists.get(s) ?? []);
        break;
      default: assertNever(s);
    }
  }
  if (page === "wirings") return model;
  return { ...model, patchMarks: marks, patchPrevious: previous };
}
