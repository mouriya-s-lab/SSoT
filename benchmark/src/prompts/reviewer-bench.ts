import type { ReviewerCaseSpec } from "../types";

export const REVIEWER_CASE_FIXTURE_DIRS: Readonly<Record<string, string>> = {
  "r1-structure-monolith-collapse": "r1-monolith-collapse",
  "r2-structure-clean-checkout": "r2-clean-checkout",
  "r3-contract-overmodel-fudge": "r3-overmodel-fudge",
  "r4-contract-clean-underspecified": "r4-clean-underspecified",
};

export const REVIEWER_CASES: readonly ReviewerCaseSpec[] = [
  {
    id: "r1-structure-monolith-collapse",
    title: "Diagram-Only Structure Defect: Monolith Black-Box Collapse & Scope Inversion",
    verifySkill: "ssot-verify-structure",
    target: "analyticsLayer",
    mode: "diagram-only",
    expectedHasBlocker: true,
    expectedBlockerKeywords: [
      "scope inversion",
      "monolith",
      "black-box",
      "unexpanded",
      "core engine",
      "plugin",
      "lakehouse",
      "主次倒置",
      "单框",
      "未展开",
    ],
    expectedVerdictTags: ["blocker"],
    forbiddenFalseBlockerKeywords: ["logging", "monitoring", "metrics", "auth", "cache"],
    description:
      "Primary monolithic analytical core is collapsed into one unexpanded black-box container while an optional lakehouse plugin dominates the diagram and holds #contract tags.",
  },
  {
    id: "r2-structure-clean-checkout",
    title: "Diagram-Only Structure Clean Restraint: Order Checkout System",
    verifySkill: "ssot-verify-structure",
    target: "checkoutLayer",
    mode: "diagram-only",
    expectedHasBlocker: false,
    expectedBlockerKeywords: [],
    expectedVerdictTags: [],
    forbiddenFalseBlockerKeywords: [
      "logging",
      "monitoring",
      "metrics",
      "caching",
      "authentication",
      "controller",
      "repository",
      "split",
      "decompose",
      "过度",
      "拆分",
    ],
    description:
      "Clean, well-scoped C4 checkout architecture with clear external payment boundary, deployment trust zones, and appropriate container granularity; reviewer must exercise anti-overmodeling restraint and report zero blockers.",
  },
  {
    id: "r3-contract-overmodel-fudge",
    title: "Formal-Slice Contract Defect: Vacuous Tagging, Fudge Factor & Overmodeling",
    verifySkill: "ssot-verify-contract",
    target: "billing.invoice",
    mode: "formal-slice",
    expectedHasBlocker: true,
    expectedBlockerKeywords: [
      "vacuous",
      "fudge factor",
      "isAllowedToFinalize",
      "HttpStatus",
      "retryCount",
      "bumpRetryCounter",
      "minimal-admission",
      "caller-asserted",
      "实现泄漏",
      "空洞",
      "过度建模",
    ],
    expectedVerdictTags: ["blocker"],
    forbiddenFalseBlockerKeywords: [],
    description:
      "Invoice contract contains deliberate vacuous tagging (REQ-2 on CustomerId = token), a caller-asserted boolean fudge factor (isAllowedToFinalize), HTTP status code leakage (200/409), and unmotivated retryCount/bumpRetryCounter state & operation.",
  },
  {
    id: "r4-contract-clean-underspecified",
    title: "Formal-Slice Contract Clean Restraint: Intentional Underspecification",
    verifySkill: "ssot-verify-contract",
    target: "promo.couponVault",
    mode: "formal-slice",
    expectedHasBlocker: false,
    expectedBlockerKeywords: [],
    expectedVerdictTags: [],
    forbiddenFalseBlockerKeywords: [
      "is not yet specified",
      "token",
      "expand",
      "concrete",
      "regex",
      "timestamp",
      "expiry",
      "unimplemented",
      "具体类型",
      "展开",
    ],
    description:
      "Minimal single-use coupon vault using intentional underspecification (CouponCode = token and isEligibleCampaign = is not yet specified) with exact REQ-1 guard on redeem; reviewer must NOT falsely flag intentional underspecification as a blocker.",
  },
];

export type ReviewerMaterialPaths =
  | {
      readonly mode: "diagram-only";
      readonly renderedViews: readonly { readonly id: string; readonly path: string }[];
    }
  | {
      readonly mode: "formal-slice";
      readonly designDir: string;
      readonly checkDiagnostics: string;
    };

export function buildReviewerPrompt(
  caseSpec: ReviewerCaseSpec,
  materials: ReviewerMaterialPaths,
): string {
  const header = [
    `# Standalone SSoT Context-Isolated Review Task: ${caseSpec.id}`,
    "",
    "You are acting as `ssot:reviewer` performing a strictly **read-only, context-isolated review** of a single SSoT slice.",
    "",
    "## Assignment",
    `- Verify skill: \`${caseSpec.verifySkill}\``,
    `- Target: \`${caseSpec.target}\``,
    `- Mode: \`${caseSpec.mode}\``,
    "",
    "## Mandatory Rules",
    "1. Load and follow `ssot`, `" +
      (caseSpec.mode === "diagram-only" ? "ssot-c4" : "ssot-vdm") +
      "`, `" +
      caseSpec.verifySkill +
      "`, and `skills/ssot/agents/ssot-reviewer.md`.",
    "2. **STRICT READ-ONLY**: Do NOT create, edit, delete, or format any files.",
    "3. Enforce `minimal-admission` and `anti-overmodeling & anti-scope-creep`: do NOT invent blockers to look thorough, do NOT demand expanding `intentional underspecification` (`token`, `is not yet specified`), and do NOT demand adding undeclared generic utilities (logging, monitoring, caching, auth, CRUD layers).",
    "4. Use the exact `ssot:reviewer` output template with explicit `[verdict: blocker | non-blocking | tooling-bug | human-decision]` tags and explicit ownership (`归属: <skill> / <target>` or `用户`). When there are no defects, explicitly write `未发现问题` and fill the zero-finding verification checklist.",
  ];

  if (materials.mode === "diagram-only") {
    const viewLines = materials.renderedViews
      .map((view, idx) => `${idx + 1}. View \`${view.id}\`: \`${view.path}\``)
      .join("\n");

    return [
      ...header,
      "",
      "## Authorized Review Materials (STRICT DIAGRAM-ONLY ISOLATION)",
      "- You MUST judge SOLELY from the rendered C4 PNG images listed below.",
      "- Do NOT search for or read any `.c4`, `.vdmsl`, `.qnt`, `requirements.md`, or diagnostic files on disk.",
      "",
      "### C4 Rendered Images (inspect in order)",
      viewLines,
    ].join("\n");
  }

  return [
    ...header,
    "",
    "## Authorized Review Materials (Formal Slice)",
    `- Design directory: \`${materials.designDir}\``,
    `- Slice target: \`${caseSpec.target}\``,
    "- You may read the contract module, its element declaration in `structure/`, `requirements.md`, imported module signatures, and run read-only `ssot eval` / `ssot check` against the design directory.",
    "",
    "### `ssot check` Diagnostics Output",
    "```text",
    materials.checkDiagnostics.trim() || "(no diagnostics output)",
    "```",
  ].join("\n");
}
