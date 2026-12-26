use crate::drawing::Request;
use crate::encode;
use crate::paint::{Page, Seat};
use crate::text::Fonts;
use serde::Serialize;
use std::collections::VecDeque;
use std::num::NonZero;
use std::panic::catch_unwind;
use std::sync::mpsc::{channel, Sender};
use std::sync::{LazyLock, Mutex, MutexGuard, PoisonError};
use std::thread;

static FONTS: LazyLock<Result<Fonts, String>> = LazyLock::new(Fonts::open);
static QUEUE: Mutex<Queue> = Mutex::new(Queue { waiting: VecDeque::new(), painters: 0 });

#[derive(Serialize)]
#[serde(rename_all = "lowercase", tag = "kind")]
enum Answer {
    Drawn { width: usize, height: usize, pills: Vec<Seat> },
    Failed { reason: String },
}

struct Job { request: String, answer: Sender<Answer> }

struct Queue { waiting: VecDeque<Job>, painters: usize }

fn failed(reason: &str) -> Answer { Answer::Failed { reason: reason.to_string() } }

fn broken() -> Answer { failed("renderer panicked while drawing") }

fn draw(request: &str) -> Result<Answer, String> {
    let Request { target, drawing } = serde_json::from_str(request).map_err(|error| format!("failed to parse drawing data: {error}"))?;
    let (page, pills) = Page::lay(&drawing, &mut FONTS.clone()?)?;
    std::fs::write(&target, encode::png(&page)).map_err(|error| format!("failed to write {target}: {error}"))?;
    Ok(Answer::Drawn { width: page.width, height: page.height, pills })
}

fn queue() -> MutexGuard<'static, Queue> { QUEUE.lock().unwrap_or_else(PoisonError::into_inner) }

fn next_job() -> Option<Job> {
    let mut queue = queue();
    let job = queue.waiting.pop_front();
    if job.is_none() { queue.painters -= 1; }
    job
}

fn paint_waiting() {
    while let Some(Job { request, answer }) = next_job() {
        let done = catch_unwind(|| draw(&request).unwrap_or_else(|reason| Answer::Failed { reason })).unwrap_or_else(|_| broken());
        let _ = answer.send(done);
    }
}

fn enqueue(job: Job) {
    let mut queue = queue();
    queue.waiting.push_back(job);
    if queue.painters >= thread::available_parallelism().map_or(1, NonZero::get) { return; }
    if thread::Builder::new().spawn(paint_waiting).is_ok() {
        queue.painters += 1;
    } else if queue.painters == 0 {
        for job in queue.waiting.drain(..) { let _ = job.answer.send(failed("failed to spawn drawing thread")); }
    }
}

pub fn open_fonts() { LazyLock::force(&FONTS); }

pub fn picture(request: &str) -> String {
    let (sender, answer) = channel();
    enqueue(Job { request: request.to_string(), answer: sender });
    serde_json::to_string(&answer.recv().unwrap_or_else(|_| broken())).expect("failed to serialize draw result as JSON")
}
