import { describe, expect, it } from 'vitest'

import {
  assertProductionPostgresUrl,
  loadProductionDatabaseConfig,
} from './production-runtime'

const platformUrl =
  'postgresql://platform:platform-secret@postgres.example.test/dosvit_platform?sslmode=verify-full'
const credentialsPath = '/run/secrets/dosvit/tenant-databases.json'

const environment = {
  DOSVIT_PLATFORM_DATABASE_URL: platformUrl,
  DOSVIT_TENANT_DATABASE_CREDENTIALS_FILE: credentialsPath,
  DOSVIT_TENANT_DATABASE_MAX_CACHED_POOLS: '24',
}

const credentialDocument = (databases: unknown[]): string =>
  JSON.stringify({ version: 1, databases })

const tenantCredential = {
  clusterKey: 'production-primary',
  databaseName: 'dosvit_veselka',
  databaseRole: 'dosvit_veselka',
  host: 'postgres.example.test',
  port: 5432,
  password: 'tenant-secret',
  tls: { rejectUnauthorized: true },
}

describe('production municipality database configuration', () => {
  it('parses a strict TLS tenant credential inventory once at startup', () => {
    const config = loadProductionDatabaseConfig(
      environment,
      (path) => {
        expect(path).toBe(credentialsPath)
        return credentialDocument([tenantCredential])
      },
      'dosvit-api',
    )

    expect(config.platform).toMatchObject({
      connectionString: platformUrl,
      application_name: 'dosvit-api-platform',
    })
    expect(config.maxCachedTenantPools).toBe(24)
    expect(
      config.tenantConnections.get(
        'production-primary\u0000dosvit_veselka\u0000dosvit_veselka',
      ),
    ).toMatchObject({
      host: 'postgres.example.test',
      port: 5432,
      password: 'tenant-secret',
      ssl: { rejectUnauthorized: true },
    })
  })

  it('rejects duplicate route credentials before opening a pool', () => {
    expect(() =>
      loadProductionDatabaseConfig(environment, () =>
        credentialDocument([tenantCredential, tenantCredential]),
      ),
    ).toThrow(/Duplicate tenant database credential/u)
  })

  it('requires verified TLS for platform and migration URLs', () => {
    expect(() =>
      assertProductionPostgresUrl(
        'postgresql://platform:secret@postgres.example.test/dosvit_platform?sslmode=require',
        'DATABASE_URL',
      ),
    ).toThrow(/sslmode=verify-full/u)
  })

  it('rejects undeclared fields in the credential document', () => {
    expect(() =>
      loadProductionDatabaseConfig(environment, () =>
        credentialDocument([{ ...tenantCredential, municipality: 'veselka' }]),
      ),
    ).toThrow()
  })
})
