import { createHash } from 'node:crypto'

import { LogtoManagementApiError } from '@dosvit/auth-logto/management-api'
import type {
  CreateOrganizationInvitationInput,
  MunicipalityOrganizationRole,
  OrganizationInvitation,
  OrganizationMember,
  OrganizationMembershipPort,
} from '@dosvit/auth-logto/organization-membership'

const currentAdminSubject = 'browser-regression-admin'
export const browserRegressionMutableMemberSubject =
  'browser-regression-team-member'

type OrganizationState = {
  readonly invitations: Map<string, OrganizationInvitation>
  readonly members: Map<string, OrganizationMember>
}

const cloneMember = (member: OrganizationMember): OrganizationMember => ({
  ...member,
  roles: [...member.roles],
  createdAt: new Date(member.createdAt),
  lastSignInAt: member.lastSignInAt ? new Date(member.lastSignInAt) : null,
})

const cloneInvitation = (
  invitation: OrganizationInvitation,
): OrganizationInvitation => ({
  ...invitation,
  roles: [...invitation.roles],
  createdAt: new Date(invitation.createdAt),
  expiresAt: new Date(invitation.expiresAt),
})

const invitationId = (organizationId: string, email: string): string =>
  `browser-invitation-${createHash('sha256')
    .update(`${organizationId}\u0000${email}`)
    .digest('hex')}`

const missingTarget = (operation: string): LogtoManagementApiError =>
  new LogtoManagementApiError(operation, 404)

/**
 * Deterministic substitute for the external Logto Management API used only
 * after the browser-regression production guard has succeeded. The API's real
 * PostgreSQL operation journal remains mandatory for every mutation.
 */
export const createBrowserRegressionOrganizationMembershipPort = (
  fixedNow: Date,
): OrganizationMembershipPort => {
  const seededAt = fixedNow.getTime()
  const organizations = new Map<string, OrganizationState>()

  const stateFor = (organizationId: string): OrganizationState => {
    const existing = organizations.get(organizationId)
    if (existing) return existing

    const seededMembers: readonly OrganizationMember[] = [
      {
        id: currentAdminSubject,
        displayName: 'Вигадана адміністраторка браузерної перевірки',
        email: 'admin.browser@example.test',
        avatarUrl: null,
        roles: ['admin'],
        isSuspended: false,
        lastSignInAt: new Date(seededAt),
        createdAt: new Date(seededAt),
      },
      {
        id: browserRegressionMutableMemberSubject,
        displayName: 'Вигаданий учасник браузерної перевірки',
        email: 'member.browser@example.test',
        avatarUrl: null,
        roles: ['member'],
        isSuspended: false,
        lastSignInAt: null,
        createdAt: new Date(seededAt),
      },
    ]
    const state: OrganizationState = {
      invitations: new Map(),
      members: new Map(seededMembers.map((member) => [member.id, member])),
    }
    organizations.set(organizationId, state)
    return state
  }

  return {
    async listMembers(organizationId) {
      return [...stateFor(organizationId).members.values()].map(cloneMember)
    },

    async listInvitations(organizationId) {
      return [...stateFor(organizationId).invitations.values()].map(
        cloneInvitation,
      )
    },

    async createInvitation(input: CreateOrganizationInvitationInput) {
      const email = input.email.trim().toLocaleLowerCase('en-US')
      const invitation: OrganizationInvitation = {
        id: invitationId(input.organizationId, email),
        email,
        status: 'pending',
        roles: [input.role],
        inviterId: input.inviterId,
        acceptedUserId: null,
        createdAt: new Date(seededAt),
        expiresAt: new Date(input.expiresAt),
      }
      stateFor(input.organizationId).invitations.set(invitation.id, invitation)
      return cloneInvitation(invitation)
    },

    async replaceMemberRole(
      organizationId: string,
      userId: string,
      role: MunicipalityOrganizationRole,
    ) {
      const state = stateFor(organizationId)
      const member = state.members.get(userId)
      if (!member) {
        throw missingTarget('replace organization member role')
      }
      state.members.set(userId, { ...member, roles: [role] })
    },

    async removeMember(organizationId, userId) {
      if (!stateFor(organizationId).members.delete(userId)) {
        throw missingTarget('remove organization member')
      }
    },

    async revokeInvitation(organizationId, targetInvitationId) {
      const state = stateFor(organizationId)
      const invitation = state.invitations.get(targetInvitationId)
      if (!invitation) {
        throw missingTarget('revoke organization invitation')
      }
      state.invitations.set(targetInvitationId, {
        ...invitation,
        status: 'revoked',
      })
    },

    async resendInvitation(organizationId, targetInvitationId) {
      const invitation =
        stateFor(organizationId).invitations.get(targetInvitationId)
      if (!invitation) {
        throw missingTarget('resend organization invitation')
      }
      if (invitation.status !== 'pending') {
        throw new LogtoManagementApiError('resend organization invitation', 409)
      }
    },
  }
}
