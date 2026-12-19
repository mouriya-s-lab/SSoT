import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { LikeC4 } from "likec4";
import { cacheEnabled, cacheGet, cachePut, recordProfile, singleFlight } from "../cache";
import { loadLikeC4 } from "../install";
import { type Diagnostic, type Position, diag, global } from "../diag";
import { type UnknownRecord, asRecord } from "../guard";
import { filesUnder } from "../readings";

export type Metadata = Readonly<Record<string, string | readonly string[]>>;

export interface C4Element {
  readonly fqn: string;
  readonly title: string;
  readonly description: string;
  readonly kind: string;
  /** null：元素没有写 technology。 */
  readonly technology: string | null;
  /** 元素或其种类在 style 里声明的 icon（如 tech:go）；null：没有声明。 */
  readonly icon: string | null;
  readonly parent: string | null;
  readonly children: readonly string[];
  readonly tags: readonly string[];
  readonly metadata: Metadata;
  readonly at: Position | null;
}

export interface C4Relation {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  /** null：关系没有写种类。 */
  readonly kind: string | null;
  readonly title: string | null;
  /** 关系自己的 description；没写时为空串。 */
  readonly description: string;
  readonly tags: readonly string[];
  readonly metadata: Metadata;
  readonly at: Position | null;
}

export type ViewType = "element" | "dynamic" | "deployment";

/** 视图里画出的一条箭头：LikeC4 把关系提升到视图里可见的最近祖先之后的结果。 */
export interface C4ViewEdge {
  readonly source: string;
  readonly target: string;
  /** null：合并了多条关系且没有一条直接连在这两个节点之间。 */
  readonly label: string | null;
  /** 这条箭头合并的模型关系（C4Relation.id）。 */
  readonly relations: readonly string[];
}

/** 部署视图里画出的部署节点或实例；id 是部署模型里的路径（如 `coreNet.ledger`）。 */
export type C4DeploymentPlacement =
  | { readonly kind: "node"; readonly id: string; readonly title: string; readonly nodeKind: string; readonly icon: string | null; readonly parent: string | null; readonly tags: readonly string[]; readonly description: string; readonly technology: string | null }
  | { readonly kind: "instance"; readonly id: string; readonly title: string; readonly element: string; readonly parent: string | null; readonly tags: readonly string[]; readonly description: string; readonly technology: string | null };

/** 部署视图计算后的节点与箭头，端点是部署路径。 */
export interface C4DeploymentLayout {
  readonly placements: readonly C4DeploymentPlacement[];
  readonly edges: readonly C4ViewEdge[];
}

/** 视图里会定下图的样子、因而禁止由作者书写的规则。 */
export type ViewRuleKind = "group" | "rank" | "autoLayout" | "style" | "globalStyle";

/** 作者在源码里写下的一条视图规则；逻辑视图与部署图的形状、颜色、图例、分组与纵向顺序都由 `ssot render` 计算。 */
export interface C4ViewRule {
  readonly kind: ViewRuleKind;
  readonly at: Position | null;
}

export interface C4View {
  readonly id: string;
  readonly type: ViewType;
  readonly viewOf: string | null;
  readonly title: string | null;
  /** 视图自己的 description；没写时为空串。 */
  readonly description: string;
  /** 计算后（展开 include 规则）的元素节点。 */
  readonly nodes: readonly string[];
  /** 计算后的箭头，端点都是 nodes 里的元素。 */
  readonly edges: readonly C4ViewEdge[];
  /** 部署视图的部署节点、实例与它们之间的箭头；不是部署视图时为 null。 */
  readonly deployment: C4DeploymentLayout | null;
  /** 作者在视图声明里写下的规则（按源码次序），元素视图与部署视图都收。 */
  readonly writtenRules: readonly C4ViewRule[];
  /** false：LikeC4 自动生成的视图（没有源位置）。 */
  readonly declared: boolean;
  readonly at: Position | null;
}

export interface C4CodeRefEntry {
  readonly element: string;
  readonly values: readonly string[];
  readonly at: Position | null;
}

