use crate::place::spread;
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap};
use std::ops::Range;
use std::sync::{Mutex, MutexGuard};

const BEND: f32 = 40.0;
const STUB: f64 = 20.0;
const EDGE_CROSS: f32 = 160.0;
const FRAME_CROSS: f32 = 300.0;
const SHARED: f32 = 60.0;
const NEAR: f32 = 3.0;
const TOUCHING: f64 = 4.0;
const BY: f64 = 8.0;
const HUG: f32 = 3.0;
const HEADER: f32 = 30.0;
const INF: f32 = f32::INFINITY;
pub const LABEL_CLEAR: f64 = 10.0;
const LABEL_GAP: f64 = 4.0;
const BESIDE: f64 = 6.0;

pub type P = (f64, f64);
pub type Cell = (usize, usize);

#[derive(Clone, Copy, Debug)]
pub struct R { pub x: f64, pub y: f64, pub w: f64, pub h: f64 }

impl R {
    fn overlaps(&self, o: &R, gap: f64) -> bool { self.x < o.x + o.w + gap && o.x < self.x + self.w + gap && self.y < o.y + o.h + gap && o.y < self.y + self.h + gap }
    fn area(&self, o: &R) -> f64 { ((self.x + self.w).min(o.x + o.w) - self.x.max(o.x)).max(0.0) * ((self.y + self.h).min(o.y + o.h) - self.y.max(o.y)).max(0.0) }
    fn apart(&self, a: P, b: P) -> f64 {
        let dx = (self.x - a.0.max(b.0)).max(a.0.min(b.0) - self.x - self.w).max(0.0);
        let dy = (self.y - a.1.max(b.1)).max(a.1.min(b.1) - self.y - self.h).max(0.0);
        if dx == 0.0 { dy } else if dy == 0.0 { dx } else { dx.hypot(dy) }
    }
    fn cut(&self, a: P, b: P) -> bool { a.0.max(b.0) > self.x && a.0.min(b.0) < self.x + self.w && a.1.max(b.1) > self.y && a.1.min(b.1) < self.y + self.h }
    fn grown(&self, by: f64) -> R { R { x: self.x - by, y: self.y - by, w: self.w + 2.0 * by, h: self.h + 2.0 * by } }
}

pub struct Request { pub boxes: Vec<(bool, R)>, pub headers: Vec<R>, pub pills: Vec<R>, pub edges: Vec<(usize, usize)>, pub sizes: Vec<Option<(f64, f64)>> }

#[derive(Clone, Copy)]
struct Terminal { node: usize, side: usize, lo: f64, hi: f64, reach: P, center: f64, line: f64, face: f64 }

impl Terminal {
    fn upright(&self) -> bool { self.side % 2 == 0 }
    fn at(&self, v: f64) -> P { if self.upright() { (v, self.face) } else { (self.face, v) } }
    fn off(&self, v: f64) -> P { if self.upright() { (v, self.line) } else { (self.line, v) } }
    fn along(&self, p: P) -> f64 { if self.upright() { p.0 } else { p.1 } }
    fn key(&self) -> Cell { (self.node, self.side) }
}

fn terminal(q: &Request, node: usize, side: usize) -> Terminal {
    let r = q.boxes[node].1;
    let up = side % 2 == 0;
    let (start, end) = if up { (r.x, r.x + r.w) } else { (r.y, r.y + r.h) };
    let (mut lo, mut hi, mut low, mut high) = (start + 24.0, end - 24.0, start + 14.0, end - 14.0);
    let face = [r.y, r.x + r.w, r.y + r.h, r.x][side];
    for p in &q.pills {
        let (across, across_end, along, along_end) = if up { (p.y, p.y + p.h, p.x, p.x + p.w) } else { (p.x, p.x + p.w, p.y, p.y + p.h) };
        if across > face + STUB || across_end < face - STUB { continue; }
        if along <= high && along_end >= low {
            if (along + along_end) / 2.0 > (start + end) / 2.0 { high = high.min(along - 8.0); } else { low = low.max(along_end + 8.0); }
        }
        if along > hi || along_end < lo { continue; }
        if (along + along_end) / 2.0 > (lo + hi) / 2.0 { hi = hi.min(along - 8.0); } else { lo = lo.max(along_end + 8.0); }
    }
    Terminal { node, side, lo, hi, reach: (low, high), center: (lo + hi) / 2.0, face, line: face + if side == 0 || side == 3 { -STUB } else { STUB } }
}

pub struct Plan { ends: Vec<(Terminal, Terminal)>, short: Vec<usize>, nodes: Vec<R>, frames: Vec<R>, headers: Vec<R>, min: P, max: P }

impl Plan {
    pub fn crowding(&self, q: &Request, (node, side): Cell) -> (usize, f64) {
        let r = q.boxes[node].1;
        (self.ends.iter().flat_map(|e| [e.0, e.1]).filter(|t| t.key() == (node, side)).count(), if side % 2 == 0 { r.w } else { r.h })
    }
}

pub fn plan(q: &Request) -> Plan {
    let ends = q.edges.iter().map(|&(s, t)| {
        let (a, b) = (q.boxes[s].1, q.boxes[t].1);
        let out = if b.y >= a.y + a.h { 2 } else if b.y + b.h <= a.y { 0 } else if b.x >= a.x + a.w { 1 } else { 3 };
        (terminal(q, s, out), terminal(q, t, (out + 2) % 4))
    }).collect();
    let span = |k: usize| {
        let (s, t) = (q.boxes[q.edges[k].0].1, q.boxes[q.edges[k].1].1);
        (s.x + s.w / 2.0 - t.x - t.w / 2.0).abs() + (s.y + s.h / 2.0 - t.y - t.h / 2.0).abs()
    };
    let mut short: Vec<usize> = (0..q.edges.len()).collect();
    short.sort_by(|a, b| span(*a).total_cmp(&span(*b)));
    let pick = |frame: bool| q.boxes.iter().filter(|b| b.0 == frame).map(|b| b.1).collect::<Vec<R>>();
    let all = || q.boxes.iter().map(|b| b.1);
    let min = (all().map(|r| r.x).fold(f64::MAX, f64::min) - 48.0, all().map(|r| r.y).fold(f64::MAX, f64::min) - 48.0);
    let max = (all().map(|r| r.x + r.w).fold(f64::MIN, f64::max) + 48.0, all().map(|r| r.y + r.h).fold(f64::MIN, f64::max) + 48.0);
    Plan { ends, short, nodes: pick(false), frames: pick(true), headers: q.headers.iter().chain(&q.pills).copied().collect(), min, max }
}

#[derive(Clone)]
struct Path { cells: Vec<Cell>, corners: Vec<P>, from: f64, to: f64 }

#[derive(Clone)]
struct Seat { edge: usize, rect: R, spine: (P, P) }

enum Fail { Crowded(Cell), Obstructed(R, Cell), Lost(usize) }

type Door = (usize, usize, f64, f32);

type Zone = (Range<usize>, Range<usize>);

const TILE: usize = 8;
const TIE: f32 = 0.05;

const DOWN: u8 = 1;
const UP: u8 = 2;
const TALL: u8 = 2;

struct Field { h: Vec<f32>, v: Vec<f32>, sx: usize, sy: usize, seen: Vec<u32>, goal: Vec<u32>, key: Vec<f32>, due: Vec<u8>, epoch: u32, queue: BinaryHeap<Reverse<(u32, usize)>> }

