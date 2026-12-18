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
  PetitionsMigrationValue,
  PetitionsPlanRecord,
  PetitionsTargetSnapshot,
} from './petitions-model'
import type { PetitionsTargetInspector } from './petitions-reconciliation'
import {
  readPetitionsTargetValue,
  writePetitionsTargetRecord,
} from './petitions-target-values'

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
  readonly mapping_key: string
  readonly scope_id: string
  readonly target_id: string
  readonly entity_type: string
  readonly legacy_id: string
}

export const assertPetitionsTenantIdentity = async (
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
      'Target database does not belong to the Petitions municipality',
    )
  }
}

type ReferenceTable =
  | 'tenant_actors'
  | 'community_structure_units'
  | 'enterprises'
  | 'news_articles'
  | 'documents'

const assertExactReferenceRows = async (
  client: Client,
  input: {
    readonly table: ReferenceTable
    readonly ids: readonly string[]
    readonly municipalityId: string
  },
): Promise<void> => {
  const expected = [...new Set(input.ids)].sort()
  if (expected.length === 0) return
  const municipalityPredicate =
    input.table === 'tenant_actors' ? ' and municipality_id = $2' : ''
  const result = await client.query<{ readonly id: string }>({
    text: `select id::text from ${input.table}
           where id = any($1::uuid[])${municipalityPredicate}`,
    values:
      input.table === 'tenant_actors'
        ? [expected, input.municipalityId]
        : [expected],
  })
  const actual = result.rows.map(({ id }) => id).sort()
  if (checksumJson(expected) !== checksumJson(actual)) {
    throw new MigrationOperationalError(
      'PETITIONS_TARGET_REFERENCE_MISMATCH',
      `Petitions target ${input.table} references are incomplete`,
    )
  }
}

export const assertPostgresPetitionsReferences = async (
  client: Client,
  input: {
    readonly municipalityId: string
    readonly records: readonly PetitionsPlanRecord[]
  },
): Promise<void> => {
  await assertPetitionsTenantIdentity(client, input.municipalityId)
  const actors = new Set<string>()
  const communityUnits = new Set<string>()
  const enterprises = new Set<string>()
  const news = new Set<string>()
  const documents = new Set<string>()
  for (const { value } of input.records) {
    if (value.kind === 'settings') {
      for (const id of value.relatedNewsIds) news.add(id)
      for (const id of value.relatedDocumentIds) documents.add(id)
    }
    if (value.kind === 'petition') {
      actors.add(value.author.actorId)
      actors.add(value.submittedBy.actorId)
      if (value.responsible && !value.responsible.isHistorical) {
        const set =
          value.responsible.kind === 'community-structure-unit'
            ? communityUnits
            : enterprises
        set.add(value.responsible.referenceId)
      }
    }
    if (value.kind === 'vote' || value.kind === 'lifecycle-event') {
      actors.add(value.actor.actorId)
    }
  }
  await assertExactReferenceRows(client, {
    table: 'tenant_actors',
    ids: [...actors],
    municipalityId: input.municipalityId,
  })
  await assertExactReferenceRows(client, {
    table: 'community_structure_units',
    ids: [...communityUnits],
    municipalityId: input.municipalityId,
  })
  await assertExactReferenceRows(client, {
    table: 'enterprises',
    ids: [...enterprises],
    municipalityId: input.municipalityId,
  })
  await assertExactReferenceRows(client, {
    table: 'news_articles',
    ids: [...news],
    municipalityId: input.municipalityId,
  })
  await assertExactReferenceRows(client, {
    table: 'documents',
    ids: [...documents],
    municipalityId: input.municipalityId,
  })
}

