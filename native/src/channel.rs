use crate::place::{side_of, Placement, Rect, Side};
use std::collections::HashMap;

const BEND: f32 = 40.0;
const CROSS: f32 = 160.0;
const FRAME: f32 = 300.0;
const SHARED: f32 = 60.0;
const SLACK: f32 = 40.0;
const PRESS: f64 = 20.0;
const TRACK: f32 = 16.0;
const WIRE: f32 = 10.0;
const STUB: f64 = 20.0;
const CLEAR: f64 = 12.0;
const INSET: f64 = 24.0;
const MARGIN: f64 = 48.0;
const MERGE: f64 = 8.0;
const OFF_CENTER: f32 = 0.3;
const CLASH: f32 = 1000.0;
const INF: f32 = f32::INFINITY;

#[derive(Clone, Copy, Debug, Default)]
pub struct Routed {
    pub length: f64,
    pub bends: f64,
    pub crossings: f64,
    pub shared: f64,
    pub clashes: f64,
    pub lost: f64,
}

impl Routed {
    pub fn cost(&self) -> f64 {
        self.length + self.bends * BEND as f64 + self.crossings * CROSS as f64 + self.shared * PRESS + self.clashes * CLASH as f64 + self.lost * 100_000.0
    }
}

struct Axis { lines: Vec<f64>, center: Vec<f32>, size: Vec<f32> }

impl Axis {
    fn new(mut lines: Vec<f64>) -> Axis {
        lines.sort_by(f64::total_cmp);
        let mut kept: Vec<f64> = Vec::with_capacity(lines.len());
        for v in lines { if kept.last().map_or(true, |&last| v - last >= MERGE) { kept.push(v); } }
        let center = kept.windows(2).map(|w| ((w[0] + w[1]) / 2.0) as f32).collect();
        let size = kept.windows(2).map(|w| (w[1] - w[0]) as f32).collect();
        Axis { lines: kept, center, size }
    }
    fn len(&self) -> usize { self.center.len() }
    fn cell(&self, v: f64) -> usize { self.lines.partition_point(|&l| l <= v).saturating_sub(1).min(self.len() - 1) }
}

#[derive(Clone, Copy)]
struct Gate { side: Side, slot: usize, lane: usize, lo: f64, hi: f64 }

const NONE: u8 = 0;
const START: u8 = 1;
const TURN: u8 = 2;
const LOWER: u8 = 3;
const HIGHER: u8 = 4;

fn widen(span: &mut (usize, usize), at: usize) {
    span.0 = span.0.min(at);
    span.1 = span.1.max(at);
}

pub struct Channels {
    cols: Axis,
    rows: Axis,
    blocked: Vec<bool>,
    step_h: Vec<f32>,
    step_v: Vec<f32>,
    demand_h: Vec<f32>,
    demand_v: Vec<f32>,
    enter_h: Vec<f32>,
    enter_v: Vec<f32>,
    taken: Vec<f32>,
    member: Vec<u64>,
    h: Vec<f32>,
    v: Vec<f32>,
    rest: Vec<f32>,
    from_h: Vec<u8>,
    from_v: Vec<u8>,
    row_span: Vec<(usize, usize)>,
    col_span: Vec<(usize, usize)>,
    rest_x: Vec<f32>,
}

