use crate::estimate::fit_penalty;
use crate::place::{ranked_many, spread, Placement, Search};
use crate::route::{draw, plan, route_cost, Drawing, Plan, Request, Setting, Team, Trouble, P, R};
use serde_json::{json, Map, Value};
use std::cmp::Reverse;
use std::collections::HashMap;
use std::sync::mpsc::{channel, Receiver, TryRecvError};
use std::sync::Mutex;

const FACES: [&str; 4] = ["top", "right", "bottom", "left"];
const RANKS: usize = 4;
const LARGE: usize = 100;
const ALONE: Team = Team { lanes: 1, batch: 1, slack: 0.0 };
const TOGETHER: Team = Team { lanes: 8, batch: 8, slack: 680.0 };
const NEAT: Setting = Setting { tracks: 3, long: false, edged: true, first: 2, moved: 1, polish: true, team: ALONE };
const SMALL: [Setting; 2] = [NEAT, Setting { tracks: 3, long: true, edged: false, first: 1, moved: 1, polish: false, team: ALONE }];
const BIG: [Setting; 2] = [Setting { tracks: 2, long: false, edged: true, first: 1, moved: 1, polish: false, team: TOGETHER }, Setting { polish: false, ..NEAT }];

struct Candidate { placement: Placement, request: Request, plan: Plan, fit: f64 }

#[derive(Clone, Copy)]
enum Job { Ladder(usize), Trial(usize, usize, Setting) }

type Trials = Vec<(usize, Result<(f64, Drawing), Trouble>)>;

pub struct Laying { answers: Receiver<String>, held: Option<String> }

impl Laying {
    pub fn start(asked: Vec<u8>) -> Laying {
        let (sender, answers) = channel();
        std::thread::spawn(move || lay(&asked, &|view, answer| { let _ = sender.send(json!({ "view": view, "answer": answer }).to_string()); }));
        Laying { answers, held: None }
    }
    pub fn ready(&mut self) -> bool {
        if self.held.is_some() { return true; }
        match self.answers.try_recv() {
            Ok(answer) => { self.held = Some(answer); true }
            Err(TryRecvError::Disconnected) => true,
            Err(TryRecvError::Empty) => false,
        }
    }
    pub fn next(&mut self) -> Option<String> { self.held.take() }
}

fn number(value: &Value) -> Result<f64, String> {
    value.as_f64().ok_or_else(|| format!("不是数字：{value}"))
}

fn items(value: &Value) -> &[Value] {
    value.as_array().map_or(&[], Vec::as_slice)
}

fn request(asked: &Value, placement: &Placement) -> Result<Request, String> {
    let at: HashMap<&str, R> = placement.boxes.iter().map(|b| (b.id.as_str(), R { x: b.rect.x, y: b.rect.y, w: b.rect.width, h: b.rect.height })).collect();
    let rect = |b: &Value| -> Result<R, String> {
        let id = b["layout"].as_str().unwrap_or("");
        let r = at.get(id).ok_or_else(|| format!("排版没有布置 {id}"))?;
        if b["size"].is_null() { return Ok(*r); }
        Ok(R { x: r.x + number(&b["shift"][0])?, y: r.y + number(&b["shift"][1])?, w: number(&b["size"][0])?, h: number(&b["size"][1])? })
    };
    let boxes = items(&asked["boxes"]).iter().map(|b| Ok((b["kind"] == "frame", rect(b)?))).collect::<Result<Vec<(bool, R)>, String>>()?;
    let count = boxes.len();
    let end = |v: &Value| v.as_u64().map(|n| n as usize).filter(|n| *n < count).ok_or_else(|| format!("连线端点无效：{v}"));
    Ok(Request {
        headers: items(&asked["headers"]).iter().map(rect).collect::<Result<_, String>>()?,
        pills: vec![],
        edges: items(&asked["edges"]).iter().map(|e| Ok((end(&e[0])?, end(&e[1])?))).collect::<Result<_, String>>()?,
        sizes: items(&asked["sizes"]).iter().map(|s| if s.is_null() { Ok(None) } else { Ok(Some((number(&s[0])?, number(&s[1])?))) }).collect::<Result<_, String>>()?,
        boxes,
    })
}

