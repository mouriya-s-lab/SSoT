import { mkdtempSync, rmSync } from "node:fs";
import { assertNever } from "./diag";

export type TempDirOutcome<T> = { readonly kind: "discard"; readonly value: T } | { readonly kind: "retain"; readonly value: T };

export async function withTempDir<T>(prefix: string, body: (dir: string) => Promise<TempDirOutcome<T>>): Promise<T> {
  const dir = mkdtempSync(prefix);
  const remove = () => rmSync(dir, { recursive: true, force: true });
  process.once("exit", remove);
  try {
    const outcome = await body(dir);
    switch (outcome.kind) {
      case "discard":
        remove();
        return outcome.value;
      case "retain":
        return outcome.value;
      default:
        return assertNever(outcome);
    }
  } catch (error) {
    remove();
    throw error;
  } finally {
    process.off("exit", remove);
  }
}
