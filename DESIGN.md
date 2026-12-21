# Design System — SSoT

## Visual Direction

SSoT renders a **precision engineering instrument** embedded seamlessly inside Artideck's graphite-and-white studio workspace. All three visual surfaces—the interactive viewer shell, the Chinese HTML specification sheets, and the spatial architecture canvas (shared across live exploration, C4 PNG export, and SVG download)—share one cohesive neutral ramp, one typography system, and one restrained semantic color language so moving from macro topology to VDM-SL contracts and Quint traces feels like adjusting magnification on a single optical instrument.

- **Mode:** Operate & Read (clarity, trust, and scanability outrank ornament).
- **Character:** Architectural, exact, calm, unhurried.
- **Habitat:** Coexists with Artideck's outer header bar and bottom-center floating comment bar without duplicating chrome or occluding content.

## Typography

- **Interface & CJK body:** `"IBM Plex Sans", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", -apple-system, BlinkMacSystemFont, sans-serif` (shared verbatim by viewer shell, HTML sheets, and spatial architecture diagrams—never `Inter` or `Arial`).
- **Code, identifiers & figures:** `"IBM Plex Mono", "JetBrains Mono", "SF Mono", "Menlo", monospace` with `font-variant-numeric: tabular-nums`.
- **Scale & hierarchy:**
  - Sheet `h1` title: `24px`, weight `600`, `-0.015em` tracking, leading directly at the top of the sheet (no decorative eyebrow/kicker above headings).
  - Card `h2`: `15px`, weight `600`.
  - Sub-block `h3`: `13px`, weight `600` (strictly sequential `h1 → h2 → h3`; never skip levels).
  - Body / rule prose: `14px` / `13px`, line-height `1.55–1.6`, CJK lead paragraphs capped at `44em` with `text-wrap: pretty`.
  - Interactive metadata & drill links: `>= 12px` everywhere (never `11.5px` on clickable controls).
  - Raw identifiers only appear beside a title when `title !== id` (never doubled).

## Color & Contrast Tokens

All text pairings meet WCAG AA (`>= 4.5:1` normal text, `>= 3:1` large text and meaningful UI boundaries):

| Role | Value | Usage |
|---|---|---|
| Page canvas | `#f7f7f8` / `#fafafa` | Spatial dot-grid canvas (`#f7f7f8`), HTML sheet page background, sidebar surface |
| Raised surface | `#ffffff` | Top bar, specification cards, active sidebar row, floating canvas dock |
| Subtle surface | `#f4f4f5` | Table headers, folded formula chips, inset sub-blocks |
| Primary ink | `#171717` | Headings, primary body, active navigation |
| Secondary ink | `#4a4a52` | Descriptions, rule lists, default icons |
| Muted ink | `#5c5c66` | Technical metadata, code IDs, section labels (`>= 5.8:1` on `#f4f4f5`) |
| Hairline border | `rgba(23, 23, 23, 0.09)` | Card outlines, section dividers, subtle structural framing |
| Structure / Behavior accent | `#1d5bbf` (soft `#eff6ff`, border `rgba(29, 91, 191, 0.22)`) | C4 drill focus, behavior flows, interactive links |
| Contract accent | `#c2410c` (text `#9a3412`, soft `#fff7ed`, border `rgba(194, 65, 12, 0.22)`) | VDM-SL contracts, healthy state invariants, contract links |
| Verification passed | `#15803d` (soft `#f0fdf4`, border `rgba(21, 128, 61, 0.22)`) | Strictly reserved for proved or simulated-pass states (`simulated && !bad`) |
| Violation / Build failure | `#b91c1c` (soft `#fef2f2`, border `rgba(185, 28, 28, 0.24)`) | Strictly reserved for safety violations, failed POs, and build errors (`5.9:1` on `#fef2f2`) |
| Pending / Unsimulated | `#52525b` (dashed border `rgba(23, 23, 23, 0.18)`) | Unsimulated wirings and pending targets—never green |
| Change highlight | `#fef3c7` bg / `#92400e` ink | Modified state values in concrete examples and trace storyboards |
| Comparison patch · before | `#a21caf` (soft `#fdf4ff`, border `rgba(162, 28, 175, 0.42)`; dark `#e879f9` on `rgba(217, 70, 239, 0.16)`) | Units a comparison patch removed: dashed edges, tinted cards, 修改前 tags; strictly reserved for comparison patches |
| Comparison patch · after | `#0e7490` (soft `#ecfeff`, border `rgba(14, 116, 144, 0.42)`; dark `#22d3ee` on `rgba(6, 182, 212, 0.16)`) | Units a comparison patch added: tinted cards and edges, 修改后 tags; strictly reserved for comparison patches |

### Spatial Architecture Canvas Palette

- **Dot-grid canvas:** `#f7f7f8` surface with `rgba(23, 23, 23, 0.11)` `20px` dot grid
- **Element card (Person, System, Container, Component):** `#ffffff` raised card / `rgba(23, 23, 23, 0.14)` border / `#171717` title & `#4a4a52` description ink (Person adds a centered `#ffffff` avatar cap)
- **External System card:** `#eaecef` muted surface / `rgba(23, 23, 23, 0.14)` border / `#171717` & `#4a4a52` ink
- **Data Store cylinder:** `#ffffff` body with `#f4f5f7` top cap / `rgba(23, 23, 23, 0.18)` stroke
- **Boundary & Deployment frame:** `rgba(239, 241, 244, 0.78)` neutral frame (`#fdf2ef` / `#b5523b` dashed for `#untrusted`, soft dashed tints for tagged deployment domains)
- **Relation edges:** `#64748b` orthogonal rounded paths with `#ffffff` label pills—solid strokes for direct calls and dashed strokes for async or lower-level refined relations

## Surface & Component Rules

- **Zero side-tabs on rounded boxes:** Never apply thick one-sided `border-left` / `border-top` strips onto rounded cards. Communicate state with full subtle borders, soft surface tints, and leading badges/icons.
- **Zero nested bordered cards:** Inside a white `.card`, child blocks (state fields, path tracks, step cells, counterexample panels) use flat `#f4f4f5` / `#fafafa` fills or hairline row dividers rather than card-inside-card chrome.
- **Unified authored SVG icons:** All UI arrows, chevrons, fold toggles, and kind glyphs use crisp `1.4–1.6px` stroke inline SVGs—never raw Unicode `▸`/`▾` triangles.
- **Browser surface finish:** Custom `::selection`, `caret-color`, subtle scrollbars, consistent `:focus-visible` rings, and `prefers-reduced-motion: reduce` support across shell and sheets.

## Layout, Responsive & Artideck Safe Area

- **Safe area for Artideck comment bar:** Scrollable HTML sheets keep `148px` bottom padding; spatial canvas auto-fit reserves bottom clearance; below `1120px` width the floating canvas dock relocates to top-right so it never collides with Artideck's centered bottom bar.
- **Narrow viewports (`<= 860px`):** Sidebar defaults closed and opens as an overlay drawer with backdrop; tables scroll inside `.table-wrap`; spatial canvas auto-refits on viewport resize unless the user manually panned/zoomed.
- **Keyboard & ARIA:** Every spatial card, drill target, HTML drill trigger, tree fold toggle, diagnostics drawer, and shortcut guide is keyboard operable (`Tab`, `Enter`/`Space`, `ArrowLeft`/`ArrowRight`, `Esc`) with complete `role`, `aria-label`, `aria-current`, and `aria-expanded` semantics.
