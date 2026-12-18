import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type {
  DocumentAdminDetail,
  DocumentAdminStatistics,
  DocumentArchiveDetail,
  DocumentBulkStartInput,
  DocumentBulkStatus,
  DocumentBusinessStatus,
  DocumentCategory,
  DocumentConvocation,
  DocumentKeyword,
  DocumentSession,
  DocumentTag,
  DocumentType,
} from '@dosvit/contracts/documents'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { asc, eq, notInArray, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryDocumentsRepository } from './in-memory-repository'
import type {
  DocumentsAuditWriter,
  DocumentsBulkProcessResult,
  DocumentsMutation,
  DocumentsMutationResult,
  DocumentsRemoveResult,
  DocumentsRepository,
  DocumentsRepositorySeed,
  InMemoryDocumentsRepository,
  StoredDocumentArchive,
  StoredDocumentBulkRun,
  StoredDocumentFileRelation,
  StoredDocumentRecord,
  StoredObjectSeed,
} from './repository'
import {
  documentArchiveDirectories,
  documentArchiveFiles,
  documentArchives,
  documentAttachments,
  documentBulkRows,
  documentBulkRuns,
  documentBusinessStatuses,
  documentCategories,
  documentConvocations,
  documentKeywordLinks,
  documentKeywords,
  documentRelations,
  documentSessions,
  documents,
  documentTagLinks,
  documentTags,
  documentTypes,
} from './schema'

type StoredDocumentRow = typeof documents.$inferSelect
type StoredAttachmentRow = typeof documentAttachments.$inferSelect
type StoredArchiveRow = typeof documentArchives.$inferSelect
type StoredArchiveDirectoryRow = typeof documentArchiveDirectories.$inferSelect
type StoredArchiveFileRow = typeof documentArchiveFiles.$inferSelect
type StoredBulkRunRow = typeof documentBulkRuns.$inferSelect
type StoredBulkRow = typeof documentBulkRows.$inferSelect

const byTitle = <Value extends { readonly id: string; readonly title: string }>(
  left: Value,
  right: Value,
): number =>
  left.title.localeCompare(right.title) || left.id.localeCompare(right.id)

const attachmentValues = (
  document: DocumentAdminDetail,
  mutation: DocumentsMutation,
) =>
  document.files.map((file) => ({
    id: file.id,
    documentId: document.id,
    storedObjectId: file.object?.id ?? null,
    role: file.role,
    title: file.title,
    sortOrder: file.sortOrder,
    createdAt: mutation.occurredAt,
    updatedAt: mutation.occurredAt,
  }))

/**
 * PostgreSQL is the write and audit transaction boundary. The advisory lock
 * serializes reference checks and nested-ID ownership decisions inside one
 * municipality database.
 */
