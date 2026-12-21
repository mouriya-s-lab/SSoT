// `ssot hotspots <路径> [--top N] [--since <日期>]`：
// 事后从 git 历史做问题热点溯源：
//   1. 哪个文件、哪个目录/模块的代码改得最多（提交次数、修复提交次数、行改动量 churn）；
//   2. 哪些文件总在同一提交（尤其是修复提交）里协同改动（暴露跨文件/跨边界耦合热点）；
//   3. 从热点文件反推到关键 commit（修复/回滚/高频改动提交及其正文摘要）；
//   4. 从 commit 反推到关联的 issue/PR（汇总每个 #issue 触及的热点 commit 与热点文件，并在 GitHub 远端可用时附上标题与摘要）。
import { existsSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, relative, resolve } from "node:path";

export interface FileHotspot {
  readonly file: string;
  readonly commits: number;
  readonly fixCommits: number;
  readonly added: number;
  readonly deleted: number;
  readonly churn: number;
  readonly score: number;
  readonly issueRefs: readonly number[];
  readonly recentCommits: readonly string[];
}

export interface ModuleHotspot {
  readonly module: string;
  readonly files: number;
  readonly commits: number;
  readonly fixCommits: number;
  readonly churn: number;
  readonly score: number;
  readonly issueRefs: readonly number[];
}

export interface CoChangeHotspot {
  readonly fileA: string;
  readonly fileB: string;
  readonly sharedCommits: number;
  readonly sharedFixCommits: number;
  readonly commits: readonly string[];
}

export interface CommitHotspot {
  readonly hash: string;
  readonly date: string;
  readonly subject: string;
  readonly bodyExcerpt: string;
  readonly isFix: boolean;
  readonly issueRefs: readonly number[];
  readonly hotspotFiles: readonly {
    readonly file: string;
    readonly added: number;
    readonly deleted: number;
  }[];
}

export interface IssueDetail {
  readonly title: string;
  readonly state: string;
  readonly url: string;
  readonly bodyExcerpt: string;
}

export interface IssueHotspot {
  readonly number: number;
  readonly commits: readonly string[];
  readonly hotspotFiles: readonly string[];
  readonly subjects: readonly string[];
  readonly detail: IssueDetail | null;
}

export type HotspotReport =
  | {
      readonly kind: "ok";
      readonly repo: string;
      readonly scope: string;
      readonly totalCommits: number;
      readonly totalFixCommits: number;
      readonly files: readonly FileHotspot[];
      readonly modules: readonly ModuleHotspot[];
      readonly coChanges: readonly CoChangeHotspot[];
      readonly commits: readonly CommitHotspot[];
      readonly issues: readonly IssueHotspot[];
    }
  | {
      readonly kind: "failed";
      readonly message: string;
    };

interface ParsedCommit {
  readonly kind: "change" | "merge";
  readonly hash: string;
  readonly date: string;
  readonly subject: string;
  readonly body: string;
  readonly isFix: boolean;
  readonly issueRefs: readonly number[];
  readonly files: readonly { readonly file: string; readonly added: number; readonly deleted: number }[];
}

const IGNORED_NAMES = new Set([
  "package-lock.json",
  "bun.lock",
  "bun.lockb",
  "pnpm-lock.yaml",
  "yarn.lock",
  "Cargo.lock",
  "go.sum",
  "poetry.lock",
  "uv.lock",
]);

const FIX_PATTERN =
  /\b(fix(?:e[sd])?|bug(?:fix)?|revert|hotfix|race|deadlock|crash|panic|hang|leak|corrupt(?:ion)?|desync|idempoten\w*|re-?entran\w*|retry|timeout|out-of-order|stale|duplicate|inconsisten\w*|rollback)\b|修复|故障|事故|崩溃|死锁|并发|竞态|重入|乱序|晚到|幂等|失步|丢数据|重复|回滚|泄漏|超时/i;

const AUTO_MERGE_SUBJECT = /^(Merge (?:(?:remote-tracking )?branch|tag) '[^']*'(?: of \S+)?) into \S+$/;

function fixSignalText(subject: string, body: string): string {
  const auto = AUTO_MERGE_SUBJECT.exec(subject);
  return `${auto?.[1] ?? subject}\n${body}`;
}

function isIgnoredFile(path: string): boolean {
  if (IGNORED_NAMES.has(basename(path))) return true;
  const parts = path.split("/");
  return parts.includes(".gen") || parts.includes("node_modules") || parts.includes("dist");
}

