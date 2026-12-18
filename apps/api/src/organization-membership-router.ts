import { LogtoManagementApiError } from '@dosvit/auth-logto/management-api'
import type {
  OrganizationInvitation,
  OrganizationMembershipPort,
} from '@dosvit/auth-logto/organization-membership'
import {
  type OrganizationInvitation as ContractOrganizationInvitation,
  type OrganizationMember as ContractOrganizationMember,
  organizationMembershipContract,
} from '@dosvit/contracts/organization-membership'
import type { LogtoMembershipOperationRepository } from '@dosvit/database/logto-membership-operations'
import { implement, ORPCError } from '@orpc/server'

import {
  executeOrganizationInvitation,
  executeOrganizationInvitationResend,
  executeOrganizationInvitationRevocation,
  executeOrganizationMemberRemoval,
  executeOrganizationMemberRoleUpdate,
  type OrganizationMembershipMutationContext,
  OrganizationMembershipMutationError,
} from './organization-membership-operation'

type OrganizationMembershipServerContext = {
  readonly actor: {
    readonly actorId: string
    readonly displayName: string | null
    readonly subject: string
    readonly organizationId: string
    readonly scopes: readonly string[]
  } | null
  readonly municipality: {
    readonly id: string
    readonly organizationId: string | null
  }
  readonly requestId: string
  readonly now: Date
  readonly organizationMembership?: OrganizationMembershipPort
  readonly logtoMembershipOperationRepository?: LogtoMembershipOperationRepository
}

const os = implement(
  organizationMembershipContract,
).$context<OrganizationMembershipServerContext>()

type AuthorizedMembershipContext = {
  readonly organizationId: string
  readonly actor: NonNullable<OrganizationMembershipServerContext['actor']>
  readonly membership: OrganizationMembershipPort
  readonly journal?: LogtoMembershipOperationRepository
}

const authorize = (
  context: OrganizationMembershipServerContext,
): AuthorizedMembershipContext => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }

  const organizationId = context.municipality.organizationId
  const belongsToMunicipality =
    organizationId !== null && context.actor.organizationId === organizationId
  if (
    !belongsToMunicipality ||
    !context.actor.scopes.includes('members:manage')
  ) {
    throw new ORPCError('FORBIDDEN')
  }

  if (!context.organizationMembership) {
    throw new ORPCError('SERVICE_UNAVAILABLE', {
      message: 'Logto membership administration is not configured.',
    })
  }

  return {
    organizationId,
    actor: context.actor,
    membership: context.organizationMembership,
    ...(context.logtoMembershipOperationRepository
      ? { journal: context.logtoMembershipOperationRepository }
      : {}),
  }
}

const mutationContext = (
  context: OrganizationMembershipServerContext,
  authorized: AuthorizedMembershipContext,
): OrganizationMembershipMutationContext => {
  if (!authorized.journal) {
    throw new ORPCError('SERVICE_UNAVAILABLE', {
      message: 'The Logto membership operation journal is unavailable.',
    })
  }

  return {
    municipalityId: context.municipality.id,
    organizationId: authorized.organizationId,
    actor: {
      id: authorized.actor.actorId,
      subject: authorized.actor.subject,
      organizationId: authorized.actor.organizationId,
      displayName: authorized.actor.displayName,
    },
    requestId: context.requestId,
    occurredAt: context.now,
    membership: authorized.membership,
    journal: authorized.journal,
  }
}

const callLogto = async <Result>(
  operation: () => Promise<Result>,
): Promise<Result> => {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof LogtoManagementApiError) {
      if (error.status === 404) {
        throw new ORPCError('NOT_FOUND', { cause: error })
      }
      if (error.status === 400 || error.status === 422) {
        throw new ORPCError('CONFLICT', { cause: error })
      }
    }

    throw new ORPCError('SERVICE_UNAVAILABLE', { cause: error })
  }
}

