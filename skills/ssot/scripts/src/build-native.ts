import { readFileSync } from "node:fs";
import { join } from "node:path";
import { suffix } from "bun:ffi";
import { CRATE, placeNative } from "./native";

const built = Bun.spawnSync(["cargo", "build", "--release", "--manifest-path", join(CRATE, "Cargo.toml"), "--target-dir", join(CRATE, "target")], { stdout: "inherit", stderr: "inherit" });
if (built.exitCode !== 0) process.exit(built.exitCode ?? 1);
console.log(placeNative(readFileSync(join(CRATE, "target", "release", `libssot_native.${suffix}`))));
