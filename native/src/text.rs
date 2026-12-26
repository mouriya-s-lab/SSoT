use harfrust::{unicode, Direction, Feature, Language, Script};
use icu_segmenter::{options::LineBreakOptions, LineSegmenter};
use skia_safe::{font, font_style, Canvas, Data, Font, FontHinting, FontMgr, FontStyle, GlyphId, Paint, Point, Rect, TextBlobBuilder, Typeface};
use std::collections::HashMap;
use std::ops::Range;
use std::sync::{Arc, LazyLock, OnceLock};
use ttf_parser::{
    gpos::{PairAdjustment, PositioningSubtable},
    gsub::{SingleSubstitution, SubstitutionSubtable},
    opentype_layout::LayoutTable,
    RawFaceTables, Tag,
};
use unicode_bidi::{BidiInfo, Level};
use unicode_linebreak::{break_property, linebreaks, BreakClass};
use unicode_properties::{EmojiStatus, UnicodeEmoji};

const FAMILIES: [&str; 6] = ["IBM Plex Sans", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", ".AppleSystemUIFont", "sans-serif"];
struct Manager(FontMgr);

unsafe impl Send for Manager {}
unsafe impl Sync for Manager {}

static MANAGER: LazyLock<Manager> = LazyLock::new(|| Manager(FontMgr::new()));

const EM: f32 = 1000.0;
const FULL: f64 = 0.95;

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub enum Weight { Regular, Medium, Semibold }

#[derive(Clone, Copy)]
pub enum Digits { Tabular, Plain }

#[derive(Clone, Copy)]
pub enum Wrapping { Words, Anywhere }

#[derive(Clone, Copy)]
pub struct Style { pub size: f64, pub weight: Weight, pub tracking: f64, pub oblique: bool, pub digits: Digits }

pub const fn style(size: f64, weight: Weight, digits: Digits) -> Style { Style { size, weight, tracking: 0.0, oblique: false, digits } }

#[derive(Clone, Copy)]
struct Glyph { face: usize, id: GlyphId, advance: f64, shift: f64 }

#[derive(Clone, Copy)]
struct Part { id: GlyphId, advance: f64, right: f64, up: f64 }

#[derive(Clone)]
enum Shaped { Drawn(Glyph), Cluster { face: usize, parts: Vec<Part>, spaced: bool }, Joined, Hidden }

#[derive(Clone, Copy, PartialEq, Eq)]
enum Look { Written(Script), Pictured }

struct Run { range: Range<usize>, level: u8, look: Look }

#[derive(Clone)]
enum Search { Named(usize), System(Vec<usize>), Over }

#[derive(Clone)]
struct Ligature { parts: Vec<GlyphId>, into: GlyphId, advance: f64 }

#[derive(Clone)]
struct Tables { head: Data, hhea: Data, maxp: Data, gpos: Option<Data>, gsub: Option<Data> }

#[derive(Clone)]
struct Source {
    face: Typeface,
    coloured: bool,
    thickened: bool,
    shaper: Arc<OnceLock<Option<harfrust::Font>>>,
    tables: Option<Tables>,
    ligatures: Vec<Ligature>,
    tabular: HashMap<GlyphId, (GlyphId, f64)>,
    kerned: HashMap<(GlyphId, GlyphId), f64>,
    localized: bool,
    forms: HashMap<(Script, GlyphId), Option<(GlyphId, f64)>>,
}

#[derive(Clone)]
struct Family {
    weight: i32,
    language: Option<Language>,
    sources: Vec<Source>,
    named: Vec<usize>,
    waiting: &'static [&'static str],
    glyphs: HashMap<(char, bool), Glyph>,
    joined: HashMap<Vec<char>, Option<Glyph>>,
    substitutes: HashMap<char, Option<usize>>,
    ascent: f64,
    descent: f64,
}

#[derive(Clone)]
pub struct Fonts { families: [Family; 3] }

pub struct Text { chars: Vec<char>, levels: Vec<u8>, cut: bool }

pub struct Line { pub text: Text, pub width: f64 }

impl Text {
    pub fn new(words: &str) -> Text {
        let chars: Vec<char> = words.chars().collect();
        if !chars.iter().any(|c| needs_shaping(*c)) { return Text { chars, levels: vec![], cut: false }; }
        let found = BidiInfo::new(words, Some(Level::ltr())).levels;
        let levels = words.char_indices().map(|(at, _)| found[at].number()).collect();
        Text { chars, levels, cut: false }
    }

    fn part(&self, range: Range<usize>) -> Text {
        Text { chars: self.chars[range.clone()].to_vec(), levels: self.levels.get(range).map(<[u8]>::to_vec).unwrap_or_default(), cut: false }
    }

    fn visual(&self) -> Vec<usize> {
        let mut order: Vec<usize> = (0..self.chars.len()).collect();
        for level in (1..=self.levels.iter().copied().max().unwrap_or(0)).rev() {
            let mut from = 0;
            for run in self.levels.chunk_by(|a, b| (*a >= level) == (*b >= level)) {
                if run[0] >= level { order[from..from + run.len()].reverse(); }
                from += run.len();
            }
        }
        order
    }

    fn scripts(&self) -> Vec<Script> {
        let written = |c: char| Some(unicode::script(c as u32)).filter(|s| *s != Script::COMMON && *s != Script::INHERITED);
        let own = &self.chars[..self.chars.len() - self.cut as usize];
        let mut script = own.iter().find_map(|c| written(*c)).unwrap_or(Script::COMMON);
        let mut out: Vec<Script> = own.iter().map(|c| {
            script = written(*c).unwrap_or(script);
            script
        }).collect();
        out.resize(self.chars.len(), Script::COMMON);
        out
    }

