import type { Edit, Mutation } from "../mutations";

const LEDGER = "contract/shop.ledger.vdmsl";
const API = "contract/shop.api.vdmsl";
const FLOW = "behavior/flow.qnt";

interface TypeText {
  readonly name: string;
  readonly notes?: readonly string[];
  readonly definition?: string;
}
const definitions = (types: readonly TypeText[]): string =>
  types.map(({ name, notes = [], definition = "token" }) => `${notes.map((n) => `  -- ${n}\n`).join("")}  ${name} = ${definition};\n`).join("");
const apiTypes = (types: readonly TypeText[]): readonly Edit[] => [
  { file: API, find: "types struct Reply", replace: `types ${types.map((t) => t.name).join("; ")}; struct Reply` },
  { file: API, find: "  Reply = <Accepted> | <Rejected>;", replace: `${definitions(types)}  Reply = <Accepted> | <Rejected>;` },
];
const apiType = (name: string, notes: readonly string[] = [], definition = "token"): readonly Edit[] => apiTypes([{ name, notes, definition }]);
const ledgerType = (name: string, notes: readonly string[] = [], definition = "token"): readonly Edit[] => [
  { file: LEDGER, find: "types struct OrderId", replace: `types ${name}; struct OrderId` },
  { file: LEDGER, find: "OrderId = token;\n", replace: `OrderId = token;\n${definitions([{ name, notes, definition }])}` },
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
    id: "concept-homonym-distinct", expect: "behavior.concept-mix", description: "@distinct-from settles a repeated type name and rejects passing one as the other", regen: true,
    edits: [...apiType("Ticket", ["@distinct-from: shop_ledger`Ticket"]), ...ledgerType("Ticket"), SWAP_TICKET],
    outputIncludes: ["error [quint/behavior.concept-mix]", "swapTicket (through swapTicket), but they are annotated as distinct concepts"],
    outputExcludes: ["hint.concept-", "spec.concept-relation"],
  },
  {
    id: "concept-homonym-siblings", expect: "hint.struct-unread", description: "two aliases that keep the name of the type both are defined from are not independent", regen: true, expectPass: true,
    edits: [
      ...apiType("Ticket", [], "shop_ledger`Ticket"), ...ledgerType("Ticket"),
      { file: API, find: "from shop_ledger types OrderId renamed OrderId", replace: "from shop_ledger types OrderId renamed OrderId; Ticket" },
      SWAP_TICKET, flowDefs("pure def swapBack(t: L::Ticket): A::Ticket = t"),
    ],
    outputExcludes: ["hint.concept-", "spec.concept-relation", "behavior.concept-mix"],
  },
  {
    id: "concept-relation-invalid", expect: "spec.concept-relation", description: "unreadable, dangling, self and misplaced concept relations are rejected", regen: true,
    edits: [
      ...apiType("Buyer", ["@same-as: OrderId", "@subset-of: shop_ledger`Missing, shop_api`Buyer"]),
      { file: LEDGER, find: "  close(o : OrderId) r : Closed", replace: "  -- @same-as: shop_api`Buyer\n  close(o : OrderId) r : Closed" },
    ],
    outputIncludes: [
      "error [vdm/spec.concept-relation]", "shop_api`Buyer: cannot read '@same-as: OrderId'", "@subset-of names shop_ledger`Missing, but no module declares that type",
      "@subset-of names the type itself", "written above the operation definition",
    ],
  },
  {
    id: "concept-relation-contradiction", expect: "spec.concept-relation", description: "@distinct-from against the type an alias is defined from is rejected", regen: true,
    edits: apiType("Buyer", ["@distinct-from: shop_ledger`OrderId"], "OrderId"),
    outputIncludes: ["error [vdm/spec.concept-relation]", "shop_api`Buyer: @distinct-from shop_ledger`OrderId contradicts"],
  },
  {
    id: "concept-relation-same-distinct", expect: "spec.concept-relation", description: "@same-as and @distinct-from on one pair are rejected without repeating the conflict at each use", regen: true,
    edits: [...apiType("Buyer", ["@same-as: shop_ledger`OrderId", "@distinct-from: shop_ledger`OrderId"]), BUYER_RECORDS],
    outputIncludes: ["error [vdm/spec.concept-relation]", "shop_api`Buyer: @distinct-from shop_ledger`OrderId contradicts"],
    outputExcludes: ["behavior.concept-mix"],
  },
  {
    id: "concept-relation-shared-subset", expect: "spec.concept-relation", description: "a type stated as a subset of two distinct concepts is rejected", regen: true,
    edits: [...apiType("Buyer", ["@subset-of: shop_ledger`OrderId, shop_ledger`Client"]), ...ledgerType("Client", ["@distinct-from: shop_ledger`OrderId"])],
    outputIncludes: ["shop_ledger`Client: @distinct-from shop_ledger`OrderId says the two share no value, but shop_api`Buyer is a subset of both"],
  },
  {
    id: "concept-relation-siblings", expect: "hint.concept-flow", description: "aliases of one base type may be distinct from each other, and each passes to and from the base", regen: true, expectPass: true,
    edits: [
      ...apiTypes([{ name: "Buyer", notes: ["@distinct-from: shop_ledger`Seller"], definition: "OrderId" }, { name: "Guest", definition: "OrderId" }]), ...ledgerType("Seller", [], "OrderId"),
      flowDefs([
        "pure def toBase(b: A::Buyer): L::OrderId = b",
        "  pure def fromBase(o: L::OrderId): A::Buyer = o",
        "  pure def across(g: A::Guest): L::Seller = g",
      ].join("\n")),
    ],
    outputIncludes: ["shop_api`Guest and shop_ledger`Seller as the same value in across (through across), but no relation between the two is stated"],
    outputExcludes: ["spec.concept-relation", "behavior.concept-mix", "toBase", "fromBase"],
  },
  {
    id: "concept-relation-mutual-subset", expect: "hint.concept-relation", description: "types that are subsets of each other count as one concept, with a hint to write @same-as", regen: true, expectPass: true,
    edits: [
      ...apiType("Buyer", ["@subset-of: shop_ledger`Client"]), ...ledgerType("Client", ["@subset-of: shop_api`Buyer"]),
      flowDefs("pure def there(b: A::Buyer): L::Client = b\n  pure def back(c: L::Client): A::Buyer = c"),
    ],
    outputIncludes: ["info [vdm/hint.concept-relation]", "shop_api`Buyer and shop_ledger`Client are each a subset of the other"],
    outputExcludes: ["concept-flow", "spec.concept-relation"],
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
    id: "concept-flow-narrows", expect: "hint.concept-flow", description: "a superset passed where its subset is expected emits a hint in either operand order; comparing the two stays silent", regen: true, expectPass: true,
    edits: [...apiType("Paid", ["@subset-of: shop_ledger`OrderId"]), flowDefs([
      "pure def pay(p: A::Paid): bool = true",
      "  pure def narrowCall(o: L::OrderId): bool = pay(o)",
      "  pure def narrowLeft(p: Set[A::Paid], o: Set[L::OrderId]): Set[A::Paid] = p.union(o)",
      "  pure def narrowRight(p: Set[A::Paid], o: Set[L::OrderId]): Set[A::Paid] = o.union(p)",
      "  pure def widen(p: A::Paid): L::OrderId = p",
      "  pure def widenLeft(p: Set[A::Paid], o: Set[L::OrderId]): Set[L::OrderId] = p.union(o)",
      "  pure def widenRight(p: Set[A::Paid], o: Set[L::OrderId]): Set[L::OrderId] = o.union(p)",
      "  pure def common(p: Set[A::Paid], o: Set[L::OrderId]): Set[A::Paid] = o.intersect(p)",
      "  pure def equal(p: A::Paid, o: L::OrderId): bool = o == p",
      "  pure def member(ps: Set[A::Paid], o: L::OrderId): bool = o.in(ps)",
      "  pure def lookup(m: A::Paid -> int, o: L::OrderId): int = m.get(o)",
    ].join("\n"))],
    outputIncludes: ["info [quint/hint.concept-flow]", "passes shop_ledger`OrderId where its subset shop_api`Paid is expected in", "narrowCall (through pay)", "narrowLeft (through narrowLeft)", "narrowRight (through narrowRight)"],
    outputExcludes: ["widen", "common (", "equal (", "member (", "lookup (", "behavior.concept-mix"],
  },
  {
    id: "concept-flow-distinct", expect: "behavior.concept-mix", description: "distinct concepts are rejected when passed, compared, tested for membership or used as a key, also through a superset", regen: true,
    edits: [
      ...apiType("Buyer", ["@subset-of: shop_ledger`Client"]), ...ledgerType("Client", ["@distinct-from: shop_ledger`OrderId"]),
      flowDefs([
        "pure def passed(b: A::Buyer): L::OrderId = b",
        "  pure def equal(b: A::Buyer, o: L::OrderId): bool = b == o",
        "  pure def member(b: A::Buyer, l: L::Ledger): bool = b.in(l.closed)",
        "  pure def lookup(b: A::Buyer, l: L::Ledger): int = l.entries.get(b)",
        "  pure def sameModule(c: L::Client, l: L::Ledger): bool = l.closed.contains(c)",
      ].join("\n")),
    ],
    outputIncludes: ["error [quint/behavior.concept-mix]", "passed (through passed)", "equal (through eq)", "member (through in)", "lookup (through get)", "sameModule (through contains)"],
  },
  {
    id: "concept-flow-distinct-upward", expect: "hint.concept-flow", description: "a superset does not inherit the distinctness of its subset", regen: true, expectPass: true,
    edits: [
      ...apiTypes([{ name: "Buyer" }, { name: "Banned", notes: ["@subset-of: shop_api`Buyer", "@distinct-from: shop_ledger`OrderId"] }]),
      flowDefs("pure def upward(b: A::Buyer): L::OrderId = b"),
    ],
    outputIncludes: ["shop_api`Buyer and shop_ledger`OrderId as the same value in upward (through upward), but no relation between the two is stated"],
    outputExcludes: ["behavior.concept-mix", "spec.concept-relation"],
  },
  {
    id: "concept-flow-merged", expect: "hint.concept-flow", description: "merging distinct concepts emits a hint, a shared superset in the merge settles it, and testing membership in the merge stays silent", regen: true, expectPass: true,
    edits: [
      ...apiTypes([
        { name: "Buyer", notes: ["@subset-of: shop_api`Party", "@distinct-from: shop_ledger`Client"] },
        { name: "Party" },
      ]),
      ...ledgerType("Client", ["@subset-of: shop_api`Party"]),
      flowDefs([
        "pure def both(bs: Set[A::Buyer], cs: Set[L::Client]): Set[A::Party] = bs.union(cs)",
        "  pure def either(b: A::Buyer, c: L::Client, first: bool): A::Party = if (first) b else c",
        "  pure def known(b: A::Buyer, bs: Set[A::Buyer], cs: Set[L::Client]): bool = b.in(cs.union(bs))",
        "  pure def coveredLast(bs: Set[A::Buyer], cs: Set[L::Client], ps: Set[A::Party]): Set[A::Party] = bs.union(cs).union(ps)",
        "  pure def coveredFirst(bs: Set[A::Buyer], cs: Set[L::Client], ps: Set[A::Party]): Set[A::Party] = ps.union(bs).union(cs)",
      ].join("\n")),
    ],
    outputIncludes: ["info [quint/hint.concept-flow]", "flow merges shop_api`Buyer and shop_ledger`Client in both (through union), either (through ite), known (through union), but they are annotated as distinct concepts"],
    outputExcludes: ["behavior.concept-mix", "coveredLast", "coveredFirst"],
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
