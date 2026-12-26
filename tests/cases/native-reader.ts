import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Structure, c4Files, compileLikeC4 } from "../../cli/src/compile/likec4";
import { readC4 } from "../../cli/src/native";
import { scratchDir } from "../git-scratch";
import { type VerifyCase, guarded } from "../verdict";

const SPEC = `specification {
  element actor
  element system
  element container
  element store
  element component
  tag external
  tag contract
  tag business
}
`;
const WORLD = `model {
  user = actor 'User'
  shop = system 'Shop' {
    web = container 'Web' {
      #contract #business
      technology 'HTTP'
      icon tech:go
      page = component 'Page'
      form = component 'Form' { metadata { group 'G' codeRef ['a.ts', 'b.ts'] } }
      page -> form 'opens'
    }
    core = container 'Core' {
      rules = component 'Rules'
      jobs = component 'Jobs' { -> store 'loads' }
      rules -> jobs 'starts'
      rules -> store 'reads'
    }
    store = store 'Store' { technology 'SQL' }
    idle = container 'Idle'
    web -> core 'asks'
    web.form -> core.rules 'submits'
    web.form -> core.rules 'submits again'
  }
  mail = system 'Mail' {
    #external
    out = container 'Outbox' { queue = component 'Queue' }
  }
  user -> shop 'uses'
  user -> shop.web 'clicks'
  user -> shop.web.page 'sees'
  shop.core.jobs -> mail.out.queue 'sends' { description 'mail text' metadata { group 'x' } }
  shop.core -> mail 'sends'
  mail.out -> shop.web 'calls back'
}
`;
const HOSTS = `deployment {
  host east 'East' {
    #external
    description 'East zone'
    host edge 'Edge' { instanceOf shop.web }
    host inner { instanceOf shop.core instanceOf shop.store }
  }
  host west 'West' { instanceOf mail.out }
  host lone { instanceOf mail }
}
`;
const INDEX = "views { view index { include * } }";
const PARTS = "where source.kind is component or target.kind is component";
const view = (body: string): string => `${SPEC}${WORLD}views {\n  view index { include * }\n  ${body}\n}\n`;
const deployed = (rules: string): string => `${SPEC.replace("}\n", "  deploymentNode host\n}\n")}${WORLD}${HOSTS}views {\n  view index { include * }\n  deployment view d { title 'D' ${rules} }\n}\n`;

const SAME: Readonly<Record<string, string>> = {
  hostsAll: deployed("include *"),
  hostsOneTree: deployed("include east.**"),
  hostsTwoTrees: deployed("include east.** include west.**"),
  hostsNoParts: deployed(`include east.** include west.** exclude * -> * ${PARTS}`),
  hostsAllTrees: deployed(`include east.**, west.**, lone.** exclude * -> * ${PARTS}`),
  hostsBothParts: deployed("include east.** include west.** exclude * -> * where source.kind is component and target.kind is component"),
  hostsChildren: deployed("include east.*"),
  hostsNamed: deployed("include east, west"),
  hostsNested: deployed("include east.edge, east.inner, west"),
  hostsInstance: deployed("include east.edge.web, east.inner.core"),
  hostsNoLinks: deployed("include east.** exclude * -> *"),
  hostsEmpty: deployed(""),
  roots: view(""),
  scopeSystem: view("view a of shop { title 'A' include * }"),
  scopeContainer: view("view a of shop.core { include * }"),
  scopeLeaf: view("view a of shop.store { include * }"),
  scopeLoneLeaf: view("view a of shop.idle { include * }"),
  outerPart: view("view a of shop { include *, mail.out }"),
  outerDeep: view("view a of shop.core { include *, mail.out.queue, shop.web }"),
  excludePair: view("view a of shop { include *, mail.out exclude shop.** -> mail.** }"),
  excludeSource: view("view a of shop { include * exclude user -> * }"),
  excludeTarget: view("view a of shop.core { include *, shop.web exclude * -> shop.store }"),
  excludeAll: view("view a of shop { include * exclude * -> * }"),
  excludeThenInclude: view("view a of shop { include * exclude shop.web -> shop.core include mail.out }"),
  excludeSame: view("view a of shop { include * exclude shop.** -> shop.** }"),
  children: view("view a { include shop.* }"),
  descendants: view("view a { include shop.** }"),
  oneNested: view("view a { include shop.web.page, user }"),
  twoNested: view("view a { include shop.web.page, shop.web.form, shop.core.rules }"),
  siblingsKeepParent: view("view a { include shop.web.page, shop.store, mail.out.queue }"),
  parentAndChild: view("view a { include shop, shop.web, shop.web.form, shop.core.rules }"),
  single: view("view a { include shop.idle }"),
  empty: view("view a of shop { title 'Nothing' }"),
  emptyUnscoped: view("view a { title 'Nothing' }"),
  starThenPart: view("view a { include * include shop.web }"),
  partThenStar: view("view a of shop.core { include mail.out include * }"),
  nearestName: `${SPEC}model { a = system 'A' { b = container 'B' { c = component 'C' d = component 'D' c -> d 'x' } c = container 'Other C' b.d -> c 'y' b -> c 'z' } }\nviews { view index { include * } view v of a { include * } view w of a.b { include * } }`,
  marks: `${SPEC}model { /* 注释 */ a = system 'It is' /* two\nlines */ b = system 'B' /* 中 */ a -> b '说' }\n${INDEX}`,
  untitled: `${SPEC}model { a = system b = system { title 'Named' description 'Text' } a -> b b -> a '' }\n${INDEX}`,
};

