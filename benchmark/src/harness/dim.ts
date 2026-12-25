import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { startGatewayMeterProxy } from "../proxy";
import type {
  DimHarnessConfig,
  ExecutionStatus,
  HarnessRunRequest,
  HarnessRunResult,
  HarnessTelemetry,
} from "../types";
import type { HarnessAdapter } from "./adapter";
import { isShuttingDown, trackChild } from "./lifecycle";

interface ParsedDimEvents {
  readonly sessionId: string | null;
  readonly assistantText: string;
  readonly turns: number;
  readonly toolCallsCount: number;
  readonly subagentInvocations: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheCreationTokens: number;
  readonly reasoningTokens: number;
  readonly turnError: string | null;
}

interface SubprocessOutcome {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
}

function sanitizePathSegment(input: string): string {
  const cleaned = input.replace(/[^A-Za-z0-9._-]/g, "_");
  return cleaned.length > 0 ? cleaned.slice(0, 80) : "run";
}

function buildCleanDimEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) {
      continue;
    }
    if (key.startsWith("DIM_") || key.startsWith("DIMCODE_")) {
      continue;
    }
    env[key] = value;
  }
  env["BENCH_DUMMY_KEY"] = "dummy";
  env["DIMCODE_UPDATE_CHECK"] = "0";
  return env;
}

function buildDimModelConfig(cfg: DimHarnessConfig, proxyUrl: string): Record<string, unknown> {
  const providerId = "bench-gateway";
  const providerOptions =
    cfg.apiFormat === "anthropic"
      ? {
          anthropic: {
            effort: cfg.effort,
            thinking: { type: "adaptive" },
          },
        }
      : {
          "openai-compatible": {
            reasoningEffort: cfg.effort,
          },
        };

  return {
    defaultModel: {
      providerId,
      modelId: cfg.gatewayModelId,
    },
    providers: [
      {
        id: providerId,
        kind: cfg.apiFormat,
        baseUrl: proxyUrl,
        apiKeyEnv: "BENCH_DUMMY_KEY",
        models: [
          {
            id: cfg.gatewayModelId,
            contextWindow: cfg.contextWindow,
            maxOutputTokens: cfg.maxOutputTokens,
            config: {
              maxTokens: cfg.requestMaxTokens,
              reasoning: {
                enabled: true,
                effort: cfg.effort,
              },
              providerOptions,
            },
          },
        ],
      },
    ],
  };
}

async function runSubprocess(opts: {
  readonly cmd: readonly string[];
  readonly cwd: string;
  readonly env: Record<string, string>;
  readonly stdinText?: string;
  readonly timeoutMs: number;
  readonly stopOnShutdown?: true;
}): Promise<SubprocessOutcome> {
  const proc = Bun.spawn([...opts.cmd], {
    cwd: opts.cwd,
    env: opts.env,
    stdin: opts.stdinText !== undefined ? new Blob([opts.stdinText]) : "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  if (opts.stopOnShutdown) {
    trackChild(proc);
  }

  let timedOut = false;
  let killTimer: ReturnType<typeof setTimeout> | null = null;
  const timeoutTimer = setTimeout(() => {
    timedOut = true;
    try {
      proc.kill("SIGTERM");
    } catch {
      return;
    }
    killTimer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
        return;
      }
    }, 5000);
  }, opts.timeoutMs);

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  clearTimeout(timeoutTimer);
  if (killTimer !== null) {
    clearTimeout(killTimer);
  }

  return {
    exitCode,
    stdout,
    stderr,
    timedOut,
  };
}

function hasOpenDimTurn(homeDir: string): boolean {
  const db = new Database(join(homeDir, "rust", "dimcode.sqlite"), { readonly: true });
  try {
    db.run("PRAGMA busy_timeout = 5000");
    const row = db
      .query<{ open: number }, []>(
        `SELECT count(*) AS open FROM (
           SELECT kind, row_number() OVER (PARTITION BY session_id, branch_id ORDER BY sequence DESC) AS latest
           FROM timeline_events WHERE kind IN ('turn/start', 'turn/end')
         ) WHERE latest = 1 AND kind = 'turn/start'`,
      )
      .get();
    return row === null || row.open > 0;
  } finally {
    db.close();
  }
}

