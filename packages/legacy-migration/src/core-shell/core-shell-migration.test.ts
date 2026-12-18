import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { createDeterministicTargetId } from '../migration-identity'
import { buildCoreShellPlan } from './build-core-shell-plan'
import { parseCoreShellExceptions } from './core-shell-exceptions'
import {
  createCoreShellManifest,
  runCoreShellMigration,
} from './core-shell-migration'
import type { LegacyCoreExport } from './core-shell-model'
import { parseMysqlCoreExport } from './mysql-core-export'

const rawFixture = readFileSync(
  new URL('../../fixtures/core-shell/fictional-core.sql', import.meta.url),
  'utf8',
)
const exceptionFixture = JSON.parse(
  readFileSync(
    new URL(
      '../../fixtures/core-shell/fictional-core.exceptions.json',
      import.meta.url,
    ),
    'utf8',
  ),
)
const exportChecksum = createHash('sha256').update(rawFixture).digest('hex')
const manifest = createCoreShellManifest({
  sourceDatabase: 'fictional-core',
  sourceVersion: 'fixture-v1',
  exportChecksum,
})
const source = parseMysqlCoreExport(rawFixture)
const exceptions = parseCoreShellExceptions(exceptionFixture)
const targetIdFor = (identity: {
  readonly entityType: string
  readonly legacyId: string
}) => createDeterministicTargetId(manifest, identity)

const expectCoreError = (action: () => unknown, code: string): void => {
  try {
    action()
  } catch (error) {
    expect(error).toMatchObject({ code })
    return
  }
  throw new Error(`Expected Core import error ${code}`)
}

