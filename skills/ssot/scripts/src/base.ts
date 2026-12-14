// `check --scope <视图> --base <rev>`：列出 <rev> 之后落在作用域之外的设计改动，并提示应交给哪个叶子。只提示，不影响退出码。
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { withTempDir } from "./tempdir";
import { basename, dirname, join, relative } from "node:path";
import { type C4DeploymentPlacement, type Structure, compileLikeC4 } from "./compile/likec4";
import type { QuintModule } from "./compile/quint";
import { assertNever, element, relation, view } from "./diag";
import { type Scope, inScope } from "./scope";
import { moduleNameOf, theoryImporters } from "./model";
import { type DesignFiles, groupPathOf, scanDesign, sourceIn } from "./readings";
import { type Slice, behaviorSlice, contractSlice, deploymentSlice, elementSlice, relationSlice, theorySlice, viewSlice } from "./slices";

export interface Change {
  readonly path: string;
  readonly what: string;
  /** null：不属于任何切片（不是三种载体的文件）。 */
  readonly owner: Slice | null;
}

export type BaseResult = { readonly kind: "ok"; readonly changes: readonly Change[] } | { readonly kind: "failed"; readonly message: string };

function git(cwd: string, args: readonly string[]): { readonly ok: boolean; readonly out: string } {
  const r = Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "pipe", stderr: "pipe" });
  return { ok: r.exitCode === 0, out: r.exitCode === 0 ? r.stdout.toString() : r.stderr.toString() };
}

const nulList = (text: string): string[] => text.split("\0").filter((p) => p.length > 0);

const CARRIER_DIRS: ReadonlySet<string> = new Set(["structure", "contract", "theory", "behavior"]);

function scanImportsText(text: string): readonly string[] {
  const clean = text.replace(/--[^\n]*/g, "");
  const header = clean.match(/\bimports\b([\s\S]*?)\b(?:exports|definitions)\b/);
  if (!header) return [];
  return [...header[1]!.matchAll(/\bfrom\s+([A-Za-z][A-Za-z0-9_]*)\b/g)].map((m) => m[1]!);
}

type RevScan = { readonly kind: "ok"; readonly design: DesignFiles } | { readonly kind: "failed"; readonly message: string };

function scanRev(toplevel: string, rel: string, rev: string, dir: string): RevScan {
  const listed = git(toplevel, ["ls-tree", "-r", "-z", "--name-only", rev, "--", rel || "."]);
  if (!listed.ok) return { kind: "failed", message: listed.out.trim() };
  const raw = join(dir, "rev");
  mkdirSync(raw, { recursive: true });
  for (const file of nulList(listed.out)) {
    const path = relative(rel, file);
    if (!CARRIER_DIRS.has(path.split("/")[0]!)) continue;
    const target = join(raw, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, "");
  }
  return { kind: "ok", design: scanDesign(raw) };
}

/** 在 <rev> 时、解释 reading 的物化视图里 structure/*.c4 编译出的结构；那时没有结构文件时为空结构。 */
async function structureAt(toplevel: string, rel: string, rev: string, revDesign: DesignFiles, reading: string, dir: string): Promise<Structure | string> {
  const target = join(dir, "structure");
  mkdirSync(target, { recursive: true });
  for (const g of revDesign.groups.values()) {
    if (!g.path.startsWith("structure/") || !g.path.endsWith(".c4")) continue;
    const source = sourceIn(revDesign, g.path, reading);
    if (source === null) continue;
    const shown = git(toplevel, ["show", `${rev}:${join(rel, source)}`]);
    if (!shown.ok) return shown.out.trim();
    const to = join(target, relative("structure", g.path));
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, shown.out);
  }
  const c4 = await compileLikeC4(target);
  return c4.kind === "ok" ? c4.structure : `${rev} 时的结构编译失败：${c4.diagnostics.map((d) => d.message).join("；")}`;
}

