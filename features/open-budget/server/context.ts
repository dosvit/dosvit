import type {
  OpenBudgetAttachmentDownloadDescriptor,
  OpenBudgetRepository,
} from './repository'

export type OpenBudgetSyncPublisher = {
  readonly requestOfficialSync: (input: {
    readonly municipalityId: string
    readonly idempotencyKey: string
  }) => Promise<void>
}

export type OpenBudgetDownloadSigner = {
  readonly createDownloadUrl: (
    attachment: OpenBudgetAttachmentDownloadDescriptor,
    expiresInSeconds: number,
  ) => Promise<string>
}

export type OpenBudgetServerContext = {
  readonly municipality: {
    readonly id: string
    readonly organizationId: string | null
    readonly enabledFeatureKeys: readonly string[]
  }
  readonly actor: {
    readonly actorId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
    readonly scopes: readonly string[]
  } | null
  readonly requestId: string
  readonly now: Date
  readonly openBudgetRepository: OpenBudgetRepository
  readonly openBudgetDownloadSigner?: OpenBudgetDownloadSigner
  readonly openBudgetSyncPublisher?: OpenBudgetSyncPublisher
}
