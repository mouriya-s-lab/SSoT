import type { C4View } from "../compile/likec4";
import { within } from "../model";

export type DrillKind = "view" | "home" | "box" | "theory";

export interface Drill {
  readonly kind: DrillKind;
  readonly diagram: string;
  readonly node: string | null;
}

export const isReference = (view: C4View, fqn: string): boolean =>
  view.type === "element" && view.viewOf !== null && !within(fqn, view.viewOf) && !within(view.viewOf, fqn);
