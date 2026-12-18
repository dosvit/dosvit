import type { DocumentReference } from '@dosvit/contracts/documents'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import type {
  SurveyAboutAdmin,
  SurveyAboutPublic,
  SurveyAdminDetail,
  SurveyAdminList,
  SurveyAdminListInput,
  SurveyAttachment,
  SurveyCategory,
  SurveyCategoryWrite,
  SurveyCommentCreate,
  SurveyCommentTarget,
  SurveyCreate,
  SurveyLifecycle,
  SurveyPublicDetail,
  SurveyPublicList,
  SurveyPublicListInput,
  SurveyQuestion,
  SurveyReaction,
  SurveyReactionResult,
  SurveyReactionTarget,
  SurveyResults,
  SurveySubmission,
  SurveySubmissionCreate,
  SurveySubmissionState,
  SurveyVisibility,
  surveyContract,
} from '@dosvit/contracts/survey'
import type {
  InferContractRouterInputs,
  InferContractRouterOutputs,
} from '@orpc/contract'

type SurveyContractInputs = InferContractRouterInputs<typeof surveyContract>
type SurveyContractOutputs = InferContractRouterOutputs<typeof surveyContract>

export type SurveyOverview = SurveyContractOutputs['public']['overview']
export type SurveyAdminReferences = SurveyContractOutputs['admin']['references']
export type SurveyCommentList =
  SurveyContractOutputs['public']['comments']['list']
export type SurveyCreatedComment =
  SurveyContractOutputs['member']['comments']['create']
export type SurveyAdminComment =
  SurveyContractOutputs['admin']['comments']['moderate']
export type SurveyAdminCommentList =
  SurveyContractOutputs['admin']['comments']['list']
export type SurveyAdminReactionList =
  SurveyContractOutputs['admin']['comments']['reactions']
export type SurveyAdminSubmissionList =
  SurveyContractOutputs['admin']['results']['submissions']
export type SurveyAdminTextAnswerList =
  SurveyContractOutputs['admin']['results']['textAnswers']

export type SurveyAdminCommentListInput =
  SurveyContractInputs['admin']['comments']['list']
export type SurveyPublicCommentListInput =
  SurveyContractInputs['public']['comments']['list']
export type SurveyAdminReactionListInput =
  SurveyContractInputs['admin']['comments']['reactions']
export type SurveyAdminSubmissionListInput =
  SurveyContractInputs['admin']['results']['submissions']
export type SurveyAdminTextAnswerListInput =
  SurveyContractInputs['admin']['results']['textAnswers']

export type PreparedSurveyWrite = Omit<SurveyCreate, 'description'> & {
  readonly description: TiptapDocument
  readonly descriptionHtml: string
}

export type PreparedSurveyAboutWrite = {
  readonly content: TiptapDocument
  readonly contentHtml: string
}

/** Persisted lifecycle intent; reads derive scheduled clock transitions. */
export type SurveyRecord = {
  readonly id: string
  readonly legacyId: string | null
  readonly title: string
  readonly description: TiptapDocument
  readonly descriptionHtml: string
  readonly categoryId: string
  readonly lifecycle: SurveyLifecycle
  readonly visibility: SurveyVisibility
  readonly startsAt: string | null
  readonly endsAt: string | null
  readonly commentsEnabled: boolean
  readonly collectsDemographics: boolean
  readonly questions: readonly SurveyQuestion[]
  readonly attachments: readonly SurveyAttachment[]
  readonly relatedDocumentIds: readonly string[]
  readonly revision: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly finishedAt: string | null
  readonly archivedAt: string | null
  readonly manualFinishReason: string | null
}

export type SurveySubmissionRecord = {
  readonly submission: SurveySubmission
  readonly actor: {
    readonly id: string
    readonly displayName: string
  }
}

export type SurveyCommentRecord = {
  readonly id: string
  readonly target: SurveyCommentTarget
  readonly parentId: string | null
  readonly actor: {
    readonly id: string
    readonly displayName: string
  }
  readonly message: string
  readonly moderation: 'visible' | 'hidden'
  readonly revision: number
  readonly createdAt: string
  readonly updatedAt: string
}

export type SurveyReactionRecord = {
  readonly target: SurveyReactionTarget
  readonly actor: {
    readonly id: string
    readonly displayName: string
  }
  readonly reaction: Exclude<SurveyReaction, 'none'>
  readonly createdAt: string
  readonly updatedAt: string
}

