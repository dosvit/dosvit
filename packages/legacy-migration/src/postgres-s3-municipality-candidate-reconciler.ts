import { createHash } from 'node:crypto'

import { checksumMunicipalityFreshTargetPlatformState } from '@dosvit/database/fresh-target-platform-state'
import {
  inspectMunicipalityCandidateImportRoleOpenWithClient,
  inspectMunicipalityCandidateImportRoleSealedWithClient,
} from '@dosvit/database/municipality-candidate-import-role'
import {
  assertMunicipalityCandidateImportRoleOpen,
  assertMunicipalityCandidateImportRoleSealed,
} from '@dosvit/database/municipality-candidate-import-role-model'
import type { ClientConfig } from 'pg'
import { Client, type QueryResult } from 'pg'
import { z } from 'zod'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'
import {
  checksumMunicipalityFreshTargetBundle,
  type MunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'
import type {
  MunicipalityCandidateImportRoleExpectation,
  MunicipalityCandidateReconciler,
  MunicipalityCandidateReconciliation,
  MunicipalityFeatureImportResult,
} from './municipality-blue-green-orchestrator'
import { parseMunicipalityCandidateImportRoleSealReceipt } from './municipality-candidate-import-role-sealer'
import {
  inspectMunicipalityCandidateObjectInventory,
  type MunicipalityCandidateObjectInventory,
  type MunicipalityCandidateObjectInventoryClient,
} from './municipality-candidate-object-inventory'
import { fingerprintMunicipalityCandidatePostgres } from './municipality-candidate-postgres-fingerprint'
import {
  checksumMunicipalityFeatureImportResult,
  checksumMunicipalityFeatureReconciliation,
} from './municipality-feature-import-receipt'
import type { MunicipalityFreshTargetAttemptLease } from './municipality-fresh-target-attempt-lease'
import {
  checksumMunicipalityTenantMigrationPlan,
  type MunicipalityTenantMigration,
} from './postgres-municipality-blue-green-admission'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const routeExpectationSchema = z.union([
  z.object({ kind: z.literal('unrouted-source') }).strict(),
  z
    .object({
      kind: z.literal('active-preview'),
      routeUpdatedAt: z.string().datetime({ offset: true }),
    })
    .strict(),
])

export type MunicipalityCandidateRouteExpectation = z.infer<
  typeof routeExpectationSchema
>
const importResultSchema = z
  .object({
    featureKey: z.string().min(1).max(120),
    status: z.literal('completed'),
    manifestChecksum: checksumSchema,
    resultChecksum: checksumSchema,
    reconciliationChecksum: checksumSchema,
    reconciliationVerdict: z.literal('matched'),
  })
  .strict()

type CheckpointRow = {
  readonly scopeId: string
  readonly manifestChecksum: string
  readonly revision: number
  readonly status: string
  readonly cursor: string | null
  readonly extractedRecordCount: number
  readonly loadedRecordCount: number
  readonly sourceChecksum: string
  readonly targetChecksum: string
  readonly createdAt: string
  readonly updatedAt: string
}

type PlatformState = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly logtoOrganizationId: string
  readonly route: MunicipalityFreshTargetBundle['currentRoute']
  readonly featureAssignments: readonly {
    readonly featureKey: string
    readonly enabled: boolean
    readonly revision: number
  }[]
  readonly redirects: readonly {
    readonly id: string
    readonly featureKey: string
    readonly fromPath: string
    readonly toPath: string
    readonly createdAt: string
    readonly updatedAt: string
  }[]
}

const asJson = (value: unknown): JsonValue => value as JsonValue

const checksum = (value: unknown): string => checksumJson(asJson(value))

const sameChecksum = (left: unknown, right: unknown): boolean =>
  checksum(left) === checksum(right)

const readCheckpoints = async (
  client: Client,
  maximumRows: number,
): Promise<CheckpointRow[]> =>
  (
    await client.query<CheckpointRow>({
      text: `select scope_id as "scopeId", manifest_checksum as "manifestChecksum",
        revision, status, cursor,
        extracted_record_count as "extractedRecordCount",
        loaded_record_count as "loadedRecordCount",
        source_checksum as "sourceChecksum", target_checksum as "targetChecksum",
        created_at::text as "createdAt", updated_at::text as "updatedAt"
      from legacy_migration_checkpoints
      order by scope_id
      limit $1`,
      values: [maximumRows + 1],
    })
  ).rows

