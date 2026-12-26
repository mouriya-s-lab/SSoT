use crate::canvas::Tree;
use crate::deploy::{Places, Scene};
use crate::json::{list, maybe, text};
use crate::parse::{Draft, Element, Meta, Operand, Position, Props, Read, Selector, View};
use crate::picture::{Picture, Shown};
use std::collections::HashSet;

pub struct Edge { pub source: usize, pub target: usize, pub title: Option<String> }

pub struct Model<'d> { pub elements: &'d [Element], pub roots: &'d [usize], pub relations: Vec<Edge> }

impl Tree for Model<'_> {
    fn len(&self) -> usize { self.elements.len() }
    fn end(&self, id: usize) -> usize { self.elements[id].end }
    fn parent(&self, id: usize) -> Option<usize> { self.elements[id].parent }
    fn children(&self, id: Option<usize>) -> &[usize] { id.map_or(self.roots, |id| &self.elements[id].children) }
}

impl<'d> Model<'d> {
    fn new(draft: &'d Draft) -> Read<Self> {
        let mut model = Model { elements: &draft.elements, roots: &draft.roots, relations: Vec::with_capacity(draft.relations.len()) };
        for r in &draft.relations {
            let source = match (&r.source, r.scope) {
                (Some(path), scope) => model.resolve(path, scope)?,
                (None, Some(scope)) => scope,
                (None, None) => return Err(r.target.join(".")),
            };
            let target = model.resolve(&r.target, r.scope)?;
            if model.related(source, target) { return Err(format!("{}:{}", r.at.line, r.at.col)); }
            model.relations.push(Edge { source, target, title: r.props.title.clone() });
        }
        Ok(model)
    }

    pub fn resolve(&self, path: &[String], scope: Option<usize>) -> Read<usize> {
        let named = |list: &[usize], name: &String| list.iter().copied().find(|id| self.elements[*id].name == *name);
        let fail = || path.join(".");
        let mut at = scope;
        loop {
            let near = at.map_or(self.roots, |id| &self.elements[id].children);
            if let Some(found) = named(near, &path[0]) {
                return path[1..].iter().try_fold(found, |id, name| named(&self.elements[id].children, name)).ok_or_else(fail);
            }
            let id = at.ok_or_else(fail)?;
            if self.elements[id + 1..self.elements[id].end].iter().any(|e| e.name == path[0]) { return Err(fail()); }
            at = self.elements[id].parent;
        }
    }

    pub fn select(&self, operand: &Operand) -> Read<Option<Vec<usize>>> {
        let Operand::Ref(path, selector) = operand else { return Ok(None) };
        let id = self.resolve(path, None)?;
        let chosen: Vec<usize> = match selector {
            Selector::Itself => vec![id],
            Selector::Children => self.elements[id].children.clone(),
            Selector::Descendants => (id + 1..self.elements[id].end).collect(),
        };
        Ok(Some(if chosen.is_empty() { vec![id] } else { chosen }))
    }
}

fn metadata(props: &Props) -> String {
    let fields: Vec<String> = props.metadata.iter().map(|(key, value)| match value {
        Meta::One(v) => format!("{}:{}", text(key), text(v)),
        Meta::Many(v) => format!("{}:{}", text(key), list(v.iter().map(|v| text(v)))),
    }).collect();
    format!("{{{}}}", fields.join(","))
}

fn edge(shown: Shown, name: impl Fn(usize) -> String) -> String {
    format!("{{\"source\":{},\"target\":{},\"label\":{},\"relations\":{}}}", name(shown.source), name(shown.target), maybe(shown.label.as_deref()), list(shown.relations.into_iter().map(|r| format!("\"r{r}\""))))
}