    fn runs(&self) -> Vec<Run> {
        let scripts = self.scripts();
        let mut out: Vec<Run> = vec![];
        for (n, c) in self.chars.iter().enumerate() {
            let script = scripts[n];
            let level = self.levels[n];
            let look = match out.last() {
                Some(last) if last.look == Look::Pictured && dresses(*c) => Look::Pictured,
                _ if pictured(*c) => Look::Pictured,
                _ => Look::Written(script),
            };
            match out.last_mut() {
                Some(last) if last.level == level && last.look == look => last.range.end = n + 1,
                _ => out.push(Run { range: n..n + 1, level, look }),
            }
        }
        out
    }
}

fn needs_shaping(c: char) -> bool {
    let code = c as u32;
    match code {
        0..=0xFF => false,
        0x100..=0x24F | 0x450..=0x482 | 0x48A..=0x52F => unicode::decompose(code).is_some(),
        0x300..=0x36F | 0x483..=0x489 | 0x590..=0x10FF | 0x1100..=0x11FF | 0x135D..=0x135F | 0x1700..=0x1FFF => true,
        0x200E | 0x200F | 0x202A..=0x202E | 0x2066..=0x2069 | 0x20D0..=0x20E2 | 0x20E4..=0x20FF => true,
        0x2CEF..=0x2CF1 | 0x2D7F | 0x2DE0..=0x2DFF | 0x302A..=0x302F | 0x3099 | 0x309A | 0xA66F..=0xA6F1 | 0xA800..=0xABFF | 0xD7B0..=0xD7FF => true,
        0xFB1D..=0xFDFF | 0xFE20..=0xFE2F | 0xFE70..=0xFEFE | 0x10800..=0x11FFF | 0x16A00..=0x16FFF | 0x1BC00..=0x1BCFF | 0x1D165..=0x1D1AD | 0x1E000..=0x1EFFF => true,
        _ => false,
    }
}

fn marks(c: char) -> bool { unicode::script(c as u32) == Script::INHERITED || unicode::combining_class(c as u32) != 0 }

fn pictured(c: char) -> bool { matches!(c as u32, 0x2300..=0x23FF | 0x2600..=0x27BF | 0x2B00..=0x2BFF | 0x1F000..=0x1FAFF) }

fn dresses(c: char) -> bool { matches!(c, '\u{200d}' | '\u{fe00}'..='\u{fe0f}' | '\u{20e3}' | '\u{e0020}'..='\u{e007f}') }

fn sized(face: &Typeface, size: f32) -> Font {
    let mut out = Font::new(face.clone(), size);
    out.set_subpixel(true);
    out.set_linear_metrics(true);
    out.set_hinting(FontHinting::None);
    out.set_edging(font::Edging::AntiAlias);
    out
}

fn advance_at(face: &Typeface, id: GlyphId, size: f32) -> f64 {
    let mut width = [0.0];
    sized(face, size).get_widths(&[id], &mut width);
    (width[0] / size) as f64
}

fn advance(face: &Typeface, id: GlyphId) -> f64 { advance_at(face, id, EM) }

fn wide(c: char) -> bool {
    matches!(c as u32, 0x2E80..=0x9FFF | 0xAC00..=0xD7AF | 0xF900..=0xFAFF | 0xFF00..=0xFFEF | 0x20000..=0x3FFFF)
}

fn opens(c: char) -> bool { "（「『《〈【〔".contains(c) }

fn closes(c: char) -> bool { "）」』》〉】〕，。、；：".contains(c) }

fn trims_after(a: char, b: char) -> bool { closes(a) && (opens(b) || closes(b) || "·”’\u{3000}".contains(b)) }

fn trims_before(a: char, b: char) -> bool { opens(b) && (opens(a) || "·“‘\u{3000}".contains(a)) }

const EMOJI_MARK: char = '\u{fe0f}';
const TEXT_MARK: char = '\u{fe0e}';

fn coloured(c: char, next: Option<&char>) -> bool {
    match next {
        Some(&EMOJI_MARK) => true,
        Some(&TEXT_MARK) => false,
        _ => c >= '\u{231a}' && !wide(c) && matches!(c.emoji_status(), EmojiStatus::EmojiPresentation | EmojiStatus::EmojiPresentationAndModifierBase | EmojiStatus::EmojiPresentationAndEmojiComponent | EmojiStatus::EmojiPresentationAndModifierAndEmojiComponent),
    }
}

fn cursive(script: Script) -> bool {
    [Script::ARABIC, Script::HANIFI_ROHINGYA, Script::MANDAIC, Script::MONGOLIAN, Script::NKO, Script::PHAGS_PA, Script::SYRIAC].contains(&script)
}

fn invisible(c: char) -> bool {
    matches!(c as u32, 0..=0x1F | 0x7F..=0x9F | 0xAD | 0x200B..=0x200F | 0x2028..=0x202E | 0x2060..=0x206F | 0xFE00..=0xFE0F | 0xFEFF | 0xE0000..=0xE0FFF)
}