impl Field {
    fn new(sx: usize, sy: usize) -> Field {
        let (n, tiles) = (sx * sy, sx / TILE * (sy / TILE));
        Field { h: vec![0.0; n], v: vec![0.0; n], sx, sy, seen: vec![0; tiles], goal: vec![0; tiles], key: vec![INF; tiles], due: vec![0; tiles], epoch: 0, queue: BinaryHeap::new() }
    }
    fn tile(&self, (i, j): Cell) -> usize { i / TILE * (self.sy / TILE) + j / TILE }
    fn known(&self, c: Cell) -> bool { self.seen[self.tile(c)] == self.epoch }
    fn h(&self, c: Cell) -> f32 { if self.known(c) { self.h[c.0 * self.sy + c.1] } else { INF } }
    fn v(&self, c: Cell) -> f32 { if self.known(c) { self.v[c.1 * self.sx + c.0] } else { INF } }
    fn touch(&mut self, c: Cell) -> usize {
        let n = self.tile(c);
        if self.seen[n] != self.epoch {
            self.seen[n] = self.epoch;
            self.key[n] = INF;
            self.due[n] = 0;
            let (i0, j0) = (c.0 / TILE * TILE, c.1 / TILE * TILE);
            for i in i0..i0 + TILE { self.h[i * self.sy + j0..][..TILE].fill(INF); }
            for j in j0..j0 + TILE { self.v[j * self.sx + i0..][..TILE].fill(INF); }
        }
        n
    }
    fn wake(&mut self, n: usize, key: f32) {
        if key < self.key[n] { self.key[n] = key; self.queue.push(Reverse((key.to_bits(), n))); }
    }
    fn cross(&mut self, flat: bool, (from, to, at): (usize, usize, usize), (step, enter): (&[f32], &[f32]), (rest_line, rest): (f32, &[f32]), limit: f32) {
        let m = if flat { self.sy } else { self.sx };
        let (prev, step, enter) = (row(if flat { &self.h } else { &self.v }, from * m + at), row(step, from.min(to) * m + at), row(enter, to * m + at));
        let (mut cost, mut least) = ([0.0f32; TILE], INF);
        for k in 0..TILE {
            cost[k] = prev[k] + (step[k] + enter[k]);
            least = least.min(cost[k] + (rest_line + rest[at + k]));
        }
        if least >= limit { return; }
        let n = self.touch(if flat { (to, at) } else { (at, to) });
        let line = &mut if flat { &mut self.h } else { &mut self.v }[to * m + at..][..TILE];
        let mut key = INF;
        for k in 0..TILE {
            if cost[k] < line[k] { line[k] = cost[k]; key = key.min(cost[k] + (rest_line + rest[at + k])); }
        }
        if key < INF { self.due[n] |= if to > from { DOWN } else { UP } << if flat { 0 } else { TALL }; }
        if key < limit { self.wake(n, key); }
    }
}

fn row(d: &[f32], at: usize) -> &[f32; TILE] { d[at..at + TILE].try_into().unwrap() }

fn relax(prev: &[f32; TILE], step: &[f32; TILE], enter: &[f32; TILE], cur: &mut [f32; TILE]) {
    for k in 0..TILE {
        let cost = prev[k] + (step[k] + enter[k]);
        cur[k] = if cost < cur[k] { cost } else { cur[k] };
    }
}

fn along(d: &mut [f32], step: &[f32], enter: &[f32], m: usize, (first, at): Cell, due: u8) {
    if due & DOWN != 0 { for i in first + 1..first + TILE {
        let (a, b) = d.split_at_mut(i * m);
        relax(row(a, (i - 1) * m + at), row(step, (i - 1) * m + at), row(enter, i * m + at), (&mut b[at..at + TILE]).try_into().unwrap());
    } }
    if due & UP != 0 { for i in (first..first + TILE - 1).rev() {
        let (a, b) = d.split_at_mut((i + 1) * m);
        relax(row(b, at), row(step, i * m + at), row(enter, i * m + at), (&mut a[i * m + at..i * m + at + TILE]).try_into().unwrap());
    } }
}

fn turn(src: &[f32], m: usize, dst: &mut [f32], w: usize, (r0, c0): Cell) -> bool {
    let mut flipped = [[0.0f32; TILE]; TILE];
    for r in 0..TILE {
        let line = row(src, (r0 + r) * m + c0);
        for c in 0..TILE { flipped[c][r] = line[c]; }
    }
    let mut better = 0u32;
    for (c, line) in flipped.iter().enumerate() {
        let cur: &mut [f32; TILE] = (&mut dst[(c0 + c) * w + r0..][..TILE]).try_into().unwrap();
        for k in 0..TILE {
            let cost = line[k] + BEND;
            better |= (cost < cur[k]) as u32;
            cur[k] = if cost < cur[k] { cost } else { cur[k] };
        }
    }
    better != 0
}

struct Lane { field: Field, enter_h: Vec<f32>, enter_v: Vec<f32> }

struct Grid<'a> {
    p: &'a Plan, seats: Vec<Seat>, spines: HashMap<usize, Vec<Cell>>,
    nx: usize, ny: usize, sx: usize, sy: usize, xs: Vec<f64>, ys: Vec<f64>,
    blocked: Vec<bool>, fence: Vec<i16>, fixed_h: Vec<f32>, fixed_v: Vec<f32>,
    seg_h: Vec<i16>, seg_v: Vec<i16>, use_h: Vec<i16>, use_v: Vec<i16>,
    step_h: Vec<f32>, step_v: Vec<f32>, enter_h: Vec<f32>, enter_v: Vec<f32>,
    ports: HashMap<Cell, Vec<f64>>, lanes: Vec<Mutex<Lane>>, team: Team,
}

fn lines(q: &Request, p: &Plan, tracks: usize, x: bool, extra: impl Iterator<Item = P>) -> Vec<f64> {
    let of = |v: P| if x { v.0 } else { v.1 };
    let (min, max) = (of(p.min), of(p.max));
    let mut out = vec![min, max];
    let mut add = |v: f64| { let s = min + ((v - min) / 16.0 + 0.5).floor() * 16.0; if s >= min && s <= max { out.push(s); } };
    for (_, r) in &q.boxes {
        let (start, end) = if x { (r.x, r.x + r.w) } else { (r.y, r.y + r.h) };
        for t in 0..tracks { add(start - 24.0 - t as f64 * 16.0); add(end + 24.0 + t as f64 * 16.0); }
    }
    let ends: Vec<Terminal> = p.ends.iter().flat_map(|e| [e.0, e.1]).collect();
    let mut counts: HashMap<Cell, usize> = HashMap::new();
    for t in &ends { *counts.entry(t.key()).or_default() += 1; }
    for t in &ends {
        if t.upright() != x { continue; }
        let n = counts[&t.key()] as i64;
        for k in -n..=n { add(t.center + k as f64 * 16.0); }
    }
    for t in &ends { out.push(if t.upright() == x { t.center } else { t.line }); }
    for r in &p.nodes { out.push(if x { r.x + r.w / 2.0 } else { r.y + r.h / 2.0 }); }
    out.extend(extra.map(of));
    for v in &mut out { *v = (*v * 2.0 + 0.5).floor() / 2.0; }
    out.sort_by(f64::total_cmp);
    out.dedup();
    out
}

fn abreast(values: &[f64], at: usize) -> Range<usize> {
    let v = values[at];
    at - values[..at].iter().rev().take_while(|u| v - **u <= BY).count()..at + values[at..].iter().take_while(|u| **u - v <= BY).count()
}

fn pressure(values: &[f64], at: usize, used: impl Fn(usize) -> i16) -> f32 {
    abreast(values, at).map(|n| used(n) as f32 * if (values[n] - values[at]).abs() < TOUCHING { SHARED } else { NEAR }).sum()
}

fn find(values: &[f64], v: f64) -> usize { values.partition_point(|x| *x < v).min(values.len() - 1) }

