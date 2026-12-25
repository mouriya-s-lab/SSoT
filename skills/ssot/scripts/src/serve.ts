import { type FSWatcher, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, watch, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { format } from "./diag";
import { formatExplainSummaryLine } from "./explain";
import { locateDesign } from "./git";
import { NotInstalled, adeckCommand, adeckHook } from "./install";
import { bindCurrentIo } from "./io";
import type { Locale } from "./locale";
import { pageSlug } from "./readings";
import { type SiteDiagram, buildSite } from "./site";
import { vdmProgram } from "./vdm-program";
import { type BuildState, projectViewer } from "./viewer";
import type { PatchState, WorkbenchModel } from "./viewer/types";
import { applyPatch } from "./patch/apply";
import { readDiffFile } from "./patch/file";

interface Run { readonly code: number; readonly out: string; readonly err: string }

async function run(command: readonly string[], input: string | null, cleanups?: (() => void)[]): Promise<Run> {
  const p = Bun.spawn([...command], { stdin: input === null ? "ignore" : new Blob([input]), stdout: "pipe", stderr: "pipe" });
  const kill = (): void => {
    try {
      p.kill();
    } catch {
    }
  };
  cleanups?.push(kill);
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  if (cleanups !== undefined) {
    const idx = cleanups.indexOf(kill);
    if (idx >= 0) cleanups.splice(idx, 1);
  }
  return { code, out, err };
}

interface Started { readonly url: string; readonly localUrl: string; readonly write: string }

type Feedback =
  | { readonly kind: "registered"; readonly agent: string; readonly session: string }
  | { readonly kind: "unregistered"; readonly reason: string };

interface Subscription { readonly line: string; readonly agent: string; readonly session: string }

function parseSubscription(out: string): Subscription | null {
  const line = out.trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || !("agent" in parsed) || !("session" in parsed) || !("artifact" in parsed)) return null;
  const { agent, session } = parsed;
  return typeof agent === "string" && typeof session === "string" ? { line, agent, session } : null;
}

function hookError(err: string): string | null {
  for (const line of err.split("\n")) {
    try {
      const parsed: unknown = JSON.parse(line);
      if (typeof parsed === "object" && parsed !== null && "message" in parsed && typeof parsed.message === "string") return parsed.message;
    } catch {}
  }
  return null;
}

function feedbackLine(feedback: Feedback): string {
  return feedback.kind === "registered"
    ? `评论送达：已向 Artideck 登记 ${feedback.agent} 会话 ${feedback.session}，装有 Artideck 对该 agent 的集成时，页面评论会唤醒这个会话`
    : `评论送达：${feedback.reason}，页面评论不会唤醒 agent 会话`;
}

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
  const located = locateDesign(design);
  if (located.kind === "refused") throw new Error(located.message);
  return located.repository.toplevel;
}

export interface ServeTarget {
  readonly source: string;
  readonly design: string;
  readonly reading: string | null;
  readonly locale: Locale;
  readonly restore: (text: string) => string;
  readonly refresh: () => void;
}

export async function serve(target: ServeTarget, signal?: AbortSignal): Promise<number> {
  const stopped = Promise.withResolvers<number>();
  let isStopped = false;
  const stop = (): void => {
    isStopped = true;
    stopped.resolve(0);
  };
  if (signal !== undefined) {
    if (signal.aborted) return 0;
    signal.addEventListener("abort", stop, { once: true });
  } else {
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  }
  const cleanups: (() => void)[] = [];
  const fatal = Promise.withResolvers<never>();
  try {
    return await Promise.race([stopped.promise, fatal.promise, page(target, stopped.promise, () => isStopped, fatal, cleanups)]);
  } finally {
    isStopped = true;
    if (signal !== undefined) {
      signal.removeEventListener("abort", stop);
    } else {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
    }
    for (const cleanup of cleanups) cleanup();
  }
}

