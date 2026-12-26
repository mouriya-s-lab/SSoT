use skia_safe::{
    canvas::SaveLayerRec,
    color_filters,
    gradient::{shaders, Colors, Gradient, Interpolation},
    image_filters, luma_color_filter, paint, shaders as fills, BlendMode, Canvas, Color4f, CubicResampler, Data, FilterMode, Image, ImageFilter, Matrix, Paint, PaintCap,
    PaintJoin, Path, PathBuilder, PathEffect, PathFillType, PictureRecorder, Rect, SamplingOptions, Shader, TileMode,
};
use std::borrow::Cow;
use std::collections::HashMap;
use std::rc::Rc;
use usvg::filtra_types::{BlendMode as Mixing, ColorInterpolation, ColorMatrix, CompositeOperator, Input, MorphologyOperator, Primitive};
use usvg::tiny_skia_path::PathSegment;

pub enum Icon { Drawn(Box<usvg::Tree>), Blank }

#[derive(Default)]
pub struct Icons { read: HashMap<[u8; 3], HashMap<String, Rc<Icon>>> }

pub fn rgba(r: u8, g: u8, b: u8, a: f32) -> Color4f {
    Color4f::new(r as f32 / 255.0, g as f32 / 255.0, b as f32 / 255.0, a)
}

fn named(svg: &str) -> Cow<'_, str> {
    let head = svg.find('>').map_or(svg, |end| &svg[..end]);
    let mut spaces = String::new();
    if !head.contains("xmlns=") { spaces.push_str(" xmlns=\"http://www.w3.org/2000/svg\""); }
    if svg.contains("xlink:") && !head.contains("xmlns:xlink") { spaces.push_str(" xmlns:xlink=\"http://www.w3.org/1999/xlink\""); }
    if spaces.is_empty() { Cow::Borrowed(svg) } else { Cow::Owned(svg.replacen("<svg", &format!("<svg{spaces}"), 1)) }
}

impl Icon {
    fn read(source: &str, [r, g, b]: [u8; 3]) -> Result<Icon, String> {
        let Some(start) = source.find("<svg") else { return Ok(Icon::Blank) };
        let options = usvg::Options { style_sheet: Some(format!("svg{{color:rgb({r},{g},{b})}}")), ..usvg::Options::default() };
        let resolvers = usvg::Resolvers { image_href: usvg::ImageHrefResolver { resolve_string: Box::new(|_, _, _| None), ..Default::default() } };
        usvg::Tree::from_str(&named(&source[start..]), &options, &resolvers).map(|tree| Icon::Drawn(Box::new(tree))).map_err(|error| format!("failed to parse icon SVG: {error}"))
    }

    pub fn size(&self) -> (f64, f64) {
        match self {
            Icon::Drawn(tree) => (tree.size().width() as f64, tree.size().height() as f64),
            Icon::Blank => (0.0, 0.0),
        }
    }

    pub fn draw(&self, canvas: &Canvas, area: Rect) {
        let Icon::Drawn(tree) = self else { return };
        canvas.save();
        canvas.clip_rect(area, None, false);
        canvas.translate((area.left, area.top));
        canvas.scale((area.width() / tree.size().width(), area.height() / tree.size().height()));
        draw_group(canvas, tree.root());
        canvas.restore();
    }
}

impl Icons {
    pub fn get(&mut self, source: &str, color: Color4f) -> Result<Rc<Icon>, String> {
        let byte = |v: f32| (v * 255.0).round() as u8;
        let ink = [byte(color.r), byte(color.g), byte(color.b)];
        let known = self.read.entry(ink).or_default();
        if let Some(found) = known.get(source) { return Ok(found.clone()); }
        let icon = Rc::new(Icon::read(source, ink)?);
        known.insert(source.to_string(), icon.clone());
        Ok(icon)
    }
}

fn matrix(t: usvg::Transform) -> Matrix { Matrix::new_all(t.sx, t.kx, t.tx, t.ky, t.sy, t.ty, 0.0, 0.0, 1.0) }

