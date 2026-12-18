import {
  type SurveyAdminDetail,
  type SurveyCategory,
  type SurveyCreate,
  type SurveyReactionResult,
  type SurveySubmission,
  surveyContract,
} from '@dosvit/contracts/survey'
import { sanitizeRichText } from '@dosvit/rich-text'
import { implement, ORPCError } from '@orpc/server'

import { surveyFeatureDefinition } from '../definition'
import type {
  SurveyDictionarySearchAction,
  SurveyRecordSearchAction,
  SurveyServerContext,
} from './context'
import type {
  PreparedSurveyWrite,
  SurveyAboutSaveResult,
  SurveyAdminCommentSaveResult,
  SurveyCategorySaveResult,
  SurveyCommentSaveResult,
  SurveyCreatedComment,
  SurveyMutation,
  SurveyMutationFailure,
  SurveyReactionSaveResult,
  SurveySaveResult,
  SurveySubmissionSaveResult,
} from './repository'

const os = implement(surveyContract).$context<SurveyServerContext>()

const featureEnabled = (context: SurveyServerContext): boolean =>
  context.municipality.enabledFeatureKeys.includes(surveyFeatureDefinition.key)

const assertPublicFeatureEnabled = (context: SurveyServerContext): void => {
  if (!featureEnabled(context)) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Survey is unavailable.',
    })
  }
}

const assertAdminFeatureEnabled = (context: SurveyServerContext): void => {
  if (!featureEnabled(context)) {
    throw new ORPCError('FEATURE_DISABLED', {
      message: 'Survey is disabled for this municipality.',
    })
  }
}

const assertMunicipalityMember = (context: SurveyServerContext): void => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  const belongsToMunicipality =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  if (!belongsToMunicipality) {
    throw new ORPCError('FORBIDDEN', {
      message: 'Municipality membership is required.',
    })
  }
}

const assertPermission = (
  context: SurveyServerContext,
  permission: string,
): void => {
  assertMunicipalityMember(context)
  if (!context.actor?.scopes.includes(permission)) {
    throw new ORPCError('FORBIDDEN', {
      message: `Permission ${permission} is required.`,
    })
  }
}

const municipalityActorId = (context: SurveyServerContext): string | null => {
  if (
    !context.actor ||
    context.municipality.organizationId === null ||
    context.actor.organizationId !== context.municipality.organizationId
  ) {
    return null
  }
  return context.actor.actorId
}

const createMutation = (context: SurveyServerContext): SurveyMutation => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  return {
    actor: {
      id: context.actor.actorId,
      municipalityId: context.municipality.id,
      subject: context.actor.subject,
      organizationId: context.actor.organizationId,
      displayName: context.actor.displayName ?? 'Учасник громади',
    },
    requestId: context.requestId,
    occurredAt: context.now,
  }
}

const requestSurveyProjection = async (
  context: SurveyServerContext,
  action: SurveyRecordSearchAction,
  targetId: string,
): Promise<void> => {
  await context.surveySearchPublisher?.requestSurveyProjection({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const requestFullRebuild = async (
  context: SurveyServerContext,
  action: SurveyDictionarySearchAction,
  targetId: string,
): Promise<void> => {
  await context.surveySearchPublisher?.requestFullRebuild({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const throwMutationFailure = (result: SurveyMutationFailure): never => {
  switch (result.kind) {
    case 'not-found':
    case 'reference-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'The Survey record or reference was not found.',
      })
    case 'target-not-public':
      throw new ORPCError('NOT_FOUND', {
        message: 'The public Survey target was not found.',
      })
    case 'revision-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'The record was changed by another request.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'The requested Survey lifecycle change is not allowed.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A Survey category with this slug already exists.',
      })
    case 'inactive-category':
      throw new ORPCError('CONFLICT', {
        message: 'An inactive Survey category cannot be selected.',
      })
    case 'object-not-ready':
      throw new ORPCError('CONFLICT', {
        message: 'The stored object is unavailable or is not ready.',
      })
    case 'attachment-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'The attachment conflicts with the Survey attachment list.',
      })
    case 'questionnaire-mismatch':
      throw new ORPCError('CONFLICT', {
        message: 'The answers do not match this Survey questionnaire.',
      })
    case 'already-submitted':
      throw new ORPCError('CONFLICT', {
        message: 'This municipality member already submitted the Survey.',
      })
    case 'demographics-required':
      throw new ORPCError('CONFLICT', {
        message: 'The Survey requires the demographic consent fields.',
      })
    case 'demographics-forbidden':
      throw new ORPCError('CONFLICT', {
        message: 'This Survey does not collect demographic fields.',
      })
    case 'comments-disabled':
      throw new ORPCError('CONFLICT', {
        message: 'Comments are disabled for this Survey.',
      })
    case 'parent-target-mismatch':
      throw new ORPCError('CONFLICT', {
        message: 'A reply must use the same Survey target as its parent.',
      })
    case 'reply-depth-exceeded':
      throw new ORPCError('CONFLICT', {
        message: 'Only one reply level is allowed.',
      })
  }
}

