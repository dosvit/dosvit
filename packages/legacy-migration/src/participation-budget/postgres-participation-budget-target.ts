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
  ParticipationBudgetCurrentSnapshot,
  ParticipationBudgetLegacyMapping,
  ParticipationBudgetLegacyRecord,
  ParticipationBudgetMigrationValue,
} from './participation-budget-model'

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

type ParticipationBudgetTargetState = {
  readonly settings: ParticipationBudgetMigrationValue['settings'] | null
  readonly currentSnapshot: ParticipationBudgetCurrentSnapshot | null
  readonly legacyImport:
    | ParticipationBudgetMigrationValue['legacyImport']
    | null
  readonly legacyRecords: readonly ParticipationBudgetLegacyRecord[]
  readonly mappings: readonly ParticipationBudgetLegacyMapping[]
}

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'PARTICIPATION_BUDGET_TARGET_TIMESTAMP_INVALID',
      'Participation Budget target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

const sortLegacyRecords = (
  records: readonly ParticipationBudgetLegacyRecord[],
): readonly ParticipationBudgetLegacyRecord[] =>
  [...records].sort(
    (left, right) =>
      left.recordType.localeCompare(right.recordType) ||
      left.position - right.position ||
      left.id.localeCompare(right.id),
  )

export const expectedParticipationBudgetTargetState = (
  value: ParticipationBudgetMigrationValue,
): ParticipationBudgetTargetState => ({
  settings: value.settings,
  currentSnapshot: value.currentSnapshot,
  legacyImport: value.legacyImport,
  legacyRecords: sortLegacyRecords(value.legacyRecords),
  mappings: [...value.mappings].sort((left, right) =>
    left.mappingKey.localeCompare(right.mappingKey),
  ),
})

const readSettings = async (
  client: Client,
): Promise<ParticipationBudgetTargetState['settings']> => {
  const rows = (
    await client.query<{
      readonly provider_base_url: string | null
      readonly revision: number
      readonly created_at: Date | string
      readonly updated_at: Date | string
    }>(
      `select provider_base_url, revision, created_at, updated_at
       from participation_budget_settings where key = 'default'`,
    )
  ).rows
  if (rows.length > 1) {
    throw new MigrationOperationalError(
      'PARTICIPATION_BUDGET_TARGET_CARDINALITY_INVALID',
      'Participation Budget target contains multiple default settings rows',
    )
  }
  const row = rows[0]
  return row
    ? {
        providerBaseUrl: row.provider_base_url,
        revision: row.revision as 1,
        createdAt: timestamp(row.created_at),
        updatedAt: timestamp(row.updated_at),
      }
    : null
}

const readCurrentSnapshot = async (
  client: Client,
): Promise<ParticipationBudgetCurrentSnapshot | null> => {
  const row = (
    await client.query<{
      readonly provider_base_url: string
      readonly session_starts_at: Date | string | null
      readonly projects_count: number
      readonly budget: string
      readonly captured_at: Date | string
    }>(
      `select provider_base_url, session_starts_at, projects_count,
              budget::text, captured_at
       from participation_budget_snapshots where key = 'current'`,
    )
  ).rows[0]
  if (!row) return null
  const stages = await client.query<{
    readonly key: ParticipationBudgetCurrentSnapshot['stages'][number]['key']
    readonly ends_at: Date | string
    readonly sort_order: number
  }>(`select key::text, ends_at, sort_order
       from participation_budget_stages where snapshot_key = 'current'
       order by sort_order, key::text`)
  const projects = await client.query<{
    readonly id: string
    readonly code: string
    readonly name: string
    readonly created_at: Date | string
    readonly category_name: string | null
    readonly category_color: string | null
    readonly status: ParticipationBudgetCurrentSnapshot['projects'][number]['status']
    readonly author_display_name: string | null
    readonly budget: string
    readonly external_url: string
    readonly sort_order: number
  }>(`select id::text, code, name, created_at, category_name,
              category_color, status::text, author_display_name,
              budget::text, external_url, sort_order
       from participation_budget_projects where snapshot_key = 'current'
       order by sort_order, id::text`)
  return {
    providerBaseUrl: row.provider_base_url,
    sessionStartsAt:
      row.session_starts_at === null ? null : timestamp(row.session_starts_at),
    projectsCount: row.projects_count,
    budget: row.budget,
    capturedAt: timestamp(row.captured_at),
    stages: stages.rows.map((stage) => ({
      key: stage.key,
      endsAt: timestamp(stage.ends_at),
      sortOrder: stage.sort_order,
    })),
    projects: projects.rows.map((project) => ({
      id: project.id,
      code: project.code,
      name: project.name,
      createdAt: timestamp(project.created_at),
      categoryName: project.category_name,
      categoryColor: project.category_color,
      status: project.status,
      authorDisplayName: project.author_display_name,
      budget: project.budget,
      externalUrl: project.external_url,
      sortOrder: project.sort_order,
    })),
  }
}

