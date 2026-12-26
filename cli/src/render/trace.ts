import { assertNever } from "../diag";
import type { ItfState, ItfTrace, ItfValue } from "../itf";
import type { Locale } from "../locale";
import type { Participant } from "../participants";
import type { CompositionDiagram } from "./composition";

export type TraceTarget =
  | { readonly kind: "violation"; readonly falsified: readonly { readonly name: string; readonly comment: readonly string[] }[] }
  | { readonly kind: "witness"; readonly name: string; readonly comment: readonly string[] };

export interface TraceContext {
  readonly locale: Locale;
  readonly module: string;
  readonly participants: readonly Participant[];
  readonly composition: CompositionDiagram;
  readonly params: ReadonlyMap<string, readonly string[]>;
  readonly variants: VariantNames;
  readonly callVar: string | null;
  readonly seed: string;
}

export interface TraceInput extends TraceContext {
  readonly target: TraceTarget;
  readonly columns: readonly string[];
  readonly trace: ItfTrace;
  readonly flow: TraceFlow;
}

export interface TraceLane {
  readonly id: string;
  readonly kind: "participant" | "contract";
  readonly title: string;
  readonly sub: string;
}

export interface TraceCell {
  readonly text: string;
  readonly plainText?: string;
  readonly changed: boolean;
}

export interface TraceCall {
  readonly contract: string;
  readonly operation?: string;
  readonly args?: readonly string[];
  readonly label: string;
  readonly result: string | null;
}

export interface TraceRestart {
  readonly lane: string;
  readonly from: string;
  readonly to: string;
}

export interface TraceCrash {
  readonly cleared: readonly string[];
  readonly reset: readonly string[];
  readonly changed: readonly string[];
  readonly kept: readonly string[];
}

export type TraceRow =
  | { readonly kind: "initial"; readonly cells: readonly TraceCell[] }
  | { readonly kind: "step"; readonly step: number; readonly lane: string; readonly run?: string | null; readonly action: string; readonly call: TraceCall | null; readonly cells: readonly TraceCell[]; readonly final: boolean }
  | { readonly kind: "restart"; readonly step: number; readonly action: string; readonly restarts: readonly TraceRestart[]; readonly crash: TraceCrash; readonly cells: readonly TraceCell[]; readonly final: boolean }
  | { readonly kind: "folded"; readonly steps: readonly number[]; readonly actions: readonly string[] };

export interface TraceMessage {
  readonly from: { readonly lane: string; readonly step: number };
  readonly to: { readonly lane: string; readonly step: number | null };
  readonly label: string;
  readonly stale: string | null;
}

export interface TraceRun {
  readonly lane: string;
  readonly segments: readonly { readonly step: number; readonly label: string }[];
}

export interface TraceDiagram {
  readonly module: string;
  readonly target: string;
  readonly kind: TraceTarget["kind"];
  readonly headline: string;
  readonly detail: readonly string[];
  readonly question: string | null;
  readonly source: string;
  readonly lanes: readonly TraceLane[];
  readonly columns: readonly string[];
  readonly focus: readonly string[];
  readonly rows: readonly TraceRow[];
  readonly messages: readonly TraceMessage[];
  readonly runs: readonly TraceRun[];
}

const isUnit = (v: ItfValue): boolean => v.t === "tup" && v.items.length === 0;
export type VariantNames = ReadonlyMap<string, string>;
const LOCAL_NAMES: VariantNames = new Map();

export function itfText(v: ItfValue, variants: VariantNames): string {
  switch (v.t) {
    case "str": return v.v;
    case "int": return v.v.toString();
    case "bool": return String(v.v);
    case "tup": return `(${v.items.map((x) => itfText(x, variants)).join(", ")})`;
    case "list": return `[${v.items.map((x) => itfText(x, variants)).join(", ")}]`;
    case "set": return v.items.length === 0 ? "∅" : `{${v.items.map((x) => itfText(x, variants)).sort().join(", ")}}`;
    case "map": return v.entries.length === 0 ? "∅" : `{${v.entries.map(([k, x]) => `${itfText(k, variants)}→${itfText(x, variants)}`).sort().join(", ")}}`;
    case "rec": return `{${[...v.fields].map(([k, x]) => `${k}: ${itfText(x, variants)}`).join(", ")}}`;
    case "variant": {
      const name = variants.get(v.tag) ?? v.tag;
      if (isUnit(v.value)) return name;
      if (v.value.t === "variant" || v.value.t === "str" || v.value.t === "int" || v.value.t === "bool") return itfText(v.value, variants);
      return `${name}(${itfText(v.value, variants)})`;
    }
    default: return assertNever(v);
  }
}

