import type { C4Element, Structure } from "../compile/likec4";
import { type QuintModule, compiledIrOf } from "../compile/quint";
import { type VdmDefinition, type VdmModule, type VdmProject, type VdmSample, type VdmType, vdmPosition } from "../compile/vdm";
import { type Diagnostic, type Subject, assertNever, diag, element, global, theory } from "../diag";
import { FN_GRAPH_PREFIX } from "../gen/contract";
import { ancestors, elementOfModule, isBusiness } from "../model";
import { opaqueEncoding } from "../opaque";

function hasExternalIncoming(s: Structure, e: C4Element): boolean {
  const root = ancestors(s, e.fqn).at(-1) ?? e.fqn;
  return s.relations.some((r) => r.target === e.fqn &&
    (s.elements.get(r.source)?.kind === "actor" || (ancestors(s, r.source).at(-1) ?? r.source) !== root));
}

type StringForm = "seq" | "seq1";
const STRING_FORM_TEXT: Readonly<Record<StringForm, string>> = { seq: "seq of char", seq1: "seq1 of char" };

function stringForms(t: VdmType, module: string, modules: ReadonlyMap<string, VdmModule>, visiting: Set<string>): ReadonlySet<StringForm> {
  switch (t.kind) {
    case "seq":
    case "seq1": {
      const forms = new Set<StringForm>(t.element.kind === "char" ? [t.kind] : []);
      for (const f of stringForms(t.element, module, modules, visiting)) forms.add(f);
      return forms;
    }
    case "set":
    case "set1":
      return stringForms(t.element, module, modules, visiting);
    case "ref": {
      const owner = t.module || module;
      const key = `${owner}\`${t.name}`;
      if (visiting.has(key)) return new Set();
      const def = modules.get(owner)?.definitions.find((d) => d.category === "type" && d.name === t.name);
      if (def?.category !== "type") return new Set();
      visiting.add(key);
      const result = stringForms(def.type, owner, modules, visiting);
      visiting.delete(key);
      return result;
    }
    case "record":
      return new Set(t.fields.flatMap((f) => [...stringForms(f.type, t.module || module, modules, visiting)]));
    case "map":
    case "inmap":
      return new Set([...stringForms(t.from, module, modules, visiting), ...stringForms(t.to, module, modules, visiting)]);
    case "optional":
      return stringForms(t.type, module, modules, visiting);
    case "product":
    case "union":
      return new Set(t.types.flatMap((member) => [...stringForms(member, module, modules, visiting)]));
    case "function":
    case "operation":
      return new Set([...t.params.flatMap((p) => [...stringForms(p, module, modules, visiting)]), ...stringForms(t.result, module, modules, visiting)]);
    case "nat":
    case "nat1":
    case "int":
    case "rat":
    case "real":
    case "bool":
    case "char":
    case "token":
    case "void":
    case "unknown":
    case "parameter":
    case "quote":
      return new Set();
    default:
      return assertNever(t);
  }
}

function stringFormsText(forms: ReadonlySet<StringForm>): string {
  return [...forms].sort((a, b) => (a === b ? 0 : a === "seq" ? -1 : 1)).map((f) => STRING_FORM_TEXT[f]).join(", ");
}

function sampled(sample: VdmSample | null, label: string, subject: Subject, d: VdmDefinition): Diagnostic[] {
  if (sample === null || sample.trueCount + sample.falseCount === 0 || (sample.trueCount !== 0 && sample.falseCount !== 0)) return [];
  return [diag("hint.sampled", subject, vdmPosition(d.location),
    `${label} evaluated to constant ${sample.falseCount === 0 ? "true" : "false"} across all QuickCheck samples (true=${sample.trueCount}, false=${sample.falseCount}); sampling is not a proof`, "info")];
}

type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
type JsonObject = { readonly [key: string]: Json };

function isArray(x: Json | undefined): x is readonly Json[] { return Array.isArray(x); }
function object(x: Json | undefined): JsonObject | null { return x !== null && typeof x === "object" && !isArray(x) ? x : null; }
function array(x: Json | undefined): readonly Json[] | null { return isArray(x) ? x : null; }
function id(x: Json | undefined): number | null {
  const n = object(x)?.id;
  return typeof n === "number" ? n : null;
}

