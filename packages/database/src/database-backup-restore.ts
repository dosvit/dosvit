import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

import { Client, escapeLiteral } from 'pg'

import { fingerprintDatabaseContent } from './database-content-fingerprint'
import {
  buildDatabaseUrl,
  type DatabaseIdentity,
  type LocalDatabaseConfig,
} from './local-database-config'
import { localDatabaseInstallationMarker } from './provision-local-databases'

const loopbackHosts = new Set(['127.0.0.1', '::1', '[::1]', 'localhost'])
const identifierPattern = /^[a-z_][a-z0-9_]{0,62}$/u
const databaseOrRolePattern = /^[a-z][a-z0-9_]{0,62}$/u
const invocationIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu
const composePath = fileURLToPath(
  new URL('../../../infra/compose.yaml', import.meta.url),
)

export type LocalDatabaseRestoreTarget = {
  readonly check: string
  readonly expectedMigrationCount: number
  readonly kind: 'municipality' | 'platform'
  readonly invocationId: string
  readonly runtimeProbe: {
    readonly expectedRows: number
    readonly readText: string
    readonly writeText: string
  }
  readonly scratchDatabase: string
  readonly source: DatabaseIdentity
}

export const createLocalDatabaseRestoreInvocationId = (): string => randomUUID()

export const localDatabaseRestoreScratchName = (
  kind: LocalDatabaseRestoreTarget['kind'],
  invocationId: string,
): string =>
  `dosvit_test_restore_${kind === 'municipality' ? 't' : 'p'}_${invocationId.replaceAll('-', '')}`

const localDatabaseRestoreInvocationMarker = (
  installationId: string,
  invocationId: string,
): string => `dosvit-local-restore-v1:${installationId}:${invocationId}`

export type DatabaseRestoreEvidence = {
  readonly backupBytes: number
  readonly backupSha256: string
  readonly check: string
  readonly migrationCount: number
  readonly rowCount: number
  readonly sourceDatabase: string
  readonly tableCount: number
}

export type LocalMunicipalityDatabaseMoveTarget = {
  readonly destination: {
    readonly admin: DatabaseIdentity
    readonly clusterKey: string
    readonly composeService: 'postgres-relocation'
    readonly host: string
    readonly port: number
    readonly runtimePassword: string
  }
  readonly expectedMigrationCount: number
  readonly fleetSize: number
  readonly maxEstimatedFleetDurationMs: number
  readonly runtimeProbe: {
    readonly expectedRows: number
    readonly readText: string
    readonly writeText: string
  }
  readonly source: DatabaseIdentity
  readonly sourceClusterKey: 'local-primary'
  readonly writeFreezeConfirmedAt: Date
  readonly writeFreezeEvidenceId: string
}

export type LocalMunicipalityDatabaseMoveEvidence = {
  readonly backupBytes: number
  readonly backupCompletedAt: string
  readonly backupSha256: string
  readonly copyDurationMs: number
  readonly destinationClusterKey: string
  readonly destinationFingerprintSha256: string
  readonly destinationVerifiedAt: string
  readonly estimatedSequentialFleetDurationMs: number
  readonly migrationCount: number
  readonly rowCount: number
  readonly sourceClusterKey: string
  readonly sourceFingerprintSha256: string
  readonly tableCount: number
  readonly writeFreezeConfirmedAt: string
  readonly writeFreezeEvidenceId: string
}

const quoteIdentifier = (value: string): string => {
  if (!identifierPattern.test(value)) {
    throw new Error(
      `Backup/restore proof received an unsafe SQL identifier: ${JSON.stringify(value)}.`,
    )
  }
  return `"${value}"`
}

const sameIdentity = (
  left: DatabaseIdentity,
  right: DatabaseIdentity,
): boolean =>
  left.database === right.database &&
  left.owner === right.owner &&
  left.user === right.user

