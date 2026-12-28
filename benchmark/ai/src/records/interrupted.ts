import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseClaudeCodeStreamJson } from "../harness/claude-code";
import { parseOmpJsonl } from "../harness/omp";
import { summarizeWireCalls } from "../proxy";
import type { EffortLevel, HarnessKind, HarnessTelemetry, WireCallRecord } from "../types";

export interface InterruptedRun {
  readonly startedAt: string;
  readonly interruptedAt: string;
  readonly telemetry: HarnessTelemetry;
}

interface SessionEntry {
  readonly type?: string;
  readonly timestamp?: string;
  readonly message?: {
    readonly id?: string;
    readonly role?: string;
    readonly usage?: Readonly<Record<string, unknown>>;
  };
}

function readJsonLines<T>(path: string): T[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as T];
      } catch {
        return [];
      }
    });
}

function mainSessionPath(sessionsDir: string): string {
  const found = ["*.jsonl", "*/*.jsonl"].flatMap((glob) => [...new Bun.Glob(glob).scanSync({ cwd: sessionsDir })]);
  const [path] = found;
  if (path === undefined || found.length !== 1) {
    throw new Error(`Expected one main session in ${sessionsDir}, found ${found.length}.`);
  }
  return join(sessionsDir, path);
}

function sumClaudeCodeUsage(sessionsDir: string) {
  const fields = ["input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"] as const;
  const byMessage = new Map<string, number[]>();
  for (const path of new Bun.Glob("**/*.jsonl").scanSync({ cwd: sessionsDir })) {
    for (const { message } of readJsonLines<SessionEntry>(join(sessionsDir, path))) {
      if (message?.role !== "assistant" || !message.id || !message.usage) {
        continue;
      }
      const { usage } = message;
      const earlier = byMessage.get(message.id);
      byMessage.set(
        message.id,
        fields.map((field, i) => Math.max(Number(usage[field] ?? 0), earlier?.[i] ?? 0)),
      );
    }
  }
  const total = (i: number): number => [...byMessage.values()].reduce((sum, values) => sum + (values[i] ?? 0), 0);
  return {
    llmCalls: byMessage.size,
    inputTokens: total(0),
    outputTokens: total(1),
    cacheReadTokens: total(2),
    cacheCreationTokens: total(3),
  };
}

export function recoverInterruptedRun(opts: {
  readonly harness: HarnessKind;
  readonly effort: EffortLevel;
  readonly logDir: string;
}): InterruptedRun {
  const sessionsDir = join(opts.logDir, "native-sessions");
  const entries = readJsonLines<SessionEntry>(mainSessionPath(sessionsDir));
  const times = entries.flatMap((entry) => (entry.timestamp ? [entry.timestamp] : []));
  const startedAt = times[0];
  const interruptedAt = times.at(-1);
  if (startedAt === undefined || interruptedAt === undefined) {
    throw new Error(`The main session in ${sessionsDir} has no timestamps.`);
  }
  const wallMs = Date.parse(interruptedAt) - Date.parse(startedAt);

  switch (opts.harness) {
    case "omp": {
      const parsed = parseOmpJsonl(
        entries
          .map((entry) => JSON.stringify(entry.type === "message" ? { ...entry, type: "message_end" } : entry))
          .join("\n"),
      );
      const wire = summarizeWireCalls(readJsonLines<WireCallRecord>(join(opts.logDir, "wire.jsonl")));
      return {
        startedAt,
        interruptedAt,
        telemetry: {
          ...wire,
          sessionId: parsed.sessionId,
          wallMs,
          startupMs: 0,
          turns: parsed.turns,
          toolCallsCount: parsed.toolCallsCount,
          subagentInvocations: parsed.subagentInvocations,
        },
      };
    }
    case "claude-code": {
      const parsed = parseClaudeCodeStreamJson(readFileSync(join(opts.logDir, "stdout.jsonl"), "utf8"));
      return {
        startedAt,
        interruptedAt,
        telemetry: {
          ...sumClaudeCodeUsage(sessionsDir),
          sessionId: parsed.sessionId,
          wallMs,
          startupMs: 0,
          turns: parsed.turns,
          toolCallsCount: parsed.toolCallsCount,
          httpErrors: 0,
          reasoningTokens: parsed.reasoningTokens,
          costUsd: null,
          avgTtftMs: null,
          observedModels: parsed.observedModels,
          observedEfforts: [opts.effort],
          subagentInvocations: parsed.subagentInvocations,
        },
      };
    }
    case "dim":
    case "autolith":
    case "agy":
      throw new Error(`Recovering an interrupted ${opts.harness} run is not supported.`);
  }
}
