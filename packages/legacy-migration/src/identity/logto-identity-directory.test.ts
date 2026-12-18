import { fingerprintExternalIdentitySubject } from '@dosvit/auth-logto/linked-identity'
import type {
  OrganizationInvitation,
  OrganizationMember,
  OrganizationMembershipPort,
} from '@dosvit/auth-logto/organization-membership'
import { describe, expect, it, vi } from 'vitest'

import { buildIdentityMigrationPlan } from './identity-migration-plan'
import {
  createLogtoIdentityMigrationDirectory,
  type LogtoIdentityMigrationDirectoryOptions,
} from './logto-identity-directory'

const organizationId = 'org_test_hromada'
const hmacKey = 'identity-migration-test-hmac-key-32+'
const fixedNow = new Date('2026-08-01T12:00:00.000Z')

const plan = buildIdentityMigrationPlan({
  municipalityId: '11111111-1111-4111-8111-111111111111',
  logtoOrganizationId: organizationId,
  source: [
    {
      kind: 'admin',
      legacyId: '10',
      email: 'admin@example.test',
      displayName: 'Адміністраторка',
      active: true,
      providerIdentities: [],
    },
    {
      kind: 'citizen',
      legacyId: '20',
      email: 'citizen@example.test',
      displayName: 'Громадянка',
      active: true,
      providerIdentities: [],
    },
  ],
  decisions: [
    {
      sourceKey: 'admin:10',
      action: 'link-existing-logto-user',
      organizationRole: 'admin',
      logtoUserId: 'user_reviewed_admin',
    },
    {
      sourceKey: 'citizen:20',
      action: 'invite-new',
      organizationRole: 'member',
    },
  ],
})

const existingEntry = plan.entries.find(
  ({ sourceKey }) => sourceKey === 'admin:10',
)
const invitationEntry = plan.entries.find(
  ({ sourceKey }) => sourceKey === 'citizen:20',
)
if (!existingEntry || !invitationEntry) {
  throw new Error('Identity directory fixture is incomplete.')
}

const member = (
  input: Partial<OrganizationMember> & Pick<OrganizationMember, 'id'>,
): OrganizationMember => ({
  id: input.id,
  displayName: input.displayName ?? input.id,
  email: input.email ?? 'admin@example.test',
  avatarUrl: input.avatarUrl ?? null,
  roles: input.roles ?? ['admin'],
  isSuspended: input.isSuspended ?? false,
  lastSignInAt: input.lastSignInAt ?? null,
  createdAt: input.createdAt ?? fixedNow,
})

const pendingInvitation = (): OrganizationInvitation => ({
  id: 'invitation_citizen_20',
  email: 'citizen@example.test',
  status: 'pending',
  roles: ['member'],
  inviterId: 'migration_operator',
  acceptedUserId: null,
  createdAt: fixedNow,
  expiresAt: new Date('2026-08-08T12:00:00.000Z'),
})

const management = (
  overrides: Partial<LogtoIdentityMigrationDirectoryOptions['management']> = {},
): LogtoIdentityMigrationDirectoryOptions['management'] => ({
  listOrganizations: vi.fn(async () => [
    {
      id: organizationId,
      name: 'Test Hromada',
      description: null,
      customData: {},
    },
  ]),
  listOrganizationRoles: vi.fn(async () => [
    {
      id: 'role_admin',
      name: 'admin',
      description: null,
      type: 'User' as const,
      resourceScopeIds: [],
    },
    {
      id: 'role_member',
      name: 'member',
      description: null,
      type: 'User' as const,
      resourceScopeIds: [],
    },
  ]),
  listUsers: vi.fn(async () => [
    {
      id: 'same_email_wrong_user',
      username: null,
      primaryEmail: 'admin@example.test',
      name: null,
      customData: {},
    },
    {
      id: 'user_reviewed_admin',
      username: null,
      primaryEmail: 'different@example.test',
      name: null,
      customData: {},
    },
  ]),
  listOrganizationUserIds: vi.fn(async () => []),
  addOrganizationUsers: vi.fn(async () => undefined),
  listOrganizationUserRoleIds: vi.fn(async () => []),
  replaceOrganizationUserRoles: vi.fn(async () => undefined),
  ...overrides,
})

const memberships = (
  overrides: Partial<OrganizationMembershipPort> = {},
): OrganizationMembershipPort => ({
  listMembers: vi.fn(async () => [member({ id: 'user_reviewed_admin' })]),
  listInvitations: vi.fn(async () => []),
  createInvitation: vi.fn(async () => pendingInvitation()),
  replaceMemberRole: vi.fn(async () => undefined),
  removeMember: vi.fn(async () => undefined),
  revokeInvitation: vi.fn(async () => undefined),
  resendInvitation: vi.fn(async () => undefined),
  ...overrides,
})