const assertCandidateMigrationPlan = async (input: {
  readonly client: Client
  readonly bundle: MunicipalityFreshTargetBundle
  readonly plan: readonly MunicipalityTenantMigration[]
}): Promise<{
  readonly checksum: string
  readonly migrationCount: number
  readonly tailMigrationId: string
}> => {
  const expectedChecksum = checksumMunicipalityTenantMigrationPlan(input.plan)
  const history = await input.client.query<{
    readonly checksum: string
    readonly timestamp: string
  }>({
    text: `select hash as checksum, created_at::text as timestamp
      from drizzle.__drizzle_migrations
      order by created_at, id
      limit $1`,
    values: [input.plan.length + 1],
  })
  const applied = history.rows.map(
    ({ checksum: migrationChecksum, timestamp }, index) => ({
      id: input.plan[index]?.id ?? `unexpected-${index}`,
      checksum: migrationChecksum,
      timestamp: Number(timestamp),
    }),
  )
  if (
    expectedChecksum !== input.bundle.tenantMigrationPlan.checksum ||
    input.plan.length !== input.bundle.tenantMigrationPlan.migrationCount ||
    input.plan.at(-1)?.id !==
      input.bundle.tenantMigrationPlan.tailMigrationId ||
    applied.length !== input.plan.length ||
    applied.some(
      (migration, index) =>
        !Number.isSafeInteger(migration.timestamp) ||
        migration.checksum !== input.plan[index]?.checksum ||
        migration.timestamp !== input.plan[index]?.timestamp,
    )
  ) {
    throw new Error('Candidate tenant migration plan or tail drifted')
  }
  return {
    checksum: expectedChecksum,
    migrationCount: input.plan.length,
    tailMigrationId: input.bundle.tenantMigrationPlan.tailMigrationId,
  }
}

export const municipalityCandidateRouteReferenceQuery = (
  bundle: Pick<
    MunicipalityFreshTargetBundle,
    'candidateRoute' | 'candidateWritableRole'
  >,
): {
  readonly text: string
  readonly values: string[]
} => ({
  text: `
    select count(*)::text as count from tenant_databases
    where cluster_key = $1 and (
      database_name = $2 or database_owner = $3 or database_role in ($4, $5)
    )
  `,
  values: [
    bundle.candidateRoute.clusterKey,
    bundle.candidateRoute.databaseName,
    bundle.candidateRoute.databaseOwner,
    bundle.candidateRoute.databaseRole,
    bundle.candidateWritableRole,
  ],
})

