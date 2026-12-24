use crate::canvas::{single, Canvas, Links, Tree};
use crate::model::Model;
use crate::parse::{Condition, Draft, Operand, Placement, Props, Read, Rule, Selector};
use crate::picture::{label_of, Shown};
use std::cmp::Reverse;
use std::collections::BTreeSet;

pub struct Place<'d> { pub id: &'d str, name: &'d str, pub parent: Option<usize>, children: Vec<usize>, end: usize, pub element: Option<usize>, pub node: Option<(&'d str, &'d str, &'d Props)> }

pub struct Places<'d> { pub list: Vec<Place<'d>>, roots: Vec<usize>, outgoing: Vec<BTreeSet<usize>>, incoming: Vec<BTreeSet<usize>> }

impl Tree for Places<'_> {
    fn len(&self) -> usize { self.list.len() }
    fn end(&self, id: usize) -> usize { self.list[id].end }
    fn parent(&self, id: usize) -> Option<usize> { self.list[id].parent }
    fn children(&self, id: Option<usize>) -> &[usize] { id.map_or(&self.roots, |id| &self.list[id].children) }
}

impl<'d> Places<'d> {
    pub fn new(draft: &'d Draft, model: &Model) -> Read<Self> {
        let mut places = Places { list: vec![], roots: vec![], outgoing: vec![], incoming: vec![] };
        for placement in &draft.placements {
            let (id, up, element, node) = match placement {
                Placement::Node { id, title, kind, parent, props } => (id.as_str(), parent.as_deref(), None, Some((title.as_str(), kind.as_str(), props))),
                Placement::Instance { id, parent, path } => (id.as_str(), Some(parent.as_str()), Some(model.resolve(path, None)?), None),
            };
            if places.list.iter().any(|p| p.id == id) { return Err(id.to_string()); }
            let (index, parent) = (places.list.len(), up.and_then(|up| places.list.iter().position(|p| p.id == up)));
            places.list.push(Place { id, name: id.rsplit('.').next().unwrap_or(id), parent, children: vec![], end: index + 1, element, node });
            match parent { Some(p) => places.list[p].children.push(index), None => places.roots.push(index) }
            let above: Vec<usize> = places.upward(index).skip(1).collect();
            for up in above { places.list[up].end = index + 1; }
        }
        for id in 0..places.list.len() {
            let held: Vec<usize> = (id..places.list[id].end).filter_map(|p| places.list[p].element).collect();
            let gather = |out: bool| model.relations.iter().enumerate().filter(|(_, r)| {
                let (near, far) = if out { (r.source, r.target) } else { (r.target, r.source) };
                held.iter().any(|e| model.within(near, *e) && !model.within(far, *e))
            }).map(|(n, _)| n).collect();
            places.outgoing.push(gather(true));
            places.incoming.push(gather(false));
        }
        Ok(places)
    }

    pub fn only_instance(&self, id: usize) -> Option<usize> {
        if self.list[id].element.is_some() { return Some(id); }
        single(self.list[id].children.iter()).and_then(|child| self.only_instance(*child))
    }

    fn is_node(&self, id: usize) -> bool { self.list[id].element.is_none() }

    fn find(&self, path: &[String]) -> Read<usize> {
        let mut near = &self.roots;
        let mut found = None;
        for name in path {
            let id = near.iter().copied().find(|id| self.list[*id].name == name).ok_or_else(|| path.join("."))?;
            near = &self.list[id].children;
            found = Some(id);
        }
        found.ok_or_else(|| path.join("."))
    }

    fn connect(&self, links: &mut Links, sources: &[usize], targets: &[usize]) {
        for &source in sources {
            for &target in targets {
                if self.related(source, target) { continue; }
                let shared: Vec<usize> = self.outgoing[source].intersection(&self.incoming[target]).copied().collect();
                if !shared.is_empty() { links.add(source, target, shared); }
            }
        }
    }

