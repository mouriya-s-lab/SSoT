import { type FSWatcher, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, watch, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { BOARD_DIR, type BuildState, canvasPatch, projectArtboard } from "./artboard";
import { format } from "./diag";
import { adeckCommand } from "./install";
import { type SiteDiagram, buildSite } from "./site";

interface Run { readonly code: number; readonly out: string; readonly err: string }

async function run(command: readonly string[], input: string | null): Promise<Run> {
  const p = Bun.spawn([...command], { stdin: input === null ? "ignore" : new Blob([input]), stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { code, out, err };
}

interface Started { readonly url: string; readonly localUrl: string; readonly dir: string }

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
  return typeof url === "string" && typeof localUrl === "string" && typeof write === "string" ? { url, localUrl, dir: dirname(write) } : null;
}

function projectOf(design: string): string {
  const top = Bun.spawnSync(["git", "-C", design, "rev-parse", "--show-toplevel"], { stdout: "pipe", stderr: "ignore" });
  return top.exitCode === 0 ? top.stdout.toString().trim() : dirname(design);
}

export async function serve(design: string, structure: string): Promise<number> {
  const stopped = Promise.withResolvers<number>();
  const stop = (): void => stopped.resolve(0);
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const cleanups: (() => void)[] = [];
  try {
    return await Promise.race([stopped.promise, board(design, structure, stopped.promise, cleanups)]);
  } finally {
    for (const cleanup of cleanups) cleanup();
  }
}

async function board(design: string, structure: string, stopped: Promise<number>, cleanups: (() => void)[]): Promise<number> {
  const adeck = adeckCommand();
  const real = realpathSync(design);
  const project = projectOf(real);
  const name = relative(project, real) || basename(real);
  const artifact = `artboard/ssot-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "design"}`;
  const title = `SSoT · ${name}`;
  const start = await run([adeck, "start", "--background", "--no-open", "--project-dir", project, "--artifact", artifact, "--purpose", "design", "--discipline", "backend", "--json"], null);
  const started = start.code === 0 ? parseStarted(start.out) : null;
  if (started === null) {
    console.error(`adeck start 没有给出画板（退出码 ${start.code}）：\n${start.out}${start.err}`);
    return 1;
  }
  console.log(`ssot serve：${started.url}  （本机 ${started.localUrl}；画板 ${artifact}，项目 ${project}；监视 ${design}，Ctrl-C 结束）`);

  let diagrams: readonly SiteDiagram[] = [];
  let listed = "";
  const publish = async (state: BuildState): Promise<number> => {
    const board = projectArtboard(title, diagrams, state);
    mkdirSync(join(started.dir, BOARD_DIR), { recursive: true });
    let changed = 0;
    for (const [file, html] of board.files) {
      const path = join(started.dir, file);
      if (existsSync(path) && readFileSync(path, "utf8") === html) continue;
      writeFileSync(path, html);
      changed++;
    }
    for (const entry of readdirSync(join(started.dir, BOARD_DIR))) {
      if (entry.endsWith(".html") && !board.files.has(`${BOARD_DIR}/${entry}`)) rmSync(join(started.dir, BOARD_DIR, entry));
    }
    const canvasPath = join(started.dir, "canvas.json");
    if (!existsSync(canvasPath)) writeFileSync(canvasPath, `${JSON.stringify(board.canvas, null, 2)}\n`);
    else {
      const patch = canvasPatch(JSON.parse(readFileSync(canvasPath, "utf8")), board.canvas);
      if (patch !== null) {
        const patched = await run([adeck, "canvas", "patch", "--artifact", artifact, "--project-dir", project], JSON.stringify(patch));
        if (patched.code !== 0) console.error(`adeck canvas patch 以 ${patched.code} 退出：\n${patched.out}${patched.err}`);
      }
    }
    const list = board.entries.map((e) => `${e.page}\t${e.board}\t${e.diagram}\t${e.title}`).join("\n");
    if (list !== listed) {
      listed = list;
      console.log(`画板上的图（页面\tboard\t图 id\t标题）：\n${list}`);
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
          const changed = await publish({ kind: "ok", diagnostics: site.diagnostics.length });
          console.log(`已重画：${diagrams.length} 张图（${changed} 张有变化），${site.diagnostics.length} 条诊断，${Math.round(performance.now() - began)} ms`);
        } else {
          console.log(`构建失败，画板保留上一版 ${diagrams.length} 张图：\n${site.diagnostics.map(format).join("\n")}`);
          if (diagrams.length > 0) await publish({ kind: "failed", diagnostics: site.diagnostics.length });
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
