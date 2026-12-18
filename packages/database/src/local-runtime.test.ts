import { describe, expect, it } from 'vitest'
import { loadLocalDatabaseConfig } from './local-database-config'
import {
  createLocalMunicipalityDatabaseRuntime,
  loadAdditionalLocalTenantDatabaseCredentials,
} from './local-runtime'

const credentialsPath = '/private/tmp/dosvit-local-tenant-credentials.json'
const credential = {
  clusterKey: 'local-primary',
  databaseName: 'dosvit_imported_hromada',
  databaseRole: 'dosvit_imported_hromada_runtime',
  password: 'local-imported-hromada-password',
} as const
const document = JSON.stringify({
  version: 1,
  databases: [credential],
})

describe('additional local tenant database credentials', () => {
  it('is optional and accepts only a bounded local-primary document', () => {
    expect(
      loadAdditionalLocalTenantDatabaseCredentials({}, () => document),
    ).toEqual([])
    expect(
      loadAdditionalLocalTenantDatabaseCredentials(
        { DOSVIT_LOCAL_TENANT_DATABASE_CREDENTIALS_FILE: credentialsPath },
        () => document,
      ),
    ).toEqual([
      {
        clusterKey: 'local-primary',
        databaseName: 'dosvit_imported_hromada',
        databaseRole: 'dosvit_imported_hromada_runtime',
        password: 'local-imported-hromada-password',
      },
    ])
  })

  it('rejects relative files, malformed documents, and duplicate routes', () => {
    expect(() =>
      loadAdditionalLocalTenantDatabaseCredentials(
        { DOSVIT_LOCAL_TENANT_DATABASE_CREDENTIALS_FILE: 'credentials.json' },
        () => document,
      ),
    ).toThrow('must be absolute')
    expect(() =>
      loadAdditionalLocalTenantDatabaseCredentials(
        { DOSVIT_LOCAL_TENANT_DATABASE_CREDENTIALS_FILE: credentialsPath },
        () => '{',
      ),
    ).toThrow('must contain readable JSON')
    expect(() =>
      loadAdditionalLocalTenantDatabaseCredentials(
        { DOSVIT_LOCAL_TENANT_DATABASE_CREDENTIALS_FILE: credentialsPath },
        () =>
          JSON.stringify({
            version: 1,
            databases: [credential, credential],
          }),
      ),
    ).toThrow('Duplicate local tenant credential')
  })

  it('rejects an additional route that duplicates the fictional fleet', () => {
    const config = loadLocalDatabaseConfig()
    const fixture = config.testTenants[0]
    expect(() =>
      createLocalMunicipalityDatabaseRuntime({
        applicationName: 'duplicate-local-runtime-test',
        config,
        environment: {
          DOSVIT_LOCAL_TENANT_DATABASE_CREDENTIALS_FILE: credentialsPath,
        },
        readTextFile: () =>
          JSON.stringify({
            version: 1,
            databases: [
              {
                clusterKey: 'local-primary',
                databaseName: fixture.database,
                databaseRole: fixture.user,
                password: fixture.password,
              },
            ],
          }),
      }),
    ).toThrow('Duplicate local tenant credential')
  })
})
