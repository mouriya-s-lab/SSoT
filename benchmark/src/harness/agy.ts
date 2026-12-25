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

interface ParsedAgyStream {
  readonly sessionId: string | null;
  readonly observedModels: readonly string[];
  readonly observedEfforts: readonly string[];
  readonly assistantText: string;
  readonly resultStatus: string | null;
  readonly resultError: string | null;
  readonly turns: number;
  readonly toolCallsCount: number;
  readonly subagentInvocations: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheCreationTokens: number;
  readonly reasoningTokens: number;
  readonly costUsd: number | null;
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

function buildAgyPrompt(prompt: string, images?: readonly string[]): string {
  if (!images || images.length === 0) {
    return prompt;
  }
  const imageLines = images.map((p) => `- ${p}`).join("\n");
  return `${prompt}\n\nAttached image files (inspect with read_file):\n${imageLines}`;
}

function isSubagentToolName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower === "invoke_subagent" ||
    lower === "subagent" ||
    lower === "agent" ||
    lower.includes("subagent")
  );
}

function parseAgyStreamJson(rawStdout: string): ParsedAgyStream {
  let sessionId: string | null = null;
  const models = new Set<string>();
  const efforts = new Set<string>();
  const textChunks: string[] = [];
  let resultResponse: string | null = null;
  let resultStatus: string | null = null;
  let resultError: string | null = null;
  let turns = 0;
  let toolCallsCount = 0;
  let subagentInvocations = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheCreationTokens = 0;
  let reasoningTokens = 0;
  let costUsd: number | null = null;

  const seenToolKeys = new Set<string>();
  let anonymousToolSeq = 0;

  const recordTool = (name: string, dedupKey: string | null): void => {
    const key = dedupKey ?? `anon-${++anonymousToolSeq}`;
    if (seenToolKeys.has(key)) {
      return;
    }
    seenToolKeys.add(key);
    toolCallsCount += 1;
    if (isSubagentToolName(name)) {
      subagentInvocations += 1;
    }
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

    const type = readString(parsed, ["event", "type"]) ?? "";

    if (type === "init") {
      const initObj = asRecord(parsed["init"]) ?? parsed;
      const cid =
        readString(parsed, ["conversation_id", "session_id", "id"]) ??
        readString(initObj, ["conversation_id", "session_id", "id"]);
      if (cid) {
        sessionId = cid;
      }
      const model =
        readString(initObj, ["model"]) ?? readString(parsed, ["model"]);
      if (model) {
        models.add(model);
      }
      const effort =
        readString(initObj, ["effort"]) ?? readString(parsed, ["effort"]);
      if (effort) {
        efforts.add(effort);
      }
      continue;
    }

    if (type === "step_update") {
      const stepObj =
        asRecord(parsed["step_update"]) ?? asRecord(parsed["step"]) ?? parsed;
      const cid = readString(stepObj, ["conversation_id", "session_id"]);
      if (cid && !sessionId) {
        sessionId = cid;
      }
      const stepIdx = readNumber(stepObj, ["step_index"]) ?? readNumber(parsed, ["step_index"]);
      const stepKey =
        readString(stepObj, ["step_id", "call_id", "id"]) ??
        readString(parsed, ["step_id", "call_id", "id"]) ??
        (stepIdx !== null ? `idx-${String(stepIdx)}` : null);

      const stepType = readString(stepObj, ["step_type"]) ?? "";
      const toolName =
        readString(stepObj, ["tool_name", "tool"]) ??
        readString(parsed, ["tool_name", "tool"]) ??
        readString(asRecord(stepObj["tool_call"]), ["name"]) ??
        readString(asRecord(parsed["tool_call"]), ["name"]) ??
        (stepType.length > 0 &&
        stepType !== "user_input" &&
        stepType !== "agent_response" &&
        stepType !== "thinking" &&
        stepType !== "planner_response"
          ? stepType
          : null);

      if (toolName) {
        recordTool(toolName, stepKey ? `${stepKey}:${toolName}` : null);
      }

      const rawToolCalls = stepObj["tool_calls"] ?? parsed["tool_calls"];
      if (Array.isArray(rawToolCalls)) {
        for (let i = 0; i < rawToolCalls.length; i += 1) {
          const item = asRecord(rawToolCalls[i]);
          const itemName = readString(item, ["name", "tool_name", "tool"]);
          if (itemName) {
            const itemId =
              readString(item, ["id", "call_id"]) ??
              (stepKey ? `${stepKey}:tc:${i}:${itemName}` : null);
            recordTool(itemName, itemId);
          }
        }
      }

      const delta =
        readString(stepObj, ["text_delta", "delta", "text"]) ??
        readString(parsed, ["text_delta", "delta", "text"]);
      if (delta !== null) {
        textChunks.push(delta);
      }
      continue;
    }

    if (type === "result") {
      const resObj = asRecord(parsed["result"]) ?? parsed;
      const cid =
        readString(resObj, ["conversation_id", "session_id"]) ??
        readString(parsed, ["conversation_id", "session_id"]);
      if (cid && !sessionId) {
        sessionId = cid;
      }
      const model = readString(resObj, ["model"]) ?? readString(parsed, ["model"]);
      if (model) {
        models.add(model);
      }
      resultStatus = readString(resObj, ["status"]) ?? readString(parsed, ["status"]);
      resultResponse =
        readString(resObj, ["response", "text", "output"]) ??
        readString(parsed, ["response", "text", "output"]);
      resultError =
        readString(resObj, ["error", "error_message"]) ??
        readString(asRecord(resObj["error"]), ["message"]) ??
        readString(parsed, ["error", "error_message"]) ??
        readString(asRecord(parsed["error"]), ["message"]);

      const numTurns =
        readNumber(resObj, ["num_turns", "turns"]) ??
        readNumber(parsed, ["num_turns", "turns"]);
      if (numTurns !== null) {
        turns = numTurns;
      }

      const usage = asRecord(resObj["usage"]) ?? asRecord(parsed["usage"]);
      if (usage) {
        inputTokens = readNumber(usage, ["input_tokens", "prompt_tokens"]) ?? inputTokens;
        outputTokens = readNumber(usage, ["output_tokens", "completion_tokens"]) ?? outputTokens;
        reasoningTokens =
          readNumber(usage, ["thinking_tokens", "reasoning_tokens"]) ?? reasoningTokens;
        cacheReadTokens =
          readNumber(usage, ["cache_read_tokens", "cache_read_input_tokens"]) ?? cacheReadTokens;
        cacheCreationTokens =
          readNumber(usage, ["cache_creation_tokens", "cache_creation_input_tokens"]) ??
          cacheCreationTokens;
        const parsedCost = readNumber(usage, ["cost_usd", "total_cost_usd"]);
        if (parsedCost !== null) {
          costUsd = parsedCost;
        }
      }
    }
  }

  return {
    sessionId,
    observedModels: Array.from(models),
    observedEfforts: Array.from(efforts),
    assistantText: resultResponse ?? textChunks.join(""),
    resultStatus,
    resultError,
    turns,
    toolCallsCount,
    subagentInvocations,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheCreationTokens,
    reasoningTokens,
    costUsd,
  };
}

