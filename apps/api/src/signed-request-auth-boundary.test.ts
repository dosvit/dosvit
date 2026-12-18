import {
  createLogtoOrganizationTokenVerifier,
  type LogtoOrganizationTokenVerifier,
} from '@dosvit/auth-logto'
import { createLogtoAdminIdTokenVerifier } from '@dosvit/auth-logto/admin-id-token'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'

import { type RequestTokenVerifiers, resolveRequestActor } from './request-auth'

const issuer = 'https://identity.dosvit.test/oidc'
const organizationAudience = 'https://api.dosvit.test'
const adminAudience = 'admin-oauth2-proxy'
const municipalityA = 'org_municipality_a'
const municipalityB = 'org_municipality_b'
const systemOrganizationId = 'org_dosvit_system'

let signOrganizationToken: (
  organizationId: string,
  scopes?: string,
) => Promise<string>
let signAdminToken: (organizationRoles: readonly string[]) => Promise<string>
let organizationVerifier: LogtoOrganizationTokenVerifier
let verifiers: RequestTokenVerifiers

const requestWithBearer = (token: string) =>
  new Request('http://api.test/rpc', {
    headers: { authorization: `Bearer ${token}` },
  })

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const publicJwk = await exportJWK(publicKey)
  publicJwk.alg = 'RS256'
  publicJwk.kid = 'signed-request-boundary-key'
  const getKey = createLocalJWKSet({ keys: [publicJwk] })

  organizationVerifier = createLogtoOrganizationTokenVerifier({
    issuer,
    audience: organizationAudience,
    getKey,
  })
  const adminVerifier = createLogtoAdminIdTokenVerifier({
    issuer,
    audience: adminAudience,
    getKey,
  })
  verifiers = {
    organizationToken: {
      audience: organizationAudience,
      verifier: organizationVerifier,
    },
    adminIdToken: {
      audience: adminAudience,
      systemOrganizationId,
      verifier: adminVerifier,
    },
  }

  signOrganizationToken = async (
    organizationId,
    scopes = 'municipality-profile:read municipality-profile:write',
  ) =>
    new SignJWT({ organization_id: organizationId, scope: scopes })
      .setProtectedHeader({ alg: 'RS256', kid: 'signed-request-boundary-key' })
      .setIssuer(issuer)
      .setAudience(organizationAudience)
      .setSubject('user_public_manager')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey)

  signAdminToken = async (organizationRoles) =>
    new SignJWT({ organization_roles: organizationRoles })
      .setProtectedHeader({ alg: 'RS256', kid: 'signed-request-boundary-key' })
      .setIssuer(issuer)
      .setAudience(adminAudience)
      .setSubject('user_admin')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey)
})

describe('signed request authentication boundaries', () => {
  it('keeps municipality manager and admin grants specific to their signed organization', async () => {
    const request = requestWithBearer(
      await signAdminToken([
        `${municipalityA}:manager`,
        `${municipalityB}:admin`,
      ]),
    )

    const manager = await resolveRequestActor(request, municipalityA, verifiers)
    expect(manager).toMatchObject({
      authorizationKind: 'municipality',
      organizationId: municipalityA,
      scopes: expect.arrayContaining(['municipality-profile:write']),
    })
    expect(manager?.scopes).not.toContain('members:manage')

    const admin = await resolveRequestActor(request, municipalityB, verifiers)
    expect(admin).toMatchObject({
      authorizationKind: 'municipality',
      organizationId: municipalityB,
      scopes: expect.arrayContaining([
        'municipality-profile:write',
        'members:manage',
      ]),
    })

    const unrelated = await resolveRequestActor(
      request,
      'org_municipality_c',
      verifiers,
    )
    expect(unrelated).toMatchObject({
      authorizationKind: 'municipality',
      scopes: [],
    })
  })

  it('grants signed system-organization operators platform access across municipalities only', async () => {
    const platformRequest = requestWithBearer(
      await signAdminToken([`${systemOrganizationId}:platform-operator`]),
    )

    for (const municipalityId of [municipalityA, municipalityB]) {
      await expect(
        resolveRequestActor(platformRequest, municipalityId, verifiers),
      ).resolves.toMatchObject({
        authorizationKind: 'platform',
        organizationId: municipalityId,
        scopes: expect.arrayContaining(['platform:operate', 'members:manage']),
      })
    }

    const wrongOrganizationRequest = requestWithBearer(
      await signAdminToken([`${municipalityA}:platform-operator`]),
    )
    await expect(
      resolveRequestActor(wrongOrganizationRequest, municipalityA, verifiers),
    ).resolves.toMatchObject({
      authorizationKind: 'municipality',
      scopes: [],
    })
  })

  it('preserves the signed public organization-token flow', async () => {
    const token = await signOrganizationToken(municipalityA)

    await expect(
      resolveRequestActor(requestWithBearer(token), municipalityA, verifiers),
    ).resolves.toEqual({
      tokenKind: 'organization-access-token',
      authorizationKind: 'municipality',
      subject: 'user_public_manager',
      organizationId: municipalityA,
      scopes: ['municipality-profile:read', 'municipality-profile:write'],
    })

    await expect(
      resolveRequestActor(requestWithBearer(token), municipalityB, verifiers),
    ).rejects.toMatchObject({ code: 'WRONG_ORGANIZATION' })
  })
})