interface QuintUses {
  readonly types: ReadonlySet<string>;
  readonly functions: ReadonlySet<string>;
  readonly operations: ReadonlySet<string>;
  readonly structReads: ReadonlySet<string>;
}

function quintUses(project: VdmProject, behavior: readonly QuintModule[]): QuintUses {
  const types = new Set<string>(), functions = new Set<string>(), operations = new Set<string>(), structReads = new Set<string>();
  const generated = new Set(project.modules.map((m) => m.name));
  const userTypes = new Set(project.modules.flatMap((m) => m.definitions.flatMap((d) => (d.category === "type" ? [`${m.name}\`${d.name}`] : []))));
  for (const q of behavior) {
    const ir: Json = compiledIrOf<Json>(q);
    const root = object(ir);
    const table = object(root?.table), inferred = object(root?.types);
    const resolved = (node: Json | undefined) => id(table?.[String(id(node))]);
    const typedefs = new Map<number, string>(), variants = new Map<number, string>(), ports = new Map<number, string>(), pureDefs = new Map<number, string>();
    const signatures = new Map<number, Json>(), expanded = new Set<number>();
    const definitions = new Map<number, JsonObject>();
    let declarations: readonly Json[] = [];
    for (const entry of array(root?.modules) ?? []) {
      const m = object(entry);
      if (!m || typeof m.name !== "string") continue;
      const decls = array(m.declarations) ?? [];
      if (m.name === q.name) declarations = decls;
      const isGenerated = generated.has(m.name);
      for (const decl of decls) {
        const d = object(decl), type = object(d?.type);
        if (d?.kind !== "typedef" || typeof d.id !== "number") continue;
        if (type) definitions.set(d.id, type);
        if (isGenerated && typeof d.name === "string") typedefs.set(d.id, `${m.name}\`${d.name}`);
      }
      if (!isGenerated) continue;
      for (const decl of decls) {
        const d = object(decl);
        if (d?.kind !== "def" || typeof d.id !== "number" || typeof d.name !== "string") continue;
        const expr = object(d.expr);
        const body = expr?.kind === "lambda" ? object(expr.expr) : expr;
        if (body?.kind !== "app" || body.opcode !== "variant") {
          if (d.qualifier === "puredef" || d.qualifier === "pureval") {
            pureDefs.set(d.id, `${m.name}\`${d.name}`);
            if (d.typeAnnotation !== undefined) signatures.set(d.id, d.typeAnnotation);
          }
          continue;
        }
        const annotation = object(d.typeAnnotation);
        const result = annotation?.kind === "oper" ? object(annotation.res) : annotation;
        if (result?.kind !== "const") continue;
        const target = resolved(result);
        const key = target === null ? undefined : typedefs.get(target);
        if (key === undefined || !key.startsWith(`${m.name}\``)) continue;
        if (key === `${m.name}\`Call`) ports.set(d.id, `${m.name}\`${d.name}`);
        else variants.set(d.id, key);
      }
    }
    function shapeOf(type: JsonObject | null, seen: ReadonlySet<number>): string | null {
      switch (type?.kind) {
        case "int":
        case "bool":
        case "str":
          return type.kind;
        case "const": {
          const target = resolved(type);
          if (target === null || seen.has(target)) return null;
          return shapeOf(definitions.get(target) ?? null, new Set([...seen, target]));
        }
        case "set":
        case "list": {
          const elem = shapeOf(object(type.elem), seen);
          return elem === null ? null : `${type.kind}(${elem})`;
        }
        case "fun": {
          const arg = shapeOf(object(type.arg), seen), res = shapeOf(object(type.res), seen);
          return arg === null || res === null ? null : `fun(${arg},${res})`;
        }
        case "rec":
        case "tup":
        case "sum": {
          const row = object(type.fields);
          if (row?.kind === "empty") return `${type.kind}{}`;
          const fields = array(row?.fields);
          if (row?.kind !== "row" || !fields || object(row.other)?.kind !== "empty") return null;
          const parts: string[] = [];
          for (const field of fields) {
            const f = object(field), inner = shapeOf(object(f?.fieldType), seen);
            if (typeof f?.fieldName !== "string" || inner === null) return null;
            parts.push(`${JSON.stringify(f.fieldName)}:${inner}`);
          }
          return `${type.kind}{${parts.sort().join(",")}}`;
        }
        default:
          return null;
      }
    }
    const shapes = new Map<string, string[]>();
    for (const [target, key] of typedefs) {
      const shape = shapeOf(definitions.get(target) ?? null, new Set([target]));
      if (shape !== null && (shape.startsWith("rec{") || shape.startsWith("sum{"))) shapes.set(shape, [...(shapes.get(shape) ?? []), key]);
    }
    function readStructure(key: string): void { types.add(key); structReads.add(key); }
    function readReceiver(type: JsonObject | null, shape: "rec" | "sum"): void {
      const keys: string[] = [];
      const visited = new Set<number>();
      while (type?.kind === "const") {
        const target = resolved(type);
        if (target === null || visited.has(target)) return;
        visited.add(target);
        const key = typedefs.get(target);
        if (key !== undefined) keys.push(key);
        type = definitions.get(target) ?? null;
      }
      if (type?.kind !== shape) return;
      const named = keys.length > 0 ? keys : shapes.get(shapeOf(type, visited) ?? "") ?? [];
      for (const key of named) readStructure(key);
    }
    function expand(target: number, signature: Json | undefined): void {
      if (signature === undefined || expanded.has(target)) return;
      expanded.add(target);
      walk(signature);
    }
    function walk(node: Json): void {
      if (isArray(node)) return node.forEach(walk);
      const n = object(node);
      if (!n) return;
      const target = resolved(n);
      if (target !== null) {
        const type = typedefs.get(target), variant = variants.get(target), port = ports.get(target), pure = pureDefs.get(target);
        if (type !== undefined) {
          types.add(type);
          const cut = type.indexOf("`") + 1;
          if (type.startsWith(FN_GRAPH_PREFIX, cut) && !userTypes.has(type)) {
            functions.add(`${type.slice(0, cut)}${type.slice(cut + FN_GRAPH_PREFIX.length)}`);
            expand(target, definitions.get(target));
          }
        }
        if (pure !== undefined) {
          functions.add(pure);
          expand(target, signatures.get(target));
        }
        if (variant !== undefined) readStructure(variant);
        if (port !== undefined) operations.add(port);
      }
      if (n.kind === "app" && (n.opcode === "field" || n.opcode === "matchVariant")) {
        const receiver = array(n.args)?.[0];
        const type = object(object(inferred?.[String(id(receiver))])?.type);
        readReceiver(type, n.opcode === "field" ? "rec" : "sum");
      }
      Object.values(n).forEach(walk);
    }
    declarations.forEach(walk);
  }
  return { types, functions, operations, structReads };
}