const readPlatformState = async (
  client: Client,
  bundle: MunicipalityFreshTargetBundle,
  routeExpectation: MunicipalityCandidateRouteExpectation,
): Promise<{
  readonly state: PlatformState
  readonly coreCheckpoint: CheckpointRow
}> => {
  const municipality = await client.query<{
    readonly municipalityId: string
    readonly municipalityKey: string
    readonly logtoOrganizationId: string | null
    readonly clusterKey: string
    readonly databaseName: string
    readonly databaseOwner: string
    readonly databaseRole: string
    readonly updatedAt: Date
  }>({
    text: `
      select municipality.id::text as "municipalityId",
        municipality.key as "municipalityKey",
        municipality.logto_organization_id as "logtoOrganizationId",
        route.cluster_key as "clusterKey", route.database_name as "databaseName",
        route.database_owner as "databaseOwner", route.database_role as "databaseRole",
        route.updated_at as "updatedAt"
      from municipalities municipality
      join tenant_databases route on route.municipality_id = municipality.id
      where municipality.id = $1 and route.status = 'ready'
    `,
    values: [bundle.municipalityId],
  })
  const row = municipality.rows[0]
  if (!row?.logtoOrganizationId || municipality.rows.length !== 1) {
    throw new Error('Municipality platform state is absent or ambiguous')
  }
  const references = await client.query<{ readonly count: string }>(
    municipalityCandidateRouteReferenceQuery(bundle),
  )
  const assignments = await client.query<
    PlatformState['featureAssignments'][number]
  >({
    text: `
      select feature_key as "featureKey", enabled, revision
      from municipality_features where municipality_id = $1
      order by feature_key
    `,
    values: [bundle.municipalityId],
  })
  const redirects = await client.query<PlatformState['redirects'][number]>({
    text: `
      select id::text, feature_key as "featureKey", from_path as "fromPath",
        to_path as "toPath", created_at::text as "createdAt",
        updated_at::text as "updatedAt"
      from municipality_legacy_routes where municipality_id = $1
      order by id
    `,
    values: [bundle.municipalityId],
  })
  const core = await client.query<CheckpointRow>({
    text: `
      select scope_id as "scopeId", manifest_checksum as "manifestChecksum",
        revision, status, cursor,
        extracted_record_count as "extractedRecordCount",
        loaded_record_count as "loadedRecordCount",
        source_checksum as "sourceChecksum", target_checksum as "targetChecksum",
        created_at::text as "createdAt", updated_at::text as "updatedAt"
      from legacy_migration_checkpoints where scope_id = $1
    `,
    values: [`${bundle.municipalityId}/core-shell`],
  })
  const coreCheckpoint = core.rows[0]
  if (
    !coreCheckpoint ||
    core.rows.length !== 1 ||
    coreCheckpoint.status !== 'completed' ||
    coreCheckpoint.manifestChecksum !== bundle.core.manifestChecksum
  ) {
    throw new Error(
      'Core prerequisite checkpoint changed before reconciliation',
    )
  }
  const actualRoute = {
    clusterKey: row.clusterKey,
    databaseName: row.databaseName,
    databaseOwner: row.databaseOwner,
    databaseRole: row.databaseRole,
    updatedAt: row.updatedAt.toISOString(),
  }
  const routeMatches =
    routeExpectation.kind === 'unrouted-source'
      ? sameChecksum(actualRoute, bundle.currentRoute) &&
        references.rows[0]?.count === '0'
      : sameChecksum(
          {
            clusterKey: actualRoute.clusterKey,
            databaseName: actualRoute.databaseName,
            databaseOwner: actualRoute.databaseOwner,
            databaseRole: actualRoute.databaseRole,
          },
          bundle.candidateRoute,
        ) &&
        actualRoute.updatedAt === routeExpectation.routeUpdatedAt &&
        references.rows[0]?.count === '1'
  if (!routeMatches) {
    throw new Error('Platform route does not match its reconciliation phase')
  }
  const state: PlatformState = {
    municipalityId: row.municipalityId,
    municipalityKey: row.municipalityKey,
    logtoOrganizationId: row.logtoOrganizationId,
    // Public-route evidence remains stable across the atomic route switch.
    // The active-preview route was validated above, then normalized back to
    // the immutable reviewed source route used by completion evidence.
    route: bundle.currentRoute,
    featureAssignments: assignments.rows,
    redirects: redirects.rows,
  }
  const enabledFeatures = new Set(
    bundle.featureManifests.map(({ featureKey }) => featureKey),
  )
  if (
    state.municipalityId !== bundle.municipalityId ||
    state.municipalityKey !== bundle.municipalityKey ||
    state.logtoOrganizationId !== bundle.logtoOrganizationId ||
    !sameChecksum(state.featureAssignments, bundle.featureAssignments) ||
    state.redirects.some(
      (redirect) =>
        !enabledFeatures.has(
          redirect.featureKey as MunicipalityFreshTargetBundle['featureManifests'][number]['featureKey'],
        ) ||
        !redirect.fromPath.startsWith('/') ||
        !redirect.toPath.startsWith('/') ||
        redirect.fromPath === redirect.toPath,
    )
  ) {
    throw new Error(
      'Platform route, assignment, or public redirect state drifted',
    )
  }
  return { state, coreCheckpoint }
}

