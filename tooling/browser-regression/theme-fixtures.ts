/**
 * The complete checked-in DOSVIT design-theme set.
 *
 * Theme screenshots are presentation tests, not tenant-isolation tests. Each
 * hostname below is therefore a browser-only alias of the one canonical
 * fictional municipality. The API keeps the real municipality/database route
 * and changes only the shell presentation returned to the browser.
 */
export const municipalityThemes = [
  'sirius',
  'vega',
  'rigel',
  'altair',
  'aldebaran',
  'arcturus',
  'capella',
  'antares',
] as const

export type MunicipalityTheme = (typeof municipalityThemes)[number]

type MunicipalityThemeFixture = {
  readonly hostname: string
  readonly sourceHostname: string
  readonly theme: MunicipalityTheme
}

const canonicalFixtureHostname = 'test.dosvit.localhost'

export const municipalityThemeFixtures = Object.fromEntries(
  municipalityThemes.map((theme) => [
    theme,
    {
      hostname: `theme-${theme}.dosvit.localhost`,
      sourceHostname: canonicalFixtureHostname,
      theme,
    },
  ]),
) as Readonly<Record<MunicipalityTheme, MunicipalityThemeFixture>>

export const browserRegressionPresentationAliases = municipalityThemes.map(
  (theme) => municipalityThemeFixtures[theme],
)
