import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { startGatewayMeterProxy } from "../proxy";
import type {
  ExecutionStatus,
  HarnessRunRequest,
  HarnessRunResult,
  HarnessTelemetry,
  OmpHarnessConfig,
} from "../types";
import type { HarnessAdapter } from "./adapter";
import { trackChild } from "./lifecycle";

export interface ParsedOmpEvents {
  readonly sessionId: string | null;
  readonly observedModels: readonly string[];
  readonly observedEfforts: readonly string[];
  readonly assistantText: string;
  readonly turns: number;
  readonly toolCallsCount: number;
  readonly subagentInvocations: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheCreationTokens: number;
  readonly reasoningTokens: number;
  readonly costUsd: number | null;
  readonly avgTtftMs: number | null;
  readonly errorText: string | null;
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

function buildOmpPrompt(prompt: string, images?: readonly string[]): string {
  if (!images || images.length === 0) {
    return prompt;
  }
  const imageLines = images.map((p) => `- ${p}`).join("\n");
  return `${prompt}\n\nAttached image files (inspect with read tool):\n${imageLines}`;
}

const SESSION_STORES = [
  ["sessions", "native-sessions"],
  ["blobs", "native-blobs"],
] as const;

async function copyIfPresent(from: string, to: string): Promise<void> {
  if (existsSync(from)) {
    await cp(from, to, { recursive: true });
  }
}

function isSubagentToolName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower === "task" || lower === "fork_task" || lower === "agent" || lower === "subagent";
}

function buildOmpEnv(agentDir: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) {
      continue;
    }
    if (
      key === "PI_CODING_AGENT_DIR" ||
      key === "OMP_AUTH_BROKER_URL" ||
      key === "OMP_AUTH_BROKER_TOKEN"
    ) {
      continue;
    }
    env[key] = value;
  }
  env["PI_CODING_AGENT_DIR"] = agentDir;
  env["BENCH_DUMMY_KEY"] = "dummy";
  return env;
}

function buildOmpModelsYaml(proxyUrl: string): string {
  return [
    "providers:",
    "  anthropic:",
    `    baseUrl: ${proxyUrl}`,
    "    api: anthropic-messages",
    "    apiKey: BENCH_DUMMY_KEY",
    "    authHeader: true",
    "  commandcode:",
    `    baseUrl: ${proxyUrl}/v1`,
    "    api: openai-responses",
    "    apiKey: BENCH_DUMMY_KEY",
    "    authHeader: true",
    "    models:",
    "      - id: deepseek/deepseek-v4.1-flash",
    "        name: DeepSeek V4.1 Flash",
    "        reasoning: true",
    "        input: [text, image]",
    "        contextWindow: 1000000",
    "        maxTokens: 65536",
    "  vercel-ai-gateway:",
    `    baseUrl: ${proxyUrl}`,
    "    api: anthropic-messages",
    "    apiKey: BENCH_DUMMY_KEY",
    "    authHeader: true",
    "    models:",
    "      - id: deepseek/deepseek-v4.1-flash",
    "        name: DeepSeek V4.1 Flash",
    "        reasoning: true",
    "        input: [text, image]",
    "        contextWindow: 1048576",
    "        maxTokens: 32768",
    "      - id: deepseek/deepseek-v4.1-flash-1214",
    "        name: DeepSeek V4.1 Flash 1214",
    "        reasoning: true",
    "        input: [text, image]",
    "        contextWindow: 1048576",
    "        maxTokens: 262144",
    "",
  ].join("\n");
}

function buildOmpConfigYaml(cfg: OmpHarnessConfig): string {
  const pinned = `${cfg.modelId}:${cfg.effort}`;
  const skillsDir = join(homedir(), ".agents", "skills");
  return [
    "modelRoles:",
    `  default: ${pinned}`,
    `  smol: ${pinned}`,
    `  slow: ${pinned}`,
    `  plan: ${pinned}`,
    `  task: ${pinned}`,
    `  advisor: ${pinned}`,
    `  vision: ${pinned}`,
    `  commit: ${pinned}`,
    `  tiny: ${pinned}`,
    `  web: ${pinned}`,
    `defaultThinkingLevel: ${cfg.effort}`,
    "skills:",
    "  customDirectories:",
    `    - ${skillsDir}`,
    "task:",
    "  agentModelOverrides: {}",
    "  enableEffort: false",
    `  maxEffort: ${cfg.effort}`,
    "  completionProbe: false",
    "  enableLsp: false",
    "lsp:",
    "  enabled: false",
    "browser:",
    "  enabled: false",
    "launch:",
    "  enabled: false",
    "checkpoint:",
    "  enabled: false",
    "generate_image:",
    "  enabled: false",
    "",
  ].join("\n");
}