fn emoji_sequence(text: &[char]) -> usize {
    const JOINER: char = '\u{200d}';
    let regional = |c: char| matches!(c, '\u{1f1e6}'..='\u{1f1ff}');
    let dressing = |c: char| matches!(c, EMOJI_MARK | '\u{20e3}' | '\u{1f3fb}'..='\u{1f3ff}' | '\u{e0020}'..='\u{e007f}');
    if let [a, b, ..] = text { if regional(*a) && regional(*b) { return 2; } }
    let mut end = 1;
    loop {
        end += text[end..].iter().take_while(|c| dressing(**c)).count();
        match text[end..] {
            [JOINER, next, ..] if next != ' ' => end += 2,
            _ => return if text[1..end].iter().any(|c| *c != EMOJI_MARK) { end } else { 1 },
        }
    }
}

struct Measures { font: Font }

impl Measures {
    const UNIT: f32 = 65536.0;

    fn fixed(value: f32) -> i32 { (value * Measures::UNIT).round() as i32 }
}

impl harfrust::FontFuncs for Measures {
    fn glyph_h_advance(&self, _: &harfrust::ShaperFont, glyph: harfrust::GlyphId) -> i32 {
        let mut width = [0.0];
        self.font.get_widths(&[glyph.to_u32() as GlyphId], &mut width);
        Measures::fixed(width[0])
    }

    fn glyph_extents(&self, _: &harfrust::ShaperFont, glyph: harfrust::GlyphId) -> Option<harfrust::GlyphExtents> {
        let mut ink = [Rect::default()];
        self.font.get_bounds(&[glyph.to_u32() as GlyphId], &mut ink, None);
        let [ink] = ink;
        Some(harfrust::GlyphExtents { x_bearing: Measures::fixed(ink.left), y_bearing: Measures::fixed(-ink.top), width: Measures::fixed(ink.width()), height: Measures::fixed(-ink.height()) })
    }
}

fn shaper(face: &Typeface) -> Option<harfrust::Font> {
    const NEEDED: [&[u8; 4]; 16] = [b"GDEF", b"GPOS", b"GSUB", b"OS/2", b"avar", b"cmap", b"feat", b"fvar", b"head", b"hhea", b"hmtx", b"kern", b"kerx", b"maxp", b"morx", b"name"];
    let tables: Vec<([u8; 4], Data)> = NEEDED.into_iter().filter_map(|tag| Some((*tag, face.copy_table_data(u32::from_be_bytes(*tag))?))).collect();
    let mut file = vec![0, 1, 0, 0];
    file.extend_from_slice(&(tables.len() as u16).to_be_bytes());
    file.extend_from_slice(&[0; 6]);
    let mut at = 12 + 16 * tables.len();
    for (tag, data) in &tables {
        file.extend_from_slice(tag);
        for field in [0, at, data.size()] { file.extend_from_slice(&(field as u32).to_be_bytes()); }
        at += data.size().next_multiple_of(4);
    }
    for (_, data) in &tables {
        file.extend_from_slice(data.as_bytes());
        file.resize(file.len().next_multiple_of(4), 0);
    }
    let font = harfrust::Font::new(file, 0)?;
    let place = face.variation_design_position().unwrap_or_default();
    Some(font.instance_builder().variations(place.iter().map(|p| (harfrust::Tag::from_u32(*p.axis), p.value))).build())
}

fn substitute(sub: SingleSubstitution, glyph: GlyphId) -> Option<GlyphId> {
    let row = sub.coverage().get(ttf_parser::GlyphId(glyph))?;
    match sub {
        SingleSubstitution::Format1 { delta, .. } => Some(glyph.wrapping_add_signed(delta)),
        SingleSubstitution::Format2 { substitutes, .. } => substitutes.get(row).map(|g| g.0),
    }
}

fn breaks_in_ascii(before: Option<char>, a: char, b: char) -> bool {
    if a == '-' && b.is_ascii_digit() { return before.is_some_and(|c| c.is_ascii_alphanumeric()); }
    if "!),./:;?]}".contains(b) || a.is_ascii_alphanumeric() || "$'(/<@[^_`{".contains(a) { return false; }
    if (a == '-' && b == '$') || (a == '?' && "\"'".contains(b)) { return false; }
    "(<[{".contains(b) || "-?".contains(a)
}

fn chances(text: &[char]) -> Vec<bool> {
    let mut out = vec![false; text.len() + 1];
    let plain: String = text.iter().map(|c| match c { '“' | '‘' => '（', '”' | '’' => '）', c => *c }).collect();
    let mut found = linebreaks(&plain).map(|(at, _)| at).peekable();
    let mut byte = 0;
    let shown = |c: char| matches!(c, '!'..='~');
    for (n, c) in plain.chars().enumerate() {
        while found.next_if(|at| *at < byte).is_some() {}
        let after_unicode = found.peek() == Some(&byte);
        byte += c.len_utf8();
        if n == 0 { continue; }
        let last = text[n - 1];
        out[n] = if text[n] == ' ' { false }
            else if last == ' ' { true }
            else if shown(last) && shown(text[n]) { breaks_in_ascii(n.checked_sub(2).map(|k| text[k]), last, text[n]) }
            else if opens(text[n]) && matches!(break_property(last as u32), BreakClass::Alphabetic | BreakClass::Numeric | BreakClass::HebrewLetter) { true }
            else if (last == '’' && text[n].is_ascii()) || (text[n] == '’' && last.is_ascii()) { false }
            else { after_unicode };
    }
    let mut from = 0;
    for run in text.chunk_by(|a, b| unspaced(*a) == unspaced(*b)) {
        if unspaced(run[0]) {
            let words: String = run.iter().collect();
            let found: Vec<usize> = LineSegmenter::new_lstm(LineBreakOptions::default()).segment_str(&words).collect();
            for (n, (at, _)) in words.char_indices().enumerate().skip(1) { out[from + n] = found.contains(&at); }
        }
        from += run.len();
    }
    out[text.len()] = true;
    out
}

