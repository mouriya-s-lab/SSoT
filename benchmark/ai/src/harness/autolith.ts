import { createHash } from "node:crypto";
import { existsSync, lstatSync } from "node:fs";
import { cp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { startGatewayMeterProxy } from "../proxy";
import type {
  AutolithHarnessConfig,
  ExecutionStatus,
  HarnessRunRequest,
  HarnessRunResult,
  HarnessTelemetry,
  SessionResume,
} from "../types";
import type { HarnessAdapter } from "./adapter";
import { trackChild } from "./lifecycle";

export interface ParsedAutolithAcp {
  readonly sessionId: string | null;
  readonly assistantText: string;
  readonly stopReason: string | null;
  readonly errorText: string | null;
  readonly toolCallsCount: number;
  readonly subagentInvocations: number;
}

interface SubprocessOutcome {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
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

function escapeLispString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function buildAutolithInitLisp(cfg: AutolithHarnessConfig, proxyUrl: string): string {
  const endpoint = `${proxyUrl}/v1/messages`;
  return [
    "(in-package #:autolith)",
    `(setf *default-reasoning-effort* "${escapeLispString(cfg.effort)}")`,
    `(setf *task-default-reasoning-effort* "${escapeLispString(cfg.effort)}")`,
    '(register-provider "omp"',
    "  :family :anthropic",
    "  :protocol :messages",
    `  :endpoint "${escapeLispString(endpoint)}"`,
    `  :models '((:name "${escapeLispString(cfg.gatewayModelId)}" :context-window ${cfg.contextWindow} :reasoning-efforts ("low" "medium" "high" "xhigh" "max")))`,
    "  :factory (lambda (cfg &key reasoning-summaries-p)",
    "             (declare (ignore reasoning-summaries-p))",
    "             (anthropic-provider-create cfg)))",
    "",
  ].join("\n");
}

const SESSION_DATA_DIR = "autolith-data";

const INSTALLED_DATA = [
  "ssot",
  "autolith/installation",
  "autolith/active",
  "autolith/recovery",
  "autolith/release-images",
] as const;

async function linkInstalledData(xdgData: string): Promise<void> {
  const installed = process.env["XDG_DATA_HOME"] ?? join(homedir(), ".local", "share");
  await mkdir(join(xdgData, "autolith"), { recursive: true });
  for (const name of INSTALLED_DATA) {
    if (existsSync(join(installed, name))) {
      await symlink(join(installed, name), join(xdgData, name));
    }
  }
}

function buildAutolithEnv(opts: {
  readonly xdgConfig: string;
  readonly xdgData: string;
  readonly xdgState: string;
  readonly xdgCache: string;
  readonly modelId: string;
  readonly effort: string;
}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) {
      continue;
    }
    if (key.startsWith("AUTOLITH_")) {
      continue;
    }
    env[key] = value;
  }
  env["ANTHROPIC_API_KEY"] = "bench-dummy-key";
  env["AUTOLITH_MODEL_PROVIDER"] = "omp";
  env["AUTOLITH_MODEL"] = opts.modelId;
  env["AUTOLITH_REASONING_EFFORT"] = opts.effort;
  env["XDG_CONFIG_HOME"] = opts.xdgConfig;
  env["XDG_DATA_HOME"] = opts.xdgData;
  env["XDG_STATE_HOME"] = opts.xdgState;
  env["XDG_CACHE_HOME"] = opts.xdgCache;
  return env;
}

function parseWorldPid(text: string): number | null {
  const match = /world server PID\s+(\d+)/.exec(text);
  if (!match?.[1]) {
    return null;
  }
  const pid = Number.parseInt(match[1], 10);
  return Number.isFinite(pid) && pid > 0 ? pid : null;
}

function buildAutolithPrompt(prompt: string, images?: readonly string[]): string {
  if (!images || images.length === 0) {
    return prompt;
  }
  const imageLines = images.map((p) => `- ${p}`).join("\n");
  return `${prompt}\n\nAttached image files (inspect with file reading tools):\n${imageLines}`;
}

function isSubagentToolName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.includes("task") || lower.includes("subagent") || lower === "agent";
}