fn deployed(view: &View, model: &Model, places: &Places) -> Read<(String, String, String)> {
    let mut scene = Scene::new(model, places);
    for rule in &view.rules { scene.apply(rule)?; }
    let (mut shown, edges) = scene.finish();
    let element = |id: usize| places.only_instance(id).and_then(|only| places.list[only].element);
    let nodes = list(shown.iter().filter_map(|id| element(*id)).map(|e| text(&model.elements[e].fqn)));
    let both = |e: &Shown| Some((element(e.source)?, element(e.target)?));
    let lifted = list(edges.iter().filter_map(|e| {
        let (source, target) = both(e)?;
        Some(edge(Shown { source, target, label: e.label.clone(), relations: e.relations.clone() }, |id| text(&model.elements[id].fqn)))
    }));
    for id in 0..places.len() { if !shown.contains(&id) && shown.iter().any(|s| places.inside(*s, id)) { shown.push(id); } }
    let placements = list(shown.iter().map(|&id| {
        let place = &places.list[id];
        let props = element(id).filter(|_| !shown.iter().any(|s| places.inside(*s, id))).map(|e| &model.elements[e]);
        let up = maybe(place.parent.map(|p| places.list[p].id));
        let own_tags = |tags: &[String]| list(tags.iter().map(|t| text(t)));
        match (place.node, place.element) {
            (Some((title, kind, own)), _) => {
                let name = place.id.rsplit('.').next().unwrap_or(place.id);
                let title = props.filter(|_| title == name).map_or(title, |e| e.props.title.as_ref().unwrap_or(&e.name));
                let inherited = props.map(|e| &e.props);
                let description = if own.description.is_empty() { inherited.map_or("", |p| &p.description) } else { &own.description };
                let technology = own.technology.as_deref().or(inherited.and_then(|p| p.technology.as_deref()));
                let tags = if own.tags.is_empty() { inherited.map_or(&own.tags, |p| &p.tags) } else { &own.tags };
                format!("{{\"kind\":\"node\",\"id\":{},\"title\":{},\"nodeKind\":{},\"icon\":{},\"parent\":{up},\"tags\":{},\"description\":{},\"technology\":{}}}",
                    text(place.id), text(title), text(kind), maybe(own.icon.as_deref()), own_tags(tags), text(description), maybe(technology))
            }
            (None, Some(e)) => {
                let e = &model.elements[e];
                format!("{{\"kind\":\"instance\",\"id\":{},\"title\":{},\"element\":{},\"parent\":{up},\"tags\":{},\"description\":{},\"technology\":{}}}",
                    text(place.id), text(e.props.title.as_ref().unwrap_or(&e.name)), text(&e.fqn), own_tags(&e.props.tags), text(&e.props.description), maybe(e.props.technology.as_deref()))
            }
            (None, None) => unreachable!(),
        }
    }));
    let edges = list(edges.into_iter().map(|e| edge(e, |id| text(places.list[id].id))));
    Ok((nodes, lifted, format!("{{\"placements\":{placements},\"edges\":{edges}}}")))
}