describe('Core shell migration', () => {
  it('never materializes secret, contact, address, or person columns', () => {
    const serialized = JSON.stringify(source)

    expect(serialized).not.toContain('secret-never-return')
    expect(serialized).not.toContain('address-never-return')
    expect(serialized).not.toContain('phone-never-return')
    expect(serialized).not.toContain('email-never-return')
    expect(serialized).not.toContain('person-name-never-return')
  })

  it('builds a deterministic current-client plan from authoritative rows', () => {
    const first = buildCoreShellPlan(source, exceptions, targetIdFor)
    const second = buildCoreShellPlan(
      structuredClone(source),
      exceptions,
      targetIdFor,
    )

    expect(first).toEqual(second)
    expect(first.issues).toEqual([])
    expect(first.excluded).toMatchObject({
      softDeletedMunicipalities: 1,
      historicalModuleLinks: 1,
      unsupportedSourceColumns: 'not-read',
    })
    expect(first.counts).toMatchObject({
      municipality: 1,
      domain: 1,
      feature: 2,
      'legacy-route': 2,
      'territorial-unit': 1,
      'municipality-geography': 1,
    })

    const municipality = first.records.find(
      (record) => record.value.kind === 'municipality',
    )
    expect(municipality?.value).toMatchObject({
      theme: 'vega',
      defaultFeatureKey: 'news',
      menuEnabled: true,
    })

    const features = first.records
      .filter((record) => record.value.kind === 'feature')
      .map((record) => record.value)
    expect(features).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          featureKey: 'news',
          enabled: true,
          navigationEnabled: true,
          navigationOrder: 2,
          adminNavigationEnabled: true,
        }),
        expect.objectContaining({
          featureKey: 'static-pages',
          enabled: false,
          navigationEnabled: true,
          navigationOrder: 4,
          extendedNavigationEnabled: true,
          extendedNavigationOrder: 1,
        }),
      ]),
    )
  })

  it('canonicalizes legacy feature aliases in enablement, menus, and default routing', () => {
    const aliased: LegacyCoreExport = {
      ...structuredClone(source),
      modules: source.modules.map((module) => ({
        ...module,
        name:
          module.name === 'news'
            ? 'cc-structure'
            : module.name === 'static-pages'
              ? 'pb-integration'
              : module.name,
      })),
      settings: source.settings.map((setting) => {
        if (setting.name === 'layout' && setting.key === 'navigation') {
          return {
            ...setting,
            value: {
              menuDisabled: false,
              defaultMainPage: 'cc-structure',
            },
          }
        }
        if (setting.name === 'menu' && setting.key === 'general') {
          return {
            ...setting,
            value: [
              { module: 'cc-structure', sort: 2 },
              { module: 'pb-integration', sort: 4 },
            ],
          }
        }
        if (setting.name === 'menu' && setting.key === 'extended') {
          return {
            ...setting,
            value: [{ module: 'pb-integration', sort: 1 }],
          }
        }
        return setting
      }),
    }

    const plan = buildCoreShellPlan(aliased, exceptions, targetIdFor)
    const municipality = plan.records.find(
      (record) => record.value.kind === 'municipality',
    )
    expect(municipality?.value).toMatchObject({
      defaultFeatureKey: 'community-structure',
    })
    const features = plan.records
      .filter((record) => record.value.kind === 'feature')
      .map((record) => record.value)
    expect(features).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          featureKey: 'community-structure',
          navigationOrder: 2,
        }),
        expect.objectContaining({
          featureKey: 'participation-budget',
          navigationOrder: 4,
          extendedNavigationOrder: 1,
        }),
      ]),
    )
    expect(JSON.stringify(plan.records)).not.toContain('"cc-structure"')
    expect(JSON.stringify(plan.records)).not.toContain('"pb-integration"')
  })

  it('dry-runs through the shared migration engine without target access', async () => {
    const output = await runCoreShellMigration({
      mode: 'dry-run',
      source,
      exceptions,
      manifest,
    })

    expect(output.result.status).toBe('dry-run')
    expect(output.result.load).toEqual({
      inserted: 0,
      updated: 0,
      unchanged: 0,
    })
    expect(output.result.evidence.loadedRecordCount).toBe(
      output.plan.records.length,
    )
    expect(output.result.reconciliation?.comparisons).toContainEqual({
      name: 'unresolved-invalid-domain',
      expected: 0,
      actual: 0,
      matches: true,
    })
  })

  it('reports ambiguous source facts until explicit exceptions resolve them', () => {
    const ambiguous = structuredClone(source) as LegacyCoreExport
    const municipality = ambiguous.municipalities[0]
    if (!municipality) {
      throw new Error('Fictional municipality fixture is missing')
    }
    const changed: LegacyCoreExport = {
      ...ambiguous,
      municipalities: [
        {
          ...municipality,
          domains: ['https://fictional-hromada.example.test/old'],
        },
      ],
      settings: [
        ...ambiguous.settings,
        {
          legacyId: '99',
          municipalityLegacyId: municipality.legacyId,
          name: 'layout',
          key: 'navigation',
          value: { menuDisabled: true, defaultMainPage: 'static-pages' },
        },
      ],
    }

    const blocked = buildCoreShellPlan(changed, exceptions, targetIdFor)
    expect(blocked.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['invalid-domain', 'conflicting-navigation']),
    )

    const resolved = buildCoreShellPlan(
      changed,
      parseCoreShellExceptions({
        version: 1,
        municipalities: {
          '100': {
            domainHostnames: ['fictional-hromada.example.test'],
            navigationSettingLegacyId: '2',
          },
        },
      }),
      targetIdFor,
    )
    expect(resolved.issues).toEqual([])
  })

  it('rejects unused exceptions and overrides for already-valid domains', () => {
    expectCoreError(
      () =>
        buildCoreShellPlan(
          source,
          parseCoreShellExceptions({
            version: 1,
            municipalities: {
              '999': {
                featureStates: {
                  news: { decision: 'disabled' },
                },
              },
            },
          }),
          targetIdFor,
        ),
      'CORE_EXCEPTION_UNUSED',
    )

    expectCoreError(
      () =>
        buildCoreShellPlan(
          source,
          parseCoreShellExceptions({
            version: 1,
            municipalities: {
              '100': {
                domainHostnames: ['unreviewed-override.example.test'],
              },
            },
          }),
          targetIdFor,
        ),
      'CORE_EXCEPTION_UNUSED',
    )
  })

  it('requires an explicit authoritative source row when enabling a transition-only feature', () => {
    const transitionOnly: LegacyCoreExport = {
      ...source,
      moduleLinks: source.moduleLinks.map((link) =>
        link.legacyId === '10000' ? { ...link, status: 'suspended' } : link,
      ),
    }

    const enabled = buildCoreShellPlan(
      transitionOnly,
      parseCoreShellExceptions({
        version: 1,
        municipalities: {
          '100': {
            featureStates: {
              news: {
                decision: 'enabled',
                sourceRecordLegacyId: '10001',
              },
            },
          },
        },
      }),
      targetIdFor,
    )
    const selectedNews = enabled.records.find(
      (record) =>
        record.value.kind === 'feature' && record.value.featureKey === 'news',
    )
    expect(selectedNews?.value).toMatchObject({
      enabled: true,
      createdAt: '2024-03-01T00:00:00.000Z',
      updatedAt: '2024-03-02T00:00:00.000Z',
    })

    const disabled = buildCoreShellPlan(
      transitionOnly,
      parseCoreShellExceptions({
        version: 1,
        municipalities: {
          '100': {
            featureStates: {
              news: { decision: 'disabled' },
            },
          },
        },
      }),
      targetIdFor,
    )
    expect(
      disabled.records.find(
        (record) =>
          record.value.kind === 'feature' && record.value.featureKey === 'news',
      )?.value,
    ).toMatchObject({ enabled: false })

    expectCoreError(
      () =>
        buildCoreShellPlan(
          transitionOnly,
          parseCoreShellExceptions({
            version: 1,
            municipalities: {
              '100': {
                featureStates: {
                  news: {
                    decision: 'enabled',
                    sourceRecordLegacyId: '10002',
                  },
                },
              },
            },
          }),
          targetIdFor,
        ),
      'CORE_EXCEPTION_FEATURE_SOURCE_INVALID',
    )

    expectCoreError(
      () =>
        parseCoreShellExceptions({
          version: 1,
          municipalities: {
            '100': {
              featureStates: {
                news: { decision: 'enabled' },
              },
            },
          },
        }),
      'CORE_EXCEPTIONS_INVALID',
    )
  })
})