export const assertLocalDatabaseRestoreTarget = (
  config: LocalDatabaseConfig,
  target: LocalDatabaseRestoreTarget,
): void => {
  if (
    !databaseOrRolePattern.test(target.source.database) ||
    !databaseOrRolePattern.test(target.scratchDatabase) ||
    !databaseOrRolePattern.test(target.source.owner) ||
    !databaseOrRolePattern.test(target.source.user)
  ) {
    throw new Error('Backup/restore proof received an unsafe database role.')
  }
  const expectedScratchDatabase = localDatabaseRestoreScratchName(
    target.kind,
    target.invocationId,
  )
  const sourceIsAllowed =
    target.kind === 'municipality'
      ? config.testTenants.some((identity) =>
          sameIdentity(identity, target.source),
        ) && target.source.database.startsWith('dosvit_test_')
      : sameIdentity(config.platform, target.source) &&
        target.source.database === 'dosvit_platform'
  const scratchCollides = [
    config.admin.database,
    config.logto.database,
    config.platform.database,
    ...config.testTenants.map(({ database }) => database),
  ].includes(target.scratchDatabase)

  if (
    !config.installationId ||
    !invocationIdPattern.test(target.invocationId) ||
    !loopbackHosts.has(config.host.toLowerCase()) ||
    !sourceIsAllowed ||
    target.scratchDatabase !== expectedScratchDatabase ||
    target.source.database === target.scratchDatabase ||
    scratchCollides
  ) {
    throw new Error(
      'Backup/restore proof requires an installation-owned loopback source and an invocation-owned scratch database.',
    )
  }
  if (
    !Number.isSafeInteger(target.expectedMigrationCount) ||
    target.expectedMigrationCount < 1 ||
    !Number.isSafeInteger(target.runtimeProbe.expectedRows) ||
    target.runtimeProbe.expectedRows < 1
  ) {
    throw new Error('Backup/restore proof received an invalid expected count.')
  }
}

const readDatabaseMarker = async (
  admin: Client,
  database: string,
): Promise<string | null> => {
  const result = await admin.query<{ readonly marker: string | null }>({
    text: `
      select shobj_description(oid, 'pg_database') as marker
      from pg_database
      where datname = $1
    `,
    values: [database],
  })
  return result.rows[0]?.marker ?? null
}

const databaseExists = async (
  admin: Client,
  database: string,
): Promise<boolean> => {
  const result = await admin.query<{ readonly exists: boolean }>({
    text: 'select exists(select 1 from pg_database where datname = $1) as exists',
    values: [database],
  })
  return result.rows[0]?.exists ?? false
}

const assertInstallationOwnedSource = async (
  admin: Client,
  installationId: string,
  database: string,
): Promise<void> => {
  if (
    (await readDatabaseMarker(admin, database)) !==
    localDatabaseInstallationMarker(installationId)
  ) {
    throw new Error(
      'Backup/restore source is missing the configured DOSVIT installation marker.',
    )
  }
}

const dropInvocationOwnedScratchDatabase = async (
  admin: Client,
  target: LocalDatabaseRestoreTarget,
  installationId: string,
): Promise<void> => {
  const expectedMarker = localDatabaseRestoreInvocationMarker(
    installationId,
    target.invocationId,
  )
  if (
    (await readDatabaseMarker(admin, target.scratchDatabase)) !== expectedMarker
  ) {
    throw new Error(
      'Scratch database ownership marker changed; refusing destructive cleanup.',
    )
  }
  await admin.query(
    `drop database ${quoteIdentifier(target.scratchDatabase)} with (force)`,
  )
}

const runComposeTool = async (
  service: 'postgres' | 'postgres-relocation',
  arguments_: readonly string[],
  stdin?: Uint8Array,
): Promise<Uint8Array> => {
  const child = spawn(
    'docker',
    ['compose', '-f', composePath, 'exec', '-T', service, ...arguments_],
    { stdio: ['pipe', 'pipe', 'pipe'] },
  )
  const stdoutChunks: Buffer[] = []
  const stderrChunks: Buffer[] = []
  child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk))
  child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk))
  child.stdin.end(stdin ? Buffer.from(stdin) : undefined)
  const exitCode = await new Promise<number>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => resolve(code ?? 1))
  })
  const stdout = Buffer.concat(stdoutChunks)
  const stderr = Buffer.concat(stderrChunks).toString('utf8')
  if (exitCode !== 0) {
    const diagnostic = stderr.trim().slice(0, 2_000)
    throw new Error(
      `PostgreSQL backup tool exited with ${exitCode}${diagnostic ? `: ${diagnostic}` : '.'}`,
    )
  }
  return new Uint8Array(stdout)
}