fn band(values: &[f64], lo: f64, hi: f64) -> Range<usize> { let start = values.partition_point(|v| *v <= lo); start..values.partition_point(|v| *v < hi).max(start) }

impl<'a> Grid<'a> {
    fn new(q: &'a Request, p: &'a Plan, (tracks, edged, team): (usize, bool, Team), seats: Vec<Seat>, paths: &[Path]) -> Self {
        let extra = || seats.iter().flat_map(|s| {
            let z = s.rect.grown(LABEL_CLEAR);
            let (near, far) = if edged { ((z.x, z.y), (z.x + z.w, z.y + z.h)) } else { s.spine };
            [near, far, (z.x + z.w / 2.0, z.y + z.h / 2.0), s.spine.0, s.spine.1]
        }).chain(paths.iter().flat_map(|path| path.corners.iter().copied()));
        let (xs, ys) = (lines(q, p, tracks, true, extra()), lines(q, p, tracks, false, extra()));
        let (nx, ny) = (xs.len(), ys.len());
        let (sx, sy) = (nx.next_multiple_of(TILE), ny.next_multiple_of(TILE));
        let n = sx * sy;
        let mut g = Grid { p, seats, spines: HashMap::new(), nx, ny, sx, sy, xs, ys, blocked: vec![false; n], fence: vec![0; n], fixed_h: vec![0.0; n], fixed_v: vec![0.0; n],
            seg_h: vec![0; n], seg_v: vec![0; n], use_h: vec![0; n], use_v: vec![0; n], step_h: vec![INF; n], step_v: vec![INF; n], enter_h: vec![INF; n], enter_v: vec![INF; n],
            ports: HashMap::new(), team, lanes: (0..team.lanes).map(|_| Mutex::new(Lane { field: Field::new(sx, sy), enter_h: vec![], enter_v: vec![] })).collect() };
        for r in &p.nodes { for i in band(&g.xs, r.x - 12.0, r.x + r.w + 12.0) { for j in band(&g.ys, r.y - STUB, r.y + r.h + STUB) { g.blocked[i * sy + j] = true; } } }
        g.fix();
        for s in &g.seats {
            let z = s.rect.grown(LABEL_CLEAR);
            for i in band(&g.xs, z.x, z.x + z.w) { for j in band(&g.ys, z.y, z.y + z.h) { g.fence[i * sy + j] += 1; } }
            let (a, b) = s.spine;
            g.spines.insert(s.edge, walk((find(&g.xs, a.0), find(&g.ys, a.1)), (find(&g.xs, b.0), find(&g.ys, b.1))));
        }
        g.open();
        g
    }
    fn open(&mut self) {
        let (nx, ny, sx, sy) = (self.nx, self.ny, self.sx, self.sy);
        for i in 0..nx {
            let line = i * sy..i * sy + ny;
            if i + 1 < nx {
                let len = (self.xs[i + 1] - self.xs[i]) as f32;
                for (step, fixed) in self.step_h[line.clone()].iter_mut().zip(&self.fixed_h[line.clone()]) { *step = len + fixed; }
            }
            for ((enter, blocked), fence) in self.enter_h[line.clone()].iter_mut().zip(&self.blocked[line.clone()]).zip(&self.fence[line]) { *enter = if *blocked | (*fence > 0) { INF } else { 0.0 }; }
        }
        let lens: Vec<f32> = self.ys.windows(2).map(|w| (w[1] - w[0]) as f32).collect();
        for i0 in (0..nx).step_by(TILE) {
            for j in 0..ny {
                for i in i0..(i0 + TILE).min(nx) {
                    let (a, b) = (i * sy + j, j * sx + i);
                    self.enter_v[b] = self.enter_h[a];
                    if j + 1 < ny { self.step_v[b] = lens[j] + self.fixed_v[a]; }
                }
            }
        }
    }
    fn fix(&mut self) {
        let (nx, ny, sy) = (self.nx, self.ny, self.sy);
        for f in &self.p.frames {
            let (inx, iny) = (|x: f64| x > f.x && x < f.x + f.w, |y: f64| y > f.y && y < f.y + f.h);
            for i in 0..nx - 1 {
                let (x, x2) = (self.xs[i], self.xs[i + 1]);
                if inx(x) != inx(x2) { for j in 0..ny { if iny(self.ys[j]) { self.fixed_h[i * sy + j] += FRAME_CROSS; } } }
            }
            for j in 0..ny - 1 {
                let (y, y2) = (self.ys[j], self.ys[j + 1]);
                if iny(y) != iny(y2) { for i in 0..nx { if inx(self.xs[i]) { self.fixed_v[i * sy + j] += FRAME_CROSS; } } }
            }
            for j in 0..ny {
                let y = self.ys[j];
                if (y - f.y).abs() >= 14.0 && (y - f.y - f.h).abs() >= 14.0 { continue; }
                for i in 0..nx - 1 { let (x, x2) = (self.xs[i], self.xs[i + 1]); if x2 > f.x && x < f.x + f.w { self.fixed_h[i * sy + j] += HUG * (x2 - x) as f32; } }
            }
            for i in 0..nx {
                let x = self.xs[i];
                if (x - f.x).abs() >= 14.0 && (x - f.x - f.w).abs() >= 14.0 { continue; }
                for j in 0..ny - 1 { let (y, y2) = (self.ys[j], self.ys[j + 1]); if y2 > f.y && y < f.y + f.h { self.fixed_v[i * sy + j] += HUG * (y2 - y) as f32; } }
            }
        }
        for r in &self.p.headers {
            let (is, js) = (band(&self.xs, r.x, r.x + r.w), band(&self.ys, r.y, r.y + r.h));
            if is.is_empty() || js.is_empty() { continue; }
            for i in is.start.saturating_sub(1)..is.end.min(nx - 1) { for j in js.clone() { self.fixed_h[i * sy + j] += HEADER * (self.xs[i + 1] - self.xs[i]) as f32; } }
            for i in is { for j in js.start.saturating_sub(1)..js.end.min(ny - 1) { self.fixed_v[i * sy + j] += HEADER * (self.ys[j + 1] - self.ys[j]) as f32; } }
        }
    }
    fn hi(&self, c: Cell) -> usize { c.0 * self.sy + c.1 }
    fn vi(&self, c: Cell) -> usize { c.1 * self.sx + c.0 }
    fn point(&self, c: Cell) -> P { (self.xs[c.0], self.ys[c.1]) }
    fn price_h(&mut self, i: usize, j: usize) {
        if i + 1 >= self.nx { return; }
        let q = self.hi((i, j));
        let len = (self.xs[i + 1] - self.xs[i]) as f32;
        self.step_h[q] = len + self.fixed_h[q] + pressure(&self.ys, j, |n| self.seg_h[self.hi((i, n))]) * len;
    }
    fn price_v(&mut self, i: usize, j: usize) {
        if j + 1 >= self.ny { return; }
        let q = self.vi((i, j));
        let len = (self.ys[j + 1] - self.ys[j]) as f32;
        self.step_v[q] = len + self.fixed_v[i * self.sy + j] + pressure(&self.xs, i, |n| self.seg_v[self.vi((n, j))]) * len;
    }
    fn price_enter(&mut self, i: usize, j: usize) {
        let (a, b) = (self.hi((i, j)), self.vi((i, j)));
        (self.enter_h[a], self.enter_v[b]) = self.entry(None, (i, j));
    }
    fn entry(&self, own: Option<&Zone>, c: Cell) -> (f32, f32) {
        let a = self.hi(c);
        if self.shut(own, c) { return (INF, INF); }
        (if self.use_v[a] > 0 { EDGE_CROSS } else { 0.0 }, if self.use_h[a] > 0 { EDGE_CROSS } else { 0.0 })
    }
    fn shut(&self, own: Option<&Zone>, c: Cell) -> bool {
        let a = self.hi(c);
        self.blocked[a] || self.fence[a] > own.is_some_and(|z| z.0.contains(&c.0) && z.1.contains(&c.1)) as i16
    }
    fn zone(&self, k: usize) -> Option<Zone> {
        let z = self.seats.iter().find(|s| s.edge == k)?.rect.grown(LABEL_CLEAR);
        Some((band(&self.xs, z.x, z.x + z.w), band(&self.ys, z.y, z.y + z.h)))
    }
    fn put(&mut self, k: usize, path: &Path, sign: i16) {
        for w in path.cells.windows(2) {
            let ((i0, j0), (i1, j1)) = (w[0], w[1]);
            let (a, b) = (self.hi(w[0]), self.hi(w[1]));
            if j0 == j1 {
                let i = i0.min(i1);
                let q = self.hi((i, j0));
                self.seg_h[q] += sign; self.use_h[a] += sign; self.use_h[b] += sign;
                for j in abreast(&self.ys, j0) { self.price_h(i, j); }
            } else {
                let j = j0.min(j1);
                let q = self.vi((i0, j));
                self.seg_v[q] += sign; self.use_v[a] += sign; self.use_v[b] += sign;
                for i in abreast(&self.xs, i0) { self.price_v(i, j); }
            }
            self.price_enter(i0, j0); self.price_enter(i1, j1);
        }
        let (from, to) = self.p.ends[k];
        for (t, v) in [(from, path.from), (to, path.to)] {
            let list = self.ports.entry(t.key()).or_default();
            if sign > 0 { list.push(v); } else { let at = list.iter().position(|u| *u == v).unwrap(); list.swap_remove(at); }
        }
    }
    fn intrudes(&self, k: usize, a: P, b: P) -> bool { self.seats.iter().any(|s| s.edge != k && s.rect.grown(LABEL_CLEAR).cut(a, b)) }
    fn stub_clear(&self, k: usize, t: &Terminal, v: f64) -> bool { !self.intrudes(k, t.at(v), t.off(v)) }
    fn taken(&self, t: &Terminal, v: f64, gap: f64) -> bool { self.ports.get(&t.key()).is_some_and(|l| l.iter().any(|u| (u - v).abs() < gap)) }
    fn apart(&self, t: &Terminal, v: f64) -> bool {
        let q = (v - if t.upright() { self.p.min.0 } else { self.p.min.1 }) / 16.0;
        !self.taken(t, v, 16.0) && (v == t.center || (q - q.round()).abs() < 1e-6)
    }
    fn port_cost(&self, k: usize, t: &Terminal, v: f64, strict: bool) -> Option<f32> {
        if v < t.lo || v > t.hi || (strict && !self.apart(t, v)) || !self.stub_clear(k, t, v) { return None; }
        Some((STUB + 0.3 * (v - t.center).abs()) as f32 + if self.taken(t, v, 32.0) { 1000.0 } else { 0.0 })
    }
    fn doors(&self, k: usize, t: &Terminal, strict: bool, own: Option<&Zone>) -> Vec<Door> {
        let line = if t.upright() { find(&self.ys, t.line) } else { find(&self.xs, t.line) };
        let span = if t.upright() { &self.xs } else { &self.ys };
        (0..span.len()).filter_map(|n| {
            let c = if t.upright() { (n, line) } else { (line, n) };
            let cost = self.port_cost(k, t, span[n], strict)?;
            (!self.shut(own, c)).then_some((c.0, c.1, span[n], cost))
        }).collect()
    }
    fn price(&self, k: usize, path: &Path) -> f32 {
        let (from, to) = self.p.ends[k];
        let (Some(a), Some(b)) = (self.port_cost(k, &from, path.from, true), self.port_cost(k, &to, path.to, true)) else { return INF };
        a + b + self.stretch(self.zone(k).as_ref(), &path.cells, from.upright(), to.upright())
    }
    fn stretch(&self, own: Option<&Zone>, cells: &[Cell], start_up: bool, goal_up: bool) -> f32 {
        let (mut cost, mut flat) = (0.0, !start_up);
        for w in cells.windows(2) {
            let ((i0, j0), (i1, j1)) = (w[0], w[1]);
            let level = j0 == j1;
            if level != flat { cost += BEND; flat = level; }
            let (enter_h, enter_v) = self.entry(own, w[1]);
            cost += if level { self.step_h[self.hi((i0.min(i1), j0))] + enter_h } else { self.step_v[self.vi((i0, j0.min(j1)))] + enter_v };
        }
        if flat == goal_up { cost += BEND; }
        cost
    }
    fn halves(&self, k: usize, own: Option<&Zone>, path: &Path, spine: &[Cell], up: bool) -> (f32, f32) {
        let (from, to) = self.p.ends[k];
        let Some(at) = path.cells.windows(spine.len()).position(|w| w == spine) else { return (INF, INF) };
        let (Some(a), Some(b)) = (self.port_cost(k, &from, path.from, true), self.port_cost(k, &to, path.to, true)) else { return (INF, INF) };
        (a + self.stretch(own, &path.cells[..=at], from.upright(), up) + 0.5, b + self.stretch(own, &path.cells[at + spine.len() - 1..], up, to.upright()) + 0.5)
    }
    fn search(&self, field: &mut Field, (enter_h, enter_v): (&[f32], &[f32]), starts: Vec<Door>, start_up: bool, goals: Vec<Door>, goal_up: bool, bound: f32) -> Option<(Vec<Cell>, f64, f64)> {
        if starts.is_empty() || goals.is_empty() { return None; }
        let (nx, ny, sx, sy) = (self.nx, self.ny, self.sx, self.sy);
        let ends = |pick: fn(&Door) -> usize| goals.iter().map(pick).fold((usize::MAX, 0), |(a, b), n| (a.min(n), b.max(n)));
        let far = |values: &[f64], (lo, hi): (usize, usize), size: usize| -> Vec<f32> {
            let mut out: Vec<f32> = values.iter().map(|v| (values[lo] - v).max(v - values[hi]).max(0.0) as f32).collect();
            out.resize(size, 0.0);
            out
        };
        let door = goals.iter().map(|d| d.3).fold(INF, f32::min);
        let (to_i, to_j) = (far(&self.xs, ends(|d| d.0), sx), far(&self.ys, ends(|d| d.1), sy));
        let turns = |to: &[f32], level: bool| -> Vec<f32> { to.iter().map(|v| v + door + if !level { BEND } else if *v > 0.0 { 2.0 * BEND } else { 0.0 }).collect() };
        let (rest_v, rest_h) = (turns(&to_i, goal_up), turns(&to_j, !goal_up));
        field.epoch += 1;
        field.queue.clear();
        for &(i, j, _, c) in &starts {
            let n = field.touch((i, j));
            let (a, b) = (self.hi((i, j)), self.vi((i, j)));
            if start_up { field.v[b] = c; field.h[a] = c + BEND; } else { field.h[a] = c; field.v[b] = c + BEND; }
            field.due[n] = (DOWN | UP) | (DOWN | UP) << TALL;
            field.wake(n, c + (to_i[i] + to_j[j]) + door);
        }
        for &(i, j, ..) in &goals { let n = field.tile((i, j)); field.goal[n] = field.epoch; }
        let mut best: (f32, usize, bool) = (INF, 0, false);
        while let Some(Reverse((bits, n))) = field.queue.pop() {
            let key = f32::from_bits(bits);
            if key != field.key[n] { continue; }
            if key > best.0.min(bound) + TIE { break; }
            field.key[n] = INF;
            let (i0, j0) = (n / (sy / TILE) * TILE, n % (sy / TILE) * TILE);
            let due = std::mem::take(&mut field.due[n]);
            let (mut wide, mut tall) = (due & (DOWN | UP), due >> TALL);
            while wide | tall != 0 {
                if wide != 0 {
                    along(&mut field.h, &self.step_h, enter_h, sy, (i0, j0), wide);
                    if turn(&field.h, sy, &mut field.v, sx, (i0, j0)) { tall = DOWN | UP; }
                    wide = 0;
                }
                if tall != 0 {
                    along(&mut field.v, &self.step_v, enter_v, sx, (j0, i0), tall);
                    if turn(&field.v, sx, &mut field.h, sy, (j0, i0)) { wide = DOWN | UP; }
                    tall = 0;
                }
            }
            if field.goal[n] == field.epoch {
                best = (INF, 0, false);
                for (n, &(i, j, _, c)) in goals.iter().enumerate() {
                    let a = field.h((i, j)) + c + if goal_up { BEND } else { 0.0 };
                    let b = field.v((i, j)) + c + if goal_up { 0.0 } else { BEND };
                    if a < best.0 { best = (a, n, true); }
                    if b < best.0 { best = (b, n, false); }
                }
            }
            let limit = best.0.min(bound) + TIE;
            let (i1, j1) = (i0 + TILE, j0 + TILE);
            let (wide, tall) = ((&self.step_h[..], enter_h), (&self.step_v[..], enter_v));
            if i1 < sx { field.cross(true, (i1 - 1, i1, j0), wide, (to_i[i1], &rest_h), limit); }
            if i0 > 0 { field.cross(true, (i0, i0 - 1, j0), wide, (to_i[i0 - 1], &rest_h), limit); }
            if j1 < sy { field.cross(false, (j1 - 1, j1, i0), tall, (to_j[j1], &rest_v), limit); }
            if j0 > 0 { field.cross(false, (j0, j0 - 1, i0), tall, (to_j[j0 - 1], &rest_v), limit); }
        }
        if best.0 == INF { return None; }
        let (mut i, mut j, to_v, _) = goals[best.1];
        let mut flat = best.2;
        let mut cells = vec![(i, j)];
        let from_v = loop {
            let (a, b) = (self.hi((i, j)), self.vi((i, j)));
            let cost = if flat { field.h((i, j)) } else { field.v((i, j)) };
            if flat != start_up { if let Some(s) = starts.iter().find(|s| s.0 == i && s.1 == j && s.3 == cost) { break s.2; } }
            if flat {
                if i > 0 && field.h((i - 1, j)) + (self.step_h[a - sy] + enter_h[a]) == cost { i -= 1; }
                else if i + 1 < nx && field.h((i + 1, j)) + (self.step_h[a] + enter_h[a]) == cost { i += 1; }
                else { assert!(field.v((i, j)) + BEND == cost, "broken trace"); flat = false; continue; }
            } else {
                if j > 0 && field.v((i, j - 1)) + (self.step_v[b - sx] + enter_v[b]) == cost { j -= 1; }
                else if j + 1 < ny && field.v((i, j + 1)) + (self.step_v[b] + enter_v[b]) == cost { j += 1; }
                else { assert!(field.h((i, j)) + BEND == cost, "broken trace"); flat = true; continue; }
            }
            cells.push((i, j));
        };
        cells.reverse();
        Some((cells, from_v, to_v))
    }
    fn path(&self, (cells, from, to): (Vec<Cell>, f64, f64)) -> Path {
        Path { corners: simplify(cells.iter().map(|c| self.point(*c))), cells, from, to }
    }
    fn lane(&self) -> MutexGuard<'_, Lane> {
        self.lanes.iter().find_map(|lane| lane.try_lock().ok()).unwrap_or_else(|| self.lanes[0].lock().unwrap())
    }
    fn seek(&self, k: usize, old: Option<&Path>) -> Option<Path> {
        let (from, to) = self.p.ends[k];
        let own = self.zone(k);
        let own = own.as_ref();
        let (starts, goals) = (self.doors(k, &from, true, own), self.doors(k, &to, true, own));
        let mut lane = self.lane();
        let Lane { field, enter_h, enter_v } = &mut *lane;
        let Some(spine) = self.spines.get(&k) else {
            let bound = old.map_or(INF, |path| self.price(k, path)) + 0.5;
            return self.search(field, (&self.enter_h, &self.enter_v), starts, from.upright(), goals, to.upright(), bound).map(|found| self.path(found));
        };
        let up = spine.len() > 1 && spine[0].0 == spine[1].0;
        let (a, z) = (spine[0], spine[spine.len() - 1]);
        let (near, far) = old.map_or((INF, INF), |path| self.halves(k, own, path, spine, up));
        enter_h.clone_from(&self.enter_h);
        enter_v.clone_from(&self.enter_v);
        let mut set = |c: Cell, (h, v): (f32, f32)| { enter_h[self.hi(c)] = h; enter_v[self.vi(c)] = v; };
        let (is, js) = own?;
        for i in is.clone() { for j in js.clone() { set((i, j), self.entry(own, (i, j))); } }
        let door = self.entry(own, a);
        set(a, if door.0 == INF && !self.blocked[self.hi(a)] { (0.0, 0.0) } else { door });
        for c in &spine[1..] { set(*c, (INF, INF)); }
        let (mut cells, from_v, _) = self.search(field, (enter_h, enter_v), starts, from.upright(), vec![(a.0, a.1, 0.0, 0.0)], up, near)?;
        let mut set = |c: Cell, (h, v): (f32, f32)| { enter_h[self.hi(c)] = h; enter_v[self.vi(c)] = v; };
        for c in &spine[..spine.len() - 1] { set(*c, (INF, INF)); }
        set(z, self.entry(own, z));
        let (rest, _, to_v) = self.search(field, (enter_h, enter_v), vec![(z.0, z.1, 0.0, 0.0)], up, goals, to.upright(), far)?;
        cells.extend(&spine[1..]);
        cells.extend(&rest[1..]);
        Some(self.path((cells, from_v, to_v)))
    }
    fn first(&mut self, paths: &mut [Option<Path>], order: &[usize]) -> Result<(), Fail> {
        let mut queue: Vec<(usize, Option<Path>)> = order.iter().map(|k| (*k, None)).collect();
        while !queue.is_empty() {
            let (mut asked, mut rest, mut held): (Vec<_>, Vec<_>, Vec<Cell>) = (vec![], vec![], vec![]);
            for (k, guess) in queue {
                let keys = [self.p.ends[k].0.key(), self.p.ends[k].1.key()];
                if asked.len() < self.team.batch && !keys.iter().any(|key| held.contains(key)) { held.extend(keys); asked.push((k, guess)); } else { rest.push((k, guess)); }
            }
            let found = spread(asked.len(), self.lanes.len(), |n| {
                let (k, guess) = &asked[n];
                self.seek(*k, guess.as_ref()).map(|path| { let cost = self.price(*k, &path); (path, cost) })
            });
            let mut late = vec![];
            for (n, ((k, _), found)) in asked.into_iter().zip(found).enumerate() {
                let next = match found {
                    Some((path, cost)) if n == 0 || self.price(k, &path) <= cost + self.team.slack => path,
                    Some((path, _)) => { late.push((k, Some(path))); continue; }
                    None if n > 0 => { late.push((k, None)); continue; }
                    None => return Err(self.lost(k)),
                };
                self.put(k, &next, 1);
                paths[k] = Some(next);
            }
            late.extend(rest);
            queue = late;
        }
        Ok(())
    }
    fn lost(&self, k: usize) -> Fail {
        let (from, to) = self.p.ends[k];
        for t in [from, to] {
            let span = if t.upright() { &self.xs } else { &self.ys };
            let free: Vec<f64> = span.iter().copied().filter(|v| *v >= t.lo && *v <= t.hi && self.apart(&t, *v)).collect();
            if free.is_empty() { return Fail::Crowded(t.key()); }
            if !free.iter().any(|v| self.stub_clear(k, &t, *v)) { return Fail::Obstructed(exit(&t), t.key()); }
        }
        let (starts, goals) = (self.doors(k, &from, false, None), self.doors(k, &to, false, None));
        let mut lane = self.lane();
        let Some((_, from_v, to_v)) = self.search(&mut lane.field, (&self.enter_h, &self.enter_v), starts, from.upright(), goals, to.upright(), INF) else { return Fail::Lost(k) };
        for (t, v) in [(from, from_v), (to, to_v)] {
            if !self.apart(&t, v) { return if self.seats.is_empty() { Fail::Crowded(t.key()) } else { Fail::Obstructed(exit(&t), t.key()) }; }
        }
        Fail::Lost(k)
    }
    fn run(&mut self, paths: &mut [Option<Path>], order: &[usize], passes: usize) -> Result<(), Fail> {
        let fresh = passes > 0 && order.iter().all(|k| paths[*k].is_none());
        if fresh { self.first(paths, order)?; }
        for _ in fresh as usize..passes {
            for &k in order {
                let old = paths[k].take();
                if let Some(path) = &old { self.put(k, path, -1); }
                let next = match (self.seek(k, old.as_ref()).ok_or_else(|| self.lost(k)), old) {
                    (Ok(path), _) => path,
                    (Err(Fail::Crowded(_) | Fail::Obstructed(..)), Some(old)) => old,
                    (Err(fail), _) => return Err(fail),
                };
                self.put(k, &next, 1);
                paths[k] = Some(next);
            }
        }
        Ok(())
    }
    fn stays(&self, k: usize, path: &Path) -> bool {
        let (from, to) = self.p.ends[k];
        if !self.stub_clear(k, &from, path.from) || !self.stub_clear(k, &to, path.to) { return false; }
        let own = self.seats.iter().find(|s| s.edge == k).map(|s| s.rect.grown(LABEL_CLEAR));
        let spine = self.spines.get(&k);
        let shut = |c: &Cell| {
            let (a, (x, y)) = (self.hi(*c), self.point(*c));
            let mine = own.is_some_and(|z| x > z.x && x < z.x + z.w && y > z.y && y < z.y + z.h) as i16;
            self.blocked[a] || (self.fence[a] > mine && !spine.is_some_and(|s| s.contains(c)))
        };
        if path.cells.iter().any(shut) { return false; }
        spine.map_or(true, |s| path.cells.windows(s.len()).any(|w| w == &s[..]))
    }
    fn drawn(&self, paths: &[Option<Path>]) -> Vec<Vec<P>> {
        let mut out: Vec<Vec<P>> = paths.iter().enumerate().map(|(k, path)| {
            let (path, (from, to)) = (path.as_ref().unwrap(), self.p.ends[k]);
            simplify(std::iter::once(from.at(path.from)).chain(path.corners.iter().copied()).chain(std::iter::once(to.at(path.to))))
        }).collect();
        for k in 0..out.len() { while let Some(better) = self.straighter(k, &out) { out[k] = better; } }
        out
    }
    fn straighter(&self, k: usize, out: &[Vec<P>]) -> Option<Vec<P>> {
        let (pts, (from, to)) = (&out[k], self.p.ends[k]);
        let spine = self.seats.iter().find(|s| s.edge == k).map(|s| s.spine);
        for i in 1..pts.len().saturating_sub(2) {
            let (a, b) = (pts[i], pts[i + 1]);
            if (a.0 - b.0).abs() + (a.1 - b.1).abs() >= 24.0 { continue; }
            let up = pts[i - 1].0 == a.0;
            let (mut floor, mut ceil) = (f64::MIN, f64::MAX);
            if i == 1 { floor = floor.max(from.reach.0); ceil = ceil.min(from.reach.1); }
            if i + 2 == pts.len() - 1 { floor = floor.max(to.reach.0); ceil = ceil.min(to.reach.1); }
            let (av, bv) = if up { (a.0, b.0) } else { (a.1, b.1) };
            for v in [bv, av, ceil.min(floor.max(bv)), ceil.min(floor.max(av))] {
                if v < floor || v > ceil { continue; }
                let mut moved = pts.clone();
                for p in &mut moved[i - 1..=i + 2] { if up { p.0 = v } else { p.1 = v } }
                let shifted = |n: usize| moved[n] != pts[n];
                let bad = (i.saturating_sub(2)..(i + 3).min(moved.len() - 1)).filter(|n| shifted(*n) || shifted(n + 1))
                    .any(|n| self.p.nodes.iter().any(|r| r.cut(moved[n], moved[n + 1])) || presses(out, k, moved[n], moved[n + 1]) || self.intrudes(k, moved[n], moved[n + 1]));
                if bad || (shifted(0) && self.crowds(out, k, &from, moved[0])) || (shifted(moved.len() - 1) && self.crowds(out, k, &to, moved[moved.len() - 1])) { continue; }
                let next = simplify(moved.into_iter());
                if spine.is_some_and(|(s, e)| !covers(&next, s, e)) { continue; }
                return Some(next);
            }
        }
        None
    }
    fn crowds(&self, out: &[Vec<P>], k: usize, t: &Terminal, p: P) -> bool {
        out.iter().enumerate().any(|(m, other)| m != k && [(self.p.ends[m].0, other[0]), (self.p.ends[m].1, other[other.len() - 1])].iter().any(|(u, q)| u.key() == t.key() && (t.along(*q) - t.along(p)).abs() < 16.0))
    }
}

