import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { delimiter, join } from "node:path";
import { DATA, vdmClasspath } from "../scripts/src/install";

const PROBE_SOURCE = join(import.meta.dir, "VdmjApi.java");

async function compiledProbeDir(): Promise<string> {
  const classpath = vdmClasspath();
  const hasher = new Bun.CryptoHasher("sha256");
  for (const file of [PROBE_SOURCE, ...classpath.split(delimiter)]) hasher.update(await Bun.file(file).arrayBuffer());
  const root = join(DATA, "vdm-classes");
  const dir = join(root, `api-${hasher.digest("hex")}`);
  if (existsSync(dir)) return dir;
  mkdirSync(root, { recursive: true });
  const build = mkdtempSync(join(root, ".api-build-"));
  try {
    const javac = Bun.spawnSync(["javac", "-cp", classpath, "-d", build, PROBE_SOURCE], { stdout: "pipe", stderr: "pipe" });
    if (javac.exitCode !== 0) throw new Error(`javac 编译 VdmjApi.java 失败（${javac.exitCode}）：${javac.stderr.toString().trim()}`);
    try {
      renameSync(build, dir);
    } catch (e) {
      if (!existsSync(dir)) throw e;
    }
    return dir;
  } finally {
    rmSync(build, { recursive: true, force: true });
  }
}

export interface ApiCheck {
  readonly id: string;
  readonly ok: boolean;
  readonly line: string;
}

interface ProbeCheck {
  readonly id: string;
  readonly ok: boolean;
  readonly detail: string;
}

const APIS = ["ModuleInterpreter", "FlatEnvironment", "TCLocalDefinition", "Value.convertTo", "TokenValue.value", "FunctionValue.measure"] as const;

function probeChecks(value: unknown): readonly ProbeCheck[] {
  if (!Array.isArray(value)) throw new Error("Expected a JSON array from VdmjApi.java");
  const checks: ProbeCheck[] = [];
  for (const item of value as readonly unknown[]) {
    if (typeof item !== "object" || item === null || !("id" in item) || typeof item.id !== "string"
      || !("ok" in item) || typeof item.ok !== "boolean" || !("detail" in item) || typeof item.detail !== "string") {
      throw new Error("Invalid API result from VdmjApi.java");
    }
    checks.push({ id: item.id, ok: item.ok, detail: item.detail });
  }
  if (checks.length !== APIS.length || APIS.some((api) => checks.filter((check) => check.id === api).length !== 1)) {
    throw new Error(`Expected one result for each VDMJ API (${APIS.join(", ")}); got ${checks.map((check) => check.id).join(", ")}`);
  }
  return checks;
}

export async function vdmjApiChecks(): Promise<readonly ApiCheck[]> {
  try {
    const cp = `${await compiledProbeDir()}${delimiter}${vdmClasspath()}`;
    const proc = Bun.spawn(["java", "-XX:+UseSerialGC", "-XX:TieredStopAtLevel=1", "-XX:ActiveProcessorCount=1", "-cp", cp, "VdmjApi"], {
      stdout: "pipe",
      stderr: "pipe",
      timeout: 120_000,
      killSignal: "SIGKILL",
    });
    const [out, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (code !== 0 || proc.signalCode !== null) {
      return [{
        id: "vdmj-api:probe",
        ok: false,
        line: `FAIL VdmjApi.java: ${proc.signalCode === null ? `java exited ${code}` : `java killed by ${proc.signalCode} (120s deadline)`}\n${err.trim()}${out.trim() ? `\n${out.trim()}` : ""}`,
      }];
    }
    let checks: readonly ProbeCheck[];
    try {
      const parsed: unknown = JSON.parse(out);
      checks = probeChecks(parsed);
    } catch (error) {
      throw new Error(`Invalid VdmjApi.java output: ${error instanceof Error ? error.message : String(error)}\n${out.trim()}${err.trim() ? `\n${err.trim()}` : ""}`);
    }
    return checks.map((check) => ({
      id: `vdmj-api:${check.id}`,
      ok: check.ok,
      line: check.ok ? check.detail : `FAIL ${check.id}: ${check.detail}`,
    }));
  } catch (error) {
    return [{ id: "vdmj-api:probe", ok: false, line: `FAIL VdmjApi.java: ${error instanceof Error ? error.message : String(error)}` }];
  }
}
