use crate::paint::Page;
use rayon::prelude::*;
use std::cell::RefCell;
use std::cmp::Reverse;
use std::collections::BinaryHeap;

const BAND_ROWS: usize = 128;
const LONGEST: usize = 258;
const END: usize = 256;
const LONGEST_SYMBOL: usize = 285;
const SYMBOLS: usize = 286;
const ADLER: u64 = 65521;

struct Part { data: Vec<u8>, sum: Sum }

#[derive(Clone, Copy)]
enum Token { Pixel([u8; 3]), Byte(u8), Longest(u32), Repeat(u16) }

thread_local! {
    static BAND: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static TOKENS: RefCell<Vec<Token>> = const { RefCell::new(Vec::new()) };
}

#[derive(Clone, Copy)]
struct Sum { a: u64, b: u64, len: u64 }

impl Sum {
    fn byte(&mut self, value: u8) {
        self.a += value as u64;
        self.b += self.a;
        self.len += 1;
    }

    fn pixels(&mut self, delta: [u8; 3], count: usize) {
        if delta == [0; 3] {
            self.b += self.a * 3 * count as u64;
            self.len += 3 * count as u64;
            return;
        }
        for _ in 0..count {
            for value in delta { self.byte(value); }
        }
    }

    fn reduce(&mut self) {
        self.a %= ADLER;
        self.b %= ADLER;
    }

    fn joined(self, next: Sum) -> Sum {
        let a = (self.a + next.a + ADLER - 1) % ADLER;
        let b = (self.b + next.b + (next.len % ADLER) * ((self.a + ADLER - 1) % ADLER)) % ADLER;
        Sum { a, b, len: self.len + next.len }
    }
}

#[derive(Clone, Copy, Default)]
struct Code { bits: u32, size: u32 }

struct Bits { out: Vec<u8>, held: u64, count: u32 }

impl Bits {
    fn put(&mut self, bits: u32, size: u32) {
        self.held |= (bits as u64) << self.count;
        self.count += size;
        if self.count >= 32 {
            self.out.extend_from_slice(&(self.held as u32).to_le_bytes());
            self.held >>= 32;
            self.count -= 32;
        }
    }

    fn align(&mut self) {
        let bytes = self.count.div_ceil(8) as usize;
        self.out.extend_from_slice(&self.held.to_le_bytes()[..bytes]);
        self.held = 0;
        self.count = 0;
    }
}

fn length_code(length: u16) -> (usize, u32, u32) {
    let v = length as u32 - 3;
    if length as usize == LONGEST { return (LONGEST_SYMBOL, 0, 0); }
    if v < 8 { return (257 + v as usize, 0, 0); }
    let extra = v.ilog2() - 2;
    (257 + (4 * (extra + 1) + ((v >> extra) & 3)) as usize, v & ((1 << extra) - 1), extra)
}

fn code_sizes(counts: &[u32], longest: u32) -> Vec<u32> {
    let mut weights: Vec<u32> = counts.to_vec();
    loop {
        let mut parents: Vec<usize> = vec![usize::MAX; counts.len()];
        let mut heap: BinaryHeap<Reverse<(u32, usize)>> = weights.iter().enumerate().filter(|(_, w)| **w > 0).map(|(n, w)| Reverse((*w, n))).collect();
        while heap.len() > 1 {
            let (Some(Reverse((x, left))), Some(Reverse((y, right)))) = (heap.pop(), heap.pop()) else { break };
            let parent = parents.len();
            parents.push(usize::MAX);
            parents[left] = parent;
            parents[right] = parent;
            heap.push(Reverse((x + y, parent)));
        }
        let mut depths = vec![0u32; parents.len()];
        for n in (0..parents.len()).rev() {
            if parents[n] != usize::MAX { depths[n] = depths[parents[n]] + 1; }
        }
        depths.truncate(counts.len());
        if depths.iter().all(|d| *d <= longest) { return depths; }
        for w in &mut weights { *w = w.div_ceil(2); }
    }
}

fn codes(sizes: &[u32]) -> Vec<Code> {
    let mut counts = [0u32; 16];
    for size in sizes.iter().filter(|size| **size > 0) { counts[*size as usize] += 1; }
    let mut first = [0u32; 16];
    for size in 1..16 { first[size] = (first[size - 1] + counts[size - 1]) << 1; }
    sizes.iter().map(|size| {
        if *size == 0 { return Code::default(); }
        let bits = first[*size as usize];
        first[*size as usize] += 1;
        Code { bits: bits.reverse_bits() >> (32 - size), size: *size }
    }).collect()
}

fn repeat(tokens: &mut Vec<Token>, delta: [u8; 3], count: usize) {
    tokens.push(Token::Pixel(delta));
    let rest = 3 * (count - 1);
    if rest >= LONGEST { tokens.push(Token::Longest((rest / LONGEST) as u32)); }
    if rest % LONGEST > 0 { tokens.push(Token::Repeat((rest % LONGEST) as u16)); }
}