    fn clean(&self, links: &Links) -> Links {
        let list = &links.list;
        let mut removals: Vec<BTreeSet<usize>> = vec![BTreeSet::new(); list.len()];
        let depth = |n: usize| self.boundary(list[n].source, list[n].target).map_or((1, ""), |up| (self.list[up].id.matches('.').count() + 2, self.list[up].id));
        for relation in list.iter().flat_map(|l| l.relations.iter().copied()).collect::<BTreeSet<usize>>() {
            let sharing: Vec<usize> = (0..list.len()).filter(|n| list[*n].relations.contains(&relation)).collect();
            for by_source in [true, false] {
                let end = |n: usize| if by_source { list[n].source } else { list[n].target };
                for place in sharing.iter().map(|n| end(*n)).collect::<BTreeSet<usize>>() {
                    let mut group: Vec<usize> = sharing.iter().copied().filter(|n| end(*n) == place).collect();
                    group.sort_by_key(|n| Reverse(depth(*n)));
                    for n in &group[1..] { if depth(*n) != depth(group[0]) { removals[*n].insert(relation); } }
                }
            }
        }
        for (n, link) in list.iter().enumerate() {
            for id in [link.source, link.target] {
                if self.is_node(id) { removals[n].extend(self.outgoing[id].intersection(&self.incoming[id]).filter(|r| link.relations.contains(r))); }
            }
        }
        let crossed = links.without(|n, relation| removals[n].contains(&relation));
        let list = &crossed.list;
        crossed.without(|n, relation| {
            let link = &list[n];
            let (source, target) = (self.is_node(link.source), self.is_node(link.target));
            if !source && !target { return false; }
            (source && target && self.outgoing[link.target].contains(&relation) && self.incoming[link.source].contains(&relation))
                || list.iter().enumerate().any(|(m, l)| m != n && l.relations.contains(&relation) && self.within(l.source, link.source) && self.within(l.target, link.target))
        })
    }
}

struct Stage { added: Links, implicit: Vec<usize>, explicit: Vec<usize> }

pub struct Scene<'m, 'd> { model: &'m Model<'d>, places: &'m Places<'d>, canvas: Canvas }

impl<'m, 'd> Scene<'m, 'd> {
    pub fn new(model: &'m Model<'d>, places: &'m Places<'d>) -> Self { Scene { model, places, canvas: Canvas::new(places.len()) } }

    pub fn apply(&mut self, rule: &Rule) -> Read<()> {
        match rule {
            Rule::Include(operand) => { let stage = self.stage(operand)?; self.commit(stage); Ok(()) }
            Rule::Exclude(Operand::All, Operand::All, condition) => {
                let kinds = |r: usize| (self.model.elements[self.model.relations[r].source].kind.as_str(), self.model.elements[self.model.relations[r].target].kind.as_str());
                let removed: Vec<bool> = (0..self.model.relations.len()).map(|r| condition.as_ref().map_or(true, |c| {
                    let test = |(source, kind): &(bool, String)| *kind == if *source { kinds(r).0 } else { kinds(r).1 };
                    match c { Condition::Any(tests) => tests.iter().any(test), Condition::Every(tests) => tests.iter().all(test) }
                })).collect();
                self.canvas.drop(self.places, |_, relation| removed[relation]);
                Ok(())
            }
            Rule::Exclude(..) => Err("deployment exclude".to_string()),
        }
    }