fn unspaced(c: char) -> bool { c >= '\u{e00}' && break_property(c as u32) == BreakClass::ComplexContext }

impl Tables {
    fn read(face: &Typeface) -> Option<Tables> {
        let copy = |tag: &[u8; 4]| face.copy_table_data(u32::from_be_bytes(*tag));
        Some(Tables { head: copy(b"head")?, hhea: copy(b"hhea")?, maxp: copy(b"maxp")?, gpos: copy(b"GPOS"), gsub: copy(b"GSUB") })
    }

    fn parsed(&self) -> Option<ttf_parser::Face<'_>> {
        let mut raw = RawFaceTables::default();
        raw.head = self.head.as_bytes();
        raw.hhea = self.hhea.as_bytes();
        raw.maxp = self.maxp.as_bytes();
        raw.gpos = self.gpos.as_ref().map(Data::as_bytes);
        raw.gsub = self.gsub.as_ref().map(Data::as_bytes);
        ttf_parser::Face::from_raw_tables(raw).ok()
    }

    fn substitutions(&self, tag: &[u8; 4], mut visit: impl FnMut(SubstitutionSubtable)) {
        let Some(layout) = self.parsed().and_then(|face| face.tables().gsub) else { return };
        for feature in layout.features.into_iter().filter(|f| f.tag == Tag::from_bytes(tag)) {
            for lookup in feature.lookup_indices.into_iter().filter_map(|n| layout.lookups.get(n)) {
                lookup.subtables.into_iter::<SubstitutionSubtable>().for_each(&mut visit);
            }
        }
    }

    fn ligatures(&self, face: &Typeface) -> Vec<Ligature> {
        let latin: Vec<GlyphId> = ('A'..='z').map(|c| face.unichar_to_glyph(c as i32)).collect();
        let mut out: Vec<Ligature> = vec![];
        self.substitutions(b"liga", |sub| {
            let SubstitutionSubtable::Ligature(sub) = sub else { return };
            for first in &latin {
                let Some(set) = sub.coverage.get(ttf_parser::GlyphId(*first)).and_then(|n| sub.ligature_sets.get(n)) else { continue };
                for one in set {
                    let parts: Vec<GlyphId> = std::iter::once(*first).chain(one.components.into_iter().map(|g| g.0)).collect();
                    if out.iter().any(|l| l.parts == parts) { continue; }
                    out.push(Ligature { parts, into: one.glyph.0, advance: advance(face, one.glyph.0) });
                }
            }
        });
        out
    }

    fn tabular(&self, face: &Typeface) -> HashMap<GlyphId, (GlyphId, f64)> {
        let digits: Vec<GlyphId> = ('0'..='9').map(|c| face.unichar_to_glyph(c as i32)).collect();
        let mut out = HashMap::new();
        self.substitutions(b"tnum", |sub| {
            let SubstitutionSubtable::Single(sub) = sub else { return };
            for digit in &digits {
                if let Some(into) = substitute(sub, *digit) { out.entry(*digit).or_insert_with(|| (into, advance(face, into))); }
            }
        });
        out
    }

    fn localizes(&self) -> bool {
        self.parsed().and_then(|face| face.tables().gsub).is_some_and(|layout| layout.features.into_iter().any(|f| f.tag == Tag::from_bytes(b"locl")))
    }

    fn local_form(&self, glyph: GlyphId, script: Script, language: Option<&Language>) -> Option<GlyphId> {
        let layout: LayoutTable = self.parsed()?.tables().gsub?;
        let (scripts, languages) = Script::tags_for_language(Some(script), language);
        let tag = |t: &harfrust::Tag| Tag::from_bytes(&t.to_be_bytes());
        let table = scripts.as_slice().iter().map(tag).chain([b"DFLT", b"dflt", b"latn"].map(Tag::from_bytes)).find_map(|t| layout.scripts.find(t))?;
        let system = languages.as_slice().iter().find_map(|t| table.languages.find(tag(t))).or(table.default_language)?;
        let mut lookups: Vec<u16> = system.feature_indices.into_iter().filter_map(|n| layout.features.get(n)).filter(|f| f.tag == Tag::from_bytes(b"locl")).flat_map(|f| f.lookup_indices).collect();
        lookups.sort_unstable();
        lookups.dedup();
        let form = lookups.into_iter().filter_map(|n| layout.lookups.get(n)).fold(glyph, |now, lookup| {
            lookup.subtables.into_iter::<SubstitutionSubtable>().find_map(|sub| match sub {
                SubstitutionSubtable::Single(sub) => substitute(sub, now),
                _ => None,
            }).unwrap_or(now)
        });
        Some(form).filter(|form| *form != glyph)
    }

    fn kerning(&self, a: GlyphId, b: GlyphId) -> Option<f64> {
        let parsed = self.parsed()?;
        let layout = parsed.tables().gpos?;
        let (left, right) = (ttf_parser::GlyphId(a), ttf_parser::GlyphId(b));
        let feature = layout.features.into_iter().find(|f| f.tag == Tag::from_bytes(b"kern"))?;
        for lookup in feature.lookup_indices.into_iter().filter_map(|n| layout.lookups.get(n)) {
            for sub in lookup.subtables.into_iter::<PositioningSubtable>() {
                let PositioningSubtable::Pair(pair) = sub else { continue };
                let Some(row) = pair.coverage().get(left) else { continue };
                let found = match pair {
                    PairAdjustment::Format1 { sets, .. } => sets.get(row).and_then(|set| set.get(right)),
                    PairAdjustment::Format2 { classes, matrix, .. } => matrix.get((classes.0.get(left), classes.1.get(right))),
                };
                if let Some((first, _)) = found { return Some(first.x_advance as f64 / parsed.units_per_em() as f64); }
            }
        }
        None
    }
}