interface TraceText {
  readonly empty: string;
  readonly crashGroups: { readonly [G in keyof TraceCrash]: (lines: string) => string };
  readonly crashListJoin: string;
  readonly crashGroupJoin: string;
  readonly staleRun: (sent: string, now: string | null) => string;
  readonly crashLaneSub: (id: string) => string;
  readonly contractLaneSub: string;
  readonly runLabel: (run: string | null) => string;
  readonly violationHeadline: (step: number, names: readonly string[]) => string;
  readonly violationSource: (seed: string) => string;
  readonly witnessHeadline: (step: number, target: string) => string;
  readonly witnessQuestion: string;
  readonly witnessSource: (seed: string, target: string) => string;
}

const TEXT: { readonly [L in Locale]: TraceText } = {
  zh: {
    empty: "空",
    crashGroups: { cleared: (l) => `清空 ${l}`, reset: (l) => `重置 ${l}`, changed: (l) => `改写 ${l}`, kept: (l) => `保留 ${l}` },
    crashListJoin: "、",
    crashGroupJoin: "；",
    staleRun: (sent, now) => `发出该消息的第 ${sent} 次运行已退出（当前为第 ${now} 次运行）`,
    crashLaneSub: (id) => `${id} · 会崩溃重启`,
    contractLaneSub: "业务规则模块",
    runLabel: (run) => `第 ${run} 次运行`,
    violationHeadline: (step, names) => `第 ${step} 步之后，触发业务红线冲突：${names.join("、")}`,
    violationSource: (seed) => `由自动推演复现的首条违规回放路径（随机种子 ${seed}）`,
    witnessHeadline: (step, target) => `第 ${step} 步已复现关键场景「${target}」`,
    witnessQuestion: "这条路径是你预期会发生的吗？走到这里之后系统的处理是你想要的吗？",
    witnessSource: (seed, target) => `由自动推演首次复现「${target}」的场景回放路径（随机种子 ${seed}）`,
  },
  en: {
    empty: "empty",
    crashGroups: { cleared: (l) => `clears ${l}`, reset: (l) => `resets ${l}`, changed: (l) => `rewrites ${l}`, kept: (l) => `keeps ${l}` },
    crashListJoin: ", ",
    crashGroupJoin: "; ",
    staleRun: (sent, now) => `Run #${sent}, which sent this message, has exited (now Run #${now})`,
    crashLaneSub: (id) => `${id} · may crash and restart`,
    contractLaneSub: "Module business rules",
    runLabel: (run) => `Run #${run}`,
    violationHeadline: (step, names) => `After step ${step}, business red-line conflict triggered: ${names.join(", ")}`,
    violationSource: (seed) => `First violation replay path reproduced automatically (seed ${seed})`,
    witnessHeadline: (step, target) => `Key scenario “${target}” reproduced at step ${step}`,
    witnessQuestion: "Is this a path you expect to happen? Is what the system does from here what you want?",
    witnessSource: (seed, target) => `First scenario replay path reproducing “${target}” automatically (seed ${seed})`,
  },
};

export function traceCrashText(locale: Locale, crash: TraceCrash, title: (line: string) => string): string {
  const t = TEXT[locale];
  const groups: readonly (keyof TraceCrash)[] = ["cleared", "reset", "changed", "kept"];
  return groups.flatMap((g) => crash[g].length === 0 ? [] : [t.crashGroups[g](crash[g].map(title).join(t.crashListJoin))]).join(t.crashGroupJoin);
}

