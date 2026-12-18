import { describe, expect, it } from 'vitest'

import {
  assertLocalMunicipalityDatabaseMoveTarget,
  type LocalMunicipalityDatabaseMoveTarget,
} from './database-backup-restore'
import { loadLocalDatabaseConfig } from './local-database-config'
import { tenantRuntimeRestoreWriteProbe } from './verify-local-backup-restore'

const config = loadLocalDatabaseConfig()

const target = (): LocalMunicipalityDatabaseMoveTarget => ({
  destination: {
    admin: config.admin,
    clusterKey: 'local-relocation',
    composeService: 'postgres-relocation',
    host: '127.0.0.1',
    port: config.port + 1,
    runtimePassword: 'distinct-relocation-runtime-password',
  },
  expectedMigrationCount: 52,
  fleetSize: 88,
  maxEstimatedFleetDurationMs: 4 * 60 * 60 * 1_000,
  runtimeProbe: {
    expectedRows: 1,
    readText: 'select municipality_id from dosvit_tenant_identity',
    writeText: tenantRuntimeRestoreWriteProbe,
  },
  source: config.testTenant,
  sourceClusterKey: 'local-primary',
  writeFreezeConfirmedAt: new Date(),
  writeFreezeEvidenceId: 'fictional-local-freeze',
})

describe('local municipality database move guard', () => {
  it('allows only an isolated second-cluster move of a fictional source', () => {
    expect(() =>
      assertLocalMunicipalityDatabaseMoveTarget(config, target()),
    ).not.toThrow()
  })

  it('rejects a shared port, credential reuse, non-test source, and stale freeze', () => {
    expect(() =>
      assertLocalMunicipalityDatabaseMoveTarget(config, {
        ...target(),
        destination: { ...target().destination, port: config.port },
      }),
    ).toThrow('isolated local relocation cluster')
    expect(() =>
      assertLocalMunicipalityDatabaseMoveTarget(config, {
        ...target(),
        destination: {
          ...target().destination,
          runtimePassword: config.testTenant.password,
        },
      }),
    ).toThrow('isolated local relocation cluster')
    expect(() =>
      assertLocalMunicipalityDatabaseMoveTarget(config, {
        ...target(),
        source: { ...config.testTenant, database: 'dosvit_real_hromada' },
      }),
    ).toThrow('isolated local relocation cluster')
    expect(() =>
      assertLocalMunicipalityDatabaseMoveTarget(config, {
        ...target(),
        writeFreezeConfirmedAt: new Date(Date.now() - 16 * 60 * 1_000),
      }),
    ).toThrow('isolated local relocation cluster')
  })
})
