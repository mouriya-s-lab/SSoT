import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  ExecutionStatus,
  HarnessRunRequest,
  HarnessRunResult,
  HarnessTelemetry,
} from "../types";
import type { HarnessAdapter } from "./adapter";
import { trackChild } from "./lifecycle";

export interface ParsedClaudeCodeStream {
  readonly sessionId: string | null;
  readonly observedModels: readonly string[];
  readonly assistantText: string;
  readonly isError: boolean;
  readonly resultSubtype: string | null;
  readonly stopReason: string | null;
  readonly errorText: string | null;
  readonly turns: number;
  readonly llmCalls: number;
  readonly toolCallsCount: number;
  readonly subagentInvocations: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheCreationTokens: number;
  readonly reasoningTokens: number;
  readonly costUsd: number | null;
  readonly avgTtftMs: number | null;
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

function buildClaudePrompt(prompt: string, images?: readonly string[]): string {
  if (!images || images.length === 0) {
    return prompt;
  }
  const imageLines = images.map((p) => `- ${p}`).join("\n");
  return `${prompt}\n\nAttached image files (inspect with Read tool):\n${imageLines}`;
}

function isSubagentToolName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower === "agent" || lower === "task" || lower === "subagent";
}

function buildClaudeCodeEnv(modelId: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) {
      continue;
    }
    if (
      key === "ANTHROPIC_API_KEY" ||
      key === "ANTHROPIC_AUTH_TOKEN" ||
      key === "ANTHROPIC_BASE_URL" ||
      key === "CLAUDECODE"
    ) {
      continue;
    }
    env[key] = value;
  }
  env["CLAUDE_CODE_SUBAGENT_MODEL"] = modelId;
  env["ANTHROPIC_DEFAULT_HAIKU_MODEL"] = modelId;
  env["ANTHROPIC_DEFAULT_SONNET_MODEL"] = modelId;
  env["ANTHROPIC_DEFAULT_OPUS_MODEL"] = modelId;
  env["CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS"] = "0";
  return env;
}

export function parseClaudeCodeStreamJson(rawStdout: string): ParsedClaudeCodeStream {
  let sessionId: string | null = null;
  const models = new Set<string>();
  const messageIds = new Set<string>();
  const assistantTextParts: string[] = [];
  let resultText: string | null = null;
  let isError = false;
  let resultSubtype: string | null = null;
  let stopReason: string | null = null;
  let errorText: string | null = null;
  let turns = 0;
  let toolCallsCount = 0;
  let subagentInvocations = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheCreationTokens = 0;
  let reasoningTokens = 0;
  let costUsd: number | null = null;
  let avgTtftMs: number | null = null;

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

    const sid = readString(parsed, ["session_id", "sessionId"]);
    if (sid && !sessionId) {
      sessionId = sid;
    }

    const type = readString(parsed, ["type"]) ?? "";

    if (type === "system") {
      const m = readString(parsed, ["model"]);
      if (m) {
        models.add(m);
      }
      continue;
    }

    if (type === "assistant") {
      const msg = asRecord(parsed["message"]);
      const messageId = readString(msg, ["id"]);
      if (messageId) {
        messageIds.add(messageId);
      }
      const m = readString(msg, ["model"]);
      if (m) {
        models.add(m);
      }
      const content = msg?.["content"];
      if (Array.isArray(content)) {
        for (const block of content) {
          const blockObj = asRecord(block);
          if (!blockObj) {
            continue;
          }
          const bType = readString(blockObj, ["type"]);
          if (bType === "tool_use") {
            toolCallsCount += 1;
            const toolName = readString(blockObj, ["name"]) ?? "";
            if (isSubagentToolName(toolName)) {
              subagentInvocations += 1;
            }
          } else if (bType === "text") {
            const txt = readString(blockObj, ["text"]);
            if (txt !== null) {
              assistantTextParts.push(txt);
            }
          }
        }
      }
      continue;
    }

    if (type === "result") {
      resultSubtype = readString(parsed, ["subtype"]);
      stopReason = readString(parsed, ["stop_reason"]);
      isError = parsed["is_error"] === true;
      const resStr = readString(parsed, ["result"]);
      if (resStr !== null) {
        resultText = resStr;
      }
      if (isError) {
        const errorsArr = parsed["errors"];
        if (Array.isArray(errorsArr) && errorsArr.length > 0) {
          errorText = errorsArr.map((e) => String(e)).join("; ");
        } else {
          errorText = resStr ?? resultSubtype ?? "claude-code returned error result";
        }
      }
      const numTurns = readNumber(parsed, ["num_turns"]);
      if (numTurns !== null) {
        turns = numTurns;
      }
      const cost = readNumber(parsed, ["total_cost_usd"]);
      if (cost !== null) {
        costUsd = cost;
      }
      const ttft = readNumber(parsed, ["ttft_ms"]);
      if (ttft !== null) {
        avgTtftMs = ttft;
      }
      const usage = asRecord(parsed["usage"]);
      if (usage) {
        inputTokens = readNumber(usage, ["input_tokens"]) ?? inputTokens;
        outputTokens = readNumber(usage, ["output_tokens"]) ?? outputTokens;
        cacheReadTokens =
          readNumber(usage, ["cache_read_input_tokens"]) ?? cacheReadTokens;
        cacheCreationTokens =
          readNumber(usage, ["cache_creation_input_tokens"]) ?? cacheCreationTokens;
        const outputDetails = asRecord(usage["output_tokens_details"]);
        reasoningTokens =
          readNumber(outputDetails, ["thinking_tokens", "reasoning_tokens"]) ??
          reasoningTokens;
      }
      const modelUsage = asRecord(parsed["modelUsage"]);
      if (modelUsage) {
        const perModel = Object.entries(modelUsage);
        for (const [modelKey] of perModel) {
          if (modelKey.length > 0) {
            models.add(modelKey);
          }
        }
        const total = (key: string): number =>
          perModel.reduce((sum, [, value]) => sum + (readNumber(asRecord(value), [key]) ?? 0), 0);
        inputTokens = total("inputTokens");
        outputTokens = total("outputTokens");
        cacheReadTokens = total("cacheReadInputTokens");
        cacheCreationTokens = total("cacheCreationInputTokens");
      }
      const subStats = asRecord(parsed["subagent_stats"]);
      const spawned = readNumber(subStats, ["spawned"]);
      if (spawned !== null && spawned > subagentInvocations) {
        subagentInvocations = spawned;
      }
    }
  }

  return {
    sessionId,
    observedModels: Array.from(models),
    assistantText: resultText ?? assistantTextParts.join(""),
    isError,
    resultSubtype,
    stopReason,
    errorText,
    turns,
    llmCalls: messageIds.size,
    toolCallsCount,
    subagentInvocations,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheCreationTokens,
    reasoningTokens,
    costUsd,
    avgTtftMs,
  };
}