fn draw_group(canvas: &Canvas, group: &usvg::Group) {
    canvas.save();
    canvas.concat(&matrix(group.transform()));
    let visible = group.clip_path().is_none_or(|clip| clip_to(canvas, clip));
    if visible {
        let layered = group.opacity().get() < 1.0 || group.mask().is_some() || group.blend_mode() != usvg::BlendMode::Normal || group.isolate();
        if layered {
            let mut whole = Paint::default();
            whole.set_alpha_f(group.opacity().get());
            whole.set_blend_mode(blend(group.blend_mode()));
            canvas.save_layer(&SaveLayerRec::default().paint(&whole));
        }
        for filter in group.filters().iter().rev() {
            let mut through = Paint::default();
            through.set_image_filter(filtered(filter));
            let region = filter.rect();
            canvas.save();
            canvas.clip_rect(Rect::from_ltrb(region.left(), region.top(), region.right(), region.bottom()), None, true);
            canvas.save_layer(&SaveLayerRec::default().paint(&through));
        }
        draw_children(canvas, group);
        for _ in group.filters() {
            canvas.restore();
            canvas.restore();
        }
        if let Some(mask) = group.mask() { keep_masked(canvas, mask); }
        if layered { canvas.restore(); }
    }
    canvas.restore();
}

fn filtered(filter: &usvg::filter::Filter) -> Option<ImageFilter> {
    const ALPHA_ONLY: [f32; 20] = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0];
    let mut done: Vec<Option<ImageFilter>> = vec![];
    for node in filter.nodes() {
        let linear = node.color_interpolation != ColorInterpolation::Srgb;
        let input = |n: usize| {
            let raw = match node.inputs.get(n) {
                Some(Input::Result(index)) => done[*index].clone(),
                Some(Input::SourceAlpha) => image_filters::color_filter(color_filters::matrix_row_major(&ALPHA_ONLY, None), None, None),
                Some(Input::SourceGraphic) | None => None,
            };
            if linear { image_filters::color_filter(color_filters::srgb_to_linear_gamma(), raw, None) } else { raw }
        };
        let flood = |color: usvg::filtra_types::Color, opacity: f32| {
            let plain = Color4f::new(color.r, color.g, color.b, color.a * opacity);
            if linear { color_filters::srgb_to_linear_gamma().filter_color4f(plain, None, None) } else { plain }
        };
        let out = match &node.primitive {
            Primitive::Blend(one) => image_filters::blend(mixing(one.mode), input(1), input(0), None),
            Primitive::ColorMatrix(ColorMatrix::Matrix(rows)) => image_filters::color_filter(color_filters::matrix_row_major(rows, None), input(0), None),
            Primitive::ColorMatrix(ColorMatrix::Saturate(amount)) => {
                let mut rows = skia_safe::ColorMatrix::default();
                rows.set_saturation(*amount);
                image_filters::color_filter(color_filters::matrix(&rows, None), input(0), None)
            }
            Primitive::ColorMatrix(ColorMatrix::LuminanceToAlpha) => image_filters::color_filter(luma_color_filter::new(), input(0), None),
            Primitive::Composite(one) => match one.operator {
                CompositeOperator::Over => image_filters::blend(BlendMode::SrcOver, input(1), input(0), None),
                CompositeOperator::In => image_filters::blend(BlendMode::SrcIn, input(1), input(0), None),
                CompositeOperator::Out => image_filters::blend(BlendMode::SrcOut, input(1), input(0), None),
                CompositeOperator::Atop => image_filters::blend(BlendMode::SrcATop, input(1), input(0), None),
                CompositeOperator::Xor => image_filters::blend(BlendMode::Xor, input(1), input(0), None),
                CompositeOperator::Lighter => image_filters::blend(BlendMode::Plus, input(1), input(0), None),
                CompositeOperator::Arithmetic { k1, k2, k3, k4 } => image_filters::arithmetic(k1, k2, k3, k4, true, input(1), input(0), None),
            },
            Primitive::DropShadow(one) => image_filters::drop_shadow((one.dx, one.dy), (one.std_dev_x, one.std_dev_y), flood(one.color, one.opacity), None, input(0), None),
            Primitive::Flood(one) => image_filters::shader(fills::color(flood(one.color, one.opacity).to_color()), None),
            Primitive::GaussianBlur(one) => image_filters::blur((one.std_dev_x, one.std_dev_y), None, input(0), None),
            Primitive::Merge(_) => image_filters::merge((0..node.inputs.len()).map(input), None),
            Primitive::Morphology(one) => match one.operator {
                MorphologyOperator::Erode => image_filters::erode((one.radius_x, one.radius_y), input(0), None),
                MorphologyOperator::Dilate => image_filters::dilate((one.radius_x, one.radius_y), input(0), None),
            },
            Primitive::Offset(one) => image_filters::offset((one.dx, one.dy), input(0), None),
            Primitive::ColorMatrix(ColorMatrix::HueRotate(_))
            | Primitive::ComponentTransfer(_)
            | Primitive::ConvolveMatrix(_)
            | Primitive::DiffuseLighting(_)
            | Primitive::DisplacementMap(_)
            | Primitive::Image(_)
            | Primitive::SpecularLighting(_)
            | Primitive::Tile(_)
            | Primitive::Turbulence(_) => input(0),
        };
        done.push(if linear { image_filters::color_filter(color_filters::linear_to_srgb_gamma(), out, None) } else { out });
    }
    done.pop().flatten()
}