const BEYOND: Readonly<Record<string, string>> = {
  noIndex: `${SPEC}model { a = system 'A' }\nviews { view v of a { include * } }`,
  nestedShortName: `${SPEC}model { a = system 'A' { b = container 'B' { deep = component 'Deep' } } u = actor 'U' u -> deep 'x' }\n${INDEX}`,
  unknownName: `${SPEC}model { a = system 'A' a -> nobody 'x' }\n${INDEX}`,
  selfRelation: `${SPEC}model { a = system 'A' { b = container 'B' } a -> a.b 'x' }\n${INDEX}`,
  unknownKind: `${SPEC}model { a = thing 'A' }\n${INDEX}`,
  styled: `${SPEC}model { a = system 'A' }\nviews { view index { include * style * { color red } } }`,
  relationTechnology: `${SPEC}model { a = system "It's" b = system 'B' a -> b "says" { technology 'x' } }\n${INDEX}`,
};

function text(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) => (v !== null && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
}

function facts(structure: Structure): ReadonlyMap<string, readonly string[]> {
  const places = new Map(structure.relations.map((r) => [r.id, `${r.source}->${r.target}@${text(r.at)}`]));
  const edges = (list: Structure["views"][number]["edges"]): string[] => list.map((e) => text({ ...e, relations: e.relations.map((r) => places.get(r)).sort() })).sort();
  return new Map<string, readonly string[]>([
    ["elements", [...structure.elements.values()].map(text)],
    ["deployments", [...structure.deployments.values()].map(text)],
    ["relations", structure.relations.map(({ id: _, ...r }) => text(r)).sort()],
    ["codeRefEntries", structure.codeRefEntries.map(text)],
    ["viewBlockRules", structure.viewBlockRules.map(text)],
    ["spec", [text(structure.spec)]],
    ["views", structure.views.map((v) => v.id)],
    ...structure.views.flatMap(({ nodes, edges: lines, deployment, ...rest }): [string, readonly string[]][] => [
      [`${rest.id} fields`, [text(rest)]],
      [`${rest.id} nodes`, [...nodes].sort()],
      [`${rest.id} edges`, edges(lines)],
      [`${rest.id} placements`, (deployment?.placements ?? []).map(text).sort()],
      [`${rest.id} placed edges`, edges(deployment?.edges ?? [])],
    ]),
  ]);
}

async function difference(dir: string): Promise<string | null> {
  const reading = await readC4(c4Files(dir));
  if (reading.kind === "beyond") return `could not read: ${reading.reason}`;
  const compiled = await compileLikeC4(dir);
  if (compiled.kind === "failed") return `LikeC4 failed while native reader accepted: ${compiled.diagnostics[0]?.message}`;
  const [want, got] = [facts(compiled.structure), facts(reading.structure)];
  if (text([...want.keys()]) !== text([...got.keys()])) return `keys differ: LikeC4 ${[...want.keys()].join(", ")}; native reader ${[...got.keys()].join(", ")}`;
  for (const [key, values] of want) {
    const mine = got.get(key) ?? [];
    const at = values.findIndex((v, i) => v !== mine[i]);
    if (at >= 0 || mine.length !== values.length) return `${key} differs: LikeC4 ${values[at] ?? `${values.length} item(s)`}; native reader ${mine[at] ?? `${mine.length} item(s)`}`;
  }
  return null;
}

export const nativeReaderCases: readonly VerifyCase[] = [
  {
    id: "native-reader",
    passed: (checks) => `${checks} native .c4 reader parity with LikeC4 and out-of-scope fallback assertions passed`,
    run: () => guarded(async (ok) => {
      const root = scratchDir("native-reader-");
      const place = (name: string, source: string): string => {
        const dir = join(root, name);
        mkdirSync(dir);
        writeFileSync(join(dir, "model.c4"), source);
        return dir;
      };
      const designs = { example: join(import.meta.dirname, "../../skills/ssot/references/example/design/structure"), base: join(import.meta.dirname, "../base/structure") };
      for (const [name, dir] of [...Object.entries(designs), ...Object.entries(SAME).map(([n, s]) => [n, place(n, s)] as const)]) {
        const wrong = await difference(dir);
        ok(wrong === null, `${name}: ${wrong}`);
      }
      for (const [name, source] of Object.entries(BEYOND)) ok((await readC4(c4Files(place(name, source)))).kind === "beyond", `${name}: should fall back to LikeC4`);
    }),
  },
];