pub fn structure(draft: &Draft, files: &[&str]) -> Read<String> {
    let ids: HashSet<&str> = draft.views.iter().map(|v| v.id.as_str()).collect();
    if !ids.contains("index") || ids.len() != draft.views.len() { return Err("views".to_string()); }
    let model = Model::new(draft)?;
    let fqn = |id: usize| text(&draft.elements[id].fqn);
    let at = |p: Position| format!("{{\"file\":{},\"line\":{},\"col\":{}}}", text(files[p.file]), p.line, p.col);
    let texts = |values: &[String]| list(values.iter().map(|v| text(v)));
    let mut outer_first: Vec<&Element> = draft.elements.iter().collect();
    outer_first.sort_by_key(|e| e.fqn.matches('.').count());
    let mut tags = draft.tags.clone();
    tags.sort();
    let elements = list(outer_first.into_iter().map(|e| format!(
        "{{\"fqn\":{},\"title\":{},\"description\":{},\"kind\":{},\"technology\":{},\"icon\":{},\"parent\":{},\"children\":{},\"tags\":{},\"metadata\":{},\"at\":{}}}",
        text(&e.fqn), text(e.props.title.as_ref().unwrap_or(&e.name)), text(&e.props.description), text(&e.kind), maybe(e.props.technology.as_deref()), maybe(e.props.icon.as_deref()),
        e.parent.map_or_else(|| "null".to_string(), fqn), list(e.children.iter().map(|c| fqn(*c))), texts(&e.props.tags), metadata(&e.props), at(e.at))));
    let places = Places::new(draft, &model)?;
    let mut placed: Vec<_> = places.list.iter().collect();
    placed.sort_by_key(|p| p.id.matches('.').count());
    let deployments = list(placed.into_iter().map(|p| {
        let parent = maybe(p.parent.map(|up| places.list[up].id));
        match p.node {
            Some((title, kind, props)) => format!(
                "{{\"kind\":\"node\",\"id\":{},\"title\":{},\"nodeKind\":{},\"icon\":{},\"parent\":{parent},\"tags\":{},\"description\":{},\"technology\":{}}}",
                text(p.id), text(title), text(kind), maybe(props.icon.as_deref()), texts(&props.tags), text(&props.description), maybe(props.technology.as_deref())),
            None => format!(
                "{{\"kind\":\"instance\",\"id\":{},\"title\":\"\",\"element\":{},\"parent\":{parent},\"tags\":[],\"description\":\"\",\"technology\":null}}",
                text(p.id), p.element.map_or_else(|| "null".to_string(), fqn)),
        }
    }));
    let relations = list(draft.relations.iter().zip(&model.relations).enumerate().map(|(n, (r, edge))| format!(
        "{{\"id\":\"r{n}\",\"source\":{},\"target\":{},\"kind\":null,\"title\":{},\"description\":{},\"tags\":{},\"metadata\":{},\"at\":{}}}",
        fqn(edge.source), fqn(edge.target), maybe(r.props.title.as_deref()), text(&r.props.description), texts(&r.props.tags), metadata(&r.props), at(r.at))));
    let mut views = vec![];
    for view in &draft.views {
        if view.deployed {
            let (nodes, edges, deployment) = deployed(view, &model, &places)?;
            views.push(format!(
                "{{\"id\":{},\"type\":\"deployment\",\"viewOf\":null,\"title\":{},\"description\":{},\"nodes\":{nodes},\"edges\":{edges},\"deployment\":{deployment},\"writtenRules\":[],\"declared\":true,\"at\":{}}}",
                text(&view.id), maybe(view.title.as_deref()), text(&view.description), at(view.at)));
            continue;
        }
        let of = view.of.as_ref().map(|path| model.resolve(path, None)).transpose()?;
        let mut picture = Picture::new(&model, of);
        for rule in &view.rules { picture.apply(rule)?; }
        let (nodes, edges) = picture.finish();
        let title = view.title.as_deref().or_else(|| of.map(|id| draft.elements[id].props.title.as_ref().unwrap_or(&draft.elements[id].name).as_str())).or(if view.id == "index" { Some("Landscape view") } else { None });
        views.push(format!(
            "{{\"id\":{},\"type\":\"element\",\"viewOf\":{},\"title\":{},\"description\":{},\"nodes\":{},\"edges\":{},\"deployment\":null,\"writtenRules\":[],\"declared\":true,\"at\":{}}}",
            text(&view.id), of.map_or_else(|| "null".to_string(), fqn), maybe(title), text(&view.description), list(nodes.into_iter().map(fqn)),
            list(edges.into_iter().map(|e| edge(e, fqn))),
            at(view.at)));
    }
    let code_refs = list(draft.code_refs.iter().map(|c| format!("{{\"element\":{},\"values\":{},\"at\":{}}}", fqn(c.element), texts(&c.values), at(c.at))));
    Ok(format!(
        "{{\"elements\":{elements},\"deployments\":{},\"relations\":{relations},\"views\":{},\"viewBlockRules\":[],\"codeRefEntries\":{code_refs},\"spec\":{{\"elementKinds\":{},\"relationKinds\":{},\"tags\":{}}}}}",
        deployments, list(views), texts(&draft.element_kinds), texts(&draft.relation_kinds), texts(&tags)))
}
