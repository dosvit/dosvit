import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { PublicDiscussionsImportError } from './public-discussions-error'
import { publicDiscussionsServingVersion } from './public-discussions-version'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const identifier = z.string().min(1).max(500)
const targetId = z.string().uuid()
const timestamp = z.string().datetime({ offset: true })
const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

const mapping = z.object({ legacyId: identifier, targetId }).strict()

const referenceMapping = mapping
  .extend({
    targetLabel: z.string().trim().min(1).max(500),
  })
  .strict()

const address = z
  .object({
    displayLabel: z.string().trim().min(1).max(1_000),
    country: nullableText(200),
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/u)
      .nullable(),
    region: nullableText(300),
    district: nullableText(300),
    locality: z.string().trim().min(1).max(300),
    street: z.string().trim().min(1).max(300),
    building: z.string().trim().min(1).max(80),
    apartment: nullableText(80),
    postcode: nullableText(20),
    provider: z.literal('manual'),
    providerPlaceId: z.null(),
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
  })
  .strict()
  .refine(
    (value) =>
      (value.latitude === null && value.longitude === null) ||
      (value.latitude !== null && value.longitude !== null),
    { path: ['longitude'], message: 'Coordinates must be supplied as a pair' },
  )

const decisionsSchema = z
  .object({
    format: z.literal('dosvit-public-discussions-decisions/v1'),
    municipalityId: z.string().uuid(),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.literal(publicDiscussionsServingVersion),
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
        lifecycle: z.literal(
          'preserve-valid-status-and-dates-review-every-unrepresentable-row',
        ),
        visibility: z.literal('active-public-inactive-hidden'),
        reference: z.literal(
          'explicit-discriminator-and-owning-feature-mapping-only',
        ),
        actor: z.literal(
          'external-user-mirror-to-tenant-actor-and-logto-identity',
        ),
        participation: z.literal(
          'preserve-every-comment-and-reaction-no-silent-deduplication',
        ),
        relationOrder: z.literal('source-edge-key-then-child-id'),
        relatedTemp: z.literal(
          'resolved-act-identities-retained-as-mapping-evidence',
        ),
        address: z.literal('legacy-evidence-normalized-as-manual-address'),
        media: z.literal('verified-image-bytes-before-ready-metadata'),
        richText: z.literal(
          'allowlisted-html-to-managed-tiptap-with-loss-reporting',
        ),
        routes: z.literal('canonical-uuid-and-safe-legacy-id-alias'),
      })
      .strict(),
    datasetClassification: z.enum(['fictional', 'production']),
    productionParticipantApproval: z
      .object({
        approved: z.literal(true),
        decisionRecord: z.string().trim().min(1).max(2_000),
        retentionPolicyReference: z.string().trim().min(1).max(2_000),
        anonymizationPolicyReference: z.string().trim().min(1).max(2_000),
        notificationLegalBasisReference: z.string().trim().min(1).max(2_000),
        unsafeRichTextPolicyReference: z.string().trim().min(1).max(2_000),
        approvedBy: z.string().trim().min(1).max(200),
        approvedAt: timestamp,
      })
      .strict()
      .nullable(),
    localeAliases: z
      .array(z.enum(['uk', 'uk-ua']))
      .min(1)
      .max(2),
    translationSelections: z
      .array(
        z
          .object({
            kind: z.enum(['about', 'category', 'type', 'tag']),
            ownerId: identifier,
            translationId: identifier,
          })
          .strict(),
      )
      .max(10_000_000),
    actorMappings: z
      .array(
        z
          .object({
            legacyUserId: identifier,
            targetActorId: targetId,
            logtoSubject: z.string().trim().min(1).max(255),
            logtoOrganizationId: z.string().trim().min(1).max(255),
            displayName: z.string().trim().min(1).max(300),
          })
          .strict(),
      )
      .max(20_000_000),
    communityStructureMappings: z.array(referenceMapping).max(5_000_000),
    enterpriseMappings: z.array(referenceMapping).max(5_000_000),
    documentMappings: z.array(mapping).max(20_000_000),
    addressResolutions: z
      .array(
        z
          .object({
            addressId: identifier,
            sourceAddressSha256: checksum,
            address,
            reason: z.string().trim().min(1).max(2_000),
          })
          .strict(),
      )
      .max(5_000_000),
    richTextReplacements: z
      .array(
        z
          .object({
            ownerKind: z.enum([
              'about',
              'act-intro',
              'section',
              'consultation',
            ]),
            ownerId: identifier,
            sourceHtmlSha256: checksum,
            replacementHtml: z.string().max(5_000_000),
            reason: z.string().trim().min(1).max(2_000),
          })
          .strict(),
      )
      .max(20_000_000),
    textReplacements: z
      .array(
        z
          .object({
            ownerKind: z.enum([
              'act-title',
              'section-title',
              'comment-message',
              'consultation-title',
              'dictionary-name',
              'address-note',
            ]),
            ownerId: identifier,
            sourceValueSha256: checksum,
            replacement: z.string().trim().min(1).max(5_000),
            reason: z.string().trim().min(1).max(2_000),
          })
          .strict(),
      )
      .max(50_000_000),
    ambiguousTimestampApprovals: z
      .array(
        z
          .object({
            path: z.string().min(1).max(1_000),
            raw: z.string().min(1).max(100),
            instant: timestamp,
            reason: z.string().trim().min(1).max(2_000),
          })
          .strict(),
      )
      .max(50_000_000),
    lifecycleResolutions: z
      .array(
        z
          .object({
            actId: identifier,
            sourceStatus: z
              .enum(['DRAFT', 'FINAL', 'ON_DISCUSSION', 'DISCUSSION_OVER'])
              .nullable(),
            lifecycle: z.enum(['draft', 'scheduled', 'open', 'closed']),
            opensAt: timestamp,
            closesAt: timestamp,
            closedAt: timestamp.nullable(),
            closeReason: nullableText(500),
            reason: z.string().trim().min(1).max(2_000),
          })
          .strict(),
      )
      .max(5_000_000),
    consultationStartResolutions: z
      .array(
        z
          .object({
            consultationId: identifier,
            startsAt: timestamp,
            reason: z.string().trim().min(1).max(2_000),
          })
          .strict(),
      )
      .max(5_000_000),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.datasetClassification === 'fictional' &&
      value.productionParticipantApproval !== null
    ) {
      context.addIssue({
        code: 'custom',
        path: ['productionParticipantApproval'],
        message: 'Fictional datasets cannot carry production approval evidence',
      })
    }
  })