fn exit(t: &Terminal) -> R {
    let (near, across) = (t.face.min(t.line), (t.line - t.face).abs());
    if t.upright() { R { x: t.lo, y: near, w: t.hi - t.lo, h: across } } else { R { x: near, y: t.lo, w: across, h: t.hi - t.lo } }
}

fn presses(out: &[Vec<P>], k: usize, a: P, b: P) -> bool {
    let meet = |a0: f64, b0: f64, c0: f64, d0: f64| a0.max(b0).min(c0.max(d0)) > a0.min(b0).max(c0.min(d0));
    out.iter().enumerate().any(|(m, other)| m != k && other.windows(2).any(|w| {
        let (c, d) = (w[0], w[1]);
        (a.0 == b.0 && c.0 == d.0 && (a.0 - c.0).abs() < 8.0 && meet(a.1, b.1, c.1, d.1)) || (a.1 == b.1 && c.1 == d.1 && (a.1 - c.1).abs() < 8.0 && meet(a.0, b.0, c.0, d.0))
    }))
}

fn covers(pts: &[P], a: P, b: P) -> bool {
    pts.windows(2).any(|w| {
        let (c, d) = (w[0], w[1]);
        if a.0 == b.0 { c.0 == a.0 && d.0 == a.0 && c.1.min(d.1) <= a.1.min(b.1) && c.1.max(d.1) >= a.1.max(b.1) }
        else { c.1 == a.1 && d.1 == a.1 && c.0.min(d.0) <= a.0.min(b.0) && c.0.max(d.0) >= a.0.max(b.0) }
    })
}

