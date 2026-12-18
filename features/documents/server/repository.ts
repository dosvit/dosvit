import type {
  DocumentAdminDetail,
  DocumentAdminList,
  DocumentAdminListInput,
  DocumentAdminReferences,
  DocumentAdminStatistics,
  DocumentArchiveDetail,
  DocumentArchiveDirectory,
  DocumentArchiveFile,
  DocumentArchiveSummary,
  DocumentArchiveUpdate,
  DocumentArchiveWrite,
  DocumentBulkStartInput,
  DocumentBulkStatus,
  DocumentBusinessStatus,
  DocumentBusinessStatusWrite,
  DocumentCategory,
  DocumentCategoryWrite,
  DocumentConvocation,
  DocumentConvocationWrite,
  DocumentFacets,
  DocumentFileDownloadInput,
  DocumentFileRelationWrite,
  DocumentKeyword,
  DocumentKeywordWrite,
  DocumentLifecycleState,
  DocumentList,
  DocumentOverview,
  DocumentPublicDetail,
  DocumentPublicListInput,
  DocumentReference,
  DocumentSession,
  DocumentSessionUpdate,
  DocumentSessionWrite,
  DocumentStoredObject,
  DocumentTag,
  DocumentTagWrite,
  DocumentType,
  DocumentTypeWrite,
  DocumentUpdate,
  DocumentWrite,
} from '@dosvit/contracts/documents'

export type StoredDocumentRecord = {
  readonly id: string
  readonly number: string | null
  readonly title: string
  readonly state: DocumentLifecycleState
  readonly typeId: string
  readonly businessStatusId: string
  readonly categoryId: string | null
  readonly tagIds: readonly string[]
  readonly keywordIds: readonly string[]
  readonly sessionId: string | null
  readonly convocationId: string | null
  readonly responsibleUnitId: string | null
  readonly publicationDate: string
  readonly acceptedOn: string | null
  readonly expiresOn: string | null
  readonly files: readonly StoredDocumentFileRelation[]
  /**
   * A relation is directed. IDs here are outbound targets for this document.
   */
  readonly relatedDocumentIds: readonly string[]
  readonly createdAt: string
  readonly updatedAt: string
  readonly archivedAt: string | null
}

export type StoredDocumentFileRelation = DocumentFileRelationWrite & {
  readonly id: string
  readonly createdAt: string
  readonly updatedAt: string
}

export type StoredDocumentArchive = {
  readonly id: string
  readonly slug: string
  readonly title: string
  readonly year: number | null
  readonly state: DocumentLifecycleState
  readonly sortOrder: number
  readonly directories: readonly DocumentArchiveDirectory[]
  readonly files: readonly DocumentArchiveFileSeed[]
  readonly createdAt: string
  readonly updatedAt: string
  readonly archivedAt: string | null
}

export type DocumentArchiveFileSeed = Omit<DocumentArchiveFile, 'object'> & {
  readonly objectId: string | null
}

export type StoredObjectSeed = DocumentStoredObject & {
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly objectKey: string
  readonly createdAt: string
  readonly readyAt: string | null
  readonly retiredAt: string | null
  readonly deletedAt: string | null
}

export type DocumentsRepositorySeed = {
  readonly municipalityId: string
  readonly types: readonly DocumentType[]
  readonly businessStatuses: readonly DocumentBusinessStatus[]
  readonly categories: readonly DocumentCategory[]
  readonly tags: readonly DocumentTag[]
  readonly keywords: readonly DocumentKeyword[]
  readonly convocations: readonly DocumentConvocation[]
  readonly sessions: readonly DocumentSession[]
  readonly responsibleUnitIds: readonly string[]
  readonly storedObjects: readonly StoredObjectSeed[]
  readonly documents: readonly StoredDocumentRecord[]
  readonly archives: readonly StoredDocumentArchive[]
  readonly bulkRuns?: readonly StoredDocumentBulkRun[]
}

export type StoredDocumentBulkRun = {
  readonly id: string
  readonly idempotencyKey: string
  readonly state: DocumentBulkStatus['state']
  readonly input: DocumentBulkStartInput
  readonly rows: readonly {
    readonly position: number
    readonly state: DocumentBulkStatus['rows'][number]['state']
    readonly documentId: string | null
    readonly error: string | null
  }[]
  readonly actor: DocumentsMutation['actor']
  readonly requestId: string
  readonly createdAt: string
  readonly startedAt: string | null
  readonly completedAt: string | null
}

