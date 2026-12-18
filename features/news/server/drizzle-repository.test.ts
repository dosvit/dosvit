import { collectManagedImageObjectIds } from '@dosvit/contracts/rich-text'
import { documents, documentTypes } from '@dosvit/documents/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { describe, expect, it } from 'vitest'

import { createDrizzleNewsRepository } from './drizzle-repository'
import type { NewsAuditEvent, NewsMutation } from './repository'
import {
  newsArticleDocuments,
  newsArticleGalleryItems,
  newsArticleInlineImages,
  newsArticles,
  newsArticleTags,
  newsCategories,
  newsTags,
} from './schema'
import { createNewsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createNewsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

type Write = {
  readonly table: unknown
  readonly values: unknown
}

const rowsFromFixture = (): Map<unknown, readonly unknown[]> => {
  const uniqueDocumentTypes = new Map(
    fixture.documents.map((document) => [document.type.id, document.type]),
  )
  return new Map<unknown, readonly unknown[]>([
    [
      newsCategories,
      fixture.categories.map((category) => ({
        ...category,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      })),
    ],
    [
      newsTags,
      fixture.tags.map((tag) => ({
        ...tag,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      })),
    ],
    [
      newsArticles,
      fixture.articles.map((article) => ({
        id: article.id,
        slug: article.slug,
        title: article.title,
        teaser: article.teaser,
        categoryId: article.category.id,
        body: structuredClone(article.body),
        bodyHtml: article.bodyHtml,
        coverObjectId: article.cover?.id ?? null,
        state: article.state,
        publishedAt: article.publishedAt ? new Date(article.publishedAt) : null,
        isPinned: article.isPinned,
        isHighlighted: article.isHighlighted,
        createdAt: new Date(article.createdAt),
        updatedAt: new Date(article.updatedAt),
      })),
    ],
    [
      newsArticleTags,
      fixture.articles.flatMap((article) =>
        article.tags.map((tag) => ({
          articleId: article.id,
          tagId: tag.id,
        })),
      ),
    ],
    [
      newsArticleGalleryItems,
      fixture.articles.flatMap((article) =>
        article.gallery.map((item) => ({
          id: item.id,
          articleId: article.id,
          objectId: item.object.id,
          caption: item.caption,
          sortOrder: item.sortOrder,
          createdAt: new Date(article.createdAt),
          updatedAt: new Date(article.updatedAt),
        })),
      ),
    ],
    [
      newsArticleInlineImages,
      fixture.articles.flatMap((article) =>
        collectManagedImageObjectIds(article.body).map((objectId) => ({
          articleId: article.id,
          objectId,
        })),
      ),
    ],
    [
      newsArticleDocuments,
      fixture.articles.flatMap((article) =>
        article.documents.map((document) => ({
          articleId: article.id,
          documentId: document.id,
        })),
      ),
    ],
    [
      storedObjects,
      fixture.storedObjects.map((object) => ({
        ...object,
        sizeBytes: object.sizeBytes,
        createdAt: new Date(object.createdAt),
        readyAt: new Date(object.readyAt),
      })),
    ],
    [
      documents,
      fixture.documents.map((document) => ({
        id: document.id,
        number: document.number,
        title: document.title,
        typeId: document.type.id,
        publicationDate: document.publicationDate,
        state: document.isPublic ? 'published' : 'draft',
      })),
    ],
    [documentTypes, [...uniqueDocumentTypes.values()]],
  ])
}

const createDatabaseDouble = (
  rows: ReadonlyMap<unknown, readonly unknown[]>,
) => {
  const inserts: Write[] = []
  const deletes: unknown[] = []
  const transactionOptions: unknown[] = []

  const executor = {
    select() {
      let table: unknown
      const resolve = () => Promise.resolve(rows.get(table) ?? [])
      const builder = {
        from(nextTable: unknown) {
          table = nextTable
          return builder
        },
        where() {
          return resolve()
        },
        // biome-ignore lint/suspicious/noThenProperty: Drizzle query builders are intentionally thenable.
        then<ResultOne = readonly unknown[], ResultTwo = never>(
          fulfilled?:
            | ((
                value: readonly unknown[],
              ) => ResultOne | PromiseLike<ResultOne>)
            | null,
          rejected?:
            | ((reason: unknown) => ResultTwo | PromiseLike<ResultTwo>)
            | null,
        ) {
          return resolve().then(fulfilled, rejected)
        },
      }
      return builder
    },
    execute() {
      return Promise.resolve({ rows: [] })
    },
    insert(table: unknown) {
      return {
        values(values: unknown) {
          inserts.push({ table, values })
          const complete = Promise.resolve()
          return {
            onConflictDoUpdate() {
              return complete
            },
            // biome-ignore lint/suspicious/noThenProperty: Drizzle insert builders are intentionally thenable.
            then: complete.then.bind(complete),
          }
        },
      }
    },
    delete(table: unknown) {
      return {
        where() {
          deletes.push(table)
          return Promise.resolve()
        },
      }
    },
    update() {
      throw new Error('This test must not displace the pinned article.')
    },
  }

  const database = {
    ...executor,
    transaction<Result>(
      operation: (transaction: typeof executor) => Promise<Result>,
      options?: unknown,
    ) {
      transactionOptions.push(options)
      return operation(executor)
    },
  } as unknown as NodePgDatabase<Record<string, unknown>>

  return { database, deletes, inserts, transactionOptions }
}

describe('News Drizzle repository inline images', () => {
  it('persists body-derived object relations and Imagor HTML in one transaction', async () => {
    const category = fixture.categories[0]
    const tag = fixture.tags[0]
    const inlineImage = fixture.storedObjects[2]
    if (!category || !tag || !inlineImage) {
      throw new Error('News Drizzle fixture is incomplete.')
    }
    const databaseDouble = createDatabaseDouble(rowsFromFixture())
    const auditEvents: NewsAuditEvent[] = []
    const repository = createDrizzleNewsRepository(
      databaseDouble.database,
      () => ({
        async append(event) {
          auditEvents.push(event)
        },
      }),
      undefined,
      {
        municipalityId,
        objectImageUrl: (_objectId, objectKey) =>
          `https://imagor.example.test/unsafe/1600x0/filters:format(webp)/${objectKey}`,
      },
    )
    const mutation: NewsMutation = {
      actor: {
        id: '00000000-0000-4000-8000-000000000003',
        municipalityId,
        subject: 'user_test_hromada',
        organizationId: 'org_test_hromada',
        displayName: 'Вигадана адміністраторка',
      },
      requestId: 'request_news_drizzle_inline_image',
      occurredAt: new Date('2026-08-01T12:00:00.000Z'),
    }

    const result = await repository.create(
      {
        slug: 'drizzle-vbudovane-zobrazhennia',
        title: 'Drizzle-перевірка вбудованого зображення',
        teaser: 'Повністю вигаданий матеріал для перевірки транзакції.',
        categoryId: category.id,
        tagIds: [tag.id],
        body: {
          type: 'doc',
          content: [
            {
              type: 'managedImage',
              attrs: {
                objectId: inlineImage.id,
                alt: 'Вигадане вбудоване фото',
              },
            },
          ],
        },
        isPinned: false,
        isHighlighted: false,
      },
      mutation,
    )

    expect(result).toMatchObject({
      kind: 'saved',
      article: {
        bodyHtml: expect.stringContaining(
          `https://imagor.example.test/unsafe/1600x0/filters:format(webp)/${inlineImage.objectKey}`,
        ),
      },
    })
    if (result.kind !== 'saved') {
      throw new Error('News Drizzle article was not saved.')
    }
    expect(databaseDouble.deletes).toContain(newsArticleInlineImages)
    expect(
      databaseDouble.inserts.find(
        ({ table }) => table === newsArticleInlineImages,
      )?.values,
    ).toEqual([{ articleId: result.article.id, objectId: inlineImage.id }])
    expect(auditEvents[0]?.details).toMatchObject({
      inlineImageObjectIds: [inlineImage.id],
      objectIds: [inlineImage.id],
    })
    expect(databaseDouble.transactionOptions.at(-1)).toEqual({
      isolationLevel: 'serializable',
    })
  })

  it('fails closed when persisted relations drift from body JSON', async () => {
    const rows = rowsFromFixture()
    rows.set(newsArticleInlineImages, [])
    const repository = createDrizzleNewsRepository(
      createDatabaseDouble(rows).database,
      () => ({ append: async () => undefined }),
      undefined,
      {
        municipalityId,
        objectImageUrl: (_objectId, objectKey) =>
          `https://imagor.example.test/unsafe/1600x0/${objectKey}`,
      },
    )

    await expect(
      repository.listAdmin({ page: 1, pageSize: 20 }),
    ).rejects.toThrow(/inline-image relations do not match its body/)
  })
})