export type SurveyStoredObjectSeed = {
  readonly id: string
  readonly municipalityId: string
  readonly ownerFeature: 'survey'
  readonly originalName: string
  readonly mediaType: string
  readonly sizeBytes: number
  readonly downloadUrl: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
}

export type SurveyRepositorySeed = {
  readonly municipalityId: string
  readonly about: SurveyAboutAdmin
  readonly categories: readonly SurveyCategory[]
  readonly surveys: readonly SurveyRecord[]
  readonly submissions?: readonly SurveySubmissionRecord[]
  readonly comments?: readonly SurveyCommentRecord[]
  readonly reactions?: readonly SurveyReactionRecord[]
  readonly documents?: readonly DocumentReference[]
  readonly selectableDocumentIds?: readonly string[]
  readonly publicDocumentIds?: readonly string[]
  readonly storedObjects?: readonly SurveyStoredObjectSeed[]
}

export type SurveyMutation = {
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type SurveyAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string
  }
  readonly requestId: string
  readonly featureKey: 'survey'
  readonly action:
    | 'survey.about.updated'
    | 'survey.created'
    | 'survey.draft-updated'
    | 'survey.scheduled'
    | 'survey.started'
    | 'survey.shown'
    | 'survey.hidden'
    | 'survey.finished'
    | 'survey.archived'
    | 'survey.submitted'
    | 'survey.comment.created'
    | 'survey.comment.moderated'
    | 'survey.reaction.set'
    | 'survey.reaction.removed'
    | 'survey.attachment.bound'
    | 'survey.attachment.unbound'
    | 'survey.category.created'
    | 'survey.category.updated'
    | 'survey.category.archived'
  readonly target: {
    readonly type:
      | 'about'
      | 'survey'
      | 'submission'
      | 'comment'
      | 'reaction'
      | 'attachment'
      | 'category'
    readonly id: string
  }
  readonly details: {
    readonly surveyId: string | null
    readonly previousRevision: number | null
    readonly revision: number | null
    readonly lifecycle: SurveyLifecycle | null
    readonly visibility: SurveyVisibility | null
    readonly parentId: string | null
    readonly reaction: SurveyReaction
    readonly reason: string | null
  }
  readonly occurredAt: Date
}

export type SurveyAuditWriter = {
  readonly append: (event: SurveyAuditEvent) => Promise<unknown>
}

export type SurveyMutationFailure = {
  readonly kind:
    | 'not-found'
    | 'revision-conflict'
    | 'invalid-state'
    | 'slug-conflict'
    | 'inactive-category'
    | 'reference-not-found'
    | 'object-not-ready'
    | 'attachment-conflict'
    | 'questionnaire-mismatch'
    | 'already-submitted'
    | 'demographics-required'
    | 'demographics-forbidden'
    | 'comments-disabled'
    | 'parent-target-mismatch'
    | 'reply-depth-exceeded'
    | 'target-not-public'
}

export type SurveySaveResult =
  | { readonly kind: 'saved'; readonly survey: SurveyAdminDetail }
  | SurveyMutationFailure

export type SurveyAboutSaveResult =
  | { readonly kind: 'saved'; readonly about: SurveyAboutAdmin }
  | SurveyMutationFailure

export type SurveySubmissionSaveResult =
  | { readonly kind: 'saved'; readonly submission: SurveySubmission }
  | SurveyMutationFailure

export type SurveyCommentSaveResult =
  | { readonly kind: 'saved'; readonly comment: SurveyCreatedComment }
  | SurveyMutationFailure

export type SurveyAdminCommentSaveResult =
  | { readonly kind: 'saved'; readonly comment: SurveyAdminComment }
  | SurveyMutationFailure

export type SurveyReactionSaveResult =
  | { readonly kind: 'saved'; readonly reaction: SurveyReactionResult }
  | SurveyMutationFailure

export type SurveyCategorySaveResult =
  | { readonly kind: 'saved'; readonly category: SurveyCategory }
  | SurveyMutationFailure