fn walk(a: Cell, b: Cell) -> Vec<Cell> {
    assert!(a.0 == b.0 || a.1 == b.1, "slanted step");
    let step = |v: usize, w: usize| if v < w { v + 1 } else if v > w { v - 1 } else { v };
    let mut out = vec![a];
    while out[out.len() - 1] != b { let c = out[out.len() - 1]; out.push((step(c.0, b.0), step(c.1, b.1))); }
    out
}

fn simplify(points: impl Iterator<Item = P>) -> Vec<P> {
    let mut out: Vec<P> = vec![];
    for q in points {
        if out.last() == Some(&q) { continue; }
        if out.len() >= 2 {
            let (a, b) = (out[out.len() - 2], out[out.len() - 1]);
            if (a.0 == b.0 && b.0 == q.0) || (a.1 == b.1 && b.1 == q.1) { out.pop(); }
        }
        out.push(q);
    }
    out
}

pub fn route_cost(routes: &[Vec<P>]) -> f64 {
    let mut cost = 0.0;
    let mut segs = vec![];
    for (r, pts) in routes.iter().enumerate() {
        cost += pts.len().saturating_sub(2) as f64 * 40.0;
        for w in pts.windows(2) { cost += (w[0].0 - w[1].0).abs() + (w[0].1 - w[1].1).abs(); segs.push((r, w[0], w[1])); }
    }
    let order = |a: f64, b: f64| if a < b { (a, b) } else { (b, a) };
    for (m, p) in segs.iter().enumerate() {
        for q in &segs[m + 1..] {
            if p.0 == q.0 { continue; }
            let (pv, qv) = (p.1.0 == p.2.0, q.1.0 == q.2.0);
            if pv != qv {
                let (v, h) = if pv { (p, q) } else { (q, p) };
                let ((x0, x1), (y0, y1)) = (order(h.1.0, h.2.0), order(v.1.1, v.2.1));
                if v.1.0 > x0 && v.1.0 < x1 && h.1.1 > y0 && h.1.1 < y1 { cost += 160.0; }
            } else if (if pv { p.1.0 - q.1.0 } else { p.1.1 - q.1.1 }).abs() < TOUCHING {
                let ((p0, p1), (q0, q1)) = if pv { (order(p.1.1, p.2.1), order(q.1.1, q.2.1)) } else { (order(p.1.0, p.2.0), order(q.1.0, q.2.0)) };
                cost += (p1.min(q1) - p0.max(q0)).max(0.0) * 60.0;
            }
        }
    }
    cost
}

