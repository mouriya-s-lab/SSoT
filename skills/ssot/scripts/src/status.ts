import { basename, dirname } from "node:path";
import type { C4Element, Structure } from "./compile/likec4";
import { type Diagnostic, assertNever, carrierOf } from "./diag";
import { contractElements, contractFileOf } from "./model";
import { reqIdsIn } from "./reqrefs";
import { type Slice, behaviorSlice, contractSlice, elementSlice, levelTarget, relationSlice, requirementSlice, theorySlice, viewSlice } from "./slices";

export interface StatusInput {
  readonly root: string;
  readonly structure: Structure | null;
  readonly diagnostics: readonly Diagnostic[];
  readonly behaviorOf: ReadonlyMap<Diagnostic, string>;
  readonly behaviorModules: readonly string[];
  readonly contractFiles: ReadonlySet<string>;
  readonly exit: 0 | 1 | 3;
  readonly shownPath: (file: string) => string;
}

export type Status =
  | { readonly kind: "frontier"; readonly skill: Slice["skill"]; readonly target: string; readonly reason: string }
  | { readonly kind: "none" }
  | { readonly kind: "incomplete"; readonly reason: string };

const byDepth = (a: C4Element, b: C4Element): number => a.fqn.split(".").length - b.fqn.split(".").length;

function missingContracts(s: Structure, files: ReadonlySet<string>): C4Element[] {
  return contractElements(s).filter((e) => e.children.length === 0 && !files.has(contractFileOf(e.fqn))).sort(byDepth);
}

function fileSlice(root: string, file: string | undefined, dir: string, ext: string): string | null {
  return file !== undefined && dirname(file) === `${root}/${dir}` && file.endsWith(ext) ? basename(file, ext) : null;
}

