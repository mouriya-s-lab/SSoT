import assert from "node:assert/strict";

export type Verdict = { readonly ok: true; readonly checks: number } | { readonly ok: false; readonly line: string };

export interface VerifyCase {
  readonly id: string;
  readonly passed: (checks: number) => string;
  readonly run: () => Promise<Verdict>;
}

export type Check = (condition: unknown, message: string) => void;

const failure = (error: unknown): Verdict => ({ ok: false, line: error instanceof Error ? error.message : String(error) });

export async function guarded(body: (ok: Check) => Promise<void>): Promise<Verdict> {
  let checks = 0;
  try {
    await body((condition, message) => {
      assert.ok(condition, message);
      checks++;
    });
    return { ok: true, checks };
  } catch (error) {
    return failure(error);
  }
}

export async function counted(body: () => Promise<number>): Promise<Verdict> {
  try {
    return { ok: true, checks: await body() };
  } catch (error) {
    return failure(error);
  }
}
