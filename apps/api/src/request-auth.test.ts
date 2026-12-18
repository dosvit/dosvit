import {
  type LogtoOrganizationTokenVerifier,
  LogtoTokenError,
} from '@dosvit/auth-logto'
import type { LogtoAdminIdTokenVerifier } from '@dosvit/auth-logto/admin-id-token'
import { describe, expect, it, vi } from 'vitest'

import { type RequestTokenVerifiers, resolveRequestActor } from './request-auth'

const organizationAudience = 'https://api.dosvit.test'
const adminAudience = 'admin-oauth2-proxy'
const organizationId = 'org_test_hromada'
const systemOrganizationId = 'org_dosvit_system'

const tokenForAudience = (audience: string | readonly string[]): string => {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'none' })}.${encode({ aud: audience })}.signature`
}

const requestWithAudience = (audience: string | readonly string[]) =>
  new Request('http://api.test/rpc', {
    headers: { authorization: `Bearer ${tokenForAudience(audience)}` },
  })

const organizationVerifier: LogtoOrganizationTokenVerifier = {
  async verify() {
    return {
      subject: 'user_test_manager',
      organizationId,
      scopes: ['municipality-profile:write'],
      clientId: 'public-web',
    }
  },
}

const adminVerifier = (
  organizationRoles: readonly {
    readonly organizationId: string
    readonly role: 'member' | 'manager' | 'admin' | 'platform-operator'
  }[],
): LogtoAdminIdTokenVerifier => ({
  async verify() {
    return { subject: 'user_test_admin', organizationRoles }
  },
})

const verifiers = (
  admin: LogtoAdminIdTokenVerifier = adminVerifier([]),
): RequestTokenVerifiers => ({
  organizationToken: {
    audience: organizationAudience,
    systemOrganizationId,
    verifier: organizationVerifier,
  },
  adminIdToken: {
    audience: adminAudience,
    systemOrganizationId,
    verifier: admin,
  },
})

describe('resolveRequestActor', () => {
  it('keeps a request without credentials anonymous', async () => {
    const verify = vi.fn()

    await expect(
      resolveRequestActor(new Request('http://api.test/rpc'), organizationId, {
        organizationToken: {
          audience: organizationAudience,
          verifier: { verify },
        },
      }),
    ).resolves.toBeNull()
    expect(verify).not.toHaveBeenCalled()
  })

  it('preserves the municipality organization-token contract', async () => {
    await expect(
      resolveRequestActor(
        requestWithAudience(organizationAudience),
        organizationId,
        verifiers(),
      ),
    ).resolves.toEqual({
      tokenKind: 'organization-access-token',
      authorizationKind: 'municipality',
      subject: 'user_test_manager',
      organizationId,
      scopes: ['municipality-profile:write'],
    })
  })

  it('derives municipality admin scopes only from matching organization roles', async () => {
    const admin = adminVerifier([
      { organizationId, role: 'manager' },
      { organizationId: 'org_other_hromada', role: 'admin' },
    ])

    await expect(
      resolveRequestActor(
        requestWithAudience(adminAudience),
        organizationId,
        verifiers(admin),
      ),
    ).resolves.toMatchObject({
      tokenKind: 'admin-id-token',
      authorizationKind: 'municipality',
      organizationId,
      scopes: expect.arrayContaining([
        'municipality-profile:write',
        'staff-profile:self',
      ]),
    })

    const actor = await resolveRequestActor(
      requestWithAudience(adminAudience),
      organizationId,
      verifiers(admin),
    )
    expect(actor?.scopes).not.toContain('members:manage')
  })

  it('derives admin-only scopes from a matching municipality admin role', async () => {
    const actor = await resolveRequestActor(
      requestWithAudience(adminAudience),
      organizationId,
      verifiers(adminVerifier([{ organizationId, role: 'admin' }])),
    )

    expect(actor).toMatchObject({
      authorizationKind: 'municipality',
      scopes: expect.arrayContaining([
        'members:manage',
        'municipality-features:manage',
      ]),
    })
  })

  it('does not grant another municipality role or member role admin scopes', async () => {
    for (const roles of [
      [{ organizationId: 'org_other_hromada', role: 'admin' as const }],
      [{ organizationId, role: 'member' as const }],
    ]) {
      const actor = await resolveRequestActor(
        requestWithAudience(adminAudience),
        organizationId,
        verifiers(adminVerifier(roles)),
      )
      expect(actor?.authorizationKind).toBe('municipality')
      expect(actor?.scopes).not.toContain('staff-profile:self')
      expect(actor?.scopes).not.toContain('members:manage')
    }
  })

  it('grants platform access only for platform-operator in the system organization', async () => {
    const platformActor = await resolveRequestActor(
      requestWithAudience(adminAudience),
      organizationId,
      verifiers(
        adminVerifier([
          { organizationId: systemOrganizationId, role: 'platform-operator' },
        ]),
      ),
    )
    expect(platformActor).toMatchObject({
      authorizationKind: 'platform',
      organizationId,
      scopes: expect.arrayContaining(['platform:operate', 'members:manage']),
    })

    for (const roleOrganizationId of [organizationId, 'org_other']) {
      const actor = await resolveRequestActor(
        requestWithAudience(adminAudience),
        organizationId,
        verifiers(
          adminVerifier([
            {
              organizationId: roleOrganizationId,
              role: 'platform-operator',
            },
          ]),
        ),
      )
      expect(actor).toMatchObject({
        authorizationKind: 'municipality',
        scopes: [],
      })
    }
  })

  it('rejects wrong, missing, ambiguous, and equally configured audiences', async () => {
    await expect(
      resolveRequestActor(
        requestWithAudience('unknown-audience'),
        organizationId,
        verifiers(),
      ),
    ).rejects.toMatchObject({ code: 'UNRECOGNIZED_TOKEN' })
    await expect(
      resolveRequestActor(
        new Request('http://api.test/rpc', {
          headers: {
            authorization: `Bearer ${tokenForAudience([])}`,
          },
        }),
        organizationId,
        verifiers(),
      ),
    ).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
    await expect(
      resolveRequestActor(
        requestWithAudience([organizationAudience, adminAudience]),
        organizationId,
        verifiers(),
      ),
    ).rejects.toMatchObject({ code: 'AMBIGUOUS_TOKEN' })
    await expect(
      resolveRequestActor(
        requestWithAudience(organizationAudience),
        organizationId,
        {
          organizationToken: {
            audience: organizationAudience,
            verifier: organizationVerifier,
          },
          adminIdToken: {
            audience: organizationAudience,
            systemOrganizationId,
            verifier: adminVerifier([]),
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'AMBIGUOUS_TOKEN' })
  })

  it('grants platform authorization to a system-organization access token', async () => {
    const verify = vi.fn(async (_token: string, expected: string) => {
      if (expected !== systemOrganizationId) {
        throw new LogtoTokenError('WRONG_ORGANIZATION', 'other organization')
      }
      return {
        subject: 'user_test_operator',
        organizationId: systemOrganizationId,
        scopes: ['member-profile:self'],
        clientId: 'public-web',
      }
    })

    await expect(
      resolveRequestActor(
        requestWithAudience(organizationAudience),
        organizationId,
        {
          organizationToken: {
            audience: organizationAudience,
            systemOrganizationId,
            verifier: { verify },
          },
        },
      ),
    ).resolves.toEqual({
      tokenKind: 'organization-access-token',
      authorizationKind: 'platform',
      subject: 'user_test_operator',
      organizationId,
      scopes: ['member-profile:self'],
    })
    expect(verify).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      organizationId,
    )
    expect(verify).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      systemOrganizationId,
    )

    // Without a configured system organization the same token is refused.
    await expect(
      resolveRequestActor(
        requestWithAudience(organizationAudience),
        organizationId,
        {
          organizationToken: {
            audience: organizationAudience,
            verifier: { verify },
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'WRONG_ORGANIZATION' })
  })

  it('rejects a verifier result for another organization', async () => {
    const verifier: LogtoOrganizationTokenVerifier = {
      async verify() {
        return {
          subject: 'user_test_manager',
          organizationId: 'org_other_hromada',
          scopes: ['municipality-profile:write'],
        }
      },
    }

    await expect(
      resolveRequestActor(
        requestWithAudience(organizationAudience),
        organizationId,
        {
          organizationToken: { audience: organizationAudience, verifier },
        },
      ),
    ).rejects.toMatchObject({ code: 'WRONG_ORGANIZATION' })
  })

  it('propagates sanitized invalid-token classification from a verifier', async () => {
    const verifier: LogtoOrganizationTokenVerifier = {
      async verify() {
        throw new LogtoTokenError(
          'INVALID_TOKEN',
          'The access token is invalid.',
        )
      },
    }

    await expect(
      resolveRequestActor(
        requestWithAudience(organizationAudience),
        organizationId,
        {
          organizationToken: { audience: organizationAudience, verifier },
        },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
  })
})
