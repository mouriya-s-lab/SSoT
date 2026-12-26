import { once } from "node:events";
import { mkdirSync, realpathSync } from "node:fs";
import { type AddressInfo, createServer } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { which } from "../cli/src/proc";
import { run } from "./process";

interface Envelope {
  readonly outcome: string;
  readonly data: unknown;
  readonly errorCode: string | null;
}

interface CloudRecord {
  readonly id: string;
  readonly published: boolean;
}

type CloudState =
  | { readonly kind: "signedOut" }
  | { readonly kind: "signedIn"; readonly records: readonly CloudRecord[]; readonly count: number };

export interface ArtideckIsolation {
  readonly RYUGI_SERVER_HOME: string;
  readonly RYUGI_RUNTIME_DIR: string;
  readonly XDG_CONFIG_HOME: string;
  readonly RYUGI_ARTIFACTS_PORTS: string;
  readonly RYUGI_ARTIFACTS_BOARD_PORTS: string;
}

export interface ArtideckLedger {
  readonly isolation: ArtideckIsolation;
  readonly anchor: string;
  readonly projects: ReadonlySet<string>;
  readonly cloud: CloudState;
}

const LIST_LIMIT = 100;

async function freePorts(count: number): Promise<readonly number[]> {
  const servers = await Promise.all(
    Array.from({ length: count }, async () => {
      const server = createServer().listen(0, "127.0.0.1");
      await once(server, "listening");
      return server;
    }),
  );
  const ports = servers.map((server) => (server.address() as AddressInfo).port);
  await Promise.all(servers.map((server) => once(server.close(), "close")));
  return ports;
}

export async function artideckIsolation(root: string): Promise<ArtideckIsolation> {
  const dirs = {
    RYUGI_SERVER_HOME: join(root, "server"),
    RYUGI_RUNTIME_DIR: join(root, "run"),
    XDG_CONFIG_HOME: join(root, "config"),
  };
  for (const dir of Object.values(dirs)) mkdirSync(dir, { recursive: true });
  const [hub, board] = await freePorts(2);
  return { ...dirs, RYUGI_ARTIFACTS_PORTS: String(hub), RYUGI_ARTIFACTS_BOARD_PORTS: String(board) };
}