struct Ground { obstacles: Vec<R>, borders: Vec<(P, P)>, exits: Vec<R> }

fn hugging(route: &[P], (w, h): (f64, f64), tight: bool) -> Vec<(R, (P, P))> {
    let length = |s: &(P, P)| (s.0.0 - s.1.0).abs() + (s.0.1 - s.1.1).abs();
    let mut own: Vec<(P, P)> = route.windows(2).map(|p| (p[0], p[1])).collect();
    own.sort_by(|a, b| length(b).total_cmp(&length(a)));
    let upright = |s: &(P, P)| (s.0.0 - s.1.0).abs() < 0.5;
    let mut out: Vec<(R, (P, P))> = vec![];
    let whole = |x: f64, y: f64| R { x: (x + 0.5).floor(), y: (y + 0.5).floor(), w, h };
    if tight {
        for s in &own {
            let (a, b) = *s;
            let up = upright(s);
            let (lo, hi) = if up { (a.1.min(b.1), a.1.max(b.1) - h) } else { (a.0.min(b.0), a.0.max(b.0) - w) };
            let mut v = lo;
            while v <= hi {
                for across in if up { [a.0 + BESIDE, a.0 - w - BESIDE] } else { [a.1 - h - 4.0, a.1 + 4.0] } { out.push((if up { whole(across, v) } else { whole(v, across) }, *s)); }
                v += 4.0;
            }
        }
        return out;
    }
    let ordered: Vec<(P, P)> = own.iter().filter(|s| upright(s)).chain(own.iter().filter(|s| !upright(s))).copied().collect();
    for on in [true, false] {
        for s in &ordered {
            let (a, b) = *s;
            let up = upright(s);
            let (lo, hi, pitch) = if up { (a.1.min(b.1) + 6.0, a.1.max(b.1) - h - 14.0, 16.0) } else { (a.0.min(b.0) + 8.0, a.0.max(b.0) - w - 8.0, 20.0) };
            let mid = (lo + hi) / 2.0;
            let across: Vec<f64> = match (on, up) { (true, true) => vec![a.0 - w / 2.0], (true, false) => vec![a.1 - h / 2.0], (false, true) => vec![a.0 + BESIDE, a.0 - w - BESIDE], (false, false) => vec![a.1 - h - 4.0, a.1 + 4.0] };
            let mut k = 0.0;
            while k <= f64::max(16.0, (hi - lo) / pitch) {
                let shift = k * pitch / 2.0;
                for v in if k == 0.0 { vec![mid] } else { vec![mid - shift, mid + shift] } {
                    if v < lo || v > hi { continue; }
                    for c in &across { out.push((if up { whole(*c, v) } else { whole(v, *c) }, *s)); }
                }
                k += 1.0;
            }
        }
    }
    out
}

