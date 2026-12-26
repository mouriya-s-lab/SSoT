use crate::drawing::{Area, Badge, Card, CardLook, Drawing, Edge, Frame, FrameLook, Group, Legend, Patch, Pill, Status, StatusTone, Swatch, Tier};
use crate::svg::{rgba, Icon, Icons};
use crate::text::{style, Digits, Fonts, Line, Style, Text, Weight, Wrapping};
use serde::Serialize;
use skia_safe::{
    paint, surfaces, AlphaType, BlurStyle, Canvas, ClipOp, Color4f, ColorType, ImageInfo, MaskFilter, Matrix, Paint, PaintCap, PaintJoin,
    Path, PathBuilder, PathEffect, PathVerb, Picture, PictureRecorder, PixelGeometry, RRect, Rect, SurfaceProps, SurfacePropsFlags,
};
use std::rc::Rc;

const SCALE: usize = 2;
const DOT_STEP: usize = 20 * SCALE;
const SIDE: f64 = 28.0;
const TITLE_INSET: f64 = 33.0;
const TEXT_CONTRAST: f32 = 0.0;
const TEXT_GAMMA: f32 = 1.0;

const WHITE: Color4f = rgb(0xffffff);
const INK: Color4f = rgb(0x171717);
const SECONDARY: Color4f = rgb(0x4a4a52);
const MUTED: Color4f = rgb(0x5c5c66);
const EXTERNAL: Color4f = rgb(0xeaecef);
const SUBTLE: Color4f = rgb(0xf1f2f4);
const ACCENT: Color4f = rgb(0x1d5bbf);
const ACCENT_SOFT: Color4f = rgb(0xeff6ff);
const ACCENT_INK: Color4f = rgb(0x1e40af);
const DANGER_INK: Color4f = rgb(0x991b1b);
const EDGE: Color4f = rgb(0x64748b);
const BEFORE: Color4f = rgb(0xa21caf);
const AFTER: Color4f = rgb(0x0e7490);
const FRAME: Color4f = tint(0xeff1f4, 0.78);
const LINE: Color4f = tint(0x171717, 0.10);
const LINE_FRAME: Color4f = tint(0x171717, 0.12);
const LINE_CARD: Color4f = tint(0x171717, 0.14);
const LINE_STRONG: Color4f = tint(0x171717, 0.20);
const LINE_STORE: Color4f = tint(0x171717, 0.18);
const GROUP: Color4f = tint(0x171717, 0.024);

const SMALL: Style = style(12.0, Weight::Regular, Digits::Tabular);
const SMALL_BOLD: Style = style(12.0, Weight::Semibold, Digits::Tabular);
const BUTTON: Style = style(12.0, Weight::Semibold, Digits::Plain);
const FRAME_TITLE: Style = style(13.0, Weight::Semibold, Digits::Plain);
const MARK: Style = style(11.0, Weight::Semibold, Digits::Plain);
const PILL: Style = style(12.0, Weight::Medium, Digits::Plain);
const CARD_TITLE: Style = style(14.0, Weight::Semibold, Digits::Tabular);
const NOTE: Style = style(13.0, Weight::Regular, Digits::Tabular);
const TITLE: Style = Style { tracking: -0.19, ..style(19.0, Weight::Semibold, Digits::Tabular) };

const PLAIN: [u8; 4] = [247, 247, 248, 255];
const DOT: [u8; 4] = [223, 223, 224, 255];

const fn tint(hex: u32, a: f32) -> Color4f {
    Color4f { r: ((hex >> 16) & 255) as f32 / 255.0, g: ((hex >> 8) & 255) as f32 / 255.0, b: (hex & 255) as f32 / 255.0, a }
}

const fn rgb(hex: u32) -> Color4f { tint(hex, 1.0) }

#[derive(Serialize)]
pub struct Seat { pub edge: usize, pub x: f64, pub y: f64, pub width: f64, pub height: f64 }

pub struct Page {
    pub width: usize,
    pub height: usize,
    canvas_top: usize,
    canvas_bottom: usize,
    picture: Picture,
    plates: Vec<Plate>,
}

fn snap(v: f64) -> f64 { (v + 0.5).floor() }

fn unit(v: f64) -> f64 { (v * 64.0).floor() / 64.0 }

fn area(x: f64, y: f64, w: f64, h: f64) -> Rect {
    Rect::from_ltrb(snap(x) as f32, snap(y) as f32, snap(x + w) as f32, snap(y + h) as f32)
}

fn fill(color: Color4f) -> Paint {
    let mut p = Paint::new(color, None);
    p.set_anti_alias(true);
    p
}

fn stroke(color: Color4f, width: f32) -> Paint {
    let mut p = fill(color);
    p.set_style(paint::Style::Stroke);
    p.set_stroke_width(width);
    p
}

fn stroked(canvas: &Canvas, path: &Path, pen: &Paint) {
    const TOGETHER: usize = 8;
    let precise = Matrix::scale((SCALE as f32, SCALE as f32));
    let mut wide = PathBuilder::new();
    if !skia_safe::path_utils::fill_path_with_paint(path, pen, &mut wide, None, precise) { return; }
    let outline = wide.detach();
    let ink = fill(pen.color4f());
    if pen.path_effect().is_none() {
        canvas.draw_path(&outline, &ink);
        return;
    }
    let (points, weights) = (outline.points(), outline.conic_weights());
    let (mut p, mut w, mut held) = (0, 0, 0);
    let mut part = PathBuilder::new();
    for verb in outline.verbs() {
        match verb {
            PathVerb::Move => {
                if held == TOGETHER {
                    canvas.draw_path(&part.detach(), &ink);
                    held = 0;
                }
                held += 1;
                part.move_to(points[p]);
                p += 1;
            }
            PathVerb::Line => { part.line_to(points[p]); p += 1; }
            PathVerb::Quad => { part.quad_to(points[p], points[p + 1]); p += 2; }
            PathVerb::Conic => { part.conic_to(points[p], points[p + 1], weights[w]); p += 2; w += 1; }
            PathVerb::Cubic => { part.cubic_to(points[p], points[p + 1], points[p + 2]); p += 3; }
            PathVerb::Close => { part.close(); }
        }
    }
    canvas.draw_path(&part.detach(), &ink);
}