export type DocumentsMutation = {
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type DocumentsPublicFileDescriptor = {
  readonly source: DocumentFileDownloadInput['source']
  readonly relationId: string
  readonly objectId: string
  readonly objectKey: string
  readonly originalName: string
  readonly mediaType: string
  readonly sizeBytes: number
}

export type DocumentsAuditJsonValue =
  | boolean
  | number
  | string
  | null
  | { readonly [key: string]: DocumentsAuditJsonValue }
  | readonly DocumentsAuditJsonValue[]

export type DocumentsAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'documents'
  readonly action:
    | 'documents.document.created'
    | 'documents.document.updated'
    | 'documents.document.published'
    | 'documents.document.unpublished'
    | 'documents.document.archived'
    | 'documents.document.restored'
    | 'documents.document.removed'
    | 'documents.archive.created'
    | 'documents.archive.updated'
    | 'documents.archive.published'
    | 'documents.archive.unpublished'
    | 'documents.archive.archived'
    | 'documents.archive.restored'
    | 'documents.dictionary.created'
    | 'documents.dictionary.updated'
    | 'documents.dictionary.reordered'
    | 'documents.bulk.queued'
    | 'documents.bulk.completed'
  readonly target: {
    readonly type: 'document' | 'archive' | 'dictionary' | 'bulk-run'
    readonly id: string
  }
  readonly details: DocumentsAuditJsonValue
  readonly occurredAt: Date
}

export type DocumentsAuditWriter = {
  readonly append: (event: DocumentsAuditEvent) => Promise<unknown>
}

export type DocumentsMutationResult =
  | { readonly kind: 'saved'; readonly document: DocumentAdminDetail }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'reference-not-found' }
  | { readonly kind: 'inactive-reference' }
  | { readonly kind: 'file-not-ready' }
  | { readonly kind: 'nested-id-conflict' }
  | { readonly kind: 'governance-conflict' }
  | { readonly kind: 'invalid-state' }

export type DocumentsRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'invalid-state' }

export type DocumentsArchiveMutationResult =
  | { readonly kind: 'saved'; readonly archive: DocumentArchiveDetail }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'file-not-ready' }
  | { readonly kind: 'nested-id-conflict' }
  | { readonly kind: 'invalid-state' }

export type DocumentsDictionaryMutationResult<Value> =
  | { readonly kind: 'saved'; readonly value: Value }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'reference-not-found' }

export type DocumentsDictionaryReorderResult<Value> =
  | { readonly kind: 'saved'; readonly values: readonly Value[] }
  | { readonly kind: 'not-found' }

export type DocumentsBulkStartResult =
  | { readonly kind: 'saved'; readonly status: DocumentBulkStatus }
  | { readonly kind: 'conflict' }

export type DocumentsBulkProcessResult =
  | { readonly kind: 'saved'; readonly status: DocumentBulkStatus }
  | { readonly kind: 'not-found' }