const assertImportsAndCheckpoints = (input: {
  readonly bundle: MunicipalityFreshTargetBundle
  readonly imports: readonly MunicipalityFeatureImportResult[]
  readonly checkpoints: readonly CheckpointRow[]
}): void => {
  const expectedScopes = [
    `${input.bundle.municipalityId}/identity`,
    ...input.bundle.featureManifests.map(
      ({ featureKey }) => `${input.bundle.municipalityId}/${featureKey}`,
    ),
  ].sort()
  if (
    !sameChecksum(
      input.checkpoints.map(({ scopeId }) => scopeId),
      expectedScopes,
    ) ||
    input.imports.length !== input.bundle.featureManifests.length
  ) {
    throw new Error('Candidate checkpoint or importer result set is incomplete')
  }
  const identity = input.checkpoints.find(
    ({ scopeId }) => scopeId === `${input.bundle.municipalityId}/identity`,
  )
  if (
    !identity ||
    identity.manifestChecksum !== input.bundle.identity.manifestChecksum ||
    identity.status !== 'completed' ||
    identity.cursor !== null
  ) {
    throw new Error(
      'Candidate identity checkpoint changed before reconciliation',
    )
  }
  input.bundle.featureManifests.forEach((manifest, index) => {
    const result = importResultSchema.parse(input.imports[index])
    const checkpoint = input.checkpoints.find(
      ({ scopeId }) =>
        scopeId === `${input.bundle.municipalityId}/${manifest.featureKey}`,
    )
    if (
      !checkpoint ||
      result.featureKey !== manifest.featureKey ||
      result.manifestChecksum !== manifest.manifestChecksum ||
      checkpoint.manifestChecksum !== manifest.manifestChecksum ||
      checkpoint.status !== 'completed' ||
      checkpoint.cursor !== null
    ) {
      throw new Error(`Candidate checkpoint for ${manifest.featureKey} drifted`)
    }
    const reconciliationChecksum = checksumMunicipalityFeatureReconciliation({
      featureKey: manifest.featureKey,
      manifestChecksum: manifest.manifestChecksum,
      evidence: {
        extractedRecordCount: checkpoint.extractedRecordCount,
        loadedRecordCount: checkpoint.loadedRecordCount,
        sourceChecksum: checkpoint.sourceChecksum,
        targetChecksum: checkpoint.targetChecksum,
      },
    })
    const resultChecksum = checksumMunicipalityFeatureImportResult({
      featureKey: manifest.featureKey,
      manifestChecksum: manifest.manifestChecksum,
      reconciliationChecksum,
    })
    if (
      result.reconciliationChecksum !== reconciliationChecksum ||
      result.resultChecksum !== resultChecksum
    ) {
      throw new Error(
        `Importer receipt for ${manifest.featureKey} is not reproduced by PostgreSQL`,
      )
    }
  })
}

type BoundedInventoryEvidence = {
  readonly rowCount: number
  readonly byteCount: number
  readonly checksum: string
}

type MetadataReadBudget = {
  remainingBytes: number
  remainingRows: number
  readonly maximumPageRows: number
  readonly maximumRowBytes: number
}

const parseInventoryCount = (
  value: string | undefined,
  description: string,
): number => {
  const parsed = Number(value ?? '-1')
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`Candidate metadata returned an invalid ${description}`)
  }
  return parsed
}