fn over(top: Color4f, base: Color4f) -> Color4f {
    let mix = |t: f32, b: f32| t * top.a + b * (1.0 - top.a);
    Color4f::new(mix(top.r, base.r), mix(top.g, base.g), mix(top.b, base.b), 1.0)
}

fn best_gap(length: f32, dash: f32, gap: f32) -> f32 {
    let least = ((length + gap) / (dash + gap)).floor();
    let wide = (length - least * dash) / (least - 1.0);
    let narrow = (length - (least + 1.0) * dash) / least;
    if narrow <= 0.0 || (wide - gap).abs() < (narrow - gap).abs() { wide } else { narrow }
}

struct Plate { left: usize, top: usize, right: usize, bottom: usize, bend: usize, tint: [u8; 4] }

impl Plate {
    fn covers(&self, y: usize) -> bool { (self.top..self.bottom).contains(&y) }

    fn bends(&self, y: usize) -> bool { self.covers(y) && !(self.top + self.bend..self.bottom - self.bend).contains(&y) }

    fn span(&self, y: usize) -> (usize, usize) {
        let inset = if self.bends(y) { self.bend } else { 0 };
        (self.left + inset, self.right - inset)
    }

    fn at(&self, x: usize, y: usize) -> [u8; 4] {
        if !self.covers(y) || !(self.left..self.right).contains(&x) { return [0; 4]; }
        let depth = |v: usize, low: usize, high: usize| (self.bend as f32 - ((v - low).min(high - 1 - v) as f32 + 0.5)).max(0.0);
        let (dx, dy) = (depth(x, self.left, self.right), depth(y, self.top, self.bottom));
        if dx == 0.0 || dy == 0.0 { return self.tint; }
        let share = ((self.bend as f32 - dx.hypot(dy) + 0.5).clamp(0.0, 1.0) * 255.0).round() as u8;
        self.tint.map(|v| part(v, share))
    }
}

fn part(value: u8, share: u8) -> u8 { ((value as u32 * share as u32 * 2 + 255) / 510) as u8 }

fn pigment(color: Color4f) -> [u8; 4] {
    let byte = |v: f32| (v * 255.0).round() as u8;
    let a = byte(color.a);
    [part(byte(color.r), a), part(byte(color.g), a), part(byte(color.b), a), a]
}

fn lay_over(top: [u8; 4], base: [u8; 4]) -> [u8; 4] {
    std::array::from_fn(|n| top[n].saturating_add(part(base[n], 255 - top[3])))
}

#[derive(Clone, Copy)]
enum Rim { Solid(f32), Dashed }

impl Rim {
    fn width(self) -> f64 {
        match self {
            Rim::Solid(width) => width as f64,
            Rim::Dashed => 1.0,
        }
    }
}

struct Sheet { ground: Color4f, line: Color4f, rim: Rim }

fn changed(patch: Option<Patch>) -> Option<(Color4f, Color4f)> {
    match patch {
        Some(Patch::Removed) => Some((BEFORE, rgb(0xfdf4ff))),
        Some(Patch::Added) => Some((AFTER, rgb(0xecfeff))),
        Some(Patch::Before | Patch::After) | None => None,
    }
}

fn sided(patch: Option<Patch>) -> bool { matches!(patch, Some(Patch::Before | Patch::After)) }

fn frame_sheet(frame: &Frame) -> Sheet {
    if let Some((line, ground)) = changed(frame.patch) { return Sheet { ground, line, rim: Rim::Solid(2.0) }; }
    let (ground, line, rim) = match frame.look {
        FrameLook::Plain => (FRAME, LINE_FRAME, Rim::Solid(1.0)),
        FrameLook::External => (EXTERNAL, LINE_FRAME, Rim::Solid(1.0)),
        FrameLook::Untrusted => (rgb(0xfdf2ef), rgb(0xb5523b), Rim::Dashed),
        FrameLook::Tint0 => (tint(0xf4f0fb, 0.72), rgb(0x6f4fb0), Rim::Dashed),
        FrameLook::Tint1 => (tint(0xeef7f1, 0.72), rgb(0x2f7d4f), Rim::Dashed),
        FrameLook::Tint2 => (tint(0xfdf8e8, 0.72), rgb(0xa07a12), Rim::Dashed),
        FrameLook::Tint3 => (tint(0xeff6ff, 0.72), rgb(0x1d5bbf), Rim::Dashed),
    };
    Sheet { ground, line, rim: if sided(frame.patch) { Rim::Dashed } else { rim } }
}

fn card_sheet(card: &Card) -> Sheet {
    let plain = if card.external { EXTERNAL } else { WHITE };
    match changed(card.patch) {
        Some((line, soft)) => Sheet { ground: if card.external { EXTERNAL } else { soft }, line, rim: Rim::Solid(2.0) },
        None => Sheet { ground: plain, line: LINE_CARD, rim: if sided(card.patch) { Rim::Dashed } else { Rim::Solid(1.0) } },
    }
}

fn card_rim(card: &Card) -> f64 {
    match card.look {
        CardLook::Store => 0.0,
        CardLook::Card | CardLook::Person => card_sheet(card).rim.width(),
    }
}

struct Laid { outer: Rect, inner: Rect, head: Rect, flat: bool }

enum HeadPart<'a> { Title(&'a str), Meta(&'a str), Untrusted(&'a Badge), Tag(&'a str), Drill(&'a Badge), Mark(&'a str, Color4f), Note(&'a str) }

struct HeadItem<'a> { part: HeadPart<'a>, natural: f64, chrome: f64, style: Style, step: f64, frame: Option<f64> }

struct Painter<'a> { canvas: &'a Canvas, fonts: &'a mut Fonts, icons: Icons, plates: Vec<Plate>, laid: Vec<Laid>, floor: Rect, trouble: Option<String> }

