import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  createFictionalBroadcastsFixture,
  createFictionalBroadcastsObjectReader,
  type FictionalBroadcastsFixture,
} from '../fixtures/broadcasts/fictional-broadcasts-fixtures'
import type { MigrationManifest } from '../migration-manifest'
import {
  type BroadcastsTransformDecisions,
  parseBroadcastsTransformDecisions,
} from './broadcasts-decisions'
import {
  createBroadcastsManifest,
  runBroadcastsMigration,
} from './broadcasts-migration'
import {
  type BroadcastsObjectStat,
  type BroadcastsTargetObjectCopier,
  transferBroadcastsObjects,
} from './broadcasts-object-transfer'
import {
  type BroadcastsSourceExport,
  canonicalBroadcastsPhysicalDatabaseFingerprint,
  canonicalBroadcastsPhysicalTableFingerprints,
  checksumBroadcastsSourceObjects,
  checksumBroadcastsSourceRecords,
  expectedBroadcastsSourceCounts,
  parseBroadcastsSourceExportJson,
  type VerifiedBroadcastsSourceExport,
} from './broadcasts-source'
import {
  broadcastsLegacyVersions,
  broadcastsVersionDispositions,
  selectBroadcastsSourceAdapter,
} from './broadcasts-version'

const baseFixture = (): FictionalBroadcastsFixture =>
  createFictionalBroadcastsFixture({
    municipalityId: '00000000-0000-4000-8000-000000000001',
  })

const required = <Value>(value: Value | undefined, label: string): Value => {
  if (value === undefined) throw new Error(`Missing fictional ${label}`)
  return value
}

const refreshSource = (
  fixture: FictionalBroadcastsFixture,
  mutate: (source: BroadcastsSourceExport) => void,
): VerifiedBroadcastsSourceExport => {
  const source = structuredClone(
    fixture.source.source,
  ) as BroadcastsSourceExport
  mutate(source)
  source.manifest.sourceCounts = expectedBroadcastsSourceCounts(source.records)
  source.manifest.recordsChecksum = checksumBroadcastsSourceRecords(
    source.records,
  )
  source.manifest.objectsChecksum = checksumBroadcastsSourceObjects(
    source.records,
  )
  return parseBroadcastsSourceExportJson(JSON.stringify(source))
}

const decisionsFor = (
  fixture: FictionalBroadcastsFixture,
  source: VerifiedBroadcastsSourceExport,
  mutate?: (decisions: BroadcastsTransformDecisions) => void,
): BroadcastsTransformDecisions => {
  const decisions = structuredClone(fixture.decisions)
  decisions.sourceExportChecksum = source.rawChecksum
  decisions.physicalDatabaseFingerprint =
    source.source.manifest.physicalDatabaseFingerprint
  mutate?.(decisions)
  return parseBroadcastsTransformDecisions(decisions)
}

const manifestFor = (
  fixture: FictionalBroadcastsFixture,
  source: VerifiedBroadcastsSourceExport,
): MigrationManifest =>
  createBroadcastsManifest({
    municipalityId: fixture.manifest.municipalityId,
    municipalityKey: fixture.manifest.municipalityKey,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: source.source.manifest.sourceVersion,
    exportChecksum: source.rawChecksum,
    batchSize: 2,
  })

const dryRun = async (
  fixture: FictionalBroadcastsFixture,
  source = fixture.source,
  decisions = decisionsFor(fixture, source),
) =>
  runBroadcastsMigration({
    mode: 'dry-run',
    source,
    decisions,
    manifest: manifestFor(fixture, source),
    objectTransfer: {
      reader: createFictionalBroadcastsObjectReader(fixture),
      copier: {
        inspect: async () => null,
        hasCommittedMetadata: async () => false,
        copy: async () => undefined,
        remove: async () => undefined,
      },
    },
  })

const recomputePhysicalFingerprints = (
  source: BroadcastsSourceExport,
): void => {
  source.manifest.physicalTableFingerprints =
    canonicalBroadcastsPhysicalTableFingerprints(source.manifest.physicalTables)
  source.manifest.physicalDatabaseFingerprint =
    canonicalBroadcastsPhysicalDatabaseFingerprint(
      source.manifest.physicalTableFingerprints,
    )
}