const connect = async (
  connectionString: string,
  applicationName: string,
): Promise<Client> => {
  const client = new Client({
    connectionString,
    application_name: applicationName,
    connectionTimeoutMillis: 5_000,
  })
  await client.connect()
  return client
}

const connectionStringAt = (
  host: string,
  port: number,
  identity: DatabaseIdentity,
): string => {
  const url = new URL('postgresql://localhost')
  url.hostname = host
  url.port = String(port)
  url.username = identity.user
  url.password = identity.password
  url.pathname = `/${identity.database}`
  return url.toString()
}

const databaseFingerprintSha256 = (
  fingerprint: Awaited<ReturnType<typeof fingerprintDatabaseContent>>,
): string =>
  createHash('sha256').update(JSON.stringify(fingerprint)).digest('hex')

const assertConnectionRejected = async (
  connectionString: string,
  applicationName: string,
): Promise<void> => {
  const client = new Client({
    connectionString,
    application_name: applicationName,
    connectionTimeoutMillis: 2_000,
  })
  try {
    await client.connect()
  } catch {
    return
  }
  await client.end()
  throw new Error('Relocated municipality credential isolation failed.')
}

const runRolledBackRuntimeProbe = async (
  runtime: Client,
  probe: LocalDatabaseRestoreTarget['runtimeProbe'],
  failurePrefix: string,
): Promise<void> => {
  await runtime.query('begin')
  try {
    const before = await runtime.query(probe.readText)
    if (before.rowCount !== probe.expectedRows) {
      throw new Error(`${failurePrefix} returned an unexpected read result.`)
    }
    await runtime.query(probe.writeText)
    const after = await runtime.query(probe.readText)
    if (after.rowCount !== probe.expectedRows) {
      throw new Error(`${failurePrefix} changed the persistent probe result.`)
    }
    await runtime.query('rollback')
  } catch (error) {
    await runtime.query('rollback').catch(() => undefined)
    throw error
  }
}