export type SurveyRepository = {
  getPublicAbout(): Promise<SurveyAboutPublic>
  overview(now: Date): Promise<SurveyOverview>
  listPublic(input: SurveyPublicListInput, now: Date): Promise<SurveyPublicList>
  findPublic(id: string, now: Date): Promise<SurveyPublicDetail | null>
  publicResults(id: string, now: Date): Promise<SurveyResults | null>
  listPublicComments(
    input: SurveyPublicCommentListInput,
    actorId: string | null,
    now: Date,
  ): Promise<SurveyCommentList | null>
  submissionState(
    surveyId: string,
    actorId: string,
    now: Date,
  ): Promise<SurveySubmissionState | null>
  submit(
    input: SurveySubmissionCreate,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySubmissionSaveResult>
  memberResults(
    surveyId: string,
    actorId: string,
    now: Date,
  ): Promise<SurveyResults | null>
  createComment(
    input: SurveyCommentCreate,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveyCommentSaveResult>
  setReaction(
    target: SurveyReactionTarget,
    reaction: Exclude<SurveyReaction, 'none'>,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveyReactionSaveResult>
  removeReaction(
    target: SurveyReactionTarget,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveyReactionSaveResult>
  adminReferences(): Promise<SurveyAdminReferences>
  getAdminAbout(): Promise<SurveyAboutAdmin>
  updateAbout(
    expectedRevision: number,
    input: PreparedSurveyAboutWrite,
    mutation: SurveyMutation,
  ): Promise<SurveyAboutSaveResult>
  listAdmin(input: SurveyAdminListInput, now: Date): Promise<SurveyAdminList>
  findAdmin(id: string, now: Date): Promise<SurveyAdminDetail | null>
  createSurvey(
    input: PreparedSurveyWrite,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySaveResult>
  updateDraft(
    id: string,
    expectedRevision: number,
    input: PreparedSurveyWrite,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySaveResult>
  schedule(
    id: string,
    expectedRevision: number,
    startsAt: string,
    endsAt: string,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySaveResult>
  startNow(
    id: string,
    expectedRevision: number,
    endsAt: string,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySaveResult>
  changeVisibility(
    id: string,
    expectedRevision: number,
    visibility: SurveyVisibility,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySaveResult>
  finishNow(
    id: string,
    expectedRevision: number,
    reason: string,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySaveResult>
  archive(
    id: string,
    expectedRevision: number,
    reason: string | null,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySaveResult>
  adminResults(id: string, now: Date): Promise<SurveyResults | null>
  listAdminSubmissions(
    input: SurveyAdminSubmissionListInput,
  ): Promise<SurveyAdminSubmissionList | null>
  listAdminTextAnswers(
    input: SurveyAdminTextAnswerListInput,
  ): Promise<SurveyAdminTextAnswerList | null>
  listAdminComments(
    input: SurveyAdminCommentListInput,
    now: Date,
  ): Promise<SurveyAdminCommentList | null>
  moderateComment(
    commentId: string,
    expectedRevision: number,
    moderation: 'visible' | 'hidden',
    mutation: SurveyMutation,
  ): Promise<SurveyAdminCommentSaveResult>
  listAdminReactions(
    input: SurveyAdminReactionListInput,
  ): Promise<SurveyAdminReactionList | null>
  bindAttachment(
    surveyId: string,
    objectId: string,
    title: string | null,
    position: number,
    expectedRevision: number,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySaveResult>
  unbindAttachment(
    surveyId: string,
    attachmentId: string,
    expectedRevision: number,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySaveResult>
  listCategories(includeInactive: boolean): Promise<SurveyCategory[]>
  createCategory(
    input: SurveyCategoryWrite,
    mutation: SurveyMutation,
  ): Promise<SurveyCategorySaveResult>
  updateCategory(
    id: string,
    expectedRevision: number,
    input: SurveyCategoryWrite,
    mutation: SurveyMutation,
  ): Promise<SurveyCategorySaveResult>
  archiveCategory(
    id: string,
    expectedRevision: number,
    mutation: SurveyMutation,
  ): Promise<SurveyCategorySaveResult>
}

export type InMemorySurveyRepository = SurveyRepository & {
  readonly listAuditEvents: () => readonly SurveyAuditEvent[]
  readonly snapshot: () => SurveyRepositorySeed
}

export const deriveSurveyLifecycle = (
  survey: Pick<SurveyRecord, 'lifecycle' | 'startsAt' | 'endsAt'>,
  now: Date,
): SurveyLifecycle => {
  if (
    survey.lifecycle === 'draft' ||
    survey.lifecycle === 'finished' ||
    survey.lifecycle === 'archived'
  ) {
    return survey.lifecycle
  }
  if (survey.startsAt === null || now.getTime() < Date.parse(survey.startsAt)) {
    return 'scheduled'
  }
  if (survey.endsAt !== null && now.getTime() >= Date.parse(survey.endsAt)) {
    return 'finished'
  }
  return 'active'
}