export interface Structure {
  readonly elements: ReadonlyMap<string, C4Element>;
  readonly deployments: ReadonlyMap<string, C4DeploymentPlacement>;
  readonly relations: readonly C4Relation[];
  readonly views: readonly C4View[];
  /** `views { ... }` 块里写在视图之外的样式规则；它们作用到块内的每张视图。 */
  readonly viewBlockRules: readonly C4ViewRule[];
  readonly codeRefEntries: readonly C4CodeRefEntry[];
  readonly spec: {
    readonly elementKinds: readonly string[];
    readonly relationKinds: readonly string[];
    readonly tags: readonly string[];
  };
}

export type C4Result =
  | { readonly kind: "ok"; readonly structure: Structure; readonly diagnostics: readonly Diagnostic[] }
  | { readonly kind: "failed"; readonly diagnostics: readonly Diagnostic[] };

type Located = { uri: string; range: { start: { line: number; character: number } } } | null | undefined;

function position(loc: Located): Position | null {
  if (!loc) return null;
  return { file: fileURLToPath(loc.uri), line: loc.range.start.line + 1, col: loc.range.start.character + 1 };
}

function viewType(t: string): ViewType {
  switch (t) {
    case "element":
    case "dynamic":
    case "deployment":
      return t;
    default:
      throw new Error(`LikeC4 返回了未知的视图类型 ${t}`);
  }
}

/** 计算视图里不保留 view 规则；作者写过哪些规则只能读工作区文档的解析结果。 */
const RULE_KINDS: Readonly<Record<string, ViewRuleKind>> = {
  ViewRuleGroup: "group",
  ViewRuleRank: "rank",
  ViewRuleAutoLayout: "autoLayout",
  ViewRuleStyle: "style",
  ViewRuleGlobalStyle: "globalStyle",
  DeploymentViewRuleStyle: "style",
};

/** 只挑元素、不改图的样子，不是禁止项。 */
const HARMLESS_RULE_TYPES: Readonly<Record<string, true>> = {
  ViewRulePredicate: true,
  ViewRuleGlobalPredicateRef: true,
  DeploymentViewRulePredicate: true,
  ViewRuleAncestors: true,
};

function rulePosition(node: UnknownRecord, file: string): Position | null {
  const start = asRecord(asRecord(asRecord(node.$cstNode)?.range)?.start);
  const [line, character] = [start?.line, start?.character];
  if (typeof line !== "number" || typeof character !== "number") return null;
  return { file, line: line + 1, col: character + 1 };
}

function viewRule(rule: unknown, file: string): C4ViewRule | null {
  const node = asRecord(rule);
  const type = node?.$type;
  if (node === null || typeof type !== "string") throw new Error("LikeC4 的视图规则没有 $type");
  if (HARMLESS_RULE_TYPES[type] === true) return null;
  const kind = RULE_KINDS[type];
  if (kind === undefined) throw new Error(`LikeC4 返回了未知的视图规则 ${type}；无法判定作者写了什么`);
  return { kind, at: rulePosition(node, file) };
}

function documentsOf(compiler: unknown): readonly unknown[] {
  const services = asRecord(asRecord(asRecord(compiler)?.languageServices)?.services);
  const documents = asRecord(asRecord(asRecord(services?.shared)?.workspace)?.LangiumDocuments);
  const all = documents?.all;
  if (all === null || typeof all !== "object" || !(Symbol.iterator in all))
    throw new Error("LikeC4 没有暴露工作区文档，无法检查视图里写下的规则");
  return [...(all as Iterable<unknown>)];
}

