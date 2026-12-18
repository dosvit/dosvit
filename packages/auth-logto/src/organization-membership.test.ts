import { describe, expect, it, vi } from 'vitest'

import {
  createOrganizationMembershipPort,
  type OrganizationInvitation,
  OrganizationInvitationAcceptanceError,
  type OrganizationMember,
  type OrganizationMembershipObserver,
  type OrganizationMembershipPort,
  observeOrganizationMembershipPort,
  organizationMembershipOperationNames,
  verifyOrganizationInvitationAcceptance,
} from './organization-membership'

type ManagementApiClient = Parameters<
  typeof createOrganizationMembershipPort
>[0]

const apiResult = <Data>(data: Data, status = 200) => ({
  data,
  response: new Response(status === 204 ? null : JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  }),
})

const createClient = () => {
  const get = vi.fn(async (path: string, request?: unknown) => {
    if (path === '/api/organizations/{id}/users') {
      return apiResult([
        {
          id: 'user_manager',
          username: 'manager',
          primaryEmail: 'manager@example.test',
          primaryPhone: null,
          name: 'Марія Менеджерка',
          avatar: null,
          customData: {},
          identities: {},
          lastSignInAt: null,
          createdAt: 1_767_225_600_000,
          updatedAt: 1_767_225_600_000,
          profile: {},
          applicationId: null,
          isSuspended: false,
          organizationRoles: [
            { id: 'role_manager', name: 'manager' },
            { id: 'role_external', name: 'external-role' },
          ],
        },
      ])
    }
    if (path === '/api/organization-invitations') {
      return apiResult([
        {
          tenantId: 'tenant',
          id: 'invitation_expected',
          inviterId: 'user_admin',
          invitee: 'new@example.test',
          acceptedUserId: null,
          organizationId: 'org_expected',
          status: 'Pending' as const,
          createdAt: 1_767_225_600_000,
          updatedAt: 1_767_225_600_000,
          expiresAt: 1_767_830_400_000,
          organizationRoles: [{ id: 'role_member', name: 'member' }],
        },
        {
          tenantId: 'tenant',
          id: 'invitation_other',
          inviterId: null,
          invitee: 'other@example.test',
          acceptedUserId: null,
          organizationId: 'org_other',
          status: 'Pending' as const,
          createdAt: 1_767_225_600_000,
          updatedAt: 1_767_225_600_000,
          expiresAt: 1_767_830_400_000,
          organizationRoles: [{ id: 'role_member', name: 'member' }],
        },
      ])
    }
    if (path === '/api/organization-roles') {
      return apiResult([
        {
          tenantId: 'tenant',
          id: 'role_admin',
          name: 'admin',
          description: null,
          type: 'User' as const,
          scopes: [],
          resourceScopes: [],
        },
      ])
    }
    if (path === '/api/organization-invitations/{id}') {
      return apiResult({
        tenantId: 'tenant',
        id: 'invitation_other',
        inviterId: null,
        invitee: 'other@example.test',
        acceptedUserId: null,
        organizationId: 'org_other',
        status: 'Pending' as const,
        createdAt: 1_767_225_600_000,
        updatedAt: 1_767_225_600_000,
        expiresAt: 1_767_830_400_000,
        organizationRoles: [],
      })
    }

    throw new Error(`Unexpected GET ${path} ${String(request)}`)
  })
  const post = vi.fn(async (path: string) => {
    if (path === '/api/organization-invitations') {
      return apiResult(
        {
          tenantId: 'tenant',
          id: 'invitation_created',
          inviterId: 'user_admin',
          invitee: 'admin@example.test',
          acceptedUserId: null,
          organizationId: 'org_expected',
          status: 'Pending' as const,
          createdAt: 1_767_225_600_000,
          updatedAt: 1_767_225_600_000,
          expiresAt: 1_767_830_400_000,
          organizationRoles: [{ id: 'role_admin', name: 'admin' }],
        },
        201,
      )
    }
    return apiResult(undefined, 204)
  })
  const put = vi.fn(async () => apiResult(undefined, 204))
  const remove = vi.fn(async () => apiResult(undefined, 204))

  return {
    client: {
      GET: get,
      POST: post,
      PUT: put,
      DELETE: remove,
    } as unknown as ManagementApiClient,
    get,
    post,
    put,
    remove,
  }
}

describe('Logto organization membership adapter', () => {
  it('maps members and filters invitations to the requested organization', async () => {
    const { client } = createClient()
    const port = createOrganizationMembershipPort(client)

    await expect(port.listMembers('org_expected')).resolves.toMatchObject([
      {
        id: 'user_manager',
        displayName: 'Марія Менеджерка',
        roles: ['manager'],
      },
    ])
    await expect(port.listInvitations('org_expected')).resolves.toMatchObject([
      { id: 'invitation_expected', roles: ['member'] },
    ])
  })

  it('resolves the seeded role and sends the invitation message', async () => {
    const { client, post } = createClient()
    const port: OrganizationMembershipPort =
      createOrganizationMembershipPort(client)

    await port.createInvitation({
      organizationId: 'org_expected',
      inviterId: 'user_admin',
      email: 'admin@example.test',
      role: 'admin',
      expiresAt: new Date(1_767_830_400_000),
      locale: 'uk',
    })

    expect(post).toHaveBeenCalledWith('/api/organization-invitations', {
      body: {
        inviterId: 'user_admin',
        invitee: 'admin@example.test',
        organizationId: 'org_expected',
        expiresAt: 1_767_830_400_000,
        organizationRoleIds: ['role_admin'],
        messagePayload: { locale: 'uk' },
      },
    })
  })

  it('checks invitation ownership before revoking or resending it', async () => {
    const { client, post, put } = createClient()
    const port = createOrganizationMembershipPort(client)

    await expect(
      port.revokeInvitation('org_expected', 'invitation_other'),
    ).rejects.toMatchObject({ status: 404 })
    await expect(
      port.resendInvitation('org_expected', 'invitation_other'),
    ).rejects.toMatchObject({ status: 404 })
    expect(put).not.toHaveBeenCalled()
    expect(post).not.toHaveBeenCalled()
  })
})

