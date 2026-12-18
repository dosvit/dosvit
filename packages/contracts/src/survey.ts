import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import { documentReferenceSchema } from './documents'
import {
  emptyTiptapDocument,
  type TiptapDocument,
  tiptapDocumentSchema,
} from './rich-text'

const identifierSchema = z.string().uuid()
const timestampSchema = z.string().datetime({ offset: true })
const revisionSchema = z.number().int().min(0).max(2_147_483_647)
const positionSchema = z.number().int().min(0).max(1_000_000)
const pageSchema = z.number().int().min(1).max(100_000)
const publicPageSizeSchema = z.number().int().min(1).max(50)
const adminPageSizeSchema = z.number().int().min(1).max(100)
const querySchema = z.string().trim().max(200)
const identifierListSchema = z.array(identifierSchema).max(100)
const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

const addDuplicateIssue = (
  values: readonly (number | string)[],
  path: readonly PropertyKey[],
  message: string,
  context: z.RefinementCtx,
): void => {
  if (new Set(values).size !== values.length) {
    context.addIssue({ code: 'custom', message, path: [...path] })
  }
}

const addDateRangeIssue = (
  startsAt: string | null,
  endsAt: string | null,
  path: readonly PropertyKey[],
  context: z.RefinementCtx,
): void => {
  if (
    startsAt !== null &&
    endsAt !== null &&
    Date.parse(endsAt) <= Date.parse(startsAt)
  ) {
    context.addIssue({
      code: 'custom',
      message: 'Survey end must be later than its start.',
      path: [...path],
    })
  }
}

export const surveyLifecycleSchema = z.enum([
  'draft',
  'scheduled',
  'active',
  'finished',
  'archived',
])

export const surveyPublicLifecycleSchema = z.enum(['active', 'finished'])

export const surveyVisibilitySchema = z.enum(['public', 'hidden'])

export const surveyQuestionTypeSchema = z.enum(['single', 'multiple', 'text'])

export const surveyReactionSchema = z.enum(['none', 'like', 'dislike'])

export const surveyCommentModerationSchema = z.enum(['visible', 'hidden'])

export const surveyAgeBandSchema = z.enum([
  'UP_TO_18',
  '19_TO_25',
  '26_TO_40',
  '41_TO_60',
  'OVER_60',
  'UNDISCLOSED',
])

export const surveyGenderResponseSchema = z.enum([
  'FEMALE',
  'MALE',
  'OTHER',
  'UNDISCLOSED',
])

export const surveyColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/u, 'Color must be a six-digit hexadecimal value.')
  .nullable()

export const surveyCategorySlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(160)
  .regex(
    /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u,
    'Slug may contain lowercase Latin letters, digits, hyphens, and underscores.',
  )

export const surveyCategorySchema = z
  .object({
    id: identifierSchema,
    slug: surveyCategorySlugSchema,
    name: z.string().trim().min(1).max(200),
    color: surveyColorSchema,
    isActive: z.boolean(),
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    archivedAt: timestampSchema.nullable(),
  })
  .strict()

export const surveyCategoryWriteSchema = z
  .object({
    slug: surveyCategorySlugSchema,
    name: z.string().trim().min(1).max(200),
    color: surveyColorSchema,
  })
  .strict()

export const surveyCategoryUpdateSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    slug: surveyCategorySlugSchema,
    name: z.string().trim().min(1).max(200),
    color: surveyColorSchema,
  })
  .strict()

export const surveyCategoryArchiveSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const surveyAboutPublicSchema = z
  .object({
    contentHtml: z.string().max(1_000_000),
    updatedAt: timestampSchema,
  })
  .strict()

export const surveyAboutAdminSchema = z
  .object({
    content: tiptapDocumentSchema,
    contentHtml: z.string().max(1_000_000),
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const surveyAboutUpdateSchema = z
  .object({
    expectedRevision: revisionSchema,
    content: tiptapDocumentSchema,
  })
  .strict()

export const surveyStoredObjectSchema = z
  .object({
    id: identifierSchema,
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    downloadUrl: z.string().url().max(4_096),
  })
  .strict()

export const surveyAttachmentSchema = z
  .object({
    id: identifierSchema,
    object: surveyStoredObjectSchema,
    title: nullableText(300),
    position: positionSchema,
  })
  .strict()

export const surveyVariantWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    title: z.string().trim().min(1).max(300),
    position: positionSchema,
  })
  .strict()

const questionWriteShape = {
  id: identifierSchema.optional(),
  title: z.string().trim().min(1).max(500),
  position: positionSchema,
} as const

export const surveySingleQuestionWriteSchema = z
  .object({
    ...questionWriteShape,
    type: z.literal('single'),
    variants: z.array(surveyVariantWriteSchema).min(2).max(50),
  })
  .strict()

export const surveyMultipleQuestionWriteSchema = z
  .object({
    ...questionWriteShape,
    type: z.literal('multiple'),
    variants: z.array(surveyVariantWriteSchema).min(2).max(50),
    minimumSelections: z.number().int().min(1).max(50),
    maximumSelections: z.number().int().min(1).max(50),
  })
  .strict()