const returnSurvey = (result: SurveySaveResult): SurveyAdminDetail =>
  result.kind === 'saved' ? result.survey : throwMutationFailure(result)

const returnAbout = (result: SurveyAboutSaveResult) =>
  result.kind === 'saved' ? result.about : throwMutationFailure(result)

const returnSubmission = (
  result: SurveySubmissionSaveResult,
): SurveySubmission =>
  result.kind === 'saved' ? result.submission : throwMutationFailure(result)

const returnComment = (
  result: SurveyCommentSaveResult,
): SurveyCreatedComment =>
  result.kind === 'saved' ? result.comment : throwMutationFailure(result)

const returnAdminComment = (result: SurveyAdminCommentSaveResult) =>
  result.kind === 'saved' ? result.comment : throwMutationFailure(result)

const returnReaction = (
  result: SurveyReactionSaveResult,
): SurveyReactionResult =>
  result.kind === 'saved' ? result.reaction : throwMutationFailure(result)

const returnCategory = (result: SurveyCategorySaveResult): SurveyCategory =>
  result.kind === 'saved' ? result.category : throwMutationFailure(result)

const prepareSurvey = (input: SurveyCreate): PreparedSurveyWrite => {
  const description = sanitizeRichText(input.description)
  return {
    ...input,
    description: description.document,
    descriptionHtml: description.html,
  }
}

const publicOverview = os.public.overview.handler(async ({ context }) => {
  assertPublicFeatureEnabled(context)
  return context.surveyRepository.overview(context.now)
})

const publicAbout = os.public.about.handler(async ({ context }) => {
  assertPublicFeatureEnabled(context)
  return context.surveyRepository.getPublicAbout()
})

const publicSurveyList = os.public.surveys.list.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    return context.surveyRepository.listPublic(input, context.now)
  },
)

const publicSurveyGet = os.public.surveys.get.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    const survey = await context.surveyRepository.findPublic(
      input.id,
      context.now,
    )
    if (!survey) throw new ORPCError('NOT_FOUND')
    return survey
  },
)

const publicResultsGet = os.public.results.get.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    const results = await context.surveyRepository.publicResults(
      input.surveyId,
      context.now,
    )
    if (!results) throw new ORPCError('NOT_FOUND')
    return results
  },
)

const publicCommentsList = os.public.comments.list.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    const comments = await context.surveyRepository.listPublicComments(
      input,
      municipalityActorId(context),
      context.now,
    )
    if (!comments) throw new ORPCError('NOT_FOUND')
    return comments
  },
)

const memberSubmissionState = os.member.submissions.state.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    assertMunicipalityMember(context)
    const state = await context.surveyRepository.submissionState(
      input.surveyId,
      createMutation(context).actor.id,
      context.now,
    )
    if (!state) throw new ORPCError('NOT_FOUND')
    return state
  },
)

const memberSubmit = os.member.submissions.submit.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    assertMunicipalityMember(context)
    return returnSubmission(
      await context.surveyRepository.submit(
        input,
        createMutation(context),
        context.now,
      ),
    )
  },
)

const memberResultsGet = os.member.results.get.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    assertMunicipalityMember(context)
    const results = await context.surveyRepository.memberResults(
      input.surveyId,
      createMutation(context).actor.id,
      context.now,
    )
    if (!results) throw new ORPCError('NOT_FOUND')
    return results
  },
)

const memberCommentCreate = os.member.comments.create.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    assertMunicipalityMember(context)
    return returnComment(
      await context.surveyRepository.createComment(
        input,
        createMutation(context),
        context.now,
      ),
    )
  },
)

const memberReactionSet = os.member.reactions.set.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    assertMunicipalityMember(context)
    return returnReaction(
      await context.surveyRepository.setReaction(
        input.target,
        input.reaction,
        createMutation(context),
        context.now,
      ),
    )
  },
)

const memberReactionRemove = os.member.reactions.remove.handler(
  async ({ context, input }) => {
    assertPublicFeatureEnabled(context)
    assertMunicipalityMember(context)
    return returnReaction(
      await context.surveyRepository.removeReaction(
        input.target,
        createMutation(context),
        context.now,
      ),
    )
  },
)

