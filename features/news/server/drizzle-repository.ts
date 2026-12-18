import type { DocumentReference } from '@dosvit/contracts/documents'
import type {
  NewsAdminArticle,
  NewsCategory,
  NewsTag,
} from '@dosvit/contracts/news'
import { documents, documentTypes } from '@dosvit/documents/server/schema'
import {
  collectManagedImageObjectIds,
  sanitizeManagedRichText,
} from '@dosvit/rich-text'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryNewsRepository } from './in-memory-repository'
import type {
  InMemoryNewsRepository,
  NewsAuditWriter,
  NewsDictionaryMutationResult,
  NewsDictionaryRemoveResult,
  NewsDocumentSeed,
  NewsMutation,
  NewsMutationResult,
  NewsRemoveResult,
  NewsRepository,
  NewsRepositorySeed,
  NewsTagMergeResult,
} from './repository'
import {
  newsArticleDocuments,
  newsArticleGalleryItems,
  newsArticleInlineImages,
  newsArticles,
  newsArticleTags,
  newsCategories,
  newsTags,
} from './schema'

type StoredCategoryRow = typeof newsCategories.$inferSelect
type StoredTagRow = typeof newsTags.$inferSelect
type StoredArticleRow = typeof newsArticles.$inferSelect
type StoredArticleTagRow = typeof newsArticleTags.$inferSelect
type StoredGalleryRow = typeof newsArticleGalleryItems.$inferSelect
type StoredInlineImageRow = typeof newsArticleInlineImages.$inferSelect
type StoredArticleDocumentRow = typeof newsArticleDocuments.$inferSelect

const toCategory = (row: StoredCategoryRow): NewsCategory => ({
  id: row.id,
  slug: row.slug,
  label: row.label,
  description: row.description,
  color: row.color,
  isActive: row.isActive,
})

const toTag = (row: StoredTagRow): NewsTag => ({
  id: row.id,
  slug: row.slug,
  label: row.label,
  color: row.color,
})

const toArticle = (
  row: StoredArticleRow,
  category: NewsCategory,
  tags: readonly NewsTag[],
  cover: NewsAdminArticle['cover'],
  gallery: NewsAdminArticle['gallery'],
  linkedDocuments: NewsAdminArticle['documents'],
  body: Pick<NewsAdminArticle, 'body' | 'bodyHtml'>,
): NewsAdminArticle => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  teaser: row.teaser,
  state: row.state,
  publishedAt: row.publishedAt?.toISOString() ?? null,
  category: { ...category },
  tags: tags.map((tag) => ({ ...tag })),
  body: structuredClone(body.body),
  bodyHtml: body.bodyHtml,
  cover: cover ? { ...cover } : null,
  gallery: gallery.map((item) => ({
    ...item,
    object: { ...item.object },
  })),
  documents: linkedDocuments.map((document) => ({
    ...document,
    type: { ...document.type },
  })),
  isPinned: row.isPinned,
  isHighlighted: row.isHighlighted,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const articleValues = (article: NewsAdminArticle) => ({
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
})

/**
 * PostgreSQL remains the transaction boundary. A municipality-wide advisory
 * lock serializes slug and pin decisions; the partial unique index is the
 * final invariant backstop.
 */
