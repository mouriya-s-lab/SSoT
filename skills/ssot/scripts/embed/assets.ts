import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
export const CRATE = join(ROOT, "native");
export const GENERATED = join(ROOT, "scripts", "generated");
const JAVA = join(ROOT, "scripts", "java");

export function crateTag(): string {
  const hasher = createHash("sha256");
  const sources = readdirSync(join(CRATE, "src")).filter((name) => name.endsWith(".rs")).sort().map((name) => join("src", name));
  for (const file of ["Cargo.toml", "Cargo.lock", ...sources]) hasher.update(`${file}\0`).update(readFileSync(join(CRATE, file)));
  return `native-${hasher.digest("hex").slice(0, 16)}`;
}

export function currentAssets(): string {
  const helpers = readdirSync(JAVA).filter((name) => name.endsWith(".java")).sort().map((name) => ({ name, source: readFileSync(join(JAVA, name), "utf8") }));
  return JSON.stringify({ nativeTag: crateTag(), helpers });
}

export function writeAssets(): void {
  mkdirSync(GENERATED, { recursive: true });
  writeFileSync(join(GENERATED, "assets.json"), currentAssets());
}
