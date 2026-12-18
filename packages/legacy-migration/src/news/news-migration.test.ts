import { createHash } from 'node:crypto'

import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { checksumJson } from '../canonical-json'
import {
  createFictionalNewsFixture,
  createFictionalNewsObjectReader,
  type FictionalNewsFixture,
} from '../fixtures/news/fictional-news-fixtures'
import type { JsonValue } from '../migration-model'
import {
  type NewsTransformDecisions,
  parseNewsTransformDecisions,
} from './news-decisions'
import { createNewsManifest, runNewsMigration } from './news-migration'
import {
  type NewsObjectStat,
  type NewsTargetObjectCopier,
  transferNewsObjects,
} from './news-object-transfer'
import {
  checksumNewsSourceObjects,
  createNewsSourceCounts,
  type NewsSourceExport,
  parseNewsSourceExport,
  type VerifiedNewsSourceExport,
} from './news-source'
import { newsServingVersion, selectNewsSourceAdapter } from './news-version'

const fixture = (): FictionalNewsFixture => createFictionalNewsFixture()

const required = <Value>(value: Value | undefined, label: string): Value => {
  if (value === undefined) throw new Error(`Missing fictional ${label}`)
  return value
}

const refreshSource = (
  base: FictionalNewsFixture,
  mutate: (source: NewsSourceExport) => void,
): VerifiedNewsSourceExport => {
  const source = structuredClone(base.source.source) as NewsSourceExport
  mutate(source)
  source.manifest.sourceCounts = createNewsSourceCounts(source.records)
  source.manifest.recordsChecksum = checksumJson(
    source.records as unknown as JsonValue,
  )
  source.manifest.objectsChecksum = checksumNewsSourceObjects(source.records)
  return parseNewsSourceExport(source)
}

const decisionsFor = (
  base: FictionalNewsFixture,
  source: VerifiedNewsSourceExport,
  mutate?: (decisions: NewsTransformDecisions) => void,
): NewsTransformDecisions => {
  const decisions = structuredClone(base.decisions)
  decisions.sourceExportChecksum = source.rawChecksum
  decisions.physicalDatabaseFingerprint =
    source.source.manifest.physicalDatabaseFingerprint
  mutate?.(decisions)
  return parseNewsTransformDecisions(decisions)
}

const manifestFor = (
  base: FictionalNewsFixture,
  source: VerifiedNewsSourceExport,
) =>
  createNewsManifest({
    municipalityId: source.source.manifest.municipalityId,
    municipalityKey: base.manifest.municipalityKey,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: newsServingVersion,
    exportChecksum: source.rawChecksum,
    batchSize: 2,
  })

const dryRun = async (
  base: FictionalNewsFixture,
  source = base.source,
  decisions = decisionsFor(base, source),
) =>
  runNewsMigration({
    mode: 'dry-run',
    source,
    decisions,
    manifest: manifestFor(base, source),
    objectTransfer: {
      reader: createFictionalNewsObjectReader(base),
      copier: {
        inspect: async () => null,
        copy: async () => undefined,
        remove: async () => undefined,
      },
    },
  })

