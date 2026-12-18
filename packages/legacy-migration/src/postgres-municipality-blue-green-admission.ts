import { inspectMunicipalityDatabaseRolePrivilegesWithClient } from '@dosvit/database/database-role-privileges'
import { inspectMunicipalityCandidateImportRoleOpenWithClient } from '@dosvit/database/municipality-candidate-import-role'
import type { ClientConfig } from 'pg'
import { Client, escapeIdentifier } from 'pg'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'
import type { MunicipalityFreshCandidateSnapshot } from './municipality-blue-green-admission'
import {
  type MunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'
import type { LegacyS3BucketClient } from './s3-object-transfer'

export type MunicipalityTenantMigration = {
  readonly id: string
  readonly timestamp: number
  readonly checksum: string
}

type PrerequisiteEvidence = {
  readonly reconciliationChecksum: string
  readonly completionEvidenceChecksum: string
}

type PlatformRow = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly logtoOrganizationId: string | null
  readonly clusterKey: string
  readonly databaseName: string
  readonly databaseOwner: string
  readonly databaseRole: string
  readonly routeUpdatedAt: Date
}

type TenantIdentityRow = {
  readonly municipalityId: string
  readonly databaseName: string
}

type CountRow = { readonly count: string }

const asJson = (value: unknown): JsonValue => value as JsonValue

export const checksumMunicipalityTenantMigrationPlan = (
  migrations: readonly MunicipalityTenantMigration[],
): string =>
  checksumJson(
    asJson(
      migrations.map(({ id, timestamp, checksum }) => ({
        id,
        timestamp,
        checksum,
      })),
    ),
  )

const queryCount = async (client: Client, text: string): Promise<number> => {
  const result = await client.query<CountRow>(text)
  const value = Number(result.rows[0]?.count ?? '-1')
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('Candidate inventory returned an invalid row count')
  }
  return value
}

const inspectInRepeatableReadOnlySnapshot = async <Value>(
  client: Client,
  inspect: () => Promise<Value>,
): Promise<Value> => {
  await client.query(
    'begin transaction isolation level repeatable read read only',
  )
  try {
    const value = await inspect()
    await client.query('commit')
    return value
  } catch (error) {
    try {
      await client.query('rollback')
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        'Candidate admission inspection and snapshot rollback both failed',
      )
    }
    throw error
  }
}

export const inspectMunicipalityCandidateRolePrivileges = async (
  client: Client,
  bundle: MunicipalityFreshTargetBundle,
): Promise<MunicipalityFreshCandidateSnapshot['candidateRolePrivileges']> =>
  inspectMunicipalityDatabaseRolePrivilegesWithClient(client, {
    expectedDatabaseName: bundle.candidateRoute.databaseName,
    previewRole: bundle.candidateRoute.databaseRole,
    writableRole: bundle.candidateWritableRole,
  })

export const inspectMunicipalityCandidateImportRolePrivileges = async (
  client: Client,
  bundle: MunicipalityFreshTargetBundle,
): Promise<
  MunicipalityFreshCandidateSnapshot['candidateImportRolePrivileges']
> =>
  inspectMunicipalityCandidateImportRoleOpenWithClient(client, {
    expectedDatabaseName: bundle.candidateRoute.databaseName,
    expectedDatabaseOwner: bundle.candidateRoute.databaseOwner,
    importRole: bundle.candidateImportRole,
  })

export const inspectMunicipalityCandidateObjects = async (input: {
  readonly bucket: string
  readonly client: LegacyS3BucketClient
  readonly prefix: string
  readonly maximumBytes: number
  readonly maximumObjects: number
}): Promise<MunicipalityFreshCandidateSnapshot['objects']> => {
  const listOnce = async (): Promise<
    readonly { readonly objectKey: string; readonly byteSize: number }[]
  > => {
    const objects: { readonly objectKey: string; readonly byteSize: number }[] =
      []
    let byteCount = 0
    let cursor: string | null = null
    let pageCount = 0
    const seenCursors = new Set<string>()
    const seenKeys = new Set<string>()
    do {
      pageCount += 1
      if (pageCount > Math.max(1, input.maximumObjects + 1)) {
        throw new Error('S3 candidate inventory exceeded its pagination bound')
      }
      const page = await input.client.listPage(input.prefix, cursor)
      for (const object of page.items) {
        if (
          !object.objectKey.startsWith(input.prefix) ||
          seenKeys.has(object.objectKey) ||
          !Number.isSafeInteger(object.byteSize) ||
          object.byteSize < 0
        ) {
          throw new Error('S3 candidate inventory returned an invalid object')
        }
        seenKeys.add(object.objectKey)
        objects.push(object)
        byteCount += object.byteSize
        if (
          !Number.isSafeInteger(byteCount) ||
          objects.length > input.maximumObjects ||
          byteCount > input.maximumBytes
        ) {
          throw new Error('S3 candidate inventory exceeded its reviewed bound')
        }
      }
      const nextCursor = page.nextCursor
      if (
        nextCursor !== null &&
        (nextCursor === cursor || seenCursors.has(nextCursor))
      ) {
        throw new Error('S3 candidate inventory cursor did not advance')
      }
      if (nextCursor !== null) seenCursors.add(nextCursor)
      cursor = nextCursor
    } while (cursor !== null)
    return objects.sort((left, right) =>
      left.objectKey.localeCompare(right.objectKey),
    )
  }
  const objects = await listOnce()
  const confirmed = await listOnce()
  if (checksumJson(asJson(objects)) !== checksumJson(asJson(confirmed))) {
    throw new Error('S3 candidate inventory changed between listing passes')
  }
  const byteCount = objects.reduce(
    (total, object) => total + object.byteSize,
    0,
  )
  return {
    bucket: input.bucket,
    prefix: input.prefix,
    objectCount: objects.length,
    byteCount,
    inventoryChecksum: checksumJson(asJson(objects)),
  }
}