const readLegacyImport = async (
  client: Client,
  importId: string,
): Promise<ParticipationBudgetTargetState['legacyImport']> => {
  const row = (
    await client.query<{
      readonly id: string
      readonly scope_id: string
      readonly source_version: string
      readonly source_commit: string
      readonly schema_fingerprint: string
      readonly assignment_state: 'active' | 'inactive'
      readonly link_history_coverage: 'unavailable' | 'partial'
      readonly provider_snapshot_coverage: 'none' | 'sampled'
      readonly provider_state: unknown
      readonly source_captured_at: Date | string
      readonly records_checksum: string
      readonly imported_at: Date | string
    }>({
      text: `select id::text, scope_id, source_version, source_commit,
                    schema_fingerprint, assignment_state,
                    link_history_coverage, provider_snapshot_coverage,
                    provider_state, source_captured_at, records_checksum,
                    imported_at
             from participation_budget_legacy_imports where id = $1`,
      values: [importId],
    })
  ).rows[0]
  return row
    ? {
        id: row.id,
        scopeId: row.scope_id,
        sourceVersion: row.source_version as '0.0.3-beta.3',
        sourceCommit: row.source_commit,
        schemaFingerprint: row.schema_fingerprint,
        assignmentState: row.assignment_state,
        linkHistoryCoverage: row.link_history_coverage,
        providerSnapshotCoverage: row.provider_snapshot_coverage,
        providerState: row.provider_state as JsonValue,
        sourceCapturedAt: timestamp(row.source_captured_at),
        recordsChecksum: row.records_checksum,
        importedAt: timestamp(row.imported_at),
      }
    : null
}

const readLegacyRecords = async (
  client: Client,
  importId: string,
): Promise<readonly ParticipationBudgetLegacyRecord[]> =>
  (
    await client.query<{
      readonly id: string
      readonly import_id: string
      readonly parent_id: string | null
      readonly record_type: ParticipationBudgetLegacyRecord['recordType']
      readonly legacy_id: string
      readonly position: number
      readonly payload: unknown
      readonly recorded_at: Date | string
    }>({
      text: `select id::text, import_id::text, parent_id::text, record_type,
                    legacy_id, position, payload, recorded_at
             from participation_budget_legacy_records where import_id = $1
             order by record_type, position, id::text`,
      values: [importId],
    })
  ).rows.map((row) => ({
    id: row.id,
    importId: row.import_id,
    parentId: row.parent_id,
    recordType: row.record_type,
    legacyId: row.legacy_id,
    position: row.position,
    payload: row.payload as JsonValue,
    recordedAt: timestamp(row.recorded_at),
  }))

