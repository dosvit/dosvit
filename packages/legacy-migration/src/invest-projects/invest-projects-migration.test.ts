import { readFileSync } from 'node:fs'

import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import {
  createFictionalInvestmentProjectsObjectTransfer,
  fictionalInvestmentProjectsObjectBytes,
} from '../../fixtures/invest-projects/fictional-object-transfer'
import { createDeterministicTargetId } from '../migration-identity'
import { parseMigrationManifest } from '../migration-manifest'
import { buildInvestmentProjectsPlan } from './build-invest-projects-plan'
import { runInvestmentProjectsMigration } from './invest-projects-migration'
import type { InvestmentProjectsObjectTransfer } from './invest-projects-object-transfer'
import {
  type InvestmentProjectsSourceExport,
  investmentProjectsSchemaFingerprints,
  parseInvestmentProjectsSourceExport,
  parseInvestmentProjectsSourceExportJson,
} from './invest-projects-source'
import { validateInvestmentProjectsTerritorialUnits } from './invest-projects-territorial-units'
import { selectInvestmentProjectsSourceAdapter } from './invest-projects-version'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/invest-projects/${name}`, import.meta.url),
    'utf8',
  )

const beta7Raw = readFixture('fictional-beta7.export.json')
const beta5Raw = readFixture('fictional-beta5.export.json')
const beta7 = parseInvestmentProjectsSourceExportJson(beta7Raw)
const beta5 = parseInvestmentProjectsSourceExportJson(beta5Raw)
const beta7Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta7.migration.json')),
)
const beta5Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta5.migration.json')),
)

const build = (source = beta7.source, manifest = beta7Manifest) =>
  buildInvestmentProjectsPlan(source, (identity) =>
    createDeterministicTargetId(manifest, identity),
  )

describe('Investment Projects legacy migration', () => {
  it('dry-runs the complete beta.7 graph with exact rows, routes, objects, and budgets', async () => {
    const output = await runInvestmentProjectsMigration({
      mode: 'dry-run',
      source: beta7,
      manifest: beta7Manifest,
      objectTransfer:
        createFictionalInvestmentProjectsObjectTransfer().transfer,
    })

    expect(output.result).toMatchObject({
      status: 'dry-run',
      reconciliation: { verdict: 'preview' },
    })
    expect(output.blockers).toEqual([])
    expect(output.plan.counts).toEqual({
      category: 2,
      'funding-source': 2,
      tag: 2,
      'stored-object': 3,
      project: 3,
      address: 3,
      'project-tag': 3,
      'gallery-item': 1,
      document: 1,
    })
    expect(output.plan.routes).toEqual([
      '/invest-projects',
      '/invest-projects/soniachna-testova-stantsiia',
    ])
    expect(output.plan.budget).toEqual({
      count: 3,
      minimum: '0',
      maximum: '1500000',
      sum: '2250000',
    })
    expect(output.objectTransfer).toMatchObject({
      verified: 3,
      copied: 0,
      objects: expect.arrayContaining([
        expect.objectContaining({
          byteSize: 71,
          sha256:
            'f9a144bbd83511d9223eab016b6c0c724c9f2dcd2d1793d0fbb9348119eb36a5',
        }),
      ]),
    })
  })

  it('maps Ukrainian content, source-timezone dates, rich text, relations, and visibility exactly', () => {
    const plan = build()
    const project = plan.records.find(
      ({ identity }) => identity.legacyId === 'legacy-project-solar',
    )
    expect(project?.value).toMatchObject({
      kind: 'project',
      lifecycle: 'published',
      title: 'Сонячна тестова станція',
      descriptionHtml:
        '<p>Повністю вигаданий <strong>інвестиційний проєкт</strong>.</p>',
      creationOn: '2025-01-01',
      implementationOn: '2025-02-01',
      completionOn: '2025-12-31',
      budgetAmount: '1500000',
    })
    expect(plan.addressDecisions).toEqual(
      expect.arrayContaining([
        {
          projectLegacyId: 'legacy-project-solar',
          decision: 'singular-equals-plural',
          sourceAddressLegacyIds: [
            'legacy-address-promin',
            'legacy-address-manual',
            'legacy-address-promin-singular',
          ],
          importedAddressLegacyIds: [
            'legacy-address-promin',
            'legacy-address-manual',
          ],
        },
      ]),
    )
    expect(
      plan.records.filter(({ value }) => value.kind === 'stored-object'),
    ).toHaveLength(3)
    expect(plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'warning',
          code: 'orphan-source-row',
          legacyId: 'legacy-address-orphan',
        }),
        expect.objectContaining({
          severity: 'warning',
          code: 'orphan-source-row',
          legacyId: 'legacy-file-orphan-beta7',
        }),
      ]),
    )
  })

  it('imports beta.5 disabled data without enabling it and uses singular Address fallback', async () => {
    const output = await runInvestmentProjectsMigration({
      mode: 'dry-run',
      source: beta5,
      manifest: beta5Manifest,
      objectTransfer:
        createFictionalInvestmentProjectsObjectTransfer().transfer,
    })
    expect(output.blockers).toEqual([])
    expect(output.plan).toMatchObject({
      sourceVersion: '2.1.2-beta.5',
      sourceAdapter: 'prisma-2.1.2-beta.5',
      featureEnabled: false,
      routes: ['/invest-projects'],
      counts: { project: 1, address: 1, 'stored-object': 1 },
      addressDecisions: [
        {
          projectLegacyId: 'legacy-beta5-project',
          decision: 'singular-fallback',
          sourceAddressLegacyIds: ['legacy-beta5-address'],
          importedAddressLegacyIds: ['legacy-beta5-address'],
        },
      ],
    })
  })

  it('selects only exact beta.5 and beta.7 adapters with their explicit shared fingerprint', () => {
    expect(selectInvestmentProjectsSourceAdapter('2.1.2-beta.5')).toBe(
      'prisma-2.1.2-beta.5',
    )
    expect(selectInvestmentProjectsSourceAdapter('2.1.2-beta.7')).toBe(
      'prisma-2.1.2-beta.7',
    )
    expect(investmentProjectsSchemaFingerprints['2.1.2-beta.5']).toBe(
      investmentProjectsSchemaFingerprints['2.1.2-beta.7'],
    )
    expect(() => selectInvestmentProjectsSourceAdapter('2.1.2-beta.6')).toThrow(
      expect.objectContaining({
        code: 'INVEST_PROJECTS_SOURCE_VERSION_UNKNOWN',
      }),
    )
    expect(() => selectInvestmentProjectsSourceAdapter('2.1.2-beta.8')).toThrow(
      expect.objectContaining({
        code: 'INVEST_PROJECTS_SOURCE_VERSION_UNKNOWN',
      }),
    )
  })

  it('rejects schema, table, records, objects, count, and strict-shape drift', () => {
    const schema = JSON.parse(beta7Raw) as InvestmentProjectsSourceExport
    schema.manifest.schemaFingerprint = 'a'.repeat(64)
    expect(() => parseInvestmentProjectsSourceExport(schema)).toThrow(
      expect.objectContaining({
        code: 'INVEST_PROJECTS_SCHEMA_FINGERPRINT_MISMATCH',
      }),
    )

    const tables = JSON.parse(beta7Raw) as InvestmentProjectsSourceExport
    tables.manifest.tableNames = tables.manifest.tableNames.slice(1)
    expect(() => parseInvestmentProjectsSourceExport(tables)).toThrow(
      expect.objectContaining({
        code: 'INVEST_PROJECTS_SCHEMA_TABLE_INVENTORY_MISMATCH',
      }),
    )

    const records = JSON.parse(beta7Raw) as InvestmentProjectsSourceExport
    const project = records.records.projects[0]
    if (!project) {
      throw new Error('Fictional beta.7 export has no Project')
    }
    records.records.projects[0] = { ...project, budget: project.budget + 1 }
    expect(() => parseInvestmentProjectsSourceExport(records)).toThrow(
      expect.objectContaining({
        code: 'INVEST_PROJECTS_RECORDS_CHECKSUM_MISMATCH',
      }),
    )

    const objects = JSON.parse(beta7Raw) as InvestmentProjectsSourceExport
    objects.manifest.objectsChecksum = 'b'.repeat(64)
    expect(() => parseInvestmentProjectsSourceExport(objects)).toThrow(
      expect.objectContaining({
        code: 'INVEST_PROJECTS_OBJECTS_CHECKSUM_MISMATCH',
      }),
    )

    const counts = JSON.parse(beta7Raw) as InvestmentProjectsSourceExport
    counts.manifest.sourceCounts.Project += 1
    expect(() => parseInvestmentProjectsSourceExport(counts)).toThrow(
      expect.objectContaining({
        code: 'INVEST_PROJECTS_SOURCE_COUNT_MISMATCH',
      }),
    )

    const unknown = JSON.parse(beta7Raw) as InvestmentProjectsSourceExport & {
      unexpected?: boolean
    }
    unknown.unexpected = true
    expect(() => parseInvestmentProjectsSourceExport(unknown)).toThrow()
  })

  it('turns residue, unresolved references, and address ambiguity into apply blockers', () => {
    const changed = structuredClone(beta7.source)
    changed.manifest.abandonedPrefixedTables = ['___Project', '____Tags']
    const project = changed.records.projects[0]
    const singular = changed.records.addresses.find(
      ({ id }) => id === 'legacy-address-promin-singular',
    )
    if (!project || !singular) {
      throw new Error('Fictional beta.7 relations are incomplete')
    }
    project.categoryId = 'missing-category'
    project.territorialUnit = 'missing-territorial-unit'
    singular.street = 'Distinct deprecated street'
    const plan = build(changed)
    expect(plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'abandoned-migration-residue' }),
        expect.objectContaining({ code: 'invalid-reference' }),
        expect.objectContaining({ code: 'unresolved-territorial-unit' }),
        expect.objectContaining({ code: 'conflicting-address' }),
      ]),
    )
  })

  it('stops blocker-bearing apply before target or object access', async () => {
    const changed = structuredClone(beta7.source)
    changed.manifest.abandonedPrefixedTables = ['___Project']
    const blockedSource = { ...beta7, source: changed }
    const fixture = createFictionalInvestmentProjectsObjectTransfer()
    let queried = false
    const client = {
      query: async () => {
        queried = true
        throw new Error('Target must not be accessed')
      },
    } as unknown as Client
    await expect(
      runInvestmentProjectsMigration({
        mode: 'apply',
        source: blockedSource,
        manifest: beta7Manifest,
        client,
        objectTransfer: fixture.transfer,
      }),
    ).rejects.toMatchObject({ code: 'INVEST_PROJECTS_UNRESOLVED_BLOCKERS' })
    expect(queried).toBe(false)
    expect(fixture.calls.copies).toBe(0)
  })

  it('fails source-byte mismatch before any target write', async () => {
    const fixture = createFictionalInvestmentProjectsObjectTransfer()
    const wrongTransfer: InvestmentProjectsObjectTransfer = {
      reader: {
        read: async (source) => {
          const key = `${source.storageArea}/${source.objectKey}`
          if (key.endsWith('cover.svg')) {
            return new TextEncoder().encode('wrong bytes')
          }
          return fictionalInvestmentProjectsObjectBytes.get(key) ?? null
        },
      },
      copier: fixture.transfer.copier,
    }
    await expect(
      runInvestmentProjectsMigration({
        mode: 'dry-run',
        source: beta7,
        manifest: beta7Manifest,
        objectTransfer: wrongTransfer,
      }),
    ).rejects.toMatchObject({ code: 'INVEST_PROJECTS_SOURCE_OBJECT_MISMATCH' })
    expect(fixture.calls.copies).toBe(0)
  })

  it('rejects a wrong municipality database before copying an object', async () => {
    const fixture = createFictionalInvestmentProjectsObjectTransfer()
    const wrongTenantClient = {
      query: async () => ({
        rows: [{ municipality_id: '00000000-0000-4000-8000-000000000999' }],
      }),
    } as unknown as Client
    await expect(
      runInvestmentProjectsMigration({
        mode: 'apply',
        source: beta7,
        manifest: beta7Manifest,
        client: wrongTenantClient,
        objectTransfer: fixture.transfer,
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
    expect(fixture.calls.copies).toBe(0)
  })

  it('requires platform validation for every reviewed territorial UUID before object copy', async () => {
    const fixture = createFictionalInvestmentProjectsObjectTransfer()
    const tenantClient = {
      query: async () => ({
        rows: [{ municipality_id: beta7Manifest.municipalityId }],
      }),
    } as unknown as Client
    await expect(
      runInvestmentProjectsMigration({
        mode: 'apply',
        source: beta7,
        manifest: beta7Manifest,
        client: tenantClient,
        objectTransfer: fixture.transfer,
      }),
    ).rejects.toMatchObject({
      code: 'INVEST_PROJECTS_TERRITORIAL_VALIDATOR_REQUIRED',
    })
    expect(fixture.calls.copies).toBe(0)

    const calls: string[][] = []
    await validateInvestmentProjectsTerritorialUnits({
      municipalityId: beta7Manifest.municipalityId,
      territorialUnitIds: [
        '21000000-0000-4000-8000-000000000003',
        '21000000-0000-4000-8000-000000000001',
        '21000000-0000-4000-8000-000000000003',
      ],
      validator: {
        findMissing: async ({ territorialUnitIds }) => {
          calls.push([...territorialUnitIds])
          return []
        },
      },
    })
    expect(calls).toEqual([
      [
        '21000000-0000-4000-8000-000000000001',
        '21000000-0000-4000-8000-000000000003',
      ],
    ])
    await expect(
      validateInvestmentProjectsTerritorialUnits({
        municipalityId: beta7Manifest.municipalityId,
        territorialUnitIds: ['21000000-0000-4000-8000-000000000001'],
        validator: {
          findMissing: async ({ territorialUnitIds }) => territorialUnitIds,
        },
      }),
    ).rejects.toMatchObject({
      code: 'INVEST_PROJECTS_TARGET_TERRITORIAL_UNIT_MISSING',
    })
  })

  it('binds stable target IDs to municipality, source database, and exact serving version', () => {
    const identity = {
      entityType: 'investment-project',
      legacyId: 'legacy-project-solar',
    }
    const stable = createDeterministicTargetId(beta7Manifest, identity)
    expect(createDeterministicTargetId(beta7Manifest, identity)).toBe(stable)
    expect(createDeterministicTargetId(beta5Manifest, identity)).not.toBe(
      stable,
    )
    expect(
      createDeterministicTargetId(
        {
          ...beta7Manifest,
          source: {
            ...beta7Manifest.source,
            database: 'another-fictional-source',
          },
        },
        identity,
      ),
    ).not.toBe(stable)
  })
})