impl Source {
    fn new(face: Typeface, wanted: i32) -> Source {
        let tables = Tables::read(&face);
        let coloured = [b"sbix", b"COLR", b"CBDT"].iter().any(|tag| face.get_table_size(u32::from_be_bytes(**tag)).is_some_and(|size| size > 0));
        Source {
            coloured,
            thickened: wanted >= 600 && *face.font_style().weight() < 600 && !coloured,
            ligatures: tables.as_ref().map(|t| t.ligatures(&face)).unwrap_or_default(),
            tabular: tables.as_ref().map(|t| t.tabular(&face)).unwrap_or_default(),
            kerned: HashMap::new(),
            localized: tables.as_ref().is_some_and(Tables::localizes),
            forms: HashMap::new(),
            shaper: Arc::default(),
            tables,
            face,
        }
    }

    fn kern(&mut self, a: GlyphId, b: GlyphId) -> f64 {
        let tables = &self.tables;
        *self.kerned.entry((a, b)).or_insert_with(|| tables.as_ref().and_then(|t| t.kerning(a, b)).unwrap_or(0.0))
    }

    fn localize(&mut self, glyph: Glyph, script: Script, language: Option<&Language>) -> Glyph {
        if !self.localized { return glyph; }
        let (tables, face) = (&self.tables, &self.face);
        let form = *self.forms.entry((script, glyph.id)).or_insert_with(|| tables.as_ref()?.local_form(glyph.id, script, language).map(|id| (id, advance(face, id))));
        form.map_or(glyph, |(id, advance)| Glyph { id, advance, ..glyph })
    }

    fn shaped(&self, s: Style, text: &[char], range: Range<usize>, level: u8, script: Script, language: Option<&Language>) -> Option<Vec<(usize, Part)>> {
        let font = self.shaper.get_or_init(|| shaper(&self.face)).as_ref()?;
        let measures = Measures { font: sized(&self.face, s.size as f32) };
        let points: Vec<u32> = text.iter().map(|c| *c as u32).collect();
        let mut buffer = harfrust::Buffer::new();
        buffer.set_pre_context_codepoints(&points[..range.start]);
        buffer.set_post_context_codepoints(&points[range.end..]);
        for n in range { buffer.push(points[n], n as u32); }
        buffer.set_direction(if level % 2 == 1 { Direction::RightToLeft } else { Direction::LeftToRight });
        buffer.set_script(Some(script));
        buffer.set_language(language.cloned());
        buffer.guess_segment_properties();
        let feature = |tag: &[u8; 4], on: u32| Feature::new(harfrust::Tag::new(tag), on, ..);
        let mut features = vec![];
        if matches!(s.digits, Digits::Tabular) { features.push(feature(b"tnum", 1)); }
        if s.tracking != 0.0 { features.extend([feature(b"liga", 0), feature(b"clig", 0)]); }
        let sized = harfrust::ShaperFont::new(font).with_scale(Measures::fixed(s.size as f32)).with_font_funcs(Some(&measures));
        harfrust::shape(&sized, &mut buffer, harfrust::ShapeOptions::new().features(&features)).ok()?;
        let em = |value: i32| value as f64 / Measures::UNIT as f64 / s.size;
        Some(buffer.glyph_infos().iter().zip(buffer.glyph_positions()).map(|(info, place)| {
            (info.cluster as usize, Part { id: info.glyph_id as GlyphId, advance: em(place.x_advance), right: em(place.x_offset), up: em(place.y_offset) })
        }).collect())
    }

    fn single(&self, text: &[char], language: Option<&Language>) -> Option<GlyphId> {
        let parts = self.shaped(style(EM as f64, Weight::Regular, Digits::Plain), text, 0..text.len(), 0, Script::COMMON, language)?;
        let mut seen = parts.iter().filter(|(_, part)| part.advance != 0.0);
        match (seen.next(), seen.next()) {
            (Some((_, only)), None) if only.id != 0 => Some(only.id),
            _ => None,
        }
    }
}

fn upright(weight: i32) -> FontStyle { FontStyle::new(weight.into(), font_style::Width::NORMAL, font_style::Slant::Upright) }

impl Family {
    fn open(weight: i32) -> Result<Family, String> {
        let mut family = Family { weight, language: None, sources: vec![], named: vec![], waiting: &FAMILIES, glyphs: HashMap::new(), joined: HashMap::new(), substitutes: HashMap::new(), ascent: 0.0, descent: 0.0 };
        if !family.next() {
            let any = MANAGER.0.legacy_make_typeface(None, upright(weight)).ok_or("no usable fonts found on this system")?;
            let first = family.keep(any);
            family.named.push(first);
        }
        let (_, metrics) = sized(&family.sources[0].face, EM).metrics();
        family.ascent = -metrics.ascent as f64 / EM as f64;
        family.descent = metrics.descent as f64 / EM as f64;
        Ok(family)
    }