export const runLocalDatabaseBackupRestore = async (
  config: LocalDatabaseConfig,
  target: LocalDatabaseRestoreTarget,
  inspectRestored?: (restored: Client) => void | Promise<void>,
): Promise<DatabaseRestoreEvidence> => {
  assertLocalDatabaseRestoreTarget(config, target)
  const installationId = config.installationId
  if (!installationId) {
    throw new Error('Local database installation identity is required.')
  }
  const admin = await connect(
    buildDatabaseUrl(config, config.admin),
    `dosvit-${target.check}-admin`,
  )
  const scratchName = quoteIdentifier(target.scratchDatabase)
  let scratchCreated = false
  try {
    await assertInstallationOwnedSource(
      admin,
      installationId,
      target.source.database,
    )
    if (await databaseExists(admin, target.scratchDatabase)) {
      throw new Error(
        'Invocation-owned scratch database already exists; refusing to delete or reuse it.',
      )
    }
    const dump = await runComposeTool('postgres', [
      'pg_dump',
      '--username',
      config.admin.user,
      '--format=custom',
      '--no-owner',
      '--dbname',
      target.source.database,
    ])
    if (dump.byteLength < 1_000) {
      throw new Error('The database backup artifact is unexpectedly small.')
    }

    await admin.query(
      `create database ${scratchName} owner ${quoteIdentifier(target.source.owner)} template template0 encoding 'UTF8'`,
    )
    scratchCreated = true
    await admin.query(
      `comment on database ${scratchName} is ${escapeLiteral(localDatabaseRestoreInvocationMarker(installationId, target.invocationId))}`,
    )
    await runComposeTool(
      'postgres',
      [
        'pg_restore',
        '--username',
        config.admin.user,
        '--dbname',
        target.scratchDatabase,
        '--no-owner',
        '--role',
        target.source.owner,
        '--exit-on-error',
      ],
      dump,
    )

    const source = await connect(
      buildDatabaseUrl(config, {
        ...config.admin,
        database: target.source.database,
      }),
      `dosvit-${target.check}-source`,
    )
    const restored = await connect(
      buildDatabaseUrl(config, {
        ...config.admin,
        database: target.scratchDatabase,
      }),
      `dosvit-${target.check}-restored`,
    )
    try {
      const [sourceFingerprint, restoredFingerprint] = await Promise.all([
        fingerprintDatabaseContent(source),
        fingerprintDatabaseContent(restored),
      ])
      if (!isDeepStrictEqual(sourceFingerprint, restoredFingerprint)) {
        const differingSections = (
          Object.keys(sourceFingerprint) as Array<
            keyof typeof sourceFingerprint
          >
        ).filter(
          (section) =>
            !isDeepStrictEqual(
              sourceFingerprint[section],
              restoredFingerprint[section],
            ),
        )
        throw new Error(
          `Restored database schema, migration ledger, or table contents diverged (${differingSections.join(', ')}).`,
        )
      }
      if (
        sourceFingerprint.migrations.length !== target.expectedMigrationCount
      ) {
        throw new Error(
          `Backup source is not at the expected migration tail (${sourceFingerprint.migrations.length}/${target.expectedMigrationCount}).`,
        )
      }
      await inspectRestored?.(restored)

      const runtime = await connect(
        buildDatabaseUrl(config, {
          ...target.source,
          database: target.scratchDatabase,
        }),
        `dosvit-${target.check}-runtime`,
      )
      try {
        await runRolledBackRuntimeProbe(
          runtime,
          target.runtimeProbe,
          'Restored database runtime role',
        )
      } finally {
        await runtime.end()
      }
      const postProbeFingerprint = await fingerprintDatabaseContent(restored)
      if (!isDeepStrictEqual(restoredFingerprint, postProbeFingerprint)) {
        throw new Error(
          'Restored database runtime write probe was not fully rolled back.',
        )
      }

      const rowCount = sourceFingerprint.tables.reduce(
        (sum, table) => sum + Number.parseInt(table.rows, 10),
        0,
      )
      return {
        backupBytes: dump.byteLength,
        backupSha256: createHash('sha256').update(dump).digest('hex'),
        check: target.check,
        migrationCount: sourceFingerprint.migrations.length,
        rowCount,
        sourceDatabase: target.source.database,
        tableCount: sourceFingerprint.tables.length,
      }
    } finally {
      await Promise.all([source.end(), restored.end()])
    }
  } finally {
    try {
      if (scratchCreated) {
        await dropInvocationOwnedScratchDatabase(admin, target, installationId)
      }
    } finally {
      await admin.end()
    }
  }
}

export const assertLocalMunicipalityDatabaseMoveTarget = (
  config: LocalDatabaseConfig,
  target: LocalMunicipalityDatabaseMoveTarget,
): void => {
  const sourceAllowed =
    config.testTenants.some((identity) =>
      sameIdentity(identity, target.source),
    ) ||
    (target.source.database.startsWith('dosvit_test_registration_') &&
      target.source.owner === `${target.source.database}_owner` &&
      target.source.user === `${target.source.database}_app`)
  const freezeAgeMs = Date.now() - target.writeFreezeConfirmedAt.getTime()
  if (
    !loopbackHosts.has(config.host.toLowerCase()) ||
    !loopbackHosts.has(target.destination.host.toLowerCase()) ||
    !sourceAllowed ||
    target.sourceClusterKey !== 'local-primary' ||
    target.destination.clusterKey !== 'local-relocation' ||
    target.destination.port === config.port ||
    target.destination.admin.database !== config.admin.database ||
    target.destination.admin.user !== config.admin.user ||
    target.destination.admin.owner !== config.admin.owner ||
    target.destination.runtimePassword.length < 16 ||
    target.destination.runtimePassword === target.source.password ||
    !target.writeFreezeEvidenceId.trim() ||
    target.writeFreezeEvidenceId.length > 200 ||
    freezeAgeMs < 0 ||
    freezeAgeMs > 15 * 60 * 1_000
  ) {
    throw new Error(
      'Database move proof is restricted to a recent frozen fictional source and the isolated local relocation cluster.',
    )
  }
  if (
    !Number.isSafeInteger(target.expectedMigrationCount) ||
    target.expectedMigrationCount < 1 ||
    !Number.isSafeInteger(target.fleetSize) ||
    target.fleetSize < 1 ||
    !Number.isSafeInteger(target.maxEstimatedFleetDurationMs) ||
    target.maxEstimatedFleetDurationMs < 1 ||
    !Number.isSafeInteger(target.runtimeProbe.expectedRows) ||
    target.runtimeProbe.expectedRows < 1
  ) {
    throw new Error('Database move proof received an invalid expected count.')
  }
}

