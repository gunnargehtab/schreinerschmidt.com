# Design system: "Workshop Sketchbook"

This is the authoritative spec for tokens, typography, layout, components and motion. All contrast ratios below were computed against WCAG and pass AA. Browsers checked: Chrome/Edge 155, Safari 27, Firefox 157 (October 2026).

## 0. Key decisions

1. **Colour tokens**
   - Tokens use `light-dark()`. `[data-theme]` only changes `color-scheme`.
   - Inverse bands set `color-scheme: dark` on the band.
   - Brand red is the button fill in both themes. As text on dark backgrounds it becomes `#EB8278`.
   - The focus ring is a separate "Blaupause" blue.
2. **Fonts:** Red Hat Display Variable plus Fraunces Variable Italic (the wght file) as the only accent face.
3. **Finished state by default:** every hidden start state lives inside `@keyframes` (`fill-mode: both`), inside `@supports` and `prefers-reduced-motion: no-preference`. Base CSS always renders the finished state.
4. **The LCP image is never hidden.** Sketch→photo reveals happen only below the fold. Above the fold, sketches draw over an image that is already visible.
5. **View-transition names** come from `src/lib/vt.ts`, which throws on duplicates. Names reach CSS via `--vt`.
6. **Mobile navigation:** `commandfor` + `command="toggle-popover"` **plus** `popovertarget` on the same button. A resolved `commandfor` takes precedence, so older Safari gets a working menu with zero JS.
7. **Testimonials:** a grid, not a carousel. There are only 3, and carousel controls are Chrome-only.
8. **JS budget:** about 2–6 KB per content page (cap 15 KB gz).
9. **Scrub pictures, trigger content** (2026-12-26): an animation follows the scroll position only when every frame in between is a picture worth stopping at (hero frame, straight-edge wipe, opening cabinet, growing rings). Text, figures and line drawings play once, at their own pace, when they come into view and always finish. The scrubbed versions left cards half faded at rest (32 of 50 scroll positions on `/referenzen/`) and counters resting on wrong figures ("44" of 115 reviews). See §6 "Engine tiers".

## 1. Colour

### 1.1 Primitives (OKLCH)
These round-trip exactly to the brand hex values.

| Primitive | Hex | OKLCH |
|---|---|---|
| cream | #FFFBF5 | `oklch(98.95% 0.0090 78.3)` |
| linen | #F5F2E7 | `oklch(96.05% 0.0149 94.2)` |
| sand | #EBE5D1 | `oklch(92.13% 0.0274 93.1)` |
| espresso | #2C1403 | `oklch(22.23% 0.0487 55.0)` |
| red-600 (brand) | #9E2124 | `oklch(45.89% 0.1608 25.3)` |
| red-700 (logo) | #8B101B | `oklch(40.92% 0.1548 24.2)` |
| mahogany | #6B3630 | `oklch(39.97% 0.0767 27.7)` |

Derived primitives:

| Primitive | Hex |
|---|---|
| walnut-950 | #160D07 |
| walnut-850 | #362113 |
| bone-100 | #F0EBDF |
| taupe-600 | #635146 |
| taupe-300 | #C1B1A0 |
| graphite-light | #513E31 |
| graphite-dark | #D0C2AF |
| clay-500 | #8C685C |
| clay-400 | #957A6B |
| hair-200 | #CDBAAB |
| hair-800 | #503E34 |
| red-500 | #BA2B2B |
| red-450 | #C7332F |
| red-300 | #EB8278 |
| red-200 | #F7A597 |
| blue-600 | #1659B5 |
| blue-300 | #86C5FA |
| green-700 | #236436 |
| green-300 | #7CCD8E |
| rust-600 | #AF2E13 |
| rust-300 | #F6946D |

### 1.2 Semantic tokens (`src/styles/tokens/color.css`)
```css
@layer tokens {
  :root {
    color-scheme: light dark;
    --surface:           light-dark(var(--cream),     var(--walnut-950));
    --surface-alt:       light-dark(var(--linen),     var(--espresso));
    --surface-panel:     light-dark(var(--sand),      var(--walnut-850));
    --ink:               light-dark(var(--espresso),  var(--bone-100));
    --ink-muted:         light-dark(var(--taupe-600), var(--taupe-300));
    --line:              light-dark(var(--hair-200),  var(--hair-800));   /* decorative only */
    --line-strong:       light-dark(var(--clay-500),  var(--clay-400));   /* inputs, >=3:1 */
    --accent:            light-dark(var(--red-600),   var(--red-300));    /* text, icons, lines */
    --accent-hover:      light-dark(var(--red-700),   var(--red-200));
    --accent-fill:       light-dark(var(--red-600),   var(--red-500));    /* button bg */
    --accent-fill-hover: light-dark(var(--red-700),   var(--red-450));
    --accent-ink:        var(--cream);
    --focus:             light-dark(var(--blue-600),  var(--blue-300));
    --success:           light-dark(var(--green-700), var(--green-300));
    --error:             light-dark(var(--rust-600),  var(--rust-300));
    --sketch:            light-dark(var(--graphite-light), var(--graphite-dark));
    --wordmark:          light-dark(var(--red-700),   var(--red-300));
  }
  :root[data-theme="light"] { color-scheme: light; }
  :root[data-theme="dark"]  { color-scheme: dark; }
}
```

Rules:
- **Never register colour tokens with `@property`.** It freezes `light-dark()` at `:root`.
- **Inverse bands:** `.band--ink { color-scheme: dark; background: var(--surface-alt); color: var(--ink); }`. Re-declare `color` on the band.
- **Tints:** derive them from primitives *inside* `light-dark()`. WebKit has a bug with relative colours on a `light-dark()` origin.
  ```css
  --accent-tint: light-dark(color-mix(in oklch, var(--red-600) 8%, var(--cream)), color-mix(in oklch, var(--red-300) 14%, var(--walnut-950)));
  --selection:   light-dark(color-mix(in oklch, var(--red-600) 18%, var(--cream)), color-mix(in oklch, var(--red-300) 30%, var(--walnut-950)));
  --ink-a10:     light-dark(oklch(from var(--espresso) l c h / .10), oklch(from var(--bone-100) l c h / .12));
  --backdrop:    light-dark(oklch(from var(--espresso) l c h / .45), oklch(from var(--walnut-950) l c h / .7));
  --shadow-paper: .25rem .25rem 0 var(--ink-a10);   /* hard "stacked sheet" shadow, no blur */
  ```
