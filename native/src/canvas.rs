use std::collections::{BTreeSet, HashMap};

pub trait Tree {
    fn len(&self) -> usize;
    fn end(&self, id: usize) -> usize;
    fn parent(&self, id: usize) -> Option<usize>;
    fn children(&self, id: Option<usize>) -> &[usize];

    fn inside(&self, id: usize, ancestor: usize) -> bool { ancestor < id && id < self.end(ancestor) }
    fn within(&self, id: usize, ancestor: usize) -> bool { ancestor <= id && id < self.end(ancestor) }
    fn related(&self, a: usize, b: usize) -> bool { self.within(a, b) || self.within(b, a) }
    fn upward(&self, id: usize) -> impl Iterator<Item = usize> + '_ { std::iter::successors(Some(id), |at| self.parent(*at)) }
    fn beside(&self, id: usize) -> impl Iterator<Item = usize> + '_ { self.children(self.parent(id)).iter().copied().filter(move |other| *other != id) }
    fn boundary(&self, source: usize, target: usize) -> Option<usize> { self.upward(source).skip(1).find(|up| self.inside(target, *up)) }
    fn split(&self, source: usize, target: usize) -> (usize, usize) {
        let top = |id: usize, other: usize| self.upward(id).take_while(|up| !self.within(other, *up)).last().unwrap_or(id);
        (top(source, target), top(target, source))
    }
}

#[derive(Clone)]
pub struct Link { pub source: usize, pub target: usize, pub relations: BTreeSet<usize> }

#[derive(Default, Clone)]
pub struct Links { pub list: Vec<Link>, places: HashMap<(usize, usize), usize> }

impl Links {
    pub fn add(&mut self, source: usize, target: usize, relations: impl IntoIterator<Item = usize>) {
        let place = *self.places.entry((source, target)).or_insert_with(|| {
            self.list.push(Link { source, target, relations: BTreeSet::new() });
            self.list.len() - 1
        });
        self.list[place].relations.extend(relations);
    }
    pub fn merge(&mut self, other: Links) {
        for link in other.list { self.add(link.source, link.target, link.relations); }
    }
    pub fn without(&self, removes: impl Fn(usize, usize) -> bool) -> Links {
        let mut rest = Links::default();
        for (n, link) in self.list.iter().enumerate() {
            let left: Vec<usize> = link.relations.iter().copied().filter(|r| !removes(n, *r)).collect();
            if !left.is_empty() { rest.add(link.source, link.target, left); }
        }
        rest
    }
}

pub fn single<T>(mut values: impl Iterator<Item = T>) -> Option<T> {
    let first = values.next();
    if values.next().is_some() { None } else { first }
}

pub struct Canvas { pub elements: Vec<bool>, pub explicit: Vec<bool>, pub last: Vec<bool>, pub links: Links }

impl Canvas {
    pub fn new(size: usize) -> Self {
        Canvas { elements: vec![false; size], explicit: vec![false; size], last: vec![false; size], links: Links::default() }
    }

    pub fn mask(&self, ids: impl IntoIterator<Item = usize>) -> Vec<bool> {
        let mut mask = vec![false; self.elements.len()];
        for id in ids { mask[id] = true; }
        mask
    }

    pub fn show_ends(&mut self) {
        for link in &self.links.list {
            for id in [link.source, link.target] { self.elements[id] = true; self.last[id] = true; }
        }
    }

    pub fn show(&mut self, ids: impl IntoIterator<Item = usize>) {
        for id in ids { self.elements[id] = true; self.explicit[id] = true; self.last[id] = true; }
    }

    pub fn drop(&mut self, tree: &impl Tree, removes: impl Fn(usize, usize) -> bool) {
        let mut loose = vec![false; self.elements.len()];
        for (n, link) in self.links.list.iter().enumerate() {
            if link.relations.iter().any(|r| removes(n, *r)) { loose[link.source] = true; loose[link.target] = true; }
        }
        self.links = self.links.without(removes);
        for link in &self.links.list {
            loose[link.source] = false;
            loose[link.target] = false;
            if let Some(up) = tree.boundary(link.source, link.target) { if self.elements[up] { loose[up] = false; } }
        }
        for (id, loose) in loose.into_iter().enumerate() { if loose && !self.explicit[id] { self.last[id] = false; } }
    }

    pub fn keep_parents(&mut self, tree: &impl Tree) {
        let shown = self.last.clone();
        let mut holds = shown.clone();
        for id in (0..holds.len()).rev() { if holds[id] { if let Some(up) = tree.parent(id) { holds[up] = true; } } }
        for id in 0..shown.len() {
            if shown[id] || !self.elements[id] { continue; }
            let held = tree.children(Some(id)).iter().filter(|c| holds[**c]).count();
            if held >= 2 || (held == 1 && tree.beside(id).any(|other| holds[other])) { self.last[id] = true; }
        }
    }

    pub fn drop_wrappers(&mut self, tree: &impl Tree, touches: impl Fn(usize, &[bool]) -> bool) {
        let mut boundary = vec![false; self.elements.len()];
        for link in &self.links.list { if let Some(up) = tree.boundary(link.source, link.target) { boundary[up] = true; } }
        let shown = self.shown();
        let holder = |id: usize| tree.upward(id).skip(1).find(|up| self.last[*up]);
        let busy = |id: usize| self.links.list.iter().any(|l| (tree.within(l.target, id) && !tree.inside(l.source, id)) || (tree.within(l.source, id) && !tree.inside(l.target, id)));
        let mut removed = vec![false; self.elements.len()];
        if let Some(root) = single(shown.iter().copied().filter(|id| holder(*id).is_none())) { removed[root] = !self.explicit[root]; }
        for &id in &shown {
            let Some(child) = single(shown.iter().copied().filter(|other| holder(*other) == Some(id))) else { continue };
            if !busy(child) && !boundary[id] && !self.explicit[id] && !busy(id) && holder(id).is_some() { removed[id] = true; }
        }
        if !removed.contains(&true) { return; }
        let gone: Vec<bool> = self.links.list.iter().map(|l| removed[l.source] || removed[l.target]).collect();
        self.drop(tree, |link, relation| gone[link] || touches(relation, &removed));
        for (id, removed) in removed.into_iter().enumerate() { if removed { self.last[id] = false; } }
    }

    pub fn shown(&self) -> Vec<usize> { (0..self.last.len()).filter(|id| self.last[*id]).collect() }
}
