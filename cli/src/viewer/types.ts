import type { Severity } from "../diag";
import type { JsonObject } from "../json";
import type { AccessTable } from "../render/access";
import type { C4NodeKind } from "../render/c4";
import type { CompositionDiagram } from "../render/composition";
import type { LayerTier } from "../render/layers";
import type { Point, Rect } from "../render/route";
import type { TypesDiagram } from "../render/types";
import type { DiagramKind } from "../site";

export type Section = "c4" | "deployment" | "contract" | "wiring";
export type C4LevelTag = "L1" | "L2" | "L3" | "deployment" | "layers" | null;
export type VerificationPosture = "verified" | "violation" | "warning" | "pending" | "none";
export type ExplainStatus = "fresh" | "stale" | "missing" | "orphaned";
export type GherkinStepKeyword = "Given" | "When" | "Then" | "And" | "But";
export type GherkinScenarioKind = "behavior" | "refusal" | "forbidden" | "invariant" | "law" | "witness" | "violation";

export interface WorkbenchGherkinStep {
  readonly keyword: GherkinStepKeyword;
  readonly text: string;
}

export interface WorkbenchGherkinScenario {
  readonly id: string;
  readonly title: string;
  readonly kind: GherkinScenarioKind;
  readonly tags: readonly string[];
  readonly steps: readonly WorkbenchGherkinStep[];
  readonly sourceKeys: readonly string[];
  readonly staleKeys: readonly string[];
  readonly traceDiagramId: string | null;
}

export interface WorkbenchGherkinRule {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly sourceKeys: readonly string[];
  readonly staleKeys: readonly string[];
  readonly scenarios: readonly WorkbenchGherkinScenario[];
}

export interface WorkbenchGherkinFeature {
  readonly source: "authored" | "derived";
  readonly status: ExplainStatus;
  readonly feature: string;
  readonly narrative: string;
  readonly background: readonly WorkbenchGherkinStep[];
  readonly rules: readonly WorkbenchGherkinRule[];
  readonly text: string;
}

export interface VerificationBadge {
  readonly status: VerificationPosture;
  readonly hasOwnContract: boolean;
  readonly contractModule: string | null;
  readonly poTotal: number;
  readonly poProvable: number;
  readonly poMaybe: number;
  readonly poFailed: number;
  readonly poPartial?: number;
  readonly wiringModules: readonly string[];
  readonly wiringPassCount: number;
  readonly wiringViolationCount: number;
  readonly wiringPendingCount: number;
  readonly diagnosticErrorCount: number;
  readonly diagnosticWarningCount: number;
}