impl Channels {
    fn new(nodes: &[Rect], frames: &[Rect], count: usize) -> Channels {
        let all = || nodes.iter().chain(frames);
        let low = |f: fn(&Rect) -> f64| all().map(f).fold(f64::INFINITY, f64::min) - MARGIN;
        let high = |f: fn(&Rect) -> f64| all().map(f).fold(f64::NEG_INFINITY, f64::max) + MARGIN;
        let mut x = vec![low(|r| r.x), high(Rect::right)];
        let mut y = vec![low(|r| r.y), high(Rect::bottom)];
        for r in nodes { x.extend([r.x - CLEAR, r.right() + CLEAR]); y.extend([r.y - STUB, r.bottom() + STUB]); }
        for r in frames { x.extend([r.x, r.right()]); y.extend([r.y, r.bottom()]); }
        let (cols, rows) = (Axis::new(x), Axis::new(y));
        let (nc, nr) = (cols.len(), rows.len());
        let size = nc * nr;
        let mut blocked = vec![false; size];
        let mut member = vec![0u64; size];
        let cover = |r: Rect, act: &mut dyn FnMut(usize)| {
            let (c0, c1) = (cols.center.partition_point(|&c| c as f64 <= r.x), cols.center.partition_point(|&c| (c as f64) < r.right()));
            let (r0, r1) = (rows.center.partition_point(|&c| c as f64 <= r.y), rows.center.partition_point(|&c| (c as f64) < r.bottom()));
            for j in r0..r1 { for i in c0..c1 { act(j * nc + i); } }
        };
        for r in nodes { cover(Rect { x: r.x - CLEAR, y: r.y - STUB, width: r.width + 2.0 * CLEAR, height: r.height + 2.0 * STUB }, &mut |k| blocked[k] = true); }
        for (b, r) in frames.iter().enumerate().take(64) { cover(*r, &mut |k| member[k] |= 1 << b); }
        let mut step_h = vec![INF; size];
        let mut step_v = vec![INF; size];
        for j in 0..nr {
            for i in 0..nc {
                let k = j * nc + i;
                if i + 1 < nc { step_h[k] = cols.center[i + 1] - cols.center[i] + FRAME * (member[k] ^ member[k + 1]).count_ones() as f32; }
                if j + 1 < nr { step_v[k] = rows.center[j + 1] - rows.center[j] + FRAME * (member[k] ^ member[k + nc]).count_ones() as f32; }
            }
        }
        let mut grid = Channels {
            cols, rows, step_h, step_v, blocked,
            demand_h: vec![0.0; size], demand_v: vec![0.0; size], enter_h: vec![0.0; size], enter_v: vec![0.0; size],
            taken: vec![0.0; count * 4 * nc.max(nr)],
            member, h: vec![INF; size], v: vec![INF; size], rest: vec![0.0; size], from_h: vec![NONE; size], from_v: vec![NONE; size],
            row_span: vec![(usize::MAX, 0); nr], col_span: vec![(usize::MAX, 0); nc],
            rest_x: vec![0.0; nc],
        };
        for k in 0..size { grid.price(k); }
        grid
    }

    fn over(&self, k: usize) -> (f32, f32) {
        let nc = self.cols.len();
        let (i, j) = (k % nc, k / nc);
        let press = |demand: f32, room: f32, len: f32| (demand - room / WIRE).clamp(0.0, 1.0) * len;
        (press(self.demand_h[k], self.rows.size[j], self.cols.size[i]), press(self.demand_v[k], self.cols.size[i], self.rows.size[j]))
    }

    fn price(&mut self, k: usize) {
        if self.blocked[k] { self.enter_h[k] = INF; self.enter_v[k] = INF; return; }
        let (h, v) = self.over(k);
        self.enter_h[k] = h * SHARED + self.demand_v[k] * CROSS;
        self.enter_v[k] = v * SHARED + self.demand_h[k] * CROSS;
    }

    fn gate(&self, slot: usize, r: &Rect, side: Side) -> Gate {
        let lane = match side {
            Side::Top => self.rows.cell(r.y - STUB + MERGE),
            Side::Bottom => self.rows.cell(r.bottom() + STUB - MERGE),
            Side::Left => self.cols.cell(r.x - STUB + MERGE),
            Side::Right => self.cols.cell(r.right() + STUB - MERGE),
        };
        let (lo, hi) = if side.upright() { (r.x + INSET, r.right() - INSET) } else { (r.y + INSET, r.bottom() - INSET) };
        Gate { side, slot, lane, lo, hi }
    }

    fn seats(&self, g: Gate, mut visit: impl FnMut(usize, f32, usize)) {
        let nc = self.cols.len();
        let axis = if g.side.upright() { &self.cols } else { &self.rows };
        let center = ((g.lo + g.hi) / 2.0) as f32;
        for n in axis.cell(g.lo)..=axis.cell(g.hi) {
            let room = (axis.lines[n + 1].min(g.hi) - axis.lines[n].max(g.lo)).max(0.0) as f32;
            let place = (axis.center[n]).clamp(g.lo as f32, g.hi as f32);
            let used = (g.slot * 4 + g.side as usize) * self.cols.len().max(self.rows.len()) + n;
            let clash = (self.taken[used] + 1.0 - (room / TRACK).max(1.0)).clamp(0.0, 1.0);
            let free = (0..3).map(|d| match g.side {
                Side::Top => g.lane.saturating_sub(d) * nc + n,
                Side::Bottom => (g.lane + d).min(self.rows.len() - 1) * nc + n,
                Side::Left => n * nc + g.lane.saturating_sub(d),
                Side::Right => n * nc + (g.lane + d).min(nc - 1),
            }).find(|&k| !self.blocked[k]);
            if let Some(k) = free { visit(k, STUB as f32 + OFF_CENTER * (place - center).abs() + clash * CLASH, used); }
        }
    }