export const createDrizzleDocumentsRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  municipalityId: string,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => DocumentsAuditWriter,
): DocumentsRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const loadSeed = async (
    executor: Executor,
  ): Promise<DocumentsRepositorySeed> => {
    // A node-postgres transaction owns one client. Keep its queries sequential:
    // pg@9 will reject overlapping client.query calls instead of merely warning.
    const typeRows = await executor.select().from(documentTypes)
    const businessStatusRows = await executor
      .select()
      .from(documentBusinessStatuses)
    const categoryRows = await executor.select().from(documentCategories)
    const tagRows = await executor.select().from(documentTags)
    const keywordRows = await executor.select().from(documentKeywords)
    const convocationRows = await executor.select().from(documentConvocations)
    const sessionRows = await executor.select().from(documentSessions)
    const documentRows = await executor.select().from(documents)
    const tagLinkRows = await executor.select().from(documentTagLinks)
    const keywordLinkRows = await executor.select().from(documentKeywordLinks)
    const relationRows = await executor.select().from(documentRelations)
    const attachmentRows = await executor.select().from(documentAttachments)
    const archiveRows = await executor.select().from(documentArchives)
    const directoryRows = await executor
      .select()
      .from(documentArchiveDirectories)
    const archiveFileRows = await executor.select().from(documentArchiveFiles)
    const bulkRunRows = await executor.select().from(documentBulkRuns)
    const bulkRows = await executor.select().from(documentBulkRows)
    const objectRows = await executor.select().from(storedObjects)
    const responsibleUnitRows = await executor
      .select({ id: communityStructureUnits.id })
      .from(communityStructureUnits)

    const types: DocumentType[] = typeRows.map((row) => ({
      id: row.id,
      title: row.title,
      color: row.color,
      sortOrder: row.sortOrder,
      isActive: row.isActive,
    }))
    const businessStatuses: DocumentBusinessStatus[] = businessStatusRows.map(
      (row) => ({
        id: row.id,
        title: row.title,
        color: row.color,
        isActive: row.isActive,
      }),
    )
    const categories: DocumentCategory[] = categoryRows.map((row) => ({
      id: row.id,
      title: row.title,
      sortOrder: row.sortOrder,
      isActive: row.isActive,
    }))
    const tags: DocumentTag[] = tagRows.map((row) => ({
      id: row.id,
      title: row.title,
      color: row.color,
      isActive: row.isActive,
    }))
    const keywords: DocumentKeyword[] = keywordRows.map((row) => ({
      id: row.id,
      title: row.title,
    }))
    const convocations: DocumentConvocation[] = convocationRows.map((row) => ({
      id: row.id,
      title: row.title,
      sortOrder: row.sortOrder,
    }))
    const convocationById = new Map(
      convocations.map((value) => [value.id, value]),
    )
    const sessions: DocumentSession[] = sessionRows.map((row) => ({
      id: row.id,
      title: row.title,
      sortOrder: row.sortOrder,
      convocation: row.convocationId
        ? {
            ...requireRow(
              convocationById,
              row.convocationId,
              `Document session ${row.id}`,
            ),
          }
        : null,
    }))
    const storedObjectRows: StoredObjectSeed[] = objectRows.map((row) => ({
      id: row.id,
      municipalityId: row.municipalityId,
      ownerFeature: row.ownerFeature,
      objectKey: row.objectKey,
      originalName: row.originalName,
      mediaType: row.mediaType,
      sizeBytes: row.sizeBytes,
      sha256: row.sha256,
      state: row.state,
      createdAt: row.createdAt.toISOString(),
      readyAt: row.readyAt?.toISOString() ?? null,
      retiredAt: row.retiredAt?.toISOString() ?? null,
      deletedAt: row.deletedAt?.toISOString() ?? null,
    }))

    const tagIdsByDocument = collectRelationIds(
      tagLinkRows,
      'documentId',
      'tagId',
    )
    const keywordIdsByDocument = collectRelationIds(
      keywordLinkRows,
      'documentId',
      'keywordId',
    )
    const relatedIdsByDocument = collectRelationIds(
      relationRows,
      'sourceDocumentId',
      'targetDocumentId',
    )
    const filesByDocument = new Map<string, StoredDocumentFileRelation[]>()
    for (const row of attachmentRows as StoredAttachmentRow[]) {
      const files = filesByDocument.get(row.documentId) ?? []
      files.push({
        id: row.id,
        objectId: row.storedObjectId,
        role: row.role,
        title: row.title,
        sortOrder: row.sortOrder,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })
      filesByDocument.set(row.documentId, files)
    }

    const documentRecords: StoredDocumentRecord[] = (
      documentRows as StoredDocumentRow[]
    ).map((row) => ({
      id: row.id,
      number: row.number,
      title: row.title,
      state: row.state,
      typeId: row.typeId,
      businessStatusId: row.businessStatusId,
      categoryId: row.categoryId,
      tagIds: tagIdsByDocument.get(row.id) ?? [],
      keywordIds: keywordIdsByDocument.get(row.id) ?? [],
      sessionId: row.sessionId,
      convocationId: row.convocationId,
      responsibleUnitId: row.responsibleUnitId,
      publicationDate: row.publicationDate,
      acceptedOn: row.acceptedOn,
      expiresOn: row.expiresOn,
      files: (filesByDocument.get(row.id) ?? []).sort(
        (left, right) =>
          left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
      ),
      relatedDocumentIds: relatedIdsByDocument.get(row.id) ?? [],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      archivedAt: row.archivedAt?.toISOString() ?? null,
    }))

    const directoriesByArchive = new Map<
      string,
      StoredDocumentArchive['directories'][number][]
    >()
    for (const row of directoryRows as StoredArchiveDirectoryRow[]) {
      const directories = directoriesByArchive.get(row.archiveId) ?? []
      directories.push({
        id: row.id,
        parentId: row.parentId,
        sortOrder: row.sortOrder,
      })
      directoriesByArchive.set(row.archiveId, directories)
    }
    const filesByArchive = new Map<
      string,
      StoredDocumentArchive['files'][number][]
    >()
    for (const row of archiveFileRows as StoredArchiveFileRow[]) {
      const files = filesByArchive.get(row.archiveId) ?? []
      files.push({
        id: row.id,
        directoryId: row.directoryId,
        objectId: row.storedObjectId,
        sortOrder: row.sortOrder,
      })
      filesByArchive.set(row.archiveId, files)
    }
    const archiveRecords: StoredDocumentArchive[] = (
      archiveRows as StoredArchiveRow[]
    ).map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      year: row.year,
      state: row.state,
      sortOrder: row.sortOrder,
      directories: (directoriesByArchive.get(row.id) ?? []).sort(
        (left, right) =>
          left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
      ),
      files: (filesByArchive.get(row.id) ?? []).sort(
        (left, right) =>
          left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
      ),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      archivedAt: row.archivedAt?.toISOString() ?? null,
    }))

    const rowsByBulkRun = new Map<
      string,
      StoredDocumentBulkRun['rows'][number][]
    >()
    for (const row of bulkRows as StoredBulkRow[]) {
      const rows = rowsByBulkRun.get(row.runId) ?? []
      rows.push({
        position: row.position,
        state: row.state,
        documentId: row.documentId,
        error: row.error,
      })
      rowsByBulkRun.set(row.runId, rows)
    }
    const bulkRuns: StoredDocumentBulkRun[] = (
      bulkRunRows as StoredBulkRunRow[]
    ).map((row) => ({
      id: row.id,
      idempotencyKey: row.idempotencyKey,
      state: row.state,
      input: row.input,
      rows: (rowsByBulkRun.get(row.id) ?? []).sort(
        (left, right) => left.position - right.position,
      ),
      actor: row.actor,
      requestId: row.requestId,
      createdAt: row.createdAt.toISOString(),
      startedAt: row.startedAt?.toISOString() ?? null,
      completedAt: row.completedAt?.toISOString() ?? null,
    }))

    return {
      municipalityId,
      types: types.sort(byTitle),
      businessStatuses: businessStatuses.sort(byTitle),
      categories: categories.sort(byTitle),
      tags: tags.sort(byTitle),
      keywords: keywords.sort(byTitle),
      convocations: convocations.sort(byTitle),
      sessions: sessions.sort(byTitle),
      responsibleUnitIds: responsibleUnitRows.map((row) => row.id),
      storedObjects: storedObjectRows,
      documents: documentRecords,
      archives: archiveRecords,
      bulkRuns,
    }
  }

  const readRepository = async (): Promise<InMemoryDocumentsRepository> =>
    createInMemoryDocumentsRepository(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const loadStatistics = async (): Promise<DocumentAdminStatistics> => {
    const publishedCount = sql<number>`(
      count(${documents.id}) filter (where ${documents.state} = 'published')
    )::integer`
    const totalCount = sql<number>`count(${documents.id})::integer`
    const [totalRows, typeRows, businessStatusRows, categoryRows] =
      await Promise.all([
        database
          .select({
            total: sql<number>`count(*)::integer`,
            draft: sql<number>`(
              count(*) filter (where ${documents.state} = 'draft')
            )::integer`,
            published: sql<number>`(
              count(*) filter (where ${documents.state} = 'published')
            )::integer`,
            archived: sql<number>`(
              count(*) filter (where ${documents.state} = 'archived')
            )::integer`,
          })
          .from(documents),
        database
          .select({
            id: documentTypes.id,
            title: documentTypes.title,
            total: totalCount,
            published: publishedCount,
          })
          .from(documentTypes)
          .leftJoin(documents, eq(documents.typeId, documentTypes.id))
          .groupBy(
            documentTypes.id,
            documentTypes.title,
            documentTypes.sortOrder,
          )
          .orderBy(
            asc(documentTypes.sortOrder),
            asc(documentTypes.title),
            asc(documentTypes.id),
          ),
        database
          .select({
            id: documentBusinessStatuses.id,
            title: documentBusinessStatuses.title,
            total: totalCount,
            published: publishedCount,
          })
          .from(documentBusinessStatuses)
          .leftJoin(
            documents,
            eq(documents.businessStatusId, documentBusinessStatuses.id),
          )
          .groupBy(documentBusinessStatuses.id, documentBusinessStatuses.title)
          .orderBy(
            asc(documentBusinessStatuses.title),
            asc(documentBusinessStatuses.id),
          ),
        database
          .select({
            id: documentCategories.id,
            title: documentCategories.title,
            total: totalCount,
            published: publishedCount,
          })
          .from(documentCategories)
          .leftJoin(documents, eq(documents.categoryId, documentCategories.id))
          .groupBy(
            documentCategories.id,
            documentCategories.title,
            documentCategories.sortOrder,
          )
          .orderBy(
            asc(documentCategories.sortOrder),
            asc(documentCategories.title),
            asc(documentCategories.id),
          ),
      ])
    const totals = totalRows[0] ?? {
      total: 0,
      draft: 0,
      published: 0,
      archived: 0,
    }
    return {
      ...totals,
      types: typeRows,
      businessStatuses: businessStatusRows,
      categories: categoryRows,
    }
  }

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<InMemoryDocumentsRepository> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:documents-write'))`,
    )
    return createInMemoryDocumentsRepository(
      await loadSeed(transaction),
      createAuditWriter(transaction).append,
    )
  }

  const persistDocument = async (
    transaction: Transaction,
    document: DocumentAdminDetail,
    mutation: DocumentsMutation,
  ): Promise<void> => {
    const values = {
      id: document.id,
      number: document.number,
      title: document.title,
      state: document.state,
      typeId: document.type.id,
      businessStatusId: document.businessStatus.id,
      categoryId: document.category?.id ?? null,
      sessionId: document.session?.id ?? null,
      convocationId: document.convocation?.id ?? null,
      responsibleUnitId: document.responsibleUnitId,
      publicationDate: document.publicationDate,
      acceptedOn: document.acceptedOn,
      expiresOn: document.expiresOn,
      createdAt: new Date(document.createdAt),
      updatedAt: new Date(document.updatedAt),
      archivedAt: document.archivedAt ? new Date(document.archivedAt) : null,
    }
    await transaction
      .insert(documents)
      .values(values)
      .onConflictDoUpdate({
        target: documents.id,
        set: {
          number: values.number,
          title: values.title,
          state: values.state,
          typeId: values.typeId,
          businessStatusId: values.businessStatusId,
          categoryId: values.categoryId,
          sessionId: values.sessionId,
          convocationId: values.convocationId,
          responsibleUnitId: values.responsibleUnitId,
          publicationDate: values.publicationDate,
          acceptedOn: values.acceptedOn,
          expiresOn: values.expiresOn,
          updatedAt: values.updatedAt,
          archivedAt: values.archivedAt,
        },
      })

    await replaceSimpleRelations(
      transaction,
      documentTagLinks,
      document.id,
      document.tags.map((tag) => ({
        documentId: document.id,
        tagId: tag.id,
      })),
    )
    await replaceSimpleRelations(
      transaction,
      documentKeywordLinks,
      document.id,
      document.keywords.map((keyword) => ({
        documentId: document.id,
        keywordId: keyword.id,
      })),
    )
    await replaceSimpleRelations(
      transaction,
      documentRelations,
      document.id,
      document.related.map((related) => ({
        sourceDocumentId: document.id,
        targetDocumentId: related.id,
      })),
    )

    const fileValues = attachmentValues(document, mutation)
    const fileIds = fileValues.map((file) => file.id)
    if (fileIds.length === 0) {
      await transaction
        .delete(documentAttachments)
        .where(eq(documentAttachments.documentId, document.id))
    } else {
      await transaction.delete(documentAttachments).where(
        sql`${documentAttachments.documentId} = ${document.id}
          and ${notInArray(documentAttachments.id, fileIds)}`,
      )
    }
    for (const file of fileValues) {
      await transaction
        .insert(documentAttachments)
        .values(file)
        .onConflictDoUpdate({
          target: documentAttachments.id,
          set: {
            documentId: file.documentId,
            storedObjectId: file.storedObjectId,
            role: file.role,
            title: file.title,
            sortOrder: file.sortOrder,
            updatedAt: file.updatedAt,
          },
        })
    }
  }

  const persistArchive = async (
    transaction: Transaction,
    archive: DocumentArchiveDetail,
    mutation: DocumentsMutation,
  ): Promise<void> => {
    const values = {
      id: archive.id,
      slug: archive.slug,
      title: archive.title,
      year: archive.year,
      state: archive.state,
      sortOrder: archive.sortOrder,
      createdAt: new Date(archive.createdAt),
      updatedAt: new Date(archive.updatedAt),
      archivedAt: archive.archivedAt ? new Date(archive.archivedAt) : null,
    }
    await transaction
      .insert(documentArchives)
      .values(values)
      .onConflictDoUpdate({
        target: documentArchives.id,
        set: {
          slug: values.slug,
          title: values.title,
          year: values.year,
          state: values.state,
          sortOrder: values.sortOrder,
          updatedAt: values.updatedAt,
          archivedAt: values.archivedAt,
        },
      })

    const directoryIds = archive.directories.map((directory) => directory.id)
    const currentDirectories = await transaction
      .select({
        id: documentArchiveDirectories.id,
        parentId: documentArchiveDirectories.parentId,
      })
      .from(documentArchiveDirectories)
      .where(eq(documentArchiveDirectories.archiveId, archive.id))
    const remaining = new Map(
      archive.directories.map((directory) => [directory.id, directory]),
    )
    const persisted = new Set<string>()
    while (remaining.size > 0) {
      const ready = [...remaining.values()].filter(
        (directory) =>
          directory.parentId === null ||
          persisted.has(directory.parentId) ||
          !remaining.has(directory.parentId),
      )
      if (ready.length === 0) {
        throw new Error(`Archive ${archive.id} contains a directory cycle.`)
      }
      for (const directory of ready) {
        await transaction
          .insert(documentArchiveDirectories)
          .values({
            id: directory.id,
            archiveId: archive.id,
            parentId: directory.parentId,
            sortOrder: directory.sortOrder,
            createdAt: mutation.occurredAt,
            updatedAt: mutation.occurredAt,
          })
          .onConflictDoUpdate({
            target: documentArchiveDirectories.id,
            set: {
              parentId: directory.parentId,
              sortOrder: directory.sortOrder,
              updatedAt: mutation.occurredAt,
            },
          })
        remaining.delete(directory.id)
        persisted.add(directory.id)
      }
    }

    const fileIds = archive.files.map((file) => file.id)
    if (fileIds.length === 0) {
      await transaction
        .delete(documentArchiveFiles)
        .where(eq(documentArchiveFiles.archiveId, archive.id))
    } else {
      await transaction.delete(documentArchiveFiles).where(
        sql`${documentArchiveFiles.archiveId} = ${archive.id}
          and ${notInArray(documentArchiveFiles.id, fileIds)}`,
      )
    }
    for (const file of archive.files) {
      await transaction
        .insert(documentArchiveFiles)
        .values({
          id: file.id,
          archiveId: archive.id,
          directoryId: file.directoryId,
          storedObjectId: file.object?.id ?? null,
          sortOrder: file.sortOrder,
          createdAt: mutation.occurredAt,
          updatedAt: mutation.occurredAt,
        })
        .onConflictDoUpdate({
          target: documentArchiveFiles.id,
          set: {
            directoryId: file.directoryId,
            storedObjectId: file.object?.id ?? null,
            sortOrder: file.sortOrder,
            updatedAt: mutation.occurredAt,
          },
        })
    }

    const removedDirectories = currentDirectories.filter(
      (directory) => !directoryIds.includes(directory.id),
    )
    const currentById = new Map(
      currentDirectories.map((directory) => [directory.id, directory]),
    )
    const depth = (id: string): number => {
      let value = currentById.get(id)
      let result = 0
      const visited = new Set<string>()
      while (value?.parentId && !visited.has(value.parentId)) {
        visited.add(value.parentId)
        result += 1
        value = currentById.get(value.parentId)
      }
      return result
    }
    removedDirectories.sort((left, right) => depth(right.id) - depth(left.id))
    for (const directory of removedDirectories) {
      await transaction
        .delete(documentArchiveDirectories)
        .where(eq(documentArchiveDirectories.id, directory.id))
    }
  }

  const persistType = async (
    transaction: Transaction,
    value: DocumentType,
    mutation: DocumentsMutation,
  ): Promise<void> => {
    await transaction
      .insert(documentTypes)
      .values({
        ...value,
        createdAt: mutation.occurredAt,
        updatedAt: mutation.occurredAt,
      })
      .onConflictDoUpdate({
        target: documentTypes.id,
        set: {
          title: value.title,
          color: value.color,
          sortOrder: value.sortOrder,
          isActive: value.isActive,
          updatedAt: mutation.occurredAt,
        },
      })
  }

  const persistBusinessStatus = async (
    transaction: Transaction,
    value: DocumentBusinessStatus,
    mutation: DocumentsMutation,
  ): Promise<void> => {
    await transaction
      .insert(documentBusinessStatuses)
      .values({
        ...value,
        createdAt: mutation.occurredAt,
        updatedAt: mutation.occurredAt,
      })
      .onConflictDoUpdate({
        target: documentBusinessStatuses.id,
        set: {
          title: value.title,
          color: value.color,
          isActive: value.isActive,
          updatedAt: mutation.occurredAt,
        },
      })
  }

  const persistCategory = async (
    transaction: Transaction,
    value: DocumentCategory,
    mutation: DocumentsMutation,
  ): Promise<void> => {
    await transaction
      .insert(documentCategories)
      .values({
        ...value,
        createdAt: mutation.occurredAt,
        updatedAt: mutation.occurredAt,
      })
      .onConflictDoUpdate({
        target: documentCategories.id,
        set: {
          title: value.title,
          sortOrder: value.sortOrder,
          isActive: value.isActive,
          updatedAt: mutation.occurredAt,
        },
      })
  }

  const persistTag = async (
    transaction: Transaction,
    value: DocumentTag,
    mutation: DocumentsMutation,
  ): Promise<void> => {
    await transaction
      .insert(documentTags)
      .values({
        ...value,
        createdAt: mutation.occurredAt,
        updatedAt: mutation.occurredAt,
      })
      .onConflictDoUpdate({
        target: documentTags.id,
        set: {
          title: value.title,
          color: value.color,
          isActive: value.isActive,
          updatedAt: mutation.occurredAt,
        },
      })
  }

  const persistKeyword = async (
    transaction: Transaction,
    value: DocumentKeyword,
    mutation: DocumentsMutation,
  ): Promise<void> => {
    await transaction
      .insert(documentKeywords)
      .values({
        ...value,
        createdAt: mutation.occurredAt,
        updatedAt: mutation.occurredAt,
      })
      .onConflictDoUpdate({
        target: documentKeywords.id,
        set: { title: value.title, updatedAt: mutation.occurredAt },
      })
  }

  const persistConvocation = async (
    transaction: Transaction,
    value: DocumentConvocation,
    mutation: DocumentsMutation,
  ): Promise<void> => {
    await transaction
      .insert(documentConvocations)
      .values({
        ...value,
        createdAt: mutation.occurredAt,
        updatedAt: mutation.occurredAt,
      })
      .onConflictDoUpdate({
        target: documentConvocations.id,
        set: {
          title: value.title,
          sortOrder: value.sortOrder,
          updatedAt: mutation.occurredAt,
        },
      })
  }

  const persistSession = async (
    transaction: Transaction,
    value: DocumentSession,
    mutation: DocumentsMutation,
  ): Promise<void> => {
    await transaction
      .insert(documentSessions)
      .values({
        id: value.id,
        title: value.title,
        sortOrder: value.sortOrder,
        convocationId: value.convocation?.id ?? null,
        createdAt: mutation.occurredAt,
        updatedAt: mutation.occurredAt,
      })
      .onConflictDoUpdate({
        target: documentSessions.id,
        set: {
          title: value.title,
          sortOrder: value.sortOrder,
          convocationId: value.convocation?.id ?? null,
          updatedAt: mutation.occurredAt,
        },
      })
  }

  const persistBulkStart = async (
    transaction: Transaction,
    input: DocumentBulkStartInput,
    mutation: DocumentsMutation,
    status: DocumentBulkStatus,
  ): Promise<void> => {
    await transaction
      .insert(documentBulkRuns)
      .values({
        id: status.id,
        idempotencyKey: status.idempotencyKey,
        state: status.state,
        input,
        actor: mutation.actor,
        requestId: mutation.requestId,
        createdAt: new Date(status.createdAt),
        startedAt: status.startedAt ? new Date(status.startedAt) : null,
        completedAt: status.completedAt ? new Date(status.completedAt) : null,
      })
      .onConflictDoNothing()
    if (status.rows.length > 0) {
      await transaction
        .insert(documentBulkRows)
        .values(
          status.rows.map((row) => ({
            runId: status.id,
            position: row.position,
            state: row.state,
            documentId: row.documentId,
            error: row.error,
          })),
        )
        .onConflictDoNothing()
    }
  }

  const persistBulkStatus = async (
    transaction: Transaction,
    status: DocumentBulkStatus,
  ): Promise<void> => {
    await transaction
      .update(documentBulkRuns)
      .set({
        state: status.state,
        startedAt: status.startedAt ? new Date(status.startedAt) : null,
        completedAt: status.completedAt ? new Date(status.completedAt) : null,
      })
      .where(eq(documentBulkRuns.id, status.id))
    for (const row of status.rows) {
      await transaction
        .update(documentBulkRows)
        .set({
          state: row.state,
          documentId: row.documentId,
          error: row.error,
        })
        .where(
          sql`${documentBulkRows.runId} = ${status.id} and ${documentBulkRows.position} = ${row.position}`,
        )
    }
  }

  const mutateAdministration = async <Result>(
    _mutation: DocumentsMutation,
    operation: (repository: InMemoryDocumentsRepository) => Promise<Result>,
    persist: (transaction: Transaction, result: Result) => Promise<void>,
  ): Promise<Result> =>
    database.transaction(
      async (transaction) => {
        const repository = await lockedRepository(transaction)
        const result = await operation(repository)
        await persist(transaction, result)
        return result
      },
      { isolationLevel: 'serializable' },
    )

  const mutate = async (
    mutation: DocumentsMutation,
    operation: (
      repository: InMemoryDocumentsRepository,
    ) => Promise<DocumentsMutationResult>,
  ): Promise<DocumentsMutationResult> =>
    database.transaction(
      async (transaction) => {
        const repository = await lockedRepository(transaction)
        const result = await operation(repository)
        if (result.kind === 'saved') {
          await persistDocument(transaction, result.document, mutation)
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )

  return {
    async overview() {
      return (await readRepository()).overview()
    },
    async listPublic(query) {
      return (await readRepository()).listPublic(query)
    },
    async findPublic(id) {
      return (await readRepository()).findPublic(id)
    },
    async publicFacets() {
      return (await readRepository()).publicFacets()
    },
    async listPublicArchives() {
      return (await readRepository()).listPublicArchives()
    },
    async findPublicArchive(slug, page, pageSize, search) {
      return (await readRepository()).findPublicArchive(
        slug,
        page,
        pageSize,
        search,
      )
    },
    async findPublicFileForDownload(input) {
      return (await readRepository()).findPublicFileForDownload(input)
    },
    async resolvePublicReferences(ids) {
      return (await readRepository()).resolvePublicReferences(ids)
    },
    async resolveAdminReferences(ids) {
      return (await readRepository()).resolveAdminReferences(ids)
    },
    async searchAdminReferences(search, limit) {
      return (await readRepository()).searchAdminReferences(search, limit)
    },
    async adminReferences() {
      return (await readRepository()).adminReferences()
    },
    async listAdmin(query) {
      return (await readRepository()).listAdmin(query)
    },
    async findAdmin(id) {
      return (await readRepository()).findAdmin(id)
    },
    async listAdminArchives() {
      return (await readRepository()).listAdminArchives()
    },
    async findAdminArchive(slug, page, pageSize, search) {
      return (await readRepository()).findAdminArchive(
        slug,
        page,
        pageSize,
        search,
      )
    },
    async statistics() {
      return loadStatistics()
    },
    async createType(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.createType(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistType(transaction, result.value, mutation)
          }
        },
      )
    },
    async updateType(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.updateType(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistType(transaction, result.value, mutation)
          }
        },
      )
    },
    async setTypeActive(id, isActive, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.setTypeActive(id, isActive, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistType(transaction, result.value, mutation)
          }
        },
      )
    },
    async reorderTypes(ids, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.reorderTypes(ids, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            for (const value of result.values) {
              await persistType(transaction, value, mutation)
            }
          }
        },
      )
    },
    async createBusinessStatus(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.createBusinessStatus(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistBusinessStatus(transaction, result.value, mutation)
          }
        },
      )
    },
    async updateBusinessStatus(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.updateBusinessStatus(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistBusinessStatus(transaction, result.value, mutation)
          }
        },
      )
    },
    async setBusinessStatusActive(id, isActive, mutation) {
      return mutateAdministration(
        mutation,
        (repository) =>
          repository.setBusinessStatusActive(id, isActive, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistBusinessStatus(transaction, result.value, mutation)
          }
        },
      )
    },
    async createCategory(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.createCategory(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistCategory(transaction, result.value, mutation)
          }
        },
      )
    },
    async updateCategory(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.updateCategory(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistCategory(transaction, result.value, mutation)
          }
        },
      )
    },
    async setCategoryActive(id, isActive, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.setCategoryActive(id, isActive, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistCategory(transaction, result.value, mutation)
          }
        },
      )
    },
    async reorderCategories(ids, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.reorderCategories(ids, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            for (const value of result.values) {
              await persistCategory(transaction, value, mutation)
            }
          }
        },
      )
    },
    async createTag(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.createTag(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistTag(transaction, result.value, mutation)
          }
        },
      )
    },
    async updateTag(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.updateTag(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistTag(transaction, result.value, mutation)
          }
        },
      )
    },
    async setTagActive(id, isActive, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.setTagActive(id, isActive, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistTag(transaction, result.value, mutation)
          }
        },
      )
    },
    async createKeyword(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.createKeyword(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistKeyword(transaction, result.value, mutation)
          }
        },
      )
    },
    async updateKeyword(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.updateKeyword(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistKeyword(transaction, result.value, mutation)
          }
        },
      )
    },
    async createConvocation(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.createConvocation(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistConvocation(transaction, result.value, mutation)
          }
        },
      )
    },
    async updateConvocation(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.updateConvocation(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistConvocation(transaction, result.value, mutation)
          }
        },
      )
    },
    async reorderConvocations(ids, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.reorderConvocations(ids, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            for (const value of result.values) {
              await persistConvocation(transaction, value, mutation)
            }
          }
        },
      )
    },
    async createSession(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.createSession(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistSession(transaction, result.value, mutation)
          }
        },
      )
    },
    async updateSession(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.updateSession(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistSession(transaction, result.value, mutation)
          }
        },
      )
    },
    async reorderSessions(ids, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.reorderSessions(ids, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            for (const value of result.values) {
              await persistSession(transaction, value, mutation)
            }
          }
        },
      )
    },
    async createArchive(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.createArchive(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistArchive(transaction, result.archive, mutation)
          }
        },
      )
    },
    async updateArchive(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.updateArchive(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistArchive(transaction, result.archive, mutation)
          }
        },
      )
    },
    async publishArchive(id, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.publishArchive(id, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistArchive(transaction, result.archive, mutation)
          }
        },
      )
    },
    async unpublishArchive(id, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.unpublishArchive(id, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistArchive(transaction, result.archive, mutation)
          }
        },
      )
    },
    async archiveArchive(id, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.archiveArchive(id, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistArchive(transaction, result.archive, mutation)
          }
        },
      )
    },
    async restoreArchive(id, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.restoreArchive(id, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistArchive(transaction, result.archive, mutation)
          }
        },
      )
    },
    async startBulk(input, mutation) {
      return mutateAdministration(
        mutation,
        (repository) => repository.startBulk(input, mutation),
        async (transaction, result) => {
          if (result.kind === 'saved') {
            await persistBulkStart(transaction, input, mutation, result.status)
          }
        },
      )
    },
    async bulkStatus(id) {
      return (await readRepository()).bulkStatus(id)
    },
    async processBulk(id, occurredAt) {
      return database.transaction(
        async (transaction): Promise<DocumentsBulkProcessResult> => {
          const repository = await lockedRepository(transaction)
          const result = await repository.processBulk(id, occurredAt)
          if (result.kind !== 'saved') {
            return result
          }
          const [run] = await transaction
            .select({
              actor: documentBulkRuns.actor,
            })
            .from(documentBulkRuns)
            .where(eq(documentBulkRuns.id, id))
          if (!run) {
            return { kind: 'not-found' }
          }
          for (const row of result.status.rows) {
            if (!row.documentId) {
              continue
            }
            const document = await repository.findAdmin(row.documentId)
            if (!document) {
              throw new Error(
                `Bulk run ${id} produced missing document ${row.documentId}.`,
              )
            }
            await persistDocument(transaction, document, {
              actor: run.actor,
              requestId: `bulk:${id}:row:${row.position}`,
              occurredAt,
            })
          }
          await persistBulkStatus(transaction, result.status)
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },
    async create(input, mutation) {
      return mutate(mutation, (repository) =>
        repository.create(input, mutation),
      )
    },
    async update(input, mutation) {
      return mutate(mutation, (repository) =>
        repository.update(input, mutation),
      )
    },
    async publish(id, mutation) {
      return mutate(mutation, (repository) => repository.publish(id, mutation))
    },
    async unpublish(id, mutation) {
      return mutate(mutation, (repository) =>
        repository.unpublish(id, mutation),
      )
    },
    async archive(id, mutation) {
      return mutate(mutation, (repository) => repository.archive(id, mutation))
    },
    async restore(id, mutation) {
      return mutate(mutation, (repository) => repository.restore(id, mutation))
    },
    async remove(id, mutation) {
      return database.transaction(
        async (transaction): Promise<DocumentsRemoveResult> => {
          const repository = await lockedRepository(transaction)
          const result = await repository.remove(id, mutation)
          if (result.kind === 'removed') {
            await transaction
              .delete(documents)
              .where(eq(documents.id, result.id))
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },
  }
}

const requireRow = <Value>(
  values: ReadonlyMap<string, Value>,
  id: string,
  owner: string,
): Value => {
  const value = values.get(id)
  if (!value) {
    throw new Error(`${owner} references missing row ${id}.`)
  }
  return value
}

const collectRelationIds = <
  Row extends Record<OwnerKey | TargetKey, string>,
  OwnerKey extends string,
  TargetKey extends string,
>(
  rows: readonly Row[],
  ownerKey: OwnerKey,
  targetKey: TargetKey,
): Map<string, string[]> => {
  const values = new Map<string, string[]>()
  for (const row of rows) {
    const ownerId = row[ownerKey]
    const targets = values.get(ownerId) ?? []
    targets.push(row[targetKey])
    values.set(ownerId, targets)
  }
  return values
}

type RelationTable =
  | typeof documentTagLinks
  | typeof documentKeywordLinks
  | typeof documentRelations

const replaceSimpleRelations = async (
  transaction: Parameters<
    Parameters<NodePgDatabase<Record<string, unknown>>['transaction']>[0]
  >[0],
  table: RelationTable,
  documentId: string,
  values: readonly Record<string, string>[],
): Promise<void> => {
  if (table === documentRelations) {
    await transaction
      .delete(documentRelations)
      .where(eq(documentRelations.sourceDocumentId, documentId))
    if (values.length > 0) {
      await transaction.insert(documentRelations).values(
        values as {
          sourceDocumentId: string
          targetDocumentId: string
        }[],
      )
    }
    return
  }
  if (table === documentTagLinks) {
    await transaction
      .delete(documentTagLinks)
      .where(eq(documentTagLinks.documentId, documentId))
    if (values.length > 0) {
      await transaction
        .insert(documentTagLinks)
        .values(values as { documentId: string; tagId: string }[])
    }
    return
  }
  await transaction
    .delete(documentKeywordLinks)
    .where(eq(documentKeywordLinks.documentId, documentId))
  if (values.length > 0) {
    await transaction
      .insert(documentKeywordLinks)
      .values(values as { documentId: string; keywordId: string }[])
  }
}
