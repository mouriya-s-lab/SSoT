import { type FSWatcher, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, watch, writeFileSync } from "node:fs";
import { isIP } from "node:net";
import { networkInterfaces } from "node:os";
import { basename, dirname, join, relative, sep } from "node:path";
import { format } from "./diag";
import { formatExplainSummaryLine } from "./explain";
import { NotInstalled, adeckCommand, adeckHook } from "./install";
import { bindCurrentIo } from "./io";
import type { Locale } from "./locale";
import { pageSlug } from "./readings";
import { type SiteDiagram, buildSite } from "./site";
import { type BuildState, projectViewer } from "./viewer";
import type { WorkbenchModel } from "./viewer/types";

export type VpnProxyResult =
  | { readonly kind: "started"; readonly url: string; readonly close: () => void }
  | { readonly kind: "reused"; readonly url: string }
  | { readonly kind: "skipped"; readonly reason: string };

type BunWebSocketConstructor = new (
  url: string,
  options?: { readonly headers?: Readonly<Record<string, string>>; readonly protocols?: readonly string[] },
) => WebSocket;

interface ProxyWsData {
  readonly url: string;
  readonly host: string;
  readonly origin: string;
  readonly protocols: readonly string[];
  readonly pending: (string | Uint8Array<ArrayBuffer>)[];
  upstream: WebSocket | null;
}

const VPN_IFACE_PREFIXES = ["wt", "nb", "tailscale", "utun", "wg"] as const;

const HOP_BY_HOP_HEADERS: ReadonlySet<string> = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
]);

function parseIpv4Octets(addr: string): readonly [number, number, number, number] | null {
  const parts = addr.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    nums.push(value);
  }
  return [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
}

function isLoopbackIp(addr: string): boolean {
  const octets = parseIpv4Octets(addr);
  if (octets !== null) {
    return octets[0] === 127 || (octets[0] === 0 && octets[1] === 0 && octets[2] === 0 && octets[3] === 0);
  }
  const lower = addr.toLowerCase();
  return lower === "::1" || lower === "::" || lower === "0:0:0:0:0:0:0:1" || lower === "0:0:0:0:0:0:0:0";
}

function vpnInterfaceRank(name: string): number {
  const lower = name.toLowerCase();
  const index = VPN_IFACE_PREFIXES.findIndex((prefix) => lower.startsWith(prefix));
  return index >= 0 ? index : VPN_IFACE_PREFIXES.length;
}

export function isCgnatVpnIpv4(addr: string): boolean {
  const octets = parseIpv4Octets(addr);
  return octets !== null && octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127;
}

export function detectVpnIpv4(interfaces?: ReturnType<typeof networkInterfaces>): string | null {
  const envRaw = process.env.SSOT_VPN_HOST?.trim() ?? "";
  if (envRaw.length > 0) {
    const lower = envRaw.toLowerCase();
    if (lower === "off" || lower === "none") return null;
    if (isIP(envRaw) !== 0 && !isLoopbackIp(envRaw)) return envRaw;
  }
  const table = interfaces ?? networkInterfaces();
  const candidates: { readonly name: string; readonly address: string; readonly rank: number }[] = [];
  for (const [name, entries] of Object.entries(table)) {
    if (!entries) continue;
    for (const entry of entries) {
      const family = String(entry.family);
      if (entry.internal || (family !== "IPv4" && family !== "4")) continue;
      if (!isCgnatVpnIpv4(entry.address)) continue;
      candidates.push({ name, address: entry.address, rank: vpnInterfaceRank(name) });
    }
  }
  candidates.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name) || a.address.localeCompare(b.address));
  return candidates[0]?.address ?? null;
}

function connectionHeaderTokens(headers: Headers): ReadonlySet<string> {
  const raw = headers.get("connection");
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((token) => token.trim().toLowerCase())
      .filter((token) => token.length > 0),
  );
}

function buildUpstreamRequestHeaders(req: Request, upstreamHost: string, upstreamOriginHeader: string): Headers {
  const headers = new Headers();
  const extraHop = connectionHeaderTokens(req.headers);
  req.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower === "host" || HOP_BY_HOP_HEADERS.has(lower) || extraHop.has(lower)) return;
    headers.append(key, value);
  });
  headers.set("host", upstreamHost);
  if (req.headers.has("origin")) headers.set("origin", upstreamOriginHeader);
  if (req.headers.has("referer")) headers.set("referer", `${upstreamOriginHeader}/`);
  return headers;
}

