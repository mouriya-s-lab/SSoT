import { splitShop } from "./cases/structure";
import type { Edit } from "./mutations";

export interface StatusCase {
  readonly id: string;
  readonly description: string;
  readonly edits: readonly Edit[];
  readonly regen: boolean;
  readonly expect: { readonly skill: string; readonly target: string } | "none";
}

const C4 = "structure/model.c4";
const LEDGER = "contract/shop.ledger.vdmsl";
const missing: Edit = { file: C4, find: "  user = actor 'User'", replace: "  user = actor 'User'\n  audit = system 'Audit' {\n    #contract\n  }" };

export const statusCases: readonly StatusCase[] = [
  { id: "status-none", description: "base has only info diagnostics and no missing #contract modules: frontier is none", edits: [], regen: false, expect: "none" },
  {
    id: "status-error", description: "VDM error routes to contract slice", regen: false,
    edits: [{ file: LEDGER, find: "post entries = entries~ munion {o |-> amount};", replace: "post entries = entries~ munion {o |-> amountX};" }],
    expect: { skill: "ssot-write-contract", target: "shop.ledger" },
  },
  {
    id: "status-error-carrier-order", description: "LikeC4 error takes priority over VDM and Quint errors", regen: false,
    edits: [
      { file: C4, find: "  tag contract\n", replace: "  element database\n  tag contract\n" },
      { file: LEDGER, find: "post entries = entries~ munion {o |-> amount};", replace: "post entries = entries~ munion {o |-> amountX};" },
      { file: "behavior/flow.qnt", find: "  val safety =", replace: "  val invalid: int = false\n  val safety =" },
    ], expect: { skill: "ssot-write-level", target: "index" },
  },
  { id: "status-contract", description: "leaf #contract missing module routes to ssot-write-contract", edits: [missing], regen: true, expect: { skill: "ssot-write-contract", target: "audit" } },
  {
    id: "status-several-views-view", description: "error about one of several views names that view, not the first one", regen: true,
    edits: [splitShop, { file: C4, find: "  view shopOrders of shop {", replace: "  view shopOrders of shop {\n    autoLayout TopBottom" }],
    expect: { skill: "ssot-write-level", target: "shopOrders" },
  },
  {
    id: "status-several-views-element", description: "element error routes to the view that shows the element", regen: true,
    edits: [splitShop, { file: C4, find: "      #business #contract", replace: "      #business #contract #external" }],
    expect: { skill: "ssot-write-level", target: "shopOrders" },
  },
];