/** 元素视图与部署视图声明里的规则按视图 id 收集；`views` 块里视图之外的样式规则另收一份。 */
function writtenViewRules(compiler: unknown): { readonly views: ReadonlyMap<string, readonly C4ViewRule[]>; readonly blocks: readonly C4ViewRule[] } {
  const views = new Map<string, readonly C4ViewRule[]>();
  const blocks: C4ViewRule[] = [];
  for (const document of documentsOf(compiler)) {
    const doc = asRecord(document);
    const ast = asRecord(asRecord(doc?.parseResult)?.value);
    if (ast?.$type !== "LikeC4Grammar") continue;
    const uri = typeof doc?.uri === "string" ? doc.uri : doc?.uri === undefined ? null : String(doc.uri);
    if (uri === null || !uri.startsWith("file:")) continue;
    const file = fileURLToPath(uri);
    for (const declared of Array.isArray(ast.views) ? ast.views : []) {
      const block = asRecord(declared);
      for (const rule of Array.isArray(block?.styles) ? block.styles : []) {
        const mapped = viewRule(rule, file);
        if (mapped !== null) blocks.push(mapped);
      }
      for (const declaredView of Array.isArray(block?.views) ? block.views : []) {
        const view = asRecord(declaredView);
        if ((view?.$type !== "ElementView" && view?.$type !== "DeploymentView") || typeof view.name !== "string") continue;
        const body = asRecord(view.body);
        views.set(view.name, (Array.isArray(body?.rules) ? body.rules : []).flatMap((rule) => {
          const mapped = viewRule(rule, file);
          return mapped === null ? [] : [mapped];
        }));
      }
    }
  }
  return { views, blocks };
}

function metadataStringValue(node: unknown): string {
  const rec = asRecord(node);
  if (typeof rec?.text === "string") return rec.text;
  if (typeof rec?.markdown === "string") return rec.markdown;
  return "";
}

function writtenCodeRefs(compiler: unknown): readonly C4CodeRefEntry[] {
  const out: C4CodeRefEntry[] = [];
  for (const document of documentsOf(compiler)) {
    const doc = asRecord(document);
    const ast = asRecord(asRecord(doc?.parseResult)?.value);
    if (ast?.$type !== "LikeC4Grammar") continue;
    const uri = typeof doc?.uri === "string" ? doc.uri : doc?.uri === undefined ? null : String(doc.uri);
    if (uri === null || !uri.startsWith("file:")) continue;
    const file = fileURLToPath(uri);
    const walk = (item: unknown, prefix: string): void => {
      const node = asRecord(item);
      if (node === null) return;
      let fqn: string | null = null;
      if (node.$type === "Element" && typeof node.name === "string") {
        fqn = prefix ? `${prefix}.${node.name}` : node.name;
      } else if (node.$type === "ExtendElement") {
        const refText = asRecord(asRecord(node.element)?.$cstNode)?.text;
        if (typeof refText === "string" && refText.trim() !== "") fqn = refText.trim();
      }
      if (fqn === null) return;
      const body = asRecord(node.body);
      for (const prop of Array.isArray(body?.props) ? body.props : []) {
        const propRec = asRecord(prop);
        if (propRec?.$type !== "MetadataBody") continue;
        for (const attr of Array.isArray(propRec.props) ? propRec.props : []) {
          const attrRec = asRecord(attr);
          if (attrRec?.$type !== "MetadataAttribute" || attrRec.key !== "codeRef") continue;
          const valRec = asRecord(attrRec.value);
          let values: string[] = [];
          if (valRec?.$type === "MarkdownOrString") {
            values = [metadataStringValue(valRec)];
          } else if (valRec?.$type === "MetadataArray") {
            values = (Array.isArray(valRec.values) ? valRec.values : []).map(metadataStringValue);
          }
          out.push({ element: fqn, values, at: rulePosition(attrRec, file) });
        }
      }
      for (const child of Array.isArray(body?.elements) ? body.elements : []) walk(child, fqn);
    };
    for (const model of Array.isArray(ast.models) ? ast.models : []) {
      const modelRec = asRecord(model);
      for (const el of Array.isArray(modelRec?.elements) ? modelRec.elements : []) walk(el, "");
    }
  }
  return out;
}

const LIKEC4_EXTENSIONS: readonly string[] = [".c4", ".likec4", ".like-c4"];
const LIKEC4_SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set(["node_modules", ".git", ".svn", ".yarn", ".pnpm"]);

