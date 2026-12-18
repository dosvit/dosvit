import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { CalendarImportError } from './calendar-error'
import { calendarServingVersion } from './calendar-version'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const identifier = z.string().min(1).max(500)
const targetId = z.string().uuid()
const timestamp = z.string().datetime({ offset: true })

const mapping = z
  .object({
    legacyId: identifier,
    targetId,
  })
  .strict()

const territorialMapping = mapping
  .extend({ targetLabel: z.string().trim().min(1).max(300) })
  .strict()

const decisionsSchema = z
  .object({
    format: z.literal('dosvit-calendar-decisions/v1'),
    municipalityId: z.string().uuid(),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.literal(calendarServingVersion),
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
        visibility: z.literal('active-published-inactive-draft'),
        organizer: z.literal(
          'null-discriminator-community-structure-known-pair-only',
        ),
        addressCityId: z.literal('source-evidence-only'),
        galleryOrder: z.literal(
          'relation-key-then-child-created-at-then-child-id',
        ),
        attachmentOrder: z.literal(
          'relation-key-then-child-created-at-then-child-id',
        ),
        media: z.literal('verified-bytes-before-ready-metadata'),
        richText: z.literal('allowlisted-html-to-tiptap'),
        slug: z.literal(
          'preserve-valid-exact-invalid-requires-redirect-target',
        ),
      })
      .strict(),
    localeAliases: z
      .array(z.enum(['uk', 'uk-ua']))
      .min(1)
      .max(2),
    translationSelections: z
      .array(
        z
          .object({
            kind: z.enum(['type', 'tag', 'gallery-item']),
            ownerId: identifier,
            translationId: identifier,
          })
          .strict(),
      )
      .max(10_000_000),
    communityStructureMappings: z.array(mapping).max(5_000_000),
    enterpriseMappings: z.array(mapping).max(5_000_000),
    territorialUnitMappings: z.array(territorialMapping).max(5_000_000),
    newsTagMappings: z.array(mapping).max(5_000_000),
    documentTagMappings: z.array(mapping).max(5_000_000),
    addressLabels: z
      .array(
        z
          .object({
            addressId: identifier,
            displayLabel: z.string().trim().min(1).max(1_000),
          })
          .strict(),
      )
      .max(5_000_000),
    richTextReplacements: z
      .array(
        z
          .object({
            eventId: identifier,
            sourceDescriptionSha256: checksum,
            replacementHtml: z.string().max(5_000_000),
          })
          .strict(),
      )
      .max(5_000_000),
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
      .max(10_000_000),
    registrationUrlReplacements: z
      .array(
        z
          .object({
            eventId: identifier,
            sourceValue: z.string().max(10_000),
            targetValue: z.string().max(2_048).nullable(),
          })
          .strict(),
      )
      .max(5_000_000),
    slugResolutions: z
      .array(
        z
          .object({
            eventId: identifier,
            sourceSlug: z.string().max(10_000),
            targetSlug: z.string().trim().min(1).max(300),
            redirectFrom: z.string().trim().min(1).max(300),
          })
          .strict(),
      )
      .max(5_000_000),
  })
  .strict()

export type CalendarTransformDecisions = z.infer<typeof decisionsSchema>

const duplicate = (values: readonly string[], label: string): void => {
  if (new Set(values).size !== values.length) {
    throw new CalendarImportError(
      'CALENDAR_DECISIONS_DUPLICATE',
      `Calendar decisions contain duplicate ${label}`,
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

export const parseCalendarTransformDecisions = (
  input: unknown,
): CalendarTransformDecisions => {
  const parsed = decisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new CalendarImportError(
      'CALENDAR_DECISIONS_INVALID',
      'Calendar transform decisions do not match the strict reviewed contract',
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
    ['Community Structure mapping', value.communityStructureMappings],
    ['Enterprise mapping', value.enterpriseMappings],
    ['territorial-unit mapping', value.territorialUnitMappings],
    ['News Tag mapping', value.newsTagMappings],
    ['Documents Tag mapping', value.documentTagMappings],
  ] as const) {
    duplicate(
      mappings.map(({ legacyId }) => legacyId),
      `${label} source identity`,
    )
    duplicate(
      mappings.map(({ targetId: id }) => id),
      `${label} target identity`,
    )
  }
  duplicate(
    value.addressLabels.map(({ addressId }) => addressId),
    'address label',
  )
  duplicate(
    value.richTextReplacements.map(({ eventId }) => eventId),
    'rich-text replacement',
  )
  duplicate(
    value.ambiguousTimestampApprovals.map(({ path }) => path),
    'ambiguous timestamp approval',
  )
  duplicate(
    value.registrationUrlReplacements.map(({ eventId }) => eventId),
    'registration URL replacement',
  )
  duplicate(
    value.slugResolutions.map(({ eventId }) => eventId),
    'slug resolution',
  )
  return freeze(value)
}

export const checksumCalendarTransformDecisions = (
  decisions: CalendarTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
