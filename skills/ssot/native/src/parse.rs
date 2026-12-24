pub type Read<T> = Result<T, String>;

#[derive(Clone, Copy, PartialEq)]
enum Kind { Word, Text, Sign, End }

#[derive(Clone, Copy)]
struct Token<'a> { kind: Kind, text: &'a str, line: u32, col: u32 }

#[derive(Clone, Copy)]
pub struct Position { pub file: usize, pub line: u32, pub col: u32 }

pub enum Meta { One(String), Many(Vec<String>) }

#[derive(Default)]
pub struct Props {
    pub title: Option<String>,
    pub description: String,
    pub technology: Option<String>,
    pub icon: Option<String>,
    pub tags: Vec<String>,
    pub metadata: Vec<(String, Meta)>,
}

pub struct Element { pub fqn: String, pub name: String, pub kind: String, pub parent: Option<usize>, pub children: Vec<usize>, pub end: usize, pub props: Props, pub at: Position }
pub struct Relation { pub scope: Option<usize>, pub source: Option<Vec<String>>, pub target: Vec<String>, pub props: Props, pub at: Position }
pub enum Placement {
    Node { id: String, title: String, kind: String, parent: Option<String>, props: Props },
    Instance { id: String, parent: String, path: Vec<String> },
}

#[derive(Clone, Copy, PartialEq)]
pub enum Selector { Itself, Children, Descendants }
pub enum Operand { All, Ref(Vec<String>, Selector) }
pub enum Condition { Any(Vec<(bool, String)>), Every(Vec<(bool, String)>) }
pub enum Rule { Include(Operand), Exclude(Operand, Operand, Option<Condition>) }
pub struct View { pub id: String, pub deployed: bool, pub of: Option<Vec<String>>, pub title: Option<String>, pub description: String, pub rules: Vec<Rule>, pub at: Position }
pub struct CodeRef { pub element: usize, pub values: Vec<String>, pub at: Position }

#[derive(Default)]
pub struct Draft {
    pub element_kinds: Vec<String>,
    pub relation_kinds: Vec<String>,
    deployment_kinds: Vec<String>,
    pub tags: Vec<String>,
    pub elements: Vec<Element>,
    pub roots: Vec<usize>,
    pub relations: Vec<Relation>,
    pub placements: Vec<Placement>,
    pub views: Vec<View>,
    pub code_refs: Vec<CodeRef>,
}

fn tokens<'a>(source: &'a str, file: &str) -> Read<Vec<Token<'a>>> {
    let bytes = source.as_bytes();
    let (mut out, mut at, mut line, mut col) = (Vec::with_capacity(bytes.len() / 6), 0, 1u32, 1u32);
    let find = |from: usize, end: &str| source[from..].find(end).map(|n| from + n);
    while at < bytes.len() {
        let fail = || format!("{file}:{line}:{col}");
        let byte = bytes[at];
        let two = bytes.get(at..at + 2).unwrap_or(&[]);
        let (kind, end) = match byte {
            b'\n' => { at += 1; line += 1; col = 1; continue; }
            b' ' | b'\t' | b'\r' => { at += 1; col += 1; continue; }
            b'/' if two == b"//" => { at = find(at, "\n").unwrap_or(bytes.len()); continue; }
            b'/' if two == b"/*" => {
                let end = find(at + 2, "*/").ok_or_else(fail)? + 2;
                let skipped = &source[at..end];
                line += skipped.matches('\n').count() as u32;
                col = match skipped.rfind('\n') { Some(n) => skipped[n + 1..].encode_utf16().count() as u32 + 1, None => col + skipped.encode_utf16().count() as u32 };
                at = end;
                continue;
            }
            b'A'..=b'Z' | b'a'..=b'z' | b'_' => {
                let mut end = at + 1;
                while let Some(&next) = bytes.get(end) {
                    let joins = next == b'-' && bytes.get(end + 1).is_some_and(|b| b.is_ascii_alphanumeric() || *b == b'_');
                    if !(next.is_ascii_alphanumeric() || next == b'_' || joins) { break; }
                    end += 1;
                }
                (Kind::Word, end)
            }
            b'\'' | b'"' => {
                let end = bytes[at + 1..].iter().position(|b| *b == byte).map(|n| at + 1 + n).ok_or_else(fail)?;
                let inner = &source[at + 1..end];
                if (inner.is_empty() && bytes.get(end + 1) == Some(&byte)) || inner.contains(['\\', '\n']) || inner.trim() != inner { return Err(fail()); }
                (Kind::Text, end + 1)
            }
            b'-' if two == b"->" => (Kind::Sign, at + 2),
            b'*' if two == b"**" => (Kind::Sign, at + 2),
            b'{' | b'}' | b'.' | b'*' | b',' | b'#' | b'[' | b']' | b':' | b';' | b'=' => (Kind::Sign, at + 1),
            _ => return Err(fail()),
        };
        let raw = &source[at..end];
        out.push(Token { kind, text: if kind == Kind::Text { &raw[1..raw.len() - 1] } else { raw }, line, col });
        col += raw.encode_utf16().count() as u32;
        at = end;
    }
    out.push(Token { kind: Kind::End, text: "", line, col });
    Ok(out)
}