export const surveyTextQuestionWriteSchema = z
  .object({
    ...questionWriteShape,
    type: z.literal('text'),
    maximumLength: z.number().int().min(1).max(5_000),
  })
  .strict()

export const surveyQuestionWriteSchema = z.discriminatedUnion('type', [
  surveySingleQuestionWriteSchema,
  surveyMultipleQuestionWriteSchema,
  surveyTextQuestionWriteSchema,
])

const validateQuestionnaire = (
  questions: readonly z.infer<typeof surveyQuestionWriteSchema>[],
  context: z.RefinementCtx,
): void => {
  addDuplicateIssue(
    questions.map((question) => question.position),
    ['questions'],
    'Question positions must be unique.',
    context,
  )
  addDuplicateIssue(
    questions.flatMap((question) =>
      question.id === undefined ? [] : [question.id],
    ),
    ['questions'],
    'Question IDs must be unique.',
    context,
  )

  for (const [questionIndex, question] of questions.entries()) {
    if (question.type === 'text') {
      continue
    }
    addDuplicateIssue(
      question.variants.map((variant) => variant.position),
      ['questions', questionIndex, 'variants'],
      'Variant positions must be unique within a question.',
      context,
    )
    addDuplicateIssue(
      question.variants.flatMap((variant) =>
        variant.id === undefined ? [] : [variant.id],
      ),
      ['questions', questionIndex, 'variants'],
      'Variant IDs must be unique within a question.',
      context,
    )
    if (
      question.type === 'multiple' &&
      (question.minimumSelections > question.maximumSelections ||
        question.maximumSelections > question.variants.length)
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'Multiple-choice selection bounds must be ordered and fit the variants.',
        path: ['questions', questionIndex, 'maximumSelections'],
      })
    }
  }

  addDuplicateIssue(
    questions.flatMap((question) =>
      question.type === 'text'
        ? []
        : question.variants.flatMap((variant) =>
            variant.id === undefined ? [] : [variant.id],
          ),
    ),
    ['questions'],
    'A retained Variant ID can belong to only one Question.',
    context,
  )
}

export const surveyVariantSchema = z
  .object({
    id: identifierSchema,
    questionId: identifierSchema,
    title: z.string().trim().min(1).max(300),
    position: positionSchema,
  })
  .strict()

const questionOutputShape = {
  id: identifierSchema,
  surveyId: identifierSchema,
  title: z.string().trim().min(1).max(500),
  position: positionSchema,
} as const

export const surveySingleQuestionSchema = z
  .object({
    ...questionOutputShape,
    type: z.literal('single'),
    variants: z.array(surveyVariantSchema).min(2).max(50),
  })
  .strict()

export const surveyMultipleQuestionSchema = z
  .object({
    ...questionOutputShape,
    type: z.literal('multiple'),
    variants: z.array(surveyVariantSchema).min(2).max(50),
    minimumSelections: z.number().int().min(1).max(50),
    maximumSelections: z.number().int().min(1).max(50),
  })
  .strict()

export const surveyTextQuestionSchema = z
  .object({
    ...questionOutputShape,
    type: z.literal('text'),
    maximumLength: z.number().int().min(1).max(5_000),
  })
  .strict()

export const surveyQuestionSchema = z
  .discriminatedUnion('type', [
    surveySingleQuestionSchema,
    surveyMultipleQuestionSchema,
    surveyTextQuestionSchema,
  ])
  .superRefine((question, context) => {
    if (question.type === 'text') {
      return
    }
    for (const [variantIndex, variant] of question.variants.entries()) {
      if (variant.questionId !== question.id) {
        context.addIssue({
          code: 'custom',
          message: 'Variant must belong to its containing Question.',
          path: ['variants', variantIndex, 'questionId'],
        })
      }
    }
    if (
      question.type === 'multiple' &&
      (question.minimumSelections > question.maximumSelections ||
        question.maximumSelections > question.variants.length)
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'Multiple-choice selection bounds must be ordered and fit the variants.',
        path: ['maximumSelections'],
      })
    }
  })

const surveyDraftWriteShape = {
  title: z.string().trim().min(1).max(100),
  description: tiptapDocumentSchema,
  categoryId: identifierSchema,
  commentsEnabled: z.boolean(),
  collectsDemographics: z.boolean(),
  relatedDocumentIds: identifierListSchema,
  questions: z.array(surveyQuestionWriteSchema).min(1).max(200),
} as const

const validateSurveyDraftWrite = (
  survey: {
    readonly relatedDocumentIds: readonly string[]
    readonly questions: readonly z.infer<typeof surveyQuestionWriteSchema>[]
  },
  context: z.RefinementCtx,
): void => {
  addDuplicateIssue(
    survey.relatedDocumentIds,
    ['relatedDocumentIds'],
    'Document IDs must be unique.',
    context,
  )
  validateQuestionnaire(survey.questions, context)
}

export const surveyCreateSchema = z
  .object(surveyDraftWriteShape)
  .strict()
  .superRefine(validateSurveyDraftWrite)

export const surveyUpdateDraftSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    ...surveyDraftWriteShape,
  })
  .strict()
  .superRefine(validateSurveyDraftWrite)

