import type { ReadyMunicipality } from '@dosvit/database/runtime'

type Environment = Readonly<Record<string, string | undefined>>

export type BrowserRegressionPresentationAlias = {
  readonly hostname: string
  readonly sourceHostname: string
  readonly theme: string
}

export type BrowserRegressionPresentationAliases = ReadonlyMap<
  string,
  BrowserRegressionPresentationAlias
>

export type BrowserRegressionMunicipalityResolution = {
  readonly municipality: ReadyMunicipality
  readonly presentation: {
    readonly hostname: string
    readonly theme: string
  }
}

type ReadyMunicipalityResolver = (
  hostname: string,
) => Promise<ReadyMunicipality | null>

const hostnamePattern =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u
const themePattern = /^[a-z][a-z0-9-]{0,39}$/u
const aliasKeys = ['hostname', 'sourceHostname', 'theme'] as const

const requireRecord = (
  value: unknown,
  index: number,
): Readonly<Record<string, unknown>> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(
      `Browser-regression presentation alias ${index} must be an object.`,
    )
  }
  return value as Readonly<Record<string, unknown>>
}

const requireExactKeys = (
  record: Readonly<Record<string, unknown>>,
  index: number,
): void => {
  const keys = Object.keys(record).sort()
  const expected = [...aliasKeys].sort()
  if (
    keys.length !== expected.length ||
    keys.some((key, keyIndex) => key !== expected[keyIndex])
  ) {
    throw new Error(
      `Browser-regression presentation alias ${index} has unsupported fields.`,
    )
  }
}

const requireHostname = (
  record: Readonly<Record<string, unknown>>,
  key: 'hostname' | 'sourceHostname',
  index: number,
): string => {
  const value = record[key]
  if (
    typeof value !== 'string' ||
    value !== value.toLowerCase() ||
    !hostnamePattern.test(value)
  ) {
    throw new Error(
      `Browser-regression presentation alias ${index} ${key} must be a lowercase hostname.`,
    )
  }
  return value
}

const requireTheme = (
  record: Readonly<Record<string, unknown>>,
  index: number,
): string => {
  const value = record.theme
  if (typeof value !== 'string' || !themePattern.test(value)) {
    throw new Error(
      `Browser-regression presentation alias ${index} theme is invalid.`,
    )
  }
  return value
}

const parseAliasesJson = (raw: string): readonly unknown[] => {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new Error(
      'DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES must be valid JSON.',
    )
  }
  if (!Array.isArray(value) || value.length < 1 || value.length > 16) {
    throw new Error(
      'DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES must contain 1 to 16 aliases.',
    )
  }
  return value
}

/**
 * Parses browser-only presentation aliases at the process boundary. An alias
 * may never shadow its source hostname, and host/theme identities are unique.
 */
export const loadBrowserRegressionPresentationAliases = (
  environment: Environment,
): BrowserRegressionPresentationAliases => {
  const raw = environment.DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES?.trim()
  if (!raw) {
    throw new Error(
      'DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES is required in browser-regression mode.',
    )
  }

  const aliases = new Map<string, BrowserRegressionPresentationAlias>()
  const themes = new Set<string>()
  for (const [index, value] of parseAliasesJson(raw).entries()) {
    const record = requireRecord(value, index)
    requireExactKeys(record, index)
    const hostname = requireHostname(record, 'hostname', index)
    const sourceHostname = requireHostname(record, 'sourceHostname', index)
    const theme = requireTheme(record, index)

    if (hostname === sourceHostname) {
      throw new Error(
        `Browser-regression presentation alias ${hostname} must not shadow its source hostname.`,
      )
    }
    if (aliases.has(hostname)) {
      throw new Error(
        `Browser-regression presentation hostname ${hostname} is duplicated.`,
      )
    }
    if (themes.has(theme)) {
      throw new Error(
        `Browser-regression presentation theme ${theme} is duplicated.`,
      )
    }

    const alias = { hostname, sourceHostname, theme }
    aliases.set(hostname, alias)
    themes.add(theme)
  }
  return aliases
}

/**
 * Resolves the real municipality first and returns presentation-only fields
 * separately. Tenant repositories always receive the untouched database route.
 */
export const resolveBrowserRegressionMunicipality = async (
  rawHostname: string,
  aliases: BrowserRegressionPresentationAliases | undefined,
  resolveReadyMunicipality: ReadyMunicipalityResolver,
): Promise<BrowserRegressionMunicipalityResolution | null> => {
  const requestedHostname = rawHostname.trim().toLowerCase()
  const alias = aliases?.get(requestedHostname)
  const municipality = await resolveReadyMunicipality(
    alias?.sourceHostname ?? rawHostname,
  )
  if (!municipality) return null

  return {
    municipality,
    presentation: alias
      ? { hostname: alias.hostname, theme: alias.theme }
      : { hostname: municipality.hostname, theme: municipality.theme },
  }
}