const readMappings = async (
  client: Client,
  scopeId: string,
): Promise<readonly ParticipationBudgetLegacyMapping[]> =>
  (
    await client.query<{
      readonly mapping_key: string
      readonly target_id: string
      readonly entity_type: string
      readonly legacy_id: string
      readonly created_at: Date | string
      readonly updated_at: Date | string
    }>({
      text: `select mapping_key, target_id::text, entity_type, legacy_id,
                    created_at, updated_at
             from legacy_identity_mappings where scope_id = $1
             order by mapping_key`,
      values: [scopeId],
    })
  ).rows.map((row) => ({
    mappingKey: row.mapping_key,
    targetId: row.target_id,
    entityType: row.entity_type,
    legacyId: row.legacy_id,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
  }))

export const readParticipationBudgetTargetState = async (
  client: Client,
  expected: ParticipationBudgetMigrationValue,
): Promise<ParticipationBudgetTargetState> => {
  // A pg Client has one connection and must not execute overlapping queries.
  const settings = await readSettings(client)
  const currentSnapshot = await readCurrentSnapshot(client)
  const legacyImport = await readLegacyImport(client, expected.legacyImport.id)
  const legacyRecords = await readLegacyRecords(
    client,
    expected.legacyImport.id,
  )
  const mappings = await readMappings(client, expected.legacyImport.scopeId)
  return { settings, currentSnapshot, legacyImport, legacyRecords, mappings }
}

export const assertParticipationBudgetTenantIdentity = async (
  client: Client,
  municipalityId: string,
): Promise<void> => {
  const rows = (
    await client.query<{ readonly municipality_id: string }>(
      'select municipality_id::text from dosvit_tenant_identity',
    )
  ).rows
  if (rows.length !== 1 || rows[0]?.municipality_id !== municipalityId) {
    throw new MigrationOperationalError(
      'TENANT_DATABASE_IDENTITY_MISMATCH',
      'Target database does not belong to the Participation Budget municipality',
    )
  }
}