const readBoundedJsonInventory = async <Row>(input: {
  readonly baseSql: string
  readonly budget: MetadataReadBudget
  readonly client: Client
  readonly cursorCast: 'text' | 'uuid'
  readonly inspect: (row: Row) => void
}): Promise<BoundedInventoryEvidence> => {
  const size = await input.client.query<{
    readonly rowCount: string
    readonly byteCount: string
    readonly maximumRowBytes: string
  }>(`
    select count(*)::text as "rowCount",
      coalesce(sum(octet_length(value)), 0)::text as "byteCount",
      coalesce(max(octet_length(value)), 0)::text as "maximumRowBytes"
    from (${input.baseSql}) inventory
  `)
  const rowCount = parseInventoryCount(
    size.rows[0]?.rowCount,
    'inventory row count',
  )
  const byteCount = parseInventoryCount(
    size.rows[0]?.byteCount,
    'inventory byte count',
  )
  const maximumRowBytes = parseInventoryCount(
    size.rows[0]?.maximumRowBytes,
    'inventory maximum row size',
  )
  if (
    rowCount > input.budget.remainingRows ||
    byteCount > input.budget.remainingBytes ||
    maximumRowBytes > input.budget.maximumRowBytes
  ) {
    throw new Error('Candidate metadata exceeded its reviewed bound')
  }
  input.budget.remainingRows -= rowCount
  input.budget.remainingBytes -= byteCount

  const hash = createHash('sha256')
  let cursor: string | null = null
  let observedRows = 0
  let observedBytes = 0
  while (observedRows < rowCount) {
    const page: QueryResult<{
      readonly cursor: string
      readonly value: string
    }> = await input.client.query({
      text: `
        select cursor::text as cursor, value
        from (${input.baseSql}) inventory
        where $1::text is null or cursor > $1::${input.cursorCast}
        order by cursor
        limit $2
      `,
      values: [cursor, input.budget.maximumPageRows],
    })
    if (page.rows.length === 0) {
      throw new Error('Candidate metadata changed during reconciliation')
    }
    for (const item of page.rows) {
      const bytes = Buffer.byteLength(item.value)
      observedRows += 1
      observedBytes += bytes
      if (
        bytes > input.budget.maximumRowBytes ||
        observedRows > rowCount ||
        observedBytes > byteCount
      ) {
        throw new Error('Candidate metadata changed during reconciliation')
      }
      let parsed: Row
      try {
        parsed = JSON.parse(item.value) as Row
      } catch {
        throw new Error('Candidate metadata returned invalid JSON')
      }
      input.inspect(parsed)
      hash.update(String(bytes))
      hash.update(':')
      hash.update(item.value)
    }
    const nextCursor: string | undefined = page.rows.at(-1)?.cursor
    if (!nextCursor || nextCursor === cursor) {
      throw new Error('Candidate metadata pagination cursor did not advance')
    }
    cursor = nextCursor
  }
  if (observedRows !== rowCount || observedBytes !== byteCount) {
    throw new Error('Candidate metadata changed during reconciliation')
  }
  return { rowCount, byteCount, checksum: hash.digest('hex') }
}

