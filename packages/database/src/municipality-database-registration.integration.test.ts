import { spawn } from 'node:child_process'
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { municipalityFreshTargetAttemptLeaseKey } from '@dosvit/contracts/municipality-fresh-target'
import { eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client, escapeIdentifier, escapeLiteral, Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { moveLocalMunicipalityDatabase } from './database-backup-restore'
import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { sealMunicipalityCandidateImportRole } from './municipality-candidate-import-role'
import { checksumExpectedMunicipalityCandidateImportRoleSeal } from './municipality-candidate-import-role-model'
import {
  digestMunicipalityWriteOpenApprovalPayload,
  inspectMunicipalityDatabaseFreshTargetActivation,
  inspectMunicipalityDatabaseFreshTargetWriteOpen,
  switchMunicipalityDatabaseFreshTarget,
} from './municipality-database-fresh-target-switch'
import { provisionMunicipalityDatabaseRoles } from './municipality-database-role-provisioner'
import { relocateMunicipalityDatabaseRoute } from './municipality-database-route-relocation'
import { checksumMunicipalityFreshTargetPlatformState } from './municipality-fresh-target-platform-state'
import { provisionMunicipality } from './municipality-provisioning'
import {
  createPlatformAdministrationRepository,
  type PlatformAdministrationMutation,
} from './platform/administration'
import {
  legacyMigrationCheckpoints,
  municipalities,
  municipalityDomains,
  municipalityFeatures,
  platformAuditEvents,
  tenantDatabases,
} from './platform/schema'
import { createPostgresMunicipalityProvisioningPort } from './postgres-municipality-provisioning'
import { createMunicipalityDatabaseRuntime } from './runtime'
import { tenantIdentity } from './tenant/schema'
import { loadTenantMigrationPlan } from './tenant-migration-plan'
import { tenantRuntimeRestoreWriteProbe } from './verify-local-backup-restore'

const local = loadLocalDatabaseConfig()
const composePath = fileURLToPath(
  new URL('../../../infra/compose.yaml', import.meta.url),
)
const suffix = randomUUID().replaceAll('-', '').slice(0, 12)
const municipalityId = randomUUID()
const municipalityKey = `registration-${suffix}`
const logtoOrganizationId = `org_registration_${suffix}`
const coreCheckpointScopeId = `${municipalityId}/core-shell`
const coreManifestChecksum = 'c'.repeat(64)
const coreSourceChecksum = 'd'.repeat(64)
const coreTargetChecksum = 'e'.repeat(64)
const databaseName = `dosvit_test_registration_${suffix}`
const databaseOwner = `${databaseName}_owner`
const databaseRole = `${databaseName}_app`
const candidateDatabaseName = `${databaseName}_candidate`
const candidateDatabaseOwner = `${databaseName}_candidate_owner`
const candidatePreviewRole = `${databaseName}_candidate_preview`
const candidateWritableRole = `${databaseName}_candidate_app`
const candidateImportRole = `${databaseName}_candidate_import`
const clusterKey = 'local-primary'
const relocationClusterKey = 'local-relocation'
const relocationPort = Number.parseInt(
  process.env.DOSVIT_RELOCATION_POSTGRES_PORT ?? '54330',
  10,
)
if (!Number.isSafeInteger(relocationPort) || relocationPort < 1) {
  throw new Error('DOSVIT_RELOCATION_POSTGRES_PORT must be a valid port.')
}
const primaryHostname = `${municipalityKey}.dosvit.localhost`
const runtimePassword = `fictional-registration-secret-${suffix}`
const candidatePreviewPassword = `Fictional-Candidate-Preview-${suffix}-Secret-2026!`
const candidateWritablePassword = `Fictional-Candidate-Writable-${suffix}-Secret-2026!`
const candidateImportPassword = `Fictional-Candidate-Import-${suffix}-Secret-2026!`
const candidateImportRoleSealChecksum =
  checksumExpectedMunicipalityCandidateImportRoleSeal({
    databaseName: candidateDatabaseName,
    databaseOwner: candidateDatabaseOwner,
    importRole: candidateImportRole,
  })
const candidateApprovalKeyPair = generateKeyPairSync('ed25519')
const candidateApprovalPublicKey = candidateApprovalKeyPair.publicKey.export({
  format: 'der',
  type: 'spki',
})
const candidateApprovalKey = {
  featureKey: 'core-shell',
  keyId: createHash('sha256').update(candidateApprovalPublicKey).digest('hex'),
  publicKeySpkiBase64: candidateApprovalPublicKey.toString('base64'),
}
const relocationRuntimePassword = `fictional-relocation-secret-${suffix}`
const platformUrl = buildDatabaseUrl(local, local.platform)
const adminUrl = buildDatabaseUrl(local, local.admin)
const candidateAdminUrl = new URL(adminUrl)
candidateAdminUrl.pathname = `/${candidateDatabaseName}`
const platformAdminUrl = new URL(adminUrl)
platformAdminUrl.pathname = `/${local.platform.database}`
const relocationAdminUrl = new URL(adminUrl)
relocationAdminUrl.hostname = '127.0.0.1'
relocationAdminUrl.port = String(relocationPort)

const withActivationAttemptLease = async <Result>(
  input: {
    readonly municipalityId: string
    readonly destination: { readonly databaseName: string }
    readonly evidence: { readonly bundleChecksum: string }
  },
  operation: (platformClient: Client) => Promise<Result>,
): Promise<Result> => {
  const platformClient = new Client({ connectionString: platformUrl })
  const key = municipalityFreshTargetAttemptLeaseKey({
    municipalityId: input.municipalityId,
    bundleChecksum: input.evidence.bundleChecksum,
    candidateDatabaseName: input.destination.databaseName,
  })
  await platformClient.connect()
  await platformClient.query({
    text: 'select pg_advisory_lock(hashtextextended($1, 0))',
    values: [key],
  })
  try {
    return await operation(platformClient)
  } finally {
    await platformClient
      .query({
        text: 'select pg_advisory_unlock(hashtextextended($1, 0))',
        values: [key],
      })
      .catch(() => undefined)
    await platformClient.end()
  }
}
const platformPool = new Pool({
  connectionString: platformUrl,
  application_name: 'dosvit-registration-integration',
  connectionTimeoutMillis: 5_000,
  max: 4,
})
const adminClient = new Client({
  connectionString: adminUrl,
  application_name: 'dosvit-registration-integration-cleanup',
  connectionTimeoutMillis: 5_000,
})
const platformAdminClient = new Client({
  connectionString: platformAdminUrl.toString(),
  application_name: 'dosvit-registration-integration-platform-cleanup',
  connectionTimeoutMillis: 5_000,
})
const relocationAdminClient = new Client({
  connectionString: relocationAdminUrl.toString(),
  application_name: 'dosvit-relocation-integration-cleanup',
  connectionTimeoutMillis: 5_000,
})
const platform = drizzle({ client: platformPool, casing: 'snake_case' })
const repository = createPlatformAdministrationRepository(platform)
const mutation: PlatformAdministrationMutation = {
  actor: {
    id: randomUUID(),
    subject: `operator_registration_${suffix}`,
    organizationId: `org_registration_${suffix}`,
    displayName: 'Вигаданий оператор реєстрації',
  },
  requestId: `registration-${suffix}`,
  occurredAt: new Date('2026-08-01T12:00:00.000Z'),
}
const registration = {
  municipalityId,
  database: { clusterKey, databaseName, databaseOwner, databaseRole },
} as const

let publicConnectDatabases: readonly string[] = []

const isolatePublicDatabaseConnections = async (): Promise<void> => {
  const result = await adminClient.query<{ readonly databaseName: string }>(`
    select database.datname as "databaseName"
    from pg_database database
    cross join lateral aclexplode(
      coalesce(database.datacl, acldefault('d', database.datdba))
    ) privilege
    where privilege.grantee = 0 and privilege.privilege_type = 'CONNECT'
    order by database.datname
  `)
  publicConnectDatabases = result.rows.map(({ databaseName: value }) => value)
  for (const value of publicConnectDatabases) {
    if (value === 'template0' || value === 'template1') continue
    await adminClient.query(
      `revoke connect on database ${escapeIdentifier(value)} from public`,
    )
  }
}

const restorePublicDatabaseConnections = async (): Promise<void> => {
  const remaining = await adminClient.query<{ readonly databaseName: string }>({
    text: `
      select datname as "databaseName" from pg_database
      where datname = any($1::text[])
    `,
    values: [[...publicConnectDatabases]],
  })
  for (const { databaseName: value } of remaining.rows) {
    await adminClient.query(
      `grant connect on database ${escapeIdentifier(value)} to public`,
    )
  }
}

const readFreshTargetPlatformChecksum = async (route: {
  readonly clusterKey: string
  readonly databaseName: string
  readonly databaseOwner: string
  readonly databaseRole: string
  readonly updatedAt: Date
}): Promise<string> => {
  const municipality = await platformAdminClient.query<{
    readonly municipalityId: string
    readonly municipalityKey: string
    readonly logtoOrganizationId: string | null
  }>({
    text: `
      select id::text as "municipalityId", key as "municipalityKey",
        logto_organization_id as "logtoOrganizationId"
      from municipalities where id = $1
    `,
    values: [municipalityId],
  })
  const assignments = await platformAdminClient.query<{
    readonly featureKey: string
    readonly enabled: boolean
    readonly revision: number
  }>({
    text: `
      select feature_key as "featureKey", enabled, revision
      from municipality_features where municipality_id = $1
      order by feature_key
    `,
    values: [municipalityId],
  })
  const redirects = await platformAdminClient.query<{
    readonly id: string
    readonly featureKey: string
    readonly fromPath: string
    readonly toPath: string
    readonly createdAt: string
    readonly updatedAt: string
  }>({
    text: `
      select id::text, feature_key as "featureKey", from_path as "fromPath",
        to_path as "toPath", created_at::text as "createdAt",
        updated_at::text as "updatedAt"
      from municipality_legacy_routes where municipality_id = $1
      order by id
    `,
    values: [municipalityId],
  })
  const core = await platformAdminClient.query<{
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
  }>({
    text: `
      select scope_id as "scopeId", manifest_checksum as "manifestChecksum",
        revision, status, cursor,
        extracted_record_count as "extractedRecordCount",
        loaded_record_count as "loadedRecordCount",
        source_checksum as "sourceChecksum", target_checksum as "targetChecksum",
        created_at::text as "createdAt", updated_at::text as "updatedAt"
      from legacy_migration_checkpoints where scope_id = $1
    `,
    values: [coreCheckpointScopeId],
  })
  const municipalityRow = municipality.rows[0]
  const coreCheckpoint = core.rows[0]
  if (
    !municipalityRow?.logtoOrganizationId ||
    municipality.rows.length !== 1 ||
    !coreCheckpoint ||
    core.rows.length !== 1
  ) {
    throw new Error('The fictional platform cutover projection is incomplete')
  }
  return checksumMunicipalityFreshTargetPlatformState({
    state: {
      ...municipalityRow,
      route: {
        clusterKey: route.clusterKey,
        databaseName: route.databaseName,
        databaseOwner: route.databaseOwner,
        databaseRole: route.databaseRole,
        updatedAt: route.updatedAt.toISOString(),
      },
      featureAssignments: assignments.rows,
      redirects: redirects.rows,
    },
    coreCheckpoint,
  })
}

const startRelocationCluster = async (): Promise<void> => {
  const child = spawn(
    'docker',
    [
      'compose',
      '-f',
      composePath,
      '--profile',
      'database-relocation',
      'up',
      '-d',
      '--wait',
      'postgres-relocation',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  const stderrChunks: Buffer[] = []
  child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk))
  const exitCode = await new Promise<number>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => resolve(code ?? 1))
  })
  const stderr = Buffer.concat(stderrChunks).toString('utf8')
  if (exitCode !== 0) {
    throw new Error(
      `The isolated relocation cluster failed to start${stderr.trim() ? `: ${stderr.trim().slice(0, 1_000)}` : '.'}`,
    )
  }
}

