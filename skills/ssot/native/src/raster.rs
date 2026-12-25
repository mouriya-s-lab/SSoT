use crate::drawing::Request;
use crate::encode;
use crate::paint::{Page, Seat};
use crate::text::Fonts;
use serde::Serialize;
use std::collections::VecDeque;
use std::num::NonZero;
use std::panic::catch_unwind;
use std::sync::mpsc::{channel, Receiver, Sender, TryRecvError};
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

struct Job { request: Vec<u8>, answer: Sender<Answer> }

struct Queue { waiting: VecDeque<Job>, painters: usize }

pub struct Work { answer: Receiver<Answer>, found: Option<Answer> }

fn failed(reason: &str) -> Answer { Answer::Failed { reason: reason.to_string() } }

fn broken() -> Answer { failed("画图时程序出错") }

fn draw(request: &[u8]) -> Result<Answer, String> {
    let Request { target, drawing } = serde_json::from_slice(request).map_err(|error| format!("图面数据读不出来：{error}"))?;
    let (page, pills) = Page::lay(&drawing, &mut FONTS.clone()?)?;
    std::fs::write(&target, encode::png(&page)).map_err(|error| format!("写不了 {target}：{error}"))?;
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
        for job in queue.waiting.drain(..) { let _ = job.answer.send(failed("系统开不了画图用的线程")); }
    }
}

#[no_mangle]
pub extern "C" fn ssot_open_fonts() {
    let _ = thread::Builder::new().spawn(|| LazyLock::force(&FONTS));
}

#[no_mangle]
pub unsafe extern "C" fn ssot_draw_start(request: *const u8, length: usize) -> *mut Work {
    let (sender, answer) = channel();
    enqueue(Job { request: std::slice::from_raw_parts(request, length).to_vec(), answer: sender });
    Box::into_raw(Box::new(Work { answer, found: None }))
}

#[no_mangle]
pub unsafe extern "C" fn ssot_draw_ready(work: *mut Work) -> bool {
    let work = &mut *work;
    if work.found.is_none() {
        work.found = match work.answer.try_recv() {
            Ok(answer) => Some(answer),
            Err(TryRecvError::Disconnected) => Some(broken()),
            Err(TryRecvError::Empty) => None,
        };
    }
    work.found.is_some()
}

#[no_mangle]
pub unsafe extern "C" fn ssot_draw_finish(work: *mut Work, written: *mut usize) -> *mut u8 {
    let Work { answer, found } = *Box::from_raw(work);
    let answer = found.or_else(|| answer.recv().ok()).unwrap_or_else(broken);
    let answer = serde_json::to_vec(&answer).unwrap_or_default().into_boxed_slice();
    *written = answer.len();
    Box::into_raw(answer) as *mut u8
}