export function parseOmpJsonl(rawStdout: string): ParsedOmpEvents {
  let sessionId: string | null = null;
  const models = new Set<string>();
  const efforts = new Set<string>();
  let assistantMessages: Record<string, unknown>[] = [];
  const fallbackAssistantMessages: Record<string, unknown>[] = [];
  let errorText: string | null = null;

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

    const sid = readString(parsed, ["sessionId", "session_id", "id"]);
    if (sid && !sessionId && readString(parsed, ["type"]) === "session") {
      sessionId = sid;
    }

    const type = readString(parsed, ["type"]) ?? "";
    if (type === "agent_end") {
      const msgs = parsed["messages"];
      if (Array.isArray(msgs)) {
        assistantMessages = msgs
          .map((item) => asRecord(item))
          .filter((m): m is Record<string, unknown> => m !== null && readString(m, ["role"]) === "assistant");
      }
    } else if (type === "message_end") {
      const msg = asRecord(parsed["message"]);
      if (msg && readString(msg, ["role"]) === "assistant") {
        fallbackAssistantMessages.push(msg);
      }
    } else if (type === "error") {
      const errMsg =
        readString(parsed, ["message", "error"]) ??
        readString(asRecord(parsed["error"]), ["message"]);
      if (errMsg) {
        errorText = errMsg;
      }
    }
  }

  const messages = assistantMessages.length > 0 ? assistantMessages : fallbackAssistantMessages;
  let lastNonEmptyText = "";
  let turns = 0;
  let toolCallsCount = 0;
  let subagentInvocations = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheCreationTokens = 0;
  let reasoningTokens = 0;
  let costSum = 0;
  let hasCost = false;
  let ttftSum = 0;
  let ttftCount = 0;

  for (const msg of messages) {
    turns += 1;
    const model = readString(msg, ["model"]);
    if (model) {
      models.add(model);
    }
    const reqControls = asRecord(msg["requestControls"]);
    const effortObj = asRecord(reqControls?.["effort"]);
    const effort =
      readString(effortObj, ["topLevel", "tail"]) ?? readString(msg, ["thinkingLevel"]);
    if (effort) {
      efforts.add(effort);
    }
    const stopReason = readString(msg, ["stopReason"]);
    const msgErr = readString(msg, ["errorMessage"]);
    if (msgErr) {
      errorText = msgErr;
    } else if (stopReason === "error" && !errorText) {
      errorText = "omp assistant turn ended with stopReason=error";
    }

    const ttft = readNumber(msg, ["ttft", "ttftMs"]);
    if (ttft !== null) {
      ttftSum += ttft;
      ttftCount += 1;
    }

    const usage = asRecord(msg["usage"]);
    if (usage) {
      inputTokens += readNumber(usage, ["input", "inputTokens", "input_tokens"]) ?? 0;
      outputTokens += readNumber(usage, ["output", "outputTokens", "output_tokens"]) ?? 0;
      cacheReadTokens += readNumber(usage, ["cacheRead", "cacheReadTokens"]) ?? 0;
      cacheCreationTokens += readNumber(usage, ["cacheWrite", "cacheCreationTokens"]) ?? 0;
      reasoningTokens += readNumber(usage, ["reasoningTokens", "thinkingTokens"]) ?? 0;
      const costObj = asRecord(usage["cost"]);
      const costTotal = readNumber(costObj, ["total"]);
      if (costTotal !== null) {
        costSum += costTotal;
        hasCost = true;
      }
    }

    const content = msg["content"];
    if (Array.isArray(content)) {
      const msgTexts: string[] = [];
      for (const block of content) {
        const blockObj = asRecord(block);
        if (!blockObj) {
          continue;
        }
        const bType = readString(blockObj, ["type"]);
        if (bType === "toolCall" || bType === "tool_use") {
          toolCallsCount += 1;
          const toolName = readString(blockObj, ["name"]) ?? "";
          if (isSubagentToolName(toolName)) {
            subagentInvocations += 1;
          }
        } else if (bType === "text") {
          const txt = readString(blockObj, ["text"]);
          if (txt !== null) {
            msgTexts.push(txt);
          }
        }
      }
      const joined = msgTexts.join("").trim();
      if (joined.length > 0) {
        lastNonEmptyText = joined;
      }
    }
  }

  return {
    sessionId,
    observedModels: Array.from(models),
    observedEfforts: Array.from(efforts),
    assistantText: lastNonEmptyText,
    turns,
    toolCallsCount,
    subagentInvocations,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheCreationTokens,
    reasoningTokens,
    costUsd: hasCost ? Math.round(costSum * 1_000_000) / 1_000_000 : null,
    avgTtftMs: ttftCount > 0 ? Math.round((ttftSum / ttftCount) * 10) / 10 : null,
    errorText,
  };
}

