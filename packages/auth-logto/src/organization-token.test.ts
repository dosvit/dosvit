import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'

import {
  createLogtoOrganizationTokenVerifier,
  type LogtoTokenError,
  readBearerToken,
} from './organization-token'

const issuer = 'https://identity.dosvit.test/oidc'
const audience = 'https://api.dosvit.test'
const organizationId = 'org_test_hromada'

let signToken: (
  claims?: Record<string, unknown>,
  tokenAudience?: string,
  includeExpiration?: boolean,
) => Promise<string>
let verifier: ReturnType<typeof createLogtoOrganizationTokenVerifier>

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const publicJwk = await exportJWK(publicKey)
  publicJwk.alg = 'RS256'
  publicJwk.kid = 'dosvit-test-key'

  verifier = createLogtoOrganizationTokenVerifier({
    issuer,
    audience,
    getKey: createLocalJWKSet({ keys: [publicJwk] }),
  })
  signToken = async (
    claims = {},
    tokenAudience = audience,
    includeExpiration = true,
  ): Promise<string> => {
    const jwt = new SignJWT({
      organization_id: organizationId,
      scope: 'municipality-profile:read municipality-profile:write',
      ...claims,
    })
      .setProtectedHeader({
        alg: 'RS256',
        kid: 'dosvit-test-key',
      })
      .setIssuer(issuer)
      .setAudience(tokenAudience)
      .setSubject('user_test_admin')
      .setIssuedAt()

    if (includeExpiration) {
      jwt.setExpirationTime('5m')
    }

    return jwt.sign(privateKey)
  }
})

describe('Logto organization token verifier', () => {
  it('returns a municipality-scoped actor from a valid token', async () => {
    const token = await signToken({
      client_id: 'admin_web',
      roles: ['admin'],
    })

    await expect(verifier.verify(token, organizationId)).resolves.toEqual({
      subject: 'user_test_admin',
      organizationId,
      clientId: 'admin_web',
      scopes: ['municipality-profile:read', 'municipality-profile:write'],
    })
  })

  it('rejects a token scoped to another municipality', async () => {
    const token = await signToken()

    await expect(
      verifier.verify(token, 'org_other_hromada'),
    ).rejects.toMatchObject({
      code: 'WRONG_ORGANIZATION',
    } satisfies Partial<LogtoTokenError>)
  })

  it('rejects a token for another API resource', async () => {
    const token = await signToken({}, 'https://another-api.dosvit.test')

    await expect(verifier.verify(token, organizationId)).rejects.toMatchObject({
      code: 'INVALID_TOKEN',
    } satisfies Partial<LogtoTokenError>)
  })

  it('rejects a token without the organization claim', async () => {
    const token = await signToken({ organization_id: undefined })

    await expect(verifier.verify(token, organizationId)).rejects.toMatchObject({
      code: 'INVALID_TOKEN',
    } satisfies Partial<LogtoTokenError>)
  })

  it('rejects an admin ID-token claim shape', async () => {
    const token = await signToken({
      organization_roles: [`${organizationId}:admin`],
    })

    await expect(verifier.verify(token, organizationId)).rejects.toMatchObject({
      code: 'INVALID_TOKEN',
    })
  })

  it('rejects a token without an expiration claim', async () => {
    const token = await signToken({}, audience, false)

    await expect(verifier.verify(token, organizationId)).rejects.toMatchObject({
      code: 'INVALID_TOKEN',
    } satisfies Partial<LogtoTokenError>)
  })
})

describe('readBearerToken', () => {
  it('keeps a missing header anonymous', () => {
    expect(readBearerToken(null)).toBeNull()
  })

  it('extracts one exact Bearer token', () => {
    expect(readBearerToken('Bearer header.payload.signature')).toBe(
      'header.payload.signature',
    )
  })

  it('accepts the case-insensitive HTTP authentication scheme', () => {
    expect(readBearerToken('bearer header.payload.signature')).toBe(
      'header.payload.signature',
    )
  })

  it.each(['', 'Basic credentials', 'Bearer', 'Bearer first second'])(
    'rejects malformed authorization %j',
    (header) => {
      expect(() => readBearerToken(header)).toThrow(
        expect.objectContaining({
          code: 'MALFORMED_AUTHORIZATION',
        }),
      )
    },
  )
})
