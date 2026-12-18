/*
 * One-off migration: normalises a legacy feature's scoped stylesheet onto the
 * DOSVIT token scale.
 *
 *   bun tooling/normalize-legacy-feature-css.mjs <file.vue> [...]
 *
 * Used to convert the public site; retained because the administration host
 * still needs the same treatment.
 *
 * This rewrites values, not composition: a page keeps its own class names and
 * markup. Converting a page fully onto the `.dv-*` primitives is a manual job,
 * and the mapping table in packages/design-system/README.md describes it.
 *
 * Always verify the output by rendering the affected routes. Three defects in
 * this script were only visible that way: unbalanced `var()` fallbacks, a lost
 * leading `.` on `.5rem`, and light tints classified as solid semantic fills.
 *
 * The mapping is property-aware on purpose: the same hexadecimal means
 * "surface" behind `background` and "ink" behind `color`, and a blunt global
 * replace would silently swap one for the other.
 */
import { readFileSync, writeFileSync } from 'node:fs'

/** Legacy neutral ramp, darkest first, as it appears across feature CSS. */
const INK = /^#(231f20|272324|1a1a1a|000|000000|2a323c|1f1f1f|333|333333)$/i
const SUBTLE = /^#(3[0-9a-f]{5}|4[0-9a-f]{5}|55515[0-9a-f]|515c69)$/i
const MUTED =
  /^#(6[0-9a-f]{5}|7[0-9a-f]{5}|8[0-9a-f]{5}|666|777|888|9[0-9a-f]{5})$/i
const BORDER = /^#(c[0-9a-f]{5}|d[0-9a-f]{5}|ccc|ddd|cfd4d4|c9cece|c9c5bf)$/i
const SUNKEN = /^#(f[0-9a-f]{5}|fff|eee|e[0-9a-f]{5})$/i
const WHITE = /^#(fff|ffffff|fdfffc)$/i

/** Legacy brand hues. `--dosvit-red` was the public accent, not a danger. */
const ACCENT = /^#(de2329|d9232e|b6272f|a11b25|a3151a|b4232c|8d1a21)$/i
const WARNING = /^#(fb861e|9a4b00|ff[0-9a-f]{4})$/i
const LINK = /^#(2589bd|1d6c95)$/i

const SPACE = [
  [4, '--dv-space-1'],
  [8, '--dv-space-2'],
  [12, '--dv-space-3'],
  [16, '--dv-space-4'],
  [20, '--dv-space-5'],
  [24, '--dv-space-6'],
  [32, '--dv-space-8'],
  [40, '--dv-space-10'],
  [48, '--dv-space-12'],
  [64, '--dv-space-16'],
  [80, '--dv-space-20'],
]

const TEXT = [
  [0.6875, '--dv-text-2xs'],
  [0.75, '--dv-text-xs'],
  [0.875, '--dv-text-sm'],
  [1, '--dv-text-md'],
  [1.125, '--dv-text-lg'],
  [1.25, '--dv-text-xl'],
  [1.5, '--dv-text-2xl'],
  [1.875, '--dv-text-3xl'],
  [2.25, '--dv-text-4xl'],
]

const nearest = (table, value, tolerance) => {
  let best = null
  let bestDelta = Infinity
  for (const [n, token] of table) {
    const delta = Math.abs(n - value)
    if (delta < bestDelta) {
      bestDelta = delta
      best = token
    }
  }
  return bestDelta <= tolerance ? best : null
}

const toHsl = (hex) => {
  const full =
    hex.length === 4
      ? `#${[...hex.slice(1)].map((c) => c + c).join('')}`
      : hex.slice(0, 7)
  const [r, g, b] = (full.slice(1).match(/.{2}/g) ?? []).map(
    (part) => Number.parseInt(part, 16) / 255,
  )
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const lightness = (max + min) / 2
  const delta = max - min
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1))

  let hue = 0
  if (delta !== 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6)
    else if (max === g) hue = 60 * ((b - r) / delta + 2)
    else hue = 60 * ((r - g) / delta + 4)
  }

  return { hue: (hue + 360) % 360, saturation, lightness }
}

/*
 * Classify by measured colour rather than by an enumerated palette: the
 * twenty-odd feature stylesheets each invented their own hues, so a pattern
 * list can only ever cover the ones already seen.
 *
 * Two rules matter more than hue fidelity:
 *   - a light tint is a *soft* surface, never the solid semantic fill, or the
 *     text sitting on it loses its contrast;
 *   - a dark saturated colour used as ink was a tinted heading, and becomes
 *     ordinary text ink so headings read the same across every feature.
 */
