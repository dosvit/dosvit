import { communityStructurePublicUnitPath } from '@dosvit/community-structure/definition'
import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type {
  CalendarAdminEvent,
  CalendarDictionary,
  CalendarStoredObject,
  CalendarTerritorialUnit,
} from '@dosvit/contracts/calendar'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type {
  DocumentReference,
  DocumentTag,
  DocumentType,
} from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type {
  NewsArticleCard,
  NewsCategory,
  NewsTag,
} from '@dosvit/contracts/news'
import {
  documents,
  documentTagLinks,
  documentTags,
  documentTypes,
} from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import {
  newsArticles,
  newsArticleTags,
  newsCategories,
  newsTags,
} from '@dosvit/news/server/schema'
import {
  collectManagedImageObjectIds,
  sanitizeManagedRichText,
} from '@dosvit/rich-text'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryCalendarRepository } from './in-memory-repository'
import type {
  CalendarAuditWriter,
  CalendarDictionaryKind,
  CalendarDictionaryMutationResult,
  CalendarDictionaryRemoveResult,
  CalendarEventMutationResult,
  CalendarEventRemoveResult,
  CalendarMutation,
  CalendarRepository,
  CalendarRepositorySeed,
  CalendarStoredObjectSeed,
  InMemoryCalendarRepository,
} from './repository'
import {
  calendarEventAttachments,
  calendarEventGalleryItems,
  calendarEventInlineImages,
  calendarEvents,
  calendarEventTagLinks,
  calendarEventTags,
  calendarEventTypes,
} from './schema'

export type DrizzleCalendarRepositoryOptions<Transaction> = {
  readonly municipalityId: string
  readonly territorialUnits: readonly CalendarTerritorialUnit[]
  readonly objectDownloadUrl: (
    objectId: string,
    objectKey: string,
  ) => string | null
  readonly objectImageUrl: (
    objectId: string,
    objectKey: string,
    mediaType: string,
  ) => string | null
  readonly createAuditWriter: (transaction: Transaction) => CalendarAuditWriter
}

const toDictionary = (
  row: typeof calendarEventTypes.$inferSelect,
): CalendarDictionary => ({
  id: row.id,
  slug: row.slug,
  label: row.label,
  color: row.color,
  isActive: row.isActive,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const toCommunityReference = (
  row: typeof communityStructureUnits.$inferSelect,
): CommunityStructureUnitReference => ({
  id: row.id,
  slug: row.slug,
  kind: row.kind,
  label:
    row.kind === 'department'
      ? (row.title ?? row.slug)
      : [row.familyName, row.givenName, row.patronymic]
          .filter(Boolean)
          .join(' '),
  position: row.position,
})

const toEnterpriseReference = (
  row: typeof enterprises.$inferSelect,
): EnterpriseReference => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  status: row.status,
  publicPath: `/enterprises-registry/${row.slug}`,
})

const toNewsTag = (row: typeof newsTags.$inferSelect): NewsTag => ({
  id: row.id,
  slug: row.slug,
  label: row.label,
  color: row.color,
})

const toNewsCategory = (
  row: typeof newsCategories.$inferSelect,
): NewsCategory => ({
  id: row.id,
  slug: row.slug,
  label: row.label,
  description: row.description,
  color: row.color,
  isActive: row.isActive,
})

const toDocumentTag = (row: typeof documentTags.$inferSelect): DocumentTag => ({
  id: row.id,
  title: row.title,
  color: row.color,
  isActive: row.isActive,
})

const toDocumentType = (
  row: typeof documentTypes.$inferSelect,
): DocumentType => ({
  id: row.id,
  title: row.title,
  color: row.color,
  sortOrder: row.sortOrder,
  isActive: row.isActive,
})

const toStoredObject = (
  row: typeof storedObjects.$inferSelect,
  municipalityId: string,
  objectDownloadUrl: (objectId: string, objectKey: string) => string | null,
  objectImageUrl: (
    objectId: string,
    objectKey: string,
    mediaType: string,
  ) => string | null,
): CalendarStoredObjectSeed => ({
  id: row.id,
  municipalityId: row.municipalityId,
  ownerFeature: row.ownerFeature,
  originalName: row.originalName,
  mediaType: row.mediaType,
  sizeBytes: row.sizeBytes,
  state: row.state,
  downloadUrl:
    row.municipalityId === municipalityId && row.state === 'ready'
      ? objectDownloadUrl(row.id, row.objectKey)
      : null,
  imageUrl:
    row.municipalityId === municipalityId &&
    row.state === 'ready' &&
    row.mediaType.startsWith('image/')
      ? objectImageUrl(row.id, row.objectKey, row.mediaType)
      : null,
})

