import type { Client } from 'pg'
import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { MigrationScope } from '../migration-manifest'
import type {
  JsonValue,
  MigrationCheckpoint,
  MigrationRecord,
  MunicipalityMigrationTarget,
} from '../migration-model'
import { createPostgresStagedMigrationTarget } from '../postgres-staged-migration-target'
import type {
  EDataSpendingLegacyMigrationValue,
  EDataSpendingLegacyOwner,
  EDataSpendingLegacyPlan,
} from './e-data-spending-model'
import { writeEDataSpendingTargetRecord } from './e-data-spending-target-values'

type CheckpointRow = {
  readonly scope_id: string
  readonly manifest_checksum: string
  readonly revision: number
  readonly status: 'running' | 'ready' | 'completed'
  readonly cursor: string | null
  readonly extracted_record_count: number
  readonly loaded_record_count: number
  readonly source_checksum: string
  readonly target_checksum: string
}

type MappingRow = {
  readonly scope_id: string
  readonly target_id: string
  readonly entity_type: string
  readonly legacy_id: string
}

export const assertEDataSpendingTenantIdentity = async (
  client: Client,
  municipalityId: string,
): Promise<void> => {
  const result = await client.query<{ readonly municipality_id: string }>(
    'select municipality_id::text from dosvit_tenant_identity',
  )
  if (
    result.rows.length !== 1 ||
    result.rows[0]?.municipality_id !== municipalityId
  ) {
    throw new MigrationOperationalError(
      'TENANT_DATABASE_IDENTITY_MISMATCH',
      'Target database does not belong to the E-data Spending municipality',
    )
  }
}

const plannedOwners = (
  plan: EDataSpendingLegacyPlan,
): readonly EDataSpendingLegacyOwner[] => {
  const owners = new Map<string, EDataSpendingLegacyOwner>()
  for (const record of plan.records) {
    if (
      record.value.kind !== 'transaction' &&
      record.value.kind !== 'contract'
    ) {
      continue
    }
    for (const owner of record.value.owners) {
      owners.set(`${owner.kind}:${owner.id}`, owner)
    }
  }
  return [...owners.values()]
}

export const assertEDataSpendingTargetOwners = async (
  client: Client,
  plan: EDataSpendingLegacyPlan,
): Promise<void> => {
  for (const owner of plannedOwners(plan)) {
    if (owner.kind === 'community-structure') {
      const rows = (
        await client.query<{
          readonly kind: string
          readonly title: string | null
          readonly edrpou: string | null
          readonly slug: string
        }>({
          text: `select kind, title, edrpou, slug
                 from community_structure_units where id = $1`,
          values: [owner.id],
        })
      ).rows
      const row = rows[0]
      const pathMatches =
        owner.publicPath === null ||
        owner.publicPath === `/cc-structure/unit/${row?.slug}`
      if (
        rows.length !== 1 ||
        row?.kind !== 'department' ||
        row.title !== owner.title ||
        row.edrpou !== owner.edrpou ||
        !pathMatches
      ) {
        throw new MigrationOperationalError(
          'E_DATA_SPENDING_TARGET_OWNER_MISMATCH',
          'Reviewed Community Structure owner does not match the municipality database',
        )
      }
      continue
    }
    const rows = (
      await client.query<{
        readonly title: string
        readonly edrpou: string | null
        readonly slug: string
      }>({
        text: 'select title, edrpou, slug from enterprises where id = $1',
        values: [owner.id],
      })
    ).rows
    const row = rows[0]
    const pathMatches =
      owner.publicPath === null ||
      owner.publicPath === `/enterprises-registry/${row?.slug}`
    if (
      rows.length !== 1 ||
      row?.title !== owner.title ||
      row.edrpou !== owner.edrpou ||
      !pathMatches
    ) {
      throw new MigrationOperationalError(
        'E_DATA_SPENDING_TARGET_OWNER_MISMATCH',
        'Reviewed Enterprise owner does not match the municipality database',
      )
    }
  }
}

