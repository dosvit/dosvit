import type {
  SurveyAdminDetail,
  SurveyAdminList,
  SurveyAdminListInput,
  SurveyAnswerInput,
  SurveyAttachment,
  SurveyCategory,
  SurveyCategoryWrite,
  SurveyComment,
  SurveyCommentCreate,
  SurveyPublicCard,
  SurveyPublicDetail,
  SurveyPublicList,
  SurveyPublicListInput,
  SurveyQuestion,
  SurveyQuestionWrite,
  SurveyReaction,
  SurveyReactionResult,
  SurveyReactionTarget,
  SurveyResults,
  SurveySubmission,
  SurveySubmissionCreate,
  SurveySubmissionState,
  SurveyVisibility,
} from '@dosvit/contracts/survey'

import type {
  InMemorySurveyRepository,
  PreparedSurveyAboutWrite,
  PreparedSurveyWrite,
  SurveyAdminComment,
  SurveyAdminCommentList,
  SurveyAdminCommentListInput,
  SurveyAdminReactionList,
  SurveyAdminReactionListInput,
  SurveyAdminReferences,
  SurveyAdminSubmissionList,
  SurveyAdminSubmissionListInput,
  SurveyAdminTextAnswerList,
  SurveyAdminTextAnswerListInput,
  SurveyAuditEvent,
  SurveyCommentList,
  SurveyCommentRecord,
  SurveyCommentSaveResult,
  SurveyCreatedComment,
  SurveyMutation,
  SurveyMutationFailure,
  SurveyOverview,
  SurveyPublicCommentListInput,
  SurveyReactionRecord,
  SurveyReactionSaveResult,
  SurveyRecord,
  SurveyRepositorySeed,
  SurveySaveResult,
  SurveyStoredObjectSeed,
  SurveySubmissionRecord,
} from './repository'
import { deriveSurveyLifecycle } from './repository'

type InMemorySurveyRepositoryOptions = {
  readonly generateId?: () => string
}

const clone = <T>(value: T): T => structuredClone(value)

const normalize = (value: string): string => value.trim().toLocaleLowerCase()

const compareText = (left: string, right: string): number =>
  left.localeCompare(right, 'uk')

const percentage = (count: number, denominator: number): number =>
  denominator === 0 ? 0 : Math.round((count / denominator) * 10_000) / 100

const failure = (
  kind: SurveyMutationFailure['kind'],
): SurveyMutationFailure => ({
  kind,
})

const paginate = <T>(
  values: readonly T[],
  page: number,
  pageSize: number,
): { readonly items: T[]; readonly total: number } => {
  const start = (page - 1) * pageSize
  return {
    items: values.slice(start, start + pageSize),
    total: values.length,
  }
}

const reactionKey = (commentId: string, actorId: string): string =>
  `${commentId}:${actorId}`

const surveyAgeBands = [
  'UP_TO_18',
  '19_TO_25',
  '26_TO_40',
  '41_TO_60',
  'OVER_60',
  'UNDISCLOSED',
] as const

const surveyGenderResponses = [
  'FEMALE',
  'MALE',
  'OTHER',
  'UNDISCLOSED',
] as const

const visibleLifecycle = (
  record: SurveyRecord,
  now: Date,
): 'active' | 'finished' | null => {
  if (
    record.startsAt === null ||
    record.endsAt === null ||
    now.getTime() < Date.parse(record.startsAt)
  ) {
    return null
  }
  const lifecycle = deriveSurveyLifecycle(record, now)
  return lifecycle === 'active' || lifecycle === 'finished' ? lifecycle : null
}

class InMemorySurveyStore implements InMemorySurveyRepository {
  readonly #municipalityId: string
  readonly #generateId: () => string
  #about: SurveyRepositorySeed['about']
  readonly #categories = new Map<string, SurveyCategory>()
  readonly #surveys = new Map<string, SurveyRecord>()
  readonly #submissions = new Map<string, SurveySubmissionRecord>()
  readonly #comments = new Map<string, SurveyCommentRecord>()
  readonly #reactions = new Map<string, SurveyReactionRecord>()
  readonly #documents = new Map<
    string,
    NonNullable<SurveyRepositorySeed['documents']>[number]
  >()
  readonly #selectableDocumentIds: ReadonlySet<string>
  readonly #publicDocumentIds: ReadonlySet<string>
  readonly #storedObjects = new Map<string, SurveyStoredObjectSeed>()
  readonly #auditEvents: SurveyAuditEvent[] = []

