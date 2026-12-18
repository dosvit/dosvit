# @dosvit/ui

The shadcn-vue component kit plus the composed filter controls, shared by both
Nuxt hosts and all 24 feature packages.

## Why it is a package, not app code

Nuxt auto-imports `~/components` at **compile time**, so components living in
`apps/public-web/app/components` are invisible to feature packages — their
`.vue` files come from `node_modules` and are never transformed. Feature pages
are where most of the interface actually is, so the kit has to be importable:

```vue
import FacetTagSelect from '@dosvit/ui/filters/FacetTagSelect'
import { Popover, PopoverContent } from '@dosvit/ui/components/popover'
```

Tailwind must be told to scan it. Each host's stylesheet carries:

```css
@source "../../../../../packages/ui/src";
```

Without that, the utilities the kit relies on are never generated and every
popover renders transparent and unstyled.

## Layout

| Path             | Contents                                             |
| ---------------- | ---------------------------------------------------- |
| `src/components` | Vendored shadcn-vue output. Regenerate with the CLI. |
| `src/filters`    | Composed filter controls authored here.              |
| `src/lib`        | The `cn` helper and calendar-value helpers.          |

`src/components` carries `// @ts-nocheck` and is excluded from Biome's linter
in `biome.json`: it is generated code, it is not written against this
repository's `exactOptionalPropertyTypes`, and a CLI regeneration would discard
any adaptation. Everything authored here — `src/filters`, `src/lib` — is fully
typechecked and linted.

The scaffolded components import icons from `@radix-icons/vue`. That package is
not installed and the repository rejects any icon source other than the bundled
Lucide set, so after running the CLI, swap new icon imports for
`<Icon name="lucide:…" />`.

## Host requirements

Two host settings are not optional; without them the kit renders wrongly in
ways that look like unrelated bugs.

**Icons must render as inline SVG.** The kit styles its icons through
descendant selectors — `[&_svg]:size-4` on Button, `has-[>svg]` on Alert. Nuxt
Icon's default CSS mode renders a masked `<span>`, so every one of those rules
silently misses: unsized icons, and an Alert icon laid into a zero-width column
on top of its own title. Each host sets `icon: { mode: 'svg' }`.

**Icons used only inside this package must be listed explicitly.** Nuxt Icon's
`scan` walks the host's own sources only, so an icon rendered from
`node_modules` is never bundled and renders as nothing. See `uiKitIconNames` in
the public host's `nuxt.config.ts`.

**Cascade order matters.** Hosts declare

```css
@layer theme, base, dosvit-base, dosvit-components, dosvit-focus, components,
  utilities, dosvit-kit-context;
```

before importing Tailwind. The design system is assigned to `dosvit-base` and
`dosvit-components`, so DOSVIT document defaults survive Tailwind's preflight
while a utility on a kit component still wins. Unlayered, the shared
`:focus-visible` outline overrode `outline-hidden` on the command search box
and was clipped into two stray vertical bars.

## Deliberate deviations from the scaffolded output

These are edits to generated files. A `shadcn-vue add` re-run will discard
them, so they are listed here.

- **Control heights follow the DOSVIT scale (32 / 40 / 48), not shadcn's
  (32 / 36 / 40).** `Button`, `Input` and `SelectTrigger` all sit at 40px by
  default. A filter bar puts a kit control next to a `.dv-input` and a
  `.dv-btn` in one row, and four pixels of difference read as a broken form.
- **`Button`'s `outline` variant sets `text-foreground`.** The scaffolded
  variant fills itself with the page background and inherits its ink, so on an
  inverse band it painted white text on a white button.
- **`Badge` emits `data-variant`.** The design system needs to tell a filled
  badge from a transparent one when it restores light-surface ink inside an
  inverse band.
- **`Checkbox` draws a minus for `indeterminate`.** The scaffolded indicator
  drew the same tick as for `checked`, so a half-selected group looked fully
  selected.
- **`SelectContent` is capped at the available width and `SelectItem` wraps.**
  A long option used to push the popup past the right edge of a phone.
- **`SelectTrigger` clips its value instead of line-clamping it.** At the
  largest statutory text scale the clamp fell back to two lines and the first
  rose out of the control.
- **`CommandInput` is `h-full`, not `h-10`.** It was taller than its own
  wrapper, so its focus ring was clipped into two vertical bars.
- **`CommandSeparator` is `role="presentation"`.** A separator is not an
  allowed child of the `listbox` the command list renders.
- **Disabled `CommandItem` and `SelectItem` use muted ink rather than 50%
  opacity**, which fell below the contrast threshold.

## Filter controls

- **`FacetTagSelect`** — multi-value facet picker. A bordered container holding
  the selection as removable tags plus a combobox trigger, with a searchable
  checkable list. Replaces `<select multiple>`, which needs ctrl-click to add,
  offers no way to remove a single value, and sizes itself from a `size`
  attribute. The remove controls are siblings of the trigger, not children of
  it: a button inside a button is unreachable for assistive technology.
  Pass `aria-label` — the trigger's content is tags, so it has no name of its
  own, and filter bars label these fields with an unassociated `<span>`.
- **`DateRangeField`** — one control, one popover, a single-month calendar with
  a visible range. Replaces paired `<input type="date">` boxes. One month, not
  two: two overflowed the popover and collided with the month stepper.
- **`NumberRangeField`** — two bounds and a shared unit in one control, so a
  budget or amount reads as a range.

All three keep the flat query-parameter shape callers already had; pages bridge
`fromX`/`toX` refs to the object models with a `computed`.

## Where to check a change

`/workbench` on the public host renders every component in this package in
every state, with switchers for theme, surface, contrast and text scale. It is
development-only. `tooling/browser-regression/tests/design-workbench.spec.ts`
asserts the properties that a per-route sweep cannot see: one control height
across a filter bar, no overlay outside the viewport, no tag outside its
trigger, and no accessibility violations on any surface.