fn clutter(r: &R, labels: &[R], obstacles: &[R]) -> f64 {
    labels.iter().map(|p| p.area(r) + if p.overlaps(r, 10.0) { 120.0 } else { 0.0 }).sum::<f64>() + obstacles.iter().map(|o| o.area(r) + if o.overlaps(r, 6.0) { 40.0 } else { 0.0 }).sum::<f64>()
}

struct Near { along: (P, P), lines: Vec<(P, P)>, obstacles: Vec<R>, borders: Vec<(P, P)> }

fn near(along: (P, P), k: usize, (w, h): (f64, f64), routes: &[Vec<P>], g: &Ground) -> Near {
    let (a, b) = along;
    let strip = R { x: a.0.min(b.0) - w - 20.0, y: a.1.min(b.1) - h - 20.0, w: (a.0 - b.0).abs() + 2.0 * w + 40.0, h: (a.1 - b.1).abs() + 2.0 * h + 40.0 };
    let meets = |s: &(P, P)| s.0.0.max(s.1.0) >= strip.x && s.0.0.min(s.1.0) <= strip.x + strip.w && s.0.1.max(s.1.1) >= strip.y && s.0.1.min(s.1.1) <= strip.y + strip.h;
    Near {
        along,
        lines: routes.iter().enumerate().filter(|(m, _)| *m != k).flat_map(|(_, pts)| pts.windows(2).map(|w| (w[0], w[1]))).filter(meets).collect(),
        obstacles: g.obstacles.iter().copied().filter(|o| o.overlaps(&strip, 0.0)).collect(),
        borders: g.borders.iter().copied().filter(meets).collect(),
    }
}

fn place(q: &Request, routes: &[Vec<P>], g: &Ground, seats: &[Seat]) -> (Vec<Option<R>>, Vec<usize>) {
    let mut placed: Vec<R> = seats.iter().map(|s| s.rect).collect();
    let (mut labels, mut crowded) = (vec![None; routes.len()], vec![]);
    for (k, route) in routes.iter().enumerate() {
        let Some(size) = q.sizes[k] else { continue };
        if let Some(s) = seats.iter().find(|s| s.edge == k) { labels[k] = Some(s.rect); continue; }
        let (mut chosen, mut least) = (None, f64::INFINITY);
        let mut local: Vec<Near> = vec![];
        for (r, along) in hugging(route, size, false) {
            let at = local.iter().position(|n| n.along == along).unwrap_or_else(|| { local.push(near(along, k, size, routes, g)); local.len() - 1 });
            let n = &local[at];
            if n.obstacles.iter().any(|o| o.overlaps(&r, LABEL_GAP)) || n.borders.iter().any(|s| r.apart(s.0, s.1) < LABEL_GAP) || placed.iter().any(|p| p.overlaps(&r, LABEL_GAP)) { continue; }
            if n.lines.iter().any(|s| r.apart(s.0, s.1) < LABEL_CLEAR) { continue; }
            let c = clutter(&r, &placed, &n.obstacles);
            if c < least { chosen = Some(r); least = c; }
            if c == 0.0 { break; }
        }
        match chosen { Some(r) => { placed.push(r); labels[k] = Some(r); } None => crowded.push(k) }
    }
    (labels, crowded)
}