describe('strict Broadcasts migration', () => {
  it('covers every tag disposition and admits only beta.12/beta.13', () => {
    expect(broadcastsVersionDispositions).toHaveLength(
      broadcastsLegacyVersions.length,
    )
    expect(
      broadcastsVersionDispositions
        .filter(({ applySupported }) => applySupported)
        .map(({ version }) => version),
    ).toEqual(['0.0.4-beta.12', '0.0.4-beta.13'])
    expect(
      selectBroadcastsSourceAdapter('0.0.4-beta.12').applicationVersionId,
    ).toBe(1125)
    expect(
      selectBroadcastsSourceAdapter('0.0.4-beta.13').applicationVersionId,
    ).toBe(1163)
    expect(() => selectBroadcastsSourceAdapter('0.0.4-beta.11')).toThrowError(
      expect.objectContaining({
        code: 'BROADCASTS_SOURCE_VERSION_REQUIRES_REVIEW',
      }),
    )
    expect(() => selectBroadcastsSourceAdapter('1.0.0')).toThrowError(
      expect.objectContaining({ code: 'BROADCASTS_SOURCE_VERSION_UNKNOWN' }),
    )
  })

  it.each([
    ['0.0.4-beta.12', 'active'],
    ['0.0.4-beta.13', 'active'],
    ['0.0.4-beta.13', 'inactive'],
  ] as const)(
    'dry-runs fictional %s/%s data exactly',
    async (sourceVersion, featureAssignment) => {
      const fixture = createFictionalBroadcastsFixture({
        municipalityId: '00000000-0000-4000-8000-000000000101',
        sourceVersion,
        featureAssignment,
      })
      const result = await dryRun(fixture)
      expect(result.blockers).toEqual([])
      expect(result.result.status).toBe('dry-run')
      expect(
        result.result.reconciliation?.comparisons.every(
          ({ matches }) => matches,
        ),
      ).toBe(true)
      expect(result.plan.counts).toEqual({
        'broadcast-video': 3,
        'broadcast-about': 2,
        'stored-object': 1,
      })
      expect(result.plan.publicRoutes.length).toBe(
        featureAssignment === 'active' ? 3 : 0,
      )
      expect(result.plan.legacyRedirects).toHaveLength(3)
      expect(result.plan.legacyRedirects[0]).toMatchObject({
        municipalityId: fixture.manifest.municipalityId,
        featureKey: 'broadcasts',
      })
    },
  )

  it('preserves exact instants, lifecycle, kinds, covers, and stable IDs', async () => {
    const fixture = baseFixture()
    const first = await dryRun(fixture)
    const second = await dryRun(fixture)
    expect(first.executionIdentity).toEqual(second.executionIdentity)
    expect(first.plan.records).toEqual(second.plan.records)
    const videos = first.plan.records.flatMap(({ value }) =>
      value.kind === 'broadcast-video' ? [value] : [],
    )
    expect(videos.map(({ state }) => state)).toEqual([
      'published',
      'draft',
      'published',
    ])
    expect(videos[0]).toMatchObject({
      videoKind: 'board_meeting',
      eventAt: '2025-12-18T09:00:00.000Z',
      createdAt: '2025-12-18T07:00:00.000Z',
    })
    expect(videos[0]?.coverObjectId).toBe(
      first.plan.objects[0]?.target.objectId,
    )
    expect(videos[2]).toMatchObject({
      videoKind: 'surveillance',
      youtubeVideoId: 'TstWatch001',
    })
  })

  it('rejects v1 residue and exact physical-schema drift', () => {
    const fixture = baseFixture()
    const residue = structuredClone(
      fixture.source.source,
    ) as BroadcastsSourceExport
    residue.manifest.abandonedPrefixedTables = ['___Video']
    expect(() =>
      parseBroadcastsSourceExportJson(JSON.stringify(residue)),
    ).toThrowError(
      expect.objectContaining({ code: 'BROADCASTS_V1_OR_UNKNOWN_RESIDUE' }),
    )

    const physical = structuredClone(
      fixture.source.source,
    ) as BroadcastsSourceExport
    const title = physical.manifest.physicalTables.Video?.columns.find(
      ({ name }) => name === 'title',
    )
    if (!title) throw new Error('fictional title column missing')
    title.nullable = true
    recomputePhysicalFingerprints(physical)
    expect(() =>
      parseBroadcastsSourceExportJson(JSON.stringify(physical)),
    ).toThrowError(
      expect.objectContaining({
        code: 'BROADCASTS_PHYSICAL_COLUMN_NULLABILITY_MISMATCH',
      }),
    )
  })

  it('classifies a known historical export before Core-evidence validation', () => {
    const fixture = baseFixture()
    const historical = structuredClone(
      fixture.source.source,
    ) as BroadcastsSourceExport
    historical.manifest.sourceVersion = '0.0.4-beta.11'
    historical.manifest.sourceCommit =
      'c06b620ec5c8aa24cf093ee366358b22507803d7'
    historical.manifest.sourceRootTree =
      '19039a5ff45faacbd5d89e4d2d6fe012ddbc60a6'
    historical.manifest.coreAssignment.applicationVersionId = 1124
    historical.manifest.coreAssignment.applicationRegistrationId =
      '00000000-0000-4000-8000-000000001124'
    expect(() =>
      parseBroadcastsSourceExportJson(JSON.stringify(historical)),
    ).toThrowError(
      expect.objectContaining({
        code: 'BROADCASTS_SOURCE_VERSION_REQUIRES_REVIEW',
      }),
    )
  })

  it('blocks ambiguous About cardinality and incomplete source partitions', async () => {
    const fixture = baseFixture()
    const source = refreshSource(fixture, (value) => {
      value.records.abouts.push({
        ...required(value.records.abouts[0], 'About row'),
        id: 'duplicate-board-about',
      })
    })
    const result = await dryRun(fixture, source)
    expect(result.blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'decision-conflict',
          path: 'aboutSelections',
        }),
      ]),
    )
  })

  it('blocks disconnected translations and multiple cover ownership', async () => {
    const fixture = baseFixture()
    const source = refreshSource(fixture, (value) => {
      value.records.aboutTranslations = value.records.aboutTranslations.filter(
        ({ translationId }) => !translationId.endsWith('board-uk'),
      )
      value.records.videoCovers.push({
        fileId: required(value.records.files[0], 'File row').id,
        videoId: required(value.records.videos[1], 'Video row').id,
      })
    })
    const result = await dryRun(fixture, source)
    expect(result.blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'decision-conflict',
          entityType: 'About',
        }),
        expect.objectContaining({ code: 'invalid-cover-graph' }),
      ]),
    )
  })

  it('never guesses conflicting YouTube IDs and accepts only bound resolution', async () => {
    const fixture = baseFixture()
    const source = refreshSource(fixture, (value) => {
      required(value.records.videos[0], 'Video row').url =
        'https://youtu.be/TstBoard999'
    })
    const unresolved = await dryRun(fixture, source)
    expect(unresolved.blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'missing-decision', path: 'videoId' }),
      ]),
    )
    expect(
      unresolved.plan.records.some(
        ({ identity }) => identity.legacyId === 'hromada-video-board',
      ),
    ).toBe(false)

    const decisions = decisionsFor(fixture, source, (value) => {
      value.youtubeResolutions.push({
        videoId: 'hromada-video-board',
        expectedUrl: 'https://youtu.be/TstBoard999',
        expectedVideoId: 'TstBoard001',
        targetYoutubeVideoId: 'TstBoard001',
        reasonCode: 'reviewed-original-embed-id',
      })
    })
    const resolved = await dryRun(fixture, source, decisions)
    expect(resolved.blockers).toEqual([])
  })

  it('requires exact governance decisions, including session zero', async () => {
    const fixture = baseFixture()
    const missing = decisionsFor(fixture, fixture.source, (value) => {
      value.governanceMappings = []
    })
    expect((await dryRun(fixture, fixture.source, missing)).blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'missing-decision' }),
      ]),
    )

    const source = refreshSource(fixture, (value) => {
      required(value.records.videos[0], 'Video row').session = 0
    })
    const mapped = decisionsFor(fixture, source, (value) => {
      required(
        value.governanceMappings[0],
        'governance mapping',
      ).expectedSession = 0
    })
    expect((await dryRun(fixture, source, mapped)).blockers).toEqual([])
  })

  it('binds decisions to exact export, physical fingerprint, and timezone', async () => {
    const fixture = baseFixture()
    const decisions = parseBroadcastsTransformDecisions({
      ...fixture.decisions,
      sourceTimezone: 'Europe/London',
    })
    await expect(
      runBroadcastsMigration({
        mode: 'dry-run',
        source: fixture.source,
        decisions,
        manifest: fixture.manifest,
        objectTransfer: {
          reader: createFictionalBroadcastsObjectReader(fixture),
          copier: {
            inspect: async () => null,
            hasCommittedMetadata: async () => false,
            copy: async () => undefined,
            remove: async () => undefined,
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'BROADCASTS_SOURCE_REVIEW_MISMATCH' })
  })
})

describe('Broadcasts object transfer', () => {
  const makeCopier = (input?: {
    readonly initial?: BroadcastsObjectStat | null
    readonly committed?: boolean
  }) => {
    let stat = input?.initial ?? null
    const copier: BroadcastsTargetObjectCopier = {
      inspect: async () => stat,
      hasCommittedMetadata: async () => input?.committed ?? false,
      copy: async (_target, bytes) => {
        stat = {
          byteSize: bytes.byteLength,
          sha256: createHash('sha256').update(bytes).digest('hex'),
        }
      },
      remove: async () => {
        stat = null
      },
    }
    return copier
  }

  it('verifies first, copies once, and recognizes an unchanged rerun', async () => {
    const fixture = baseFixture()
    const preview = await dryRun(fixture)
    const copier = makeCopier()
    const first = await transferBroadcastsObjects({
      mode: 'apply',
      objects: preview.plan.objects,
      reader: createFictionalBroadcastsObjectReader(fixture),
      copier,
    })
    expect(first).toMatchObject({ verified: 1, copied: 1, unchanged: 0 })
    const second = await transferBroadcastsObjects({
      mode: 'apply',
      objects: preview.plan.objects,
      reader: createFictionalBroadcastsObjectReader(fixture),
      copier,
    })
    expect(second).toMatchObject({ verified: 1, copied: 0, unchanged: 1 })
  })

  it('rejects missing, altered, wrong-signature, and committed-conflict bytes', async () => {
    const fixture = baseFixture()
    const preview = await dryRun(fixture)
    const object = required(preview.plan.objects[0], 'planned object')
    await expect(
      transferBroadcastsObjects({
        mode: 'dry-run',
        objects: [object],
        reader: { read: async () => null },
      }),
    ).rejects.toMatchObject({ code: 'BROADCASTS_SOURCE_OBJECT_MISSING' })
    await expect(
      transferBroadcastsObjects({
        mode: 'dry-run',
        objects: [object],
        reader: { read: async () => Uint8Array.from([1, 2, 3]) },
      }),
    ).rejects.toMatchObject({ code: 'BROADCASTS_SOURCE_OBJECT_MISMATCH' })
    const wrongSignature = { ...object, source: { ...object.source } }
    const bytes = Uint8Array.from({ length: object.source.byteSize }, () => 0)
    wrongSignature.source.sha256 = createHash('sha256')
      .update(bytes)
      .digest('hex')
    await expect(
      transferBroadcastsObjects({
        mode: 'dry-run',
        objects: [wrongSignature],
        reader: { read: async () => bytes },
      }),
    ).rejects.toMatchObject({
      code: 'BROADCASTS_SOURCE_OBJECT_IMAGE_SIGNATURE_INVALID',
    })
    await expect(
      transferBroadcastsObjects({
        mode: 'apply',
        objects: [object],
        reader: createFictionalBroadcastsObjectReader(fixture),
        copier: makeCopier({
          initial: { byteSize: 1, sha256: '0'.repeat(64) },
          committed: true,
        }),
      }),
    ).rejects.toMatchObject({ code: 'BROADCASTS_TARGET_OBJECT_CONFLICT' })
  })
})
