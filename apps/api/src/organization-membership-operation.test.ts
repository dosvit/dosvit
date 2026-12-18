import type {
  OrganizationInvitation,
  OrganizationMember,
  OrganizationMembershipPort,
} from '@dosvit/auth-logto/organization-membership'
import type {
  AcquireLogtoMembershipOperation,
  LogtoMembershipOperation,
  LogtoMembershipOperationRepository,
} from '@dosvit/database/logto-membership-operations'
import { describe, expect, it, vi } from 'vitest'

import {
  executeOrganizationInvitation,
  executeOrganizationInvitationResend,
  executeOrganizationMemberRoleUpdate,
  type OrganizationMembershipMutationContext,
  OrganizationMembershipMutationError,
} from './organization-membership-operation'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const actorId = '00000000-0000-4000-8000-000000000002'
const organizationId = 'org_test_hromada'
const operationId = '00000000-0000-4000-8000-000000000003'
const occurredAt = new Date('2026-08-01T08:00:00.000Z')

const invitation = {
  id: 'invitation_1',
  email: 'new@example.test',
  status: 'pending',
  roles: ['member'],
  inviterId: 'user_admin',
  acceptedUserId: null,
  createdAt: occurredAt,
  expiresAt: new Date('2026-08-08T08:00:00.000Z'),
} satisfies OrganizationInvitation

const member = {
  id: 'user_manager',
  displayName: 'Марія Менеджерка',
  email: 'manager@example.test',
  avatarUrl: null,
  roles: ['member'],
  isSuspended: false,
  lastSignInAt: null,
  createdAt: occurredAt,
} satisfies OrganizationMember

const createMembership = (): OrganizationMembershipPort => ({
  listMembers: vi.fn(async () => [member]),
  listInvitations: vi.fn(async () => [invitation]),
  createInvitation: vi.fn(async () => invitation),
  replaceMemberRole: vi.fn(async () => undefined),
  removeMember: vi.fn(async () => undefined),
  revokeInvitation: vi.fn(async () => undefined),
  resendInvitation: vi.fn(async () => undefined),
})

const operationFrom = (
  input: AcquireLogtoMembershipOperation,
): LogtoMembershipOperation => ({
  id: input.id,
  municipalityId: input.municipalityId,
  organizationId: input.organizationId,
  kind: input.kind,
  status: 'pending',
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
})

const createJournal = (options: { failFirstSettlement?: boolean } = {}) => {
  let operation: LogtoMembershipOperation | null = null
  let failSettlement = options.failFirstSettlement ?? false
  const repository: LogtoMembershipOperationRepository = {
    acquire: vi.fn(async (input) => {
      if (operation) return { kind: 'existing' as const, operation }
      operation = operationFrom(input)
      return { kind: 'acquired' as const, operation }
    }),
    settle: vi.fn(async (input) => {
      if (failSettlement) {
        failSettlement = false
        throw new Error('PostgreSQL acknowledgement was lost')
      }
      if (!operation) return { kind: 'not-found' as const }
      operation = {
        ...operation,
        status: input.outcome,
        failureCode: input.outcome === 'applied' ? null : input.failureCode,
        remoteTargetId:
          input.outcome === 'applied'
            ? (input.remoteTargetId ?? operation.remoteTargetId)
            : operation.remoteTargetId,
        updatedAt: input.settledAt,
        completedAt: input.outcome === 'ambiguous' ? null : input.settledAt,
      }
      return { kind: 'settled' as const, operation }
    }),
  }
  return { repository, operation: () => operation }
}

const createContext = (
  membership: OrganizationMembershipPort,
  journal: LogtoMembershipOperationRepository,
): OrganizationMembershipMutationContext => ({
  municipalityId,
  organizationId,
  actor: {
    id: actorId,
    subject: 'user_admin',
    organizationId,
    displayName: 'Адміністраторка',
  },
  requestId: 'membership-request-1',
  occurredAt,
  membership,
  journal,
})

describe('durable Logto membership operation execution', () => {
  it('never resends an invitation after an ambiguous first response', async () => {
    const membership = createMembership()
    vi.mocked(membership.resendInvitation).mockRejectedValueOnce(
      new Error('connection closed after dispatch'),
    )
    const journal = createJournal()
    const context = createContext(membership, journal.repository)
    const input = { operationId, invitationId: invitation.id }

    await expect(
      executeOrganizationInvitationResend(context, input),
    ).rejects.toMatchObject({ code: 'REMOTE_UNAVAILABLE' })
    expect(journal.operation()).toMatchObject({ status: 'ambiguous' })

    await expect(
      executeOrganizationInvitationResend(context, input),
    ).rejects.toMatchObject({ code: 'RECONCILIATION_REQUIRED' })
    expect(membership.resendInvitation).toHaveBeenCalledTimes(1)
  })

  it('reconciles a convergent role update without dispatching it twice', async () => {
    let currentMember: OrganizationMember = member
    const membership = createMembership()
    vi.mocked(membership.listMembers).mockImplementation(async () => [
      currentMember,
    ])
    vi.mocked(membership.replaceMemberRole).mockImplementationOnce(
      async (_organizationId, _userId, role) => {
        currentMember = { ...currentMember, roles: [role] }
        throw new Error('response was lost after commit')
      },
    )
    const journal = createJournal()
    const context = createContext(membership, journal.repository)
    const input = {
      operationId,
      userId: currentMember.id,
      role: 'manager' as const,
    }

    await expect(
      executeOrganizationMemberRoleUpdate(context, input),
    ).rejects.toBeInstanceOf(OrganizationMembershipMutationError)
    await expect(
      executeOrganizationMemberRoleUpdate(context, input),
    ).resolves.toBeUndefined()
    expect(membership.replaceMemberRole).toHaveBeenCalledTimes(1)
    expect(journal.operation()).toMatchObject({ status: 'applied' })
  })

  it('recovers an invitation when Logto succeeded but local settlement failed', async () => {
    const membership = createMembership()
    const journal = createJournal({ failFirstSettlement: true })
    const context = createContext(membership, journal.repository)
    const input = {
      operationId,
      email: invitation.email,
      role: 'member' as const,
      expiresInDays: 7,
    }

    await expect(
      executeOrganizationInvitation(context, input),
    ).rejects.toMatchObject({ code: 'RECONCILIATION_REQUIRED' })
    await expect(
      executeOrganizationInvitation(context, input),
    ).resolves.toEqual(invitation)
    expect(membership.createInvitation).toHaveBeenCalledTimes(1)
    expect(journal.operation()).toMatchObject({
      status: 'applied',
      remoteTargetId: invitation.id,
    })
  })
})