struct Parser<'a, 'd> { file: &'a str, number: usize, tokens: Vec<Token<'a>>, at: usize, draft: &'d mut Draft }

impl<'a> Parser<'a, '_> {
    fn ahead(&self, n: usize) -> Token<'a> { self.tokens[(self.at + n).min(self.tokens.len() - 1)] }
    fn here(&self) -> Token<'a> { self.ahead(0) }
    fn beyond<T>(&self, token: Token) -> Read<T> { Err(format!("{}:{}:{}", self.file, token.line, token.col)) }
    fn sign(&self, n: usize, text: &str) -> bool { let token = self.ahead(n); token.kind == Kind::Sign && token.text == text }
    fn skip(&mut self, text: &str) -> bool { let found = self.sign(0, text); if found { self.at += 1; } found }
    fn need(&mut self, text: &str) -> Read<Token<'a>> { let token = self.here(); if self.skip(text) { Ok(token) } else { self.beyond(token) } }
    fn take(&mut self, kind: Kind) -> Read<Token<'a>> { let token = self.here(); if token.kind != kind { return self.beyond(token); } self.at += 1; Ok(token) }
    fn word(&mut self) -> Read<Token<'a>> { self.take(Kind::Word) }
    fn text(&mut self) -> Read<String> { Ok(self.take(Kind::Text)?.text.to_string()) }
    fn text_if(&mut self) -> Read<Option<String>> { if self.here().kind == Kind::Text { self.text().map(Some) } else { Ok(None) } }
    fn position(&self, token: Token) -> Position { Position { file: self.number, line: token.line, col: token.col } }
    fn known(&self, token: Token, list: &[String]) -> Read<String> { if list.iter().any(|k| k == token.text) { Ok(token.text.to_string()) } else { self.beyond(token) } }
    fn path(&mut self) -> Read<Vec<String>> {
        let mut path = vec![self.word()?.text.to_string()];
        while self.sign(0, ".") && self.ahead(1).kind == Kind::Word && self.ahead(1).text != "_" {
            self.at += 1;
            path.push(self.word()?.text.to_string());
        }
        Ok(path)
    }
    fn block(&mut self) -> Read<()> {
        let mut depth = 0;
        loop {
            let token = self.here();
            if token.kind == Kind::End || (depth == 0 && !self.sign(0, "{")) { return self.beyond(token); }
            if self.sign(0, "{") { depth += 1; }
            if self.sign(0, "}") { depth -= 1; }
            self.at += 1;
            if depth == 0 { return Ok(()); }
        }
    }

