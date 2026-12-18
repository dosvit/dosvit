import { randomUUID } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  loadLogtoApiConfig,
  loadLogtoManagementConfig,
  loadLogtoSecurityPolicyConfig,
  loadLogtoTestUserPasswords,
  loadOptionalLogtoApiConfig,
  loadOptionalLogtoManagementConfig,
} from './config'

describe('loadLogtoApiConfig', () => {
  it('derives the issuer and JWKS endpoint from one Logto endpoint', () => {
    expect(
      loadLogtoApiConfig({
        DOSVIT_LOGTO_ENDPOINT: 'http://127.0.0.1:3301/',
        DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.test',
        DOSVIT_LOGTO_ADMIN_APPLICATION_ID: 'admin-oauth2-proxy',
        DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'org_dosvit_system',
      }),
    ).toEqual({
      organizationTokenAudience: 'https://api.dosvit.test',
      adminIdTokenAudience: 'admin-oauth2-proxy',
      systemOrganizationId: 'org_dosvit_system',
      issuer: 'http://127.0.0.1:3301/oidc',
      jwksUrl: 'http://127.0.0.1:3301/oidc/jwks',
    })
  })

  it('rejects an incomplete resource-server configuration', () => {
    expect(() =>
      loadLogtoApiConfig({
        DOSVIT_LOGTO_ENDPOINT: 'http://127.0.0.1:3301',
      }),
    ).toThrow()
  })

  it('keeps an entirely unconfigured local API anonymous', () => {
    expect(loadOptionalLogtoApiConfig({})).toBeNull()
  })

  it('rejects a partially configured optional verifier', () => {
    expect(() =>
      loadOptionalLogtoApiConfig({
        DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.test',
      }),
    ).toThrow()
  })

  it('rejects missing or equal token audiences', () => {
    const complete = {
      DOSVIT_LOGTO_ENDPOINT: 'http://127.0.0.1:3301',
      DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.test',
      DOSVIT_LOGTO_ADMIN_APPLICATION_ID: 'admin-oauth2-proxy',
      DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'org_dosvit_system',
    }

    expect(() =>
      loadLogtoApiConfig({
        ...complete,
        DOSVIT_LOGTO_ADMIN_APPLICATION_ID: undefined,
      }),
    ).toThrow()
    expect(() =>
      loadLogtoApiConfig({
        ...complete,
        DOSVIT_LOGTO_ADMIN_APPLICATION_ID: complete.DOSVIT_LOGTO_API_RESOURCE,
      }),
    ).toThrow()
  })
})

describe('loadLogtoManagementConfig', () => {
  it('normalizes the endpoint and uses the self-hosted Management API indicator', () => {
    expect(
      loadLogtoManagementConfig({
        DOSVIT_LOGTO_ENDPOINT: 'http://127.0.0.1:3301/',
        DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.test',
        DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID: 'management-client',
        DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET: 'management-secret',
      }),
    ).toEqual({
      endpoint: 'http://127.0.0.1:3301',
      apiResourceIndicator: 'https://api.dosvit.test',
      managementApiIndicator: 'https://default.logto.app/api',
      clientId: 'management-client',
      clientSecret: 'management-secret',
    })
  })

  it('accepts an explicit Management API resource and rejects missing credentials', () => {
    expect(
      loadLogtoManagementConfig({
        DOSVIT_LOGTO_ENDPOINT: 'http://127.0.0.1:3301',
        DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.test',
        DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE: 'https://default.logto.app/api',
        DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID: 'management-client',
        DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET: 'management-secret',
      }).managementApiIndicator,
    ).toBe('https://default.logto.app/api')

    expect(() =>
      loadLogtoManagementConfig({
        DOSVIT_LOGTO_ENDPOINT: 'http://127.0.0.1:3301',
        DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.test',
      }),
    ).toThrow()
  })
})

describe('loadOptionalLogtoManagementConfig', () => {
  it('stays disabled when both server-only credentials are absent', () => {
    expect(
      loadOptionalLogtoManagementConfig({
        DOSVIT_LOGTO_ENDPOINT: 'https://identity.example.test',
        DOSVIT_LOGTO_API_RESOURCE: 'https://api.example.test',
      }),
    ).toBeNull()
  })

  it('fails a partial Management API opt-in', () => {
    expect(() =>
      loadOptionalLogtoManagementConfig({
        DOSVIT_LOGTO_ENDPOINT: 'https://identity.example.test',
        DOSVIT_LOGTO_API_RESOURCE: 'https://api.example.test',
        DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID: 'management-client',
      }),
    ).toThrow()
  })
})

describe('loadLogtoTestUserPasswords', () => {
  it('requires both local-only fictional account passwords', () => {
    const adminPassword = randomUUID()
    const citizenPassword = randomUUID()

    expect(
      loadLogtoTestUserPasswords({
        DOSVIT_TEST_HROMADA_ADMIN_PASSWORD: adminPassword,
        DOSVIT_TEST_HROMADA_CITIZEN_PASSWORD: citizenPassword,
      }),
    ).toEqual({
      testHromadaAdmin: adminPassword,
      testHromadaCitizen: citizenPassword,
    })

    expect(() =>
      loadLogtoTestUserPasswords({
        DOSVIT_TEST_HROMADA_ADMIN_PASSWORD: adminPassword,
      }),
    ).toThrow()
  })
})

describe('loadLogtoSecurityPolicyConfig', () => {
  it('keeps password recovery disabled until delivery is explicitly ready', () => {
    expect(loadLogtoSecurityPolicyConfig({})).toEqual({
      emailRecoveryEnabled: false,
    })
    expect(
      loadLogtoSecurityPolicyConfig({
        DOSVIT_LOGTO_EMAIL_RECOVERY_ENABLED: 'true',
      }),
    ).toEqual({ emailRecoveryEnabled: true })
  })

  it('rejects ambiguous recovery flags', () => {
    expect(() =>
      loadLogtoSecurityPolicyConfig({
        DOSVIT_LOGTO_EMAIL_RECOVERY_ENABLED: 'yes',
      }),
    ).toThrow()
  })
})