const colourFor = (property, raw) => {
  const hex = raw.toLowerCase()

  if (ACCENT.test(hex)) return 'var(--dv-accent)'
  if (LINK.test(hex)) return 'var(--dv-link)'

  const { hue, saturation, lightness } = toHsl(hex)
  const isBackground = /background/.test(property)
  const isBorder = /border/.test(property) || property === 'outline-color'
  const saturated = saturation >= 0.2

  const family = () => {
    if (hue < 20 || hue >= 330) return 'accent'
    if (hue < 70) return 'warning'
    if (hue < 160) return 'success'
    if (hue < 260) return 'info'
    return 'accent'
  }

  if (isBackground) {
    if (lightness >= 0.97 && !saturated) return 'var(--dv-surface)'
    if (saturated && lightness >= 0.72) return `var(--dv-${family()}-soft)`
    if (saturated && lightness >= 0.3) return `var(--dv-${family()})`
    if (lightness >= 0.9) return 'var(--dv-surface-sunken)'
    if (lightness >= 0.78) return 'var(--dv-surface-muted)'
    if (lightness <= 0.3) return 'var(--dv-surface-inverse)'
    return null
  }

  if (isBorder) {
    if (saturated && lightness >= 0.3 && lightness < 0.72) {
      return `var(--dv-${family()})`
    }
    if (lightness >= 0.75) return 'var(--dv-border)'
    if (lightness >= 0.55) return 'var(--dv-border-strong)'
    if (lightness <= 0.3) return 'var(--dv-text)'
    return null
  }

  // Ink.
  if (saturated) {
    // Dark tinted ink was a heading; normalise it so headings match sitewide.
    if (lightness <= 0.45) return 'var(--dv-text)'
    if (lightness >= 0.9) return 'var(--dv-text-inverse)'
    return `var(--dv-${family()})`
  }

  if (lightness >= 0.93) return 'var(--dv-text-inverse)'
  if (lightness <= 0.22) return 'var(--dv-text)'
  if (lightness <= 0.38) return 'var(--dv-text-subtle)'
  return 'var(--dv-text-muted)'
}

/** Legacy alias with a literal fallback -> the semantic token it now means. */
const ALIAS = {
  '--dosvit-ink': '--dv-text',
  '--dosvit-copy': '--dv-text',
  '--dosvit-black': '--dv-text',
  '--dosvit-muted': '--dv-text-muted',
  '--dosvit-line': '--dv-border',
  '--dosvit-paper': '--dv-surface',
  '--dosvit-surface': '--dv-surface',
  '--dosvit-surface-muted': '--dv-surface-muted',
  '--dosvit-soft': '--dv-surface-sunken',
  '--dosvit-page': '--dv-canvas',
  '--dosvit-green': '--dv-accent',
  '--dosvit-accent': '--dv-accent',
  '--dosvit-accent-strong': '--dv-accent',
  '--dosvit-red': '--dv-accent',
  '--dosvit-red-text': '--dv-accent',
  '--dosvit-link': '--dv-link',
  '--dosvit-blue': '--dv-info',
  '--dosvit-orange': '--dv-warning',
  '--dosvit-focus': '--dv-focus',
  '--dosvit-content-width': '--dv-content-width',
}