export function traceValueText(locale: Locale, text: string, quotes: ReadonlyMap<string, string>): string {
  const empty = TEXT[locale].empty;
  if (text === "∅" || text === "—") return empty;
  let out = text.replaceAll("∅", empty).replaceAll("↦", "→").replace(/\s*→\s*/g, " → ");
  for (const [k, v] of quotes) out = out.replace(new RegExp(`\\b${k}\\b`, "g"), v);
  return out;
}

export function traceCellText(locale: Locale, text: string, quotes: ReadonlyMap<string, string>): string {
  return traceValueText(locale, text.startsWith("{") && text.endsWith("}") ? text.slice(1, -1) : text, quotes);
}

function atoms(v: ItfValue, out: Set<string>): Set<string> {
  switch (v.t) {
    case "str": if (v.v !== "") out.add(v.v); return out;
    case "int": case "bool": return out;
    case "tup": case "list": case "set": v.items.forEach((x) => atoms(x, out)); return out;
    case "map": v.entries.forEach(([k, x]) => { atoms(k, out); atoms(x, out); }); return out;
    case "rec": v.fields.forEach((x) => atoms(x, out)); return out;
    case "variant": return atoms(v.value, out);
    default: return assertNever(v);
  }
}

interface Element {
  readonly key: string;
  readonly label: string;
  readonly value: ItfValue;
}

function elements(v: ItfValue | undefined, variants: VariantNames): Element[] | null {
  if (v === undefined) return null;
  switch (v.t) {
    case "set": return v.items.map((x) => ({ key: itfText(x, variants), label: itfText(x, variants), value: x }));
    case "map": return v.entries.map(([k, x]) => ({ key: itfText(k, variants), label: `${itfText(k, variants)}→${itfText(x, variants)}`, value: { t: "tup", items: [k, x] } }));
    default: return null;
  }
}

export function columnVariable(column: string): string {
  const dot = column.indexOf(".");
  return dot < 0 ? column : column.slice(0, dot);
}

function columnValue(state: ItfState, column: string): ItfValue | undefined {
  const name = columnVariable(column);
  const value = state.vars.get(name);
  if (name === column || value === undefined) return value;
  if (value.t !== "rec") throw new Error(`${name} in trace is not a record; cannot read ${column}`);
  return value.fields.get(column.slice(name.length + 1));
}

function channels(state: ItfState, name: string, variants: VariantNames): Map<string, Element[]> {
  const value = state.vars.get(name), out = new Map<string, Element[]>();
  const direct = elements(value, variants);
  if (direct !== null) out.set(name, direct);
  else if (value?.t === "rec") for (const [field, x] of value.fields) { const e = elements(x, variants); if (e !== null) out.set(`${name}.${field}`, e); }
  return out;
}

interface Pending {
  readonly lane: string;
  readonly step: number;
  readonly run: string | null;
  readonly element: Element;
  readonly channel: string;
}

interface Delivery {
  readonly via: "taken" | "read";
  readonly put: Pending;
  readonly step: number;
  readonly receiver: string;
}

type Routes = Map<string, Set<string>>;

function addRoutes(routes: Routes, delivered: readonly Delivery[]): void {
  for (const d of delivered) {
    if (d.via === "read") continue;
    const key = `${d.put.channel}\u0000${d.put.lane}`;
    (routes.get(key) ?? routes.set(key, new Set()).get(key)!).add(d.receiver);
  }
}

export interface TraceFlow {
  readonly namesOf: (variable: string) => VariantNames;
  readonly resolveAction: (state: ItfState) => string | null;
  readonly actor: ReadonlyMap<string, Participant>;
  readonly runVars: ReadonlyMap<string, string>;
  readonly restartActions: ReadonlySet<string>;
  readonly callAtomsIn: (states: readonly ItfState[], k: number) => Set<string>;
  readonly restartsIn: (states: readonly ItfState[], k: number) => TraceRestart[];
  readonly follow: (states: readonly ItfState[]) => { readonly delivered: readonly Delivery[]; readonly open: readonly Pending[] };
  readonly routes: ReadonlyMap<string, ReadonlySet<string>>;
}

