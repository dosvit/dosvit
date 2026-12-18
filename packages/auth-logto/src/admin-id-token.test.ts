import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'

import {
  createLogtoAdminIdTokenVerifier,
  maxLogtoOrganizationRoleLength,
  maxLogtoOrganizationRoles,
} from './admin-id-token'
import type { LogtoTokenError } from './organization-token'

const issuer = 'https://identity.dosvit.test/oidc'
const audience = 'admin_oauth2_proxy'
const municipalityOrganizationId = 'org_test_hromada'
const systemOrganizationId = 'org_dosvit_system'

let signToken: (
  claims?: Record<string, unknown>,
  options?: {
    readonly audience?: string | string[]
    readonly issuer?: string
    readonly expiresIn?: string
  },
) => Promise<string>
let verifier: ReturnType<typeof createLogtoAdminIdTokenVerifier>

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const publicJwk = await exportJWK(publicKey)
  publicJwk.alg = 'RS256'
  publicJwk.kid = 'dosvit-admin-test-key'

  verifier = createLogtoAdminIdTokenVerifier({
    issuer,
    audience,
    getKey: createLocalJWKSet({ keys: [publicJwk] }),
  })
  signToken = async (claims = {}, options = {}): Promise<string> =>
    new SignJWT({
      organization_roles: [
        `${municipalityOrganizationId}:manager`,
        `${systemOrganizationId}:platform-operator`,
      ],
      ...claims,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'dosvit-admin-test-key' })
      .setIssuer(options.issuer ?? issuer)
      .setAudience(options.audience ?? audience)
      .setSubject('user_test_admin')
      .setIssuedAt()
      .setExpirationTime(options.expiresIn ?? '5m')
      .sign(privateKey)
})

describe('Logto admin ID-token verifier', () => {
  it('returns bounded canonical organization role grants', async () => {
    const token = await signToken({
      organization_roles: [
        `${municipalityOrganizationId}:manager`,
        `${municipalityOrganizationId}:unknown-role`,
        `${systemOrganizationId}:platform-operator`,
        `${municipalityOrganizationId}:manager`,
      ],
    })

    await expect(verifier.verify(token)).resolves.toEqual({
      subject: 'user_test_admin',
      organizationRoles: [
        { organizationId: municipalityOrganizationId, role: 'manager' },
        { organizationId: systemOrganizationId, role: 'platform-operator' },
      ],
    })
  })

  it.each([
    [`${municipalityOrganizationId}`],
    [':manager'],
    [`${municipalityOrganizationId}:`],
    ['invalid organization:manager'],
    [`${municipalityOrganizationId}:manager:admin`],
  ])('rejects malformed organization role entries %j', async (roles) => {
    await expect(
      verifier.verify(await signToken({ organization_roles: roles })),
    ).rejects.toMatchObject({
      code: 'INVALID_TOKEN',
    } satisfies Partial<LogtoTokenError>)
  })

  it('rejects missing and oversized organization role claims', async () => {
    await expect(
      verifier.verify(await signToken({ organization_roles: undefined })),
    ).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
    await expect(
      verifier.verify(
        await signToken({
          organization_roles: Array.from(
            { length: maxLogtoOrganizationRoles + 1 },
            (_, index) => `org_${index}:member`,
          ),
        }),
      ),
    ).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
    await expect(
      verifier.verify(
        await signToken({
          organization_roles: [
            `${'o'.repeat(maxLogtoOrganizationRoleLength)}:admin`,
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
  })

  it('rejects access-token claim conflicts', async () => {
    await expect(
      verifier.verify(
        await signToken({ organization_id: municipalityOrganizationId }),
      ),
    ).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
  })

  it.each([
    { issuer: 'https://other-identity.test/oidc' },
    { audience: 'another-client' },
    { audience: [audience, 'another-client'] },
    { expiresIn: '-1s' },
  ])('rejects invalid OIDC verification options %#', async (options) => {
    await expect(
      verifier.verify(await signToken({}, options)),
    ).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
  })

  it('rejects a token signed by another key', async () => {
    const { privateKey } = await generateKeyPair('RS256')
    const token = await new SignJWT({
      organization_roles: [`${municipalityOrganizationId}:admin`],
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'dosvit-admin-test-key' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject('user_test_admin')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey)

    await expect(verifier.verify(token)).rejects.toMatchObject({
      code: 'INVALID_TOKEN',
    })
  })
})
