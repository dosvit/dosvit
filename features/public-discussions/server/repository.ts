import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type {
  PublicDiscussionActAdminDetail,
  PublicDiscussionActCreate,
  PublicDiscussionActDetail,
  PublicDiscussionActList,
  PublicDiscussionActListInput,
  PublicDiscussionActType,
  PublicDiscussionAddress,
  PublicDiscussionAdminActList,
  PublicDiscussionAdminActListInput,
  PublicDiscussionAdminReferences,
  PublicDiscussionCategory,
  PublicDiscussionComment,
  PublicDiscussionCommentCreate,
  PublicDiscussionCommentList,
  PublicDiscussionCommentListInput,
  PublicDiscussionCommentTarget,
  PublicDiscussionConsultationAdminDetail,
  PublicDiscussionConsultationCreate,
  PublicDiscussionConsultationDetail,
  PublicDiscussionConsultationList,
  PublicDiscussionConsultationListInput,
  PublicDiscussionLifecycle,
  PublicDiscussionModerationList,
  PublicDiscussionModerationListInput,
  PublicDiscussionOverview,
  PublicDiscussionReaction,
  PublicDiscussionReactionResult,
  PublicDiscussionReactionTarget,
  PublicDiscussionReferenceWrite,
  PublicDiscussionSettings,
  PublicDiscussionTag,
  PublicDiscussionVisibility,
} from '@dosvit/contracts/public-discussions'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'

export type PublicDiscussionDictionaryKind = 'category' | 'type' | 'tag'

export type PublicDiscussionDictionary =
  | PublicDiscussionCategory
  | PublicDiscussionActType
  | PublicDiscussionTag

export type PublicDiscussionDictionaryWrite = {
  readonly name: string
  readonly color: string | null
}

export type PreparedPublicDiscussionSettingsWrite = {
  readonly about: TiptapManagedDocument
}

export type PreparedPublicDiscussionSectionWrite = {
  readonly id?: string | undefined
  readonly anchorKey: string
  readonly title: string | null
  readonly content: TiptapManagedDocument
  readonly position: number
}

export type PreparedPublicDiscussionActWrite = Omit<
  PublicDiscussionActCreate,
  'intro' | 'sections'
> & {
  readonly intro: TiptapManagedDocument
  readonly sections: readonly PreparedPublicDiscussionSectionWrite[]
}

export type PreparedPublicDiscussionConsultationWrite = Omit<
  PublicDiscussionConsultationCreate,
  'description'
> & {
  readonly description: TiptapManagedDocument
}

export type PublicDiscussionSectionRecord = {
  readonly id: string
  readonly anchorKey: string
  readonly title: string | null
  readonly content: TiptapManagedDocument
  readonly contentHtml: string
  readonly position: number
}

/** Lifecycle is persisted as editorial intent; reads derive timed states. */
export type PublicDiscussionActRecord = {
  readonly id: string
  readonly legacyId: string | null
  readonly title: string
  readonly lifecycle: PublicDiscussionLifecycle
  readonly visibility: PublicDiscussionVisibility
  readonly intro: TiptapManagedDocument
  readonly introHtml: string
  readonly categoryId: string
  readonly typeId: string
  readonly tagIds: readonly string[]
  readonly author: PublicDiscussionReferenceWrite
  readonly initiator: PublicDiscussionReferenceWrite
  readonly opensAt: string
  readonly closesAt: string
  readonly sections: readonly PublicDiscussionSectionRecord[]
  readonly relatedDocumentIds: readonly string[]
  readonly revision: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly archivedAt: string | null
  readonly closedAt: string | null
  readonly closeReason: string | null
}

export type PublicDiscussionConsultationRecord = {
  readonly id: string
  readonly legacyId: string | null
  readonly title: string
  readonly description: TiptapManagedDocument
  readonly descriptionHtml: string
  readonly startsAt: string
  readonly visibility: PublicDiscussionVisibility
  readonly initiator: PublicDiscussionReferenceWrite | null
  readonly address: PublicDiscussionAddress
  readonly addressNote: string | null
  readonly actIds: readonly string[]
  readonly revision: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly archivedAt: string | null
}

export type PublicDiscussionCommentRecord = {
  readonly id: string
  readonly target: PublicDiscussionCommentTarget
  readonly parentId: string | null
  readonly actor: {
    readonly id: string
    readonly displayName: string
  }
  readonly message: string
  readonly moderation: 'visible' | 'hidden'
  readonly createdAt: string
  readonly updatedAt: string
}

export type PublicDiscussionReactionRecord = {
  readonly target: PublicDiscussionReactionTarget
  readonly actorId: string
  readonly reaction: Exclude<PublicDiscussionReaction, 'none'>
}

export type PublicDiscussionStoredObjectSeed = {
  readonly id: string
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
  readonly mediaType: string
  readonly imageUrl: string | null
}

