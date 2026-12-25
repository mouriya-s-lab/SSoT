use crate::place::spread;
use std::collections::HashMap;
use std::ops::Range;
use std::sync::{Mutex, MutexGuard};

const BEND: f32 = 40.0;
const STUB: f64 = 20.0;
const EDGE_CROSS: f32 = 160.0;
const FRAME_CROSS: f32 = 300.0;
const SHARED: f32 = 60.0;
const NEAR: f32 = 3.0;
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

struct Field { h: Vec<f32>, v: Vec<f32> }

struct Lane { field: Field, enter_h: Vec<f32>, enter_v: Vec<f32> }

struct Grid<'a> {
    p: &'a Plan, seats: Vec<Seat>, spines: HashMap<usize, Vec<Cell>>,
    nx: usize, ny: usize, xs: Vec<f64>, ys: Vec<f64>,
    blocked: Vec<bool>, fence: Vec<i16>, fixed_h: Vec<f32>, fixed_v: Vec<f32>,
    seg_h: Vec<i16>, seg_v: Vec<i16>, use_h: Vec<i16>, use_v: Vec<i16>,
    step_h: Vec<f32>, step_v: Vec<f32>, enter_h: Vec<f32>, enter_v: Vec<f32>,
    ports: HashMap<Cell, Vec<f64>>, lanes: Vec<Mutex<Lane>>, team: Team,
}

fn sweep(d: &mut [f32], step: &[f32], enter: &[f32], m: usize, lines: Range<usize>, span: Range<usize>, seeds: Range<usize>) -> Range<usize> {
    let row = |i: usize| i * m + span.start..i * m + span.end;
    let (mut top, mut bottom) = (seeds.start, seeds.end - 1);
    for i in seeds.start + 1..lines.end {
        let (a, b) = d.split_at_mut(i * m);
        let better = relax(&a[row(i - 1)], &mut b[span.clone()], &step[row(i - 1)], &enter[row(i)]);
        if better { bottom = bottom.max(i); } else if i >= seeds.end { break; }
    }
    for i in (lines.start..bottom).rev() {
        let (a, b) = d.split_at_mut((i + 1) * m);
        let better = relax(&b[span.clone()], &mut a[row(i)], &step[row(i)], &enter[row(i)]);
        if better { top = top.min(i); } else if i < seeds.start { break; }
    }
    top..bottom + 1
}

#[inline]
fn relax(prev: &[f32], cur: &mut [f32], step: &[f32], enter: &[f32]) -> bool {
    let mut better = 0u32;
    for (((c, p), s), e) in cur.iter_mut().zip(prev).zip(step).zip(enter) {
        let cost = p + s + e;
        better |= (cost < *c) as u32;
        *c = if cost < *c { cost } else { *c };
    }
    better != 0
}

fn join(a: &mut Range<usize>, b: Range<usize>) {
    if b.start >= b.end { return; }
    *a = if a.start >= a.end { b } else { a.start.min(b.start)..a.end.max(b.end) };
}

fn runs(fresh: &mut [Range<usize>]) -> Vec<(Range<usize>, Range<usize>)> {
    let mut out: Vec<(Range<usize>, Range<usize>)> = vec![];
    for (n, fresh) in fresh.iter_mut().enumerate() {
        let seeds = std::mem::take(fresh);
        if seeds.start >= seeds.end { continue; }
        match out.last_mut() { Some((span, all)) if n < span.end + 4 => { span.end = n + 1; join(all, seeds); } _ => out.push((n..n + 1, seeds)) }
    }
    out
}

