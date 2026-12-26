use crate::channel::route_channels;
use crate::estimate::{fit_penalty, Estimator};
use crate::refine::Refiner;
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Rect {
    pub fn right(&self) -> f64 { self.x + self.width }
    pub fn bottom(&self) -> f64 { self.y + self.height }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Side { Top, Right, Bottom, Left }

impl Side {
    pub(crate) fn opposite(self) -> Side {
        match self { Side::Top => Side::Bottom, Side::Bottom => Side::Top, Side::Left => Side::Right, Side::Right => Side::Left }
    }
    pub(crate) fn upright(self) -> bool { matches!(self, Side::Top | Side::Bottom) }
}

pub(crate) fn side_of(from: &Rect, to: &Rect) -> Side {
    if to.y >= from.bottom() { Side::Bottom } else if to.bottom() <= from.y { Side::Top } else if to.x >= from.right() { Side::Right } else { Side::Left }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ports { Center, Spread }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Strategy { NetworkSimplex, BrandesKoepf }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Choice {
    pub graph: usize,
    pub ports: Ports,
    pub strategy: Strategy,
}

#[derive(Clone, Debug)]
pub struct Placed {
    pub id: String,
    pub rect: Rect,
    pub leaf: bool,
}

#[derive(Clone, Debug)]
pub struct Placement {
    pub choice: Choice,
    pub width: f64,
    pub height: f64,
    pub boxes: Vec<Placed>,
}

pub enum Failure {
    Elk(String),
    Shape(&'static str),
}

impl std::fmt::Display for Failure {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        match self {
            Failure::Elk(reason) => f.write_str(reason),
            Failure::Shape(reason) => f.write_str(reason),
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Tuning {
    pub thoroughness: Option<u32>,
    pub seed: Option<u32>,
}

#[derive(Clone, Copy, Debug)]
pub struct Search {
    pub seeds: u32,
    pub keep: usize,
    pub passes: usize,
    pub threads: usize,
}

impl Default for Search {
    fn default() -> Search { Search { seeds: 4, keep: 4, passes: 4, threads: std::thread::available_parallelism().map_or(1, |n| n.get()) } }
}

pub fn choices(graphs: usize) -> Vec<Choice> {
    (0..graphs)
        .flat_map(|graph| [Ports::Center, Ports::Spread].into_iter().flat_map(move |ports| [Strategy::NetworkSimplex, Strategy::BrandesKoepf].into_iter().map(move |strategy| Choice { graph, ports, strategy })))
        .collect()
}

pub(crate) fn children(node: &Value) -> &[Value] {
    node["children"].as_array().map_or(&[], Vec::as_slice)
}

fn leaves<'a>(node: &'a Value, out: &mut HashSet<&'a str>) {
    for child in children(node) {
        if children(child).is_empty() { out.extend(child["id"].as_str()); } else { leaves(child, out); }
    }
}

fn prepared(node: &Value, choice: Choice, tuning: &Tuning, leaf: &HashSet<&str>) -> Value {
    let mut out = Map::new();
    let mut options = node["layoutOptions"].as_object().cloned().unwrap_or_default();
    let inner = children(node);
    out.insert("id".into(), node["id"].clone());
    if inner.is_empty() {
        let (width, height) = (node["width"].as_f64().unwrap_or(0.0), node["height"].as_f64().unwrap_or(0.0));
        out.insert("width".into(), json!(width));
        out.insert("height".into(), json!(height));
        if choice.ports == Ports::Center {
            let id = node["id"].as_str().unwrap_or("");
            options.insert("elk.portConstraints".into(), json!("FIXED_POS"));
            out.insert("ports".into(), json!([
                { "id": format!("{id}\0in"), "x": width / 2.0, "y": 0, "width": 0, "height": 0, "layoutOptions": { "elk.port.side": "NORTH" } },
                { "id": format!("{id}\0out"), "x": width / 2.0, "y": height, "width": 0, "height": 0, "layoutOptions": { "elk.port.side": "SOUTH" } },
            ]));
        }
        out.insert("layoutOptions".into(), Value::Object(options));
        return Value::Object(out);
    }
    match choice.strategy {
        Strategy::NetworkSimplex => { options.insert("elk.layered.nodePlacement.strategy".into(), json!("NETWORK_SIMPLEX")); }
        Strategy::BrandesKoepf => {
            options.insert("elk.layered.nodePlacement.strategy".into(), json!("BRANDES_KOEPF"));
            options.insert("elk.layered.nodePlacement.bk.fixedAlignment".into(), json!("BALANCED"));
            options.insert("elk.layered.nodePlacement.bk.edgeStraightening".into(), json!("IMPROVE_STRAIGHTNESS"));
        }
    }
    if let Some(runs) = tuning.thoroughness {
        if options.contains_key("elk.layered.thoroughness") { options.insert("elk.layered.thoroughness".into(), json!(runs.to_string())); }
    }
    if let Some(seed) = tuning.seed {
        if options.contains_key("elk.layered.thoroughness") { options.insert("elk.randomSeed".into(), json!(seed.to_string())); }
    }
    let end = |list: &Value, port: &str| -> Value {
        Value::Array(list.as_array().into_iter().flatten().filter_map(Value::as_str).map(|id| if choice.ports == Ports::Center && leaf.contains(id) { json!(format!("{id}\0{port}")) } else { json!(id) }).collect())
    };
    let edges: Vec<Value> = node["edges"].as_array().into_iter().flatten().map(|edge| json!({ "id": edge["id"], "sources": end(&edge["sources"], "out"), "targets": end(&edge["targets"], "in") })).collect();
    out.insert("layoutOptions".into(), Value::Object(options));
    out.insert("children".into(), Value::Array(inner.iter().map(|child| prepared(child, choice, tuning, leaf)).collect()));
    out.insert("edges".into(), Value::Array(edges));
    Value::Object(out)
}

fn round(v: f64) -> f64 { (v + 0.5).floor() }

fn collect(node: &Value, dx: f64, dy: f64, out: &mut Vec<Placed>) -> Result<(), Failure> {
    let field = |key: &str| node[key].as_f64().ok_or(Failure::Shape("box without geometry"));
    let (x, y) = (dx + field("x")?, dy + field("y")?);
    let rect = Rect { x: round(x), y: round(y), width: round(field("width")?), height: round(field("height")?) };
    out.push(Placed { id: node["id"].as_str().ok_or(Failure::Shape("box without id"))?.to_string(), rect, leaf: children(node).is_empty() });
    children(node).iter().try_for_each(|child| collect(child, x, y, out))
}

pub fn place(graph: &Value, choice: Choice, tuning: &Tuning) -> Result<Placement, Failure> {
    let mut leaf = HashSet::new();
    leaves(graph, &mut leaf);
    let laid = elk_layout::layout_value(prepared(graph, choice, tuning, &leaf), "{}").map_err(|e| Failure::Elk(format!("{e:?}")))?;
    let mut boxes = Vec::new();
    for child in children(&laid) { collect(child, 0.0, 0.0, &mut boxes)?; }
    let size = |key: &str| laid[key].as_f64().ok_or(Failure::Shape("graph without size"));
    Ok(Placement { choice, width: size("width")?, height: size("height")?, boxes })
}

pub fn edge_ends(graph: &Value) -> Vec<(&str, &str)> {
    graph["edges"].as_array().into_iter().flatten().filter_map(|e| Some((e["sources"][0].as_str()?, e["targets"][0].as_str()?))).collect()
}

pub(crate) fn spread<T: Send>(count: usize, threads: usize, run: impl Fn(usize) -> T + Sync) -> Vec<T> {
    if threads <= 1 || count <= 1 { return (0..count).map(run).collect(); }
    let next = AtomicUsize::new(0);
    let found: Mutex<Vec<(usize, T)>> = Mutex::new(Vec::with_capacity(count));
    std::thread::scope(|scope| {
        for _ in 0..threads.min(count) {
            scope.spawn(|| loop {
                let k = next.fetch_add(1, Ordering::Relaxed);
                if k >= count { break; }
                let result = run(k);
                found.lock().unwrap().push((k, result));
            });
        }
    });
    let mut all = found.into_inner().unwrap();
    all.sort_by_key(|(k, _)| *k);
    all.into_iter().map(|(_, result)| result).collect()
}

fn trials(graphs: usize, search: &Search) -> Vec<(Choice, Tuning)> {
    let mut out = Vec::new();
    for choice in choices(graphs) {
        let seeds = match (choice.graph, choice.ports) { (0, Ports::Center) => search.seeds, (0, Ports::Spread) => 0, _ => 1 };
        out.extend((1..=seeds).map(|seed| (choice, Tuning { thoroughness: Some(1), seed: Some(seed) })));
    }
    out
}

pub struct Scored {
    pub placement: Placement,
    pub cost: f64,
}

pub fn ranked_many(views: &[&[Value]], search: &Search) -> Vec<Result<Vec<Scored>, Failure>> {
    let ends: Vec<_> = views.iter().map(|graphs| edge_ends(&graphs[0])).collect();
    let mut jobs: Vec<(usize, Choice, Tuning)> = views.iter().enumerate().flat_map(|(n, graphs)| trials(graphs.len(), search).into_iter().map(move |(c, t)| (n, c, t))).collect();
    jobs.sort_by_key(|(n, ..)| std::cmp::Reverse(ends[*n].len()));
    let laid = spread(jobs.len(), search.threads, |k| {
        let (n, choice, tuning) = jobs[k];
        place(&views[n][choice.graph], choice, &tuning).map(|p| (Estimator::new(&p, &ends[n]).cost(&p), p))
    });
    let mut kept: Vec<Vec<(f64, Placement)>> = views.iter().map(|_| Vec::new()).collect();
    let mut failed: Vec<Option<Failure>> = views.iter().map(|_| None).collect();
    for ((n, ..), result) in jobs.iter().zip(laid) {
        match result { Ok(found) => kept[*n].push(found), Err(e) => failed[*n] = Some(e) }
    }
    let mut finals: Vec<(usize, Placement)> = Vec::new();
    for (n, mut all) in kept.into_iter().enumerate() {
        all.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut seen: Vec<f64> = Vec::new();
        let mut taken = [0usize; 2];
        for (score, placement) in all {
            let family = placement.choice.graph.min(1);
            let limit = [search.keep, 1][family];
            if taken[family] >= limit || seen.contains(&score) { continue; }
            taken[family] += 1;
            seen.push(score);
            finals.push((n, placement));
        }
    }
    finals.sort_by_key(|(n, _)| std::cmp::Reverse(ends[*n].len()));
    let costs = spread(finals.len(), search.threads, |k| {
        let (n, start) = &finals[k];
        let mut estimator = Estimator::new(start, &ends[*n]);
        let refined = Refiner::new(&views[*n][start.choice.graph], start, &ends[*n]).run(start, search.passes, |p| estimator.cost(p)).0;
        let cost = |p: &Placement| route_channels(p, &ends[*n]).cost() * fit_penalty(p);
        (cost(&refined), refined)
    });
    let mut out: Vec<Vec<Scored>> = views.iter().map(|_| Vec::new()).collect();
    for ((n, _), (cost, placement)) in finals.iter().zip(costs) { out[*n].push(Scored { placement, cost }); }
    out.into_iter().zip(failed).map(|(mut found, failure)| {
        if found.is_empty() { return Err(failure.unwrap_or(Failure::Shape("no graphs"))); }
        found.sort_by(|a, b| a.cost.total_cmp(&b.cost));
        Ok(found)
    }).collect()
}