fn mixing(mode: Mixing) -> BlendMode {
    match mode {
        Mixing::Normal => BlendMode::SrcOver,
        Mixing::Multiply => BlendMode::Multiply,
        Mixing::Screen => BlendMode::Screen,
        Mixing::Overlay => BlendMode::Overlay,
        Mixing::Darken => BlendMode::Darken,
        Mixing::Lighten => BlendMode::Lighten,
        Mixing::ColorDodge => BlendMode::ColorDodge,
        Mixing::ColorBurn => BlendMode::ColorBurn,
        Mixing::HardLight => BlendMode::HardLight,
        Mixing::SoftLight => BlendMode::SoftLight,
        Mixing::Difference => BlendMode::Difference,
        Mixing::Exclusion => BlendMode::Exclusion,
        Mixing::Hue => BlendMode::Hue,
        Mixing::Saturation => BlendMode::Saturation,
        Mixing::Color => BlendMode::Color,
        Mixing::Luminosity => BlendMode::Luminosity,
    }
}

fn draw_children(canvas: &Canvas, group: &usvg::Group) {
    for node in group.children() {
        match node {
            usvg::Node::Group(inner) => draw_group(canvas, inner),
            usvg::Node::Path(path) => draw_path(canvas, path),
            usvg::Node::Image(image) => draw_image(canvas, image),
            usvg::Node::Text(_) => {}
        }
    }
}

fn draw_image(canvas: &Canvas, image: &usvg::Image) {
    if !image.is_visible() { return; }
    match image.kind() {
        usvg::ImageKind::JPEG(data) | usvg::ImageKind::PNG(data) | usvg::ImageKind::GIF(data) | usvg::ImageKind::WEBP(data) => {
            let Some(read) = Image::from_encoded(Data::new_copy(data)) else { return };
            canvas.draw_image_rect_with_sampling_options(&read, None, Rect::from_wh(image.size().width(), image.size().height()), SamplingOptions::from(CubicResampler::mitchell()), &Paint::default());
        }
        usvg::ImageKind::SVG(tree) => draw_group(canvas, tree.root()),
    }
}

fn keep_masked(canvas: &Canvas, mask: &usvg::Mask) {
    if let Some(inner) = mask.mask() { keep_masked(canvas, inner); }
    let mut kept = Paint::default();
    kept.set_blend_mode(BlendMode::DstIn);
    if mask.kind() == usvg::MaskType::Luminance { kept.set_color_filter(luma_color_filter::new()); }
    canvas.save_layer(&SaveLayerRec::default().paint(&kept));
    let r = mask.rect();
    canvas.clip_rect(Rect::from_ltrb(r.left(), r.top(), r.right(), r.bottom()), None, true);
    draw_group(canvas, mask.root());
    canvas.restore();
}