const readCandidateMetadata = async (input: {
  readonly client: Client
  readonly bundle: MunicipalityFreshTargetBundle
  readonly maximumBytes: number
  readonly maximumRows: number
}): Promise<{
  readonly identity: {
    readonly municipalityId: string
    readonly databaseName: string
  }
  readonly checkpoints: readonly CheckpointRow[]
  readonly mappings: BoundedInventoryEvidence
  readonly actorMappings: BoundedInventoryEvidence
  readonly audits: BoundedInventoryEvidence
}> => {
  const database = await input.client.query<{ readonly databaseName: string }>(
    'select current_database()::text as "databaseName"',
  )
  const identityRows = await input.client.query<{
    readonly municipalityId: string
    readonly databaseName: string
  }>(`
    select municipality_id::text as "municipalityId", database_name as "databaseName"
    from dosvit_tenant_identity
    limit 2
  `)
  const identity = identityRows.rows[0]
  if (
    !identity ||
    identityRows.rows.length !== 1 ||
    identity.municipalityId !== input.bundle.municipalityId ||
    identity.databaseName !== input.bundle.candidateRoute.databaseName ||
    database.rows[0]?.databaseName !== input.bundle.candidateRoute.databaseName
  ) {
    throw new Error('Connected PostgreSQL is not the admitted candidate')
  }
  const checkpoints = await readCheckpoints(
    input.client,
    input.bundle.featureManifests.length + 1,
  )
  const staged = await input.client.query<{ readonly count: string }>(
    'select count(*)::text as count from legacy_migration_staged_records',
  )
  if (staged.rows[0]?.count !== '0') {
    throw new Error('Candidate retains incomplete staged migration rows')
  }
  if (
    !Number.isSafeInteger(input.maximumBytes) ||
    !Number.isSafeInteger(input.maximumRows) ||
    input.maximumBytes < 1 ||
    input.maximumRows < 1
  ) {
    throw new Error('Candidate metadata bounds are invalid')
  }
  const budget: MetadataReadBudget = {
    remainingBytes: input.maximumBytes,
    remainingRows: input.maximumRows,
    maximumPageRows: 64,
    maximumRowBytes: Math.min(input.maximumBytes, 1_024 * 1_024),
  }
  const featureScopes = new Set(
    input.bundle.featureManifests.map(
      ({ featureKey }) => `${input.bundle.municipalityId}/${featureKey}`,
    ),
  )
  const mappings = await readBoundedJsonInventory<{
    readonly scopeId?: unknown
  }>({
    client: input.client,
    budget,
    cursorCast: 'text',
    baseSql: `
      select projected."mappingKey" as cursor,
        row_to_json(projected)::text as value
      from (
        select mapping_key as "mappingKey", scope_id as "scopeId",
          target_id::text as "targetId", entity_type as "entityType",
          legacy_id as "legacyId", created_at::text as "createdAt",
          updated_at::text as "updatedAt"
        from legacy_identity_mappings
      ) projected
    `,
    inspect: (mapping) => {
      if (
        typeof mapping.scopeId !== 'string' ||
        !featureScopes.has(mapping.scopeId)
      ) {
        throw new Error(
          'Candidate contains a mapping outside the reviewed scope set',
        )
      }
    },
  })
  const actorMappings = await readBoundedJsonInventory<{
    readonly scopeId?: unknown
  }>({
    client: input.client,
    budget,
    cursorCast: 'text',
    baseSql: `
      select projected."mappingKey" as cursor,
        row_to_json(projected)::text as value
      from (
        select mapping_key as "mappingKey", scope_id as "scopeId",
          source_key as "sourceKey", target_actor_id::text as "targetActorId",
          manifest_checksum as "manifestChecksum",
          created_at::text as "createdAt", updated_at::text as "updatedAt"
        from legacy_actor_source_mappings
      ) projected
    `,
    inspect: (mapping) => {
      if (mapping.scopeId !== `${input.bundle.municipalityId}/identity`) {
        throw new Error(
          'Candidate contains a mapping outside the reviewed scope set',
        )
      }
    },
  })
  const enabledFeatures = new Set(
    input.bundle.featureManifests.map(({ featureKey }) => featureKey),
  )
  const completionCounts = new Map<string, number>()
  const audits = await readBoundedJsonInventory<{
    readonly municipalityId?: unknown
    readonly featureKey?: unknown
    readonly action?: unknown
  }>({
    client: input.client,
    budget,
    cursorCast: 'uuid',
    baseSql: `
      select projected.id::uuid as cursor, row_to_json(projected)::text as value
      from (
        select id::text, municipality_id::text as "municipalityId",
          feature_key as "featureKey", action,
          actor_type::text as "actorType", actor_id::text as "actorId",
          actor_subject as "actorSubject",
          actor_organization_id as "actorOrganizationId",
          actor_display_name as "actorDisplayName",
          system_actor as "systemActor", request_id as "requestId",
          target_type as "targetType", target_id as "targetId", details,
          occurred_at::text as "occurredAt", recorded_at::text as "recordedAt"
        from audit_events
      ) projected
    `,
    inspect: (audit) => {
      if (
        audit.municipalityId !== input.bundle.municipalityId ||
        typeof audit.featureKey !== 'string' ||
        (audit.featureKey !== 'identity' &&
          !enabledFeatures.has(
            audit.featureKey as MunicipalityFreshTargetBundle['featureManifests'][number]['featureKey'],
          )) ||
        typeof audit.action !== 'string'
      ) {
        throw new Error(
          'Candidate contains an audit outside the reviewed scope set',
        )
      }
      completionCounts.set(
        audit.action,
        (completionCounts.get(audit.action) ?? 0) + 1,
      )
    },
  })
  for (const featureKey of enabledFeatures) {
    const completionCount =
      completionCounts.get(`${featureKey}.legacy-import.completed`) ?? 0
    if (
      (featureKey === 'static-pages' && completionCount !== 0) ||
      (featureKey !== 'static-pages' && completionCount !== 1)
    ) {
      throw new Error(
        `Candidate completion audit set for ${featureKey} is not exact`,
      )
    }
  }
  return { identity, checkpoints, mappings, actorMappings, audits }
}

type MunicipalityCandidateReconcileInput = Parameters<
  MunicipalityCandidateReconciler['reconcile']
>[0]