const adminReferences = os.admin.references.handler(async ({ context }) => {
  assertAdminFeatureEnabled(context)
  assertPermission(context, surveyFeatureDefinition.permissions.read)
  return context.surveyRepository.adminReferences()
})

const adminAboutGet = os.admin.about.get.handler(async ({ context }) => {
  assertAdminFeatureEnabled(context)
  assertPermission(context, surveyFeatureDefinition.permissions.read)
  return context.surveyRepository.getAdminAbout()
})

const adminAboutUpdate = os.admin.about.update.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.write)
    const content = sanitizeRichText(input.content)
    return returnAbout(
      await context.surveyRepository.updateAbout(
        input.expectedRevision,
        { content: content.document, contentHtml: content.html },
        createMutation(context),
      ),
    )
  },
)

const adminSurveyList = os.admin.surveys.list.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.read)
    return context.surveyRepository.listAdmin(input, context.now)
  },
)

const adminSurveyGet = os.admin.surveys.get.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.read)
    const survey = await context.surveyRepository.findAdmin(
      input.id,
      context.now,
    )
    if (!survey) throw new ORPCError('NOT_FOUND')
    return survey
  },
)

const adminSurveyCreate = os.admin.surveys.create.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.write)
    const saved = returnSurvey(
      await context.surveyRepository.createSurvey(
        prepareSurvey(input),
        createMutation(context),
        context.now,
      ),
    )
    await requestSurveyProjection(context, 'create', saved.id)
    return saved
  },
)

const adminSurveyUpdateDraft = os.admin.surveys.updateDraft.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.write)
    const { id, expectedRevision, ...write } = input
    const saved = returnSurvey(
      await context.surveyRepository.updateDraft(
        id,
        expectedRevision,
        prepareSurvey(write),
        createMutation(context),
        context.now,
      ),
    )
    await requestSurveyProjection(context, 'update-draft', saved.id)
    return saved
  },
)

const adminSurveySchedule = os.admin.surveys.schedule.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.publish)
    const saved = returnSurvey(
      await context.surveyRepository.schedule(
        input.id,
        input.expectedRevision,
        input.startsAt,
        input.endsAt,
        createMutation(context),
        context.now,
      ),
    )
    await requestSurveyProjection(context, 'schedule', saved.id)
    return saved
  },
)

const adminSurveyStartNow = os.admin.surveys.startNow.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.publish)
    const saved = returnSurvey(
      await context.surveyRepository.startNow(
        input.id,
        input.expectedRevision,
        input.endsAt,
        createMutation(context),
        context.now,
      ),
    )
    await requestSurveyProjection(context, 'start', saved.id)
    return saved
  },
)

const changeAdminVisibility = async (
  context: SurveyServerContext,
  input: { readonly id: string; readonly expectedRevision: number },
  visibility: 'public' | 'hidden',
) => {
  assertAdminFeatureEnabled(context)
  assertPermission(context, surveyFeatureDefinition.permissions.publish)
  const saved = returnSurvey(
    await context.surveyRepository.changeVisibility(
      input.id,
      input.expectedRevision,
      visibility,
      createMutation(context),
      context.now,
    ),
  )
  await requestSurveyProjection(
    context,
    visibility === 'public' ? 'show' : 'hide',
    saved.id,
  )
  return saved
}

const adminSurveyShow = os.admin.surveys.show.handler(({ context, input }) =>
  changeAdminVisibility(context, input, 'public'),
)

const adminSurveyHide = os.admin.surveys.hide.handler(({ context, input }) =>
  changeAdminVisibility(context, input, 'hidden'),
)

const adminSurveyFinishNow = os.admin.surveys.finishNow.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.publish)
    const saved = returnSurvey(
      await context.surveyRepository.finishNow(
        input.id,
        input.expectedRevision,
        input.reason,
        createMutation(context),
        context.now,
      ),
    )
    await requestSurveyProjection(context, 'finish', saved.id)
    return saved
  },
)

const adminSurveyArchive = os.admin.surveys.archive.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.publish)
    const saved = returnSurvey(
      await context.surveyRepository.archive(
        input.id,
        input.expectedRevision,
        input.reason,
        createMutation(context),
        context.now,
      ),
    )
    await requestSurveyProjection(context, 'archive', saved.id)
    return saved
  },
)

const adminResultsGet = os.admin.results.get.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.read)
    const results = await context.surveyRepository.adminResults(
      input.surveyId,
      context.now,
    )
    if (!results) throw new ORPCError('NOT_FOUND')
    return results
  },
)

