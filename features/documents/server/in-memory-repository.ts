import type {
  DocumentAdminDetail,
  DocumentAdminItem,
  DocumentAdminListInput,
  DocumentAdminStatistics,
  DocumentArchiveDetail,
  DocumentArchiveFile,
  DocumentArchiveSummary,
  DocumentArchiveUpdate,
  DocumentArchiveWrite,
  DocumentBulkStatus,
  DocumentBusinessStatus,
  DocumentBusinessStatusWrite,
  DocumentCategory,
  DocumentCategoryWrite,
  DocumentConvocation,
  DocumentConvocationWrite,
  DocumentFacets,
  DocumentFileRelation,
  DocumentKeyword,
  DocumentKeywordWrite,
  DocumentPublicDetail,
  DocumentPublicListInput,
  DocumentReference,
  DocumentSession,
  DocumentSessionUpdate,
  DocumentSessionWrite,
  DocumentStoredObject,
  DocumentSummary,
  DocumentTag,
  DocumentTagWrite,
  DocumentType,
  DocumentTypeWrite,
  DocumentUpdate,
  DocumentWrite,
} from '@dosvit/contracts/documents'

import type {
  DocumentsArchiveMutationResult,
  DocumentsAuditEvent,
  DocumentsAuditWriter,
  DocumentsBulkProcessResult,
  DocumentsBulkStartResult,
  DocumentsDictionaryMutationResult,
  DocumentsDictionaryReorderResult,
  DocumentsMutation,
  DocumentsMutationResult,
  DocumentsPublicFileDescriptor,
  DocumentsRepositorySeed,
  InMemoryDocumentsRepository,
  StoredDocumentArchive,
  StoredDocumentBulkRun,
  StoredDocumentFileRelation,
  StoredDocumentRecord,
} from './repository'
import {
  createDocumentsAdministrationAuditEvent,
  createDocumentsAuditEvent,
} from './repository'

const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: false,
})

const cloneRecord = (record: StoredDocumentRecord): StoredDocumentRecord =>
  structuredClone(record)

const cloneArchive = (archive: StoredDocumentArchive): StoredDocumentArchive =>
  structuredClone(archive)

const normalizeSearch = (value: string | undefined): string | null => {
  const normalized = value?.trim().toLocaleLowerCase('uk-UA')
  return normalized && normalized.length > 0 ? normalized : null
}

const inRange = (
  value: string | null,
  from: string | undefined,
  to: string | undefined,
): boolean => {
  if (!from && !to) {
    return true
  }
  if (!value) {
    return false
  }
  return (!from || value >= from) && (!to || value <= to)
}

const pageItems = <Value>(
  values: readonly Value[],
  page: number,
  pageSize: number,
): readonly Value[] => {
  const offset = (page - 1) * pageSize
  return values.slice(offset, offset + pageSize)
}

/**
 * This repository is one complete municipality aggregate. PostgreSQL uses the
 * same implementation under a serializable transaction, so public predicates
 * and lifecycle decisions cannot drift between test and production paths.
 */