interface DocumentBuilder {
  update(changed: readonly unknown[], deleted: readonly unknown[]): Promise<unknown>;
}

function isDocumentBuilder(value: unknown): value is DocumentBuilder {
  return typeof asRecord(value)?.update === "function";
}

function documentBuilderOf(compiler: unknown): DocumentBuilder {
  const services = asRecord(asRecord(asRecord(compiler)?.languageServices)?.services);
  const builder = asRecord(asRecord(services?.shared)?.workspace)?.DocumentBuilder;
  if (!isDocumentBuilder(builder)) throw new Error("LikeC4 没有暴露文档构建器，无法按文件清单加载结构文件");
  return builder;
}

interface SharedLikeC4 {
  readonly dir: string;
  readonly compiler: LikeC4;
  loaded: Map<string, unknown>;
}

let sharedWorkspace: SharedLikeC4 | null = null;
let compileChain: Promise<void> = Promise.resolve();

process.on("exit", () => {
  if (sharedWorkspace !== null) rmSync(sharedWorkspace.dir, { recursive: true, force: true });
});

async function getSharedWorkspace(): Promise<SharedLikeC4> {
  if (sharedWorkspace !== null) return sharedWorkspace;
  const dir = mkdtempSync("/tmp/ssot-likec4-");
  try {
    const compiler = await (await loadLikeC4()).LikeC4.fromWorkspace(dir, { logger: false, printErrors: false, throwIfInvalid: false, watch: false });
    sharedWorkspace = { dir, compiler, loaded: new Map() };
    return sharedWorkspace;
  } catch (err) {
    rmSync(dir, { recursive: true, force: true });
    throw err;
  }
}

async function resetSharedWorkspace(): Promise<void> {
  const prev = sharedWorkspace;
  sharedWorkspace = null;
  if (prev === null) return;
  try {
    await prev.compiler.dispose();
  } catch {
  } finally {
    rmSync(prev.dir, { recursive: true, force: true });
  }
}

export async function disposeLikeC4(): Promise<void> {
  await resetSharedWorkspace();
}

interface SerializedC4Ok {
  readonly kind: "ok";
  readonly diagnostics: readonly Diagnostic[];
  readonly structure: {
    readonly elements: readonly (readonly [string, C4Element])[];
    readonly deployments: readonly (readonly [string, C4DeploymentPlacement])[];
    readonly relations: readonly C4Relation[];
    readonly views: readonly C4View[];
    readonly viewBlockRules: readonly C4ViewRule[];
    readonly codeRefEntries: readonly C4CodeRefEntry[];
    readonly spec: Structure["spec"];
  };
}

type SerializedC4 = SerializedC4Ok | { readonly kind: "failed"; readonly diagnostics: readonly Diagnostic[] };

function c4CacheKey(root: string, files: readonly string[]): string | null {
  if (!cacheEnabled()) return null;
  try {
    const hasher = new Bun.CryptoHasher("sha256");
    hasher.update("likec4-v2\0");
    for (const file of files) {
      hasher.update(`${relative(root, file)}\0`);
      hasher.update(readFileSync(file));
      hasher.update("\0");
    }
    return `c4-${hasher.digest("hex")}`;
  } catch {
    return null;
  }
}

function encodeC4Cache(result: C4Result, files: readonly string[]): string {
  const payload: SerializedC4 = result.kind === "failed"
    ? result
    : {
        kind: "ok",
        diagnostics: result.diagnostics,
        structure: {
          elements: [...result.structure.elements.entries()],
          deployments: [...result.structure.deployments.entries()],
          relations: result.structure.relations,
          views: result.structure.views,
          viewBlockRules: result.structure.viewBlockRules,
          codeRefEntries: result.structure.codeRefEntries,
          spec: result.structure.spec,
        },
      };
  const replacements: { readonly literal: string; readonly token: string }[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    const token = `__SSOT_C4_FILE_${i}__`;
    replacements.push({ literal: JSON.stringify(file).slice(1, -1), token });
    try {
      const real = realpathSync(file);
      if (real !== file) replacements.push({ literal: JSON.stringify(real).slice(1, -1), token });
    } catch {
    }
  }
  replacements.sort((a, b) => b.literal.length - a.literal.length);
  let text = JSON.stringify(payload);
  for (const { literal, token } of replacements) text = text.replaceAll(literal, token);
  return text;
}