/** Rewrites `var(--dosvit-*, ...)` to its semantic token, respecting nesting. */
function replaceAliasVars(css) {
  let out = ''
  let index = 0

  while (index < css.length) {
    const start = css.indexOf('var(--dosvit-', index)
    if (start < 0) {
      out += css.slice(index)
      break
    }

    let depth = 0
    let end = -1
    for (let i = start + 3; i < css.length; i += 1) {
      if (css[i] === '(') depth += 1
      else if (css[i] === ')') {
        depth -= 1
        if (depth === 0) {
          end = i
          break
        }
      }
    }

    if (end < 0) {
      out += css.slice(index)
      break
    }

    const whole = css.slice(start, end + 1)
    const name = whole.match(/var\(\s*(--dosvit-[a-z-]+)/)?.[1]
    out += css.slice(index, start)
    out += name && ALIAS[name] ? `var(${ALIAS[name]})` : whole
    index = end + 1
  }

  return out
}

export function normalize(css) {
  let out = css

  // `var(--dosvit-x, <fallback>)` -> `var(--dv-y)`; the literal fallback is
  // what defeats theming, so it must go rather than be carried across.
  //
  // The fallback can itself be a `var()` chain, so the closing parenthesis has
  // to be found by counting depth. A `[^)]+` fallback stops at the first `)`
  // and orphans the outer one, producing CSS that fails to parse.
  out = replaceAliasVars(out)

  // The legacy page frame.
  out = out.replace(
    /width:\s*min\(\s*var\(--dv-content-width\)\s*,\s*calc\(100% - \d+px\)\s*\)/g,
    'width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width))',
  )
  out = out.replace(
    /width:\s*min\(\s*calc\(100% - \d+px\)\s*,\s*var\(--dv-content-width\)\s*\)/g,
    'width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width))',
  )

  // Property-aware colour substitution.
  out = out.replace(
    /([a-z-]+)\s*:\s*([^;{}]*#[0-9a-f]{3,8}[^;{}]*)/gi,
    (whole, property, value) => {
      const replaced = value.replace(/#[0-9a-f]{3,8}\b/gi, (hex) => {
        const token = colourFor(property.toLowerCase(), hex)
        return token ?? hex
      })
      return `${property}: ${replaced.trim()}`
    },
  )

  // Fluid headings collapse onto the semantic type roles. The upper bound is
  // what the reader actually sees on a desktop viewport, so the role is chosen
  // from it rather than from the floor.
  out = out.replace(
    /font-size:\s*clamp\(\s*([\d.]+)rem\s*,[^,]+,\s*([\d.]+)rem\s*\)/g,
    (whole, min, max) => {
      const ceiling = Number.parseFloat(max)
      if (ceiling >= 2.5) return 'font-size: var(--dv-title-page)'
      if (ceiling >= 1.55) return 'font-size: var(--dv-title-section)'
      if (ceiling >= 1.2) return 'font-size: var(--dv-title-card)'
      const token = nearest(TEXT, Number.parseFloat(min), 0.2)
      return token ? `font-size: var(${token})` : whole
    },
  )

  // Spacing and radius literals.
  out = out.replace(
    /((?:margin|padding|gap|inset|top|right|bottom|left)[a-z-]*)\s*:\s*([^;{}]+)/gi,
    (whole, property, value) => {
      if (/var\(|clamp\(|calc\(|%/.test(value)) return whole
      const mapped = value.replace(/\b(\d+)px\b/g, (px, n) => {
        const number = Number(n)
        if (number === 0) return '0'
        if (number <= 2) return px
        // Larger gaps were eyeballed rather than measured, so they get a
        // proportional tolerance and snap onto the nearest step.
        const tolerance = number >= 24 ? number * 0.25 : 3
        const token = nearest(SPACE, number, tolerance)
        return token ? `var(${token})` : px
      })
      return `${property}: ${mapped}`
    },
  )

  // Section rhythm expressed as a fluid clamp becomes the shared section gap,
  // so every feature breathes at the same rate.
  out = out.replace(
    /((?:padding|margin)[a-z-]*)\s*:\s*([^;{}]*clamp\([^;{}]*)/gi,
    (whole, property, value) => {
      const mapped = value.replace(
        /clamp\(\s*([\d.]+)rem\s*,[^,]+,\s*([\d.]+)rem\s*\)/g,
        (clamp, min, max) =>
          Number.parseFloat(max) >= 2.5 ? 'var(--dv-section-gap)' : clamp,
      )
      return `${property}: ${mapped}`
    },
  )

  // Spacing written in rem lands on the same eight-point scale as the rest.
  out = out.replace(
    /((?:margin|padding|gap)[a-z-]*)\s*:\s*([^;{}]+)/gi,
    (whole, property, value) => {
      if (/var\(|clamp\(|calc\(|%/.test(value)) return whole
      // `\b` before a leading `.` does not match, which would strip the dot
      // from `.5rem` and leave `.var(--dv-space-20)` behind.
      const mapped = value.replace(/(?<![\w.])([\d.]+)rem\b/g, (rem, n) => {
        const pixels = Number.parseFloat(n) * 16
        if (pixels === 0) return '0'
        const tolerance = pixels >= 24 ? pixels * 0.25 : 4
        const token = nearest(SPACE, pixels, tolerance)
        return token ? `var(${token})` : rem
      })
      return `${property}: ${mapped}`
    },
  )

  out = out.replace(/border-radius:\s*([^;{}]+)/gi, (whole, value) => {
    if (/var\(|%|999/.test(value)) return whole
    const mapped = value.replace(/\b(\d+)px\b/g, (px, n) => {
      const number = Number(n)
      if (number === 0) return '0'
      if (number <= 4) return 'var(--dv-radius-xs)'
      if (number <= 8) return 'var(--dv-radius-sm)'
      if (number <= 12) return 'var(--dv-radius-md)'
      return 'var(--dv-radius-lg)'
    })
    return `border-radius: ${mapped}`
  })

  // Type sizes.
  out = out.replace(/font-size:\s*([\d.]+)rem\b/g, (whole, size) => {
    const token = nearest(TEXT, Number.parseFloat(size), 0.07)
    return token ? `font-size: var(${token})` : whole
  })

  // The legacy weight ladder ran to 900; the scale stops at bold.
  out = out.replace(/font-weight:\s*(\d{3})\b/g, (whole, weight) => {
    const n = Number(weight)
    if (n >= 700) return 'font-weight: var(--dv-weight-bold)'
    if (n >= 600) return 'font-weight: var(--dv-weight-semibold)'
    if (n >= 500) return 'font-weight: var(--dv-weight-medium)'
    return 'font-weight: var(--dv-weight-regular)'
  })

  // Line height and tracking.
  out = out.replace(/line-height:\s*([\d.]+)\s*;/g, (whole, value) => {
    const n = Number.parseFloat(value)
    if (n <= 1.25) return 'line-height: var(--dv-leading-tight);'
    if (n <= 1.45) return 'line-height: var(--dv-leading-snug);'
    if (n <= 1.65) return 'line-height: var(--dv-leading-normal);'
    if (n <= 1.9) return 'line-height: var(--dv-leading-relaxed);'
    return whole
  })

  out = out.replace(/letter-spacing:\s*(-?[\d.]+)em/g, (whole, value) => {
    const n = Number.parseFloat(value)
    if (n < 0) return 'letter-spacing: var(--dv-tracking-tight)'
    if (n >= 0.07) return 'letter-spacing: var(--dv-tracking-caps)'
    if (n >= 0.02) return 'letter-spacing: var(--dv-tracking-wide)'
    return whole
  })

  // Hairlines.
  out = out.replace(
    /border(-(?:top|right|bottom|left|block|inline))?:\s*1px solid/g,
    (whole, side) => `border${side ?? ''}: var(--dv-border-width) solid`,
  )

  // Ad-hoc shadows.
  out = out.replace(
    /box-shadow:\s*0 \d+px \d+px rgb\([^)]*\)/g,
    'box-shadow: var(--dv-shadow-md)',
  )

  // Ad-hoc transitions.
  out = out.replace(/(\d+)ms ease\b/g, 'var(--dv-duration-base) var(--dv-ease)')
  out = out.replace(
    /([\d.]+)s ease\b/g,
    'var(--dv-duration-base) var(--dv-ease)',
  )

  return out
}

/*
 * Templates carry the same problem in a different shape: a dictionary colour
 * with a hardcoded brand fallback, bound through an inline custom property.
 * The fallback has to become the theme accent or an unthemed red leaks into
 * every municipality.
 */
export function normalizeTemplate(template) {
  return template
    .replace(
      /\?\?\s*'#(?:de2329|d9232e|b6272f|a11b25|b4232c)'/gi,
      "?? 'var(--dv-accent)'",
    )
    .replace(
      /\?\?\s*'var\(--dosvit-red,\s*#[0-9a-f]{6}\)'/gi,
      "?? 'var(--dv-accent)'",
    )
    .replace(/'var\(--dosvit-red,\s*#[0-9a-f]{6}\)'/gi, "'var(--dv-accent)'")
}

const files = process.argv.slice(2)
for (const file of files) {
  const source = readFileSync(file, 'utf8')
  const start = source.indexOf('<style')

  if (start < 0) {
    writeFileSync(file, normalizeTemplate(source))
    console.log('normalised (template only)', file)
    continue
  }

  const open = source.indexOf('>', start) + 1
  const end = source.lastIndexOf('</style>')
  const head = normalizeTemplate(source.slice(0, open))
  const css = source.slice(open, end)
  const tail = source.slice(end)
  writeFileSync(file, head + normalize(css) + tail)
  console.log('normalised', file)
}
