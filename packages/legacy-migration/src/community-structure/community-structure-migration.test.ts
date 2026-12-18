import { describe, expect, it } from 'vitest'

import { createDeterministicTargetId } from '../migration-identity'
import { buildCommunityStructurePlan } from './build-community-structure-plan'
import {
  createCommunityStructureManifest,
  runCommunityStructureMigration,
} from './community-structure-migration'
import {
  checksumCommunityStructureSourceRecords,
  checksumCommunityStructureSourceTables,
  parseCommunityStructureSourceExport,
  type VerifiedCommunityStructureSourceExport,
} from './community-structure-source'
import {
  createCommunityStructureMigrationFixture,
  createCommunityStructureRichMigrationFixture,
  createFictionalCommunityStructureObjectTransfer,
} from './community-structure-test-fixture'
import {
  communityStructureVersionDispositions,
  type SupportedCommunityStructureSourceVersion,
  selectCommunityStructureSourceAdapter,
} from './community-structure-version'

const supported = [
  '0.8.2-beta.15',
  '0.8.2-beta.16',
  '0.8.2-beta.17',
  '0.8.2-beta.20',
  '0.8.2-beta.21',
] as const satisfies readonly SupportedCommunityStructureSourceVersion[]

const manifestFor = (
  version: SupportedCommunityStructureSourceVersion,
  batchSize = 2,
) => {
  const fixture = createCommunityStructureMigrationFixture(version)
  return {
    fixture,
    manifest: createCommunityStructureManifest({
      municipalityId: fixture.municipalityId,
      municipalityKey: fixture.municipalityKey,
      sourceDatabase: fixture.source.source.manifest.sourceDatabase,
      sourceVersion: version,
      exportChecksum: fixture.source.rawChecksum,
      batchSize,
    }),
  }
}

