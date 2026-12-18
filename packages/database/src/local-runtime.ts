import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'

import { z } from 'zod'

import {
  buildDatabaseUrl,
  type LocalDatabaseConfig,
  loadLocalDatabaseConfig,
} from './local-database-config'
import {
  createMunicipalityDatabaseRuntime,
  type DatabaseOperationObserver,
  type MunicipalityDatabaseRuntime,
  type TenantDatabaseRoute,
} from './runtime'

export type LocalMunicipalityDatabaseRuntimeOptions = {
  readonly applicationName: string
  readonly config?: LocalDatabaseConfig
  readonly environment?: Readonly<Record<string, string | undefined>>
  readonly readTextFile?: ((path: string) => string) | undefined
  readonly maxCachedTenantPools?: number
  readonly onPoolError?: (
    error: Error,
    route: TenantDatabaseRoute | null,
  ) => void
  readonly observer?: DatabaseOperationObserver
}

const postgresIdentifierPattern = /^[a-z][a-z0-9_]{0,62}$/u

const additionalCredentialSchema = z.strictObject({
  clusterKey: z.literal('local-primary'),
  databaseName: z.string().regex(postgresIdentifierPattern),
  databaseRole: z.string().regex(postgresIdentifierPattern),
  password: z.string().min(16).max(1_024),
})

const additionalCredentialsDocumentSchema = z.strictObject({
  version: z.literal(1),
  databases: z.array(additionalCredentialSchema).min(1).max(10_000),
})

export type LocalTenantDatabaseCredential = z.infer<
  typeof additionalCredentialSchema
>

export const loadAdditionalLocalTenantDatabaseCredentials = (
  environment: Readonly<Record<string, string | undefined>>,
  readTextFile: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): readonly LocalTenantDatabaseCredential[] => {
  const path = environment.DOSVIT_LOCAL_TENANT_DATABASE_CREDENTIALS_FILE?.trim()
  if (!path) return []
  if (!isAbsolute(path)) {
    throw new Error(
      'DOSVIT_LOCAL_TENANT_DATABASE_CREDENTIALS_FILE must be absolute.',
    )
  }

  let document: unknown
  try {
    document = JSON.parse(readTextFile(path)) as unknown
  } catch {
    throw new Error(
      'DOSVIT_LOCAL_TENANT_DATABASE_CREDENTIALS_FILE must contain readable JSON.',
    )
  }

  const parsed = additionalCredentialsDocumentSchema.parse(document)
  const routes = new Set<string>()
  for (const credential of parsed.databases) {
    const route = [
      credential.clusterKey,
      credential.databaseName,
      credential.databaseRole,
    ].join('\u0000')
    if (routes.has(route)) {
      throw new Error(
        `Duplicate local tenant credential for ${credential.clusterKey}/${credential.databaseName}/${credential.databaseRole}.`,
      )
    }
    routes.add(route)
  }
  return parsed.databases
}

const routeKey = (input: {
  readonly clusterKey: string
  readonly databaseName: string
  readonly databaseRole: string
}): string =>
  [input.clusterKey, input.databaseName, input.databaseRole].join('\u0000')

/**
 * Local-only runtime wiring for the repeatable fictional fleet and explicitly
 * registered local rehearsal databases. Production resolves the same trusted
 * routes through its stricter TLS-backed secret provider.
 */
export const createLocalMunicipalityDatabaseRuntime = (
  options: LocalMunicipalityDatabaseRuntimeOptions,
): MunicipalityDatabaseRuntime => {
  const config = options.config ?? loadLocalDatabaseConfig()
  const tenantCredentials = new Map<string, { readonly password: string }>()
  for (const tenant of config.testTenants) {
    tenantCredentials.set(
      routeKey({
        clusterKey: 'local-primary',
        databaseName: tenant.database,
        databaseRole: tenant.user,
      }),
      tenant,
    )
  }
  for (const credential of loadAdditionalLocalTenantDatabaseCredentials(
    options.environment ?? process.env,
    options.readTextFile,
  )) {
    const key = routeKey(credential)
    if (tenantCredentials.has(key)) {
      throw new Error(
        `Duplicate local tenant credential for ${credential.clusterKey}/${credential.databaseName}/${credential.databaseRole}.`,
      )
    }
    tenantCredentials.set(key, credential)
  }

  return createMunicipalityDatabaseRuntime({
    platform: {
      connectionString: buildDatabaseUrl(config, config.platform),
      application_name: `${options.applicationName}-platform`,
      max: 4,
    },
    maxCachedTenantPools: options.maxCachedTenantPools ?? 8,
    resolveTenantConnection: (route) => {
      const tenant = tenantCredentials.get(routeKey(route))
      if (!tenant) {
        throw new Error(
          `No local tenant credential is configured for municipality ${route.municipalityId}`,
        )
      }

      return {
        host: config.host,
        port: config.port,
        password: tenant.password,
        /*
         * Tenant pools are assembled field by field rather than from a URL,
         * so the connection-string `sslmode` never reaches them; the same
         * setting has to be restated here or a hosted fleet would encrypt its
         * platform connection and leave every tenant connection in the clear.
         */
        ...(config.sslMode === 'disable'
          ? {}
          : { ssl: { rejectUnauthorized: true } }),
        connectionTimeoutMillis: 5_000,
      }
    },
    ...(options.onPoolError
      ? { onPoolError: options.onPoolError }
      : {
          onPoolError: (error: Error, route: TenantDatabaseRoute | null) => {
            console.error(
              route
                ? `Tenant database pool failed for ${route.municipalityId}`
                : 'Platform database pool failed',
              error,
            )
          },
        }),
    ...(options.observer ? { observer: options.observer } : {}),
  })
}
