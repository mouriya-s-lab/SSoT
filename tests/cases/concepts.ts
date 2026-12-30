import type { Edit, Mutation } from "../mutations";

const LEDGER = "contract/shop.ledger.vdmsl";
const API = "contract/shop.api.vdmsl";
const FLOW = "behavior/flow.qnt";

const apiType = (name: string, notes: readonly string[] = [], definition = "token"): readonly Edit[] => [
  { file: API, find: "types struct Reply", replace: `types ${name}; struct Reply` },
  { file: API, find: "  Reply = <Accepted> | <Rejected>;", replace: `${notes.map((n) => `  -- ${n}\n`).join("")}  ${name} = ${definition};\n  Reply = <Accepted> | <Rejected>;` },
];
const ledgerType = (name: string): readonly Edit[] => [
  { file: LEDGER, find: "types struct OrderId", replace: `types ${name}; struct OrderId` },
  { file: LEDGER, find: "OrderId = token;", replace: `OrderId = token;\n  ${name} = token;` },
];
const flowDefs = (text: string): Edit => ({ file: FLOW, find: "pure val ORDERS", replace: `${text}\n  pure val ORDERS` });

const BUYER_RECORDS: Edit = { file: FLOW, find: "action doRecord(o: str,", replace: "action doRecord(o: A::Buyer," };
const SWAP_TICKET = flowDefs("pure def swapTicket(t: A::Ticket): L::Ticket = t");

export const mutations: readonly Mutation[] = [
  {
    id: "concept-homonym", expect: "hint.concept-homonym", description: "same type name declared in two modules without import emits a hint, an imported name does not", regen: true, expectPass: true,
    edits: [...apiType("Ticket"), ...ledgerType("Ticket"), SWAP_TICKET],
    outputIncludes: ["info [vdm/hint.concept-homonym]", "type name Ticket is declared independently in"],
    outputExcludes: ["type name OrderId is declared", "hint.concept-flow", "hint.concept-relation"],
  },
  {
    id: "concept-homonym-same", expect: "hint.struct-unread", description: "@same-as settles a repeated type name and lets behavior pass values between the two", regen: true, expectPass: true,
    edits: [...apiType("Ticket", ["REQ-1: one ticket per order.", "@same-as: shop_ledger`Ticket"]), ...ledgerType("Ticket"), SWAP_TICKET],
    outputExcludes: ["hint.concept-"],
  },
  {
    id: "concept-homonym-alias", expect: "hint.struct-unread", description: "a type defined through the other module's type of the same name is not independent", regen: true, expectPass: true,
    edits: [
      ...apiType("Ticket", [], "shop_ledger`Ticket"), ...ledgerType("Ticket"),
      { file: API, find: "from shop_ledger types OrderId renamed OrderId", replace: "from shop_ledger types OrderId renamed OrderId; Ticket" },
    ],
    outputExcludes: ["hint.concept-"],
  },
  {
    id: "concept-homonym-distinct", expect: "hint.concept-flow", description: "@distinct-from settles a repeated type name and makes passing one as the other a hint", regen: true, expectPass: true,
    edits: [...apiType("Ticket", ["@distinct-from: shop_ledger`Ticket"]), ...ledgerType("Ticket"), SWAP_TICKET],
    outputIncludes: ["info [quint/hint.concept-flow]", "swapTicket (through swapTicket), which are annotated as distinct concepts"],
    outputExcludes: ["hint.concept-homonym", "hint.concept-relation"],
  },
  {
    id: "concept-relation-invalid", expect: "hint.concept-relation", description: "unreadable, dangling, self and misplaced concept relations emit hints", regen: true, expectPass: true,
    edits: [
      ...apiType("Buyer", ["@same-as: OrderId", "@subset-of: shop_ledger`Missing, shop_api`Buyer"]),
      { file: LEDGER, find: "  close(o : OrderId) r : Closed", replace: "  -- @same-as: shop_api`Buyer\n  close(o : OrderId) r : Closed" },
    ],
    outputIncludes: [
      "info [vdm/hint.concept-relation]", "shop_api`Buyer: cannot read '@same-as: OrderId'", "@subset-of names shop_ledger`Missing, but no module declares that type",
      "@subset-of names the type itself", "written above the operation definition",
    ],
  },
  {
    id: "concept-relation-contradiction", expect: "hint.concept-relation", description: "@distinct-from against a type alias emits a contradiction hint", regen: true, expectPass: true,
    edits: apiType("Buyer", ["@distinct-from: shop_ledger`OrderId"], "OrderId"),
    outputIncludes: ["shop_api`Buyer: @distinct-from shop_ledger`OrderId contradicts"],
  },
  {
    id: "concept-flow-unstated", expect: "hint.concept-flow", description: "behavior passing one module's identifier as another module's identifier emits a hint without blocking", regen: true, expectPass: true,
    edits: [...apiType("Buyer"), BUYER_RECORDS],
    outputIncludes: ["info [quint/hint.concept-flow]", "shop_api`Buyer and shop_ledger`OrderId", "L::record", "no relation between the two is stated"],
  },
  {
    id: "concept-flow-subset", expect: "hint.struct-unread", description: "@subset-of permits passing the identifier", regen: true, expectPass: true,
    edits: [...apiType("Buyer", ["@subset-of: shop_ledger`OrderId"]), BUYER_RECORDS],
    outputExcludes: ["hint.concept-"],
  },
  {
    id: "concept-flow-inferred", expect: "hint.concept-flow", description: "identifiers are followed through lambdas, records, let, tuples and match; matching or untyped uses stay silent", regen: true, expectPass: true,
    edits: [...apiType("Buyer"), flowDefs([
      "type Slot = | Taken(A::Buyer) | Free",
      "  pure def viaRecord(bs: Set[A::Buyer], l: L::Ledger): bool = bs.map(b => { who: b }).exists(r => l.closed.contains(r.who))",
      "  pure def viaLet(b: A::Buyer, l: L::Ledger): bool = { val pair = (1, b) pair._2.in(l.entries.keys()) }",
      "  pure def viaMatch(s: Slot, l: L::Ledger): bool = match s { | Taken(b) => l.closed.contains(b) | Free => false }",
      "  pure def owner(b: A::Buyer): A::Buyer = b",
      "  pure def viaCall(o: str, b: A::Buyer, l: L::Ledger): bool = { pure val held: A::Buyer = owner(b) l.closed.contains(held) }",
      "  pure def plain(o: str, l: L::Ledger): bool = l.closed.contains(o)",
      "  pure def right(o: L::OrderId, l: L::Ledger): bool = l.closed.contains(o)",
    ].join("\n"))],
    outputIncludes: ["viaRecord (through contains)", "viaLet (through in)", "viaMatch (through contains)", "viaCall (through contains)"],
    outputExcludes: ["plain (through", "right (through"],
  },
];
