import { loadLogtoApiConfig } from '@dosvit/auth-logto/config'
import { describe, expect, it } from 'vitest'

import { createLogtoRequestTokenVerifiers } from './runtime'

describe('API Logto verifier runtime wiring', () => {
  it('keeps organization access-token and admin ID-token contracts distinct', () => {
    const config = loadLogtoApiConfig({
      DOSVIT_LOGTO_ENDPOINT: 'https://identity.dosvit.test',
      DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.test',
      DOSVIT_LOGTO_ADMIN_APPLICATION_ID: 'admin-oauth2-proxy',
      DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'org_dosvit_system',
    })

    const verifiers = createLogtoRequestTokenVerifiers(config)

    expect(verifiers.organizationToken.audience).toBe('https://api.dosvit.test')
    expect(verifiers.adminIdToken).toMatchObject({
      audience: 'admin-oauth2-proxy',
      systemOrganizationId: 'org_dosvit_system',
    })
    expect(verifiers.organizationToken.verifier).not.toBe(
      verifiers.adminIdToken.verifier,
    )
  })
})