function extractIssueRefs(text: string): readonly number[] {
  const found = new Set<number>();
  const patterns = [
    /(?:^|[\s([,:;])#(\d+)\b/g,
    /\b(?:GH-|issue\s+#?|fixes\s+#?|closes\s+#?|resolves\s+#?)(\d+)\b/gi,
    /github\.com\/[^/\s]+\/[^/\s]+\/(?:issues|pull)\/(\d+)\b/gi,
  ];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const n = Number(m[1]);
      if (Number.isInteger(n) && n > 0) found.add(n);
    }
  }
  return [...found].sort((a, b) => a - b);
}

function summarizeBody(body: string): string {
  const cleaned = body
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^(Co-Authored-By|Signed-off-by):/i.test(l))
    .join(" ");
  return cleaned.length > 240 ? `${cleaned.slice(0, 237)}...` : cleaned;
}

function moduleOf(file: string, scopeRel: string): string {
  const sub = scopeRel.length > 0 ? relative(scopeRel, file) : file;
  const parts = sub.split("/");
  const prefix = scopeRel.length > 0 ? `${scopeRel}/` : "";
  if (parts.length <= 1) return scopeRel.length > 0 ? scopeRel : ".";
  if (parts.length === 2) return `${prefix}${parts[0]!}`;
  return `${prefix}${parts[0]!}/${parts[1]!}`;
}

const live = new Set<number>();

function killGroup(pid: number): void {
  try {
    process.kill(-pid, "SIGKILL");
  } catch (e) {
    if (!(e instanceof Error && "code" in e && (e.code === "ESRCH" || e.code === "EPERM"))) throw e;
  }
}

process.on("exit", () => {
  for (const pid of live) killGroup(pid);
});

interface SpawnRequest {
  readonly cmd: readonly string[];
  readonly cwd: string;
  readonly input: string;
  readonly deadlineMs: number | null;
}

interface SpawnResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function spawnCollect({ cmd, cwd, input, deadlineMs }: SpawnRequest): Promise<SpawnResult> {
  const proc = Bun.spawn([...cmd], { cwd, stdin: Buffer.from(input), stdout: "pipe", stderr: "pipe", detached: true });
  live.add(proc.pid);
  const timer = deadlineMs === null ? undefined : setTimeout(() => killGroup(proc.pid), deadlineMs);
  try {
    const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    return { code, stdout, stderr };
  } finally {
    clearTimeout(timer);
    killGroup(proc.pid);
    live.delete(proc.pid);
  }
}

async function git(cwd: string, args: readonly string[], input = ""): Promise<{ readonly ok: boolean; readonly out: string }> {
  const r = await spawnCollect({ cmd: ["git", "-C", cwd, ...args], cwd, input, deadlineMs: null });
  return { ok: r.code === 0, out: r.code === 0 ? r.stdout : r.stderr };
}

type NumstatCounts = { kind: "text"; added: number; deleted: number } | { kind: "binary" };
type NumstatEntry =
  | { kind: "plain"; path: string; counts: NumstatCounts }
  | { kind: "rename"; oldPath: string; newPath: string; counts: NumstatCounts };
type LogEntryMode = "numstat" | "name-status";

function assertNever(value: never): never {
  throw new Error(`Unexpected variant: ${JSON.stringify(value)}`);
}

function parseNumstatEntry(token: string, tokens: Iterator<string>): NumstatEntry {
  const firstTab = token.indexOf("\t");
  const secondTab = token.indexOf("\t", firstTab + 1);
  const added = token.slice(0, firstTab);
  const deleted = token.slice(firstTab + 1, secondTab);
  const counts: NumstatCounts = added === "-" || deleted === "-"
    ? { kind: "binary" }
    : { kind: "text", added: Number(added), deleted: Number(deleted) };
  const path = token.slice(secondTab + 1);
  if (path !== "") return { kind: "plain", path, counts };
  const oldPath = tokens.next();
  const newPath = tokens.next();
  if (oldPath.done || newPath.done) throw new Error("Incomplete git numstat rename");
  return { kind: "rename", oldPath: oldPath.value, newPath: newPath.value, counts };
}

