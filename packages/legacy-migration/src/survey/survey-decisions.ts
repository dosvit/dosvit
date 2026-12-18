import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { SurveyImportError } from './survey-error'
import { surveyServingVersion } from './survey-version'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyId = z.string().min(1).max(500)
const timestamp = z
  .string()
  .datetime({ offset: true })
  .refine((value) => (value.match(/\.(\d+)/u)?.[1]?.length ?? 0) <= 6, {
    message: 'Survey decision timestamps support at most microsecond precision',
  })
  .transform((value) => {
    const parsed = new Date(value)
    const fraction = (value.match(/\.(\d+)/u)?.[1] ?? '').padEnd(6, '0')
    return `${parsed.toISOString().slice(0, 23)}${fraction.slice(3, 6)}Z`
  })

const translationSelection = z
  .object({
    kind: z.enum(['about', 'category']),
    ownerId: legacyId,
    translationId: legacyId,
  })
  .strict()

const actorMapping = z
  .object({
    legacyActorId: legacyId,
    targetActorId: z.string().uuid(),
    targetDisplayName: z.string().trim().min(1).max(300),
    evidence: z.string().trim().min(1).max(2_000),
  })
  .strict()

const documentMapping = z
  .object({
    legacyDocumentId: legacyId,
    targetDocumentId: z.string().uuid(),
  })
  .strict()

const categoryStateResolution = z
  .object({
    categoryId: legacyId,
    isActive: z.boolean(),
    rationale: z.string().trim().min(1).max(2_000),
  })
  .strict()

const surveyQuestionOrder = z
  .object({
    surveyId: legacyId,
    questionIds: z.array(legacyId).max(1_000_000),
  })
  .strict()
const questionVariantOrder = z
  .object({
    questionId: legacyId,
    variantIds: z.array(legacyId).max(1_000_000),
  })
  .strict()
const surveyAttachmentOrder = z
  .object({
    surveyId: legacyId,
    attachmentIds: z.array(legacyId).max(1_000_000),
  })
  .strict()

const lifecycleResolution = z
  .object({
    surveyId: legacyId,
    lifecycle: z.enum(['draft', 'scheduled', 'active', 'finished']),
    visibility: z.enum(['public', 'hidden']),
    startsAt: timestamp.nullable(),
    endsAt: timestamp.nullable(),
    finishedAt: timestamp.nullable(),
    manualFinishReason: z.string().trim().min(1).max(500).nullable(),
    commentsEnabled: z.boolean(),
    collectsDemographics: z.boolean(),
    rationale: z.string().trim().min(1).max(2_000),
  })
  .strict()

const demographicDecision = z.discriminatedUnion('disposition', [
  z
    .object({
      disposition: z.literal('snapshot'),
      surveyId: legacyId,
      legacyActorId: legacyId,
      ageBand: z.enum([
        'UP_TO_18',
        '19_TO_25',
        '26_TO_40',
        '41_TO_60',
        'OVER_60',
        'UNDISCLOSED',
      ]),
      gender: z.enum(['FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED']),
      consentVersion: z.string().trim().min(1).max(100),
      capturedAt: timestamp,
      evidence: z.string().trim().min(1).max(2_000),
    })
    .strict(),
  z
    .object({
      disposition: z.literal('not-available-in-survey-database'),
      surveyId: legacyId,
      legacyActorId: legacyId,
      evidence: z.string().trim().min(1).max(2_000),
    })
    .strict(),
])

const richTextReplacement = z
  .object({
    kind: z.enum(['about', 'survey-description']),
    legacyId,
    sourceSha256: checksum,
    replacementHtml: z.string().max(5_000_000),
  })
  .strict()

const valueReplacement = z
  .object({
    kind: z.enum([
      'category-slug',
      'category-color',
      'category-name',
      'survey-title',
      'question-title',
      'variant-title',
      'comment-message',
      'response-text',
      'attachment-filename',
    ]),
    legacyId,
    sourceSha256: checksum,
    targetValue: z.string().max(1_000_000),
    rationale: z.string().trim().min(1).max(2_000),
  })
  .strict()

const ambiguousTimestampApproval = z
  .object({
    path: z.string().min(1).max(1_000),
    raw: z.string().min(1).max(100),
    instant: timestamp,
    reason: z.string().trim().min(1).max(2_000),
  })
  .strict()

