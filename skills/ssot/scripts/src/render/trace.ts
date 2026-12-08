import { assertNever } from "../diag";
import type { ItfState, ItfTrace, ItfValue } from "../itf";
import type { Participant } from "../participants";
import type { CompositionDiagram } from "./composition";

export type TraceTarget =
  | { readonly kind: "violation"; readonly falsified: readonly { readonly name: string; readonly comment: readonly string[] }[] }
  | { readonly kind: "witness"; readonly name: string; readonly comment: readonly string[] };

export interface TraceInput {
  readonly module: string;
  readonly target: TraceTarget;
  readonly participants: readonly Participant[];
  readonly composition: CompositionDiagram;
  readonly columns: readonly string[];
  readonly params: ReadonlyMap<string, readonly string[]>;
  readonly variants: VariantNames;
  readonly callVar: string | null;
  readonly trace: ItfTrace;
  readonly corpus: readonly ItfTrace[];
  readonly seed: string;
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

export type TraceRow =
  | { readonly kind: "initial"; readonly cells: readonly TraceCell[] }
  | { readonly kind: "step"; readonly step: number; readonly lane: string; readonly run?: string | null; readonly action: string; readonly call: TraceCall | null; readonly cells: readonly TraceCell[]; readonly final: boolean }
  | { readonly kind: "restart"; readonly step: number; readonly action: string; readonly restarts: readonly TraceRestart[]; readonly cells: readonly TraceCell[]; readonly final: boolean }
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

export function variantNames(contractText: string): VariantNames {
  const names = new Map<string, string>();
  const sums = /^[ \t]*type (\w+)(?:\[\w+\])? =((?:\s*\|[^\r\n]+)+)/gm;
  for (const sum of contractText.matchAll(sums)) {
    const prefix = `${sum[1]}_`;
    for (const arm of sum[2]!.matchAll(/\|\s*(\w+)/g)) {
      const tag = arm[1]!;
      const display = tag.startsWith(prefix) ? tag.slice(prefix.length) : tag;
      const previous = names.get(tag);
      names.set(tag, previous === undefined || previous === display ? display : tag);
    }
  }
  return names;
}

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

function columnValue(state: ItfState, column: string): ItfValue | undefined {
  const dot = column.indexOf(".");
  const value = state.vars.get(dot < 0 ? column : column.slice(0, dot));
  if (dot < 0 || value === undefined) return value;
  const name = column.slice(0, dot), field = column.slice(dot + 1);
  if (value.t !== "rec") throw new Error(`轨迹里的 ${name} 不是记录，读不出 ${column}`);
  return value.fields.get(field);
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

export function projectTrace(input: TraceInput): TraceDiagram {
  const { trace, participants, composition, variants } = input;
  const stepNodes = composition.nodes.filter((node) => node.kind === "step");
  const resolveAction = (state: ItfState) =>
    state.action === "step" && stepNodes.length === 1 ? stepNodes[0]!.id : state.action;
  const states = trace.states;
  const last = states.length - 1;
  if (last < 1) throw new Error(`${input.module} 的轨迹没有经过任何 step`);
  const actor = new Map(participants.flatMap((p) => p.actions.map((a) => [a, p] as const)));
  const runVars = new Map(participants.flatMap((p) => p.run === null ? [] : [[p.id, p.run] as const]));
  const runOf = (p: Participant, k: number): string | null => p.run === null ? null : itfText(states[k]!.vars.get(p.run) ?? { t: "str", v: "?" }, variants);
  const restartActions = new Set(composition.edges.flatMap((e) => (e.kind === "put" || e.kind === "update") && [...runVars.values()].includes(e.wire) ? [e.step] : []));
  const touch = new Map<string, Set<string>>();
  for (const e of composition.edges) {
    if (e.kind !== "put" && e.kind !== "update" && e.kind !== "take") continue;
    if (restartActions.has(e.step) || [...runVars.values()].includes(e.wire) || e.wire === input.callVar) continue;
    const p = actor.get(e.step);
    if (p !== undefined) (touch.get(e.wire) ?? touch.set(e.wire, new Set()).get(e.wire)!).add(p.id);
  }
  const messageVars = [...touch].filter(([, ps]) => ps.size >= 2).map(([wire]) => wire).sort();

  const restartsIn = (s: readonly ItfState[], k: number): TraceRestart[] => participants.flatMap((p) => {
    if (p.run === null) return [];
    const from = itfText(s[k - 1]!.vars.get(p.run) ?? { t: "str", v: "?" }, variants), to = itfText(s[k]!.vars.get(p.run) ?? { t: "str", v: "?" }, variants);
    return from === to ? [] : [{ lane: p.id, from, to }];
  });
  const restarts = (k: number): TraceRestart[] => restartsIn(states, k);

  const follow = (s: readonly ItfState[]): { readonly delivered: readonly { readonly put: Pending; readonly step: number; readonly receiver: string }[]; readonly open: readonly Pending[] } => {
    const pending = new Map<string, Map<string, Pending>>();
    const delivered: { put: Pending; step: number; receiver: string }[] = [];
    for (let k = 1; k < s.length; k++) {
      const action = resolveAction(s[k]!) ?? "?";
      const p = actor.get(action);
      const restarting = restartsIn(s, k).length > 0 || restartActions.has(action);
      for (const name of messageVars) {
        const before = channels(s[k - 1]!, name, variants), after = channels(s[k]!, name, variants);
        for (const [channel, now] of after) {
          const was = before.get(channel) ?? [];
          const open = pending.get(channel) ?? pending.set(channel, new Map()).get(channel)!;
          const nowKeys = new Set(now.map((e) => e.key)), wasKeys = new Set(was.map((e) => e.key));
          for (const e of was) {
            if (nowKeys.has(e.key)) continue;
            const put = open.get(e.key);
            open.delete(e.key);
            if (put !== undefined && !restarting && p !== undefined && p.id !== put.lane) delivered.push({ put, step: k, receiver: p.id });
          }
          for (const e of now) {
            if (wasKeys.has(e.key) || restarting || p === undefined) continue;
            open.set(e.key, { lane: p.id, step: k, run: p.run === null ? null : itfText(s[k]!.vars.get(p.run) ?? { t: "str", v: "?" }, variants), element: e, channel });
          }
        }
      }
    }
    return { delivered, open: [...pending.values()].flatMap((m) => [...m.values()]) };
  };
  const routes = new Map<string, Set<string>>();
  for (const t of [...input.corpus, trace]) {
    for (const d of follow(t.states).delivered) {
      const key = `${d.put.channel}\u0000${d.put.lane}`;
      (routes.get(key) ?? routes.set(key, new Set()).get(key)!).add(d.receiver);
    }
  }
  const staleAt = (put: Pending, k: number): string | null => {
    const sender = participants.find((x) => x.id === put.lane)!;
    const now = runOf(sender, k);
    return put.run !== null && now !== put.run ? `发出它的运行 #${put.run} 已退出（现在是 #${now}）` : null;
  };
  const followed = follow(states);
  const found: (TraceMessage & { readonly keys: ReadonlySet<string> })[] = [
    ...followed.delivered.map((d) => ({
      from: { lane: d.put.lane, step: d.put.step },
      to: { lane: d.receiver, step: d.step },
      label: `${d.put.channel} ${d.put.element.label}`,
      stale: staleAt(d.put, d.step),
      keys: atoms(d.put.element.value, new Set()),
    })),
    ...followed.open.flatMap((put) => {
      const receivers = [...(routes.get(`${put.channel}\u0000${put.lane}`) ?? [])];
      return receivers.length !== 1 ? [] : [{
        from: { lane: put.lane, step: put.step },
        to: { lane: receivers[0]!, step: null },
        label: `${put.channel} ${put.element.label}`,
        stale: staleAt(put, last),
        keys: atoms(put.element.value, new Set()),
      }];
    }),
  ];

  const cellsAt = (k: number): TraceCell[] => input.columns.map((c) => {
    const now = columnValue(states[k]!, c);
    const text = now === undefined ? "—" : itfText(now, variants);
    return { text, changed: k > 0 && text !== (columnValue(states[k - 1]!, c) === undefined ? "—" : itfText(columnValue(states[k - 1]!, c)!, variants)) };
  });

  const focus = new Set<string>();
  const finalCall = input.callVar === null ? undefined : states[last]!.vars.get(input.callVar);
  if (finalCall !== undefined) atoms(finalCall, focus);
  for (const c of input.columns) {
    const before = columnValue(states[last - 1]!, c), after = columnValue(states[last]!, c);
    const b = elements(before, variants), a = elements(after, variants);
    if (b !== null && a !== null) {
      const bk = new Set(b.map((e) => e.key)), ak = new Set(a.map((e) => e.key));
      for (const e of [...a.filter((x) => !bk.has(x.key)), ...b.filter((x) => !ak.has(x.key))]) atoms(e.value, focus);
    } else if (after !== undefined && (before === undefined || itfText(before, variants) !== itfText(after, variants))) atoms(after, focus);
  }
  for (const c of input.columns) {
    for (const e of elements(columnValue(states[last]!, c), variants) ?? []) {
      const own = atoms(e.value, new Set());
      if ([...own].some((x) => focus.has(x))) own.forEach((x) => focus.add(x));
    }
  }
  const touchesFocus = (keys: ReadonlySet<string>): boolean => focus.size === 0 || [...keys].some((x) => focus.has(x));
  const changing = new Set(states.flatMap((_, k) => k > 0 && cellsAt(k).some((c) => c.changed) ? [k] : []));
  const relevant = (m: (typeof found)[number]): boolean =>
    touchesFocus(m.keys) || changing.has(m.from.step) || (m.to.step !== null && changing.has(m.to.step));
  const byRoute = new Map<string, (typeof found)[number]>();
  for (const m of found.filter(relevant)) {
    const key = `${m.from.lane}\u0000${m.from.step}\u0000${m.to.lane}\u0000${m.to.step}`;
    const kept = byRoute.get(key);
    if (kept === undefined || m.label.length > kept.label.length) byRoute.set(key, m);
  }
  const messages = [...byRoute.values()];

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
  const callAtoms = (k: number): Set<string> => {
    const v = input.callVar === null ? undefined : states[k]!.vars.get(input.callVar);
    return v === undefined ? new Set() : atoms(v, new Set());
  };

  if (focus.size > 0 && input.callVar !== null) {
    let grew = true;
    while (grew) {
      grew = false;
      for (let k = last; k >= 1; k--) {
        const own = callAtoms(k);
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

  const endpoints = new Set(messages.flatMap((m) => [m.from.step, ...(m.to.step === null ? [] : [m.to.step])]));
  const visible = (k: number): boolean =>
    k === last || focus.size === 0 || restarts(k).length > 0 || endpoints.has(k)
    || cellsAt(k).some((c) => c.changed)
    || (callOf(k) !== null && [...callAtoms(k)].some((x) => focus.has(x)));

  const rows: TraceRow[] = [{ kind: "initial", cells: cellsAt(0) }];
  let folded: number[] = [];
  const flush = (): void => {
    if (folded.length === 0) return;
    rows.push({ kind: "folded", steps: folded, actions: folded.map((k) => resolveAction(states[k]!) ?? "?") });
    folded = [];
  };
  for (let k = 1; k <= last; k++) {
    if (!visible(k)) { folded.push(k); continue; }
    flush();
    const action = resolveAction(states[k]!) ?? "?";
    const restart = restarts(k);
    if (restart.length > 0 || restartActions.has(action)) rows.push({ kind: "restart", step: k, action, restarts: restart, cells: cellsAt(k), final: k === last });
    else {
      const p = actor.get(action);
      if (p === undefined) throw new Error(`${input.module} 的动作 ${action} 没有参与者`);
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
    ...participants.filter((p) => usedParticipants.has(p.id)).map((p): TraceLane => ({ id: p.id, kind: "participant", title: p.name, sub: p.run === null ? p.id : `${p.id} · 会崩溃重启` })),
    ...contracts.map((c): TraceLane => ({ id: c, kind: "contract", title: c, sub: "契约盒子" })),
  ];
  const runs: TraceRun[] = participants.filter((p) => p.run !== null && usedParticipants.has(p.id)).map((p) => ({
    lane: p.id,
    segments: [0, ...shownSteps.filter((k) => restarts(k).some((x) => x.lane === p.id))].map((k) => ({ step: k, label: `运行 #${runOf(p, k)}` })),
  }));

  const n = last;
  const target = input.target;
  switch (target.kind) {
    case "violation":
      return {
        module: input.module, target: "violation", kind: "violation",
        headline: `第 ${n} 步之后，${target.falsified.map((f) => f.name).join("、")} 不再成立`,
        detail: target.falsified.flatMap((f) => f.comment),
        question: null,
        source: `ssot check 的随机模拟（seed ${input.seed}）找到的第一条违例轨迹`,
        lanes, columns: input.columns, focus: [...focus].sort(), rows, messages: messages.map(({ keys: _, ...m }) => m), runs,
      };
    case "witness":
      return {
        module: input.module, target: target.name, kind: "witness",
        headline: `第 ${n} 步到达覆盖目标 ${target.name}`,
        detail: target.comment,
        question: "这条路径是你预期会发生的吗？走到这里之后系统的处理是你想要的吗？",
        source: `ssot check 的定向模拟（seed ${input.seed}）第一次到达 ${target.name} 的轨迹`,
        lanes, columns: input.columns, focus: [...focus].sort(), rows, messages: messages.map(({ keys: _, ...m }) => m), runs,
      };
    default:
      return assertNever(target);
  }
}