const dropRelocationProbe = async (): Promise<void> => {
  if (!databaseName.startsWith('dosvit_test_registration_')) {
    throw new Error('Refusing to clean an unexpected relocated database.')
  }
  await relocationAdminClient.query({
    text: `
      select pg_terminate_backend(pid)
      from pg_stat_activity
      where datname = $1 and pid <> pg_backend_pid()
    `,
    values: [databaseName],
  })
  await relocationAdminClient.query(
    `drop database if exists ${escapeIdentifier(databaseName)}`,
  )
  await relocationAdminClient.query(
    `drop role if exists ${escapeIdentifier(databaseRole)}`,
  )
  await relocationAdminClient.query(
    `drop role if exists ${escapeIdentifier(databaseOwner)}`,
  )
  await relocationAdminClient.query(
    `grant connect on database ${escapeIdentifier(local.admin.database)} to public`,
  )
}

const dropPhysicalProbe = async (): Promise<void> => {
  if (!databaseName.startsWith('dosvit_test_registration_')) {
    throw new Error(
      'Refusing to clean an unexpected database registration probe.',
    )
  }
  await adminClient.query({
    text: `
      select pg_terminate_backend(pid)
      from pg_stat_activity
      where datname = $1 and pid <> pg_backend_pid()
    `,
    values: [candidateDatabaseName],
  })
  await adminClient.query(
    `drop database if exists ${escapeIdentifier(candidateDatabaseName)}`,
  )
  await adminClient.query(
    `drop role if exists ${escapeIdentifier(candidatePreviewRole)}`,
  )
  await adminClient.query(
    `drop role if exists ${escapeIdentifier(candidateWritableRole)}`,
  )
  await adminClient.query(
    `drop role if exists ${escapeIdentifier(candidateDatabaseOwner)}`,
  )
  await adminClient.query({
    text: `
      select pg_terminate_backend(pid)
      from pg_stat_activity
      where datname = $1 and pid <> pg_backend_pid()
    `,
    values: [databaseName],
  })
  await adminClient.query(
    `drop database if exists ${escapeIdentifier(databaseName)}`,
  )
  await adminClient.query(
    `drop role if exists ${escapeIdentifier(databaseRole)}`,
  )
  await adminClient.query(
    `drop role if exists ${escapeIdentifier(databaseOwner)}`,
  )
}

const dropFreshTargetCandidate = async (): Promise<void> => {
  if (!candidateDatabaseName.startsWith('dosvit_test_registration_')) {
    throw new Error('Refusing to clean an unexpected candidate database.')
  }
  await adminClient.query({
    text: `
      select pg_terminate_backend(pid)
      from pg_stat_activity
      where datname = $1 and pid <> pg_backend_pid()
    `,
    values: [candidateDatabaseName],
  })
  await adminClient.query(
    `drop database if exists ${escapeIdentifier(candidateDatabaseName)}`,
  )
  for (const role of [
    candidatePreviewRole,
    candidateWritableRole,
    candidateImportRole,
    candidateDatabaseOwner,
  ]) {
    await adminClient.query(`drop role if exists ${escapeIdentifier(role)}`)
  }
}

let candidateRolePrivilegeChecksum: string | null = null