- **Contrast** (light / dark, against surface):

  | Pair | Light | Dark |
  |---|---|---|
  | ink | 16.89 | 16.07 |
  | ink-muted | 7.29 | 9.21 |
  | accent | 7.56 | 7.31 |
  | focus | 6.48 | 10.36 |
  | line-strong | 4.81 | 4.79 |
  | Button text: cream on #9E2124 / cream on #BA2B2B | 7.56 | 5.86 |
  | Wordmark (#8B101B in light, #EB8278 in dark) | 9.33 | 7.31 |

- **Focus:** the light focus ring on the red fill is only 1.17:1. Always use `outline-offset: 3px` so the ring sits on the surface.
- **Errors:** always icon + text, never colour alone. The error rust is close to the accent red.

### 1.3 `prefers-contrast: more` / `forced-colors`
```css
@media (prefers-contrast: more) {
  :root {
    --ink: light-dark(oklch(16% .03 55), oklch(98% .01 85));
    --surface: light-dark(var(--cream), oklch(12% .012 55));
    --ink-muted: var(--ink);
    --line-strong: light-dark(var(--taupe-600), oklch(70% .03 60));
    --line: var(--line-strong);
    --accent: light-dark(var(--red-700), var(--red-200));
    --focus: light-dark(oklch(40% .15 258), oklch(85% .09 245));
    --sketch: var(--ink); --grain: none; --focus-width: 4px;
  }
  a { text-decoration-thickness: 2px; }
}
@media (forced-colors: active) {
  .btn { border: 1px solid ButtonText; }
  .wordmark__img { forced-color-adjust: none; background-color: CanvasText; }
  body { background-image: none; }
}
```

## 2. Typography

**Font choice: Fraunces Italic** (wght file, 45.7 KB latin) next to Red Hat Display Variable (30.7 KB latin).
- Fraunces has the same cap height as Red Hat Display (.700), and `font-size-adjust: 0.5` matches the x-heights.
- The Fontsource wght file pins opsz at 14, the text cut. It is robust at display sizes.
- **Unsupported features:**
  - Red Hat Display has **no `smcp`**, so never use `font-variant-caps`.
  - Fraunces has no `tnum`, so never use it for numbers.
- **Loading** (Astro Fonts API, `fontProviders.npm({ remote: false })` wrapped in `fontsourceLocal()`; see architecture §0.6):

  | Font | Weight | Style | Display | Subsets | Preload |
  |---|---|---|---|---|---|
  | Red Hat Display | 300–900 | normal | `swap` | latin + latin-ext | latin only |
  | Fraunces | 100–900 | italic | `optional` | latin + latin-ext | latin only |

  `font-synthesis: none` is on. Red Hat Display italic is not loaded: `em`/`i` render in Fraunces.
- **Character rules:**
  - Normalise content to **NFC**.
  - Avoid "→" and "★" as text, because they are not in the latin subset. Use inline SVG instead.
  - Use U+202F between a number and its unit ("5 m × 60 cm").

**Fluid scale** (360 → 1440 px viewport; max/min ≤ 1.98, so 200% zoom stays safe):
```css
--step--2: clamp(0.8125rem, 0.7917rem + 0.0926vw, 0.875rem);  /* 13→14 legal, Maßlinie labels */
--step--1: clamp(0.9375rem, 0.9167rem + 0.0926vw, 1rem);      /* 15→16 meta, labels, eyebrow */
--step-0:  clamp(1.0625rem, 1.0208rem + 0.1852vw, 1.1875rem); /* 17→19 body, inputs */
--step-1:  clamp(1.232rem, 1.129rem + 0.4611vw, 1.544rem);    /* lead, h4 */
--step-2:  clamp(1.43rem, 1.237rem + 0.8551vw, 2.007rem);     /* h3, card titles */
--step-3:  clamp(1.658rem, 1.342rem + 1.408vw, 2.609rem);     /* h2 */
--step-4:  clamp(1.924rem, 1.435rem + 2.175vw, 3.392rem);     /* h1 inner pages */
--step-5:  clamp(2.232rem, 1.506rem + 3.226vw, 4.409rem);     /* home hero */
```
- Card titles use `font-size: clamp(var(--step-1), 6.5cqi, var(--step-2))`, because "Hochkantlamellenparkett" is 11.61 em wide.
- **Weights:** body 400 with line-height 1.6; headings 600 with line-height 1.05–1.2 and letter-spacing −0.012em; `strong` 650; UI 600; eyebrow 600 + `tabular-nums` (e.g. "Blatt 02 · Leistungen").
- **Measures:** prose 65ch, lead 48ch, captions 50ch, card text 40ch, h1 22ch, h2 26ch, hero h1 18ch.

**Hyphenation and wrapping:**
```css
html { hyphens: manual; overflow-wrap: break-word; }
.prose :is(p, li, dd), .card p {
  hyphens: auto; hyphenate-limit-chars: 8 3 3;
  -webkit-hyphenate-limit-before: 3; -webkit-hyphenate-limit-after: 3; }
:is(h1, h2, h3) { hyphens: manual; }               /* break only at &shy; */
@container (inline-size < 22rem) { :is(h2, h3) { hyphens: auto; hyphenate-limit-chars: 10 4 4; } }
:is(h1, h2, h3, h4) { text-wrap: balance; text-box: trim-both cap alphabetic; }
:is(p, li, dd, figcaption, blockquote) { text-wrap: pretty; }
.btn, .eyebrow, .mass__label { text-box: trim-both cap alphabetic; }
:is(em, i, .accent) { font-family: var(--font-accent); font-style: italic; font-weight: 400; font-size-adjust: 0.5; }
:is(h1, h2) :is(em, .accent) { color: var(--accent); }
```
- `src/lib/shy.ts` inserts U+00AD into headings at build time. Its dictionary includes Hoch­kant­lamellen­parkett, Altbau­sanierung, Landhaus­dielen, Massiv­dielen, Datenschutz­erklärung, umwelt­bewusstes, Holz­handwerk and Schreiner­meister.
- Never put `&shy;` in `<title>` or meta tags.
- **`text-transform` is banned everywhere** (no Title Case). German capitalisation is authored in the content.

## 3. Layout

### Page grid
```css
.page-grid {
  --gutter: var(--space-s-l); --content: 72rem; --breakout: 84rem;
  display: grid;
  grid-template-columns:
    [full-start] minmax(var(--gutter), 1fr)
    [breakout-start] minmax(0, calc((var(--breakout) - var(--content)) / 2))
    [content-start] min(100% - 2 * var(--gutter), var(--content)) [content-end]
    minmax(0, calc((var(--breakout) - var(--content)) / 2)) [breakout-end]
    minmax(var(--gutter), 1fr) [full-end];
  > * { grid-column: content; } > .breakout { grid-column: breakout; } > .full-bleed { grid-column: full; }
}
.grid { display: grid; grid-template-columns: repeat(var(--cols, 4), minmax(0, 1fr)); gap: var(--space-l) var(--space-s-m); }
@container section (inline-size >= 40rem) { .grid { --cols: 8; } }
@container section (inline-size >= 64rem) { .grid { --cols: 12; } }
```
- **Subgrid** is used for card rows (`grid-row: span 4; grid-template-rows: subgrid`), process steps, footer columns, fact `<dl>`s and the contact form.
- **Containers:** every `.section` is `container: section / inline-size`. Cards are `container: card / inline-size`, and the header is `container: header`.
- **Container style queries** (`@container style(--on: panel)`) are progressive enhancement.
- **Viewport media queries** are used only for prefers-\*, hover, the sticky-header height tokens, and the pinned stage and its wipe (`screen`, height and orientation of the window decide whether a scene can be pinned at all).

### Spacing scale

| Token | px (360 → 1440) |
|---|---|
| 3xs | 4→5 |
| 2xs | 8→10 |
| xs | 12→15 |
| s | 16→20 |
| m | 24→30 |
| l | 32→40 |
| xl | 48→60 |
| 2xl | 64→80 |
| 3xl | 96→120 |

One-up pairs: `s-m` 16→30, `s-l` 16→40, `m-xl` 24→60, `l-2xl` 32→80, `xl-3xl` 48→120. Sections are padded with `--space-xl-3xl`.

Example: `--space-s: clamp(1rem, 0.9167rem + 0.3704vw, 1.25rem)`. Generate the rest the same way: linear interpolation between 360 and 1440 px.

### Section rhythm
- Widths: content 72rem, breakout 84rem.
- **Section intro:** eyebrow ("Blatt 03 · Ablauf") + h2 + lead, max 40rem wide.
- **Backgrounds:**
  - Cream and linen alternate.
  - Sand panels are for special bands (Holz mit Herkunft, configurator teaser).
  - The ink band is reserved for the CTA.
  - Neighbouring sections with the same surface get a hairline between them.

### Hairlines and paper
- **Tokens:** `--hairline: 1px`, `--rule: var(--hairline) solid var(--line)`, `--rule-strong` uses `--line-strong`.
- **`.hairline-grid`:** the container carries the block-start and inline-start borders; each cell carries the inline-end and block-end borders. Incomplete rows stay "open", like a technical drawing.
- **`.frame`:** crop marks drawn as 8 linear-gradient ticks.
- **`.graph-paper`:** a 1.5rem grid.
- **Paper grain:**
  - **Cost:** about 450 B of CSS, about 2–5 ms to rasterise once.
  - **Off:** high contrast, forced colours, print.
  - **Exit plan:** a 3–4 KB AVIF tile, if the grain costs more than 8 ms on low-end Android.
  ```css
  --grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.75' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .45 0 0 0 0 .38 0 0 0 0 .31 0 0 0 .09 -.02'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E");
  body { background: var(--surface) var(--grain); }   /* effective alpha ≤ 0.05 */
  ```

### Maßlinie (`src/components/ui/Masslinie.astro`)
- **Props:** `label`, `orientation` (`h`/`v`), `ends` (`tick`/`arrow`), `tone` (`accent`/`ink`), `draw`.
- **Markup:** `<p class="mass">`, with two `.mass__line` spans (`aria-hidden`) around a real-text `.mass__label`.
- **Ticks:**
  - The `::before`/`::after` pseudo-elements draw the extension lines.
  - The line spans' pseudo-elements draw the 45° ticks (`rotate: -45deg`).
- **Draw-on:** the line scales from `scale: 0 1` to `1 1`.
- **Accessibility:** diagrams use `<figure>` with a prose `figcaption` that states the measurements.

### Sketch system (rough.js at build time)
- **Sources:** drawings are defined as primitives in `src/lib/sketch/*.ts` and rendered by the rough.js generator with a fixed `seed`.
- **SVG attributes:** `fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"`.
- **Sizes:** icons use a 96 px viewBox at stroke 1.5; hero art 640×480 at stroke 2; UI icons 24 px at 1.5.
- **Draw passes** (`<g data-pass="1..4">`):
  1. Construction lines with 2–4 px overshoot.
  2. Outlines.
  3. Hatching at 0.75 stroke, opacity .55.
  4. **One** red accent, `stroke: var(--accent)`.
- **Animation:** animated paths use `pathLength="1"` and **no** `vector-effect`. `non-scaling-stroke` is for static art only.
- **Limits:** at most ~40 paths and 4 KB per icon. Run SVGO but keep `pathLength`. No text inside the SVG.
- **Accessibility:** `aria-hidden="true" focusable="false"`.

**The set:**

| Group | Drawings |
|---|---|
| Services (7) | Möbel = built-in cabinet with an open door; Böden = herringbone in perspective; Treppen = stringer stair with handrail; Fenster = sash window with glazing bars; Türen = panelled front door with transom; Altbau = Gründerzeit door frame or stucco; Terrassen = deck boards with substructure |
| Process (5) | Beratung & Aufmaß = folding rule + notepad; Entwurf & Angebot = pencil + sheet; Fertigung = workbench + plane + shavings; Montage = Montagebus + spirit level; Pflege = oil can + cloth |
| Other | 404 shelf with a missing board ("? cm"); configurator teaser (exploded cabinet); 6 floor-pattern minis; ~14 UI icons |
| Optional | Mannheim skyline (Wasserturm, Jesuitenkirche, Fernmeldeturm) |
| Generated in code | Jahresringe (`src/lib/rings.ts`, seeded wobble) |

**Draw-on** (`src/styles/motion.css` is authoritative; tiers in §6):
- Triggered tier: the `svg` is the trigger (`entry 35%`). The passes follow each other: pass 1 at 0 ms, pass 2 at 250 ms, pass 3 at 900 ms, pass 4 (red) at 1200 ms. Inside a group the strokes follow each other by 25 ms (`sibling-index()`), so the drawing is drawn, not faded in. The whole drawing takes at most 2.5 s.
- Scrubbed fallback: the passes run on the view timeline of the `svg` and finish by `cover 35%`.
- `data-draw="load"` (404 shelf): time-based, in every engine.
- **Hover redraw** of the red pass: *append* a second animation (`animation-name: draw, redraw`), never swap or reuse the name. Reusing `draw` kept the finished animation and the redraw never showed (it was broken until 2026-12-26); swapping the name redraws once more on mouse-leave.

**Moving parts** (`data-part`): the drawings do what the drawn things do.
- **API:** a primitive may carry `part: '<name>'`. The renderer wraps neighbouring primitives with the same pass and part in `<g data-part="<name>">` inside the pass group. The order and the index of the primitives never change, because each one derives its rough.js seed from its index: a part must not alter a single stroke.
- **The path draws, the group moves.** `stroke-dashoffset` animates on `path`; `translate`, `rotate` and `scale` on `[data-part]`. They never share an element. Values are viewBox units, pivots are `transform-origin` in viewBox coordinates.
- **Finished state** = the drawing as defined. A start position exists only in keyframes; a hover position only as a transition target.
- **Hover uses transitions**, not keyframes, so it can be interrupted at any time. Pointer: `@media (hover: hover)`; keyboard: `:has(a:focus-visible)` gets the same motion.
- **Order:** a part moves only once its drawing stands (2200 ms after the trigger, 1900 ms where only the black passes are needed). In `entwurf` and `fertigung` the red pass waits for the tool that makes it. Parts that *are* the red pass wait for the redraw on hover, and return without delay.
- **The cabinet runs on one number:** `--open` (`@property`, `<number>`, inherited, initial 1) is scrubbed on the svg. The scroll opens by `translate`, the hover closes by `transform`, both multiplied by `--open`, so the parts are exactly closed from any scroll position.
- **Rules:** `src/styles/motion-sketch.css` (layer `motion`).

| Drawing | Part | Once, in view | On hover / focus |
|---|---|---|---|
| konfigurator | `links`, `rechts`, `oben`, `unten` | Scrubbed: the closed cabinet opens into its parts along the construction lines (finished state = exploded) | The parts close while the CTA next to it is hovered or focused (wrapper `[data-assemble]`) |
| montage | `bus`, `libelle` | The van pulls up forwards (its cab is on the left, so it comes from the right), then the bubble of the spirit level overshoots and settles | — |
| beratung | `zollstock` | The folding rule unfolds around its joint | — |
| entwurf | `bleistift` | The pencil travels along the red dimension line while the line is drawn | — |
| fertigung | `hobel` | The plane slides along the bench, then the shaving curls off (red pass) | — |
| pflege | `lappen` | The rag wipes twice | — |
| moebel | `tuer` | — | The open door swings to half closed (the same strokes, mirrored at the hinge, show no other position truthfully) |
| fenster | `fluegel` | — | The right casement opens |
| tueren | `blatt` | — | The leaf opens |
| boeden | `stab` | — | The red plank is drawn, then lifted |
| terrassen | `diele` | — | The lifted board is drawn, then laid into its gap |
| altbau | `gesims` | — | The cornice is drawn, then lifted off with its cap board |
| treppen | — | — | Handrail redraw only |

**Sketch → photo: the straight-edge wipe** (below the fold only; `SketchPhoto.astro`):
- `scripts/make-sketch-variants.mjs` creates a pixel-aligned pencil version of a photo with sharp: greyscale → edge convolution → invert/levels → espresso-on-cream tint.
- The pencil layer lies **on top** and is cut away from left to right under a red straight edge that travels with the cut. **Transforms only**, so the pinned scene runs on the compositor: a clipping wrapper (`.sketch-photo__cut`) moves by `translate: 100% 0` while the image inside moves by the exact opposite, so the drawing stands still and only its left border travels. Left of the edge is the photo, right of it the drawing: every stop is a picture. It replaces the crossfade of Phase 1, which showed a grey in-between and only finished as the figure left the middle of the screen.
- The edge (`--accent`, 2 px, overshooting the photo by the frame padding) draws itself in before it moves and retracts at the end.
- **No opacity** is animated, on either layer. Outside the motion gate the wrapper with the pencil layer and the edge are `display: none`, so the photo is all there is.
- **Timeline:** the element's own view timeline `--sp`, `contain 10%` → `contain 80%` (0–12 % the edge draws in, 12–88 % it crosses, 88–100 % it retracts). A stage that pins the figure passes its timeline in `--sp-timeline`. In a low, wide window (`(height < 40rem) and (orientation: landscape)`, a phone on its side) `contain` is only a few pixels long, so the wipe runs from `cover 25%` to `cover 60%` there.
- **Pinned scene on Home** ("Vom Entwurf zum Werkstück", the only one on the site): the section (`.stage`, view timeline `--stage`) is 180svh tall and its content sticks below the header, centred, while the edge crosses the figure. The figure has the stage to itself: up to 65svh tall, side by side with the text on the breakout width in landscape windows, always above the text in portrait ones. Only on `screen`, with `(min-height: 40rem)` and inside the motion gate; shorter windows (and 200 % zoom), print, reduced motion and Firefox get the plain section.

## 4. CSS architecture

- **Layer order:** `@layer astro.images, reset, tokens, base, layout, components, utilities, motion;` goes in an inline `<style>` at the very top of `<head>`. `astro.images` is Astro's responsive-image layer (`:where([data-astro-image]) { height: auto }` …); declared first it is the weakest layer. Left to Astro it would be declared last and its `height: auto` would beat every `block-size: 100%` a component puts on a `<Picture>` (found in the Phase 2 visual QA: the before/after stage and project cards collapsed to the intrinsic image height).
- **`@view-transition`** stays unlayered, inside `@media (prefers-reduced-motion: no-preference)`.
- **Files** in `src/styles/`:
  - `global.css` (imports)
  - `reset.css`
  - `tokens/{color,type,space,motion}.css`
  - `base.css`
  - `layout.css`
  - `components/{buttons,forms,gallery,mass,sketch,review}.css`
  - `utilities.css`
  - `motion.css`, `motion-sketch.css`
  - `print.css`
  - `configurator.css` (imports `components/{configurator,configurator-js}.css`): the wizard's own entry, imported by the two wizard pages only. Inside `global.css` it cost every other page 3.4 KB gz. The pages import it **after** their layout, because it refines rules of the same weight in `components/forms.css`.
- **Import order (load-bearing):** every layout (`BaseLayout`, `PageLayout`, `LegalLayout`) imports `../styles/global.css` as its **first** frontmatter import. Astro orders a page's CSS by cumulative import index, so a later import would let a component's `@layer components {}` block land first and demote that layer.
- **Lists without bullets:** use `.list-plain`, which keeps Safari's list semantics through `list-style-type: ''`, instead of `role="list"`, which html-validate rejects as redundant.
- **Global vs scoped:**
  - Global: anything shared or rendered by JS (buttons, form controls, Maßlinie, motion and view-transition rules).
  - Astro scoped `<style>` for component visuals, **wrapped in `@layer components {}`**.
  - Astro is configured with `scopedStyleStrategy: 'where'`.
- **Naming:**
  - BEM-lite blocks named after the file (`.project-card__img`).
  - Unprefixed layout primitives (`.stack`, `.cluster`).
  - State lives in ARIA or `data-*` attributes.
  - Private custom properties use `--_x`.
- **Avoid `@scope`.**
- **JS reading colours:** apply the token to an element and read `getComputedStyle(el).color`. The raw custom property returns the `light-dark()` string.

## 5. Components (`src/components/…`)

### Skip link and demo banner
- **SkipLink:** "Zum Inhalt springen" → `#main`. `scroll-padding-block-start: calc(var(--header-sticky-h) + var(--space-s))`.
- **DemoBanner:** `<aside aria-label="Hinweis">`, **not sticky**. Text: "Entwurf – nicht die offizielle Website", with a link to the live site.

### SiteHeader
- **Rows:** a utility row (2rem, desktop only: tagline, hours, phone) and a main row (4.5rem desktop, 3.5rem mobile).
- **Sticky:** `position: sticky; top: calc(-1 * var(--utility-h))`. The utility row scrolls away; the main row stays.
- **Wordmark:**
  - Phase 1: the cropped PNG wordmark as a CSS mask filled with `--wordmark`, plus a visually hidden "Schreinerei Schmidt" inside the link.
  - The tagline "Umweltbewusstes Holzhandwerk" sits **outside** the link as live text.
  - Later: an inline SVG once the owner supplies the vector logo.
- **Leistungen dropdown:**
  ```html
  <button class="nav__trigger" type="button" commandfor="menu-leistungen" command="toggle-popover" popovertarget="menu-leistungen">Leistungen</button>
  <div id="menu-leistungen" class="nav__panel" popover><ul role="list">…</ul></div>
  ```
  ```css
  .nav__trigger { anchor-name: --leistungen; }
  .nav__panel { position-anchor: --leistungen; position-area: block-end span-inline-end; position-try-fallbacks: flip-inline;
    inset: auto; margin: var(--space-2xs) 0 0; inline-size: min(36rem, 100vw - 2 * var(--gutter));
    border: var(--rule-strong); background: var(--surface); box-shadow: var(--shadow-paper);
    opacity: 0; translate: 0 -.25rem;
    transition: opacity var(--dur-2) var(--ease-out), translate var(--dur-2) var(--ease-out), display var(--dur-2) allow-discrete, overlay var(--dur-2) allow-discrete;
    &:popover-open { opacity: 1; translate: 0; @starting-style { opacity: 0; translate: 0 -.25rem; } } }
  @supports not (anchor-name: --a) { .nav__panel { inset: var(--header-sticky-h) var(--gutter) auto auto; } }
  ```
  - It is a disclosure, not an ARIA menu.
  - The current page link gets `aria-current="page"`.
- **Pencil underline:** nav links and the trigger carry a 2 px `--accent` line as `::after`. It draws from the left on hover and focus (`scale`, `--dur-2`, `--ease-out`) and leaves to the right. The current page shows it in full (base state). It replaces the `text-decoration` underline, so there is never a double line.
- **Phone CTA:** shows the number as text on desktop. Below 74rem it becomes a 44×44 icon with an `aria-label`.
- **Breakpoint:** the nav and the menu button switch on the **same** `@container header (inline-size >= 74rem)` rule, so a state with neither visible is impossible.

### NavSheet (mobile)
```html
<button class="menu-button" type="button" commandfor="site-menu" command="toggle-popover" popovertarget="site-menu"><svg aria-hidden="true">…</svg><span>Menü</span></button>
<div id="site-menu" class="nav-sheet" popover> <nav aria-label="Hauptmenü">…</nav> <a class="btn btn--primary" href="…/konfigurator/">Angebot konfigurieren</a>
  <button type="button" commandfor="site-menu" command="hide-popover" popovertarget="site-menu" popovertargetaction="hide">Menü schließen</button></div>
```
```css
.nav-sheet { position: fixed; inset: var(--header-sticky-h) 0 0; margin: 0; inline-size: 100%; border: 0; overscroll-behavior: contain; background: var(--surface); opacity: 0; translate: 0 -.75rem;
  transition: opacity var(--dur-2), translate var(--dur-2) var(--ease-out), display var(--dur-2) allow-discrete, overlay var(--dur-2) allow-discrete;
  &:popover-open { opacity: 1; translate: 0; @starting-style { opacity: 0; translate: 0 -.75rem; } }
  & li { transition: opacity var(--dur-2), translate var(--dur-2) var(--ease-out); transition-delay: calc(sibling-index() * 30ms); }
  &:popover-open li { @starting-style { opacity: 0; translate: 0 .5rem; } } }
html:has(#site-menu:popover-open) { overflow: hidden; }
```
- The sheet starts below the header, so the menu button stays visible.
- **List order:** **all links, including Kontakt**.
- **`nav-sheet.ts`** (0.4 KB):
  - Closes the sheet on `focusout` outside the sheet and the button (WCAG 2.4.11).
  - Closes it when the viewport reaches desktop width.

### Footer
- **Top:** the skyline sketch (optional).
- **Columns:** wordmark + tagline; `<address>` (NAP); hours `<dl>` ("Mo–Fr 7–17 Uhr", needs review); navigation in two columns.
- **Bottom row:** © · Impressum · Datenschutz.
- **Layout:** subgrid on desktop.

### Heroes
- **HomeHero / PageHero:** the LCP image gets `fetchpriority="high"` and `loading="eager"`, and is never hidden.
- **Headline Maßlinie (Home):** the accent phrase „Holz nach Maß“ is measured: a 1 px `--accent` dimension line with extension lines and 45° ticks sits above it (one pseudo-element of the `em`, painted with gradients, no extra markup). It draws once at load, from left to right (`--dur-4`, `--ease-pencil`, after `--dur-3` for the page transition), in every engine. The title's line height is 1.2 so the line clears the row above. The text itself is never hidden or moved.
- **Annotations:** the decorative Maßlinien over the photo draw when they come **into view** (`draw="scroll"`), not at load: at 1440 × 900 and on phones they sit below the fold, so the load version finished before anyone could see it.
- **PageHero contents:** h1 `.page-title` + Breadcrumbs + lead + optional media.

#### Video hero (optional, proposal 2026-10-19, not built)
A short workshop clip behind the home panorama, if the owner shoots one (docs/owner-checklist.md). It adds warmth that a still cannot: hands, shavings, oil soaking into oak. Stock footage is excluded (the old site's watermarked Adobe Stock clip, plan §0). Spec, so the budget below is testable:
- **Markup:** a `<video class="hero__video" muted loop playsinline disablepictureinpicture aria-hidden="true" preload="none">` inside `.hero__media`, layered under the Maßlinie annotations and over the `<picture>`. No `<source>` in the HTML: the `<picture>` stays the LCP element and the poster, and nothing competes with it.
- **Gate (JS, `src/lib/inline-scripts.mjs`, ≤ 0.4 KB gz):** after the window `load` event, only when `(min-width: 48em)`, `(prefers-reduced-motion: no-preference)` and `(prefers-reduced-data: no-preference)` all match, `navigator.connection?.saveData` is not set, and the hero is in the viewport; then set `src` and call `play()`. Otherwise the video element stays empty and the photo hero is the finished state. Without JS: the photo hero.
- **Pause:** a visible „Video anhalten / abspielen“ button (≥ 44 px, in the Schriftfeld corner) is required by WCAG 2.2.2 for motion longer than 5 s. The paused state is session state (`sessionStorage`, allowed by the storage rule). The clip has no audio track.
- **Clip:** 6–8 s seamless loop, 21:9 crop, 1280 px wide, 24 fps, a static camera; one take, no faces (consent). Encodes: AV1 in MP4 first, H.264 fallback chosen with `canPlayType`. Encoded with `ffmpeg` in a `scripts/` step, like the textures.
- **Budget:** one encode ≤ 900 KB; the home page after a full scroll on desktop ≤ 1.5 MB with the video (mobile unchanged at ≈ 600 KB, because the gate never loads it there); first load unchanged at ≈ 150–250 KB (nothing loads before `load`); LCP ≤ 2.0 s and Lighthouse Performance ≥ 95 must still hold in the audit build. `check-budgets.mjs` gets a `media` row for the home route when the clip lands.
- **Fallbacks:** Firefox and WebKit play it (no scroll-driven dependency). On `hero-open` the clip opens with the photo, because both sit inside the clipped `.hero__media`.


### Buttons
- The hard shadow makes a filled button a sheet of paper on a stack. **Hover** lifts the sheet (`translate: -0.125rem -0.125rem`, the shadow grows by the same amount), **active** sets it down (existing). `--dur-1`; only under NP and `(hover: hover)`. Buttons without a shadow don't move.

### Cards
- **ServiceCard:**
  - Structure: `<article>` → sketch → `h3` with a stretched `<a>`; the "Mehr erfahren" hint is `aria-hidden`.
  - **Focus:** `.service-card:has(a:focus-visible)` draws the ring.
  - **Hover / focus:** `--accent-tint` background; the red sketch pass redraws and the drawn thing works (door closes, sash opens, board drops in, §3 "Moving parts").
  - **Transition:** the sketch carries `.vt-media` with `--vt: hero-media-<service>`.
  - **Mobile:** the card container query switches it to a horizontal layout.
- **ProjectCard:**
  - Structure: `<article>` → link → `img.vt-media`, then `h3` + meta ("Möbel · 2024").
  - **Image:** `--vt: proj-<slug>`, dominant-colour background, `alt=""` (the title names it), 4:3 `object-fit: cover`.
  - **Hover / focus:** crop marks close in on the four corners of the photo (`.project-card__media::after`, eight gradient ticks in `--cream`, 1.25rem; `opacity` 0 → 1 and `scale` 1.06 → 1, `--dur-2`), as if the photo were trimmed. They replace the 1.03 zoom.

### Testimonials
- **Markup:** `<figure><blockquote><p>…</p></blockquote><figcaption><cite>…</cite>, Stadtteil · Leistung</figcaption></figure>` in a hairline grid with subgrid.
- **Stars:** where triggers exist, the five stars of the rating line appear one after the other (scale + opacity, 70 ms apart, once). "5,0" and the source text are always there.
- **Rating line:** "5,0" + SVG stars + visually hidden "von 5 Sternen" + "aus 115 Google-Bewertungen (Stand 30.09.2026)", linking to the Google profile.

### StatCounter
- **Technique:** `@property --n` (integer) behind `counter(n)` in `::after`; `motion.css` is authoritative.
- **Triggered tier only:** the figures count up once in 1.2 s and stop on the real number. The row triggers at its first pixel (`entry 0%`): any later and a waiting "0" would be visible.
- **Everywhere else the number is simply there.** No scrubbed version: a visitor who stops scrolling would read a wrong figure as a fact.
- **Markup:** `<span class="stat__value" style="--to:115; --digits:3"><span class="stat__num">115</span></span>`. The real number stays in the DOM (visually hidden while the counter shows).
- "5,0" stays static, because counters are integers only.

### ProcessSteps
- **Markup:** `<ol role="list">` with 5 `<li>`: number (`aria-hidden`), sketch, h3, p.
- **Desktop:** 5 columns with subgrid. The `ol` is the trigger: its Maßlinie (`::before`) draws in 1.2 s, and each step appears as the line reaches it (`sibling-index()` × 180 ms). Then the step's drawing goes to work (§3 "Moving parts").
- **Mobile:** a vertical line that follows the reader (scrubbed: a half line is a progress line; its tip stays at 70 % of the window height). It is drawn in pieces, one from each number to the next (`li::before`, each on its own view timeline), so it ends at the last number. Each step is its own trigger.
- **Fallback:** the full line, static.

### Faq
- Native `details`/`summary`, at least 44 px tall. Non-exclusive (job details use `name="jobs"` instead).
```css
.faq details::details-content { block-size: 0; overflow-y: clip; transition: block-size var(--dur-2) var(--ease-out), content-visibility var(--dur-2) allow-discrete; }
.faq details[open]::details-content { block-size: auto; }
@media (prefers-reduced-motion: no-preference) { :root { interpolate-size: allow-keywords; } }
```

### BeforeAfter (`before-after.ts`, 0.6 KB)
- **Markup:** `<figure class="ba" data-ba>` with a `.ba__stage` (`--pos:50%`) containing:
  - the after image and the before image;
  - a divider;
  - a visually hidden label "Vorher-Nachher-Vergleich, Anteil Vorher-Bild";
  - `<input type=range min=0 max=100 value=50 hidden>`.
- **Buttons:** a group "Vorher / Beide / Nachher" (`hidden` until JS runs).
- **Without JS:** the two images sit side by side, labelled.
- **With JS:**
  - JS adds `data-enhanced`, and the images stack.
  - `.ba__before { clip-path: inset(0 calc(100% - var(--pos)) 0 0) }`.
  - The range covers the stage, has a 44 px thumb and `touch-action: pan-y`.
  - JS keeps `aria-valuetext` current.
- **WCAG 2.5.7:** clicking the track jumps the divider there; keys and the three buttons also work.
- **Motion (CSS only):**
  - The three buttons and the arrow keys slide the divider (`clip-path` and `inset-inline-start`, `--dur-3`, `--ease-out`). While the range is `:active` (dragging) there is no transition, so the divider sticks to the pointer.
  - **Hint:** once, when the comparison comes into view (triggered tier only), the divider sways from 50 % to 58 %, 44 % and back in 1.4 s, to show that it can be dragged. It stops as soon as the range is focused or pressed.

### Gallery and Lightbox (`lightbox.ts`, ~2 KB)
- **Without JS:** thumbnails are `<a href="full" data-lightbox>`.
- **Dialog:** `<dialog id="lightbox" closedby="any" aria-label="Bildansicht">` containing `img`, `figcaption`, an "Bild 3 von 8" counter (`aria-live`), and buttons with `command="--prev"`, `command="--next"` and `command="close"` (`autofocus`).
- **Opening:**
  1. `preventDefault` on the thumbnail link.
  2. Set `src`/`alt` and `await img.decode()`.
  3. Give the thumbnail `view-transition-name: lightbox-img`.
  4. `startViewTransition(() => { move the name to the dialog image; dialog.showModal() })`.
  5. Clear the names on `finished`.
  6. Closing reverses this.
- **Keys:** ArrowLeft and ArrowRight move between images.
- **Safari** (no `closedby`): `e.target === dialog` closes the dialog.
- **Scroll lock:** `html:has(dialog:modal) { overflow: hidden }`.

### CtaBand
- **Layout:** `section.band--ink` (`color-scheme: dark`) with h2, a Maßlinie that draws on view, a configurator button, a `tel:` link and hours.

### Forms (global CSS; `src/components/forms/*`; `scripts/forms/enhance.ts`)
- **Labels:** visible `<label>` above the field; "(Pflichtfeld)" as text.
- **Inputs:**
  - `font-size: max(1rem, var(--step-0))`, at least 2.75rem tall.
  - `--line-strong` border.
  - Focus: `outline: 3px solid var(--focus)`.
- **Errors:**
  - `:user-invalid` → 2 px `--error` border plus an icon.
  - `.field:has(:user-invalid) .field__error { display: block }`.
  - JS wires `aria-describedby` and `aria-invalid`, adds an error summary (`role="alert"`, focused), and sets `novalidate`.
- **Textarea:** `field-sizing: content; min-block-size: 6lh; max-block-size: 20lh`.
- **Select:** inside `@supports (appearance: base-select)`, `.select, .select::picker(select) { appearance: base-select }`.
- **Checkboxes and radios:** `accent-color: var(--accent-fill)`, 1.25rem.

### ThemeToggle (`theme-toggle.ts`, 0.7 KB)
- **Control:** a 44×44 button opens an anchored popover with 3 radios: "Wie System" / "Hell" / "Werkstatt bei Nacht".
- **Storage:** `localStorage['ss-theme']` is written **only after the user picks**; "Wie System" deletes the key.
- **Switching:** runs inside `startViewTransition` unless reduced motion is on.
- **No-JS:** `@media (scripting: none)` hides the control.
- **Meta tags:** `<meta name="color-scheme" content="light dark">`; two `theme-color` metas, #FFFBF5 and #160D07.

### Other components
- **Breadcrumbs:** `<nav aria-label="Brotkrumen"><ol>`. The last item has `aria-current="page"`. Separators use `content: "/" / ""`.
- **Schriftfeld:** a drawing title block, rendered as a `<dl>` figcaption (Projekt | Ort | Jahr | Holz).
- **Picture:** AVIF + WebP; widths 400/800/1200/1600/2000; art direction (hero 4:5 on mobile, 21:9 on desktop); dominant-colour background.
- **Also:** RatingBadge, Jahresringe, FilterBar, InPageNav (`scroll-target-group: auto` + `:target-current`, Chrome only), JobCard, FactList, StaticMap (static AVIF linking to OSM, "© OpenStreetMap-Mitwirkende"), SpeculationRules, Head.

## 6. Motion

### Principles
1. Motion explains relationships.
2. UI feedback is fast; drawings move at "pencil pace".
3. Animate compositor-only properties first.
4. Nothing loops, and nothing autoplays for more than 5 s.
5. Scrub pictures, trigger content (§0.9). Every resting position is presentable: no half-faded text, no wrong figure, no half-drawn line.
6. With reduced motion: no navigation transitions, no scroll-linked motion, static counters, instant `details`.

### Tokens
```css
--dur-1: 120ms; --dur-2: 220ms; --dur-3: 380ms; --dur-4: 900ms;
--ease-out: linear(0, 0.294 8.333%, 0.518 16.67%, 0.684 25%, 0.802 33.33%, 0.884 41.67%, 0.938 50%, 0.970 58.33%, 0.988 66.67%, 0.996 75%, 0.999 83.33%, 1);
--ease-in-out: linear(0, 0.019 16.67%, 0.062 25%, 0.148 33.33%, 0.289 41.67%, 0.5 50%, 0.711 58.33%, 0.852 66.67%, 0.938 75%, 0.981 83.33%, 1);
--ease-spring: linear(0, 0.072 4%, 0.232 8%, 0.420 12%, 0.598 16%, 0.748 20%, 0.886 25%, 0.972 30%, 1.018 35%, 1.036 40%, 1.036 47%, 1.022 55%, 1.007 65%, 0.999 78%, 1);
--ease-pencil: linear(0, 0.086 12.5%, 0.194 25%, 0.336 37.5%, 0.5 50%, 0.664 62.5%, 0.806 75%, 0.914 87.5%, 1);
```

### Engine tiers
All inside NP (`prefers-reduced-motion: no-preference`).

| Tier | Gate | Engines (December 2026) | What runs |
|---|---|---|---|
| **Triggered** | `@supports (animation-trigger: --t play-once) and (timeline-trigger: --t view() entry min(1%, 1px)) and (corner: 0)` | Chrome, Edge 160+ | Content: time-based, once, always finishes |
| **Scrubbed fallback** | `@supports (animation-timeline: view()) and (not (…))` with the whole condition above negated | Safari 26+, Firefox 159+, Chrome and Edge 115–159 | The same keyframes on a **short** range that ends in the lowest seventh of the viewport (`entry 0% cover 14%`), so text is solid where it is read. Counters, stars and the before/after hint are left out. |
| **Scenes** | `@supports (animation-timeline: view())` | All of the above | Scrubbed pictures: hero frame, header, wipe, cabinet, rings |
| **None** | — | Older versions | Finished state |

The triggered gate asks for **both halves** of a trigger: an engine that attached the animation but never fired it would leave content hidden. **`corner` is not used on the site.** It shipped with Chrome 160 and keeps older versions out of the gate, because triggers crash Chrome 146–158 (§10). `tests/e2e/motion-tiers.spec.ts` checks in the built CSS that the two content gates exclude each other.

```css
/* Triggered: the item is its own trigger. */
.reveal > * {
  timeline-trigger: --reveal view() entry min(20%, 3.5rem) exit 100%;
  trigger-scope: --reveal;
  animation-name: fade-up;
  animation-duration: var(--dur-3);
  animation-timing-function: var(--ease-out);
  animation-delay: calc(mod(sibling-index() - 1, var(--cols, 3)) * 70ms);
  animation-fill-mode: both;
  animation-trigger: --reveal play-once;
}
```
- **Start:** a fifth of the card, but at most 3.5rem of it (a 28rem service card must not stay blank while a hand's breadth is in view). Sketches start at `entry 35%`, Maßlinien at `entry 100%` (they are hairlines) including their extension lines, counters at `entry 0%`.
- **Where:** `.reveal` sits on grids of cards only (services, process steps, claims, Referenzen, project grids, testimonials, values), never on running text, headings or a whole section.
- **Sketches inside a revealed card** wait for their card: `--sketch-delay` (`@property`, `<time>`, inherited, initial `0ms`) is set on the card to the card's own delay, and every draw-on and part animation adds it to its delay. It has to be registered: unregistered, `sibling-index()` would be evaluated on the path that uses it.
- **Names:** triggers `--reveal`, `--sketch`, `--mass`, `--process`, `--stats`; view timelines `--sketch`, `--mass`, `--sp`, `--stage`, `--m1` … `--m8`; registered properties `--n`, `--sketch-delay`, `--open`, `--rings-at`, `--rings-next`. Component triggers: `--ba-hint`, `--stars`, `--badge-stars`. A trigger or timeline that repeats on the page is scoped with `trigger-scope` on the element that defines it.
- **Pending items** are paused on their first keyframe. A page that doesn't scroll still fires its triggers; content that was jumped over plays when it is scrolled to; print and reduced motion switch the animation off.
- **Never pending:** the LCP image, and the first row of a grid that can hold it (the first three cards on `/referenzen/`).
- **Keyboard:** a card with the focus is solid. Links in `.reveal` cards carry `scroll-margin-block-end: 4rem`, more than the 3.5rem that start a card, so focusing a link scrolls its card past the trigger. In the scrubbed fallback the card that holds the focus drops its animation. **Never** put `scroll-padding-block-end` on the page for this: view timelines subtract it from the window, so every trigger and scene would move.
- **Referenzen filter:** a card that comes back from `display: none` would start pending inside the view transition. `referenzen-filter.ts` therefore removes `.reveal` from the list on the first `change`, and a list that is already filtered (`?kategorie=…`, or without JS) takes no part in the reveal (CSS in `FilterBar.astro`).

### Catalogue
"NP" = `@media (prefers-reduced-motion: no-preference)`.

| Animation | Technique | Gate | Fallback |
|---|---|---|---|
| Page transition (forward/back/lateral) | Cross-document view transitions + types | NP | Instant (older engines) |
| Persistent header | `site-header` (group not animated, `z-index: 100`) | same | — |
| Title swap | `page-title`, class `title`, natural-size snapshots | same | — |
| Card → detail morph | `proj-<slug>`, `hero-media-<slug>`, class `media` | same | Crossfade |
| Lightbox | Same-document VT + dialog | JS: VT supported and reduce does not match | `@starting-style` fade |
| Referenzen filter | Same-document VT, `match-element`, class `card` | JS gate | Instant `:has()` filter |
| Theme switch | Same-document VT, root crossfade | JS gate | Instant |
| Section reveals | Triggered; opacity + translate | Triggered / scrubbed fallback | Visible |
| Grid stagger | `animation-delay` by `mod(sibling-index() - 1, var(--cols))` | Triggered | No stagger |
| Hero inset → full-bleed | `scroll(root)`; clip-path | NP + `@supports` | Framed |
| Headline Maßlinie | Time-based, 900 ms, once at load | NP | Static |
| Hero annotations, CTA Maßlinie | Triggered draw, in view | Triggered / scrubbed fallback | Static |
| Sketch draw-on | Triggered, stroke by stroke (§3) | Triggered / scrubbed fallback | Finished drawing |
| Service sketch at work | Hover/focus: red pass redraws + part transition (§3) | NP + `(hover: hover)` or focus | Finished drawing |
| Process sketches, Montagebus | Triggered part keyframes after the draw (§3) | Triggered / scrubbed fallback | Finished drawing |
| Straight-edge wipe (sketch → photo) | `view()`: counter-moving `translate` + edge; pinned on Home (§3) | Scenes | Photo |
| Opening cabinet | `view()`: part `translate`; closes on CTA hover/focus (§3) | Scenes | Exploded drawing |
| Counters | `@property` + trigger, 1.2 s | Triggered only | Static number |
| Rating stars | Triggered, 70 ms apart | Triggered only | All stars |
| Header condense | `scroll(root)`: wordmark scale .85; hairline colour (`header-rule`) | NP + `@supports` | Condensed |
| Process Maßlinie | Scale only (the draw reads as drawing; opacity would double it). Desktop: triggered; mobile: `view()` | Triggered / Scenes | Full line |
| Jahresringe | Growth: `timeline-scope` + per-milestone view timelines (§8 Über uns) | Scenes + `@supports (timeline-scope: --a)` | All rings |
| Before/after | Transition on buttons and keys; one-time hint | NP; hint: Triggered only | Instant |
| Project card crop marks | Transition of `opacity` + `scale` | `(hover: hover)` or focus; the scale: NP | Marks fade in |
| Nav pencil underline, button lift | Transition of `scale` / `translate` + shadow | NP (+ `(hover: hover)`) | Instant / none |
| Configurator tick | `clip-path` from left to right, `--dur-2`, when an option is checked | NP | Instant |
| Popovers | `@starting-style` + `allow-discrete` | Fade: `@supports` only; drop-in `translate`: NP | Instant |
| Details | `::details-content` + `interpolate-size` | NP | Instant |

**Hard rules:**
- No `opacity: 0` or other start state in base styles. **Two exceptions**, neither of them content: closed popovers (`:not(:popover-open)`, which are `display: none` anyway) carry `opacity: 0` for the reduce-safe fade, gated by `@supports (transition-behavior: allow-discrete)`; the crop marks of a project card are hover decoration and rest at `opacity: 0`.
- **Use longhands** for scroll-driven and triggered animations (`animation-name`, `-duration`, `-timing-function`, `-fill-mode`, then `animation-timeline` or `animation-trigger`). Astro's lightningcss folds a following `animation-timeline` into the `animation` shorthand, where it is reset-only, so browsers drop it (found in Phase 1). It also moves the shorthand behind `animation-trigger`, which the shorthand resets.
- **A hover replay is appended** to the animation list (§3 "Draw-on"), never swapped in.
- Allowed non-compositor exceptions: `stroke-dashoffset` (small SVGs), `clip-path` (hero frame; before/after on a click, a key press or its hint; the 36 px configurator tick), `inset-inline-start` of the before/after divider, counters, details `block-size`, the header hairline `border-block-end-color`, and on small SVGs the opening cabinet (`--open`, one registered number for its four parts) and the Jahresringe (`visibility` of a year before it grows, `stroke` and `stroke-width` of a milestone ring).
- **Under reduced motion** only colour/opacity fades ≤ `--dur-2` may run (popover fade, chip and in-page-nav colours); `tests/e2e/motion-reduced.spec.ts` enforces this on every page type.
- **View-transition exits and entries:** a named element with no counterpart on the other page (`::view-transition-old/new(*.media|*.title):only-child`) uses the root's direction keyframes, so it leaves and arrives with its page instead of fading in place.

### Cross-document view transitions
**Name registry:** `src/lib/vt.ts` provides `vt(Astro.locals, 'proj', slug)`.
- It keeps a per-page `Set` and **throws on duplicates**.
- Names are ASCII only (umlauts transliterated), never `none`/`auto`/`match-element`.
- **Names:** `site-header`; `page-title` (inner pages only); `hero-media-<service>`; `proj-<slug>`.
- **Avoiding duplicates:**
  - "Weitere Projekte" never includes the current project.
  - The home hero never shares a name with a featured card.
  - Before/after images get no names.

```css
@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto; } }
@layer motion {
  .site-header { view-transition-name: site-header; }
  .page-title  { view-transition-name: page-title; view-transition-class: title; }
  .vt-media    { view-transition-name: var(--vt, none); view-transition-class: media; }
  .is-filtering .vt-media { view-transition-name: none; }
  .is-filtering > .gallery__item { view-transition-name: match-element; view-transition-class: card; }
  @media (prefers-reduced-motion: no-preference) {
    ::view-transition-group(site-header) { animation: none; z-index: 100; }
    ::view-transition-old(site-header) { display: none; }
    ::view-transition-new(site-header) { animation: none; }
    ::view-transition-group(*.media) { animation-duration: var(--dur-3); animation-timing-function: var(--ease-out); z-index: 50; }
    ::view-transition-old(*.media), ::view-transition-new(*.media) { block-size: 100%; object-fit: cover; }
    ::view-transition-old(*.title), ::view-transition-new(*.title) { inline-size: auto; block-size: auto; }
    html:active-view-transition-type(forward) { &::view-transition-old(root) { animation: var(--dur-2) var(--ease-out) both vt-out-start; }
                                                &::view-transition-new(root) { animation: var(--dur-3) var(--ease-out) both vt-in-end; } }
    html:active-view-transition-type(back)    { /* mirrored */ }
    html:active-view-transition-type(lateral) { &::view-transition-new(root) { animation: var(--dur-3) var(--ease-out) both vt-rise-in; } }
  }
  @keyframes vt-out-start { to { opacity: 0; translate: -2rem 0; } }  @keyframes vt-in-end { from { opacity: 0; translate: 2rem 0; } }
  @keyframes vt-rise-in { from { opacity: 0; translate: 0 .75rem; } }
}
```

**Direction types:** an inline head script, part of `src/lib/inline-scripts.mjs` (CSP-hashed, base path baked in, **no `define:vars`**). It compares the URL path depth (relative to the base) of `navigation.activation.from` and `entry`: deeper = `forward`, shallower = `back`, equal = `lateral`, reload = none.
- In `pageswap`, add the type with `e.viewTransition.types.add(t)`.
- In `pagereveal`, set the type the same way. If the hero `img.vt-media[data-hero]` hasn't finished loading, set its `--vt` to `none`.
- Also add `<link rel="expect" href="#main" blocking="render">`.

### Scroll-driven patterns
```css
@media (prefers-reduced-motion: no-preference) { @supports (animation-timeline: scroll()) {
  /* Longhands, never the shorthand (hard rules above). */
  .hero__media, .site-header .wordmark { animation-timing-function: linear; animation-fill-mode: both; animation-timeline: scroll(root); }
  .hero__media { animation-name: hero-open; animation-range: 0 50svh; }
  .site-header .wordmark { animation-name: shrink; animation-range: 0 6rem; transform-origin: left center; }
}}
.hero__media { clip-path: inset(0 max(var(--gutter), (100% - var(--content)) / 2)); }
@keyframes hero-open { to { clip-path: inset(0 0); } }
@keyframes shrink { to { scale: .85; } }
/* Reveals are triggered since 2026-12-26, see "Engine tiers". */
```

### Referenzen filter (`referenzen-filter.ts`, ~1 KB)
- **Markup:** a radio fieldset (`name="kategorie"`, with counts), a `role="status"` line, and `ul.gallery > li.gallery__item[data-cat~=…]`.
- **CSS:** `.refs:has(input[value="X"]:checked) .gallery__item:not([data-cat~="X"]) { display: none; }` for each category: moebel, boeden, treppen, fenster-tueren, altbau, terrassen.
- **JS on `change`:**
  1. Revert to the previous radio.
  2. Add `.is-filtering`.
  3. `startViewTransition(() => next.checked = true)`.
  4. Remove `.is-filtering` on finish. If a transition is already running, call `skipTransition()`.
- **URL:** `?kategorie=` is read by a tiny inline script right after the fieldset.

### JS budget (minified, before gzip)

| Script | Size |
|---|---|
| Head inline | ~1 KB |
| Nav | 0.4 KB |
| Theme | 0.7 KB |
| Invoker fallback | 0.4 KB |
| Before/after | 0.6 KB |
| Lightbox | 2 KB |
| Filter | 1 KB |
| Forms | 2.2 KB (accepted in the Phase 2 review; per-field messages are rendered at build time) |

## 7. Loading

**Speculation rules** (part of `inline-scripts.mjs`):
- **Prerender** (`moderate`): every `${base}*` link, except `${base}konfigurator/*`, `${base}*/danke/`, `[data-no-prerender]`, `[download]` and `[target=_blank]`.
- **Prefetch** (`moderate`): `${base}konfigurator/*`.

**Rendering and images:**
- `content-visibility: auto` + `contain-intrinsic-size: auto <estimate>` on below-the-fold home sections (6–12), Referenzen cards, Datenschutz sections and Jahresringe. **Never** above the fold.
- **LCP image:** `fetchpriority="high" loading="eager"`.
- **Other images:** `loading="lazy" decoding="async" sizes="auto, (min-width: 64em) 33vw, 100vw"`.
- No preloaders and no fade-ins of content.
- `build.inlineStylesheets: 'always'`.

**Homepage budget:**

| Item | Size |
|---|---|
| HTML | ~12 KB gz |
| CSS | ~8 KB gz |
| JS | ~2 KB gz |
| Fonts | 76 KB |
| Hero image (AVIF) | 45 KB mobile / 110 KB desktop |
| **First load** | **≈ 150–210 KB** |
| Full scroll | ≈ 500 KB |

**Document size:** all CSS is inline, so HTML + CSS decide how soon the page and its LCP image start. Keep the gzipped Home document below about **43,000 bytes** (it is 42,000). The first two network round trips carry 30 TCP segments, about 43,800 bytes with the response headers. When the motion work briefly took the document past that, the LCP rose from 1.88 s to 2.03 s, over the 2.0 s target (Lighthouse, mobile, audit build, 2026-12-26).

## 8. Page compositions

### Home
1. Demo banner and header.
2. **Hero:**
   - Eyebrow: "Meisterbetrieb in Mannheim · seit 2010".
   - h1: "Ihr Schreinermeister für *Holz nach Maß* in Mannheim" (the old slogan "Ihr Experte für *umwelt­bewusstes* Holzhandwerk" stays in `home.yaml` as `legacyH1` until the owner decides, docs/owner-checklist.md).
   - Lead.
   - CTAs: "In 3 Minuten zum Angebot" / "Referenzen ansehen".
   - RatingBadge.
   - The h1 accent carries the headline Maßlinie (§5 Heroes).
   - Panoramic photo, framed and opening on scroll, with Maßlinie annotations and a Schriftfeld caption. The annotations keep the light theme's colours in both themes (`color-scheme: light`): the photo doesn't change, and the pale red of the dark theme disappears on wood.
   - Mobile: 4:5 crop with stacked CTAs.
3. **Stats:** years since 2010 (computed), 115 reviews, 5,0 (static). Counters.
4. **Leistungen:** 7 ServiceCards in a hairline grid (4+3 on desktop, 2 on tablet, horizontal on mobile), with draw-on and stagger.
5. **"Vom Entwurf zum Werkstück":** a large SketchPhoto, 7/5 split; the site's one pinned scene (§3 "Sketch → photo").
6. **Ablauf:** ProcessSteps.
7. **Referenzen:** 3 ProjectCards plus the front-door BeforeAfter.
8. **"Holz mit Herkunft":** sand panel on graph paper. Specific, verifiable claims only.
9. **Testimonials.**
10. **Configurator teaser:** the cabinet draws itself closed and opens into its parts; it closes again while the button is hovered or focused. "In 3 Minuten zu Ihrem individuellen Angebot".
11. **Careers teaser:** the Montagebus drives in, 4-Tage-Woche.
12. **CtaBand and footer.**

### Other pages
- **Leistungen:** PageHero, 7 larger ServiceCards, compact Ablauf, sustainability teaser, general FAQ, CtaBand.
- **Service detail:**
  - Breadcrumbs.
  - PageHero split: SketchPhoto above the fold with the photo visible immediately, `hero-media-<slug>`.
  - InPageNav: sticky sidebar on desktop, chips on mobile.
  - Type cards (Böden: 6 types, subgrid 3/2/1, pattern sketches, spec `<dl>`; Landhausdielen plank diagram "bis 5 m × 60 cm").
  - Holz & Oberflächen, ProcessSteps, 3 related ProjectCards, FAQ.
  - CtaBand → `/konfigurator/<typ>/`.
- **Referenzen:** PageHero with count, FilterBar + status line, gallery (`display:grid; display:grid-lanes;`, 3/2/1 columns, reveal stagger), CtaBand.
- **Projekt detail:**
  - Breadcrumbs.
  - h1 + summary + FactList, breakout hero image (`proj-<slug>`).
  - Ausgangslage / Lösung / Ergebnis, with a Fraunces pull quote.
  - Gallery + Lightbox, optional BeforeAfter and testimonial.
  - Previous/next (lateral transition), "Weitere Projekte" (3, excluding the current one), CtaBand.
- **Über uns:**
  - PageHero with Ulf's portrait (sketch over photo).
  - 4 values with sketches; full-bleed team photo (needs consent).
  - Jahresringe: sticky rings on the left, an `<ol>` of `<time>` milestones on the right; on mobile, small rings above the list.
    - **Growth (scene):** the tree grows with the reader. The rings of the years up to and including a milestone are one group and grow (from the inside out, one after the other; in engines without math in `animation-range`, §10, all at once) on the view timeline of that milestone, as it crosses a line at 68 % of the window height; the milestone's own ring, the last of the group, turns red. Only the pith is there at the start. The years are nested in the SVG and each has two scales that cancel; taking one away puts the year on the ring before it (`src/lib/rings.ts`), so every scroll position shows whole rings.
    - Below 48rem the rings are not sticky and leave the screen before the list arrives, so there all rings grow on the figure's own timeline and are complete by `cover 45%`.
  - Stats, careers teaser, CTA.
- **Karriere:**
  - PageHero and benefits grid.
  - JobCards (`details name="jobs"`).
  - Application form: base-select dropdown, `field-sizing` textarea, CV upload (production only), privacy note.
  - FAQ.
- **Konfigurator shell:**
  - Breadcrumbs + compact PageHero with a 3-step Maßlinie.
  - `<section class="configurator graph-paper">`: viewport 7 / wizard 5 columns on desktop; on mobile, a 4:3 viewport above the wizard.
  - A reserved `aspect-ratio` poster sketch.
  - Prefetch only (never prerendered).
- **Kontakt:**
  - PageHero and quick actions (Anrufen, E-Mail, Route).
  - Desktop: address, hours and static map in one column; short form in the other.
  - Mobile order: actions → form → address → map.
- **Legal pages:** prose at 65ch, `hyphens: auto`; Datenschutz gets a TOC with scroll-spy (PE).
- **404:**
  - h1 "Hier fehlt ein Brett."
  - The shelf sketch draws itself.
  - 4 section links.
  - Asset paths must include the base path.

## 9. Browser-support quick matrix (Chrome 155 / Safari 27 / Firefox 157)
The three rows on motion were checked again on 2026-12-26 with Chrome 146–161 and Firefox 162.


| Feature | Support |
|---|---|
| Cross-document VT | Chrome, Safari 18.2+, Firefox (162 yes, 157 no) → instant |
| Scroll-driven animations | Chrome 115+, Safari 26+, Firefox 159+; older → finished state |
| Scroll-triggered animations (`animation-trigger`, `timeline-trigger`, `trigger-scope`) | Chrome, Edge 146+; used from 160 on (§10 "Triggers crash Chrome 146–158"); every other engine → short scrubbed fallback |
| `appearance: base-select` | Chrome, Safari 27; Firefox → styled native select |
| `dialog closedby` | Chrome, Firefox; Safari → JS backdrop click |
| `interpolate-size` | Chrome only |
| `display: grid-lanes` | Safari 26.4+ only → uniform 4:3 grid |
| `scroll-target-group` | Chrome only |
| Speculation rules | Chrome only |
| Invoker commands | Chrome 135, Safari 26.2, Firefox 144; older Safari → `popovertarget` / tiny JS fallback for dialogs |
| `text-wrap: pretty` | Chrome, Safari |
| `hyphenate-limit-chars` | Chrome, Firefox; Safari → `-webkit-hyphenate-limit-*` |

**Testing:**
- Engines without scroll-driven animations are the "everything visible without the fancy layers" reference. Since Firefox 159 no engine in CI is one, so Chromium plays it with the gates closed (`tests/e2e/motion-reduced.spec.ts`, "older engines").
- Playwright `emulateMedia` covers reducedMotion, colorScheme and forcedColors.

## 10. Risks
- **Duplicate VT names:** the registry throws. Slugs must be valid custom-idents.
- **`@supports` gating mistakes:**
  - A hidden start state outside keyframes.
  - `animation` written after `animation-timeline`.
  - Math (`calc()`, `min()`) in `animation-range` (unsupported in Safari 26, which falls back to the full range). Write plain ranges first and put the math behind `@supports (animation-range-start: entry calc(1rem + 1%))`. A plain declaration in front of it is no fallback when the math holds a `var()`: it only turns invalid at computed-value time (`Jahresringe.astro`).
  - A trigger without its negated twin (§6 "Engine tiers"): Safari would lose the effect, or Chrome would run both.
- **Triggers crash Chrome 146–158** (found by CI on 2026-12-26; the tab dies with "Aw, Snap!"). It takes an animation that waits for a trigger, inside a size container whose query flips between two layout passes of one frame: Chrome resolves the style twice and then looks for a trigger that is gone. The grid of `.section` causes such flips at window widths just above a container breakpoint; Home crashed at 1024–1036 px and 1092–1104 px.
  - Tested with the official builds of every version from 146 to 161: 146–158 and early 159 crash, 159.0.8154.59 and later do not. Hence `(corner: 0)` in the gate, and no trigger outside it.
  - Chromium fixed the same crash for `@starting-style` (bug 579050373). Before changing the gate, load the pages in the oldest Chrome it lets in, at every width.
- **Inherited properties in nested animations** need an explicit end keyframe. The tree rings are nested groups that animate `visibility`; returning to the inherited value left most of them hidden in Firefox 162, which keeps the value from when the parent was still hidden.
- **Pinned scene:** content taller than the stage would be cut off. Hence the `min-height` gate, and the stage may never be taller than `100svh` minus the header.
- **Focus obscured by the sticky header:** `scroll-padding-block-start` + a constant sticky height. The demo banner is not sticky, and the nav sheet closes on `focusout`.
- **LCP:** never animate the hero photo's opacity. Fraunces uses `optional`.
- **Dotted base path:** every link goes through `url()`; use `trailingSlash: 'always'`.
