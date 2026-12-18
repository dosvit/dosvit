import { z } from 'zod'

import {
  type CanonicalJsonValue,
  checksumCanonicalJson,
} from './canonical-json'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const postgresIdentifierSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z][a-z0-9_]*$/u)
const featureKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)

const platformRouteSchema = z
  .object({
    clusterKey: z.string().min(1).max(80),
    databaseName: postgresIdentifierSchema,
    databaseOwner: postgresIdentifierSchema,
    databaseRole: postgresIdentifierSchema,
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict()

const featureAssignmentSchema = z
  .object({
    featureKey: featureKeySchema,
    enabled: z.boolean(),
    revision: z.number().int().positive(),
  })
  .strict()

const redirectSchema = z
  .object({
    id: z.uuid(),
    featureKey: featureKeySchema,
    fromPath: z.string().min(1),
    toPath: z.string().min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict()

const coreCheckpointSchema = z
  .object({
    scopeId: z.string().min(1),
    manifestChecksum: checksumSchema,
    revision: z.number().int().positive(),
    status: z.literal('completed'),
    cursor: z.null(),
    extractedRecordCount: z.number().int().nonnegative(),
    loadedRecordCount: z.number().int().nonnegative(),
    sourceChecksum: checksumSchema,
    targetChecksum: checksumSchema,
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict()

export const municipalityFreshTargetPlatformStateSchema = z
  .object({
    state: z
      .object({
        municipalityId: z.uuid(),
        municipalityKey: featureKeySchema,
        logtoOrganizationId: z.string().min(1).max(80),
        route: platformRouteSchema,
        featureAssignments: z.array(featureAssignmentSchema).max(200),
        redirects: z.array(redirectSchema).max(100_000),
      })
      .strict(),
    coreCheckpoint: coreCheckpointSchema,
  })
  .strict()

export type MunicipalityFreshTargetPlatformState = z.infer<
  typeof municipalityFreshTargetPlatformStateSchema
>

/**
 * Canonical platform projection used by final reconciliation and again under
 * the municipality row lock at activation/write-open. The route is always
 * normalized to the immutable pre-activation source route so its checksum is
 * stable while preview is active.
 */
export const checksumMunicipalityFreshTargetPlatformState = (
  input: unknown,
): string =>
  checksumCanonicalJson(
    municipalityFreshTargetPlatformStateSchema.parse(
      input,
    ) as CanonicalJsonValue,
  )
