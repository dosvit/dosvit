import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'

import type { PoolConfig } from 'pg'
import { z } from 'zod'

import {
  createMunicipalityDatabaseRuntime,
  type DatabaseOperationObserver,
  type MunicipalityDatabaseRuntime,
  type TenantDatabaseRoute,
  type TenantServerConnection,
} from './runtime'

const postgresIdentifierPattern = /^[a-z][a-z0-9_]{0,62}$/u
const clusterKeyPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u

const environmentSchema = z.object({
  DOSVIT_PLATFORM_DATABASE_URL: z.string().trim().min(1),
  DOSVIT_TENANT_DATABASE_CREDENTIALS_FILE: z.string().trim().min(1),
  DOSVIT_TENANT_DATABASE_MAX_CACHED_POOLS: z.coerce
    .number()
    .int()
    .min(1)
    .max(256)
    .default(16),
})

const tenantCredentialSchema = z.strictObject({
  clusterKey: z.string().regex(clusterKeyPattern),
  databaseName: z.string().regex(postgresIdentifierPattern),
  databaseRole: z.string().regex(postgresIdentifierPattern),
  host: z.string().trim().min(1).max(255),
  port: z.number().int().min(1).max(65_535).default(5432),
  password: z.string().min(1).max(4_096),
  tls: z.strictObject({
    rejectUnauthorized: z.literal(true),
    caFile: z.string().trim().min(1).optional(),
  }),
})

const tenantCredentialsDocumentSchema = z.strictObject({
  version: z.literal(1),
  databases: z.array(tenantCredentialSchema).min(1).max(10_000),
})

type ReadTextFile = (path: string) => string

export type ProductionDatabaseConfig = {
  readonly platform: PoolConfig
  readonly maxCachedTenantPools: number
  readonly tenantConnections: ReadonlyMap<string, TenantServerConnection>
}

const routeKey = (
  route: Pick<
    TenantDatabaseRoute,
    'clusterKey' | 'databaseName' | 'databaseRole'
  >,
): string =>
  [route.clusterKey, route.databaseName, route.databaseRole].join('\u0000')

export const assertProductionPostgresUrl = (
  rawValue: string,
  settingName: string,
): string => {
  let url: URL
  try {
    url = new URL(rawValue)
  } catch {
    throw new Error(`${settingName} must be an absolute PostgreSQL URL.`)
  }

  const databaseName = decodeURIComponent(url.pathname.replace(/^\//u, ''))
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !url.password ||
    !postgresIdentifierPattern.test(databaseName) ||
    url.hash
  ) {
    throw new Error(
      `${settingName} must include PostgreSQL credentials, host, and a safe database name.`,
    )
  }
  if (url.searchParams.get('sslmode') !== 'verify-full') {
    throw new Error(`${settingName} must set sslmode=verify-full.`)
  }

  return url.toString()
}

const parseCredentialsDocument = (
  serialized: string,
  settingName: string,
): z.output<typeof tenantCredentialsDocumentSchema> => {
  let value: unknown
  try {
    value = JSON.parse(serialized)
  } catch {
    throw new Error(`${settingName} must contain valid JSON.`)
  }

  return tenantCredentialsDocumentSchema.parse(value)
}

export const loadProductionDatabaseConfig = (
  environment: Readonly<Record<string, string | undefined>>,
  readTextFile: ReadTextFile = (path) => readFileSync(path, 'utf8'),
  applicationName = 'dosvit-runtime',
): ProductionDatabaseConfig => {
  const parsed = environmentSchema.parse(environment)
  if (!isAbsolute(parsed.DOSVIT_TENANT_DATABASE_CREDENTIALS_FILE)) {
    throw new Error(
      'DOSVIT_TENANT_DATABASE_CREDENTIALS_FILE must be an absolute path.',
    )
  }

  const document = parseCredentialsDocument(
    readTextFile(parsed.DOSVIT_TENANT_DATABASE_CREDENTIALS_FILE),
    'DOSVIT_TENANT_DATABASE_CREDENTIALS_FILE',
  )
  const tenantConnections = new Map<string, TenantServerConnection>()

  for (const credential of document.databases) {
    const key = routeKey(credential)
    if (tenantConnections.has(key)) {
      throw new Error(
        `Duplicate tenant database credential for ${credential.clusterKey}/${credential.databaseName}/${credential.databaseRole}.`,
      )
    }

    const caFile = credential.tls.caFile
    if (caFile && !isAbsolute(caFile)) {
      throw new Error(
        `Tenant database CA file for ${credential.clusterKey}/${credential.databaseName} must be absolute.`,
      )
    }
    const ssl: NonNullable<PoolConfig['ssl']> = {
      rejectUnauthorized: true,
      ...(caFile ? { ca: readTextFile(caFile) } : {}),
    }

    tenantConnections.set(key, {
      host: credential.host,
      port: credential.port,
      password: credential.password,
      ssl,
      connectionTimeoutMillis: 5_000,
    })
  }

  return {
    platform: {
      connectionString: assertProductionPostgresUrl(
        parsed.DOSVIT_PLATFORM_DATABASE_URL,
        'DOSVIT_PLATFORM_DATABASE_URL',
      ),
      application_name: `${applicationName}-platform`,
      max: 4,
      connectionTimeoutMillis: 5_000,
    },
    maxCachedTenantPools: parsed.DOSVIT_TENANT_DATABASE_MAX_CACHED_POOLS,
    tenantConnections,
  }
}

export const createProductionMunicipalityDatabaseRuntime = (options: {
  readonly applicationName: string
  readonly environment?: Readonly<Record<string, string | undefined>>
  readonly readTextFile?: ReadTextFile
  readonly onPoolError?: (
    error: Error,
    route: TenantDatabaseRoute | null,
  ) => void
  readonly observer?: DatabaseOperationObserver
}): MunicipalityDatabaseRuntime => {
  const config = loadProductionDatabaseConfig(
    options.environment ?? process.env,
    options.readTextFile,
    options.applicationName,
  )

  return createMunicipalityDatabaseRuntime({
    platform: config.platform,
    maxCachedTenantPools: config.maxCachedTenantPools,
    resolveTenantConnection: (route) => {
      const connection = config.tenantConnections.get(routeKey(route))
      if (!connection) {
        throw new Error(
          `No production tenant credential is configured for municipality ${route.municipalityId}.`,
        )
      }
      return connection
    },
    onPoolError:
      options.onPoolError ??
      ((error, route) => {
        console.error(
          route
            ? `Tenant database pool failed for ${route.municipalityId}`
            : 'Platform database pool failed',
          error,
        )
      }),
    ...(options.observer ? { observer: options.observer } : {}),
  })
}
