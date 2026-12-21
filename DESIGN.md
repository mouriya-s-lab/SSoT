# Design System — SSoT

## Visual Direction

SSoT renders a **precision engineering instrument** embedded seamlessly inside Artideck's graphite-and-white studio workspace. All three visual surfaces—the interactive viewer shell, the HTML business-rule and flow replay sheets, and the spatial architecture canvas (shared across live exploration, C4 PNG export, and SVG download)—share one cohesive neutral ramp, one typography system, and one restrained semantic color language so moving from macro topology to business rules and collaboration flow replays feels like adjusting magnification on a single optical instrument.

- **Mode:** Operate & Read (clarity, trust, and scanability outrank ornament).
- **Character:** Architectural, exact, calm, unhurried.
- **Habitat:** Coexists with Artideck's outer header bar and bottom-center floating comment bar without duplicating chrome or occluding content.
- **Zero Formal Jargon on Default Surfaces:** The outer human workbench (`ssot serve` + `ssot:presenter` overlays) must never expose raw formal-methods carrier names, verification engine names, raw proof-obligation enum codes, or legacy internal metaphors on default visible views. All 4 navigation sections, 11 page titles, built-in C4 tag filters, four-level verification badges, and Gherkin step badges (`前提 / 当 / 结果 / 且` in ZH; `Given / When / Then / And` in EN) are sourced from the shared bilingual dictionary `skills/ssot/scripts/src/viewer/ui-terms.ts`. Raw formal source and proof-obligation numbers stay collapsed inside the bottom `查看形式源码与核验明细` / `View formal source and check details` drawer.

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
| Structure / Collaboration accent | `#1d5bbf` (soft `#eff6ff`, border `rgba(29, 91, 191, 0.22)`) | Architecture drill focus, collaboration flows, interactive links |
| Business rule accent | `#c2410c` (text `#9a3412`, soft `#fff7ed`, border `rgba(194, 65, 12, 0.22)`) | Module business rules, data consistency callouts, rule links |
| Verification passed (Green) | `#15803d` (soft `#f0fdf4`, border `rgba(21, 128, 61, 0.22)`) | Strictly reserved for proved (`PROVABLE`), sampled-pass (`MAYBE`), or simulated-pass states (`simulated && !bad`); **never** used for `0 PO` modules without passed simulation |
| Warning / Range exceeded (Amber) | `#b45309` (soft `#fef3c7`, text `#92400e`, border `rgba(180, 83, 9, 0.28)`) | Strictly used for `EXPLODED` / `TIMEOUT` checks (`搜索范围超限（未发现冲突）` / compact badge `超限`, EN `Search range exceeded (no conflict found)` / `Over limit`) and non-fatal diagnostics—never painted red as a confirmed counterexample |
| Violation / Build failure (Red) | `#b91c1c` (soft `#fef2f2`, border `rgba(185, 28, 28, 0.24)`) | Strictly reserved for confirmed red-line conflicts, `FAILED` proof obligations with counterexamples, and build errors (`5.9:1` on `#fef2f2`) |
| Neutral / No extra checks / Pending (Gray) | `#52525b` (soft `#f1f2f4`, dashed border `rgba(23, 23, 23, 0.18)`) | Modules with `0 PO` and no passed simulation (`无需额外核验` / `No extra checks needed`), unsimulated flows, and pending targets—**never** green |
| Change highlight | `#fef3c7` bg / `#92400e` ink | Modified data values in concrete examples and flow replay sheets |
| Change comparison · before (`修改前` / `Before`) | `#a21caf` (soft `#fdf4ff`, border `rgba(162, 28, 175, 0.42)`; dark `#e879f9` on `rgba(217, 70, 239, 0.16)`) | Units removed by a change comparison: dashed edges, tinted cards, `修改前` / `Before` tags; header range uses `对比版本：<base> → <head>` / `Comparing <base> → <head>`; strictly reserved for change comparisons |
| Change comparison · after (`修改后` / `After`) | `#0e7490` (soft `#ecfeff`, border `rgba(14, 116, 144, 0.42)`; dark `#22d3ee` on `rgba(6, 182, 212, 0.16)`) | Units added by a change comparison: tinted cards and edges, `修改后` / `After` tags; strictly reserved for change comparisons |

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
