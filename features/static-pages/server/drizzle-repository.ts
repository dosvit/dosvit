import {
  type StaticPageAdminDetail,
  type StaticPageAdminItem,
  type StaticPageDocumentAttachment,
  type StaticPageGalleryItem,
  type StaticPageGroup,
  type StaticPagePublicDetail,
  type StaticPageStoredObject,
  tiptapDocumentSchema,
} from '@dosvit/contracts/static-pages'
import { storedObjects } from '@dosvit/stored-objects/schema'
import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  isNull,
  lte,
  max,
  ne,
  notInArray,
  or,
  type SQL,
  sql,
} from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { staticPagesFeatureDefinition } from '../definition'
import type {
  PreparedStaticPageWrite,
  StaticPageGroupMutationResult,
  StaticPageGroupReorderResult,
  StaticPageMutationResult,
  StaticPageRemoveResult,
  StaticPagesAuditWriter,
  StaticPagesRepository,
} from './repository'
import {
  createStaticPageAuditEvent,
  createStaticPageGroupAuditEvent,
  createStaticPageGroupsReorderedAuditEvent,
  createStaticPageLifecycleAuditEvent,
  createStaticPageRemovedAuditEvent,
} from './repository'
import {
  staticPageDocuments,
  staticPageGalleryItems,
  staticPageGroups,
  staticPageSlugRedirects,
  staticPages,
} from './schema'

type StoredPage = typeof staticPages.$inferSelect
type StoredGroup = typeof staticPageGroups.$inferSelect
type StoredGalleryItem = typeof staticPageGalleryItems.$inferSelect
type StoredDocumentAttachment = typeof staticPageDocuments.$inferSelect
type StoredObject = typeof storedObjects.$inferSelect

type PageAttachments = {
  readonly gallery: StaticPageGalleryItem[]
  readonly documents: StaticPageDocumentAttachment[]
}

const toStoredObject = (object: StoredObject): StaticPageStoredObject => ({
  id: object.id,
  originalName: object.originalName,
  mediaType: object.mediaType,
  sizeBytes: object.sizeBytes,
  state: object.state,
})

const toContractGroup = (group: StoredGroup): StaticPageGroup => ({
  id: group.id,
  slug: group.slug,
  title: group.title,
  menuIcon: group.menuIcon,
  isActive: group.isActive,
  sort: group.sort,
})

const toAdminItem = (
  page: StoredPage,
  group: StoredGroup | null,
): StaticPageAdminItem => ({
  id: page.id,
  slug: page.slug,
  title: page.title,
  state: page.state,
  publishedAt: page.publishedAt?.toISOString() ?? null,
  inMenu: page.inMenu,
  menuIcon: page.menuIcon,
  sort: page.sort,
  group: group
    ? {
        id: group.id,
        slug: group.slug,
        title: group.title,
        isActive: group.isActive,
      }
    : null,
  createdAt: page.createdAt.toISOString(),
  updatedAt: page.updatedAt.toISOString(),
})

const toAdminDetail = (
  page: StoredPage,
  group: StoredGroup | null,
  attachments: PageAttachments,
): StaticPageAdminDetail => ({
  ...toAdminItem(page, group),
  body: tiptapDocumentSchema.parse(page.body),
  bodyHtml: page.bodyHtml,
  gallery: attachments.gallery,
  documents: attachments.documents,
})

const toPublicDetail = (
  page: StoredPage,
  group: StoredGroup | null,
  attachments: PageAttachments,
): StaticPagePublicDetail => ({
  id: page.id,
  slug: page.slug,
  title: page.title,
  bodyHtml: page.bodyHtml,
  publishedAt: page.publishedAt?.toISOString() ?? null,
  updatedAt: page.updatedAt.toISOString(),
  group: group
    ? {
        id: group.id,
        slug: group.slug,
        title: group.title,
      }
    : null,
  gallery: attachments.gallery,
  documents: attachments.documents,
})

const toMenuItem = (page: StoredPage) => ({
  id: page.id,
  title: page.title,
  path: `${staticPagesFeatureDefinition.publicPath}/${page.slug}`,
  menuIcon: page.menuIcon,
  sort: page.sort,
})

const publicVisibility = (now: Date): SQL<unknown> =>
  and(
    eq(staticPages.state, 'published'),
    or(isNull(staticPages.publishedAt), lte(staticPages.publishedAt, now)),
    or(isNull(staticPages.groupId), eq(staticPageGroups.isActive, true)),
  ) ?? sql`false`