fn spine_of(route: &[P], r: &R, (a, b): (P, P)) -> Option<(P, P)> {
    let up = (a.0 - b.0).abs() < 0.5;
    let axis = |p: P| if up { p.1 } else { p.0 };
    let (near, far) = if up { (r.y, r.y + r.h) } else { (r.x, r.x + r.w) };
    let (start, end) = (axis(a), axis(b));
    let (lo, hi) = (start.min(end), start.max(end));
    let trim = |p: P, q: P, (l, h): P| if p != q { (l, h) } else if axis(p) == lo { (l.max(lo + STUB), h) } else { (l, h.min(hi - STUB)) };
    let (from, to) = trim(route[route.len() - 1], b, trim(route[0], a, (lo.max(near - LABEL_CLEAR), hi.min(far + LABEL_CLEAR))));
    if to - from < 24.0 || from >= far || to <= near { return None; }
    let at = |v: f64| if up { (a.0, v) } else { (v, a.1) };
    Some(if start < end { (at(from), at(to)) } else { (at(to), at(from)) })
}

fn seat_for(k: usize, size: (f64, f64), routes: &[Vec<P>], g: &Ground, seats: &[Seat]) -> Option<Seat> {
    let seated: Vec<R> = seats.iter().map(|s| s.rect).collect();
    let (mut chosen, mut least) = (None, f64::INFINITY);
    let mut local: Vec<Near> = vec![];
    for (r, along) in hugging(&routes[k], size, false).into_iter().chain(hugging(&routes[k], size, true)) {
        let at = local.iter().position(|n| n.along == along).unwrap_or_else(|| { local.push(near(along, k, size, routes, g)); local.len() - 1 });
        let n = &local[at];
        if n.obstacles.iter().any(|o| o.overlaps(&r, LABEL_GAP)) || g.exits.iter().any(|e| e.overlaps(&r, LABEL_CLEAR)) || n.borders.iter().any(|s| r.apart(s.0, s.1) < LABEL_GAP)
            || seated.iter().any(|s| s.overlaps(&r, LABEL_GAP)) || seats.iter().any(|s| r.grown(LABEL_CLEAR).cut(s.spine.0, s.spine.1)) { continue; }
        let Some(spine) = spine_of(&routes[k], &r, along) else { continue };
        if seats.iter().any(|s| s.rect.grown(LABEL_CLEAR).cut(spine.0, spine.1)) { continue; }
        let c = clutter(&r, &seated, &n.obstacles) + n.lines.iter().filter(|s| r.apart(s.0, s.1) < LABEL_CLEAR).count() as f64 * 1e6;
        if c < least { chosen = Some(Seat { edge: k, rect: r, spine }); least = c; }
    }
    chosen
}

#[derive(Clone, Copy, Debug)]
pub struct Setting { pub tracks: usize, pub long: bool, pub edged: bool, pub first: usize, pub moved: usize, pub polish: bool, pub team: Team }

#[derive(Clone, Copy, Debug)]
pub struct Team { pub lanes: usize, pub batch: usize, pub slack: f32 }

pub struct Drawing { pub routes: Vec<Vec<P>>, pub labels: Vec<Option<R>> }

pub enum Trouble { Crowded(Cell), Cramped(usize) }

impl From<Fail> for Trouble {
    fn from(fail: Fail) -> Trouble {
        match fail {
            Fail::Crowded(at) | Fail::Obstructed(_, at) => Trouble::Crowded(at),
            Fail::Lost(edge) => Trouble::Cramped(edge),
        }
    }
}

fn carried(g: &Grid, path: Path) -> Path {
    let at = |c: &P| (find(&g.xs, c.0), find(&g.ys, c.1));
    let mut cells = vec![at(&path.corners[0])];
    for w in path.corners.windows(2) { cells.extend(&walk(at(&w[0]), at(&w[1]))[1..]); }
    Path { cells, ..path }
}

pub fn draw(q: &Request, p: &Plan, setting: Setting) -> Result<Drawing, Trouble> {
    if q.edges.is_empty() { return Ok(Drawing { routes: vec![], labels: vec![] }); }
    let Setting { tracks, long, edged, first, moved, polish, team } = setting;
    let order: Vec<usize> = if long { p.short.iter().rev().copied().collect() } else { p.short.clone() };
    let mut paths: Vec<Option<Path>> = vec![None; q.edges.len()];
    let mut grid = Grid::new(q, p, (tracks, edged, team), vec![], &[]);
    grid.run(&mut paths, &order, first)?;
    let mut routes = grid.drawn(&paths);
    let mut ground = Ground { obstacles: p.nodes.iter().chain(&p.headers).copied().collect(), borders: vec![], exits: vec![] };
    for f in &p.frames {
        let (a, b, c, d) = ((f.x, f.y), (f.x + f.w, f.y), (f.x + f.w, f.y + f.h), (f.x, f.y + f.h));
        ground.borders.extend([(a, b), (b, c), (c, d), (d, a)]);
    }
    let mut seats: Vec<Seat> = vec![];
    let mut settled = true;
    for _ in 0..200 {
        let (labels, crowded) = place(q, &routes, &ground, &seats);
        if crowded.is_empty() && settled {
            if polish && !seats.is_empty() && grid.run(&mut paths, &p.short, 1).is_ok() {
                let better = grid.drawn(&paths);
                if route_cost(&better) < route_cost(&routes) {
                    let (shifted, crowded) = place(q, &better, &ground, &seats);
                    if crowded.is_empty() { return Ok(Drawing { routes: better, labels: shifted }); }
                }
            }
            return Ok(Drawing { routes, labels });
        }
        let before = seats.len();
        for k in crowded {
            let Some(size) = q.sizes[k] else { continue };
            match seat_for(k, size, &routes, &ground, &seats) {
                Some(seat) => seats.push(seat),
                None if seats.len() == before => return Err(Trouble::Cramped(k)),
                None => {}
            }
        }
        let kept: Vec<Path> = paths.iter().flatten().cloned().collect();
        let mut next = Grid::new(q, p, (tracks, edged, team), seats.clone(), &kept);
        let mut trial: Vec<Option<Path>> = kept.into_iter().map(|path| Some(carried(&next, path))).collect();
        let stale: Vec<usize> = p.short.iter().copied().filter(|k| !trial[*k].as_ref().is_some_and(|path| next.stays(*k, path))).collect();
        for k in &stale { trial[*k] = None; }
        for (k, path) in trial.iter().enumerate() { if let Some(path) = path { next.put(k, path, 1); } }
        match next.run(&mut trial, &stale, moved) {
            Ok(()) => { paths = trial; routes = next.drawn(&paths); settled = true; grid = next; }
            Err(Fail::Obstructed(exit, at)) => {
                let count = seats.len();
                seats.retain(|s| !exit.overlaps(&s.rect, LABEL_CLEAR));
                if seats.len() == count { return Err(Trouble::Crowded(at)); }
                ground.exits.push(exit);
                settled = false;
            }
            Err(fail) => return Err(fail.into()),
        }
    }
    Err(Trouble::Cramped(seats.first().map_or(0, |s| s.edge)))
}
