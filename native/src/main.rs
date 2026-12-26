mod canvas;
mod channel;
mod deploy;
mod drawing;
mod encode;
mod estimate;
mod json;
mod lay;
mod model;
mod paint;
mod parse;
mod picture;
mod place;
mod raster;
mod refine;
mod route;
mod svg;
mod text;

use std::io::{stdin, stdout, BufRead, Write};
use std::panic::{catch_unwind, AssertUnwindSafe};

#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

fn read(asked: &str) -> String {
    let files: Vec<String> = serde_json::from_str(asked).expect("failed to parse file list");
    let files: Vec<&str> = files.iter().map(String::as_str).collect();
    match parse::parse(&files).and_then(|draft| model::structure(&draft, &files)) {
        Ok(structure) => format!("{{\"kind\":\"read\",\"structure\":{structure}}}"),
        Err(reason) => format!("{{\"kind\":\"beyond\",\"reason\":{}}}", json::text(&reason)),
    }
}

fn send(line: &str) {
    let mut out = stdout().lock();
    let _ = writeln!(out, "{line}").and_then(|()| out.flush());
}

fn serve(op: &str, id: &str, asked: &str) {
    match op {
        "read" => send(&format!("{id} {}", read(asked))),
        "draw" => send(&format!("{id} {}", raster::picture(asked))),
        "lay" => lay::lay(asked, &|view, answer| send(&format!("{id} {}", serde_json::json!({ "view": view, "answer": answer })))),
        _ => panic!("unknown request: {op}"),
    }
}

fn take(line: &str) {
    if line == "fonts" { return raster::open_fonts(); }
    let mut parts = line.splitn(3, ' ');
    let (op, id, asked) = (parts.next().unwrap_or(""), parts.next().unwrap_or(""), parts.next().unwrap_or(""));
    if catch_unwind(AssertUnwindSafe(|| serve(op, id, asked))).is_err() { send(id); }
}

extern "C" { fn _exit(code: i32) -> !; }

fn main() {
    for line in stdin().lock().lines().map_while(Result::ok) { std::thread::spawn(move || take(&line)); }
    unsafe { _exit(0) }
}