function quintConsumes(
  d: Exclude<VdmDefinition, { category: "state" }>,
  key: string,
  uses: QuintUses,
  isTheory: boolean,
  activeConstructors: ReadonlySet<string>,
): boolean {
  switch (d.category) {
    case "type": return uses.types.has(key);
    case "operation": return uses.operations.has(key);
    case "function":
      return activeConstructors.has(d.name) || uses.functions.has(key) ||
        (isTheory && d.name.startsWith("law_") && d.result.type.kind === "bool" && d.post !== null);
    case "value": return uses.functions.has(key);
    default: return assertNever(d);
  }
}

export function hintRules(
  structure: Structure,
  project: VdmProject,
  behavior: readonly QuintModule[],
  theoryModules: ReadonlySet<string> = new Set(),
  importers: ReadonlyMap<string, readonly string[]> = new Map(),
): Diagnostic[] {
  const out: Diagnostic[] = [];
  const uses = quintUses(project, behavior);
  const owners = elementOfModule(structure);
  const modules = new Map(project.modules.map((m) => [m.name, m]));
  for (const m of project.modules) {
    const fqn = owners.get(m.name);
    const isTheory = theoryModules.has(m.name);
    const subject = fqn !== undefined ? element(fqn) : isTheory ? theory(m.name, importers.get(m.name) ?? []) : global;
    const owner = fqn === undefined ? undefined : structure.elements.get(fqn);
    const external = owner !== undefined && hasExternalIncoming(structure, owner);
    const activeConstructors = new Set<string>();
    for (const td of m.definitions) {
      if (td.category !== "type") continue;
      const enc = opaqueEncoding(project, m.name, td.name);
      if (enc?.kind !== "constructor") continue;
      const typeKey = `${m.name}\`${td.name}`;
      const typeImported = project.modules.some((consumer) => consumer.name !== m.name && consumer.imports.some((i) =>
        i.module === m.name && i.items.some((item) => item.kind === "all" || (item.kind === "type" && item.name === td.name))));
      if (uses.types.has(typeKey) || typeImported) activeConstructors.add(enc.fn);
    }
    for (const d of m.definitions) {
      if (d.category !== "state") {
        for (const name of d.category === "value" ? d.names : [d.name]) {
          const isExported = m.exports.some((e) => e.kind === "all" || (e.kind === d.category && e.name === name));
          const consumers = project.modules.filter((consumer) => consumer.name !== m.name && consumer.imports.some((i) =>
            i.module === m.name && i.items.some((item) => item.kind === "all" || (item.kind === d.category && item.name === name))));
          const key = `${m.name}\`${name}`;
          if (isExported && consumers.length === 0 && !external && !quintConsumes(d, key, uses, isTheory, activeConstructors))
            out.push(diag("hint.export", subject, vdmPosition(d.location), `unused export ${key}: not imported by any VDM module, not referenced by Quint behavior, and no incoming actor/external relation`, "info"));
          if (owner === undefined || !isBusiness(structure, owner.fqn)) {
            const references = project.modules.filter((consumer) => consumer.name !== m.name && consumer.references.includes(`${m.name}\`${name}`));
            const only = references.length === 1 ? owners.get(references[0]!.name) : undefined;
            if (only !== undefined && isBusiness(structure, only))
              out.push(diag("hint.single-business", subject, vdmPosition(d.location), `foundation definition ${m.name}\`${name} is referenced by only one #business module (${references[0]!.name})`, "info"));
          }
          if (d.category === "type" && isExported) {
            const struct = m.exports.some((e) => e.kind === "all" || (e.kind === "type" && e.name === name && e.struct));
            const prefix = `${m.name}\`${name}.`;
            if (struct && !uses.structReads.has(key) && !consumers.some((consumer) =>
              consumer.fieldReads.some((read) => read.startsWith(prefix)) || (consumer.structReads?.includes(key) ?? false)))
              out.push(diag("hint.struct-unread", subject, vdmPosition(d.location), `${key} is exported 'struct', but no external VDM or Quint consumer reads its fields or variants`, "info"));
            const forms = stringForms(d.type, m.name, modules, new Set());
            if (forms.size > 0)
              out.push(diag("hint.string", subject, vdmPosition(d.location), `${m.name}\`${name} contains unconstrained string type (${stringFormsText(forms)})`, "info"));
          }
        }
      }
      switch (d.category) {
        case "type":
          out.push(...sampled(d.invSample, `inv_${d.name}`, subject, d));
          break;
        case "operation":
        case "function":
          out.push(...sampled(d.preSample, `pre_${d.name}`, subject, d));
          out.push(...sampled(d.postSample, `post_${d.name}`, subject, d));
          if (d.imperative.length > 0)
            out.push(diag("contract.body", subject, vdmPosition(d.imperative[0]!), `${m.name}\`${d.name}: explicit body contains imperative construct (local mutable variable, assignment, or loop); use declarative expressions or pre/post`));
          if (d.category === "operation" && d.kind === "implicit" && d.ext === null)
            out.push(diag("hint.no-ext", subject, vdmPosition(d.location), `implicit operation ${m.name}\`${d.name} has no 'ext' frame clause`, "info"));
          break;
        case "state": {
          out.push(...sampled(d.invSample, `inv_${d.name}`, subject, d));
          const operations = m.definitions.filter((def) => def.category === "operation");
          const reads = new Set(operations.flatMap((op) => op.reads));
          const writes = new Set(operations.flatMap((op) => op.writes));
          const invReads = new Set(m.definitions.flatMap((def) => def.category === "state" ? def.invReads : []));
          for (const field of d.fields) {
            const unwritten = !writes.has(field.name);
            const unread = !reads.has(field.name) && !invReads.has(field.name);
            if (unwritten || unread)
              out.push(diag("hint.state-unused", subject, vdmPosition(d.location),
                `state field ${m.name}\`${d.name}.${field.name} is ${[...(unwritten ? ["never written by any operation"] : []), ...(unread ? ["never read by any operation or inv"] : [])].join(" and ")}`, "info"));
          }
          break;
        }
        case "value":
          break;
        default:
          assertNever(d);
      }
    }
  }
  return out;
}
