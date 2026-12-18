import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const municipalityThemeNames = [
  'sirius',
  'vega',
  'rigel',
  'altair',
  'aldebaran',
  'arcturus',
  'capella',
  'antares',
] as const

function readWorkspaceFile(path: string): string {
  return readFileSync(resolve(workspaceRoot, path), 'utf8')
}

function listVueFiles(relativeDirectory: string): readonly string[] {
  return readdirSync(resolve(workspaceRoot, relativeDirectory), {
    withFileTypes: true,
  }).flatMap((entry) => {
    const relativePath = `${relativeDirectory}/${entry.name}`

    if (entry.isDirectory()) {
      return listVueFiles(relativePath)
    }

    return entry.isFile() && entry.name.endsWith('.vue') ? [relativePath] : []
  })
}

const runtimeVueDirectories = [
  'apps/public-web/app',
  'apps/admin-web/app',
  ...readdirSync(resolve(workspaceRoot, 'features'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `features/${entry.name}/runtime`)
    .filter((path) => existsSync(resolve(workspaceRoot, path))),
] as const

const designSystemTokens = readWorkspaceFile(
  'packages/design-system/tokens.css',
)
const designSystemBase = readWorkspaceFile('packages/design-system/base.css')
const designSystemIndex = readWorkspaceFile('packages/design-system/index.css')

const permittedTechnicalSyntax = {
  'apps/public-web/app/app.vue': ['{{ currentYear }} © Усі права захищено'],
  'features/appeals/runtime/app/pages/AdminAppealWorkflowPage.vue': [
    "{{ statusFor(row.fromStatusId)?.label ?? 'Новий перехід' }} → {{ statusFor(row.toStatusId)?.label ?? 'Оберіть стан' }}",
    '<span aria-hidden="true">→</span>',
  ],
  'features/invest-projects/runtime/app/pages/AdminInvestmentProjectsPage.vue':
    [
      "{{ project.implementationOn ?? 'Дата не вказана' }} → {{ project.completionOn ?? '—' }}",
    ],
  'features/petitions/runtime/app/pages/AdminPetitionEditorPage.vue': [
    "{{ event.from ? petitionLifecycleLabels[event.from] : 'Створено' }} → {{ petitionLifecycleLabels[event.to] }}",
  ],
  'features/services/runtime/app/pages/AdminServiceFormPage.vue': ["'↳ '"],
  'features/services/runtime/app/pages/AdminServicesListPage.vue': [
    '`↳ ${section.title}`',
  ],
} satisfies Record<string, readonly string[]>

const fakeVisibleAssetPattern =
  /<(b|i|span|div)\b[^>]*(?:aria-hidden="true"|class="[^"]*(?:icon|mark|arrow|play|pin|placeholder)[^"]*")[^>]*>\s*(?:A|D|IP|Г|i|!|Фото|Обкладинка)\s*<\/\1>/u
const technicalGlyphPattern =
  /[\u2190-\u21ff\u2300-\u23ff\u2500-\u27ff]|\p{Extended_Pictographic}/gu

/*
 * Matches a rule that starts its own line. Leading indentation is allowed
 * because a baselined rule may sit inside a cascade layer.
 */
const startsItsOwnLine = (source: string, start: number): boolean => {
  const lineStart = source.lastIndexOf('\n', start - 1) + 1
  return source.slice(lineStart, start).trim() === ''
}

function extractCssBlock(source: string, prelude: string): string {
  const marker = `${prelude} {`
  let start = source.indexOf(marker)
  while (start > 0 && !startsItsOwnLine(source, start)) {
    start = source.indexOf(marker, start + marker.length)
  }

  if (start < 0) {
    throw new Error(`Missing CSS baseline block: ${prelude}`)
  }

  const openingBrace = source.indexOf('{', start)
  let depth = 0

  for (let index = openingBrace; index < source.length; index += 1) {
    const character = source[index]
    if (character === '{') {
      depth += 1
    } else if (character === '}') {
      depth -= 1
      if (depth === 0) {
        return source
          .slice(start, index + 1)
          .split('\n')
          .map((line) => line.trimEnd())
          .join('\n')
      }
    }
  }

  throw new Error(`Unclosed CSS baseline block: ${prelude}`)
}

function findContractLines(
  source: string,
  fragments: readonly string[],
  shellName: string,
): readonly string[] {
  const lines = source.split('\n')

  return fragments.map((fragment) => {
    const line = lines.find((candidate) => candidate.includes(fragment))

    if (!line) {
      throw new Error(`Missing ${shellName} shell contract: ${fragment}`)
    }

    return line.trim()
  })
}

function readHexCustomProperty(block: string, property: string): string {
  const escapedProperty = property.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const match = block.match(
    new RegExp(`${escapedProperty}:\\s*(#[0-9a-f]{3,6})`, 'iu'),
  )

  if (!match?.[1]) {
    throw new Error(`Missing hexadecimal custom property: ${property}`)
  }

  return match[1]
}

function readCustomProperty(block: string, property: string): string | null {
  const escapedProperty = property.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const match = block.match(new RegExp(`${escapedProperty}:\\s*([^;]+);`, 'iu'))

  return match?.[1]?.trim() ?? null
}

/*
 * Semantic tokens are declared as `var()` references onto the primitive ramps,
 * so a contrast assertion has to follow the chain rather than expect a literal.
 * `scope` is the theme or accessibility block under test; `root` supplies the
 * ramp values that the scope does not restate.
 */
/*
 * Scheme-dependent tokens are written as `light-dark(light, dark)`, so the
 * resolver takes the branch it is asked for. Every assertion below runs twice,
 * once per scheme, which is the only way the dark palette is held to the same
 * contrast thresholds as the light one.
 */
type ColorScheme = 'light' | 'dark'

function pickScheme(value: string, scheme: ColorScheme): string {
  const match = value.match(/^light-dark\(([\s\S]+)\)$/u)
  if (!match?.[1]) {
    return value
  }

  let depth = 0
  const branches: string[] = []
  let current = ''
  for (const character of match[1]) {
    if (character === '(') depth += 1
    if (character === ')') depth -= 1
    if (character === ',' && depth === 0) {
      branches.push(current.trim())
      current = ''
      continue
    }
    current += character
  }
  branches.push(current.trim())

  const branch = scheme === 'dark' ? branches[1] : branches[0]
  if (!branch) {
    throw new Error(`Malformed light-dark value: ${value}`)
  }
  return branch
}

/*
 * `color-mix()` is resolved by mixing in sRGB rather than in oklab. The tints
 * it appears in are 16% of a hue over the canvas, where the two spaces differ
 * by far less than the margin these thresholds are checked against, and the
 * live values are additionally covered by the axe pass over the workbench in
 * both schemes.
 */
function resolveColorMix(
  value: string,
  resolve: (token: string) => string,
): string | null {
  const match = value.match(
    /^color-mix\(\s*in [\w-]+,\s*(.+?)\s+([\d.]+)%,\s*(.+?)\s*\)$/u,
  )
  if (!match?.[1] || !match[2] || !match[3]) {
    return null
  }

  const channels = (color: string): readonly number[] => {
    const reference = color.match(/^var\(\s*(--[\w-]+)/u)
    const expanded = expandHex(reference?.[1] ? resolve(reference[1]) : color)
    return (
      expanded
        .slice(1)
        .match(/.{2}/gu)
        ?.map((channel) => Number.parseInt(channel, 16)) ?? []
    )
  }

  const weight = Number(match[2]) / 100
  const first = channels(match[1])
  const second = channels(match[3])
  if (first.length !== 3 || second.length !== 3) {
    return null
  }

  return `#${first
    .map((channel, index) =>
      Math.round(channel * weight + (second[index] ?? 0) * (1 - weight))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}

function resolveColorToken(
  scope: string,
  root: string,
  property: string,
  seen: readonly string[] = [],
  scheme: ColorScheme = 'light',
): string {
  if (seen.includes(property)) {
    throw new Error(
      `Cyclic custom property: ${seen.join(' -> ')} -> ${property}`,
    )
  }

  const value =
    readCustomProperty(scope, property) ?? readCustomProperty(root, property)

  if (!value) {
    throw new Error(`Missing custom property: ${property}`)
  }

  const branch = pickScheme(value, scheme)
  const mixed = resolveColorMix(branch, (token) =>
    resolveColorToken(scope, root, token, [...seen, property], scheme),
  )
  if (mixed) {
    return mixed
  }

  const reference = branch.match(/^var\(\s*(--[\w-]+)/u)

  if (reference?.[1]) {
    return resolveColorToken(
      scope,
      root,
      reference[1],
      [...seen, property],
      scheme,
    )
  }

  return branch
}

/*
 * Header and hero controls are deliberately translucent white over the theme
 * chrome, so their effective contrast depends on what they sit on. Compositing
 * keeps that assertion honest instead of dropping it.
 */
function flattenColor(color: string, backdrop: string): string {
  const translucent = color.match(
    /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)%\s*\)$/u,
  )

  if (!translucent) {
    return color
  }

  const alpha = Number(translucent[4]) / 100
  const base = expandHex(backdrop)
    .slice(1)
    .match(/.{2}/gu)!
    .map((channel) => Number.parseInt(channel, 16))
  const blended = [1, 2, 3].map((index) => {
    const source = Number(translucent[index])
    return Math.round(source * alpha + (base[index - 1] ?? 0) * (1 - alpha))
  })

  return `#${blended.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

function expandHex(color: string): string {
  return color.length === 4
    ? `#${[...color.slice(1)].map((character) => character.repeat(2)).join('')}`
    : color
}

function relativeLuminance(color: string): number {
  const expanded =
    color.length === 4
      ? `#${[...color.slice(1)].map((character) => character.repeat(2)).join('')}`
      : color
  const channels = expanded
    .slice(1)
    .match(/.{2}/gu)
    ?.map((channel) => Number.parseInt(channel, 16) / 255)
    .map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    )

  if (channels?.length !== 3) {
    throw new Error(`Unsupported contrast color: ${color}`)
  }

  return (
    0.2126 * (channels[0] ?? 0) +
    0.7152 * (channels[1] ?? 0) +
    0.0722 * (channels[2] ?? 0)
  )
}

function contrastRatio(first: string, second: string): number {
  const lighter = Math.max(relativeLuminance(first), relativeLuminance(second))
  const darker = Math.min(relativeLuminance(first), relativeLuminance(second))

  return (lighter + 0.05) / (darker + 0.05)
}

describe('DOSVIT design-foundation visual baselines', () => {
  it('keeps representative public Sirius and high-contrast chrome deterministic', () => {
    const appSource = readWorkspaceFile('apps/public-web/app/app.vue')
    const cssSource = readWorkspaceFile(
      'apps/public-web/app/assets/css/main.css',
    )
    const fontCssSource = readWorkspaceFile('packages/design-assets/fonts.css')
    const baseline = {
      scenarios: [
        {
          accessibility: 'default',
          route: '/',
          theme: 'sirius',
          viewport: '1440x900',
        },
        {
          accessibility: 'high-contrast',
          route: '/search',
          theme: 'sirius',
          viewport: '390x844',
        },
      ],
      semantics: findContractLines(
        appSource,
        [
          'class="skip-link" href="#main-content"',
          'class="site-menu-toggle"',
          'aria-controls="site-primary-navigation"',
          ':aria-expanded="siteMenuOpen"',
          'class="site-accessibility-toggle"',
          ':aria-pressed="isHighContrast"',
          'class="site-font-scale-controls"',
          ':disabled="!canDecreaseFontScale"',
          ':disabled="!canIncreaseFontScale"',
          '<main id="main-content" class="site-content" tabindex="-1">',
        ],
        'public',
      ),
      assets: {
        branding: findContractLines(
          appSource,
          [
            '@dosvit/design-assets/logo.svg?url',
            'logoUrl: municipality.value?.branding?.logoUrl ?? null',
            ':src="municipality.branding.logoUrl"',
            "property: 'og:image'",
            'class="site-platform__logo"',
            'class="site-footer__logo"',
          ],
          'public branding',
        ),
        typography: [
          ...findContractLines(
            cssSource,
            ['@dosvit/design-system/index.css'],
            'public design-system import',
          ),
          ...findContractLines(
            designSystemIndex,
            ['@dosvit/design-assets/fonts.css'],
            'shared typography import',
          ),
          ...findContractLines(
            fontCssSource,
            [
              'Montserrat-Light.woff',
              'Montserrat-Regular.woff',
              'Montserrat-Medium.woff',
              'Montserrat-Bold.woff',
              'Montserrat-ExtraBold.woff',
              'Montserrat-Black.woff',
            ],
            'shared typography',
          ),
        ],
      },
      /*
       * The shared foundation lives in @dosvit/design-system; the host stylesheet
       * only bridges it onto the shadcn names. Both halves are pinned so neither
       * can drift without review.
       */
      tokens: {
        base: extractCssBlock(designSystemTokens, ':root'),
        hostBridge: extractCssBlock(cssSource, '@theme inline'),
        highContrast: extractCssBlock(
          designSystemTokens,
          '[data-dosvit-accessibility="high-contrast"]',
        ),
        largestText: extractCssBlock(
          designSystemBase,
          'html[data-dosvit-font-scale="4"]',
        ),
        themes: Object.fromEntries(
          municipalityThemeNames.map((theme) => [
            theme,
            extractCssBlock(
              designSystemTokens,
              `[data-dosvit-theme="${theme}"]`,
            ),
          ]),
        ),
      },
      chrome: {
        focus: extractCssBlock(cssSource, ':focus-visible:not([data-slot])'),
        header: extractCssBlock(cssSource, '.site-header__inner'),
        mobile: extractCssBlock(cssSource, '@media (max-width: 720px)'),
        navigation: extractCssBlock(cssSource, '.site-navigation-panel'),
      },
    }

    expect(baseline).toMatchSnapshot()
  })

  it('keeps representative admin desktop and mobile Sirius chrome deterministic', () => {
    const appSource = readWorkspaceFile('apps/admin-web/app/app.vue')
    const cssSource = readWorkspaceFile(
      'apps/admin-web/app/assets/css/main.css',
    )
    const fontCssSource = readWorkspaceFile('packages/design-assets/fonts.css')
    const baseline = {
      scenarios: [
        {
          route: '/',
          theme: 'sirius',
          viewport: '1440x900',
        },
        {
          route: '/documents',
          theme: 'sirius',
          viewport: '390x844',
        },
      ],
      semantics: findContractLines(
        appSource,
        [
          'class="skip-link" href="#admin-main-content"',
          'class="admin-menu-toggle"',
          'aria-controls="admin-primary-navigation"',
          ':aria-expanded="adminMenuOpen"',
          'id="admin-primary-navigation"',
          '<main id="admin-main-content" class="admin-content" tabindex="-1">',
        ],
        'admin',
      ),
      assets: {
        branding: findContractLines(
          appSource,
          [
            '@dosvit/design-assets/logo.svg?url',
            'logoUrl: municipality.value?.branding?.logoUrl ?? null',
            ':src="municipality.branding?.logoUrl ?? undefined"',
            'class="admin-brand__logo"',
          ],
          'admin branding',
        ),
        typography: [
          ...findContractLines(
            cssSource,
            ['@dosvit/design-system/index.css'],
            'admin design-system import',
          ),
          ...findContractLines(
            designSystemIndex,
            ['@dosvit/design-assets/fonts.css'],
            'shared typography import',
          ),
          ...findContractLines(
            fontCssSource,
            [
              'Montserrat-Light.woff',
              'Montserrat-Regular.woff',
              'Montserrat-Medium.woff',
              'Montserrat-Bold.woff',
              'Montserrat-ExtraBold.woff',
              'Montserrat-Black.woff',
            ],
            'shared typography',
          ),
        ],
      },
      /* Both hosts resolve their themes from the same shared token file; the
         admin stylesheet only maps them onto its own control names. */
      tokens: {
        base: extractCssBlock(cssSource, ':root'),
        shared: extractCssBlock(designSystemTokens, ':root'),
        themes: Object.fromEntries(
          municipalityThemeNames.map((theme) => [
            theme,
            extractCssBlock(
              designSystemTokens,
              `[data-dosvit-theme="${theme}"]`,
            ),
          ]),
        ),
      },
      chrome: {
        focus: extractCssBlock(cssSource, ':focus-visible:not([data-slot])'),
        mobile: extractCssBlock(cssSource, '@media (max-width: 700px)'),
        navigation: extractCssBlock(cssSource, '.admin-nav'),
        sidebar: extractCssBlock(cssSource, '.admin-sidebar'),
        topbar: extractCssBlock(cssSource, '.admin-topbar'),
      },
    }

    expect(baseline).toMatchSnapshot()
  })

  it('uses bundled semantic icons in shared chrome and landing navigation', () => {
    const publicApp = readWorkspaceFile('apps/public-web/app/app.vue')
    const publicConfig = readWorkspaceFile('apps/public-web/nuxt.config.ts')
    const adminApp = readWorkspaceFile('apps/admin-web/app/app.vue')
    const adminDashboard = readWorkspaceFile(
      'apps/admin-web/app/pages/index.vue',
    )
    const adminConfig = readWorkspaceFile('apps/admin-web/nuxt.config.ts')
    const publicLanding = readWorkspaceFile(
      'features/landing/runtime/app/components/LandingPageSurface.vue',
    )
    const adminLanding = readWorkspaceFile(
      'features/landing/runtime/app/pages/AdminLandingPage.vue',
    )

    expect(
      findContractLines(
        publicApp,
        [
          "siteMenuOpen ? 'lucide:x' : 'lucide:menu'",
          'name="lucide:contrast"',
          'name="lucide:a-arrow-down"',
          'name="lucide:a-arrow-up"',
        ],
        'public chrome icons',
      ),
    ).toHaveLength(4)
    expect(
      findContractLines(
        adminApp,
        ["adminMenuOpen ? 'i-lucide-x' : 'i-lucide-menu'"],
        'admin chrome icons',
      ),
    ).toHaveLength(1)
    expect(
      findContractLines(
        adminDashboard,
        ['trailing-icon="i-lucide-arrow-right"'],
        'admin dashboard icons',
      ),
    ).toHaveLength(1)
    expect(
      findContractLines(
        publicLanding,
        [
          'name="lucide:arrow-left"',
          'name="lucide:arrow-right"',
          "shortcut.presentation.icon ?? 'lucide:arrow-up-right'",
          'name="lucide:arrow-up-right"',
        ],
        'public landing icons',
      ),
    ).toHaveLength(4)
    expect(
      findContractLines(
        adminLanding,
        ['name="i-lucide-external-link"'],
        'admin landing icons',
      ),
    ).toHaveLength(1)
    expect(publicConfig).toContain("'@nuxt/icon'")
    expect(adminConfig).toContain("'i-lucide-external-link'")

    for (const source of [
      publicApp,
      adminApp,
      adminDashboard,
      publicLanding,
      adminLanding,
    ]) {
      expect(source).not.toMatch(/[☰×◐↗→←]/u)
    }
    expect(publicApp).not.toContain('A−')
    expect(publicApp).not.toContain('A+')
  })

  it('gives feature reorder controls semantic icons and accessible names', () => {
    const reorderSources = [
      readWorkspaceFile(
        'features/enterprises-registry/runtime/app/pages/AdminEnterpriseDictionariesPage.vue',
      ),
      readWorkspaceFile(
        'features/documents/runtime/app/pages/AdminDocumentDictionariesPage.vue',
      ),
      readWorkspaceFile(
        'features/survey/runtime/app/pages/AdminSurveyEditorPage.vue',
      ),
      readWorkspaceFile(
        'features/services/runtime/app/pages/AdminServiceFormPage.vue',
      ),
    ]
    const unnamedGlyphButton =
      /<(button|UButton)\b(?![^>]*aria-label=)[^>]*>\s*[↑↓]\s*<\/\1>/u

    for (const source of reorderSources) {
      expect(source).not.toMatch(unnamedGlyphButton)
      expect(source).toContain('icon="i-lucide-arrow-up"')
      expect(source).toContain('icon="i-lucide-arrow-down"')
      expect(source).toContain('aria-label="Перемістити')
    }
  })

  it('keeps runtime affordances on real icons and module labels human-readable', () => {
    const runtimeVueFiles = runtimeVueDirectories.flatMap(listVueFiles)

    for (const path of runtimeVueFiles) {
      const originalSource = readWorkspaceFile(path)
      let source = originalSource

      for (const syntax of permittedTechnicalSyntax[
        path as keyof typeof permittedTechnicalSyntax
      ] ?? []) {
        expect(source, `${path}: missing permitted content syntax`).toContain(
          syntax,
        )
        source = source.replace(syntax, '')
      }

      expect(source.match(technicalGlyphPattern) ?? [], path).toEqual([])
      expect(originalSource, path).not.toMatch(fakeVisibleAssetPattern)
      expect(originalSource, path).not.toMatch(/Модуль\s*\//u)
    }
  })

  it('keeps runtime design assets independent from the legacy tree', () => {
    const runtimeSources = [
      'apps/public-web/app/app.vue',
      'apps/public-web/app/error.vue',
      'apps/public-web/app/assets/css/main.css',
      'apps/admin-web/app/app.vue',
      'apps/admin-web/app/error.vue',
      'apps/admin-web/app/assets/css/main.css',
    ].map(readWorkspaceFile)

    for (const source of runtimeSources) {
      expect(source).not.toContain('legacy/')
    }
  })

  it.each(['light', 'dark'] as const)(
    'keeps shared text, actions, and focus colors above their contrast thresholds in %s',
    (scheme) => {
      const root = extractCssBlock(designSystemTokens, ':root')
      const highContrast = extractCssBlock(
        designSystemTokens,
        '[data-dosvit-accessibility="high-contrast"]',
      )
      const shared = (property: string): string =>
        resolveColorToken(root, root, property, [], scheme)
      const contrasted = (property: string): string =>
        resolveColorToken(highContrast, root, property, [], scheme)
      const checks = [
        {
          background: shared('--dv-accent'),
          foreground: shared('--dv-accent-contrast'),
          minimum: 4.5,
          name: 'primary action',
        },
        {
          background: shared('--dv-surface'),
          foreground: shared('--dv-link'),
          minimum: 4.5,
          name: 'small link on cards',
        },
        {
          background: shared('--dv-surface-sunken'),
          foreground: shared('--dv-text-muted'),
          minimum: 4.5,
          name: 'muted text on sunken surfaces',
        },
        {
          background: shared('--dv-surface-muted'),
          foreground: shared('--dv-text-muted'),
          minimum: 4.5,
          name: 'muted text on muted chips',
        },
        {
          background: shared('--dv-surface'),
          foreground: shared('--dv-text-subtle'),
          minimum: 4.5,
          name: 'subtle body text',
        },
        {
          background: shared('--dv-danger'),
          foreground: shared('--dv-danger-contrast'),
          minimum: 4.5,
          name: 'destructive action',
        },
        {
          background: shared('--dv-surface'),
          foreground: shared('--dv-danger'),
          minimum: 4.5,
          name: 'danger accent text',
        },
        {
          background: shared('--dv-warning'),
          foreground: shared('--dv-warning-contrast'),
          minimum: 4.5,
          name: 'warning action',
        },
        /*
         * Inverse panels are where this codebase most reliably goes wrong: the
         * document default colours headings with --dv-text-strong, and the solid
         * accent is tuned for white text on a light surface, not for sitting on
         * a dark one. Both pairs are pinned so a feature cannot reintroduce the
         * unreadable combinations that shipped on /news and /participation-budget.
         */
        {
          background: shared('--dv-surface-inverse'),
          foreground: shared('--dv-text-inverse'),
          minimum: 4.5,
          name: 'ink on inverse surfaces',
        },
        {
          background: shared('--dv-surface-inverse'),
          foreground: shared('--dv-text-inverse-muted'),
          minimum: 4.5,
          name: 'muted ink on inverse surfaces',
        },
        {
          background: contrasted('--dv-surface'),
          foreground: contrasted('--dv-text-muted'),
          minimum: 7,
          name: 'high-contrast muted text',
        },
        {
          background: contrasted('--dv-focus-contrast'),
          foreground: contrasted('--dv-focus'),
          minimum: 3,
          name: 'high-contrast focus indicator',
        },
      ] as const

      for (const check of checks) {
        expect(
          contrastRatio(check.foreground, check.background),
          check.name,
        ).toBeGreaterThanOrEqual(check.minimum)
      }

      /*
       * A theme may only restate accent and chrome tokens, so every theme is
       * checked against the same shared ramps rather than its own copy of them.
       */
      for (const theme of municipalityThemeNames) {
        const scope = extractCssBlock(
          designSystemTokens,
          `[data-dosvit-theme="${theme}"]`,
        )
        const themed = (property: string): string =>
          resolveColorToken(scope, root, property, [], scheme)
        const headerBackground = themed('--dv-header-background')
        const themeChecks = [
          {
            background: themed('--dv-accent'),
            foreground: themed('--dv-accent-contrast'),
            name: `${theme} action`,
          },
          {
            background: headerBackground,
            foreground: themed('--dv-header-foreground'),
            name: `${theme} header`,
          },
          {
            background: flattenColor(
              themed('--dv-header-control-background'),
              headerBackground,
            ),
            foreground: themed('--dv-header-control-foreground'),
            name: `${theme} header control`,
          },
          {
            background: themed('--dv-footer-background'),
            foreground: themed('--dv-footer-foreground'),
            name: `${theme} footer`,
          },
          {
            background: themed('--dv-accent-soft'),
            foreground: themed('--dv-accent-soft-contrast'),
            name: `${theme} soft accent chip`,
          },
          {
            /*
             * An inverse surface is a dark panel in the light scheme and a
             * light one in the dark scheme, so the accent ink the primitives
             * put on it swaps with the scheme. `.dv-inverse` does exactly this
             * swap; the assertion follows it.
             */
            background: themed('--dv-surface-inverse'),
            foreground: themed(
              scheme === 'dark' ? '--dv-accent-base' : '--dv-accent-decorative',
            ),
            name: `${theme} accent ink on inverse`,
          },
        ]

        for (const check of themeChecks) {
          expect(
            contrastRatio(check.foreground, check.background),
            check.name,
          ).toBeGreaterThanOrEqual(4.5)
        }
      }
    },
  )
})
