export type DrillKind = "view" | "box" | "theory";

export interface Drill {
  readonly kind: DrillKind;
  readonly diagram: string;
  readonly node: string | null;
}