/** 结构里改动过的元素、关系与视图（按模型 API 的投影比较，不比较文本）。 */
function structureChanges(before: Structure, after: Structure, scope: Scope, path: string): Change[] {
  const out: Change[] = [];
  const pickElement = (s: Structure, fqn: string): string => {
    const e = s.elements.get(fqn);
    return e ? JSON.stringify([e.kind, e.title, e.description, [...e.tags].sort(), e.metadata, e.parent, e.technology, e.icon]) : "";
  };
  for (const fqn of new Set([...before.elements.keys(), ...after.elements.keys()])) {
    if (pickElement(before, fqn) === pickElement(after, fqn)) continue;
    if (inScope(scope, element(fqn))) continue;
    const s = after.elements.has(fqn) ? after : before;
    out.push({ path, what: `元素 ${fqn}${after.elements.has(fqn) ? (before.elements.has(fqn) ? " 改动" : " 新增") : " 删除"}`, owner: elementSlice(s, fqn) });
  }
  const relationKeys = (s: Structure): Map<string, { source: string; target: string }> =>
    new Map(s.relations.map((r) => [JSON.stringify([r.source, r.target, r.kind, r.title, [...r.tags].sort(), r.metadata]), { source: r.source, target: r.target }]));
  const rb = relationKeys(before);
  const ra = relationKeys(after);
  for (const [key, r] of [...[...rb].filter(([k]) => !ra.has(k)), ...[...ra].filter(([k]) => !rb.has(k))]) {
    if (inScope(scope, relation(r.source, r.target))) continue;
    out.push({ path, what: `关系 ${r.source} -> ${r.target}${ra.has(key) ? " 新增或改动" : " 删除或改动"}`, owner: relationSlice(ra.has(key) ? after : before, r.source, r.target) });
  }
  const pickView = (s: Structure, id: string): string => {
    const v = s.views.find((x) => x.id === id);
    return v ? JSON.stringify([v.type, v.viewOf, [...v.nodes].sort(), v.title, v.description]) : "";
  };
  for (const id of new Set([...before.views, ...after.views].filter((v) => v.declared).map((v) => v.id))) {
    if (pickView(before, id) === pickView(after, id) || inScope(scope, view(id))) continue;
    out.push({ path, what: `视图 ${id}`, owner: viewSlice(after.views.some((v) => v.id === id) ? after : before, id) });
  }
  const pickDeployment = (p: C4DeploymentPlacement): string => {
    const common = [p.kind, p.title, p.description, [...p.tags].sort(), p.technology, p.parent];
    switch (p.kind) {
      case "node": return JSON.stringify([...common, p.nodeKind, p.icon]);
      case "instance": return JSON.stringify([...common, p.element]);
      default: return assertNever(p);
    }
  };
  for (const id of new Set([...before.deployments.keys(), ...after.deployments.keys()])) {
    const old = before.deployments.get(id);
    const next = after.deployments.get(id);
    if (old && next && pickDeployment(old) === pickDeployment(next)) continue;
    const placement = next ?? old!;
    const what = `部署${placement.kind === "node" ? "节点" : "实例"} ${id} ${next ? (old ? "改动" : "新增") : "删除"}`;
    out.push({ path, what, owner: deploymentSlice(next ? after : before, id) });
  }
  return out;
}