const adminResultSubmissions = os.admin.results.submissions.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.export)
    const submissions =
      await context.surveyRepository.listAdminSubmissions(input)
    if (!submissions) throw new ORPCError('NOT_FOUND')
    return submissions
  },
)

const adminResultTextAnswers = os.admin.results.textAnswers.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.export)
    const answers = await context.surveyRepository.listAdminTextAnswers(input)
    if (!answers) throw new ORPCError('NOT_FOUND')
    return answers
  },
)

const adminCommentsList = os.admin.comments.list.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.moderate)
    const comments = await context.surveyRepository.listAdminComments(
      input,
      context.now,
    )
    if (!comments) throw new ORPCError('NOT_FOUND')
    return comments
  },
)

const adminCommentModerate = os.admin.comments.moderate.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.moderate)
    return returnAdminComment(
      await context.surveyRepository.moderateComment(
        input.commentId,
        input.expectedRevision,
        input.moderation,
        createMutation(context),
      ),
    )
  },
)

const adminCommentReactions = os.admin.comments.reactions.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.moderate)
    const reactions = await context.surveyRepository.listAdminReactions(input)
    if (!reactions) throw new ORPCError('NOT_FOUND')
    return reactions
  },
)

const adminAttachmentBind = os.admin.attachments.bind.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.write)
    return returnSurvey(
      await context.surveyRepository.bindAttachment(
        input.surveyId,
        input.objectId,
        input.title,
        input.position,
        input.expectedRevision,
        createMutation(context),
        context.now,
      ),
    )
  },
)

const adminAttachmentUnbind = os.admin.attachments.unbind.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.write)
    return returnSurvey(
      await context.surveyRepository.unbindAttachment(
        input.surveyId,
        input.attachmentId,
        input.expectedRevision,
        createMutation(context),
        context.now,
      ),
    )
  },
)

const adminCategoriesList = os.admin.categories.list.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.read)
    return context.surveyRepository.listCategories(input.includeInactive)
  },
)

const adminCategoryCreate = os.admin.categories.create.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.dictionaries)
    const saved = returnCategory(
      await context.surveyRepository.createCategory(
        input,
        createMutation(context),
      ),
    )
    await requestFullRebuild(context, 'create-category', saved.id)
    return saved
  },
)

const adminCategoryUpdate = os.admin.categories.update.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.dictionaries)
    const { id, expectedRevision, ...write } = input
    const saved = returnCategory(
      await context.surveyRepository.updateCategory(
        id,
        expectedRevision,
        write,
        createMutation(context),
      ),
    )
    await requestFullRebuild(context, 'update-category', saved.id)
    return saved
  },
)

const adminCategoryArchive = os.admin.categories.archive.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(context, surveyFeatureDefinition.permissions.dictionaries)
    const saved = returnCategory(
      await context.surveyRepository.archiveCategory(
        input.id,
        input.expectedRevision,
        createMutation(context),
      ),
    )
    await requestFullRebuild(context, 'archive-category', saved.id)
    return saved
  },
)

export const surveyRouter = os.router({
  public: {
    overview: publicOverview,
    about: publicAbout,
    surveys: { list: publicSurveyList, get: publicSurveyGet },
    results: { get: publicResultsGet },
    comments: { list: publicCommentsList },
  },
  member: {
    submissions: { state: memberSubmissionState, submit: memberSubmit },
    results: { get: memberResultsGet },
    comments: { create: memberCommentCreate },
    reactions: { set: memberReactionSet, remove: memberReactionRemove },
  },
  admin: {
    references: adminReferences,
    about: { get: adminAboutGet, update: adminAboutUpdate },
    surveys: {
      list: adminSurveyList,
      get: adminSurveyGet,
      create: adminSurveyCreate,
      updateDraft: adminSurveyUpdateDraft,
      schedule: adminSurveySchedule,
      startNow: adminSurveyStartNow,
      show: adminSurveyShow,
      hide: adminSurveyHide,
      finishNow: adminSurveyFinishNow,
      archive: adminSurveyArchive,
    },
    results: {
      get: adminResultsGet,
      submissions: adminResultSubmissions,
      textAnswers: adminResultTextAnswers,
    },
    comments: {
      list: adminCommentsList,
      moderate: adminCommentModerate,
      reactions: adminCommentReactions,
    },
    attachments: {
      bind: adminAttachmentBind,
      unbind: adminAttachmentUnbind,
    },
    categories: {
      list: adminCategoriesList,
      create: adminCategoryCreate,
      update: adminCategoryUpdate,
      archive: adminCategoryArchive,
    },
  },
})
