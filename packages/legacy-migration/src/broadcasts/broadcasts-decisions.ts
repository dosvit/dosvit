import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { BroadcastsImportError } from './broadcasts-error'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyId = z.string().min(1).max(500)
const timestamp = z.string().datetime({ offset: true })
const sourceVersion = z.enum(['0.0.4-beta.12', '0.0.4-beta.13'])
const sourceKind = z.enum(['BOARD_MEETINGS', 'SURVEILLANCE'])
const targetKind = z.enum(['board_meeting', 'surveillance'])

const aboutSelectionSchema = z
  .object({
    kind: targetKind,
    sourceAboutId: legacyId.nullable(),
    sourceTranslationId: legacyId.nullable(),
    timestampSource: z.enum(['about', 'translation']).nullable(),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const governanceMappingSchema = z
  .object({
    videoId: legacyId,
    expectedSession: z.number().int().nullable(),
    expectedConvocation: z.string().max(2_000).nullable(),
    targetSessionId: z.string().uuid().nullable(),
    targetConvocationId: z.string().uuid().nullable(),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const youtubeResolutionSchema = z
  .object({
    videoId: legacyId,
    expectedUrl: z.string().max(10_000).nullable(),
    expectedVideoId: z.string().max(2_000).nullable(),
    targetYoutubeVideoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/u),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const richTextReplacementSchema = z
  .object({
    translationId: legacyId,
    sourceBodySha256: checksum,
    replacementHtml: z.string().max(2_000_000),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const decisionsSchema = z
  .object({
    format: z.literal('dosvit-broadcasts-decisions/v1'),
    municipalityId: z.string().uuid(),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion,
    sourceExportChecksum: checksum,
    physicalDatabaseFingerprint: checksum,
    sourceTimezone: z.string().min(1).max(100),
    mysqlSessionTimeZone: z.string().min(1).max(100),
    review: z
      .object({
        reviewId: z.string().min(1).max(200),
        changeTicket: z.string().min(1).max(200),
        reviewedAt: timestamp,
      })
      .strict(),
    aboutSelections: z.array(aboutSelectionSchema).length(2),
    discardedAboutIds: z.array(legacyId).max(10_000),
    discardedTranslationIds: z.array(legacyId).max(100_000),
    discardedFileIds: z.array(legacyId).max(100_000),
    governanceMappings: z.array(governanceMappingSchema).max(100_000),
    youtubeResolutions: z.array(youtubeResolutionSchema).max(100_000),
    richTextReplacements: z.array(richTextReplacementSchema).max(100_000),
  })
  .strict()

export type BroadcastsTransformDecisions = z.infer<typeof decisionsSchema>
export type BroadcastsAboutSelection =
  BroadcastsTransformDecisions['aboutSelections'][number]
export type BroadcastsGovernanceMapping =
  BroadcastsTransformDecisions['governanceMappings'][number]
export type BroadcastsYoutubeResolution =
  BroadcastsTransformDecisions['youtubeResolutions'][number]

const assertUnique = (values: readonly string[], label: string): void => {
  if (new Set(values).size !== values.length) {
    throw new BroadcastsImportError(
      'BROADCASTS_DECISIONS_DUPLICATE',
      `Broadcasts decisions contain duplicate ${label}`,
    )
  }
}

export const parseBroadcastsTransformDecisions = (
  input: unknown,
): BroadcastsTransformDecisions => {
  const parsed = decisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new BroadcastsImportError(
      'BROADCASTS_DECISIONS_SHAPE_INVALID',
      'Broadcasts decisions do not match the strict reviewed shape',
    )
  }
  const decisions = parsed.data
  assertUnique(
    decisions.aboutSelections.map(({ kind }) => kind),
    'About kinds',
  )
  if (
    !decisions.aboutSelections.some(({ kind }) => kind === 'board_meeting') ||
    !decisions.aboutSelections.some(({ kind }) => kind === 'surveillance')
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_DECISIONS_ABOUT_INCOMPLETE',
      'Broadcasts decisions must select both About kinds exactly once',
    )
  }
  for (const selection of decisions.aboutSelections) {
    const empty =
      selection.sourceAboutId === null &&
      selection.sourceTranslationId === null &&
      selection.timestampSource === null
    const selected =
      selection.sourceAboutId !== null &&
      selection.sourceTranslationId !== null &&
      selection.timestampSource !== null
    if (!empty && !selected) {
      throw new BroadcastsImportError(
        'BROADCASTS_DECISIONS_ABOUT_INCOMPLETE',
        'Broadcasts About decision must be fully selected or explicitly empty',
      )
    }
  }
  assertUnique(decisions.discardedAboutIds, 'discarded About IDs')
  assertUnique(
    decisions.discardedTranslationIds,
    'discarded AboutTranslation IDs',
  )
  assertUnique(decisions.discardedFileIds, 'discarded File IDs')
  assertUnique(
    decisions.governanceMappings.map(({ videoId }) => videoId),
    'governance Video IDs',
  )
  assertUnique(
    decisions.youtubeResolutions.map(({ videoId }) => videoId),
    'YouTube-resolution Video IDs',
  )
  assertUnique(
    decisions.richTextReplacements.map(({ translationId }) => translationId),
    'rich-text replacement IDs',
  )
  return decisions
}

export const parseBroadcastsTransformDecisionsJson = (
  rawJson: string,
): BroadcastsTransformDecisions => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new BroadcastsImportError(
      'BROADCASTS_DECISIONS_JSON_INVALID',
      'Broadcasts decisions are not valid JSON',
    )
  }
  return parseBroadcastsTransformDecisions(input)
}

export const checksumBroadcastsTransformDecisions = (
  decisions: BroadcastsTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)

export const legacyKindForTarget = (
  kind: BroadcastsAboutSelection['kind'],
): z.infer<typeof sourceKind> =>
  kind === 'board_meeting' ? 'BOARD_MEETINGS' : 'SURVEILLANCE'
