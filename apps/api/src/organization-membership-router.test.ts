import type {
  OrganizationInvitation,
  OrganizationMember,
  OrganizationMembershipPort,
} from '@dosvit/auth-logto/organization-membership'
import type { LogtoMembershipOperationRepository } from '@dosvit/database/logto-membership-operations'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { organizationMembershipRouter } from './organization-membership-router'

const now = new Date('2026-08-01T08:00:00.000Z')
const organizationId = 'org_test_hromada'
const currentSubject = 'user_admin'
const municipalityId = '00000000-0000-4000-8000-000000000001'
const actorId = '00000000-0000-4000-8000-000000000002'
const operationId = '00000000-0000-4000-8000-000000000003'

const member = {
  id: 'user_manager',
  displayName: 'Марія Менеджерка',
  email: 'manager@example.test',
  avatarUrl: null,
  roles: ['manager'],
  isSuspended: false,
  lastSignInAt: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
} satisfies OrganizationMember

const invitation = {
  id: 'invitation_1',
  email: 'new@example.test',
  status: 'pending',
  roles: ['member'],
  inviterId: currentSubject,
  acceptedUserId: null,
  createdAt: now,
  expiresAt: new Date('2026-08-08T08:00:00.000Z'),
} satisfies OrganizationInvitation

const createMembership = (): OrganizationMembershipPort => ({
  listMembers: vi.fn(async () => [member]),
  listInvitations: vi.fn(async () => [invitation]),
  createInvitation: vi.fn(async () => invitation),
  replaceMemberRole: vi.fn(async () => undefined),
  removeMember: vi.fn(async () => undefined),
  revokeInvitation: vi.fn(async () => undefined),
  resendInvitation: vi.fn(async () => undefined),
})

const createJournal = (): LogtoMembershipOperationRepository => ({
  acquire: vi.fn(async (input) => ({
    kind: 'acquired' as const,
    operation: {
      id: input.id,
      municipalityId: input.municipalityId,
      organizationId: input.organizationId,
      kind: input.kind,
      status: 'pending' as const,
      desiredRole:
        input.kind === 'invite' || input.kind === 'update-role'
          ? input.desiredRole
          : null,
      invitationExpiresAt:
        input.kind === 'invite' ? input.invitationExpiresAt : null,
      remoteTargetId: null,
      failureCode: null,
      occurredAt: input.occurredAt,
      createdAt: input.occurredAt,
      updatedAt: input.occurredAt,
      completedAt: null,
    },
  })),
  settle: vi.fn(async (input) => ({
    kind: 'settled' as const,
    operation: {
      id: input.operationId,
      municipalityId: input.municipalityId,
      organizationId,
      kind: 'invite' as const,
      status: input.outcome,
      desiredRole: 'member' as const,
      invitationExpiresAt: invitation.expiresAt,
      remoteTargetId:
        input.outcome === 'applied' ? (input.remoteTargetId ?? null) : null,
      failureCode: input.outcome === 'applied' ? null : input.failureCode,
      occurredAt: now,
      createdAt: now,
      updatedAt: input.settledAt,
      completedAt: input.outcome === 'ambiguous' ? null : input.settledAt,
    },
  })),
})

type MembershipContext = Parameters<
  (typeof organizationMembershipRouter.list)['~orpc']['handler']
>[0]['context']

let membership: OrganizationMembershipPort
let journal: LogtoMembershipOperationRepository
let context: MembershipContext

beforeEach(() => {
  membership = createMembership()
  journal = createJournal()
  context = {
    actor: {
      actorId,
      displayName: 'Адміністраторка',
      subject: currentSubject,
      organizationId,
      scopes: ['members:manage'],
    },
    municipality: { id: municipalityId, organizationId },
    requestId: 'membership-request-1',
    now,
    organizationMembership: membership,
    logtoMembershipOperationRepository: journal,
  }
})

describe('organization membership router', () => {
  it('lists only the resolved municipality organization', async () => {
    await expect(
      call(organizationMembershipRouter.list, {}, { context }),
    ).resolves.toEqual({
      members: [
        {
          id: member.id,
          displayName: member.displayName,
          email: member.email,
          avatarUrl: null,
          roles: ['manager'],
          isSuspended: false,
          lastSignInAt: null,
          createdAt: member.createdAt.toISOString(),
          isCurrentActor: false,
        },
      ],
      invitations: [
        {
          id: invitation.id,
          email: invitation.email,
          status: 'pending',
          roles: ['member'],
          createdAt: invitation.createdAt.toISOString(),
          expiresAt: invitation.expiresAt.toISOString(),
        },
      ],
    })
    expect(membership.listMembers).toHaveBeenCalledWith(organizationId)
    expect(membership.listInvitations).toHaveBeenCalledWith(organizationId)
  })

  it('derives invitation tenancy, inviter, locale, and expiry on the server', async () => {
    await call(
      organizationMembershipRouter.invite,
      {
        operationId,
        email: 'new@example.test',
        role: 'member',
        expiresInDays: 7,
      },
      { context },
    )

    expect(membership.createInvitation).toHaveBeenCalledWith({
      organizationId,
      inviterId: currentSubject,
      email: 'new@example.test',
      role: 'member',
      expiresAt: new Date('2026-08-08T08:00:00.000Z'),
      locale: 'uk',
    })
    expect(journal.acquire).toHaveBeenCalledWith(
      expect.objectContaining({
        id: operationId,
        municipalityId,
        kind: 'invite',
      }),
    )
  })

  it('requires the municipality members permission', async () => {
    context = {
      ...context,
      actor: context.actor ? { ...context.actor, scopes: [] } : null,
    }

    await expect(
      call(organizationMembershipRouter.list, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('prevents an administrator from removing or demoting themselves', async () => {
    await expect(
      call(
        organizationMembershipRouter.updateRole,
        { operationId, userId: currentSubject, role: 'member' },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        organizationMembershipRouter.removeMember,
        { operationId, userId: currentSubject },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(membership.replaceMemberRole).not.toHaveBeenCalled()
    expect(membership.removeMember).not.toHaveBeenCalled()
  })

  it('fails closed when the server-side Logto adapter is absent', async () => {
    context = {
      actor: context.actor,
      municipality: context.municipality,
      requestId: context.requestId,
      now: context.now,
    }

    await expect(
      call(organizationMembershipRouter.list, {}, { context }),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' })
  })
})