    fn specification(&mut self) -> Read<()> {
        while self.here().kind != Kind::End {
            if self.word()?.text == "specification" {
                self.need("{")?;
                while !self.skip("}") { self.declaration()?; }
            } else {
                self.block()?;
            }
        }
        self.at = 0;
        Ok(())
    }

    fn content(&mut self) -> Read<()> {
        while self.here().kind != Kind::End {
            let section = self.word()?;
            if section.text == "specification" { self.block()?; continue; }
            self.need("{")?;
            match section.text {
                "model" => self.members(None)?,
                "deployment" => while !self.skip("}") { self.deployment_node(None)?; },
                "views" => while !self.skip("}") { self.view()?; },
                _ => return self.beyond(section),
            }
        }
        Ok(())
    }

    fn declaration(&mut self) -> Read<()> {
        let kind = self.word()?;
        let name = self.word()?.text.to_string();
        match kind.text {
            "element" => self.draft.element_kinds.push(name),
            "relationship" => self.draft.relation_kinds.push(name),
            "deploymentNode" => self.draft.deployment_kinds.push(name),
            "tag" => { self.draft.tags.push(name); return Ok(()); }
            _ => return self.beyond(kind),
        }
        if !self.skip("{") { return Ok(()); }
        while !self.skip("}") {
            let key = self.word()?;
            match key.text {
                "notation" => { self.skip(":"); self.text()?; }
                "style" => self.look()?,
                _ => return self.beyond(key),
            }
            self.skip(";");
        }
        Ok(())
    }

    fn look(&mut self) -> Read<()> {
        self.need("{")?;
        while !self.skip("}") {
            let key = self.word()?;
            if key.text != "shape" && key.text != "color" { return self.beyond(key); }
            self.skip(":");
            self.word()?;
            self.skip(";");
        }
        Ok(())
    }

    fn hashtag(&mut self, props: &mut Props) -> Read<()> {
        self.need("#")?;
        let token = self.word()?;
        let tag = self.known(token, &self.draft.tags)?;
        if !props.tags.contains(&tag) { props.tags.push(tag); }
        self.skip(",");
        Ok(())
    }

    fn property(&mut self, props: &mut Props, owner: Option<usize>) -> Read<()> {
        let key = self.word()?;
        match key.text {
            "metadata" => return self.metadata(props, owner),
            "style" => return self.look(),
            _ => { self.skip(":"); }
        }
        match key.text {
            "title" => props.title = Some(self.text()?),
            "description" => props.description = self.text()?,
            "technology" => props.technology = Some(self.text()?),
            "icon" => {
                let (set, colon, name) = (self.word()?, self.need(":")?, self.word()?);
                if colon.line != set.line || name.line != set.line || colon.col != set.col + set.text.len() as u32 || name.col != colon.col + 1 { return self.beyond(set); }
                props.icon = Some(format!("{}:{}", set.text, name.text));
            }
            _ => return self.beyond(key),
        }
        self.skip(";");
        Ok(())
    }

    fn metadata(&mut self, props: &mut Props, owner: Option<usize>) -> Read<()> {
        self.need("{")?;
        while !self.skip("}") {
            let key = self.word()?;
            if props.metadata.iter().any(|(k, _)| k == key.text) { return self.beyond(key); }
            self.skip(":");
            let value = if self.skip("[") {
                let mut values = vec![];
                while !self.skip("]") {
                    values.push(self.text()?);
                    if !self.sign(0, "]") { self.need(",")?; }
                }
                Meta::Many(values)
            } else {
                Meta::One(self.text()?)
            };
            self.skip(";");
            if let (Some(element), "codeRef") = (owner, key.text) {
                let values = match &value { Meta::One(v) => vec![v.clone()], Meta::Many(v) => v.clone() };
                let at = self.position(key);
                self.draft.code_refs.push(CodeRef { element, values, at });
            }
            props.metadata.push((key.text.to_string(), value));
        }
        Ok(())
    }