impl Painter<'_> {
    fn text(&mut self, s: Style, words: &Text, x: f64, line_top: f64, line_height: f64, color: Color4f) {
        let (ascent, descent) = (self.fonts.ascent(s), self.fonts.descent(s));
        let top = line_top + ((line_height - ascent - descent) / 2.0).floor();
        self.fonts.draw(self.canvas, s, words, x, snap(top + ascent), &fill(color));
    }

    fn words(&mut self, s: Style, words: &str, x: f64, line_top: f64, line_height: f64, color: Color4f) {
        self.text(s, &Text::new(words), x, line_top, line_height, color);
    }

    fn block(&mut self, s: Style, lines: &[Line], x: f64, top: f64, step: f64, color: Color4f) {
        for (n, line) in lines.iter().enumerate() { self.text(s, &line.text, x, top + n as f64 * step, step, color); }
    }

    fn measure(&mut self, s: Style, words: &str) -> f64 {
        (self.fonts.width(s, &Text::new(words)) * 64.0 - 0.001).ceil() / 64.0
    }

    fn icon(&mut self, source: &str, color: Color4f) -> Rc<Icon> {
        self.icons.get(source, color).unwrap_or_else(|reason| {
            self.trouble.get_or_insert(reason);
            Rc::new(Icon::Blank)
        })
    }

    fn put(&self, icon: &Icon, x: f64, y: f64, size: (f64, f64)) {
        icon.draw(self.canvas, Rect::from_xywh(snap(x) as f32, snap(y) as f32, size.0 as f32, size.1 as f32));
    }

    fn plate(&self, r: Rect, radius: f32, color: Color4f) {
        self.canvas.draw_rrect(RRect::new_rect_xy(r, radius, radius), &fill(color));
    }

    fn shadow(&self, r: Rect, radius: f32, dy: f32, blur: f32, alpha: f32) {
        let own = RRect::new_rect_xy(r, radius, radius);
        let mut p = fill(rgba(0, 0, 0, alpha));
        p.set_mask_filter(MaskFilter::blur(BlurStyle::Normal, blur / 2.0, true));
        self.canvas.save();
        self.canvas.clip_rrect(own, ClipOp::Difference, true);
        self.canvas.draw_rrect(own.with_offset((0.0, dy)), &p);
        self.canvas.restore();
    }

    fn sheet(&self, r: Rect, radius: f32, sheet: &Sheet) {
        let outer = RRect::new_rect_xy(r, radius, radius);
        match sheet.rim {
            Rim::Dashed => {
                self.canvas.draw_rrect(outer, &fill(sheet.ground));
                self.dashes(r, radius, sheet.line);
            }
            Rim::Solid(width) => {
                let inner = RRect::new_rect_xy(r.with_inset((width, width)), radius - width, radius - width);
                if sheet.ground.a == 1.0 {
                    self.canvas.draw_rrect(outer, &fill(over(sheet.line, sheet.ground)));
                    self.canvas.draw_rrect(inner, &fill(sheet.ground));
                } else {
                    self.canvas.draw_rrect(outer, &fill(sheet.ground));
                    self.canvas.draw_drrect(outer, inner, &fill(sheet.line));
                }
            }
        }
    }

    fn below_everything(&self, r: Rect, radius: f32, ground: Color4f) -> bool {
        const FAINT: f32 = 0.03;
        let apart = |a: &Rect, b: &Rect| a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        let within = |a: &Rect, b: &Rect| a.left <= b.left && a.top <= b.top && b.right <= a.right && b.bottom <= a.bottom;
        within(&self.floor, &r) && r.width() >= 2.0 * radius && r.height() >= 2.0 * radius
            && self.laid.iter().all(|one| apart(&one.outer, &r) || (one.flat && ((within(&one.inner, &r) && apart(&one.head, &r)) || (ground.a < FAINT && within(&r, &one.outer)))))
    }

    fn ground(&mut self, r: Rect, radius: f32, sheet: &Sheet) -> bool {
        let flat = self.below_everything(r, radius, sheet.ground);
        if !flat {
            self.sheet(r, radius, sheet);
            return false;
        }
        let px = |v: f32| v as usize * SCALE;
        self.plates.push(Plate { left: px(r.left), top: px(r.top), right: px(r.right), bottom: px(r.bottom), bend: px(radius), tint: pigment(sheet.ground) });
        match sheet.rim {
            Rim::Dashed => self.dashes(r, radius, sheet.line),
            Rim::Solid(width) => {
                let outer = RRect::new_rect_xy(r, radius, radius);
                self.canvas.draw_drrect(outer, RRect::new_rect_xy(r.with_inset((width, width)), radius - width, radius - width), &fill(sheet.line));
            }
        }
        true
    }

    fn dashes(&self, r: Rect, radius: f32, line: Color4f) {
        const TOGETHER: usize = 8;
        const DASH: f32 = 3.0;
        let ink = fill(line);
        let (wide, tall, arc) = (r.width() - 2.0 * radius, r.height() - 2.0 * radius, radius * std::f32::consts::FRAC_PI_2);
        let middle = 2.0 * (r.width() + r.height() - 2.0) - (8.0 - 2.0 * std::f32::consts::PI) * (radius - 0.5);
        let step = DASH + best_gap(middle.round(), DASH, 2.0);
        let corners = [(r.right - radius, r.top + radius), (r.right - radius, r.bottom - radius), (r.left + radius, r.bottom - radius), (r.left + radius, r.top + radius)];
        let mut part = PathBuilder::new();
        let mut before = 0.0;
        let mut held = 0;
        for side in 0..8 {
            let length = match side { 0 | 4 => wide, 2 | 6 => tall, _ => arc };
            let mut n = ((before - DASH) / step).floor().max(0.0);
            loop {
                let (from, to) = ((n * step - before).max(0.0), (n * step + DASH - before).min(length));
                n += 1.0;
                if from >= length { break; }
                if to <= from { continue; }
                let bar = Rect::from_ltrb;
                match side {
                    0 => { part.add_rect(bar(r.left + radius + from, r.top, r.left + radius + to, r.top + 1.0), None, None); }
                    2 => { part.add_rect(bar(r.right - 1.0, r.top + radius + from, r.right, r.top + radius + to), None, None); }
                    4 => { part.add_rect(bar(r.right - radius - to, r.bottom - 1.0, r.right - radius - from, r.bottom), None, None); }
                    6 => { part.add_rect(bar(r.left, r.bottom - radius - to, r.left + 1.0, r.bottom - radius - from), None, None); }
                    _ => {
                        let (x, y) = corners[side / 2];
                        let turn = (side / 2) as f32 * 90.0 - 90.0;
                        let (start, sweep) = (turn + from / arc * 90.0, (to - from) / arc * 90.0);
                        let ring = |by: f32| bar(x - by, y - by, x + by, y + by);
                        part.arc_to(ring(radius), start, sweep, true);
                        part.arc_to(ring(radius - 1.0), start + sweep, -sweep, false);
                        part.close();
                    }
                }
                held += 1;
                if held == TOGETHER {
                    self.canvas.draw_path(&part.detach(), &ink);
                    held = 0;
                }
            }
            before += length;
        }
        self.canvas.draw_path(&part.detach(), &ink);
    }

    fn badge_width(&mut self, badge: &Badge, s: Style, side: f64) -> f64 {
        let mark = badge.icon.as_ref().map_or(0.0, |icon| self.icon(icon, INK).size().0 + 3.0);
        2.0 * side + mark + self.measure(s, &badge.text)
    }

    fn badge(&mut self, badge: &Badge, s: Style, side: f64, at: (f64, f64), ground: Color4f, ink: Color4f) {
        let width = self.badge_width(badge, s, side);
        self.plate(area(at.0, at.1, width, 20.0), 5.0, ground);
        let mut x = at.0 + side;
        if let Some(source) = &badge.icon {
            let icon = self.icon(source, ink);
            self.put(&icon, x, at.1 + (20.0 - icon.size().1) / 2.0, icon.size());
            x += icon.size().0 + 3.0;
        }
        self.words(s, &badge.text, x, at.1 + 4.0, 12.0, ink);
    }

    fn drill_width(&mut self, drill: &Badge) -> f64 { self.badge_width(drill, BUTTON, 7.0) }

    fn drill(&mut self, drill: &Badge, x: f64, y: f64) { self.badge(drill, BUTTON, 7.0, (x, y), ACCENT_SOFT, ACCENT_INK); }

    fn status_width(&mut self, status: &Status) -> f64 { self.badge_width(&status.badge, SMALL_BOLD, 6.0) }

    fn status(&mut self, status: &Status, x: f64, y: f64) {
        let (ground, ink) = match status.tone {
            StatusTone::Verified => (0xf0fdf4, 0x166534),
            StatusTone::Contract => (0xfff7ed, 0x9a3412),
            StatusTone::Theory => (0xf5f3ff, 0x5b21b6),
            StatusTone::Violation => (0xfef2f2, 0xb91c1c),
            StatusTone::Warning => (0xfffbeb, 0x92400e),
            StatusTone::Pending => (0xf4f4f5, 0x52525b),
        };
        self.badge(&status.badge, SMALL_BOLD, 6.0, (x, y), rgb(ground), rgb(ink));
    }

    fn tier(&mut self, tier: &Tier, dx: f64, dy: f64) {
        let Area { x, y, w, h } = tier.area;
        let (x, y) = (x + dx, y + dy);
        let r = area(x, y, w, h);
        let flat = self.ground(r, 14.0, &Sheet { ground: tint(0xeff1f4, 0.56), line: LINE_FRAME, rim: Rim::Dashed });
        let room = (w - 2.0 - 14.0).max(self.fonts.longest_word(SMALL_BOLD, &tier.label));
        let lines = self.fonts.wrap(SMALL_BOLD, &tier.label, room, Wrapping::Words);
        self.block(SMALL_BOLD, &lines, x + 15.0, y + 11.0, 18.0, MUTED);
        let wide = lines.iter().map(|l| l.width).fold(0.0, f64::max);
        self.laid.push(Laid { outer: r, inner: r.with_inset((1.0, 1.0)), head: area(x + 15.0, y + 11.0, wide, lines.len() as f64 * 18.0), flat });
    }

    fn head_item<'a>(&mut self, part: HeadPart<'a>) -> HeadItem<'a> {
        let (words, style, chrome, step, frame) = match &part {
            HeadPart::Title(words) => (*words, FRAME_TITLE, 12.0, 13.0, Some(24.0)),
            HeadPart::Meta(words) => (*words, SMALL, 0.0, 18.0, None),
            HeadPart::Untrusted(badge) => (badge.text.as_str(), SMALL_BOLD, 20.0 + badge.icon.as_ref().map_or(0.0, |icon| self.icon(icon, DANGER_INK).size().0), 18.0, Some(22.0)),
            HeadPart::Tag(words) => (*words, SMALL_BOLD, 18.0, 18.0, Some(22.0)),
            HeadPart::Drill(badge) => (badge.text.as_str(), BUTTON, 17.0 + badge.icon.as_ref().map_or(0.0, |icon| self.icon(icon, ACCENT_INK).size().0), 12.0, Some(20.0)),
            HeadPart::Mark(words, _) => (*words, MARK, 16.0, 18.0, None),
            HeadPart::Note(words) => (*words, SMALL, 0.0, 17.0, None),
        };
        let natural = self.measure(style, words) + chrome;
        HeadItem { part, natural, chrome, style, step, frame }
    }

    fn head(&mut self, frame: &Frame, x: f64, y: f64, limit: f64) -> Rect {
        const NOTE_WIDTH: f64 = 400.0;
        let mut parts = vec![HeadPart::Title(&frame.title)];
        parts.extend(frame.meta.as_deref().map(HeadPart::Meta));
        parts.extend(frame.untrusted.as_ref().map(HeadPart::Untrusted));
        parts.extend(frame.tags.iter().map(|tag| HeadPart::Tag(tag)));
        parts.extend(frame.drill.as_ref().map(HeadPart::Drill));
        parts.extend(frame.patch_tag.as_deref().zip(changed(frame.patch)).map(|(words, (ink, _))| HeadPart::Mark(words, ink)));
        parts.extend(frame.note.as_deref().map(HeadPart::Note));
        let items: Vec<HeadItem> = parts.into_iter().map(|part| self.head_item(part)).collect();
        let content: f64 = items.iter().map(|item| if matches!(item.part, HeadPart::Note(_)) { item.natural.min(NOTE_WIDTH) } else { item.natural }).sum();
        let width = (content + 8.0 * (items.len() - 1) as f64).min(limit);

        let mut rows: Vec<Vec<(HeadItem, f64, f64, Vec<Line>)>> = vec![vec![]];
        let mut at = 0.0;
        for item in items {
            let wanted = if matches!(item.part, HeadPart::Note(_)) { width.min(NOTE_WIDTH) } else { item.natural };
            if at > 0.0 && at + wanted > width + 0.01 {
                rows.push(vec![]);
                at = 0.0;
            }
            let words = match &item.part {
                HeadPart::Title(words) | HeadPart::Meta(words) | HeadPart::Tag(words) | HeadPart::Mark(words, _) | HeadPart::Note(words) => *words,
                HeadPart::Untrusted(badge) | HeadPart::Drill(badge) => badge.text.as_str(),
            };
            let own = if wanted > width { width.max(self.fonts.longest_word(item.style, words) + item.chrome) } else { wanted };
            let lines = self.fonts.wrap(item.style, words, own - item.chrome, Wrapping::Words);
            rows.last_mut().expect("rows start with one row").push((item, at, own, lines));
            at += own + 8.0;
        }

        let mut top = y;
        for row in &rows {
            let tall = |item: &HeadItem, lines: &[Line]| item.frame.unwrap_or(lines.len() as f64 * item.step + if matches!(item.part, HeadPart::Mark(..)) { 2.0 } else { 0.0 });
            let height = row.iter().map(|(item, _, _, lines)| tall(item, lines)).fold(0.0, f64::max);
            for (item, at, own, lines) in row {
                let (left, h) = (x + at, tall(item, lines));
                let own_top = top + (height - h) / 2.0;
                let (text_left, color) = match &item.part {
                    HeadPart::Title(_) => (left + 6.0, INK),
                    HeadPart::Meta(_) | HeadPart::Note(_) => (left, MUTED),
                    HeadPart::Tag(_) => {
                        self.sheet(area(left, own_top, *own, h), 11.0, &Sheet { ground: SUBTLE, line: LINE_CARD, rim: Rim::Solid(1.0) });
                        (left + 9.0, SECONDARY)
                    }
                    HeadPart::Mark(_, ink) => {
                        self.plate(area(left, own_top, *own, h), 10.0, *ink);
                        (left + 8.0, WHITE)
                    }
                    HeadPart::Untrusted(badge) => {
                        self.plate(area(left, own_top, *own, h), 11.0, tint(0xb5523b, 0.12));
                        (self.head_icon(badge, left + 8.0, own_top, h, DANGER_INK, 4.0), DANGER_INK)
                    }
                    HeadPart::Drill(badge) => {
                        self.plate(area(left, own_top, *own, h), 5.0, ACCENT_SOFT);
                        (self.head_icon(badge, left + 7.0, own_top, h, ACCENT_INK, 3.0), ACCENT_INK)
                    }
                };
                self.block(item.style, lines, text_left, own_top + (h - lines.len() as f64 * item.step) / 2.0, item.step, color);
            }
            top += height + 8.0;
        }
        area(x, y, width, top - 8.0 - y)
    }

    fn head_icon(&mut self, badge: &Badge, x: f64, top: f64, height: f64, ink: Color4f, gap: f64) -> f64 {
        let Some(source) = &badge.icon else { return x };
        let icon = self.icon(source, ink);
        self.put(&icon, x, top + (height - icon.size().1) / 2.0, icon.size());
        x + icon.size().0 + gap
    }

    fn frame(&mut self, frame: &Frame, dx: f64, dy: f64) {
        let Area { x, y, w, h } = frame.area;
        let (x, y) = (x + dx, y + dy);
        let r = area(x, y, w, h);
        let sheet = frame_sheet(frame);
        let flat = self.ground(r, 14.0, &sheet);
        let rim = sheet.rim.width();
        let head = self.head(frame, x + rim + 10.0, y + rim + frame.head_top, w - 2.0 * rim - 20.0);
        self.laid.push(Laid { outer: r, inner: r.with_inset((rim as f32, rim as f32)), head, flat });
    }

    fn group(&mut self, group: &Group, dx: f64, dy: f64) {
        let Area { x, y, w, h } = group.area;
        let (x, y) = (x + dx, y + dy);
        let r = area(x, y, w, h);
        let flat = self.ground(r, 12.0, &Sheet { ground: GROUP, line: LINE_CARD, rim: Rim::Dashed });
        let room = (w - 2.0 - 11.0 - 18.0).max(self.fonts.longest_word(SMALL_BOLD, &group.name));
        let whole = self.measure(SMALL_BOLD, &group.name);
        let lines = self.fonts.wrap(SMALL_BOLD, &group.name, room, Wrapping::Words);
        let label = area(x + 12.0, y + 8.0, whole.min(room) + 18.0, lines.len() as f64 * 18.0 + 6.0);
        self.sheet(label, 5.0, &Sheet { ground: tint(0xffffff, 0.88), line: LINE, rim: Rim::Solid(1.0) });
        self.block(SMALL_BOLD, &lines, x + 21.0, y + 11.0, 18.0, SECONDARY);
        self.laid.push(Laid { outer: r, inner: r.with_inset((1.0, 1.0)), head: label, flat });
    }

    fn edges(&self, edges: &[Edge], x: f64, y: f64) {
        let mut b = PathBuilder::new();
        b.move_to((-7.0, -3.2)).line_to((0.3, 0.0)).line_to((-7.0, 3.2)).close();
        let head = b.detach();
        self.canvas.save();
        self.canvas.translate((snap(x) as f32, snap(y) as f32));
        for edge in edges {
            let Some(path) = skia_safe::utils::parse_path::from_svg(&edge.path) else { continue };
            let (color, width) = changed(edge.patch).map_or((EDGE, 1.6), |(ink, _)| (ink, 2.2));
            let mut pen = stroke(color, width);
            pen.set_stroke_cap(PaintCap::Round);
            pen.set_stroke_join(PaintJoin::Round);
            if edge.dashed { pen.set_path_effect(PathEffect::dash(&[5.0, 4.0], 0.0)); }
            stroked(self.canvas, &path, &pen);
            let points = path.points();
            let Some(&end) = points.last() else { continue };
            let before = points.iter().rev().copied().find(|p| *p != end).unwrap_or(end);
            self.canvas.save();
            self.canvas.translate(end);
            self.canvas.rotate((end.y - before.y).atan2(end.x - before.x).to_degrees(), None);
            self.canvas.scale((0.8 * width, 0.8 * width));
            self.canvas.draw_path(&head, &fill(color));
            self.canvas.restore();
        }
        self.canvas.restore();
    }

    fn cylinder(&self, x: f64, y: f64, w: f64, h: f64, external: bool) {
        let (l, r, t, b) = (1.5f32, w as f32 - 1.5, 11.5f32, h as f32 - 11.5);
        let rim = |cy: f32| Rect::from_ltrb(l, cy - 10.0, r, cy + 10.0);
        let mut body = PathBuilder::new();
        body.move_to((l, t)).line_to((l, b)).arc_to(rim(b), 180.0, -180.0, false).line_to((r, t)).arc_to(rim(t), 0.0, -180.0, false).close();
        let body = body.detach();
        let line = stroke(LINE_STORE, 1.5);
        self.canvas.save();
        self.canvas.translate((snap(x) as f32, snap(y) as f32));
        let mut shade = fill(rgba(0, 0, 0, 0.04));
        shade.set_mask_filter(MaskFilter::blur(BlurStyle::Normal, 4.0, true));
        self.canvas.save();
        self.canvas.translate((0.0, 2.0));
        self.canvas.draw_path(&body, &shade);
        self.canvas.restore();
        self.canvas.draw_path(&body, &fill(if external { EXTERNAL } else { WHITE }));
        self.canvas.draw_path(&body, &line);
        self.canvas.draw_oval(rim(t), &fill(rgb(0xf4f5f7)));
        self.canvas.draw_oval(rim(t), &line);
        self.canvas.restore();
    }

    fn card_body(&mut self, card: &Card, dx: f64, dy: f64) {
        let Area { x, y, w, h } = card.area;
        let (x, y) = (x + dx, y + dy);
        if card.look == CardLook::Store {
            self.cylinder(x, y, w, h, card.external);
            return;
        }
        let r = area(x, y, w, h);
        let sheet = card_sheet(card);
        self.shadow(r, 10.0, 2.0, 6.0, 0.04);
        self.sheet(r, 10.0, &sheet);
        if card.look == CardLook::Person {
            let rim = sheet.rim.width();
            let cap = area(x + rim + (w - 2.0 * rim) / 2.0 - 17.0, y + rim - 19.0, 34.0, 34.0);
            self.shadow(cap, 17.0, 2.0, 6.0, 0.06);
            self.sheet(cap, 17.0, &Sheet { ground: WHITE, line: LINE_CARD, rim: Rim::Solid(1.0) });
            let avatar = self.icon(&card.icon, SECONDARY);
            let (iw, ih) = avatar.size();
            self.put(&avatar, cap.left as f64 + (34.0 - iw) / 2.0, cap.top as f64 + (34.0 - ih) / 2.0, (iw, ih));
        }
    }

    fn card_content(&mut self, card: &Card, dx: f64, dy: f64) {
        let Area { x, y, w, h } = card.area;
        let rim = card_rim(card);
        let (side, top, bottom) = match card.look {
            CardLook::Store => (16.0, 26.0, 15.0),
            CardLook::Person => (rim + 12.0, rim + 19.0, rim + 9.0),
            CardLook::Card => (rim + 12.0, rim + 10.0, rim + 9.0),
        };
        let (x, w, end) = (x + dx + side, w - 2.0 * side, y + dy + h - bottom);
        let mut at = y + dy + top;
        if card.drill.is_some() || card.status.is_some() {
            if let Some(drill) = &card.drill { self.drill(drill, x, at); }
            if let Some(status) = &card.status {
                let width = self.status_width(status);
                self.status(status, x + w - width, at);
            }
            at += 25.0;
        }
        let title_height = if card.title.is_empty() { 0.0 } else { 17.5 };
        let (mut title_x, mut head) = (x, title_height);
        if card.look != CardLook::Person {
            let icon = self.icon(&card.icon, SECONDARY);
            self.put(&icon, x + 1.0, at + 1.0, (18.0, 18.0));
            title_x += 27.0;
            head = 20.0;
        }
        let line = self.fonts.ellipsis(CARD_TITLE, &card.title, x + w - title_x);
        self.text(CARD_TITLE, &line.text, title_x, at + (head - 17.5) / 2.0, 17.5, INK);
        at += head + 5.0;
        let step = unit(12.0 * 1.36);
        let lines = card.description.as_ref().map(|words| self.fonts.wrap(SMALL, words, w, Wrapping::Anywhere)).unwrap_or_default();
        let (full, kind) = (lines.len() as f64 * step, if card.kind.is_empty() { 0.0 } else { 15.0 });
        let room = end - at - if lines.is_empty() { 0.0 } else { 5.0 };
        let kept = 1.0 - ((full + kind - room) / (full + kind).max(1.0)).clamp(0.0, 1.0);
        if !lines.is_empty() {
            self.canvas.save();
            self.canvas.clip_rect(area(x, at, w, full * kept), None, false);
            self.block(SMALL, &lines, x, at, step, SECONDARY);
            self.canvas.restore();
        }
        let line = self.fonts.ellipsis(SMALL, &card.kind, w);
        self.canvas.save();
        self.canvas.clip_rect(area(x, end - kind * kept, w, kind * kept), None, false);
        self.text(SMALL, &line.text, x, end - kind * kept, 15.0, MUTED);
        self.canvas.restore();
    }

    fn card_mark(&mut self, card: &Card, dx: f64, dy: f64) {
        let (Some(words), Some((ink, _))) = (&card.patch_tag, changed(card.patch)) else { return };
        let rim = card_rim(card);
        let width = self.measure(MARK, words) + 16.0;
        let (left, top) = (card.area.x + dx + card.area.w - rim - 10.0 - width, card.area.y + dy + rim - 11.0);
        self.plate(area(left, top, width, 20.0), 10.0, ink);
        self.words(MARK, words, left + 8.0, top + 1.0, 18.0, WHITE);
    }

    fn pill(&mut self, pill: &Pill, dx: f64, dy: f64) -> Seat {
        let step = unit(12.0 * 1.3);
        let full = self.measure(PILL, &pill.text);
        let lower = pill.lower.as_ref().map(|l| self.measure(PILL, l));
        let natural = full + lower.map_or(0.0, |l| l + 5.0);
        let room = (pill.max_width.unwrap_or(220.0) - 16.0).max(0.0);
        let inner = natural.min(room);
        let text_width = full.min(room);
        let lines = self.fonts.wrap(PILL, &pill.text, text_width, Wrapping::Anywhere);
        let stacked = lower.is_some_and(|l| text_width + 5.0 + l > inner + 0.01);
        let text_height = lines.len() as f64 * step;
        let (width, height) = (inner + 16.0, text_height + 8.0 + if stacked { step } else { 0.0 });
        let origin = (pill.x + dx, pill.y + dy);
        let shift = (-pill.share_x * width, -pill.share_y * height);
        let (ink, line) = match pill.patch {
            Some(Patch::Removed) => (BEFORE, tint(0xa21caf, 0.42)),
            Some(Patch::Added) => (AFTER, tint(0x0e7490, 0.42)),
            Some(Patch::Before | Patch::After) | None => (SECONDARY, LINE_CARD),
        };
        self.canvas.save();
        self.canvas.translate((shift.0 as f32, shift.1 as f32));
        let r = area(origin.0, origin.1, width, height);
        self.shadow(r, 12.0, 1.0, 4.0, 0.05);
        self.sheet(r, 12.0, &Sheet { ground: tint(0xffffff, 0.96), line, rim: Rim::Solid(1.0) });
        let (left, top) = (origin.0 + 8.0, origin.1 + 4.0);
        let row = if stacked { text_width } else { inner };
        let start = left + (inner - row) / 2.0;
        for (n, line) in lines.iter().enumerate() {
            self.text(PILL, &line.text, start + (text_width - line.width) / 2.0, top + n as f64 * step, step, ink);
        }
        if let (Some(label), Some(wide)) = (&pill.lower, lower) {
            let (at, line) = if stacked { (left + (inner - wide) / 2.0, top + text_height) } else { (start + text_width + 5.0, top + (text_height - step) / 2.0) };
            self.words(Style { oblique: true, ..PILL }, label, at, line, step, MUTED);
        }
        self.canvas.restore();
        Seat { edge: pill.edge, x: pill.x + shift.0, y: pill.y + shift.1, width, height }
    }

    fn swatch_size(&mut self, swatch: &Swatch) -> (f64, f64) {
        match swatch {
            Swatch::Svg { svg } => self.icon(svg, SECONDARY).size(),
            Swatch::Glyph { .. } => (16.0, 16.0),
            Swatch::Card { .. } | Swatch::Frame { .. } | Swatch::Group => (20.0, 14.0),
            Swatch::Drill { badge } => (self.drill_width(badge), 20.0),
            Swatch::Status { status } => (self.status_width(status), 20.0),
        }
    }

    fn swatch(&mut self, swatch: &Swatch, x: f64, y: f64, (w, h): (f64, f64)) {
        let box_ = |p: &Self, ground: Color4f, rim: Rim| p.sheet(area(x, y, w, h), 4.0, &Sheet { ground, line: LINE_STRONG, rim });
        match swatch {
            Swatch::Svg { svg } => {
                let icon = self.icon(svg, SECONDARY);
                self.put(&icon, x, y, icon.size());
            }
            Swatch::Glyph { svg } => {
                let icon = self.icon(svg, SECONDARY);
                let (iw, ih) = icon.size();
                let shrunk = (w / iw).min(1.0);
                self.put(&icon, x, y + ih * (1.0 - shrunk) / 2.0, (iw * shrunk, ih * shrunk));
            }
            Swatch::Card { external } => box_(self, if *external { EXTERNAL } else { WHITE }, Rim::Solid(1.0)),
            Swatch::Frame { external } => box_(self, if *external { EXTERNAL } else { FRAME }, Rim::Solid(1.0)),
            Swatch::Group => box_(self, GROUP, Rim::Dashed),
            Swatch::Drill { badge } => self.drill(badge, x, y),
            Swatch::Status { status } => self.status(status, x, y),
        }
    }

    fn legend(&mut self, legend: &[Legend], width: f64, top: f64) -> f64 {
        struct Item<'a> { swatch: &'a Swatch, x: f64, size: (f64, f64), lines: Vec<Line> }
        struct Row<'a> { height: f64, items: Vec<Item<'a>> }
        const GAP: f64 = 7.0;
        let step = unit(12.0 * 1.35);
        let limit = width - 2.0 * SIDE;
        let mut rows = vec![Row { height: 0.0, items: vec![] }];
        let mut at = 0.0;
        for item in legend {
            let size = self.swatch_size(&item.swatch);
            let whole = size.0 + GAP + self.measure(SMALL, &item.label);
            if at > 0.0 && at + whole > limit + 0.01 {
                rows.push(Row { height: 0.0, items: vec![] });
                at = 0.0;
            }
            let room = (whole.min(limit) - size.0 - GAP).max(self.fonts.longest_word(SMALL, &item.label));
            let lines = self.fonts.wrap(SMALL, &item.label, room, Wrapping::Words);
            let row = rows.last_mut().expect("rows start with one row");
            row.height = row.height.max(size.1).max(lines.len() as f64 * step);
            row.items.push(Item { swatch: &item.swatch, x: SIDE + at, size, lines });
            at += whole.min(limit) + 20.0;
        }
        let tall = 1.0 + 13.0 + rows.iter().map(|r| r.height).sum::<f64>() + 9.0 * (rows.len() - 1) as f64 + 15.0;
        self.canvas.draw_rect(area(0.0, top, width, tall), &fill(WHITE));
        self.canvas.draw_rect(area(0.0, top, width, 1.0), &fill(LINE));
        let mut y = top + 14.0;
        for row in rows {
            let middle = y + row.height / 2.0;
            for item in row.items {
                self.swatch(item.swatch, item.x, middle - item.size.1 / 2.0, item.size);
                self.block(SMALL, &item.lines, item.x + item.size.0 + GAP, middle - item.lines.len() as f64 * step / 2.0, step, SECONDARY);
            }
            y += row.height + 9.0;
        }
        tall
    }
}