function parseNameStatusEntry(token: string, tokens: Iterator<string>): NumstatEntry {
  const status = token.trim();
  const counts: NumstatCounts = { kind: "text", added: 0, deleted: 0 };
  if (/^[RC]\d*$/.test(status)) {
    const oldPath = tokens.next();
    const newPath = tokens.next();
    if (oldPath.done || newPath.done) throw new Error("Incomplete git name-status rename");
    return { kind: "rename", oldPath: oldPath.value, newPath: newPath.value, counts };
  }
  const path = tokens.next();
  if (path.done) throw new Error("Incomplete git name-status entry");
  return { kind: "plain", path: path.value, counts };
}

function parseLogEntry(mode: LogEntryMode, token: string, tokens: Iterator<string>): NumstatEntry {
  switch (mode) {
    case "numstat": return parseNumstatEntry(token, tokens);
    case "name-status": return parseNameStatusEntry(token, tokens);
    default: return assertNever(mode);
  }
}

interface PathEdge {
  readonly renames: ReadonlyMap<string, string>;
  readonly next: PathNode;
}

interface PathNode {
  readonly edges: readonly PathEdge[];
  readonly resolved: Map<string, string | null>;
}

interface PathGraph {
  readonly headFiles: ReadonlySet<string>;
  readonly renamedFrom: ReadonlySet<string>;
}

function settledPath(graph: PathGraph, node: PathNode, path: string): string | null | undefined {
  if (!graph.renamedFrom.has(path) || node.edges.length === 0) return graph.headFiles.has(path) ? path : null;
  return node.resolved.get(path);
}

function resolveToHead(graph: PathGraph, start: PathNode, path: string): string | null {
  const first = settledPath(graph, start, path);
  if (first !== undefined) return first;
  const stack: { readonly node: PathNode; readonly path: string; edge: number }[] = [{ node: start, path, edge: 0 }];
  let result: string | null = null;
  while (stack.length > 0) {
    const top = stack[stack.length - 1]!;
    if (result !== null || top.edge === top.node.edges.length) {
      top.node.resolved.set(top.path, result);
      stack.pop();
      continue;
    }
    const edge = top.node.edges[top.edge]!;
    top.edge++;
    const next = edge.renames.get(top.path) ?? top.path;
    const known = settledPath(graph, edge.next, next);
    if (known === undefined) stack.push({ node: edge.next, path: next, edge: 0 });
    else result = known;
  }
  return result;
}

function entryPath(entry: NumstatEntry): string {
  switch (entry.kind) {
    case "plain": return entry.path;
    case "rename": return entry.newPath;
    default: return assertNever(entry);
  }
}

interface LogRecord {
  readonly fullHash: string;
  readonly parents: readonly string[];
  readonly date: string;
  readonly subject: string;
  readonly body: string;
  readonly entries: readonly NumstatEntry[];
}

function parseRecord(record: string, mode: LogEntryMode): LogRecord {
  const headerEnd = record.indexOf("\x1d");
  const [fullHash = "", parents = "", date = "", subject = "", body = ""] = record.slice(0, headerEnd).split("\x1f");
  const entries: NumstatEntry[] = [];
  const tokens = record.slice(headerEnd + 1).replace(/^\0\n?/, "").split("\0").values();
  for (const token of tokens) if (token) entries.push(parseLogEntry(mode, token, tokens));
  return { fullHash, parents: parents.split(" ").filter(Boolean), date, subject, body, entries };
}

function parseGitLog(raw: string, mode: LogEntryMode): readonly LogRecord[] {
  return raw.split("\x1e").filter(Boolean).map((record) => parseRecord(record, mode));
}

async function isPromisorRepo(toplevel: string): Promise<boolean> {
  const res = await git(toplevel, ["--no-lazy-fetch", "config", "--get-regexp", "^(remote\\..*\\.promisor|extensions\\.partialclone)$"]);
  if (!res.ok) return false;
  let hasPartialExt = false;
  let sawPromisorKey = false;
  for (const raw of res.out.split("\n")) {
    const line = raw.trim();
    if (line.length === 0) continue;
    const space = line.search(/\s/);
    const key = (space === -1 ? line : line.slice(0, space)).toLowerCase();
    const val = (space === -1 ? "" : line.slice(space).trim()).toLowerCase();
    if (key === "extensions.partialclone") {
      if (val.length > 0) hasPartialExt = true;
    } else {
      sawPromisorKey = true;
      if (val === "" || val === "true" || val === "1" || val === "yes" || val === "on") return true;
    }
  }
  return !sawPromisorKey && hasPartialExt;
}