/**
 * Copies one fictional municipality to the isolated second local PostgreSQL
 * cluster. It validates an exact logical fingerprint and credential isolation,
 * but deliberately does not change the platform route; the guarded route
 * relocation commits that separate cutover step.
 */
export const moveLocalMunicipalityDatabase = async (
  config: LocalDatabaseConfig,
  target: LocalMunicipalityDatabaseMoveTarget,
): Promise<LocalMunicipalityDatabaseMoveEvidence> => {
  assertLocalMunicipalityDatabaseMoveTarget(config, target)
  const startedAt = performance.now()
  const destinationAdminUrl = connectionStringAt(
    target.destination.host,
    target.destination.port,
    target.destination.admin,
  )
  const destinationAdmin = await connect(
    destinationAdminUrl,
    'dosvit-local-database-move-destination-admin',
  )
  const databaseName = quoteIdentifier(target.source.database)
  const ownerName = quoteIdentifier(target.source.owner)
  const runtimeName = quoteIdentifier(target.source.user)

  try {
    const existing = await destinationAdmin.query<{
      readonly databaseExists: boolean
      readonly ownerExists: boolean
      readonly runtimeExists: boolean
    }>({
      text: `
        select
          exists(select from pg_database where datname = $1) as "databaseExists",
          exists(select from pg_roles where rolname = $2) as "ownerExists",
          exists(select from pg_roles where rolname = $3) as "runtimeExists"
      `,
      values: [target.source.database, target.source.owner, target.source.user],
    })
    if (
      existing.rows[0]?.databaseExists ||
      existing.rows[0]?.ownerExists ||
      existing.rows[0]?.runtimeExists
    ) {
      throw new Error(
        'The isolated relocation target must be empty before copying.',
      )
    }

    await destinationAdmin.query(
      `create role ${ownerName} with nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
    )
    await destinationAdmin.query(
      `create role ${runtimeName} with login password ${escapeLiteral(target.destination.runtimePassword)} noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
    )
    await destinationAdmin.query(
      `revoke connect on database ${quoteIdentifier(target.destination.admin.database)} from public`,
    )
    await destinationAdmin.query(
      `create database ${databaseName} owner ${ownerName} template template0 encoding 'UTF8'`,
    )
    await destinationAdmin.query(
      `revoke all on database ${databaseName} from public`,
    )
    await destinationAdmin.query(
      `grant connect on database ${databaseName} to ${runtimeName}`,
    )

    const dump = await runComposeTool('postgres', [
      'pg_dump',
      '--username',
      config.admin.user,
      '--format=custom',
      '--no-owner',
      '--dbname',
      target.source.database,
    ])
    const backupCompletedAt = new Date(
      Math.max(Date.now(), target.writeFreezeConfirmedAt.getTime() + 1),
    )
    if (dump.byteLength < 1_000) {
      throw new Error(
        'The database move backup artifact is unexpectedly small.',
      )
    }
    await runComposeTool(
      target.destination.composeService,
      [
        'pg_restore',
        '--username',
        target.destination.admin.user,
        '--dbname',
        target.source.database,
        '--no-owner',
        '--role',
        target.source.owner,
        '--exit-on-error',
      ],
      dump,
    )

    const source = await connect(
      buildDatabaseUrl(config, {
        ...config.admin,
        database: target.source.database,
      }),
      'dosvit-local-database-move-source',
    )
    const destinationDatabaseUrl = connectionStringAt(
      target.destination.host,
      target.destination.port,
      { ...target.destination.admin, database: target.source.database },
    )
    const destination = await connect(
      destinationDatabaseUrl,
      'dosvit-local-database-move-destination',
    )
    try {
      await destination.query(`alter schema public owner to ${ownerName}`)
      await destination.query('revoke all on schema public from public')
      await destination.query(
        `revoke create on schema public from ${runtimeName}`,
      )
      await destination.query(`grant usage on schema public to ${runtimeName}`)
      await destination.query(
        `grant select, insert, update, delete on all tables in schema public to ${runtimeName}`,
      )
      await destination.query(
        `grant usage, select on all sequences in schema public to ${runtimeName}`,
      )
      await destination.query(
        `alter default privileges for role ${ownerName} in schema public grant select, insert, update, delete on tables to ${runtimeName}`,
      )
      await destination.query(
        `alter default privileges for role ${ownerName} in schema public grant usage, select on sequences to ${runtimeName}`,
      )

      const [sourceFingerprint, destinationFingerprint] = await Promise.all([
        fingerprintDatabaseContent(source),
        fingerprintDatabaseContent(destination),
      ])
      if (!isDeepStrictEqual(sourceFingerprint, destinationFingerprint)) {
        throw new Error(
          'Moved municipality schema, migration ledger, or table contents diverged.',
        )
      }
      if (
        sourceFingerprint.migrations.length !== target.expectedMigrationCount
      ) {
        throw new Error(
          `Database move source is not at the expected migration tail (${sourceFingerprint.migrations.length}/${target.expectedMigrationCount}).`,
        )
      }

      const targetRuntimeUrl = connectionStringAt(
        target.destination.host,
        target.destination.port,
        {
          ...target.source,
          password: target.destination.runtimePassword,
        },
      )
      const runtime = await connect(
        targetRuntimeUrl,
        'dosvit-local-database-move-runtime',
      )
      try {
        await runRolledBackRuntimeProbe(
          runtime,
          target.runtimeProbe,
          'Moved municipality runtime role',
        )
      } finally {
        await runtime.end()
      }
      const postProbeFingerprint = await fingerprintDatabaseContent(destination)
      if (!isDeepStrictEqual(destinationFingerprint, postProbeFingerprint)) {
        throw new Error(
          'Moved municipality runtime write probe was not fully rolled back.',
        )
      }

      await Promise.all([
        assertConnectionRejected(
          buildDatabaseUrl(config, {
            ...target.source,
            password: target.destination.runtimePassword,
          }),
          'dosvit-local-database-move-target-on-source-denial',
        ),
        assertConnectionRejected(
          connectionStringAt(
            target.destination.host,
            target.destination.port,
            target.source,
          ),
          'dosvit-local-database-move-source-on-target-denial',
        ),
        assertConnectionRejected(
          connectionStringAt(target.destination.host, target.destination.port, {
            ...target.source,
            database: target.destination.admin.database,
            password: target.destination.runtimePassword,
          }),
          'dosvit-local-database-move-target-admin-denial',
        ),
      ])

      const destinationVerifiedAt = new Date(
        Math.max(Date.now(), backupCompletedAt.getTime() + 1),
      )
      const copyDurationMs = Math.max(
        1,
        Math.ceil(performance.now() - startedAt),
      )
      const estimatedSequentialFleetDurationMs =
        copyDurationMs * target.fleetSize
      if (
        estimatedSequentialFleetDurationMs > target.maxEstimatedFleetDurationMs
      ) {
        throw new Error(
          'The measured local database move exceeds the declared fleet window.',
        )
      }
      const rowCount = sourceFingerprint.tables.reduce(
        (sum, table) => sum + Number.parseInt(table.rows, 10),
        0,
      )
      return {
        backupBytes: dump.byteLength,
        backupCompletedAt: backupCompletedAt.toISOString(),
        backupSha256: createHash('sha256').update(dump).digest('hex'),
        copyDurationMs,
        destinationClusterKey: target.destination.clusterKey,
        destinationFingerprintSha256: databaseFingerprintSha256(
          destinationFingerprint,
        ),
        destinationVerifiedAt: destinationVerifiedAt.toISOString(),
        estimatedSequentialFleetDurationMs,
        migrationCount: sourceFingerprint.migrations.length,
        rowCount,
        sourceClusterKey: target.sourceClusterKey,
        sourceFingerprintSha256: databaseFingerprintSha256(sourceFingerprint),
        tableCount: sourceFingerprint.tables.length,
        writeFreezeConfirmedAt: target.writeFreezeConfirmedAt.toISOString(),
        writeFreezeEvidenceId: target.writeFreezeEvidenceId,
      }
    } finally {
      await Promise.all([source.end(), destination.end()])
    }
  } finally {
    await destinationAdmin.end()
  }
}
