use crate::place::{side_of, Placement, Side};
use std::collections::HashMap;

const BEND: f32 = 40.0;
const CROSS: f32 = 160.0;
const PRESSED: f32 = 160.0;
const LATTICE: f32 = 16.0;
const STUB: f32 = 20.0;
const INSET: f32 = 24.0;
const PITCH: f32 = 32.0;
const CLEAR: f32 = 12.0;
const FIT: (f64, f64, f64) = (1600.0, 1000.0, 0.4);

pub fn fit_penalty(placement: &Placement) -> f64 {
    (FIT.2 / (FIT.0 / placement.width).min(FIT.1 / placement.height)).max(1.0)
}

#[derive(Clone, Copy)]
struct Port { key: usize, face: f32, line: f32, lo: f32, hi: f32, at: f32, pull: f32, upright: bool }

#[derive(Clone, Copy)]
struct Seg { upright: bool, at: f32, lo: f32, hi: f32 }

fn seg(upright: bool, at: f32, a: f32, b: f32) -> Seg { Seg { upright, at, lo: a.min(b), hi: a.max(b) } }

#[derive(Default)]
struct Spans { lo: Vec<f32>, hi: Vec<f32>, start: Vec<f32>, end: Vec<f32> }

impl Spans {
    fn clear(&mut self) { self.lo.clear(); self.hi.clear(); self.start.clear(); self.end.clear(); }

    fn detour(&self, s: Seg) -> f32 {
        let n = self.lo.len();
        let (lo, hi, start, end) = (&self.lo[..n], &self.hi[..n], &self.start[..n], &self.end[..n]);
        let (mut before, mut after) = (0f32, 0f32);
        for k in 0..n {
            let hit = (s.at > lo[k]) & (s.at < hi[k]) & (s.lo < end[k]) & (s.hi > start[k]);
            let mask = if hit { 1.0 } else { 0.0 };
            before = before.max((s.at - lo[k] + 4.0) * mask);
            after = after.max((hi[k] - s.at + 4.0) * mask);
        }
        let shift = before.min(after);
        if shift > 0.0 { 2.0 * shift.min(400.0) + 3.0 * BEND } else { 0.0 }
    }
}

#[derive(Default)]
struct Lane { segs: Vec<(f32, f32, f32)>, lo: Vec<f32>, hi: Vec<f32>, at: Vec<f32> }

impl Lane {
    fn arrange(&mut self) {
        self.segs.sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
        self.at.clear(); self.lo.clear(); self.hi.clear();
        self.at.extend(self.segs.iter().map(|s| s.0));
        self.lo.extend(self.segs.iter().map(|s| s.1));
        self.hi.extend(self.segs.iter().map(|s| s.2));
    }

    fn pressed(&self) -> usize {
        self.segs.iter().enumerate().map(|(n, s)| self.segs[n + 1..].iter().take_while(|t| t.0 - s.0 < LATTICE).filter(|t| s.2.min(t.2) > s.1.max(t.1)).count()).sum()
    }

    fn crossed(&self, at: f32, lo: f32, hi: f32) -> u32 {
        let (from, to) = (self.at.partition_point(|&v| v <= lo), self.at.partition_point(|&v| v < hi));
        if from >= to { return 0; }
        self.lo[from..to].iter().zip(&self.hi[from..to]).map(|(&l, &h)| ((at > l) & (at < h)) as u32).sum()
    }
}

pub struct Estimator {
    ends: Vec<(usize, usize)>,
    ports: Vec<Port>,
    order: Vec<u32>,
    columns: Spans,
    rows: Spans,
    upright: Lane,
    flat: Lane,
}

impl Estimator {
    pub fn new(placement: &Placement, ends: &[(&str, &str)]) -> Estimator {
        let index: HashMap<&str, usize> = placement.boxes.iter().enumerate().map(|(k, b)| (b.id.as_str(), k)).collect();
        let ends = ends.iter().filter_map(|(s, t)| Some((*index.get(s)?, *index.get(t)?))).collect();
        Estimator { ends, ports: Vec::new(), order: Vec::new(), columns: Spans::default(), rows: Spans::default(), upright: Lane::default(), flat: Lane::default() }
    }

