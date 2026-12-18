import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { checksumJson } from '../canonical-json'
import {
  createFictionalPublicDiscussionsFixture,
  createFictionalPublicDiscussionsObjectTransfer,
  type FictionalPublicDiscussionsFixture,
} from '../fixtures/public-discussions/fictional-public-discussions-fixtures'
import type { JsonValue } from '../migration-model'
import {
  type PublicDiscussionsTransformDecisions,
  parsePublicDiscussionsTransformDecisions,
} from './public-discussions-decisions'
import {
  createPublicDiscussionsManifest,
  runPublicDiscussionsMigration,
} from './public-discussions-migration'
import { transferPublicDiscussionsObjects } from './public-discussions-object-transfer'
import {
  checksumPublicDiscussionsSourceObjects,
  createPublicDiscussionsSourceCounts,
  parsePublicDiscussionsSourceExport,
  publicDiscussionsSourceTableRows,
  type VerifiedPublicDiscussionsSourceExport,
} from './public-discussions-source'
import type { PublicDiscussionsSourceExport } from './public-discussions-source-schema'
import {
  publicDiscussionsServingVersion,
  selectPublicDiscussionsSourceAdapter,
} from './public-discussions-version'

const required = <Value>(
  value: Value | null | undefined,
  label: string,
): Value => {
  if (value === undefined || value === null) {
    throw new Error(`Missing fictional ${label}`)
  }
  return value
}

const refreshSource = (
  base: FictionalPublicDiscussionsFixture,
  mutate: (source: PublicDiscussionsSourceExport) => void,
): VerifiedPublicDiscussionsSourceExport => {
  const source = structuredClone(
    base.source.source,
  ) as PublicDiscussionsSourceExport
  mutate(source)
  source.manifest.sourceCounts = createPublicDiscussionsSourceCounts(
    source.records,
  )
  source.manifest.tableChecksums = Object.fromEntries(
    Object.entries(publicDiscussionsSourceTableRows(source.records)).map(
      ([table, rows]) => [table, checksumJson(rows as unknown as JsonValue)],
    ),
  )
  source.manifest.inlineImageScan.bodyImageSourceCount =
    source.records.inlineAssets.length
  source.manifest.inlineImageScan.matchedAssetCount =
    source.records.inlineAssets.length
  source.manifest.inlineImageScan.unresolvedSourceUrls = []
  source.manifest.recordsChecksum = checksumJson(
    source.records as unknown as JsonValue,
  )
  source.manifest.objectsChecksum = checksumPublicDiscussionsSourceObjects(
    source.records,
  )
  return parsePublicDiscussionsSourceExport(source)
}

const decisionsFor = (
  base: FictionalPublicDiscussionsFixture,
  source: VerifiedPublicDiscussionsSourceExport,
  mutate?: (decisions: PublicDiscussionsTransformDecisions) => void,
): PublicDiscussionsTransformDecisions => {
  const decisions = structuredClone(base.decisions)
  decisions.sourceExportChecksum = source.rawChecksum
  decisions.physicalDatabaseFingerprint =
    source.source.manifest.physicalDatabaseFingerprint
  decisions.sourceTimezone = source.source.manifest.sourceTimezone
  decisions.mysqlSessionTimeZone = source.source.manifest.mysqlSessionTimeZone
  mutate?.(decisions)
  return parsePublicDiscussionsTransformDecisions(decisions)
}

const manifestFor = (
  base: FictionalPublicDiscussionsFixture,
  source: VerifiedPublicDiscussionsSourceExport,
) =>
  createPublicDiscussionsManifest({
    municipalityId: source.source.manifest.municipalityId,
    municipalityKey: base.manifest.municipalityKey,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: publicDiscussionsServingVersion,
    exportChecksum: source.rawChecksum,
    batchSize: 3,
  })

const dryRun = async (
  base: FictionalPublicDiscussionsFixture,
  source = base.source,
  decisions = decisionsFor(base, source),
) => {
  const objects = createFictionalPublicDiscussionsObjectTransfer(base)
  return runPublicDiscussionsMigration({
    mode: 'dry-run',
    source,
    decisions,
    manifest: manifestFor(base, source),
    objectTransfer: objects.transfer,
  })
}

const documentNodeTypes = (value: unknown): readonly string[] => {
  const types: string[] = []
  const visit = (candidate: unknown): void => {
    if (!candidate || typeof candidate !== 'object') return
    const record = candidate as Record<string, unknown>
    if (typeof record.type === 'string') types.push(record.type)
    if (Array.isArray(record.content)) {
      for (const child of record.content) visit(child)
    }
  }
  visit(value)
  return types
}

