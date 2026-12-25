import { readFileSync } from "node:fs";
import { join } from "node:path";
import { suffix } from "bun:ffi";
import { CRATE, nativeTag, placeNative } from "./native";

const target = Bun.argv[2] ?? null;
const out = join(CRATE, "target");
const tag = nativeTag();
const built = Bun.spawnSync(["cargo", "+stable", "build", "--release", "--manifest-path", join(CRATE, "Cargo.toml"), "--target-dir", out, ...(target === null ? [] : ["--target", target])], { stdout: "inherit", stderr: "inherit" });
if (built.exitCode !== 0) process.exit(built.exitCode ?? 1);
if (nativeTag() !== tag) {
  console.error("编译期间 native 源码有变动，编出的库与源码不一致：重新编译");
  process.exit(1);
}
const arch = target === null ? process.arch : target.startsWith("aarch64-") ? "arm64" : "x64";
console.log(placeNative(readFileSync(join(out, ...(target === null ? [] : [target]), "release", `libssot_native.${suffix}`)), arch));