const acceptedInvitation: OrganizationInvitation = {
  id: 'invitation_accepted',
  email: 'Citizen@Example.Test',
  status: 'accepted',
  roles: ['member'],
  inviterId: 'user_admin',
  acceptedUserId: 'user_citizen',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  expiresAt: new Date('2026-01-08T00:00:00Z'),
}

const acceptedMember: OrganizationMember = {
  id: 'user_citizen',
  displayName: 'Олена Громадянка',
  email: 'citizen@example.test',
  avatarUrl: null,
  roles: ['member'],
  isSuspended: false,
  lastSignInAt: null,
  createdAt: new Date('2026-01-01T00:05:00Z'),
}

const acceptancePort = (
  invitation: OrganizationInvitation = acceptedInvitation,
  member: OrganizationMember = acceptedMember,
): OrganizationMembershipPort => ({
  listInvitations: vi.fn(async () => [invitation]),
  listMembers: vi.fn(async () => [member]),
  createInvitation: vi.fn(),
  replaceMemberRole: vi.fn(),
  removeMember: vi.fn(),
  revokeInvitation: vi.fn(),
  resendInvitation: vi.fn(),
})

describe('organization membership observation', () => {
  it('reports bounded operation names without forwarding identity values', async () => {
    const observed: string[] = []
    const observer = {
      async run<Value>(operation: string, task: () => Promise<Value>) {
        observed.push(operation)
        return task()
      },
    } satisfies OrganizationMembershipObserver
    const port = observeOrganizationMembershipPort(acceptancePort(), observer)

    await port.listMembers('org_sensitive')
    await port.listInvitations('org_sensitive')
    await port.createInvitation({
      organizationId: 'org_sensitive',
      inviterId: 'user_sensitive',
      email: 'private@example.test',
      role: 'member',
      expiresAt: new Date('2026-01-08T00:00:00Z'),
      locale: 'uk',
    })
    await port.replaceMemberRole('org_sensitive', 'user_sensitive', 'admin')
    await port.removeMember('org_sensitive', 'user_sensitive')
    await port.revokeInvitation('org_sensitive', 'invitation_sensitive')
    await port.resendInvitation('org_sensitive', 'invitation_sensitive')

    expect(observed).toEqual([
      organizationMembershipOperationNames.listMembers,
      organizationMembershipOperationNames.listInvitations,
      organizationMembershipOperationNames.createInvitation,
      organizationMembershipOperationNames.replaceMemberRole,
      organizationMembershipOperationNames.removeMember,
      organizationMembershipOperationNames.revokeInvitation,
      organizationMembershipOperationNames.resendInvitation,
    ])
    expect(observed.join(' ')).not.toMatch(
      /org_sensitive|user_sensitive|invitation_sensitive|private@example/u,
    )
  })
})

describe('organization invitation acceptance evidence', () => {
  const expectation = {
    organizationId: 'org_expected',
    invitationId: 'invitation_accepted',
    email: 'citizen@example.test',
    role: 'member',
  } as const

  it('binds an accepted invitation to its active least-privilege member', async () => {
    await expect(
      verifyOrganizationInvitationAcceptance(acceptancePort(), expectation),
    ).resolves.toEqual({
      organizationId: 'org_expected',
      invitationId: 'invitation_accepted',
      userId: 'user_citizen',
      email: 'citizen@example.test',
      role: 'member',
    })
  })

  it('rejects a pending invitation and never infers acceptance from email', async () => {
    await expect(
      verifyOrganizationInvitationAcceptance(
        acceptancePort({
          ...acceptedInvitation,
          status: 'pending',
          acceptedUserId: null,
        }),
        expectation,
      ),
    ).rejects.toBeInstanceOf(OrganizationInvitationAcceptanceError)
  })

  it('rejects an accepted user with an unexpected or elevated role', async () => {
    await expect(
      verifyOrganizationInvitationAcceptance(
        acceptancePort(acceptedInvitation, {
          ...acceptedMember,
          roles: ['member', 'admin'],
        }),
        expectation,
      ),
    ).rejects.toThrow('exactly the expected role')
  })

  it('rejects a mismatched accepted user even when another field matches', async () => {
    await expect(
      verifyOrganizationInvitationAcceptance(
        acceptancePort(acceptedInvitation, {
          ...acceptedMember,
          id: 'user_other',
        }),
        expectation,
      ),
    ).rejects.toThrow('active organization member')
  })
})