export const agyHarnessAdapter: HarnessAdapter = {
  kind: "agy",
  async run(req: HarnessRunRequest): Promise<HarnessRunResult> {
    if (req.candidate.harness.kind !== "agy") {
      throw new Error(
        `agyHarnessAdapter received incompatible harness kind: ${req.candidate.harness.kind}`,
      );
    }
    const cfg = req.candidate.harness;
    await mkdir(req.logDir, { recursive: true });

    const stdoutPath = join(req.logDir, "stdout.jsonl");
    const stderrPath = join(req.logDir, "stderr.log");

    const promptText = buildAgyPrompt(req.prompt, req.images);
    const cmd = [
      cfg.agyBin,
      "-p",
      promptText,
      "--model",
      cfg.modelId,
      "--output-format",
      "stream-json",
      "--dangerously-skip-permissions",
      "--print-timeout",
      `${req.timeoutSec}s`,
    ];

    const wallStart = performance.now();
    const proc = Bun.spawn(cmd, {
      cwd: req.cwd,
      env: process.env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    trackChild(proc);

    let timedOut = false;
    let killTimer: ReturnType<typeof setTimeout> | null = null;
    const safetyTimeoutMs = (Math.max(1, req.timeoutSec) + 30) * 1000;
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
    }, safetyTimeoutMs);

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
    const parsed = parseAgyStreamJson(stdout);
    const normalizedResultStatus = parsed.resultStatus?.toLowerCase() ?? null;

    const status: ExecutionStatus =
      timedOut || normalizedResultStatus === "timeout" || normalizedResultStatus === "timed_out"
        ? "timeout"
        : exitCode === 0 &&
            normalizedResultStatus !== "error" &&
            normalizedResultStatus !== "failed" &&
            parsed.resultError === null
          ? "completed"
          : "failed";

    const error =
      status === "timeout"
        ? `agy timed out after ${req.timeoutSec}s`
        : status === "failed"
          ? parsed.resultError ?? `agy exited with code ${String(exitCode)}`
          : null;

    const telemetry: HarnessTelemetry = {
      sessionId: parsed.sessionId,
      wallMs,
      startupMs: 0,
      turns: parsed.turns,
      toolCallsCount: parsed.toolCallsCount,
      llmCalls: parsed.turns,
      httpErrors: 0,
      inputTokens: parsed.inputTokens,
      outputTokens: parsed.outputTokens,
      cacheReadTokens: parsed.cacheReadTokens,
      cacheCreationTokens: parsed.cacheCreationTokens,
      reasoningTokens: parsed.reasoningTokens,
      costUsd: parsed.costUsd,
      avgTtftMs: null,
      observedModels:
        parsed.observedModels.length > 0 ? parsed.observedModels : [cfg.modelId],
      observedEfforts:
        parsed.observedEfforts.length > 0 ? parsed.observedEfforts : [cfg.effort],
      subagentInvocations: parsed.subagentInvocations,
    };

    return {
      runId: req.runId,
      candidateId: req.candidate.id,
      harness: "agy",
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