const prepareFreshTargetCandidate = async (): Promise<string> => {
  if (candidateRolePrivilegeChecksum) return candidateRolePrivilegeChecksum
  await dropFreshTargetCandidate()
  await adminClient.query(
    `create role ${escapeIdentifier(candidateDatabaseOwner)} with nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
  )
  await adminClient.query(
    `create role ${escapeIdentifier(candidateWritableRole)} with login password ${escapeLiteral(candidateWritablePassword)} noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
  )
  await adminClient.query(
    `create database ${escapeIdentifier(candidateDatabaseName)} with owner ${escapeIdentifier(candidateDatabaseOwner)} template ${escapeIdentifier(databaseName)}`,
  )
  const candidate = new Client({
    connectionString: candidateAdminUrl.toString(),
    application_name: 'dosvit-fresh-target-role-integration-setup',
  })
  await candidate.connect()
  try {
    await candidate.query(
      `alter schema public owner to ${escapeIdentifier(candidateDatabaseOwner)}`,
    )
    await candidate.query(
      `set role ${escapeIdentifier(candidateDatabaseOwner)}`,
    )
    await candidate.query(`
      create table if not exists public.cutover_write_probe (
        id uuid primary key,
        note text not null
      )
    `)
    await candidate.query('reset role')
  } finally {
    await candidate.end()
  }
  const provisioned = await provisionMunicipalityDatabaseRoles({
    candidateAdmin: { connectionString: candidateAdminUrl.toString() },
    expectedDatabaseName: candidateDatabaseName,
    expectedDatabaseOwner: candidateDatabaseOwner,
    previewRole: candidatePreviewRole,
    writableRole: candidateWritableRole,
    importRole: candidateImportRole,
    previewSecret: candidatePreviewPassword,
    writableSecret: candidateWritablePassword,
    importSecret: candidateImportPassword,
    credentialSink: {
      stage(delivery) {
        if (
          delivery.preview.secret !== candidatePreviewPassword ||
          delivery.writable.secret !== candidateWritablePassword ||
          delivery.import?.secret !== candidateImportPassword
        ) {
          throw new Error('The candidate credential delivery drifted')
        }
        return { receipt: `${candidateDatabaseName}:registration-receipt` }
      },
      activate: () => undefined,
      abort: () => undefined,
    },
  })
  candidateRolePrivilegeChecksum =
    provisioned.privilegeEvidence.fingerprintChecksum
  await sealMunicipalityCandidateImportRole({
    candidateAdmin: { connectionString: candidateAdminUrl.toString() },
    expectedDatabaseName: candidateDatabaseName,
    expectedDatabaseOwner: candidateDatabaseOwner,
    importRole: candidateImportRole,
  })
  return provisioned.privilegeEvidence.fingerprintChecksum
}

const setCandidatePreviewInsert = async (enabled: boolean): Promise<void> => {
  const candidate = new Client({
    connectionString: candidateAdminUrl.toString(),
    application_name: 'dosvit-fresh-target-role-drift-integration',
  })
  await candidate.connect()
  try {
    await candidate.query(
      `${enabled ? 'grant' : 'revoke'} insert on cutover_write_probe ${enabled ? 'to' : 'from'} ${escapeIdentifier(candidatePreviewRole)}`,
    )
  } finally {
    await candidate.end()
  }
}

beforeAll(async () => {
  await startRelocationCluster()
  await Promise.all([
    adminClient.connect(),
    platformAdminClient.connect(),
    relocationAdminClient.connect(),
  ])
  await isolatePublicDatabaseConnections()
  await dropRelocationProbe()
  await platform.insert(municipalities).values({
    id: municipalityId,
    key: municipalityKey,
    name: 'Вигадана Core-імпортована громада',
    shortName: 'Core-імпортована громада',
    regionName: 'Неіснуюча область',
    timezone: 'Europe/Kyiv',
    theme: 'sirius',
    defaultFeatureKey: 'landing',
    logtoOrganizationId,
    menuEnabled: true,
    isTest: true,
    createdAt: mutation.occurredAt,
    updatedAt: mutation.occurredAt,
  })
  await platform.insert(municipalityDomains).values({
    id: randomUUID(),
    municipalityId,
    hostname: primaryHostname,
    isPrimary: true,
    createdAt: mutation.occurredAt,
    updatedAt: mutation.occurredAt,
  })
  await platform.insert(legacyMigrationCheckpoints).values({
    scopeId: coreCheckpointScopeId,
    manifestChecksum: coreManifestChecksum,
    revision: 1,
    status: 'completed',
    cursor: null,
    extractedRecordCount: 3,
    loadedRecordCount: 3,
    sourceChecksum: coreSourceChecksum,
    targetChecksum: coreTargetChecksum,
    createdAt: mutation.occurredAt,
    updatedAt: mutation.occurredAt,
  })
})

afterAll(async () => {
  try {
    await dropRelocationProbe()
    await dropPhysicalProbe()
    await platformAdminClient.query('begin')
    await platformAdminClient.query(
      'set local session_replication_role = replica',
    )
    await platformAdminClient.query({
      text: 'delete from platform_audit_events where municipality_id = $1',
      values: [municipalityId],
    })
    await platformAdminClient.query({
      text: 'delete from legacy_migration_checkpoints where scope_id = $1',
      values: [coreCheckpointScopeId],
    })
    await platformAdminClient.query(
      'set local session_replication_role = origin',
    )
    await platformAdminClient.query({
      text: 'delete from municipalities where id = $1',
      values: [municipalityId],
    })
    await platformAdminClient.query('commit')
  } catch (error) {
    await platformAdminClient.query('rollback').catch(() => undefined)
    throw error
  } finally {
    await restorePublicDatabaseConnections().catch(() => undefined)
    await Promise.all([
      platformPool.end(),
      adminClient.end(),
      platformAdminClient.end(),
      relocationAdminClient.end(),
    ])
  }
}, 30_000)