fn clip_to(canvas: &Canvas, clip: &usvg::ClipPath) -> bool {
    if clip.clip_path().is_some_and(|inner| !clip_to(canvas, inner)) { return false; }
    let mut whole = PathBuilder::new();
    let rule = gather(&mut whole, clip.root(), &matrix(clip.transform()));
    let mut path = whole.detach();
    if path.is_empty() { return false; }
    path.set_fill_type(rule.unwrap_or(PathFillType::Winding));
    canvas.clip_path(&path, None, true);
    true
}

fn gather(whole: &mut PathBuilder, group: &usvg::Group, outer: &Matrix) -> Option<PathFillType> {
    let here = Matrix::concat(outer, &matrix(group.transform()));
    let mut rule = None;
    for node in group.children() {
        match node {
            usvg::Node::Group(inner) => rule = gather(whole, inner, &here).or(rule),
            usvg::Node::Path(path) => {
                whole.add_path(&outline(path).with_transform(&here), None);
                rule = path.fill().map(|fill| fill_type(fill.rule())).or(rule);
            }
            usvg::Node::Image(_) | usvg::Node::Text(_) => {}
        }
    }
    rule
}

fn fill_type(rule: usvg::FillRule) -> PathFillType {
    match rule {
        usvg::FillRule::NonZero => PathFillType::Winding,
        usvg::FillRule::EvenOdd => PathFillType::EvenOdd,
    }
}

fn blend(mode: usvg::BlendMode) -> BlendMode {
    match mode {
        usvg::BlendMode::Normal => BlendMode::SrcOver,
        usvg::BlendMode::Multiply => BlendMode::Multiply,
        usvg::BlendMode::Screen => BlendMode::Screen,
        usvg::BlendMode::Overlay => BlendMode::Overlay,
        usvg::BlendMode::Darken => BlendMode::Darken,
        usvg::BlendMode::Lighten => BlendMode::Lighten,
        usvg::BlendMode::ColorDodge => BlendMode::ColorDodge,
        usvg::BlendMode::ColorBurn => BlendMode::ColorBurn,
        usvg::BlendMode::HardLight => BlendMode::HardLight,
        usvg::BlendMode::SoftLight => BlendMode::SoftLight,
        usvg::BlendMode::Difference => BlendMode::Difference,
        usvg::BlendMode::Exclusion => BlendMode::Exclusion,
        usvg::BlendMode::Hue => BlendMode::Hue,
        usvg::BlendMode::Saturation => BlendMode::Saturation,
        usvg::BlendMode::Color => BlendMode::Color,
        usvg::BlendMode::Luminosity => BlendMode::Luminosity,
        usvg::BlendMode::PlusLighter => BlendMode::Plus,
    }
}

fn outline(path: &usvg::Path) -> Path {
    let mut out = PathBuilder::new();
    for segment in path.data().segments() {
        match segment {
            PathSegment::MoveTo(p) => { out.move_to((p.x, p.y)); }
            PathSegment::LineTo(p) => { out.line_to((p.x, p.y)); }
            PathSegment::QuadTo(a, p) => { out.quad_to((a.x, a.y), (p.x, p.y)); }
            PathSegment::CubicTo(a, b, p) => { out.cubic_to((a.x, a.y), (b.x, b.y), (p.x, p.y)); }
            PathSegment::Close => { out.close(); }
        }
    }
    out.detach()
}

fn stops(gradient: &usvg::BaseGradient) -> (Vec<Color4f>, Vec<f32>) {
    gradient.stops().iter().map(|s| (rgba(s.color().red, s.color().green, s.color().blue, s.opacity().get()), s.offset().get())).unzip()
}