const eventValues = (event: CalendarAdminEvent) => ({
  id: event.id,
  state: event.state,
  slug: event.slug,
  typeId: event.type.id,
  sortOrder: event.sortOrder,
  title: event.title,
  startAt: new Date(event.startAt),
  endAt: new Date(event.endAt),
  communityStructureUnitId:
    event.organizer?.kind === 'community-structure-unit'
      ? event.organizer.unit.id
      : null,
  enterpriseId:
    event.organizer?.kind === 'enterprise'
      ? event.organizer.enterprise.id
      : null,
  territorialUnitId: event.territorialUnit?.id ?? null,
  address: event.address ? { ...event.address } : null,
  registrationUrl: event.registrationUrl,
  body: structuredClone(event.body),
  bodyHtml: event.bodyHtml,
  coverObjectId: event.cover?.id ?? null,
  newsTagId: event.newsTagId,
  documentTagId: event.documentTagId,
  createdAt: new Date(event.createdAt),
  updatedAt: new Date(event.updatedAt),
  archivedAt: event.archivedAt ? new Date(event.archivedAt) : null,
})

/**
 * PostgreSQL owns atomicity. Each write locks the municipality Calendar,
 * evaluates domain behavior against one snapshot, appends audit, and persists
 * the resulting aggregate in the same serializable transaction.
 */
