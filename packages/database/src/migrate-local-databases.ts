import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Client, type ClientConfig, escapeIdentifier } from 'pg'

import {
  buildDatabaseUrl,
  type LocalDatabaseConfig,
} from './local-database-config'
import { platformMigrationsFolder } from './migration-paths'

type DatabaseTarget = LocalDatabaseConfig['platform']
const migrationLockNamespace = 1_297_303_766

const migrateDatabase = async (
  config: LocalDatabaseConfig,
  target: DatabaseTarget,
  migrationsFolder: string,
): Promise<void> => {
  const clientConfig = {
    connectionString: buildDatabaseUrl(config, {
      ...config.admin,
      database: target.database,
    }),
    application_name: 'dosvit-local-migrator',
    connectionTimeoutMillis: 5_000,
  } satisfies ClientConfig
  const client = new Client(clientConfig)
  await client.connect()

  try {
    await client.query("set statement_timeout = '30s'")
    await client.query({
      text: 'select pg_advisory_lock($1::integer, hashtext($2))',
      values: [migrationLockNamespace, target.database],
    })
    await client.query('set statement_timeout = 0')
    await client.query(`set role ${escapeIdentifier(target.owner)}`)
    await migrate(drizzle({ client, casing: 'snake_case' }), {
      migrationsFolder,
      migrationsSchema: 'drizzle',
      migrationsTable: '__drizzle_migrations',
    })
    await client.query(
      `revoke all on all tables in schema public from ${escapeIdentifier(target.user)}`,
    )
    await client.query(
      `grant select, insert, update, delete on all tables in schema public to ${escapeIdentifier(target.user)}`,
    )
    await client.query(
      `revoke all on all sequences in schema public from ${escapeIdentifier(target.user)}`,
    )
    await client.query(
      `grant usage, select on all sequences in schema public to ${escapeIdentifier(target.user)}`,
    )
    await client.query(
      `alter default privileges for role ${escapeIdentifier(target.owner)} in schema public revoke all on tables from ${escapeIdentifier(target.user)}`,
    )
    await client.query(
      `alter default privileges for role ${escapeIdentifier(target.owner)} in schema public grant select, insert, update, delete on tables to ${escapeIdentifier(target.user)}`,
    )
    await client.query(
      `alter default privileges for role ${escapeIdentifier(target.owner)} in schema public revoke all on sequences from ${escapeIdentifier(target.user)}`,
    )
    await client.query(
      `alter default privileges for role ${escapeIdentifier(target.owner)} in schema public grant usage, select on sequences to ${escapeIdentifier(target.user)}`,
    )
  } finally {
    await client.end()
  }
}

export const migratePlatformDatabase = async (
  config: LocalDatabaseConfig,
): Promise<void> => {
  await migrateDatabase(config, config.platform, platformMigrationsFolder)
}
