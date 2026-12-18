import { createHash } from 'node:crypto'

import { z } from 'zod'

const migrationKey = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

const checksum = z.string().regex(/^[a-f0-9]{64}$/)

export const migrationManifestSchema = z
  .object({
    municipalityId: z.string().uuid(),
    municipalityKey: migrationKey,
    featureKey: migrationKey,
    source: z
      .object({
        system: migrationKey,
        database: z.string().min(1).max(200),
        version: z.string().min(1).max(120),
        exportChecksum: checksum,
      })
      .strict(),
    importerVersion: z.string().min(1).max(120),
    batchSize: z.number().int().positive().max(10_000),
    // Importers derive this from reviewed transform inputs and the resulting
    // canonical plan. Because it participates in the manifest checksum, a
    // completed checkpoint cannot silently accept changed decisions or output.
    executionIdentity: z
      .union([
        z
          .object({
            reviewedExceptionsChecksum: checksum,
            effectivePlanChecksum: checksum,
          })
          .strict(),
        z
          .object({
            transformInputsChecksum: checksum,
            effectivePlanChecksum: checksum,
          })
          .strict(),
      ])
      .optional(),
  })
  .strict()

export type MigrationManifest = z.infer<typeof migrationManifestSchema>

export type MigrationScope = {
  readonly id: string
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly featureKey: string
  readonly manifestChecksum: string
}

export const parseMigrationManifest = (input: unknown): MigrationManifest =>
  migrationManifestSchema.parse(input)

export const createMigrationScope = (
  manifest: MigrationManifest,
): MigrationScope => {
  const manifestChecksum = createHash('sha256')
    .update(JSON.stringify(manifest))
    .digest('hex')

  return {
    id: `${manifest.municipalityId}/${manifest.featureKey}`,
    municipalityId: manifest.municipalityId,
    municipalityKey: manifest.municipalityKey,
    featureKey: manifest.featureKey,
    manifestChecksum,
  }
}