export async function baseChanges(
  root: string,
  rev: string,
  scope: Extract<Scope, { kind: "view" }>,
  current: Structure,
  behavior: readonly QuintModule[],
  ownerOfModule: ReadonlyMap<string, string>,
  theoryImportersOfModule: ReadonlyMap<string, readonly string[]> = new Map(),
  reading: string | null = null,
): Promise<BaseResult> {
  const design = realpathSync(root);
  const top = git(design, ["rev-parse", "--show-toplevel"]);
  if (!top.ok) return { kind: "failed", message: `设计目录不在 git 仓库里：${top.out.trim()}` };
  const toplevel = top.out.trim();
  if (!git(toplevel, ["rev-parse", "--verify", `${rev}^{commit}`]).ok) return { kind: "failed", message: `找不到提交 ${rev}` };
  const rel = relative(toplevel, design);
  const name = reading ?? "";
  return withTempDir<BaseResult>("/tmp/ssot-base-", async (dir) => {
    const scanned = scanRev(toplevel, rel, rev, dir);
    if (scanned.kind === "failed") return { kind: "discard", value: { kind: "failed", message: scanned.message } };
    const revDesign = scanned.design;
    const worktree = scanDesign(design);
    const changed = new Set([
      ...nulList(git(toplevel, ["diff", "--name-only", "--no-renames", "-z", rev, "--", rel || "."]).out),
      ...nulList(git(toplevel, ["ls-files", "--others", "--exclude-standard", "-z", "--", rel || "."]).out),
    ]);
    const visibleInReading = (path: string): boolean => {
      const group = groupPathOf(path);
      if (!worktree.groups.has(group) && !revDesign.groups.has(group)) return true;
      return path === sourceIn(worktree, group, name) || path === sourceIn(revDesign, group, name);
    };
    const changes: Change[] = [];
    let structureTouched: string | null = null;
    let revImporters: ReadonlyMap<string, readonly string[]> | null = null;
    const importersAtRev = (): ReadonlyMap<string, readonly string[]> => {
      if (revImporters !== null) return revImporters;
      const revTheories = new Set<string>();
      const revImports = new Map<string, readonly string[]>();
      for (const g of revDesign.groups.values()) {
        const [rdir, ...rrest] = g.path.split("/");
        if ((rdir !== "contract" && rdir !== "theory") || !g.path.endsWith(".vdmsl")) continue;
        const source = sourceIn(revDesign, g.path, name);
        if (source === null) continue;
        const shown = git(toplevel, ["show", `${rev}:${join(rel, source)}`]);
        if (!shown.ok) continue;
        const deps = scanImportsText(shown.out);
        const module = basename(rrest.join("/"), ".vdmsl");
        if (rdir === "theory") {
          revTheories.add(module);
          revImports.set(module, deps);
        } else revImports.set(moduleNameOf(module), deps);
      }
      revImporters = theoryImporters(current, revTheories, (m) => revImports.get(m) ?? []);
      return revImporters;
    };
    for (const file of [...changed].sort()) {
      const path = relative(rel, file);
      if (!visibleInReading(path)) continue;
      const [dirName, ...restParts] = groupPathOf(path).split("/");
      const carrier = restParts.join("/");
      if (dirName === ".gen" || path === "requirements.md" || dirName === "explain") continue;
      if (dirName === "structure" && carrier.endsWith(".c4")) {
        structureTouched ??= path;
        continue;
      }
      if (dirName === "theory" && carrier.endsWith(".vdmsl")) {
        const module = basename(carrier, ".vdmsl");
        const currentFile = join(design, path);
        const fqns = existsSync(currentFile)
          ? (theoryImportersOfModule.get(module) ?? [])
          : (importersAtRev().get(module) ?? []);
        if (!fqns.some((fqn) => scope.nodes.has(fqn))) changes.push({ path, what: `理论模块 ${module}`, owner: theorySlice(module) });
        continue;
      }
      if (dirName === "contract" && carrier.endsWith(".vdmsl")) {
        const fqn = basename(carrier, ".vdmsl");
        if (!scope.nodes.has(fqn)) changes.push({ path, what: `契约模块 ${fqn}`, owner: contractSlice(fqn) });
        continue;
      }
      if (dirName === "behavior" && carrier.endsWith(".qnt")) {
        const module = basename(carrier, ".qnt");
        const q = behavior.find((b) => b.name === module);
        let modules: readonly string[];
        let activeImporters: ReadonlyMap<string, readonly string[]> = theoryImportersOfModule;
        if (q !== undefined) modules = q.contracts;
        else {
          const currentFile = join(design, path);
          const before = existsSync(currentFile) ? null : git(toplevel, ["show", `${rev}:${file}`]);
          if (before !== null) activeImporters = importersAtRev();
          const source = before === null ? readFileSync(currentFile, "utf8") : before.ok ? before.out : "";
          const known = new Set([...ownerOfModule.keys(), ...activeImporters.keys()]);
          modules = [...known].filter((m) => new RegExp(`\\b${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(source));
        }
        const fqnsOf = (m: string): readonly string[] => (ownerOfModule.has(m) ? [ownerOfModule.get(m)!] : (activeImporters.get(m) ?? []));
        if (!modules.some((m) => fqnsOf(m).some((fqn) => scope.nodes.has(fqn)))) changes.push({ path, what: `行为模块 ${module}`, owner: behaviorSlice(module) });
        continue;
      }
      changes.push({ path, what: "不是三种载体的文件", owner: null });
    }
    if (structureTouched !== null) {
      const before = await structureAt(toplevel, rel, rev, revDesign, name, dir);
      if (typeof before === "string") changes.push({ path: structureTouched, what: `无法与 ${rev} 比较结构：${before}`, owner: null });
      else changes.push(...structureChanges(before, current, scope, "structure/"));
    }
    return { kind: "discard", value: { kind: "ok", changes } };
  });
}