export const claudeCodeHarnessAdapter: HarnessAdapter = {
  kind: "claude-code",
  async run(req: HarnessRunRequest): Promise<HarnessRunResult> {
    if (req.candidate.harness.kind !== "claude-code") {
      throw new Error(
        `claudeCodeHarnessAdapter received incompatible harness kind: ${req.candidate.harness.kind}`,
      );
    }
    const cfg = req.candidate.harness;
    await mkdir(req.logDir, { recursive: true });

    const stdoutPath = join(req.logDir, "stdout.jsonl");
    const stderrPath = join(req.logDir, "stderr.log");

    const promptText = buildClaudePrompt(req.prompt, req.images);
    const cmd = [
      cfg.claudeBin,
      "-p",
      promptText,
      "--model",
      cfg.modelId,
      "--effort",
      cfg.effort,
      "--output-format",
      "stream-json",
      "--verbose",
      "--dangerously-skip-permissions",
    ];

    const wallStart = performance.now();
    const proc = Bun.spawn(cmd, {
      cwd: req.cwd,
      env: buildClaudeCodeEnv(cfg.modelId),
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

    const wallMs = Math.round(performance.now() - wallStart);
    const parsed = parseClaudeCodeStreamJson(stdout);

    const status: ExecutionStatus = timedOut
      ? "timeout"
      : exitCode === 0 && !parsed.isError
        ? "completed"
        : "failed";

    const error =
      status === "timeout"
        ? `claude-code timed out after ${req.timeoutSec}s`
        : status === "failed"
          ? parsed.errorText ??
            (stderr.trim().length > 0
              ? stderr.trim().slice(0, 500)
              : `claude-code exited with code ${String(exitCode)}`)
          : null;

    const telemetry: HarnessTelemetry = {
      sessionId: parsed.sessionId,
      wallMs,
      startupMs: 0,
      turns: parsed.turns,
      toolCallsCount: parsed.toolCallsCount,
      llmCalls: parsed.llmCalls,
      httpErrors: 0,
      inputTokens: parsed.inputTokens,
      outputTokens: parsed.outputTokens,
      cacheReadTokens: parsed.cacheReadTokens,
      cacheCreationTokens: parsed.cacheCreationTokens,
      reasoningTokens: parsed.reasoningTokens,
      costUsd: parsed.costUsd,
      avgTtftMs: parsed.avgTtftMs,
      observedModels: parsed.observedModels,
      observedEfforts: [cfg.effort],
      subagentInvocations: parsed.subagentInvocations,
    };

    return {
      runId: req.runId,
      candidateId: req.candidate.id,
      harness: "claude-code",
      status,
      exitCode,
      error,
      assistantText: parsed.assistantText,
      telemetry,
      logFiles: {
        stdoutPath,
        stderrPath,
        wireLogPath: null,
      },
    };
  },
};
