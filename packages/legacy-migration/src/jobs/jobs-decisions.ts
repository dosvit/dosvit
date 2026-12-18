import {
  jobApplicantSnapshotSchema,
  jobSettingsWriteSchema,
} from '@dosvit/contracts/jobs'
import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { JobsImportError } from './jobs-error'
import {
  type JobsSourceVersion,
  supportedJobsSourceVersions,
} from './jobs-version'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyId = z.string().min(1).max(500)
const nullableLegacyId = legacyId.nullable()
const timestamp = z.string().datetime({ offset: true })
const decisionCode = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)

const jobsDecisionsSchema = z
  .object({
    format: z.literal('dosvit-jobs-decisions/v1'),
    municipalityId: z.string().uuid(),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.enum(supportedJobsSourceVersions),
    sourceExportChecksum: checksum,
    physicalDatabaseFingerprint: checksum,
    review: z
      .object({
        reviewId: decisionCode,
        reviewedAt: timestamp,
        reviewedByRole: decisionCode,
        changeTicket: decisionCode,
      })
      .strict(),
    personalDataPolicy: z
      .object({
        policyId: decisionCode,
        dataClass: z.enum(['fictional', 'real']),
        controllerCode: decisionCode,
        lawfulBasisCode: decisionCode,
        retainedApplicantFields: z
          .array(
            z.enum([
              'display-name',
              'birth-date',
              'age-at-submission',
              'email',
              'phone',
              'registration-address',
              'living-address',
            ]),
          )
          .min(1)
          .max(8),
        retentionRuleCode: decisionCode,
        subjectRightsProcedureCode: decisionCode,
        orphanIdentityPolicyCode: decisionCode,
        adminAccessLogPolicyCode: decisionCode,
        notificationContentPolicyCode: decisionCode,
        malwarePolicyCode: decisionCode,
      })
      .strict(),
    settings: z
      .object({
        sourceSettingsId: nullableLegacyId,
        mode: z.enum(['map-source', 'reviewed-defaults']),
        target: jobSettingsWriteSchema,
        reasonCode: decisionCode,
      })
      .strict(),
    organizationReferences: z
      .array(
        z
          .object({
            vacancyId: legacyId,
            role: z.enum(['owner', 'contact']),
            expectedLegacyId: nullableLegacyId,
            expectedLegacyType: z.string().min(1).max(200).nullable(),
            targetKind: z.enum(['community-structure-unit', 'enterprise']),
            targetId: z.string().uuid(),
            reasonCode: decisionCode,
          })
          .strict(),
      )
      .max(2_000_000),
    territorialReferences: z
      .array(
        z
          .object({
            vacancyId: legacyId,
            expectedEntityId: nullableLegacyId,
            expectedExternalId: nullableLegacyId,
            expectedSettlementTemp: nullableLegacyId,
            targetId: z.string().uuid(),
            label: z.string().trim().min(1).max(300),
          })
          .strict(),
      )
      .max(1_000_000),
    competitionAddressLabels: z
      .array(
        z
          .object({
            addressId: legacyId,
            displayLabel: z.string().trim().min(1).max(1_000),
          })
          .strict(),
      )
      .max(1_000_000),
    applicantMappings: z
      .array(
        z
          .object({
            resumeId: legacyId,
            expectedUserEntityId: nullableLegacyId,
            expectedExternalUserId: nullableLegacyId,
            expectedUserTemp: nullableLegacyId,
            expectedFullNameSha256: checksum,
            expectedAge: z
              .number()
              .int()
              .min(-2_147_483_648)
              .max(2_147_483_647)
              .nullable(),
            targetActorId: z.string().uuid(),
            snapshot: jobApplicantSnapshotSchema,
            resolution: z.enum(['mapped-user', 'reviewed-orphan']),
          })
          .strict(),
      )
      .max(10_000_000),
    adminSubmitters: z
      .array(
        z
          .object({
            resumeId: legacyId,
            targetActorId: z.string().uuid(),
          })
          .strict(),
      )
      .max(10_000_000),
    resumeRepresentations: z
      .array(
        z
          .object({
            resumeId: legacyId,
            kind: z.enum(['text', 'file']),
            expectedTextSha256: checksum,
            expectedAttachmentId: nullableLegacyId,
          })
          .strict(),
      )
      .max(10_000_000),
    archivedVacancies: z
      .array(
        z
          .object({
            vacancyId: legacyId,
            archivedAt: timestamp,
            evidenceCode: decisionCode,
          })
          .strict(),
      )
      .max(1_000_000),
    civilServiceCategoryFallbacks: z
      .array(
        z
          .object({
            vacancyId: legacyId,
            target: z.literal('other'),
            reasonCode: decisionCode,
          })
          .strict(),
      )
      .max(1_000_000),
    duplicateApplications: z
      .array(
        z
          .object({
            vacancyId: legacyId,
            targetActorId: z.string().uuid(),
            retainedResumeId: legacyId,
            discardedResumeIds: z.array(legacyId).min(1).max(10_000),
            reasonCode: decisionCode,
          })
          .strict(),
      )
      .max(1_000_000),
    richTextReplacements: z
      .array(
        z
          .object({
            entityType: z.enum(['vacancy', 'resume']),
            legacyId,
            field: z.enum([
              'experience',
              'legislationKnowledge',
              'resumeText',
              'comments',
            ]),
            sourceSha256: checksum,
            replacementHtml: z.string().max(2_000_000),
            reasonCode: decisionCode,
          })
          .strict(),
      )
      .max(10_000_000),
  })
  .strict()

export type JobsTransformDecisions = z.infer<typeof jobsDecisionsSchema>

export type VerifiedJobsTransformDecisions = JobsTransformDecisions & {
  readonly sourceVersion: JobsSourceVersion
}

export const parseJobsTransformDecisions = (
  input: unknown,
): VerifiedJobsTransformDecisions => {
  const parsed = jobsDecisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new JobsImportError(
      'JOBS_DECISIONS_SHAPE_INVALID',
      'Jobs reviewed transform decisions have an invalid shape',
    )
  }
  return parsed.data
}

export const parseJobsTransformDecisionsJson = (
  rawJson: string,
): VerifiedJobsTransformDecisions => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new JobsImportError(
      'JOBS_DECISIONS_JSON_INVALID',
      'Jobs reviewed transform decisions are not valid JSON',
    )
  }
  return parseJobsTransformDecisions(input)
}

export const checksumJobsTransformDecisions = (
  decisions: VerifiedJobsTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
