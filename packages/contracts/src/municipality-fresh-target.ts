import { z } from 'zod'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)

export const municipalityFreshTargetAttemptLeaseInputSchema = z
  .object({
    municipalityId: z.uuid(),
    bundleChecksum: checksumSchema,
    candidateDatabaseName: z
      .string()
      .min(1)
      .max(63)
      .regex(/^[a-z][a-z0-9_]*$/u),
  })
  .strict()

export type MunicipalityFreshTargetAttemptLeaseInput = z.infer<
  typeof municipalityFreshTargetAttemptLeaseInputSchema
>

/**
 * Stable text input for PostgreSQL hashtextextended($1, 0). Every operation
 * that can mutate or trust a fresh target must derive its advisory lock from
 * this exact function. The municipality is the collision domain because all
 * candidate databases for it share one production object prefix. Bundle and
 * database coordinates remain separately asserted attempt metadata.
 */
export const municipalityFreshTargetAttemptLeaseKey = (
  rawInput: MunicipalityFreshTargetAttemptLeaseInput,
): string => {
  const input = municipalityFreshTargetAttemptLeaseInputSchema.parse(rawInput)
  return `municipality-fresh-target:${input.municipalityId}`
}