function buildProxyResponseHeaders(
  upstreamHeaders: Headers,
  upstreamOrigin: string,
  upstreamOriginHeader: string,
  proxyOrigin: string,
): Headers {
  const headers = new Headers();
  const extraHop = connectionHeaderTokens(upstreamHeaders);
  upstreamHeaders.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower) || extraHop.has(lower)) return;
    if (lower === "location") {
      if (value.startsWith(upstreamOrigin)) {
        headers.append(key, `${proxyOrigin}${value.slice(upstreamOrigin.length)}`);
        return;
      }
      if (value.startsWith(upstreamOriginHeader)) {
        headers.append(key, `${proxyOrigin}${value.slice(upstreamOriginHeader.length)}`);
        return;
      }
    }
    headers.append(key, value);
  });
  return headers;
}

function isAddrInUseError(err: unknown): boolean {
  if (typeof err === "object" && err !== null && "code" in err && err.code === "EADDRINUSE") return true;
  const message = err instanceof Error ? err.message : String(err);
  return message.includes("EADDRINUSE") || (message.includes("port") && message.includes("in use"));
}

function safeCloseSocket(socket: { close: (code?: number, reason?: string) => void }, code: number, reason: string): void {
  if (code === 1000 || (code >= 3000 && code <= 4999)) socket.close(code, reason);
  else socket.close();
}