export function parseAutolithAcpLines(rawStdout: string): ParsedAutolithAcp {
  let sessionId: string | null = null;
  const textChunks: string[] = [];
  let stopReason: string | null = null;
  let errorText: string | null = null;
  let toolCallsCount = 0;
  let subagentInvocations = 0;
  const seenToolCallIds = new Set<string>();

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

    const idVal = parsed["id"];
    const resultObj = asRecord(parsed["result"]);
    const errObj = asRecord(parsed["error"]);

    if (idVal === 2 && resultObj) {
      const sid = readString(resultObj, ["sessionId", "session_id"]);
      if (sid) {
        sessionId = sid;
      }
    }

    if (idVal === 3) {
      if (resultObj) {
        stopReason = readString(resultObj, ["stopReason", "stop_reason"]);
      }
      if (errObj) {
        errorText = readString(errObj, ["message"]) ?? JSON.stringify(errObj);
      }
    }

    if (errObj && errorText === null) {
      errorText = readString(errObj, ["message"]) ?? JSON.stringify(errObj);
    }

    const method = readString(parsed, ["method"]);
    if (method === "session/update") {
      const params = asRecord(parsed["params"]);
      const update = asRecord(params?.["update"]);
      const updateKind = readString(update, ["sessionUpdate", "type"]);
      if (updateKind === "agent_message_chunk") {
        const content = asRecord(update?.["content"]);
        if (readString(content, ["type"]) === "text") {
          const txt = content?.["text"];
          if (typeof txt === "string") {
            textChunks.push(txt);
          }
        }
      } else if (updateKind === "tool_call") {
        const callId = readString(update, ["toolCallId", "id"]) ?? `tc-${toolCallsCount + 1}`;
        if (!seenToolCallIds.has(callId)) {
          seenToolCallIds.add(callId);
          toolCallsCount += 1;
          const title = readString(update, ["title", "name", "toolName"]) ?? "";
          if (isSubagentToolName(title)) {
            subagentInvocations += 1;
          }
        }
      }
    }
  }

  return {
    sessionId,
    assistantText: textChunks.join(""),
    stopReason,
    errorText,
    toolCallsCount,
    subagentInvocations,
  };
}

async function runSubprocess(opts: {
  readonly cmd: readonly string[];
  readonly cwd: string;
  readonly env: Record<string, string>;
  readonly timeoutMs: number;
}): Promise<SubprocessOutcome> {
  const proc = Bun.spawn([...opts.cmd], {
    cwd: opts.cwd,
    env: opts.env,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });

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

  return { exitCode, stdout, stderr, timedOut };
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

interface AcpSessionOutcome {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  readonly protocolError: string | null;
}

const STATUS_COLUMNS = 200;
const BUSY_CHANNEL_STATES: Record<string, true> = {
  working: true,
  active: true,
  cancelling: true,
  detaching: true,
};

export function isAutolithWorldBusy(statusText: string): boolean {
  if (statusText.toLowerCase().includes("no channels are hosted")) {
    return false;
  }
  const openChannels = /(\d+) open channels?/.exec(statusText)?.[1];
  let channels = 0;
  for (const line of statusText.split("\n")) {
    const cells = line.split("│").map((cell) => cell.trim());
    const state = cells[2] ?? "";
    const activity = cells.find((cell) => /^q:\S+ s:\S+ jobs:\S+$/.test(cell));
    if (activity === undefined) {
      continue;
    }
    channels += 1;
    if (BUSY_CHANNEL_STATES[state] || /:[1-9]/.test(activity)) {
      return true;
    }
  }
  return channels !== Number(openChannels);
}

async function readAutolithWorldStatus(opts: {
  readonly cmd: readonly string[];
  readonly cwd: string;
  readonly env: Record<string, string>;
  readonly timeoutMs: number;
}): Promise<string> {
  const decoder = new TextDecoder();
  let output = "";
  const proc = Bun.spawn([...opts.cmd], {
    cwd: opts.cwd,
    env: { ...opts.env, TERM: "xterm-256color" },
    timeout: opts.timeoutMs,
    killSignal: "SIGKILL",
    terminal: {
      cols: STATUS_COLUMNS,
      rows: 50,
      data: (_terminal, chunk) => {
        output += decoder.decode(chunk, { stream: true });
      },
    },
  });
  await proc.exited;
  proc.terminal?.close();
  return Bun.stripANSI(output);
}

async function waitForAutolithWorldIdle(opts: {
  readonly statusCmd: readonly string[];
  readonly cwd: string;
  readonly env: Record<string, string>;
  readonly deadlineMs: number;
  readonly isTimedOut: () => boolean;
  readonly isReaderClosed: () => boolean;
}): Promise<void> {
  let consecutiveIdle = 0;
  while (!opts.isTimedOut() && !opts.isReaderClosed() && performance.now() < opts.deadlineMs) {
    const remainingMs = Math.max(1000, Math.min(10_000, Math.round(opts.deadlineMs - performance.now())));
    const statusText = await readAutolithWorldStatus({
      cmd: opts.statusCmd,
      cwd: opts.cwd,
      env: opts.env,
      timeoutMs: remainingMs,
    });
    if (isAutolithWorldBusy(statusText)) {
      consecutiveIdle = 0;
    } else {
      consecutiveIdle += 1;
      if (consecutiveIdle >= 3) {
        return;
      }
    }
    const sleepMs = Math.min(2000, Math.max(0, Math.round(opts.deadlineMs - performance.now())));
    if (sleepMs <= 0) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, sleepMs));
  }
}