export type DocumentsRepository = {
  overview(): Promise<DocumentOverview>
  listPublic(query: DocumentPublicListInput): Promise<DocumentList>
  findPublic(id: string): Promise<DocumentPublicDetail | null>
  publicFacets(): Promise<DocumentFacets>
  listPublicArchives(): Promise<DocumentArchiveSummary[]>
  findPublicArchive(
    slug: string,
    page: number,
    pageSize: number,
    search?: string,
  ): Promise<DocumentArchiveDetail | null>
  findPublicFileForDownload(
    input: DocumentFileDownloadInput,
  ): Promise<DocumentsPublicFileDescriptor | null>
  resolvePublicReferences(ids: readonly string[]): Promise<DocumentReference[]>
  resolveAdminReferences(ids: readonly string[]): Promise<DocumentReference[]>
  searchAdminReferences(
    search: string,
    limit: number,
  ): Promise<DocumentReference[]>
  adminReferences(): Promise<DocumentAdminReferences>
  listAdmin(query: DocumentAdminListInput): Promise<DocumentAdminList>
  findAdmin(id: string): Promise<DocumentAdminDetail | null>
  listAdminArchives(): Promise<DocumentArchiveSummary[]>
  findAdminArchive(
    slug: string,
    page: number,
    pageSize: number,
    search?: string,
  ): Promise<DocumentArchiveDetail | null>
  statistics(): Promise<DocumentAdminStatistics>
  createType(
    input: DocumentTypeWrite,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentType>>
  updateType(
    input: DocumentType,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentType>>
  setTypeActive(
    id: string,
    isActive: boolean,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentType>>
  reorderTypes(
    ids: readonly string[],
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryReorderResult<DocumentType>>
  createBusinessStatus(
    input: DocumentBusinessStatusWrite,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentBusinessStatus>>
  updateBusinessStatus(
    input: DocumentBusinessStatus,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentBusinessStatus>>
  setBusinessStatusActive(
    id: string,
    isActive: boolean,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentBusinessStatus>>
  createCategory(
    input: DocumentCategoryWrite,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentCategory>>
  updateCategory(
    input: DocumentCategory,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentCategory>>
  setCategoryActive(
    id: string,
    isActive: boolean,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentCategory>>
  reorderCategories(
    ids: readonly string[],
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryReorderResult<DocumentCategory>>
  createTag(
    input: DocumentTagWrite,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentTag>>
  updateTag(
    input: DocumentTag,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentTag>>
  setTagActive(
    id: string,
    isActive: boolean,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentTag>>
  createKeyword(
    input: DocumentKeywordWrite,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentKeyword>>
  updateKeyword(
    input: DocumentKeyword,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentKeyword>>
  createConvocation(
    input: DocumentConvocationWrite,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentConvocation>>
  updateConvocation(
    input: DocumentConvocation,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentConvocation>>
  reorderConvocations(
    ids: readonly string[],
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryReorderResult<DocumentConvocation>>
  createSession(
    input: DocumentSessionWrite,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentSession>>
  updateSession(
    input: DocumentSessionUpdate,
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryMutationResult<DocumentSession>>
  reorderSessions(
    ids: readonly string[],
    mutation: DocumentsMutation,
  ): Promise<DocumentsDictionaryReorderResult<DocumentSession>>
  createArchive(
    input: DocumentArchiveWrite,
    mutation: DocumentsMutation,
  ): Promise<DocumentsArchiveMutationResult>
  updateArchive(
    input: DocumentArchiveUpdate,
    mutation: DocumentsMutation,
  ): Promise<DocumentsArchiveMutationResult>
  publishArchive(
    id: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsArchiveMutationResult>
  unpublishArchive(
    id: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsArchiveMutationResult>
  archiveArchive(
    id: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsArchiveMutationResult>
  restoreArchive(
    id: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsArchiveMutationResult>
  startBulk(
    input: DocumentBulkStartInput,
    mutation: DocumentsMutation,
  ): Promise<DocumentsBulkStartResult>
  bulkStatus(id: string): Promise<DocumentBulkStatus | null>
  processBulk(id: string, occurredAt: Date): Promise<DocumentsBulkProcessResult>
  create(
    input: DocumentWrite,
    mutation: DocumentsMutation,
  ): Promise<DocumentsMutationResult>
  update(
    input: DocumentUpdate,
    mutation: DocumentsMutation,
  ): Promise<DocumentsMutationResult>
  publish(
    id: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsMutationResult>
  unpublish(
    id: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsMutationResult>
  archive(
    id: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsMutationResult>
  restore(
    id: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsMutationResult>
  remove(
    id: string,
    mutation: DocumentsMutation,
  ): Promise<DocumentsRemoveResult>
}

export type InMemoryDocumentsRepository = DocumentsRepository & {
  readonly listAuditEvents: () => readonly DocumentsAuditEvent[]
}

export const createDocumentsAuditEvent = (
  action: DocumentsAuditEvent['action'],
  previous: DocumentAdminDetail | null,
  document: DocumentAdminDetail,
  mutation: DocumentsMutation,
): DocumentsAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'documents',
  action,
  target: {
    type: 'document',
    id: document.id,
  },
  details: {
    previousState: previous?.state ?? null,
    state: document.state,
    number: document.number,
    title: document.title,
    mainObjectId:
      document.files.find((file) => file.role === 'main')?.object?.id ?? null,
    fileRelationIds: document.files.map((file) => file.id),
    relatedDocumentIds: document.related.map((related) => related.id),
  },
  occurredAt: mutation.occurredAt,
})

export const createDocumentsAdministrationAuditEvent = (
  action: DocumentsAuditEvent['action'],
  target: DocumentsAuditEvent['target'],
  details: Readonly<Record<string, DocumentsAuditJsonValue>>,
  mutation: DocumentsMutation,
): DocumentsAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'documents',
  action,
  target,
  details,
  occurredAt: mutation.occurredAt,
})
