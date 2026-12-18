import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { NewsImportError } from './news-error'
import { newsServingVersion } from './news-version'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyId = z.string().min(1).max(500)

const decisionsSchema = z
  .object({
    format: z.literal('dosvit-news-decisions/v1'),
    municipalityId: z.string().uuid(),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.literal(newsServingVersion),
    sourceExportChecksum: checksum,
    physicalDatabaseFingerprint: checksum,
    review: z
      .object({
        reviewId: z.string().min(1).max(200),
        reviewedAt: z.string().datetime({ offset: true }),
        reviewer: z.string().min(1).max(200),
      })
      .strict(),
    documentMappings: z.array(
      z.object({ legacyId, targetId: z.string().uuid() }).strict(),
    ),
    documentRelationExceptions: z.array(
      z
        .object({
          articleId: legacyId,
          tempIdsChecksum: checksum,
          mirrorIdsChecksum: checksum,
          authoritativeLegacyIds: z.array(legacyId).max(100_000),
          reason: z.string().min(1).max(1_000),
        })
        .strict(),
    ),
    selectedPinnedArticleId: legacyId.nullable(),
    pinHighlightResolutions: z.array(
      z
        .object({
          articleId: legacyId,
          keep: z.enum(['pinned', 'highlighted', 'neither']),
          reason: z.string().min(1).max(1_000),
        })
        .strict(),
    ),
    richTextReplacements: z.array(
      z
        .object({
          translationId: legacyId,
          sourceBodySha256: checksum,
          replacementHtml: z.string().max(5_000_000),
          reason: z.string().min(1).max(1_000),
        })
        .strict(),
    ),
  })
  .strict()

export type NewsTransformDecisions = z.infer<typeof decisionsSchema>

const assertUnique = (values: readonly string[], kind: string): void => {
  if (new Set(values).size === values.length) return
  throw new NewsImportError(
    'NEWS_DECISION_CONFLICT',
    `News ${kind} decisions contain duplicate identities`,
  )
}

export const parseNewsTransformDecisions = (
  input: unknown,
): NewsTransformDecisions => {
  const parsed = decisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new NewsImportError(
      'NEWS_DECISIONS_INVALID',
      'News transform decisions do not match the strict schema',
    )
  }
  const decisions = parsed.data
  assertUnique(
    decisions.documentMappings.map(({ legacyId: id }) => id),
    'document legacy-ID mapping',
  )
  assertUnique(
    decisions.documentMappings.map(({ targetId }) => targetId),
    'document target-ID mapping',
  )
  assertUnique(
    decisions.documentRelationExceptions.map(({ articleId }) => articleId),
    'document relation exception',
  )
  assertUnique(
    decisions.pinHighlightResolutions.map(({ articleId }) => articleId),
    'editorial conflict resolution',
  )
  assertUnique(
    decisions.richTextReplacements.map(({ translationId }) => translationId),
    'rich-text replacement',
  )
  for (const exception of decisions.documentRelationExceptions) {
    assertUnique(
      exception.authoritativeLegacyIds,
      'authoritative document relation',
    )
  }
  return decisions
}

export const checksumNewsTransformDecisions = (
  decisions: NewsTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
