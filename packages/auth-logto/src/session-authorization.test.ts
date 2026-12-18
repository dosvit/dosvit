import { describe, expect, it, vi } from 'vitest'

import {
  createBearerAuthorizationHeaders,
  type LogtoSessionAuthorizationError,
  resolveLogtoSessionBearerToken,
} from './session-authorization'

const client = (organizations: readonly string[] = ['org_test']) => ({
  isAuthenticated: vi.fn(async () => true),
  getIdTokenClaims: vi.fn(async () => ({ organizations })),
  getAccessToken: vi.fn(async () => 'organization-token'),
})

describe('Logto session organization authorization', () => {
  it('omits authentication for anonymous proxy requests', () => {
    expect(createBearerAuthorizationHeaders(null)).toEqual({})
    expect(createBearerAuthorizationHeaders('organization-token')).toEqual({
      authorization: 'Bearer organization-token',
    })
  })

  it('returns no token for an anonymous session or municipality without an organization', async () => {
    const anonymous = client()
    anonymous.isAuthenticated.mockResolvedValue(false)
    await expect(
      resolveLogtoSessionBearerToken(anonymous, 'https://api.test', 'org_test'),
    ).resolves.toBeNull()
    await expect(
      resolveLogtoSessionBearerToken(client(), 'https://api.test', null),
    ).resolves.toBeNull()
  })

  it('requests a token for the municipality organization', async () => {
    const identity = client()
    await expect(
      resolveLogtoSessionBearerToken(identity, 'https://api.test', 'org_test'),
    ).resolves.toBe('organization-token')
    expect(identity.getAccessToken).toHaveBeenCalledWith(
      'https://api.test',
      'org_test',
    )
  })

  it('rejects a signed-in account outside the municipality organization', async () => {
    for (const systemOrganizationId of [null, 'org_system']) {
      await expect(
        resolveLogtoSessionBearerToken(
          client(['org_other']),
          'https://api.test',
          'org_test',
          systemOrganizationId,
        ),
      ).rejects.toMatchObject({
        code: 'WRONG_ORGANIZATION',
      } satisfies Partial<LogtoSessionAuthorizationError>)
    }
  })

  it('requests a system-organization token for a platform operator', async () => {
    const operator = client(['org_system'])
    await expect(
      resolveLogtoSessionBearerToken(
        operator,
        'https://api.test',
        'org_test',
        'org_system',
      ),
    ).resolves.toBe('organization-token')
    expect(operator.getAccessToken).toHaveBeenCalledWith(
      'https://api.test',
      'org_system',
    )

    // Membership in the municipality wins over the operator fallback.
    const resident = client(['org_system', 'org_test'])
    await resolveLogtoSessionBearerToken(
      resident,
      'https://api.test',
      'org_test',
      'org_system',
    )
    expect(resident.getAccessToken).toHaveBeenCalledWith(
      'https://api.test',
      'org_test',
    )
  })
})
