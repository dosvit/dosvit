import { readFileSync } from 'node:fs'

import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { createDeterministicTargetId } from '../migration-identity'
import { parseMigrationManifest } from '../migration-manifest'
import { buildStaticPagesPlan } from './build-static-pages-plan'
import {
  createMemoryStaticPagesObjectTransfer,
  createStaticPagesAssetTestFixture,
} from './static-pages-asset-test-support'
import { runStaticPagesMigration } from './static-pages-migration'
import { transferStaticPagesObjects } from './static-pages-object-transfer'
import {
  parseStaticPagesSourceExport,
  parseStaticPagesSourceExportJson,
  type StaticPagesSourceExport,
} from './static-pages-source'

const readFixture = (name: string) =>
  readFileSync(
    new URL(`../../fixtures/static-pages/${name}`, import.meta.url),
    'utf8',
  )

const beta9Raw = readFixture('fictional-beta9.export.json')
const beta10Raw = readFixture('fictional-beta10.export.json')
const beta9Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta9.migration.json')),
)
const beta10Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta10.migration.json')),
)

describe('Static Pages legacy migration', () => {
  it.each([
    {
      version: '2.1.0-beta.9',
      raw: beta9Raw,
      manifest: beta9Manifest,
      groups: 1,
      pages: 2,
    },
    {
      version: '2.1.0-beta.10',
      raw: beta10Raw,
      manifest: beta10Manifest,
      groups: 2,
      pages: 3,
    },
  ])(
    'dry-runs fictional $version through its explicit adapter without a target',
    async ({ groups, manifest, pages, raw, version }) => {
      const output = await runStaticPagesMigration({
        mode: 'dry-run',
        source: parseStaticPagesSourceExportJson(raw),
        manifest,
      })

      expect(output.result).toMatchObject({
        status: 'dry-run',
        reconciliation: { verdict: 'preview' },
      })
      expect(output.plan).toMatchObject({
        sourceVersion: version,
        counts: { groups, pages },
      })
      expect(output.blockers).toEqual([])
      expect(output.plan.records).toHaveLength(groups + pages)
      expect(output.executionIdentity).toEqual({
        transformInputsChecksum: expect.stringMatching(/^[a-f0-9]{64}$/),
        effectivePlanChecksum: expect.stringMatching(/^[a-f0-9]{64}$/),
      })
    },
  )

  it('maps Ukrainian TinyMCE HTML into canonical Tiptap and safe HTML', () => {
    const verified = parseStaticPagesSourceExportJson(beta9Raw)
    const plan = buildStaticPagesPlan(
      verified.source,
      (identity) => `${identity.entityType}:${identity.legacyId}`,
    )
    const page = plan.records.find(
      ({ identity }) => identity.legacyId === 'legacy-page-beta9-1',
    )

    expect(page?.value).toMatchObject({
      kind: 'page',
      title: 'Історія громади',
      state: 'published',
      bodyHtml:
        '<h2>Історія громади</h2><p>Це <strong>вигаданий</strong> матеріал для <a href="/useful-info" rel="noopener noreferrer">тестів</a>.</p>',
    })
    expect(plan.issues).toContainEqual(
      expect.objectContaining({
        severity: 'warning',
        code: 'rich-text-heading-normalized',
      }),
    )
  })

  it('rejects changed export content before planning', () => {
    const changed = JSON.parse(beta10Raw) as StaticPagesSourceExport
    const firstPage = changed.records.pages[0]
    const firstTranslation = firstPage?.translations[0]
    if (!firstPage || !firstTranslation) {
      throw new Error('Fictional beta.10 page is missing')
    }
    firstPage.translations[0] = {
      ...firstTranslation,
      title: 'Changed after capture',
    }

    expect(() => parseStaticPagesSourceExport(changed)).toThrow(
      /embedded checksum/,
    )
  })

  it('rejects unsupported delta snapshots instead of inventing deletion semantics', () => {
    const changed = JSON.parse(beta10Raw) as {
      manifest: { snapshotKind: string }
    }
    changed.manifest.snapshotKind = 'delta'

    expect(() => parseStaticPagesSourceExport(changed)).toThrow()
  })

  it('plans files and relations only after verifying exact reviewed source objects', async () => {
    const fixture = createStaticPagesAssetTestFixture(beta10Raw)
    const memory = createMemoryStaticPagesObjectTransfer(fixture.sourceObjects)
    const preview = await runStaticPagesMigration({
      mode: 'dry-run',
      source: fixture.source,
      manifest: fixture.manifest,
      objectTransfer: memory.transfer,
    })

    expect(preview.plan.assets).toMatchObject({
      galleries: { count: 1 },
      galleryItems: { count: 1 },
      documents: { count: 1 },
      files: { count: 2 },
    })
    expect(preview.blockers).toEqual([])
    expect(preview.plan.objects).toHaveLength(2)
    expect(preview.plan.records).toHaveLength(9)
    expect(preview.plan.records.map(({ value }) => value.kind)).toEqual([
      'group',
      'group',
      'page',
      'page',
      'page',
      'stored-object',
      'stored-object',
      'gallery-item',
      'document',
    ])
    expect(preview.objectTransfer).toMatchObject({
      verified: 2,
      copied: 0,
      replacedOrphans: 0,
      unchanged: 0,
    })
    expect([...memory.calls.reads].sort()).toEqual(
      [...fixture.sourceObjects.keys()].sort(),
    )
    expect(memory.calls.copies).toEqual([])
  })

  it.each([
    {
      name: 'missing',
      expectedCode: 'STATIC_PAGES_SOURCE_OBJECT_MISSING',
      corrupt: (
        memory: ReturnType<typeof createMemoryStaticPagesObjectTransfer>,
      ) => {
        const first = memory.sourceObjects.keys().next().value
        if (first) {
          memory.sourceObjects.delete(first)
        }
      },
    },
    {
      name: 'mismatched',
      expectedCode: 'STATIC_PAGES_SOURCE_OBJECT_MISMATCH',
      corrupt: (
        memory: ReturnType<typeof createMemoryStaticPagesObjectTransfer>,
      ) => {
        const first = memory.sourceObjects.keys().next().value
        if (first) {
          memory.sourceObjects.set(
            first,
            new TextEncoder().encode('wrong reviewed bytes'),
          )
        }
      },
    },
  ])(
    'fails closed on a $name source object before any target copy',
    async ({ corrupt, expectedCode }) => {
      const fixture = createStaticPagesAssetTestFixture(beta10Raw)
      const memory = createMemoryStaticPagesObjectTransfer(
        fixture.sourceObjects,
      )
      corrupt(memory)
      const plan = buildStaticPagesPlan(fixture.source.source, (identity) =>
        createDeterministicTargetId(fixture.manifest, identity),
      )
      const unreachableClient = {
        query: async () => {
          throw new Error('Source preflight must not query target metadata')
        },
      } as unknown as Client

      await expect(
        transferStaticPagesObjects({
          mode: 'apply',
          objects: plan.objects,
          reader: memory.transfer.reader,
          copier: memory.transfer.copier,
          client: unreachableClient,
        }),
      ).rejects.toMatchObject({
        code: expectedCode,
      })
      expect(memory.calls.copies).toEqual([])
      expect(memory.calls.removals).toEqual([])
    },
  )

  it('blocks unsafe inline assets and non-Ukrainian translation ambiguity', () => {
    const base = parseStaticPagesSourceExportJson(beta9Raw).source
    const page = base.records.pages[0]
    const otherPage = base.records.pages[1]
    const translation = page?.translations[0]
    const otherTranslation = otherPage?.translations[0]
    if (!page || !otherPage || !translation || !otherTranslation) {
      throw new Error('Fictional beta.9 pages are missing')
    }
    const source: StaticPagesSourceExport = {
      ...base,
      records: {
        ...base.records,
        pages: [
          {
            ...page,
            translations: [
              {
                ...translation,
                body: '<p>До зображення</p><img src="/uploads/lost.png">',
              },
            ],
          },
          {
            ...otherPage,
            translations: [
              otherTranslation,
              {
                ...otherTranslation,
                id: 'unexpected-en-translation',
                lang: 'en',
              },
            ],
          },
        ],
      },
    }
    const plan = buildStaticPagesPlan(
      source,
      (identity) => `${identity.entityType}:${identity.legacyId}`,
    )

    expect(plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-ukrainian-translation',
          severity: 'blocker',
        }),
        expect.objectContaining({
          code: 'inline-asset-evidence-missing',
          severity: 'blocker',
        }),
      ]),
    )
  })
})
