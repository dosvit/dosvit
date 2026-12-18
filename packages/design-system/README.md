# @dosvit/design-system

One visual language for both Nuxt hosts and all 24 feature packages.

## Layers

| File             | Contains                                                                |
| ---------------- | ----------------------------------------------------------------------- |
| `tokens.css`     | Primitive ramps, semantic tokens, 8 municipality themes, high contrast   |
| `base.css`       | Document defaults, focus treatment, statutory text scaling               |
| `primitives.css` | The shared component vocabulary (`.dv-*`), as global classes             |
| `index.css`      | Entry point; import order matters                                        |

Both hosts import `@dosvit/design-system/index.css` and map the tokens onto
their own control names (`@theme inline` for shadcn on public, `--ui-*` on
admin). Nothing else may redeclare a token.

## Why the primitives are global

Vue's `scoped` attribute only rewrites selectors declared inside a component.
A feature can therefore apply `.dv-card` to its markup and still add scoped
rules for genuinely feature-specific detail, without a build-time dependency
on this package.

## Vocabulary

**Page frame** — `.dv-page` (`.is-narrow`, `.is-wide` for the administration
column), `.dv-band` (`.is-sunken`, `.is-inverse`, `.is-tight`),
`.dv-band__inner`, `.dv-stack` (`.is-tight`, `.is-cozy`).

**Headings** — `.dv-page-header`, `.dv-section-header`, `.dv-masthead`
(the two-column banner that opens a public section; `__copy` / `__eyebrow` /
`__title` / `__lead` / `__aside`), `.dv-eyebrow`, `.dv-state`,
`.dv-breadcrumbs`, `.dv-meta`.

**Surfaces** — `.dv-card` (+ `__media`, `__body`, `__meta`, `__title`,
`__text`, `__footer`), `.dv-card-link`, `.dv-feature` (inverse lead story),
`.dv-list`, `.dv-table`, `.dv-metric`, `.dv-definition`.

**Navigation** — `.dv-hero` (+ `__media`, `__scrim`, `__identity`, `__panel`,
`__strip`), `.dv-tiles` / `.dv-tile`, `.dv-link-grid`, `.dv-logo-wall`,
`.dv-pagination`.

**Layout** — `.dv-grid` (`.is-wide`, `.is-dense`), `.dv-layout`
(`.is-rail-start`) for an article beside a sidebar, `.dv-layout-rail` for a
filter rail beside a result list, `.dv-rail`, `.dv-gallery`.

**Controls** — `.dv-btn` (`.is-primary`, `.is-danger`, `.is-ghost`,
`.is-small`, `.is-large`, `.is-block`), `.dv-action`, `.dv-actions`
(`.is-end`, `.is-between`), `.dv-segmented`, `.dv-stepper`, `.dv-toolbar`,
`.dv-filter-bar`, `.dv-form` (`.is-tight`, `.is-split`, `__wide`),
`.dv-field` / `.dv-label` / `.dv-input` / `.dv-select` / `.dv-textarea`,
`.dv-dropzone`, `.dv-file-list` / `.dv-file`.

**Content** — `.dv-chip` (`.is-tinted` reads `--dv-chip-color`), `.dv-tag`,
`.dv-prose`, `.dv-notice`, `.dv-empty`, `.dv-skeleton`, `.dv-skeleton-stack`
(row height from `--dv-skeleton-row`).

## Rules a feature must follow

1. **No raw colour.** Read semantic tokens (`--dv-*`). Never a hexadecimal
   literal, never a `--dosvit-x, #fff` fallback — the fallback silently
   defeats theming. `tooling/design-tokens.test.ts` enforces this across every
   component `<style>` block; it was written after a sweep found 1100 raw
   colours in 298 near-duplicate values, six of them brand reds.
2. **No private type scale.** Use `--dv-text-*` and the semantic title roles.
   A feature heading that is three times the size of every other heading on
   the page is the single most common way this codebase drifts.
3. **Compose pages from bands, not page frames.** Stacking `.dv-page` blocks
   doubles their top/bottom padding at every seam. A composed page is a stack
   of `.dv-band`s alternating plain and `.is-sunken`; the composing page owns
   the alternation, contributions never pick their own tone.
4. **Restate ink on inverse surfaces.** `base.css` colours `h1`–`h6` with
   `--dv-text-strong`, which beats an inherited white. Any dark panel must set
   heading colour explicitly — `.dv-feature` and `.dv-band.is-inverse` already
   do. This caused a real unreadable-headline defect on `/news`.
5. **Editor-supplied colour is a rule, not a fill.** Municipality dictionaries
   contain arbitrary hues. Use them as a left border or via `.dv-chip.is-tinted`
   so text contrast cannot depend on a value nobody reviewed.

## Converting a legacy public page

The pattern, applied to `/news`, `/documents`, `/calendar` and `/links`:

| Bespoke                                          | Replacement                              |
| ------------------------------------------------ | ---------------------------------------- |
| `width: min(var(--dosvit-content-width) …)` wrapper | `<main class="dv-page">`               |
| hand-built hero with `font-size: clamp(3rem, 8vw, 6.4rem)` | `.dv-page-header` + `__eyebrow` / `__title` / `__lead` |
| hand-built filter `<form>`                        | `.dv-filter-bar` + `.dv-field` / `.dv-input` / `.dv-select` |
| hand-built result card                            | `.dv-card` + `.dv-card-link` inside `.dv-grid` |
| hand-built row list                               | `.dv-list` + `.dv-list__row`             |
| `<section class="x-empty">` with a glyph `<b>`    | `.dv-empty` + `__icon` / `__title` / `__text` |
| hand-built prev/next nav                          | `.dv-pagination` + `.dv-btn`             |
| category `<span>` with `::before` colour dot      | `.dv-chip.is-tinted` + `--dv-chip-color` |
| hand-built section banner (`__hero`)              | `.dv-masthead` + `__copy` / `__eyebrow` / `__title` / `__lead` / `__aside` |
| private two-column `__layout` grid                | `.dv-layout` (`.is-rail-start` when the sidebar comes first) |
| private `display: grid; gap` form stack           | `.dv-form` + `.dv-actions`               |
| `<input type="file">` with a hand-styled surface  | `.dv-dropzone`, attachments in `.dv-file-list` / `.dv-file` |
| `__meta` byline with typed `·` separators         | `.dv-meta` (separators are drawn, so a missing value leaves no stranded dot) |
| repeated `<USkeleton>` in a private grid          | `.dv-skeleton-stack`                     |

What stays scoped: genuinely feature-specific geometry — the calendar day
grid, the documents archive rail, the services catalogue card's icon column.
Those are written against tokens, never literals.

## Contrast

`tooling/design-foundation.visual.test.ts` resolves the `var()` chains and
asserts AA on every semantic pair, in every theme, including translucent
header controls composited over their chrome. Two token defects were found and
fixed this way: `--dv-neutral-500` (muted ink was 4.21:1 on sunken bands) and
the `rigel` accent (4.44:1 on its own soft tint).