export type PublicDiscussionsRepositorySeed = {
  readonly municipalityId: string
  readonly settings?: PublicDiscussionSettings
  readonly categories?: readonly PublicDiscussionCategory[]
  readonly types?: readonly PublicDiscussionActType[]
  readonly tags?: readonly PublicDiscussionTag[]
  readonly acts?: readonly PublicDiscussionActRecord[]
  readonly consultations?: readonly PublicDiscussionConsultationRecord[]
  readonly comments?: readonly PublicDiscussionCommentRecord[]
  readonly reactions?: readonly PublicDiscussionReactionRecord[]
  readonly storedObjects?: readonly PublicDiscussionStoredObjectSeed[]
  readonly communityStructureUnits?: readonly CommunityStructureUnitReference[]
  readonly enterprises?: readonly EnterpriseReference[]
  readonly documents?: readonly DocumentReference[]
}

export type PublicDiscussionMutation = {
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

export type PublicDiscussionAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'public-discussions'
  readonly action:
    | 'public-discussions.settings.updated'
    | 'public-discussions.act.created'
    | 'public-discussions.act.updated'
    | 'public-discussions.act.scheduled'
    | 'public-discussions.act.closed'
    | 'public-discussions.act.visibility-changed'
    | 'public-discussions.act.archived'
    | 'public-discussions.consultation.created'
    | 'public-discussions.consultation.updated'
    | 'public-discussions.consultation.archived'
    | 'public-discussions.comment.created'
    | 'public-discussions.comment.moderated'
    | 'public-discussions.reaction.set'
    | 'public-discussions.reaction.changed'
    | 'public-discussions.reaction.removed'
    | 'public-discussions.dictionary.created'
    | 'public-discussions.dictionary.updated'
    | 'public-discussions.dictionary.deactivated'
    | 'public-discussions.dictionary.reactivated'
  readonly target: {
    readonly type:
      | 'settings'
      | 'act'
      | 'consultation'
      | 'comment'
      | 'reaction'
      | PublicDiscussionDictionaryKind
    readonly id: string
  }
  readonly details: {
    readonly previousRevision: number | null
    readonly revision: number | null
    readonly lifecycle: PublicDiscussionLifecycle | null
    readonly visibility: PublicDiscussionVisibility | null
    readonly parentId: string | null
    readonly reaction: PublicDiscussionReaction
    readonly previousReaction: PublicDiscussionReaction
    readonly reason: string | null
  }
  readonly occurredAt: Date
}

export type PublicDiscussionAuditWriter = {
  readonly append: (event: PublicDiscussionAuditEvent) => Promise<unknown>
}

type MutationFailureKind =
  | 'not-found'
  | 'revision-conflict'
  | 'invalid-state'
  | 'name-conflict'
  | 'reference-not-found'
  | 'inactive-reference'
  | 'nested-id-conflict'
  | 'in-use'
  | 'parent-target-mismatch'
  | 'reply-depth-exceeded'
  | 'target-not-open'
  | 'object-not-ready'

export type PublicDiscussionMutationFailure = {
  readonly kind: MutationFailureKind
}

export type PublicDiscussionActMutationResult =
  | { readonly kind: 'saved'; readonly act: PublicDiscussionActAdminDetail }
  | PublicDiscussionMutationFailure

export type PublicDiscussionConsultationMutationResult =
  | {
      readonly kind: 'saved'
      readonly consultation: PublicDiscussionConsultationAdminDetail
    }
  | PublicDiscussionMutationFailure

export type PublicDiscussionCommentMutationResult =
  | { readonly kind: 'saved'; readonly comment: PublicDiscussionComment }
  | PublicDiscussionMutationFailure

export type PublicDiscussionReactionMutationResult =
  | {
      readonly kind: 'saved'
      readonly result: PublicDiscussionReactionResult
    }
  | PublicDiscussionMutationFailure

export type PublicDiscussionDictionaryMutationResult =
  | {
      readonly kind: 'saved'
      readonly dictionary: PublicDiscussionDictionary
    }
  | PublicDiscussionMutationFailure

export type PublicDiscussionSettingsMutationResult =
  | { readonly kind: 'saved'; readonly settings: PublicDiscussionSettings }
  | PublicDiscussionMutationFailure

