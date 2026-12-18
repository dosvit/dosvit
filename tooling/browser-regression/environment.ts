import {
  type MunicipalityTheme,
  municipalityThemeFixtures,
  municipalityThemes,
} from './theme-fixtures'

const readPort = (name: string, fallback: number): string => {
  const raw = process.env[name]?.trim()
  const value = raw ? Number(raw) : fallback
  if (!Number.isInteger(value) || value < 1 || value > 65_535) {
    throw new Error(`${name} must be an integer between 1 and 65535.`)
  }
  return String(value)
}

const apiPort = readPort('DOSVIT_BROWSER_API_PORT', 4510)
const publicPort = readPort('DOSVIT_BROWSER_PUBLIC_PORT', 4511)
const adminPort = readPort('DOSVIT_BROWSER_ADMIN_PORT', 4512)

export const apiOrigin = `http://127.0.0.1:${apiPort}`
export type BrowserSurface = 'admin' | 'public'

/**
 * Builds an origin for a real municipality hostname. Workflow and isolation
 * tests must use this instead of a presentation-only theme alias.
 */
export const municipalityTenantOrigin = (
  hostname: string,
  surface: BrowserSurface,
): string =>
  `http://${hostname}:${surface === 'admin' ? adminPort : publicPort}`

export const publicOrigin = municipalityTenantOrigin(
  'test.dosvit.localhost',
  'public',
)
export const adminOrigin = municipalityTenantOrigin(
  'test.dosvit.localhost',
  'admin',
)

/**
 * Browser-only presentation hosts for every design theme. The API maps these
 * aliases to one canonical fictional tenant before opening its database, so
 * adding theme coverage cannot silently add or share tenant databases.
 */
export const municipalityThemeOrigins = Object.fromEntries(
  municipalityThemes.map((theme) => {
    const hostname = municipalityThemeFixtures[theme].hostname
    return [
      theme,
      {
        admin: `http://${hostname}:${adminPort}`,
        public: `http://${hostname}:${publicPort}`,
      },
    ]
  }),
) as Readonly<
  Record<MunicipalityTheme, { readonly admin: string; readonly public: string }>
>

export type { MunicipalityTheme } from './theme-fixtures'