describe('Community Structure legacy migration', () => {
  it('dry-runs all five serving releases with no unresolved blockers', async () => {
    for (const version of supported) {
      const { fixture, manifest } = manifestFor(version)
      const output = await runCommunityStructureMigration({
        mode: 'dry-run',
        source: fixture.source,
        decisions: fixture.decisions,
        manifest,
      })
      expect(output.blockers, version).toEqual([])
      expect(output.result, version).toMatchObject({
        status: 'dry-run',
        reconciliation: { verdict: 'preview' },
      })
      expect(output.plan.counts['community-structure-unit']).toBe(3)
      expect(output.plan.counts['community-structure-hierarchy']).toBe(3)
    }
  })

  it('orders unit, hierarchy, and elected-term phases independently of batch size', async () => {
    const first = manifestFor('0.8.2-beta.21', 1)
    const second = manifestFor('0.8.2-beta.21', 7)
    const [small, large] = await Promise.all([
      runCommunityStructureMigration({
        mode: 'dry-run',
        source: first.fixture.source,
        decisions: first.fixture.decisions,
        manifest: first.manifest,
      }),
      runCommunityStructureMigration({
        mode: 'dry-run',
        source: second.fixture.source,
        decisions: second.fixture.decisions,
        manifest: second.manifest,
      }),
    ])
    expect(small.plan.records).toEqual(large.plan.records)
    expect(small.plan.records.map(({ value }) => value.kind)).toEqual([
      'community-structure-unit',
      'community-structure-unit',
      'community-structure-unit',
      'community-structure-hierarchy',
      'community-structure-hierarchy',
      'community-structure-hierarchy',
      'community-structure-elected-term',
      'community-structure-elected-term',
      'community-structure-elected-term',
    ])
  })

  it('preserves former/current office status while keeping unknown term dates null', () => {
    const { fixture, manifest } = manifestFor('0.8.2-beta.21')
    const plan = buildCommunityStructurePlan(
      fixture.source,
      fixture.decisions,
      (identity) => createDeterministicTargetId(manifest, identity),
    )
    const formerTerms = plan.records.flatMap(({ value }) =>
      value.kind === 'community-structure-elected-term' &&
      value.legacyPersonId === 'unit-deputy'
        ? [value]
        : [],
    )
    expect(formerTerms).toHaveLength(2)
    expect(formerTerms).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          officeStatus: 'former',
          startsOn: null,
          endsOn: null,
          displayAfterEnd: true,
        }),
      ]),
    )
    expect(
      plan.records.find(
        ({ value }) =>
          value.kind === 'community-structure-unit' &&
          value.legacyUnitId === 'unit-head',
      )?.value,
    ).toMatchObject({
      officeStatus: 'current',
      birthDate: '1980-02-03',
      showBirthDate: false,
    })
  })

  it('retains inactive installations but exposes no public routes', async () => {
    const fixture = createCommunityStructureMigrationFixture(
      '0.8.2-beta.17',
      'inactive',
    )
    const manifest = createCommunityStructureManifest({
      municipalityId: fixture.municipalityId,
      municipalityKey: fixture.municipalityKey,
      sourceDatabase: fixture.source.source.manifest.sourceDatabase,
      sourceVersion: '0.8.2-beta.17',
      exportChecksum: fixture.source.rawChecksum,
    })
    const output = await runCommunityStructureMigration({
      mode: 'dry-run',
      source: fixture.source,
      decisions: fixture.decisions,
      manifest,
    })
    expect(output.plan.featureEnabled).toBe(false)
    expect(output.plan.publicRoutes).toEqual([])
    expect(output.plan.records.length).toBeGreaterThan(0)
  })

  it('rejects record, physical schema, and canonical raw-row drift', () => {
    const fixture = createCommunityStructureMigrationFixture('0.8.2-beta.21')
    const changedRecord = structuredClone(fixture.source.source)
    const firstUnit = changedRecord.records.units[0]
    if (!firstUnit) throw new Error('Fixture has no Unit')
    changedRecord.records.units[0] = { ...firstUnit, slug: 'changed' }
    expect(() => parseCommunityStructureSourceExport(changedRecord)).toThrow(
      expect.objectContaining({
        code: 'COMMUNITY_STRUCTURE_RECORDS_CHECKSUM_MISMATCH',
      }),
    )

    const changedSchema = structuredClone(fixture.source.source)
    changedSchema.manifest.schemaFingerprint = 'a'.repeat(64)
    expect(() => parseCommunityStructureSourceExport(changedSchema)).toThrow(
      expect.objectContaining({
        code: 'COMMUNITY_STRUCTURE_SCHEMA_FINGERPRINT_MISMATCH',
      }),
    )

    const changedOrder = structuredClone(fixture.source.source)
    changedOrder.records.relations.unitTranslations.reverse()
    changedOrder.manifest.recordsChecksum =
      checksumCommunityStructureSourceRecords(changedOrder.records)
    changedOrder.manifest.sourceTableChecksums._UnitTranslation =
      checksumCommunityStructureSourceTables(changedOrder.records)
        ._UnitTranslation as string
    expect(() => parseCommunityStructureSourceExport(changedOrder)).toThrow(
      expect.objectContaining({
        code: 'COMMUNITY_STRUCTURE_SOURCE_ROW_ORDER_INVALID',
      }),
    )
  })

  it('plans and byte-verifies the rich photo, file, report, old ReportItem, and Documents graph', async () => {
    for (const version of supported) {
      const fixture = createCommunityStructureRichMigrationFixture(version)
      const manifest = createCommunityStructureManifest({
        municipalityId: fixture.municipalityId,
        municipalityKey: fixture.municipalityKey,
        sourceDatabase: fixture.source.source.manifest.sourceDatabase,
        sourceVersion: version,
        exportChecksum: fixture.source.rawChecksum,
      })
      const memory = createFictionalCommunityStructureObjectTransfer(fixture)
      const output = await runCommunityStructureMigration({
        mode: 'dry-run',
        source: fixture.source,
        decisions: fixture.decisions,
        manifest,
        objectTransfer: memory.transfer,
      })

      expect(output.blockers, version).toEqual([])
      expect(output.objectTransfer).toMatchObject({
        verified: 6,
        copied: 0,
        objects: expect.arrayContaining([
          expect.objectContaining({
            sha256: expect.stringMatching(/^[a-f0-9]{64}$/u),
          }),
        ]),
      })
      expect(output.plan.mediaCounts).toEqual({
        photos: 1,
        files: 2,
        reports: 3,
        documents: 2,
        distinctObjects: 6,
      })
      expect(fixture.source.source.records.files).toHaveLength(7)
      expect(fixture.decisions.fileDispositions).toEqual([
        expect.objectContaining({
          fileId: 'file-unreferenced',
          disposition: 'unreferenced-source-evidence-only',
        }),
      ])
      expect(output.plan.counts).toMatchObject({
        'community-structure-stored-object': 6,
        'community-structure-unit-file': 2,
        'community-structure-unit-report': 3,
        'community-structure-unit-document': 2,
      })
      const fileSort = Object.fromEntries(
        output.plan.records.flatMap(({ identity, value }) =>
          value.kind === 'community-structure-unit-file'
            ? [[identity.legacyId, value.sortOrder] as const]
            : [],
        ),
      )
      expect(fileSort).toEqual({
        'unit-attachment-first': 1,
        'unit-attachment-second': 0,
      })
      expect(
        output.plan.records
          .filter(
            ({ value }) => value.kind === 'community-structure-unit-report',
          )
          .map(({ value }) =>
            value.kind === 'community-structure-unit-report'
              ? [value.title, value.sortOrder]
              : null,
          ),
      ).toEqual([
        ['Сучасний звіт', 0],
        ['Архівний звіт 1', 1],
        ['Архівний звіт 2', 2],
      ])
    }
  })

  it('blocks missing manifested bytes and ambiguous photo cardinality before writes', async () => {
    const fixture = createCommunityStructureRichMigrationFixture()
    const manifest = createCommunityStructureManifest({
      municipalityId: fixture.municipalityId,
      municipalityKey: fixture.municipalityKey,
      sourceDatabase: fixture.source.source.manifest.sourceDatabase,
      sourceVersion: fixture.source.adapter.version,
      exportChecksum: fixture.source.rawChecksum,
    })
    const memory = createFictionalCommunityStructureObjectTransfer(fixture)
    const firstObjectKey =
      fixture.source.source.records.files[0]?.sourceObject?.objectKey
    if (!firstObjectKey) throw new Error('Rich fixture has no source object')
    await expect(
      runCommunityStructureMigration({
        mode: 'dry-run',
        source: fixture.source,
        decisions: fixture.decisions,
        manifest,
        objectTransfer: {
          ...memory.transfer,
          reader: {
            read: async (source) =>
              source.objectKey === firstObjectKey
                ? null
                : memory.transfer.reader.read(source),
          },
        },
      }),
    ).rejects.toMatchObject({
      code: 'COMMUNITY_STRUCTURE_SOURCE_OBJECT_MISSING',
    })

    const ambiguous = structuredClone(
      fixture.source,
    ) as VerifiedCommunityStructureSourceExport
    ambiguous.source.records.relations.unitPhotos.push({
      a: 'file-unit-first',
      b: 'unit-head',
    })
    const plan = buildCommunityStructurePlan(
      ambiguous,
      fixture.decisions,
      (identity) => createDeterministicTargetId(manifest, identity),
    )
    expect(plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'blocker',
          code: 'conflicting-source-relation',
          entityType: 'Unit',
          path: 'photo',
        }),
      ]),
    )

    const orphanDocument = structuredClone(
      fixture.source,
    ) as VerifiedCommunityStructureSourceExport
    orphanDocument.source.records.relations.unitDocuments.pop()
    const orphanPlan = buildCommunityStructurePlan(
      orphanDocument,
      fixture.decisions,
      (identity) => createDeterministicTargetId(manifest, identity),
    )
    expect(orphanPlan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'blocker',
          code: 'orphan-source-row',
          entityType: 'DocumentsDocument',
          path: 'units',
        }),
      ]),
    )
  })

  it('blocks referenced File rows without checksummed object evidence', () => {
    const { fixture, manifest } = manifestFor('0.8.2-beta.15')
    const source = structuredClone(
      fixture.source,
    ) as VerifiedCommunityStructureSourceExport
    source.source.records.files.push({
      id: 'file-without-target',
      path: 'cc-structure/file.jpg',
      filename: 'file.jpg',
      mimetype: 'image/jpeg',
      encoding: '7bit',
      size: 100,
      sourceObject: null,
      createdAt: {
        raw: '2025-01-15 12:00:00',
        instant: '2025-01-15T10:00:00.000Z',
      },
      updatedAt: {
        raw: '2025-01-16 12:00:00',
        instant: '2025-01-16T10:00:00.000Z',
      },
    })
    source.source.records.relations.unitPhotos.push({
      a: 'file-without-target',
      b: 'unit-head',
    })
    const plan = buildCommunityStructurePlan(
      source,
      fixture.decisions,
      (identity) => createDeterministicTargetId(manifest, identity),
    )
    expect(plan.issues).toContainEqual(
      expect.objectContaining({
        severity: 'blocker',
        code: 'missing-object-evidence',
        entityType: 'File',
      }),
    )
  })

  it('catalogs every known tag and supports only the five serving releases', () => {
    expect(communityStructureVersionDispositions).toHaveLength(110)
    expect(
      communityStructureVersionDispositions
        .filter(({ applySupported }) => applySupported)
        .map(({ version }) => version),
    ).toEqual(supported)
    expect(() =>
      selectCommunityStructureSourceAdapter('0.8.2-beta.18'),
    ).toThrow(
      expect.objectContaining({
        code: 'COMMUNITY_STRUCTURE_SOURCE_VERSION_REQUIRES_REVIEW',
      }),
    )
    expect(() => selectCommunityStructureSourceAdapter('9.9.9')).toThrow(
      expect.objectContaining({
        code: 'COMMUNITY_STRUCTURE_SOURCE_VERSION_UNKNOWN',
      }),
    )
  })
})
