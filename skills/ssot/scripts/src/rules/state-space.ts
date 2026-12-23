import { type VdmModule, type VdmProject, vdmPosition } from "../compile/vdm";
import { type Diagnostic, type Subject, assertNever, diag } from "../diag";
import { type OwnerSpace, type SpaceFinding, stateSpaces } from "../state-space";

function writersOf(m: VdmModule, owner: OwnerSpace["owner"], fields: readonly string[]): string[] {
  if (owner.category !== "state") return [];
  return m.definitions.flatMap((d) => {
    if (d.category !== "operation" || d.ext === null) return [];
    const written = fields.filter((f) => d.ext!.wr.includes(f)).length;
    return written > 0 && written < fields.length ? [d.name] : [];
  });
}

function ruling(m: VdmModule, { owner }: OwnerSpace, finding: SpaceFinding, subject: Subject): Diagnostic[] {
  const at = vdmPosition(owner.location);
  const name = `${m.name}\`${owner.name}`;
  switch (finding.kind) {
    case "illegal": {
      const total = finding.legal + finding.illegal;
      const where = finding.key.kind === "owner" ? name : `each ${finding.key.name ?? "key"} in ${name}`;
      const writers = writersOf(m, owner, finding.fields);
      const isolation = writers.length === 0 ? "" : `. ${writers.join(", ")} write${writers.length === 1 ? "s" : ""} only some of these fields, so after merging their post must also state what stays unchanged`;
      const text = `${where}: ${finding.fields.join(", ")} are independent fields, but inv allows only ${finding.legal} of their ${total} combinations; rejected for example: ${finding.examples.join("; ")}`;
      if (finding.partition) return [diag("spec.illegal-states", subject, at, `${text}. Both are plain sets, so check whether one map to a union type states the split directly`, "info")];
      return [diag("spec.illegal-states", subject, at, `${text}. These are alternatives of one thing: write one union type with a variant per legal combination${isolation}`, finding.illegal > finding.legal ? "error" : "warning")];
    }
    case "entangled":
      return [diag("spec.illegal-states", subject, at, `${name}: inv ties ${finding.fields.join(", ")} together over ${finding.combinations} combinations, too many to tell which are legal; write one union type with a variant per legal combination`)];
    case "copresent":
      return writersOf(m, owner, finding.fields).length > 0
        ? []
        : [diag("spec.split-record", subject, at, `${name}: ${finding.fields.join(", ")} always hold the same ${finding.key === null ? "" : `${finding.key} `}keys and no operation writes only some of them; merge them into one map to a record`, "warning")];
    case "unrelated":
      return [diag("hint.unstated-relation", subject, at, `${name}: ${finding.groups.map((g) => g.join(" + ")).join(" and ")} are keyed by ${finding.key}, but inv states no relation between them; confirm that they are independent`, "info")];
    case "unjudged":
      return [diag("hint.unjudged-inv", subject, at, `${name}: inv relates ${finding.fields.join(", ")} through a condition this check cannot read, so it does not know which combinations are legal`, "info")];
    default:
      return assertNever(finding);
  }
}

export function stateSpaceRules(project: VdmProject, subjectOf: (module: string) => Subject): Diagnostic[] {
  return project.modules.flatMap((m) => stateSpaces(project, m).flatMap((space) => space.findings.flatMap((f) => ruling(m, space, f, subjectOf(m.name)))));
}