export const createInMemoryDocumentsRepository = (
  seed: DocumentsRepositorySeed,
  appendAuditEvent?: DocumentsAuditWriter['append'],
): InMemoryDocumentsRepository => {
  const types = new Map(seed.types.map((value) => [value.id, { ...value }]))
  const businessStatuses = new Map(
    seed.businessStatuses.map((value) => [value.id, { ...value }]),
  )
  const categories = new Map(
    seed.categories.map((value) => [value.id, { ...value }]),
  )
  const tags = new Map(seed.tags.map((value) => [value.id, { ...value }]))
  const keywords = new Map(
    seed.keywords.map((value) => [value.id, { ...value }]),
  )
  const convocations = new Map(
    seed.convocations.map((value) => [value.id, { ...value }]),
  )
  const sessions = new Map(
    seed.sessions.map((value) => [value.id, structuredClone(value)]),
  )
  const responsibleUnitIds = new Set(seed.responsibleUnitIds)
  const storedObjects = new Map(
    seed.storedObjects.map((value) => [value.id, { ...value }]),
  )
  const documents = new Map(
    seed.documents.map((record) => [record.id, cloneRecord(record)]),
  )
  const archives = new Map(
    seed.archives.map((archive) => [archive.id, cloneArchive(archive)]),
  )
  const bulkRuns = new Map(
    (seed.bulkRuns ?? []).map((run) => [run.id, structuredClone(run)]),
  )
  const auditEvents: DocumentsAuditEvent[] = []

  const recordAudit = async (event: DocumentsAuditEvent): Promise<void> => {
    await appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const objectProjection = (
    objectId: string | null,
  ): DocumentStoredObject | null => {
    if (!objectId) {
      return null
    }
    const object = storedObjects.get(objectId)
    if (!object) {
      throw new Error(
        `Document relation references missing object ${objectId}.`,
      )
    }
    return {
      id: object.id,
      originalName: object.originalName,
      mediaType: object.mediaType,
      sizeBytes: object.sizeBytes,
      sha256: object.sha256,
      state: object.state,
    }
  }

  const isReadyDocumentsObject = (objectId: string | null): boolean => {
    if (!objectId) {
      return false
    }
    const object = storedObjects.get(objectId)
    return (
      object?.municipalityId === seed.municipalityId &&
      object.ownerFeature === 'documents' &&
      object.state === 'ready'
    )
  }

  const publicFileDescriptor = (
    source: DocumentsPublicFileDescriptor['source'],
    relationId: string,
    objectId: string | null,
  ): DocumentsPublicFileDescriptor | null => {
    if (!isReadyDocumentsObject(objectId)) {
      return null
    }
    const object = storedObjects.get(objectId ?? '')
    if (!object) {
      return null
    }
    return {
      source,
      relationId,
      objectId: object.id,
      objectKey: object.objectKey,
      originalName: object.originalName,
      mediaType: object.mediaType,
      sizeBytes: object.sizeBytes,
    }
  }

  const resolveRequired = <Value>(
    values: ReadonlyMap<string, Value>,
    id: string,
    recordId: string,
  ): Value => {
    const value = values.get(id)
    if (!value) {
      throw new Error(`Document ${recordId} references missing value ${id}.`)
    }
    return value
  }

  const fileProjection = (
    file: StoredDocumentFileRelation,
  ): DocumentFileRelation => ({
    id: file.id,
    role: file.role,
    title: file.title,
    sortOrder: file.sortOrder,
    object: objectProjection(file.objectId),
  })

  const summary = (record: StoredDocumentRecord): DocumentSummary => {
    const type = resolveRequired(types, record.typeId, record.id)
    const businessStatus = resolveRequired(
      businessStatuses,
      record.businessStatusId,
      record.id,
    )
    const category = record.categoryId
      ? resolveRequired(categories, record.categoryId, record.id)
      : null
    const session = record.sessionId
      ? resolveRequired(sessions, record.sessionId, record.id)
      : null
    const convocation = record.convocationId
      ? resolveRequired(convocations, record.convocationId, record.id)
      : null
    return {
      id: record.id,
      number: record.number,
      title: record.title,
      type: { ...type },
      businessStatus: { ...businessStatus },
      category: category ? { ...category } : null,
      tags: record.tagIds.map((tagId) => ({
        ...resolveRequired(tags, tagId, record.id),
      })),
      session: session ? structuredClone(session) : null,
      convocation: convocation ? { ...convocation } : null,
      publicationDate: record.publicationDate,
      acceptedOn: record.acceptedOn,
      expiresOn: record.expiresOn,
      publicPath: `/documents/${record.id}`,
    }
  }

  const mainFileIsReady = (record: StoredDocumentRecord): boolean => {
    const main = record.files.find((file) => file.role === 'main')
    return Boolean(main && isReadyDocumentsObject(main.objectId))
  }

  const isPublic = (record: StoredDocumentRecord): boolean =>
    record.state === 'published' && mainFileIsReady(record)

  const relatedSummaries = (
    record: StoredDocumentRecord,
    publicOnly: boolean,
  ): DocumentSummary[] =>
    record.relatedDocumentIds
      .map((id) => documents.get(id))
      .filter((value): value is StoredDocumentRecord => {
        if (!value) {
          return false
        }
        return !publicOnly || isPublic(value)
      })
      .sort(
        (left, right) =>
          right.publicationDate.localeCompare(left.publicationDate) ||
          left.id.localeCompare(right.id),
      )
      .map(summary)

  const adminDetail = (record: StoredDocumentRecord): DocumentAdminDetail => ({
    ...summary(record),
    state: record.state,
    responsibleUnitId: record.responsibleUnitId,
    keywords: record.keywordIds.map((keywordId) => ({
      ...resolveRequired(keywords, keywordId, record.id),
    })),
    files: [...record.files]
      .sort(
        (left, right) =>
          (left.role === 'main' ? -1 : 1) - (right.role === 'main' ? -1 : 1) ||
          left.sortOrder - right.sortOrder ||
          left.id.localeCompare(right.id),
      )
      .map(fileProjection),
    related: relatedSummaries(record, false),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    archivedAt: record.archivedAt,
  })

  const publicDetail = (
    record: StoredDocumentRecord,
  ): DocumentPublicDetail => ({
    ...summary(record),
    responsibleUnitId: record.responsibleUnitId,
    keywords: record.keywordIds.map((keywordId) => ({
      ...resolveRequired(keywords, keywordId, record.id),
    })),
    files: [...record.files]
      .filter((file) => isReadyDocumentsObject(file.objectId))
      .sort(
        (left, right) =>
          (left.role === 'main' ? -1 : 1) - (right.role === 'main' ? -1 : 1) ||
          left.sortOrder - right.sortOrder ||
          left.id.localeCompare(right.id),
      )
      .map(fileProjection),
    related: relatedSummaries(record, true),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  })

  /*
   * The one rule for permanent removal, shared by `remove` and by the list
   * that decides whether to offer it: only an archived document, and only
   * when no other document still links to it.
   */
  const isRemovable = (record: StoredDocumentRecord): boolean =>
    record.state === 'archived' &&
    ![...documents.values()].some(
      (other) =>
        other.id !== record.id && other.relatedDocumentIds.includes(record.id),
    )

  const adminItem = (record: StoredDocumentRecord): DocumentAdminItem => ({
    ...summary(record),
    state: record.state,
    archivedAt: record.archivedAt,
    removable: isRemovable(record),
    updatedAt: record.updatedAt,
  })

  const reference = (record: StoredDocumentRecord): DocumentReference => {
    const value = summary(record)
    return {
      id: value.id,
      number: value.number,
      title: value.title,
      type: value.type,
      publicationDate: value.publicationDate,
      publicPath: value.publicPath,
    }
  }

  const searchText = (record: StoredDocumentRecord): string => {
    const value = summary(record)
    const selectedKeywords = record.keywordIds.map(
      (id) => keywords.get(id)?.title ?? '',
    )
    return [
      value.number ?? '',
      value.title,
      value.type.title,
      value.businessStatus.title,
      value.category?.title ?? '',
      ...value.tags.map((tag) => tag.title),
      ...selectedKeywords,
      value.session?.title ?? '',
      value.convocation?.title ?? '',
    ]
      .join(' ')
      .toLocaleLowerCase('uk-UA')
  }

  const matchesMetadata = (
    record: StoredDocumentRecord,
    query: DocumentPublicListInput,
  ): boolean => {
    const search = normalizeSearch(query.search)
    return (
      (!search || searchText(record).includes(search)) &&
      (query.typeIds.length === 0 || query.typeIds.includes(record.typeId)) &&
      (query.businessStatusIds.length === 0 ||
        query.businessStatusIds.includes(record.businessStatusId)) &&
      (query.categoryIds.length === 0 ||
        (record.categoryId !== null &&
          query.categoryIds.includes(record.categoryId))) &&
      (query.tagIds.length === 0 ||
        record.tagIds.some((id) => query.tagIds.includes(id))) &&
      (query.sessionIds.length === 0 ||
        (record.sessionId !== null &&
          query.sessionIds.includes(record.sessionId))) &&
      (query.convocationIds.length === 0 ||
        (record.convocationId !== null &&
          query.convocationIds.includes(record.convocationId))) &&
      inRange(
        record.publicationDate,
        query.publicationFrom,
        query.publicationTo,
      ) &&
      inRange(record.acceptedOn, query.acceptedFrom, query.acceptedTo) &&
      inRange(record.expiresOn, query.expiresFrom, query.expiresTo)
    )
  }

  const compareDocuments = (
    query: DocumentPublicListInput,
  ): ((left: StoredDocumentRecord, right: StoredDocumentRecord) => number) => {
    switch (query.order) {
      case 'publication-desc':
        return (left, right) =>
          right.publicationDate.localeCompare(left.publicationDate) ||
          left.id.localeCompare(right.id)
      case 'publication-asc':
        return (left, right) =>
          left.publicationDate.localeCompare(right.publicationDate) ||
          left.id.localeCompare(right.id)
      case 'number-asc':
        return (left, right) => {
          if (left.number === null || right.number === null) {
            return left.number === right.number
              ? left.id.localeCompare(right.id)
              : left.number === null
                ? 1
                : -1
          }
          return (
            ukrainianCollator.compare(left.number, right.number) ||
            left.id.localeCompare(right.id)
          )
        }
      case 'number-desc':
        return (left, right) => {
          if (left.number === null || right.number === null) {
            return left.number === right.number
              ? left.id.localeCompare(right.id)
              : left.number === null
                ? 1
                : -1
          }
          return (
            ukrainianCollator.compare(right.number, left.number) ||
            left.id.localeCompare(right.id)
          )
        }
    }
  }

  const archiveSummary = (
    archive: StoredDocumentArchive,
    publicOnly: boolean,
  ): DocumentArchiveSummary => ({
    id: archive.id,
    slug: archive.slug,
    title: archive.title,
    year: archive.year,
    sortOrder: archive.sortOrder,
    state: archive.state,
    fileCount: archive.files.filter(
      (file) => !publicOnly || isReadyDocumentsObject(file.objectId),
    ).length,
  })

  const archiveDetail = (
    archive: StoredDocumentArchive,
    page: number,
    pageSize: number,
    search: string | undefined,
    publicOnly: boolean,
  ): DocumentArchiveDetail => {
    const searchValue = normalizeSearch(search)
    const files = archive.files
      .map(
        (file): DocumentArchiveFile => ({
          id: file.id,
          directoryId: file.directoryId,
          sortOrder: file.sortOrder,
          object: objectProjection(file.objectId),
        }),
      )
      .filter((file) => {
        if (publicOnly && !isReadyDocumentsObject(file.object?.id ?? null)) {
          return false
        }
        return (
          !searchValue ||
          file.object?.originalName
            .toLocaleLowerCase('uk-UA')
            .includes(searchValue)
        )
      })
      .sort(
        (left, right) =>
          left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
      )
    return {
      ...archiveSummary(archive, publicOnly),
      directories: archive.directories.map((value) => ({ ...value })),
      files: [...pageItems(files, page, pageSize)],
      page,
      pageSize,
      total: files.length,
      createdAt: archive.createdAt,
      updatedAt: archive.updatedAt,
      archivedAt: archive.archivedAt,
    }
  }

  const fullArchiveDetail = (
    archive: StoredDocumentArchive,
  ): DocumentArchiveDetail =>
    archiveDetail(
      archive,
      1,
      Math.max(1, archive.files.length),
      undefined,
      false,
    )

  const normalizedTitle = (title: string): string =>
    title.trim().toLocaleLowerCase('uk-UA')

  const hasDuplicateTitle = <
    Value extends { readonly id: string; readonly title: string },
  >(
    values: ReadonlyMap<string, Value>,
    title: string,
    exceptId?: string,
  ): boolean =>
    [...values.values()].some(
      (value) =>
        value.id !== exceptId &&
        normalizedTitle(value.title) === normalizedTitle(title),
    )

  const saveDictionaryValue = async <
    Value extends { readonly id: string; readonly title: string },
  >(
    values: Map<string, Value>,
    value: Value,
    action: 'documents.dictionary.created' | 'documents.dictionary.updated',
    dictionary: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<Value>> => {
    if (hasDuplicateTitle(values, value.title, value.id)) {
      return { kind: 'conflict' }
    }
    await recordAudit(
      createDocumentsAdministrationAuditEvent(
        action,
        { type: 'dictionary', id: value.id },
        { dictionary, title: value.title },
        mutation,
      ),
    )
    values.set(value.id, structuredClone(value))
    return { kind: 'saved', value: structuredClone(value) }
  }

  const updateDictionaryValue = async <
    Value extends { readonly id: string; readonly title: string },
  >(
    values: Map<string, Value>,
    value: Value,
    dictionary: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<Value>> => {
    if (!values.has(value.id)) {
      return { kind: 'not-found' }
    }
    return saveDictionaryValue(
      values,
      value,
      'documents.dictionary.updated',
      dictionary,
      mutation,
    )
  }

  const setDictionaryActive = async <
    Value extends {
      readonly id: string
      readonly title: string
      readonly isActive: boolean
    },
  >(
    values: Map<string, Value>,
    id: string,
    isActive: boolean,
    dictionary: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<Value>> => {
    const current = values.get(id)
    if (!current) {
      return { kind: 'not-found' }
    }
    return updateDictionaryValue(
      values,
      { ...current, isActive },
      dictionary,
      mutation,
    )
  }

  const reorderDictionary = async <
    Value extends {
      readonly id: string
      readonly title: string
      readonly sortOrder: number | null
    },
  >(
    values: Map<string, Value>,
    ids: readonly string[],
    dictionary: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryReorderResult<Value>> => {
    if (ids.length !== values.size || ids.some((id) => !values.has(id))) {
      return { kind: 'not-found' }
    }
    const reordered = ids.map((id, index) => ({
      ...resolveRequired(values, id, dictionary),
      sortOrder: index * 10,
    })) as Value[]
    await recordAudit(
      createDocumentsAdministrationAuditEvent(
        'documents.dictionary.reordered',
        { type: 'dictionary', id: dictionary },
        { dictionary, ids },
        mutation,
      ),
    )
    for (const value of reordered) {
      values.set(value.id, structuredClone(value))
    }
    return { kind: 'saved', values: structuredClone(reordered) }
  }

  const archiveFilesAreReady = (archive: StoredDocumentArchive): boolean =>
    archive.files.length > 0 &&
    archive.files.every((file) => isReadyDocumentsObject(file.objectId))

  const validateArchive = (
    input: DocumentArchiveWrite,
    current: StoredDocumentArchive | null,
  ): Exclude<
    DocumentsArchiveMutationResult,
    { readonly kind: 'saved' }
  > | null => {
    const slugConflict = [...archives.values()].some(
      (archive) => archive.slug === input.slug && archive.id !== current?.id,
    )
    if (slugConflict) {
      return { kind: 'conflict' }
    }

    const currentDirectoryIds = new Set(
      (current?.directories ?? []).map((directory) => directory.id),
    )
    const currentFileIds = new Set(
      (current?.files ?? []).map((file) => file.id),
    )
    const foreignDirectoryIds = new Set(
      [...archives.values()]
        .filter((archive) => archive.id !== current?.id)
        .flatMap((archive) =>
          archive.directories.map((directory) => directory.id),
        ),
    )
    const foreignFileIds = new Set(
      [...archives.values()]
        .filter((archive) => archive.id !== current?.id)
        .flatMap((archive) => archive.files.map((file) => file.id)),
    )
    if (
      input.directories.some(
        (directory) =>
          directory.id &&
          (foreignDirectoryIds.has(directory.id) ||
            (current !== null && !currentDirectoryIds.has(directory.id))),
      ) ||
      input.files.some(
        (file) =>
          file.id &&
          (foreignFileIds.has(file.id) ||
            (current !== null && !currentFileIds.has(file.id))),
      )
    ) {
      return { kind: 'nested-id-conflict' }
    }

    const currentObjects = new Map(
      (current?.files ?? []).map((file) => [file.id, file.objectId]),
    )
    for (const file of input.files) {
      const objectUnchanged =
        file.id && currentObjects.get(file.id) === file.objectId
      if (!objectUnchanged && !isReadyDocumentsObject(file.objectId)) {
        return { kind: 'file-not-ready' }
      }
    }
    return null
  }

  const archiveFromWrite = (
    id: string,
    input: DocumentArchiveWrite,
    current: StoredDocumentArchive | null,
    mutation: DocumentsMutation,
  ): StoredDocumentArchive => {
    const timestamp = mutation.occurredAt.toISOString()
    return {
      id,
      slug: input.slug,
      title: input.title,
      year: input.year,
      state: current?.state ?? 'draft',
      sortOrder: input.sortOrder,
      directories: input.directories.map((directory) => ({
        id: directory.id ?? crypto.randomUUID(),
        parentId: directory.parentId,
        sortOrder: directory.sortOrder,
      })),
      files: input.files.map((file) => ({
        id: file.id ?? crypto.randomUUID(),
        directoryId: file.directoryId,
        objectId: file.objectId,
        sortOrder: file.sortOrder,
      })),
      createdAt: current?.createdAt ?? timestamp,
      updatedAt: timestamp,
      archivedAt: current?.archivedAt ?? null,
    }
  }

  const saveArchive = async (
    archive: StoredDocumentArchive,
    action: DocumentsAuditEvent['action'],
    mutation: DocumentsMutation,
  ): Promise<DocumentsArchiveMutationResult> => {
    await recordAudit(
      createDocumentsAdministrationAuditEvent(
        action,
        { type: 'archive', id: archive.id },
        {
          slug: archive.slug,
          title: archive.title,
          state: archive.state,
          fileIds: archive.files.map((file) => file.id),
        },
        mutation,
      ),
    )
    archives.set(archive.id, cloneArchive(archive))
    return { kind: 'saved', archive: fullArchiveDetail(archive) }
  }

  const transitionArchive = async (
    id: string,
    allowedStates: readonly StoredDocumentArchive['state'][],
    state: StoredDocumentArchive['state'],
    action: DocumentsAuditEvent['action'],
    mutation: DocumentsMutation,
  ): Promise<DocumentsArchiveMutationResult> => {
    const current = archives.get(id)
    if (!current) {
      return { kind: 'not-found' }
    }
    if (!allowedStates.includes(current.state)) {
      return { kind: 'invalid-state' }
    }
    if (state === 'published' && !archiveFilesAreReady(current)) {
      return { kind: 'file-not-ready' }
    }
    return saveArchive(
      {
        ...current,
        state,
        updatedAt: mutation.occurredAt.toISOString(),
        archivedAt:
          state === 'archived' ? mutation.occurredAt.toISOString() : null,
      },
      action,
      mutation,
    )
  }

  const bulkStatus = (run: StoredDocumentBulkRun): DocumentBulkStatus => {
    const waiting = run.rows.filter(
      (row) => row.state === 'waiting' || row.state === 'creating',
    ).length
    const succeeded = run.rows.filter((row) => row.state === 'succeeded').length
    const failed = run.rows.filter((row) => row.state === 'failed').length
    return {
      id: run.id,
      idempotencyKey: run.idempotencyKey,
      state: run.state,
      total: run.rows.length,
      waiting,
      succeeded,
      failed,
      rows: run.rows.map((row) => ({
        position: row.position,
        state: row.state,
        title: run.input.documents[row.position]?.title ?? 'Документ',
        documentId: row.documentId,
        error: row.error,
      })),
      createdAt: run.createdAt,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
    }
  }

  const mutationFailureMessage = (result: DocumentsMutationResult): string => {
    switch (result.kind) {
      case 'saved':
        return ''
      case 'not-found':
      case 'reference-not-found':
        return 'Не знайдено одне з посилань документа.'
      case 'inactive-reference':
        return 'Вибране значення довідника неактивне.'
      case 'file-not-ready':
        return 'Головний файл не готовий.'
      case 'nested-id-conflict':
        return 'Файлова прив’язка належить іншому документу.'
      case 'governance-conflict':
        return 'Сесія не належить вибраному скликанню.'
      case 'invalid-state':
        return 'Стан документа не дозволяє цю дію.'
    }
  }

  const countFacets = (
    publicRecords: readonly StoredDocumentRecord[],
  ): DocumentFacets => {
    const collect = (
      values: readonly (string | null)[],
      labels: ReadonlyMap<string, { readonly title: string }>,
    ) => {
      const counts = new Map<string, number>()
      for (const value of values) {
        if (value) {
          counts.set(value, (counts.get(value) ?? 0) + 1)
        }
      }
      return [...counts.entries()]
        .map(([id, count]) => ({
          id,
          label: resolveRequired(labels, id, 'facet').title,
          count,
        }))
        .sort(
          (left, right) =>
            ukrainianCollator.compare(left.label, right.label) ||
            left.id.localeCompare(right.id),
        )
    }
    return {
      types: collect(
        publicRecords.map((record) => record.typeId),
        types,
      ),
      businessStatuses: collect(
        publicRecords.map((record) => record.businessStatusId),
        businessStatuses,
      ),
      categories: collect(
        publicRecords.map((record) => record.categoryId),
        categories,
      ),
      tags: collect(
        publicRecords.flatMap((record) => record.tagIds),
        tags,
      ),
      sessions: collect(
        publicRecords.map((record) => record.sessionId),
        sessions,
      ),
      convocations: collect(
        publicRecords.map((record) => record.convocationId),
        convocations,
      ),
    }
  }

  const validateReferences = (
    input: DocumentWrite,
    current: StoredDocumentRecord | null,
  ): Exclude<DocumentsMutationResult, { readonly kind: 'saved' }> | null => {
    const type = types.get(input.typeId)
    const businessStatus = businessStatuses.get(input.businessStatusId)
    const category = input.categoryId
      ? categories.get(input.categoryId)
      : undefined
    const selectedTags = input.tagIds.map((id) => tags.get(id))
    const selectedKeywords = input.keywordIds.map((id) => keywords.get(id))
    const session = input.sessionId ? sessions.get(input.sessionId) : undefined
    const convocation = input.convocationId
      ? convocations.get(input.convocationId)
      : undefined
    const responsibleUnitExists =
      input.responsibleUnitId === null ||
      responsibleUnitIds.has(input.responsibleUnitId)
    const relatedExist = input.relatedDocumentIds.every((id) =>
      documents.has(id),
    )

    if (
      !type ||
      !businessStatus ||
      (input.categoryId !== null && !category) ||
      selectedTags.some((value) => !value) ||
      selectedKeywords.some((value) => !value) ||
      (input.sessionId !== null && !session) ||
      (input.convocationId !== null && !convocation) ||
      !responsibleUnitExists ||
      !relatedExist
    ) {
      return { kind: 'reference-not-found' }
    }

    const retainedTagIds = new Set(current?.tagIds ?? [])
    const inactiveSelection =
      (!type.isActive && current?.typeId !== type.id) ||
      (!businessStatus.isActive &&
        current?.businessStatusId !== businessStatus.id) ||
      Boolean(
        category && !category.isActive && current?.categoryId !== category.id,
      ) ||
      selectedTags.some(
        (tag) => tag && !tag.isActive && !retainedTagIds.has(tag.id),
      )
    if (inactiveSelection) {
      return { kind: 'inactive-reference' }
    }

    const sessionConvocationId = session?.convocation?.id ?? null
    if (
      sessionConvocationId &&
      input.convocationId &&
      sessionConvocationId !== input.convocationId
    ) {
      return { kind: 'governance-conflict' }
    }
    return null
  }

  const validateFiles = (
    input: DocumentWrite,
    current: StoredDocumentRecord | null,
  ): Exclude<DocumentsMutationResult, { readonly kind: 'saved' }> | null => {
    const currentFiles = new Map(
      (current?.files ?? []).map((file) => [file.id, file]),
    )
    const nestedIdsOwnedElsewhere = new Set(
      [...documents.values()]
        .filter((record) => record.id !== current?.id)
        .flatMap((record) => record.files.map((file) => file.id)),
    )

    for (const file of input.files) {
      if (
        file.id &&
        (nestedIdsOwnedElsewhere.has(file.id) || !currentFiles.has(file.id))
      ) {
        return { kind: 'nested-id-conflict' }
      }
      const retained = file.id ? currentFiles.get(file.id) : undefined
      const objectIsUnchanged = retained?.objectId === file.objectId
      if (!objectIsUnchanged && !isReadyDocumentsObject(file.objectId)) {
        return { kind: 'file-not-ready' }
      }
    }
    return null
  }

  const normalizedConvocationId = (input: DocumentWrite): string | null => {
    if (input.convocationId) {
      return input.convocationId
    }
    return input.sessionId
      ? (sessions.get(input.sessionId)?.convocation?.id ?? null)
      : null
  }

  const writeFiles = (
    input: DocumentWrite,
    current: StoredDocumentRecord | null,
    occurredAt: Date,
  ): StoredDocumentFileRelation[] => {
    const currentFiles = new Map(
      (current?.files ?? []).map((file) => [file.id, file]),
    )
    const timestamp = occurredAt.toISOString()
    return input.files.map((file) => {
      const previous = file.id ? currentFiles.get(file.id) : undefined
      return {
        id: previous?.id ?? crypto.randomUUID(),
        objectId: file.objectId,
        role: file.role,
        title: file.title,
        sortOrder: file.sortOrder,
        createdAt: previous?.createdAt ?? timestamp,
        updatedAt: timestamp,
      }
    })
  }

  const recordFromWrite = (
    id: string,
    input: DocumentWrite,
    current: StoredDocumentRecord | null,
    mutation: DocumentsMutation,
  ): StoredDocumentRecord => {
    const timestamp = mutation.occurredAt.toISOString()
    return {
      id,
      number: input.number,
      title: input.title,
      state: current?.state ?? 'draft',
      typeId: input.typeId,
      businessStatusId: input.businessStatusId,
      categoryId: input.categoryId,
      tagIds: [...input.tagIds],
      keywordIds: [...input.keywordIds],
      sessionId: input.sessionId,
      convocationId: normalizedConvocationId(input),
      responsibleUnitId: input.responsibleUnitId,
      publicationDate: input.publicationDate,
      acceptedOn: input.acceptedOn,
      expiresOn: input.expiresOn,
      files: writeFiles(input, current, mutation.occurredAt),
      relatedDocumentIds: [...input.relatedDocumentIds],
      createdAt: current?.createdAt ?? timestamp,
      updatedAt: timestamp,
      archivedAt: current?.archivedAt ?? null,
    }
  }

  const validateWrite = (
    input: DocumentWrite,
    current: StoredDocumentRecord | null,
  ): Exclude<DocumentsMutationResult, { readonly kind: 'saved' }> | null =>
    validateReferences(input, current) ?? validateFiles(input, current)

  const saveRecord = async (
    previous: StoredDocumentRecord | null,
    record: StoredDocumentRecord,
    action: DocumentsAuditEvent['action'],
    mutation: DocumentsMutation,
  ): Promise<DocumentsMutationResult> => {
    const previousDetail = previous ? adminDetail(previous) : null
    const nextDetail = adminDetail(record)
    await recordAudit(
      createDocumentsAuditEvent(action, previousDetail, nextDetail, mutation),
    )
    documents.set(record.id, cloneRecord(record))
    return { kind: 'saved', document: structuredClone(nextDetail) }
  }

  const transition = async (
    id: string,
    allowedStates: readonly StoredDocumentRecord['state'][],
    state: StoredDocumentRecord['state'],
    action: DocumentsAuditEvent['action'],
    mutation: DocumentsMutation,
  ): Promise<DocumentsMutationResult> => {
    const current = documents.get(id)
    if (!current) {
      return { kind: 'not-found' }
    }
    if (!allowedStates.includes(current.state)) {
      return { kind: 'invalid-state' }
    }
    if (state === 'published' && !mainFileIsReady(current)) {
      return { kind: 'file-not-ready' }
    }
    const record: StoredDocumentRecord = {
      ...current,
      state,
      updatedAt: mutation.occurredAt.toISOString(),
      archivedAt:
        state === 'archived' ? mutation.occurredAt.toISOString() : null,
    }
    return saveRecord(current, record, action, mutation)
  }

  return {
    async overview() {
      const publicRecords = [...documents.values()].filter(isPublic)
      return [...types.values()]
        .sort(
          (left, right) =>
            left.sortOrder - right.sortOrder ||
            ukrainianCollator.compare(left.title, right.title) ||
            left.id.localeCompare(right.id),
        )
        .flatMap((type) => {
          const items = publicRecords
            .filter((record) => record.typeId === type.id)
            .sort(
              (left, right) =>
                right.publicationDate.localeCompare(left.publicationDate) ||
                left.id.localeCompare(right.id),
            )
            .slice(0, 4)
            .map(summary)
          return items.length > 0 ? [{ type: { ...type }, items }] : []
        })
    },

    async listPublic(query) {
      const filtered = [...documents.values()]
        .filter((record) => isPublic(record) && matchesMetadata(record, query))
        .sort(compareDocuments(query))
      return {
        items: pageItems(filtered, query.page, query.pageSize).map(summary),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findPublic(id) {
      const record = documents.get(id)
      return record && isPublic(record) ? publicDetail(record) : null
    },

    async publicFacets() {
      return countFacets([...documents.values()].filter(isPublic))
    },

    async listPublicArchives() {
      return [...archives.values()]
        .filter((archive) => archive.state === 'published')
        .sort(
          (left, right) =>
            left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
        )
        .map((archive) => archiveSummary(archive, true))
    },

    async findPublicArchive(slug, page, pageSize, search) {
      const archive = [...archives.values()].find(
        (candidate) =>
          candidate.slug === slug && candidate.state === 'published',
      )
      return archive
        ? archiveDetail(archive, page, pageSize, search, true)
        : null
    },

    async findPublicFileForDownload(input) {
      if (input.source === 'document') {
        for (const record of documents.values()) {
          if (!isPublic(record)) {
            continue
          }
          const relation = record.files.find(
            (file) => file.id === input.relationId,
          )
          if (relation) {
            return publicFileDescriptor(
              input.source,
              relation.id,
              relation.objectId,
            )
          }
        }
        return null
      }

      for (const archive of archives.values()) {
        if (archive.state !== 'published') {
          continue
        }
        const relation = archive.files.find(
          (file) => file.id === input.relationId,
        )
        if (relation) {
          return publicFileDescriptor(
            input.source,
            relation.id,
            relation.objectId,
          )
        }
      }
      return null
    },

    async resolvePublicReferences(ids) {
      return ids.flatMap((id) => {
        const record = documents.get(id)
        return record && isPublic(record) ? [reference(record)] : []
      })
    },

    async resolveAdminReferences(ids) {
      return ids.flatMap((id) => {
        const record = documents.get(id)
        return record ? [reference(record)] : []
      })
    },

    async searchAdminReferences(search, limit) {
      const normalized = normalizeSearch(search)
      return [...documents.values()]
        .filter(
          (record) => !normalized || searchText(record).includes(normalized),
        )
        .sort(
          (left, right) =>
            right.publicationDate.localeCompare(left.publicationDate) ||
            left.id.localeCompare(right.id),
        )
        .slice(0, limit)
        .map(reference)
    },

    async adminReferences() {
      const byTitle = <
        Value extends { readonly id: string; readonly title: string },
      >(
        values: Iterable<Value>,
      ): Value[] =>
        [...values].sort(
          (left, right) =>
            ukrainianCollator.compare(left.title, right.title) ||
            left.id.localeCompare(right.id),
        )
      return {
        types: [...types.values()].sort(
          (left, right) =>
            left.sortOrder - right.sortOrder ||
            ukrainianCollator.compare(left.title, right.title),
        ),
        businessStatuses: byTitle(businessStatuses.values()),
        categories: [...categories.values()].sort(
          (left, right) =>
            left.sortOrder - right.sortOrder ||
            ukrainianCollator.compare(left.title, right.title),
        ),
        tags: byTitle(tags.values()),
        keywords: byTitle(keywords.values()),
        convocations: byTitle(convocations.values()),
        sessions: byTitle(sessions.values()),
      }
    },

    async listAdmin(query: DocumentAdminListInput) {
      const filtered = [...documents.values()]
        .filter(
          (record) =>
            matchesMetadata(record, query) &&
            (query.states.length === 0 || query.states.includes(record.state)),
        )
        .sort(compareDocuments(query))
      return {
        items: pageItems(filtered, query.page, query.pageSize).map(adminItem),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findAdmin(id) {
      const record = documents.get(id)
      return record ? adminDetail(record) : null
    },

    async listAdminArchives() {
      return [...archives.values()]
        .sort(
          (left, right) =>
            left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
        )
        .map((archive) => archiveSummary(archive, false))
    },

    async findAdminArchive(slug, page, pageSize, search) {
      const archive = [...archives.values()].find(
        (candidate) => candidate.slug === slug,
      )
      return archive
        ? archiveDetail(archive, page, pageSize, search, false)
        : null
    },

    async statistics(): Promise<DocumentAdminStatistics> {
      const records = [...documents.values()]
      const counts = <
        Value extends { readonly id: string; readonly title: string },
      >(
        values: Iterable<Value>,
        selectId: (record: StoredDocumentRecord) => string | null,
      ) =>
        [...values].map((value) => {
          const selected = records.filter(
            (record) => selectId(record) === value.id,
          )
          return {
            id: value.id,
            title: value.title,
            total: selected.length,
            published: selected.filter((record) => record.state === 'published')
              .length,
          }
        })
      return {
        total: records.length,
        draft: records.filter((record) => record.state === 'draft').length,
        published: records.filter((record) => record.state === 'published')
          .length,
        archived: records.filter((record) => record.state === 'archived')
          .length,
        types: counts(types.values(), (record) => record.typeId),
        businessStatuses: counts(
          businessStatuses.values(),
          (record) => record.businessStatusId,
        ),
        categories: counts(categories.values(), (record) => record.categoryId),
      }
    },

    async createType(input: DocumentTypeWrite, mutation) {
      return saveDictionaryValue<DocumentType>(
        types,
        { id: crypto.randomUUID(), ...input },
        'documents.dictionary.created',
        'types',
        mutation,
      )
    },
    async updateType(input: DocumentType, mutation) {
      return updateDictionaryValue(types, input, 'types', mutation)
    },
    async setTypeActive(id, isActive, mutation) {
      return setDictionaryActive(types, id, isActive, 'types', mutation)
    },
    async reorderTypes(ids, mutation) {
      return reorderDictionary(types, ids, 'types', mutation)
    },
    async createBusinessStatus(input: DocumentBusinessStatusWrite, mutation) {
      return saveDictionaryValue<DocumentBusinessStatus>(
        businessStatuses,
        { id: crypto.randomUUID(), ...input },
        'documents.dictionary.created',
        'business-statuses',
        mutation,
      )
    },
    async updateBusinessStatus(input: DocumentBusinessStatus, mutation) {
      return updateDictionaryValue(
        businessStatuses,
        input,
        'business-statuses',
        mutation,
      )
    },
    async setBusinessStatusActive(id, isActive, mutation) {
      return setDictionaryActive(
        businessStatuses,
        id,
        isActive,
        'business-statuses',
        mutation,
      )
    },
    async createCategory(input: DocumentCategoryWrite, mutation) {
      return saveDictionaryValue<DocumentCategory>(
        categories,
        { id: crypto.randomUUID(), ...input },
        'documents.dictionary.created',
        'categories',
        mutation,
      )
    },
    async updateCategory(input: DocumentCategory, mutation) {
      return updateDictionaryValue(categories, input, 'categories', mutation)
    },
    async setCategoryActive(id, isActive, mutation) {
      return setDictionaryActive(
        categories,
        id,
        isActive,
        'categories',
        mutation,
      )
    },
    async reorderCategories(ids, mutation) {
      return reorderDictionary(categories, ids, 'categories', mutation)
    },
    async createTag(input: DocumentTagWrite, mutation) {
      return saveDictionaryValue<DocumentTag>(
        tags,
        { id: crypto.randomUUID(), ...input },
        'documents.dictionary.created',
        'tags',
        mutation,
      )
    },
    async updateTag(input: DocumentTag, mutation) {
      return updateDictionaryValue(tags, input, 'tags', mutation)
    },
    async setTagActive(id, isActive, mutation) {
      return setDictionaryActive(tags, id, isActive, 'tags', mutation)
    },
    async createKeyword(input: DocumentKeywordWrite, mutation) {
      return saveDictionaryValue<DocumentKeyword>(
        keywords,
        { id: crypto.randomUUID(), ...input },
        'documents.dictionary.created',
        'keywords',
        mutation,
      )
    },
    async updateKeyword(input: DocumentKeyword, mutation) {
      return updateDictionaryValue(keywords, input, 'keywords', mutation)
    },
    async createConvocation(input: DocumentConvocationWrite, mutation) {
      return saveDictionaryValue<DocumentConvocation>(
        convocations,
        { id: crypto.randomUUID(), ...input },
        'documents.dictionary.created',
        'convocations',
        mutation,
      )
    },
    async updateConvocation(input: DocumentConvocation, mutation) {
      return updateDictionaryValue(
        convocations,
        input,
        'convocations',
        mutation,
      )
    },
    async reorderConvocations(ids, mutation) {
      return reorderDictionary(convocations, ids, 'convocations', mutation)
    },
    async createSession(input: DocumentSessionWrite, mutation) {
      const convocation = input.convocationId
        ? convocations.get(input.convocationId)
        : null
      if (input.convocationId && !convocation) {
        return { kind: 'reference-not-found' } as const
      }
      return saveDictionaryValue<DocumentSession>(
        sessions,
        {
          id: crypto.randomUUID(),
          title: input.title,
          sortOrder: input.sortOrder,
          convocation: convocation ? { ...convocation } : null,
        },
        'documents.dictionary.created',
        'sessions',
        mutation,
      )
    },
    async updateSession(input: DocumentSessionUpdate, mutation) {
      const convocation = input.convocationId
        ? convocations.get(input.convocationId)
        : null
      if (input.convocationId && !convocation) {
        return { kind: 'reference-not-found' } as const
      }
      return updateDictionaryValue<DocumentSession>(
        sessions,
        {
          id: input.id,
          title: input.title,
          sortOrder: input.sortOrder,
          convocation: convocation ? { ...convocation } : null,
        },
        'sessions',
        mutation,
      )
    },
    async reorderSessions(ids, mutation) {
      return reorderDictionary(sessions, ids, 'sessions', mutation)
    },

    async createArchive(input: DocumentArchiveWrite, mutation) {
      const validation = validateArchive(input, null)
      if (validation) {
        return validation
      }
      const archive = archiveFromWrite(
        crypto.randomUUID(),
        input,
        null,
        mutation,
      )
      return saveArchive(archive, 'documents.archive.created', mutation)
    },
    async updateArchive(input: DocumentArchiveUpdate, mutation) {
      const current = archives.get(input.id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.state !== 'draft') {
        return { kind: 'invalid-state' }
      }
      const validation = validateArchive(input, current)
      if (validation) {
        return validation
      }
      return saveArchive(
        archiveFromWrite(input.id, input, current, mutation),
        'documents.archive.updated',
        mutation,
      )
    },
    async publishArchive(id, mutation) {
      return transitionArchive(
        id,
        ['draft'],
        'published',
        'documents.archive.published',
        mutation,
      )
    },
    async unpublishArchive(id, mutation) {
      return transitionArchive(
        id,
        ['published'],
        'draft',
        'documents.archive.unpublished',
        mutation,
      )
    },
    async archiveArchive(id, mutation) {
      return transitionArchive(
        id,
        ['draft', 'published'],
        'archived',
        'documents.archive.archived',
        mutation,
      )
    },
    async restoreArchive(id, mutation) {
      return transitionArchive(
        id,
        ['archived'],
        'draft',
        'documents.archive.restored',
        mutation,
      )
    },

    async startBulk(input, mutation): Promise<DocumentsBulkStartResult> {
      const existing = [...bulkRuns.values()].find(
        (run) => run.idempotencyKey === input.idempotencyKey,
      )
      if (existing) {
        return JSON.stringify(existing.input.documents) ===
          JSON.stringify(input.documents)
          ? { kind: 'saved', status: bulkStatus(existing) }
          : { kind: 'conflict' }
      }
      const run: StoredDocumentBulkRun = {
        id: crypto.randomUUID(),
        idempotencyKey: input.idempotencyKey,
        state: 'queued',
        input: structuredClone(input),
        rows: input.documents.map((_document, position) => ({
          position,
          state: 'waiting',
          documentId: null,
          error: null,
        })),
        actor: structuredClone(mutation.actor),
        requestId: mutation.requestId,
        createdAt: mutation.occurredAt.toISOString(),
        startedAt: null,
        completedAt: null,
      }
      await recordAudit(
        createDocumentsAdministrationAuditEvent(
          'documents.bulk.queued',
          { type: 'bulk-run', id: run.id },
          { idempotencyKey: run.idempotencyKey, total: run.rows.length },
          mutation,
        ),
      )
      bulkRuns.set(run.id, structuredClone(run))
      return { kind: 'saved', status: bulkStatus(run) }
    },
    async bulkStatus(id) {
      const run = bulkRuns.get(id)
      return run ? bulkStatus(run) : null
    },
    async processBulk(id, occurredAt): Promise<DocumentsBulkProcessResult> {
      const current = bulkRuns.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (
        current.state === 'completed' ||
        current.state === 'completed-with-errors'
      ) {
        return { kind: 'saved', status: bulkStatus(current) }
      }
      const rows: StoredDocumentBulkRun['rows'][number][] = []
      for (const row of current.rows) {
        if (row.state === 'succeeded' || row.state === 'failed') {
          rows.push(row)
          continue
        }
        const input = current.input.documents[row.position]
        if (!input) {
          rows.push({
            ...row,
            state: 'failed',
            error: 'Вхідний рядок втрачено.',
          })
          continue
        }
        const result = await this.create(input, {
          actor: current.actor,
          requestId: `bulk:${current.id}:row:${row.position}`,
          occurredAt,
        })
        rows.push(
          result.kind === 'saved'
            ? {
                ...row,
                state: 'succeeded',
                documentId: result.document.id,
                error: null,
              }
            : {
                ...row,
                state: 'failed',
                documentId: null,
                error: mutationFailureMessage(result),
              },
        )
      }
      const failed = rows.some((row) => row.state === 'failed')
      const completed: StoredDocumentBulkRun = {
        ...current,
        state: failed ? 'completed-with-errors' : 'completed',
        rows,
        startedAt: current.startedAt ?? occurredAt.toISOString(),
        completedAt: occurredAt.toISOString(),
      }
      await recordAudit(
        createDocumentsAdministrationAuditEvent(
          'documents.bulk.completed',
          { type: 'bulk-run', id: current.id },
          {
            total: rows.length,
            succeeded: rows.filter((row) => row.state === 'succeeded').length,
            failed: rows.filter((row) => row.state === 'failed').length,
          },
          {
            actor: current.actor,
            requestId: current.requestId,
            occurredAt,
          },
        ),
      )
      bulkRuns.set(id, structuredClone(completed))
      return { kind: 'saved', status: bulkStatus(completed) }
    },

    async create(input: DocumentWrite, mutation) {
      const validation = validateWrite(input, null)
      if (validation) {
        return validation
      }
      const id = crypto.randomUUID()
      if (input.relatedDocumentIds.includes(id)) {
        return { kind: 'reference-not-found' }
      }
      return saveRecord(
        null,
        recordFromWrite(id, input, null, mutation),
        'documents.document.created',
        mutation,
      )
    },

    async update(input: DocumentUpdate, mutation) {
      const current = documents.get(input.id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.state !== 'draft') {
        return { kind: 'invalid-state' }
      }
      const validation = validateWrite(input, current)
      if (validation) {
        return validation
      }
      return saveRecord(
        current,
        recordFromWrite(input.id, input, current, mutation),
        'documents.document.updated',
        mutation,
      )
    },

    async publish(id, mutation) {
      return transition(
        id,
        ['draft'],
        'published',
        'documents.document.published',
        mutation,
      )
    },

    async unpublish(id, mutation) {
      return transition(
        id,
        ['published'],
        'draft',
        'documents.document.unpublished',
        mutation,
      )
    },

    async archive(id, mutation) {
      return transition(
        id,
        ['draft', 'published'],
        'archived',
        'documents.document.archived',
        mutation,
      )
    },

    async restore(id, mutation) {
      return transition(
        id,
        ['archived'],
        'draft',
        'documents.document.restored',
        mutation,
      )
    },

    async remove(id, mutation) {
      const current = documents.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (!isRemovable(current)) {
        return { kind: 'invalid-state' }
      }
      const detail = adminDetail(current)
      await recordAudit(
        createDocumentsAuditEvent(
          'documents.document.removed',
          detail,
          detail,
          mutation,
        ),
      )
      documents.delete(id)
      return { kind: 'removed', id }
    },

    listAuditEvents() {
      return auditEvents.map((event) => structuredClone(event))
    },
  }
}