#[cfg(target_arch = "aarch64")]
unsafe fn quads(src: &[f32], dst: &mut [f32], rest: (&[f32], &[f32]), rs: Range<usize>, cs: Range<usize>, limit: f32, fresh: &mut [Range<usize>]) {
    use std::arch::aarch64::*;
    let (rows, cols) = (rest.0.len(), rest.1.len());
    let bend = vdupq_n_f32(BEND);
    for r in rs.step_by(4) {
        let cap = vsubq_f32(vdupq_n_f32(limit), vld1q_f32(rest.0.as_ptr().add(r)));
        let (mut hit, mut seen) = (vdupq_n_u32(0), 0..0);
        for c in cs.clone().step_by(4) {
            let mut here = vdupq_n_u32(0);
            let row = |k: usize| vreinterpretq_f64_f32(vld1q_f32(src.as_ptr().add((r + k) * cols + c)));
            let half = |a: float64x2_t, b: float64x2_t| (vreinterpretq_f32_f64(vtrn1q_f64(a, b)), vreinterpretq_f32_f64(vtrn2q_f64(a, b)));
            let ((a, c0), (b, d0)) = (half(row(0), row(2)), half(row(1), row(3)));
            for (k, column) in [vtrn1q_f32(a, b), vtrn2q_f32(a, b), vtrn1q_f32(c0, d0), vtrn2q_f32(c0, d0)].into_iter().enumerate() {
                let slot = dst.as_mut_ptr().add((c + k) * rows + r);
                let (old, new) = (vld1q_f32(slot), vaddq_f32(column, bend));
                let better = vandq_u32(vcltq_f32(new, old), vcltq_f32(vaddq_f32(new, vdupq_n_f32(rest.1[c + k])), cap));
                here = vorrq_u32(here, better);
                vst1q_f32(slot, vbslq_f32(better, new, old));
            }
            if vmaxvq_u32(here) != 0 { hit = vorrq_u32(hit, here); join(&mut seen, c..c + 4); }
        }
        let mut lanes = [0u32; 4];
        vst1q_u32(lanes.as_mut_ptr(), hit);
        for (k, lane) in lanes.into_iter().enumerate() { if lane != 0 { join(&mut fresh[r + k], seen.clone()); } }
    }
}

#[cfg(target_arch = "x86_64")]
unsafe fn quads(src: &[f32], dst: &mut [f32], rest: (&[f32], &[f32]), rs: Range<usize>, cs: Range<usize>, limit: f32, fresh: &mut [Range<usize>]) {
    use std::arch::x86_64::*;
    let (rows, cols) = (rest.0.len(), rest.1.len());
    let bend = _mm_set1_ps(BEND);
    for r in rs.step_by(4) {
        let cap = _mm_sub_ps(_mm_set1_ps(limit), _mm_loadu_ps(rest.0.as_ptr().add(r)));
        let (mut hit, mut seen) = (_mm_setzero_ps(), 0..0);
        for c in cs.clone().step_by(4) {
            let mut here = _mm_setzero_ps();
            let row = |k: usize| _mm_loadu_ps(src.as_ptr().add((r + k) * cols + c));
            let (r0, r1, r2, r3) = (row(0), row(1), row(2), row(3));
            let (a, b, c0, d0) = (_mm_unpacklo_ps(r0, r1), _mm_unpackhi_ps(r0, r1), _mm_unpacklo_ps(r2, r3), _mm_unpackhi_ps(r2, r3));
            for (k, column) in [_mm_movelh_ps(a, c0), _mm_movehl_ps(c0, a), _mm_movelh_ps(b, d0), _mm_movehl_ps(d0, b)].into_iter().enumerate() {
                let slot = dst.as_mut_ptr().add((c + k) * rows + r);
                let (old, new) = (_mm_loadu_ps(slot), _mm_add_ps(column, bend));
                let better = _mm_and_ps(_mm_cmplt_ps(new, old), _mm_cmplt_ps(_mm_add_ps(new, _mm_set1_ps(rest.1[c + k])), cap));
                here = _mm_or_ps(here, better);
                _mm_storeu_ps(slot, _mm_or_ps(_mm_and_ps(better, new), _mm_andnot_ps(better, old)));
            }
            if _mm_movemask_ps(here) != 0 { hit = _mm_or_ps(hit, here); join(&mut seen, c..c + 4); }
        }
        let lanes = _mm_movemask_ps(hit);
        for k in 0..4 { if lanes >> k & 1 != 0 { join(&mut fresh[r + k], seen.clone()); } }
    }
}