const inspectPlatform = async (
  client: Client,
  bundle: MunicipalityFreshTargetBundle,
): Promise<
  Pick<
    MunicipalityFreshCandidateSnapshot,
    | 'municipalityId'
    | 'municipalityKey'
    | 'currentRoute'
    | 'candidateRoute'
    | 'candidateRouteReferenceCount'
    | 'logtoOrganizationId'
    | 'featureAssignments'
  > & { readonly coreManifestChecksum: string }
> => {
  const municipality = await client.query<PlatformRow>({
    text: `
      select
        municipality.id::text as "municipalityId",
        municipality.key as "municipalityKey",
        municipality.logto_organization_id as "logtoOrganizationId",
        route.cluster_key as "clusterKey",
        route.database_name as "databaseName",
        route.database_owner as "databaseOwner",
        route.database_role as "databaseRole",
        route.updated_at as "routeUpdatedAt"
      from municipalities municipality
      join tenant_databases route on route.municipality_id = municipality.id
      where municipality.id = $1 and route.status = 'ready'
    `,
    values: [bundle.municipalityId],
  })
  const row = municipality.rows[0]
  if (!row?.logtoOrganizationId) {
    throw new Error(
      'Municipality platform route or Logto organization is absent',
    )
  }
  const assignments = await client.query<{
    readonly featureKey: string
    readonly enabled: boolean
    readonly revision: number
  }>({
    text: `
      select feature_key as "featureKey", enabled, revision
      from municipality_features
      where municipality_id = $1
      order by feature_key
    `,
    values: [bundle.municipalityId],
  })
  const routeReferences = await client.query<CountRow>({
    text: `
      select count(*)::text as count
      from tenant_databases
      where cluster_key = $1 and (
        database_name = $2 or database_owner = $3
        or database_role = $4 or database_role = $5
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
  const core = await client.query<{
    readonly manifestChecksum: string
    readonly status: string
  }>({
    text: `
      select manifest_checksum as "manifestChecksum", status
      from legacy_migration_checkpoints
      where scope_id = $1
    `,
    values: [`${bundle.municipalityId}/core-shell`],
  })
  const coreCheckpoint = core.rows[0]
  if (coreCheckpoint?.status !== 'completed') {
    throw new Error('Completed Core prerequisite checkpoint is absent')
  }
  return {
    municipalityId: row.municipalityId,
    municipalityKey: row.municipalityKey,
    currentRoute: {
      clusterKey: row.clusterKey,
      databaseName: row.databaseName,
      databaseOwner: row.databaseOwner,
      databaseRole: row.databaseRole,
      updatedAt: row.routeUpdatedAt.toISOString(),
    },
    candidateRoute: bundle.candidateRoute,
    candidateRouteReferenceCount: Number(
      routeReferences.rows[0]?.count ?? '-1',
    ),
    logtoOrganizationId: row.logtoOrganizationId,
    featureAssignments: assignments.rows,
    coreManifestChecksum: coreCheckpoint.manifestChecksum,
  }
}

const inspectTenant = async (
  client: Client,
  plan: readonly MunicipalityTenantMigration[],
): Promise<MunicipalityFreshCandidateSnapshot['tenant']> => {
  const identity = await client.query<TenantIdentityRow>(`
    select municipality_id::text as "municipalityId", database_name as "databaseName"
    from dosvit_tenant_identity
  `)
  if (identity.rows.length !== 1 || !identity.rows[0]) {
    throw new Error('Candidate tenant identity is absent or ambiguous')
  }
  const history = await client.query<{
    readonly checksum: string
    readonly timestamp: string
  }>(`
    select hash as checksum, created_at::text as timestamp
    from drizzle.__drizzle_migrations
    order by created_at, id
  `)
  const applied = history.rows.map(({ checksum, timestamp }, index) => ({
    id: plan[index]?.id ?? `unexpected-${index}`,
    checksum,
    timestamp: Number(timestamp),
  }))
  const checkpoints = await client.query<{
    readonly scopeId: string
    readonly manifestChecksum: string
    readonly status: 'running' | 'ready' | 'completed'
  }>(`
    select scope_id as "scopeId", manifest_checksum as "manifestChecksum", status
    from legacy_migration_checkpoints
    order by scope_id
  `)
  const tables = await client.query<{ readonly table: string }>(`
    select tablename as table
    from pg_catalog.pg_tables
    where schemaname = 'public'
    order by tablename
  `)
  const tableRows = []
  for (const { table } of tables.rows) {
    tableRows.push({
      table,
      rowCount: await queryCount(
        client,
        `select count(*)::text as count from ${escapeIdentifier(table)}`,
      ),
    })
  }
  return {
    municipalityId: identity.rows[0].municipalityId,
    databaseName: identity.rows[0].databaseName,
    migrationPlanChecksum: checksumMunicipalityTenantMigrationPlan(applied),
    migrationCount: applied.length,
    tailMigrationId:
      applied.length === plan.length &&
      applied.every(
        (migration, index) =>
          migration.checksum === plan[index]?.checksum &&
          migration.timestamp === plan[index]?.timestamp,
      )
        ? (plan.at(-1)?.id ?? null)
        : null,
    checkpoints: checkpoints.rows,
    stagedRecordCount: await queryCount(
      client,
      'select count(*)::text as count from legacy_migration_staged_records',
    ),
    identityMappingCount: await queryCount(
      client,
      'select count(*)::text as count from legacy_identity_mappings',
    ),
    completionAuditCount: await queryCount(
      client,
      "select count(*)::text as count from audit_events where action like '%.legacy-import.completed'",
    ),
    tableRows,
  }
}

/**
 * Reads the trusted platform route, the physical fresh tenant, and the exact
 * final S3 prefix. It never mutates any of those systems.
 */
export const inspectPostgresMunicipalityFreshCandidate = async (options: {
  readonly bundle: unknown
  readonly platform: ClientConfig
  readonly candidate: ClientConfig
  readonly tenantMigrationPlan: readonly MunicipalityTenantMigration[]
  readonly prerequisiteEvidence: {
    readonly core: PrerequisiteEvidence
    readonly identity: PrerequisiteEvidence
  }
  readonly objects: {
    readonly client: LegacyS3BucketClient
    readonly maximumBytes: number
    readonly maximumObjects: number
  }
}): Promise<MunicipalityFreshCandidateSnapshot> => {
  const bundle = parseMunicipalityFreshTargetBundle(options.bundle)
  if (
    checksumMunicipalityTenantMigrationPlan(options.tenantMigrationPlan) !==
    bundle.tenantMigrationPlan.checksum
  ) {
    throw new Error('Provided tenant migration plan differs from the bundle')
  }
  const platform = new Client({
    ...options.platform,
    application_name: 'dosvit-blue-green-candidate-platform-inspection',
    connectionTimeoutMillis: options.platform.connectionTimeoutMillis ?? 5_000,
  })
  const candidate = new Client({
    ...options.candidate,
    application_name: 'dosvit-blue-green-candidate-tenant-inspection',
    connectionTimeoutMillis: options.candidate.connectionTimeoutMillis ?? 5_000,
  })
  await Promise.all([platform.connect(), candidate.connect()])
  try {
    const [platformState, candidateState, objects] = await Promise.all([
      inspectInRepeatableReadOnlySnapshot(platform, () =>
        inspectPlatform(platform, bundle),
      ),
      inspectInRepeatableReadOnlySnapshot(candidate, async () => {
        const tenant = await inspectTenant(
          candidate,
          options.tenantMigrationPlan,
        )
        const rolePrivileges = await inspectMunicipalityCandidateRolePrivileges(
          candidate,
          bundle,
        )
        const importRolePrivileges =
          await inspectMunicipalityCandidateImportRolePrivileges(
            candidate,
            bundle,
          )
        return { importRolePrivileges, rolePrivileges, tenant }
      }),
      inspectMunicipalityCandidateObjects({
        ...options.objects,
        bucket: bundle.objectNamespace.bucket,
        prefix: bundle.objectNamespace.prefix,
      }),
    ])
    return {
      municipalityId: platformState.municipalityId,
      municipalityKey: platformState.municipalityKey,
      currentRoute: platformState.currentRoute,
      candidateRoute: platformState.candidateRoute,
      candidateRouteReferenceCount: platformState.candidateRouteReferenceCount,
      candidateRolePrivileges: candidateState.rolePrivileges,
      candidateImportRolePrivileges: candidateState.importRolePrivileges,
      logtoOrganizationId: platformState.logtoOrganizationId,
      featureAssignments: platformState.featureAssignments,
      core: {
        manifestChecksum: platformState.coreManifestChecksum,
        ...options.prerequisiteEvidence.core,
      },
      identity: {
        manifestChecksum:
          candidateState.tenant.checkpoints.find(
            ({ scopeId }) => scopeId === `${bundle.municipalityId}/identity`,
          )?.manifestChecksum ?? '',
        ...options.prerequisiteEvidence.identity,
      },
      tenant: candidateState.tenant,
      objects,
    }
  } finally {
    await Promise.all([platform.end(), candidate.end()])
  }
}
