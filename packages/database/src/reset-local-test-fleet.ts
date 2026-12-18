import { Client, escapeIdentifier } from 'pg'

import {
  buildDatabaseUrl,
  type LocalDatabaseConfig,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { assertTestMunicipalitySeedTarget } from './seed-test-municipality'
import { testMunicipalities } from './test-municipality-fleet'

const fleetLockNamespace = 1_164_217_406
const tenantLockNamespace = 1_297_303_766

const resetTenantDatabase = async (
  config: LocalDatabaseConfig,
  target: LocalDatabaseConfig['testTenant'],
): Promise<void> => {
  const client = new Client({
    connectionString: buildDatabaseUrl(config, {
      ...config.admin,
      database: target.database,
    }),
    application_name: 'dosvit-local-test-fleet-reset',
    connectionTimeoutMillis: 5_000,
  })
  await client.connect()

  try {
    await client.query("set statement_timeout = '30s'")
    await client.query({
      text: 'select pg_advisory_lock($1::integer, hashtext($2))',
      values: [tenantLockNamespace, target.database],
    })
    await client.query('set statement_timeout = 0')
    await client.query(`set role ${escapeIdentifier(target.owner)}`)
    await client.query('drop schema if exists drizzle cascade')
    await client.query('drop schema if exists public cascade')
    await client.query(
      `create schema public authorization ${escapeIdentifier(target.owner)}`,
    )
    await client.query('revoke all on schema public from public')
    await client.query(
      `revoke all on schema public from ${escapeIdentifier(target.user)}`,
    )
    await client.query(
      `grant usage on schema public to ${escapeIdentifier(target.user)}`,
    )
  } finally {
    await client.end()
  }
}

export const resetLocalTestTenantDatabases = async (
  config: LocalDatabaseConfig,
): Promise<void> => {
  assertTestMunicipalitySeedTarget(config)
  const platform = new Client({
    connectionString: buildDatabaseUrl(config, config.platform),
    application_name: 'dosvit-local-test-fleet-reset',
    connectionTimeoutMillis: 5_000,
  })
  await platform.connect()

  try {
    await platform.query("set statement_timeout = '30s'")
    await platform.query({
      text: 'select pg_advisory_lock($1::integer, hashtext($2))',
      values: [fleetLockNamespace, 'dosvit:tenant-migration-fleet'],
    })
    await platform.query('set statement_timeout = 0')
    await platform.query({
      text: `
        delete from tenant_migration_ledger
        where municipality_id = any($1::uuid[])
      `,
      values: [testMunicipalities.map((fixture) => fixture.id)],
    })
    await platform.query({
      text: `
        update tenant_databases
        set status = 'provisioning', updated_at = $2
        where municipality_id = any($1::uuid[])
      `,
      values: [
        testMunicipalities.map((fixture) => fixture.id),
        testMunicipalities[0].seededAt,
      ],
    })

    for (const target of config.testTenants) {
      await resetTenantDatabase(config, target)
    }
  } finally {
    await platform.end()
  }
}

if (import.meta.main) {
  const config = loadLocalDatabaseConfig()
  await resetLocalTestTenantDatabases(config)
  console.info(
    `Reset ${config.testTenants.length} fictional tenant databases to empty`,
  )
}