export function traceFlow(input: TraceContext, corpus: Iterable<ItfTrace>): TraceFlow {
  const { participants, composition, variants } = input;
  const contractTyped = new Set(composition.contractTypedVars);
  const namesOf = (variable: string): VariantNames => contractTyped.has(variable) ? variants : LOCAL_NAMES;
  const stepNodes = composition.nodes.filter((node) => node.kind === "step");
  const resolveAction = (state: ItfState) =>
    state.action === "step" && stepNodes.length === 1 ? stepNodes[0]!.id : state.action;
  const actor = new Map(participants.flatMap((p) => p.actions.map((a) => [a, p] as const)));
  const runVars = new Map(participants.flatMap((p) => p.run === null ? [] : [[p.id, p.run] as const]));
  const restartActions = new Set(composition.edges.flatMap((e) => (e.kind === "put" || e.kind === "update") && [...runVars.values()].includes(e.wire) ? [e.step] : []));
  const touch = new Map<string, Set<string>>();
  for (const e of composition.edges) {
    if (e.kind !== "put" && e.kind !== "update" && e.kind !== "take") continue;
    if (restartActions.has(e.step) || [...runVars.values()].includes(e.wire) || e.wire === input.callVar) continue;
    const p = actor.get(e.step);
    if (p !== undefined) (touch.get(e.wire) ?? touch.set(e.wire, new Set()).get(e.wire)!).add(p.id);
  }
  const sharedVars = [...touch].filter(([, ps]) => ps.size >= 2).map(([wire]) => wire).sort();
  const readers = new Map<string, Set<string>>();
  for (const e of composition.edges) if (e.kind === "take" && sharedVars.includes(e.wire)) (readers.get(e.wire) ?? readers.set(e.wire, new Set()).get(e.wire)!).add(e.step);
  const callAtomsIn = (s: readonly ItfState[], k: number): Set<string> => {
    const v = input.callVar === null ? undefined : s[k]!.vars.get(input.callVar);
    return v === undefined ? new Set() : atoms(v, new Set());
  };
  const effectAtoms = (s: readonly ItfState[], k: number): Set<string> => {
    const out = callAtomsIn(s, k);
    for (const name of s[k]!.vars.keys()) {
      if (name === input.callVar) continue;
      const before = channels(s[k - 1]!, name, LOCAL_NAMES), after = channels(s[k]!, name, LOCAL_NAMES);
      for (const [channel, now] of after) {
        const was = before.get(channel) ?? [];
        const nowKeys = new Set(now.map((e) => e.label)), wasKeys = new Set(was.map((e) => e.label));
        for (const e of [...now.filter((x) => !wasKeys.has(x.label)), ...was.filter((x) => !nowKeys.has(x.label))]) atoms(e.value, out);
      }
    }
    return out;
  };

  const restartsIn = (s: readonly ItfState[], k: number): TraceRestart[] => participants.flatMap((p) => {
    if (p.run === null) return [];
    const names = namesOf(p.run);
    const from = itfText(s[k - 1]!.vars.get(p.run) ?? { t: "str", v: "?" }, names), to = itfText(s[k]!.vars.get(p.run) ?? { t: "str", v: "?" }, names);
    return from === to ? [] : [{ lane: p.id, from, to }];
  });

  const follow = (s: readonly ItfState[]): { readonly delivered: readonly Delivery[]; readonly open: readonly Pending[] } => {
    const pending = new Map<string, Map<string, Pending>>();
    const delivered: Delivery[] = [];
    const read = new Set<Pending>();
    for (let k = 1; k < s.length; k++) {
      const action = resolveAction(s[k]!) ?? "?";
      const p = actor.get(action);
      const restarting = restartsIn(s, k).length > 0 || restartActions.has(action);
      const reader = p !== undefined && !restarting && [...readers.values()].some((steps) => steps.has(action)) ? { lane: p.id, atoms: effectAtoms(s, k) } : null;
      for (const name of sharedVars) {
        const before = channels(s[k - 1]!, name, namesOf(name)), after = channels(s[k]!, name, namesOf(name));
        for (const [channel, now] of after) {
          const was = before.get(channel) ?? [];
          const open = pending.get(channel) ?? pending.set(channel, new Map()).get(channel)!;
          const nowKeys = new Set(now.map((e) => e.key)), wasKeys = new Set(was.map((e) => e.key));
          for (const e of was) {
            if (nowKeys.has(e.key)) continue;
            const put = open.get(e.key);
            open.delete(e.key);
            if (put !== undefined && !restarting && p !== undefined && p.id !== put.lane) delivered.push({ via: "taken", put, step: k, receiver: p.id });
          }
          for (const e of now) {
            if (wasKeys.has(e.key) || restarting || p === undefined) continue;
            open.set(e.key, { lane: p.id, step: k, run: p.run === null ? null : itfText(s[k]!.vars.get(p.run) ?? { t: "str", v: "?" }, namesOf(p.run)), element: e, channel });
          }
          if (reader === null || !readers.get(name)?.has(action)) continue;
          for (const put of open.values()) {
            if (read.has(put) || put.lane === reader.lane || ![...atoms(put.element.value, new Set())].some((x) => reader.atoms.has(x))) continue;
            read.add(put);
            delivered.push({ via: "read", put, step: k, receiver: reader.lane });
          }
        }
      }
    }
    return { delivered, open: [...pending.values()].flatMap((m) => [...m.values()]) };
  };
  const routes: Routes = new Map();
  for (const t of corpus) addRoutes(routes, follow(t.states).delivered);
  return { namesOf, resolveAction, actor, runVars, restartActions, callAtomsIn, restartsIn, follow, routes };
}

