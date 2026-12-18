import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Client } from 'pg'

import { platformMigrationsFolder } from '../packages/database/src/migration-paths'
import { assertProductionPostgresUrl } from '../packages/database/src/production-runtime'

const lockNamespace = 1_297_303_766
const lockName = 'dosvit:platform-migrations'
const databaseUrl = assertProductionPostgresUrl(
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: Compose injects this one-shot release-job setting outside Turbo.
  process.env.DOSVIT_PLATFORM_DATABASE_URL ?? '',
  'DOSVIT_PLATFORM_DATABASE_URL',
)
const client = new Client({
  connectionString: databaseUrl,
  application_name: 'dosvit-compose-platform-migration',
  connectionTimeoutMillis: 5_000,
})

try {
  await client.connect()
  await client.query("set statement_timeout = '30s'")
  await client.query({
    text: 'select pg_advisory_lock($1::integer, hashtext($2))',
    values: [lockNamespace, lockName],
  })
  await client.query('set statement_timeout = 0')
  await migrate(drizzle({ client, casing: 'snake_case' }), {
    migrationsFolder: platformMigrationsFolder,
    migrationsSchema: 'drizzle',
    migrationsTable: '__drizzle_migrations',
  })
  console.info(JSON.stringify({ status: 'succeeded', operation: lockName }))
} catch (error) {
  console.error(
    JSON.stringify({
      status: 'failed',
      operation: lockName,
      error: String(error),
    }),
  )
  process.exitCode = 1
} finally {
  await client.end().catch(() => undefined)
}
