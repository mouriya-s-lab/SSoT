use crate::estimate::fit_penalty;
use crate::place::{ranked_many, spread, Placement, Search};
use crate::route::{draw, plan, route_cost, Drawing, Plan, Request, Setting, Trouble, P, R};
use serde_json::{json, Map, Value};
use std::cmp::Reverse;
use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};

const FACES: [&str; 4] = ["top", "right", "bottom", "left"];
const RANKS: usize = 4;
const LARGE: usize = 100;
const SETTINGS: [Setting; 2] = [
    Setting { tracks: 3, long: false, edged: true, first: 2, moved: 1, polish: true },
    Setting { tracks: 3, long: true, edged: false, first: 1, moved: 1, polish: false },
];

struct Candidate { view: usize, placement: Placement, request: Request, plan: Plan, fit: f64 }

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

fn troubled(candidate: &Candidate, asked: &Value, trouble: &Trouble) -> Option<Value> {
    Some(match trouble {
        Trouble::Stopped => return None,
        Trouble::Cramped(edge) => json!({ "kind": "cramped", "edge": edge }),
        Trouble::Crowded(at) => {
            let (ends, length) = candidate.plan.crowding(&candidate.request, *at);
            json!({ "kind": "crowded", "node": asked["boxes"][at.0]["id"], "face": FACES[at.1], "ends": ends, "length": length })
        }
    })
}

fn failed(reason: impl std::fmt::Display) -> Value {
    json!({ "kind": "failed", "reason": reason.to_string() })
}

pub fn lay(asked: &[u8]) -> String {
    let asked: Vec<Value> = match serde_json::from_slice(asked) {
        Ok(asked) => asked,
        Err(error) => return Value::Array(vec![failed(error)]).to_string(),
    };
    let answers = std::panic::catch_unwind(|| answered(&asked)).unwrap_or_else(|_| asked.iter().map(|_| failed("排版程序内部出错，详情见错误输出")).collect());
    Value::Array(answers).to_string()
}

fn answered(asked: &[Value]) -> Vec<Value> {
    let search = Search::default();
    let graphs: Vec<&[Value]> = asked.iter().map(|a| items(&a["graphs"])).collect();
    let mut answers: Vec<Option<Value>> = asked.iter().map(|_| None).collect();
    let mut candidates: Vec<Candidate> = vec![];
    for (view, ranked) in ranked_many(&graphs, &search).into_iter().enumerate() {
        let ranked = match ranked {
            Ok(ranked) => ranked,
            Err(failure) => { answers[view] = Some(failed(failure)); continue; }
        };
        for scored in ranked.into_iter().take(RANKS) {
            match request(&asked[view], &scored.placement) {
                Ok(request) => candidates.push(Candidate { view, plan: plan(&request), fit: fit_penalty(&scored.placement), placement: scored.placement, request }),
                Err(reason) => answers[view] = Some(failed(reason)),
            }
        }
    }
    let mut jobs: Vec<(usize, Setting)> = SETTINGS.iter().flat_map(|s| (0..candidates.len()).map(move |c| (c, *s))).collect();
    jobs.sort_by_key(|(c, _)| (Reverse(candidates[*c].request.edges.len()), candidates[*c].view));
    let first: Vec<AtomicUsize> = asked.iter().map(|_| AtomicUsize::new(usize::MAX)).collect();
    let drawn = spread(jobs.len(), search.threads, |k| {
        let (candidate, setting) = (&candidates[jobs[k].0], jobs[k].1);
        let (done, large) = (&first[candidate.view], candidate.request.edges.len() > LARGE);
        let drawing = draw(&candidate.request, &candidate.plan, Setting { polish: setting.polish && !large, ..setting }, || done.load(Ordering::Relaxed) < k)?;
        if large { done.fetch_min(k, Ordering::Relaxed); }
        Ok((route_cost(&drawing.routes) * candidate.fit, drawing))
    });
    let mut best: Vec<Option<(f64, Value)>> = asked.iter().map(|_| None).collect();
    let mut trouble: Vec<Option<Value>> = asked.iter().map(|_| None).collect();
    for (k, ((c, _), result)) in jobs.iter().zip(&drawn).enumerate() {
        let candidate = &candidates[*c];
        if k > first[candidate.view].load(Ordering::Relaxed) { continue; }
        match result {
            Ok((cost, drawing)) => if best[candidate.view].as_ref().map_or(true, |b| *cost < b.0) { best[candidate.view] = Some((*cost, seated(candidate, drawing))); },
            Err(found) => if trouble[candidate.view].is_none() { trouble[candidate.view] = troubled(candidate, &asked[candidate.view], found); },
        }
    }
    answers.into_iter().zip(best).zip(trouble).map(|((answer, best), trouble)| answer.or(best.map(|b| b.1)).or(trouble).unwrap_or_else(|| failed("没有可用的排版"))).collect()
}