const readCheckpoint = async (
  client: Client,
  scope: MigrationScope,
  records?: readonly PetitionsPlanRecord[] | undefined,
): Promise<MigrationCheckpoint | null> => {
  await assertPetitionsTenantIdentity(client, scope.municipalityId)
  if (records) {
    await assertPostgresPetitionsReferences(client, {
      municipalityId: scope.municipalityId,
      records,
    })
  }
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
  record: MigrationRecord<PetitionsMigrationValue>,
): Promise<void> => {
  const mapping = (
    await client.query<MappingRow>({
      text: `select mapping_key, scope_id, target_id::text, entity_type,
                    legacy_id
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
      'PETITIONS_MAPPING_CONFLICT',
      'Existing Petitions identity mapping disagrees with the immutable plan',
    )
  }
  if (mapping) return
  await client.query({
    text: `insert into legacy_identity_mappings
             (mapping_key, scope_id, target_id, entity_type, legacy_id,
              created_at, updated_at)
           values ($1,$2,$3,$4,$5,now(),now())`,
    values: [
      record.mappingKey,
      scope.id,
      record.targetId,
      record.identity.entityType,
      record.identity.legacyId,
    ],
  })
}

export type PetitionsStoredObjectVerifier = (input: {
  readonly targetId: string
  readonly value: Extract<
    PetitionsMigrationValue,
    { readonly kind: 'stored-object' }
  >
}) => Promise<boolean>

export type PostgresPetitionsTargetOptions = {
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly featureEnabled: boolean
  readonly publicRoutes: readonly string[]
  readonly records: readonly PetitionsPlanRecord[]
  readonly verifyStoredObject: PetitionsStoredObjectVerifier
  readonly afterCommit?: (() => Promise<void> | void) | undefined
}

const assertStoredObjectVerified = async (
  options: PostgresPetitionsTargetOptions,
  record: MigrationRecord<PetitionsMigrationValue>,
): Promise<void> => {
  if (record.value.kind !== 'stored-object') return
  let verified: boolean
  try {
    verified = await options.verifyStoredObject({
      targetId: record.targetId,
      value: record.value,
    })
  } catch {
    throw new MigrationOperationalError(
      'PETITIONS_TARGET_OBJECT_VERIFICATION_FAILED',
      'Petitions target object verification failed before metadata commit',
    )
  }
  if (!verified) {
    throw new MigrationOperationalError(
      'PETITIONS_TARGET_OBJECT_NOT_VERIFIED',
      'Petitions object metadata cannot commit before copied bytes are verified',
    )
  }
}

const completionAuditDetails = (
  checkpoint: MigrationCheckpoint,
  options: PostgresPetitionsTargetOptions,
) => ({
  scopeId: checkpoint.scopeId,
  manifestChecksum: checkpoint.manifestChecksum,
  extractedRecordCount: checkpoint.extractedRecordCount,
  loadedRecordCount: checkpoint.loadedRecordCount,
  sourceChecksum: checkpoint.sourceChecksum,
  targetChecksum: checkpoint.targetChecksum,
  featureEnabled: options.featureEnabled,
  publicRoutes: [...options.publicRoutes],
})

const appendCompletionAudit = async (
  client: Client,
  options: PostgresPetitionsTargetOptions,
  scope: MigrationScope,
  checkpoint: MigrationCheckpoint,
): Promise<void> => {
  const details = completionAuditDetails(checkpoint, options)
  await client.query({
    text: `insert into audit_events
             (id, municipality_id, actor_type, actor_id, actor_subject,
              actor_organization_id, actor_display_name, system_actor,
              request_id, feature_key, action, target_type, target_id,
              details, occurred_at, recorded_at)
           values ($1,$2,'system',null,null,null,null,'legacy-migration',$3,
                   'petitions','petitions.legacy-import.completed',
                   'migration-scope',$4,$5::jsonb,$6::timestamptz,now())
           on conflict (id) do nothing`,
    values: [
      options.auditEventId,
      scope.municipalityId,
      `legacy-petitions:${checkpoint.manifestChecksum.slice(0, 24)}`,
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
      readonly target_type: string | null
      readonly target_id: string | null
      readonly details: unknown
    }>({
      text: `select municipality_id::text, feature_key, action, target_type,
                    target_id, details from audit_events where id = $1`,
      values: [options.auditEventId],
    })
  ).rows[0]
  if (
    actual?.municipality_id !== scope.municipalityId ||
    actual.feature_key !== 'petitions' ||
    actual.action !== 'petitions.legacy-import.completed' ||
    actual.target_type !== 'migration-scope' ||
    actual.target_id !== scope.id ||
    checksumJson(actual.details as JsonValue) !==
      checksumJson(details as unknown as JsonValue)
  ) {
    throw new MigrationOperationalError(
      'PETITIONS_AUDIT_CONFLICT',
      'Existing Petitions completion audit disagrees with this run',
    )
  }
}

export const createPostgresPetitionsTarget = (
  client: Client,
  options: PostgresPetitionsTargetOptions,
): MunicipalityMigrationTarget<PetitionsMigrationValue> =>
  createPostgresStagedMigrationTarget(
    client,
    (client) => ({
      checkpoints: {
        read: (scope) => readCheckpoint(client, scope, options.records),
      },
      loader: {
        commitBatch: async (input) => {
          await client.query('begin')
          let committed = false
          try {
            await assertPostgresPetitionsReferences(client, {
              municipalityId: input.scope.municipalityId,
              records: options.records,
            })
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
                'Petitions checkpoint changed concurrently',
              )
            }

            const counts = { inserted: 0, updated: 0, unchanged: 0 }
            for (const record of input.records) {
              await assertStoredObjectVerified(options, record)
              const outcome = await writePetitionsTargetRecord(client, record)
              counts[outcome] += 1
              await assertOrInsertMapping(client, input.scope, record)
            }
            await client.query({
              text: `insert into legacy_migration_checkpoints
                   (scope_id, manifest_checksum, revision, status, cursor,
                    extracted_record_count, loaded_record_count,
                    source_checksum, target_checksum, created_at, updated_at)
                 values ($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),now())
                 on conflict (scope_id) do update set
                   manifest_checksum = excluded.manifest_checksum,
                   revision = excluded.revision, status = excluded.status,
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

const supportedEntityTypes = [
  'petition-settings',
  'petition-state',
  'petition-help',
  'petition-category',
  'petition-reception-point',
  'petition-reception-schedule',
  'petition-reception-contact',
  'petition-stored-object',
  'petition',
  'petition-file',
  'petition-vote',
  'petition-lifecycle-event',
] as const

type SupportedEntityType = (typeof supportedEntityTypes)[number]

const targetTableCounts = async (
  client: Client,
): Promise<Readonly<Record<SupportedEntityType, number>>> => {
  const row = (
    await client.query<Readonly<Record<string, string>>>(`select
      (select count(*)::text from petition_settings) as settings,
      (select count(*)::text from petition_state) as state,
      (select count(*)::text from petition_help) as help,
      (select count(*)::text from petition_categories) as categories,
      (select count(*)::text from petition_reception_points) as points,
      (select count(*)::text from petition_reception_schedules) as schedules,
      (select count(*)::text from petition_reception_contacts) as contacts,
      (select count(*)::text from stored_objects
        where owner_feature = 'petitions') as stored_objects,
      (select count(*)::text from petitions) as petitions,
      (select count(*)::text from petition_files) as files,
      (select count(*)::text from petition_votes) as votes,
      (select count(*)::text from petition_lifecycle_events) as events`)
  ).rows[0]
  if (!row) {
    throw new MigrationOperationalError(
      'PETITIONS_TARGET_SNAPSHOT_INVALID',
      'Petitions target table inventory is unavailable',
    )
  }
  return {
    'petition-settings': Number(row.settings),
    'petition-state': Number(row.state),
    'petition-help': Number(row.help),
    'petition-category': Number(row.categories),
    'petition-reception-point': Number(row.points),
    'petition-reception-schedule': Number(row.schedules),
    'petition-reception-contact': Number(row.contacts),
    'petition-stored-object': Number(row.stored_objects),
    petition: Number(row.petitions),
    'petition-file': Number(row.files),
    'petition-vote': Number(row.votes),
    'petition-lifecycle-event': Number(row.events),
  }
}

const assertExactMappingCoverage = async (
  client: Client,
  mappings: readonly MappingRow[],
): Promise<void> => {
  const actual = await targetTableCounts(client)
  for (const entityType of supportedEntityTypes) {
    const mapped = mappings.filter(
      (mapping) => mapping.entity_type === entityType,
    ).length
    if (mapped !== actual[entityType]) {
      throw new MigrationOperationalError(
        'PETITIONS_TARGET_MAPPING_COVERAGE_MISMATCH',
        'Petitions target rows and stable identity mappings are not one-to-one',
      )
    }
  }
  const provenance = (
    await client.query<{
      readonly provenance_count: number
      readonly petition_count: number
      readonly missing_count: number
    }>(`select
      (select count(*)::integer from petition_legacy_provenance) as provenance_count,
      (select count(*)::integer from petitions) as petition_count,
      (select count(*)::integer from petitions p
        left join petition_legacy_provenance lp on lp.petition_id = p.id
        where lp.petition_id is null) as missing_count`)
  ).rows[0]
  if (
    !provenance ||
    provenance.provenance_count !== provenance.petition_count ||
    provenance.missing_count !== 0
  ) {
    throw new MigrationOperationalError(
      'PETITIONS_LEGACY_PROVENANCE_COVERAGE_MISMATCH',
      'Every Petitions row must have exactly one immutable legacy provenance row',
    )
  }
}

const identityKey = (entityType: string, legacyId: string): string =>
  `${entityType}\u001f${legacyId}`

export type PostgresPetitionsInspectorOptions = {
  readonly records: readonly PetitionsPlanRecord[]
  readonly auditEventId: string
}

export const createPostgresPetitionsInspector = (
  client: Client,
  options: PostgresPetitionsInspectorOptions,
): PetitionsTargetInspector => ({
  readSnapshot: async (scope): Promise<PetitionsTargetSnapshot> => {
    await assertPetitionsTenantIdentity(client, scope.municipalityId)
    const checkpoint = await readCheckpoint(client, scope)
    if (checkpoint?.status !== 'completed') {
      throw new MigrationOperationalError(
        'PETITIONS_TARGET_CHECKPOINT_MISSING',
        'Petitions target does not have a completed checkpoint',
      )
    }
    const mappings = (
      await client.query<MappingRow>({
        text: `select mapping_key, scope_id, target_id::text, entity_type,
                      legacy_id from legacy_identity_mappings
               where scope_id = $1 order by mapping_key`,
        values: [scope.id],
      })
    ).rows
    if (
      mappings.some(
        ({ entity_type }) =>
          !supportedEntityTypes.includes(entity_type as SupportedEntityType),
      )
    ) {
      throw new MigrationOperationalError(
        'PETITIONS_TARGET_MAPPING_INVALID',
        'Petitions scope contains an unsupported identity mapping',
      )
    }
    await assertExactMappingCoverage(client, mappings)
    const expected = new Map(
      options.records.map((record) => [
        identityKey(record.identity.entityType, record.identity.legacyId),
        record.value,
      ]),
    )
    const records: MigrationRecord<PetitionsMigrationValue>[] = []
    for (const mapping of mappings) {
      const identity = {
        entityType: mapping.entity_type,
        legacyId: mapping.legacy_id,
      }
      const expectedValue = expected.get(
        identityKey(identity.entityType, identity.legacyId),
      )
      if (!expectedValue) {
        throw new MigrationOperationalError(
          'PETITIONS_TARGET_MAPPING_INVALID',
          'Petitions identity mapping is absent from the reviewed plan',
        )
      }
      const value = await readPetitionsTargetValue(client, {
        targetId: mapping.target_id,
        identity,
        expectedValue,
      })
      if (!value) {
        throw new MigrationOperationalError(
          'PETITIONS_TARGET_MAPPING_ROW_MISSING',
          'Petitions stable identity mapping has no target business row',
        )
      }
      records.push({
        identity,
        mappingKey: mapping.mapping_key,
        targetId: mapping.target_id,
        value,
      })
    }
    const audit = (
      await client.query<{
        readonly municipality_id: string
        readonly feature_key: string
        readonly action: string
        readonly target_type: string | null
        readonly target_id: string | null
      }>({
        text: `select municipality_id::text, feature_key, action, target_type,
                      target_id from audit_events where id = $1`,
        values: [options.auditEventId],
      })
    ).rows[0]
    if (
      !audit ||
      audit.municipality_id !== scope.municipalityId ||
      audit.feature_key !== 'petitions' ||
      audit.action !== 'petitions.legacy-import.completed' ||
      audit.target_type !== 'migration-scope' ||
      audit.target_id !== scope.id
    ) {
      throw new MigrationOperationalError(
        'PETITIONS_TARGET_AUDIT_INVALID',
        'Petitions completion audit is missing or has the wrong scope',
      )
    }
    return { records }
  },
})
