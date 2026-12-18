import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { EnterprisesRegistryImportError } from './enterprises-registry-error'
import { enterprisesRegistryServingVersion } from './enterprises-registry-version'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyId = z.string().min(1).max(500)

const decisionsSchema = z
  .object({
    format: z.literal('dosvit-enterprises-registry-decisions/v1'),
    municipalityId: z.string().uuid(),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.literal(enterprisesRegistryServingVersion),
    sourceExportChecksum: checksum,
    review: z
      .object({
        reviewId: z.string().min(1).max(200),
        reviewedAt: z.string().datetime({ offset: true }),
        reviewer: z.string().min(1).max(200),
      })
      .strict(),
    territorialUnitMappings: z.array(
      z.object({ legacyId, targetId: z.string().uuid() }).strict(),
    ),
    documentMappings: z.array(
      z.object({ legacyId, targetId: z.string().uuid() }).strict(),
    ),
  })
  .strict()

export type EnterprisesRegistryTransformDecisions = z.infer<
  typeof decisionsSchema
>

const assertUniqueMappings = (
  values: readonly { readonly legacyId: string; readonly targetId: string }[],
  kind: string,
): void => {
  const legacyIds = new Set<string>()
  const targetIds = new Set<string>()
  for (const value of values) {
    if (legacyIds.has(value.legacyId) || targetIds.has(value.targetId)) {
      throw new EnterprisesRegistryImportError(
        'ENTERPRISES_REGISTRY_DECISION_CONFLICT',
        `Enterprises Registry ${kind} mapping is not one-to-one`,
      )
    }
    legacyIds.add(value.legacyId)
    targetIds.add(value.targetId)
  }
}

export const parseEnterprisesRegistryTransformDecisions = (
  input: unknown,
): EnterprisesRegistryTransformDecisions => {
  const parsed = decisionsSchema.safeParse(input)
  if (!parsed.success) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_DECISIONS_INVALID',
      'Enterprises Registry transform decisions do not match the strict schema',
    )
  }
  assertUniqueMappings(parsed.data.territorialUnitMappings, 'territorial-unit')
  assertUniqueMappings(parsed.data.documentMappings, 'document')
  return parsed.data
}

export const checksumEnterprisesRegistryTransformDecisions = (
  decisions: EnterprisesRegistryTransformDecisions,
): string => checksumJson(decisions as unknown as JsonValue)
