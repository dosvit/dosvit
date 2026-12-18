import type { Client } from 'pg'

import {
  createMigrationScope,
  type MigrationManifest,
} from './migration-manifest'

export type MigrationStagingOperatorErrorCode =
  | 'MIGRATION_STAGING_CHECKPOINT_NOT_FOUND'
  | 'MIGRATION_STAGING_CHECKPOINT_STATE_INVALID'
  | 'MIGRATION_STAGING_COMPLETED_RESET_FORBIDDEN'
  | 'MIGRATION_STAGING_CONFIRMATION_REQUIRED'
  | 'MIGRATION_STAGING_DELETE_CONFLICT'
  | 'MIGRATION_STAGING_MANIFEST_CHECKSUM_CONFLICT'
  | 'MIGRATION_STAGING_REVISION_CONFLICT'
  | 'MIGRATION_STAGING_TENANT_IDENTITY_MISMATCH'

export class MigrationStagingOperatorError extends Error {
  readonly code: MigrationStagingOperatorErrorCode

  constructor(code: MigrationStagingOperatorErrorCode, safeMessage: string) {
    super(safeMessage)
    this.name = 'MigrationStagingOperatorError'
    this.code = code
  }
}

type CheckpointRow = {
  readonly manifest_checksum: string
  readonly revision: number
  readonly status: string
  readonly cursor: string | null
  readonly extracted_record_count: number
  readonly loaded_record_count: number
}

type StagingSummary = {
  readonly count: number
  readonly minimum_ordinal: number | null
  readonly maximum_ordinal: number | null
}

type InspectionBase = {
  readonly type: 'migration-staging'
  readonly status: 'succeeded'
  readonly mode: 'inspect'
  readonly municipalityKey: string
  readonly featureKey: string
  readonly manifestChecksum: string
}

export type MigrationStagingInspection =
  | (InspectionBase & { readonly outcome: 'absent' })
  | (InspectionBase & {
      readonly outcome: 'incomplete' | 'completed'
      readonly checkpointStatus: 'running' | 'ready' | 'completed'
      readonly revision: number
      readonly checkpointManifestChecksum: string
      readonly manifestMatches: boolean
      readonly extractedRecordCount: number
      readonly loadedRecordCount: number
      readonly stagedRecordCount: number
      readonly cursorPresent: boolean
      readonly ordinalSequenceValid: boolean
      readonly stagingConsistent: boolean
    })

export type MigrationStagingResetResult = {
  readonly type: 'migration-staging'
  readonly status: 'succeeded'
  readonly mode: 'reset'
  readonly outcome: 'reset'
  readonly municipalityKey: string
  readonly featureKey: string
  readonly revision: number
  readonly deletedStagedRecordCount: number
}

const incompleteStatuses = new Set(['running', 'ready'])
const checksumPattern = /^[a-f0-9]{64}$/u

const withLockedScope = async <Result>(
  client: Client,
  manifest: MigrationManifest,
  access: 'read-only' | 'read-write',
  execute: () => Promise<Result>,
): Promise<Result> => {
  const scope = createMigrationScope(manifest)
  await client.query(
    access === 'read-only' ? 'begin transaction read only' : 'begin',
  )
  try {
    // Ignore connection-string search_path overrides; production state is in
    // public, while pg_temp remains first only for isolated integration proof.
    await client.query('set local search_path to pg_temp, public')
    // This is deliberately identical to the migration runner lock key.
    await client.query({
      text: 'select pg_advisory_xact_lock(hashtext($1))',
      values: [scope.id],
    })
    const identities = await client.query<{
      readonly municipality_id: string
    }>('select municipality_id::text from dosvit_tenant_identity')
    if (
      identities.rows.length !== 1 ||
      identities.rows[0]?.municipality_id !== manifest.municipalityId
    ) {
      throw new MigrationStagingOperatorError(
        'MIGRATION_STAGING_TENANT_IDENTITY_MISMATCH',
        'Tenant database identity does not match the migration manifest',
      )
    }
    const result = await execute()
    await client.query('commit')
    return result
  } catch (error) {
    await client.query('rollback')
    throw error
  }
}

const readStagingSummary = async (
  client: Client,
  scopeId: string,
): Promise<StagingSummary> =>
  (
    await client.query<StagingSummary>({
      text: `select count(*)::integer as count,
                    min(ordinal)::integer as minimum_ordinal,
                    max(ordinal)::integer as maximum_ordinal
             from legacy_migration_staged_records where scope_id = $1`,
      values: [scopeId],
    })
  ).rows[0] ?? { count: 0, minimum_ordinal: null, maximum_ordinal: null }

export const migrationStagingResetConfirmation = (
  manifest: Pick<MigrationManifest, 'municipalityKey' | 'featureKey'>,
  revision: number,
): string =>
  `RESET:${manifest.municipalityKey}:${manifest.featureKey}:${revision}`

export const assertMigrationStagingResetGuards = (input: {
  readonly manifest: MigrationManifest
  readonly expectedRevision: number
  readonly priorManifestChecksum: string
  readonly confirmation: string
}): void => {
  if (
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 1 ||
    !checksumPattern.test(input.priorManifestChecksum) ||
    input.confirmation !==
      migrationStagingResetConfirmation(input.manifest, input.expectedRevision)
  ) {
    throw new MigrationStagingOperatorError(
      'MIGRATION_STAGING_CONFIRMATION_REQUIRED',
      'Migration staging reset requires exact reviewed guards',
    )
  }
}

