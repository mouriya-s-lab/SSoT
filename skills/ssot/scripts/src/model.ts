// 由 LikeC4 结构派生的事实：模块名映射、业务归属与契约标记。
// 全部是对 Structure 的纯函数。
import type { C4Element, Structure } from "./compile/likec4";
import { type Subject, element, global, theory } from "./diag";

export const ELEMENT_KINDS = ["actor", "system", "container", "store", "component"] as const;
export type ElementKind = (typeof ELEMENT_KINDS)[number];

export const TAG_CONTRACT = "contract";
export const TAG_BUSINESS = "business";
export const TAG_EXTERNAL = "external";
/** 元素 metadata 里声明所属分组的键：分组是模型事实，每张逻辑图都按这一处声明画出。 */
export const GROUP_METADATA = "group";
export const CODE_REF_METADATA = "codeRef";

export function parseCodeRefValue(value: string | readonly string[]): readonly string[] | null {
  const raw = typeof value === "string" ? [value] : value;
  if (raw.length === 0) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") return null;
    const trimmed = item.trim();
    if (trimmed === "") return null;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

export function elementCodeRefs(e: C4Element): readonly string[] {
  const value = e.metadata[CODE_REF_METADATA];
  if (value === undefined) return [];
  return parseCodeRefValue(value) ?? [];
}

export function parseElementKind(k: string): ElementKind | null {
  return ELEMENT_KINDS.find((kind) => kind === k) ?? null;
}


/** fqn 的 `.` 换成 `_`，大小写不变。 */
export function moduleNameOf(fqn: string): string {
  return fqn.replaceAll(".", "_");
}

export function contractFileOf(fqn: string): string {
  return `${fqn}.vdmsl`;
}

export function ancestors(s: Structure, fqn: string): string[] {
  const out: string[] = [];
  let p = s.elements.get(fqn)?.parent ?? null;
  while (p !== null) {
    out.push(p);
    p = s.elements.get(p)?.parent ?? null;
  }
  return out;
}

export function rootOf(s: Structure, fqn: string): string {
  return ancestors(s, fqn).at(-1) ?? fqn;
}

export function isExternal(s: Structure, fqn: string): boolean {
  const root = s.elements.get(rootOf(s, fqn));
  return root !== undefined && hasTag(root, TAG_EXTERNAL);
}

/** a 是否等于 b 或在 b 的子树内。 */
export function within(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}.`);
}

export const hasTag = (e: C4Element, t: string): boolean => e.tags.includes(t);
export const isContract = (e: C4Element): boolean => hasTag(e, TAG_CONTRACT);

export function isBusiness(s: Structure, fqn: string): boolean {
  const e = s.elements.get(fqn);
  if (!e) return false;
  return hasTag(e, TAG_BUSINESS) || ancestors(s, fqn).some((a) => hasTag(s.elements.get(a)!, TAG_BUSINESS));
}

export function contractElements(s: Structure): C4Element[] {
  return [...s.elements.values()].filter(isContract);
}


/** 模块名 → 元素 fqn（只含 #contract 元素）。 */
export function elementOfModule(s: Structure): Map<string, string> {
  return new Map(contractElements(s).map((e) => [moduleNameOf(e.fqn), e.fqn]));
}

export const THEORY_MODULE_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
export const THEORY_RESERVED_MODULES: ReadonlySet<string> = new Set(["contract", "Vdm"]);

export function theoryFileOf(module: string): string {
  return `${module}.vdmsl`;
}

export function isValidTheoryModuleName(name: string): boolean {
  return THEORY_MODULE_RE.test(name) && !THEORY_RESERVED_MODULES.has(name);
}

/**
 * 每个理论模块 → 经理论依赖链传递 import 它的 #contract 元素 fqn 列表（已排序）。
 * 只沿理论模块展开传递闭包；Contract Box 之间的 import 不跨盒子传递。
 */
export function theoryImporters(
  s: Structure,
  theoryModules: ReadonlySet<string>,
  importsOf: (module: string) => readonly string[],
): Map<string, readonly string[]> {
  const owner = elementOfModule(s);
  const byTheory = new Map<string, Set<string>>();
  for (const t of theoryModules) byTheory.set(t, new Set());
  for (const [mod, fqn] of owner) {
    const visited = new Set<string>();
    const queue = [...importsOf(mod)];
    while (queue.length > 0) {
      const next = queue.shift()!;
      if (!theoryModules.has(next) || owner.has(next) || visited.has(next)) continue;
      visited.add(next);
      byTheory.get(next)!.add(fqn);
      for (const dep of importsOf(next)) queue.push(dep);
    }
  }
  return new Map([...byTheory].map(([t, fqns]) => [t, [...fqns].sort()]));
}

/** 模块名 → 诊断归属（#contract 盒子 → element；理论模块 → theory；其余 → global）。 */
export function subjectOfModule(
  s: Structure,
  theoryModules: ReadonlySet<string>,
  importers: ReadonlyMap<string, readonly string[]>,
): (module: string) => Subject {
  const owner = elementOfModule(s);
  return (m) => {
    const fqn = owner.get(m);
    if (fqn !== undefined) return element(fqn);
    if (theoryModules.has(m)) return theory(m, importers.get(m) ?? []);
    return global;
  };
}
