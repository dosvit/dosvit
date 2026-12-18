import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { CommunityStructureImportError } from './community-structure-error'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const identifier = z.string().min(1).max(500)
const timestamp = z.string().datetime({ offset: true })
const sourceVersion = z.enum([
  '0.8.2-beta.15',
  '0.8.2-beta.16',
  '0.8.2-beta.17',
  '0.8.2-beta.20',
  '0.8.2-beta.21',
])

const slugResolutionSchema = z
  .object({
    unitId: identifier,
    expectedSourceSlug: z.string().max(2_000).nullable(),
    targetSlug: z
      .string()
      .min(1)
      .max(120)
      .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const convocationMappingSchema = z
  .object({
    sourceEntityId: identifier,
    expectedLocalId: identifier,
    targetConvocationId: z.string().uuid(),
    targetTitle: z.string().trim().min(1).max(120),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const documentMappingSchema = z
  .object({
    sourceEntityId: identifier,
    expectedLocalId: identifier,
    targetDocumentId: z.string().uuid(),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const fileDispositionSchema = z
  .object({
    fileId: identifier,
    expectedSourceObjectSha256: checksum.nullable(),
    disposition: z.literal('unreferenced-source-evidence-only'),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const electedTermSchema = z
  .object({
    termKey: z.string().min(1).max(200),
    personId: identifier,
    role: z.enum(['community-head', 'deputy']),
    expectedSourceResigned: z.boolean().nullable(),
    expectedDisplayIfResigned: z.boolean().nullable(),
    sourceConvocationValues: z.array(z.string().max(2_000)).max(1),
    sourceDocumentsConvocationEntityIds: z.array(identifier).max(1),
    sourceSingularDistrictIds: z.array(identifier).max(1),
    sourcePluralDistrictIds: z.array(identifier).max(1),
    sourcePartyIds: z.array(identifier).max(1),
    sourceCommissionIds: z.array(identifier).max(1),
    targetTitle: z.string().trim().min(1).max(300),
    displayAfterEnd: z.boolean(),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const cityDispositionSchema = z
  .object({
    unitId: identifier,
    expectedCityId: identifier,
    disposition: z.literal('retained-in-source-evidence-only'),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const descriptionResolutionSchema = z
  .object({
    unitId: identifier,
    expectedSourceDescription: z.string().max(2_000_000),
    targetPlainText: z.string().trim().min(1).max(100_000),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const scheduleResolutionSchema = z
  .object({
    scheduleId: identifier,
    expectedWorkingTime: z.array(z.string().max(100_000)).max(100_000),
    targetHours: z.string().trim().min(1).max(120),
    reasonCode: z.string().min(1).max(200),
  })
  .strict()

const decisionsSchema = z
  .object({
    format: z.literal('dosvit-community-structure-decisions/v1'),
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
    policies: z
      .object({
        translation: z.literal('exactly-one-uk-other-locales-evidence-only'),
        birthDateVisibility: z.literal('hide-all'),
        mysqlDateTime: z.literal('raw-and-source-timezone-instant'),
        resignation: z.literal('true-former-otherwise-current'),
        unknownTermDates: z.literal('preserve-as-null'),
        termTimestamps: z.literal('person-row-timestamps'),
        authorityComposition: z.literal('name-space-description'),
        deputyCorps: z.literal('retained-in-source-evidence-only'),
        websites: z.literal('serving-schema-has-none'),
        media: z.literal('verified-bytes-before-ready-metadata'),
        fileOrder: z.literal('child-created-at-then-child-id'),
        reportOrder: z.literal(
          'child-created-at-then-source-kind-then-child-id',
        ),
        documentOrder: z.literal('mirror-created-at-then-entity-id'),
        oldReportTranslation: z.literal(
          'exactly-one-uk-other-locales-evidence-only',
        ),
      })
      .strict(),
    slugResolutions: z.array(slugResolutionSchema).max(1_000_000),
    cityDispositions: z.array(cityDispositionSchema).max(1_000_000),
    departmentDescriptionResolutions: z
      .array(descriptionResolutionSchema)
      .max(1_000_000),
    scheduleResolutions: z.array(scheduleResolutionSchema).max(5_000_000),
    documentsConvocationMappings: z
      .array(convocationMappingSchema)
      .max(1_000_000),
    documentsDocumentMappings: z.array(documentMappingSchema).max(5_000_000),
    fileDispositions: z.array(fileDispositionSchema).max(10_000_000),
    electedTerms: z.array(electedTermSchema).max(10_000_000),
  })
  .strict()

export type CommunityStructureTransformDecisions = z.infer<
  typeof decisionsSchema
>
export type CommunityStructureElectedTermDecision =
  CommunityStructureTransformDecisions['electedTerms'][number]

const assertUnique = (values: readonly string[], label: string): void => {
  if (new Set(values).size !== values.length) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_DECISIONS_DUPLICATE',
      `Community Structure decisions contain duplicate ${label}`,
    )
  }
}

export const parseCommunityStructureTransformDecisions = (
  input: unknown,
): CommunityStructureTransformDecisions => {
  const parsed = decisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_DECISIONS_SHAPE_INVALID',
      'Community Structure decisions do not match the strict reviewed shape',
    )
  }
  const decisions = parsed.data
  assertUnique(
    decisions.slugResolutions.map(({ unitId }) => unitId),
    'slug-resolution unit IDs',
  )
  assertUnique(
    decisions.slugResolutions.map(({ targetSlug }) => targetSlug),
    'resolved slugs',
  )
  assertUnique(
    decisions.cityDispositions.map(({ unitId }) => unitId),
    'city-disposition unit IDs',
  )
  assertUnique(
    decisions.departmentDescriptionResolutions.map(({ unitId }) => unitId),
    'department-description unit IDs',
  )
  assertUnique(
    decisions.scheduleResolutions.map(({ scheduleId }) => scheduleId),
    'schedule-resolution schedule IDs',
  )
  assertUnique(
    decisions.documentsConvocationMappings.map(
      ({ sourceEntityId }) => sourceEntityId,
    ),
    'Documents Convocation entity IDs',
  )
  assertUnique(
    decisions.documentsConvocationMappings.map(
      ({ targetConvocationId }) => targetConvocationId,
    ),
    'target Documents Convocation IDs',
  )
  assertUnique(
    decisions.documentsDocumentMappings.map(
      ({ sourceEntityId }) => sourceEntityId,
    ),
    'Documents Document entity IDs',
  )
  assertUnique(
    decisions.documentsDocumentMappings.map(
      ({ targetDocumentId }) => targetDocumentId,
    ),
    'target Documents Document IDs',
  )
  assertUnique(
    decisions.fileDispositions.map(({ fileId }) => fileId),
    'File dispositions',
  )
  assertUnique(
    decisions.electedTerms.map(
      ({ personId, role, termKey }) =>
        `${personId}\u001f${role}\u001f${termKey}`,
    ),
    'elected-term keys',
  )
  return decisions
}

export const parseCommunityStructureTransformDecisionsJson = (
  rawJson: string,
): CommunityStructureTransformDecisions => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_DECISIONS_JSON_INVALID',
      'Community Structure decisions are not valid JSON',
    )
  }
  return parseCommunityStructureTransformDecisions(input)
}

export const checksumCommunityStructureTransformDecisions = (
  decisions: CommunityStructureTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