export type PostgresS3MunicipalityCandidateReconciler =
  MunicipalityCandidateReconciler & {
    readonly reconcile: (
      input: MunicipalityCandidateReconcileInput & {
        readonly routeExpectation?: MunicipalityCandidateRouteExpectation
        readonly importRoleExpectation: MunicipalityCandidateImportRoleExpectation
      },
    ) => Promise<MunicipalityCandidateReconciliation>
    readonly reconcileWithRouteExpectation: (
      input: MunicipalityCandidateReconcileInput & {
        readonly routeExpectation: MunicipalityCandidateRouteExpectation
        readonly importRoleExpectation: MunicipalityCandidateImportRoleExpectation
      },
    ) => Promise<MunicipalityCandidateReconciliation>
  }

export type { MunicipalityCandidateImportRoleExpectation } from './municipality-blue-green-orchestrator'

const assertImportRoleState = async (input: {
  readonly client: Client
  readonly bundle: MunicipalityFreshTargetBundle
  readonly bundleChecksum: string
  readonly imports: readonly MunicipalityFeatureImportResult[]
  readonly expectation: MunicipalityCandidateImportRoleExpectation
}): Promise<void> => {
  const inspection = {
    expectedDatabaseName: input.bundle.candidateRoute.databaseName,
    expectedDatabaseOwner: input.bundle.candidateRoute.databaseOwner,
    importRole: input.bundle.candidateImportRole,
  }
  if (input.expectation.kind === 'open') {
    const evidence = await inspectMunicipalityCandidateImportRoleOpenWithClient(
      input.client,
      inspection,
    )
    assertMunicipalityCandidateImportRoleOpen(
      evidence,
      input.bundle.candidateImportRolePrivilegeChecksum,
    )
    return
  }
  const receipt = parseMunicipalityCandidateImportRoleSealReceipt(
    input.expectation.sealReceipt,
  )
  if (
    receipt.bundleChecksum !== input.bundleChecksum ||
    receipt.databaseName !== input.bundle.candidateRoute.databaseName ||
    receipt.databaseOwner !== input.bundle.candidateRoute.databaseOwner ||
    receipt.importRole !== input.bundle.candidateImportRole ||
    receipt.sealChecksum !== input.bundle.candidateImportRoleSealChecksum ||
    receipt.importResultSetChecksum !== checksum(input.imports)
  ) {
    throw new Error('Candidate import-role seal receipt binding drifted')
  }
  const evidence = await inspectMunicipalityCandidateImportRoleSealedWithClient(
    input.client,
    inspection,
  )
  assertMunicipalityCandidateImportRoleSealed(
    evidence,
    input.bundle.candidateImportRoleSealChecksum,
  )
}

