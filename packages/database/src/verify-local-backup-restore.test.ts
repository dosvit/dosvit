import { describe, expect, it } from 'vitest'

import { assertLocalDatabaseRestoreTarget } from './database-backup-restore'
import { loadLocalDatabaseConfig } from './local-database-config'
import {
  assertLocalBackupRestoreTarget,
  assertLocalPlatformBackupRestoreTarget,
  localMunicipalityRestoreTarget,
} from './verify-local-backup-restore'

describe('local backup/restore safety guard', () => {
  const invocationId = '10000000-0000-4000-8000-000000000001'
  const config = loadLocalDatabaseConfig({
    DOSVIT_LOCAL_INSTALLATION_ID: '20000000-0000-4000-8000-000000000002',
  })

  it('accepts only the dedicated local fictional target', () => {
    expect(() => assertLocalBackupRestoreTarget(config)).not.toThrow()
    expect(() => assertLocalPlatformBackupRestoreTarget(config)).not.toThrow()
    expect(() =>
      assertLocalBackupRestoreTarget(
        { ...config, host: 'postgres.example.test' },
        invocationId,
      ),
    ).toThrow(/installation-owned loopback source/u)
  })

  it('rejects missing installation identity, scratch drift, and non-test source names', () => {
    expect(() =>
      assertLocalBackupRestoreTarget(
        { ...config, installationId: null },
        invocationId,
      ),
    ).toThrow(/installation-owned loopback source/u)
    const target = localMunicipalityRestoreTarget(config, invocationId)
    expect(() =>
      assertLocalDatabaseRestoreTarget(config, {
        ...target,
        scratchDatabase: 'dosvit_test_restore_fixed',
      }),
    ).toThrow(/invocation-owned scratch database/u)
    expect(() =>
      assertLocalBackupRestoreTarget({
        ...config,
        testTenant: {
          ...config.testTenant,
          database: 'municipality_production',
        },
      }),
    ).toThrow(/installation-owned loopback source/u)
    expect(() =>
      assertLocalPlatformBackupRestoreTarget({
        ...config,
        platform: {
          ...config.platform,
          database: 'municipality_production',
        },
      }),
    ).toThrow(/installation-owned loopback source/u)
  })

  it('rejects unsafe role identifiers before invoking PostgreSQL tools', () => {
    expect(() =>
      assertLocalBackupRestoreTarget({
        ...config,
        testTenant: {
          ...config.testTenant,
          owner: 'unsafe-owner',
        },
      }),
    ).toThrow(/unsafe database role/u)
  })
})
