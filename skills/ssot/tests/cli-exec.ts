import { join } from "node:path";
import { captureIo } from "../scripts/src/io";
import { runMain } from "../scripts/ssot";
import { isolationFromEnv } from "./artideck";

export const SSOT = join(import.meta.dir, "..", "scripts", "ssot.ts");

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
    process.env.SSOT_IN_PROCESS === "1" &&
    options?.forceSubprocess !== true &&
    options?.cwd === undefined &&
    options?.env === undefined;
  if (canInProcess) {
    const run = captureIo(() => runMain(args, false), options?.stdin !== undefined ? { stdin: options.stdin } : undefined);
    const captured = options?.timeout === undefined
      ? await run
      : await Promise.race([
          run,
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`ssot ${args[0] ?? ""} 超过 ${options.timeout}ms`)), options.timeout)),
        ]);
    return {
      code: captured.value,
      stdout: captured.stdout,
      stderr: captured.stderr,
      out: captured.stdout + captured.stderr,
    };
  }
  const proc = Bun.spawn([process.execPath, SSOT, ...args], {
    stdin: options?.stdin === undefined ? "ignore" : new TextEncoder().encode(options.stdin),
    stdout: "pipe",
    stderr: "pipe",
    cwd: options?.cwd,
    env: options?.env ? { ...process.env, ...options.env } : undefined,
    timeout: options?.timeout,
    killSignal: "SIGKILL",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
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
    process.env.SSOT_IN_PROCESS === "1" &&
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
  const proc = Bun.spawn([process.execPath, SSOT, "serve", ...args], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...options?.env, ...isolation },
  });
  const collect = async (stream: ReadableStream<Uint8Array>): Promise<void> => {
    const decoder = new TextDecoder();
    for await (const chunk of stream) chunks.push(decoder.decode(chunk, { stream: true }));
    chunks.push(decoder.decode());
  };
  const drained = Promise.all([collect(proc.stdout), collect(proc.stderr)]);
  return {
    output: () => chunks.join(""),
    exitCode: () => proc.exitCode,
    stop: async (signal = "SIGTERM") => {
      if (proc.exitCode === null) proc.kill(signal);
      const code = await proc.exited;
      await drained;
      return code;
    },
  };
}