export const assertEDataSpendingTargetReady = async (
  client: Client,
  scopeId: string,
): Promise<void> => {
  const checkpoint = await client.query({
    text: 'select scope_id from legacy_migration_checkpoints where scope_id = $1',
    values: [scopeId],
  })
  if (checkpoint.rows.length > 0) return
  const result = await client.query<{
    readonly settings: string
    readonly runs: string
    readonly checkpoints: string
    readonly rejections: string
    readonly transactions: string
    readonly transaction_owners: string
    readonly contracts: string
    readonly contract_owners: string
  }>(`select
        (select count(*) from e_data_spending_settings)::text as settings,
        (select count(*) from e_data_spending_import_runs)::text as runs,
        (select count(*) from e_data_spending_import_checkpoints)::text as checkpoints,
        (select count(*) from e_data_spending_import_rejections)::text as rejections,
        (select count(*) from e_data_spending_transactions)::text as transactions,
        (select count(*) from e_data_spending_transaction_owners)::text as transaction_owners,
        (select count(*) from e_data_spending_contracts)::text as contracts,
        (select count(*) from e_data_spending_contract_owners)::text as contract_owners`)
  const row = result.rows[0]
  const total = row
    ? Object.values(row).reduce((sum, value) => sum + Number(value), 0)
    : -1
  if (total !== 0) {
    throw new MigrationOperationalError(
      'E_DATA_SPENDING_TARGET_NOT_EMPTY',
      'E-data Spending target must be empty before the first legacy batch',
    )
  }
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertEDataSpendingTenantIdentity(client, scope.municipalityId)
  const row = (
    await client.query<CheckpointRow>({
      text: `select scope_id, manifest_checksum, revision, status, cursor,
                    extracted_record_count, loaded_record_count,
                    source_checksum, target_checksum
             from legacy_migration_checkpoints where scope_id = $1`,
      values: [scope.id],
    })
  ).rows[0]
  return row
    ? {
        scopeId: row.scope_id,
        manifestChecksum: row.manifest_checksum,
        revision: row.revision,
        status: row.status,
        cursor: row.cursor,
        extractedRecordCount: row.extracted_record_count,
        loadedRecordCount: row.loaded_record_count,
        sourceChecksum: row.source_checksum,
        targetChecksum: row.target_checksum,
      }
    : null
}

const assertOrInsertMapping = async (
  client: Client,
  scope: MigrationScope,
  record: MigrationRecord<EDataSpendingLegacyMigrationValue>,
): Promise<void> => {
  const mapping = (
    await client.query<MappingRow>({
      text: `select scope_id, target_id::text, entity_type, legacy_id
             from legacy_identity_mappings where mapping_key = $1`,
      values: [record.mappingKey],
    })
  ).rows[0]
  if (
    mapping &&
    (mapping.scope_id !== scope.id ||
      mapping.target_id !== record.targetId ||
      mapping.entity_type !== record.identity.entityType ||
      mapping.legacy_id !== record.identity.legacyId)
  ) {
    throw new MigrationOperationalError(
      'E_DATA_SPENDING_MAPPING_CONFLICT',
      'Existing E-data Spending identity mapping disagrees with the immutable plan',
    )
  }
  if (mapping) return
  await client.query({
    text: `insert into legacy_identity_mappings
             (mapping_key, scope_id, target_id, entity_type, legacy_id,
              created_at, updated_at)
           values ($1, $2, $3, $4, $5, now(), now())`,
    values: [
      record.mappingKey,
      scope.id,
      record.targetId,
      record.identity.entityType,
      record.identity.legacyId,
    ],
  })
}

export type PostgresEDataSpendingTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