    fn next(&mut self) -> bool {
        while let [name, rest @ ..] = self.waiting {
            self.waiting = rest;
            if let Some(face) = MANAGER.0.match_family_style(name, upright(self.weight)) {
                let found = self.keep(face);
                self.named.push(found);
                return true;
            }
        }
        false
    }

    fn named(&mut self, place: usize) -> Option<usize> {
        while self.named.len() <= place {
            if !self.next() { return None; }
        }
        Some(self.named[place])
    }

    fn holding(&mut self, c: char) -> Option<usize> {
        let mut place = 0;
        while let Some(face) = self.named(place) {
            if self.has(face, c) { return Some(face); }
            place += 1;
        }
        None
    }

    fn has(&self, face: usize, c: char) -> bool { self.sources[face].face.unichar_to_glyph(c as i32) != 0 }

    fn system(&mut self, c: char, languages: &[&str]) -> Option<usize> {
        let face = MANAGER.0.match_family_style_character("", upright(self.weight), languages, c as i32)?;
        if face.unichar_to_glyph(c as i32) == 0 || face.family_name().contains("LastResort") { return None; }
        Some(self.keep(face))
    }

    fn keep(&mut self, face: Typeface) -> usize {
        let same = |known: &Typeface| known.unique_id() == face.unique_id() || (known.font_style() == face.font_style() && known.post_script_name().is_some_and(|name| Some(name) == face.post_script_name()));
        if let Some(known) = self.sources.iter().position(|s| same(&s.face)) { return known; }
        self.sources.push(Source::new(face, self.weight));
        self.sources.len() - 1
    }

    fn fallback(&mut self, c: char) -> Option<usize> {
        if let Some(found) = self.substitutes.get(&c) { return *found; }
        let found = ["zh-Hans", "ko", "ja", "en"].iter().find_map(|language| self.system(c, &[language]));
        self.substitutes.insert(c, found);
        found
    }

    fn sequence(&mut self, text: &[char]) -> Option<Glyph> {
        if let Some(found) = self.joined.get(text) { return *found; }
        let own = self.glyph(text[0], true).face;
        let face = if self.sources[own].coloured { own } else { self.glyph('\u{1f600}', true).face };
        let glyph = if self.sources[face].coloured { self.sources[face].single(text, self.language.as_ref()).map(|id| Glyph { face, id, advance: 0.0, shift: 0.0 }) } else { None };
        self.joined.insert(text.to_vec(), glyph);
        glyph
    }

    fn glyph(&mut self, c: char, emoji: bool) -> Glyph {
        if let Some(found) = self.glyphs.get(&(c, emoji)) { return *found; }
        let coloured = if emoji { self.system(c, &["und-Zsye"]) } else { None };
        let face = coloured.or_else(|| self.holding(c)).or_else(|| self.fallback(c)).unwrap_or(0);
        let id = self.sources[face].face.unichar_to_glyph(c as i32);
        let glyph = Glyph { face, id, advance: advance(&self.sources[face].face, id), shift: 0.0 };
        self.glyphs.insert((c, emoji), glyph);
        glyph
    }
}

impl Family {
    fn simple(&mut self, s: Style, whole: &Text, range: Range<usize>) -> Vec<Shaped> {
        let family = self;
        let text = &whole.chars[range.clone()];
        let mut plain: Vec<Glyph> = text.iter().enumerate().map(|(n, c)| match (*c, s.digits) {
            (c, _) if invisible(c) => Glyph { face: usize::MAX, id: 0, advance: 0.0, shift: 0.0 },
            (c, Digits::Tabular) if c.is_ascii_digit() => {
                let glyph = family.glyph(c, false);
                family.sources[glyph.face].tabular.get(&glyph.id).map_or(glyph, |(id, advance)| Glyph { face: glyph.face, id: *id, advance: *advance, shift: 0.0 })
            }
            (c, _) => family.glyph(c, coloured(c, text.get(n + 1))),
        }).collect();
        if plain.iter().any(|g| family.sources.get(g.face).is_some_and(|source| source.localized)) {
            for (glyph, script) in plain.iter_mut().zip(&whole.scripts()[range]) {
                if let Some(source) = family.sources.get_mut(glyph.face) { *glyph = source.localize(*glyph, *script, family.language.as_ref()); }
            }
        }
        let mut out: Vec<Shaped> = Vec::with_capacity(plain.len());
        let mut last: Option<usize> = None;
        let mut n = 0;
        while n < plain.len() {
            let mut glyph = plain[n];
            let sequence = if text[n].is_ascii_alphabetic() || wide(text[n]) { 1 } else { emoji_sequence(&text[n..]) };
            let one = if sequence > 1 { family.sequence(&text[n..n + sequence]) } else { None };
            if let Some(mut one) = one {
                one.advance = advance_at(&family.sources[one.face].face, one.id, s.size as f32);
                last = None;
                out.push(Shaped::Drawn(one));
                out.extend((1..sequence).map(|_| Shaped::Hidden));
                n += sequence;
                continue;
            }
            if glyph.face == usize::MAX {
                out.push(Shaped::Hidden);
                n += 1;
                continue;
            }
            let source = &mut family.sources[glyph.face];
            if source.coloured { glyph.advance = advance_at(&source.face, glyph.id, s.size as f32); }
            let joined = if text[n].is_ascii_alphabetic() && s.tracking == 0.0 {
                source.ligatures.iter().filter(|l| l.parts.len() <= plain.len() - n && l.parts.iter().zip(&plain[n..]).all(|(p, g)| *p == g.id && g.face == glyph.face)).max_by_key(|l| l.parts.len())
            } else { None };
            let span = joined.map_or(1, |l| l.parts.len());
            if let Some(l) = joined { glyph = Glyph { face: glyph.face, id: l.into, advance: l.advance, shift: 0.0 }; }
            if let Some(before) = last {
                if let Shaped::Drawn(left) = &mut out[before] {
                    if left.face == glyph.face && !wide(text[before]) && !wide(text[n]) { left.advance += source.kern(left.id, glyph.id); }
                    if left.advance > FULL && trims_after(text[before], text[n]) { left.advance -= 0.5; }
                    if glyph.advance > FULL && trims_before(text[before], text[n]) {
                        glyph.advance -= 0.5;
                        glyph.shift = -0.5;
                    }
                }
            }
            last = Some(out.len());
            out.push(Shaped::Drawn(glyph));
            out.extend((1..span).map(|_| Shaped::Joined));
            n += span;
        }
        out
    }