function decodeC4Cache(raw: string, files: readonly string[]): C4Result {
  let text = raw;
  for (let i = 0; i < files.length; i++) {
    text = text.replaceAll(`__SSOT_C4_FILE_${i}__`, JSON.stringify(files[i]!).slice(1, -1));
  }
  const parsed = JSON.parse(text) as SerializedC4;
  if (parsed.kind === "failed") return parsed;
  return {
    kind: "ok",
    diagnostics: parsed.diagnostics,
    structure: {
      elements: new Map(parsed.structure.elements),
      deployments: new Map(parsed.structure.deployments),
      relations: parsed.structure.relations,
      views: parsed.structure.views,
      viewBlockRules: parsed.structure.viewBlockRules,
      codeRefEntries: parsed.structure.codeRefEntries,
      spec: parsed.structure.spec,
    },
  };
}

export async function compileLikeC4(dir: string): Promise<C4Result> {
  const t0 = performance.now();
  const root = resolve(dir);
  const files = filesUnder(root, (name) => LIKEC4_EXTENSIONS.some((ext) => name !== ext && name.endsWith(ext)), (name) => LIKEC4_SKIPPED_DIRECTORIES.has(name));
  const key = c4CacheKey(root, files);
  const tryRead = (): C4Result | null => {
    if (key === null) return null;
    const hit = cacheGet(key);
    if (hit === null) return null;
    try {
      const decoded = decodeC4Cache(hit, files);
      recordProfile("c4", true, performance.now() - t0);
      return decoded;
    } catch {
      return null;
    }
  };
  const runCompile = async (): Promise<C4Result> => {
    const previous = compileChain;
    let release!: () => void;
    compileChain = new Promise<void>((resolveNext) => { release = resolveNext; });
    await previous;
    try {
      const again = tryRead();
      if (again !== null) return again;
      const result = await compileFiles(files);
      recordProfile("c4", false, performance.now() - t0);
      if (key !== null) cachePut(key, encodeC4Cache(result, files));
      return result;
    } finally {
      release();
    }
  };
  return key !== null ? singleFlight(key, tryRead, runCompile) : runCompile();
}

