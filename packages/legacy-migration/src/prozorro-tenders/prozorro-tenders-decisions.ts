import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { ProzorroTendersImportError } from './prozorro-tenders-error'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyIdSchema = z.string().min(1).max(500)
const timestampSchema = z.string().datetime({ offset: true })
const edrpouSchema = z.string().min(1).max(32)
const reasonCodeSchema = z.string().min(1).max(200)
const publicPathSchema = z
  .string()
  .regex(/^\/(?!\/)/u)
  .max(2_048)
  .nullable()

const documentsTagResolutionSchema = z.discriminatedUnion('resolution', [
  z
    .object({
      resolution: z.literal('mapped'),
      expectedLegacyTagId: legacyIdSchema,
      targetTagId: z.string().uuid(),
      reasonCode: reasonCodeSchema,
    })
    .strict(),
  z
    .object({
      resolution: z.literal('cleared'),
      expectedLegacyTagId: legacyIdSchema,
      targetTagId: z.null(),
      reasonCode: reasonCodeSchema,
    })
    .strict(),
])

const ownerMappingSchema = z.discriminatedUnion('resolution', [
  z
    .object({
      legacyOwnerType: z.string().min(1).max(200),
      legacyOwnerId: legacyIdSchema,
      expectedEdrpou: edrpouSchema,
      resolution: z.literal('mapped'),
      targetKind: z.enum(['community-structure', 'enterprise']),
      targetOwnerId: z.string().uuid(),
      targetTitle: z.string().min(1).max(500),
      targetPublicPath: publicPathSchema,
      reasonCode: reasonCodeSchema,
    })
    .strict(),
  z
    .object({
      legacyOwnerType: z.string().min(1).max(200),
      legacyOwnerId: legacyIdSchema,
      expectedEdrpou: edrpouSchema,
      resolution: z.literal('edrpou-only'),
      reasonCode: reasonCodeSchema,
    })
    .strict(),
])

const decisionsSchema = z
  .object({
    format: z.literal('dosvit-prozorro-tenders-decisions/v1'),
    municipalityId: z.string().uuid(),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.enum(['1.0.3-beta.2', '1.0.3-beta.3']),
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
        documentsTag: documentsTagResolutionSchema.nullable(),
      })
      .strict(),
    ownerMappings: z.array(ownerMappingSchema).max(1_000_000),
    externalUrlPolicy: z
      .object({
        template: z.string().min(1).max(4_096),
        evidenceId: z.string().min(1).max(500),
        verifiedAt: timestampSchema,
      })
      .strict(),
  })
  .strict()

export type ProzorroTendersTransformDecisions = z.infer<typeof decisionsSchema>
export type ProzorroTendersOwnerMappingDecision =
  ProzorroTendersTransformDecisions['ownerMappings'][number]

const ownerKey = (decision: ProzorroTendersOwnerMappingDecision): string =>
  `${decision.legacyOwnerType}\u001f${decision.legacyOwnerId}`

const assertExternalUrlTemplate = (template: string): void => {
  const placeholder = '{tenderId}'
  const first = template.indexOf(placeholder)
  if (first < 0 || first !== template.lastIndexOf(placeholder)) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_EXTERNAL_URL_POLICY_INVALID',
      'Prozorro Tenders public URL template must contain exactly one tenderId placeholder',
    )
  }
  try {
    const url = new URL(template.replace(placeholder, 'UA-TEST-1'))
    if (
      url.protocol !== 'https:' ||
      url.username !== '' ||
      url.password !== ''
    ) {
      throw new Error('Unsafe URL policy')
    }
  } catch {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_EXTERNAL_URL_POLICY_INVALID',
      'Prozorro Tenders public URL template must produce credential-free HTTPS URLs',
    )
  }
}

export const parseProzorroTendersTransformDecisions = (
  input: unknown,
): ProzorroTendersTransformDecisions => {
  const parsed = decisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_DECISIONS_SHAPE_INVALID',
      'Prozorro Tenders decisions do not match the strict reviewed shape',
    )
  }
  const decisions = parsed.data
  const discarded = decisions.settings.discardedSourceIds
  if (new Set(discarded).size !== discarded.length) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_DECISIONS_DUPLICATE',
      'Prozorro Tenders discarded Settings identities must be unique',
    )
  }
  const ownerKeys = decisions.ownerMappings.map(ownerKey)
  if (new Set(ownerKeys).size !== ownerKeys.length) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_DECISIONS_DUPLICATE',
      'Prozorro Tenders owner decisions must be unique per legacy owner identity',
    )
  }
  assertExternalUrlTemplate(decisions.externalUrlPolicy.template)
  return decisions
}

export const parseProzorroTendersTransformDecisionsJson = (
  rawJson: string,
): ProzorroTendersTransformDecisions => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_DECISIONS_JSON_INVALID',
      'Prozorro Tenders decisions are not valid JSON',
    )
  }
  return parseProzorroTendersTransformDecisions(input)
}

export const checksumProzorroTendersTransformDecisions = (
  decisions: ProzorroTendersTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