    fn joined(&mut self, s: Style, text: &[char], whole: Range<usize>, level: u8, script: Script) -> Vec<Shaped> {
        let first = whole.start;
        let mut out: Vec<Shaped> = whole.clone().map(|_| Shaped::Hidden).collect();
        let mut open = vec![(whole, Search::Named(0))];
        while let Some((range, search)) = open.pop() {
            let shown = |c: &&char| !invisible(**c) && !marks(**c);
            let (face, next) = match search {
                Search::Named(place) => match self.named(place) {
                    Some(face) => (face, Search::Named(place + 1)),
                    None => {
                        open.push((range, Search::System(vec![])));
                        continue;
                    }
                },
                Search::System(mut tried) => {
                    let wanted = text[range.clone()].iter().find(|c| !invisible(**c) && !tried.iter().any(|n| self.has(*n, **c))).copied();
                    match wanted.and_then(|c| self.fallback(c)).filter(|n| !tried.contains(n)) {
                        Some(face) => {
                            tried.push(face);
                            (face, Search::System(tried))
                        }
                        None => (self.named[0], Search::Over),
                    }
                }
                Search::Over => (self.named[0], Search::Over),
            };
            let over = matches!(next, Search::Over);
            if !over && !text[range.clone()].iter().filter(shown).any(|c| self.has(face, *c)) && text[range.clone()].iter().any(|c| shown(&c)) {
                open.push((range, next));
                continue;
            }
            let parts = self.sources[face].shaped(s, text, range.clone(), level, script, self.language.as_ref()).unwrap_or_default();
            let mut clusters: Vec<(usize, Vec<Part>)> = vec![];
            for (cluster, part) in parts {
                match clusters.last_mut() {
                    Some((last, held)) if *last == cluster => held.push(part),
                    _ => clusters.push((cluster, vec![part])),
                }
            }
            clusters.sort_by_key(|(at, _)| *at);
            let ends: Vec<usize> = clusters.iter().skip(1).map(|(at, _)| *at).chain([range.end]).collect();
            let mut missing: Vec<Range<usize>> = vec![];
            for ((at, parts), end) in clusters.into_iter().zip(ends) {
                if !over && parts.iter().any(|part| part.id == 0) {
                    match missing.last_mut() {
                        Some(last) if last.end == at => last.end = end,
                        _ => missing.push(at..end),
                    }
                    continue;
                }
                out[at - first] = Shaped::Cluster { face, parts, spaced: !cursive(script) };
                for n in at + 1..end { out[n - first] = if shown(&&text[n]) { Shaped::Joined } else { Shaped::Hidden }; }
            }
            for range in missing { open.push((range, next.clone())); }
        }
        out
    }
}

impl Fonts {
    pub fn open() -> Result<Fonts, String> {
        let (regular, others) = rayon::join(|| Family::open(400), || rayon::join(|| Family::open(500), || Family::open(600)));
        Ok(Fonts { families: [regular?, others.0?, others.1?] })
    }

    pub fn speak(&mut self, language: &str) {
        for family in &mut self.families {
            family.language = Language::new(language);
            for source in &mut family.sources { source.forms.clear(); }
        }
    }

    fn lines(&self, s: Style) -> (f64, f64) {
        let family = &self.families[s.weight as usize];
        let (ascent, exact) = ((family.ascent * s.size).round(), family.descent * s.size);
        let descent = exact.round();
        if cfg!(target_os = "linux") && descent < exact && ascent >= 1.0 { (ascent - 1.0, descent + 1.0) } else { (ascent, descent) }
    }

    pub fn ascent(&self, s: Style) -> f64 { self.lines(s).0 }

    pub fn descent(&self, s: Style) -> f64 { self.lines(s).1 }

    fn shape(&mut self, s: Style, text: &Text) -> Vec<Shaped> {
        let family = &mut self.families[s.weight as usize];
        if text.levels.is_empty() { return family.simple(s, text, 0..text.chars.len()); }
        let mut out = Vec::with_capacity(text.chars.len());
        for run in text.runs() {
            match run.look {
                Look::Written(script) if run.level % 2 == 1 || text.chars[run.range.clone()].iter().any(|c| needs_shaping(*c)) => out.extend(family.joined(s, &text.chars, run.range, run.level, script)),
                Look::Written(_) | Look::Pictured => out.extend(family.simple(s, text, run.range)),
            }
        }
        out
    }