export const inspectMigrationStaging = async (
  client: Client,
  manifest: MigrationManifest,
): Promise<MigrationStagingInspection> => {
  const scope = createMigrationScope(manifest)
  return withLockedScope(client, manifest, 'read-only', async () => {
    const checkpoint = (
      await client.query<CheckpointRow>({
        text: `select manifest_checksum, revision, status, cursor,
                      extracted_record_count, loaded_record_count
               from legacy_migration_checkpoints where scope_id = $1`,
        values: [scope.id],
      })
    ).rows[0]
    const base: InspectionBase = {
      type: 'migration-staging',
      status: 'succeeded',
      mode: 'inspect',
      municipalityKey: manifest.municipalityKey,
      featureKey: manifest.featureKey,
      manifestChecksum: scope.manifestChecksum,
    }
    if (!checkpoint) return { ...base, outcome: 'absent' }
    if (
      checkpoint.status !== 'completed' &&
      !incompleteStatuses.has(checkpoint.status)
    ) {
      throw new MigrationStagingOperatorError(
        'MIGRATION_STAGING_CHECKPOINT_STATE_INVALID',
        'Migration checkpoint has an unsupported state',
      )
    }
    const checkpointStatus = checkpoint.status as
      | 'running'
      | 'ready'
      | 'completed'
    const staging = await readStagingSummary(client, scope.id)
    const ordinalSequenceValid =
      staging.count === 0
        ? staging.minimum_ordinal === null && staging.maximum_ordinal === null
        : staging.minimum_ordinal === 0 &&
          staging.maximum_ordinal === staging.count - 1
    const cursorStateValid =
      checkpointStatus === 'running'
        ? checkpoint.cursor !== null
        : checkpoint.cursor === null
    const stagingCountValid =
      checkpointStatus === 'completed'
        ? staging.count === 0
        : staging.count === checkpoint.loaded_record_count
    return {
      ...base,
      outcome: checkpointStatus === 'completed' ? 'completed' : 'incomplete',
      checkpointStatus,
      revision: checkpoint.revision,
      checkpointManifestChecksum: checkpoint.manifest_checksum.trim(),
      manifestMatches:
        checkpoint.manifest_checksum.trim() === scope.manifestChecksum,
      extractedRecordCount: checkpoint.extracted_record_count,
      loadedRecordCount: checkpoint.loaded_record_count,
      stagedRecordCount: staging.count,
      cursorPresent: checkpoint.cursor !== null,
      ordinalSequenceValid,
      stagingConsistent:
        ordinalSequenceValid && cursorStateValid && stagingCountValid,
    }
  })
}

export const resetMigrationStaging = async (
  client: Client,
  input: {
    readonly manifest: MigrationManifest
    readonly expectedRevision: number
    readonly priorManifestChecksum: string
    readonly confirmation: string
  },
): Promise<MigrationStagingResetResult> => {
  const { manifest, expectedRevision, priorManifestChecksum } = input
  assertMigrationStagingResetGuards(input)

  const scope = createMigrationScope(manifest)
  return withLockedScope(client, manifest, 'read-write', async () => {
    const checkpoint = (
      await client.query<CheckpointRow>({
        text: `select manifest_checksum, revision, status, cursor,
                      extracted_record_count, loaded_record_count
               from legacy_migration_checkpoints
               where scope_id = $1 for update`,
        values: [scope.id],
      })
    ).rows[0]
    if (!checkpoint) {
      throw new MigrationStagingOperatorError(
        'MIGRATION_STAGING_CHECKPOINT_NOT_FOUND',
        'Incomplete migration checkpoint was not found',
      )
    }
    if (checkpoint.status === 'completed') {
      throw new MigrationStagingOperatorError(
        'MIGRATION_STAGING_COMPLETED_RESET_FORBIDDEN',
        'Completed migration checkpoints can never be reset',
      )
    }
    if (!incompleteStatuses.has(checkpoint.status)) {
      throw new MigrationStagingOperatorError(
        'MIGRATION_STAGING_CHECKPOINT_STATE_INVALID',
        'Only running or ready migration checkpoints can be reset',
      )
    }
    if (checkpoint.revision !== expectedRevision) {
      throw new MigrationStagingOperatorError(
        'MIGRATION_STAGING_REVISION_CONFLICT',
        'Migration checkpoint revision changed before reset',
      )
    }
    if (checkpoint.manifest_checksum.trim() !== priorManifestChecksum) {
      throw new MigrationStagingOperatorError(
        'MIGRATION_STAGING_MANIFEST_CHECKSUM_CONFLICT',
        'Migration checkpoint manifest checksum changed before reset',
      )
    }

    const staged = await client.query({
      text: `delete from legacy_migration_staged_records where scope_id = $1`,
      values: [scope.id],
    })
    const checkpointDelete = await client.query({
      text: `delete from legacy_migration_checkpoints
             where scope_id = $1 and revision = $2
               and manifest_checksum = $3 and status in ('running', 'ready')`,
      values: [scope.id, expectedRevision, priorManifestChecksum],
    })
    if (checkpointDelete.rowCount !== 1) {
      throw new MigrationStagingOperatorError(
        'MIGRATION_STAGING_DELETE_CONFLICT',
        'Migration checkpoint changed while reset was committing',
      )
    }
    return {
      type: 'migration-staging',
      status: 'succeeded',
      mode: 'reset',
      outcome: 'reset',
      municipalityKey: manifest.municipalityKey,
      featureKey: manifest.featureKey,
      revision: expectedRevision,
      deletedStagedRecordCount: staged.rowCount ?? 0,
    }
  })
}