const directory = (
  input: Partial<LogtoIdentityMigrationDirectoryOptions> = {},
) =>
  createLogtoIdentityMigrationDirectory({
    management: management(),
    memberships: memberships(),
    linkedIdentities: { readLinkedSubject: vi.fn(async () => null) },
    inviterId: 'migration_operator',
    hmacKey,
    now: () => fixedNow,
    ...input,
  })

describe('Logto identity migration directory', () => {
  it('reconciles only the explicitly reviewed user ID and exact role', async () => {
    const logto = management()
    const result = await directory({ management: logto }).resolveEntry({
      logtoOrganizationId: organizationId,
      entry: existingEntry,
    })

    expect(result).toEqual({
      status: 'ready',
      logtoUserId: 'user_reviewed_admin',
      invitationId: null,
    })
    expect(logto.addOrganizationUsers).toHaveBeenCalledWith(organizationId, [
      'user_reviewed_admin',
    ])
    expect(logto.replaceOrganizationUserRoles).toHaveBeenCalledWith(
      organizationId,
      'user_reviewed_admin',
      ['role_admin'],
    )
  })

  it('never substitutes an email-matched user for a missing explicit user ID', async () => {
    const logto = management({
      listUsers: vi.fn(async () => [
        {
          id: 'same_email_wrong_user',
          username: null,
          primaryEmail: 'admin@example.test',
          name: null,
          customData: {},
        },
      ]),
    })

    await expect(
      directory({ management: logto }).resolveEntry({
        logtoOrganizationId: organizationId,
        entry: existingEntry,
      }),
    ).rejects.toThrow(/explicitly reviewed Logto user/i)
    expect(logto.addOrganizationUsers).not.toHaveBeenCalled()
  })

  it('creates one invitation and reuses it on subsequent reconciliation', async () => {
    const invitations: OrganizationInvitation[] = []
    const membership = memberships({
      listInvitations: vi.fn(async () => invitations),
      createInvitation: vi.fn(async () => {
        const created = pendingInvitation()
        invitations.push(created)
        return created
      }),
    })
    const adapter = directory({ memberships: membership })

    await expect(
      adapter.resolveEntry({
        logtoOrganizationId: organizationId,
        entry: invitationEntry,
      }),
    ).resolves.toEqual({
      status: 'invitation-pending',
      invitationId: 'invitation_citizen_20',
    })
    await adapter.resolveEntry({
      logtoOrganizationId: organizationId,
      entry: invitationEntry,
    })
    expect(membership.createInvitation).toHaveBeenCalledTimes(1)
  })

  it('uses accepted invitation evidence and repairs only its exact member role', async () => {
    const accepted: OrganizationInvitation = {
      ...pendingInvitation(),
      status: 'accepted',
      acceptedUserId: 'user_invited_citizen',
    }
    let acceptedMember = member({
      id: 'user_invited_citizen',
      email: 'citizen@example.test',
      roles: ['manager'],
    })
    const membership = memberships({
      listInvitations: vi.fn(async () => [accepted]),
      listMembers: vi.fn(async () => [acceptedMember]),
      replaceMemberRole: vi.fn(async (_organizationId, _userId, role) => {
        acceptedMember = { ...acceptedMember, roles: [role] }
      }),
    })

    await expect(
      directory({ memberships: membership }).resolveEntry({
        logtoOrganizationId: organizationId,
        entry: invitationEntry,
      }),
    ).resolves.toEqual({
      status: 'ready',
      logtoUserId: 'user_invited_citizen',
      invitationId: 'invitation_citizen_20',
    })
    expect(membership.replaceMemberRole).toHaveBeenCalledWith(
      organizationId,
      'user_invited_citizen',
      'member',
    )
  })

  it('requires an explicit linked subject whose HMAC fingerprint matches', async () => {
    const expectedSubjectFingerprint = fingerprintExternalIdentitySubject(
      'bankid-nbu',
      'reviewed-external-subject',
      hmacKey,
    )
    const input = {
      logtoUserId: 'user_reviewed_admin',
      providerKey: 'bankid-nbu' as const,
      connectorTarget: 'bankid_connector',
      expectedSubjectFingerprint,
    }

    await expect(directory().verifyProviderIdentity(input)).resolves.toBe(
      'link-pending',
    )
    await expect(
      directory({
        linkedIdentities: {
          readLinkedSubject: vi.fn(async () => 'reviewed-external-subject'),
        },
      }).verifyProviderIdentity(input),
    ).resolves.toBe('verified')
    await expect(
      directory({
        linkedIdentities: {
          readLinkedSubject: vi.fn(async () => 'different-subject'),
        },
      }).verifyProviderIdentity(input),
    ).rejects.toThrow(/reviewed HMAC fingerprint/)
  })
})