async function page(target: ServeTarget, stopped: Promise<number>, isStopped: () => boolean, fatal: PromiseWithResolvers<never>, cleanups: (() => void)[]): Promise<number> {
  const adeck = adeckCommand();
  vdmProgram();
  const design = target.source;
  const structure = join(target.design, "structure");
  const real = realpathSync(design);
  const project = projectOf(real);
  const name = relative(project, real) || basename(real);
  const artifact = `html/ssot-${pageSlug(name) || "design"}${target.reading === null ? "" : `--${pageSlug(target.reading)}`}${target.locale === "zh" ? "" : `--${target.locale}`}`;
  const title = `SSoT · ${name}${target.reading === null ? "" : ` @ ${target.reading}`}${target.locale === "zh" ? "" : ` (${target.locale})`}`;
  const startArgs = ["start", "--background", "--project-dir", project, "--artifact", artifact, "--purpose", "design", "--discipline", "backend", "--json"];
  const hook = adeckHook();
  let timer: Timer | undefined;
  let earlyChange = false;
  let triggerRebuild: (() => void) | null = null;
  const onWatch = bindCurrentIo((_event: string, file: string | Buffer | null) => {
    if (isStopped() || file === null) return;
    const changed = String(file);
    if (changed.split(sep).some((part) => part.startsWith(".")) || changed.endsWith("~")) return;
    if (triggerRebuild === null) {
      earlyChange = true;
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(bindCurrentIo(() => {
      if (!isStopped()) triggerRebuild?.();
    }), 150);
  });
  const watcher: FSWatcher = watch(design, { recursive: true }, onWatch);
  cleanups.push(() => {
    clearTimeout(timer);
    watcher.close();
  });
  const initialBuild: Promise<
    | { readonly kind: "ok"; readonly began: number; readonly site: Awaited<ReturnType<typeof buildSite>> }
    | { readonly kind: "error"; readonly error: unknown }
  > = (async () => {
    const began = performance.now();
    try {
      target.refresh();
      return { kind: "ok" as const, began, site: await buildSite(structure, target.locale) };
    } catch (error) {
      return { kind: "error" as const, error };
    }
  })();
  const prepared = hook === null ? null : await run([hook, "launch-prepare", "--", ...startArgs], null, cleanups);
  if (isStopped()) return 0;
  const start = await run([adeck, ...startArgs], null, cleanups);
  if (isStopped()) return 0;
  const started = start.code === 0 ? parseStarted(start.out) : null;
  if (started === null) {
    console.error(`adeck start 没有给出页面（退出码 ${start.code}）：\n${start.out}${start.err}`);
    return 1;
  }
  const subscription = prepared === null ? null : parseSubscription(prepared.out);
  const feedback: Feedback =
    hook === null
      ? { kind: "unregistered", reason: "本机没有 Artideck 的 agent 集成（~/.artideck/hook 下没有钩子程序），请到 Artideck 官网 https://artideck.dev 为所用的 agent 安装集成" }
      : subscription === null
        ? { kind: "unregistered", reason: hookError(prepared?.err ?? "") ?? "没有检测到启动 ssot serve 的 agent 会话" }
        : (await run([hook, "subscribe"], subscription.line, cleanups)).code === 0
          ? { kind: "registered", agent: subscription.agent, session: subscription.session }
          : { kind: "unregistered", reason: "Artideck 钩子程序登记失败" };
  if (isStopped()) return 0;
  console.log(`ssot serve：${started.url}  （本机 ${started.localUrl}；页面 ${artifact}，项目 ${project}；监视 ${design}，Ctrl-C 结束）`);
  console.log(feedbackLine(feedback));

  let diagrams: readonly SiteDiagram[] = [];
  let workbench: WorkbenchModel | null = null;
  let patch: PatchState | null = null;
  let listed = "";
  const publish = (state: BuildState): boolean => {
    const bundle = projectViewer(title, diagrams, state, workbench, patch, target.restore, target.locale);
    mkdirSync(dirname(started.write), { recursive: true });
    const changed = !existsSync(started.write) || readFileSync(started.write, "utf8") !== bundle.html;
    if (changed) {
      const tmp = `${started.write}.${process.pid}.${Date.now()}.tmp`;
      writeFileSync(tmp, bundle.html);
      renameSync(tmp, started.write);
    }
    const list = bundle.entries.map((e) => `${e.section}\t${e.diagram}\t${e.route}\t${e.title}`).join("\n");
    if (list !== listed) {
      listed = list;
      console.log(`页面里的图（分区\t图 id\t路由\t标题）：\n${list}`);
    }
    return changed;
  };

  let running = false, again = false;
  let prebuilt: typeof initialBuild | null = initialBuild;
  const rebuild = async (): Promise<void> => {
    if (isStopped()) return;
    if (running) { again = true; return; }
    running = true;
    do {
      if (isStopped()) break;
      again = false;
      try {
        let began: number;
        let site: Awaited<ReturnType<typeof buildSite>>;
        if (prebuilt !== null) {
          const first = await prebuilt;
          prebuilt = null;
          if (isStopped()) break;
          if (first.kind === "error") throw first.error;
          began = first.began;
          site = first.site;
        } else {
          began = performance.now();
          target.refresh();
          site = await buildSite(structure, target.locale);
          if (isStopped()) break;
        }
        if (site.kind === "ok") {
          const patched = await applyPatch(site.diagrams, site.workbench, readDiffFile(target.source, target.locale, target.reading), target.locale);
          if (isStopped()) break;
          diagrams = patched.diagrams;
          patch = patched.patch;
          workbench = site.workbench;
          const changed = publish({ kind: "ok", diagnostics: site.diagnostics.length, items: site.diagnostics });
          console.log(`已重画：${diagrams.length} 张图（${changed ? "页面已更新" : "无变化"}），${site.diagnostics.length} 条诊断，${Math.round(performance.now() - began)} ms`);
          console.log(formatExplainSummaryLine(site.explainCoverage));
          if (site.skipReasons.length > 0) console.log(`以下 error 所在的层没有画图：\n${site.skipReasons.map(format).join("\n")}`);
        } else {
          console.log(`构建失败，页面保留上一版 ${diagrams.length} 张图：\n${site.diagnostics.map(format).join("\n")}`);
          if (diagrams.length > 0) publish({ kind: "failed", diagnostics: site.diagnostics.length, items: site.diagnostics });
        }
      } catch (error) {
        if (error instanceof NotInstalled) {
          fatal.reject(error);
          return;
        }
        if (!isStopped()) console.error(String(error instanceof Error ? error.stack ?? error.message : error));
      }
    } while (again && !isStopped());
    running = false;
  };

  triggerRebuild = () => {
    void rebuild();
  };
  if (earlyChange) {
    earlyChange = false;
    prebuilt = null;
  }
  await rebuild();
  return stopped;
}