    fn advances(&mut self, s: Style, text: &Text) -> Vec<f64> {
        let shaped = self.shape(s, text);
        let mut out = vec![0.0; shaped.len()];
        for (n, one) in shaped.iter().enumerate() {
            let advance = match one {
                Shaped::Drawn(g) => g.advance * s.size + s.tracking,
                Shaped::Cluster { parts, spaced, .. } => parts.iter().map(|p| p.advance).sum::<f64>() * s.size + if *spaced { s.tracking } else { 0.0 },
                Shaped::Joined | Shaped::Hidden => continue,
            };
            let rest = shaped[n + 1..].iter().take_while(|g| matches!(g, Shaped::Joined | Shaped::Hidden));
            let sharing: Vec<usize> = std::iter::once(n).chain(rest.enumerate().filter(|(_, g)| matches!(g, Shaped::Joined)).map(|(k, _)| n + 1 + k)).collect();
            for at in &sharing { out[*at] = advance / sharing.len() as f64; }
        }
        out
    }

    pub fn width(&mut self, s: Style, text: &Text) -> f64 { self.advances(s, text).iter().sum() }

    pub fn longest_word(&mut self, s: Style, text: &str) -> f64 {
        let text = Text::new(text);
        let (advances, chances) = (self.advances(s, &text), chances(&text.chars));
        let (mut most, mut width) = (0f64, 0.0);
        for (n, c) in text.chars.iter().enumerate() {
            if chances[n] { width = 0.0; }
            if *c != ' ' { width += advances[n]; }
            most = most.max(width);
        }
        most
    }

    pub fn wrap(&mut self, s: Style, text: &str, limit: f64, wrapping: Wrapping) -> Vec<Line> {
        let text = Text::new(text);
        let advances = self.advances(s, &text);
        let chars = &text.chars;
        if chars.is_empty() { return vec![]; }
        let whole = advances.iter().sum();
        if whole <= limit + 0.01 { return vec![Line { text, width: whole }]; }
        let chances = chances(chars);
        let mut out = vec![];
        let mut start = 0;
        while start < chars.len() {
            let (mut width, mut fit, mut i) = (0.0, None, start);
            while i < chars.len() {
                let needed = if chars[i] == ' ' { width } else { width + advances[i] };
                if needed > limit + 0.01 { break; }
                width += advances[i];
                i += 1;
                if chances[i] { fit = Some(i); }
            }
            let end = match (fit, wrapping) {
                (Some(end), _) => end,
                (None, Wrapping::Anywhere) => i.max(start + 1 + advances[start + 1..].iter().take_while(|a| **a == 0.0).count()),
                (None, Wrapping::Words) => (start + 1..=chars.len()).find(|n| chances[*n]).unwrap_or(chars.len()),
            };
            let last = (start..end).rev().find(|n| chars[*n] != ' ').map_or(start, |n| n + 1);
            let text = text.part(start..last);
            out.push(Line { width: self.width(s, &text), text });
            start = end;
        }
        out
    }

    pub fn ellipsis(&mut self, s: Style, text: &str, limit: f64) -> Line {
        let text = Text::new(text);
        let advances = self.advances(s, &text);
        let mut width: f64 = advances.iter().sum();
        if width <= limit + 0.01 { return Line { text, width }; }
        let dots = self.width(s, &Text::new("…"));
        let mut order = text.visual();
        while width + dots > limit {
            let Some(last) = order.pop() else { break };
            width -= advances[last];
        }
        while order.pop_if(|n| advances[*n] == 0.0 && text.levels.get(*n).is_some_and(|level| level % 2 == 1)).is_some() {}
        order.sort_unstable();
        let chars = order.iter().map(|n| text.chars[*n]).chain(['…']).collect();
        let levels = if text.levels.is_empty() { vec![] } else { order.iter().map(|n| text.levels[*n]).chain([0]).collect() };
        Line { text: Text { chars, levels, cut: true }, width: width + dots }
    }

    pub fn draw(&mut self, canvas: &Canvas, s: Style, text: &Text, x: f64, baseline: f64, paint: &Paint) {
        let shaped = self.shape(s, text);
        let mut placed: Vec<(usize, GlyphId, Point)> = Vec::with_capacity(shaped.len());
        let mut at = 0.0;
        for n in text.visual() {
            match &shaped[n] {
                Shaped::Drawn(g) => {
                    placed.push((g.face, g.id, Point::new((at + g.shift * s.size) as f32, 0.0)));
                    at += g.advance * s.size + s.tracking;
                }
                Shaped::Cluster { face, parts, spaced } => {
                    for part in parts {
                        placed.push((*face, part.id, Point::new((at + part.right * s.size) as f32, (-part.up * s.size) as f32)));
                        at += part.advance * s.size;
                    }
                    if *spaced { at += s.tracking; }
                }
                Shaped::Joined | Shaped::Hidden => {}
            }
        }
        let sources = &self.families[s.weight as usize].sources;
        let mut builder = TextBlobBuilder::new();
        for run in placed.chunk_by(|a, b| a.0 == b.0) {
            let source = &sources[run[0].0];
            let mut chosen = sized(&source.face, s.size as f32);
            chosen.set_embolden(source.thickened);
            if s.oblique { chosen.set_skew_x(-0.25); }
            let (ids, places) = builder.alloc_run_pos(&chosen, run.len(), None);
            for (n, (_, id, place)) in run.iter().enumerate() {
                ids[n] = *id;
                places[n] = *place;
            }
        }
        if let Some(blob) = builder.make() {
            canvas.draw_text_blob(&blob, (x as f32, baseline as f32), paint);
        }
    }
}
