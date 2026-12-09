import { type FSWatcher, existsSync, mkdirSync, readFileSync, realpathSync, watch, writeFileSync } from "node:fs";
import { basename, dirname, relative, sep } from "node:path";
import { format } from "./diag";
import { formatExplainSummaryLine } from "./explain";
import { adeckCommand } from "./install";
import { type SiteDiagram, buildSite } from "./site";
import { type BuildState, projectViewer } from "./viewer";
import type { WorkbenchModel } from "./viewer/types";

interface Run { readonly code: number; readonly out: string; readonly err: string }

async function run(command: readonly string[], input: string | null): Promise<Run> {
  const p = Bun.spawn([...command], { stdin: input === null ? "ignore" : new Blob([input]), stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { code, out, err };
}

interface Started { readonly url: string; readonly localUrl: string; readonly write: string }

function parseStarted(out: string): Started | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(out);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || !("data" in parsed)) return null;
  const data = parsed.data;
  if (typeof data !== "object" || data === null || !("url" in data) || !("localUrl" in data) || !("write" in data)) return null;
  const { url, localUrl, write } = data;
  return typeof url === "string" && typeof localUrl === "string" && typeof write === "string" ? { url, localUrl, write } : null;
}

function projectOf(design: string): string {
  const top = Bun.spawnSync(["git", "-C", design, "rev-parse", "--show-toplevel"], { stdout: "pipe", stderr: "ignore" });
  return top.exitCode === 0 ? top.stdout.toString().trim() : dirname(design);
}

export async function serve(design: string, structure: string): Promise<number> {
  const stopped = Promise.withResolvers<number>();
  const stop = (): void => stopped.resolve(0);
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  const cleanups: (() => void)[] = [];
  try {
    return await Promise.race([stopped.promise, page(design, structure, stopped.promise, cleanups)]);
  } finally {
    for (const cleanup of cleanups) cleanup();
  }
}

async function page(design: string, structure: string, stopped: Promise<number>, cleanups: (() => void)[]): Promise<number> {
  const adeck = adeckCommand();
  const real = realpathSync(design);
  const project = projectOf(real);
  const name = relative(project, real) || basename(real);
  const artifact = `html/ssot-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "design"}`;
  const title = `SSoT · ${name}`;
  const start = await run([adeck, "start", "--background", "--no-open", "--project-dir", project, "--artifact", artifact, "--purpose", "design", "--discipline", "backend", "--json"], null);
  const started = start.code === 0 ? parseStarted(start.out) : null;
  if (started === null) {
    console.error(`adeck start 没有给出页面（退出码 ${start.code}）：\n${start.out}${start.err}`);
    return 1;
  }
  console.log(`ssot serve：${started.url}  （本机 ${started.localUrl}；页面 ${artifact}，项目 ${project}；监视 ${design}，Ctrl-C 结束）`);

  let diagrams: readonly SiteDiagram[] = [];
  let workbench: WorkbenchModel | null = null;
  let listed = "";
  const publish = (state: BuildState): boolean => {
    const bundle = projectViewer(title, diagrams, state, workbench);
    mkdirSync(dirname(started.write), { recursive: true });
    const changed = !existsSync(started.write) || readFileSync(started.write, "utf8") !== bundle.html;
    if (changed) writeFileSync(started.write, bundle.html);
    const list = bundle.entries.map((e) => `${e.section}\t${e.diagram}\t${e.route}\t${e.title}`).join("\n");
    if (list !== listed) {
      listed = list;
      console.log(`页面里的图（分区\t图 id\t路由\t标题）：\n${list}`);
    }
    return changed;
  };

  let running = false, again = false;
  const rebuild = async (): Promise<void> => {
    if (running) { again = true; return; }
    running = true;
    do {
      again = false;
      const began = performance.now();
      try {
        const site = await buildSite(structure);
        if (site.kind === "ok") {
          diagrams = site.diagrams;
          workbench = site.workbench;
          const changed = publish({ kind: "ok", diagnostics: site.diagnostics.length, items: site.diagnostics });
          console.log(`已重画：${diagrams.length} 张图（${changed ? "页面已更新" : "无变化"}），${site.diagnostics.length} 条诊断，${Math.round(performance.now() - began)} ms`);
          console.log(formatExplainSummaryLine(site.explainCoverage));
        } else {
          console.log(`构建失败，页面保留上一版 ${diagrams.length} 张图：\n${site.diagnostics.map(format).join("\n")}`);
          if (diagrams.length > 0) publish({ kind: "failed", diagnostics: site.diagnostics.length, items: site.diagnostics });
        }
      } catch (error) {
        console.error(String(error instanceof Error ? error.stack ?? error.message : error));
      }
    } while (again);
    running = false;
  };

  let timer: Timer | undefined;
  const watcher: FSWatcher = watch(design, { recursive: true }, (_event, file) => {
    if (file === null) return;
    const changed = String(file);
    if (changed.split(sep).some((part) => part.startsWith(".")) || changed.endsWith("~")) return;
    clearTimeout(timer);
    timer = setTimeout(() => void rebuild(), 150);
  });
  cleanups.push(() => {
    clearTimeout(timer);
    watcher.close();
  });

  await rebuild();
  return stopped;
}