function errorSlice(i: StatusInput, d: Diagnostic): { readonly tier: number; readonly slice: Slice } {
  const s = i.structure;
  const file = d.at?.file;
  const carrier = carrierOf(d);
  switch (carrier) {
    case "requirement":
      return { tier: -1, slice: requirementSlice(reqIdsIn(d.message)[0] ?? "requirements") };
    case "likec4": {
      const subject = d.subject;
      if (s === null) return { tier: 0, slice: { skill: "ssot-write-level", target: "index" } };
      switch (subject.kind) {
        case "element":
          return {
            tier: 0,
            slice: d.rule === "struct.views" ? { skill: "ssot-write-level", target: levelTarget(s, subject.fqn) } : elementSlice(s, subject.fqn),
          };
        case "elements":
          return { tier: 0, slice: elementSlice(s, subject.fqns[0]!) };
        case "behavior":
          return { tier: 0, slice: behaviorSlice(subject.module) };
        case "theory":
          return { tier: 0, slice: { skill: "ssot-write-level", target: "index" } };
        case "relation":
          return { tier: 0, slice: relationSlice(s, subject.source, subject.target) };
        case "view":
          return { tier: 0, slice: viewSlice(s, subject.id) };
        case "global":
          return { tier: 0, slice: { skill: "ssot-write-level", target: "index" } };
        default:
          return assertNever(subject);
      }
    }
    case "gen":
      return file !== undefined && basename(file) === "structure.json"
        ? { tier: 0, slice: { skill: "ssot-write-level", target: "index" } }
        : { tier: 2, slice: contractSlice("global") };
    case "vdm": {
      const subject = d.subject;
      switch (subject.kind) {
        case "theory":
          return { tier: 1, slice: theorySlice(subject.module) };
        case "element":
          return { tier: 2, slice: contractSlice(subject.fqn) };
        case "elements":
          return { tier: 2, slice: contractSlice(subject.fqns[0]!) };
        case "behavior":
          return { tier: 2, slice: behaviorSlice(subject.module) };
        case "relation":
          return { tier: 2, slice: contractSlice(subject.source) };
        case "view":
        case "global": {
          const theoryMod = fileSlice(i.root, file, "theory", ".vdmsl");
          if (theoryMod !== null) return { tier: 1, slice: theorySlice(theoryMod) };
          return { tier: 2, slice: contractSlice(fileSlice(i.root, file, "contract", ".vdmsl") ?? "global") };
        }
        default:
          return assertNever(subject);
      }
    }
    case "precisification": {
      const [dir, ...rest] = (file === undefined ? "" : i.shownPath(file)).split("/");
      const stem = rest.join("/").split("@")[0]!;
      switch (dir) {
        case "theory":
          return { tier: 1, slice: theorySlice(basename(stem, ".vdmsl")) };
        case "contract":
          return { tier: 2, slice: contractSlice(basename(stem, ".vdmsl")) };
        case "behavior":
          return { tier: 3, slice: behaviorSlice(basename(stem, ".qnt")) };
        default:
          return rest.length === 0 && dir!.split("@")[0] === "requirements"
            ? { tier: -1, slice: requirementSlice("requirements") }
            : { tier: 0, slice: { skill: "ssot-write-level", target: "index" } };
      }
    }
    case "quint": {
      if (d.subject.kind === "behavior") return { tier: 3, slice: behaviorSlice(d.subject.module) };
      const module = i.behaviorOf.get(d) ?? fileSlice(i.root, file, "behavior", ".qnt") ?? (i.behaviorModules.length === 1 ? i.behaviorModules[0]! : "global");
      return { tier: 3, slice: behaviorSlice(module) };
    }
    case "runtime": {
      const theoryMod = fileSlice(i.root, file, "theory", ".vdmsl");
      if (theoryMod !== null) return { tier: 1, slice: theorySlice(theoryMod) };
      const contractMod = fileSlice(i.root, file, "contract", ".vdmsl");
      if (contractMod !== null) return { tier: 2, slice: contractSlice(contractMod) };
      const behaviorMod = i.behaviorOf.get(d) ?? fileSlice(i.root, file, "behavior", ".qnt") ?? (d.subject.kind === "behavior" ? d.subject.module : null);
      if (behaviorMod !== null) return { tier: 3, slice: behaviorSlice(behaviorMod) };
      if (d.subject.kind === "theory") return { tier: 1, slice: theorySlice(d.subject.module) };
      if (d.subject.kind === "element") return { tier: 2, slice: contractSlice(d.subject.fqn) };
      return { tier: 3, slice: behaviorSlice(i.behaviorModules.length === 1 ? i.behaviorModules[0]! : "global") };
    }
    default:
      return assertNever(carrier);
  }
}

function firstLine(text: string): string {
  return text.split("\n")[0]!.trim();
}

export function deriveStatus(i: StatusInput): Status {
  const s = i.structure;
  const missing = s ? missingContracts(s, i.contractFiles) : [];
  const missingSet = new Set(missing.map((e) => e.fqn));
  const errors = i.diagnostics
    .filter((d) => d.severity === "error")
    .filter((d) => !(d.rule === "contract.module" && d.subject.kind === "element" && missingSet.has(d.subject.fqn)))
    .map((d, n) => ({ d, n, ...errorSlice(i, d) }))
    .sort((a, b) => a.tier - b.tier || a.n - b.n);
  const first = errors[0];
  if (first) return { kind: "frontier", ...first.slice, reason: `${first.d.rule}: ${firstLine(first.d.message)}${first.d.at ? ` @ ${i.shownPath(first.d.at.file)}:${first.d.at.line}` : ""}` };
  if (i.exit === 3) {
    const deadlines = i.diagnostics.filter((d) => d.rule === "resource.deadline").map((d) => firstLine(d.message));
    return { kind: "incomplete", reason: `verification exceeded deadline (resource.deadline): ${deadlines.join("; ")}` };
  }
  if (s === null) return { kind: "none" };

  const contract = missing[0];
  if (contract) return { kind: "frontier", ...contractSlice(contract.fqn), reason: `element ${contract.fqn} carries #contract, but contract/${contractFileOf(contract.fqn)} is missing` };

  return { kind: "none" };
}

