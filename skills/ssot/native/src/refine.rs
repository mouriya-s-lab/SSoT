use crate::place::{children, Placement, Rect};
use serde_json::Value;
use std::collections::HashMap;

const TOLERANCE: f64 = 4.0;

struct Item {
    parent: Option<usize>,
    end: usize,
    beside: f64,
    between: f64,
    left: f64,
    right: f64,
}

fn number(node: &Value, key: &str, fallback: f64) -> f64 {
    node["layoutOptions"][key].as_str().and_then(|v| v.parse().ok()).unwrap_or(fallback)
}

fn padding(node: &Value, side: &str) -> f64 {
    let text = node["layoutOptions"]["elk.padding"].as_str().unwrap_or("");
    text.split([',', '[', ']']).find_map(|part| part.trim().strip_prefix(side)?.strip_prefix('=')?.parse().ok()).unwrap_or(0.0)
}

fn collect(node: &Value, parent: Option<usize>, out: &mut Vec<Item>) {
    let own = Item {
        parent, end: 0,
        beside: number(node, "elk.spacing.nodeNode", 20.0),
        between: number(node, "elk.layered.spacing.nodeNodeBetweenLayers", 20.0),
        left: padding(node, "left"),
        right: padding(node, "right"),
    };
    let at = out.len();
    out.push(own);
    for child in children(node) { collect(child, Some(at), out); }
    out[at].end = out.len();
}

pub struct Refiner {
    items: Vec<Item>,
    links: Vec<Vec<usize>>,
    root: (f64, f64),
}

impl Refiner {
    pub fn new(graph: &Value, placement: &Placement, ends: &[(&str, &str)]) -> Refiner {
        let mut items = Vec::new();
        for child in children(graph) { collect(child, None, &mut items); }
        let index: HashMap<&str, usize> = placement.boxes.iter().enumerate().map(|(k, b)| (b.id.as_str(), k)).collect();
        let mut links = vec![Vec::new(); items.len()];
        for (s, t) in ends {
            let (Some(&s), Some(&t)) = (index.get(s), index.get(t)) else { continue };
            links[s].push(t);
            links[t].push(s);
        }
        for list in &mut links { list.sort_unstable(); list.dedup(); }
        Refiner { items, links, root: (number(graph, "elk.spacing.nodeNode", 20.0), number(graph, "elk.layered.spacing.nodeNodeBetweenLayers", 20.0)) }
    }

    fn siblings(&self, k: usize) -> impl Iterator<Item = usize> + '_ {
        let (start, end) = self.items[k].parent.map_or((0, self.items.len()), |p| (p + 1, self.items[p].end));
        let mut next = start;
        std::iter::from_fn(move || {
            if next >= end { return None; }
            let at = next;
            next = self.items[at].end;
            Some(at)
        }).filter(move |&m| m != k)
    }

    fn spacing(&self, k: usize) -> (f64, f64) {
        self.items[k].parent.map_or(self.root, |p| (self.items[p].beside, self.items[p].between))
    }

    fn beside(&self, p: &Placement, k: usize, m: usize) -> bool {
        let (a, b) = (&p.boxes[k].rect, &p.boxes[m].rect);
        let gap = (b.y - a.bottom()).max(a.y - b.bottom());
        gap < self.spacing(k).1 - TOLERANCE
    }

    fn range(&self, p: &Placement, k: usize) -> (f64, f64) {
        let own = p.boxes[k].rect;
        let (mut lo, mut hi) = match self.items[k].parent {
            None => (10.0, p.width - 10.0),
            Some(f) => (p.boxes[f].rect.x + self.items[f].left, p.boxes[f].rect.right() - self.items[f].right),
        };
        for m in self.siblings(k) {
            if !self.beside(p, k, m) { continue; }
            let r = p.boxes[m].rect;
            if r.x < own.x { lo = lo.max(r.right() + self.spacing(k).0); } else { hi = hi.min(r.x - self.spacing(k).0); }
        }
        (lo.ceil(), (hi - own.width).floor())
    }

    fn shift(&self, p: &mut Placement, k: usize, dx: f64) {
        for m in k..self.items[k].end { p.boxes[m].rect.x += dx; }
    }

    fn valid(&self, p: &Placement, k: usize) -> bool {
        let (lo, hi) = self.range(p, k);
        let x = p.boxes[k].rect.x;
        x >= lo && x <= hi
    }

    pub fn run(&self, start: &Placement, passes: usize, mut cost: impl FnMut(&Placement) -> f64) -> (Placement, f64) {
        let mut now = start.clone();
        let mut least = cost(&now);
        let center = |r: &Rect| r.x + r.width / 2.0;
        for _ in 0..passes {
            let before = least;
            for k in 0..self.items.len() {
                let (lo, hi) = self.range(&now, k);
                let own = now.boxes[k].rect;
                let mut spots: Vec<f64> = Vec::new();
                if lo <= hi {
                    let mut wanted: Vec<f64> = (k..self.items[k].end).flat_map(|m| self.links[m].iter().map(move |&t| (m, t))).filter(|(_, t)| *t < k || *t >= self.items[k].end)
                        .map(|(m, t)| own.x + center(&now.boxes[t].rect) - center(&now.boxes[m].rect)).collect();
                    wanted.sort_by(f64::total_cmp);
                    if let Some(&median) = wanted.get(wanted.len() / 2) { spots.push(median.clamp(lo, hi).round()); }
                    if wanted.len() > 1 { spots.push((wanted.iter().sum::<f64>() / wanted.len() as f64).clamp(lo, hi).round()); spots.push(wanted[0].clamp(lo, hi).round()); spots.push(wanted[wanted.len() - 1].clamp(lo, hi).round()); }
                }
                spots.sort_by(f64::total_cmp);
                spots.dedup();
                for x in spots {
                    let dx = x - now.boxes[k].rect.x;
                    if dx.abs() < 1.0 { continue; }
                    self.shift(&mut now, k, dx);
                    let tried = cost(&now);
                    if tried < least { least = tried; } else { self.shift(&mut now, k, -dx); }
                }
                let next = self.siblings(k).filter(|&m| self.beside(&now, k, m) && now.boxes[m].rect.x > now.boxes[k].rect.x).min_by(|&a, &b| now.boxes[a].rect.x.total_cmp(&now.boxes[b].rect.x));
                let Some(m) = next else { continue };
                let (a, b) = (now.boxes[k].rect, now.boxes[m].rect);
                let (da, db) = (b.right() - a.right(), a.x - b.x);
                self.shift(&mut now, k, da);
                self.shift(&mut now, m, db);
                if self.valid(&now, k) && self.valid(&now, m) {
                    let tried = cost(&now);
                    if tried < least { least = tried; continue; }
                }
                self.shift(&mut now, k, -da);
                self.shift(&mut now, m, -db);
            }
            if least > before * 0.995 { break; }
        }
        (now, least)
    }
}
