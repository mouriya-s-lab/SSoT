import { join } from "node:path";

export { parse as parseYaml } from "../scripts/node_modules/yaml/dist/index.js";

export const PACKAGES = join(import.meta.dirname, "..", "scripts", "node_modules");
export const QUINT_DIST = join(PACKAGES, "@informalsystems", "quint", "dist", "src");
export const QUINT_COMMAND: readonly string[] = [process.execPath, join(PACKAGES, ".bin", "quint")];