async function compileFiles(files: readonly string[]): Promise<C4Result> {
  const ws = await getSharedWorkspace();
  const { compiler } = ws;
  try {
    const nextPaths = new Set(files);
    const deleted: unknown[] = [];
    for (const [path, uri] of ws.loaded) {
      if (!nextPaths.has(path)) deleted.push(uri);
    }
    const nextLoaded = new Map<string, unknown>();
    const changed: unknown[] = [];
    for (const file of files) {
      const uri = compiler.workspaceURI.with({ path: file });
      nextLoaded.set(file, uri);
      changed.push(uri);
    }
    await documentBuilderOf(compiler).update(changed, deleted);
    ws.loaded = nextLoaded;
    const errors = compiler.getErrors();
    if (errors.length > 0) {
      return {
        kind: "failed",
        diagnostics: errors.map((e) =>
          diag("compile.c4", global, { file: e.sourceFsPath, line: e.range.start.line + 1, col: e.range.start.character + 1 }, e.message),
        ),
      };
    }
    const model = await compiler.computedModel();
    const ls = compiler.languageServices;
    const elements = new Map<string, C4Element>();
    for (const e of model.elements()) {
      elements.set(e.id, {
        fqn: e.id,
        title: e.title,
        description: e.description.text ?? "",
        kind: e.kind,
        technology: e.technology ?? null,
        icon: e.icon ?? null,
        parent: e.parent?.id ?? null,
        children: [...e.children()].map((c) => c.id),
        tags: [...e.tags],
        metadata: e.metadata ?? {},
        at: position(ls.locate({ element: e.id })),
      });
    }
    const deployments = new Map<string, C4DeploymentPlacement>();
    for (const d of model.deployment.elements()) {
      const id = d.id;
      const parent = d.parent?.id ?? null;
      if (d.isInstance()) {
        const own = d.$instance;
        deployments.set(id, { kind: "instance", id, parent, element: own.element, title: own.title ?? "", tags: own.tags ?? [], description: own.description?.txt ?? "", technology: own.technology ?? null });
      } else {
        deployments.set(id, { kind: "node", id, parent, nodeKind: d.kind, title: d.title, tags: d.tags, description: d.description.text ?? "", technology: d.technology ?? null, icon: d.icon ?? null });
      }
    }
    const relations: C4Relation[] = [...model.relationships()].map((r) => ({
      id: r.id,
      source: r.source.id,
      target: r.target.id,
      kind: r.kind ?? null,
      title: r.title ?? null,
      description: r.description.text ?? "",
      tags: [...r.tags],
      metadata: r.metadata ?? {},
      at: position(ls.locate({ relation: r.id })),
    }));
    const written = writtenViewRules(compiler);
    const codeRefEntries = writtenCodeRefs(compiler);
    const views: C4View[] = [...model.views()].map((v) => {
      const at = position(ls.locate({ view: v.id }));
      return {
        id: v.id,
        type: viewType(v._type),
        viewOf: v.viewOf?.id ?? null,
        title: v.title ?? null,
        description: v.$view.description?.txt ?? "",
        nodes: [...v.nodes()].flatMap((n) => (n.element ? [n.element.id] : [])),
        edges: [...v.edges()].flatMap((e) => (e.source.element && e.target.element ? [{ source: e.source.element.id, target: e.target.element.id, label: e.label ?? null, relations: [...e.$edge.relations] }] : [])),
        deployment: v.isDeploymentView() ? {
          placements: (() => {
            const placements: C4DeploymentPlacement[] = [...v.nodes()].map((n): C4DeploymentPlacement => {
              const common = { id: n.id, title: n.title, parent: n.deployment?.parent?.id ?? null, tags: [...n.tags], description: n.description.text ?? "", technology: n.technology ?? null };
              return n.deployment?.isInstance() ? { kind: "instance", element: n.deployment.element.id, ...common } : { kind: "node", nodeKind: n.kind, icon: n.deployment?.icon ?? null, ...common };
            });
            const shown = new Set(placements.map((p) => p.id));
            for (const n of [...v.nodes()]) {
              for (let p = n.deployment?.parent ?? null; p !== null && !shown.has(p.id); p = p.parent) {
                shown.add(p.id);
                placements.push({ kind: "node", id: p.id, title: p.title, nodeKind: p.kind, icon: p.icon ?? null, parent: p.parent?.id ?? null, tags: [...p.tags], description: p.description.text ?? "", technology: p.technology ?? null });
              }
            }
            return placements;
          })(),
          edges: [...v.edges()].map((e) => ({ source: e.source.id, target: e.target.id, label: e.label ?? null, relations: [...e.$edge.relations] })),
        } : null,
        writtenRules: written.views.get(v.id) ?? [],
        declared: at !== null,
        at,
      };
    });
    const viewIds = new Set(views.map((v) => v.id));
    for (const id of written.views.keys())
      if (!viewIds.has(id)) throw new Error(`LikeC4 的视图声明 ${id} 没有对应的视图`);
    const spec = model.specification;
    return {
      kind: "ok",
      diagnostics: [],
      structure: {
        elements,
        deployments,
        relations,
        views,
        viewBlockRules: written.blocks,
        codeRefEntries,
        spec: {
          elementKinds: Object.keys(spec.elements ?? {}),
          relationKinds: Object.keys(spec.relationships ?? {}),
          tags: Object.keys(spec.tags ?? {}),
        },
      },
    };
  } catch (err) {
    await resetSharedWorkspace();
    throw err;
  }
}
