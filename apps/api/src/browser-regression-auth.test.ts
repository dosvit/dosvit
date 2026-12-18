import {
  dosvitAdminApiScopes,
  dosvitManagerApiScopes,
  dosvitMemberApiScopes,
  dosvitPlatformOperatorApiScopes,
} from '@dosvit/auth-logto/access-policy'
import { describe, expect, it } from 'vitest'

import { loadBrowserRegressionRuntime } from './browser-regression-auth'

const environment = {
  DOSVIT_BROWSER_REGRESSION: 'true',
  DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN:
    'manager-browser-token-000000000000000000000001',
  DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN:
    'member-browser-token-0000000000000000000000002',
  DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN:
    'admin-browser-token-00000000000000000000000003',
  DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN:
    'platform-browser-token-000000000000000000000004',
  DOSVIT_BROWSER_REGRESSION_NOW: '2026-08-31T09:00:00.000Z',
  DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES: JSON.stringify([
    {
      hostname: 'theme-sirius.dosvit.localhost',
      sourceHostname: 'test.dosvit.localhost',
      theme: 'sirius',
    },
  ]),
} as const

describe('browser-regression authentication boundary', () => {
  it('stays disabled unless the exact opt-in flag is present', () => {
    expect(loadBrowserRegressionRuntime({})).toBeNull()
    expect(
      loadBrowserRegressionRuntime({
        ...environment,
        DOSVIT_BROWSER_REGRESSION: 'false',
      }),
    ).toBeNull()
    expect(() =>
      loadBrowserRegressionRuntime({
        ...environment,
        DOSVIT_BROWSER_REGRESSION: 'TRUE',
      }),
    ).toThrow(/must be either/u)
  })

  it('cannot be activated in production', () => {
    expect(() =>
      loadBrowserRegressionRuntime({ ...environment, NODE_ENV: 'production' }),
    ).toThrow(/forbidden in production/u)
  })

  it('requires every per-run role token to be distinct and a fixed exact clock', () => {
    expect(() =>
      loadBrowserRegressionRuntime({
        ...environment,
        DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN:
          environment.DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN,
      }),
    ).toThrow(/must be distinct/u)
    expect(() =>
      loadBrowserRegressionRuntime({
        ...environment,
        DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN:
          environment.DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN,
      }),
    ).toThrow(/must be distinct/u)
    expect(() =>
      loadBrowserRegressionRuntime({
        ...environment,
        DOSVIT_BROWSER_REGRESSION_NOW: '2026-08-31',
      }),
    ).toThrow(/exact ISO-8601 UTC timestamp/u)
    expect(() =>
      loadBrowserRegressionRuntime({
        ...environment,
        DOSVIT_BROWSER_REGRESSION_PRESENTATION_ALIASES: '',
      }),
    ).toThrow(/PRESENTATION_ALIASES is required/u)
  })

  it('grants exactly the configured least-privilege role scopes', async () => {
    const runtime = loadBrowserRegressionRuntime(environment)
    if (!runtime) throw new Error('Browser-regression runtime was not loaded.')
    const workflowRequest = new Request('http://localhost/rpc', {
      headers: {
        authorization: `Bearer ${environment.DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN}`,
      },
    })
    expect(runtime.now(workflowRequest).toISOString()).toBe(
      environment.DOSVIT_BROWSER_REGRESSION_NOW,
    )

    const beforeAnonymousClock = Date.now()
    const anonymousClock = runtime.now(new Request('http://localhost/rpc'))
    const afterAnonymousClock = Date.now()
    expect(anonymousClock.getTime()).toBeGreaterThanOrEqual(
      beforeAnonymousClock,
    )
    expect(anonymousClock.getTime()).toBeLessThanOrEqual(afterAnonymousClock)
    expect([...runtime.presentationAliases.values()]).toEqual([
      {
        hostname: 'theme-sirius.dosvit.localhost',
        sourceHostname: 'test.dosvit.localhost',
        theme: 'sirius',
      },
    ])

    const roleCases = [
      {
        token: environment.DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN,
        subject: 'browser-regression-member',
        scopes: dosvitMemberApiScopes,
      },
      {
        token: environment.DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN,
        subject: 'browser-regression-manager',
        scopes: dosvitManagerApiScopes,
      },
      {
        token: environment.DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN,
        subject: 'browser-regression-admin',
        scopes: dosvitAdminApiScopes,
      },
      {
        token: environment.DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN,
        subject: 'browser-regression-platform-operator',
        scopes: dosvitPlatformOperatorApiScopes,
      },
    ] as const

    for (const roleCase of roleCases) {
      await expect(
        runtime.verifier.verify(roleCase.token, 'org_fixture'),
      ).resolves.toEqual({
        subject: roleCase.subject,
        organizationId: 'org_fixture',
        scopes: [...roleCase.scopes],
      })
    }
    await expect(
      runtime.verifier.verify('unknown-browser-token', 'org_fixture'),
    ).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
  })
})