const appendCompletionAudit = async (
  client: Client,
  options: PostgresEDataSpendingTargetOptions,
  scope: MigrationScope,
  checkpoint: MigrationCheckpoint,
): Promise<void> => {
  const details = {
    scopeId: scope.id,
    manifestChecksum: checkpoint.manifestChecksum,
    extractedRecordCount: checkpoint.extractedRecordCount,
    loadedRecordCount: checkpoint.loadedRecordCount,
    sourceChecksum: checkpoint.sourceChecksum,
    targetChecksum: checkpoint.targetChecksum,
    featureEnabled: options.featureEnabled,
  }
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1, $2, 'system', null, null, null, null,
                   'legacy-migration', $3, 'e-data-spending',
                   'e-data-spending.legacy-import.completed',
                   'migration-scope', $4, $5::jsonb, $6::timestamptz, now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-e-data-spending:${checkpoint.manifestChecksum.slice(0, 24)}`,
      scope.id,
      JSON.stringify(details),
      options.auditOccurredAt,
    ],
  })
  const actual = (
    await client.query<{
      readonly municipality_id: string
      readonly feature_key: string
      readonly action: string
      readonly target_id: string | null
      readonly details: unknown
    }>({
      text: `select municipality_id::text, feature_key, action, target_id,
                    details from audit_events where id = $1`,
      values: [options.auditEventId],
    })
  ).rows[0]
  if (
    actual?.municipality_id !== scope.municipalityId ||
    actual.feature_key !== 'e-data-spending' ||
    actual.action !== 'e-data-spending.legacy-import.completed' ||
    actual.target_id !== scope.id ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'E_DATA_SPENDING_AUDIT_CONFLICT',
      'Existing E-data Spending completion audit disagrees with this run',
    )
  }
}

export const createPostgresEDataSpendingTarget = (
  client: Client,
  options: PostgresEDataSpendingTargetOptions,
): MunicipalityMigrationTarget<EDataSpendingLegacyMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: { read: (scope) => readCheckpoint(client, scope) },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertEDataSpendingTenantIdentity(
              client,
              input.scope.municipalityId,
            )
            await client.query({
              text: 'select pg_advisory_xact_lock(hashtext($1))',
              values: [input.scope.id],
            })
            const current = await client.query<{ readonly revision: number }>({
              text: `select revision from legacy_migration_checkpoints
                 where scope_id = $1 for update`,
              values: [input.scope.id],
            })
            if ((current.rows[0]?.revision ?? 0) !== input.expectedRevision) {
              throw new MigrationOperationalError(
                'CHECKPOINT_CONFLICT',
                'E-data Spending checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writeEDataSpendingTargetRecord(
                client,
                record,
              )
              counts[outcome] += 1
              await assertOrInsertMapping(client, input.scope, record)
            }
            await client.query({
              text: `insert into legacy_migration_checkpoints
                   (scope_id, manifest_checksum, revision, status, cursor,
                    extracted_record_count, loaded_record_count,
                    source_checksum, target_checksum, created_at, updated_at)
                 values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), now())
                 on conflict (scope_id) do update set
                   manifest_checksum = excluded.manifest_checksum,
                   revision = excluded.revision,
                   status = excluded.status,
                   cursor = excluded.cursor,
                   extracted_record_count = excluded.extracted_record_count,
                   loaded_record_count = excluded.loaded_record_count,
                   source_checksum = excluded.source_checksum,
                   target_checksum = excluded.target_checksum,
                   updated_at = now()`,
              values: [
                input.nextCheckpoint.scopeId,
                input.nextCheckpoint.manifestChecksum,
                input.nextCheckpoint.revision,
                input.nextCheckpoint.status,
                input.nextCheckpoint.cursor,
                input.nextCheckpoint.extractedRecordCount,
                input.nextCheckpoint.loadedRecordCount,
                input.nextCheckpoint.sourceChecksum,
                input.nextCheckpoint.targetChecksum,
              ],
            })
            if (input.nextCheckpoint.status === 'completed') {
              await appendCompletionAudit(
                client,
                options,
                input.scope,
                input.nextCheckpoint,
              )
            }
            await client.query('commit')
            committed = true
            await options.afterCommit?.()
            return counts
          } catch (error) {
            if (!committed) await client.query('rollback')
            throw error
          }
        },
      },
    }),
    { afterStageCommit: options.afterCommit },
  )
