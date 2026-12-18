import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { GenderEqualityImportError } from './gender-equality-error'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyIdSchema = z.string().min(1).max(500)
const timestampSchema = z.string().datetime({ offset: true })

const tagResolutionSchema = z.discriminatedUnion('resolution', [
  z
    .object({
      resolution: z.literal('mapped'),
      expectedLegacyTagId: legacyIdSchema,
      targetTagId: z.string().uuid(),
      reasonCode: z.string().min(1).max(200),
    })
    .strict(),
  z
    .object({
      resolution: z.literal('cleared'),
      expectedLegacyTagId: legacyIdSchema,
      targetTagId: z.null(),
      reasonCode: z.string().min(1).max(200),
    })
    .strict(),
])

const decisionsSchema = z
  .object({
    format: z.literal('dosvit-gender-equality-decisions/v1'),
    municipalityId: z.string().uuid(),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.literal('0.0.1-beta.2'),
    sourceExportChecksum: checksumSchema,
    physicalDatabaseFingerprint: checksumSchema,
    review: z
      .object({
        reviewId: z.string().min(1).max(200),
        changeTicket: z.string().min(1).max(200),
        reviewedAt: timestampSchema,
      })
      .strict(),
    settings: z
      .object({
        selectedSourceId: legacyIdSchema.nullable(),
        discardedSourceIds: z.array(legacyIdSchema).max(10_000),
        newsTag: tagResolutionSchema.nullable(),
        documentsTag: tagResolutionSchema.nullable(),
      })
      .strict(),
    richTextReplacements: z
      .array(
        z
          .object({
            articleId: legacyIdSchema,
            sourceBodySha256: checksumSchema,
            replacementHtml: z.string().max(2_000_000),
            reasonCode: z.string().min(1).max(200),
          })
          .strict(),
      )
      .max(100_000),
  })
  .strict()

export type GenderEqualityTransformDecisions = z.infer<typeof decisionsSchema>
export type GenderEqualityTagResolution = NonNullable<
  GenderEqualityTransformDecisions['settings']['newsTag']
>

export const parseGenderEqualityTransformDecisions = (
  input: unknown,
): GenderEqualityTransformDecisions => {
  const parsed = decisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_DECISIONS_SHAPE_INVALID',
      'Gender Equality decisions do not match the strict reviewed shape',
    )
  }
  const decisions = parsed.data
  const discarded = decisions.settings.discardedSourceIds
  if (new Set(discarded).size !== discarded.length) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_DECISIONS_DUPLICATE',
      'Gender Equality discarded Settings identities must be unique',
    )
  }
  const replacements = decisions.richTextReplacements.map(
    ({ articleId }) => articleId,
  )
  if (new Set(replacements).size !== replacements.length) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_DECISIONS_DUPLICATE',
      'Gender Equality rich-text decisions must be unique per Article',
    )
  }
  return decisions
}

export const parseGenderEqualityTransformDecisionsJson = (
  rawJson: string,
): GenderEqualityTransformDecisions => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_DECISIONS_JSON_INVALID',
      'Gender Equality decisions are not valid JSON',
    )
  }
  return parseGenderEqualityTransformDecisions(input)
}

export const checksumGenderEqualityTransformDecisions = (
  decisions: GenderEqualityTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
