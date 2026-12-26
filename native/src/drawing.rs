use serde::{Deserialize, Deserializer};

fn words<'de, D: Deserializer<'de>>(source: D) -> Result<String, D::Error> {
    Ok(collapse(&String::deserialize(source)?))
}

fn maybe_words<'de, D: Deserializer<'de>>(source: D) -> Result<Option<String>, D::Error> {
    Ok(Option::<String>::deserialize(source)?.map(|raw| collapse(&raw)).filter(|text| !text.is_empty()))
}

fn all_words<'de, D: Deserializer<'de>>(source: D) -> Result<Vec<String>, D::Error> {
    Ok(Vec::<String>::deserialize(source)?.iter().map(|raw| collapse(raw)).collect())
}

fn collapse(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for part in raw.split([' ', '\t', '\n', '\r', '\u{c}']).filter(|part| !part.is_empty()) {
        if !out.is_empty() { out.push(' '); }
        out.push_str(part);
    }
    out
}

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
pub enum Lang {
    #[serde(rename = "zh-CN")]
    Chinese,
    #[serde(rename = "en")]
    English,
}

impl Lang {
    pub fn code(self) -> &'static str {
        match self {
            Lang::Chinese => "zh-CN",
            Lang::English => "en",
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Patch { Removed, Added, Before, After }

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FrameLook { Plain, External, Untrusted, Tint0, Tint1, Tint2, Tint3 }

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CardLook { Card, Person, Store }

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StatusTone { Violation, Warning, Verified, Theory, Contract, Pending }

#[derive(Clone, Copy, Deserialize)]
pub struct Area {
    pub x: f64,
    pub y: f64,
    #[serde(rename = "width")]
    pub w: f64,
    #[serde(rename = "height")]
    pub h: f64,
}

#[derive(Deserialize)]
pub struct Badge {
    pub icon: Option<String>,
    #[serde(deserialize_with = "words")]
    pub text: String,
}

#[derive(Deserialize)]
pub struct Status { pub tone: StatusTone, pub badge: Badge }

#[derive(Deserialize)]
#[serde(rename_all = "lowercase", tag = "kind")]
pub enum Swatch {
    Svg { svg: String },
    Glyph { svg: String },
    Card { external: bool },
    Frame { external: bool },
    Group,
    Drill { badge: Badge },
    Status { status: Status },
}

#[derive(Deserialize)]
pub struct Tier {
    #[serde(flatten)]
    pub area: Area,
    #[serde(deserialize_with = "words")]
    pub label: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Frame {
    #[serde(flatten)]
    pub area: Area,
    pub look: FrameLook,
    pub patch: Option<Patch>,
    pub head_top: f64,
    #[serde(deserialize_with = "words")]
    pub title: String,
    #[serde(deserialize_with = "maybe_words")]
    pub meta: Option<String>,
    pub untrusted: Option<Badge>,
    #[serde(deserialize_with = "all_words")]
    pub tags: Vec<String>,
    pub drill: Option<Badge>,
    #[serde(deserialize_with = "maybe_words")]
    pub patch_tag: Option<String>,
    #[serde(deserialize_with = "maybe_words")]
    pub note: Option<String>,
}

#[derive(Deserialize)]
pub struct Group {
    #[serde(flatten)]
    pub area: Area,
    #[serde(deserialize_with = "words")]
    pub name: String,
}

#[derive(Deserialize)]
pub struct Edge { pub path: String, pub dashed: bool, pub patch: Option<Patch> }

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Card {
    #[serde(flatten)]
    pub area: Area,
    pub look: CardLook,
    pub external: bool,
    pub patch: Option<Patch>,
    #[serde(deserialize_with = "maybe_words")]
    pub patch_tag: Option<String>,
    pub icon: String,
    pub drill: Option<Badge>,
    pub status: Option<Status>,
    #[serde(deserialize_with = "words")]
    pub title: String,
    #[serde(deserialize_with = "maybe_words")]
    pub description: Option<String>,
    #[serde(deserialize_with = "words")]
    pub kind: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pill {
    pub edge: usize,
    pub x: f64,
    pub y: f64,
    pub share_x: f64,
    pub share_y: f64,
    pub max_width: Option<f64>,
    #[serde(deserialize_with = "words")]
    pub text: String,
    #[serde(deserialize_with = "maybe_words")]
    pub lower: Option<String>,
    pub patch: Option<Patch>,
}

#[derive(Deserialize)]
pub struct Legend {
    pub swatch: Swatch,
    #[serde(deserialize_with = "words")]
    pub label: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Drawing {
    pub lang: Lang,
    pub width: f64,
    pub stage_x: f64,
    pub height: f64,
    pub icon: String,
    #[serde(deserialize_with = "words")]
    pub title: String,
    #[serde(deserialize_with = "maybe_words")]
    pub description: Option<String>,
    pub tiers: Vec<Tier>,
    pub frames: Vec<Frame>,
    pub groups: Vec<Group>,
    pub edges: Vec<Edge>,
    pub cards: Vec<Card>,
    pub pills: Vec<Pill>,
    pub legend: Vec<Legend>,
}

#[derive(Deserialize)]
pub struct Request { pub target: String, pub drawing: Drawing }