export const readParticipationBudgetCheckpoint = async (
  client: Client,
  scope: MigrationScope,
): Promise<MigrationCheckpoint | null> => {
  await assertParticipationBudgetTenantIdentity(client, scope.municipalityId)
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

export const assertFreshParticipationBudgetTarget = async (
  client: Client,
  scopeId: string,
  checkpoint: MigrationCheckpoint | null,
): Promise<void> => {
  if (checkpoint) return
  const counts = (
    await client.query<Readonly<Record<string, string>>>({
      text: `select
               (select count(*)::text from participation_budget_settings) as settings,
               (select count(*)::text from participation_budget_snapshots) as snapshots,
               (select count(*)::text from participation_budget_stages) as stages,
               (select count(*)::text from participation_budget_projects) as projects,
               (select count(*)::text from participation_budget_legacy_imports) as imports,
               (select count(*)::text from participation_budget_legacy_records) as records,
               (select count(*)::text from legacy_identity_mappings
                where scope_id = $1) as mappings,
               (select count(*)::text from audit_events
                where feature_key = 'participation-budget'
                  and action = 'participation-budget.legacy-import.completed'
                  and target_id = $1) as audits`,
      values: [scopeId],
    })
  ).rows[0]
  if (!counts || Object.values(counts).some((count) => count !== '0')) {
    throw new MigrationOperationalError(
      'PARTICIPATION_BUDGET_TARGET_NOT_EMPTY',
      'Fresh Participation Budget import refuses to overwrite target, history, mapping, or audit rows',
    )
  }
}

const writeCurrentProjection = async (
  client: Client,
  value: ParticipationBudgetMigrationValue,
): Promise<void> => {
  await client.query('delete from participation_budget_snapshots')
  await client.query({
    text: `insert into participation_budget_settings
             (key, provider_base_url, revision, created_at, updated_at)
           values ('default', $1, $2, $3::timestamptz, $4::timestamptz)
           on conflict (key) do update set
             provider_base_url = excluded.provider_base_url,
             revision = excluded.revision,
             created_at = excluded.created_at,
             updated_at = excluded.updated_at`,
    values: [
      value.settings.providerBaseUrl,
      value.settings.revision,
      value.settings.createdAt,
      value.settings.updatedAt,
    ],
  })
  const snapshot = value.currentSnapshot
  if (!snapshot) return
  await client.query({
    text: `insert into participation_budget_snapshots
             (key, provider_base_url, session_starts_at, projects_count,
              budget, captured_at)
           values ('current', $1, $2::timestamptz, $3, $4::numeric,
                   $5::timestamptz)`,
    values: [
      snapshot.providerBaseUrl,
      snapshot.sessionStartsAt,
      snapshot.projectsCount,
      snapshot.budget,
      snapshot.capturedAt,
    ],
  })
  for (const stage of snapshot.stages) {
    await client.query({
      text: `insert into participation_budget_stages
               (snapshot_key, key, ends_at, sort_order)
             values ('current', $1, $2::timestamptz, $3)`,
      values: [stage.key, stage.endsAt, stage.sortOrder],
    })
  }
  for (const project of snapshot.projects) {
    await client.query({
      text: `insert into participation_budget_projects
               (id, snapshot_key, code, name, created_at, category_name,
                category_color, status, author_display_name, budget,
                external_url, sort_order)
             values ($1, 'current', $2, $3, $4::timestamptz, $5, $6,
                     $7, $8, $9::numeric, $10, $11)`,
      values: [
        project.id,
        project.code,
        project.name,
        project.createdAt,
        project.categoryName,
        project.categoryColor,
        project.status,
        project.authorDisplayName,
        project.budget,
        project.externalUrl,
        project.sortOrder,
      ],
    })
  }
}

const writeLegacyEvidence = async (
  client: Client,
  value: ParticipationBudgetMigrationValue,
): Promise<void> => {
  const legacyImport = value.legacyImport
  await client.query({
    text: `insert into participation_budget_legacy_imports
             (id, scope_id, source_version, source_commit,
              schema_fingerprint, assignment_state, link_history_coverage,
              provider_snapshot_coverage, provider_state,
              source_captured_at, records_checksum, imported_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb,
                   $10::timestamptz, $11, $12::timestamptz)
           on conflict (id) do update set
             scope_id = excluded.scope_id,
             source_version = excluded.source_version,
             source_commit = excluded.source_commit,
             schema_fingerprint = excluded.schema_fingerprint,
             assignment_state = excluded.assignment_state,
             link_history_coverage = excluded.link_history_coverage,
             provider_snapshot_coverage = excluded.provider_snapshot_coverage,
             provider_state = excluded.provider_state,
             source_captured_at = excluded.source_captured_at,
             records_checksum = excluded.records_checksum,
             imported_at = excluded.imported_at`,
    values: [
      legacyImport.id,
      legacyImport.scopeId,
      legacyImport.sourceVersion,
      legacyImport.sourceCommit,
      legacyImport.schemaFingerprint,
      legacyImport.assignmentState,
      legacyImport.linkHistoryCoverage,
      legacyImport.providerSnapshotCoverage,
      JSON.stringify(legacyImport.providerState),
      legacyImport.sourceCapturedAt,
      legacyImport.recordsChecksum,
      legacyImport.importedAt,
    ],
  })
  await client.query({
    text: 'delete from participation_budget_legacy_records where import_id = $1',
    values: [legacyImport.id],
  })
  for (const record of value.legacyRecords) {
    await client.query({
      text: `insert into participation_budget_legacy_records
               (id, import_id, parent_id, record_type, legacy_id, position,
                payload, recorded_at)
             values ($1, $2, $3, $4, $5, $6, $7::jsonb,
                     $8::timestamptz)`,
      values: [
        record.id,
        record.importId,
        record.parentId,
        record.recordType,
        record.legacyId,
        record.position,
        JSON.stringify(record.payload),
        record.recordedAt,
      ],
    })
  }
  await client.query({
    text: 'delete from legacy_identity_mappings where scope_id = $1',
    values: [legacyImport.scopeId],
  })
  for (const mapping of value.mappings) {
    await client.query({
      text: `insert into legacy_identity_mappings
               (mapping_key, scope_id, target_id, entity_type, legacy_id,
                created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6::timestamptz,
                     $7::timestamptz)`,
      values: [
        mapping.mappingKey,
        legacyImport.scopeId,
        mapping.targetId,
        mapping.entityType,
        mapping.legacyId,
        mapping.createdAt,
        mapping.updatedAt,
      ],
    })
  }
}

const writeTargetRecord = async (
  client: Client,
  record: MigrationRecord<ParticipationBudgetMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const expected = expectedParticipationBudgetTargetState(record.value)
  const actual = await readParticipationBudgetTargetState(client, record.value)
  if (
    checksumJson(actual as unknown as JsonValue) ===
    checksumJson(expected as unknown as JsonValue)
  ) {
    return 'unchanged'
  }
  const existed = actual.legacyImport !== null
  await writeCurrentProjection(client, record.value)
  await writeLegacyEvidence(client, record.value)
  return existed ? 'updated' : 'inserted'
}

export type PostgresParticipationBudgetTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly sourceCounts: Readonly<Record<string, number>>
  readonly historyCoverage: {
    readonly linkChanges: 'unavailable' | 'partial'
    readonly providerSnapshots: 'none' | 'sampled'
  }
  readonly providerStatus:
    | 'unconfigured'
    | 'not-checked'
    | 'available'
    | 'unavailable'
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

export const participationBudgetCompletionAuditDetails = (
  options: PostgresParticipationBudgetTargetOptions,
  scope: MigrationScope,
  checkpoint: MigrationCheckpoint,
): JsonValue =>
  ({
    scopeId: scope.id,
    manifestChecksum: checkpoint.manifestChecksum,
    extractedRecordCount: checkpoint.extractedRecordCount,
    loadedRecordCount: checkpoint.loadedRecordCount,
    sourceChecksum: checkpoint.sourceChecksum,
    targetChecksum: checkpoint.targetChecksum,
    featureEnabled: options.featureEnabled,
    sourceCounts: options.sourceCounts,
    historyCoverage: options.historyCoverage,
    providerStatus: options.providerStatus,
  }) as JsonValue

const appendCompletionAudit = async (
  client: Client,
  options: PostgresParticipationBudgetTargetOptions,
  scope: MigrationScope,
  checkpoint: MigrationCheckpoint,
): Promise<void> => {
  const details = participationBudgetCompletionAuditDetails(
    options,
    scope,
    checkpoint,
  )
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1, $2, 'system', null, null, null, null,
                   'legacy-migration', $3, 'participation-budget',
                   'participation-budget.legacy-import.completed',
                   'migration-scope', $4, $5::jsonb,
                   $6::timestamptz, now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-participation-budget:${checkpoint.manifestChecksum.slice(0, 24)}`,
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
  const expected = {
    municipality_id: scope.municipalityId,
    feature_key: 'participation-budget',
    action: 'participation-budget.legacy-import.completed',
    target_id: scope.id,
    details,
  }
  if (
    !actual ||
    checksumJson(actual as unknown as JsonValue) !==
      checksumJson(expected as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'PARTICIPATION_BUDGET_AUDIT_CONFLICT',
      'Existing Participation Budget completion audit disagrees with this run',
    )
  }
}

export const createPostgresParticipationBudgetTarget = (
  client: Client,
  options: PostgresParticipationBudgetTargetOptions,
): MunicipalityMigrationTarget<ParticipationBudgetMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: {
        read: (scope) => readParticipationBudgetCheckpoint(client, scope),
      },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertParticipationBudgetTenantIdentity(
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
                'Participation Budget checkpoint changed concurrently',
              )
            }
            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              const outcome = await writeTargetRecord(client, record)
              counts[outcome] += 1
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