    fn seat(&mut self) -> bool {
        let ports = &mut self.ports;
        self.order.clear();
        self.order.extend(0..ports.len() as u32);
        self.order.sort_unstable_by(|&a, &b| { let (a, b) = (&ports[a as usize], &ports[b as usize]); a.key.cmp(&b.key).then(a.pull.total_cmp(&b.pull)) });
        let mut k = 0;
        while k < self.order.len() {
            let head = ports[self.order[k] as usize];
            let end = k + self.order[k..].iter().take_while(|&&n| ports[n as usize].key == head.key).count();
            let last = (end - k - 1) as f32;
            let room = (head.hi - head.lo).max(0.0);
            if last > (room / LATTICE).floor() { return false; }
            let pitch = if last > 0.0 { PITCH.min(room / last) } else { 0.0 };
            let center = (head.lo + head.hi) / 2.0;
            let slack = ((room - pitch * last) / 2.0).max(0.0);
            for (n, &m) in self.order[k..end].iter().enumerate() {
                let base = center + (n as f32 - last / 2.0) * pitch;
                let p = &mut ports[m as usize];
                p.at = p.pull.clamp(base - slack, base + slack);
            }
            k = end;
        }
        true
    }

    pub fn cost(&mut self, placement: &Placement) -> f64 {
        let boxes = &placement.boxes;
        self.ports.clear();
        for &(s, t) in &self.ends {
            let (a, b) = (boxes[s].rect, boxes[t].rect);
            let side = side_of(&a, &b);
            for (node, r, side, other) in [(s, a, side, b), (t, b, side.opposite(), a)] {
                let (start, end, pull) = if side.upright() { (r.x, r.right(), other.x + other.width / 2.0) } else { (r.y, r.bottom(), other.y + other.height / 2.0) };
                let (face, out) = match side { Side::Top => (r.y, -STUB), Side::Bottom => (r.bottom(), STUB), Side::Left => (r.x, -STUB), Side::Right => (r.right(), STUB) };
                self.ports.push(Port { key: node * 4 + side as usize, face: face as f32, line: face as f32 + out, lo: start as f32 + INSET, hi: end as f32 - INSET, at: 0.0, pull: pull as f32, upright: side.upright() });
            }
        }
        if !self.seat() { return f64::INFINITY; }
        self.columns.clear();
        self.rows.clear();
        for r in boxes.iter().filter(|b| b.leaf).map(|b| b.rect) {
            let (x0, x1, y0, y1) = (r.x as f32, r.right() as f32, r.y as f32, r.bottom() as f32);
            for (spans, a0, a1, l0, l1) in [(&mut self.columns, x0, x1, y0, y1), (&mut self.rows, y0, y1, x0, x1)] {
                spans.lo.push(a0 - CLEAR); spans.hi.push(a1 + CLEAR); spans.start.push(l0); spans.end.push(l1);
            }
        }
        self.upright.segs.clear();
        self.flat.segs.clear();
        let mut total = 0f64;
        for pair in self.ports.chunks_exact(2) {
            let (a, b) = (pair[0], pair[1]);
            let up = a.upright;
            let (own, other) = if up { (&self.columns, &self.rows) } else { (&self.rows, &self.columns) };
            let (lo, hi) = (a.lo.max(b.lo), a.hi.min(b.hi));
            let mut least = f32::INFINITY;
            let mut chosen = [seg(up, 0.0, 0.0, 0.0); 3];
            let mut count = 0;
            if lo <= hi {
                let length = (a.face - b.face).abs();
                for at in [((a.at + b.at) / 2.0).clamp(lo, hi), a.at.clamp(lo, hi), b.at.clamp(lo, hi)] {
                    if length >= least { break; }
                    let s = seg(up, at, a.face, b.face);
                    let cost = length + own.detour(s);
                    if cost < least { least = cost; chosen[0] = s; count = 1; }
                }
            }
            for mid in [(a.line + b.line) / 2.0, a.line, b.line] {
                let shape = [seg(up, a.at, a.face, mid), seg(!up, mid, a.at, b.at), seg(up, b.at, mid, b.face)];
                let mut cost = shape.iter().map(|s| s.hi - s.lo).sum::<f32>() + 2.0 * BEND;
                if cost >= least { continue; }
                cost += own.detour(shape[0]) + own.detour(shape[2]) + other.detour(shape[1]);
                if cost < least { least = cost; chosen = shape; count = 3; }
            }
            total += least as f64;
            for s in &chosen[..count] { if s.upright { &mut self.upright } else { &mut self.flat }.segs.push((s.at, s.lo, s.hi)); }
        }
        self.upright.arrange();
        self.flat.arrange();
        let crossings: u32 = self.upright.segs.iter().map(|&(at, lo, hi)| self.flat.crossed(at, lo, hi)).sum();
        let pressed = self.upright.pressed() + self.flat.pressed();
        (total + crossings as f64 * CROSS as f64 + pressed as f64 * PRESSED as f64) * fit_penalty(placement)
    }
}
