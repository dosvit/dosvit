import { describe, expect, it } from 'vitest'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { assertSafeLocalDatabaseTopology } from './provision-local-databases'

describe('local database topology', () => {
  it('uses the Compose-compatible Logto database defaults', () => {
    const config = loadLocalDatabaseConfig({})

    expect(config.logto).toEqual({
      database: 'dosvit_logto',
      user: 'dosvit_logto',
      password: 'dosvit_logto_local',
    })
    expect(() => assertSafeLocalDatabaseTopology(config)).not.toThrow()
  })

  it('maps the dedicated Logto environment variables', () => {
    const config = loadLocalDatabaseConfig({
      DOSVIT_LOGTO_DATABASE: 'identity_test_database',
      DOSVIT_LOGTO_DATABASE_USER: 'identity_test_owner',
      DOSVIT_LOGTO_DATABASE_PASSWORD: 'identity-secret-123',
    })

    expect(config.logto).toEqual({
      database: 'identity_test_database',
      user: 'identity_test_owner',
      password: 'identity-secret-123',
    })
  })

  it('accepts only an explicit unpredictable local installation identity', () => {
    expect(loadLocalDatabaseConfig({}).installationId).toBeNull()
    expect(
      loadLocalDatabaseConfig({
        DOSVIT_LOCAL_INSTALLATION_ID: '10000000-0000-4000-8000-000000000001',
      }).installationId,
    ).toBe('10000000-0000-4000-8000-000000000001')
    expect(() =>
      loadLocalDatabaseConfig({
        DOSVIT_LOCAL_INSTALLATION_ID: '00000000-0000-0000-0000-000000000000',
      }),
    ).toThrow()
  })

  it('leaves loopback connections unencrypted and hosted ones verified', () => {
    const loopback = loadLocalDatabaseConfig({})
    expect(loopback.sslMode).toBe('disable')
    expect(buildDatabaseUrl(loopback, loopback.platform)).toBe(
      'postgresql://dosvit_platform:dosvit_platform_local@127.0.0.1:54329/dosvit_platform',
    )

    const hosted = loadLocalDatabaseConfig({
      DOSVIT_POSTGRES_HOST: 'ep-preview.example.test',
      DOSVIT_POSTGRES_PORT: '5432',
      DOSVIT_POSTGRES_SSLMODE: 'verify-full',
    })
    expect(buildDatabaseUrl(hosted, hosted.platform)).toBe(
      'postgresql://dosvit_platform:dosvit_platform_local@ep-preview.example.test:5432/dosvit_platform?sslmode=verify-full',
    )
  })

  it('refuses a TLS mode that would skip certificate verification', () => {
    expect(() =>
      loadLocalDatabaseConfig({ DOSVIT_POSTGRES_SSLMODE: 'require' }),
    ).toThrow()
    expect(() =>
      loadLocalDatabaseConfig({ DOSVIT_POSTGRES_SSLMODE: 'no-verify' }),
    ).toThrow()
  })

  it('rejects Logto database and role collisions', () => {
    const config = loadLocalDatabaseConfig({})

    expect(() =>
      assertSafeLocalDatabaseTopology({
        ...config,
        logto: {
          ...config.logto,
          database: config.platform.database,
        },
      }),
    ).toThrow(/database .*Logto.*platform/)

    expect(() =>
      assertSafeLocalDatabaseTopology({
        ...config,
        logto: {
          ...config.logto,
          user: config.testTenants[0].owner,
        },
      }),
    ).toThrow(/service role .*Logto login owner.*test tenant 1 owner/)

    expect(() =>
      assertSafeLocalDatabaseTopology({
        ...config,
        logto: {
          ...config.logto,
          user: config.admin.user,
        },
      }),
    ).toThrow(/must not reuse the admin role/)
  })

  it('continues to reject shared product owner and runtime roles', () => {
    const config = loadLocalDatabaseConfig({})

    expect(() =>
      assertSafeLocalDatabaseTopology({
        ...config,
        platform: {
          ...config.platform,
          owner: config.platform.user,
        },
      }),
    ).toThrow(/service role/)
  })
})
