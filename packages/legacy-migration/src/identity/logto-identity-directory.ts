import {
  type LogtoLinkedIdentityPort,
  verifyExplicitLinkedIdentity,
} from '@dosvit/auth-logto/linked-identity'
import type { LogtoManagementPort } from '@dosvit/auth-logto/management'
import {
  type MunicipalityOrganizationRole,
  type OrganizationInvitation,
  OrganizationInvitationAcceptanceError,
  type OrganizationInvitationAcceptanceEvidence,
  type OrganizationMembershipPort,
  verifyOrganizationInvitationAcceptance,
} from '@dosvit/auth-logto/organization-membership'

import { MigrationOperationalError } from '../migration-error'
import type {
  IdentityDirectoryResolution,
  IdentityMigrationDirectoryPort,
} from './identity-migration-executor'
import type { IdentityMigrationPlanEntry } from './identity-migration-plan'

type IdentityLogtoManagementPort = Pick<
  LogtoManagementPort,
  | 'addOrganizationUsers'
  | 'listOrganizationRoles'
  | 'listOrganizations'
  | 'listOrganizationUserIds'
  | 'listOrganizationUserRoleIds'
  | 'listUsers'
  | 'replaceOrganizationUserRoles'
>

export type LogtoIdentityMigrationDirectoryOptions = {
  readonly management: IdentityLogtoManagementPort
  readonly memberships: OrganizationMembershipPort
  readonly linkedIdentities: LogtoLinkedIdentityPort
  readonly inviterId: string
  readonly hmacKey: string
  readonly now?: (() => Date) | undefined
}

const invitationLifetimeMilliseconds = 7 * 24 * 60 * 60 * 1_000

// Reviewed identity and invitation invariants

const normalizedEmail = (value: string): string =>
  value.trim().toLocaleLowerCase('en-US')

const hasExactlyRole = (
  roles: readonly MunicipalityOrganizationRole[],
  expected: MunicipalityOrganizationRole,
): boolean => roles.length === 1 && roles[0] === expected

const requireActionableRole = (
  entry: IdentityMigrationPlanEntry,
): MunicipalityOrganizationRole => {
  if (!entry.organizationRole) {
    throw new MigrationOperationalError(
      'IDENTITY_ROLE_MISSING',
      'Actionable identity entry is missing its reviewed organization role',
    )
  }
  return entry.organizationRole
}

const assertInvitationIdentity = (
  invitation: OrganizationInvitation,
  email: string,
  role: MunicipalityOrganizationRole,
): void => {
  if (
    normalizedEmail(invitation.email) !== normalizedEmail(email) ||
    !hasExactlyRole(invitation.roles, role)
  ) {
    throw new MigrationOperationalError(
      'IDENTITY_INVITATION_CONFLICT',
      'Existing Logto invitation disagrees with the reviewed identity decision',
    )
  }
}

/**
 * Reconciles only reviewed Logto coordinates. Existing users are selected by
 * explicit user ID, and new users become eligible only through their accepted
 * one-time invitation. Email is never used to select an existing account.
 */