const parentEdge = (commit: string, parent: string): string => `${commit} ${parent}`;

async function otherParentRenames(
  toplevel: string,
  records: readonly LogRecord[],
  pathspec: readonly string[],
): Promise<{ readonly kind: "ok"; readonly renames: ReadonlyMap<string, ReadonlyMap<string, string>> } | { readonly kind: "failed"; readonly message: string }> {
  const edges = records.flatMap((r) => r.parents.slice(1).map((parent) => ({ commit: r.fullHash, parent })));
  const renames = new Map<string, Map<string, string>>();
  if (edges.length === 0) return { kind: "ok", renames };
  const input = edges.map((e) => `${e.commit} ${e.parent}\n`).join("");
  const res = await git(toplevel, ["diff-tree", "--stdin", "--always", "-z", "-r", "-M", "--diff-filter=R", "--name-status", ...pathspec], input);
  if (!res.ok) return { kind: "failed", message: `读取 merge 相对其他父提交的改名失败：${res.out.trim()}` };
  const tokens = res.out.split("\0");
  let next = 0;
  let current: Map<string, string> | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token === "") continue;
    const edge = edges[next];
    if (edge !== undefined && token === edge.commit) {
      current = new Map();
      renames.set(parentEdge(edge.commit, edge.parent), current);
      next++;
      continue;
    }
    const oldPath = tokens[i + 1];
    const newPath = tokens[i + 2];
    if (current === null || !/^R\d*$/.test(token) || !oldPath || !newPath) {
      return { kind: "failed", message: `无法解析 git diff-tree 输出：${token}` };
    }
    current.set(oldPath, newPath);
    i += 2;
  }
  return { kind: "ok", renames };
}

function attributeCommits(
  records: readonly LogRecord[],
  headFiles: ReadonlySet<string>,
  otherRenames: ReadonlyMap<string, ReadonlyMap<string, string>>,
): readonly ParsedCommit[] {
  const empty: ReadonlyMap<string, string> = new Map();
  const firstParent = records.map((r) => new Map(r.entries.flatMap((e) => e.kind === "rename" ? [[e.oldPath, e.newPath] as const] : [])));
  const graph: PathGraph = {
    headFiles,
    renamedFrom: new Set([...firstParent, ...otherRenames.values()].flatMap((m) => [...m.keys()])),
  };
  const head: PathNode = { edges: [], resolved: new Map() };
  const incoming = new Map<string, PathEdge[]>();
  const out: ParsedCommit[] = [];
  for (const [index, { fullHash, parents, date, subject, body, entries }] of records.entries()) {
    const edges = incoming.get(fullHash) ?? [];
    incoming.delete(fullHash);
    const own: PathNode = edges.length === 0
      ? head
      : edges.length === 1 && edges[0]!.renames.size === 0 ? edges[0]!.next : { edges, resolved: new Map() };
    parents.forEach((parent, i) => {
      const renames = i === 0 ? firstParent[index]! : otherRenames.get(parentEdge(fullHash, parent)) ?? empty;
      const into = incoming.get(parent) ?? [];
      if (renames.size > 0 || !into.some((e) => e.renames.size === 0 && e.next === own)) into.push({ renames, next: own });
      incoming.set(parent, into);
    });
    const kind = parents.length > 1 ? "merge" : "change";
    const byPath = new Map<string, { file: string; added: number; deleted: number }>();
    for (const entry of entries) {
      switch (entry.counts.kind) {
        case "binary": break;
        case "text": {
          const file = resolveToHead(graph, own, entryPath(entry));
          if (file === null || isIgnoredFile(file)) break;
          const sum = byPath.get(file) ?? { file, added: 0, deleted: 0 };
          sum.added += entry.counts.added;
          sum.deleted += entry.counts.deleted;
          byPath.set(file, sum);
          break;
        }
        default: assertNever(entry.counts);
      }
    }
    if (byPath.size === 0) continue;
    out.push({
      kind, hash: fullHash.slice(0, 7), date, subject: subject.trim(), body: body.trim(),
      isFix: FIX_PATTERN.test(fixSignalText(subject, body)), issueRefs: extractIssueRefs(`${subject}\n${body}`), files: [...byPath.values()],
    });
  }
  return out;
}