export type PublicDiscussionsRepository = {
  overview(now: Date): Promise<PublicDiscussionOverview>
  listPublicActs(
    query: PublicDiscussionActListInput,
    now: Date,
  ): Promise<PublicDiscussionActList>
  findPublicAct(
    id: string,
    now: Date,
    actorId: string | null,
  ): Promise<PublicDiscussionActDetail | null>
  listPublicConsultations(
    query: PublicDiscussionConsultationListInput,
    now: Date,
  ): Promise<PublicDiscussionConsultationList>
  findPublicConsultation(
    id: string,
    now: Date,
  ): Promise<PublicDiscussionConsultationDetail | null>
  listComments(
    query: PublicDiscussionCommentListInput,
    now: Date,
    actorId: string | null,
  ): Promise<PublicDiscussionCommentList | null>
  createComment(
    input: PublicDiscussionCommentCreate,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionCommentMutationResult>
  setReaction(
    target: PublicDiscussionReactionTarget,
    reaction: Exclude<PublicDiscussionReaction, 'none'>,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionReactionMutationResult>
  removeReaction(
    target: PublicDiscussionReactionTarget,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionReactionMutationResult>
  getSettings(): Promise<PublicDiscussionSettings>
  updateSettings(
    expectedRevision: number,
    input: PreparedPublicDiscussionSettingsWrite,
    mutation: PublicDiscussionMutation,
  ): Promise<PublicDiscussionSettingsMutationResult>
  adminReferences(): Promise<PublicDiscussionAdminReferences>
  listAdminActs(
    query: PublicDiscussionAdminActListInput,
    now: Date,
  ): Promise<PublicDiscussionAdminActList>
  findAdminAct(
    id: string,
    now: Date,
    actorId: string | null,
  ): Promise<PublicDiscussionActAdminDetail | null>
  createAct(
    input: PreparedPublicDiscussionActWrite,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionActMutationResult>
  updateAct(
    id: string,
    expectedRevision: number,
    input: PreparedPublicDiscussionActWrite,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionActMutationResult>
  scheduleAct(
    id: string,
    expectedRevision: number,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionActMutationResult>
  closeAct(
    id: string,
    expectedRevision: number,
    reason: string | null,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionActMutationResult>
  changeActVisibility(
    id: string,
    expectedRevision: number,
    visibility: PublicDiscussionVisibility,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionActMutationResult>
  archiveAct(
    id: string,
    expectedRevision: number,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionActMutationResult>
  listAdminConsultations(
    query: PublicDiscussionConsultationListInput,
    now: Date,
  ): Promise<PublicDiscussionConsultationList>
  listAdminComments(
    query: PublicDiscussionModerationListInput,
  ): Promise<PublicDiscussionModerationList>
  findAdminConsultation(
    id: string,
    now: Date,
  ): Promise<PublicDiscussionConsultationAdminDetail | null>
  createConsultation(
    input: PreparedPublicDiscussionConsultationWrite,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionConsultationMutationResult>
  updateConsultation(
    id: string,
    expectedRevision: number,
    input: PreparedPublicDiscussionConsultationWrite,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionConsultationMutationResult>
  archiveConsultation(
    id: string,
    expectedRevision: number,
    mutation: PublicDiscussionMutation,
    now: Date,
  ): Promise<PublicDiscussionConsultationMutationResult>
  moderateComment(
    commentId: string,
    expectedUpdatedAt: string,
    moderation: 'visible' | 'hidden',
    mutation: PublicDiscussionMutation,
  ): Promise<PublicDiscussionCommentMutationResult>
  listDictionaries(
    kind: PublicDiscussionDictionaryKind,
    includeInactive: boolean,
  ): Promise<PublicDiscussionDictionary[]>
  createDictionary(
    kind: PublicDiscussionDictionaryKind,
    input: PublicDiscussionDictionaryWrite,
    mutation: PublicDiscussionMutation,
  ): Promise<PublicDiscussionDictionaryMutationResult>
  updateDictionary(
    kind: PublicDiscussionDictionaryKind,
    id: string,
    expectedRevision: number,
    input: PublicDiscussionDictionaryWrite,
    mutation: PublicDiscussionMutation,
  ): Promise<PublicDiscussionDictionaryMutationResult>
  changeDictionaryState(
    kind: PublicDiscussionDictionaryKind,
    id: string,
    expectedRevision: number,
    isActive: boolean,
    mutation: PublicDiscussionMutation,
  ): Promise<PublicDiscussionDictionaryMutationResult>
}

export type InMemoryPublicDiscussionsRepository =
  PublicDiscussionsRepository & {
    readonly listAuditEvents: () => readonly PublicDiscussionAuditEvent[]
  }

export const derivePublicDiscussionLifecycle = (
  lifecycle: PublicDiscussionLifecycle,
  opensAt: string,
  closesAt: string,
  now: Date,
): PublicDiscussionLifecycle => {
  if (
    lifecycle === 'draft' ||
    lifecycle === 'closed' ||
    lifecycle === 'archived'
  ) {
    return lifecycle
  }
  if (now.getTime() >= Date.parse(closesAt)) {
    return 'closed'
  }
  return now.getTime() >= Date.parse(opensAt) ? 'open' : 'scheduled'
}