export interface SceneTierBand {
  readonly tier: LayerTier;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type ScenePatch = "removed" | "added" | "before" | "after";

export interface SceneFrame {
  readonly id: string;
  readonly hitId: string;
  readonly elementFqn: string | null;
  readonly title: string;
  readonly kind: C4NodeKind;
  readonly kindLabel: string;
  readonly external: boolean;
  readonly technology: string | null;
  readonly tags: readonly string[];
  readonly description: string;
  readonly iconSvg: string | null;
  readonly untrusted: boolean;
  readonly tintIndex: number | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly headerRect: Rect;
  readonly stepUpViewId: string | null;
  readonly drillViewId: string | null;
  readonly patch: ScenePatch | null;
}

export interface SceneGroup {
  readonly id: string;
  readonly name: string;
  readonly parent: string | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly patch: ScenePatch | null;
}

export interface SceneNode {
  readonly id: string;
  readonly hitId: string;
  readonly elementFqn: string | null;
  readonly contractModule: string | null;
  readonly title: string;
  readonly kind: C4NodeKind | LayerTier;
  readonly kindLabel: string;
  readonly external: boolean;
  readonly technology: string | null;
  readonly description: string;
  readonly tags: readonly string[];
  readonly groupName: string | null;
  readonly iconSvg: string | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly drillViewId: string | null;
  readonly primaryOpenId: string | null;
  readonly childCount: number;
  readonly verification: VerificationBadge;
  readonly patch: ScenePatch | null;
}

export type SceneNodeDecor = Omit<SceneNode, "x" | "y" | "width" | "height" | "patch">;
export type SceneFrameDecor = Omit<SceneFrame, "x" | "y" | "width" | "height" | "headerRect" | "patch">;
export type SceneEdgeDecor = Omit<SceneEdge, "index" | "points" | "pathD" | "labelRect" | "labelPin" | "patch">;

export interface LabelPin {
  readonly x: number;
  readonly y: number;
  readonly shareX: number;
  readonly shareY: number;
}

export interface SceneEdge {
  readonly index: number;
  readonly hitId: string;
  readonly source: string;
  readonly target: string;
  readonly label: string | null;
  readonly relationIds: readonly string[];
  readonly isLowerRefinement: boolean;
  readonly points: readonly Point[];
  readonly pathD: string;
  readonly labelRect: Rect | null;
  readonly labelPin: LabelPin;
  readonly dashed: boolean;
  readonly patch: ScenePatch | null;
}

export interface SceneLegendItem {
  readonly id: string;
  readonly category: "kind" | "group" | "tag" | "verification";
  readonly label: string;
  readonly color: string;
  readonly count: number;
  readonly nodeIds: readonly string[];
}

export type SceneLegendEntry = SceneLegendItem;

export interface SpatialScene {
  readonly width: number;
  readonly height: number;
  readonly denseEdges: boolean;
  readonly tierBands: readonly SceneTierBand[];
  readonly frames: readonly SceneFrame[];
  readonly groups: readonly SceneGroup[];
  readonly nodes: readonly SceneNode[];
  readonly edges: readonly SceneEdge[];
  readonly legend: readonly SceneLegendItem[];
}

export interface WorkbenchAppearance {
  readonly viewId: string;
  readonly viewTitle: string;
  readonly viewKind: "view" | "deployment";
  readonly nodeId: string;
  readonly hostTitle: string | null;
  readonly untrusted: boolean;
}

export interface WorkbenchRelation {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly title: string | null;
  readonly description: string;
  readonly kind: string | null;
  readonly tags: readonly string[];
  readonly location: string | null;
}

export interface WorkbenchOwnView {
  readonly id: string;
  readonly title: string;
}

export interface WorkbenchElement {
  readonly fqn: string;
  readonly title: string;
  readonly kind: C4NodeKind;
  readonly kindLabel: string;
  readonly technology: string | null;
  readonly description: string;
  readonly tags: readonly string[];
  readonly group: string | null;
  readonly codeRefs: readonly string[];
  readonly parent: string | null;
  readonly children: readonly string[];
  readonly iconSvg: string | null;
  readonly ownViews: readonly WorkbenchOwnView[];
  readonly homeViewId: string | null;
  readonly appearances: readonly WorkbenchAppearance[];
  readonly directRelationsOut: readonly string[];
  readonly directRelationsIn: readonly string[];
  readonly lowerRelationsOut: readonly string[];
  readonly lowerRelationsIn: readonly string[];
  readonly contractModule: string | null;
  readonly wiringModules: readonly string[];
  readonly reqIds: readonly string[];
  readonly verification: VerificationBadge;
}

export interface WorkbenchPO {
  readonly number: number;
  readonly kind: string;
  readonly name: string;
  readonly status: "proved" | "refuted" | "exhausted" | "vacuous" | "partial" | "notRun";
  readonly location: string | null;
  readonly counterexample: Readonly<Record<string, string>>;
  readonly message: string | null;
}

export interface WorkbenchContractField {
  readonly name: string;
  readonly title: string;
  readonly plainType: string;
  readonly rawType: string;
  readonly description: string;
  readonly explainStatus: ExplainStatus;
}

export interface WorkbenchExampleCoverage {
  readonly incomplete: string | null;
  readonly errored: string | null;
  readonly unrestricted: string;
}

export interface WorkbenchExamplePreview {
  readonly mode: "contract" | "explicit" | "implicit";
  readonly skipped: string | null;
  readonly coverage?: WorkbenchExampleCoverage;
  readonly columns: readonly { readonly id: string; readonly title: string }[];
  readonly allowedCases: readonly {
    readonly whenPlain: string;
    readonly callPlain: string;
    readonly outcomes: readonly {
      readonly resultPlain: string | null;
      readonly diffs: readonly { readonly field: string; readonly before: string; readonly after: string | null; readonly changed: boolean }[];
    }[];
    readonly note: string | null;
  }[];
  readonly refusals: readonly { readonly plainClause: string; readonly rawClause: string; readonly counterexample: string | null }[];
  readonly wrongs: readonly { readonly plainClause: string; readonly rawClause: string; readonly counterexample: string | null }[];
}

export interface WorkbenchContractOp {
  readonly name: string;
  readonly kind: "operation" | "function";
  readonly typeParams?: readonly string[];
  readonly isLaw?: boolean;
  readonly title: string;
  readonly description: string;
  readonly explainStatus: ExplainStatus;
  readonly signaturePlain: string;
  readonly signatureRaw: string;
  readonly reads: readonly { readonly id: string; readonly title: string }[];
  readonly writes: readonly { readonly id: string; readonly title: string }[];
  readonly prePlain: readonly string[];
  readonly preRaw: string | null;
  readonly preSample: { readonly trueCount: number; readonly falseCount: number } | null;
  readonly postPlain: readonly string[];
  readonly postRaw: string | null;
  readonly postSample: { readonly trueCount: number; readonly falseCount: number } | null;
  readonly obligations: readonly WorkbenchPO[];
  readonly examples: WorkbenchExamplePreview | null;
}

export interface WorkbenchContractValue {
  readonly name: string;
  readonly title?: string;
  readonly plainType: string;
  readonly rawType: string;
}

export interface WorkbenchContract {
  readonly kind: "contract" | "theory";
  readonly module: string;
  readonly title: string;
  readonly summary: string;
  readonly blocked: string | null;
  readonly explainStatus: ExplainStatus;
  readonly elementFqn: string | null;
  readonly elementTitle: string;
  readonly homeViewId: string | null;
  readonly tier: LayerTier;
  readonly imports: readonly { readonly module: string; readonly title: string; readonly names: readonly string[]; readonly kind?: "contract" | "theory" }[];
  readonly importedBy: readonly { readonly module: string; readonly title: string; readonly names: readonly string[]; readonly kind?: "contract" | "theory" }[];
  readonly state: {
    readonly name: string;
    readonly title: string;
    readonly description: string;
    readonly explainStatus: ExplainStatus;
    readonly invExplainStatus: ExplainStatus;
    readonly invTitle?: string;
    readonly invDescription?: string;
    readonly fields: readonly WorkbenchContractField[];
    readonly invPlain: readonly string[];
    readonly invRaw: string | null;
    readonly invSample: { readonly trueCount: number; readonly falseCount: number } | null;
    readonly initRaw: string | null;
    readonly obligations: readonly WorkbenchPO[];
    readonly invCounterexamples: readonly { readonly plainClause: string; readonly rawClause: string; readonly counterexample: string | null }[];
  } | null;
  readonly operations: readonly WorkbenchContractOp[];
  readonly values?: readonly WorkbenchContractValue[];
  readonly obligations: readonly WorkbenchPO[];
  readonly types: TypesDiagram;
  readonly access: AccessTable | null;
  readonly rawSummary: string;
  readonly gherkin: WorkbenchGherkinFeature;
}

export interface WorkbenchWiringStep {
  readonly id: string;
  readonly seq: string;
  readonly title: string;
  readonly description: string;
  readonly explainStatus: ExplainStatus;
  readonly track: string;
  readonly isCrash: boolean;
  readonly actorId: string | null;
  readonly actorName: string | null;
  readonly actorElementFqn: string | null;
  readonly calls: readonly {
    readonly kind: "call" | "read";
    readonly contract: string;
    readonly contractTitle: string;
    readonly elementFqn: string | null;
    readonly operations: readonly { readonly id: string; readonly title: string }[];
  }[];
}

export interface WorkbenchTraceStep {
  readonly kind: "initial" | "step" | "restart" | "folded";
  readonly stepNumber: number | null;
  readonly displaySeq: number | null;
  readonly actorLaneId: string | null;
  readonly actorName: string | null;
  readonly actorElementFqn: string | null;
  readonly run: string | null;
  readonly actionId: string | null;
  readonly actionTitle: string | null;
  readonly call: {
    readonly contract: string;
    readonly contractTitle: string;
    readonly elementFqn: string | null;
    readonly operationId: string | null;
    readonly operationTitle: string;
    readonly argsPlain: readonly string[];
    readonly resultPlain: string | null;
  } | null;
  readonly sentMessages: readonly { readonly toLaneId: string; readonly toTitle: string; readonly toElementFqn: string | null; readonly labelPlain: string; readonly stale: string | null }[];
  readonly recvMessages: readonly { readonly fromLaneId: string; readonly fromTitle: string; readonly fromElementFqn: string | null; readonly labelPlain: string; readonly stale: string | null }[];
  readonly restarts: readonly { readonly laneId: string; readonly laneTitle: string; readonly elementFqn: string | null; readonly fromRun: string; readonly toRun: string }[];
  readonly crashNote: string;
  readonly foldedItems: readonly { readonly step: number; readonly actionId: string; readonly actionTitle: string }[];
  readonly cells: readonly { readonly columnId: string; readonly columnTitle: string; readonly valuePlain: string; readonly prevPlain: string | null; readonly changed: boolean }[];
  readonly isFinal: boolean;
}

export interface WorkbenchTrace {
  readonly diagramId: string;
  readonly module: string;
  readonly target: string;
  readonly kind: "violation" | "witness";
  readonly title: string;
  readonly headline: string;
  readonly detail: string;
  readonly question: string | null;
  readonly source: string;
  readonly rawFormula: string | null;
  readonly focus: readonly string[];
  readonly lanes: readonly { readonly id: string; readonly kind: "participant" | "contract"; readonly title: string; readonly sub: string; readonly elementFqn: string | null; readonly contractModule: string | null }[];
  readonly columns: readonly { readonly id: string; readonly title: string }[];
  readonly rows: readonly WorkbenchTraceStep[];
  readonly inFlightAtEnd: readonly { readonly fromTitle: string; readonly toTitle: string; readonly labelPlain: string; readonly stale: string | null }[];
  readonly gherkinScenario?: WorkbenchGherkinScenario | null;
}

export interface WorkbenchWiring {
  readonly module: string;
  readonly title: string;
  readonly concern: readonly string[];
  readonly explainStatus: ExplainStatus;
  readonly simulated: boolean;
  readonly hasViolation: boolean;
  readonly recommendedViewId: string | null;
  readonly participatingFqns: readonly string[];
  readonly contracts: readonly { readonly module: string; readonly title: string; readonly elementFqn: string | null }[];
  readonly participants: readonly { readonly id: string; readonly name: string; readonly crashRestart: boolean; readonly elementFqn: string | null; readonly actions: readonly string[]; readonly explainStatus: ExplainStatus }[];
  readonly tracks: readonly { readonly title: string; readonly steps: readonly WorkbenchWiringStep[] }[];
  readonly crashSteps: readonly WorkbenchWiringStep[];
  readonly safety: readonly { readonly id: string; readonly title: string; readonly description: string; readonly rawFormula: string; readonly status: "passed" | "failed" | "pending"; readonly explainStatus: ExplainStatus; readonly violationDiagramId: string | null }[];
  readonly targets: readonly { readonly id: string; readonly title: string; readonly description: string; readonly rawFormula: string; readonly maxSteps: number | null; readonly status: "reached" | "missed" | "pending"; readonly explainStatus: ExplainStatus; readonly traceDiagramId: string | null }[];
  readonly composition: CompositionDiagram;
  readonly traces: Readonly<Record<string, WorkbenchTrace>>;
  readonly gherkin: WorkbenchGherkinFeature;
}

export interface ExplainCoverageSummary {
  readonly fresh: number;
  readonly stale: number;
  readonly missing: number;
  readonly orphaned: number;
  readonly items: readonly {
    readonly carrier: "vdm" | "quint";
    readonly module: string;
    readonly key: string;
    readonly status: ExplainStatus;
    readonly location: string | null;
    readonly diagramId: string | null;
  }[];
}

export interface WorkbenchModel {
  readonly elements: Readonly<Record<string, WorkbenchElement>>;
  readonly relations: Readonly<Record<string, WorkbenchRelation>>;
  readonly contracts: Readonly<Record<string, WorkbenchContract>>;
  readonly wirings: Readonly<Record<string, WorkbenchWiring>>;
  readonly explain: ExplainCoverageSummary;
}

export interface SerializedDiagnostic {
  readonly severity: Severity;
  readonly rule: string;
  readonly carrier: string;
  readonly subject: string;
  readonly location: string | null;
  readonly message: string;
  readonly diagramId: string | null;
  readonly nodeId: string | null;
  readonly elementFqn: string | null;
}

export interface HitMap {
  readonly nodes: Readonly<Record<string, string>>;
  readonly edges: readonly string[];
}

export interface SerializedDiagram {
  readonly id: string;
  readonly section: Section;
  readonly kind: DiagramKind;
  readonly c4Level: C4LevelTag;
  readonly viewOfFqn: string | null;
  readonly title: string;
  readonly description: string;
  readonly parent: string | null;
  readonly nodes: readonly string[];
  readonly nodeLabels: Readonly<Record<string, string>>;
  readonly edges: readonly { readonly source: string; readonly target: string; readonly label: string | null }[];
  readonly hits: HitMap;
  readonly scene: SpatialScene | null;
}

export interface SerializedSite {
  readonly title: string;
  readonly state: { readonly kind: "ok" | "failed"; readonly diagnostics: number };
  readonly diagnostics: readonly SerializedDiagnostic[];
  readonly sections: readonly { readonly id: Section; readonly name: string }[];
  readonly diagrams: readonly SerializedDiagram[];
  readonly workbench: WorkbenchModel | null;
  readonly patch: PatchState | null;
}

export interface PatchedPage {
  readonly missing: "before" | "after" | null;
  readonly models: {
    readonly before: JsonObject | null;
    readonly after: JsonObject | null;
    readonly both: JsonObject | null;
  } | null;
}

export type PatchState =
  | { readonly kind: "ok"; readonly base: string; readonly head: string; readonly diagrams: Readonly<Record<string, PatchedPage>> }
  | { readonly kind: "stale"; readonly base: string; readonly head: string }
  | { readonly kind: "invalid"; readonly message: string };