const surveySummaryShape = {
  id: identifierSchema,
  legacyId: z.string().trim().min(1).max(200).nullable(),
  title: z.string().trim().min(1).max(100),
  category: surveyCategorySchema,
  startsAt: timestampSchema,
  endsAt: timestampSchema,
  commentsEnabled: z.boolean(),
  collectsDemographics: z.boolean(),
  participantCount: z.number().int().min(0),
  commentsCount: z.number().int().min(0),
  attachmentsCount: z.number().int().min(0).max(10),
  publicPath: z.string().startsWith('/survey/show/').max(500),
} as const

export const surveyPublicCardSchema = z
  .object({
    ...surveySummaryShape,
    lifecycle: surveyPublicLifecycleSchema,
  })
  .strict()

export const surveyPublicDetailSchema = z
  .object({
    ...surveySummaryShape,
    lifecycle: surveyPublicLifecycleSchema,
    descriptionHtml: z.string().max(1_000_000),
    questions: z.array(surveyQuestionSchema).min(1).max(200),
    attachments: z.array(surveyAttachmentSchema).max(10),
    relatedDocuments: z.array(documentReferenceSchema).max(100),
    resultsAvailable: z.boolean(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()
  .superRefine((survey, context) => {
    for (const [questionIndex, question] of survey.questions.entries()) {
      if (question.surveyId !== survey.id) {
        context.addIssue({
          code: 'custom',
          message: 'Question must belong to the returned Survey.',
          path: ['questions', questionIndex, 'surveyId'],
        })
      }
    }
  })

export const surveyAdminCardSchema = z
  .object({
    id: identifierSchema,
    legacyId: z.string().trim().min(1).max(200).nullable(),
    title: z.string().trim().min(1).max(100),
    category: surveyCategorySchema,
    lifecycle: surveyLifecycleSchema,
    visibility: surveyVisibilitySchema,
    startsAt: timestampSchema.nullable(),
    endsAt: timestampSchema.nullable(),
    participantCount: z.number().int().min(0),
    commentsCount: z.number().int().min(0),
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    finishedAt: timestampSchema.nullable(),
    archivedAt: timestampSchema.nullable(),
  })
  .strict()

export const surveyAdminDetailSchema = z
  .object({
    id: identifierSchema,
    legacyId: z.string().trim().min(1).max(200).nullable(),
    title: z.string().trim().min(1).max(100),
    description: tiptapDocumentSchema,
    descriptionHtml: z.string().max(1_000_000),
    category: surveyCategorySchema,
    lifecycle: surveyLifecycleSchema,
    visibility: surveyVisibilitySchema,
    startsAt: timestampSchema.nullable(),
    endsAt: timestampSchema.nullable(),
    commentsEnabled: z.boolean(),
    collectsDemographics: z.boolean(),
    questions: z.array(surveyQuestionSchema).min(1).max(200),
    attachments: z.array(surveyAttachmentSchema).max(10),
    relatedDocuments: z.array(documentReferenceSchema).max(100),
    participantCount: z.number().int().min(0),
    commentsCount: z.number().int().min(0),
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    finishedAt: timestampSchema.nullable(),
    archivedAt: timestampSchema.nullable(),
    manualFinishReason: nullableText(500),
  })
  .strict()
  .superRefine((survey, context) => {
    for (const [questionIndex, question] of survey.questions.entries()) {
      if (question.surveyId !== survey.id) {
        context.addIssue({
          code: 'custom',
          message: 'Question must belong to the returned Survey.',
          path: ['questions', questionIndex, 'surveyId'],
        })
      }
    }
  })

const surveyPublicListInputShape = {
  query: querySchema.default(''),
  lifecycle: z.array(surveyPublicLifecycleSchema).max(2).default([]),
  categoryIds: identifierListSchema.default([]),
  startsFrom: timestampSchema.nullable().default(null),
  startsTo: timestampSchema.nullable().default(null),
  page: pageSchema.default(1),
  pageSize: publicPageSizeSchema.default(24),
  view: z.enum(['grid', 'list']).default('grid'),
  order: z.enum(['recent', 'oldest', 'closing-soon']).default('recent'),
} as const

const validateSurveyListInput = (
  input: {
    readonly lifecycle: readonly string[]
    readonly categoryIds: readonly string[]
    readonly startsFrom: string | null
    readonly startsTo: string | null
  },
  context: z.RefinementCtx,
): void => {
  addDuplicateIssue(
    input.lifecycle,
    ['lifecycle'],
    'Lifecycle filters must be unique.',
    context,
  )
  addDuplicateIssue(
    input.categoryIds,
    ['categoryIds'],
    'Category filters must be unique.',
    context,
  )
  if (
    input.startsFrom !== null &&
    input.startsTo !== null &&
    Date.parse(input.startsTo) < Date.parse(input.startsFrom)
  ) {
    context.addIssue({
      code: 'custom',
      message: 'The end of the date range cannot precede its start.',
      path: ['startsTo'],
    })
  }
}

export const surveyPublicListInputSchema = z
  .object(surveyPublicListInputShape)
  .strict()
  .superRefine(validateSurveyListInput)

export const surveyPublicListSchema = z
  .object({
    items: z.array(surveyPublicCardSchema).max(50),
    page: pageSchema,
    pageSize: publicPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const surveyAdminListInputSchema = z
  .object({
    query: querySchema.default(''),
    lifecycle: z.array(surveyLifecycleSchema).max(5).default([]),
    visibility: z.array(surveyVisibilitySchema).max(2).default([]),
    categoryIds: identifierListSchema.default([]),
    startsFrom: timestampSchema.nullable().default(null),
    startsTo: timestampSchema.nullable().default(null),
    page: pageSchema.default(1),
    pageSize: adminPageSizeSchema.default(50),
    order: z.enum(['recent', 'oldest', 'start-time']).default('recent'),
  })
  .strict()
  .superRefine((input, context) => {
    validateSurveyListInput(input, context)
    addDuplicateIssue(
      input.visibility,
      ['visibility'],
      'Visibility filters must be unique.',
      context,
    )
  })

export const surveyAdminListSchema = z
  .object({
    items: z.array(surveyAdminCardSchema).max(100),
    page: pageSchema,
    pageSize: adminPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const surveyPublicStatisticsSchema = z
  .object({
    publicSurveys: z.number().int().min(0),
    activeSurveys: z.number().int().min(0),
    finishedSurveys: z.number().int().min(0),
    participants: z.number().int().min(0),
  })
  .strict()

export const surveyOverviewSchema = z
  .object({
    about: surveyAboutPublicSchema,
    statistics: surveyPublicStatisticsSchema,
    categories: z.array(surveyCategorySchema).max(500),
    latest: z.array(surveyPublicCardSchema).max(12),
  })
  .strict()

export const surveyDemographicResponseSchema = z
  .object({
    ageBand: surveyAgeBandSchema,
    gender: surveyGenderResponseSchema,
    consentVersion: z.string().trim().min(1).max(100),
  })
  .strict()

export const surveyDemographicSnapshotSchema = z
  .object({
    ageBand: surveyAgeBandSchema,
    gender: surveyGenderResponseSchema,
    consentVersion: z.string().trim().min(1).max(100),
    capturedAt: timestampSchema,
  })
  .strict()

export const surveySingleAnswerInputSchema = z
  .object({
    type: z.literal('single'),
    questionId: identifierSchema,
    variantId: identifierSchema,
  })
  .strict()

export const surveyMultipleAnswerInputSchema = z
  .object({
    type: z.literal('multiple'),
    questionId: identifierSchema,
    variantIds: z.array(identifierSchema).min(1).max(50),
  })
  .strict()
  .superRefine((answer, context) => {
    addDuplicateIssue(
      answer.variantIds,
      ['variantIds'],
      'Selected Variant IDs must be unique.',
      context,
    )
  })

export const surveyTextAnswerInputSchema = z
  .object({
    type: z.literal('text'),
    questionId: identifierSchema,
    text: z.string().trim().min(1).max(5_000),
  })
  .strict()

export const surveyAnswerInputSchema = z.discriminatedUnion('type', [
  surveySingleAnswerInputSchema,
  surveyMultipleAnswerInputSchema,
  surveyTextAnswerInputSchema,
])

export const surveySubmissionCreateSchema = z
  .object({
    surveyId: identifierSchema,
    answers: z.array(surveyAnswerInputSchema).min(1).max(200),
    demographics: surveyDemographicResponseSchema.nullable(),
  })
  .strict()
  .superRefine((submission, context) => {
    addDuplicateIssue(
      submission.answers.map((answer) => answer.questionId),
      ['answers'],
      'A Submission can contain only one Answer per Question.',
      context,
    )
  })

export const surveySingleAnswerSchema = z
  .object({
    id: identifierSchema,
    type: z.literal('single'),
    questionId: identifierSchema,
    variant: surveyVariantSchema,
  })
  .strict()

export const surveyMultipleAnswerSchema = z
  .object({
    id: identifierSchema,
    type: z.literal('multiple'),
    questionId: identifierSchema,
    variants: z.array(surveyVariantSchema).min(1).max(50),
  })
  .strict()

export const surveyTextAnswerSchema = z
  .object({
    id: identifierSchema,
    type: z.literal('text'),
    questionId: identifierSchema,
    text: z.string().min(1).max(5_000),
  })
  .strict()

export const surveyAnswerSchema = z
  .discriminatedUnion('type', [
    surveySingleAnswerSchema,
    surveyMultipleAnswerSchema,
    surveyTextAnswerSchema,
  ])
  .superRefine((answer, context) => {
    if (answer.type === 'text') {
      return
    }
    if (answer.type === 'single') {
      if (answer.variant.questionId !== answer.questionId) {
        context.addIssue({
          code: 'custom',
          message: 'Selected Variant must belong to the answered Question.',
          path: ['variant', 'questionId'],
        })
      }
      return
    }
    for (const [variantIndex, variant] of answer.variants.entries()) {
      if (variant.questionId !== answer.questionId) {
        context.addIssue({
          code: 'custom',
          message: 'Selected Variant must belong to the answered Question.',
          path: ['variants', variantIndex, 'questionId'],
        })
      }
    }
  })

export const surveySubmissionSchema = z
  .object({
    id: identifierSchema,
    surveyId: identifierSchema,
    submittedAt: timestampSchema,
    demographics: surveyDemographicSnapshotSchema.nullable(),
    answers: z.array(surveyAnswerSchema).min(1).max(200),
  })
  .strict()

export const surveySubmissionStateSchema = z.discriminatedUnion('state', [
  z
    .object({
      state: z.literal('not-submitted'),
      surveyId: identifierSchema,
      canSubmit: z.boolean(),
      blockReason: nullableText(300),
    })
    .strict(),
  z
    .object({
      state: z.literal('submitted'),
      surveyId: identifierSchema,
      submission: surveySubmissionSchema,
      resultsAvailable: z.boolean(),
    })
    .strict(),
])

export const surveyCommentTargetSchema = z
  .object({
    kind: z.literal('survey'),
    surveyId: identifierSchema,
  })
  .strict()

export const surveyReactionTargetSchema = z
  .object({
    kind: z.literal('comment'),
    surveyId: identifierSchema,
    commentId: identifierSchema,
  })
  .strict()

export const surveyCommentCreateSchema = z
  .object({
    target: surveyCommentTargetSchema,
    parentId: identifierSchema.nullable(),
    message: z.string().trim().min(1).max(5_000),
  })
  .strict()

export const surveyPublicCommentAuthorSchema = z
  .object({
    displayName: z.string().trim().min(1).max(300),
  })
  .strict()

const publicCommentShape = {
  id: identifierSchema,
  target: surveyCommentTargetSchema,
  parentId: identifierSchema.nullable(),
  author: surveyPublicCommentAuthorSchema,
  message: z.string().max(5_000),
  likesCount: z.number().int().min(0),
  dislikesCount: z.number().int().min(0),
  reaction: surveyReactionSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

export const surveyCommentReplySchema = z.object(publicCommentShape).strict()

export const surveyCommentSchema = z
  .object({
    ...publicCommentShape,
    replies: z.array(surveyCommentReplySchema).max(100),
  })
  .strict()

export const surveyCommentListInputSchema = z
  .object({
    target: surveyCommentTargetSchema,
    page: pageSchema.default(1),
    pageSize: publicPageSizeSchema.default(50),
  })
  .strict()

export const surveyCommentListSchema = z
  .object({
    items: z.array(surveyCommentSchema).max(50),
    page: pageSchema,
    pageSize: publicPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const surveyReactionInputSchema = z
  .object({
    target: surveyReactionTargetSchema,
    reaction: z.enum(['like', 'dislike']),
  })
  .strict()

export const surveyReactionRemoveSchema = z
  .object({
    target: surveyReactionTargetSchema,
  })
  .strict()

export const surveyReactionResultSchema = z
  .object({
    target: surveyReactionTargetSchema,
    reaction: surveyReactionSchema,
    likesCount: z.number().int().min(0),
    dislikesCount: z.number().int().min(0),
  })
  .strict()

export const surveyActorSchema = z
  .object({
    id: identifierSchema,
    displayName: z.string().trim().min(1).max(300),
  })
  .strict()

const adminCommentShape = {
  id: identifierSchema,
  target: surveyCommentTargetSchema,
  parentId: identifierSchema.nullable(),
  actor: surveyActorSchema,
  message: z.string().max(5_000),
  moderation: surveyCommentModerationSchema,
  likesCount: z.number().int().min(0),
  dislikesCount: z.number().int().min(0),
  revision: revisionSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

export const surveyAdminCommentReplySchema = z
  .object(adminCommentShape)
  .strict()

export const surveyAdminCommentSchema = z
  .object({
    ...adminCommentShape,
    replies: z.array(surveyAdminCommentReplySchema).max(100),
  })
  .strict()

export const surveyAdminCommentListInputSchema = z
  .object({
    target: surveyCommentTargetSchema,
    moderation: surveyCommentModerationSchema.optional(),
    query: querySchema.default(''),
    page: pageSchema.default(1),
    pageSize: adminPageSizeSchema.default(50),
  })
  .strict()

export const surveyAdminCommentListSchema = z
  .object({
    items: z.array(surveyAdminCommentSchema).max(100),
    page: pageSchema,
    pageSize: adminPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const surveyCommentModerationInputSchema = z
  .object({
    commentId: identifierSchema,
    moderation: surveyCommentModerationSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const surveyVariantResultSchema = z
  .object({
    variant: surveyVariantSchema,
    selections: z.number().int().min(0),
    participantPercentage: z.number().min(0).max(100),
  })
  .strict()

const questionResultShape = {
  surveyId: identifierSchema,
  questionId: identifierSchema,
  title: z.string().trim().min(1).max(500),
  position: positionSchema,
  responseCount: z.number().int().min(0),
} as const

export const surveySingleQuestionResultSchema = z
  .object({
    ...questionResultShape,
    type: z.literal('single'),
    variants: z.array(surveyVariantResultSchema).min(2).max(50),
  })
  .strict()

export const surveyMultipleQuestionResultSchema = z
  .object({
    ...questionResultShape,
    type: z.literal('multiple'),
    selectionsCount: z.number().int().min(0),
    percentageDenominator: z.literal('participants'),
    variants: z.array(surveyVariantResultSchema).min(2).max(50),
  })
  .strict()

export const surveyTextQuestionResultSchema = z
  .object({
    ...questionResultShape,
    type: z.literal('text'),
    publishedResponseCount: z.number().int().min(0),
  })
  .strict()

export const surveyQuestionResultSchema = z
  .discriminatedUnion('type', [
    surveySingleQuestionResultSchema,
    surveyMultipleQuestionResultSchema,
    surveyTextQuestionResultSchema,
  ])
  .superRefine((result, context) => {
    if (result.type === 'text') {
      return
    }
    for (const [variantIndex, resultVariant] of result.variants.entries()) {
      if (resultVariant.variant.questionId !== result.questionId) {
        context.addIssue({
          code: 'custom',
          message: 'Result Variant must belong to the summarized Question.',
          path: ['variants', variantIndex, 'variant', 'questionId'],
        })
      }
    }
  })

export const surveyDemographicResultsSchema = z
  .object({
    suppressed: z.boolean(),
    ageBands: z
      .array(
        z
          .object({
            value: surveyAgeBandSchema,
            participants: z.number().int().min(0),
          })
          .strict(),
      )
      .max(6),
    genders: z
      .array(
        z
          .object({
            value: surveyGenderResponseSchema,
            participants: z.number().int().min(0),
          })
          .strict(),
      )
      .max(4),
  })
  .strict()

export const surveyResultsSchema = z
  .object({
    surveyId: identifierSchema,
    participantCount: z.number().int().min(0),
    generatedAt: timestampSchema,
    questions: z.array(surveyQuestionResultSchema).min(1).max(200),
    demographics: surveyDemographicResultsSchema.nullable(),
  })
  .strict()

export const surveyAdminSubmissionListInputSchema = z
  .object({
    surveyId: identifierSchema,
    query: querySchema.default(''),
    page: pageSchema.default(1),
    pageSize: adminPageSizeSchema.default(50),
  })
  .strict()

export const surveyAdminSubmissionItemSchema = z
  .object({
    id: identifierSchema,
    surveyId: identifierSchema,
    actor: surveyActorSchema,
    submittedAt: timestampSchema,
    demographics: surveyDemographicSnapshotSchema.nullable(),
  })
  .strict()

export const surveyAdminSubmissionListSchema = z
  .object({
    items: z.array(surveyAdminSubmissionItemSchema).max(100),
    page: pageSchema,
    pageSize: adminPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const surveyAdminTextAnswerListInputSchema = z
  .object({
    surveyId: identifierSchema,
    questionId: identifierSchema,
    query: querySchema.default(''),
    page: pageSchema.default(1),
    pageSize: adminPageSizeSchema.default(50),
  })
  .strict()

export const surveyAdminTextAnswerItemSchema = z
  .object({
    answerId: identifierSchema,
    surveyId: identifierSchema,
    questionId: identifierSchema,
    submissionId: identifierSchema,
    actor: surveyActorSchema,
    text: z.string().min(1).max(5_000),
    submittedAt: timestampSchema,
  })
  .strict()

export const surveyAdminTextAnswerListSchema = z
  .object({
    items: z.array(surveyAdminTextAnswerItemSchema).max(100),
    page: pageSchema,
    pageSize: adminPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const surveyAdminReactionListInputSchema = z
  .object({
    target: surveyReactionTargetSchema,
    reaction: z.enum(['like', 'dislike']).optional(),
    page: pageSchema.default(1),
    pageSize: adminPageSizeSchema.default(50),
  })
  .strict()

export const surveyAdminReactionItemSchema = z
  .object({
    actor: surveyActorSchema,
    reaction: z.enum(['like', 'dislike']),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const surveyAdminReactionListSchema = z
  .object({
    items: z.array(surveyAdminReactionItemSchema).max(100),
    page: pageSchema,
    pageSize: adminPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const surveyAdminReferencesSchema = z
  .object({
    categories: z.array(surveyCategorySchema).max(500),
    documents: z.array(documentReferenceSchema).max(100),
  })
  .strict()

export const surveyRevisionInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const surveyScheduleInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    startsAt: timestampSchema,
    endsAt: timestampSchema,
  })
  .strict()
  .superRefine((input, context) => {
    addDateRangeIssue(input.startsAt, input.endsAt, ['endsAt'], context)
  })

export const surveyStartNowInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    endsAt: timestampSchema,
  })
  .strict()

export const surveyFinishNowInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    reason: z.string().trim().min(1).max(500),
  })
  .strict()

export const surveyArchiveInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    reason: nullableText(500),
  })
  .strict()

export const surveyAttachmentBindInputSchema = z
  .object({
    surveyId: identifierSchema,
    objectId: identifierSchema,
    title: nullableText(300),
    position: positionSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const surveyAttachmentUnbindInputSchema = z
  .object({
    surveyId: identifierSchema,
    attachmentId: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export type SurveyLifecycle = z.infer<typeof surveyLifecycleSchema>
export type SurveyPublicLifecycle = z.infer<typeof surveyPublicLifecycleSchema>
export type SurveyVisibility = z.infer<typeof surveyVisibilitySchema>
export type SurveyQuestionType = z.infer<typeof surveyQuestionTypeSchema>
export type SurveyReaction = z.infer<typeof surveyReactionSchema>
export type SurveyAgeBand = z.infer<typeof surveyAgeBandSchema>
export type SurveyGenderResponse = z.infer<typeof surveyGenderResponseSchema>
export type SurveyCategory = z.infer<typeof surveyCategorySchema>
export type SurveyCategoryWrite = z.infer<typeof surveyCategoryWriteSchema>
export type SurveyAboutPublic = z.infer<typeof surveyAboutPublicSchema>
export type SurveyAboutAdmin = z.infer<typeof surveyAboutAdminSchema>
export type SurveyAttachment = z.infer<typeof surveyAttachmentSchema>
export type SurveyQuestionWrite = z.infer<typeof surveyQuestionWriteSchema>
export type SurveyQuestion = z.infer<typeof surveyQuestionSchema>
export type SurveyCreate = z.infer<typeof surveyCreateSchema>
export type SurveyUpdateDraft = z.infer<typeof surveyUpdateDraftSchema>
export type SurveyPublicCard = z.infer<typeof surveyPublicCardSchema>
export type SurveyPublicDetail = z.infer<typeof surveyPublicDetailSchema>
export type SurveyAdminCard = z.infer<typeof surveyAdminCardSchema>
export type SurveyAdminDetail = z.infer<typeof surveyAdminDetailSchema>
export type SurveyPublicListInput = z.infer<typeof surveyPublicListInputSchema>
export type SurveyPublicList = z.infer<typeof surveyPublicListSchema>
export type SurveyAdminListInput = z.infer<typeof surveyAdminListInputSchema>
export type SurveyAdminList = z.infer<typeof surveyAdminListSchema>
export type SurveyDemographicResponse = z.infer<
  typeof surveyDemographicResponseSchema
>
export type SurveyDemographicSnapshot = z.infer<
  typeof surveyDemographicSnapshotSchema
>
export type SurveyAnswerInput = z.infer<typeof surveyAnswerInputSchema>
export type SurveySubmissionCreate = z.infer<
  typeof surveySubmissionCreateSchema
>
export type SurveySubmission = z.infer<typeof surveySubmissionSchema>
export type SurveySubmissionState = z.infer<typeof surveySubmissionStateSchema>
export type SurveyCommentTarget = z.infer<typeof surveyCommentTargetSchema>
export type SurveyReactionTarget = z.infer<typeof surveyReactionTargetSchema>
export type SurveyCommentCreate = z.infer<typeof surveyCommentCreateSchema>
export type SurveyComment = z.infer<typeof surveyCommentSchema>
export type SurveyReactionInput = z.infer<typeof surveyReactionInputSchema>
export type SurveyReactionResult = z.infer<typeof surveyReactionResultSchema>
export type SurveyResults = z.infer<typeof surveyResultsSchema>
export type SurveyWriteDocument = TiptapDocument

export { emptyTiptapDocument as emptySurveyDocument }

const emptyInputSchema = z.object({}).strict()
const surveyIdentifierInputSchema = z
  .object({ surveyId: identifierSchema })
  .strict()
const identifierInputSchema = z.object({ id: identifierSchema }).strict()
const publicSurveyLookupInputSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/^[A-Za-z0-9_-]+$/u),
  })
  .strict()

const publicReadErrors = {
  NOT_FOUND: { message: 'Survey is disabled or the content was not found.' },
} as const

const memberReadErrors = {
  ...publicReadErrors,
  UNAUTHORIZED: { message: 'Municipality membership is required.' },
  FORBIDDEN: { message: 'Survey participation is not allowed.' },
} as const

const memberWriteErrors = {
  ...memberReadErrors,
  CONFLICT: {
    message:
      'The Survey is not accepting participation or the member already submitted.',
  },
} as const

const adminReadErrors = {
  FEATURE_DISABLED: { message: 'Survey is disabled for this municipality.' },
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Survey permission is required.' },
} as const

const writeErrors = {
  ...adminReadErrors,
  NOT_FOUND: { message: 'The Survey record or reference was not found.' },
  CONFLICT: {
    message:
      'The revision, lifecycle, schedule, ownership, or relation conflicts.',
  },
} as const

export const surveyContract = {
  public: {
    overview: oc
      .errors(publicReadErrors)
      .input(emptyInputSchema)
      .output(surveyOverviewSchema),
    about: oc
      .errors(publicReadErrors)
      .input(emptyInputSchema)
      .output(surveyAboutPublicSchema),
    surveys: {
      list: oc
        .errors(publicReadErrors)
        .input(surveyPublicListInputSchema)
        .output(surveyPublicListSchema),
      get: oc
        .errors(publicReadErrors)
        .input(publicSurveyLookupInputSchema)
        .output(surveyPublicDetailSchema),
    },
    results: {
      get: oc
        .errors(publicReadErrors)
        .input(surveyIdentifierInputSchema)
        .output(surveyResultsSchema),
    },
    comments: {
      list: oc
        .errors(publicReadErrors)
        .input(surveyCommentListInputSchema)
        .output(surveyCommentListSchema),
    },
  },
  member: {
    submissions: {
      state: oc
        .errors(memberReadErrors)
        .input(surveyIdentifierInputSchema)
        .output(surveySubmissionStateSchema),
      submit: oc
        .errors(memberWriteErrors)
        .input(surveySubmissionCreateSchema)
        .output(surveySubmissionSchema),
    },
    results: {
      get: oc
        .errors(memberReadErrors)
        .input(surveyIdentifierInputSchema)
        .output(surveyResultsSchema),
    },
    comments: {
      create: oc
        .errors(memberWriteErrors)
        .input(surveyCommentCreateSchema)
        .output(surveyCommentReplySchema),
    },
    reactions: {
      set: oc
        .errors(memberWriteErrors)
        .input(surveyReactionInputSchema)
        .output(surveyReactionResultSchema),
      remove: oc
        .errors(memberWriteErrors)
        .input(surveyReactionRemoveSchema)
        .output(surveyReactionResultSchema),
    },
  },
  admin: {
    references: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(surveyAdminReferencesSchema),
    about: {
      get: oc
        .errors(adminReadErrors)
        .input(emptyInputSchema)
        .output(surveyAboutAdminSchema),
      update: oc
        .errors(writeErrors)
        .input(surveyAboutUpdateSchema)
        .output(surveyAboutAdminSchema),
    },
    surveys: {
      list: oc
        .errors(adminReadErrors)
        .input(surveyAdminListInputSchema)
        .output(surveyAdminListSchema),
      get: oc
        .errors(adminReadErrors)
        .input(identifierInputSchema)
        .output(surveyAdminDetailSchema),
      create: oc
        .errors(writeErrors)
        .input(surveyCreateSchema)
        .output(surveyAdminDetailSchema),
      updateDraft: oc
        .errors(writeErrors)
        .input(surveyUpdateDraftSchema)
        .output(surveyAdminDetailSchema),
      schedule: oc
        .errors(writeErrors)
        .input(surveyScheduleInputSchema)
        .output(surveyAdminDetailSchema),
      startNow: oc
        .errors(writeErrors)
        .input(surveyStartNowInputSchema)
        .output(surveyAdminDetailSchema),
      show: oc
        .errors(writeErrors)
        .input(surveyRevisionInputSchema)
        .output(surveyAdminDetailSchema),
      hide: oc
        .errors(writeErrors)
        .input(surveyRevisionInputSchema)
        .output(surveyAdminDetailSchema),
      finishNow: oc
        .errors(writeErrors)
        .input(surveyFinishNowInputSchema)
        .output(surveyAdminDetailSchema),
      archive: oc
        .errors(writeErrors)
        .input(surveyArchiveInputSchema)
        .output(surveyAdminDetailSchema),
    },
    results: {
      get: oc
        .errors(adminReadErrors)
        .input(surveyIdentifierInputSchema)
        .output(surveyResultsSchema),
      submissions: oc
        .errors(adminReadErrors)
        .input(surveyAdminSubmissionListInputSchema)
        .output(surveyAdminSubmissionListSchema),
      textAnswers: oc
        .errors(adminReadErrors)
        .input(surveyAdminTextAnswerListInputSchema)
        .output(surveyAdminTextAnswerListSchema),
    },
    comments: {
      list: oc
        .errors(adminReadErrors)
        .input(surveyAdminCommentListInputSchema)
        .output(surveyAdminCommentListSchema),
      moderate: oc
        .errors(writeErrors)
        .input(surveyCommentModerationInputSchema)
        .output(surveyAdminCommentSchema),
      reactions: oc
        .errors(adminReadErrors)
        .input(surveyAdminReactionListInputSchema)
        .output(surveyAdminReactionListSchema),
    },
    attachments: {
      bind: oc
        .errors(writeErrors)
        .input(surveyAttachmentBindInputSchema)
        .output(surveyAdminDetailSchema),
      unbind: oc
        .errors(writeErrors)
        .input(surveyAttachmentUnbindInputSchema)
        .output(surveyAdminDetailSchema),
    },
    categories: {
      list: oc
        .errors(adminReadErrors)
        .input(
          z.object({ includeInactive: z.boolean().default(true) }).strict(),
        )
        .output(z.array(surveyCategorySchema).max(500)),
      create: oc
        .errors(writeErrors)
        .input(surveyCategoryWriteSchema)
        .output(surveyCategorySchema),
      update: oc
        .errors(writeErrors)
        .input(surveyCategoryUpdateSchema)
        .output(surveyCategorySchema),
      archive: oc
        .errors(writeErrors)
        .input(surveyCategoryArchiveSchema)
        .output(surveyCategorySchema),
    },
  },
}

export type SurveyContractClient = ContractRouterClient<typeof surveyContract>