impl Page {
    pub fn lay(drawing: &Drawing, fonts: &mut Fonts) -> Result<(Page, Vec<Seat>), String> {
        fonts.speak(drawing.lang.code());
        let width = drawing.width;
        let (title_step, note_step) = (unit(19.0 * 1.3), unit(13.0 * 1.45));
        let room = width - 2.0 * SIDE - TITLE_INSET;
        let title_room = room.max(fonts.longest_word(TITLE, &drawing.title));
        let titles = fonts.wrap(TITLE, &drawing.title, title_room, Wrapping::Words);
        let notes = drawing.description.as_ref().map(|d| fonts.wrap(NOTE, d, room, Wrapping::Words)).unwrap_or_default();
        let title_height = titles.len() as f64 * title_step;
        let row = title_height.max(24.0);
        let header = 18.0 + row + if notes.is_empty() { 0.0 } else { 4.0 + notes.len() as f64 * note_step } + 14.0 + 1.0;
        let below = header + drawing.height;
        let mut recorder = PictureRecorder::new();
        let canvas = recorder.begin_recording(Rect::from_wh((width * SCALE as f64) as f32, 1.0e9), true);
        canvas.scale((SCALE as f32, SCALE as f32));
        let floor = Rect::from_ltrb(0.0, snap(header) as f32, width as f32, snap(below) as f32);
        let mut p = Painter { canvas, fonts, icons: Icons::default(), plates: vec![], laid: vec![], floor, trouble: None };
        canvas.draw_rect(area(0.0, 0.0, width, header), &fill(WHITE));
        canvas.draw_rect(area(0.0, header - 1.0, width, 1.0), &fill(LINE));
        let mark = 18.0 + (row - 24.0) / 2.0;
        p.plate(area(SIDE, mark, 24.0, 24.0), 6.0, ACCENT_SOFT);
        let level = p.icon(&drawing.icon, ACCENT);
        p.put(&level, SIDE + 4.0, mark + 4.0, level.size());
        p.block(TITLE, &titles, SIDE + TITLE_INSET, 18.0 + (row - title_height) / 2.0, title_step, INK);
        p.block(NOTE, &notes, SIDE + TITLE_INSET, 22.0 + row, note_step, SECONDARY);
        let (dx, dy) = (drawing.stage_x, snap(header));
        for tier in &drawing.tiers { p.tier(tier, dx, dy); }
        for frame in &drawing.frames { p.frame(frame, dx, dy); }
        for group in &drawing.groups { p.group(group, dx, dy); }
        p.edges(&drawing.edges, dx, dy);
        for card in &drawing.cards { p.card_body(card, dx, dy); }
        for card in &drawing.cards { p.card_content(card, dx, dy); }
        for card in &drawing.cards { p.card_mark(card, dx, dy); }
        let seats = drawing.pills.iter().map(|pill| p.pill(pill, dx, dy)).collect();
        let tall = p.legend(&drawing.legend, width, below);
        let Painter { plates, trouble, .. } = p;
        if let Some(reason) = trouble { return Err(reason); }
        let page = Page {
            width: width.ceil() as usize * SCALE,
            height: (below + tall).ceil() as usize * SCALE,
            canvas_top: snap(header) as usize * SCALE,
            canvas_bottom: snap(below) as usize * SCALE,
            picture: recorder.finish_recording_as_picture(None).ok_or("failed to record picture")?,
            plates,
        };
        Ok((page, seats))
    }