fn seated(candidate: &Candidate, drawing: &Drawing) -> Value {
    let rects: Map<String, Value> = candidate.placement.boxes.iter().map(|b| (b.id.clone(), json!([b.rect.x, b.rect.y, b.rect.width, b.rect.height]))).collect();
    let point = |p: &P| json!([p.0, p.1]);
    let routes: Vec<Vec<Value>> = drawing.routes.iter().map(|r| r.iter().map(point).collect()).collect();
    let labels: Vec<Value> = drawing.labels.iter().map(|l| l.as_ref().map_or(Value::Null, |r| json!([r.x, r.y, r.w, r.h]))).collect();
    json!({ "kind": "seated", "rects": rects, "routes": routes, "labels": labels })
}

fn troubled(candidate: &Candidate, asked: &Value, trouble: &Trouble) -> Value {
    match trouble {
        Trouble::Cramped(edge) => json!({ "kind": "cramped", "edge": edge }),
        Trouble::Crowded(at) => {
            let (ends, length) = candidate.plan.crowding(&candidate.request, *at);
            json!({ "kind": "crowded", "node": asked["boxes"][at.0]["id"], "face": FACES[at.1], "ends": ends, "length": length })
        }
    }
}

fn failed(reason: impl std::fmt::Display) -> Value {
    json!({ "kind": "failed", "reason": reason.to_string() })
}

fn climbed(candidates: &[Candidate], asked: &Value) -> Value {
    let mut trouble = None;
    for (candidate, setting) in candidates.iter().flat_map(|candidate| BIG.iter().map(move |setting| (candidate, *setting))) {
        match draw(&candidate.request, &candidate.plan, setting) {
            Ok(drawing) => return seated(candidate, &drawing),
            Err(found) => { trouble.get_or_insert_with(|| troubled(candidate, asked, &found)); }
        }
    }
    trouble.unwrap_or_else(|| failed("没有可用的排版"))
}

fn chosen(candidates: &[Candidate], asked: &Value, mut trials: Trials) -> Value {
    trials.sort_by_key(|(n, _)| *n);
    let of = |n: usize| &candidates[n % candidates.len()];
    let best = trials.iter().filter_map(|(n, result)| result.as_ref().ok().map(|(cost, drawing)| (cost, *n, drawing))).min_by(|a, b| a.0.total_cmp(b.0));
    if let Some((_, n, drawing)) = best { return seated(of(n), drawing); }
    trials.iter().find_map(|(n, result)| result.as_ref().err().map(|found| troubled(of(*n), asked, found))).unwrap_or_else(|| failed("没有可用的排版"))
}

fn lay(asked: &[u8], answer: &(impl Fn(usize, Value) + Sync)) {
    let asked: Vec<Value> = serde_json::from_slice(asked).expect("排版请求读不出来");
    let search = Search::default();
    let graphs: Vec<&[Value]> = asked.iter().map(|a| items(&a["graphs"])).collect();
    let views: Vec<Result<Vec<Candidate>, String>> = ranked_many(&graphs, &search).into_iter().zip(&asked).map(|(ranked, asked)| {
        ranked.map_err(|failure| failure.to_string())?.into_iter().take(RANKS).map(|scored| {
            let request = request(asked, &scored.placement)?;
            Ok(Candidate { plan: plan(&request), fit: fit_penalty(&scored.placement), placement: scored.placement, request })
        }).collect()
    }).collect();
    let size = |view: usize| items(&asked[view]["edges"]).len();
    let mut jobs: Vec<Job> = vec![];
    for (view, found) in views.iter().enumerate() {
        match found {
            Err(reason) => answer(view, failed(reason)),
            Ok(_) if size(view) > LARGE => jobs.push(Job::Ladder(view)),
            Ok(candidates) => jobs.extend((0..SMALL.len() * candidates.len()).map(|n| Job::Trial(view, n, SMALL[n / candidates.len()]))),
        }
    }
    jobs.sort_by_key(|job| Reverse(size(match job { Job::Ladder(view) | Job::Trial(view, ..) => *view })));
    let trials: Vec<Mutex<Trials>> = asked.iter().map(|_| Mutex::new(vec![])).collect();
    let candidates = |view: usize| views[view].as_deref().unwrap_or_default();
    spread(jobs.len(), search.threads, |k| match jobs[k] {
        Job::Ladder(view) => answer(view, climbed(candidates(view), &asked[view])),
        Job::Trial(view, n, setting) => {
            let candidate = &candidates(view)[n % candidates(view).len()];
            let result = draw(&candidate.request, &candidate.plan, setting).map(|drawing| (route_cost(&drawing.routes) * candidate.fit, drawing));
            let mut done = trials[view].lock().unwrap();
            done.push((n, result));
            if done.len() == SMALL.len() * candidates(view).len() { answer(view, chosen(candidates(view), &asked[view], std::mem::take(&mut done))); }
        }
    });
}
