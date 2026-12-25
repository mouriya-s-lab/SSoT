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

#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

fn read(paths: &str) -> String {
    let files: Vec<&str> = paths.split('\0').filter(|p| !p.is_empty()).collect();
    match parse::parse(&files).and_then(|draft| model::structure(&draft, &files)) {
        Ok(structure) => format!("{{\"kind\":\"read\",\"structure\":{structure}}}"),
        Err(reason) => format!("{{\"kind\":\"beyond\",\"reason\":{}}}", json::text(&reason)),
    }
}

#[no_mangle]
pub unsafe extern "C" fn ssot_read_c4(paths: *const u8, length: usize, written: *mut usize) -> *mut u8 {
    let paths = String::from_utf8_lossy(std::slice::from_raw_parts(paths, length));
    let answer = read(&paths).into_bytes().into_boxed_slice();
    *written = answer.len();
    Box::into_raw(answer) as *mut u8
}

#[no_mangle]
pub unsafe extern "C" fn ssot_lay(asked: *const u8, length: usize, written: *mut usize) -> *mut u8 {
    let answer = lay::lay(std::slice::from_raw_parts(asked, length)).into_bytes().into_boxed_slice();
    *written = answer.len();
    Box::into_raw(answer) as *mut u8
}

#[no_mangle]
pub unsafe extern "C" fn ssot_free(data: *mut u8, length: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(data, length)));
}
