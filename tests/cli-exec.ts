import { join, resolve } from "node:path";
import { captureIo } from "../cli/src/io";
import { executable } from "../cli/src/proc";
import { runMain } from "../cli/ssot";
import { isolationFromEnv } from "./artideck";
import { follow, launch, run } from "./process";

const SSOT = join(import.meta.dirname, "..", "cli", "ssot.ts");

function programFromEnv(): string | null {
  const named = process.env.SSOT_PROGRAM;
  if (named === undefined || named === "") return null;
  const file = resolve(named);
  if (!executable(file)) throw new Error(`SSOT_PROGRAM path ${file} is not executable`);
  return file;
}

const PROGRAM = programFromEnv();
const SOURCE_IN_PROCESS = PROGRAM === null && process.env.SSOT_IN_PROCESS === "1";

export const ssotCommand = (args: readonly string[]): readonly string[] =>
  PROGRAM === null ? [process.execPath, SSOT, ...args] : [PROGRAM, ...args];

export interface RunSsotOptions {
  readonly stdin?: string;
  readonly cwd?: string;
  readonly env?: Record<string, string | undefined>;
  readonly timeout?: number;
  readonly forceSubprocess?: boolean;
}

export interface RunSsotResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly out: string;
}

export async function runSsot(args: readonly string[], options?: RunSsotOptions): Promise<RunSsotResult> {
  const canInProcess =
    SOURCE_IN_PROCESS &&
    options?.forceSubprocess !== true &&
    options?.cwd === undefined &&
    options?.env === undefined;
  if (canInProcess) {
    const running = captureIo(() => runMain(args, false), options?.stdin !== undefined ? { stdin: options.stdin } : undefined);
    const captured = options?.timeout === undefined
      ? await running
      : await Promise.race([
          running,
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`ssot ${args[0] ?? ""} timed out after ${options.timeout}ms`)), options.timeout)),
        ]);
    return {
      code: captured.value,
      stdout: captured.stdout,
      stderr: captured.stderr,
      out: captured.stdout + captured.stderr,
    };
  }
  const { code, stdout, stderr } = await run(ssotCommand(args), {
    input: options?.stdin,
    cwd: options?.cwd,
    env: options?.env ? { ...process.env, ...options.env } : undefined,
    timeoutMs: options?.timeout,
  });
  return { code, stdout, stderr, out: stdout + stderr };
}

export interface StartedServe {
  readonly output: () => string;
  readonly exitCode: () => number | null;
  readonly stop: (signal?: "SIGINT" | "SIGTERM") => Promise<number>;
}

export function startSsotServe(args: readonly string[], options?: { readonly env?: Record<string, string | undefined>; readonly forceSubprocess?: boolean }): StartedServe {
  const isolation = isolationFromEnv();
  const canInProcess =
    SOURCE_IN_PROCESS &&
    options?.forceSubprocess !== true &&
    options?.env === undefined;
  const chunks: string[] = [];
  if (canInProcess) {
    const controller = new AbortController();
    let doneCode: number | null = null;
    const finished = captureIo(
      () => runMain(["serve", ...args], false, { signal: controller.signal }),
      { onChunk: (text) => chunks.push(text) },
    ).then(
      (res) => {
        doneCode = res.value;
        return res.value;
      },
      (err) => {
        chunks.push(`${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
        doneCode = 1;
        return 1;
      },
    );
    return {
      output: () => chunks.join(""),
      exitCode: () => doneCode,
      stop: async () => {
        controller.abort();
        return finished;
      },
    };
  }
  const proc = launch(ssotCommand(["serve", ...args]), { env: { ...process.env, ...options?.env, ...isolation } });
  const drained = Promise.all([follow(proc.stdout, chunks), follow(proc.stderr, chunks)]);
  return {
    output: () => chunks.join(""),
    exitCode: proc.exitCode,
    stop: async (signal = "SIGTERM") => {
      if (proc.exitCode() === null) proc.kill(signal);
      const code = await proc.exited;
      await drained;
      return code;
    },
  };
}
