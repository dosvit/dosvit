import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'

import { z } from 'zod'

import { retainedFeatureMigrationKeys } from './migration-catalog-schema'
import {
  type MigrationManifest,
  parseMigrationManifest,
} from './migration-manifest'
import {
  MigrationStagingOperatorError,
  type MigrationStagingOperatorErrorCode,
} from './migration-staging-operator'

export type MigrationStagingCliErrorCode =
  | MigrationStagingOperatorErrorCode
  | 'MIGRATION_STAGING_ARGUMENT_INVALID'
  | 'MIGRATION_STAGING_MANIFEST_INVALID'
  | 'MIGRATION_STAGING_MANIFEST_NOT_READABLE'
  | 'MIGRATION_STAGING_MANIFEST_PATH_INVALID'
  | 'MIGRATION_STAGING_OPERATOR_FAILED'
  | 'MIGRATION_STAGING_TENANT_DATABASE_URL_INVALID'
  | 'MIGRATION_STAGING_TENANT_DATABASE_URL_REQUIRED'

export class MigrationStagingCliError extends Error {
  readonly code: MigrationStagingCliErrorCode

  constructor(code: MigrationStagingCliErrorCode, safeMessage: string) {
    super(safeMessage)
    this.name = 'MigrationStagingCliError'
    this.code = code
  }
}

export type MigrationStagingCliArguments =
  | {
      readonly mode: 'inspect'
      readonly manifestPath: string
    }
  | {
      readonly mode: 'reset'
      readonly manifestPath: string
      readonly expectedRevision: number
      readonly priorManifestChecksum: string
      readonly confirmation: string
    }

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const retainedMunicipalityFeatures = new Set<string>(
  retainedFeatureMigrationKeys,
)
const revisionSchema = z
  .string()
  .regex(/^[1-9][0-9]*$/u)
  .transform(Number)
  .pipe(z.number().int().safe().positive())

export const parseMigrationStagingArguments = (
  args: readonly string[],
): MigrationStagingCliArguments => {
  let reset = false
  let manifestPath: string | undefined
  let expectedRevision: string | undefined
  let priorManifestChecksum: string | undefined
  let confirmation: string | undefined

  const values = new Map([
    ['--manifest-path', (value: string) => (manifestPath = value)],
    ['--expected-revision', (value: string) => (expectedRevision = value)],
    [
      '--prior-manifest-checksum',
      (value: string) => (priorManifestChecksum = value),
    ],
    ['--confirm', (value: string) => (confirmation = value)],
  ])
  const seen = new Set<string>()
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--reset') {
      if (reset) {
        throw new MigrationStagingCliError(
          'MIGRATION_STAGING_ARGUMENT_INVALID',
          'Migration staging reset argument is repeated',
        )
      }
      reset = true
      continue
    }
    const assign = argument ? values.get(argument) : undefined
    if (!argument || !assign || seen.has(argument)) {
      throw new MigrationStagingCliError(
        'MIGRATION_STAGING_ARGUMENT_INVALID',
        'Migration staging arguments are invalid',
      )
    }
    const value = args[index + 1]
    if (!value || value.startsWith('--')) {
      throw new MigrationStagingCliError(
        'MIGRATION_STAGING_ARGUMENT_INVALID',
        'Migration staging argument is missing a value',
      )
    }
    assign(value)
    seen.add(argument)
    index += 1
  }

  if (!manifestPath || !isAbsolute(manifestPath)) {
    throw new MigrationStagingCliError(
      'MIGRATION_STAGING_MANIFEST_PATH_INVALID',
      'Migration staging manifest path must be explicit and absolute',
    )
  }
  const hasResetGuards =
    expectedRevision !== undefined ||
    priorManifestChecksum !== undefined ||
    confirmation !== undefined
  if (!reset && hasResetGuards) {
    throw new MigrationStagingCliError(
      'MIGRATION_STAGING_ARGUMENT_INVALID',
      'Read-only inspection does not accept reset guards',
    )
  }
  if (!reset) return { mode: 'inspect', manifestPath }

  const parsedRevision = revisionSchema.safeParse(expectedRevision)
  const parsedChecksum = checksumSchema.safeParse(priorManifestChecksum)
  if (!parsedRevision.success || !parsedChecksum.success || !confirmation) {
    throw new MigrationStagingCliError(
      'MIGRATION_STAGING_ARGUMENT_INVALID',
      'Migration staging reset requires every strict guard',
    )
  }
  return {
    mode: 'reset',
    manifestPath,
    expectedRevision: parsedRevision.data,
    priorManifestChecksum: parsedChecksum.data,
    confirmation,
  }
}

export const readMigrationStagingManifest = async (
  manifestPath: string,
): Promise<MigrationManifest> => {
  if (!isAbsolute(manifestPath)) {
    throw new MigrationStagingCliError(
      'MIGRATION_STAGING_MANIFEST_PATH_INVALID',
      'Migration staging manifest path must be explicit and absolute',
    )
  }
  let text: string
  try {
    text = await readFile(manifestPath, 'utf8')
  } catch {
    throw new MigrationStagingCliError(
      'MIGRATION_STAGING_MANIFEST_NOT_READABLE',
      'Migration staging manifest is not readable',
    )
  }
  let input: unknown
  try {
    input = JSON.parse(text) as unknown
  } catch {
    throw new MigrationStagingCliError(
      'MIGRATION_STAGING_MANIFEST_INVALID',
      'Migration staging manifest is not valid JSON',
    )
  }
  try {
    const manifest = parseMigrationManifest(input)
    if (!retainedMunicipalityFeatures.has(manifest.featureKey)) {
      throw new Error('unsupported municipality feature')
    }
    return manifest
  } catch {
    throw new MigrationStagingCliError(
      'MIGRATION_STAGING_MANIFEST_INVALID',
      'Migration staging requires a strict retained-feature manifest',
    )
  }
}

export const loadMigrationStagingTenantDatabaseUrl = (
  environment: Readonly<Record<string, string | undefined>>,
): string => {
  const raw = environment.DOSVIT_MIGRATION_STAGING_TENANT_DATABASE_URL?.trim()
  if (!raw) {
    throw new MigrationStagingCliError(
      'MIGRATION_STAGING_TENANT_DATABASE_URL_REQUIRED',
      'Migration staging requires an explicit tenant database URL',
    )
  }
  try {
    const url = new URL(raw)
    const isPostgres = ['postgres:', 'postgresql:'].includes(url.protocol)
    const hasDatabase = url.pathname.length > 1
    if (!isPostgres || !url.hostname || !hasDatabase || url.hash) {
      throw new Error('invalid tenant database URL')
    }
    return url.toString()
  } catch {
    throw new MigrationStagingCliError(
      'MIGRATION_STAGING_TENANT_DATABASE_URL_INVALID',
      'Migration staging tenant database URL is invalid',
    )
  }
}

export type MigrationStagingCliContext = {
  readonly mode: 'inspect' | 'reset'
  readonly municipalityKey: string
  readonly featureKey: string
}

export const migrationStagingCliFailure = (
  error: unknown,
  context: MigrationStagingCliContext | null,
) => ({
  type: 'migration-staging' as const,
  status: 'failed' as const,
  code:
    error instanceof MigrationStagingCliError ||
    error instanceof MigrationStagingOperatorError
      ? error.code
      : ('MIGRATION_STAGING_OPERATOR_FAILED' as const),
  mode: context?.mode ?? null,
  municipalityKey: context?.municipalityKey ?? null,
  featureKey: context?.featureKey ?? null,
})