    pub fn band_bytes(&self, rows: usize) -> usize { self.width * rows * 4 }

    pub fn draw(&self, first: usize, rows: usize, pixels: &mut [u8]) {
        self.ground(first, rows, pixels);
        let info = ImageInfo::new((self.width as i32, rows as i32), ColorType::RGBA8888, AlphaType::Opaque, None);
        let props = SurfaceProps::new_with_text_properties(SurfacePropsFlags::default(), PixelGeometry::Unknown, TEXT_CONTRAST, TEXT_GAMMA);
        let mut surface = surfaces::wrap_pixels(&info, pixels, None, Some(&props)).expect("a band has the size its picture asks for");
        let canvas = surface.canvas();
        canvas.translate((0.0, -(first as f32)));
        self.picture.playback(canvas);
    }

    fn cloth(&self, y: usize, reach: usize) -> Vec<u32> {
        let active: Vec<&Plate> = self.plates.iter().filter(|p| p.covers(y)).collect();
        let mut cuts: Vec<usize> = active.iter().flat_map(|p| { let (l, r) = p.span(y); [l, r] }).chain([0, self.width]).filter(|c| *c <= self.width).collect();
        cuts.sort_unstable();
        cuts.dedup();
        let mut row = vec![0u32; self.width];
        for span in cuts.windows(2) {
            let (from, to) = (span[0], span[1]);
            let layer = active.iter().filter(|p| { let (l, r) = p.span(y); l <= from && to <= r }).fold([0; 4], |base, p| lay_over(p.tint, base));
            row[from..to].fill(u32::from_ne_bytes(lay_over(layer, PLAIN)));
            if reach == 0 { continue; }
            let dot = u32::from_ne_bytes(lay_over(layer, DOT));
            for cell in from / DOT_STEP..=to / DOT_STEP {
                let middle = cell * DOT_STEP + DOT_STEP / 2;
                let (a, b) = ((middle - reach).clamp(from, to), (middle + reach).clamp(from, to));
                row[a..b].fill(dot);
            }
        }
        row
    }

