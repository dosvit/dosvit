import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { retainedFeatureMigrationKeys } from '../migration-catalog-schema'
import { LegacySourceCollectorError } from '../mysql-source-collector/collector-error'

export class TransferError extends Error {}
export const maximumArchiveEntryBytes = 512 * 1024 ** 2
export const archiveAttachmentTimeoutMs = 120_000

export const sha256 = (bytes: string | Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

export const readJson = async (path: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch {
    throw new TransferError('An input file is missing or is invalid JSON')
  }
}

export const requiredEnvironment = (name: string): string => {
  const value = process.env[name]
  if (!value) throw new TransferError(`Set ${name}`)
  return value
}

export const municipalityAliasSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
  .max(120)
const municipality = {
  municipalityId: z.uuid(),
  municipalityKey: municipalityAliasSchema,
}
export const featureKeySchema = z.enum(retainedFeatureMigrationKeys)
export const mysqlDatabaseNameSchema = z
  .string()
  .regex(/^[A-Za-z0-9_@$.-]{1,64}$/u)
const identifier = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/u)
const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const connectionPrefix = z.string().regex(/^DOSVIT_[A-Z0-9_]*MYSQL$/u)
const path = z.string().min(1)
export const objectCoordinateSchema = z.strictObject({
  storageArea: z.string().min(1).max(500),
  objectKey: z
    .string()
    .min(1)
    .max(4096)
    .refine((value) =>
      [...value].every((character) => {
        const code = character.charCodeAt(0)
        return code >= 32 && code !== 127
      }),
    ),
})
export type ObjectCoordinate = z.infer<typeof objectCoordinateSchema>
export type NamedSourceObject = ObjectCoordinate & {
  filename?: string | undefined
}

const attachment = z.strictObject({
  ownerIdColumn: identifier,
  objectKeyColumn: identifier,
  storageArea: z.string().min(1).max(500),
})
const tableProjection = z.strictObject({
  table: identifier,
  columns: z.array(identifier).min(1),
  orderBy: z.array(identifier).min(1),
  attachments: z.array(attachment).default([]),
  includeIds: z
    .strictObject({
      column: identifier,
      values: z
        .array(z.string().regex(/^[A-Za-z0-9_.:@-]{1,500}$/u))
        .max(10_000),
    })
    .optional(),
})
const nativeSource = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('prepared'),
    sourcePath: path,
  }),
  z.strictObject({
    kind: z.literal('collector'),
    assignmentPath: path,
    reviewPath: path,
    objectInventoryPath: path.optional(),
  }),
])
const featureScope = {
  feature: featureKeySchema,
  database: mysqlDatabaseNameSchema,
  version: z.string().min(1).max(120),
}

export const exportPlanSchema = z
  .strictObject({
    ...municipality,
    core: z
      .strictObject({
        database: mysqlDatabaseNameSchema,
        mysqlEnvPrefix: connectionPrefix,
      })
      .optional(),
    features: z
      .array(
        z.strictObject({
          ...featureScope,
          mysqlEnvPrefix: connectionPrefix.default('DOSVIT_MYSQL'),
          snapshot: z
            .strictObject({
              tables: z.array(tableProjection).min(1),
              excludedTables: z.array(identifier),
            })
            .optional(),
          native: nativeSource.optional(),
          decisionsPath: path.optional(),
          localObjects: z
            .array(objectCoordinateSchema.extend({ path }))
            .default([]),
        }),
      )
      .max(retainedFeatureMigrationKeys.length),
  })
  .superRefine((plan, context) => {
    if (plan.features.length === 0 && !plan.core) {
      context.addIssue({
        code: 'custom',
        message: 'At least one source is required',
      })
    }
    const features = new Set<string>()
    for (const entry of plan.features) {
      if (features.has(entry.feature) || !(entry.snapshot || entry.native)) {
        context.addIssue({
          code: 'custom',
          message: 'Each feature needs one distinct entry with a source',
        })
        return
      }
      features.add(entry.feature)
    }
  })

export type ExportPlan = z.infer<typeof exportPlanSchema>
export type FeaturePlan = ExportPlan['features'][number]

export const nativeObjectSchema = objectCoordinateSchema.extend({
  byteSize: z.number().int().nonnegative(),
  sha256: checksum,
})
const archivedObjectSchema = nativeObjectSchema.extend({
  archivePath: z.string().min(1).max(512).optional(),
})
export type ArchivedObject = z.infer<typeof archivedObjectSchema>
const unavailableObjectSchema = objectCoordinateSchema.extend({
  httpStatus: z.union([z.literal(403), z.literal(404)]),
})
export type UnavailableObject = z.infer<typeof unavailableObjectSchema>

export const archivedFeatureSchema = z.strictObject({
  ...featureScope,
  native: z.boolean(),
  snapshot: z.boolean(),
  data: z.literal(true).optional(),
  decisions: z.boolean(),
  objects: z.array(archivedObjectSchema),
  unavailableObjects: z.array(unavailableObjectSchema).optional(),
})

export const archiveManifestSchema = z.strictObject({
  format: z.literal('dosvit-municipality-transfer/v1'),
  ...municipality,
  capturedAt: z.iso.datetime(),
  core: z.boolean(),
  features: z
    .array(archivedFeatureSchema)
    .max(retainedFeatureMigrationKeys.length),
  files: z.array(
    z.strictObject({
      path: z.string(),
      byteSize: z.number().int().nonnegative(),
      sha256: checksum,
    }),
  ),
})

export type ArchiveManifest = z.infer<typeof archiveManifestSchema>
export type ArchivedFeature = ArchiveManifest['features'][number]

export const objectCoordinateKey = ({
  storageArea,
  objectKey,
}: ObjectCoordinate): string => JSON.stringify([storageArea, objectKey])

export const nativePath = (key: string): string => `features/${key}/source.json`
export const dataPath = (key: string): string => `features/${key}/data.json`
export const snapshotPath = (key: string): string =>
  `features/${key}/snapshot.ndjson`
export const decisionsPath = (key: string): string =>
  `features/${key}/decisions.json`
export const manifestPath = 'manifest.json'
export const corePath = 'core.json'

export const failTransferCli = (error: unknown): void => {
  console.error(
    error instanceof TransferError ||
      error instanceof LegacySourceCollectorError
      ? error.message
      : 'Municipality transfer failed',
  )
  process.exitCode = 1
}