async function hasGitHubRemote(toplevel: string): Promise<boolean> {
  if (process.env.SSOT_GH_DISABLED === "1") return false;
  const r = await git(toplevel, ["--no-lazy-fetch", "remote", "get-url", "origin"]);
  return r.ok && /github\.com[:/]/i.test(r.out);
}

function parseIssueDetail(stdout: string): IssueDetail | null {
  try {
    const parsed = JSON.parse(stdout) as { title?: unknown; state?: unknown; url?: unknown; body?: unknown };
    return {
      title: typeof parsed.title === "string" ? parsed.title : "",
      state: typeof parsed.state === "string" ? parsed.state : "",
      url: typeof parsed.url === "string" ? parsed.url : "",
      bodyExcerpt: typeof parsed.body === "string" ? summarizeBody(parsed.body) : "",
    };
  } catch {
    return null;
  }
}

async function fetchIssueDetail(toplevel: string, issueNumber: number): Promise<IssueDetail | null> {
  for (const kind of ["issue", "pr"] as const) {
    const r = await spawnCollect({ cmd: ["gh", kind, "view", String(issueNumber), "--json", "title,state,url,body"], cwd: toplevel, input: "", deadlineMs: 3000 });
    if (r.code === 0) return parseIssueDetail(r.stdout);
  }
  return null;
}

export interface HotspotOptions {
  readonly top: number;
  readonly since: string | null;
}

interface HotspotTarget {
  readonly real: string;
  readonly cwd: string;
}