    fn route(&mut self, from: Gate, to: Gate, out: &mut Routed) {
        let (nc, nr) = (self.cols.len(), self.rows.len());
        let mut ends: [(usize, f32); 64] = [(0, 0.0); 64];
        let mut finals = 0;
        self.seats(to, |k, cost, _| if finals < 64 { ends[finals] = (k, cost); finals += 1; });
        let mut starts: [(usize, f32); 64] = [(0, 0.0); 64];
        let mut count = 0;
        self.seats(from, |k, cost, _| if count < 64 { starts[count] = (k, cost); count += 1; });
        let straight_in = to.side.upright();
        let goal = if finals == 0 { 0 } else { self.member[ends[finals / 2].0] };
        for i in 0..nc {
            let x = self.cols.center[i];
            self.rest_x[i] = (if straight_in { (to.lo as f32 - x).max(x - to.hi as f32).max(0.0) } else { (x - self.cols.center[to.lane]).abs() } - SLACK).max(0.0);
        }
        for j in 0..nr {
            let y = self.rows.center[j];
            let rest = (if straight_in { (y - self.rows.center[to.lane]).abs() } else { (to.lo as f32 - y).max(y - to.hi as f32).max(0.0) } - SLACK).max(0.0);
            let row = j * nc..(j + 1) * nc;
            for ((slot, x), member) in self.rest[row.clone()].iter_mut().zip(&self.rest_x).zip(&self.member[row]) { *slot = rest + x + (member ^ goal).count_ones() as f32 * FRAME; }
        }
        self.h.fill(INF);
        self.v.fill(INF);
        self.row_span.fill((usize::MAX, 0));
        self.col_span.fill((usize::MAX, 0));
        for &(k, cost) in &starts[..count] {
            if from.side.upright() { self.v[k] = cost; self.from_v[k] = START; widen(&mut self.col_span[k % nc], k / nc); } else { self.h[k] = cost; self.from_h[k] = START; widen(&mut self.row_span[k / nc], k % nc); }
        }
        let mut best = (INF, usize::MAX);
        loop {
            let mut active = false;
            for i in 0..nc {
                let (lo, hi) = std::mem::replace(&mut self.col_span[i], (usize::MAX, 0));
                if lo > hi { continue; }
                active = true;
                let offer = |k: usize, cost: f32, pred: u8, grid: &mut Channels| -> bool {
                    if cost >= grid.v[k] || cost + grid.rest[k] >= best.0 { return false; }
                    grid.v[k] = cost;
                    grid.from_v[k] = pred;
                    true
                };
                for j in lo..=hi {
                    let k = j * nc + i;
                    if self.v[k] + BEND < self.h[k] { self.h[k] = self.v[k] + BEND; self.from_h[k] = TURN; widen(&mut self.row_span[j], i); }
                }
                for j in lo + 1..nr {
                    let k = j * nc + i;
                    let cost = self.v[k - nc] + self.step_v[k - nc] + self.enter_v[k];
                    if offer(k, cost, LOWER, self) {
                        if cost + BEND < self.h[k] { self.h[k] = cost + BEND; self.from_h[k] = TURN; widen(&mut self.row_span[j], i); }
                    } else if j > hi { break; }
                }
                for j in (0..hi).rev() {
                    let k = j * nc + i;
                    let cost = self.v[k + nc] + self.step_v[k] + self.enter_v[k];
                    if offer(k, cost, HIGHER, self) {
                        if cost + BEND < self.h[k] { self.h[k] = cost + BEND; self.from_h[k] = TURN; widen(&mut self.row_span[j], i); }
                    } else if j < lo { break; }
                }
            }
            for &(k, extra) in &ends[..finals] {
                let cost = if straight_in { self.v[k] } else { self.h[k] } + extra;
                if cost < best.0 { best = (cost, k); }
            }
            for j in 0..nr {
                let (lo, hi) = std::mem::replace(&mut self.row_span[j], (usize::MAX, 0));
                if lo > hi { continue; }
                active = true;
                let base = j * nc;
                let offer = |k: usize, cost: f32, pred: u8, grid: &mut Channels| -> bool {
                    if cost >= grid.h[k] || cost + grid.rest[k] >= best.0 { return false; }
                    grid.h[k] = cost;
                    grid.from_h[k] = pred;
                    true
                };
                for i in lo..=hi {
                    let k = base + i;
                    if self.h[k] + BEND < self.v[k] { self.v[k] = self.h[k] + BEND; self.from_v[k] = TURN; widen(&mut self.col_span[i], j); }
                }
                for i in lo + 1..nc {
                    let k = base + i;
                    let cost = self.h[k - 1] + self.step_h[k - 1] + self.enter_h[k];
                    if offer(k, cost, LOWER, self) {
                        if cost + BEND < self.v[k] { self.v[k] = cost + BEND; self.from_v[k] = TURN; widen(&mut self.col_span[i], j); }
                    } else if i > hi { break; }
                }
                for i in (0..hi).rev() {
                    let k = base + i;
                    let cost = self.h[k + 1] + self.step_h[k] + self.enter_h[k];
                    if offer(k, cost, HIGHER, self) {
                        if cost + BEND < self.v[k] { self.v[k] = cost + BEND; self.from_v[k] = TURN; widen(&mut self.col_span[i], j); }
                    } else if i < lo { break; }
                }
            }
            for &(k, extra) in &ends[..finals] {
                let cost = if straight_in { self.v[k] } else { self.h[k] } + extra;
                if cost < best.0 { best = (cost, k); }
            }
            if !active { break; }
        }
        if best.1 == usize::MAX { out.lost += 1.0; return; }
        out.length += 2.0 * STUB;
        let mut k = best.1;
        let mut upright = straight_in;
        self.claim(to, k, out);
        loop {
            let pred = if upright { self.from_v[k] } else { self.from_h[k] };
            match pred {
                TURN => { out.bends += 1.0; upright = !upright; }
                LOWER | HIGHER => {
                    let (over_h, over_v) = self.over(k);
                    let next = match (upright, pred) { (true, LOWER) => k - nc, (true, _) => k + nc, (false, LOWER) => k - 1, (false, _) => k + 1 };
                    if upright {
                        out.length += (self.rows.center[k / nc] - self.rows.center[next / nc]).abs() as f64;
                        out.crossings += self.demand_h[k] as f64;
                        out.shared += over_v as f64;
                        self.demand_v[k] += 0.5;
                        self.demand_v[next] += 0.5;
                    } else {
                        out.length += (self.cols.center[k % nc] - self.cols.center[next % nc]).abs() as f64;
                        out.crossings += self.demand_v[k] as f64;
                        out.shared += over_h as f64;
                        self.demand_h[k] += 0.5;
                        self.demand_h[next] += 0.5;
                    }
                    self.price(k);
                    self.price(next);
                    k = next;
                }
                _ => break,
            }
        }
        self.claim(from, k, out);
    }

