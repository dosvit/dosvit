import { createHash } from 'node:crypto'

import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { createFictionalGenderEqualityMigrationFixture } from '../fixtures/gender-equality/fictional-gender-equality-fixtures'
import {
  type GenderEqualityTransformDecisions,
  parseGenderEqualityTransformDecisions,
} from './gender-equality-decisions'
import {
  createGenderEqualityManifest,
  runGenderEqualityMigration,
} from './gender-equality-migration'
import {
  canonicalGenderEqualityPhysicalDatabaseFingerprint,
  canonicalGenderEqualityPhysicalTableFingerprints,
  checksumGenderEqualitySourceRecords,
  type GenderEqualitySourceExport,
  genderEqualityDatamodelBlobFingerprints,
  genderEqualityDatamodelTreeFingerprint,
  genderEqualitySchemaFingerprint,
  parseGenderEqualitySourceExport,
  parseGenderEqualitySourceExportJson,
} from './gender-equality-source'
import {
  genderEqualityServingCommits,
  genderEqualityVersionDispositions,
  selectGenderEqualitySourceAdapter,
} from './gender-equality-version'

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

const rebind = (
  fixture: ReturnType<typeof createFictionalGenderEqualityMigrationFixture>,
  mutateSource: (source: GenderEqualitySourceExport) => void,
  mutateDecisions: (decisions: GenderEqualityTransformDecisions) => void = () =>
    undefined,
) => {
  const sourceValue = structuredClone(fixture.sourceValue)
  mutateSource(sourceValue)
  sourceValue.manifest.sourceCounts = {
    Article: sourceValue.records.articles.length,
    Settings: sourceValue.records.settings.length,
  }
  sourceValue.manifest.recordsChecksum = checksumGenderEqualitySourceRecords(
    sourceValue.records,
  )
  sourceValue.manifest.physicalTableFingerprints =
    canonicalGenderEqualityPhysicalTableFingerprints(
      sourceValue.manifest.physicalTables,
    )
  sourceValue.manifest.physicalDatabaseFingerprint =
    canonicalGenderEqualityPhysicalDatabaseFingerprint(
      sourceValue.manifest.physicalTableFingerprints,
    )
  const sourceRaw = JSON.stringify(sourceValue)
  const source = parseGenderEqualitySourceExportJson(sourceRaw)
  const decisionsValue = structuredClone(fixture.decisionsValue)
  decisionsValue.sourceExportChecksum = sha256(sourceRaw)
  decisionsValue.physicalDatabaseFingerprint =
    sourceValue.manifest.physicalDatabaseFingerprint
  mutateDecisions(decisionsValue)
  const decisions = parseGenderEqualityTransformDecisions(decisionsValue)
  const manifest = createGenderEqualityManifest({
    municipalityId: sourceValue.manifest.municipalityId,
    municipalityKey: fixture.manifest.municipalityKey,
    sourceDatabase: sourceValue.manifest.sourceDatabase,
    sourceVersion: '0.0.1-beta.2',
    exportChecksum: source.rawChecksum,
    batchSize: fixture.manifest.batchSize,
  })
  return { sourceValue, sourceRaw, source, decisionsValue, decisions, manifest }
}

