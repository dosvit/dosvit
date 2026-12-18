import type { ReadyMunicipality } from '@dosvit/database/runtime'
import { describe, expect, it, vi } from 'vitest'

import {
  loadBrowserRegressionPresentationAliases,
  resolveBrowserRegressionMunicipality,
} from './browser-regression-presentation'

const aliases = [
  {
    hostname: 'theme-sirius.dosvit.localhost',
    sourceHostname: 'test.dosvit.localhost',
    theme: 'sirius',
  },
  {
    hostname: 'theme-rigel.dosvit.localhost',
    sourceHostname: 'test.dosvit.localhost',
    theme: 'rigel',
  },
] as const

const municipality = {
  id: '00000000-0000-4000-8000-000000000001',
  key: 'test-hromada',
  name: 'Вигадана тестова громада',
  shortName: 'Вигадана громада',
  regionName: 'Неіснуюча область',
  timezone: 'Europe/Kyiv',
  theme: 'sirius',
  defaultFeatureKey: 'municipality-profile',
  logtoOrganizationId: 'org_test_hromada',
  menuEnabled: true,
  hostname: 'test.dosvit.localhost',
  branding: {
    metaTitle: null,
    metaDescription: null,
    logoObjectId: null,
    shareImageObjectId: null,
  },
  enabledFeatures: [],
  databaseRoute: {
    municipalityId: '00000000-0000-4000-8000-000000000001',
    clusterKey: 'local-primary',
    databaseName: 'dosvit_test_hromada',
    databaseRole: 'dosvit_test_hromada',
  },
} as const satisfies ReadyMunicipality

const environment = {
  DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES: JSON.stringify(aliases),
}

describe('browser-regression municipality presentation aliases', () => {
  it('parses unique, explicit browser-only aliases', () => {
    const result = loadBrowserRegressionPresentationAliases(environment)

    expect([...result.values()]).toEqual(aliases)
  })

  it('rejects malformed, ambiguous, or registry-shadowing aliases', () => {
    expect(() => loadBrowserRegressionPresentationAliases({})).toThrow(
      /is required/u,
    )
    expect(() =>
      loadBrowserRegressionPresentationAliases({
        DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES: '{',
      }),
    ).toThrow(/valid JSON/u)
    expect(() =>
      loadBrowserRegressionPresentationAliases({
        DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES: JSON.stringify([
          { ...aliases[0], unsupported: true },
        ]),
      }),
    ).toThrow(/unsupported fields/u)
    expect(() =>
      loadBrowserRegressionPresentationAliases({
        DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES: JSON.stringify([
          aliases[0],
          { ...aliases[1], theme: aliases[0].theme },
        ]),
      }),
    ).toThrow(/theme sirius is duplicated/u)
    expect(() =>
      loadBrowserRegressionPresentationAliases({
        DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES: JSON.stringify([
          {
            ...aliases[0],
            hostname: aliases[0].sourceHostname,
          },
        ]),
      }),
    ).toThrow(/must not shadow/u)
  })

  it('keeps the real tenant route while projecting only shell fields', async () => {
    const parsedAliases = loadBrowserRegressionPresentationAliases(environment)
    const resolveReadyMunicipality = vi.fn(async (hostname: string) =>
      hostname === municipality.hostname ? municipality : null,
    )

    const result = await resolveBrowserRegressionMunicipality(
      aliases[1].hostname,
      parsedAliases,
      resolveReadyMunicipality,
    )

    expect(resolveReadyMunicipality).toHaveBeenCalledExactlyOnceWith(
      municipality.hostname,
    )
    expect(result).toEqual({
      municipality,
      presentation: {
        hostname: aliases[1].hostname,
        theme: aliases[1].theme,
      },
    })
    expect(result?.municipality.databaseRoute).toBe(municipality.databaseRoute)
  })

  it('uses ordinary registry routing when no presentation alias matches', async () => {
    const resolveReadyMunicipality = vi.fn(async (hostname: string) =>
      hostname === municipality.hostname ? municipality : null,
    )

    await expect(
      resolveBrowserRegressionMunicipality(
        municipality.hostname,
        undefined,
        resolveReadyMunicipality,
      ),
    ).resolves.toEqual({
      municipality,
      presentation: {
        hostname: municipality.hostname,
        theme: municipality.theme,
      },
    })
    await expect(
      resolveBrowserRegressionMunicipality(
        'missing.dosvit.localhost',
        undefined,
        resolveReadyMunicipality,
      ),
    ).resolves.toBeNull()
  })
})