describe('strict Public Discussions beta.15 migration', () => {
  it('admits only the authoritative serving beta.15 adapter', () => {
    expect(
      selectPublicDiscussionsSourceAdapter(publicDiscussionsServingVersion),
    ).toMatchObject({ adapter: 'prisma-1-public-discussions-beta15' })
    expect(() =>
      selectPublicDiscussionsSourceAdapter('0.1.1-beta.14'),
    ).toThrowError(
      expect.objectContaining({
        code: 'PUBLIC_DISCUSSIONS_HISTORICAL_SOURCE_REJECTED',
      }),
    )
    expect(() =>
      selectPublicDiscussionsSourceAdapter('0.1.1-beta.16'),
    ).toThrowError(
      expect.objectContaining({
        code: 'PUBLIC_DISCUSSIONS_SOURCE_VERSION_UNKNOWN',
      }),
    )
  })

  it.each(['active', 'inactive'] as const)(
    'dry-runs the repeatable fictional %s municipality without blockers',
    async (featureAssignment) => {
      const base = createFictionalPublicDiscussionsFixture({
        featureAssignment,
      })
      const first = await dryRun(base)
      const second = await dryRun(base)

      expect(first.blockers).toEqual([])
      expect(first.result.status).toBe('dry-run')
      expect(
        first.result.reconciliation?.comparisons.every(
          ({ matches }) => matches,
        ),
      ).toBe(true)
      expect(first.executionIdentity).toEqual(second.executionIdentity)
      expect(first.plan.records).toEqual(second.plan.records)
      expect(first.plan.counterEvidence).toEqual({
        comments: 3,
        likes: 2,
        dislikes: 1,
      })
      expect(first.plan.counts).toMatchObject({
        'public-discussions-settings': 1,
        'public-discussion-act': 3,
        'public-discussion-section': 4,
        'public-discussion-comment': 3,
        'public-discussion-act-reaction': 1,
        'public-discussion-section-reaction': 1,
        'public-discussion-comment-reaction': 1,
        'public-discussion-consultation': 2,
        'public-discussion-content-object': 2,
        'public-discussion-stored-object': 1,
      })
      expect(first.objectTransfer.verified).toBe(1)
      expect(first.plan.publicRoutes).toHaveLength(
        featureAssignment === 'active' ? 6 : 0,
      )
    },
  )

  it('retains managed images by occurrence and converts legacy tables', async () => {
    const result = await dryRun(createFictionalPublicDiscussionsFixture())
    const settings = required(
      result.plan.records.find(
        ({ value }) => value.kind === 'public-discussions-settings',
      ),
      'Public Discussions settings',
    ).value
    if (settings.kind !== 'public-discussions-settings') {
      throw new Error('Missing fictional Public Discussions settings')
    }
    const types = documentNodeTypes(settings.about)
    expect(types.filter((type) => type === 'managedImage')).toHaveLength(2)
    expect(types).toContain('table')

    const memberships = result.plan.records
      .filter(({ value }) => value.kind === 'public-discussion-content-object')
      .map(({ value }) => {
        if (value.kind !== 'public-discussion-content-object') {
          throw new Error('Unexpected Public Discussions record kind')
        }
        return value
      })
    expect(memberships.map(({ position }) => position)).toEqual([0, 1])
    expect(new Set(memberships.map(({ objectId }) => objectId)).size).toBe(1)
    expect(settings.aboutHtml.match(/\/media\//gu)).toHaveLength(2)
  })

  it('rejects Git, physical-envelope, inventory, and immutable-row drift', () => {
    const base = createFictionalPublicDiscussionsFixture()
    const cases: readonly {
      readonly mutate: (source: PublicDiscussionsSourceExport) => void
      readonly code: string
    }[] = [
      {
        mutate: (source) => {
          source.manifest.sourceCommit = '0'.repeat(40)
        },
        code: 'PUBLIC_DISCUSSIONS_SOURCE_GIT_FINGERPRINT_MISMATCH',
      },
      {
        mutate: (source) => {
          required(
            required(source.physicalTables[0], 'physical table').columns[0],
            'physical column',
          ).nullable = true
        },
        code: 'PUBLIC_DISCUSSIONS_PHYSICAL_TABLE_ENVELOPE_MISMATCH',
      },
      {
        mutate: (source) => {
          source.manifest.unexpectedBusinessTables = ['UnknownTable']
        },
        code: 'PUBLIC_DISCUSSIONS_TABLE_INVENTORY_MISMATCH',
      },
      {
        mutate: (source) => {
          required(source.records.acts[0], 'Act').title =
            'Змінено без оновлення контрольної суми'
        },
        code: 'PUBLIC_DISCUSSIONS_TABLE_CHECKSUM_MISMATCH',
      },
    ]

    for (const testCase of cases) {
      const source = structuredClone(
        base.source.source,
      ) as PublicDiscussionsSourceExport
      testCase.mutate(source)
      expect(() => parsePublicDiscussionsSourceExport(source)).toThrowError(
        expect.objectContaining({ code: testCase.code }),
      )
    }
  })

  it('blocks source counter drift instead of recomputing it silently', async () => {
    const base = createFictionalPublicDiscussionsFixture()
    const source = refreshSource(base, (value) => {
      required(
        value.records.acts.find(({ id }) => id === 'act-open'),
        'open Act',
      ).totalLikesCount = 99
    })
    expect((await dryRun(base, source)).blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entityType: 'Act',
          legacyId: 'act-open',
          code: 'counter-mismatch',
          path: 'totalLikesCount',
        }),
      ]),
    )
  })

  it('blocks production participation without reviewed legal approval', async () => {
    const base = createFictionalPublicDiscussionsFixture()
    const decisions = decisionsFor(base, base.source, (value) => {
      value.datasetClassification = 'production'
      value.productionParticipantApproval = null
    })
    expect((await dryRun(base, base.source, decisions)).blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'participant-cutover-unapproved',
        }),
      ]),
    )
  })

  it('blocks missing actors, address drift, and unrepresentable lifecycle', async () => {
    const base = createFictionalPublicDiscussionsFixture()
    const source = refreshSource(base, (value) => {
      const act = required(
        value.records.acts.find(({ id }) => id === 'act-open'),
        'open Act',
      )
      act.status = 'FINAL'
    })
    const decisions = decisionsFor(base, source, (value) => {
      value.actorMappings = value.actorMappings.filter(
        ({ legacyUserId }) => legacyUserId !== 'user-b',
      )
      required(
        value.addressResolutions[0],
        'address resolution',
      ).sourceAddressSha256 = '0'.repeat(64)
    })
    const blockers = (await dryRun(base, source, decisions)).blockers
    expect(blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'missing-reference-mapping' }),
        expect.objectContaining({ code: 'decision-conflict', path: 'address' }),
        expect.objectContaining({ code: 'invalid-lifecycle' }),
      ]),
    )
  })

  it('blocks unsafe rich text and incomplete object evidence', async () => {
    const base = createFictionalPublicDiscussionsFixture()
    const source = refreshSource(base, (value) => {
      required(value.records.aboutTranslations[0], 'About translation').body =
        required(
          value.records.aboutTranslations[0],
          'About translation',
        ).body.replace('<table>', '<table onclick="alert(1)">')
      value.records.inlineAssets.pop()
    })
    const blockers = (await dryRun(base, source)).blockers
    expect(blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-rich-text' }),
        expect.objectContaining({ code: 'missing-object-evidence' }),
      ]),
    )
  })

  it('uses explicit storage-safe target coordinates for embedded images', async () => {
    const base = createFictionalPublicDiscussionsFixture()
    const result = await dryRun(base)

    expect(result.plan.objects).toEqual([
      expect.objectContaining({
        target: expect.objectContaining({
          municipalityId: base.manifest.municipalityId,
          mediaType: 'image/png',
          objectKey: expect.stringMatching(/\.png$/u),
        }),
      }),
    ])

    const unsupported = refreshSource(base, (value) => {
      required(
        value.records.inlineAssets[0],
        'Inline asset',
      ).sourceObject.mediaType = 'image/svg+xml'
    })
    expect((await dryRun(base, unsupported)).blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-object-evidence',
          path: 'sourceObject.mediaType',
        }),
      ]),
    )
  })

  it('verifies source bytes and rejects extra target namespace keys', async () => {
    const base = createFictionalPublicDiscussionsFixture()
    const result = await dryRun(base)
    await expect(
      transferPublicDiscussionsObjects({
        mode: 'dry-run',
        objects: result.plan.objects,
        namespacePrefix: `originals/${base.manifest.municipalityId}/public-discussions/`,
        reader: { read: async () => null },
      }),
    ).rejects.toMatchObject({
      code: 'PUBLIC_DISCUSSIONS_SOURCE_OBJECT_MISSING',
    })

    const target = createFictionalPublicDiscussionsObjectTransfer(base)
    target.targetBytes.set(
      `originals/${base.manifest.municipalityId}/public-discussions/extra`,
      Uint8Array.of(1),
    )
    await expect(
      transferPublicDiscussionsObjects({
        mode: 'apply',
        objects: result.plan.objects,
        namespacePrefix: `originals/${base.manifest.municipalityId}/public-discussions/`,
        reader: target.transfer.reader,
        copier: target.transfer.copier,
        client: {} as Client,
      }),
    ).rejects.toMatchObject({
      code: 'PUBLIC_DISCUSSIONS_TARGET_OBJECT_NAMESPACE_MISMATCH',
    })
  })

  it('binds manifest and decisions to the exact immutable export', async () => {
    const base = createFictionalPublicDiscussionsFixture()
    const changedSource = refreshSource(base, (value) => {
      required(value.records.comments[0], 'Comment').message =
        'Інший синтетичний коментар.'
    })
    const transfer = createFictionalPublicDiscussionsObjectTransfer(base)
    await expect(
      runPublicDiscussionsMigration({
        mode: 'dry-run',
        source: changedSource,
        decisions: base.decisions,
        manifest: base.manifest,
        objectTransfer: transfer.transfer,
      }),
    ).rejects.toMatchObject({
      code: 'PUBLIC_DISCUSSIONS_EXPORT_CHECKSUM_MISMATCH',
    })
  })
})