  constructor(
    seed: SurveyRepositorySeed,
    options: InMemorySurveyRepositoryOptions,
  ) {
    this.#municipalityId = seed.municipalityId
    this.#generateId = options.generateId ?? (() => crypto.randomUUID())
    this.#about = clone(seed.about)
    for (const category of seed.categories) {
      this.#categories.set(category.id, clone(category))
    }
    for (const survey of seed.surveys) {
      this.#surveys.set(survey.id, clone(survey))
    }
    for (const submission of seed.submissions ?? []) {
      this.#submissions.set(submission.submission.id, clone(submission))
    }
    for (const comment of seed.comments ?? []) {
      this.#comments.set(comment.id, clone(comment))
    }
    for (const reaction of seed.reactions ?? []) {
      this.#reactions.set(
        reactionKey(reaction.target.commentId, reaction.actor.id),
        clone(reaction),
      )
    }
    for (const document of seed.documents ?? []) {
      this.#documents.set(document.id, clone(document))
    }
    this.#selectableDocumentIds = new Set(
      seed.selectableDocumentIds ?? this.#documents.keys(),
    )
    this.#publicDocumentIds = new Set(
      seed.publicDocumentIds ?? this.#documents.keys(),
    )
    for (const object of seed.storedObjects ?? []) {
      this.#storedObjects.set(object.id, clone(object))
    }
  }

  listAuditEvents = (): readonly SurveyAuditEvent[] => clone(this.#auditEvents)

  snapshot = (): SurveyRepositorySeed => ({
    municipalityId: this.#municipalityId,
    about: clone(this.#about),
    categories: [...this.#categories.values()].map(clone),
    surveys: [...this.#surveys.values()].map(clone),
    submissions: [...this.#submissions.values()].map(clone),
    comments: [...this.#comments.values()].map(clone),
    reactions: [...this.#reactions.values()].map(clone),
    documents: [...this.#documents.values()].map(clone),
    selectableDocumentIds: [...this.#selectableDocumentIds],
    publicDocumentIds: [...this.#publicDocumentIds],
    storedObjects: [...this.#storedObjects.values()].map(clone),
  })

  #appendAudit(
    action: SurveyAuditEvent['action'],
    target: SurveyAuditEvent['target'],
    mutation: SurveyMutation,
    details: Partial<SurveyAuditEvent['details']> = {},
  ): void {
    this.#auditEvents.push({
      actor: { kind: 'authenticated', ...mutation.actor },
      requestId: mutation.requestId,
      featureKey: 'survey',
      action,
      target,
      details: {
        surveyId: details.surveyId ?? null,
        previousRevision: details.previousRevision ?? null,
        revision: details.revision ?? null,
        lifecycle: details.lifecycle ?? null,
        visibility: details.visibility ?? null,
        parentId: details.parentId ?? null,
        reaction: details.reaction ?? 'none',
        reason: details.reason ?? null,
      },
      occurredAt: mutation.occurredAt,
    })
  }

  #category(id: string): SurveyCategory | null {
    return this.#categories.get(id) ?? null
  }

  #submissionsFor(surveyId: string): SurveySubmissionRecord[] {
    return [...this.#submissions.values()].filter(
      (record) => record.submission.surveyId === surveyId,
    )
  }

  #commentsFor(surveyId: string): SurveyCommentRecord[] {
    return [...this.#comments.values()].filter(
      (comment) => comment.target.surveyId === surveyId,
    )
  }

  #reactionCounts(commentId: string): {
    readonly likesCount: number
    readonly dislikesCount: number
  } {
    let likesCount = 0
    let dislikesCount = 0
    for (const reaction of this.#reactions.values()) {
      if (reaction.target.commentId !== commentId) {
        continue
      }
      if (reaction.reaction === 'like') {
        likesCount += 1
      } else {
        dislikesCount += 1
      }
    }
    return { likesCount, dislikesCount }
  }

  #actorReaction(commentId: string, actorId: string | null): SurveyReaction {
    if (actorId === null) {
      return 'none'
    }
    return (
      this.#reactions.get(reactionKey(commentId, actorId))?.reaction ?? 'none'
    )
  }

  #publicComment(
    record: SurveyCommentRecord,
    actorId: string | null,
  ): SurveyCreatedComment {
    const counts = this.#reactionCounts(record.id)
    return {
      id: record.id,
      target: clone(record.target),
      parentId: record.parentId,
      author: { displayName: record.actor.displayName },
      message: record.message,
      ...counts,
      reaction: this.#actorReaction(record.id, actorId),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    }
  }

  #publicCommentThread(
    record: SurveyCommentRecord,
    actorId: string | null,
  ): SurveyComment {
    return {
      ...this.#publicComment(record, actorId),
      replies: this.#commentsFor(record.target.surveyId)
        .filter(
          (reply) =>
            reply.parentId === record.id && reply.moderation === 'visible',
        )
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
        .map((reply) => this.#publicComment(reply, actorId)),
    }
  }

  #adminComment(record: SurveyCommentRecord): SurveyAdminComment {
    const counts = this.#reactionCounts(record.id)
    return {
      id: record.id,
      target: clone(record.target),
      parentId: record.parentId,
      actor: clone(record.actor),
      message: record.message,
      moderation: record.moderation,
      ...counts,
      revision: record.revision,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      replies: this.#commentsFor(record.target.surveyId)
        .filter((reply) => reply.parentId === record.id)
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
        .map((reply) => ({
          id: reply.id,
          target: clone(reply.target),
          parentId: reply.parentId,
          actor: clone(reply.actor),
          message: reply.message,
          moderation: reply.moderation,
          ...this.#reactionCounts(reply.id),
          revision: reply.revision,
          createdAt: reply.createdAt,
          updatedAt: reply.updatedAt,
        })),
    }
  }

  #adminDetail(record: SurveyRecord, now: Date): SurveyAdminDetail | null {
    const category = this.#category(record.categoryId)
    if (!category) {
      return null
    }
    const lifecycle = deriveSurveyLifecycle(record, now)
    const finishedAt =
      lifecycle === 'finished'
        ? (record.finishedAt ?? record.endsAt)
        : record.finishedAt
    return {
      id: record.id,
      legacyId: record.legacyId,
      title: record.title,
      description: clone(record.description),
      descriptionHtml: record.descriptionHtml,
      category: clone(category),
      lifecycle,
      visibility: record.visibility,
      startsAt: record.startsAt,
      endsAt: record.endsAt,
      commentsEnabled: record.commentsEnabled,
      collectsDemographics: record.collectsDemographics,
      questions: record.questions.map(clone),
      attachments: record.attachments.map(clone),
      relatedDocuments: record.relatedDocumentIds.flatMap((id) => {
        const document = this.#documents.get(id)
        return document ? [clone(document)] : []
      }),
      participantCount: this.#submissionsFor(record.id).length,
      commentsCount: this.#commentsFor(record.id).length,
      revision: record.revision,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      finishedAt,
      archivedAt: record.archivedAt,
      manualFinishReason: record.manualFinishReason,
    }
  }

  #publicCard(record: SurveyRecord, now: Date): SurveyPublicCard | null {
    const lifecycle = visibleLifecycle(record, now)
    const category = this.#category(record.categoryId)
    if (
      record.visibility !== 'public' ||
      lifecycle === null ||
      record.startsAt === null ||
      record.endsAt === null ||
      category === null
    ) {
      return null
    }
    return {
      id: record.id,
      legacyId: record.legacyId,
      title: record.title,
      category: clone(category),
      lifecycle,
      startsAt: record.startsAt,
      endsAt: record.endsAt,
      commentsEnabled: record.commentsEnabled,
      collectsDemographics: record.collectsDemographics,
      participantCount: this.#submissionsFor(record.id).length,
      commentsCount: this.#commentsFor(record.id).filter(
        (comment) => comment.moderation === 'visible',
      ).length,
      attachmentsCount: record.attachments.length,
      publicPath: `/survey/show/${record.id}`,
    }
  }

  #publicDetail(record: SurveyRecord, now: Date): SurveyPublicDetail | null {
    const card = this.#publicCard(record, now)
    if (!card) {
      return null
    }
    return {
      ...card,
      descriptionHtml: record.descriptionHtml,
      questions: record.questions.map(clone),
      attachments: record.attachments.map(clone),
      relatedDocuments: record.relatedDocumentIds.flatMap((id) => {
        if (!this.#publicDocumentIds.has(id)) return []
        const document = this.#documents.get(id)
        return document ? [clone(document)] : []
      }),
      resultsAvailable: card.lifecycle === 'finished',
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    }
  }

  #questionsFromWrite(
    surveyId: string,
    questions: readonly SurveyQuestionWrite[],
    current: readonly SurveyQuestion[] | null,
  ): SurveyQuestion[] | null {
    const currentQuestions = new Map(
      (current ?? []).map((question) => [question.id, question]),
    )
    const occupiedQuestionIds = new Set(
      [...this.#surveys.values()]
        .filter((survey) => survey.id !== surveyId)
        .flatMap((survey) => survey.questions.map((question) => question.id)),
    )
    const occupiedVariantIds = new Set(
      [...this.#surveys.values()]
        .filter((survey) => survey.id !== surveyId)
        .flatMap((survey) =>
          survey.questions.flatMap((question) =>
            question.type === 'text'
              ? []
              : question.variants.map((variant) => variant.id),
          ),
        ),
    )

    const result: SurveyQuestion[] = []
    for (const question of questions) {
      const questionId = question.id ?? this.#generateId()
      const previousQuestion = currentQuestions.get(questionId)
      if (
        occupiedQuestionIds.has(questionId) ||
        (current !== null && question.id !== undefined && !previousQuestion)
      ) {
        return null
      }
      if (question.type === 'text') {
        result.push({
          id: questionId,
          surveyId,
          type: 'text',
          title: question.title,
          position: question.position,
          maximumLength: question.maximumLength,
        })
        continue
      }

      const previousVariants = new Map(
        previousQuestion && previousQuestion.type !== 'text'
          ? previousQuestion.variants.map((variant) => [variant.id, variant])
          : [],
      )
      const variants = []
      for (const variant of question.variants) {
        const variantId = variant.id ?? this.#generateId()
        if (
          occupiedVariantIds.has(variantId) ||
          (current !== null &&
            variant.id !== undefined &&
            !previousVariants.has(variantId))
        ) {
          return null
        }
        variants.push({
          id: variantId,
          questionId,
          title: variant.title,
          position: variant.position,
        })
      }
      variants.sort(
        (left, right) =>
          left.position - right.position || left.id.localeCompare(right.id),
      )
      if (question.type === 'single') {
        result.push({
          id: questionId,
          surveyId,
          type: 'single',
          title: question.title,
          position: question.position,
          variants,
        })
      } else {
        result.push({
          id: questionId,
          surveyId,
          type: 'multiple',
          title: question.title,
          position: question.position,
          variants,
          minimumSelections: question.minimumSelections,
          maximumSelections: question.maximumSelections,
        })
      }
    }
    return result.sort(
      (left, right) =>
        left.position - right.position || left.id.localeCompare(right.id),
    )
  }

  #referencesValid(input: PreparedSurveyWrite): SurveyMutationFailure | null {
    const category = this.#category(input.categoryId)
    if (!category) {
      return failure('reference-not-found')
    }
    if (!category.isActive) {
      return failure('inactive-category')
    }
    if (
      input.relatedDocumentIds.some(
        (id) => !this.#selectableDocumentIds.has(id),
      )
    ) {
      return failure('reference-not-found')
    }
    return null
  }

  #replaceSurvey(
    previous: SurveyRecord,
    changes: Partial<SurveyRecord>,
    mutation: SurveyMutation,
  ): SurveyRecord {
    const updated = {
      ...previous,
      ...changes,
      revision: previous.revision + 1,
      updatedAt: mutation.occurredAt.toISOString(),
    }
    this.#surveys.set(updated.id, clone(updated))
    return updated
  }

  #results(record: SurveyRecord, now: Date): SurveyResults {
    const submissions = this.#submissionsFor(record.id)
    const questionResults = record.questions.map((question) => {
      const answers = submissions.flatMap((submission) =>
        submission.submission.answers.filter(
          (answer) => answer.questionId === question.id,
        ),
      )
      const common = {
        surveyId: record.id,
        questionId: question.id,
        title: question.title,
        position: question.position,
        responseCount: answers.length,
      }
      if (question.type === 'text') {
        return {
          ...common,
          type: 'text' as const,
          publishedResponseCount: answers.length,
        }
      }
      const variantCounts = new Map(
        question.variants.map((variant) => [variant.id, 0]),
      )
      for (const answer of answers) {
        if (answer.type === 'single') {
          variantCounts.set(
            answer.variant.id,
            (variantCounts.get(answer.variant.id) ?? 0) + 1,
          )
        }
        if (answer.type === 'multiple') {
          for (const variant of answer.variants) {
            variantCounts.set(
              variant.id,
              (variantCounts.get(variant.id) ?? 0) + 1,
            )
          }
        }
      }
      const variants = question.variants.map((variant) => {
        const selections = variantCounts.get(variant.id) ?? 0
        return {
          variant: clone(variant),
          selections,
          participantPercentage: percentage(selections, submissions.length),
        }
      })
      if (question.type === 'single') {
        return { ...common, type: 'single' as const, variants }
      }
      return {
        ...common,
        type: 'multiple' as const,
        selectionsCount: variants.reduce(
          (total, variant) => total + variant.selections,
          0,
        ),
        percentageDenominator: 'participants' as const,
        variants,
      }
    })

    const demographicSnapshots = submissions.flatMap((submission) =>
      submission.submission.demographics
        ? [submission.submission.demographics]
        : [],
    )
    const demographics =
      demographicSnapshots.length === 0
        ? null
        : {
            suppressed: demographicSnapshots.length < 5,
            ageBands:
              demographicSnapshots.length < 5
                ? []
                : surveyAgeBands.map((value) => ({
                    value,
                    participants: demographicSnapshots.filter(
                      (snapshot) => snapshot.ageBand === value,
                    ).length,
                  })),
            genders:
              demographicSnapshots.length < 5
                ? []
                : surveyGenderResponses.map((value) => ({
                    value,
                    participants: demographicSnapshots.filter(
                      (snapshot) => snapshot.gender === value,
                    ).length,
                  })),
          }
    return {
      surveyId: record.id,
      participantCount: submissions.length,
      generatedAt: now.toISOString(),
      questions: questionResults,
      demographics,
    }
  }

  #validateAnswers(
    record: SurveyRecord,
    input: SurveySubmissionCreate,
  ): SurveyMutationFailure | null {
    if (input.answers.length !== record.questions.length) {
      return failure('questionnaire-mismatch')
    }
    const questionById = new Map(
      record.questions.map((question) => [question.id, question]),
    )
    for (const answer of input.answers) {
      const question = questionById.get(answer.questionId)
      if (!question || answer.type !== question.type) {
        return failure('questionnaire-mismatch')
      }
      if (answer.type === 'single' && question.type === 'single') {
        if (
          !question.variants.some((variant) => variant.id === answer.variantId)
        ) {
          return failure('questionnaire-mismatch')
        }
      }
      if (answer.type === 'multiple' && question.type === 'multiple') {
        const count = answer.variantIds.length
        if (
          count < question.minimumSelections ||
          count > question.maximumSelections ||
          answer.variantIds.some(
            (id) => !question.variants.some((variant) => variant.id === id),
          )
        ) {
          return failure('questionnaire-mismatch')
        }
      }
      if (
        answer.type === 'text' &&
        question.type === 'text' &&
        answer.text.length > question.maximumLength
      ) {
        return failure('questionnaire-mismatch')
      }
    }
    if (record.collectsDemographics && input.demographics === null) {
      return failure('demographics-required')
    }
    if (!record.collectsDemographics && input.demographics !== null) {
      return failure('demographics-forbidden')
    }
    return null
  }

  #materializeAnswers(
    record: SurveyRecord,
    answers: readonly SurveyAnswerInput[],
  ): SurveySubmission['answers'] {
    const questions = new Map(
      record.questions.map((question) => [question.id, question]),
    )
    const orderedAnswers = [...answers].sort((left, right) => {
      const leftPosition = questions.get(left.questionId)?.position
      const rightPosition = questions.get(right.questionId)?.position
      if (leftPosition === undefined || rightPosition === undefined) {
        throw new Error('Validated Survey answer lost its Question ownership.')
      }
      return leftPosition - rightPosition
    })
    return orderedAnswers.map((answer) => {
      const question = questions.get(answer.questionId)
      if (!question || question.type !== answer.type) {
        throw new Error('Validated Survey answer lost its Question ownership.')
      }
      if (answer.type === 'text' && question.type === 'text') {
        return {
          id: this.#generateId(),
          type: 'text',
          questionId: answer.questionId,
          text: answer.text,
        }
      }
      if (answer.type === 'single' && question.type === 'single') {
        const variant = question.variants.find(
          (candidate) => candidate.id === answer.variantId,
        )
        if (!variant) {
          throw new Error('Validated Survey answer lost its Variant ownership.')
        }
        return {
          id: this.#generateId(),
          type: 'single',
          questionId: answer.questionId,
          variant: clone(variant),
        }
      }
      if (answer.type === 'multiple' && question.type === 'multiple') {
        return {
          id: this.#generateId(),
          type: 'multiple',
          questionId: answer.questionId,
          variants: answer.variantIds
            .map((variantId) => {
              const variant = question.variants.find(
                (candidate) => candidate.id === variantId,
              )
              if (!variant) {
                throw new Error(
                  'Validated Survey answer lost its Variant ownership.',
                )
              }
              return clone(variant)
            })
            .sort(
              (left, right) =>
                left.position - right.position ||
                left.id.localeCompare(right.id),
            ),
        }
      }
      throw new Error('Validated Survey answer type became inconsistent.')
    })
  }

  async getPublicAbout() {
    return {
      contentHtml: this.#about.contentHtml,
      updatedAt: this.#about.updatedAt,
    }
  }

  async overview(now: Date): Promise<SurveyOverview> {
    const publicCards = [...this.#surveys.values()].flatMap((survey) => {
      const card = this.#publicCard(survey, now)
      return card ? [card] : []
    })
    const latest = [...publicCards]
      .sort((left, right) => right.startsAt.localeCompare(left.startsAt))
      .slice(0, 12)
    return {
      about: await this.getPublicAbout(),
      statistics: {
        publicSurveys: publicCards.length,
        activeSurveys: publicCards.filter(
          (survey) => survey.lifecycle === 'active',
        ).length,
        finishedSurveys: publicCards.filter(
          (survey) => survey.lifecycle === 'finished',
        ).length,
        participants: publicCards.reduce(
          (total, survey) => total + survey.participantCount,
          0,
        ),
      },
      categories: [...this.#categories.values()]
        .filter((category) => category.isActive)
        .sort((left, right) => compareText(left.name, right.name))
        .map(clone),
      latest,
    }
  }

  async listPublic(
    input: SurveyPublicListInput,
    now: Date,
  ): Promise<SurveyPublicList> {
    let items = [...this.#surveys.values()].flatMap((survey) => {
      const card = this.#publicCard(survey, now)
      return card ? [card] : []
    })
    const query = normalize(input.query)
    if (query.length > 0) {
      items = items.filter((item) => normalize(item.title).includes(query))
    }
    if (input.lifecycle.length > 0) {
      items = items.filter((item) => input.lifecycle.includes(item.lifecycle))
    }
    if (input.categoryIds.length > 0) {
      items = items.filter((item) =>
        input.categoryIds.includes(item.category.id),
      )
    }
    const startsFrom = input.startsFrom
    if (startsFrom !== null) {
      items = items.filter((item) => item.startsAt >= startsFrom)
    }
    const startsTo = input.startsTo
    if (startsTo !== null) {
      items = items.filter((item) => item.startsAt <= startsTo)
    }
    items.sort((left, right) => {
      if (input.order === 'oldest') {
        return left.startsAt.localeCompare(right.startsAt)
      }
      if (input.order === 'closing-soon') {
        return left.endsAt.localeCompare(right.endsAt)
      }
      return right.startsAt.localeCompare(left.startsAt)
    })
    const page = paginate(items, input.page, input.pageSize)
    return { ...page, page: input.page, pageSize: input.pageSize }
  }

  async findPublic(id: string, now: Date) {
    const direct = this.#surveys.get(id)
    const legacyMatches = direct
      ? []
      : [...this.#surveys.values()].filter((survey) => survey.legacyId === id)
    const record =
      direct ?? (legacyMatches.length === 1 ? legacyMatches[0] : null)
    return record ? this.#publicDetail(record, now) : null
  }

  async publicResults(id: string, now: Date) {
    const record = this.#surveys.get(id)
    if (!record || this.#publicCard(record, now)?.lifecycle !== 'finished') {
      return null
    }
    return this.#results(record, now)
  }

  async listPublicComments(
    input: SurveyPublicCommentListInput,
    actorId: string | null,
    now: Date,
  ): Promise<SurveyCommentList | null> {
    const record = this.#surveys.get(input.target.surveyId)
    if (!record?.commentsEnabled || !this.#publicDetail(record, now)) {
      return null
    }
    const values = this.#commentsFor(record.id)
      .filter(
        (comment) =>
          comment.parentId === null && comment.moderation === 'visible',
      )
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map((comment) => this.#publicCommentThread(comment, actorId))
    const pageNumber = input.page ?? 1
    const pageSize = input.pageSize ?? 20
    const page = paginate(values, pageNumber, pageSize)
    return { ...page, page: pageNumber, pageSize }
  }

  async submissionState(
    surveyId: string,
    actorId: string,
    now: Date,
  ): Promise<SurveySubmissionState | null> {
    const record = this.#surveys.get(surveyId)
    const detail = record ? this.#publicDetail(record, now) : null
    if (!record || !detail) {
      return null
    }
    const existing = this.#submissionsFor(surveyId).find(
      (submission) => submission.actor.id === actorId,
    )
    if (existing) {
      return {
        state: 'submitted',
        surveyId,
        submission: clone(existing.submission),
        resultsAvailable: true,
      }
    }
    return {
      state: 'not-submitted',
      surveyId,
      canSubmit: detail.lifecycle === 'active',
      blockReason:
        detail.lifecycle === 'active' ? null : 'Опитування вже завершено.',
    }
  }

  async submit(
    input: SurveySubmissionCreate,
    mutation: SurveyMutation,
    now: Date,
  ) {
    const record = this.#surveys.get(input.surveyId)
    const detail = record ? this.#publicDetail(record, now) : null
    if (!record || !detail) {
      return failure('target-not-public')
    }
    if (detail.lifecycle !== 'active') {
      return failure('invalid-state')
    }
    if (
      this.#submissionsFor(record.id).some(
        (submission) => submission.actor.id === mutation.actor.id,
      )
    ) {
      return failure('already-submitted')
    }
    const invalid = this.#validateAnswers(record, input)
    if (invalid) {
      return invalid
    }
    const submittedAt = now.toISOString()
    const submission: SurveySubmission = {
      id: this.#generateId(),
      surveyId: record.id,
      submittedAt,
      demographics: input.demographics
        ? { ...clone(input.demographics), capturedAt: submittedAt }
        : null,
      answers: this.#materializeAnswers(record, input.answers),
    }
    this.#submissions.set(submission.id, {
      submission: clone(submission),
      actor: {
        id: mutation.actor.id,
        displayName: mutation.actor.displayName,
      },
    })
    this.#appendAudit(
      'survey.submitted',
      { type: 'submission', id: submission.id },
      mutation,
      { surveyId: record.id },
    )
    return { kind: 'saved' as const, submission: clone(submission) }
  }

  async memberResults(surveyId: string, actorId: string, now: Date) {
    const record = this.#surveys.get(surveyId)
    const detail = record ? this.#publicDetail(record, now) : null
    if (!record || !detail) {
      return null
    }
    const submitted = this.#submissionsFor(surveyId).some(
      (submission) => submission.actor.id === actorId,
    )
    if (!submitted && detail.lifecycle !== 'finished') {
      return null
    }
    return this.#results(record, now)
  }

  async createComment(
    input: SurveyCommentCreate,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveyCommentSaveResult> {
    const record = this.#surveys.get(input.target.surveyId)
    if (!record || !this.#publicDetail(record, now)) {
      return failure('target-not-public')
    }
    if (!record.commentsEnabled) {
      return failure('comments-disabled')
    }
    let parent: SurveyCommentRecord | null = null
    if (input.parentId !== null) {
      parent = this.#comments.get(input.parentId) ?? null
      if (!parent || parent.target.surveyId !== input.target.surveyId) {
        return failure('parent-target-mismatch')
      }
      if (parent.parentId !== null) {
        return failure('reply-depth-exceeded')
      }
    }
    const timestamp = now.toISOString()
    const comment: SurveyCommentRecord = {
      id: this.#generateId(),
      target: clone(input.target),
      parentId: parent?.id ?? null,
      actor: {
        id: mutation.actor.id,
        displayName: mutation.actor.displayName,
      },
      message: input.message,
      moderation: 'visible',
      revision: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    this.#comments.set(comment.id, clone(comment))
    this.#appendAudit(
      'survey.comment.created',
      { type: 'comment', id: comment.id },
      mutation,
      { surveyId: record.id, parentId: comment.parentId },
    )
    return {
      kind: 'saved',
      comment: this.#publicComment(comment, mutation.actor.id),
    }
  }

  async setReaction(
    target: SurveyReactionTarget,
    reaction: Exclude<SurveyReaction, 'none'>,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveyReactionSaveResult> {
    const survey = this.#surveys.get(target.surveyId)
    const comment = this.#comments.get(target.commentId)
    if (
      !survey ||
      !comment ||
      comment.target.surveyId !== target.surveyId ||
      comment.moderation !== 'visible' ||
      !survey.commentsEnabled ||
      !this.#publicDetail(survey, now)
    ) {
      return failure('target-not-public')
    }
    const key = reactionKey(target.commentId, mutation.actor.id)
    const existing = this.#reactions.get(key)
    const timestamp = now.toISOString()
    this.#reactions.set(key, {
      target: clone(target),
      actor: {
        id: mutation.actor.id,
        displayName: mutation.actor.displayName,
      },
      reaction,
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
    })
    const counts = this.#reactionCounts(target.commentId)
    const result: SurveyReactionResult = {
      target: clone(target),
      reaction,
      ...counts,
    }
    this.#appendAudit(
      'survey.reaction.set',
      { type: 'reaction', id: key },
      mutation,
      { surveyId: target.surveyId, reaction },
    )
    return { kind: 'saved', reaction: result }
  }

  async removeReaction(
    target: SurveyReactionTarget,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveyReactionSaveResult> {
    const survey = this.#surveys.get(target.surveyId)
    const comment = this.#comments.get(target.commentId)
    if (
      !survey ||
      !comment ||
      comment.target.surveyId !== target.surveyId ||
      comment.moderation !== 'visible' ||
      !survey.commentsEnabled ||
      !this.#publicDetail(survey, now)
    ) {
      return failure('target-not-public')
    }
    const key = reactionKey(target.commentId, mutation.actor.id)
    this.#reactions.delete(key)
    const result: SurveyReactionResult = {
      target: clone(target),
      reaction: 'none',
      ...this.#reactionCounts(target.commentId),
    }
    this.#appendAudit(
      'survey.reaction.removed',
      { type: 'reaction', id: key },
      mutation,
      { surveyId: target.surveyId },
    )
    return { kind: 'saved', reaction: result }
  }

  async adminReferences(): Promise<SurveyAdminReferences> {
    return {
      categories: [...this.#categories.values()]
        .sort((left, right) => compareText(left.name, right.name))
        .map(clone),
      documents: [...this.#documents.values()]
        .filter((document) => this.#selectableDocumentIds.has(document.id))
        .sort((left, right) => compareText(left.title, right.title))
        .map(clone),
    }
  }

  async getAdminAbout() {
    return clone(this.#about)
  }

  async updateAbout(
    expectedRevision: number,
    input: PreparedSurveyAboutWrite,
    mutation: SurveyMutation,
  ) {
    if (this.#about.revision !== expectedRevision) {
      return failure('revision-conflict')
    }
    const previousRevision = this.#about.revision
    this.#about = {
      ...clone(input),
      revision: previousRevision + 1,
      createdAt: this.#about.createdAt,
      updatedAt: mutation.occurredAt.toISOString(),
    }
    this.#appendAudit(
      'survey.about.updated',
      { type: 'about', id: 'survey-about' },
      mutation,
      { previousRevision, revision: this.#about.revision },
    )
    return { kind: 'saved' as const, about: clone(this.#about) }
  }

  async listAdmin(
    input: SurveyAdminListInput,
    now: Date,
  ): Promise<SurveyAdminList> {
    let items = [...this.#surveys.values()].flatMap((survey) => {
      const detail = this.#adminDetail(survey, now)
      if (!detail) {
        return []
      }
      const {
        description: _description,
        descriptionHtml: _descriptionHtml,
        questions: _questions,
        attachments: _attachments,
        relatedDocuments: _relatedDocuments,
        commentsEnabled: _commentsEnabled,
        collectsDemographics: _collectsDemographics,
        manualFinishReason: _manualFinishReason,
        ...card
      } = detail
      return [card]
    })
    const query = normalize(input.query)
    if (query.length > 0) {
      items = items.filter((item) => normalize(item.title).includes(query))
    }
    if (input.lifecycle.length > 0) {
      items = items.filter((item) => input.lifecycle.includes(item.lifecycle))
    }
    if (input.visibility.length > 0) {
      items = items.filter((item) => input.visibility.includes(item.visibility))
    }
    if (input.categoryIds.length > 0) {
      items = items.filter((item) =>
        input.categoryIds.includes(item.category.id),
      )
    }
    const startsFrom = input.startsFrom
    if (startsFrom !== null) {
      items = items.filter(
        (item) => item.startsAt !== null && item.startsAt >= startsFrom,
      )
    }
    const startsTo = input.startsTo
    if (startsTo !== null) {
      items = items.filter(
        (item) => item.startsAt !== null && item.startsAt <= startsTo,
      )
    }
    items.sort((left, right) => {
      if (input.order === 'oldest') {
        return left.createdAt.localeCompare(right.createdAt)
      }
      if (input.order === 'start-time') {
        return (left.startsAt ?? '').localeCompare(right.startsAt ?? '')
      }
      return right.updatedAt.localeCompare(left.updatedAt)
    })
    const page = paginate(items, input.page, input.pageSize)
    return { ...page, page: input.page, pageSize: input.pageSize }
  }

  async findAdmin(id: string, now: Date) {
    const record = this.#surveys.get(id)
    return record ? this.#adminDetail(record, now) : null
  }

  async createSurvey(
    input: PreparedSurveyWrite,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySaveResult> {
    const invalidReference = this.#referencesValid(input)
    if (invalidReference) {
      return invalidReference
    }
    const id = this.#generateId()
    const questions = this.#questionsFromWrite(id, input.questions, null)
    if (!questions) {
      return failure('questionnaire-mismatch')
    }
    const timestamp = now.toISOString()
    const record: SurveyRecord = {
      id,
      legacyId: null,
      title: input.title,
      description: clone(input.description),
      descriptionHtml: input.descriptionHtml,
      categoryId: input.categoryId,
      lifecycle: 'draft',
      visibility: 'hidden',
      startsAt: null,
      endsAt: null,
      commentsEnabled: input.commentsEnabled,
      collectsDemographics: input.collectsDemographics,
      questions,
      attachments: [],
      relatedDocumentIds: [...input.relatedDocumentIds],
      revision: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
      finishedAt: null,
      archivedAt: null,
      manualFinishReason: null,
    }
    this.#surveys.set(record.id, clone(record))
    this.#appendAudit(
      'survey.created',
      { type: 'survey', id: record.id },
      mutation,
      {
        surveyId: record.id,
        revision: 0,
        lifecycle: record.lifecycle,
        visibility: record.visibility,
      },
    )
    const detail = this.#adminDetail(record, now)
    return detail
      ? { kind: 'saved', survey: detail }
      : failure('reference-not-found')
  }

  async updateDraft(
    id: string,
    expectedRevision: number,
    input: PreparedSurveyWrite,
    mutation: SurveyMutation,
    now: Date,
  ): Promise<SurveySaveResult> {
    const record = this.#surveys.get(id)
    if (!record) {
      return failure('not-found')
    }
    if (record.revision !== expectedRevision) {
      return failure('revision-conflict')
    }
    if (record.lifecycle !== 'draft') {
      return failure('invalid-state')
    }
    const invalidReference = this.#referencesValid(input)
    if (invalidReference) {
      return invalidReference
    }
    const questions = this.#questionsFromWrite(
      id,
      input.questions,
      record.questions,
    )
    if (!questions) {
      return failure('questionnaire-mismatch')
    }
    const updated = this.#replaceSurvey(
      record,
      {
        title: input.title,
        description: clone(input.description),
        descriptionHtml: input.descriptionHtml,
        categoryId: input.categoryId,
        commentsEnabled: input.commentsEnabled,
        collectsDemographics: input.collectsDemographics,
        questions,
        relatedDocumentIds: [...input.relatedDocumentIds],
      },
      mutation,
    )
    this.#appendAudit(
      'survey.draft-updated',
      { type: 'survey', id },
      mutation,
      {
        surveyId: id,
        previousRevision: record.revision,
        revision: updated.revision,
        lifecycle: updated.lifecycle,
        visibility: updated.visibility,
      },
    )
    const detail = this.#adminDetail(updated, now)
    return detail ? { kind: 'saved', survey: detail } : failure('not-found')
  }

  async schedule(
    id: string,
    expectedRevision: number,
    startsAt: string,
    endsAt: string,
    mutation: SurveyMutation,
    now: Date,
  ) {
    const record = this.#surveys.get(id)
    if (!record) return failure('not-found')
    if (record.revision !== expectedRevision)
      return failure('revision-conflict')
    if (
      record.lifecycle !== 'draft' ||
      Date.parse(endsAt) <= Date.parse(startsAt)
    ) {
      return failure('invalid-state')
    }
    const updated = this.#replaceSurvey(
      record,
      { lifecycle: 'scheduled', startsAt, endsAt },
      mutation,
    )
    this.#appendAudit('survey.scheduled', { type: 'survey', id }, mutation, {
      surveyId: id,
      previousRevision: record.revision,
      revision: updated.revision,
      lifecycle: deriveSurveyLifecycle(updated, now),
      visibility: updated.visibility,
    })
    const detail = this.#adminDetail(updated, now)
    return detail
      ? { kind: 'saved' as const, survey: detail }
      : failure('not-found')
  }

  async startNow(
    id: string,
    expectedRevision: number,
    endsAt: string,
    mutation: SurveyMutation,
    now: Date,
  ) {
    const record = this.#surveys.get(id)
    if (!record) return failure('not-found')
    if (record.revision !== expectedRevision)
      return failure('revision-conflict')
    if (
      (record.lifecycle !== 'draft' && record.lifecycle !== 'scheduled') ||
      Date.parse(endsAt) <= now.getTime()
    ) {
      return failure('invalid-state')
    }
    const updated = this.#replaceSurvey(
      record,
      {
        lifecycle: 'active',
        startsAt: now.toISOString(),
        endsAt,
      },
      mutation,
    )
    this.#appendAudit('survey.started', { type: 'survey', id }, mutation, {
      surveyId: id,
      previousRevision: record.revision,
      revision: updated.revision,
      lifecycle: 'active',
      visibility: updated.visibility,
    })
    const detail = this.#adminDetail(updated, now)
    return detail
      ? { kind: 'saved' as const, survey: detail }
      : failure('not-found')
  }

  async changeVisibility(
    id: string,
    expectedRevision: number,
    visibility: SurveyVisibility,
    mutation: SurveyMutation,
    now: Date,
  ) {
    const record = this.#surveys.get(id)
    if (!record) return failure('not-found')
    if (record.revision !== expectedRevision)
      return failure('revision-conflict')
    if (record.lifecycle === 'archived') return failure('invalid-state')
    const updated = this.#replaceSurvey(record, { visibility }, mutation)
    this.#appendAudit(
      visibility === 'public' ? 'survey.shown' : 'survey.hidden',
      { type: 'survey', id },
      mutation,
      {
        surveyId: id,
        previousRevision: record.revision,
        revision: updated.revision,
        lifecycle: deriveSurveyLifecycle(updated, now),
        visibility,
      },
    )
    const detail = this.#adminDetail(updated, now)
    return detail
      ? { kind: 'saved' as const, survey: detail }
      : failure('not-found')
  }

  async finishNow(
    id: string,
    expectedRevision: number,
    reason: string,
    mutation: SurveyMutation,
    now: Date,
  ) {
    const record = this.#surveys.get(id)
    if (!record) return failure('not-found')
    if (record.revision !== expectedRevision)
      return failure('revision-conflict')
    if (deriveSurveyLifecycle(record, now) !== 'active') {
      return failure('invalid-state')
    }
    const updated = this.#replaceSurvey(
      record,
      {
        lifecycle: 'finished',
        finishedAt: now.toISOString(),
        manualFinishReason: reason,
      },
      mutation,
    )
    this.#appendAudit('survey.finished', { type: 'survey', id }, mutation, {
      surveyId: id,
      previousRevision: record.revision,
      revision: updated.revision,
      lifecycle: 'finished',
      visibility: updated.visibility,
      reason,
    })
    const detail = this.#adminDetail(updated, now)
    return detail
      ? { kind: 'saved' as const, survey: detail }
      : failure('not-found')
  }

  async archive(
    id: string,
    expectedRevision: number,
    reason: string | null,
    mutation: SurveyMutation,
    now: Date,
  ) {
    const record = this.#surveys.get(id)
    if (!record) return failure('not-found')
    if (record.revision !== expectedRevision)
      return failure('revision-conflict')
    if (record.lifecycle === 'archived') return failure('invalid-state')
    const updated = this.#replaceSurvey(
      record,
      {
        lifecycle: 'archived',
        visibility: 'hidden',
        archivedAt: now.toISOString(),
      },
      mutation,
    )
    this.#appendAudit('survey.archived', { type: 'survey', id }, mutation, {
      surveyId: id,
      previousRevision: record.revision,
      revision: updated.revision,
      lifecycle: 'archived',
      visibility: 'hidden',
      reason,
    })
    const detail = this.#adminDetail(updated, now)
    return detail
      ? { kind: 'saved' as const, survey: detail }
      : failure('not-found')
  }

  async adminResults(id: string, now: Date) {
    const record = this.#surveys.get(id)
    return record ? this.#results(record, now) : null
  }

  async listAdminSubmissions(
    input: SurveyAdminSubmissionListInput,
  ): Promise<SurveyAdminSubmissionList | null> {
    if (!this.#surveys.has(input.surveyId)) {
      return null
    }
    const query = normalize(input.query ?? '')
    const items = this.#submissionsFor(input.surveyId)
      .filter(
        (record) =>
          query.length === 0 ||
          normalize(record.actor.displayName).includes(query),
      )
      .sort((left, right) =>
        right.submission.submittedAt.localeCompare(left.submission.submittedAt),
      )
      .map((record) => ({
        id: record.submission.id,
        surveyId: record.submission.surveyId,
        actor: clone(record.actor),
        submittedAt: record.submission.submittedAt,
        demographics: clone(record.submission.demographics),
      }))
    const pageNumber = input.page ?? 1
    const pageSize = input.pageSize ?? 50
    const page = paginate(items, pageNumber, pageSize)
    return { ...page, page: pageNumber, pageSize }
  }

  async listAdminTextAnswers(
    input: SurveyAdminTextAnswerListInput,
  ): Promise<SurveyAdminTextAnswerList | null> {
    const record = this.#surveys.get(input.surveyId)
    const question = record?.questions.find(
      (candidate) => candidate.id === input.questionId,
    )
    if (!record || !question || question.type !== 'text') {
      return null
    }
    const query = normalize(input.query ?? '')
    const items = this.#submissionsFor(input.surveyId).flatMap((submission) =>
      submission.submission.answers.flatMap((answer) => {
        if (
          answer.type !== 'text' ||
          answer.questionId !== input.questionId ||
          (query.length > 0 && !normalize(answer.text).includes(query))
        ) {
          return []
        }
        return [
          {
            answerId: answer.id,
            surveyId: input.surveyId,
            questionId: input.questionId,
            submissionId: submission.submission.id,
            actor: clone(submission.actor),
            text: answer.text,
            submittedAt: submission.submission.submittedAt,
          },
        ]
      }),
    )
    items.sort((left, right) =>
      right.submittedAt.localeCompare(left.submittedAt),
    )
    const pageNumber = input.page ?? 1
    const pageSize = input.pageSize ?? 50
    const page = paginate(items, pageNumber, pageSize)
    return { ...page, page: pageNumber, pageSize }
  }

  async listAdminComments(
    input: SurveyAdminCommentListInput,
    _now: Date,
  ): Promise<SurveyAdminCommentList | null> {
    if (!this.#surveys.has(input.target.surveyId)) {
      return null
    }
    const query = normalize(input.query ?? '')
    const values = this.#commentsFor(input.target.surveyId)
      .filter(
        (comment) =>
          comment.parentId === null &&
          (input.moderation === undefined ||
            comment.moderation === input.moderation) &&
          (query.length === 0 || normalize(comment.message).includes(query)),
      )
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map((comment) => this.#adminComment(comment))
    const pageNumber = input.page ?? 1
    const pageSize = input.pageSize ?? 50
    const page = paginate(values, pageNumber, pageSize)
    return { ...page, page: pageNumber, pageSize }
  }

  async moderateComment(
    commentId: string,
    expectedRevision: number,
    moderation: 'visible' | 'hidden',
    mutation: SurveyMutation,
  ) {
    const record = this.#comments.get(commentId)
    if (!record) return failure('not-found')
    if (record.revision !== expectedRevision)
      return failure('revision-conflict')
    const updated: SurveyCommentRecord = {
      ...record,
      moderation,
      revision: record.revision + 1,
      updatedAt: mutation.occurredAt.toISOString(),
    }
    this.#comments.set(updated.id, clone(updated))
    this.#appendAudit(
      'survey.comment.moderated',
      { type: 'comment', id: updated.id },
      mutation,
      {
        surveyId: updated.target.surveyId,
        previousRevision: record.revision,
        revision: updated.revision,
      },
    )
    return { kind: 'saved' as const, comment: this.#adminComment(updated) }
  }

  async listAdminReactions(
    input: SurveyAdminReactionListInput,
  ): Promise<SurveyAdminReactionList | null> {
    const comment = this.#comments.get(input.target.commentId)
    if (!comment || comment.target.surveyId !== input.target.surveyId) {
      return null
    }
    const items = [...this.#reactions.values()]
      .filter(
        (reaction) =>
          reaction.target.commentId === input.target.commentId &&
          (input.reaction === undefined ||
            reaction.reaction === input.reaction),
      )
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((reaction) => ({
        actor: clone(reaction.actor),
        reaction: reaction.reaction,
        createdAt: reaction.createdAt,
        updatedAt: reaction.updatedAt,
      }))
    const pageNumber = input.page ?? 1
    const pageSize = input.pageSize ?? 50
    const page = paginate(items, pageNumber, pageSize)
    return { ...page, page: pageNumber, pageSize }
  }

  async bindAttachment(
    surveyId: string,
    objectId: string,
    title: string | null,
    position: number,
    expectedRevision: number,
    mutation: SurveyMutation,
    now: Date,
  ) {
    const record = this.#surveys.get(surveyId)
    if (!record) return failure('not-found')
    if (record.revision !== expectedRevision)
      return failure('revision-conflict')
    if (record.lifecycle !== 'draft') return failure('invalid-state')
    const object = this.#storedObjects.get(objectId)
    if (
      !object ||
      object.municipalityId !== this.#municipalityId ||
      object.ownerFeature !== 'survey' ||
      object.state !== 'ready'
    ) {
      return failure('object-not-ready')
    }
    if (
      record.attachments.length >= 10 ||
      record.attachments.some(
        (attachment) =>
          attachment.object.id === objectId || attachment.position === position,
      )
    ) {
      return failure('attachment-conflict')
    }
    const attachment: SurveyAttachment = {
      id: this.#generateId(),
      object: {
        id: object.id,
        originalName: object.originalName,
        mediaType: object.mediaType,
        sizeBytes: object.sizeBytes,
        downloadUrl: object.downloadUrl,
      },
      title,
      position,
    }
    const updated = this.#replaceSurvey(
      record,
      {
        attachments: [...record.attachments, attachment].sort(
          (left, right) =>
            left.position - right.position || left.id.localeCompare(right.id),
        ),
      },
      mutation,
    )
    this.#appendAudit(
      'survey.attachment.bound',
      { type: 'attachment', id: attachment.id },
      mutation,
      {
        surveyId,
        previousRevision: record.revision,
        revision: updated.revision,
      },
    )
    const detail = this.#adminDetail(updated, now)
    return detail
      ? { kind: 'saved' as const, survey: detail }
      : failure('not-found')
  }

  async unbindAttachment(
    surveyId: string,
    attachmentId: string,
    expectedRevision: number,
    mutation: SurveyMutation,
    now: Date,
  ) {
    const record = this.#surveys.get(surveyId)
    if (!record) return failure('not-found')
    if (record.revision !== expectedRevision)
      return failure('revision-conflict')
    if (record.lifecycle !== 'draft') return failure('invalid-state')
    if (
      !record.attachments.some((attachment) => attachment.id === attachmentId)
    ) {
      return failure('not-found')
    }
    const updated = this.#replaceSurvey(
      record,
      {
        attachments: record.attachments.filter(
          (attachment) => attachment.id !== attachmentId,
        ),
      },
      mutation,
    )
    this.#appendAudit(
      'survey.attachment.unbound',
      { type: 'attachment', id: attachmentId },
      mutation,
      {
        surveyId,
        previousRevision: record.revision,
        revision: updated.revision,
      },
    )
    const detail = this.#adminDetail(updated, now)
    return detail
      ? { kind: 'saved' as const, survey: detail }
      : failure('not-found')
  }

  async listCategories(includeInactive: boolean) {
    return [...this.#categories.values()]
      .filter((category) => includeInactive || category.isActive)
      .sort((left, right) => compareText(left.name, right.name))
      .map(clone)
  }

  async createCategory(input: SurveyCategoryWrite, mutation: SurveyMutation) {
    if (
      [...this.#categories.values()].some(
        (category) => normalize(category.slug) === normalize(input.slug),
      )
    ) {
      return failure('slug-conflict')
    }
    const timestamp = mutation.occurredAt.toISOString()
    const category: SurveyCategory = {
      id: this.#generateId(),
      ...clone(input),
      isActive: true,
      revision: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
      archivedAt: null,
    }
    this.#categories.set(category.id, clone(category))
    this.#appendAudit(
      'survey.category.created',
      { type: 'category', id: category.id },
      mutation,
      { revision: 0 },
    )
    return { kind: 'saved' as const, category }
  }

  async updateCategory(
    id: string,
    expectedRevision: number,
    input: SurveyCategoryWrite,
    mutation: SurveyMutation,
  ) {
    const category = this.#categories.get(id)
    if (!category) return failure('not-found')
    if (category.revision !== expectedRevision)
      return failure('revision-conflict')
    if (!category.isActive) return failure('invalid-state')
    if (
      [...this.#categories.values()].some(
        (candidate) =>
          candidate.id !== id &&
          normalize(candidate.slug) === normalize(input.slug),
      )
    ) {
      return failure('slug-conflict')
    }
    const updated: SurveyCategory = {
      ...category,
      ...clone(input),
      revision: category.revision + 1,
      updatedAt: mutation.occurredAt.toISOString(),
    }
    this.#categories.set(id, clone(updated))
    this.#appendAudit(
      'survey.category.updated',
      { type: 'category', id },
      mutation,
      {
        previousRevision: category.revision,
        revision: updated.revision,
      },
    )
    return { kind: 'saved' as const, category: updated }
  }

  async archiveCategory(
    id: string,
    expectedRevision: number,
    mutation: SurveyMutation,
  ) {
    const category = this.#categories.get(id)
    if (!category) return failure('not-found')
    if (category.revision !== expectedRevision)
      return failure('revision-conflict')
    if (!category.isActive) return failure('invalid-state')
    const updated: SurveyCategory = {
      ...category,
      isActive: false,
      revision: category.revision + 1,
      updatedAt: mutation.occurredAt.toISOString(),
      archivedAt: mutation.occurredAt.toISOString(),
    }
    this.#categories.set(id, clone(updated))
    this.#appendAudit(
      'survey.category.archived',
      { type: 'category', id },
      mutation,
      {
        previousRevision: category.revision,
        revision: updated.revision,
      },
    )
    return { kind: 'saved' as const, category: updated }
  }
}

export const createInMemorySurveyRepository = (
  seed: SurveyRepositorySeed,
  options: InMemorySurveyRepositoryOptions = {},
): InMemorySurveyRepository => new InMemorySurveyStore(seed, options)
