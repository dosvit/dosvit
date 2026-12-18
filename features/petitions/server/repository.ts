import type {
  PetitionActiveCategory,
  PetitionAdminDetail,
  PetitionCategory,
  PetitionCreateForMember,
  PetitionCreateMine,
  PetitionMineDetail,
  PetitionPublicDetail,
  PetitionReceptionPoint,
  PetitionSettings,
} from '@dosvit/contracts/petitions'

import type {
  PetitionAdminList,
  PetitionAdminListInput,
  PetitionAdminReferences,
  PetitionAdminStatistics,
  PetitionAuditEvent,
  PetitionCategoryUpdate,
  PetitionCategoryWrite,
  PetitionDownload,
  PetitionExport,
  PetitionHelp,
  PetitionMemberListInput,
  PetitionMineSummaryList,
  PetitionNotificationDelivery,
  PetitionNotificationList,
  PetitionNotificationListInput,
  PetitionOutboxIntent,
  PetitionOverview,
  PetitionPublicListInput,
  PetitionReceptionPointUpdate,
  PetitionReceptionPointWrite,
  PetitionRecord,
  PetitionSignatureState,
  PetitionSignerList,
  PetitionSignerListInput,
  PetitionSignResult,
  PetitionSummaryList,
  PreparedPetitionAnswer,
  PreparedPetitionContent,
  PreparedPetitionHelp,
  PreparedPetitionSettings,
} from './model'

export type PetitionsMutation = {
  readonly actor: {
    readonly actorId: string
    readonly displayName: string
    readonly email: string | null
    readonly phone: string | null
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type PetitionsAuditWriter = {
  readonly append: (event: PetitionAuditEvent) => Promise<unknown>
}

export type PetitionsFailure = {
  readonly kind:
    | 'not-found'
    | 'forbidden'
    | 'revision-conflict'
    | 'invalid-state'
    | 'deadline-not-reached'
    | 'deadline-passed'
    | 'inactive-category'
    | 'profile-ineligible'
    | 'consent-conflict'
    | 'already-signed'
    | 'author-cannot-sign'
    | 'file-invalid'
    | 'reference-not-found'
    | 'dictionary-conflict'
    | 'nested-id-conflict'
    | 'body-empty'
    | 'notification-state-conflict'
    | 'export-limit'
    | 'export-unavailable'
}

export type PetitionsResult<T> =
  | { readonly kind: 'ok'; readonly value: T }
  | PetitionsFailure

/**
 * Protocol-neutral persistence boundary. A production implementation must
 * make each mutation, audit event, and outbox intent one database transaction.
 */
export type PetitionsRepository = {
  /** Immutable identity of the municipality database behind this repository. */
  readonly municipalityId: string
  listActiveCategories(): Promise<PetitionActiveCategory[]>
  overview(now: Date): Promise<PetitionOverview>
  listPublic(
    input: PetitionPublicListInput,
    now: Date,
  ): Promise<PetitionSummaryList>
  findPublic(id: string, now: Date): Promise<PetitionPublicDetail | null>
  getPublicHelp(): Promise<PetitionHelp | null>
  listMine(
    actorId: string,
    input: PetitionMemberListInput,
  ): Promise<PetitionMineSummaryList>
  listSigned(
    actorId: string,
    input: PetitionMemberListInput,
  ): Promise<PetitionSummaryList>
  findMine(
    actorId: string,
    id: string,
  ): Promise<PetitionsResult<PetitionMineDetail>>
  createMine(
    input: PreparedPetitionContent,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionMineDetail>>
  createForMember(
    memberProfileId: PetitionCreateForMember['memberProfileId'],
    input: PreparedPetitionContent,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionAdminDetail>>
  signatureState(
    petitionId: string,
    actorId: string,
    now: Date,
  ): Promise<PetitionsResult<PetitionSignatureState>>
  sign(
    petitionId: string,
    consentVersion: string,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionSignResult>>
  adminReferences(): Promise<PetitionAdminReferences>
  listAdmin(input: PetitionAdminListInput): Promise<PetitionAdminList>
  findAdmin(id: string): Promise<PetitionAdminDetail | null>
  updateContent(
    id: string,
    expectedRevision: number,
    input: PreparedPetitionContent,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionAdminDetail>>
  publish(
    id: string,
    expectedRevision: number,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionAdminDetail>>
  reject(
    id: string,
    expectedRevision: number,
    reason: string,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionAdminDetail>>
  completeCollection(
    id: string,
    expectedRevision: number,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionAdminDetail>>
  answer(
    input: PreparedPetitionAnswer,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionAdminDetail>>
  downloadPublic(
    relationId: string,
    now: Date,
  ): Promise<PetitionDownload | null>
  downloadMine(
    actorId: string,
    relationId: string,
    now: Date,
  ): Promise<PetitionsResult<PetitionDownload>>
  downloadAdmin(relationId: string, now: Date): Promise<PetitionDownload | null>
  listCategories(includeInactive: boolean): Promise<PetitionCategory[]>
  createCategory(
    input: PetitionCategoryWrite,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionCategory>>
  updateCategory(
    input: PetitionCategoryUpdate,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionCategory>>
  setCategoryActive(
    id: string,
    expectedRevision: number,
    active: boolean,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionCategory>>
  listReceptionPoints(
    includeInactive: boolean,
  ): Promise<PetitionReceptionPoint[]>
  createReceptionPoint(
    input: PetitionReceptionPointWrite,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionReceptionPoint>>
  updateReceptionPoint(
    input: PetitionReceptionPointUpdate,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionReceptionPoint>>
  setReceptionPointActive(
    id: string,
    expectedRevision: number,
    active: boolean,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionReceptionPoint>>
  getSettings(): Promise<PetitionSettings>
  updateSettings(
    expectedRevision: number,
    input: PreparedPetitionSettings,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionSettings>>
  getHelp(): Promise<PetitionHelp>
  updateHelp(
    expectedRevision: number,
    input: PreparedPetitionHelp,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionHelp>>
  listSigners(
    input: PetitionSignerListInput,
  ): Promise<PetitionsResult<PetitionSignerList>>
  exportSigners(
    petitionId: string,
    format: 'csv' | 'xlsx',
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionExport>>
  statistics(input: PetitionAdminListInput): Promise<PetitionAdminStatistics>
  listNotifications(
    input: PetitionNotificationListInput,
  ): Promise<PetitionNotificationList>
  retryNotification(
    deliveryId: string,
    mutation: PetitionsMutation,
  ): Promise<PetitionsResult<PetitionNotificationDelivery>>
}

export type InMemoryPetitionsRepository = PetitionsRepository & {
  listRetainedPetitions(): readonly PetitionRecord[]
  listAuditEvents(): readonly PetitionAuditEvent[]
  listOutboxIntents(): readonly PetitionOutboxIntent[]
  snapshot(): import('./model').PetitionsRepositorySeed
}

export type PetitionContentSource = PetitionCreateMine | PetitionCreateForMember
