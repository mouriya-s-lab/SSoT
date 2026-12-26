import { join } from "node:path";

export { parse as parseYaml } from "../cli/node_modules/yaml/dist/index.js";

export const PACKAGES = join(import.meta.dirname, "..", "cli", "node_modules");
export const QUINT_DIST = join(PACKAGES, "@informalsystems", "quint", "dist", "src");
export const QUINT_COMMAND: readonly string[] = [process.execPath, join(PACKAGES, ".bin", "quint")];