export function hasDimBackgroundCommand(psOutput: string, homeDir: string): boolean {
  const processes = psOutput.split("\n").flatMap((line) => {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    return match ? [{ pid: match[1], ppid: match[2], args: match[3] ?? "" }] : [];
  });
  const daemon = processes.find((p) => p.args.includes(`${homeDir}/rust/dimcode-server app-server`));
  return (
    daemon !== undefined &&
    processes.some((p) => p.ppid === daemon.pid && !p.args.includes("/dim-sharing "))
  );
}

async function waitForDimIdle(homeDir: string, deadlineMs: number): Promise<boolean> {
  let consecutiveIdle = 0;
  while (consecutiveIdle < 3) {
    if (isShuttingDown() || performance.now() >= deadlineMs) {
      return false;
    }
    const ps = Bun.spawnSync(["ps", "-axo", "pid=,ppid=,args="]).stdout.toString();
    const busy = hasOpenDimTurn(homeDir) || hasDimBackgroundCommand(ps, homeDir);
    consecutiveIdle = busy ? 0 : consecutiveIdle + 1;
    await Bun.sleep(2000);
  }
  return true;
}

function appendLaterDimEvents(execStdout: string, exported: string): string {
  let lastSequence = 0;
  for (const match of execStdout.matchAll(/"event":\{"id":"[^"]+","sequence":(\d+)/g)) {
    lastSequence = Math.max(lastSequence, Number(match[1]));
  }
  const later = exported.split("\n").flatMap((line) => {
    const event = line.startsWith("{") ? asRecord(asRecord(JSON.parse(line))?.["event"]) : null;
    const sequence = readNumber(event, ["sequence"]);
    return event && sequence !== null && sequence > lastSequence
      ? [JSON.stringify({ jsonrpc: "2.0", method: "session.event", params: { event } })]
      : [];
  });
  return later.length > 0 ? `${execStdout.trimEnd()}\n${later.join("\n")}\n` : execStdout;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function readString(obj: Record<string, unknown> | null, keys: readonly string[]): string | null {
  if (!obj) {
    return null;
  }
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.length > 0) {
      return val;
    }
  }
  return null;
}

function readNumber(obj: Record<string, unknown> | null, keys: readonly string[]): number | null {
  if (!obj) {
    return null;
  }
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      return val;
    }
  }
  return null;
}