const writeValues = (page: PreparedStaticPageWrite, now: Date) => ({
  groupId: page.groupId,
  slug: page.slug,
  title: page.title,
  body: page.body,
  bodyHtml: page.bodyHtml,
  inMenu: page.inMenu,
  menuIcon: page.menuIcon,
  sort: page.sort,
  updatedAt: now,
})

const postgresErrorCode = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null
  }
  return typeof error.code === 'string' ? error.code : null
}

/**
 * This adapter is bound to one already-routed municipality database. Its
 * public queries all reuse the same publication predicate.
 */
export const createDrizzleStaticPagesRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => StaticPagesAuditWriter,
): StaticPagesRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const lockGroup = async (
    transaction: Transaction,
    groupId: string | null,
  ): Promise<StoredGroup | null | undefined> => {
    if (!groupId) {
      return null
    }

    const rows = await transaction
      .select()
      .from(staticPageGroups)
      .where(eq(staticPageGroups.id, groupId))
      .limit(1)
      .for('update')
    return rows[0]
  }

  const lockPage = async (
    transaction: Transaction,
    id: string,
  ): Promise<StoredPage | undefined> => {
    const rows = await transaction
      .select()
      .from(staticPages)
      .where(eq(staticPages.id, id))
      .limit(1)
      .for('update')
    return rows[0]
  }

  const exceedsMenuLimit = async (
    transaction: Transaction,
    page: PreparedStaticPageWrite,
    excludedId?: string,
  ): Promise<boolean> => {
    if (!page.inMenu || !page.groupId) {
      return false
    }

    const conditions = [
      eq(staticPages.groupId, page.groupId),
      eq(staticPages.inMenu, true),
    ]
    if (excludedId) {
      conditions.push(ne(staticPages.id, excludedId))
    }
    const rows = await transaction
      .select({ value: count() })
      .from(staticPages)
      .where(and(...conditions))
    return (rows[0]?.value ?? 0) >= 3
  }

  const slugConflicts = async (
    transaction: Transaction,
    slug: string,
    pageId?: string,
  ): Promise<boolean> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:static-pages-slugs'))`,
    )
    const canonicalConditions = [eq(staticPages.slug, slug)]
    if (pageId) {
      canonicalConditions.push(ne(staticPages.id, pageId))
    }
    const canonicalRows = await transaction
      .select({ id: staticPages.id })
      .from(staticPages)
      .where(and(...canonicalConditions))
      .limit(1)
    const redirectRows = await transaction
      .select({ pageId: staticPageSlugRedirects.pageId })
      .from(staticPageSlugRedirects)
      .where(eq(staticPageSlugRedirects.oldSlug, slug))
      .limit(1)
    const redirectOwner = redirectRows[0]?.pageId
    return (
      canonicalRows.length > 0 ||
      (redirectOwner !== undefined && redirectOwner !== pageId)
    )
  }

  const loadAttachments = async (
    executor: Executor,
    pageId: string,
    publicOnly: boolean,
  ): Promise<PageAttachments> => {
    const objectVisibility = publicOnly
      ? and(
          eq(storedObjects.ownerFeature, staticPagesFeatureDefinition.key),
          eq(storedObjects.state, 'ready'),
        )
      : undefined
    const galleryRows = await executor
      .select({ relation: staticPageGalleryItems, object: storedObjects })
      .from(staticPageGalleryItems)
      .innerJoin(
        storedObjects,
        eq(staticPageGalleryItems.storedObjectId, storedObjects.id),
      )
      .where(and(eq(staticPageGalleryItems.pageId, pageId), objectVisibility))
      .orderBy(asc(staticPageGalleryItems.sort), asc(staticPageGalleryItems.id))
    const documentRows = await executor
      .select({ relation: staticPageDocuments, object: storedObjects })
      .from(staticPageDocuments)
      .innerJoin(
        storedObjects,
        eq(staticPageDocuments.storedObjectId, storedObjects.id),
      )
      .where(and(eq(staticPageDocuments.pageId, pageId), objectVisibility))
      .orderBy(asc(staticPageDocuments.sort), asc(staticPageDocuments.id))

    return {
      gallery: galleryRows.map(({ relation, object }) => ({
        id: relation.id,
        altText: relation.altText,
        sort: relation.sort,
        object: toStoredObject(object),
      })),
      documents: documentRows.map(({ relation, object }) => ({
        id: relation.id,
        title: relation.title,
        sort: relation.sort,
        object: toStoredObject(object),
      })),
    }
  }

  const validateAttachments = async (
    transaction: Transaction,
    pageId: string | null,
    page: PreparedStaticPageWrite,
  ): Promise<Extract<
    StaticPageMutationResult,
    {
      readonly kind:
        | 'file-not-ready'
        | 'file-type-invalid'
        | 'nested-id-conflict'
    }
  > | null> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:static-pages-attachments'))`,
    )
    const currentGallery = pageId
      ? await transaction
          .select()
          .from(staticPageGalleryItems)
          .where(eq(staticPageGalleryItems.pageId, pageId))
      : []
    const currentDocuments = pageId
      ? await transaction
          .select()
          .from(staticPageDocuments)
          .where(eq(staticPageDocuments.pageId, pageId))
      : []
    const currentGalleryById = new Map(
      currentGallery.map((relation) => [relation.id, relation]),
    )
    const currentDocumentById = new Map(
      currentDocuments.map((relation) => [relation.id, relation]),
    )

    for (const relation of page.gallery) {
      if (relation.id && !currentGalleryById.has(relation.id)) {
        return { kind: 'nested-id-conflict' }
      }
    }
    for (const relation of page.documents) {
      if (relation.id && !currentDocumentById.has(relation.id)) {
        return { kind: 'nested-id-conflict' }
      }
    }

    const objectIds = [
      ...page.gallery.map((relation) => relation.objectId),
      ...page.documents.map((relation) => relation.objectId),
    ]
    if (objectIds.length === 0) {
      return null
    }
    const objectRows = await transaction
      .select()
      .from(storedObjects)
      .where(inArray(storedObjects.id, objectIds))
    const objectById = new Map(objectRows.map((object) => [object.id, object]))
    for (const relation of [...page.gallery, ...page.documents]) {
      const object = objectById.get(relation.objectId)
      if (!object || object.ownerFeature !== staticPagesFeatureDefinition.key) {
        return { kind: 'file-not-ready' }
      }
      const retainedObjectId = relation.id
        ? (currentGalleryById.get(relation.id)?.storedObjectId ??
          currentDocumentById.get(relation.id)?.storedObjectId)
        : undefined
      if (retainedObjectId !== relation.objectId && object.state !== 'ready') {
        return { kind: 'file-not-ready' }
      }
    }
    if (
      page.gallery.some(
        (relation) =>
          !objectById.get(relation.objectId)?.mediaType.startsWith('image/'),
      )
    ) {
      return { kind: 'file-type-invalid' }
    }

    const usedGallery = await transaction
      .select()
      .from(staticPageGalleryItems)
      .where(inArray(staticPageGalleryItems.storedObjectId, objectIds))
    const usedDocuments = await transaction
      .select()
      .from(staticPageDocuments)
      .where(inArray(staticPageDocuments.storedObjectId, objectIds))
    const inputRelationIds = new Set(
      [...page.gallery, ...page.documents].flatMap((relation) =>
        relation.id ? [relation.id] : [],
      ),
    )
    if (
      [...usedGallery, ...usedDocuments].some(
        (relation) => !inputRelationIds.has(relation.id),
      )
    ) {
      return { kind: 'nested-id-conflict' }
    }
    return null
  }

  const persistAttachments = async (
    transaction: Transaction,
    pageId: string,
    page: PreparedStaticPageWrite,
    occurredAt: Date,
  ): Promise<void> => {
    const galleryValues = page.gallery.map((item) => ({
      id: item.id ?? crypto.randomUUID(),
      pageId,
      storedObjectId: item.objectId,
      altText: item.altText,
      sort: item.sort,
      createdAt: occurredAt,
      updatedAt: occurredAt,
    }))
    const documentValues = page.documents.map((item) => ({
      id: item.id ?? crypto.randomUUID(),
      pageId,
      storedObjectId: item.objectId,
      title: item.title,
      sort: item.sort,
      createdAt: occurredAt,
      updatedAt: occurredAt,
    }))

    const galleryIds = galleryValues.map((item) => item.id)
    await transaction
      .delete(staticPageGalleryItems)
      .where(
        galleryIds.length === 0
          ? eq(staticPageGalleryItems.pageId, pageId)
          : and(
              eq(staticPageGalleryItems.pageId, pageId),
              notInArray(staticPageGalleryItems.id, galleryIds),
            ),
      )
    const documentIds = documentValues.map((item) => item.id)
    await transaction
      .delete(staticPageDocuments)
      .where(
        documentIds.length === 0
          ? eq(staticPageDocuments.pageId, pageId)
          : and(
              eq(staticPageDocuments.pageId, pageId),
              notInArray(staticPageDocuments.id, documentIds),
            ),
      )

    for (const item of galleryValues) {
      await transaction
        .insert(staticPageGalleryItems)
        .values(item)
        .onConflictDoUpdate({
          target: staticPageGalleryItems.id,
          set: {
            storedObjectId: item.storedObjectId,
            altText: item.altText,
            sort: item.sort,
            updatedAt: item.updatedAt,
          },
        })
    }
    for (const item of documentValues) {
      await transaction
        .insert(staticPageDocuments)
        .values(item)
        .onConflictDoUpdate({
          target: staticPageDocuments.id,
          set: {
            storedObjectId: item.storedObjectId,
            title: item.title,
            sort: item.sort,
            updatedAt: item.updatedAt,
          },
        })
    }
  }

  return {
    async listPublic(now) {
      const rows = await database
        .select({ page: staticPages, group: staticPageGroups })
        .from(staticPages)
        .leftJoin(
          staticPageGroups,
          eq(staticPages.groupId, staticPageGroups.id),
        )
        .where(publicVisibility(now))
        .orderBy(
          asc(staticPageGroups.sort),
          asc(staticPages.sort),
          asc(staticPages.title),
        )

      const grouped = new Map<
        string,
        {
          readonly id: string
          readonly slug: string
          readonly title: string
          readonly menuIcon: string | null
          readonly sort: number
          readonly pages: ReturnType<typeof toSummary>[]
        }
      >()
      const ungrouped: ReturnType<typeof toSummary>[] = []

      for (const row of rows) {
        const summary = toSummary(row.page)
        if (!row.group) {
          ungrouped.push(summary)
          continue
        }

        const existing = grouped.get(row.group.id)
        if (existing) {
          existing.pages.push(summary)
          continue
        }

        grouped.set(row.group.id, {
          id: row.group.id,
          slug: row.group.slug,
          title: row.group.title,
          menuIcon: row.group.menuIcon,
          sort: row.group.sort,
          pages: [summary],
        })
      }

      return { groups: [...grouped.values()], pages: ungrouped }
    },

    async listMenu(now) {
      const rows = await database
        .select({ page: staticPages, group: staticPageGroups })
        .from(staticPages)
        .leftJoin(
          staticPageGroups,
          eq(staticPages.groupId, staticPageGroups.id),
        )
        .where(and(eq(staticPages.inMenu, true), publicVisibility(now)))
        .orderBy(
          asc(staticPageGroups.sort),
          asc(staticPages.sort),
          asc(staticPages.title),
        )
      const grouped = new Map<
        string,
        {
          readonly id: string
          readonly title: string
          readonly path: string
          readonly menuIcon: string | null
          readonly sort: number
          readonly items: ReturnType<typeof toMenuItem>[]
        }
      >()
      const items: ReturnType<typeof toMenuItem>[] = []

      for (const row of rows) {
        const item = toMenuItem(row.page)
        if (!row.group) {
          items.push(item)
          continue
        }

        const existing = grouped.get(row.group.id)
        if (existing) {
          existing.items.push(item)
          continue
        }

        grouped.set(row.group.id, {
          id: row.group.id,
          title: row.group.title,
          path: `${staticPagesFeatureDefinition.publicPath}/group/${row.group.slug}`,
          menuIcon: row.group.menuIcon,
          sort: row.group.sort,
          items: [item],
        })
      }

      return { groups: [...grouped.values()], items }
    },

    async findPublic(slug, now) {
      const rows = await database
        .select({ page: staticPages, group: staticPageGroups })
        .from(staticPages)
        .leftJoin(
          staticPageGroups,
          eq(staticPages.groupId, staticPageGroups.id),
        )
        .where(and(eq(staticPages.slug, slug), publicVisibility(now)))
        .limit(1)
      const row = rows[0]
      return row
        ? toPublicDetail(
            row.page,
            row.group,
            await loadAttachments(database, row.page.id, true),
          )
        : null
    },

    async findPublicRedirect(oldSlug, now) {
      const rows = await database
        .select({ canonicalSlug: staticPages.slug })
        .from(staticPageSlugRedirects)
        .innerJoin(
          staticPages,
          eq(staticPageSlugRedirects.pageId, staticPages.id),
        )
        .leftJoin(
          staticPageGroups,
          eq(staticPages.groupId, staticPageGroups.id),
        )
        .where(
          and(
            eq(staticPageSlugRedirects.oldSlug, oldSlug),
            ne(staticPages.slug, oldSlug),
            publicVisibility(now),
          ),
        )
        .limit(1)
      const canonicalSlug = rows[0]?.canonicalSlug
      return canonicalSlug ? { slug: canonicalSlug } : null
    },

    async findPublicGroup(slug, now) {
      const groupRows = await database
        .select()
        .from(staticPageGroups)
        .where(
          and(
            eq(staticPageGroups.slug, slug),
            eq(staticPageGroups.isActive, true),
          ),
        )
        .limit(1)
      const group = groupRows[0]
      if (!group) {
        return null
      }

      const pageRows = await database
        .select({ page: staticPages })
        .from(staticPages)
        .leftJoin(
          staticPageGroups,
          eq(staticPages.groupId, staticPageGroups.id),
        )
        .where(and(eq(staticPages.groupId, group.id), publicVisibility(now)))
        .orderBy(asc(staticPages.sort), asc(staticPages.title))
      if (pageRows.length === 0) {
        return null
      }

      return {
        id: group.id,
        slug: group.slug,
        title: group.title,
        menuIcon: group.menuIcon,
        sort: group.sort,
        pages: pageRows.map(({ page }) => toSummary(page)),
      }
    },

    async findPublicAttachmentForDownload(input, now) {
      if (input.kind === 'gallery') {
        const rows = await database
          .select({
            relation: staticPageGalleryItems,
            object: storedObjects,
          })
          .from(staticPageGalleryItems)
          .innerJoin(
            storedObjects,
            eq(staticPageGalleryItems.storedObjectId, storedObjects.id),
          )
          .innerJoin(
            staticPages,
            eq(staticPageGalleryItems.pageId, staticPages.id),
          )
          .leftJoin(
            staticPageGroups,
            eq(staticPages.groupId, staticPageGroups.id),
          )
          .where(
            and(
              eq(staticPageGalleryItems.id, input.relationId),
              eq(storedObjects.ownerFeature, staticPagesFeatureDefinition.key),
              eq(storedObjects.state, 'ready'),
              publicVisibility(now),
            ),
          )
          .limit(1)
        const row = rows[0]
        return row
          ? {
              kind: input.kind,
              relationId: row.relation.id,
              objectId: row.object.id,
              objectKey: row.object.objectKey,
              originalName: row.object.originalName,
              mediaType: row.object.mediaType,
              sizeBytes: row.object.sizeBytes,
            }
          : null
      }

      const rows = await database
        .select({
          relation: staticPageDocuments,
          object: storedObjects,
        })
        .from(staticPageDocuments)
        .innerJoin(
          storedObjects,
          eq(staticPageDocuments.storedObjectId, storedObjects.id),
        )
        .innerJoin(staticPages, eq(staticPageDocuments.pageId, staticPages.id))
        .leftJoin(
          staticPageGroups,
          eq(staticPages.groupId, staticPageGroups.id),
        )
        .where(
          and(
            eq(staticPageDocuments.id, input.relationId),
            eq(storedObjects.ownerFeature, staticPagesFeatureDefinition.key),
            eq(storedObjects.state, 'ready'),
            publicVisibility(now),
          ),
        )
        .limit(1)
      const row = rows[0]
      return row
        ? {
            kind: input.kind,
            relationId: row.relation.id,
            objectId: row.object.id,
            objectKey: row.object.objectKey,
            originalName: row.object.originalName,
            mediaType: row.object.mediaType,
            sizeBytes: row.object.sizeBytes,
          }
        : null
    },

    async listAdmin(query) {
      const conditions: SQL<unknown>[] = []
      if (query.groupId === null) {
        conditions.push(isNull(staticPages.groupId))
      } else if (query.groupId) {
        conditions.push(eq(staticPages.groupId, query.groupId))
      }
      if (query.state) {
        conditions.push(eq(staticPages.state, query.state))
      }
      if (query.search) {
        const pattern = `%${query.search}%`
        conditions.push(
          or(
            ilike(staticPages.title, pattern),
            ilike(staticPageGroups.title, pattern),
          ) ?? sql`false`,
        )
      }
      const where = conditions.length > 0 ? and(...conditions) : undefined
      const [itemRows, totalRows] = await Promise.all([
        database
          .select({ page: staticPages, group: staticPageGroups })
          .from(staticPages)
          .leftJoin(
            staticPageGroups,
            eq(staticPages.groupId, staticPageGroups.id),
          )
          .where(where)
          .orderBy(asc(sql`lower(${staticPages.title})`))
          .limit(query.pageSize)
          .offset((query.page - 1) * query.pageSize),
        database
          .select({ value: count() })
          .from(staticPages)
          .leftJoin(
            staticPageGroups,
            eq(staticPages.groupId, staticPageGroups.id),
          )
          .where(where),
      ])

      return {
        items: itemRows.map(({ page, group }) => toAdminItem(page, group)),
        page: query.page,
        pageSize: query.pageSize,
        total: totalRows[0]?.value ?? 0,
      }
    },

    async findAdmin(id) {
      const rows = await database
        .select({ page: staticPages, group: staticPageGroups })
        .from(staticPages)
        .leftJoin(
          staticPageGroups,
          eq(staticPages.groupId, staticPageGroups.id),
        )
        .where(eq(staticPages.id, id))
        .limit(1)
      const row = rows[0]
      return row
        ? toAdminDetail(
            row.page,
            row.group,
            await loadAttachments(database, row.page.id, false),
          )
        : null
    },

    async listGroups() {
      const rows = await database
        .select()
        .from(staticPageGroups)
        .orderBy(asc(staticPageGroups.sort), asc(staticPageGroups.title))
      return rows.map(toContractGroup)
    },

    async create(page, mutation) {
      try {
        return await database.transaction(
          async (transaction): Promise<StaticPageMutationResult> => {
            if (await slugConflicts(transaction, page.slug)) {
              return { kind: 'slug-conflict' }
            }
            const group = await lockGroup(transaction, page.groupId)
            if (group === undefined) {
              return { kind: 'not-found' }
            }
            if (await exceedsMenuLimit(transaction, page)) {
              return { kind: 'menu-limit' }
            }
            const attachmentValidation = await validateAttachments(
              transaction,
              null,
              page,
            )
            if (attachmentValidation) {
              return attachmentValidation
            }

            const rows = await transaction
              .insert(staticPages)
              .values({
                id: crypto.randomUUID(),
                ...writeValues(page, mutation.occurredAt),
                state: 'draft',
                publishedAt: null,
                createdAt: mutation.occurredAt,
              })
              .returning()
            const saved = rows[0]
            if (!saved || rows.length !== 1) {
              throw new Error(
                'Static page create did not return exactly one row',
              )
            }
            await persistAttachments(
              transaction,
              saved.id,
              page,
              mutation.occurredAt,
            )
            const savedPage = toAdminDetail(
              saved,
              group,
              await loadAttachments(transaction, saved.id, false),
            )
            await createAuditWriter(transaction).append(
              createStaticPageAuditEvent(
                'static-pages.page.created',
                savedPage,
                mutation,
              ),
            )
            return {
              kind: 'saved',
              page: savedPage,
            }
          },
        )
      } catch (error) {
        if (postgresErrorCode(error) === '23505') {
          return { kind: 'slug-conflict' }
        }
        throw error
      }
    },

    async update(id, page, mutation) {
      try {
        return await database.transaction(
          async (transaction): Promise<StaticPageMutationResult> => {
            const current = await lockPage(transaction, id)
            if (!current) {
              return { kind: 'not-found' }
            }
            if (await slugConflicts(transaction, page.slug, id)) {
              return { kind: 'slug-conflict' }
            }

            const group = await lockGroup(transaction, page.groupId)
            if (group === undefined) {
              return { kind: 'not-found' }
            }
            if (await exceedsMenuLimit(transaction, page, id)) {
              return { kind: 'menu-limit' }
            }
            const attachmentValidation = await validateAttachments(
              transaction,
              id,
              page,
            )
            if (attachmentValidation) {
              return attachmentValidation
            }

            const rows = await transaction
              .update(staticPages)
              .set(writeValues(page, mutation.occurredAt))
              .where(eq(staticPages.id, id))
              .returning()
            const saved = rows[0]
            if (!saved || rows.length !== 1) {
              throw new Error(
                'Static page update did not return exactly one row',
              )
            }
            if (current.slug !== saved.slug) {
              await transaction
                .delete(staticPageSlugRedirects)
                .where(
                  and(
                    eq(staticPageSlugRedirects.oldSlug, saved.slug),
                    eq(staticPageSlugRedirects.pageId, saved.id),
                  ),
                )
              await transaction.insert(staticPageSlugRedirects).values({
                oldSlug: current.slug,
                pageId: saved.id,
                createdAt: mutation.occurredAt,
              })
            }
            await persistAttachments(
              transaction,
              saved.id,
              page,
              mutation.occurredAt,
            )
            const savedPage = toAdminDetail(
              saved,
              group,
              await loadAttachments(transaction, saved.id, false),
            )
            await createAuditWriter(transaction).append(
              createStaticPageAuditEvent(
                'static-pages.page.updated',
                savedPage,
                mutation,
              ),
            )
            return {
              kind: 'saved',
              page: savedPage,
            }
          },
        )
      } catch (error) {
        if (postgresErrorCode(error) === '23505') {
          return { kind: 'slug-conflict' }
        }
        throw error
      }
    },

    async setPublication(publication, mutation) {
      return database.transaction(
        async (transaction): Promise<StaticPageMutationResult> => {
          const current = await lockPage(transaction, publication.id)
          if (!current) {
            return { kind: 'not-found' }
          }
          if (
            current.state === publication.state ||
            (current.state === 'archived' && publication.state === 'published')
          ) {
            return { kind: 'invalid-state' }
          }
          const group = await lockGroup(transaction, current.groupId)
          if (group === undefined) {
            throw new Error('Static page references a missing group')
          }
          const attachments = await loadAttachments(
            transaction,
            current.id,
            false,
          )
          const publishedAt =
            publication.state === 'published'
              ? new Date(
                  publication.publishedAt ?? mutation.occurredAt.toISOString(),
                )
              : null
          const rows = await transaction
            .update(staticPages)
            .set({
              state: publication.state,
              publishedAt,
              updatedAt: mutation.occurredAt,
            })
            .where(eq(staticPages.id, publication.id))
            .returning()
          const saved = rows[0]
          if (!saved || rows.length !== 1) {
            throw new Error(
              'Static page publication did not return exactly one row',
            )
          }
          const previousPage = toAdminDetail(current, group, attachments)
          const savedPage = toAdminDetail(saved, group, attachments)
          const action =
            publication.state === 'published'
              ? 'static-pages.page.published'
              : current.state === 'archived'
                ? 'static-pages.page.restored'
                : 'static-pages.page.unpublished'
          await createAuditWriter(transaction).append(
            createStaticPageLifecycleAuditEvent(
              action,
              previousPage,
              savedPage,
              mutation,
            ),
          )
          return { kind: 'saved', page: savedPage }
        },
      )
    },

    async archive(id, mutation) {
      return database.transaction(
        async (transaction): Promise<StaticPageMutationResult> => {
          const current = await lockPage(transaction, id)
          if (!current) {
            return { kind: 'not-found' }
          }
          if (current.state === 'archived') {
            return { kind: 'invalid-state' }
          }
          const group = await lockGroup(transaction, current.groupId)
          if (group === undefined) {
            throw new Error('Static page references a missing group')
          }
          const attachments = await loadAttachments(
            transaction,
            current.id,
            false,
          )
          const rows = await transaction
            .update(staticPages)
            .set({
              state: 'archived',
              updatedAt: mutation.occurredAt,
            })
            .where(eq(staticPages.id, id))
            .returning()
          const saved = rows[0]
          if (!saved || rows.length !== 1) {
            throw new Error(
              'Static page archive did not return exactly one row',
            )
          }
          const previousPage = toAdminDetail(current, group, attachments)
          const savedPage = toAdminDetail(saved, group, attachments)
          await createAuditWriter(transaction).append(
            createStaticPageLifecycleAuditEvent(
              'static-pages.page.archived',
              previousPage,
              savedPage,
              mutation,
            ),
          )
          return { kind: 'saved', page: savedPage }
        },
      )
    },

    async remove(id, mutation) {
      return database.transaction(
        async (transaction): Promise<StaticPageRemoveResult> => {
          const current = await lockPage(transaction, id)
          if (!current) {
            return { kind: 'not-found' }
          }
          if (current.state !== 'archived') {
            return { kind: 'invalid-state' }
          }
          const group = await lockGroup(transaction, current.groupId)
          if (group === undefined) {
            throw new Error('Static page references a missing group')
          }
          const attachments = await loadAttachments(
            transaction,
            current.id,
            false,
          )
          const rows = await transaction
            .delete(staticPages)
            .where(eq(staticPages.id, id))
            .returning({ id: staticPages.id })
          if (!rows[0] || rows.length !== 1) {
            throw new Error(
              'Static page removal did not return exactly one row',
            )
          }
          await createAuditWriter(transaction).append(
            createStaticPageRemovedAuditEvent(
              toAdminDetail(current, group, attachments),
              mutation,
            ),
          )
          return { kind: 'removed', id }
        },
      )
    },

    async createGroup(group, mutation) {
      try {
        return await database.transaction(
          async (transaction): Promise<StaticPageGroupMutationResult> => {
            const [lastOrder] = await transaction
              .select({ value: max(staticPageGroups.sort) })
              .from(staticPageGroups)
            const rows = await transaction
              .insert(staticPageGroups)
              .values({
                id: crypto.randomUUID(),
                ...group,
                sort: (lastOrder?.value ?? 0) + 10,
                createdAt: mutation.occurredAt,
                updatedAt: mutation.occurredAt,
              })
              .returning()
            const saved = rows[0]
            if (!saved || rows.length !== 1) {
              throw new Error(
                'Static page group create did not return exactly one row',
              )
            }
            const savedGroup = toContractGroup(saved)
            await createAuditWriter(transaction).append(
              createStaticPageGroupAuditEvent(
                'static-pages.group.created',
                savedGroup,
                mutation,
              ),
            )
            return { kind: 'saved', group: savedGroup }
          },
        )
      } catch (error) {
        if (postgresErrorCode(error) === '23505') {
          return { kind: 'slug-conflict' }
        }
        throw error
      }
    },

    async updateGroup(id, group, mutation) {
      try {
        return await database.transaction(
          async (transaction): Promise<StaticPageGroupMutationResult> => {
            const current = await lockGroup(transaction, id)
            if (!current) {
              return { kind: 'not-found' }
            }
            const rows = await transaction
              .update(staticPageGroups)
              .set({
                ...group,
                updatedAt: mutation.occurredAt,
              })
              .where(eq(staticPageGroups.id, id))
              .returning()
            const saved = rows[0]
            if (!saved || rows.length !== 1) {
              throw new Error(
                'Static page group update did not return exactly one row',
              )
            }
            const savedGroup = toContractGroup(saved)
            await createAuditWriter(transaction).append(
              createStaticPageGroupAuditEvent(
                'static-pages.group.updated',
                savedGroup,
                mutation,
              ),
            )
            return { kind: 'saved', group: savedGroup }
          },
        )
      } catch (error) {
        if (postgresErrorCode(error) === '23505') {
          return { kind: 'slug-conflict' }
        }
        throw error
      }
    },

    async reorderGroups(orderedIds, mutation) {
      return database.transaction(
        async (transaction): Promise<StaticPageGroupReorderResult> => {
          const current = await transaction
            .select()
            .from(staticPageGroups)
            .orderBy(asc(staticPageGroups.sort), asc(staticPageGroups.title))
            .for('update')
          const currentIds = new Set(current.map((group) => group.id))
          const containsEveryGroup =
            orderedIds.length === current.length &&
            orderedIds.every((id) => currentIds.has(id))
          if (
            !containsEveryGroup ||
            new Set(orderedIds).size !== orderedIds.length
          ) {
            return { kind: 'order-conflict' }
          }

          for (const [index, id] of orderedIds.entries()) {
            await transaction
              .update(staticPageGroups)
              .set({
                sort: (index + 1) * 10,
                updatedAt: mutation.occurredAt,
              })
              .where(eq(staticPageGroups.id, id))
          }
          await createAuditWriter(transaction).append(
            createStaticPageGroupsReorderedAuditEvent(orderedIds, mutation),
          )
          const groups = await transaction
            .select()
            .from(staticPageGroups)
            .where(inArray(staticPageGroups.id, orderedIds))
            .orderBy(asc(staticPageGroups.sort), asc(staticPageGroups.title))
          return { kind: 'saved', groups: groups.map(toContractGroup) }
        },
      )
    },

    async removeGroup(id, mutation) {
      return database.transaction(
        async (transaction): Promise<StaticPageGroupMutationResult> => {
          const current = await lockGroup(transaction, id)
          if (!current) {
            return { kind: 'not-found' }
          }
          const affectedPages = await transaction
            .update(staticPages)
            .set({
              groupId: null,
              updatedAt: mutation.occurredAt,
            })
            .where(eq(staticPages.groupId, id))
            .returning({ id: staticPages.id })
          const rows = await transaction
            .delete(staticPageGroups)
            .where(eq(staticPageGroups.id, id))
            .returning({ id: staticPageGroups.id })
          if (!rows[0] || rows.length !== 1) {
            throw new Error(
              'Static page group removal did not return exactly one row',
            )
          }
          const group = toContractGroup(current)
          await createAuditWriter(transaction).append(
            createStaticPageGroupAuditEvent(
              'static-pages.group.removed',
              group,
              mutation,
              affectedPages.length,
            ),
          )
          return {
            kind: 'removed',
            id,
            ungroupedPageCount: affectedPages.length,
          }
        },
      )
    },
  }
}

const toSummary = (page: StoredPage) => ({
  id: page.id,
  slug: page.slug,
  title: page.title,
  publishedAt: page.publishedAt?.toISOString() ?? null,
  sort: page.sort,
})
