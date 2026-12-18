import {
  landingContributionKeySchema,
  landingExternalUrlSchema,
  landingFeatureKeySchema,
  landingYoutubeVideoIdSchema,
} from '@dosvit/contracts/landing'
import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { LandingImportError } from './landing-error'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyId = z.string().min(1).max(500)
const reason = z.string().trim().min(1).max(1_000)

const decisionsSchema = z
  .object({
    format: z.literal('dosvit-landing-decisions/v1'),
    municipalityId: z.string().uuid(),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.enum(['0.3.3-beta.7', '0.3.3-beta.8']),
    sourceExportChecksum: checksum,
    physicalDatabaseFingerprint: checksum,
    review: z
      .object({
        reviewId: z.string().trim().min(1).max(200),
        reviewedAt: z.string().datetime({ offset: true }),
        reviewer: z.string().trim().min(1).max(200),
      })
      .strict(),
    settingsSingleton: z
      .object({
        sourceSettingsIdsChecksum: checksum,
        selectedSettingsId: legacyId.nullable(),
        reason,
      })
      .strict(),
    translations: z.array(
      z
        .object({
          entityType: z.enum(['Informer', 'GalleryItem', 'Link']),
          ownerId: legacyId,
          candidateTranslationIdsChecksum: checksum,
          selectedTranslationId: legacyId.nullable(),
          reason,
        })
        .strict(),
    ),
    urls: z.array(
      z
        .object({
          entityType: z.enum(['Partner', 'Link']),
          legacyId,
          sourceValue: z.string().max(100_000),
          targetUrl: landingExternalUrlSchema,
          reason,
        })
        .strict(),
    ),
    videos: z.array(
      z
        .object({
          settingsId: legacyId,
          sourceValue: z.string().max(100_000).nullable(),
          youtubeVideoId: landingYoutubeVideoIdSchema.nullable(),
          reason,
        })
        .strict(),
    ),
    tileMappings: z.array(
      z
        .object({
          tileId: legacyId,
          sourceApplicationName: z.string().min(1).max(500),
          targetFeatureKey: landingFeatureKeySchema,
          reason,
        })
        .strict(),
    ),
    widgetMappings: z.array(
      z
        .object({
          widgetId: legacyId,
          sourceApplicationName: z.string().min(1).max(500),
          sourceName: z.string().min(1).max(500),
          targetContributionKey: landingContributionKeySchema,
          reason,
        })
        .strict(),
    ),
    partnerLabels: z.array(
      z
        .object({
          partnerId: legacyId,
          label: z.string().trim().min(1).max(200),
          reason,
        })
        .strict(),
    ),
    galleryOrders: z.array(
      z
        .object({
          galleryId: legacyId,
          sourceItemsChecksum: checksum,
          sourceOrderingChecksum: checksum,
          orderedItemIds: z.array(legacyId).max(100_000),
          reason,
        })
        .strict(),
    ),
    welcomeTextReplacements: z.array(
      z
        .object({
          settingsId: legacyId,
          sourceTextSha256: checksum,
          targetText: z.string().trim().min(1).max(300),
          reason,
        })
        .strict(),
    ),
    optionalCoverOmissions: z.array(
      z.object({ settingsId: legacyId, fileId: legacyId, reason }).strict(),
    ),
  })
  .strict()

export type LandingTransformDecisions = z.infer<typeof decisionsSchema>

const assertUnique = (values: readonly string[], kind: string): void => {
  if (new Set(values).size === values.length) return
  throw new LandingImportError(
    'LANDING_DECISION_CONFLICT',
    `Landing ${kind} decisions contain duplicate identities`,
  )
}

export const parseLandingTransformDecisions = (
  input: unknown,
): LandingTransformDecisions => {
  const parsed = decisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new LandingImportError(
      'LANDING_DECISIONS_INVALID',
      'Landing transform decisions do not match the strict schema',
    )
  }
  const decisions = parsed.data
  assertUnique(
    decisions.translations.map(
      ({ entityType, ownerId }) => `${entityType}:${ownerId}`,
    ),
    'translation',
  )
  assertUnique(
    decisions.urls.map(({ entityType, legacyId: id }) => `${entityType}:${id}`),
    'URL',
  )
  assertUnique(
    decisions.videos.map(({ settingsId }) => settingsId),
    'video',
  )
  assertUnique(
    decisions.tileMappings.map(({ tileId }) => tileId),
    'Tile mapping',
  )
  assertUnique(
    decisions.widgetMappings.map(({ widgetId }) => widgetId),
    'Widget mapping',
  )
  assertUnique(
    decisions.partnerLabels.map(({ partnerId }) => partnerId),
    'Partner-label',
  )
  assertUnique(
    decisions.galleryOrders.map(({ galleryId }) => galleryId),
    'Gallery-order',
  )
  for (const order of decisions.galleryOrders) {
    assertUnique(order.orderedItemIds, 'Gallery ordered item')
  }
  assertUnique(
    decisions.welcomeTextReplacements.map(({ settingsId }) => settingsId),
    'welcome-text replacement',
  )
  assertUnique(
    decisions.optionalCoverOmissions.map(
      ({ settingsId, fileId }) => `${settingsId}:${fileId}`,
    ),
    'optional-cover omission',
  )
  return decisions
}

export const checksumLandingTransformDecisions = (
  decisions: LandingTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
