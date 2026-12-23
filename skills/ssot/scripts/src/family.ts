export type Blocks = readonly number[];

export type Factoring =
  | { readonly kind: "none" }
  | { readonly kind: "undecided"; readonly members: number }
  | { readonly kind: "product"; readonly members: number; readonly choices: readonly (readonly number[])[] }
  | { readonly kind: "incomplete"; readonly members: number; readonly combinations: number; readonly choices: readonly (readonly number[])[] };

interface Dimension {
  readonly index: number;
  readonly blocks: Blocks;
}

const STEP_LIMIT = 20_000;
const SMALLEST_INCOMPLETE = 6;

export function joint(a: Blocks, b: Blocks): Blocks {
  const ids = new Map<number, number>();
  return a.map((block, i) => {
    const pair = block * b.length + b[i]!;
    const id = ids.get(pair) ?? ids.size;
    ids.set(pair, id);
    return id;
  });
}

const trivial = (length: number): Blocks => Array.from({ length }, () => 0);
const jointOf = (dimensions: readonly Dimension[], length: number): Blocks => dimensions.reduce<Blocks>((a, d) => joint(a, d.blocks), trivial(length));
const outcomes = (blocks: Blocks): number => new Set(blocks).size;
const refines = (fine: Blocks, coarse: Blocks): boolean => outcomes(joint(fine, coarse)) === outcomes(fine);
const canonical = (blocks: Blocks): Blocks => joint(blocks, trivial(blocks.length));

function distinct(dimensions: readonly Dimension[]): { readonly members: number; readonly dimensions: readonly Dimension[] } {
  const all = jointOf(dimensions, dimensions[0]!.blocks.length);
  const rows = all.flatMap((block, i) => (all.indexOf(block) === i ? [i] : []));
  return { members: rows.length, dimensions: dimensions.map((d) => ({ index: d.index, blocks: canonical(rows.map((row) => d.blocks[row]!)) })) };
}

const divisor = (a: number, b: number): number => (b === 0 ? a : divisor(b, a % b));

function sharedDivisor(blocks: Blocks): number {
  return [...Map.groupBy(blocks, (b) => b).values()].reduce((d, group) => divisor(d, group.length), 0);
}

class Budget {
  private left = STEP_LIMIT;

  spend(): boolean {
    this.left--;
    return this.left >= 0;
  }

  get spent(): boolean {
    return this.left < 0;
  }
}

function split(dimensions: readonly Dimension[], members: number, budget: Budget): readonly [Blocks, Blocks] | null {
  const candidates = dimensions
    .filter((d) => outcomes(d.blocks) * 2 <= members && sharedDivisor(d.blocks) > 1)
    .map((d) => ({ ...d, size: outcomes(d.blocks), text: d.blocks.join(",") }))
    .sort((a, b) => b.size - a.size || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
  const rest = candidates.map((_, i) => jointOf(candidates.slice(i), members));
  const seen = new Set<string>();
  const search = (at: number, left: Blocks, right: Blocks): readonly [Blocks, Blocks] | null => {
    if (!budget.spend()) return null;
    const combined = joint(left, right);
    const reached = outcomes(combined);
    if (reached === members) return outcomes(left) > 1 && outcomes(right) > 1 ? [left, right] : null;
    if (at === candidates.length || outcomes(joint(combined, rest[at]!)) < members) return null;
    const state = `${at}|${left.join(",")}|${right.join(",")}`;
    if (seen.has(state)) return null;
    seen.add(state);
    const { blocks } = candidates[at]!;
    if (refines(left, blocks) || refines(right, blocks)) return search(at + 1, left, right);
    const crossed = (a: Blocks, b: Blocks): boolean => outcomes(joint(a, b)) === outcomes(a) * outcomes(b);
    const widerLeft = joint(left, blocks), widerRight = joint(right, blocks);
    const found = outcomes(left) > 1 && crossed(left, widerRight) ? search(at + 1, left, widerRight) : null;
    return found
      ?? (crossed(widerLeft, right) ? search(at + 1, widerLeft, right) : null)
      ?? search(at + 1, left, right);
  };
  return search(0, trivial(members), trivial(members));
}

function factors(dimensions: readonly Dimension[], budget: Budget): (readonly number[])[] {
  const here = distinct(dimensions);
  const found = split(here.dimensions, here.members, budget);
  if (found === null) return [dimensions.map((d) => d.index)];
  return found.flatMap((choice) => {
    const kept = new Set(here.dimensions.filter((d) => refines(choice, d.blocks)).map((d) => d.index));
    return factors(dimensions.filter((d) => kept.has(d.index)), budget);
  });
}

function connected(a: Blocks, b: Blocks): number {
  const parent = new Map<string, string>();
  const find = (n: string): string => {
    const up = parent.get(n) ?? n;
    return up === n ? n : find(up);
  };
  for (const [i, x] of a.entries()) parent.set(find(`a${x}`), find(`b${b[i]!}`));
  return new Set([...a.map((x) => find(`a${x}`)), ...b.map((x) => find(`b${x}`))]).size;
}

const crossings = (a: Blocks, b: Blocks): number => outcomes(joint(a, b)) + connected(a, b) - outcomes(a) - outcomes(b);

const meetsTwo = (choice: Blocks, others: Blocks): boolean =>
  [...Map.groupBy(others.map((block, i) => [choice[i]!, block] as const), ([value]) => value).values()].every((met) => new Set(met.map(([, block]) => block)).size > 1);

function incomplete(dimensions: readonly Dimension[]): Factoring {
  const none: Factoring = { kind: "none" };
  const { members, dimensions: rows } = distinct(dimensions);
  if (members < SMALLEST_INCOMPLETE) return none;
  const partial = rows.filter((d) => outcomes(d.blocks) < members);
  const crossing = partial.filter((d) => partial.some((other) => other !== d && crossings(d.blocks, other.blocks) > 0));
  const groups: Dimension[][] = [];
  for (const d of crossing) {
    const mine = groups.filter((g) => g.some((other) => crossings(d.blocks, other.blocks) === 0));
    for (const g of mine) groups.splice(groups.indexOf(g), 1);
    groups.push([...mine.flat(), d]);
  }
  if (groups.length < 2) return none;
  const choices = groups.map((g) => jointOf(g, members));
  const combinations = choices.reduce((n, c) => n * outcomes(c), 1);
  if (outcomes(choices.reduce(joint)) < members || members * 2 <= combinations) return none;
  for (const [i, choice] of choices.entries()) {
    const others = choices.filter((_, j) => j !== i).reduce(joint);
    if (!meetsTwo(choice, others) || crossings(choice, others) <= 0) return none;
  }
  const owned = choices.map((choice) => rows.filter((d) => outcomes(d.blocks) > 1 && refines(choice, d.blocks)).map((d) => d.index));
  return { kind: "incomplete", members, combinations, choices: owned };
}

export function factorFamily(blocks: readonly Blocks[]): Factoring {
  if (blocks.length < 2) return { kind: "none" };
  const dimensions = blocks.map((b, index) => ({ index, blocks: b }));
  const budget = new Budget();
  const choices = factors(dimensions, budget);
  if (choices.length > 1) return { kind: "product", members: distinct(dimensions).members, choices };
  const nearly = incomplete(dimensions);
  return nearly.kind === "none" && budget.spent ? { kind: "undecided", members: distinct(dimensions).members } : nearly;
}
