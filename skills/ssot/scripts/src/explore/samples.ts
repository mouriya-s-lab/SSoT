import { type VdmDefinition, type VdmProject, vdmPosition } from "../compile/vdm";
import { type Diagnostic, type Subject, assertNever, finding } from "../diag";
import { type PredicateSamples, predicateKey } from "./vdm";

function predicatesOf(d: VdmDefinition): readonly string[] {
  switch (d.category) {
    case "type":
    case "state":
      return [`inv_${d.name}`];
    case "operation":
    case "function":
      return [`pre_${d.name}`, `post_${d.name}`];
    case "value":
      return [];
    default:
      return assertNever(d);
  }
}

export function sampleRules(project: VdmProject, samples: PredicateSamples, subjectOf: (module: string) => Subject): Diagnostic[] {
  return project.modules.flatMap((m) => m.definitions.flatMap((d) => predicatesOf(d).flatMap((label) => {
    const sample = samples.get(predicateKey(m.name, label));
    if (sample === undefined || (sample.trueCount !== 0 && sample.falseCount !== 0)) return [];
    return [finding("hint.sampled", subjectOf(m.name), vdmPosition(d.location),
      `${label} evaluated to constant ${sample.falseCount === 0 ? "true" : "false"} across all QuickCheck samples (true=${sample.trueCount}, false=${sample.falseCount}); sampling is not a proof`, "info")];
  })));
}