fn turn(src: &[f32], dst: &mut [f32], rest: (&[f32], &[f32]), rs: Range<usize>, cs: Range<usize>, limit: f32, fresh: &mut [Range<usize>]) {
    let (rows, cols) = (rest.0.len(), rest.1.len());
    assert!(src.len() == rows * cols && dst.len() == rows * cols && rs.end <= rows && cs.end <= cols && fresh.len() == rows);
    let (r4, c4) = (rs.start + rs.len() / 4 * 4, cs.start + cs.len() / 4 * 4);
    unsafe { quads(src, dst, rest, rs.start..r4, cs.start..c4, limit, fresh); }
    let mut one = |r: usize, c: usize| {
        let cost = src[r * cols + c] + BEND;
        let slot = &mut dst[c * rows + r];
        if cost < *slot && cost + rest.0[r] + rest.1[c] < limit { *slot = cost; join(&mut fresh[r], c..c + 1); }
    };
    for r in rs.start..r4 { for c in c4..cs.end { one(r, c); } }
    for r in r4..rs.end { for c in cs.clone() { one(r, c); } }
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
        let n = nx * ny;
        let mut g = Grid { p, seats, spines: HashMap::new(), nx, ny, xs, ys, blocked: vec![false; n], fence: vec![0; n], fixed_h: vec![0.0; n], fixed_v: vec![0.0; n],
            seg_h: vec![0; n], seg_v: vec![0; n], use_h: vec![0; n], use_v: vec![0; n], step_h: vec![INF; n], step_v: vec![INF; n], enter_h: vec![0.0; n], enter_v: vec![0.0; n],
            ports: HashMap::new(), team, lanes: (0..team.lanes).map(|_| Mutex::new(Lane { field: Field { h: vec![INF; n], v: vec![INF; n] }, enter_h: vec![], enter_v: vec![] })).collect() };
        for r in &p.nodes { for i in band(&g.xs, r.x - 12.0, r.x + r.w + 12.0) { for j in band(&g.ys, r.y - STUB, r.y + r.h + STUB) { g.blocked[i * ny + j] = true; } } }
        g.fix();
        for s in &g.seats {
            let z = s.rect.grown(LABEL_CLEAR);
            for i in band(&g.xs, z.x, z.x + z.w) { for j in band(&g.ys, z.y, z.y + z.h) { g.fence[i * ny + j] += 1; } }
            let (a, b) = s.spine;
            g.spines.insert(s.edge, walk((find(&g.xs, a.0), find(&g.ys, a.1)), (find(&g.xs, b.0), find(&g.ys, b.1))));
        }
        for i in 0..nx { for j in 0..ny { g.price_h(i, j); g.price_v(i, j); g.price_enter(i, j); } }
        g
    }
    fn fix(&mut self) {
        let (nx, ny) = (self.nx, self.ny);
        for f in &self.p.frames {
            let (inx, iny) = (|x: f64| x > f.x && x < f.x + f.w, |y: f64| y > f.y && y < f.y + f.h);
            for i in 0..nx - 1 {
                let (x, x2) = (self.xs[i], self.xs[i + 1]);
                if inx(x) != inx(x2) { for j in 0..ny { if iny(self.ys[j]) { self.fixed_h[i * ny + j] += FRAME_CROSS; } } }
            }
            for j in 0..ny - 1 {
                let (y, y2) = (self.ys[j], self.ys[j + 1]);
                if iny(y) != iny(y2) { for i in 0..nx { if inx(self.xs[i]) { self.fixed_v[i * ny + j] += FRAME_CROSS; } } }
            }
            for j in 0..ny {
                let y = self.ys[j];
                if (y - f.y).abs() >= 14.0 && (y - f.y - f.h).abs() >= 14.0 { continue; }
                for i in 0..nx - 1 { let (x, x2) = (self.xs[i], self.xs[i + 1]); if x2 > f.x && x < f.x + f.w { self.fixed_h[i * ny + j] += HUG * (x2 - x) as f32; } }
            }
            for i in 0..nx {
                let x = self.xs[i];
                if (x - f.x).abs() >= 14.0 && (x - f.x - f.w).abs() >= 14.0 { continue; }
                for j in 0..ny - 1 { let (y, y2) = (self.ys[j], self.ys[j + 1]); if y2 > f.y && y < f.y + f.h { self.fixed_v[i * ny + j] += HUG * (y2 - y) as f32; } }
            }
        }
        for r in &self.p.headers {
            let (is, js) = (band(&self.xs, r.x, r.x + r.w), band(&self.ys, r.y, r.y + r.h));
            if is.is_empty() || js.is_empty() { continue; }
            for i in is.start.saturating_sub(1)..is.end.min(nx - 1) { for j in js.clone() { self.fixed_h[i * ny + j] += HEADER * (self.xs[i + 1] - self.xs[i]) as f32; } }
            for i in is { for j in js.start.saturating_sub(1)..js.end.min(ny - 1) { self.fixed_v[i * ny + j] += HEADER * (self.ys[j + 1] - self.ys[j]) as f32; } }
        }
    }
    fn hi(&self, c: Cell) -> usize { c.0 * self.ny + c.1 }
    fn vi(&self, c: Cell) -> usize { c.1 * self.nx + c.0 }
    fn point(&self, c: Cell) -> P { (self.xs[c.0], self.ys[c.1]) }
    fn price_h(&mut self, i: usize, j: usize) {
        if i + 1 >= self.nx { return; }
        let q = self.hi((i, j));
        let len = (self.xs[i + 1] - self.xs[i]) as f32;
        let mut near = 0;
        if j > 0 && self.ys[j] - self.ys[j - 1] <= 8.0 { near += self.seg_h[q - 1]; }
        if j + 1 < self.ny && self.ys[j + 1] - self.ys[j] <= 8.0 { near += self.seg_h[q + 1]; }
        self.step_h[q] = len + self.fixed_h[q] + self.seg_h[q] as f32 * SHARED * len + near as f32 * NEAR * len;
    }
    fn price_v(&mut self, i: usize, j: usize) {
        if j + 1 >= self.ny { return; }
        let q = self.vi((i, j));
        let len = (self.ys[j + 1] - self.ys[j]) as f32;
        let mut near = 0;
        if i > 0 && self.xs[i] - self.xs[i - 1] <= 8.0 { near += self.seg_v[q - 1]; }
        if i + 1 < self.nx && self.xs[i + 1] - self.xs[i] <= 8.0 { near += self.seg_v[q + 1]; }
        self.step_v[q] = len + self.fixed_v[i * self.ny + j] + self.seg_v[q] as f32 * SHARED * len + near as f32 * NEAR * len;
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
                for j in j0.saturating_sub(1)..(j0 + 2).min(self.ny) { self.price_h(i, j); }
            } else {
                let j = j0.min(j1);
                let q = self.vi((i0, j));
                self.seg_v[q] += sign; self.use_v[a] += sign; self.use_v[b] += sign;
                for i in i0.saturating_sub(1)..(i0 + 2).min(self.nx) { self.price_v(i, j); }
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
    fn search(&self, Field { h, v }: &mut Field, (enter_h, enter_v): (&[f32], &[f32]), mut starts: Vec<Door>, start_up: bool, mut goals: Vec<Door>, goal_up: bool, bound: f32) -> Option<(Vec<Cell>, f64, f64)> {
        if starts.is_empty() || goals.is_empty() { return None; }
        let (nx, ny) = (self.nx, self.ny);
        let least = |d: &[Door]| d.iter().map(|d| d.3).fold(INF, f32::min);
        let ends = |d: &[Door], pick: fn(&Door) -> usize| d.iter().map(pick).fold((usize::MAX, 0), |(a, b), n| (a.min(n), b.max(n)));
        let far = |values: &[f64], (lo, hi): (usize, usize)| -> Vec<f32> { values.iter().map(|v| (values[lo] - v).max(v - values[hi]).max(0.0) as f32).collect() };
        let (to_i, to_j) = (far(&self.xs, ends(&goals, |d| d.0)), far(&self.ys, ends(&goals, |d| d.1)));
        let (is, js) = if bound < INF {
            let (from_i, from_j) = (far(&self.xs, ends(&starts, |d| d.0)), far(&self.ys, ends(&starts, |d| d.1)));
            let room = bound - least(&starts) - least(&goals) + 1.0;
            let window = |a: &[f32], b: &[f32]| { let ok = |n: &usize| a[*n] + b[*n] <= room; let all = 0..a.len(); all.clone().find(ok).unwrap_or(0)..all.rev().find(ok).map_or(0, |n| n + 1) };
            (window(&from_i, &to_i), window(&from_j, &to_j))
        } else { (0..nx, 0..ny) };
        starts.retain(|d| is.contains(&d.0) && js.contains(&d.1));
        goals.retain(|d| is.contains(&d.0) && js.contains(&d.1));
        if starts.is_empty() || goals.is_empty() { return None; }
        let (wide, tall) = (is.start.saturating_sub(1)..(is.end + 1).min(nx), js.start.saturating_sub(1)..(js.end + 1).min(ny));
        for i in wide.clone() { h[i * ny + tall.start..i * ny + tall.end].fill(INF); }
        for j in tall { v[j * nx + wide.start..j * nx + wide.end].fill(INF); }
        let (mut fresh_i, mut fresh_j) = (vec![0..0; nx], vec![0..0; ny]);
        for &(i, j, _, c) in &starts {
            let (a, b) = (self.hi((i, j)), self.vi((i, j)));
            if start_up { v[b] = c; h[a] = c + BEND; } else { h[a] = c; v[b] = c + BEND; }
            join(&mut fresh_i[i], j..j + 1);
            join(&mut fresh_j[j], i..i + 1);
        }
        let mut best: (f32, usize, bool) = (INF, 0, false);
        loop {
            let limit = best.0.min(bound);
            for (span, seeds) in runs(&mut fresh_j) {
                let reached = sweep(h, &self.step_h, enter_h, ny, is.clone(), span.clone(), seeds);
                turn(h, v, (&to_i, &to_j), reached, span, limit, &mut fresh_i);
            }
            for (span, seeds) in runs(&mut fresh_i) {
                let reached = sweep(v, &self.step_v, enter_v, nx, js.clone(), span.clone(), seeds);
                turn(v, h, (&to_j, &to_i), reached, span, limit, &mut fresh_j);
            }
            best = (INF, 0, false);
            for (n, &(i, j, _, c)) in goals.iter().enumerate() {
                let a = h[self.hi((i, j))] + c + if goal_up { BEND } else { 0.0 };
                let b = v[self.vi((i, j))] + c + if goal_up { 0.0 } else { BEND };
                if a < best.0 { best = (a, n, true); }
                if b < best.0 { best = (b, n, false); }
            }
            if fresh_j.iter().all(|seeds| seeds.start >= seeds.end) { break; }
        }
        if best.0 == INF { return None; }
        let (mut i, mut j, to_v, _) = goals[best.1];
        let mut flat = best.2;
        let mut cells = vec![(i, j)];
        let from_v = loop {
            let (a, b) = (self.hi((i, j)), self.vi((i, j)));
            let cost = if flat { h[a] } else { v[b] };
            if flat != start_up { if let Some(s) = starts.iter().find(|s| s.0 == i && s.1 == j && s.3 == cost) { break s.2; } }
            if flat {
                if i > 0 && h[a - ny] + self.step_h[a - ny] + enter_h[a] == cost { i -= 1; }
                else if i + 1 < nx && h[a + ny] + self.step_h[a] + enter_h[a] == cost { i += 1; }
                else { assert!(v[b] + BEND == cost, "broken trace"); flat = false; continue; }
            } else {
                if j > 0 && v[b - nx] + self.step_v[b - nx] + enter_v[b] == cost { j -= 1; }
                else if j + 1 < ny && v[b + nx] + self.step_v[b] + enter_v[b] == cost { j += 1; }
                else { assert!(h[a] + BEND == cost, "broken trace"); flat = true; continue; }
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
            } else if if pv { p.1.0 == q.1.0 } else { p.1.1 == q.1.1 } {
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