const callMembershipMutation = async <Result>(
  operation: () => Promise<Result>,
): Promise<Result> => {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof OrganizationMembershipMutationError) {
      if (error.code === 'REMOTE_NOT_FOUND') {
        throw new ORPCError('NOT_FOUND', { cause: error })
      }
      if (
        error.code === 'IDEMPOTENCY_CONFLICT' ||
        error.code === 'RECONCILIATION_REQUIRED' ||
        error.code === 'REMOTE_CONFLICT'
      ) {
        throw new ORPCError('CONFLICT', {
          message: error.message,
          cause: error,
        })
      }
    }
    throw new ORPCError('SERVICE_UNAVAILABLE', { cause: error })
  }
}

const mapMember = (
  member: Awaited<
    ReturnType<OrganizationMembershipPort['listMembers']>
  >[number],
  currentSubject: string,
): ContractOrganizationMember => ({
  id: member.id,
  displayName: member.displayName,
  email: member.email,
  avatarUrl: member.avatarUrl,
  roles: [...member.roles],
  isSuspended: member.isSuspended,
  lastSignInAt: member.lastSignInAt?.toISOString() ?? null,
  createdAt: member.createdAt.toISOString(),
  isCurrentActor: member.id === currentSubject,
})

const mapInvitation = (
  invitation: OrganizationInvitation,
): ContractOrganizationInvitation => ({
  id: invitation.id,
  email: invitation.email,
  status: invitation.status,
  roles: [...invitation.roles],
  createdAt: invitation.createdAt.toISOString(),
  expiresAt: invitation.expiresAt.toISOString(),
})

const preventCurrentActorMutation = (
  actorSubject: string,
  userId: string,
): void => {
  if (actorSubject === userId) {
    throw new ORPCError('CONFLICT', {
      message:
        'Use another municipality administrator to change your own membership.',
    })
  }
}

export const organizationMembershipRouter = os.router({
  list: os.list.handler(async ({ context }) => {
    const { actor, membership, organizationId } = authorize(context)
    const [members, invitations] = await callLogto(() =>
      Promise.all([
        membership.listMembers(organizationId),
        membership.listInvitations(organizationId),
      ]),
    )

    return {
      members: members
        .map((member) => mapMember(member, actor.subject))
        .sort((left, right) =>
          left.displayName.localeCompare(right.displayName, 'uk'),
        ),
      invitations: invitations
        .map(mapInvitation)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
    }
  }),

  invite: os.invite.handler(async ({ context, input }) => {
    const authorized = authorize(context)
    const invitation = await callMembershipMutation(() =>
      executeOrganizationInvitation(mutationContext(context, authorized), {
        operationId: input.operationId,
        email: input.email,
        role: input.role,
        expiresInDays: input.expiresInDays,
      }),
    )
    return mapInvitation(invitation)
  }),

  updateRole: os.updateRole.handler(async ({ context, input }) => {
    const authorized = authorize(context)
    preventCurrentActorMutation(authorized.actor.subject, input.userId)
    await callMembershipMutation(() =>
      executeOrganizationMemberRoleUpdate(
        mutationContext(context, authorized),
        input,
      ),
    )
    return { success: true as const }
  }),

  removeMember: os.removeMember.handler(async ({ context, input }) => {
    const authorized = authorize(context)
    preventCurrentActorMutation(authorized.actor.subject, input.userId)
    await callMembershipMutation(() =>
      executeOrganizationMemberRemoval(
        mutationContext(context, authorized),
        input,
      ),
    )
    return { success: true as const }
  }),

  revokeInvitation: os.revokeInvitation.handler(async ({ context, input }) => {
    const authorized = authorize(context)
    await callMembershipMutation(() =>
      executeOrganizationInvitationRevocation(
        mutationContext(context, authorized),
        input,
      ),
    )
    return { success: true as const }
  }),

  resendInvitation: os.resendInvitation.handler(async ({ context, input }) => {
    const authorized = authorize(context)
    await callMembershipMutation(() =>
      executeOrganizationInvitationResend(
        mutationContext(context, authorized),
        input,
      ),
    )
    return { success: true as const }
  }),
})