export function isolationFromEnv(): ArtideckIsolation {
  const read = (key: keyof ArtideckIsolation): string => {
    const value = process.env[key];
    if (value === undefined || value === "") {
      throw new Error(`${key} is not set: tests launching ssot serve must be run via tests/run.ts, which sets up an isolated Artideck hub and unregisters projects on teardown`);
    }
    return value;
  };
  const isolation = {
    RYUGI_SERVER_HOME: read("RYUGI_SERVER_HOME"),
    RYUGI_RUNTIME_DIR: read("RYUGI_RUNTIME_DIR"),
    XDG_CONFIG_HOME: read("XDG_CONFIG_HOME"),
    RYUGI_ARTIFACTS_PORTS: read("RYUGI_ARTIFACTS_PORTS"),
    RYUGI_ARTIFACTS_BOARD_PORTS: read("RYUGI_ARTIFACTS_BOARD_PORTS"),
  };
  if (resolve(isolation.RYUGI_SERVER_HOME) === join(homedir(), ".artideck", "server")) {
    throw new Error(`RYUGI_SERVER_HOME points to the real local Artideck hub (${isolation.RYUGI_SERVER_HOME}); tests must not register projects against it`);
  }
  return isolation;
}

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${what}: expected an object, got ${JSON.stringify(value)}`);
  return value as Record<string, unknown>;
}

function list(value: unknown, what: string): readonly unknown[] {
  if (!Array.isArray(value)) throw new Error(`${what}: expected an array, got ${JSON.stringify(value)}`);
  return value;
}

function text(value: unknown, what: string): string {
  if (typeof value !== "string") throw new Error(`${what}: expected a string, got ${JSON.stringify(value)}`);
  return value;
}

async function adeck(args: readonly string[], isolation: ArtideckIsolation | null): Promise<Envelope> {
  const { stdout: out, stderr: err, code } = await run(["adeck", ...args, "--json"], {
    env: isolation === null ? process.env : { ...process.env, ...isolation },
  });
  const last = out.trim().split("\n").at(-1) ?? "";
  let parsed: unknown;
  try {
    parsed = JSON.parse(last);
  } catch {
    throw new Error(`adeck ${args.join(" ")} exited ${code} without a JSON result: ${(err.trim() || out.trim()).slice(0, 400)}`);
  }
  const env = record(parsed, `adeck ${args[0]}`);
  const error = env.error === null || env.error === undefined ? null : record(env.error, `adeck ${args[0]} error`);
  return { outcome: text(env.outcome, `adeck ${args[0]} outcome`), data: env.data, errorCode: error === null ? null : text(error.code, `adeck ${args[0]} error code`) };
}

function succeeded(env: Envelope, args: readonly string[]): unknown {
  if (env.errorCode !== null) throw new Error(`adeck ${args.join(" ")} failed: ${env.errorCode}`);
  return env.data;
}

async function hubProjects(hub: string): Promise<ReadonlySet<string>> {
  const res = await fetch(`${hub}/api/hub/projects`, { headers: { "X-Ryugi-Client": "cli" } });
  if (!res.ok) throw new Error(`GET ${hub}/api/hub/projects: HTTP ${res.status}`);
  const body = record(await res.json(), "hub projects");
  return new Set(list(body.projects, "hub projects").map((p) => text(record(p, "hub project").dir, "hub project dir")));
}

async function unregister(hub: string, dir: string): Promise<string | null> {
  const res = await fetch(`${hub}/api/hub/projects`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", "X-Ryugi-Client": "cli" },
    body: JSON.stringify({ dir }),
  });
  return res.ok ? null : `unregister ${dir}: HTTP ${res.status} ${await res.text()}`;
}

async function cloudState(): Promise<CloudState> {
  const usageArgs = ["usage"];
  const usage = await adeck(usageArgs, null);
  if (usage.errorCode === "E_AUTH_REQUIRED") return { kind: "signedOut" };
  const meters = list(record(succeeded(usage, usageArgs), "usage").meters, "usage meters").map((m) => record(m, "usage meter"));
  const artifacts = meters.find((m) => m.meter === "artifacts");
  if (artifacts === undefined || typeof artifacts.used !== "number") throw new Error(`adeck usage has no artifacts meter: ${JSON.stringify(meters)}`);
  const listArgs = ["publish", "--list", "--limit", String(LIST_LIMIT)];
  const rows = list(record(succeeded(await adeck(listArgs, null), listArgs), "publish list").artifacts, "publish list artifacts").map((a) => record(a, "cloud artifact"));
  if (rows.length >= LIST_LIMIT) throw new Error(`more than ${LIST_LIMIT - 1} Cloud artifacts; teardown could not see every record the run reserves`);
  return {
    kind: "signedIn",
    count: artifacts.used,
    records: rows.map((a) => ({ id: text(a.id, "cloud artifact id"), published: a.publishedAt !== null && a.publishedAt !== undefined })),
  };
}

async function currentHub(isolation: ArtideckIsolation, anchor: string): Promise<string> {
  const startArgs = ["start", "--background", "--project-dir", anchor];
  const url = new URL(text(record(succeeded(await adeck(startArgs, isolation), startArgs), "start").url, "start url"));
  if (url.hostname === "localhost") url.hostname = "127.0.0.1";
  return url.origin;
}

export async function openArtideckLedger(isolation: ArtideckIsolation, anchorDir: string): Promise<ArtideckLedger | null> {
  if (which("adeck") === null) return null;
  mkdirSync(anchorDir, { recursive: true });
  const anchor = realpathSync(anchorDir);
  const hub = await currentHub(isolation, anchor);
  const [registered, cloud] = await Promise.all([hubProjects(hub), cloudState()]);
  return { isolation, anchor, projects: new Set([...registered].filter((d) => d !== anchor)), cloud };
}

export async function closeArtideckLedger(ledger: ArtideckLedger): Promise<readonly string[]> {
  const problems: string[] = [];
  try {
    await releaseRegistrations(ledger, problems);
  } catch (error) {
    problems.push(`teardown failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    const stopArgs = ["stop"];
    const stop = await adeck(stopArgs, ledger.isolation).catch((error: unknown) => ({ errorCode: String(error) }));
    if (stop.errorCode !== null) problems.push(`adeck stop (isolated hub): ${stop.errorCode}`);
  }
  return problems;
}

async function releaseRegistrations(ledger: ArtideckLedger, problems: string[]): Promise<void> {
  const hub = await currentHub(ledger.isolation, ledger.anchor);
  for (const dir of [...(await hubProjects(hub))].filter((d) => !ledger.projects.has(d))) {
    const problem = await unregister(hub, dir);
    if (problem !== null) problems.push(problem);
  }
  const final = await hubProjects(hub);
  if (final.size > ledger.projects.size) {
    problems.push(`hub registry grew from ${ledger.projects.size} to ${final.size}: ${[...final].filter((d) => !ledger.projects.has(d)).join(", ")}`);
  }
  if (ledger.cloud.kind === "signedIn") {
    const before = new Set(ledger.cloud.records.map((r) => r.id));
    const now = await cloudState();
    if (now.kind === "signedOut") {
      problems.push("Artideck Cloud signed out during the run; reserved records could not be checked");
    } else {
      for (const rec of now.records.filter((r) => !before.has(r.id) && !r.published)) {
        const args = ["publish", "--delete", rec.id];
        const env = await adeck(args, null);
        if (env.errorCode !== null) problems.push(`adeck ${args.join(" ")}: ${env.errorCode}`);
      }
      const after = await cloudState();
      if (after.kind === "signedIn" && after.count > ledger.cloud.count) {
        problems.push(`Artideck Cloud artifacts grew from ${ledger.cloud.count} to ${after.count}: ${after.records.filter((r) => !before.has(r.id)).map((r) => r.id).join(", ")}`);
      }
    }
  }
}
