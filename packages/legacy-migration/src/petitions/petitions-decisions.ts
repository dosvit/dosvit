import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { PetitionsImportError } from './petitions-error'
import {
  type PetitionsSourceVersion,
  supportedPetitionsSourceVersions,
} from './petitions-version'

const timestamp = z.string().datetime({ offset: true })
const legacyId = z.string().min(1).max(200)

const decisionsSchema = z
  .object({
    format: z.literal('dosvit-petitions-decisions/v1'),
    sourceVersion: z.enum(supportedPetitionsSourceVersions),
    consent: z
      .object({
        version: z.string().min(1).max(100),
        effectiveAt: timestamp,
        contentHtml: z.string().min(1).max(1_000_000),
      })
      .strict(),
    prohibitAuthorSignature: z.boolean(),
    help: z
      .object({ version: z.string().min(1).max(100), effectiveAt: timestamp })
      .strict(),
    unknownHistoryActor: z
      .object({
        targetActorId: z.string().uuid(),
        displayName: z.string().min(1).max(300),
      })
      .strict(),
    deadlines: z
      .array(
        z
          .object({ petitionId: legacyId, signatureDeadlineAt: timestamp })
          .strict(),
      )
      .max(1_000_000),
    adminSubmitters: z
      .array(
        z
          .object({ petitionId: legacyId, targetActorId: z.string().uuid() })
          .strict(),
      )
      .max(1_000_000),
    duplicateVoteSelections: z
      .array(
        z
          .object({
            petitionId: legacyId,
            retainedVoteIds: z.array(legacyId).min(1).max(1_000_000),
          })
          .strict(),
      )
      .max(1_000_000),
    expiredCollectingReviews: z
      .array(
        z
          .object({
            petitionId: legacyId,
            decision: z.literal('preserve-for-manual-review'),
          })
          .strict(),
      )
      .max(1_000_000),
  })
  .strict()

export type PetitionsTransformDecisions = z.infer<typeof decisionsSchema>

export type VerifiedPetitionsTransformDecisions =
  PetitionsTransformDecisions & {
    readonly sourceVersion: PetitionsSourceVersion
  }

export const parsePetitionsTransformDecisions = (
  input: unknown,
): VerifiedPetitionsTransformDecisions => {
  const parsed = decisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new PetitionsImportError(
      'PETITIONS_DECISIONS_SHAPE_INVALID',
      'Petitions reviewed transform decisions have an invalid shape',
    )
  }
  return parsed.data
}

export const parsePetitionsTransformDecisionsJson = (
  rawJson: string,
): VerifiedPetitionsTransformDecisions => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new PetitionsImportError(
      'PETITIONS_DECISIONS_JSON_INVALID',
      'Petitions reviewed transform decisions are not valid JSON',
    )
  }
  return parsePetitionsTransformDecisions(input)
}

export const checksumPetitionsTransformDecisions = (
  decisions: VerifiedPetitionsTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