export const createDrizzleCalendarRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: DrizzleCalendarRepositoryOptions<
    Parameters<Parameters<typeof database.transaction>[0]>[0]
  >,
): CalendarRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const loadSeed = async (
    executor: Executor,
  ): Promise<CalendarRepositorySeed> => {
    const typeRows = await executor.select().from(calendarEventTypes)
    const tagRows = await executor.select().from(calendarEventTags)
    const eventRows = await executor.select().from(calendarEvents)
    const eventTagRows = await executor.select().from(calendarEventTagLinks)
    const inlineImageRows = await executor
      .select()
      .from(calendarEventInlineImages)
    const galleryRows = await executor.select().from(calendarEventGalleryItems)
    const attachmentRows = await executor
      .select()
      .from(calendarEventAttachments)
    const communityRows = await executor.select().from(communityStructureUnits)
    const enterpriseRows = await executor.select().from(enterprises)
    const newsTagRows = await executor.select().from(newsTags)
    const documentTagRows = await executor.select().from(documentTags)
    const objectRows = await executor.select().from(storedObjects)
    const newsCategoryRows = await executor.select().from(newsCategories)
    const newsArticleRows = await executor.select().from(newsArticles)
    const newsArticleTagRows = await executor.select().from(newsArticleTags)
    const documentTypeRows = await executor.select().from(documentTypes)
    const documentRows = await executor.select().from(documents)
    const documentTagLinkRows = await executor.select().from(documentTagLinks)

    const types = typeRows.map(toDictionary)
    const tags = tagRows.map(toDictionary)
    const typeById = new Map(types.map((value) => [value.id, value]))
    const tagById = new Map(tags.map((value) => [value.id, value]))
    const communityReferences = communityRows.map(toCommunityReference)
    const communityById = new Map(
      communityReferences.map((value) => [value.id, value]),
    )
    const enterpriseReferences = enterpriseRows.map(toEnterpriseReference)
    const enterpriseById = new Map(
      enterpriseReferences.map((value) => [value.id, value]),
    )
    const territorialById = new Map(
      options.territorialUnits.map((value) => [value.id, value]),
    )
    const storedObjectSeeds = objectRows.map((row) =>
      toStoredObject(
        row,
        options.municipalityId,
        options.objectDownloadUrl,
        options.objectImageUrl,
      ),
    )
    const objectById = new Map(
      storedObjectSeeds.map((value) => [value.id, value]),
    )

    const eventTagIds = new Map<string, string[]>()
    for (const relation of eventTagRows) {
      const ids = eventTagIds.get(relation.eventId) ?? []
      ids.push(relation.tagId)
      eventTagIds.set(relation.eventId, ids)
    }
    const galleriesByEvent = new Map<
      string,
      (typeof calendarEventGalleryItems.$inferSelect)[]
    >()
    for (const row of galleryRows) {
      const rows = galleriesByEvent.get(row.eventId) ?? []
      rows.push(row)
      galleriesByEvent.set(row.eventId, rows)
    }
    const attachmentsByEvent = new Map<
      string,
      (typeof calendarEventAttachments.$inferSelect)[]
    >()
    for (const row of attachmentRows) {
      const rows = attachmentsByEvent.get(row.eventId) ?? []
      rows.push(row)
      attachmentsByEvent.set(row.eventId, rows)
    }
    const inlineImageIdsByEvent = new Map<string, Set<string>>()
    for (const relation of inlineImageRows) {
      const ids = inlineImageIdsByEvent.get(relation.eventId) ?? new Set()
      ids.add(relation.objectId)
      inlineImageIdsByEvent.set(relation.eventId, ids)
    }

    const resolveObject = (id: string): CalendarStoredObject => {
      const object = objectById.get(id)
      if (!object) {
        throw new Error(`Calendar relation references missing object ${id}.`)
      }
      return {
        id: object.id,
        originalName: object.originalName,
        mediaType: object.mediaType,
        sizeBytes: object.sizeBytes,
        downloadUrl: object.downloadUrl,
      }
    }

    const events = eventRows.map((row): CalendarAdminEvent => {
      const type = typeById.get(row.typeId)
      if (!type) {
        throw new Error(
          `Calendar event ${row.id} references missing type ${row.typeId}.`,
        )
      }
      const selectedTags = (eventTagIds.get(row.id) ?? []).map((tagId) => {
        const tag = tagById.get(tagId)
        if (!tag) {
          throw new Error(
            `Calendar event ${row.id} references missing tag ${tagId}.`,
          )
        }
        return { ...tag }
      })
      const organizer =
        row.communityStructureUnitId !== null
          ? (() => {
              const unit = communityById.get(row.communityStructureUnitId)
              if (!unit) {
                throw new Error(
                  `Calendar event ${row.id} references missing Community Structure unit.`,
                )
              }
              return {
                kind: 'community-structure-unit' as const,
                unit: { ...unit },
                publicPath: communityStructurePublicUnitPath(unit.slug),
              }
            })()
          : row.enterpriseId !== null
            ? (() => {
                const enterprise = enterpriseById.get(row.enterpriseId)
                if (!enterprise) {
                  throw new Error(
                    `Calendar event ${row.id} references missing Enterprise.`,
                  )
                }
                return {
                  kind: 'enterprise' as const,
                  enterprise: { ...enterprise },
                }
              })()
            : null
      const territorialUnit = row.territorialUnitId
        ? territorialById.get(row.territorialUnitId)
        : null
      if (row.territorialUnitId && !territorialUnit) {
        throw new Error(
          `Calendar event ${row.id} references unknown territorial unit ${row.territorialUnitId}.`,
        )
      }
      const bodyObjectIds = collectManagedImageObjectIds(row.body)
      const relatedObjectIds = inlineImageIdsByEvent.get(row.id) ?? new Set()
      if (
        bodyObjectIds.length !== relatedObjectIds.size ||
        bodyObjectIds.some((objectId) => !relatedObjectIds.has(objectId))
      ) {
        throw new Error(
          `Calendar event ${row.id} inline-image relations do not match its body.`,
        )
      }
      const body = sanitizeManagedRichText(row.body, {
        resolveManagedImageUrl: (objectId) => {
          const object = objectById.get(objectId)
          if (!object) {
            throw new Error(
              `Calendar event ${row.id} references missing inline image ${objectId}.`,
            )
          }
          return object.imageUrl
        },
      })
      return {
        id: row.id,
        state: row.state,
        slug: row.slug,
        title: row.title,
        type: { ...type },
        tags: selectedTags,
        sortOrder: row.sortOrder,
        startAt: row.startAt.toISOString(),
        endAt: row.endAt.toISOString(),
        organizer,
        territorialUnit: territorialUnit ? { ...territorialUnit } : null,
        address: row.address ? { ...row.address } : null,
        registrationUrl: row.registrationUrl,
        body: body.document,
        bodyHtml: body.html,
        cover: row.coverObjectId ? resolveObject(row.coverObjectId) : null,
        gallery: (galleriesByEvent.get(row.id) ?? [])
          .map((item) => ({
            id: item.id,
            object: resolveObject(item.objectId),
            caption: item.caption,
            sortOrder: item.sortOrder,
          }))
          .sort((left, right) => left.sortOrder - right.sortOrder),
        attachments: (attachmentsByEvent.get(row.id) ?? [])
          .map((item) => ({
            id: item.id,
            object: resolveObject(item.objectId),
            title: item.title,
            sortOrder: item.sortOrder,
          }))
          .sort((left, right) => left.sortOrder - right.sortOrder),
        newsTagId: row.newsTagId,
        documentTagId: row.documentTagId,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        archivedAt: row.archivedAt?.toISOString() ?? null,
      }
    })

    const projectedNewsTags = newsTagRows.map(toNewsTag)
    const newsTagById = new Map(
      projectedNewsTags.map((value) => [value.id, value]),
    )
    const newsCategoryById = new Map(
      newsCategoryRows.map(toNewsCategory).map((value) => [value.id, value]),
    )
    const newsTagIdsByArticle = new Map<string, string[]>()
    for (const relation of newsArticleTagRows) {
      const ids = newsTagIdsByArticle.get(relation.articleId) ?? []
      ids.push(relation.tagId)
      newsTagIdsByArticle.set(relation.articleId, ids)
    }
    const relatedNewsByTag: Record<string, NewsArticleCard[]> = {}
    for (const row of newsArticleRows) {
      if (row.state !== 'published' || !row.publishedAt) {
        continue
      }
      const category = newsCategoryById.get(row.categoryId)
      if (!category?.isActive) {
        continue
      }
      const articleTags = (newsTagIdsByArticle.get(row.id) ?? []).flatMap(
        (tagId) => {
          const tag = newsTagById.get(tagId)
          return tag ? [{ ...tag }] : []
        },
      )
      const card: NewsArticleCard = {
        id: row.id,
        slug: row.slug,
        title: row.title,
        teaser: row.teaser,
        publishedAt: row.publishedAt.toISOString(),
        category: { ...category },
        tags: articleTags,
        cover: null,
        isPinned: row.isPinned,
        isHighlighted: row.isHighlighted,
        updatedAt: row.updatedAt.toISOString(),
      }
      for (const tag of articleTags) {
        const cards = relatedNewsByTag[tag.id] ?? []
        cards.push(card)
        relatedNewsByTag[tag.id] = cards
      }
    }

    const projectedDocumentTags = documentTagRows.map(toDocumentTag)
    const documentTypeById = new Map(
      documentTypeRows.map(toDocumentType).map((value) => [value.id, value]),
    )
    const documentTagIdsByDocument = new Map<string, string[]>()
    for (const relation of documentTagLinkRows) {
      const ids = documentTagIdsByDocument.get(relation.documentId) ?? []
      ids.push(relation.tagId)
      documentTagIdsByDocument.set(relation.documentId, ids)
    }
    const relatedDocumentsByTag: Record<string, DocumentReference[]> = {}
    for (const row of documentRows) {
      if (row.state !== 'published') {
        continue
      }
      const type = documentTypeById.get(row.typeId)
      if (!type) {
        continue
      }
      const reference: DocumentReference = {
        id: row.id,
        number: row.number,
        title: row.title,
        type: { ...type },
        publicationDate: row.publicationDate,
        publicPath: `/documents/${row.id}`,
      }
      for (const tagId of documentTagIdsByDocument.get(row.id) ?? []) {
        const references = relatedDocumentsByTag[tagId] ?? []
        references.push(reference)
        relatedDocumentsByTag[tagId] = references
      }
    }

    return {
      municipalityId: options.municipalityId,
      types,
      tags,
      communityStructureUnits: communityReferences,
      selectableCommunityStructureUnitIds: communityRows
        .filter((row) => row.status === 'active')
        .map((row) => row.id),
      enterprises: enterpriseReferences,
      territorialUnits: options.territorialUnits,
      newsTags: projectedNewsTags,
      documentTags: projectedDocumentTags,
      storedObjects: storedObjectSeeds,
      events,
      relatedNewsByTag,
      relatedDocumentsByTag,
    }
  }

  const readRepository = async (): Promise<InMemoryCalendarRepository> =>
    createInMemoryCalendarRepository(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<InMemoryCalendarRepository> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:calendar-write'))`,
    )
    return createInMemoryCalendarRepository(
      await loadSeed(transaction),
      options.createAuditWriter(transaction).append,
    )
  }

  const persistEvent = async (
    transaction: Transaction,
    event: CalendarAdminEvent,
    mutation: CalendarMutation,
  ): Promise<void> => {
    const values = eventValues(event)
    await transaction
      .insert(calendarEvents)
      .values(values)
      .onConflictDoUpdate({
        target: calendarEvents.id,
        set: {
          state: values.state,
          slug: values.slug,
          typeId: values.typeId,
          sortOrder: values.sortOrder,
          title: values.title,
          startAt: values.startAt,
          endAt: values.endAt,
          communityStructureUnitId: values.communityStructureUnitId,
          enterpriseId: values.enterpriseId,
          territorialUnitId: values.territorialUnitId,
          address: values.address,
          registrationUrl: values.registrationUrl,
          body: values.body,
          bodyHtml: values.bodyHtml,
          coverObjectId: values.coverObjectId,
          newsTagId: values.newsTagId,
          documentTagId: values.documentTagId,
          updatedAt: values.updatedAt,
          archivedAt: values.archivedAt,
        },
      })

    await transaction
      .delete(calendarEventTagLinks)
      .where(eq(calendarEventTagLinks.eventId, event.id))
    await transaction
      .delete(calendarEventInlineImages)
      .where(eq(calendarEventInlineImages.eventId, event.id))
    await transaction
      .delete(calendarEventGalleryItems)
      .where(eq(calendarEventGalleryItems.eventId, event.id))
    await transaction
      .delete(calendarEventAttachments)
      .where(eq(calendarEventAttachments.eventId, event.id))
    if (event.tags.length > 0) {
      await transaction
        .insert(calendarEventTagLinks)
        .values(event.tags.map((tag) => ({ eventId: event.id, tagId: tag.id })))
    }
    const inlineImageObjectIds = collectManagedImageObjectIds(event.body)
    if (inlineImageObjectIds.length > 0) {
      await transaction.insert(calendarEventInlineImages).values(
        inlineImageObjectIds.map((objectId) => ({
          eventId: event.id,
          objectId,
        })),
      )
    }
    if (event.gallery.length > 0) {
      await transaction.insert(calendarEventGalleryItems).values(
        event.gallery.map((item) => ({
          id: item.id,
          eventId: event.id,
          objectId: item.object.id,
          caption: item.caption,
          sortOrder: item.sortOrder,
          createdAt: mutation.occurredAt,
          updatedAt: mutation.occurredAt,
        })),
      )
    }
    if (event.attachments.length > 0) {
      await transaction.insert(calendarEventAttachments).values(
        event.attachments.map((item) => ({
          id: item.id,
          eventId: event.id,
          objectId: item.object.id,
          title: item.title,
          sortOrder: item.sortOrder,
          createdAt: mutation.occurredAt,
          updatedAt: mutation.occurredAt,
        })),
      )
    }
  }

  const mutateEvent = async (
    mutation: CalendarMutation,
    operation: (
      repository: InMemoryCalendarRepository,
    ) => Promise<CalendarEventMutationResult>,
  ): Promise<CalendarEventMutationResult> =>
    database.transaction(
      async (transaction) => {
        const repository = await lockedRepository(transaction)
        const result = await operation(repository)
        if (result.kind === 'saved') {
          await persistEvent(transaction, result.event, mutation)
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )

  const persistDictionary = async (
    transaction: Transaction,
    kind: CalendarDictionaryKind,
    value: CalendarDictionary,
  ): Promise<void> => {
    const values = {
      id: value.id,
      slug: value.slug,
      label: value.label,
      color: value.color,
      isActive: value.isActive,
      createdAt: new Date(value.createdAt),
      updatedAt: new Date(value.updatedAt),
    }
    if (kind === 'type') {
      await transaction
        .insert(calendarEventTypes)
        .values(values)
        .onConflictDoUpdate({
          target: calendarEventTypes.id,
          set: {
            slug: values.slug,
            label: values.label,
            color: values.color,
            isActive: values.isActive,
            updatedAt: values.updatedAt,
          },
        })
      return
    }
    await transaction
      .insert(calendarEventTags)
      .values(values)
      .onConflictDoUpdate({
        target: calendarEventTags.id,
        set: {
          slug: values.slug,
          label: values.label,
          color: values.color,
          isActive: values.isActive,
          updatedAt: values.updatedAt,
        },
      })
  }

  const mutateDictionary = async (
    kind: CalendarDictionaryKind,
    operation: (
      repository: InMemoryCalendarRepository,
    ) => Promise<CalendarDictionaryMutationResult>,
  ): Promise<CalendarDictionaryMutationResult> =>
    database.transaction(
      async (transaction) => {
        const repository = await lockedRepository(transaction)
        const result = await operation(repository)
        if (result.kind === 'saved') {
          await persistDictionary(transaction, kind, result.value)
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )

  return {
    async listPublic(query) {
      return (await readRepository()).listPublic(query)
    },
    async findPublic(slug, now) {
      return (await readRepository()).findPublic(slug, now)
    },
    async publicFacets(range) {
      return (await readRepository()).publicFacets(range)
    },
    async upcoming(limit, now) {
      return (await readRepository()).upcoming(limit, now)
    },
    async listAdmin(query) {
      return (await readRepository()).listAdmin(query)
    },
    async findAdmin(id) {
      return (await readRepository()).findAdmin(id)
    },
    async adminReferences() {
      return (await readRepository()).adminReferences()
    },
    async create(input, mutation) {
      return mutateEvent(mutation, (repository) =>
        repository.create(input, mutation),
      )
    },
    async update(id, input, mutation) {
      return mutateEvent(mutation, (repository) =>
        repository.update(id, input, mutation),
      )
    },
    async publish(id, mutation) {
      return mutateEvent(mutation, (repository) =>
        repository.publish(id, mutation),
      )
    },
    async unpublish(id, mutation) {
      return mutateEvent(mutation, (repository) =>
        repository.unpublish(id, mutation),
      )
    },
    async archive(id, mutation) {
      return mutateEvent(mutation, (repository) =>
        repository.archive(id, mutation),
      )
    },
    async restore(id, mutation) {
      return mutateEvent(mutation, (repository) =>
        repository.restore(id, mutation),
      )
    },
    async remove(id, mutation) {
      return database.transaction(
        async (transaction): Promise<CalendarEventRemoveResult> => {
          const repository = await lockedRepository(transaction)
          const result = await repository.remove(id, mutation)
          if (result.kind === 'removed') {
            await transaction
              .delete(calendarEvents)
              .where(eq(calendarEvents.id, result.id))
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },
    async listDictionaries(kind) {
      return (await readRepository()).listDictionaries(kind)
    },
    async createDictionary(kind, input, mutation) {
      return mutateDictionary(kind, (repository) =>
        repository.createDictionary(kind, input, mutation),
      )
    },
    async updateDictionary(kind, id, input, mutation) {
      return mutateDictionary(kind, (repository) =>
        repository.updateDictionary(kind, id, input, mutation),
      )
    },
    async setDictionaryActive(kind, id, isActive, mutation) {
      return mutateDictionary(kind, (repository) =>
        repository.setDictionaryActive(kind, id, isActive, mutation),
      )
    },
    async removeDictionary(kind, id, mutation) {
      return database.transaction(
        async (transaction): Promise<CalendarDictionaryRemoveResult> => {
          const repository = await lockedRepository(transaction)
          const result = await repository.removeDictionary(kind, id, mutation)
          if (result.kind === 'removed') {
            if (kind === 'type') {
              await transaction
                .delete(calendarEventTypes)
                .where(eq(calendarEventTypes.id, id))
            } else {
              await transaction
                .delete(calendarEventTags)
                .where(eq(calendarEventTags.id, id))
            }
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },
  }
}
