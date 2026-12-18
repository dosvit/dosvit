import { fileURLToPath } from 'node:url'

import { Client, escapeIdentifier } from 'pg'

import {
  buildDatabaseUrl,
  type LocalDatabaseConfig,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { provisionLocalDatabases } from './provision-local-databases'

const bootstrapLockNamespace = 1_477_646_151
const safeIdentifierPattern = /^[a-z][a-z0-9_]{0,62}$/
const loopbackHosts = new Set(['127.0.0.1', '::1', '[::1]', 'localhost'])
const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))
const composePath = fileURLToPath(
  new URL('../../../infra/compose.yaml', import.meta.url),
)

const runCompose = async (arguments_: readonly string[]): Promise<void> => {
  const process = Bun.spawn(
    ['docker', 'compose', '-f', composePath, ...arguments_],
    {
      cwd: repositoryRoot,
      stdout: 'inherit',
      stderr: 'inherit',
    },
  )
  const exitCode = await process.exited
  if (exitCode !== 0) {
    throw new Error(
      `Docker Compose exited with code ${exitCode} during Logto bootstrap.`,
    )
  }
}

const assertSafeLocalTarget = (config: LocalDatabaseConfig): void => {
  if (!loopbackHosts.has(config.host)) {
    throw new Error(
      'Refusing to grant bootstrap privileges outside the local PostgreSQL host.',
    )
  }
  if (
    !safeIdentifierPattern.test(config.logto.database) ||
    !safeIdentifierPattern.test(config.logto.user)
  ) {
    throw new Error('Unsafe Logto database or role identifier.')
  }
}

const grantLogtoTenantRuntimePrivileges = async (
  config: LocalDatabaseConfig,
  baseTenantRoleName: string,
): Promise<void> => {
  const logtoDatabaseAdmin = new Client({
    connectionString: buildDatabaseUrl(config, {
      ...config.admin,
      database: config.logto.database,
    }),
    application_name: 'dosvit-local-logto-bootstrap',
    connectionTimeoutMillis: 5_000,
  })
  await logtoDatabaseAdmin.connect()

  try {
    await logtoDatabaseAdmin.query(
      `grant usage on schema public to ${escapeIdentifier(baseTenantRoleName)}`,
    )
  } finally {
    await logtoDatabaseAdmin.end()
  }
}

/**
 * Logto's pinned CLI creates its own non-login base role and two tenant login
 * roles. CREATEROLE is granted only while that one-shot CLI runs, then revoked
 * in a finally block before the long-lived service starts.
 */
export const bootstrapLocalLogtoService = async (): Promise<void> => {
  const config = loadLocalDatabaseConfig()
  assertSafeLocalTarget(config)
  await runCompose(['up', '-d', '--wait', 'postgres'])
  await provisionLocalDatabases(config)

  const admin = new Client({
    connectionString: buildDatabaseUrl(config, config.admin),
    application_name: 'dosvit-local-logto-bootstrap',
    connectionTimeoutMillis: 5_000,
  })
  await admin.connect()

  const logtoRole = escapeIdentifier(config.logto.user)
  const baseTenantRoleName = `logto_tenant_${config.logto.database}`
  if (!safeIdentifierPattern.test(baseTenantRoleName)) {
    throw new Error('Unsafe generated Logto tenant role identifier.')
  }
  const baseTenantRole = escapeIdentifier(baseTenantRoleName)
  const logtoDatabase = escapeIdentifier(config.logto.database)

  try {
    await admin.query("set statement_timeout = '30s'")
    await admin.query({
      text: 'select pg_advisory_lock($1::integer, hashtext($2))',
      values: [bootstrapLockNamespace, 'dosvit:local-logto-bootstrap'],
    })
    await admin.query('set statement_timeout = 0')

    // Recover safely if an earlier process died during the privilege window.
    await admin.query(`alter role ${logtoRole} nocreaterole`)
    await admin.query(`alter role ${logtoRole} createrole`)

    try {
      await runCompose([
        '--profile',
        'identity',
        'run',
        '--rm',
        '--no-deps',
        '--entrypoint',
        'npm',
        'logto',
        'run',
        'cli',
        'db',
        'seed',
        '--',
        '--swe',
      ])

      const baseRole = await admin.query<{ readonly exists: boolean }>({
        text: 'select exists(select 1 from pg_roles where rolname = $1) as exists',
        values: [baseTenantRoleName],
      })
      if (!baseRole.rows[0]?.exists) {
        throw new Error(
          'Logto seed completed without creating its tenant base role.',
        )
      }
      await admin.query(
        `grant connect on database ${logtoDatabase} to ${baseTenantRole}`,
      )
      await grantLogtoTenantRuntimePrivileges(config, baseTenantRoleName)
    } finally {
      await admin.query(`alter role ${logtoRole} nocreaterole`)
    }

    const posture = await admin.query<{
      readonly canCreateRole: boolean
    }>({
      text: `
        select rolcreaterole as "canCreateRole"
        from pg_roles
        where rolname = $1
      `,
      values: [config.logto.user],
    })
    if (posture.rows[0]?.canCreateRole !== false) {
      throw new Error('Logto bootstrap role retained CREATEROLE after seeding.')
    }
  } finally {
    await admin.end()
  }

  await runCompose([
    '--profile',
    'identity',
    'up',
    '-d',
    '--wait',
    '--force-recreate',
    '--no-deps',
    'logto',
  ])
}

if (import.meta.main) {
  await bootstrapLocalLogtoService()
  console.info(
    'Self-hosted Logto is healthy and its temporary seed privilege has been revoked',
  )
}