function parseDimJsonl(rawStdout: string): ParsedDimEvents {
  let sessionId: string | null = null;
  const textByRequest = new Map<string, string[]>();
  const requestOrder: string[] = [];
  const flatTextChunks: string[] = [];
  let fallbackFinalText: string | null = null;
  let turns = 0;
  let toolCallsCount = 0;
  let subagentInvocations = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheCreationTokens = 0;
  let reasoningTokens = 0;
  let turnError: string | null = null;

  const pushReqText = (reqId: string, delta: string): void => {
    let bucket = textByRequest.get(reqId);
    if (!bucket) {
      bucket = [];
      textByRequest.set(reqId, bucket);
      requestOrder.push(reqId);
    }
    bucket.push(delta);
    flatTextChunks.push(delta);
  };

  for (const line of rawStdout.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || !trimmed.startsWith("{")) {
      continue;
    }
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = asRecord(JSON.parse(trimmed));
    } catch {
      continue;
    }
    if (!parsed) {
      continue;
    }

    const paramsObj = asRecord(parsed["params"]);
    const sid =
      readString(parsed, ["sessionId", "session_id"]) ??
      readString(paramsObj, ["sessionId", "session_id"]) ??
      readString(asRecord(parsed["session"]), ["id"]);
    if (sid && !sessionId) {
      sessionId = sid;
    }

    const eventObj = asRecord(paramsObj?.["event"]);
    const evType = eventObj ? readString(eventObj, ["type"]) : null;
    const evName = eventObj ? readString(eventObj, ["name"]) : null;
    const kind =
      evType && evName
        ? `${evType}/${evName}`
        : readString(parsed, ["type", "event", "method", "kind"]) ??
          readString(paramsObj, ["type", "event", "kind"]) ??
          "";
    const dataObj =
      asRecord(eventObj?.["data"]) ??
      asRecord(parsed["data"]) ??
      paramsObj ??
      asRecord(parsed["payload"]) ??
      parsed;

    if (kind === "step/text") {
      const piece =
        readString(dataObj, ["delta", "text", "content"]) ??
        readString(parsed, ["delta", "text", "content"]);
      if (piece !== null) {
        const reqId = readString(dataObj, ["request_id", "requestId"]) ?? "__default__";
        pushReqText(reqId, piece);
      }
      continue;
    }

    if (kind === "step/tool-call") {
      const calls = dataObj["calls"];
      if (Array.isArray(calls) && calls.length > 0) {
        for (const item of calls) {
          const callObj = asRecord(item);
          if (!callObj) {
            continue;
          }
          toolCallsCount += 1;
          const toolName = readString(callObj, ["name", "tool", "toolName", "tool_name"]) ?? "";
          const lower = toolName.toLowerCase();
          if (lower === "agent" || lower === "subagent") {
            subagentInvocations += 1;
          }
        }
      } else {
        toolCallsCount += 1;
        const toolName =
          readString(dataObj, ["name", "tool", "toolName", "tool_name"]) ??
          readString(parsed, ["name", "tool", "toolName", "tool_name"]) ??
          readString(asRecord(dataObj["toolCall"]), ["name"]) ??
          "";
        const lower = toolName.toLowerCase();
        if (lower === "agent" || lower === "subagent") {
          subagentInvocations += 1;
        }
      }
      continue;
    }

    if (kind === "model/usage") {
      const usageObj = asRecord(dataObj["usage"]) ?? dataObj;
      inputTokens += readNumber(usageObj, ["inputTokens", "input_tokens", "prompt_tokens"]) ?? 0;
      outputTokens += readNumber(usageObj, ["outputTokens", "output_tokens", "completion_tokens"]) ?? 0;
      cacheReadTokens +=
        readNumber(usageObj, [
          "cacheReadTokens",
          "cache_read_input_tokens",
          "cache_read_tokens",
        ]) ?? 0;
      cacheCreationTokens +=
        readNumber(usageObj, [
          "cacheCreationTokens",
          "cache_creation_input_tokens",
          "cache_creation_tokens",
        ]) ?? 0;
      reasoningTokens +=
        readNumber(usageObj, [
          "reasoningTokens",
          "reasoning_tokens",
          "thinkingTokens",
          "thinking_tokens",
        ]) ?? 0;
      continue;
    }

    if (kind === "turn/end") {
      turns += 1;
      const finalText =
        readString(dataObj, ["text", "response", "output", "finalText"]) ??
        readString(parsed, ["text", "response", "output"]);
      if (finalText !== null) {
        fallbackFinalText = finalText;
      }
      const turnStatus = readString(dataObj, ["status"]);
      const errMsg =
        readString(dataObj, ["error", "errorMessage"]) ??
        readString(asRecord(dataObj["error"]), ["message"]) ??
        readString(parsed, ["error"]);
      if (errMsg !== null) {
        turnError = errMsg;
      } else if (turnStatus && turnStatus !== "completed") {
        turnError = `turn ended with status=${turnStatus}`;
      }
    }
  }

  let finalReqText = "";
  for (let i = requestOrder.length - 1; i >= 0; i -= 1) {
    const reqId = requestOrder[i];
    if (reqId === undefined) continue;
    const joined = (textByRequest.get(reqId) ?? []).join("").trim();
    if (joined.length > 0) {
      finalReqText = joined;
      break;
    }
  }

  const assistantText =
    finalReqText.length > 0
      ? finalReqText
      : flatTextChunks.length > 0
        ? flatTextChunks.join("")
        : (fallbackFinalText ?? "");

  return {
    sessionId,
    assistantText,
    turns,
    toolCallsCount,
    subagentInvocations,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheCreationTokens,
    reasoningTokens,
    turnError,
  };
}

