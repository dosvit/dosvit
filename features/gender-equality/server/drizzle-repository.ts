import {
  type GenderEqualityAdminSection,
  type GenderEqualityPublicSection,
  type GenderEqualitySettings,
  genderEqualitySectionKeys,
  genderEqualitySectionTitles,
} from '@dosvit/contracts/gender-equality'
import {
  documents,
  documentTagLinks,
  documentTags,
} from '@dosvit/documents/server/schema'
import {
  newsArticles,
  newsArticleTags,
  newsCategories,
  newsTags,
} from '@dosvit/news/server/schema'
import { and, asc, desc, eq, lte } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import type {
  GenderEqualityAuditWriter,
  GenderEqualityMutation,
  GenderEqualityRepository,
} from './repository'
import { genderEqualitySections, genderEqualitySettings } from './schema'

type StoredSection = typeof genderEqualitySections.$inferSelect
type StoredSettings = typeof genderEqualitySettings.$inferSelect

const toAdminSection = (row: StoredSection): GenderEqualityAdminSection => ({
  key: row.key,
  title: genderEqualitySectionTitles[row.key],
  body: structuredClone(row.body),
  bodyHtml: row.bodyHtml,
  isPublished: row.isPublished,
  revision: row.revision,
  updatedAt: row.updatedAt.toISOString(),
})

const toPublicSection = (row: StoredSection): GenderEqualityPublicSection => ({
  key: row.key,
  title: genderEqualitySectionTitles[row.key],
  bodyHtml: row.bodyHtml,
  updatedAt: row.updatedAt.toISOString(),
})

const toSettings = (row: StoredSettings): GenderEqualitySettings => ({
  newsTagId: row.newsTagId,
  documentsTagId: row.documentsTagId,
  revision: row.revision,
  updatedAt: row.updatedAt.toISOString(),
})

const orderedSections = (rows: readonly StoredSection[]): StoredSection[] => {
  const byKey = new Map(rows.map((row) => [row.key, row]))
  return genderEqualitySectionKeys.map((key) => {
    const row = byKey.get(key)
    if (!row) {
      throw new Error(`Gender Equality section ${key} is missing.`)
    }
    return row
  })
}

const auditActor = (mutation: GenderEqualityMutation) => ({
  kind: 'authenticated' as const,
  ...mutation.actor,
})

export const createDrizzleGenderEqualityRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => GenderEqualityAuditWriter,
): GenderEqualityRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const loadSettings = async (executor: Executor): Promise<StoredSettings> => {
    const [row] = await executor
      .select()
      .from(genderEqualitySettings)
      .where(eq(genderEqualitySettings.key, 'default'))
      .limit(1)
    if (!row) {
      throw new Error('Gender Equality settings are missing.')
    }
    return row
  }

  const loadAdminSections = async (
    executor: Executor,
  ): Promise<GenderEqualityAdminSection[]> =>
    orderedSections(await executor.select().from(genderEqualitySections)).map(
      toAdminSection,
    )

  return {
    async publicContent(now) {
      const sectionRows = await database.select().from(genderEqualitySections)
      const settings = await loadSettings(database)
      const relatedNews = settings.newsTagId
        ? await database
            .select({
              id: newsArticles.id,
              slug: newsArticles.slug,
              title: newsArticles.title,
              teaser: newsArticles.teaser,
              publishedAt: newsArticles.publishedAt,
            })
            .from(newsArticles)
            .innerJoin(
              newsArticleTags,
              eq(newsArticleTags.articleId, newsArticles.id),
            )
            .innerJoin(
              newsCategories,
              eq(newsCategories.id, newsArticles.categoryId),
            )
            .where(
              and(
                eq(newsArticleTags.tagId, settings.newsTagId),
                eq(newsArticles.state, 'published'),
                lte(newsArticles.publishedAt, now),
                eq(newsCategories.isActive, true),
              ),
            )
            .orderBy(
              desc(newsArticles.publishedAt),
              desc(newsArticles.updatedAt),
              asc(newsArticles.id),
            )
            .limit(6)
        : []
      const relatedDocuments = settings.documentsTagId
        ? await database
            .select({
              id: documents.id,
              number: documents.number,
              title: documents.title,
              publicationDate: documents.publicationDate,
            })
            .from(documents)
            .innerJoin(
              documentTagLinks,
              eq(documentTagLinks.documentId, documents.id),
            )
            .where(
              and(
                eq(documentTagLinks.tagId, settings.documentsTagId),
                eq(documents.state, 'published'),
              ),
            )
            .orderBy(desc(documents.publicationDate), desc(documents.id))
            .limit(8)
        : []
      return {
        sections: orderedSections(sectionRows)
          .filter((row) => row.isPublished)
          .map(toPublicSection),
        relatedNews: relatedNews.map((article) => {
          if (!article.publishedAt) {
            throw new Error(
              `Published News article ${article.id} has no publication timestamp.`,
            )
          }
          return {
            id: article.id,
            title: article.title,
            teaser: article.teaser,
            publishedAt: article.publishedAt.toISOString(),
            publicPath: `/news/${article.slug}`,
          }
        }),
        relatedDocuments: relatedDocuments.map((row) => ({
          id: row.id,
          number: row.number,
          title: row.title,
          publicationDate: row.publicationDate,
          publicPath: `/documents/${row.id}`,
        })),
      }
    },

    async adminData() {
      const sections = await loadAdminSections(database)
      const settings = toSettings(await loadSettings(database))
      const newsTagRows = await database
        .select()
        .from(newsTags)
        .orderBy(asc(newsTags.label), asc(newsTags.id))
      const documentTagRows = await database
        .select()
        .from(documentTags)
        .orderBy(asc(documentTags.title), asc(documentTags.id))
      return {
        sections,
        settings,
        newsTags: newsTagRows.map((tag) => ({
          id: tag.id,
          label: tag.label,
          isActive: true,
        })),
        documentTags: documentTagRows.map((tag) => ({
          id: tag.id,
          label: tag.title,
          isActive: tag.isActive,
        })),
      }
    },

    async updateSection(input, mutation) {
      return database.transaction(async (transaction) => {
        const [current] = await transaction
          .select()
          .from(genderEqualitySections)
          .where(eq(genderEqualitySections.key, input.key))
          .limit(1)
        if (!current) {
          return { kind: 'not-found' as const }
        }
        if (current.revision !== input.expectedRevision) {
          return { kind: 'revision-conflict' as const }
        }
        const [updated] = await transaction
          .update(genderEqualitySections)
          .set({
            body: structuredClone(input.body),
            bodyHtml: input.bodyHtml,
            isPublished: input.isPublished,
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt,
          })
          .where(
            and(
              eq(genderEqualitySections.key, input.key),
              eq(genderEqualitySections.revision, input.expectedRevision),
            ),
          )
          .returning()
        if (!updated) {
          return { kind: 'revision-conflict' as const }
        }
        const changedFields = [
          ...(JSON.stringify(current.body) === JSON.stringify(input.body)
            ? []
            : ['body']),
          ...(current.isPublished === input.isPublished ? [] : ['isPublished']),
        ]
        await createAuditWriter(transaction).append({
          actor: auditActor(mutation),
          requestId: mutation.requestId,
          featureKey: 'gender-equality',
          action: 'gender-equality.section.updated',
          target: { type: 'gender-equality-section', id: input.key },
          details: {
            previousRevision: current.revision,
            revision: updated.revision,
            isPublished: updated.isPublished,
            changedFields,
            newsTagId: null,
            documentsTagId: null,
          },
          occurredAt: mutation.occurredAt,
        })
        return { kind: 'updated' as const, value: toAdminSection(updated) }
      })
    },

    async updateSettings(input, mutation) {
      return database.transaction(async (transaction) => {
        const current = await loadSettings(transaction)
        if (current.revision !== input.expectedRevision) {
          return { kind: 'revision-conflict' as const }
        }
        if (input.newsTagId !== null) {
          const [tag] = await transaction
            .select({ id: newsTags.id })
            .from(newsTags)
            .where(eq(newsTags.id, input.newsTagId))
            .limit(1)
          if (!tag) {
            return { kind: 'reference-not-found' as const }
          }
        }
        if (input.documentsTagId !== null) {
          const [tag] = await transaction
            .select({ id: documentTags.id })
            .from(documentTags)
            .where(eq(documentTags.id, input.documentsTagId))
            .limit(1)
          if (!tag) {
            return { kind: 'reference-not-found' as const }
          }
        }
        const [updated] = await transaction
          .update(genderEqualitySettings)
          .set({
            newsTagId: input.newsTagId,
            documentsTagId: input.documentsTagId,
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt,
          })
          .where(
            and(
              eq(genderEqualitySettings.key, 'default'),
              eq(genderEqualitySettings.revision, input.expectedRevision),
            ),
          )
          .returning()
        if (!updated) {
          return { kind: 'revision-conflict' as const }
        }
        const changedFields = [
          ...(current.newsTagId === updated.newsTagId ? [] : ['newsTagId']),
          ...(current.documentsTagId === updated.documentsTagId
            ? []
            : ['documentsTagId']),
        ]
        await createAuditWriter(transaction).append({
          actor: auditActor(mutation),
          requestId: mutation.requestId,
          featureKey: 'gender-equality',
          action: 'gender-equality.settings.updated',
          target: { type: 'gender-equality-settings', id: 'default' },
          details: {
            previousRevision: current.revision,
            revision: updated.revision,
            isPublished: null,
            changedFields,
            newsTagId: updated.newsTagId,
            documentsTagId: updated.documentsTagId,
          },
          occurredAt: mutation.occurredAt,
        })
        return { kind: 'updated' as const, value: toSettings(updated) }
      })
    },
  }
}