async function runAutolithAcpTurn(opts: {
  readonly cmd: readonly string[];
  readonly statusCmd: readonly string[];
  readonly cwd: string;
  readonly env: Record<string, string>;
  readonly promptText: string;
  readonly resume: SessionResume | undefined;
  readonly timeoutMs: number;
}): Promise<AcpSessionOutcome> {
  const proc = Bun.spawn([...opts.cmd], {
    cwd: opts.cwd,
    env: opts.env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  trackChild(proc);

  const stderrPromise = new Response(proc.stderr).text();
  const stdoutLines: string[] = [];
  let timedOut = false;
  let protocolError: string | null = null;
  let killTimer: ReturnType<typeof setTimeout> | null = null;
  let readerClosed = false;
  const deadlineMs = performance.now() + opts.timeoutMs;

  const terminateProc = (): void => {
    try {
      proc.stdin.end();
    } catch {
    }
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
  };

  const timeoutTimer = setTimeout(() => {
    timedOut = true;
    terminateProc();
  }, opts.timeoutMs);

  const sendRpc = (payload: Record<string, unknown>): void => {
    proc.stdin.write(`${JSON.stringify(payload)}\n`);
    proc.stdin.flush();
  };

  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  const state: { phase: "init" | "new" | "prompt" | "draining" | "done" } = { phase: "init" };
  let resolvePromptTurn: () => void = () => undefined;
  const promptTurnDone = new Promise<void>((resolve) => {
    resolvePromptTurn = resolve;
  });

  sendRpc({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: 1,
      clientInfo: { name: "ssot-benchmark", version: "1.0.0" },
      clientCapabilities: {},
    },
  });

  const readerLoop = (async (): Promise<void> => {
    try {
      while (state.phase !== "done") {
        const { done, value } = await reader.read();
        if (done) {
          readerClosed = true;
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n");
        buffer = parts.pop() ?? "";
        for (const rawLine of parts) {
          const line = rawLine.trim();
          if (line.length === 0) {
            continue;
          }
          const replaying = opts.resume !== undefined && state.phase === "new";
          if (!replaying) {
            stdoutLines.push(line);
          }
          let msg: Record<string, unknown> | null = null;
          try {
            msg = asRecord(JSON.parse(line));
          } catch {
            continue;
          }
          if (!msg) {
            continue;
          }
          const idVal = msg["id"];
          const errObj = asRecord(msg["error"]);
          if (state.phase === "init" && idVal === 1) {
            if (errObj) {
              protocolError = readString(errObj, ["message"]) ?? "autolith ACP initialize failed";
              state.phase = "done";
              resolvePromptTurn();
              break;
            }
            state.phase = "new";
            sendRpc({
              jsonrpc: "2.0",
              id: 2,
              method: opts.resume ? "session/load" : "session/new",
              params: { sessionId: opts.resume?.sessionId, cwd: opts.cwd, mcpServers: [] },
            });
          } else if (state.phase === "new" && idVal === 2) {
            if (errObj) {
              protocolError = readString(errObj, ["message"]) ?? "autolith ACP could not open the session";
              state.phase = "done";
              resolvePromptTurn();
              break;
            }
            const resultObj = asRecord(msg["result"]);
            const sid = opts.resume?.sessionId ?? readString(resultObj, ["sessionId", "session_id"]);
            if (!sid) {
              protocolError = "autolith ACP session/new returned no sessionId";
              state.phase = "done";
              resolvePromptTurn();
              break;
            }
            state.phase = "prompt";
            sendRpc({
              jsonrpc: "2.0",
              id: 3,
              method: "session/prompt",
              params: {
                sessionId: sid,
                prompt: [{ type: "text", text: opts.promptText }],
              },
            });
          } else if (state.phase === "prompt" && idVal === 3) {
            if (errObj) {
              protocolError = readString(errObj, ["message"]) ?? "autolith ACP session/prompt failed";
              state.phase = "done";
            } else {
              state.phase = "draining";
            }
            resolvePromptTurn();
          }
        }
      }
    } catch {
      readerClosed = true;
    } finally {
      readerClosed = true;
      resolvePromptTurn();
    }
  })();

  try {
    await promptTurnDone;
    if (state.phase === "draining" && !timedOut && protocolError === null) {
      await waitForAutolithWorldIdle({
        statusCmd: opts.statusCmd,
        cwd: opts.cwd,
        env: opts.env,
        deadlineMs,
        isTimedOut: () => timedOut,
        isReaderClosed: () => readerClosed,
      });
      if (readerClosed && !timedOut) {
        protocolError = "autolith ACP exited before its detached work finished";
      }
    }
    state.phase = "done";
  } finally {
    try {
      await reader.cancel();
    } catch {
    }
    try {
      proc.stdin.end();
    } catch {
    }
    await readerLoop;
    if (!timedOut) {
      const gracefulKill = setTimeout(() => {
        try {
          proc.kill("SIGTERM");
        } catch {
        }
      }, 2000);
      await proc.exited;
      clearTimeout(gracefulKill);
    } else {
      await proc.exited;
    }
    clearTimeout(timeoutTimer);
    if (killTimer !== null) {
      clearTimeout(killTimer);
    }
  }

  const stderr = await stderrPromise;
  const exitCode = proc.exitCode;
  return {
    exitCode,
    stdout: `${stdoutLines.join("\n")}\n`,
    stderr,
    timedOut,
    protocolError,
  };
}

export const autolithHarnessAdapter: HarnessAdapter = {
  kind: "autolith",
  async run(req: HarnessRunRequest): Promise<HarnessRunResult> {
    if (req.candidate.harness.kind !== "autolith") {
      throw new Error(
        `autolithHarnessAdapter received incompatible harness kind: ${req.candidate.harness.kind}`,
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
    const tempRoot = join("/tmp", `sba_${shortHash}`);
    const siteDir = join(tempRoot, "site");
    const xdgConfig = join(tempRoot, "c");
    const xdgData = join(tempRoot, "d");
    const xdgState = join(tempRoot, "s");
    const xdgCache = join(tempRoot, "k");
    const autolithCfgDir = join(xdgConfig, "autolith");
    const env = buildAutolithEnv({
      xdgConfig,
      xdgData,
      xdgState,
      xdgCache,
      modelId: cfg.gatewayModelId,
      effort: cfg.effort,
    });

    const wallStart = performance.now();
    let worldStarted = false;
    let worldPid: number | null = null;
    const stderrParts: string[] = [];

    const proxy = await startGatewayMeterProxy({
      upstreamUrl: cfg.gatewayUrl,
      tokenFile: cfg.gatewayTokenFile,
      wireLogPath,
      enforceAnthropicEffort: cfg.effort,
    });

    const baseArgs = [
      cfg.autolithBin,
      "--immutable",
      "--site-config-root",
      siteDir,
      "--provider",
      "omp",
      "--model",
      cfg.gatewayModelId,
      "--permissions",
      "full",
    ];

    try {
      await rm(tempRoot, { recursive: true, force: true });
      await mkdir(siteDir, { recursive: true });
      await mkdir(autolithCfgDir, { recursive: true });
      await linkInstalledData(xdgData);
      if (req.resume) {
        await cp(join(req.resume.logDir, SESSION_DATA_DIR), join(xdgData, "autolith"), { recursive: true });
      }
      await mkdir(xdgState, { recursive: true });
      await mkdir(xdgCache, { recursive: true });
      const initLisp = buildAutolithInitLisp(cfg, proxy.url);
      await writeFile(join(siteDir, "init.lisp"), initLisp, "utf8");
      await writeFile(join(autolithCfgDir, "init.lisp"), initLisp, "utf8");

      const startRes = await runSubprocess({
        cmd: [...baseArgs, "start"],
        cwd: req.cwd,
        env,
        timeoutMs: 60_000,
      });
      worldPid = parseWorldPid(`${startRes.stdout}\n${startRes.stderr}`);
      if (startRes.stderr.trim().length > 0) {
        stderrParts.push(`[autolith start]\n${startRes.stderr}`);
      }
      if (startRes.timedOut || startRes.exitCode !== 0) {
        await writeFile(stdoutPath, startRes.stdout, "utf8");
        await writeFile(stderrPath, stderrParts.join("\n"), "utf8");
        const wallMs = Math.round(performance.now() - wallStart);
        return {
          runId: req.runId,
          candidateId: req.candidate.id,
          harness: "autolith",
          status: startRes.timedOut ? "timeout" : "failed",
          exitCode: startRes.exitCode,
          error: `autolith start failed (exit=${String(startRes.exitCode)})`,
          assistantText: "",
          telemetry: emptyTelemetry(wallMs, wallMs),
          logFiles: { stdoutPath, stderrPath, wireLogPath },
        };
      }
      worldStarted = true;
      const startupMs = Math.round(performance.now() - wallStart);

      const acpRes = await runAutolithAcpTurn({
        cmd: [...baseArgs, "acp"],
        statusCmd: [...baseArgs, "status"],
        cwd: req.cwd,
        env,
        promptText: buildAutolithPrompt(req.prompt, req.images),
        resume: req.resume,
        timeoutMs: Math.max(1, req.timeoutSec) * 1000,
      });

      if (acpRes.stderr.trim().length > 0) {
        stderrParts.push(acpRes.stderr);
      }
      await writeFile(stdoutPath, acpRes.stdout, "utf8");
      await writeFile(stderrPath, stderrParts.join("\n"), "utf8");

      await proxy.stop();
      const proxySummary = proxy.summary();
      const parsed = parseAutolithAcpLines(acpRes.stdout);
      const wallMs = Math.round(performance.now() - wallStart);

      const errorText = acpRes.protocolError ?? parsed.errorText;
      const status: ExecutionStatus = acpRes.timedOut
        ? "timeout"
        : errorText === null && parsed.stopReason !== null
          ? "completed"
          : "failed";

      const error =
        status === "timeout"
          ? `autolith ACP timed out after ${req.timeoutSec}s`
          : status === "failed"
            ? errorText ?? `autolith ACP ended without stopReason (exit=${String(acpRes.exitCode)})`
            : null;

      const telemetry: HarnessTelemetry = {
        sessionId: req.resume?.sessionId ?? parsed.sessionId,
        wallMs,
        startupMs,
        turns: proxySummary.llmCalls > 0 ? proxySummary.llmCalls : parsed.stopReason ? 1 : 0,
        toolCallsCount: parsed.toolCallsCount,
        llmCalls: proxySummary.llmCalls,
        httpErrors: proxySummary.httpErrors,
        inputTokens: proxySummary.inputTokens,
        outputTokens: proxySummary.outputTokens,
        cacheReadTokens: proxySummary.cacheReadTokens,
        cacheCreationTokens: proxySummary.cacheCreationTokens,
        reasoningTokens: proxySummary.reasoningTokens,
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
        harness: "autolith",
        status,
        exitCode: acpRes.exitCode,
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
      if (worldStarted) {
        try {
          await runSubprocess({
            cmd: [...baseArgs, "stop"],
            cwd: req.cwd,
            env,
            timeoutMs: 15_000,
          });
        } catch {
        }
      }
      if (worldPid !== null) {
        try {
          process.kill(worldPid, "SIGTERM");
        } catch {
        }
      }
      try {
        await proxy.stop();
      } catch {
      }
      try {
        await cp(join(xdgData, "autolith"), join(req.logDir, SESSION_DATA_DIR), {
          recursive: true,
          filter: (source) => !lstatSync(source).isSymbolicLink(),
        });
      } catch {
      }
      try {
        await rm(tempRoot, { recursive: true, force: true });
      } catch {
      }
    }
  },
};