    fn starts_property(&self) -> bool {
        self.ahead(1).kind == Kind::Text || self.sign(1, ":") || self.sign(1, "{") || self.here().text == "icon"
    }

    fn members(&mut self, parent: Option<usize>) -> Read<()> {
        let mut props = Props::default();
        while !self.skip("}") {
            let next = self.here();
            if self.sign(0, "->") && parent.is_some() { self.relation(parent, None)?; }
            else if self.sign(0, "#") && parent.is_some() { self.hashtag(&mut props)?; }
            else if next.kind != Kind::Word { return self.beyond(next); }
            else if self.sign(1, "=") { self.element(parent)?; }
            else if parent.is_some() && self.starts_property() { self.property(&mut props, parent)?; }
            else { let source = self.path()?; self.relation(parent, Some(source))?; }
        }
        if let Some(element) = parent { self.draft.elements[element].props = props; }
        Ok(())
    }

    fn element(&mut self, parent: Option<usize>) -> Read<()> {
        let name = self.word()?;
        self.need("=")?;
        let kind = self.word()?;
        let kind = self.known(kind, &self.draft.element_kinds)?;
        let title = self.text_if()?;
        let siblings = parent.map_or(&self.draft.roots, |p| &self.draft.elements[p].children);
        if name.text == "this" || name.text == "it" || siblings.iter().any(|s| self.draft.elements[*s].name == name.text) { return self.beyond(name); }
        let fqn = parent.map_or_else(|| name.text.to_string(), |p| format!("{}.{}", self.draft.elements[p].fqn, name.text));
        let (index, at) = (self.draft.elements.len(), self.position(name));
        self.draft.elements.push(Element { fqn, name: name.text.to_string(), kind, parent, children: vec![], end: index + 1, props: Props::default(), at });
        match parent { Some(p) => self.draft.elements[p].children.push(index), None => self.draft.roots.push(index) }
        if self.skip("{") { self.members(Some(index))?; }
        let end = self.draft.elements.len();
        let element = &mut self.draft.elements[index];
        element.end = end;
        if title.is_some() {
            if element.props.title.is_some() { return self.beyond(name); }
            element.props.title = title;
        }
        Ok(())
    }

    fn relation(&mut self, scope: Option<usize>, source: Option<Vec<String>>) -> Read<()> {
        let arrow = self.need("->")?;
        let (target, title, mut props) = (self.path()?, self.text_if()?, Props::default());
        if self.skip("{") {
            while !self.skip("}") {
                if self.sign(0, "#") { self.hashtag(&mut props)?; } else { self.property(&mut props, None)?; }
            }
        }
        if props.technology.is_some() || props.icon.is_some() || (title.is_some() && props.title.is_some()) { return self.beyond(arrow); }
        props.title = props.title.or(title).filter(|t| !t.is_empty());
        let at = self.position(arrow);
        self.draft.relations.push(Relation { scope, source, target, props, at });
        Ok(())
    }

    fn deployment_node(&mut self, parent: Option<&str>) -> Read<()> {
        let first = self.word()?;
        let (kind, name) = if self.skip("=") { (self.word()?, first) } else { (first, self.word()?) };
        let kind = self.known(kind, &self.draft.deployment_kinds)?;
        let id = parent.map_or_else(|| name.text.to_string(), |p| format!("{p}.{}", name.text));
        let (title, slot, mut props) = (self.text_if()?, self.draft.placements.len(), Props::default());
        if self.skip("{") {
            while !self.skip("}") {
                if self.sign(0, "#") { self.hashtag(&mut props)?; }
                else if self.here().kind == Kind::Word && self.here().text == "instanceOf" {
                    self.at += 1;
                    let path = self.path()?;
                    if self.here().kind == Kind::Text || self.sign(0, "{") { return self.beyond(self.here()); }
                    self.draft.placements.push(Placement::Instance { id: format!("{id}.{}", path[path.len() - 1]), parent: id.clone(), path });
                }
                else if self.starts_property() { self.property(&mut props, None)?; }
                else { self.deployment_node(Some(&id))?; }
            }
        }
        let title = title.or_else(|| props.title.take()).unwrap_or_else(|| name.text.to_string());
        self.draft.placements.insert(slot, Placement::Node { id, title, kind, parent: parent.map(str::to_string), props });
        Ok(())
    }

