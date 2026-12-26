import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { accessSync, closeSync, constants, openSync, statSync } from "node:fs";
import { delimiter, join } from "node:path";

export interface Finished {
  readonly code: number;
  readonly stdout: Buffer;
  readonly stderr: Buffer;
}

export interface Collected {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface GroupRequest {
  readonly command: readonly string[];
  readonly cwd?: string;
  readonly input: string;
  readonly deadlineMs: number | null;
  readonly stdoutFile?: string;
}

const KILLED = 128;
const OUTPUT_LIMIT = 2 ** 30;

const groups = new Set<number>();

process.on("exit", () => {
  for (const pid of groups) killGroup(pid);
});

export function trackGroup(pid: number): void {
  groups.add(pid);
}

export function untrackGroup(pid: number): void {
  groups.delete(pid);
}

export function killGroup(pid: number): void {
  groups.delete(pid);
  try {
    process.kill(-pid, "SIGKILL");
  } catch (e) {
    if (!(e instanceof Error && "code" in e && (e.code === "ESRCH" || e.code === "EPERM"))) throw e;
  }
}

export function executable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

export function which(name: string): string | null {
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    const file = join(dir, name);
    if (executable(file)) return file;
  }
  return null;
}

export function runSync(command: readonly string[], options: { readonly cwd?: string; readonly input?: Uint8Array } = {}): Finished {
  const run = spawnSync(command[0]!, command.slice(1), { cwd: options.cwd, input: options.input, maxBuffer: OUTPUT_LIMIT });
  if (run.error !== undefined) throw run.error;
  return { code: run.status ?? KILLED, stdout: run.stdout, stderr: run.stderr };
}

export function runShown(command: readonly string[], cwd?: string): number {
  const run = spawnSync(command[0]!, command.slice(1), { cwd, stdio: ["ignore", "inherit", "inherit"] });
  if (run.error !== undefined) throw run.error;
  return run.status ?? KILLED;
}

function collected(child: ChildProcess, input: string): Promise<Collected> {
  const stdout: Buffer[] = [], stderr: Buffer[] = [];
  child.stdout?.on("data", (chunk: Buffer) => stdout.push(chunk));
  child.stderr?.on("data", (chunk: Buffer) => stderr.push(chunk));
  child.stdin?.on("error", () => undefined);
  child.stdin?.end(input);
  const text = (chunks: readonly Buffer[]): string => new TextDecoder().decode(Buffer.concat(chunks));
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => resolve({ code: code ?? KILLED, stdout: text(stdout), stderr: text(stderr) }));
  });
}

export function collect(command: readonly string[], input: string): { readonly done: Promise<Collected>; readonly kill: () => void } {
  const child = spawn(command[0]!, command.slice(1), { stdio: "pipe" });
  return { done: collected(child, input), kill: () => void child.kill() };
}

export async function runGroup({ command, cwd, input, deadlineMs, stdoutFile }: GroupRequest): Promise<Collected & { readonly timedOut: boolean }> {
  const stdout = stdoutFile === undefined ? "pipe" : openSync(stdoutFile, "w");
  const child = spawn(command[0]!, command.slice(1), { cwd, detached: true, stdio: ["pipe", stdout, "pipe"] });
  if (typeof stdout === "number") closeSync(stdout);
  const done = collected(child, input);
  const { pid } = child;
  if (pid === undefined) return { ...(await done), timedOut: false };
  trackGroup(pid);
  let timedOut = false;
  const timer = deadlineMs === null ? undefined : setTimeout(() => {
    timedOut = true;
    killGroup(pid);
  }, deadlineMs);
  try {
    return { ...(await done), timedOut };
  } finally {
    clearTimeout(timer);
    killGroup(pid);
  }
}