function emptyTelemetry(wallMs: number, startupMs: number): HarnessTelemetry {
  return {
    sessionId: null,
    wallMs,
    startupMs,
    turns: 0,
    toolCallsCount: 0,
    llmCalls: 0,
    httpErrors: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    reasoningTokens: 0,
    costUsd: null,
    avgTtftMs: null,
    observedModels: [],
    observedEfforts: [],
    subagentInvocations: 0,
  };
}

export const dimHarnessAdapter: HarnessAdapter = {
  kind: "dim",
  async run(req: HarnessRunRequest): Promise<HarnessRunResult> {
    if (req.candidate.harness.kind !== "dim") {
      throw new Error(
        `dimHarnessAdapter received incompatible harness kind: ${req.candidate.harness.kind}`,
      );
    }
    const cfg = req.candidate.harness;
    await mkdir(req.logDir, { recursive: true });

    const stdoutPath = join(req.logDir, "stdout.jsonl");
    const stderrPath = join(req.logDir, "stderr.log");
    const wireLogPath = join(req.logDir, "wire.jsonl");

    const shortHash = createHash("sha256")
      .update(`${req.runId}:${Date.now()}:${Math.random()}`)
      .digest("hex")
      .slice(0, 10);
    const tempRoot = join("/tmp", `sbd_${shortHash}`);
    const homeDir = join(tempRoot, "h");
    const modelConfigPath = join(tempRoot, "model.json");
    const env = buildCleanDimEnv();

    const wallStart = performance.now();
    let startupMs = 0;
    let daemonStarted = false;
    const stderrParts: string[] = [];

    const proxy = await startGatewayMeterProxy({
      upstreamUrl: cfg.gatewayUrl,
      tokenFile: cfg.gatewayTokenFile,
      wireLogPath,
    });

    try {
      await rm(tempRoot, { recursive: true, force: true });
      await mkdir(homeDir, { recursive: true });
      await writeFile(
        modelConfigPath,
        `${JSON.stringify(buildDimModelConfig(cfg, proxy.url), null, 2)}\n`,
        "utf8",
      );

      const daemonStartRes = await runSubprocess({
        cmd: [
          cfg.dimBin,
          "--home",
          homeDir,
          "--model-config",
          modelConfigPath,
          "daemon",
          "start",
        ],
        cwd: req.cwd,
        env,
        timeoutMs: 60_000,
      });
      if (daemonStartRes.stderr.trim().length > 0) {
        stderrParts.push(`[daemon start]\n${daemonStartRes.stderr}`);
      }
      if (daemonStartRes.timedOut || daemonStartRes.exitCode !== 0) {
        await writeFile(stdoutPath, daemonStartRes.stdout, "utf8");
        await writeFile(stderrPath, stderrParts.join("\n"), "utf8");
        const wallMs = Math.round(performance.now() - wallStart);
        return {
          runId: req.runId,
          candidateId: req.candidate.id,
          harness: "dim",
          status: daemonStartRes.timedOut ? "timeout" : "failed",
          exitCode: daemonStartRes.exitCode,
          error: `dim daemon start failed (exit=${String(daemonStartRes.exitCode)})`,
          assistantText: "",
          telemetry: emptyTelemetry(wallMs, wallMs),
          logFiles: { stdoutPath, stderrPath, wireLogPath },
        };
      }
      daemonStarted = true;

      const settingsRes = await runSubprocess({
        cmd: [
          cfg.dimBin,
          "--home",
          homeDir,
          "--model-config",
          modelConfigPath,
          "settings",
          "set",
          "session-title",
          "-",
        ],
        cwd: req.cwd,
        env,
        stdinText: JSON.stringify({ enabled: false }),
        timeoutMs: 30_000,
      });
      if (settingsRes.stderr.trim().length > 0) {
        stderrParts.push(`[settings session-title]\n${settingsRes.stderr}`);
      }

      startupMs = Math.round(performance.now() - wallStart);

      const execCmd: string[] = [
        cfg.dimBin,
        "--home",
        homeDir,
        "--model-config",
        modelConfigPath,
        "--cwd",
        req.cwd,
        "exec",
        "--json",
        "--permission",
        "full-access",
      ];
      if (req.images) {
        for (const imagePath of req.images) {
          execCmd.push("--image", imagePath);
        }
      }

      const deadlineMs = performance.now() + Math.max(1, req.timeoutSec) * 1000;
      const execRes = await runSubprocess({
        cmd: execCmd,
        cwd: req.cwd,
        env,
        stdinText: req.prompt,
        timeoutMs: Math.max(1, req.timeoutSec) * 1000,
        stopOnShutdown: true,
      });

      if (execRes.stderr.trim().length > 0) {
        stderrParts.push(execRes.stderr);
      }

      const settled =
        execRes.timedOut || execRes.exitCode !== 0 || (await waitForDimIdle(homeDir, deadlineMs));
      const sessionId = parseDimJsonl(execRes.stdout).sessionId;
      const exportRes = sessionId
        ? await runSubprocess({
            cmd: [cfg.dimBin, "--home", homeDir, "export", sessionId],
            cwd: req.cwd,
            env,
            timeoutMs: 60_000,
          })
        : null;
      const stdout = appendLaterDimEvents(execRes.stdout, exportRes?.stdout ?? "");

      await writeFile(stdoutPath, stdout, "utf8");
      await writeFile(stderrPath, stderrParts.join("\n"), "utf8");

      await proxy.stop();
      const proxySummary = proxy.summary();
      const parsed = parseDimJsonl(stdout);
      const wallMs = Math.round(performance.now() - wallStart);

      const status: ExecutionStatus = execRes.timedOut || !settled
        ? "timeout"
        : execRes.exitCode === 0 && parsed.turnError === null
          ? "completed"
          : "failed";

      const error =
        status === "timeout"
          ? `dim exec timed out after ${req.timeoutSec}s`
          : status === "failed"
            ? parsed.turnError ?? `dim exec exited with code ${String(execRes.exitCode)}`
            : null;

      const useProxyTokens = proxySummary.llmCalls > 0;
      const telemetry: HarnessTelemetry = {
        sessionId: parsed.sessionId,
        wallMs,
        startupMs,
        turns: parsed.turns > 0 ? parsed.turns : proxySummary.llmCalls > 0 ? 1 : 0,
        toolCallsCount: parsed.toolCallsCount,
        llmCalls: proxySummary.llmCalls,
        httpErrors: proxySummary.httpErrors,
        inputTokens: useProxyTokens ? proxySummary.inputTokens : parsed.inputTokens,
        outputTokens: useProxyTokens ? proxySummary.outputTokens : parsed.outputTokens,
        cacheReadTokens: useProxyTokens
          ? proxySummary.cacheReadTokens
          : parsed.cacheReadTokens,
        cacheCreationTokens: useProxyTokens
          ? proxySummary.cacheCreationTokens
          : parsed.cacheCreationTokens,
        reasoningTokens:
          proxySummary.reasoningTokens > 0
            ? proxySummary.reasoningTokens
            : parsed.reasoningTokens,
        costUsd: proxySummary.costUsd,
        avgTtftMs: proxySummary.avgTtftMs,
        observedModels:
          proxySummary.observedModels.length > 0
            ? proxySummary.observedModels
            : [cfg.gatewayModelId],
        observedEfforts:
          proxySummary.observedEfforts.length > 0
            ? proxySummary.observedEfforts
            : [cfg.effort],
        subagentInvocations: parsed.subagentInvocations,
      };

      return {
        runId: req.runId,
        candidateId: req.candidate.id,
        harness: "dim",
        status,
        exitCode: execRes.exitCode,
        error,
        assistantText: parsed.assistantText,
        telemetry,
        logFiles: {
          stdoutPath,
          stderrPath,
          wireLogPath,
        },
      };
    } finally {
      if (daemonStarted) {
        try {
          await runSubprocess({
            cmd: [cfg.dimBin, "--home", homeDir, "daemon", "stop"],
            cwd: req.cwd,
            env,
            timeoutMs: 15_000,
          });
        } catch {
        }
      }
      try {
        await proxy.stop();
      } catch {
      }
      try {
        await rm(tempRoot, { recursive: true, force: true });
      } catch {
      }
    }
  },
};
