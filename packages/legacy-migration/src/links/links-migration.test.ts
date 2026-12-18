import { readFileSync } from 'node:fs'

import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { createDeterministicTargetId } from '../migration-identity'
import { parseMigrationManifest } from '../migration-manifest'
import { buildLinksPlan } from './build-links-plan'
import { runLinksMigration } from './links-migration'
import {
  type LinksBeta2SourceExport,
  type LinksSourceExport,
  parseLinksSourceExport,
  parseLinksSourceExportJson,
} from './links-source'
import {
  linksVersionDispositions,
  selectLinksSourceAdapter,
} from './links-version'

const readFixture = (name: string): string =>
  readFileSync(new URL(`../../fixtures/links/${name}`, import.meta.url), 'utf8')

const beta2Raw = readFixture('fictional-beta2.export.json')
const beta3Raw = readFixture('fictional-beta3.export.json')
const beta2 = parseLinksSourceExportJson(beta2Raw)
const beta3 = parseLinksSourceExportJson(beta3Raw)
const beta2Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta2.migration.json')),
)
const beta3Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta3.migration.json')),
)

const build = (source = beta2.source, manifest = beta2Manifest) =>
  buildLinksPlan(source, (identity) =>
    createDeterministicTargetId(manifest, identity),
  )

describe('Links legacy migration', () => {
  it('dry-runs both authoritative source variants without target access', async () => {
    const beta2Output = await runLinksMigration({
      mode: 'dry-run',
      source: beta2,
      manifest: beta2Manifest,
    })
    const beta3Output = await runLinksMigration({
      mode: 'dry-run',
      source: beta3,
      manifest: beta3Manifest,
    })

    expect(beta2Output.result).toMatchObject({
      status: 'dry-run',
      reconciliation: { verdict: 'preview' },
    })
    expect(beta2Output.blockers).toEqual([])
    expect(beta2Output.plan.counts).toEqual({
      links: 3,
      active: 2,
      inactive: 1,
      translations: 4,
      relations: 4,
      selectedUkrainianTranslations: 3,
    })
    expect(beta3Output.result).toMatchObject({
      status: 'dry-run',
      reconciliation: { verdict: 'preview' },
    })
    expect(beta3Output.blockers).toEqual([])
    expect(beta3Output.plan.featureEnabled).toBe(false)
    expect(beta3Output.plan.records).toHaveLength(2)
  })

  it('preserves lifecycle, safe URLs, reviewed colors, timestamps, and Ukrainian labels', () => {
    const plan = build()
    expect(plan.records.map(({ value }) => value)).toEqual([
      {
        kind: 'external-link',
        label: 'Портал послуг тестової громади',
        url: 'https://services.test-hromada.test/catalog?lang=uk#start',
        colorToken: 'BlueGreen',
        isActive: true,
        createdAt: '2024-01-01T08:00:00.000Z',
        updatedAt: '2024-02-01T08:00:00.000Z',
      },
      expect.objectContaining({
        label: 'Відкриті дані тестової громади',
        colorToken: 'Orange',
        isActive: true,
      }),
      expect.objectContaining({
        label: 'Архівний сервіс тестової громади',
        colorToken: 'GreyDark',
        isActive: false,
      }),
    ])
    expect(plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'normalized-label' }),
        expect.objectContaining({ code: 'unselected-locale' }),
      ]),
    )
  })

  it('names every tag and enables only the two authoritative adapters', () => {
    expect(linksVersionDispositions).toHaveLength(13)
    expect(
      linksVersionDispositions
        .filter(({ applySupported }) => applySupported)
        .map(({ version }) => version),
    ).toEqual(['2.1.0-beta.2', '2.1.0-beta.3'])
    for (const disposition of linksVersionDispositions.filter(
      ({ applySupported }) => !applySupported,
    )) {
      expect(() => selectLinksSourceAdapter(disposition.version)).toThrow(
        expect.objectContaining({
          code: 'LINKS_SOURCE_VERSION_REQUIRES_REVIEW',
        }),
      )
    }
    expect(() => selectLinksSourceAdapter('3.0.0')).toThrow(
      expect.objectContaining({ code: 'LINKS_SOURCE_VERSION_UNKNOWN' }),
    )
  })

  it('rejects record, schema, table, and source-count drift', () => {
    const changedRecord = JSON.parse(beta2Raw) as LinksSourceExport
    const firstLink = changedRecord.records.links[0]
    if (!firstLink) {
      throw new Error('Fictional Links export has no Link')
    }
    changedRecord.records.links[0] = {
      ...firstLink,
      url: 'https://changed.example.test',
    }
    expect(() => parseLinksSourceExport(changedRecord)).toThrow(
      expect.objectContaining({ code: 'LINKS_RECORDS_CHECKSUM_MISMATCH' }),
    )

    const changedSchema = JSON.parse(beta2Raw) as LinksSourceExport
    changedSchema.manifest.schemaFingerprint = 'a'.repeat(64)
    expect(() => parseLinksSourceExport(changedSchema)).toThrow(
      expect.objectContaining({ code: 'LINKS_SCHEMA_FINGERPRINT_MISMATCH' }),
    )

    const changedTables = JSON.parse(beta2Raw) as LinksSourceExport
    changedTables.manifest.tableNames =
      changedTables.manifest.tableNames.slice(1)
    expect(() => parseLinksSourceExport(changedTables)).toThrow(
      expect.objectContaining({
        code: 'LINKS_SCHEMA_TABLE_INVENTORY_MISMATCH',
      }),
    )

    const changedCounts = JSON.parse(beta2Raw) as LinksSourceExport
    changedCounts.manifest.sourceCounts.Link += 1
    expect(() => parseLinksSourceExport(changedCounts)).toThrow(
      expect.objectContaining({ code: 'LINKS_SOURCE_COUNT_MISMATCH' }),
    )
  })

  it('reports ambiguous relations and target values without guessing', () => {
    if (beta2.source.manifest.sourceVersion !== '2.1.0-beta.2') {
      throw new Error('Fictional beta.2 fixture selected the wrong adapter')
    }
    const source = structuredClone(beta2.source) as LinksBeta2SourceExport
    const firstLink = source.records.links[0]
    const firstTranslation = source.records.translations[0]
    const secondTranslation = source.records.translations[1]
    const firstRelation = source.records.relations[0]
    if (
      !firstLink ||
      !firstTranslation ||
      !secondTranslation ||
      !firstRelation
    ) {
      throw new Error('Fictional Links export is incomplete')
    }
    source.manifest.abandonedPrefixedTables = ['___Link']
    source.records.relations.push(structuredClone(firstRelation))
    source.records.translations.push({
      ...firstTranslation,
      id: 'orphan-translation',
    })
    source.records.translations.push({
      ...secondTranslation,
      id: 'second-ukrainian-translation',
      lang: 'uk',
    })
    source.records.relations.push({
      linkId: firstLink.id,
      translationId: 'second-ukrainian-translation',
    })
    source.records.links[0] = {
      ...firstLink,
      url: 'javascript:alert(1)',
      color: 'UnknownThemeColor',
    }
    const plan = build(source)

    expect(plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'abandoned-migration-residue' }),
        expect.objectContaining({ code: 'duplicate-relation' }),
        expect.objectContaining({ code: 'orphan-translation' }),
        expect.objectContaining({ code: 'missing-ukrainian-translation' }),
        expect.objectContaining({ code: 'invalid-target-url' }),
        expect.objectContaining({ code: 'invalid-color-token' }),
      ]),
    )
  })

  it('keeps inactive assignment separate from retained application data', () => {
    const plan = build(beta3.source, beta3Manifest)
    expect(plan.featureEnabled).toBe(false)
    expect(plan.routes).toEqual([])
    expect(plan.records).toHaveLength(2)
  })

  it('rejects the wrong municipality database before target writes', async () => {
    const wrongTenant = {
      query: async () => ({
        rows: [{ municipality_id: '00000000-0000-4000-8000-000000000999' }],
      }),
    } as unknown as Client

    await expect(
      runLinksMigration({
        mode: 'apply',
        source: beta2,
        manifest: beta2Manifest,
        client: wrongTenant,
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
  })

  it('keeps municipality, database, and source version in stable identity', () => {
    const identity = {
      entityType: 'external-link',
      legacyId: 'legacy-link-beta2-1',
    }
    const stable = createDeterministicTargetId(beta2Manifest, identity)
    expect(
      createDeterministicTargetId(structuredClone(beta2Manifest), identity),
    ).toBe(stable)
    expect(
      createDeterministicTargetId(
        { ...beta2Manifest, municipalityId: beta3Manifest.municipalityId },
        identity,
      ),
    ).not.toBe(stable)
    expect(
      createDeterministicTargetId(
        {
          ...beta2Manifest,
          source: { ...beta2Manifest.source, database: 'another-links-source' },
        },
        identity,
      ),
    ).not.toBe(stable)
  })
})