export const createLogtoIdentityMigrationDirectory = (
  options: LogtoIdentityMigrationDirectoryOptions,
): IdentityMigrationDirectoryPort => {
  if (!options.inviterId.trim()) {
    throw new MigrationOperationalError(
      'IDENTITY_INVITER_REQUIRED',
      'Identity invitations require an explicit Logto inviter user ID',
    )
  }
  if (options.hmacKey.length < 32) {
    throw new MigrationOperationalError(
      'IDENTITY_HMAC_KEY_INVALID',
      'Identity provider verification requires a 32-character migration HMAC key',
    )
  }

  const now = options.now ?? (() => new Date())

  // Existing Logto users and roles

  const assertOrganizationExists = async (
    organizationId: string,
  ): Promise<void> => {
    const organizations = await options.management.listOrganizations()
    if (!organizations.some(({ id }) => id === organizationId)) {
      throw new MigrationOperationalError(
        'IDENTITY_LOGTO_ORGANIZATION_NOT_FOUND',
        'Reviewed Logto organization does not exist',
      )
    }
  }

  const resolveRoleId = async (
    role: MunicipalityOrganizationRole,
  ): Promise<string> => {
    const matches = (await options.management.listOrganizationRoles()).filter(
      (candidate) => candidate.type === 'User' && candidate.name === role,
    )
    if (matches.length !== 1) {
      throw new MigrationOperationalError(
        'IDENTITY_LOGTO_ROLE_NOT_FOUND',
        'Reviewed Logto organization role is missing or ambiguous',
      )
    }
    const roleId = matches[0]?.id
    if (!roleId) {
      throw new MigrationOperationalError(
        'IDENTITY_LOGTO_ROLE_NOT_FOUND',
        'Reviewed Logto organization role is missing or ambiguous',
      )
    }
    return roleId
  }

  const reconcileExistingUser = async (
    organizationId: string,
    entry: IdentityMigrationPlanEntry,
  ): Promise<IdentityDirectoryResolution> => {
    const userId = entry.existingLogtoUserId
    if (!userId) {
      throw new MigrationOperationalError(
        'IDENTITY_LOGTO_USER_ID_MISSING',
        'Existing-user migration requires an explicit Logto user ID',
      )
    }
    const role = requireActionableRole(entry)
    const [users, roleId] = await Promise.all([
      options.management.listUsers(),
      resolveRoleId(role),
      assertOrganizationExists(organizationId),
    ])
    if (!users.some(({ id }) => id === userId)) {
      throw new MigrationOperationalError(
        'IDENTITY_LOGTO_USER_NOT_FOUND',
        'Explicitly reviewed Logto user does not exist',
      )
    }

    const memberIds =
      await options.management.listOrganizationUserIds(organizationId)
    if (!memberIds.includes(userId)) {
      await options.management.addOrganizationUsers(organizationId, [userId])
    }
    const currentRoleIds = await options.management.listOrganizationUserRoleIds(
      organizationId,
      userId,
    )
    if (currentRoleIds.length !== 1 || currentRoleIds[0] !== roleId) {
      await options.management.replaceOrganizationUserRoles(
        organizationId,
        userId,
        [roleId],
      )
    }

    const member = (await options.memberships.listMembers(organizationId)).find(
      ({ id }) => id === userId,
    )
    if (!member || member.isSuspended || !hasExactlyRole(member.roles, role)) {
      throw new MigrationOperationalError(
        'IDENTITY_LOGTO_MEMBERSHIP_RECONCILIATION_FAILED',
        'Explicit Logto user is not an active member with exactly the reviewed role',
      )
    }
    return { status: 'ready', logtoUserId: userId, invitationId: null }
  }

  // One-time invitation acceptance
  const reconcileInvitation = async (
    organizationId: string,
    entry: IdentityMigrationPlanEntry,
  ): Promise<IdentityDirectoryResolution> => {
    const invitationIntent = entry.invitation
    if (!invitationIntent) {
      throw new MigrationOperationalError(
        'IDENTITY_INVITATION_INTENT_MISSING',
        'Invitation migration is missing its reviewed invitation intent',
      )
    }
    const role = requireActionableRole(entry)
    await assertOrganizationExists(organizationId)
    const invitations =
      await options.memberships.listInvitations(organizationId)
    const matching = invitations.filter(
      ({ email }) =>
        normalizedEmail(email) === normalizedEmail(invitationIntent.email),
    )
    if (matching.length > 1) {
      throw new MigrationOperationalError(
        'IDENTITY_INVITATION_AMBIGUOUS',
        'Multiple Logto invitations match one reviewed identity',
      )
    }

    let invitation = matching[0]
    if (!invitation) {
      invitation = await options.memberships.createInvitation({
        organizationId,
        inviterId: options.inviterId,
        email: invitationIntent.email,
        role,
        expiresAt: new Date(now().getTime() + invitationLifetimeMilliseconds),
        locale: 'uk',
      })
    }
    assertInvitationIdentity(invitation, invitationIntent.email, role)

    if (invitation.status === 'pending') {
      if (invitation.expiresAt.getTime() <= now().getTime()) {
        throw new MigrationOperationalError(
          'IDENTITY_INVITATION_EXPIRED',
          'Pending Logto invitation is no longer valid',
        )
      }
      return { status: 'invitation-pending', invitationId: invitation.id }
    }
    if (invitation.status !== 'accepted' || !invitation.acceptedUserId) {
      throw new MigrationOperationalError(
        'IDENTITY_INVITATION_NOT_ACCEPTABLE',
        'Reviewed Logto invitation is expired, revoked, or invalid',
      )
    }

    const acceptedMember = (
      await options.memberships.listMembers(organizationId)
    ).find(({ id }) => id === invitation.acceptedUserId)
    if (
      acceptedMember &&
      !acceptedMember.isSuspended &&
      !hasExactlyRole(acceptedMember.roles, role)
    ) {
      await options.memberships.replaceMemberRole(
        organizationId,
        invitation.acceptedUserId,
        role,
      )
    }
    let evidence: OrganizationInvitationAcceptanceEvidence
    try {
      evidence = await verifyOrganizationInvitationAcceptance(
        options.memberships,
        {
          organizationId,
          invitationId: invitation.id,
          email: invitationIntent.email,
          role,
        },
      )
    } catch (error) {
      if (error instanceof OrganizationInvitationAcceptanceError) {
        throw new MigrationOperationalError(
          'IDENTITY_INVITATION_ACCEPTANCE_MISMATCH',
          'Accepted Logto invitation does not match the reviewed identity and role',
        )
      }
      throw error
    }
    return {
      status: 'ready',
      logtoUserId: evidence.userId,
      invitationId: evidence.invitationId,
    }
  }

  return {
    resolveEntry: ({ logtoOrganizationId, entry }) => {
      if (entry.action === 'link-existing-logto-user') {
        return reconcileExistingUser(logtoOrganizationId, entry)
      }
      if (entry.action === 'invite-new') {
        return reconcileInvitation(logtoOrganizationId, entry)
      }
      throw new MigrationOperationalError(
        'IDENTITY_ACTION_NOT_EXECUTABLE',
        'Manual-review and disabled identities cannot reach the Logto adapter',
      )
    },

    async verifyProviderIdentity(input) {
      const subject = await options.linkedIdentities.readLinkedSubject(
        input.logtoUserId,
        input.connectorTarget,
      )
      if (subject === null) {
        return 'link-pending'
      }
      try {
        await verifyExplicitLinkedIdentity(
          { readLinkedSubject: async () => subject },
          {
            userId: input.logtoUserId,
            providerKey: input.providerKey,
            connectorTarget: input.connectorTarget,
            expectedSubjectFingerprint: input.expectedSubjectFingerprint,
          },
          options.hmacKey,
        )
      } catch {
        throw new MigrationOperationalError(
          'IDENTITY_PROVIDER_FINGERPRINT_MISMATCH',
          'Explicit Logto provider link does not match the reviewed HMAC fingerprint',
        )
      }
      return 'verified'
    },
  }
}
