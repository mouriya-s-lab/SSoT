import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CRATE, crateTag } from "../embed/assets";
import { runShown } from "./proc";
import { placeProgram, programPath } from "./programs";

const target = process.argv[2] ?? null;
const out = join(CRATE, "target");
const tag = crateTag();
const code = runShown(["cargo", "+stable", "build", "--release", "--manifest-path", join(CRATE, "Cargo.toml"), "--target-dir", out, ...(target === null ? [] : ["--target", target])]);
if (code !== 0) process.exit(code);
if (crateTag() !== tag) {
  console.error("native source changed during build; binary does not match source — rebuild");
  process.exit(1);
}
const arch = target === null ? process.arch : target.startsWith("aarch64-") ? "arm64" : "x64";
console.log(placeProgram(programPath("native", tag, `${process.platform}-${arch}`), readFileSync(join(out, ...(target === null ? [] : [target]), "release", "ssot-native"))));