export function startVpnProxy(localUrl: string, bindHost: string, proxyPort?: number): VpnProxyResult {
  let parsed: URL;
  try {
    parsed = new URL(localUrl);
  } catch (err) {
    return { kind: "skipped", reason: err instanceof Error ? err.message : String(err) };
  }
  const upstreamPort = parsed.port ? Number(parsed.port) : parsed.protocol === "https:" ? 443 : 80;
  const listenPort = proxyPort ?? upstreamPort;
  const upstreamOrigin = `${parsed.protocol}//127.0.0.1:${upstreamPort}`;
  const upstreamHost = `localhost:${upstreamPort}`;
  const upstreamOriginHeader = `${parsed.protocol}//${upstreamHost}`;
  const pathSuffix = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  const formattedBindHost = bindHost.includes(":") ? `[${bindHost}]` : bindHost;
  const formatVpnUrl = (port: number): string => `${parsed.protocol}//${formattedBindHost}:${port}${pathSuffix}`;
  const wsProto = parsed.protocol === "https:" ? "wss:" : "ws:";

  try {
    const server = Bun.serve<ProxyWsData>({
      hostname: bindHost,
      port: listenPort,
      idleTimeout: 0,
      async fetch(req, srv) {
        const reqUrl = new URL(req.url);
        if (req.headers.get("upgrade")?.toLowerCase() === "websocket") {
          const protocolHeader = req.headers.get("sec-websocket-protocol");
          const protocols = protocolHeader
            ? protocolHeader.split(",").map((p) => p.trim()).filter((p) => p.length > 0)
            : [];
          const upgraded = srv.upgrade(req, {
            data: {
              url: `${wsProto}//127.0.0.1:${upstreamPort}${reqUrl.pathname}${reqUrl.search}`,
              host: upstreamHost,
              origin: upstreamOriginHeader,
              protocols,
              pending: [],
              upstream: null,
            },
          });
          if (upgraded) return undefined;
          return new Response("WebSocket upgrade failed", { status: 400 });
        }
        const targetUrl = `${upstreamOrigin}${reqUrl.pathname}${reqUrl.search}`;
        const headers = buildUpstreamRequestHeaders(req, upstreamHost, upstreamOriginHeader);
        const hasBody = req.method !== "GET" && req.method !== "HEAD";
        try {
          const upstream = await fetch(targetUrl, {
            method: req.method,
            headers,
            body: hasBody ? req.body : undefined,
            redirect: "manual",
            decompress: false,
            signal: req.signal,
          });
          const activePort = srv.port ?? listenPort;
          const proxyOrigin = `${parsed.protocol}//${formattedBindHost}:${activePort}`;
          const responseHeaders = buildProxyResponseHeaders(
            upstream.headers,
            upstreamOrigin,
            upstreamOriginHeader,
            proxyOrigin,
          );
          return new Response(upstream.body, {
            status: upstream.status,
            statusText: upstream.statusText,
            headers: responseHeaders,
          });
        } catch {
          return new Response("Bad Gateway", { status: 502 });
        }
      },
      websocket: {
        open(ws) {
          const wsOptions: { headers: Record<string, string>; protocols?: string[] } = {
            headers: {
              host: ws.data.host,
              origin: ws.data.origin,
            },
          };
          if (ws.data.protocols.length > 0) wsOptions.protocols = [...ws.data.protocols];
          const UpstreamWebSocket = WebSocket as unknown as BunWebSocketConstructor;
          const upstream = new UpstreamWebSocket(ws.data.url, wsOptions);
          upstream.binaryType = "arraybuffer";
          ws.data.upstream = upstream;
          upstream.onopen = () => {
            for (const item of ws.data.pending) upstream.send(item);
            ws.data.pending.length = 0;
          };
          upstream.onmessage = (event) => {
            if (typeof event.data === "string" || event.data instanceof ArrayBuffer || event.data instanceof Uint8Array) {
              ws.send(event.data);
            }
          };
          upstream.onclose = (event) => {
            safeCloseSocket(ws, event.code, event.reason);
          };
          upstream.onerror = () => {
            ws.close();
          };
        },
        message(ws, message) {
          const upstream = ws.data.upstream;
          if (upstream !== null && upstream.readyState === WebSocket.OPEN) {
            upstream.send(typeof message === "string" ? message : Uint8Array.from(message));
          } else {
            ws.data.pending.push(typeof message === "string" ? message : Uint8Array.from(message));
          }
        },
        close(ws, code, reason) {
          const upstream = ws.data.upstream;
          if (upstream !== null && (upstream.readyState === WebSocket.CONNECTING || upstream.readyState === WebSocket.OPEN)) {
            safeCloseSocket(upstream, code, reason);
          }
          ws.data.upstream = null;
        },
      },
    });
    const activePort = server.port ?? listenPort;
    return {
      kind: "started",
      url: formatVpnUrl(activePort),
      close: () => {
        void server.stop(true);
      },
    };
  } catch (err) {
    if (isAddrInUseError(err)) return { kind: "reused", url: formatVpnUrl(listenPort) };
    return { kind: "skipped", reason: err instanceof Error ? err.message : String(err) };
  }
}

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
  const top = Bun.spawnSync(["git", "-C", design, "rev-parse", "--show-toplevel"], {
    stdout: "pipe",
    stderr: "ignore",
    env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
  });
  return top.exitCode === 0 ? top.stdout.toString().trim() : dirname(design);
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
  const design = target.source;
  const structure = join(target.design, "structure");
  const real = realpathSync(design);
  const project = projectOf(real);
  const name = relative(project, real) || basename(real);
  const artifact = `html/ssot-${pageSlug(name) || "design"}${target.reading === null ? "" : `--${pageSlug(target.reading)}`}${target.locale === "zh" ? "" : `--${target.locale}`}`;
  const title = `SSoT · ${name}${target.reading === null ? "" : ` @ ${target.reading}`}${target.locale === "zh" ? "" : ` (${target.locale})`}`;
  const startArgs = ["start", "--background", "--no-open", "--project-dir", project, "--artifact", artifact, "--purpose", "design", "--discipline", "backend", "--json"];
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
  const vpnIp = detectVpnIpv4();
  const proxy: VpnProxyResult | null = vpnIp === null ? null : startVpnProxy(started.localUrl, vpnIp);
  if (proxy?.kind === "started") cleanups.push(proxy.close);
  const vpnSegment =
    proxy === null || proxy.kind === "skipped"
      ? ""
      : `；VPN ${proxy.url}（${proxy.kind === "reused" ? "复用已有代理" : "内置免认证代理"}）`;
  console.log(`ssot serve：${started.url}  （本机 ${started.localUrl}${vpnSegment}；页面 ${artifact}，项目 ${project}；监视 ${design}，Ctrl-C 结束）`);
  console.log(feedbackLine(feedback));

  let diagrams: readonly SiteDiagram[] = [];
  let workbench: WorkbenchModel | null = null;
  let listed = "";
  const publish = (state: BuildState): boolean => {
    const bundle = projectViewer(title, diagrams, state, workbench, target.restore, target.locale);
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
          diagrams = site.diagrams;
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