async function analyzeHotspots({ real, cwd }: HotspotTarget, options: HotspotOptions): Promise<HotspotReport> {
  const topRes = await git(cwd, ["--no-lazy-fetch", "rev-parse", "--show-toplevel"]);
  if (!topRes.ok) return { kind: "failed", message: `路径不在 git 仓库内：${topRes.out.trim()}` };
  const toplevel = realpathSync(topRes.out.trim());
  const rel = relative(toplevel, real);
  const promisor = await isPromisorRepo(toplevel);
  const entryMode: LogEntryMode = promisor ? "name-status" : "numstat";
  const logArgs: string[] = promisor
    ? [
        "--no-lazy-fetch",
        "log",
        "-z",
        "--no-renames",
        "--topo-order",
        "--full-history",
        "--sparse",
        "--diff-merges=first-parent",
        "--name-status",
        "--date=short",
        "--format=%x1e%H%x1f%P%x1f%ad%x1f%s%x1f%b%x1d",
      ]
    : [
        "log",
        "-z",
        "-M",
        "--topo-order",
        "--full-history",
        "--sparse",
        "--diff-merges=first-parent",
        "--numstat",
        "--date=short",
        "--format=%x1e%H%x1f%P%x1f%ad%x1f%s%x1f%b%x1d",
      ];
  if (options.since !== null) logArgs.push(`--since=${options.since}`);
  const pathspec = rel.length > 0 ? ["--", rel] : [];
  const logRes = await git(toplevel, [...logArgs, ...pathspec]);
  if (!logRes.ok) return { kind: "failed", message: `读取 git 历史失败：${logRes.out.trim()}` };
  const records = parseGitLog(logRes.out, entryMode);
  const emptyOtherRenames: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map();
  const otherRenames = promisor
    ? { kind: "ok" as const, renames: emptyOtherRenames }
    : await otherParentRenames(toplevel, records, pathspec);
  if (otherRenames.kind === "failed") return otherRenames;

  const treeArgs = promisor
    ? ["--no-lazy-fetch", "ls-tree", "-r", "-z", "--name-only", "HEAD"]
    : ["ls-tree", "-r", "-z", "--name-only", "HEAD"];
  const treeRes = await git(toplevel, treeArgs);
  if (!treeRes.ok) return { kind: "failed", message: `读取 HEAD 文件列表失败：${treeRes.out.trim()}` };
  const headFiles: ReadonlySet<string> = new Set(treeRes.out.split("\0").filter(Boolean));
  const commits = attributeCommits(records, headFiles, otherRenames.renames);
  const fileAcc = new Map<
    string,
    {
      commits: number;
      fixCommits: number;
      added: number;
      deleted: number;
      issues: Set<number>;
      recent: string[];
    }
  >();
  const moduleAcc = new Map<
    string,
    {
      files: Set<string>;
      commits: Set<string>;
      fixCommits: Set<string>;
      churn: number;
      issues: Set<number>;
    }
  >();
  const pairAcc = new Map<string, { fileA: string; fileB: string; sharedCommits: number; sharedFixCommits: number; commits: string[] }>();

  for (const c of commits) {
    for (const f of c.files) {
      const cur = fileAcc.get(f.file) ?? { commits: 0, fixCommits: 0, added: 0, deleted: 0, issues: new Set<number>(), recent: [] };
      if (c.isFix) cur.fixCommits += 1;
      for (const id of c.issueRefs) cur.issues.add(id);
      if (cur.recent.length < 8) cur.recent.push(c.hash);
      fileAcc.set(f.file, cur);

      const mod = moduleOf(f.file, rel);
      const mCur = moduleAcc.get(mod) ?? { files: new Set<string>(), commits: new Set<string>(), fixCommits: new Set<string>(), churn: 0, issues: new Set<number>() };
      mCur.files.add(f.file);
      if (c.isFix) mCur.fixCommits.add(c.hash);
      switch (c.kind) {
        case "change":
          cur.commits += 1;
          cur.added += f.added;
          cur.deleted += f.deleted;
          mCur.commits.add(c.hash);
          mCur.churn += f.added + f.deleted;
          break;
        case "merge": break;
        default: assertNever(c.kind);
      }
      for (const id of c.issueRefs) mCur.issues.add(id);
      moduleAcc.set(mod, mCur);
    }

    // 单次提交涉及文件数在合理范围内（<= 20）时统计协同改动对，排除全库格式化噪音。
    if (c.kind === "change" && c.files.length >= 2 && c.files.length <= 20) {
      const sorted = [...new Set(c.files.map((f) => f.file))].sort();
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const fileA = sorted[i]!;
          const fileB = sorted[j]!;
          const key = `${fileA}\0${fileB}`;
          const p = pairAcc.get(key) ?? { fileA, fileB, sharedCommits: 0, sharedFixCommits: 0, commits: [] };
          p.sharedCommits += 1;
          if (c.isFix) p.sharedFixCommits += 1;
          if (p.commits.length < 6) p.commits.push(c.hash);
          pairAcc.set(key, p);
        }
      }
    }
  }

  const allFiles: FileHotspot[] = [...fileAcc.entries()]
    .map(([file, s]) => {
      const churn = s.added + s.deleted;
      const score = s.fixCommits * 3 + s.commits;
      return {
        file,
        commits: s.commits,
        fixCommits: s.fixCommits,
        added: s.added,
        deleted: s.deleted,
        churn,
        score,
        issueRefs: [...s.issues].sort((a, b) => a - b),
        recentCommits: s.recent,
      };
    })
    .sort((a, b) => b.score - a.score || b.commits - a.commits || b.churn - a.churn || a.file.localeCompare(b.file));

  const topFiles = allFiles.slice(0, options.top);
  const topFileSet = new Set(topFiles.map((f) => f.file));

  const modules: ModuleHotspot[] = [...moduleAcc.entries()]
    .map(([mod, m]) => {
      const score = m.fixCommits.size * 3 + m.commits.size;
      return {
        module: mod,
        files: m.files.size,
        commits: m.commits.size,
        fixCommits: m.fixCommits.size,
        churn: m.churn,
        score,
        issueRefs: [...m.issues].sort((a, b) => a - b),
      };
    })
    .sort((a, b) => b.score - a.score || b.commits - a.commits || b.churn - a.churn || a.module.localeCompare(b.module))
    .slice(0, options.top);

  const coChanges: CoChangeHotspot[] = [...pairAcc.values()]
    .filter((p) => p.sharedCommits >= 2)
    .sort(
      (a, b) =>
        b.sharedFixCommits * 3 + b.sharedCommits - (a.sharedFixCommits * 3 + a.sharedCommits) ||
        b.sharedCommits - a.sharedCommits ||
        a.fileA.localeCompare(b.fileA) ||
        a.fileB.localeCompare(b.fileB),
    )
    .slice(0, options.top);

  // 从热点文件反推到关键 commit：优先取触及热点文件、属修复或带 issue 引用的提交。
  const hotspotCommits: CommitHotspot[] = commits
    .map((c) => {
      const touched = c.files.filter((f) => topFileSet.has(f.file));
      return { commit: c, touched };
    })
    .filter((x) => x.touched.length > 0)
    .sort((a, b) => {
      const weight = (x: typeof a): number =>
        (x.commit.isFix ? 6 : 0) + x.commit.issueRefs.length * 4 + x.touched.length * 2;
      return weight(b) - weight(a);
    })
    .slice(0, options.top)
    .map(({ commit: c, touched }) => ({
      hash: c.hash,
      date: c.date,
      subject: c.subject,
      bodyExcerpt: summarizeBody(c.body),
      isFix: c.isFix,
      issueRefs: c.issueRefs,
      hotspotFiles: touched,
    }));

  // 从 commit 反推到关联的 issue/PR。
  const issueAcc = new Map<number, { commits: string[]; files: Set<string>; subjects: string[] }>();
  for (const c of commits) {
    for (const num of c.issueRefs) {
      const cur = issueAcc.get(num) ?? { commits: [], files: new Set<string>(), subjects: [] };
      cur.commits.push(c.hash);
      for (const f of c.files) {
        if (topFileSet.has(f.file)) cur.files.add(f.file);
      }
      if (cur.subjects.length < 5) cur.subjects.push(c.subject);
      issueAcc.set(num, cur);
    }
  }

  const canFetchGh = await hasGitHubRemote(toplevel);
  const issues: IssueHotspot[] = [];
  const ranked = [...issueAcc.entries()]
    .sort((a, b) => b[1].files.size - a[1].files.size || b[1].commits.length - a[1].commits.length || b[0] - a[0])
    .slice(0, options.top);
  for (const [idx, [num, data]] of ranked.entries()) {
    issues.push({
      number: num,
      commits: data.commits,
      hotspotFiles: [...data.files].sort(),
      subjects: data.subjects,
      detail: canFetchGh && idx < 8 ? await fetchIssueDetail(toplevel, num) : null,
    });
  }

  return {
    kind: "ok",
    repo: toplevel,
    scope: rel.length > 0 ? rel : ".",
    totalCommits: commits.filter((c) => c.kind === "change").length,
    totalFixCommits: commits.filter((c) => c.isFix).length,
    files: topFiles,
    modules,
    coChanges,
    commits: hotspotCommits,
    issues,
  };
}