/** Creates the real PostgreSQL + S3 municipality-wide reconciliation port. */
export const createPostgresS3MunicipalityCandidateReconciler = (options: {
  readonly platform: ClientConfig
  readonly candidate: ClientConfig
  readonly attemptLease: MunicipalityFreshTargetAttemptLease
  readonly tenantMigrationPlan: readonly MunicipalityTenantMigration[]
  readonly objects: {
    readonly client: MunicipalityCandidateObjectInventoryClient
    readonly maximumBytes: number
    readonly maximumObjectBytes: number
    readonly maximumObjects: number
  }
  readonly postgres: {
    readonly maximumBytes: number
    readonly maximumRows: number
  }
}): PostgresS3MunicipalityCandidateReconciler => {
  const reconcile = async (
    rawInput: MunicipalityCandidateReconcileInput & {
      readonly importRoleExpectation: MunicipalityCandidateImportRoleExpectation
    },
    rawRouteExpectation: MunicipalityCandidateRouteExpectation,
  ): Promise<MunicipalityCandidateReconciliation> => {
    const routeExpectation = routeExpectationSchema.parse(rawRouteExpectation)
    const bundle = parseMunicipalityFreshTargetBundle(rawInput.bundle)
    const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)
    if (rawInput.bundleChecksum !== bundleChecksum) {
      throw new Error('Municipality reconciliation bundle checksum drifted')
    }
    const leaseInput = {
      municipalityId: bundle.municipalityId,
      bundleChecksum,
      candidateDatabaseName: bundle.candidateRoute.databaseName,
    }
    await options.attemptLease.assertImportAttemptHeld(leaseInput)
    const platform = new Client({
      ...options.platform,
      application_name: 'dosvit-municipality-candidate-reconciliation-platform',
      connectionTimeoutMillis:
        options.platform.connectionTimeoutMillis ?? 5_000,
    })
    const candidate = new Client({
      ...options.candidate,
      application_name: 'dosvit-municipality-candidate-reconciliation-tenant',
      connectionTimeoutMillis:
        options.candidate.connectionTimeoutMillis ?? 5_000,
    })
    let platformConnected = false
    let candidateConnected = false
    try {
      await platform.connect()
      platformConnected = true
      await candidate.connect()
      candidateConnected = true
      await Promise.all([
        platform.query('begin isolation level repeatable read read only'),
        candidate.query('begin isolation level repeatable read read only'),
      ])
      try {
        const platformResult = await readPlatformState(
          platform,
          bundle,
          routeExpectation,
        )
        const candidateMetadata = await readCandidateMetadata({
          client: candidate,
          bundle,
          ...options.postgres,
        })
        const tenantMigrationPlan = await assertCandidateMigrationPlan({
          client: candidate,
          bundle,
          plan: options.tenantMigrationPlan,
        })
        assertImportsAndCheckpoints({
          bundle,
          imports: rawInput.imports,
          checkpoints: candidateMetadata.checkpoints,
        })
        await assertImportRoleState({
          client: candidate,
          bundle,
          bundleChecksum,
          imports: rawInput.imports,
          expectation: rawInput.importRoleExpectation,
        })
        const postgresFingerprint =
          await fingerprintMunicipalityCandidatePostgres({
            client: candidate,
            expectedSchema: bundle.candidateSchema,
            ...options.postgres,
          })
        const objectInventory: MunicipalityCandidateObjectInventory =
          await inspectMunicipalityCandidateObjectInventory({
            bundle,
            bundleChecksum,
            ...options.objects,
          })
        const checkpointSetChecksum = checksum({
          core: platformResult.coreCheckpoint,
          tenant: candidateMetadata.checkpoints,
        })
        const databaseChecksum = checksum({
          kind: 'dosvit-municipality-candidate-database-evidence/v1',
          municipalityId: bundle.municipalityId,
          bundleChecksum,
          imports: rawInput.imports,
          identity: candidateMetadata.identity,
          tenantMigrationPlan,
          postgresFingerprint,
          mappingsChecksum: checksum(candidateMetadata.mappings),
          actorMappingsChecksum: checksum(candidateMetadata.actorMappings),
          auditsChecksum: checksum(candidateMetadata.audits),
          checkpointSetChecksum,
        })
        return {
          kind: 'dosvit-municipality-candidate-reconciliation/v1',
          bundleChecksum,
          verdict: 'matched',
          databaseChecksum,
          objectNamespaceChecksum: objectInventory.inventoryChecksum,
          publicRoutesChecksum:
            checksumMunicipalityFreshTargetPlatformState(platformResult),
          checkpointSetChecksum,
          featureManifests: bundle.featureManifests.map(
            ({ featureKey, manifestChecksum }) => ({
              featureKey,
              manifestChecksum,
            }),
          ),
        }
      } finally {
        await Promise.all([
          platform.query('rollback').catch(() => undefined),
          candidate.query('rollback').catch(() => undefined),
        ])
      }
    } finally {
      await Promise.all([
        platformConnected
          ? platform.end().catch(() => undefined)
          : Promise.resolve(),
        candidateConnected
          ? candidate.end().catch(() => undefined)
          : Promise.resolve(),
      ])
      await options.attemptLease.releaseImportAttempt(leaseInput)
    }
  }
  return {
    reconcile: (
      input: MunicipalityCandidateReconcileInput & {
        readonly routeExpectation?: MunicipalityCandidateRouteExpectation
        readonly importRoleExpectation: MunicipalityCandidateImportRoleExpectation
      },
    ) =>
      reconcile(input, input.routeExpectation ?? { kind: 'unrouted-source' }),
    reconcileWithRouteExpectation: (input) =>
      reconcile(input, input.routeExpectation),
  }
}
