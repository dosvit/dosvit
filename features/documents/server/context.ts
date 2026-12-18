import type {
  DocumentsPublicFileDescriptor,
  DocumentsRepository,
} from './repository'

export type DocumentsActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type DocumentsMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type DocumentsDownloadSigner = {
  readonly createDownloadUrl: (
    file: DocumentsPublicFileDescriptor,
    expiresInSeconds: number,
  ) => Promise<string>
}

export type DocumentsSearchAction =
  | 'create'
  | 'update'
  | 'publish'
  | 'unpublish'
  | 'archive'
  | 'restore'
  | 'remove'
  | 'dictionary'
  | 'bulk'

export type DocumentsSearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: DocumentsSearchAction
  readonly targetId: string
}

/** The API host owns delivery; transport failures cannot undo committed writes. */
export type DocumentsSearchPublisher = {
  readonly requestDocumentProjection: (
    mutation: DocumentsSearchMutation,
  ) => Promise<void>
  readonly requestDocumentsRebuild?: (
    mutation: Omit<DocumentsSearchMutation, 'targetId'> & {
      readonly targetId?: string
    },
  ) => Promise<void>
}

export type DocumentsBulkMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly runId: string
  readonly idempotencyKey: string
}

export type DocumentsBulkPublisher = {
  readonly requestBulkRun: (mutation: DocumentsBulkMutation) => Promise<void>
}

/**
 * The host binds this context to exactly one municipality database before
 * entering the feature router.
 */
export type DocumentsServerContext = {
  readonly actor: DocumentsActor | null
  readonly municipality: DocumentsMunicipality
  readonly requestId: string
  readonly now: Date
  readonly documentsRepository: DocumentsRepository
  readonly documentsDownloadSigner?: DocumentsDownloadSigner
  readonly documentsSearchPublisher?: DocumentsSearchPublisher
  readonly documentsBulkPublisher?: DocumentsBulkPublisher
}