    fn claim(&mut self, g: Gate, cell: usize, out: &mut Routed) {
        let mut hit = None;
        self.seats(g, |k, cost, used| if k == cell { hit = Some((used, cost)); });
        if let Some((used, cost)) = hit {
            if cost >= CLASH { out.clashes += 1.0; }
            self.taken[used] += 1.0;
        }
    }
}

pub fn route_channels(placement: &Placement, ends: &[(&str, &str)]) -> Routed {
    let index: HashMap<&str, usize> = placement.boxes.iter().enumerate().map(|(k, b)| (b.id.as_str(), k)).collect();
    let nodes: Vec<Rect> = placement.boxes.iter().filter(|b| b.leaf).map(|b| b.rect).collect();
    let frames: Vec<Rect> = placement.boxes.iter().filter(|b| !b.leaf).map(|b| b.rect).collect();
    let mut grid = Channels::new(&nodes, &frames, placement.boxes.len());
    let span = |s: &Rect, t: &Rect| (s.x + s.width / 2.0 - t.x - t.width / 2.0).abs() + (s.y + s.height / 2.0 - t.y - t.height / 2.0).abs();
    let mut order: Vec<(f64, usize, usize)> = ends.iter().filter_map(|(s, t)| {
        let (s, t) = (*index.get(s)?, *index.get(t)?);
        Some((span(&placement.boxes[s].rect, &placement.boxes[t].rect), s, t))
    }).collect();
    order.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut out = Routed::default();
    for (_, s, t) in order {
        let (a, b) = (placement.boxes[s].rect, placement.boxes[t].rect);
        let side = side_of(&a, &b);
        let (from, to) = (grid.gate(s, &a, side), grid.gate(t, &b, side.opposite()));
        grid.route(from, to, &mut out);
    }
    out
}
