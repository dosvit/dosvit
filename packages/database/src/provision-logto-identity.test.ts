import { describe, expect, it } from 'vitest'

import {
  identityApplyConfirmation,
  identityProvisioningFailure,
  loadIdentityCliConfig,
  parseIdentityArguments,
} from './provision-logto-identity'

const environment = {
  DOSVIT_PLATFORM_DATABASE_URL:
    'postgresql://operator:private-db-password@db.example.test/dosvit_platform?sslmode=verify-full',
  DOSVIT_LOGTO_ENDPOINT: 'https://identity.example.test',
  DOSVIT_LOGTO_API_RESOURCE: 'https://api.example.test',
  DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID: 'management-client',
  DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET: 'private-client-secret',
  DOSVIT_LOGTO_PUBLIC_APPLICATION_ID: 'public-app',
  DOSVIT_LOGTO_ADMIN_APPLICATION_ID: 'admin-app',
  DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS: 'https://city.example.test/auth/callback',
  DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS: 'https://city.example.test/',
  DOSVIT_LOGTO_ADMIN_REDIRECT_URIS:
    'https://admin.example.test/oauth2/callback',
  DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS:
    'https://admin.example.test/oauth2/sign_in',
  DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'system-org',
  DOSVIT_IDENTITY_MUNICIPALITY_IDS:
    '10000000-0000-4000-8000-000000000001,10000000-0000-4000-8000-000000000002',
}

describe('production identity CLI boundary', () => {
  it('defaults to dry-run and requires exact apply confirmation', () => {
    expect(parseIdentityArguments([])).toEqual({ mode: 'dry-run' })
    expect(
      parseIdentityArguments([
        '--apply',
        '--confirm',
        identityApplyConfirmation,
      ]),
    ).toEqual({ mode: 'apply' })
    expect(() => parseIdentityArguments(['--apply'])).toThrow(/confirmation/)
    expect(() =>
      parseIdentityArguments(['--confirm', identityApplyConfirmation]),
    ).toThrow(/Dry-run/)
  })

  it('strictly parses configured application IDs and URI allowlists', () => {
    const config = loadIdentityCliConfig(environment, 'dry-run')
    expect(config.identity.controlPlane).toMatchObject({
      publicApplication: { id: 'public-app' },
      adminApplication: { id: 'admin-app' },
      systemOrganizationId: 'system-org',
    })
    expect(config.municipalityIds).toEqual([
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000002',
    ])
    expect(() =>
      loadIdentityCliConfig(
        {
          ...environment,
          DOSVIT_IDENTITY_MUNICIPALITY_IDS:
            '10000000-0000-4000-8000-000000000001,10000000-0000-4000-8000-000000000001',
        },
        'dry-run',
      ),
    ).toThrow(/unique comma-separated UUID list/u)
    expect(() =>
      loadIdentityCliConfig(
        { ...environment, DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS: 'not-a-url' },
        'dry-run',
      ),
    ).toThrow()
    expect(() =>
      loadIdentityCliConfig(
        {
          ...environment,
          DOSVIT_PLATFORM_DATABASE_URL: 'postgresql://localhost/local',
        },
        'dry-run',
      ),
    ).toThrow()
  })

  it('emits code-only failures without secrets or error text', () => {
    const failure = identityProvisioningFailure(
      new Error(`private-client-secret private-db-password`),
      'apply',
    )
    const serialized = JSON.stringify(failure)
    expect(failure).toEqual({
      status: 'failed',
      mode: 'apply',
      code: 'IDENTITY_RECONCILIATION_FAILED',
    })
    expect(serialized).not.toContain('private-client-secret')
    expect(serialized).not.toContain('private-db-password')
  })
})