    fn view(&mut self) -> Read<()> {
        let mut head = self.word()?;
        let deployed = head.text == "deployment";
        if deployed { head = self.word()?; }
        if head.text != "view" { return self.beyond(head); }
        let name = self.word()?;
        let of = if self.here().kind == Kind::Word && self.here().text == "of" { self.at += 1; Some(self.path()?) } else { None };
        if deployed && of.is_some() { return self.beyond(name); }
        let (mut title, mut description, mut rules) = (None, String::new(), vec![]);
        self.need("{")?;
        while !self.skip("}") {
            let key = self.word()?;
            match key.text {
                "title" => { self.skip(":"); title = Some(self.text()?); }
                "description" => { self.skip(":"); description = self.text()?; }
                "include" => loop {
                    rules.push(Rule::Include(self.operand()?));
                    if !self.skip(",") { break; }
                },
                "exclude" => loop {
                    let source = self.operand()?;
                    self.need("->")?;
                    let target = self.operand()?;
                    rules.push(Rule::Exclude(source, target, self.condition()?));
                    if !self.skip(",") { break; }
                },
                _ => return self.beyond(key),
            }
            self.skip(";");
        }
        if title.as_ref().is_some_and(|t: &String| t.contains('/')) { return self.beyond(name); }
        let at = self.position(name);
        self.draft.views.push(View { id: name.text.to_string(), deployed, of, title, description, rules, at });
        Ok(())
    }

    fn condition(&mut self) -> Read<Option<Condition>> {
        let named = |token: Token, text: &str| token.kind == Kind::Word && token.text == text;
        if !named(self.here(), "where") { return Ok(None); }
        self.at += 1;
        let (mut tests, mut joiner) = (vec![], None);
        loop {
            let end = self.word()?;
            if end.text != "source" && end.text != "target" { return self.beyond(end); }
            self.need(".")?;
            let (field, is, kind) = (self.word()?, self.word()?, self.word()?);
            if field.text != "kind" || is.text != "is" { return self.beyond(field); }
            tests.push((end.text == "source", self.known(kind, &self.draft.element_kinds)?));
            let next = self.here();
            if !named(next, "or") && !named(next, "and") { break; }
            if joiner.is_some_and(|j| j != next.text) { return self.beyond(next); }
            joiner = Some(next.text);
            self.at += 1;
        }
        Ok(Some(if joiner == Some("and") { Condition::Every(tests) } else { Condition::Any(tests) }))
    }

    fn operand(&mut self) -> Read<Operand> {
        if self.skip("*") { return Ok(Operand::All); }
        let path = self.path()?;
        if !self.skip(".") { return Ok(Operand::Ref(path, Selector::Itself)); }
        if self.skip("**") { return Ok(Operand::Ref(path, Selector::Descendants)); }
        self.need("*")?;
        Ok(Operand::Ref(path, Selector::Children))
    }
}

pub fn parse(files: &[&str]) -> Read<Draft> {
    let sources = files.iter().map(|f| std::fs::read_to_string(f).map_err(|e| format!("{f}: {e}"))).collect::<Read<Vec<String>>>()?;
    let mut draft = Draft::default();
    for (number, source) in sources.iter().enumerate() {
        Parser { file: files[number], number, tokens: tokens(source, files[number])?, at: 0, draft: &mut draft }.specification()?;
    }
    for (number, source) in sources.iter().enumerate() {
        Parser { file: files[number], number, tokens: tokens(source, files[number])?, at: 0, draft: &mut draft }.content()?;
    }
    Ok(draft)
}