const decisionsSchema = z
  .object({
    format: z.literal('dosvit-survey-decisions/v1'),
    municipalityId: z.string().uuid(),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.literal(surveyServingVersion),
    sourceExportChecksum: checksum,
    physicalDatabaseFingerprint: checksum,
    sourceTimezone: z.string().min(1).max(100),
    mysqlSessionTimeZone: z.string().min(1).max(100),
    review: z
      .object({
        reviewId: z.string().min(1).max(200),
        changeTicket: z.string().min(1).max(200),
        reviewedBy: z.string().min(1).max(200),
        reviewedAt: timestamp,
      })
      .strict(),
    policies: z
      .object({
        translation: z.literal(
          'single-reviewed-uk-source-row-other-locales-evidence-only',
        ),
        mysqlDateTime: z.literal('raw-source-timezone-and-utc-instant'),
        lifecycle: z.literal('reviewed-per-survey-no-inference'),
        ordering: z.literal('reviewed-explicit-source-relation-order'),
        questionnaire: z.literal(
          'single-exactly-one-multiple-one-to-all-text-max-5000',
        ),
        questionnaireTimestamps: z.literal('source-evidence-only'),
        submissions: z.literal(
          'group-by-survey-and-reviewed-target-actor-one-answer-per-question',
        ),
        demographics: z.literal(
          'reviewed-snapshot-or-explicit-source-unavailability',
        ),
        textAnswers: z.literal(
          'retain-exact-private-to-participant-and-authorized-admin',
        ),
        responseTimestamps: z.literal(
          'submission-max-created-at-individual-values-source-evidence-only',
        ),
        commentsAndReactions: z.literal('retain-exact-no-survey-level-likes'),
        documents: z.literal(
          'mirror-and-temp-set-equality-position-retained-in-source-evidence',
        ),
        media: z.literal('verified-bytes-before-ready-metadata'),
        richText: z.literal('allowlisted-html-to-tiptap'),
        routeContinuity: z.literal(
          'legacy-id-public-lookup-canonical-uuid-redirect',
        ),
      })
      .strict(),
    localeAliases: z
      .array(z.enum(['uk', 'uk-ua']))
      .min(1)
      .max(2),
    translationSelections: z.array(translationSelection).max(5_000_000),
    actorMappings: z.array(actorMapping).max(100_000_000),
    documentMappings: z.array(documentMapping).max(20_000_000),
    categoryStateResolutions: z.array(categoryStateResolution).max(1_000_000),
    surveyQuestionOrder: z.array(surveyQuestionOrder).max(5_000_000),
    questionVariantOrder: z.array(questionVariantOrder).max(10_000_000),
    surveyAttachmentOrder: z.array(surveyAttachmentOrder).max(5_000_000),
    lifecycleResolutions: z.array(lifecycleResolution).max(5_000_000),
    demographicDecisions: z.array(demographicDecision).max(100_000_000),
    richTextReplacements: z.array(richTextReplacement).max(5_000_000),
    valueReplacements: z.array(valueReplacement).max(100_000_000),
    ambiguousTimestampApprovals: z
      .array(ambiguousTimestampApproval)
      .max(100_000_000),
  })
  .strict()

export type SurveyTransformDecisions = z.infer<typeof decisionsSchema>

const duplicate = (values: readonly string[], label: string): void => {
  if (new Set(values).size !== values.length) {
    throw new SurveyImportError(
      'SURVEY_DECISIONS_DUPLICATE',
      `Survey decisions contain duplicate ${label}`,
    )
  }
}

const freeze = <Value>(value: Value): Value => {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) {
    return value
  }
  for (const child of Object.values(value)) freeze(child)
  return Object.freeze(value)
}

export const parseSurveyTransformDecisions = (
  input: unknown,
): SurveyTransformDecisions => {
  const parsed = decisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new SurveyImportError(
      'SURVEY_DECISIONS_INVALID',
      'Survey decisions do not match the strict reviewed contract',
    )
  }
  const value = parsed.data
  duplicate(value.localeAliases, 'locale alias')
  duplicate(
    value.translationSelections.map(
      ({ kind, ownerId }) => `${kind}:${ownerId}`,
    ),
    'translation selection',
  )
  duplicate(
    value.actorMappings.map(({ legacyActorId }) => legacyActorId),
    'legacy actor mapping',
  )
  duplicate(
    value.actorMappings.map(({ targetActorId }) => targetActorId),
    'target actor mapping',
  )
  duplicate(
    value.documentMappings.map(({ legacyDocumentId }) => legacyDocumentId),
    'legacy Document mapping',
  )
  duplicate(
    value.documentMappings.map(({ targetDocumentId }) => targetDocumentId),
    'target Document mapping',
  )
  duplicate(
    value.categoryStateResolutions.map(({ categoryId }) => categoryId),
    'Category state resolution',
  )
  duplicate(
    value.surveyQuestionOrder.map((entry) => entry.surveyId),
    'Survey question order',
  )
  duplicate(
    value.questionVariantOrder.map((entry) => entry.questionId),
    'Question variant order',
  )
  duplicate(
    value.surveyAttachmentOrder.map((entry) => entry.surveyId),
    'Survey attachment order',
  )
  duplicate(
    value.lifecycleResolutions.map(({ surveyId }) => surveyId),
    'Survey lifecycle resolution',
  )
  duplicate(
    value.demographicDecisions.map(
      ({ surveyId, legacyActorId }) => `${surveyId}:${legacyActorId}`,
    ),
    'demographic decision',
  )
  duplicate(
    value.richTextReplacements.map(({ kind, legacyId: id }) => `${kind}:${id}`),
    'rich-text replacement',
  )
  duplicate(
    value.valueReplacements.map(({ kind, legacyId: id }) => `${kind}:${id}`),
    'value replacement',
  )
  duplicate(
    value.ambiguousTimestampApprovals.map(({ path }) => path),
    'ambiguous timestamp approval',
  )
  return freeze(value)
}

export const checksumSurveyTransformDecisions = (
  decisions: SurveyTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