    fn ground(&self, first: usize, rows: usize, pixels: &mut [u8]) {
        let (_, words, _) = unsafe { pixels[..self.width * 4 * rows].align_to_mut::<u32>() };
        let mut edge = first;
        let mut cloths: [Option<Vec<u32>>; 3] = [None, None, None];
        for (n, row) in words.chunks_exact_mut(self.width).enumerate() {
            let y = first + n;
            if y == edge {
                cloths = [None, None, None];
                edge = self.plates.iter().flat_map(|p| [p.top, p.top + p.bend, p.bottom - p.bend, p.bottom]).filter(|e| *e > y).min().unwrap_or(usize::MAX);
            }
            let reach = if (self.canvas_top..self.canvas_bottom).contains(&y) {
                match (y - self.canvas_top) % DOT_STEP {
                    18 | 21 => 1,
                    19 | 20 => 2,
                    _ => 0,
                }
            } else { 0 };
            row.copy_from_slice(cloths[reach].get_or_insert_with(|| self.cloth(y, reach)));
            for bent in self.plates.iter().filter(|p| p.bends(y)) {
                for x in (bent.left..bent.left + bent.bend).chain(bent.right - bent.bend..bent.right) {
                    let dotted = (DOT_STEP / 2 - reach..DOT_STEP / 2 + reach).contains(&(x % DOT_STEP));
                    let layer = self.plates.iter().fold([0; 4], |base, p| lay_over(p.at(x, y), base));
                    row[x] = u32::from_ne_bytes(lay_over(layer, if dotted { DOT } else { PLAIN }));
                }
            }
        }
    }
}
