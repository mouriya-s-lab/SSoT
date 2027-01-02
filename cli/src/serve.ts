import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { format } from "./diag";
import { formatExplainSummaryLine } from "./explain";
import { locateDesign } from "./git";
import { NotInstalled, adeckCommand, adeckHook } from "./install";
import { bindCurrentIo } from "./io";
import type { Locale } from "./locale";
import { pageSlug } from "./readings";
import { type BuildStage, type SiteDiagram, buildSite } from "./site";
import { vdmProgram } from "./vdm-installed";
import { type BuildState, projectViewer } from "./viewer";
import { renderBuildFailedHtml, renderBuildingHtml } from "./viewer/startup-html";
import type { PatchState, WorkbenchModel } from "./viewer/types";
import { applyPatch } from "./patch/apply";
import { readDiffFile } from "./patch/file";
import { type Collected, collect } from "./proc";
import { watchTree } from "./watch";
import { VIEW_SIZE_WAIVER, replaceFile } from "./files";

async function run(command: readonly string[], input: string, cleanups: (() => void)[]): Promise<Collected> {
  const { done, kill } = collect(command, input);
  cleanups.push(kill);
  const finished = await done;
  cleanups.splice(cleanups.indexOf(kill), 1);
  return finished;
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
    ? `comment delivery: registered ${feedback.agent} session ${feedback.session} with Artideck; page comments will wake this session when the Artideck integration is installed`
    : `comment delivery: ${feedback.reason}; page comments will not wake an agent session`;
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

interface StartupPage {
  readonly open: (path: string) => void;
  readonly begin: () => (stage: BuildStage) => void;
  readonly fail: (errors: readonly string[]) => void;
  readonly handOver: () => void;
  readonly discard: () => void;
}

function startupPage(title: string, locale: Locale, restore: (text: string) => string): StartupPage {
  let path: string | null = null;
  let builds = 0;
  let reached: BuildStage = "structure";
  const show = (html: string): void => {
    if (path !== null) replaceFile(path, html);
  };
  const showStage = (): void => show(renderBuildingHtml(title, reached, locale));
  return {
    open(file) {
      if (existsSync(file) && readFileSync(file, "utf8").includes('id="ssot-data"')) return;
      mkdirSync(dirname(file), { recursive: true });
      path = file;
      showStage();
    },
    begin() {
      const build = ++builds;
      return (stage) => {
        if (build !== builds) return;
        reached = stage;
        showStage();
      };
    },
    fail(errors) {
      builds++;
      show(renderBuildFailedHtml(title, errors.map(restore), locale));
    },
    handOver() {
      path = null;
    },
    discard() {
      if (path !== null) rmSync(path, { force: true });
      path = null;
    },
  };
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
  const startup = startupPage(title, target.locale, target.restore);
  cleanups.push(startup.discard);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let earlyChange = false;
  let triggerRebuild: (() => void) | null = null;
  const onWatch = bindCurrentIo((changed: string) => {
    if (isStopped()) return;
    if ((changed !== VIEW_SIZE_WAIVER && changed.split(sep).some((part) => part.startsWith("."))) || changed.endsWith("~")) return;
    if (triggerRebuild === null) {
      earlyChange = true;
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(bindCurrentIo(() => {
      if (!isStopped()) triggerRebuild?.();
    }), 150);
  });
  const watcher = watchTree(design, onWatch);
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
      return { kind: "ok" as const, began, site: await buildSite(structure, target.locale, startup.begin()) };
    } catch (error) {
      return { kind: "error" as const, error };
    }
  })();
  const prepared = hook === null ? null : await run([hook, "launch-prepare", "--", ...startArgs], "", cleanups);
  if (isStopped()) return 0;
  const start = await run([adeck, ...startArgs], "", cleanups);
  if (isStopped()) return 0;
  const started = start.code === 0 ? parseStarted(start.stdout) : null;
  if (started === null) {
    console.error(`adeck start did not return a page (exit ${start.code}):\n${start.stdout}${start.stderr}`);
    return 1;
  }
  startup.open(started.write);
  const subscription = prepared === null ? null : parseSubscription(prepared.stdout);
  const feedback: Feedback =
    hook === null
      ? { kind: "unregistered", reason: "no Artideck agent integration found (~/.artideck/hook has no hook binary); install it from https://artideck.dev" }
      : subscription === null
        ? { kind: "unregistered", reason: hookError(prepared?.stderr ?? "") ?? "no agent session detected for ssot serve" }
        : (await run([hook, "subscribe"], subscription.line, cleanups)).code === 0
          ? { kind: "registered", agent: subscription.agent, session: subscription.session }
          : { kind: "unregistered", reason: "Artideck hook subscription failed" };
  if (isStopped()) return 0;
  console.log(`ssot serve: ${started.url}  (local ${started.localUrl}; page ${artifact}, project ${project}; watching ${design}, Ctrl-C to stop)`);
  console.log(feedbackLine(feedback));

  let diagrams: readonly SiteDiagram[] = [];
  let workbench: WorkbenchModel | null = null;
  let patch: PatchState | null = null;
  let listed = "";
  const publish = (state: BuildState): boolean => {
    const bundle = projectViewer(title, diagrams, state, workbench, patch, target.restore, target.locale);
    startup.handOver();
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
      console.log(`diagrams on page (section\tdiagram\troute\ttitle):\n${list}`);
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
          site = await buildSite(structure, target.locale, startup.begin());
          if (isStopped()) break;
        }
        if (site.kind === "ok") {
          const patched = await applyPatch(site.diagrams, site.workbench, readDiffFile(target.source, target.locale, target.reading), target.locale);
          if (isStopped()) break;
          diagrams = patched.diagrams;
          patch = patched.patch;
          workbench = site.workbench;
          const changed = publish({ kind: "ok", diagnostics: site.diagnostics.length, items: site.diagnostics });
          console.log(`redrawn: ${diagrams.length} diagram(s) (${changed ? "page updated" : "unchanged"}), ${site.diagnostics.length} diagnostic(s), ${Math.round(performance.now() - began)} ms`);
          console.log(formatExplainSummaryLine(site.explainCoverage));
          if (site.skipReasons.length > 0) console.log(`layers skipped due to errors:\n${site.skipReasons.map(format).join("\n")}`);
        } else {
          console.log(`build failed; keeping previous ${diagrams.length} diagram(s):\n${site.diagnostics.map(format).join("\n")}`);
          if (diagrams.length > 0) publish({ kind: "failed", diagnostics: site.diagnostics.length, items: site.diagnostics });
          else startup.fail(site.diagnostics.filter((d) => d.severity === "error").map(format));
        }
      } catch (error) {
        if (error instanceof NotInstalled) {
          fatal.reject(error);
          return;
        }
        if (!isStopped()) {
          console.error(String(error instanceof Error ? error.stack ?? error.message : error));
          startup.fail([error instanceof Error ? error.message : String(error)]);
        }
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