fn tiling(spread: usvg::SpreadMethod) -> TileMode {
    match spread {
        usvg::SpreadMethod::Pad => TileMode::Clamp,
        usvg::SpreadMethod::Reflect => TileMode::Mirror,
        usvg::SpreadMethod::Repeat => TileMode::Repeat,
    }
}

fn shaded(ink: &usvg::Paint) -> Option<Shader> {
    match ink {
        usvg::Paint::Color(_) => None,
        usvg::Paint::Pattern(pattern) => {
            let r = pattern.rect();
            let tile = Rect::from_wh(r.width(), r.height());
            let place = Matrix::concat(&matrix(pattern.transform()), &Matrix::translate((r.x(), r.y())));
            let mut recorder = PictureRecorder::new();
            draw_group(recorder.begin_recording(tile, false), pattern.root());
            let picture = recorder.finish_recording_as_picture(Some(&tile))?;
            Some(picture.to_shader((TileMode::Repeat, TileMode::Repeat), FilterMode::Linear, &place, &tile))
        }
        usvg::Paint::LinearGradient(g) => {
            let (colors, places) = stops(g);
            let bands = Gradient::new(Colors::new(&colors, Some(&places), tiling(g.spread_method()), None), Interpolation::default());
            shaders::linear_gradient(((g.x1(), g.y1()), (g.x2(), g.y2())), &bands, &matrix(g.transform()))
        }
        usvg::Paint::RadialGradient(g) => {
            let (colors, places) = stops(g);
            let bands = Gradient::new(Colors::new(&colors, Some(&places), tiling(g.spread_method()), None), Interpolation::default());
            shaders::two_point_conical_gradient(((g.fx(), g.fy()), g.fr().get()), ((g.cx(), g.cy()), g.r().get()), &bands, &matrix(g.transform()))
        }
    }
}

fn inked(ink: &usvg::Paint, opacity: f32) -> Option<Paint> {
    let mut out = match ink {
        usvg::Paint::Color(c) => Paint::new(rgba(c.red, c.green, c.blue, 1.0), None),
        usvg::Paint::LinearGradient(_) | usvg::Paint::RadialGradient(_) | usvg::Paint::Pattern(_) => {
            let mut out = Paint::default();
            out.set_shader(shaded(ink)?);
            out
        }
    };
    out.set_anti_alias(true);
    out.set_alpha_f(opacity);
    Some(out)
}

fn draw_path(canvas: &Canvas, path: &usvg::Path) {
    if !path.is_visible() { return; }
    let mut shape = outline(path);
    let filled = path.fill().and_then(|fill| Some((inked(fill.paint(), fill.opacity().get())?, fill_type(fill.rule()))));
    let stroked = path.stroke().and_then(|stroke| {
        let mut out = inked(stroke.paint(), stroke.opacity().get())?;
        out.set_style(paint::Style::Stroke);
        out.set_stroke_width(stroke.width().get());
        out.set_stroke_miter(stroke.miterlimit().get());
        out.set_stroke_cap(match stroke.linecap() {
            usvg::LineCap::Butt => PaintCap::Butt,
            usvg::LineCap::Round => PaintCap::Round,
            usvg::LineCap::Square => PaintCap::Square,
        });
        out.set_stroke_join(match stroke.linejoin() {
            usvg::LineJoin::Miter | usvg::LineJoin::MiterClip => PaintJoin::Miter,
            usvg::LineJoin::Round => PaintJoin::Round,
            usvg::LineJoin::Bevel => PaintJoin::Bevel,
        });
        if let Some(dashes) = stroke.dasharray() { out.set_path_effect(PathEffect::dash(dashes, stroke.dashoffset())); }
        Some(out)
    });
    if let Some((_, rule)) = &filled { shape.set_fill_type(*rule); }
    let fill = filled.map(|(ink, _)| ink);
    let order = match path.paint_order() {
        usvg::PaintOrder::FillAndStroke => [&fill, &stroked],
        usvg::PaintOrder::StrokeAndFill => [&stroked, &fill],
    };
    for ink in order.into_iter().flatten() { canvas.draw_path(&shape, ink); }
}