fn tokenize(band: &[u8], width: usize, tokens: &mut Vec<Token>) -> Sum {
    let mut sum = Sum { a: 1, b: 0, len: 0 };
    let stride = width * 4;
    let empty = vec![0u8; stride];
    tokens.clear();
    for (n, row) in band.chunks_exact(stride).enumerate() {
        let (filter, above) = if n == 0 { (0, &empty[..]) } else { (2, &band[(n - 1) * stride..n * stride]) };
        tokens.push(Token::Byte(filter));
        sum.reduce();
        sum.byte(filter);
        if row == above {
            repeat(tokens, [0; 3], width);
            sum.pixels([0; 3], width);
            continue;
        }
        let delta = |x: usize| -> [u8; 3] { std::array::from_fn(|k| row[4 * x + k].wrapping_sub(above[4 * x + k])) };
        let mut x = 0;
        while x < width {
            let one = delta(x);
            let mut end = x + 1;
            if one == [0; 3] {
                while end + 16 <= width && row[4 * end..4 * end + 64] == above[4 * end..4 * end + 64] { end += 16; }
            }
            while end < width && delta(end) == one { end += 1; }
            repeat(tokens, one, end - x);
            sum.pixels(one, end - x);
            x = end;
        }
    }
    sum.reduce();
    sum
}

fn write(tokens: &[Token], last: bool) -> Vec<u8> {
    const ORDER: [usize; 19] = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
    let mut counts = [0u32; SYMBOLS];
    counts[END] = 1;
    for token in tokens {
        match token {
            Token::Byte(value) => counts[*value as usize] += 1,
            Token::Pixel(delta) => for value in delta { counts[*value as usize] += 1; },
            Token::Longest(count) => counts[LONGEST_SYMBOL] += count,
            Token::Repeat(length) => counts[length_code(*length).0] += 1,
        }
    }
    let sizes = code_sizes(&counts, 15);
    let table = codes(&sizes);
    let mut bits = Bits { out: Vec::with_capacity(tokens.len() * 2 + 512), held: 0, count: 0 };
    bits.put(last as u32, 1);
    bits.put(2, 2);
    bits.put(SYMBOLS as u32 - 257, 5);
    bits.put(2, 5);
    bits.put(15, 4);
    let listed = || sizes.iter().copied().chain([0, 0, 1]);
    let mut size_counts = [0u32; 19];
    for size in listed() { size_counts[size as usize] += 1; }
    let size_sizes = code_sizes(&size_counts, 7);
    let size_table = codes(&size_sizes);
    for n in ORDER { bits.put(size_sizes[n], 3); }
    for size in listed() { bits.put(size_table[size as usize].bits, size_table[size as usize].size); }
    let longest = table[LONGEST_SYMBOL];
    for token in tokens {
        match token {
            Token::Byte(value) => bits.put(table[*value as usize].bits, table[*value as usize].size),
            Token::Pixel(delta) => for value in delta { bits.put(table[*value as usize].bits, table[*value as usize].size); },
            Token::Longest(count) => for _ in 0..*count { bits.put(longest.bits, longest.size + 1); },
            Token::Repeat(length) => {
                let (symbol, extra, size) = length_code(*length);
                bits.put(table[symbol].bits, table[symbol].size);
                bits.put(extra, size + 1);
            }
        }
    }
    bits.put(table[END].bits, table[END].size);
    if !last { bits.put(0, 3); }
    bits.align();
    if !last { bits.out.extend_from_slice(&[0, 0, 0xff, 0xff]); }
    bits.out
}

fn pack(page: &Page, first: usize, rows: usize) -> Part {
    BAND.with_borrow_mut(|band| TOKENS.with_borrow_mut(|tokens| {
        let size = page.band_bytes(rows);
        if band.len() < size { band.resize(size, 0); }
        page.draw(first, rows, &mut band[..size]);
        let sum = tokenize(&band[..size], page.width, tokens);
        Part { data: write(tokens, first + rows == page.height), sum }
    }))
}

fn chunk(out: &mut Vec<u8>, kind: &[u8; 4], pieces: &[&[u8]]) {
    let mut crc = crc32fast::Hasher::new();
    crc.update(kind);
    out.extend_from_slice(&(pieces.iter().map(|p| p.len()).sum::<usize>() as u32).to_be_bytes());
    out.extend_from_slice(kind);
    for piece in pieces {
        crc.update(piece);
        out.extend_from_slice(piece);
    }
    out.extend_from_slice(&crc.finalize().to_be_bytes());
}

pub fn png(page: &Page) -> Vec<u8> {
    let parts: Vec<Part> = (0..page.height.div_ceil(BAND_ROWS)).into_par_iter().map(|n| pack(page, n * BAND_ROWS, BAND_ROWS.min(page.height - n * BAND_ROWS))).collect();
    let mut head = vec![];
    head.extend_from_slice(&(page.width as u32).to_be_bytes());
    head.extend_from_slice(&(page.height as u32).to_be_bytes());
    head.extend_from_slice(&[8, 2, 0, 0, 0]);
    let sum = parts.iter().fold(Sum { a: 1, b: 0, len: 0 }, |sum, part| sum.joined(part.sum));
    let check = (((sum.b << 16) | sum.a) as u32).to_be_bytes();
    let mut out = Vec::with_capacity(parts.iter().map(|p| p.data.len()).sum::<usize>() + 128);
    out.extend_from_slice(b"\x89PNG\r\n\x1a\n");
    chunk(&mut out, b"IHDR", &[&head]);
    let mut body: Vec<&[u8]> = vec![&[0x78, 0x01]];
    body.extend(parts.iter().map(|part| part.data.as_slice()));
    body.push(&check);
    chunk(&mut out, b"IDAT", &body);
    chunk(&mut out, b"IEND", &[]);
    out
}