    fn stage(&self, operand: &Operand) -> Read<Stage> {
        let (places, mut stage) = (self.places, Stage { added: Links::default(), implicit: vec![], explicit: vec![] });
        let known: Vec<usize> = (0..places.len()).filter(|id| self.canvas.elements[*id]).collect();
        let around = |links: &mut Links, ids: &[usize]| { places.connect(links, &known, ids); places.connect(links, ids, &known); };
        match operand {
            Operand::All => {
                let mut all = places.roots.clone();
                let nested: Vec<usize> = places.roots.iter().filter(|id| places.only_instance(**id).is_none()).flat_map(|id| places.list[*id].children.iter().copied()).collect();
                if nested.len() > 1 { all.extend(&nested); around(&mut stage.added, &nested); }
                places.connect(&mut stage.added, &all, &all);
                around(&mut stage.added, &places.roots);
                stage.explicit = places.roots.clone();
            }
            Operand::Ref(path, selector) => {
                let id = places.find(path)?;
                match selector {
                    Selector::Children if !places.list[id].children.is_empty() => {
                        let own = &places.list[id].children;
                        stage.implicit.push(id);
                        places.connect(&mut stage.added, own, own);
                        around(&mut stage.added, own);
                        stage.explicit = own.clone();
                    }
                    Selector::Descendants if places.is_node(id) => {
                        let own: Vec<usize> = (id + 1..places.list[id].end).collect();
                        around(&mut stage.added, &own);
                        places.connect(&mut stage.added, &own, &own);
                        let mut merged = self.canvas.links.clone();
                        merged.merge(stage.added.clone());
                        let joined = places.clean(&merged);
                        stage.explicit = own.iter().copied().filter(|id| joined.list.iter().any(|l| l.source == *id || l.target == *id)).collect();
                        stage.implicit = own;
                    }
                    Selector::Children if places.is_node(id) => {}
                    Selector::Itself | Selector::Children | Selector::Descendants => { around(&mut stage.added, &[id]); stage.explicit.push(id); }
                }
            }
        }
        Ok(stage)
    }

    fn commit(&mut self, stage: Stage) {
        let places = self.places;
        for link in &stage.added.list { for id in [link.source, link.target] { self.canvas.elements[id] = true; } }
        if !stage.added.list.is_empty() {
            self.canvas.links.merge(stage.added);
            self.canvas.links = places.clean(&self.canvas.links);
            self.canvas.show_ends();
            for link in &self.canvas.links.list {
                let (left, right) = places.split(link.source, link.target);
                let wraps = |up: usize, id: usize| (up != id && places.is_node(up) && places.only_instance(up).is_none()).then_some(up);
                let spanned = if left == link.source && right == link.target { [places.boundary(left, right), None] } else { [wraps(left, link.source), wraps(right, link.target)] };
                for id in spanned.into_iter().flatten() { self.canvas.elements[id] = true; }
            }
        }
        for id in stage.implicit { self.canvas.elements[id] = true; }
        self.canvas.show(stage.explicit);
    }

    pub fn finish(mut self) -> (Vec<usize>, Vec<Shown>) {
        let places = self.places;
        if self.canvas.links.list.len() > 1 {
            let clean = places.clean(&self.canvas.links);
            let kept: Vec<BTreeSet<usize>> = self.canvas.links.list.iter().map(|l| clean.list.iter().find(|c| c.source == l.source && c.target == l.target).map_or_else(BTreeSet::new, |c| c.relations.clone())).collect();
            self.canvas.drop(places, |link, relation| !kept[link].contains(&relation));
        }
        let mut split = vec![BTreeSet::new(); self.model.relations.len()];
        for link in &self.canvas.links.list {
            if let Some(up) = places.boundary(link.source, link.target) { for r in &link.relations { split[*r].insert(up); } }
        }
        let before = self.canvas.elements.clone();
        for id in split.iter().filter(|ups| ups.len() > 1).flatten() { if before[*id] { self.canvas.last[*id] = true; } }
        self.canvas.keep_parents(places);
        self.canvas.drop_wrappers(places, |_, _| false);
        let mut edges: Vec<Shown> = vec![];
        for link in &self.canvas.links.list {
            let label = label_of(self.model, link.relations.iter()).map(str::to_string);
            if edges.iter().any(|e| e.source == link.target && e.target == link.source && e.label == label) { continue; }
            edges.push(Shown { source: link.source, target: link.target, label, relations: link.relations.iter().copied().collect() });
        }
        (self.canvas.shown(), edges)
    }
}
