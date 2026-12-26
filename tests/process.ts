import { spawn, spawnSync } from "node:child_process";
import { constants } from "node:os";
import type { Readable } from "node:stream";
import type { Collected } from "../cli/src/proc";

export type Env = Readonly<Record<string, string | undefined>>;

export interface LaunchOptions {
  readonly cwd?: string;
  readonly env?: Env;
  readonly input?: string;
  readonly timeoutMs?: number;
  readonly detached?: boolean;
}

export interface Launched {
  readonly pid: number;
  readonly stdout: Readable;
  readonly stderr: Readable;
  readonly exited: Promise<number>;
  readonly exitCode: () => number | null;
  readonly running: () => boolean;
  readonly kill: (signal: NodeJS.Signals) => void;
}

export interface Ended {
  readonly pid: number;
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

const OUTPUT_LIMIT = 2 ** 30;

export function exitStatus(code: number | null, signal: NodeJS.Signals | null): number {
  if (code !== null) return code;
  if (signal !== null) return 128 + constants.signals[signal];
  throw new Error("process exited with neither exit code nor signal");
}

export function launch(command: readonly string[], options: LaunchOptions = {}): Launched {
  const child = spawn(command[0]!, command.slice(1), {
    cwd: options.cwd,
    env: options.env,
    detached: options.detached,
    timeout: options.timeoutMs,
    killSignal: "SIGKILL",
    stdio: [options.input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
  });
  const { pid, stdin, stdout, stderr } = child;
  if (pid === undefined || stdout === null || stderr === null) {
    child.on("error", () => undefined);
    throw new Error(`failed to spawn ${command.join(" ")}`);
  }
  const { promise: exited, resolve, reject } = Promise.withResolvers<number>();
  child.once("error", reject);
  child.once("exit", (code, signal) => resolve(exitStatus(code, signal)));
  stdin?.on("error", () => undefined);
  stdin?.end(options.input);
  return {
    pid,
    stdout,
    stderr,
    exited,
    exitCode: () => child.exitCode,
    running: () => child.exitCode === null && child.signalCode === null,
    kill: (signal) => void child.kill(signal),
  };
}

export async function follow(stream: Readable, into: string[]): Promise<void> {
  stream.setEncoding("utf8");
  for await (const chunk of stream) into.push(chunk);
}

export async function text(stream: Readable): Promise<string> {
  const chunks: string[] = [];
  await follow(stream, chunks);
  return chunks.join("");
}

export async function run(command: readonly string[], options?: LaunchOptions): Promise<Collected> {
  const proc = launch(command, options);
  const [stdout, stderr, code] = await Promise.all([text(proc.stdout), text(proc.stderr), proc.exited]);
  return { code, stdout, stderr };
}

export function runNow(command: readonly string[], env?: Env): Ended {
  const ended = spawnSync(command[0]!, command.slice(1), { env, encoding: "utf8", maxBuffer: OUTPUT_LIMIT, stdio: ["ignore", "pipe", "pipe"] });
  if (ended.error !== undefined) throw ended.error;
  return { pid: ended.pid, code: exitStatus(ended.status, ended.signal), stdout: ended.stdout, stderr: ended.stderr };
}