export type PublicDiscussionsTransformDecisions = z.infer<
  typeof decisionsSchema
>

const duplicate = (values: readonly string[], label: string): void => {
  if (new Set(values).size !== values.length) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_DECISIONS_DUPLICATE',
      `Public Discussions decisions contain duplicate ${label}`,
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

export const parsePublicDiscussionsTransformDecisions = (
  input: unknown,
): PublicDiscussionsTransformDecisions => {
  const parsed = decisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_DECISIONS_INVALID',
      'Public Discussions transform decisions do not match the strict reviewed contract',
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
  for (const [label, mappings] of [
    ['actor mapping', value.actorMappings],
    ['Community Structure mapping', value.communityStructureMappings],
    ['Enterprise mapping', value.enterpriseMappings],
    ['Document mapping', value.documentMappings],
  ] as const) {
    duplicate(
      mappings.map((item) =>
        'legacyUserId' in item ? item.legacyUserId : item.legacyId,
      ),
      `${label} source identity`,
    )
    duplicate(
      mappings.map((item) =>
        'targetActorId' in item ? item.targetActorId : item.targetId,
      ),
      `${label} target identity`,
    )
  }
  duplicate(
    value.actorMappings.map(({ logtoSubject }) => logtoSubject),
    'actor Logto subject',
  )
  duplicate(
    value.addressResolutions.map(({ addressId }) => addressId),
    'address resolution',
  )
  duplicate(
    value.richTextReplacements.map(
      ({ ownerKind, ownerId }) => `${ownerKind}:${ownerId}`,
    ),
    'rich-text replacement',
  )
  duplicate(
    value.textReplacements.map(
      ({ ownerKind, ownerId }) => `${ownerKind}:${ownerId}`,
    ),
    'text replacement',
  )
  duplicate(
    value.ambiguousTimestampApprovals.map(({ path }) => path),
    'ambiguous timestamp approval',
  )
  duplicate(
    value.lifecycleResolutions.map(({ actId }) => actId),
    'lifecycle resolution',
  )
  duplicate(
    value.consultationStartResolutions.map(
      ({ consultationId }) => consultationId,
    ),
    'consultation start resolution',
  )
  return freeze(value)
}

export const parsePublicDiscussionsTransformDecisionsJson = (
  rawJson: string,
): PublicDiscussionsTransformDecisions => {
  let input: unknown
  try {
    input = JSON.parse(rawJson) as unknown
  } catch {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_DECISIONS_JSON_INVALID',
      'Public Discussions transform decisions are not valid JSON',
    )
  }
  return parsePublicDiscussionsTransformDecisions(input)
}

export const checksumPublicDiscussionsTransformDecisions = (
  decisions: PublicDiscussionsTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