export const createDrizzleNewsRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => NewsAuditWriter,
  tagReferences?: {
    readonly hasReferences: (
      transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
      tagId: string,
    ) => Promise<boolean>
    readonly mergeReferences: (
      transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
      sourceId: string,
      targetId: string,
      occurredAt: Date,
    ) => Promise<void>
  },
  mediaReferences?: {
    readonly municipalityId: string
    readonly objectImageUrl: (
      objectId: string,
      objectKey: string,
      mediaType: string,
    ) => string | null
  },
): NewsRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const loadSeed = async (executor: Executor): Promise<NewsRepositorySeed> => {
    const categoryRows = await executor.select().from(newsCategories)
    const tagRows = await executor.select().from(newsTags)
    const articleRows = await executor.select().from(newsArticles)
    const articleTagRows = await executor.select().from(newsArticleTags)
    const galleryRows = await executor.select().from(newsArticleGalleryItems)
    const inlineImageRows = await executor
      .select()
      .from(newsArticleInlineImages)
    const articleDocumentRows = await executor
      .select()
      .from(newsArticleDocuments)
    const objectRows = await executor
      .select()
      .from(storedObjects)
      .where(eq(storedObjects.ownerFeature, 'news'))
    const documentRows = await executor.select().from(documents)
    const documentTypeRows = await executor.select().from(documentTypes)
    const categories = categoryRows.map(toCategory)
    const tags = tagRows.map(toTag)
    const categoryById = new Map(
      categories.map((category) => [category.id, category]),
    )
    const tagById = new Map(tags.map((tag) => [tag.id, tag]))
    const tagIdsByArticle = new Map<string, string[]>()
    for (const relation of articleTagRows as StoredArticleTagRow[]) {
      const tagIds = tagIdsByArticle.get(relation.articleId) ?? []
      tagIds.push(relation.tagId)
      tagIdsByArticle.set(relation.articleId, tagIds)
    }

    const storedObjectSeeds = objectRows.map((row) => ({
      id: row.id,
      municipalityId: row.municipalityId,
      ownerFeature: row.ownerFeature,
      state: row.state,
      originalName: row.originalName,
      mediaType: row.mediaType,
      sizeBytes: row.sizeBytes,
      imageUrl:
        row.state === 'ready' && row.mediaType.startsWith('image/')
          ? (mediaReferences?.objectImageUrl(
              row.id,
              row.objectKey,
              row.mediaType,
            ) ?? null)
          : null,
    }))
    const objectById = new Map(
      storedObjectSeeds.map((object) => [object.id, object]),
    )
    const resolveObject = (objectId: string) => {
      const object = objectById.get(objectId)
      if (!object) {
        throw new Error(`News references missing stored object ${objectId}.`)
      }
      return {
        id: object.id,
        originalName: object.originalName,
        mediaType: object.mediaType,
        sizeBytes: object.sizeBytes,
        imageUrl: object.imageUrl,
      }
    }
    const galleryByArticle = new Map<string, StoredGalleryRow[]>()
    for (const relation of galleryRows as StoredGalleryRow[]) {
      const rows = galleryByArticle.get(relation.articleId) ?? []
      rows.push(relation)
      galleryByArticle.set(relation.articleId, rows)
    }
    const inlineImageIdsByArticle = new Map<string, Set<string>>()
    for (const relation of inlineImageRows as StoredInlineImageRow[]) {
      const ids = inlineImageIdsByArticle.get(relation.articleId) ?? new Set()
      ids.add(relation.objectId)
      inlineImageIdsByArticle.set(relation.articleId, ids)
    }

    const documentTypeById = new Map(
      documentTypeRows.map((row) => [
        row.id,
        {
          id: row.id,
          title: row.title,
          color: row.color,
          sortOrder: row.sortOrder,
          isActive: row.isActive,
        },
      ]),
    )
    const documentSeeds: NewsDocumentSeed[] = documentRows.map((row) => {
      const type = documentTypeById.get(row.typeId)
      if (!type) {
        throw new Error(
          `Document ${row.id} references missing type ${row.typeId}.`,
        )
      }
      return {
        id: row.id,
        number: row.number,
        title: row.title,
        type: { ...type },
        publicationDate: row.publicationDate,
        publicPath: `/documents/${row.id}`,
        isPublic: row.state === 'published',
      }
    })
    const documentById = new Map(
      documentSeeds.map((document) => [document.id, document]),
    )
    const documentIdsByArticle = new Map<string, string[]>()
    for (const relation of articleDocumentRows as StoredArticleDocumentRow[]) {
      const ids = documentIdsByArticle.get(relation.articleId) ?? []
      ids.push(relation.documentId)
      documentIdsByArticle.set(relation.articleId, ids)
    }

    const articles = (articleRows as StoredArticleRow[]).map((row) => {
      const category = categoryById.get(row.categoryId)
      if (!category) {
        throw new Error(
          `News article ${row.id} references missing category ${row.categoryId}.`,
        )
      }
      const articleTags = (tagIdsByArticle.get(row.id) ?? []).map((tagId) => {
        const tag = tagById.get(tagId)
        if (!tag) {
          throw new Error(
            `News article ${row.id} references missing tag ${tagId}.`,
          )
        }
        return tag
      })
      const linkedDocuments = (documentIdsByArticle.get(row.id) ?? []).map(
        (documentId): DocumentReference => {
          const document = documentById.get(documentId)
          if (!document) {
            throw new Error(
              `News article ${row.id} references missing document ${documentId}.`,
            )
          }
          const { isPublic: _isPublic, ...reference } = document
          return { ...reference, type: { ...reference.type } }
        },
      )
      const gallery = (galleryByArticle.get(row.id) ?? [])
        .map((item) => ({
          id: item.id,
          object: resolveObject(item.objectId),
          caption: item.caption,
          sortOrder: item.sortOrder,
        }))
        .sort((left, right) => left.sortOrder - right.sortOrder)
      const bodyObjectIds = collectManagedImageObjectIds(row.body)
      const relatedObjectIds = inlineImageIdsByArticle.get(row.id) ?? new Set()
      if (
        bodyObjectIds.length !== relatedObjectIds.size ||
        bodyObjectIds.some((objectId) => !relatedObjectIds.has(objectId))
      ) {
        throw new Error(
          `News article ${row.id} inline-image relations do not match its body.`,
        )
      }
      const body = sanitizeManagedRichText(row.body, {
        resolveManagedImageUrl: (objectId) => resolveObject(objectId).imageUrl,
      })
      return toArticle(
        row,
        category,
        articleTags,
        row.coverObjectId ? resolveObject(row.coverObjectId) : null,
        gallery,
        linkedDocuments,
        { body: body.document, bodyHtml: body.html },
      )
    })
    return {
      ...(mediaReferences
        ? { municipalityId: mediaReferences.municipalityId }
        : {}),
      categories,
      tags,
      storedObjects: storedObjectSeeds,
      documents: documentSeeds,
      articles,
    }
  }

  const readRepository = async (): Promise<InMemoryNewsRepository> =>
    createInMemoryNewsRepository(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<InMemoryNewsRepository> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:news-write'))`,
    )
    return createInMemoryNewsRepository(
      await loadSeed(transaction),
      createAuditWriter(transaction).append,
    )
  }

  const persistArticle = async (
    transaction: Transaction,
    article: NewsAdminArticle,
    displacedPinnedArticleId: string | null,
    mutation: NewsMutation,
  ): Promise<void> => {
    if (displacedPinnedArticleId) {
      await transaction
        .update(newsArticles)
        .set({
          isPinned: false,
          updatedAt: mutation.occurredAt,
        })
        .where(eq(newsArticles.id, displacedPinnedArticleId))
    }

    const values = articleValues(article)
    await transaction
      .insert(newsArticles)
      .values(values)
      .onConflictDoUpdate({
        target: newsArticles.id,
        set: {
          slug: values.slug,
          title: values.title,
          teaser: values.teaser,
          categoryId: values.categoryId,
          body: values.body,
          bodyHtml: values.bodyHtml,
          coverObjectId: values.coverObjectId,
          state: values.state,
          publishedAt: values.publishedAt,
          isPinned: values.isPinned,
          isHighlighted: values.isHighlighted,
          updatedAt: values.updatedAt,
        },
      })

    await transaction
      .delete(newsArticleTags)
      .where(eq(newsArticleTags.articleId, article.id))
    if (article.tags.length > 0) {
      await transaction.insert(newsArticleTags).values(
        article.tags.map((tag) => ({
          articleId: article.id,
          tagId: tag.id,
        })),
      )
    }

    await transaction
      .delete(newsArticleGalleryItems)
      .where(eq(newsArticleGalleryItems.articleId, article.id))
    if (article.gallery.length > 0) {
      await transaction.insert(newsArticleGalleryItems).values(
        article.gallery.map((item) => ({
          id: item.id,
          articleId: article.id,
          objectId: item.object.id,
          caption: item.caption,
          sortOrder: item.sortOrder,
          createdAt: mutation.occurredAt,
          updatedAt: mutation.occurredAt,
        })),
      )
    }

    await transaction
      .delete(newsArticleInlineImages)
      .where(eq(newsArticleInlineImages.articleId, article.id))
    const inlineImageObjectIds = collectManagedImageObjectIds(article.body)
    if (inlineImageObjectIds.length > 0) {
      await transaction.insert(newsArticleInlineImages).values(
        inlineImageObjectIds.map((objectId) => ({
          articleId: article.id,
          objectId,
        })),
      )
    }

    await transaction
      .delete(newsArticleDocuments)
      .where(eq(newsArticleDocuments.articleId, article.id))
    if (article.documents.length > 0) {
      await transaction.insert(newsArticleDocuments).values(
        article.documents.map((document) => ({
          articleId: article.id,
          documentId: document.id,
        })),
      )
    }
  }

  const mutateArticle = async (
    mutation: NewsMutation,
    operation: (
      repository: InMemoryNewsRepository,
    ) => Promise<NewsMutationResult>,
  ): Promise<NewsMutationResult> =>
    database.transaction(
      async (transaction) => {
        const repository = await lockedRepository(transaction)
        const result = await operation(repository)
        if (result.kind === 'saved') {
          await persistArticle(
            transaction,
            result.article,
            result.displacedPinnedArticleId,
            mutation,
          )
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )

  const persistCategory = async (
    transaction: Transaction,
    value: NewsCategory,
    mutation: NewsMutation,
  ): Promise<void> => {
    await transaction
      .insert(newsCategories)
      .values({
        ...value,
        createdAt: mutation.occurredAt,
        updatedAt: mutation.occurredAt,
      })
      .onConflictDoUpdate({
        target: newsCategories.id,
        set: {
          slug: value.slug,
          label: value.label,
          description: value.description,
          color: value.color,
          isActive: value.isActive,
          updatedAt: mutation.occurredAt,
        },
      })
  }

  const persistTag = async (
    transaction: Transaction,
    value: NewsTag,
    mutation: NewsMutation,
  ): Promise<void> => {
    await transaction
      .insert(newsTags)
      .values({
        ...value,
        createdAt: mutation.occurredAt,
        updatedAt: mutation.occurredAt,
      })
      .onConflictDoUpdate({
        target: newsTags.id,
        set: {
          slug: value.slug,
          label: value.label,
          color: value.color,
          updatedAt: mutation.occurredAt,
        },
      })
  }

  const mutateCategory = async (
    mutation: NewsMutation,
    operation: (
      repository: InMemoryNewsRepository,
    ) => Promise<NewsDictionaryMutationResult<NewsCategory>>,
  ): Promise<NewsDictionaryMutationResult<NewsCategory>> =>
    database.transaction(
      async (transaction) => {
        const result = await operation(await lockedRepository(transaction))
        if (result.kind === 'saved') {
          await persistCategory(transaction, result.value, mutation)
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )

  const mutateTag = async (
    mutation: NewsMutation,
    operation: (
      repository: InMemoryNewsRepository,
    ) => Promise<NewsDictionaryMutationResult<NewsTag>>,
  ): Promise<NewsDictionaryMutationResult<NewsTag>> =>
    database.transaction(
      async (transaction) => {
        const result = await operation(await lockedRepository(transaction))
        if (result.kind === 'saved') {
          await persistTag(transaction, result.value, mutation)
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )

  return {
    async listPublic(query, now) {
      return (await readRepository()).listPublic(query, now)
    },

    async findPublic(slug, now) {
      return (await readRepository()).findPublic(slug, now)
    },

    async listRelated(input, now) {
      return (await readRepository()).listRelated(input, now)
    },

    async listPublicReferences(now) {
      return (await readRepository()).listPublicReferences(now)
    },

    async listAdminReferences() {
      return (await readRepository()).listAdminReferences()
    },

    async listAdmin(query) {
      return (await readRepository()).listAdmin(query)
    },

    async findAdmin(id) {
      return (await readRepository()).findAdmin(id)
    },

    async create(input, mutation) {
      return mutateArticle(mutation, (repository) =>
        repository.create(input, mutation),
      )
    },

    async update(id, input, mutation, canManageEditorialFlags) {
      return mutateArticle(mutation, (repository) =>
        repository.update(id, input, mutation, canManageEditorialFlags),
      )
    },

    async publish(input, mutation) {
      return mutateArticle(mutation, (repository) =>
        repository.publish(input, mutation),
      )
    },

    async unpublish(id, mutation) {
      return mutateArticle(mutation, (repository) =>
        repository.unpublish(id, mutation),
      )
    },

    async archive(id, mutation) {
      return mutateArticle(mutation, (repository) =>
        repository.archive(id, mutation),
      )
    },

    async restore(id, mutation) {
      return mutateArticle(mutation, (repository) =>
        repository.restore(id, mutation),
      )
    },

    async remove(id, mutation) {
      return database.transaction(
        async (transaction): Promise<NewsRemoveResult> => {
          const repository = await lockedRepository(transaction)
          const result = await repository.remove(id, mutation)
          if (result.kind === 'removed') {
            await transaction
              .delete(newsArticles)
              .where(eq(newsArticles.id, result.id))
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },

    async listCategories() {
      return (await readRepository()).listCategories()
    },

    async createCategory(input, mutation) {
      return mutateCategory(mutation, (repository) =>
        repository.createCategory(input, mutation),
      )
    },

    async updateCategory(id, input, mutation) {
      return mutateCategory(mutation, (repository) =>
        repository.updateCategory(id, input, mutation),
      )
    },

    async setCategoryActive(id, isActive, mutation) {
      return mutateCategory(mutation, (repository) =>
        repository.setCategoryActive(id, isActive, mutation),
      )
    },

    async removeCategory(id, mutation) {
      return database.transaction(
        async (transaction): Promise<NewsDictionaryRemoveResult> => {
          const result = await (
            await lockedRepository(transaction)
          ).removeCategory(id, mutation)
          if (result.kind === 'removed') {
            await transaction
              .delete(newsCategories)
              .where(eq(newsCategories.id, id))
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },

    async listTags() {
      return (await readRepository()).listTags()
    },

    async createTag(input, mutation) {
      return mutateTag(mutation, (repository) =>
        repository.createTag(input, mutation),
      )
    },

    async updateTag(id, input, mutation) {
      return mutateTag(mutation, (repository) =>
        repository.updateTag(id, input, mutation),
      )
    },

    async mergeTag(sourceId, targetId, mutation) {
      return database.transaction(
        async (transaction): Promise<NewsTagMergeResult> => {
          const result = await (await lockedRepository(transaction)).mergeTag(
            sourceId,
            targetId,
            mutation,
          )
          if (result.kind !== 'merged') {
            return result
          }
          await tagReferences?.mergeReferences(
            transaction,
            sourceId,
            targetId,
            mutation.occurredAt,
          )
          await transaction.execute(sql`
            insert into ${newsArticleTags} (article_id, tag_id)
            select article_id, ${targetId}
            from ${newsArticleTags}
            where tag_id = ${sourceId}
            on conflict do nothing
          `)
          await transaction
            .delete(newsArticleTags)
            .where(eq(newsArticleTags.tagId, sourceId))
          await transaction.delete(newsTags).where(eq(newsTags.id, sourceId))
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },

    async removeTag(id, mutation) {
      return database.transaction(
        async (transaction): Promise<NewsDictionaryRemoveResult> => {
          const repository = await lockedRepository(transaction)
          if (await tagReferences?.hasReferences(transaction, id)) {
            return { kind: 'in-use' }
          }
          const result = await repository.removeTag(id, mutation)
          if (result.kind === 'removed') {
            await transaction.delete(newsTags).where(eq(newsTags.id, id))
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },
  }
}