describe('Core municipality database registration and provisioning', () => {
  it('registers once, audits once, rejects route drift, and passes the safe provisioner', async () => {
    await expect(repository.get(municipalityId)).resolves.toMatchObject({
      municipality: {
        id: municipalityId,
        primaryHostname,
        databaseStatus: 'missing',
      },
      database: null,
    })
    await expect(
      repository.list({ query: municipalityKey, page: 1, pageSize: 20 }),
    ).resolves.toMatchObject({
      total: 1,
      items: [{ id: municipalityId, databaseStatus: 'missing' }],
    })
    await expect(
      repository.registerDatabase(
        {
          municipalityId,
          database: {
            clusterKey,
            databaseName: local.platform.database,
            databaseOwner,
            databaseRole,
          },
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'invalid-database-target' })

    const first = await repository.registerDatabase(registration, mutation)
    expect(first).toMatchObject({
      kind: 'registered',
      value: {
        municipality: { id: municipalityId, databaseStatus: 'provisioning' },
        database: registration.database,
      },
    })
    await expect(
      repository.registerDatabase(registration, {
        ...mutation,
        requestId: `registration-retry-${suffix}`,
        occurredAt: new Date('2026-08-01T12:01:00.000Z'),
      }),
    ).resolves.toMatchObject({ kind: 'unchanged' })
    await expect(
      repository.registerDatabase(
        {
          ...registration,
          database: {
            ...registration.database,
            databaseName: `${databaseName}_other`,
          },
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'conflict' })

    const registrationAudit = await platform
      .select({
        action: platformAuditEvents.action,
        requestId: platformAuditEvents.requestId,
        details: platformAuditEvents.details,
      })
      .from(platformAuditEvents)
      .where(eq(platformAuditEvents.municipalityId, municipalityId))
    expect(registrationAudit).toEqual([
      {
        action: 'platform.municipality.database.registered',
        requestId: mutation.requestId,
        details: {
          ...registration.database,
          databaseStatus: 'provisioning',
        },
      },
    ])

    const port = createPostgresMunicipalityProvisioningPort({
      platform: { connectionString: platformUrl },
      clusterAdmin: { connectionString: adminUrl },
      applicationName: 'dosvit-registration-provisioning-integration',
    })
    await expect(
      provisionMunicipality({
        municipalityId,
        expectedClusterKey: clusterKey,
        dryRun: true,
        port,
      }),
    ).resolves.toMatchObject({
      mode: 'dry-run',
      plan: {
        municipalityId,
        physicalState: {
          ownerRole: 'missing',
          runtimeRole: 'missing',
          database: 'missing',
        },
      },
    })

    const provisioned = await provisionMunicipality({
      municipalityId,
      expectedClusterKey: clusterKey,
      dryRun: false,
      runtimePassword,
      actor: {
        id: mutation.actor.id,
        subject: mutation.actor.subject,
        organizationId: mutation.actor.organizationId,
        displayName: mutation.actor.displayName,
        requestId: `provision-${suffix}`,
      },
      port,
    })
    expect(provisioned).toMatchObject({
      mode: 'apply',
      promotion: 'promoted',
      migration: { after: 'current' },
      initialization: {
        tenantIdentity: 'created',
        landingSettings: 'created',
      },
    })

    const tenantAdminUrl = new URL(adminUrl)
    tenantAdminUrl.pathname = `/${databaseName}`
    const tenantAdmin = new Client({
      connectionString: tenantAdminUrl.toString(),
      application_name: 'dosvit-registration-bootstrap-verification',
    })
    await tenantAdmin.connect()
    try {
      const initialized = await tenantAdmin.query<{
        readonly municipalityId: string
        readonly landingSettingsCount: number
      }>({
        text: `
          select
            identity.municipality_id as "municipalityId",
            (select count(*)::integer from landing_settings)
              as "landingSettingsCount"
          from dosvit_tenant_identity identity
        `,
      })
      expect(initialized.rows).toEqual([
        { municipalityId, landingSettingsCount: 1 },
      ])
    } finally {
      await tenantAdmin.end()
    }

    const [registeredDatabase] = await platform
      .select({ status: tenantDatabases.status })
      .from(tenantDatabases)
      .where(eq(tenantDatabases.municipalityId, municipalityId))
    expect(registeredDatabase).toEqual({ status: 'ready' })
    const auditActions = await platform
      .select({ action: platformAuditEvents.action })
      .from(platformAuditEvents)
      .where(eq(platformAuditEvents.municipalityId, municipalityId))
    expect(auditActions.map(({ action }) => action).sort()).toEqual([
      'platform.municipality.database.ready',
      'platform.municipality.database.registered',
    ])

    const [preCandidateRoute] = await platform
      .select({
        clusterKey: tenantDatabases.clusterKey,
        databaseName: tenantDatabases.databaseName,
        databaseOwner: tenantDatabases.databaseOwner,
        databaseRole: tenantDatabases.databaseRole,
        updatedAt: tenantDatabases.updatedAt,
      })
      .from(tenantDatabases)
      .where(eq(tenantDatabases.municipalityId, municipalityId))
    if (!preCandidateRoute) {
      throw new Error('The fictional fresh-target source route is absent.')
    }
    const rolePrivilegeChecksum = await prepareFreshTargetCandidate()
    const platformStateChecksum =
      await readFreshTargetPlatformChecksum(preCandidateRoute)
    const candidateVerifiedAt = new Date()
    const candidateInput = {
      operation: 'activate' as const,
      municipalityId,
      expectedSource: {
        ...preCandidateRoute,
        updatedAt: preCandidateRoute.updatedAt.toISOString(),
      },
      destination: {
        clusterKey,
        databaseName: candidateDatabaseName,
        databaseOwner: candidateDatabaseOwner,
        databaseRole: candidatePreviewRole,
      },
      writableDatabaseRole: candidateWritableRole,
      candidateImportRole,
      evidence: {
        bundleChecksum: '1'.repeat(64),
        admissionChecksum: '2'.repeat(64),
        completionChecksum: '3'.repeat(64),
        databaseChecksum: '4'.repeat(64),
        objectNamespaceChecksum: '5'.repeat(64),
        publicRoutesChecksum: platformStateChecksum,
        checkpointSetChecksum: '7'.repeat(64),
        featureEvidenceSetChecksum: '8'.repeat(64),
        rolePrivilegeChecksum,
        candidateImportRoleSealChecksum,
        candidateImportRoleSealReceiptChecksum: 'f'.repeat(64),
        previewReadinessChecksum: '9'.repeat(64),
        liveIdentityReconciliationChecksum: 'a'.repeat(64),
        writeOpenApprovalKeys: [candidateApprovalKey],
        sourceFrozenAt: new Date(
          candidateVerifiedAt.getTime() - 4_000,
        ).toISOString(),
        importStartedAt: new Date(
          candidateVerifiedAt.getTime() - 3_000,
        ).toISOString(),
        importCompletedAt: new Date(
          candidateVerifiedAt.getTime() - 2_000,
        ).toISOString(),
        candidateVerifiedAt: new Date(
          candidateVerifiedAt.getTime() - 1_000,
        ).toISOString(),
        maximumFreezeMinutes: 5,
        targetWritesOpened: false as const,
      },
    }
    const candidateMutation = {
      ...mutation,
      requestId: `fresh-target-${suffix}`,
      occurredAt: candidateVerifiedAt,
    }
    const {
      candidateVerifiedAt: _candidateVerifiedAt,
      previewReadinessChecksum: _previewReadinessChecksum,
      liveIdentityReconciliationChecksum: _liveIdentityReconciliationChecksum,
      ...activationInspectionEvidence
    } = candidateInput.evidence
    const activationInspectionInput = {
      ...candidateInput,
      evidence: activationInspectionEvidence,
    }
    await expect(
      inspectMunicipalityDatabaseFreshTargetActivation({
        platform: { connectionString: platformUrl },
        candidateAdmin: { connectionString: candidateAdminUrl.toString() },
        input: activationInspectionInput,
      }),
    ).resolves.toEqual({ kind: 'not-activated' })
    await platform.insert(municipalityFeatures).values({
      municipalityId,
      featureKey: 'drift-probe',
      enabled: true,
      navigationEnabled: false,
      navigationOrder: 999,
      adminNavigationEnabled: false,
      extendedNavigationEnabled: false,
      extendedNavigationOrder: null,
      revision: 1,
      createdAt: candidateVerifiedAt,
      updatedAt: candidateVerifiedAt,
    })
    await expect(
      inspectMunicipalityDatabaseFreshTargetActivation({
        platform: { connectionString: platformUrl },
        candidateAdmin: { connectionString: candidateAdminUrl.toString() },
        input: activationInspectionInput,
      }),
    ).resolves.toEqual({ kind: 'conflict' })
    await expect(
      withActivationAttemptLease(candidateInput, (platformClient) =>
        switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          platformClient,
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: candidateInput,
          mutation: {
            ...candidateMutation,
            requestId: `fresh-target-platform-drift-${suffix}`,
          },
        }),
      ),
    ).resolves.toEqual({ kind: 'conflict' })
    await platformAdminClient.query({
      text: `
        delete from municipality_features
        where municipality_id = $1 and feature_key = 'drift-probe'
      `,
      values: [municipalityId],
    })
    const activated = await withActivationAttemptLease(
      candidateInput,
      async (platformClient) => {
        const leaseKey = municipalityFreshTargetAttemptLeaseKey({
          municipalityId: candidateInput.municipalityId,
          bundleChecksum: candidateInput.evidence.bundleChecksum,
          candidateDatabaseName: candidateInput.destination.databaseName,
        })
        const resetContender = new Client({ connectionString: platformUrl })
        await resetContender.connect()
        try {
          const resetLease = await resetContender.query<{
            readonly locked: boolean
          }>({
            text: `
              select pg_try_advisory_lock(
                hashtextextended($1, 0)
              ) as locked
            `,
            values: [leaseKey],
          })
          expect(resetLease.rows[0]?.locked).toBe(false)
          await expect(
            switchMunicipalityDatabaseFreshTarget({
              platform: { connectionString: platformUrl },
              platformClient: resetContender,
              candidateAdmin: {
                connectionString: candidateAdminUrl.toString(),
              },
              input: candidateInput,
              mutation: candidateMutation,
            }),
          ).rejects.toThrow(/operator-owned attempt lease/u)
        } finally {
          await resetContender.end()
        }
        return switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          platformClient,
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: candidateInput,
          mutation: candidateMutation,
        })
      },
    )
    expect(activated).toMatchObject({ kind: 'activated' })
    if (activated.kind !== 'activated') {
      throw new Error('The fictional fresh target was not activated.')
    }
    await expect(
      inspectMunicipalityDatabaseFreshTargetActivation({
        platform: { connectionString: platformUrl },
        candidateAdmin: { connectionString: candidateAdminUrl.toString() },
        input: activationInspectionInput,
      }),
    ).resolves.toMatchObject({
      kind: 'unchanged',
      evidenceDigest: activated.evidenceDigest,
      routeUpdatedAt: activated.routeUpdatedAt,
    })
    await platformAdminClient.query({
      text: `
        update municipalities set logto_organization_id = $2 where id = $1
      `,
      values: [municipalityId, `org_drifted_${suffix}`],
    })
    await expect(
      inspectMunicipalityDatabaseFreshTargetActivation({
        platform: { connectionString: platformUrl },
        candidateAdmin: { connectionString: candidateAdminUrl.toString() },
        input: activationInspectionInput,
      }),
    ).resolves.toEqual({ kind: 'conflict' })
    await expect(
      withActivationAttemptLease(candidateInput, (platformClient) =>
        switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          platformClient,
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: candidateInput,
          mutation: candidateMutation,
        }),
      ),
    ).resolves.toEqual({ kind: 'conflict' })
    await platformAdminClient.query({
      text: `
        update municipalities set logto_organization_id = $2 where id = $1
      `,
      values: [municipalityId, logtoOrganizationId],
    })
    await expect(
      inspectMunicipalityDatabaseFreshTargetActivation({
        platform: { connectionString: platformUrl },
        candidateAdmin: { connectionString: candidateAdminUrl.toString() },
        input: {
          ...activationInspectionInput,
          evidence: {
            ...activationInspectionInput.evidence,
            objectNamespaceChecksum: '0'.repeat(64),
          },
        },
      }),
    ).resolves.toEqual({ kind: 'conflict' })
    await expect(
      withActivationAttemptLease(candidateInput, (platformClient) =>
        switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          platformClient,
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: candidateInput,
          mutation: candidateMutation,
        }),
      ),
    ).resolves.toMatchObject({ kind: 'unchanged' })
    await expect(
      withActivationAttemptLease(candidateInput, (platformClient) =>
        switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          platformClient,
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: candidateInput,
          mutation: {
            ...candidateMutation,
            requestId: `fresh-target-stale-${suffix}`,
          },
        }),
      ),
    ).resolves.toEqual({ kind: 'conflict' })

    const previewRuntime = createMunicipalityDatabaseRuntime({
      platform: { connectionString: platformUrl },
      resolveTenantConnection(route) {
        if (
          route.databaseName !== candidateDatabaseName ||
          route.databaseRole !== candidatePreviewRole
        ) {
          throw new Error('Fresh-target preview resolved an unexpected route')
        }
        return {
          host: local.host,
          port: local.port,
          password: candidatePreviewPassword,
        }
      },
    })
    try {
      const previewMunicipality =
        await previewRuntime.resolveReadyMunicipalityById(municipalityId)
      if (!previewMunicipality) {
        throw new Error('Fresh-target preview municipality is not routable')
      }
      await expect(
        previewRuntime.withTenantDatabase(previewMunicipality, (database) =>
          database.execute(sql`select id from cutover_write_probe`),
        ),
      ).resolves.toBeDefined()
      await expect(
        previewRuntime.withTenantDatabase(previewMunicipality, (database) =>
          database.execute(
            sql`insert into cutover_write_probe (id, note) values (${randomUUID()}, 'must-fail')`,
          ),
        ),
      ).rejects.toMatchObject({ cause: { code: '42501' } })
    } finally {
      await previewRuntime.close()
    }

    const rollbackInput = {
      operation: 'rollback-before-writes' as const,
      municipalityId,
      activationEvidenceDigest: activated.evidenceDigest,
      expectedSource: {
        ...candidateInput.destination,
        updatedAt: activated.routeUpdatedAt,
      },
      destination: {
        clusterKey: preCandidateRoute.clusterKey,
        databaseName: preCandidateRoute.databaseName,
        databaseOwner: preCandidateRoute.databaseOwner,
        databaseRole: preCandidateRoute.databaseRole,
      },
      evidence: {
        bundleChecksum: candidateInput.evidence.bundleChecksum,
        featureEvidenceSetChecksum:
          candidateInput.evidence.featureEvidenceSetChecksum,
        rollbackApprovedAt: new Date(
          Date.parse(activated.routeUpdatedAt) + 1,
        ).toISOString(),
        targetWritesOpened: false as const,
      },
    }
    await setCandidatePreviewInsert(true)
    await expect(
      switchMunicipalityDatabaseFreshTarget({
        platform: { connectionString: platformUrl },
        candidateAdmin: { connectionString: candidateAdminUrl.toString() },
        input: rollbackInput,
        mutation: {
          ...mutation,
          requestId: `fresh-target-rollback-drift-${suffix}`,
          occurredAt: new Date(Date.parse(activated.routeUpdatedAt) + 2),
        },
      }),
    ).rejects.toThrow(/read\/write boundary/u)
    await setCandidatePreviewInsert(false)

    const rollback = await switchMunicipalityDatabaseFreshTarget({
      platform: { connectionString: platformUrl },
      candidateAdmin: { connectionString: candidateAdminUrl.toString() },
      input: rollbackInput,
      mutation: {
        ...mutation,
        requestId: `fresh-target-rollback-${suffix}`,
        occurredAt: new Date(Date.parse(activated.routeUpdatedAt) + 3),
      },
    })
    expect(rollback).toMatchObject({ kind: 'rolled-back' })

    const [sourceRoute] = await platform
      .select({
        clusterKey: tenantDatabases.clusterKey,
        databaseName: tenantDatabases.databaseName,
        databaseOwner: tenantDatabases.databaseOwner,
        databaseRole: tenantDatabases.databaseRole,
        status: tenantDatabases.status,
        updatedAt: tenantDatabases.updatedAt,
      })
      .from(tenantDatabases)
      .where(eq(tenantDatabases.municipalityId, municipalityId))
    if (sourceRoute?.status !== 'ready') {
      throw new Error('The relocation source route is not ready.')
    }

    await adminClient.query(
      `revoke connect on database ${escapeIdentifier(databaseName)} from ${escapeIdentifier(databaseRole)}`,
    )
    await adminClient.query({
      text: `
        select pg_terminate_backend(pid)
        from pg_stat_activity
        where datname = $1 and usename = $2 and pid <> pg_backend_pid()
      `,
      values: [databaseName, databaseRole],
    })
    const writeFreezeConfirmedAt = new Date()

    try {
      const physicalEvidence = await moveLocalMunicipalityDatabase(local, {
        destination: {
          admin: local.admin,
          clusterKey: relocationClusterKey,
          composeService: 'postgres-relocation',
          host: '127.0.0.1',
          port: relocationPort,
          runtimePassword: relocationRuntimePassword,
        },
        expectedMigrationCount: loadTenantMigrationPlan().length,
        fleetSize: 88,
        maxEstimatedFleetDurationMs: 4 * 60 * 60 * 1_000,
        runtimeProbe: {
          expectedRows: 1,
          readText: 'select municipality_id from dosvit_tenant_identity',
          writeText: tenantRuntimeRestoreWriteProbe,
        },
        source: {
          database: databaseName,
          owner: databaseOwner,
          user: databaseRole,
          password: runtimePassword,
        },
        sourceClusterKey: clusterKey,
        writeFreezeConfirmedAt,
        writeFreezeEvidenceId: `registration-freeze-${suffix}`,
      })
      expect(physicalEvidence).toMatchObject({
        sourceClusterKey: clusterKey,
        destinationClusterKey: relocationClusterKey,
        migrationCount: loadTenantMigrationPlan().length,
      })
      expect(physicalEvidence.sourceFingerprintSha256).toBe(
        physicalEvidence.destinationFingerprintSha256,
      )
      expect(physicalEvidence.estimatedSequentialFleetDurationMs).toBeLessThan(
        4 * 60 * 60 * 1_000,
      )

      const moveInput = {
        operation: 'move' as const,
        municipalityId,
        expectedSource: {
          clusterKey: sourceRoute.clusterKey,
          databaseName: sourceRoute.databaseName,
          databaseOwner: sourceRoute.databaseOwner,
          databaseRole: sourceRoute.databaseRole,
          updatedAt: sourceRoute.updatedAt.toISOString(),
        },
        destination: {
          clusterKey: relocationClusterKey,
          databaseName,
          databaseOwner,
          databaseRole,
        },
        evidence: {
          writeFreezeEvidenceId: physicalEvidence.writeFreezeEvidenceId,
          writeFreezeConfirmedAt: physicalEvidence.writeFreezeConfirmedAt,
          backupCompletedAt: physicalEvidence.backupCompletedAt,
          destinationVerifiedAt: physicalEvidence.destinationVerifiedAt,
          precedingMoveEvidenceDigest: null,
          backupSha256: physicalEvidence.backupSha256,
          sourceFingerprintSha256: physicalEvidence.sourceFingerprintSha256,
          destinationFingerprintSha256:
            physicalEvidence.destinationFingerprintSha256,
          backupBytes: physicalEvidence.backupBytes,
          migrationCount: physicalEvidence.migrationCount,
          tableCount: physicalEvidence.tableCount,
          rowCount: physicalEvidence.rowCount,
        },
      }
      const moveMutation = {
        ...mutation,
        requestId: `relocate-${suffix}`,
        occurredAt: new Date(
          Date.parse(physicalEvidence.destinationVerifiedAt) + 1,
        ),
      }
      const moved = await relocateMunicipalityDatabaseRoute({
        platform: { connectionString: platformUrl },
        input: moveInput,
        mutation: moveMutation,
      })
      expect(moved).toMatchObject({ kind: 'relocated' })
      if (moved.kind !== 'relocated') {
        throw new Error('The guarded relocation did not switch the route.')
      }
      await expect(
        relocateMunicipalityDatabaseRoute({
          platform: { connectionString: platformUrl },
          input: moveInput,
          mutation: moveMutation,
        }),
      ).resolves.toEqual({
        kind: 'unchanged',
        evidenceDigest: moved.evidenceDigest,
        routeUpdatedAt: moved.routeUpdatedAt,
      })
      await expect(
        relocateMunicipalityDatabaseRoute({
          platform: { connectionString: platformUrl },
          input: moveInput,
          mutation: {
            ...moveMutation,
            requestId: `relocate-stale-${suffix}`,
          },
        }),
      ).resolves.toEqual({ kind: 'conflict' })

      const routedRuntime = createMunicipalityDatabaseRuntime({
        platform: {
          connectionString: platformUrl,
          application_name: 'dosvit-relocation-routing-integration',
        },
        resolveTenantConnection(route) {
          if (
            route.municipalityId !== municipalityId ||
            route.clusterKey !== relocationClusterKey ||
            route.databaseName !== databaseName ||
            route.databaseRole !== databaseRole
          ) {
            throw new Error('The runtime resolved an unexpected moved route.')
          }
          return {
            host: '127.0.0.1',
            port: relocationPort,
            password: relocationRuntimePassword,
          }
        },
      })
      try {
        const municipality =
          await routedRuntime.resolveReadyMunicipalityById(municipalityId)
        expect(municipality?.databaseRoute.clusterKey).toBe(
          relocationClusterKey,
        )
        if (!municipality) {
          throw new Error('The moved municipality route was not resolvable.')
        }
        const identities = await routedRuntime.withTenantDatabase(
          municipality,
          (database) =>
            database
              .select({
                municipalityId: tenantIdentity.municipalityId,
                databaseName: tenantIdentity.databaseName,
              })
              .from(tenantIdentity),
        )
        expect(identities).toEqual([{ municipalityId, databaseName }])
      } finally {
        await routedRuntime.close()
      }

      await relocationAdminClient.query(
        `revoke connect on database ${escapeIdentifier(databaseName)} from ${escapeIdentifier(databaseRole)}`,
      )
      await relocationAdminClient.query({
        text: `
          select pg_terminate_backend(pid)
          from pg_stat_activity
          where datname = $1 and usename = $2 and pid <> pg_backend_pid()
        `,
        values: [databaseName, databaseRole],
      })
      const rollbackInput = {
        ...moveInput,
        operation: 'rollback' as const,
        expectedSource: {
          ...moveInput.destination,
          updatedAt: moved.routeUpdatedAt,
        },
        destination: {
          clusterKey,
          databaseName,
          databaseOwner,
          databaseRole,
        },
        evidence: {
          ...moveInput.evidence,
          writeFreezeEvidenceId: `registration-rollback-freeze-${suffix}`,
          writeFreezeConfirmedAt: new Date(
            Date.parse(moved.routeUpdatedAt) + 1,
          ).toISOString(),
          backupCompletedAt: new Date(
            Date.parse(moved.routeUpdatedAt) + 2,
          ).toISOString(),
          destinationVerifiedAt: new Date(
            Date.parse(moved.routeUpdatedAt) + 3,
          ).toISOString(),
          precedingMoveEvidenceDigest: moved.evidenceDigest,
        },
      }
      const rollbackMutation = {
        ...mutation,
        requestId: `relocate-rollback-${suffix}`,
        occurredAt: new Date(Date.parse(moved.routeUpdatedAt) + 4),
      }
      await expect(
        relocateMunicipalityDatabaseRoute({
          platform: { connectionString: platformUrl },
          input: {
            ...rollbackInput,
            evidence: {
              ...rollbackInput.evidence,
              precedingMoveEvidenceDigest: 'f'.repeat(64),
            },
          },
          mutation: {
            ...rollbackMutation,
            requestId: `relocate-rollback-unbound-${suffix}`,
          },
        }),
      ).resolves.toEqual({ kind: 'conflict' })
      const rolledBack = await relocateMunicipalityDatabaseRoute({
        platform: { connectionString: platformUrl },
        input: rollbackInput,
        mutation: rollbackMutation,
      })
      expect(rolledBack).toMatchObject({ kind: 'relocated' })
      await expect(
        relocateMunicipalityDatabaseRoute({
          platform: { connectionString: platformUrl },
          input: rollbackInput,
          mutation: rollbackMutation,
        }),
      ).resolves.toEqual({
        kind: 'unchanged',
        evidenceDigest:
          rolledBack.kind === 'relocated' ? rolledBack.evidenceDigest : '',
        routeUpdatedAt:
          rolledBack.kind === 'relocated' ? rolledBack.routeUpdatedAt : '',
      })

      const [restoredRoute] = await platform
        .select({
          clusterKey: tenantDatabases.clusterKey,
          databaseName: tenantDatabases.databaseName,
          status: tenantDatabases.status,
        })
        .from(tenantDatabases)
        .where(eq(tenantDatabases.municipalityId, municipalityId))
      expect(restoredRoute).toEqual({
        clusterKey,
        databaseName,
        status: 'ready',
      })

      const lifecycleAudit = await platform
        .select({ action: platformAuditEvents.action })
        .from(platformAuditEvents)
        .where(eq(platformAuditEvents.municipalityId, municipalityId))
      expect(lifecycleAudit.map(({ action }) => action).sort()).toEqual([
        'platform.municipality.database.fresh-target-activated',
        'platform.municipality.database.fresh-target-rolled-back',
        'platform.municipality.database.ready',
        'platform.municipality.database.registered',
        'platform.municipality.database.relocated',
        'platform.municipality.database.relocation.rolled-back',
      ])
      console.info(
        JSON.stringify({
          check: 'fictional-municipality-database-relocation',
          backupBytes: physicalEvidence.backupBytes,
          copyDurationMs: physicalEvidence.copyDurationMs,
          estimatedSequentialFleetDurationMs:
            physicalEvidence.estimatedSequentialFleetDurationMs,
          migrationCount: physicalEvidence.migrationCount,
          tableCount: physicalEvidence.tableCount,
          rowCount: physicalEvidence.rowCount,
          fingerprintSha256: physicalEvidence.sourceFingerprintSha256,
          routeReplay: 'unchanged',
          rollback: 'relocated',
        }),
      )
    } finally {
      await adminClient.query(
        `grant connect on database ${escapeIdentifier(databaseName)} to ${escapeIdentifier(databaseRole)}`,
      )
    }
  }, 240_000)

  it('keeps the candidate read-only until signed write-open approval and then refuses rollback', async () => {
    const [source] = await platform
      .select({
        clusterKey: tenantDatabases.clusterKey,
        databaseName: tenantDatabases.databaseName,
        databaseOwner: tenantDatabases.databaseOwner,
        databaseRole: tenantDatabases.databaseRole,
        status: tenantDatabases.status,
        updatedAt: tenantDatabases.updatedAt,
      })
      .from(tenantDatabases)
      .where(eq(tenantDatabases.municipalityId, municipalityId))
    if (!source || source.status !== 'ready') {
      throw new Error('Fresh-target write-gate source route is unavailable')
    }
    const rolePrivilegeChecksum = await prepareFreshTargetCandidate()
    const platformStateChecksum = await readFreshTargetPlatformChecksum(source)
    const switchClock = new Date(
      Math.max(Date.now(), source.updatedAt.getTime() + 10),
    )
    const activationInput = {
      operation: 'activate' as const,
      municipalityId,
      expectedSource: {
        clusterKey: source.clusterKey,
        databaseName: source.databaseName,
        databaseOwner: source.databaseOwner,
        databaseRole: source.databaseRole,
        updatedAt: source.updatedAt.toISOString(),
      },
      destination: {
        clusterKey,
        databaseName: candidateDatabaseName,
        databaseOwner: candidateDatabaseOwner,
        databaseRole: candidatePreviewRole,
      },
      writableDatabaseRole: candidateWritableRole,
      candidateImportRole,
      evidence: {
        bundleChecksum: 'a'.repeat(64),
        admissionChecksum: 'b'.repeat(64),
        completionChecksum: 'c'.repeat(64),
        databaseChecksum: 'd'.repeat(64),
        objectNamespaceChecksum: 'e'.repeat(64),
        publicRoutesChecksum: platformStateChecksum,
        checkpointSetChecksum: '0'.repeat(64),
        featureEvidenceSetChecksum: '1'.repeat(64),
        rolePrivilegeChecksum,
        candidateImportRoleSealChecksum,
        candidateImportRoleSealReceiptChecksum: '4'.repeat(64),
        previewReadinessChecksum: '2'.repeat(64),
        liveIdentityReconciliationChecksum: '3'.repeat(64),
        writeOpenApprovalKeys: [candidateApprovalKey],
        sourceFrozenAt: new Date(switchClock.getTime() - 4_000).toISOString(),
        importStartedAt: new Date(switchClock.getTime() - 3_000).toISOString(),
        importCompletedAt: new Date(
          switchClock.getTime() - 2_000,
        ).toISOString(),
        candidateVerifiedAt: new Date(
          switchClock.getTime() - 1_000,
        ).toISOString(),
        maximumFreezeMinutes: 5,
        targetWritesOpened: false as const,
      },
    }
    const activationMutation = {
      ...mutation,
      requestId: `fresh-target-open-activate-${suffix}`,
      occurredAt: switchClock,
    }
    await expect(
      withActivationAttemptLease(activationInput, (platformClient) =>
        switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          platformClient,
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: activationInput,
          mutation: {
            ...activationMutation,
            requestId: `fresh-target-future-clock-${suffix}`,
            occurredAt: new Date(switchClock.getTime() + 30_001),
          },
          now: () => switchClock,
        }),
      ),
    ).rejects.toThrow(/trusted clock/u)
    const delayedActivationClock = new Date(
      Date.parse(activationInput.evidence.sourceFrozenAt) +
        activationInput.evidence.maximumFreezeMinutes * 60_000 +
        1,
    )
    await expect(
      withActivationAttemptLease(activationInput, (platformClient) =>
        switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          platformClient,
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: activationInput,
          mutation: {
            ...activationMutation,
            requestId: `fresh-target-delayed-activate-${suffix}`,
            occurredAt: delayedActivationClock,
          },
          now: () => delayedActivationClock,
        }),
      ),
    ).rejects.toThrow(/freeze window/u)
    const activated = await withActivationAttemptLease(
      activationInput,
      (platformClient) =>
        switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          platformClient,
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: activationInput,
          mutation: activationMutation,
          now: () => switchClock,
        }),
    )
    expect(activated).toMatchObject({ kind: 'activated' })
    if (activated.kind !== 'activated') {
      throw new Error('Fresh-target preview activation failed')
    }

    const candidateRuntime = createMunicipalityDatabaseRuntime({
      platform: { connectionString: platformUrl },
      resolveTenantConnection(route) {
        if (
          route.databaseName !== candidateDatabaseName ||
          ![candidatePreviewRole, candidateWritableRole].includes(
            route.databaseRole,
          )
        ) {
          throw new Error('Fresh-target runtime resolved an unexpected route')
        }
        return {
          host: local.host,
          port: local.port,
          password:
            route.databaseRole === candidatePreviewRole
              ? candidatePreviewPassword
              : candidateWritablePassword,
        }
      },
    })
    try {
      const preview =
        await candidateRuntime.resolveReadyMunicipalityById(municipalityId)
      if (!preview) throw new Error('Candidate preview route did not resolve')
      await expect(
        candidateRuntime.withTenantDatabase(preview, (database) =>
          database.execute(
            sql`insert into cutover_write_probe (id, note) values (${randomUUID()}, 'preview-denied')`,
          ),
        ),
      ).rejects.toMatchObject({ cause: { code: '42501' } })
      await expect(
        candidateRuntime.withTenantDatabase(preview, (database) =>
          database.execute(sql`truncate table cutover_write_probe`),
        ),
      ).rejects.toMatchObject({ cause: { code: '42501' } })

      const approvedAt = new Date(Date.parse(activated.routeUpdatedAt) + 1)
      const smokeEvidenceHeadChecksum = '2'.repeat(64)
      const writeReadinessChecksum = '3'.repeat(64)
      const approvalPayload = {
        kind: 'dosvit-municipality-write-open-approval/v1' as const,
        municipalityId,
        featureKey: candidateApprovalKey.featureKey,
        bundleChecksum: activationInput.evidence.bundleChecksum,
        activationEvidenceDigest: activated.evidenceDigest,
        candidateRouteUpdatedAt: activated.routeUpdatedAt,
        smokeEvidenceHeadChecksum,
        writeReadinessChecksum,
        approvedAt: approvedAt.toISOString(),
      }
      const approval = {
        payload: approvalPayload,
        keyId: candidateApprovalKey.keyId,
        signatureBase64: sign(
          null,
          Buffer.from(
            digestMunicipalityWriteOpenApprovalPayload(approvalPayload),
            'ascii',
          ),
          candidateApprovalKeyPair.privateKey,
        ).toString('base64'),
      }
      const smokeEvidenceSetChecksum = createHash('sha256')
        .update(
          JSON.stringify([
            {
              featureKey: approvalPayload.featureKey,
              smokeEvidenceHeadChecksum,
            },
          ]),
        )
        .digest('hex')
      const openClock = new Date(approvedAt.getTime() + 1)
      const openInput = {
        operation: 'open-writes' as const,
        municipalityId,
        activationEvidenceDigest: activated.evidenceDigest,
        expectedSource: {
          ...activationInput.destination,
          updatedAt: activated.routeUpdatedAt,
        },
        approvals: [approval],
        evidence: {
          bundleChecksum: activationInput.evidence.bundleChecksum,
          featureEvidenceSetChecksum:
            activationInput.evidence.featureEvidenceSetChecksum,
          smokeEvidenceSetChecksum,
          writeReadinessChecksum,
          writesOpenApproved: true as const,
        },
      }
      const writeOpenInspectionInput = {
        municipalityId,
        activationEvidenceDigest: activated.evidenceDigest,
        expectedSource: openInput.expectedSource,
        evidence: {
          bundleChecksum: openInput.evidence.bundleChecksum,
          featureEvidenceSetChecksum:
            openInput.evidence.featureEvidenceSetChecksum,
        },
      }
      await expect(
        inspectMunicipalityDatabaseFreshTargetWriteOpen({
          platform: { connectionString: platformUrl },
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: writeOpenInspectionInput,
        }),
      ).resolves.toEqual({ kind: 'not-opened' })
      await platformAdminClient.query({
        text: `
          update legacy_migration_checkpoints set target_checksum = $2
          where scope_id = $1
        `,
        values: [coreCheckpointScopeId, '9'.repeat(64)],
      })
      await expect(
        inspectMunicipalityDatabaseFreshTargetWriteOpen({
          platform: { connectionString: platformUrl },
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: writeOpenInspectionInput,
        }),
      ).resolves.toEqual({ kind: 'conflict' })
      await expect(
        switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: openInput,
          mutation: {
            ...mutation,
            requestId: `fresh-target-open-platform-drift-${suffix}`,
            occurredAt: openClock,
          },
          now: () => openClock,
        }),
      ).resolves.toEqual({ kind: 'conflict' })
      await platformAdminClient.query({
        text: `
          update legacy_migration_checkpoints set target_checksum = $2
          where scope_id = $1
        `,
        values: [coreCheckpointScopeId, coreTargetChecksum],
      })
      const delayedOpenClock = new Date(
        Date.parse(activationInput.evidence.sourceFrozenAt) +
          activationInput.evidence.maximumFreezeMinutes * 60_000 +
          1,
      )
      await expect(
        switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: openInput,
          mutation: {
            ...mutation,
            requestId: `fresh-target-delayed-open-${suffix}`,
            occurredAt: delayedOpenClock,
          },
          now: () => delayedOpenClock,
        }),
      ).rejects.toThrow(/freeze window/u)
      const openMutation = {
        ...mutation,
        requestId: `fresh-target-open-writes-${suffix}`,
        occurredAt: openClock,
      }
      const opened = await switchMunicipalityDatabaseFreshTarget({
        platform: { connectionString: platformUrl },
        candidateAdmin: { connectionString: candidateAdminUrl.toString() },
        input: openInput,
        mutation: openMutation,
        now: () => openClock,
      })
      expect(opened).toMatchObject({ kind: 'writes-opened' })
      if (opened.kind !== 'writes-opened') {
        throw new Error('Signed fresh-target write opening failed')
      }
      await expect(
        switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: openInput,
          mutation: openMutation,
          now: () => openClock,
        }),
      ).resolves.toMatchObject({ kind: 'unchanged' })
      await expect(
        inspectMunicipalityDatabaseFreshTargetWriteOpen({
          platform: { connectionString: platformUrl },
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: writeOpenInspectionInput,
        }),
      ).resolves.toMatchObject({
        kind: 'unchanged',
        evidenceDigest: opened.evidenceDigest,
        routeUpdatedAt: opened.routeUpdatedAt,
        writeReadinessChecksum,
      })
      await expect(
        inspectMunicipalityDatabaseFreshTargetWriteOpen({
          platform: { connectionString: platformUrl },
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: {
            ...writeOpenInspectionInput,
            evidence: {
              ...writeOpenInspectionInput.evidence,
              featureEvidenceSetChecksum: '0'.repeat(64),
            },
          },
        }),
      ).resolves.toEqual({ kind: 'conflict' })

      const writable =
        await candidateRuntime.resolveReadyMunicipalityById(municipalityId)
      if (!writable) throw new Error('Writable candidate route did not resolve')
      expect(writable.databaseRoute.databaseRole).toBe(candidateWritableRole)
      await expect(
        candidateRuntime.withTenantDatabase(writable, (database) =>
          database.execute(
            sql`insert into cutover_write_probe (id, note) values (${randomUUID()}, 'write-open')`,
          ),
        ),
      ).resolves.toBeDefined()

      await expect(
        switchMunicipalityDatabaseFreshTarget({
          platform: { connectionString: platformUrl },
          candidateAdmin: { connectionString: candidateAdminUrl.toString() },
          input: {
            operation: 'rollback-before-writes',
            municipalityId,
            activationEvidenceDigest: activated.evidenceDigest,
            expectedSource: {
              ...activationInput.destination,
              updatedAt: activated.routeUpdatedAt,
            },
            destination: {
              clusterKey: source.clusterKey,
              databaseName: source.databaseName,
              databaseOwner: source.databaseOwner,
              databaseRole: source.databaseRole,
            },
            evidence: {
              bundleChecksum: activationInput.evidence.bundleChecksum,
              featureEvidenceSetChecksum:
                activationInput.evidence.featureEvidenceSetChecksum,
              rollbackApprovedAt: new Date(
                openClock.getTime() + 1,
              ).toISOString(),
              targetWritesOpened: false,
            },
          },
          mutation: {
            ...mutation,
            requestId: `fresh-target-open-rollback-refused-${suffix}`,
            occurredAt: new Date(openClock.getTime() + 2),
          },
          now: () => new Date(openClock.getTime() + 2),
        }),
      ).resolves.toEqual({ kind: 'conflict' })
    } finally {
      await candidateRuntime.close()
    }
  }, 60_000)
})
