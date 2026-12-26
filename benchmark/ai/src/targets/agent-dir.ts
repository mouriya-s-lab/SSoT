import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

const AGENT_ROOT = "/tmp/ssot-bench-agents";

const PROJECT_MARKERS = [".git", "AGENTS.md", "CLAUDE.md", ".claude", ".omp", ".agents"] as const;

export function findEnclosingProject(dir: string): string | null {
  for (let current = dir; ; current = dirname(current)) {
    for (const marker of PROJECT_MARKERS) {
      const candidate = join(current, marker);
      if (existsSync(candidate)) {
        return candidate;
      }
    }
    if (dirname(current) === current) {
      return null;
    }
  }
}

export function agentDir(batchId: string, ...parts: readonly string[]): string {
  const batchRoot = join(AGENT_ROOT, batchId);
  const enclosing = findEnclosingProject(batchRoot);
  if (enclosing !== null) {
    throw new Error(`Agents would load ${enclosing} as their project; ${AGENT_ROOT} must lie outside every project.`);
  }
  return join(batchRoot, ...parts);
}