export function projectTrace(input: TraceInput): TraceDiagram {
  const { trace, participants, composition, variants } = input;
  const { namesOf, resolveAction, actor, runVars, restartActions, callAtomsIn, restartsIn, follow } = input.flow;
  const t = TEXT[input.locale];
  const states = trace.states;
  const last = states.length - 1;
  if (last < 1) throw new Error(`trace for ${input.module} has no steps`);
  const runOf = (p: Participant, k: number): string | null => p.run === null ? null : itfText(states[k]!.vars.get(p.run) ?? { t: "str", v: "?" }, namesOf(p.run));
  const restarts = (k: number): TraceRestart[] => restartsIn(states, k);
  const staleAt = (put: Pending, k: number): string | null => {
    const sender = participants.find((x) => x.id === put.lane)!;
    const now = runOf(sender, k);
    return put.run !== null && now !== put.run ? t.staleRun(put.run, now) : null;
  };
  const followed = follow(states);
  const routes: Routes = new Map([...input.flow.routes].map(([key, receivers]) => [key, new Set(receivers)]));
  addRoutes(routes, followed.delivered);
  const found: (TraceMessage & { readonly via: Delivery["via"]; readonly keys: ReadonlySet<string> })[] = [
    ...followed.delivered.map((d) => ({
      via: d.via,
      from: { lane: d.put.lane, step: d.put.step },
      to: { lane: d.receiver, step: d.step },
      label: `${d.put.channel} ${d.put.element.label}`,
      stale: staleAt(d.put, d.step),
      keys: atoms(d.put.element.value, new Set()),
    })),
    ...followed.open.flatMap((put) => {
      const receivers = [...(routes.get(`${put.channel}\u0000${put.lane}`) ?? [])];
      return receivers.length !== 1 ? [] : [{
        via: "taken" as const,
        from: { lane: put.lane, step: put.step },
        to: { lane: receivers[0]!, step: null },
        label: `${put.channel} ${put.element.label}`,
        stale: staleAt(put, last),
        keys: atoms(put.element.value, new Set()),
      }];
    }),
  ];

  const cellsAt = (k: number): TraceCell[] => input.columns.map((c) => {
    const names = namesOf(columnVariable(c));
    const now = columnValue(states[k]!, c);
    const text = now === undefined ? "—" : itfText(now, names);
    return { text, changed: k > 0 && text !== (columnValue(states[k - 1]!, c) === undefined ? "—" : itfText(columnValue(states[k - 1]!, c)!, names)) };
  });

  const focus = new Set<string>();
  const finalCall = input.callVar === null ? undefined : states[last]!.vars.get(input.callVar);
  if (finalCall !== undefined) atoms(finalCall, focus);
  for (const c of input.columns) {
    const names = namesOf(columnVariable(c));
    const before = columnValue(states[last - 1]!, c), after = columnValue(states[last]!, c);
    const b = elements(before, names), a = elements(after, names);
    if (b !== null && a !== null) {
      const bk = new Set(b.map((e) => e.key)), ak = new Set(a.map((e) => e.key));
      for (const e of [...a.filter((x) => !bk.has(x.key)), ...b.filter((x) => !ak.has(x.key))]) atoms(e.value, focus);
    } else if (after !== undefined && (before === undefined || itfText(before, names) !== itfText(after, names))) atoms(after, focus);
  }
  for (const c of input.columns) {
    for (const e of elements(columnValue(states[last]!, c), namesOf(columnVariable(c))) ?? []) {
      const own = atoms(e.value, new Set());
      if ([...own].some((x) => focus.has(x))) own.forEach((x) => focus.add(x));
    }
  }
  const touchesFocus = (keys: ReadonlySet<string>): boolean => focus.size === 0 || [...keys].some((x) => focus.has(x));
  const changing = new Set(states.flatMap((_, k) => k > 0 && cellsAt(k).some((c) => c.changed) ? [k] : []));
  const relevant = (m: (typeof found)[number]): boolean =>
    touchesFocus(m.keys) || changing.has(m.from.step) || (m.to.step !== null && changing.has(m.to.step));
  const kept = new Set(found.filter(relevant));

  const callOf = (k: number): TraceCall | null => {
    const v = input.callVar === null ? undefined : states[k]!.vars.get(input.callVar);
    if (v === undefined || v.t !== "variant" || v.tag === "NoCall" || v.value.t !== "variant") return null;
    const contract = v.tag, op = v.value.tag, payload = v.value.value;
    const fields = payload.t === "rec" ? payload.fields : new Map<string, ItfValue>();
    const order = input.params.get(`${contract}.${op}`) ?? [...fields.keys()].filter((f) => f !== "result");
    const result = fields.get("result");
    const args = order.map((f) => fields.has(f) ? itfText(fields.get(f)!, variants) : "?");
    return { contract, operation: op, args, label: `${op}(${args.join(", ")})`, result: result === undefined ? null : itfText(result, variants) };
  };

  if (focus.size > 0 && input.callVar !== null) {
    let grew = true;
    while (grew) {
      grew = false;
      for (let k = last; k >= 1; k--) {
        const own = callAtomsIn(states, k);
        if (own.size > 0 && [...own].some((x) => focus.has(x))) {
          for (const x of own) {
            if (!focus.has(x)) {
              focus.add(x);
              grew = true;
            }
          }
        }
      }
    }
  }

  const shown = new Set<number>();
  for (let k = 1; k <= last; k++) {
    if (k === last || focus.size === 0 || restarts(k).length > 0 || changing.has(k) || (callOf(k) !== null && [...callAtomsIn(states, k)].some((x) => focus.has(x)))) shown.add(k);
  }
  for (const m of kept) {
    shown.add(m.from.step);
    if (m.to.step !== null) shown.add(m.to.step);
  }
  let closing = true;
  while (closing) {
    closing = false;
    for (const m of found) {
      if (kept.has(m) || m.to.step === null || !shown.has(m.to.step)) continue;
      kept.add(m);
      shown.add(m.from.step);
      closing = true;
    }
  }
  const byRoute = new Map<string, (typeof found)[number]>();
  for (const m of found.filter((x) => kept.has(x) && x.via === "taken")) {
    const key = `${m.from.lane}\u0000${m.from.step}\u0000${m.to.lane}\u0000${m.to.step}`;
    const prior = byRoute.get(key);
    if (prior === undefined || m.label.length > prior.label.length) byRoute.set(key, m);
  }
  const messages = [...byRoute.values()];

  const lines = [...states[0]!.vars.keys()].filter((name) => name !== input.callVar && ![...runVars.values()].includes(name)).sort();
  const crashAt = (k: number, action: string): TraceCrash => {
    const writes = new Map(composition.edges.flatMap((e) => (e.kind === "put" || e.kind === "update") && e.step === action ? [[e.wire, e.kind] as const] : []));
    const crash: { cleared: string[]; reset: string[]; changed: string[]; kept: string[] } = { cleared: [], reset: [], changed: [], kept: [] };
    for (const line of lines) {
      const before = states[k - 1]!.vars.get(line), after = states[k]!.vars.get(line);
      const same = (before === undefined ? "—" : itfText(before, LOCAL_NAMES)) === (after === undefined ? "—" : itfText(after, LOCAL_NAMES));
      if (writes.get(line) === "put") (elements(after, LOCAL_NAMES)?.length === 0 ? crash.cleared : crash.reset).push(line);
      else (same ? crash.kept : crash.changed).push(line);
    }
    return crash;
  };

  const rows: TraceRow[] = [{ kind: "initial", cells: cellsAt(0) }];
  let folded: number[] = [];
  const flush = (): void => {
    if (folded.length === 0) return;
    rows.push({ kind: "folded", steps: folded, actions: folded.map((k) => resolveAction(states[k]!) ?? "?") });
    folded = [];
  };
  for (let k = 1; k <= last; k++) {
    if (!shown.has(k)) { folded.push(k); continue; }
    flush();
    const action = resolveAction(states[k]!) ?? "?";
    const restart = restarts(k);
    if (restart.length > 0 || restartActions.has(action)) rows.push({ kind: "restart", step: k, action, restarts: restart, crash: crashAt(k, action), cells: cellsAt(k), final: k === last });
    else {
      const p = actor.get(action);
      if (p === undefined) throw new Error(`action ${action} in ${input.module} has no participant`);
      rows.push({ kind: "step", step: k, lane: p.id, run: runOf(p, k), action, call: callOf(k), cells: cellsAt(k), final: k === last });
    }
  }
  flush();

  const shownSteps = rows.flatMap((r) => r.kind === "step" || r.kind === "restart" ? [r.step] : []);
  const usedParticipants = new Set([
    ...rows.flatMap((r) => r.kind === "step" ? [r.lane] : r.kind === "restart" ? r.restarts.map((x) => x.lane) : []),
    ...messages.flatMap((m) => [m.from.lane, m.to.lane]),
  ]);
  const contracts: string[] = [];
  for (const r of rows) if (r.kind === "step" && r.call !== null && !contracts.includes(r.call.contract)) contracts.push(r.call.contract);
  const lanes: TraceLane[] = [
    ...participants.filter((p) => usedParticipants.has(p.id)).map((p): TraceLane => ({ id: p.id, kind: "participant", title: p.name, sub: p.run === null ? p.id : t.crashLaneSub(p.id) })),
    ...contracts.map((c): TraceLane => ({ id: c, kind: "contract", title: c, sub: t.contractLaneSub })),
  ];
  const runs: TraceRun[] = participants.filter((p) => p.run !== null && usedParticipants.has(p.id)).map((p) => ({
    lane: p.id,
    segments: [0, ...shownSteps.filter((k) => restarts(k).some((x) => x.lane === p.id))].map((k) => ({ step: k, label: t.runLabel(runOf(p, k)) })),
  }));

  const n = last;
  const target = input.target;
  switch (target.kind) {
    case "violation":
      return {
        module: input.module, target: "violation", kind: "violation",
        headline: t.violationHeadline(n, target.falsified.map((f) => f.name)),
        detail: target.falsified.flatMap((f) => f.comment),
        question: null,
        source: t.violationSource(input.seed),
        lanes, columns: input.columns, focus: [...focus].sort(), rows, messages: messages.map(({ keys: _, via: __, ...m }) => m), runs,
      };
    case "witness":
      return {
        module: input.module, target: target.name, kind: "witness",
        headline: t.witnessHeadline(n, target.name),
        detail: target.comment,
        question: t.witnessQuestion,
        source: t.witnessSource(input.seed, target.name),
        lanes, columns: input.columns, focus: [...focus].sort(), rows, messages: messages.map(({ keys: _, via: __, ...m }) => m), runs,
      };
    default:
      return assertNever(target);
  }
}