describe('Gender Equality legacy migration', () => {
  it('repeatably dry-runs rich, sparse, and disabled municipalities', async () => {
    const rich = createFictionalGenderEqualityMigrationFixture('rich')
    const sparse = createFictionalGenderEqualityMigrationFixture('sparse')
    const disabled = createFictionalGenderEqualityMigrationFixture('disabled')
    const outputs = await Promise.all(
      [rich, sparse, disabled].map((fixture) =>
        runGenderEqualityMigration({
          mode: 'dry-run',
          source: fixture.source,
          decisions: fixture.decisions,
          manifest: fixture.manifest,
        }),
      ),
    )

    expect(outputs.map(({ blockers }) => blockers)).toEqual([[], [], []])
    expect(outputs.map(({ result }) => result.status)).toEqual([
      'dry-run',
      'dry-run',
      'dry-run',
    ])
    expect(outputs.map(({ plan }) => plan.records.length)).toEqual([11, 11, 11])
    expect(outputs[0]?.plan.counts).toMatchObject({
      sourceArticles: 10,
      defaultedSections: 0,
      publishedSections: 7,
    })
    expect(outputs[1]?.plan.counts).toMatchObject({
      sourceArticles: 1,
      defaultedSections: 9,
      sourceSettings: 0,
    })
    expect(outputs[2]?.plan).toMatchObject({
      featureEnabled: false,
      publicRoutes: [],
      counts: { sourceArticles: 2, publishedSections: 2 },
    })
    expect(outputs[2]?.plan.publishedSectionKeys).toHaveLength(2)
  })

  it('pins the reviewed beta.2 source, datamodel, and version disposition', () => {
    expect(genderEqualityDatamodelTreeFingerprint).toBe(
      '9c001224b3b397df3ee7bd9c8d12c1881dc167bb',
    )
    expect(genderEqualityDatamodelBlobFingerprints).toEqual({
      'articles.graphql': '687f4d9258741b2a5702b37089895e063062fdf2',
      'settings.graphql': '38cb922d96ab57a49fce0ce8352fd3ef1e70bc4a',
    })
    expect(genderEqualityServingCommits).toEqual({
      '0.0.1-beta.1': '82184d4b83d32176774199e1d551bea2ee5cc613',
      '0.0.1-beta.2': 'a69e555e898434ec7394a9f55dc6b24d0d85db86',
    })
    expect(genderEqualitySchemaFingerprint).toMatch(/^[a-f0-9]{64}$/u)
    expect(
      genderEqualityVersionDispositions.filter(
        ({ applySupported }) => applySupported,
      ),
    ).toEqual([expect.objectContaining({ version: '0.0.1-beta.2' })])
    expect(() => selectGenderEqualitySourceAdapter('0.0.1-beta.1')).toThrow(
      expect.objectContaining({
        code: 'GENDER_EQUALITY_SOURCE_VERSION_REQUIRES_REVIEW',
      }),
    )
    expect(() => selectGenderEqualitySourceAdapter('1.0.0')).toThrow(
      expect.objectContaining({
        code: 'GENDER_EQUALITY_SOURCE_VERSION_UNKNOWN',
      }),
    )
  })

  it('rejects record, logical schema, physical schema, and Core evidence drift', () => {
    const fixture = createFictionalGenderEqualityMigrationFixture('rich')
    const mutate = (apply: (source: GenderEqualitySourceExport) => void) => {
      const source = structuredClone(fixture.sourceValue)
      apply(source)
      return source
    }

    expect(() =>
      parseGenderEqualitySourceExport(
        mutate((source) => {
          const article = source.records.articles[0]
          if (article) article.body = '<p>Unreviewed drift</p>'
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'GENDER_EQUALITY_RECORDS_CHECKSUM_MISMATCH',
      }),
    )
    expect(() =>
      parseGenderEqualitySourceExport(
        mutate((source) => {
          source.manifest.schemaFingerprint = 'a'.repeat(64)
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'GENDER_EQUALITY_SCHEMA_FINGERPRINT_MISMATCH',
      }),
    )
    expect(() =>
      parseGenderEqualitySourceExport(
        mutate((source) => {
          const first = source.manifest.physicalTables.Article.columns[0]
          if (first) first.databaseType = 'varchar(191)'
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'GENDER_EQUALITY_PHYSICAL_TABLE_FINGERPRINT_MISMATCH',
      }),
    )
    expect(() =>
      parseGenderEqualitySourceExport(
        mutate((source) => {
          source.manifest.coreAssignment.status = 'inactive'
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'GENDER_EQUALITY_CORE_ASSIGNMENT_MISMATCH',
      }),
    )
  })

  it('reports unknown, duplicate, residue, and ambiguous Settings evidence', async () => {
    const fixture = createFictionalGenderEqualityMigrationFixture('sparse')
    const rebound = rebind(fixture, (source) => {
      const existing = source.records.articles[0]
      if (!existing) throw new Error('Sparse fixture must contain one Article')
      source.records.articles.push({
        ...existing,
        id: 'fictional-unknown-article',
        type: 'not-a-reviewed-section',
      })
      source.records.articles.push({
        ...existing,
        id: 'fictional-duplicate-article',
      })
      source.records.settings.push(
        {
          id: 'fictional-settings-a',
          newsTagId: null,
          documentsTagId: null,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
        },
        {
          id: 'fictional-settings-b',
          newsTagId: null,
          documentsTagId: null,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
        },
      )
      source.manifest.abandonedV1Artifacts = ['___Article']
    })
    const output = await runGenderEqualityMigration({
      mode: 'dry-run',
      source: rebound.source,
      decisions: rebound.decisions,
      manifest: rebound.manifest,
    })
    expect(output.blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'unknown-section-type' }),
        expect.objectContaining({ code: 'duplicate-section-type' }),
        expect.objectContaining({ code: 'abandoned-migration-residue' }),
        expect.objectContaining({ code: 'missing-decision' }),
        expect.objectContaining({ code: 'decision-conflict' }),
      ]),
    )
  })

  it('requires a source-checksummed review to replace unsupported HTML', async () => {
    const fixture = createFictionalGenderEqualityMigrationFixture('sparse')
    const unsupportedBody = '<iframe src="https://fictional.test"></iframe>'
    const unresolved = rebind(fixture, (source) => {
      const article = source.records.articles[0]
      if (article) article.body = unsupportedBody
    })
    const unresolvedOutput = await runGenderEqualityMigration({
      mode: 'dry-run',
      source: unresolved.source,
      decisions: unresolved.decisions,
      manifest: unresolved.manifest,
    })
    expect(unresolvedOutput.blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-rich-text' }),
      ]),
    )

    const reviewed = rebind(
      fixture,
      (source) => {
        const article = source.records.articles[0]
        if (article) article.body = unsupportedBody
      },
      (decisions) => {
        decisions.richTextReplacements.push({
          articleId: 'fictional-sparse-article-01',
          sourceBodySha256: sha256(unsupportedBody),
          replacementHtml: '<p>Перевірений вигаданий матеріал.</p>',
          reasonCode: 'remove-unsupported-iframe',
        })
      },
    )
    const reviewedOutput = await runGenderEqualityMigration({
      mode: 'dry-run',
      source: reviewed.source,
      decisions: reviewed.decisions,
      manifest: reviewed.manifest,
    })
    expect(reviewedOutput.blockers).toEqual([])
    expect(
      reviewedOutput.plan.records.find(
        ({ value }) =>
          value.kind === 'gender-equality-section' && value.legacyArticleId,
      )?.value,
    ).toMatchObject({ bodyHtml: '<p>Перевірений вигаданий матеріал.</p>' })
  })

  it('keeps fixture bytes, plans, and execution identity deterministic', async () => {
    const first = createFictionalGenderEqualityMigrationFixture('rich')
    const second = createFictionalGenderEqualityMigrationFixture('rich')
    const run = (fixture: typeof first) =>
      runGenderEqualityMigration({
        mode: 'dry-run',
        source: fixture.source,
        decisions: fixture.decisions,
        manifest: fixture.manifest,
      })
    const [firstOutput, secondOutput] = await Promise.all([
      run(first),
      run(second),
    ])
    expect(second.sourceRaw).toBe(first.sourceRaw)
    expect(second.decisionsRaw).toBe(first.decisionsRaw)
    expect(second.manifest).toEqual(first.manifest)
    expect(secondOutput.plan).toEqual(firstOutput.plan)
    expect(secondOutput.executionIdentity).toEqual(
      firstOutput.executionIdentity,
    )
  })

  it('checks authoritative assignment and tenant identity before writes', async () => {
    const fixture = createFictionalGenderEqualityMigrationFixture('sparse')
    let queryCalls = 0
    const wrongTenant = {
      query: async () => {
        queryCalls += 1
        return {
          rows: [{ municipality_id: '00000000-0000-4000-8000-000000000999' }],
        }
      },
    } as unknown as Client
    await expect(
      runGenderEqualityMigration({
        mode: 'apply',
        source: fixture.source,
        decisions: fixture.decisions,
        manifest: fixture.manifest,
        client: wrongTenant,
        assignmentVerifier: async () => undefined,
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
    expect(queryCalls).toBe(1)

    queryCalls = 0
    await expect(
      runGenderEqualityMigration({
        mode: 'apply',
        source: fixture.source,
        decisions: fixture.decisions,
        manifest: fixture.manifest,
        client: wrongTenant,
        assignmentVerifier: async () => {
          throw new Error('fictional authoritative mismatch')
        },
      }),
    ).rejects.toMatchObject({
      code: 'GENDER_EQUALITY_CORE_ASSIGNMENT_MISMATCH',
    })
    expect(queryCalls).toBe(0)
  })
})