type Usage<T> =
  | { readonly kind: "ok"; readonly value: T }
  | { readonly kind: "usage"; readonly message: string };

function resolveTarget(targetPath: string): Usage<HotspotTarget> {
  const abs = resolve(targetPath);
  if (!existsSync(abs)) return { kind: "usage", message: `路径不存在：${targetPath}` };
  const real = realpathSync(abs);
  return { kind: "ok", value: { real, cwd: statSync(real).isDirectory() ? real : dirname(real) } };
}

async function isGitDate(value: string): Promise<boolean> {
  return (await git(process.cwd(), ["-c", `ssot.since=${value}`, "config", "--type=expiry-date", "ssot.since"])).ok;
}

export const HOTSPOTS_TOP = 15;

async function parseOptions(rest: readonly string[]): Promise<Usage<HotspotOptions>> {
  let top = HOTSPOTS_TOP;
  let since: string | null = null;
  const tokens = rest.values();
  for (const flag of tokens) {
    const next = tokens.next();
    if (flag !== "--top" && flag !== "--since") return { kind: "usage", message: `未知的 hotspots 选项：${flag}` };
    if (next.done) return { kind: "usage", message: `${flag} 需要一个值` };
    const val = next.value;
    switch (flag) {
      case "--top": {
        const parsed = Number(val);
        if (!Number.isInteger(parsed) || parsed <= 0) return { kind: "usage", message: `--top 需要正整数：${val}` };
        top = parsed;
        break;
      }
      case "--since":
        if (!(await isGitDate(val))) return { kind: "usage", message: `--since 需要 git 可识别的日期：${val}` };
        since = val;
        break;
      default:
        assertNever(flag);
    }
  }
  return { kind: "ok", value: { top, since } };
}

function printUsage(message: string): number {
  console.log(JSON.stringify({ kind: "failed", message }, null, 2));
  return 2;
}

export async function hotspotsCommand(targetPath: string, rest: readonly string[]): Promise<number> {
  const target = resolveTarget(targetPath);
  if (target.kind === "usage") return printUsage(target.message);
  const options = await parseOptions(rest);
  if (options.kind === "usage") return printUsage(options.message);
  const report = await analyzeHotspots(target.value, options.value);
  console.log(JSON.stringify(report, null, 2));
  switch (report.kind) {
    case "ok": return 0;
    case "failed": return 1;
    default: return assertNever(report);
  }
}