describe('strict News migration', () => {
  it('admits only the serving beta.9 adapter', () => {
    expect(selectNewsSourceAdapter(newsServingVersion)).toMatchObject({
      adapter: 'prisma-1.34-news-beta9',
    })
    expect(() => selectNewsSourceAdapter('2.1.1-beta.8')).toThrowError(
      expect.objectContaining({ code: 'NEWS_SOURCE_VERSION_REQUIRES_REVIEW' }),
    )
    expect(() => selectNewsSourceAdapter('9.9.9')).toThrowError(
      expect.objectContaining({ code: 'NEWS_SOURCE_VERSION_UNKNOWN' }),
    )
  })

  it.each(['active', 'inactive'] as const)(
    'dry-runs the deterministic fictional %s municipality',
    async (featureAssignment) => {
      const base = createFictionalNewsFixture({ featureAssignment })
      const result = await dryRun(base)
      expect(result.blockers).toEqual([])
      expect(result.result.status).toBe('dry-run')
      expect(
        result.result.reconciliation?.comparisons.every(
          ({ matches }) => matches,
        ),
      ).toBe(true)
      expect(result.plan.counts).toEqual({
        category: 2,
        tag: 2,
        'stored-object': 3,
        article: 3,
        'article-tag': 3,
        'gallery-item': 1,
        'inline-image': 1,
        'article-document': 3,
      })
      expect(result.plan.publicRoutes).toEqual(
        featureAssignment === 'active'
          ? ['/news/vidkryttia-vyhadanoho-tsentru']
          : [],
      )
    },
  )

  it('preserves managed inline-image position, gallery, cover, and stable document IDs', async () => {
    const base = fixture()
    const first = await dryRun(base)
    const second = await dryRun(base)
    expect(first.executionIdentity).toEqual(second.executionIdentity)
    expect(first.plan.records).toEqual(second.plan.records)

    const article = first.plan.records.find(
      ({ identity }) => identity.legacyId === 'article-public',
    )?.value
    expect(article?.kind).toBe('article')
    if (article?.kind !== 'article') throw new Error('Missing article')
    const content = (
      article.body as {
        readonly content: readonly {
          readonly type: string
          readonly attrs?: { readonly objectId?: string }
        }[]
      }
    ).content
    expect(content.map(({ type }) => type)).toEqual([
      'paragraph',
      'managedImage',
      'paragraph',
    ])
    const inlineObjectId = content[1]?.attrs?.objectId
    expect(inlineObjectId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
    expect(article.bodyHtml).toContain(`/media/${inlineObjectId}`)
    expect(article.bodyHtml).not.toContain('/legacy/news/inline-square.png')
    expect(
      first.plan.records.find(
        ({ value }) =>
          value.kind === 'inline-image' && value.objectId === inlineObjectId,
      ),
    ).toBeDefined()
    expect(
      first.plan.records.filter(({ value }) => value.kind === 'gallery-item'),
    ).toHaveLength(1)
    expect(first.plan.documentTargetIds).toEqual(
      Object.values(base.documentTargetIds).sort(),
    )
  })

  it('rejects Git, table-envelope, inline-scan, and record checksum drift', () => {
    for (const mutate of [
      (source: NewsSourceExport) => {
        source.manifest.sourceCommit = '0'.repeat(40)
      },
      (source: NewsSourceExport) => {
        source.manifest.unexpectedBusinessTables = ['UnknownNewsTable']
      },
      (source: NewsSourceExport) => {
        source.manifest.inlineImageScan.unresolvedSourceUrls = [
          '/legacy/missing.png',
        ]
      },
      (source: NewsSourceExport) => {
        required(source.records.articles[0], 'article').slug =
          'changed-without-checksum'
      },
    ]) {
      const source = structuredClone(
        fixture().source.source,
      ) as NewsSourceExport
      mutate(source)
      expect(() => parseNewsSourceExport(source)).toThrowError()
    }
  })

  it('blocks unreviewed Documents divergence and stale stable-ID mappings', async () => {
    const base = fixture()
    const noException = decisionsFor(base, base.source, (decisions) => {
      decisions.documentRelationExceptions = []
    })
    expect((await dryRun(base, base.source, noException)).blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-document-graph' }),
      ]),
    )

    const stale = decisionsFor(base, base.source, (decisions) => {
      decisions.documentMappings.push({
        legacyId: 'unreferenced-document',
        targetId: '90000000-0000-4000-8000-000000000099',
      })
    })
    expect((await dryRun(base, base.source, stale)).blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'unused-decision',
          path: 'documentMappings',
        }),
      ]),
    )
  })

  it('blocks disconnected rows and relation endpoints instead of dropping them', async () => {
    const base = fixture()
    const source = refreshSource(base, (value) => {
      value.records.articleTagEdges.push({
        articleId: 'missing-article',
        tagId: 'tag-events',
      })
      value.records.tagTranslations.push({
        id: 'orphan-tag-translation',
        lang: 'uk',
        label: 'Від’єднаний тестовий переклад',
        createdAt: '2025-01-10T08:00:00.000Z',
        updatedAt: '2025-02-10T08:00:00.000Z',
      })
    })
    const result = await dryRun(base, source)
    expect(result.blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-relation',
          entityType: 'ArticleTag',
        }),
        expect.objectContaining({
          code: 'orphan-source-row',
          entityType: 'TagTranslation',
        }),
      ]),
    )
  })

  it('binds decisions to exact export and physical database fingerprint', async () => {
    const base = fixture()
    const changed = refreshSource(base, (source) => {
      required(source.records.articleTranslations[1], 'translation').teaser =
        'Змінений, але все ще вигаданий тестовий анонс.'
    })
    await expect(
      runNewsMigration({
        mode: 'dry-run',
        source: changed,
        decisions: base.decisions,
        manifest: manifestFor(base, changed),
        objectTransfer: {
          reader: createFictionalNewsObjectReader(base),
          copier: {
            inspect: async () => null,
            copy: async () => undefined,
            remove: async () => undefined,
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'NEWS_EXPORT_CHECKSUM_MISMATCH' })

    const wrongFingerprint = structuredClone(base.decisions)
    wrongFingerprint.physicalDatabaseFingerprint = 'f'.repeat(64)
    await expect(
      runNewsMigration({
        mode: 'dry-run',
        source: base.source,
        decisions: parseNewsTransformDecisions(wrongFingerprint),
        manifest: base.manifest,
        objectTransfer: {
          reader: createFictionalNewsObjectReader(base),
          copier: {
            inspect: async () => null,
            copy: async () => undefined,
            remove: async () => undefined,
          },
        },
      }),
    ).rejects.toMatchObject({
      code: 'NEWS_PHYSICAL_DATABASE_FINGERPRINT_MISMATCH',
    })
  })

  it('copies verified object bytes idempotently and rejects committed conflicts', async () => {
    const base = fixture()
    const plan = (await dryRun(base)).plan
    const stored = new Map<string, NewsObjectStat>()
    const copier: NewsTargetObjectCopier = {
      inspect: async ({ objectKey }) => stored.get(objectKey) ?? null,
      copy: async ({ objectKey }, bytes) => {
        stored.set(objectKey, {
          byteSize: bytes.byteLength,
          sha256: createHash('sha256').update(bytes).digest('hex'),
        })
      },
      remove: async ({ objectKey }) => {
        stored.delete(objectKey)
      },
    }
    const client = {
      query: async () => ({ rows: [] }),
    } as unknown as Client
    const first = await transferNewsObjects({
      mode: 'apply',
      objects: plan.objects,
      reader: createFictionalNewsObjectReader(base),
      copier,
      client,
    })
    expect(first).toMatchObject({ copied: 3, unchanged: 0 })
    const second = await transferNewsObjects({
      mode: 'apply',
      objects: plan.objects,
      reader: createFictionalNewsObjectReader(base),
      copier,
      client,
    })
    expect(second).toMatchObject({ copied: 0, unchanged: 3 })

    const conflictCopier: NewsTargetObjectCopier = {
      inspect: async () => ({ byteSize: 1, sha256: '0'.repeat(64) }),
      copy: async () => undefined,
      remove: async () => undefined,
    }
    const committedClient = {
      query: async () => ({ rows: [{ id: 'committed' }] }),
    } as unknown as Client
    await expect(
      transferNewsObjects({
        mode: 'apply',
        objects: [required(plan.objects[0], 'object')],
        reader: createFictionalNewsObjectReader(base),
        copier: conflictCopier,
        client: committedClient,
      }),
    ).rejects.toMatchObject({ code: 'NEWS_TARGET_OBJECT_CONFLICT' })
  })

  it('requires every apply runtime adapter before touching PostgreSQL', async () => {
    const base = fixture()
    await expect(
      runNewsMigration({
        mode: 'apply',
        source: base.source,
        decisions: base.decisions,
        manifest: base.manifest,
        objectTransfer: {
          reader: createFictionalNewsObjectReader(base),
          copier: {
            inspect: async () => null,
            copy: async () => undefined,
            remove: async () => undefined,
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'NEWS_APPLY_RUNTIME_REQUIRED' })
  })
})