export const ompHarnessAdapter: HarnessAdapter = {
  kind: "omp",
  async run(req: HarnessRunRequest): Promise<HarnessRunResult> {
    if (req.candidate.harness.kind !== "omp") {
      throw new Error(
        `ompHarnessAdapter received incompatible harness kind: ${req.candidate.harness.kind}`,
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
    const agentDir = join("/tmp", `sbo_${shortHash}`);

    const wallStart = performance.now();
    const proxy = await startGatewayMeterProxy({
      upstreamUrl: cfg.gatewayUrl,
      tokenFile: cfg.gatewayTokenFile,
      wireLogPath,
    });

    try {
      await rm(agentDir, { recursive: true, force: true });
      await mkdir(agentDir, { recursive: true });
      if (req.resume) {
        for (const [store, saved] of SESSION_STORES) {
          await copyIfPresent(join(req.resume.logDir, saved), join(agentDir, store));
        }
      }
      await writeFile(join(agentDir, "models.yml"), buildOmpModelsYaml(proxy.url), "utf8");
      await writeFile(join(agentDir, "config.yml"), buildOmpConfigYaml(cfg), "utf8");

      const startupMs = Math.round(performance.now() - wallStart);
      const promptText = buildOmpPrompt(req.prompt, req.images);
      const cmd = [
        cfg.ompBin,
        "-p",
        "--mode",
        "json",
        "--model",
        cfg.modelId,
        "--thinking",
        cfg.effort,
        "--smol",
        cfg.modelId,
        "--slow",
        cfg.modelId,
        "--plan",
        cfg.modelId,
        "--approval-mode",
        "yolo",
        "--no-judge",
        "--no-spotlight",
        ...(req.resume ? ["--resume", req.resume.sessionId] : []),
        promptText,
      ];

      const proc = Bun.spawn(cmd, {
        cwd: req.cwd,
        env: buildOmpEnv(agentDir),
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      });
      trackChild(proc);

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
      }, Math.max(1, req.timeoutSec) * 1000);

      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]);

      clearTimeout(timeoutTimer);
      if (killTimer !== null) {
        clearTimeout(killTimer);
      }

      await writeFile(stdoutPath, stdout, "utf8");
      await writeFile(stderrPath, stderr, "utf8");

      await proxy.stop();
      const proxySummary = proxy.summary();
      const parsed = parseOmpJsonl(stdout);
      const wallMs = Math.round(performance.now() - wallStart);

      const status: ExecutionStatus = timedOut
        ? "timeout"
        : exitCode === 0 && parsed.errorText === null
          ? "completed"
          : "failed";

      const error =
        status === "timeout"
          ? `omp timed out after ${req.timeoutSec}s`
          : status === "failed"
            ? parsed.errorText ??
              (stderr.trim().length > 0
                ? stderr.trim().slice(0, 500)
                : `omp exited with code ${String(exitCode)}`)
            : null;

      const useProxyTokens = proxySummary.llmCalls > 0;
      const telemetry: HarnessTelemetry = {
        sessionId: parsed.sessionId,
        wallMs,
        startupMs,
        turns: parsed.turns > 0 ? parsed.turns : proxySummary.llmCalls > 0 ? 1 : 0,
        toolCallsCount: parsed.toolCallsCount,
        llmCalls: proxySummary.llmCalls > 0 ? proxySummary.llmCalls : parsed.turns,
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
        costUsd: proxySummary.costUsd ?? parsed.costUsd,
        avgTtftMs: proxySummary.avgTtftMs ?? parsed.avgTtftMs,
        observedModels:
          proxySummary.observedModels.length > 0
            ? proxySummary.observedModels
            : parsed.observedModels.length > 0
              ? parsed.observedModels
              : [cfg.modelId],
        observedEfforts:
          proxySummary.observedEfforts.length > 0
            ? proxySummary.observedEfforts
            : parsed.observedEfforts.length > 0
              ? parsed.observedEfforts
              : [cfg.effort],
        subagentInvocations: parsed.subagentInvocations,
      };

      return {
        runId: req.runId,
        candidateId: req.candidate.id,
        harness: "omp",
        status,
        exitCode,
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
      try {
        await proxy.stop();
      } catch {
      }
      try {
        for (const [store, saved] of SESSION_STORES) {
          await copyIfPresent(join(agentDir, store), join(req.logDir, saved));
        }
        await rm(agentDir, { recursive: true, force: true });
      } catch {
      }
    }
  },
};
