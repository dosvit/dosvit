import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { AppealsImportError } from './appeals-error'
import {
  type AppealsSourceVersion,
  supportedAppealsSourceVersions,
} from './appeals-version'

const legacyId = z.string().min(1).max(200)
const timestamp = z.string().datetime({ offset: true })
const dictionaryCode = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)

const policy = z
  .object({
    contentHtml: z.string().min(1).max(1_000_000),
    version: z.string().min(1).max(100),
    effectiveAt: timestamp,
  })
  .strict()

const appealsDecisionsSchema = z
  .object({
    format: z.literal('dosvit-appeals-decisions/v1'),
    sourceVersion: z.enum(supportedAppealsSourceVersions),
    selectedSettingsId: legacyId,
    rules: policy,
    terms: policy,
    profilePolicy: z
      .object({
        requireSocialStatus: z.boolean(),
        requirePreferentialCategory: z.boolean(),
      })
      .strict(),
    reminderAfterHours: z.number().int().min(1).max(8_760).nullable(),
    attachmentOrderPolicy: z.literal('created-at-then-id'),
    numberSequence: z.number().int().nonnegative().max(2_147_483_647),
    workflowRevision: z.number().int().nonnegative().max(2_147_483_647),
    topicMappings: z
      .array(
        z
          .object({
            topicId: legacyId,
            code: dictionaryCode,
            isActive: z.boolean(),
          })
          .strict(),
      )
      .max(100_000),
    statusMappings: z
      .array(
        z
          .object({
            statusId: legacyId,
            code: dictionaryCode,
            behavior: z.enum([
              'submitted',
              'in-review',
              'action-required',
              'resolved',
              'rejected',
              'legacy-other',
            ]),
            isPublic: z.boolean(),
            isInitial: z.boolean(),
            isTerminal: z.boolean(),
            isActive: z.boolean(),
          })
          .strict(),
      )
      .max(100_000),
    transitions: z
      .array(
        z
          .object({
            fromStatusId: legacyId,
            toStatusId: legacyId,
            requiresResponse: z.boolean(),
            requiresResponsible: z.boolean(),
            isActive: z.boolean(),
          })
          .strict(),
      )
      .max(1_000_000),
    adminSubmitters: z
      .array(
        z
          .object({ appealId: legacyId, targetActorId: z.string().uuid() })
          .strict(),
      )
      .max(1_000_000),
    unknownHistoryActor: z
      .object({
        targetActorId: z.string().uuid(),
        displayName: z.string().min(1).max(300),
      })
      .strict(),
  })
  .strict()

export type AppealsTransformDecisions = z.infer<typeof appealsDecisionsSchema>

export type VerifiedAppealsTransformDecisions = AppealsTransformDecisions & {
  readonly sourceVersion: AppealsSourceVersion
}

export const parseAppealsTransformDecisions = (
  input: unknown,
): VerifiedAppealsTransformDecisions => {
  const parsed = appealsDecisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new AppealsImportError(
      'APPEALS_DECISIONS_SHAPE_INVALID',
      'Appeals reviewed transform decisions have an invalid shape',
    )
  }
  return parsed.data
}

export const parseAppealsTransformDecisionsJson = (
  rawJson: string,
): VerifiedAppealsTransformDecisions => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new AppealsImportError(
      'APPEALS_DECISIONS_JSON_INVALID',
      'Appeals reviewed transform decisions are not valid JSON',
    )
  }
  return parseAppealsTransformDecisions(input)
}

export const checksumAppealsTransformDecisions = (
  decisions: VerifiedAppealsTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
