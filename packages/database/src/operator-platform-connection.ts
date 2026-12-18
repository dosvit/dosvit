import type { ClientConfig } from 'pg'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'

/**
 * Operator reports use the explicit platform URL when one is supplied and
 * otherwise reuse the guarded local database configuration. The URL is never
 * included in report output.
 */
export const loadOperatorPlatformClientConfig = (
  environment: Record<string, string | undefined> = process.env,
  applicationName = 'dosvit-operator-report',
): ClientConfig => {
  const explicitUrl = environment.DOSVIT_PLATFORM_DATABASE_URL?.trim()
  let connectionString = explicitUrl
  if (!connectionString) {
    const local = loadLocalDatabaseConfig(environment)
    connectionString = buildDatabaseUrl(local, local.platform)
  }

  return {
    connectionString,
    application_name: applicationName,
    connectionTimeoutMillis: 5_000,
  }
}
