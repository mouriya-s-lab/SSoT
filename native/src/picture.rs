use crate::canvas::{single, Canvas, Link, Links, Tree};
use crate::model::Model;
use crate::parse::{Read, Rule};
use std::collections::BTreeSet;

pub struct Shown { pub source: usize, pub target: usize, pub label: Option<String>, pub relations: Vec<usize> }

pub fn label_of<'a>(model: &'a Model, relations: impl Iterator<Item = &'a usize>) -> Option<&'a str> {
    let titles: BTreeSet<&str> = relations.filter_map(|r| model.relations[*r].title.as_deref()).collect();
    match titles.len() { 0 => None, 1 => titles.first().copied(), _ => Some("[...]") }
}

pub struct Picture<'m, 'd> { model: &'m Model<'d>, scope: Option<usize>, canvas: Canvas }

impl<'m, 'd> Picture<'m, 'd> {
    pub fn new(model: &'m Model<'d>, scope: Option<usize>) -> Self { Picture { model, scope, canvas: Canvas::new(model.len()) } }

    pub fn apply(&mut self, rule: &Rule) -> Read<()> {
        match rule {
            Rule::Include(operand) => { let chosen = self.model.select(operand)?; self.include(chosen); }
            Rule::Exclude(source, target, None) => { let (from, to) = (self.model.select(source)?, self.model.select(target)?); self.exclude(from, to); }
            Rule::Exclude(_, _, Some(_)) => return Err("where".to_string()),
        }
        Ok(())
    }

    fn connect(&self, links: &mut Links, sources: &[bool], targets: &[bool]) {
        for (index, relation) in self.model.relations.iter().enumerate() {
            for source in self.model.upward(relation.source).filter(|id| sources[*id]) {
                for target in self.model.upward(relation.target).filter(|id| targets[*id]) {
                    if !self.model.related(source, target) { links.add(source, target, [index]); }
                }
            }
        }
    }

    fn include(&mut self, chosen: Option<Vec<usize>>) {
        let (model, canvas) = (self.model, &self.canvas);
        let (mut added, mut known) = (Links::default(), canvas.elements.clone());
        let explicit: Vec<usize> = match (chosen, self.scope) {
            (None, Some(scope)) => {
                let own = model.children(Some(scope));
                for id in model.upward(scope) { for other in model.beside(id) { known[other] = true; } }
                let kids = canvas.mask(if own.is_empty() { vec![scope] } else { own.to_vec() });
                let mut explicit = vec![scope];
                if own.is_empty() {
                    let (mut near, beside) = (Links::default(), canvas.mask(model.beside(scope)));
                    self.connect(&mut near, &kids, &beside);
                    self.connect(&mut near, &beside, &kids);
                    if near.list.is_empty() { explicit.extend(model.parent(scope)); }
                } else {
                    explicit.extend(own);
                    self.connect(&mut added, &kids, &kids);
                }
                self.connect(&mut added, &known, &kids);
                self.connect(&mut added, &kids, &known);
                explicit
            }
            (chosen, _) => {
                let chosen = chosen.unwrap_or_else(|| model.children(None).to_vec());
                let mask = canvas.mask(chosen.iter().copied());
                self.connect(&mut added, &known, &mask);
                self.connect(&mut added, &mask, &known);
                self.connect(&mut added, &mask, &mask);
                chosen
            }
        };
        if !added.list.is_empty() {
            self.canvas.links.merge(added);
            self.canvas.show_ends();
            for link in &self.canvas.links.list {
                let (left, right) = model.split(link.source, link.target);
                let spanned = if left == link.source && right == link.target { [model.boundary(left, right), None] } else { [(left != link.source).then_some(left), (right != link.target).then_some(right)] };
                for id in spanned.into_iter().flatten() { if self.scope.map_or(true, |scope| model.inside(id, scope)) { self.canvas.elements[id] = true; } }
            }
        }
        self.canvas.show(explicit);
    }

    fn exclude(&mut self, from: Option<Vec<usize>>, to: Option<Vec<usize>>) {
        let model = self.model;
        let (from, to) = (from.map(|ids| self.canvas.mask(ids)), to.map(|ids| self.canvas.mask(ids)));
        let ends = |id: usize, other: usize, mask: &Option<Vec<bool>>| -> Vec<Option<usize>> {
            match mask {
                None => vec![None],
                Some(mask) => model.upward(id).filter(|up| mask[*up] && !model.within(other, *up)).map(Some).collect(),
            }
        };
        let removed: Vec<bool> = model.relations.iter().map(|r| {
            let (starts, stops) = (ends(r.source, r.target, &from), ends(r.target, r.source, &to));
            starts.iter().any(|a| stops.iter().any(|b| !matches!((a, b), (Some(a), Some(b)) if model.related(*a, *b))))
        }).collect();
        self.canvas.drop(model, |_, relation| removed[relation]);
    }

    fn drop_repeated(&mut self) {
        let (model, links) = (self.model, &self.canvas.links.list);
        if links.len() < 2 { return; }
        let crosses: Vec<bool> = (0..model.len()).map(|id| links.iter().any(|l| model.inside(l.source, id) != model.inside(l.target, id))).collect();
        let removals: Vec<BTreeSet<usize>> = links.iter().enumerate().map(|(n, link)| {
            let nested: Vec<&Link> = links.iter().enumerate().filter(|(m, l)| *m != n && model.within(l.source, link.source) && model.within(l.target, link.target)).map(|(_, l)| l).collect();
            let relation = |r: &usize| &model.relations[*r];
            let mut repeated: BTreeSet<usize> = link.relations.iter().copied()
                .filter(|r| nested.iter().any(|l| l.relations.contains(r)) || (!nested.is_empty() && relation(r).source == link.source && relation(r).target == link.target)).collect();
            if repeated.len() < link.relations.len() {
                if crosses[link.source] { repeated.extend(link.relations.iter().filter(|r| model.inside(relation(r).source, link.source))); }
                if crosses[link.target] { repeated.extend(link.relations.iter().filter(|r| model.inside(relation(r).target, link.target))); }
            }
            repeated
        }).collect();
        if removals.iter().any(|r| !r.is_empty()) { self.canvas.drop(model, |link, relation| removals[link].contains(&relation)); }
    }

    pub fn finish(mut self) -> (Vec<usize>, Vec<Shown>) {
        let model = self.model;
        self.drop_repeated();
        self.canvas.keep_parents(model);
        self.canvas.drop_wrappers(model, |relation, removed| removed[model.relations[relation].source] || removed[model.relations[relation].target]);
        let mut nodes = self.canvas.shown();
        if nodes.is_empty() { nodes.extend(self.scope); }
        let edges = self.canvas.links.list.iter().map(|link| {
            let direct = single(link.relations.iter().filter(|r| model.relations[**r].source == link.source && model.relations[**r].target == link.target));
            let label = direct.and_then(|r| model.relations[*r].title.as_deref()).or_else(|| label_of(model, link.relations.iter()));
            Shown { source: link.source, target: link.target, label: label.map(str::to_string), relations: link.relations.iter().copied().collect() }
        }).collect();
        (nodes, edges)
    }
}
