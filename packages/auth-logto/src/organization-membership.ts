import { createManagementApi } from '@logto/api/management'

import { LOGTO_OSS_MANAGEMENT_API_INDICATOR } from './config'
import {
  LogtoManagementApiError,
  type RemoteLogtoManagementOptions,
} from './management-api'

export const municipalityOrganizationRoles = [
  'member',
  'manager',
  'admin',
] as const

export type MunicipalityOrganizationRole =
  (typeof municipalityOrganizationRoles)[number]

export type OrganizationMember = {
  readonly id: string
  readonly displayName: string
  readonly email: string | null
  readonly avatarUrl: string | null
  readonly roles: readonly MunicipalityOrganizationRole[]
  readonly isSuspended: boolean
  readonly lastSignInAt: Date | null
  readonly createdAt: Date
}

export type OrganizationInvitationStatus =
  | 'pending'
  | 'accepted'
  | 'expired'
  | 'revoked'

export type OrganizationInvitation = {
  readonly id: string
  readonly email: string
  readonly status: OrganizationInvitationStatus
  readonly roles: readonly MunicipalityOrganizationRole[]
  readonly inviterId: string | null
  readonly acceptedUserId: string | null
  readonly createdAt: Date
  readonly expiresAt: Date
}

export type CreateOrganizationInvitationInput = {
  readonly organizationId: string
  readonly inviterId: string
  readonly email: string
  readonly role: MunicipalityOrganizationRole
  readonly expiresAt: Date
  readonly locale: string
}

export type OrganizationInvitationAcceptanceExpectation = {
  readonly organizationId: string
  readonly invitationId: string
  readonly email: string
  readonly role: MunicipalityOrganizationRole
}

export type OrganizationInvitationAcceptanceEvidence = {
  readonly organizationId: string
  readonly invitationId: string
  readonly userId: string
  readonly email: string
  readonly role: MunicipalityOrganizationRole
}

export class OrganizationInvitationAcceptanceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OrganizationInvitationAcceptanceError'
  }
}

/**
 * The municipality administration surface only needs this subset of Logto's
 * Management API. Organization IDs always come from the resolved tenant.
 */
export type OrganizationMembershipPort = {
  listMembers(organizationId: string): Promise<readonly OrganizationMember[]>
  listInvitations(
    organizationId: string,
  ): Promise<readonly OrganizationInvitation[]>
  createInvitation(
    input: CreateOrganizationInvitationInput,
  ): Promise<OrganizationInvitation>
  replaceMemberRole(
    organizationId: string,
    userId: string,
    role: MunicipalityOrganizationRole,
  ): Promise<void>
  removeMember(organizationId: string, userId: string): Promise<void>
  revokeInvitation(organizationId: string, invitationId: string): Promise<void>
  resendInvitation(organizationId: string, invitationId: string): Promise<void>
}

export const organizationMembershipOperationNames = {
  createInvitation: 'logto.membership.create-invitation',
  listInvitations: 'logto.membership.list-invitations',
  listMembers: 'logto.membership.list-members',
  removeMember: 'logto.membership.remove-member',
  replaceMemberRole: 'logto.membership.replace-member-role',
  resendInvitation: 'logto.membership.resend-invitation',
  revokeInvitation: 'logto.membership.revoke-invitation',
} as const

export type OrganizationMembershipOperation =
  (typeof organizationMembershipOperationNames)[keyof typeof organizationMembershipOperationNames]

export type OrganizationMembershipObserver = {
  readonly run: <Value>(
    operation: OrganizationMembershipOperation,
    task: () => Promise<Value>,
  ) => Promise<Value>
}

/**
 * Adds bounded operation telemetry without exposing municipality, user,
 * invitation, or email values to the observer.
 */
export const observeOrganizationMembershipPort = (
  port: OrganizationMembershipPort,
  observer: OrganizationMembershipObserver,
): OrganizationMembershipPort => ({
  listMembers: (organizationId) =>
    observer.run(organizationMembershipOperationNames.listMembers, () =>
      port.listMembers(organizationId),
    ),
  listInvitations: (organizationId) =>
    observer.run(organizationMembershipOperationNames.listInvitations, () =>
      port.listInvitations(organizationId),
    ),
  createInvitation: (input) =>
    observer.run(organizationMembershipOperationNames.createInvitation, () =>
      port.createInvitation(input),
    ),
  replaceMemberRole: (organizationId, userId, role) =>
    observer.run(organizationMembershipOperationNames.replaceMemberRole, () =>
      port.replaceMemberRole(organizationId, userId, role),
    ),
  removeMember: (organizationId, userId) =>
    observer.run(organizationMembershipOperationNames.removeMember, () =>
      port.removeMember(organizationId, userId),
    ),
  revokeInvitation: (organizationId, invitationId) =>
    observer.run(organizationMembershipOperationNames.revokeInvitation, () =>
      port.revokeInvitation(organizationId, invitationId),
    ),
  resendInvitation: (organizationId, invitationId) =>
    observer.run(organizationMembershipOperationNames.resendInvitation, () =>
      port.resendInvitation(organizationId, invitationId),
    ),
})

const normalizedEmail = (value: string): string =>
  value.trim().toLocaleLowerCase('en-US')

const hasExactlyRole = (
  roles: readonly MunicipalityOrganizationRole[],
  expected: MunicipalityOrganizationRole,
): boolean => roles.length === 1 && roles[0] === expected

/**
 * Produces deployment evidence only after Logto shows the one-time invitation
 * as accepted and the resulting organization member has the expected identity
 * and least-privilege role. This function never accepts an email match as an
 * implicit account link: the invitation's acceptedUserId must name the member.
 */
export const verifyOrganizationInvitationAcceptance = async (
  port: OrganizationMembershipPort,
  expectation: OrganizationInvitationAcceptanceExpectation,
): Promise<OrganizationInvitationAcceptanceEvidence> => {
  const [invitations, members] = await Promise.all([
    port.listInvitations(expectation.organizationId),
    port.listMembers(expectation.organizationId),
  ])
  const invitation = invitations.find(
    ({ id }) => id === expectation.invitationId,
  )

  if (!invitation) {
    throw new OrganizationInvitationAcceptanceError(
      'The invitation does not exist in the expected municipality organization.',
    )
  }
  if (invitation.status !== 'accepted' || !invitation.acceptedUserId) {
    throw new OrganizationInvitationAcceptanceError(
      'The municipality invitation has not been accepted.',
    )
  }
  if (
    normalizedEmail(invitation.email) !== normalizedEmail(expectation.email)
  ) {
    throw new OrganizationInvitationAcceptanceError(
      'The accepted invitation email does not match the expected identity.',
    )
  }
  if (!hasExactlyRole(invitation.roles, expectation.role)) {
    throw new OrganizationInvitationAcceptanceError(
      'The accepted invitation does not grant exactly the expected role.',
    )
  }

  const member = members.find(({ id }) => id === invitation.acceptedUserId)
  if (!member || member.isSuspended) {
    throw new OrganizationInvitationAcceptanceError(
      'The accepted invitation is not backed by an active organization member.',
    )
  }
  if (
    member.email === null ||
    normalizedEmail(member.email) !== normalizedEmail(expectation.email)
  ) {
    throw new OrganizationInvitationAcceptanceError(
      'The accepted organization member email does not match the invitation.',
    )
  }
  if (!hasExactlyRole(member.roles, expectation.role)) {
    throw new OrganizationInvitationAcceptanceError(
      'The accepted organization member does not have exactly the expected role.',
    )
  }

  return {
    organizationId: expectation.organizationId,
    invitationId: invitation.id,
    userId: member.id,
    email: normalizedEmail(member.email),
    role: expectation.role,
  }
}

type ManagementApiClient = ReturnType<typeof createManagementApi>['apiClient']

const requireData = <Data>(
  operation: string,
  result: {
    readonly data?: Data
    readonly response: Response
  },
): Data => {
  if (!result.response.ok || result.data === undefined) {
    throw new LogtoManagementApiError(operation, result.response.status)
  }

  return result.data
}

const requireSuccess = (
  operation: string,
  result: { readonly response: Response },
): void => {
  if (!result.response.ok) {
    throw new LogtoManagementApiError(operation, result.response.status)
  }
}

const listEveryPage = async <Item>(
  readPage: (page: number, pageSize: number) => Promise<readonly Item[]>,
): Promise<readonly Item[]> => {
  const pageSize = 100
  const items: Item[] = []

  for (let page = 1; ; page += 1) {
    const current = await readPage(page, pageSize)
    items.push(...current)
    if (current.length < pageSize) {
      return items
    }
  }
}

const isMunicipalityRole = (
  value: string,
): value is MunicipalityOrganizationRole =>
  municipalityOrganizationRoles.some((role) => role === value)

const mapRoles = (
  roles: readonly { readonly name: string }[],
): readonly MunicipalityOrganizationRole[] =>
  municipalityOrganizationRoles.filter((role) =>
    roles.some(({ name }) => name === role),
  )

const mapMember = (member: {
  readonly id: string
  readonly username: string | null
  readonly primaryEmail: string | null
  readonly name: string | null
  readonly avatar: string | null
  readonly organizationRoles: readonly { readonly name: string }[]
  readonly isSuspended: boolean
  readonly lastSignInAt: number | null
  readonly createdAt: number
}): OrganizationMember => ({
  id: member.id,
  displayName:
    member.name ?? member.primaryEmail ?? member.username ?? member.id,
  email: member.primaryEmail,
  avatarUrl: member.avatar,
  roles: mapRoles(member.organizationRoles),
  isSuspended: member.isSuspended,
  lastSignInAt:
    member.lastSignInAt === null ? null : new Date(member.lastSignInAt),
  createdAt: new Date(member.createdAt),
})

const invitationStatus = {
  Pending: 'pending',
  Accepted: 'accepted',
  Expired: 'expired',
  Revoked: 'revoked',
} as const

const mapInvitation = (invitation: {
  readonly id: string
  readonly invitee: string
  readonly status: keyof typeof invitationStatus
  readonly organizationRoles: readonly { readonly name: string }[]
  readonly inviterId: string | null
  readonly acceptedUserId: string | null
  readonly createdAt: number
  readonly expiresAt: number
}): OrganizationInvitation => ({
  id: invitation.id,
  email: invitation.invitee,
  status: invitationStatus[invitation.status],
  roles: mapRoles(invitation.organizationRoles),
  inviterId: invitation.inviterId,
  acceptedUserId: invitation.acceptedUserId,
  createdAt: new Date(invitation.createdAt),
  expiresAt: new Date(invitation.expiresAt),
})

const requireInvitationInOrganization = async (
  client: ManagementApiClient,
  organizationId: string,
  invitationId: string,
): Promise<void> => {
  const result = await client.GET('/api/organization-invitations/{id}', {
    params: { path: { id: invitationId } },
  })
  const invitation = requireData('get organization invitation', result)

  if (invitation.organizationId !== organizationId) {
    throw new LogtoManagementApiError('get organization invitation', 404)
  }
}

const resolveRoleId = async (
  client: ManagementApiClient,
  role: MunicipalityOrganizationRole,
): Promise<string> => {
  const roles = await listEveryPage(async (page, pageSize) => {
    const result = await client.GET('/api/organization-roles', {
      params: { query: { page, page_size: pageSize } },
    })
    return requireData('list organization roles', result)
  })
  const match = roles.find(
    (candidate) =>
      candidate.type === 'User' &&
      isMunicipalityRole(candidate.name) &&
      candidate.name === role,
  )

  if (!match) {
    throw new LogtoManagementApiError(`resolve ${role} organization role`, 404)
  }

  return match.id
}

export const createOrganizationMembershipPort = (
  client: ManagementApiClient,
): OrganizationMembershipPort => ({
  listMembers: (organizationId) =>
    listEveryPage(async (page, pageSize) => {
      const result = await client.GET('/api/organizations/{id}/users', {
        params: {
          path: { id: organizationId },
          query: { page, page_size: pageSize },
        },
      })
      return requireData('list organization members', result).map(mapMember)
    }),

  async listInvitations(organizationId) {
    const result = await client.GET('/api/organization-invitations', {
      params: { query: { organizationId } },
    })
    return requireData('list organization invitations', result)
      .filter((invitation) => invitation.organizationId === organizationId)
      .map(mapInvitation)
  },

  async createInvitation(input) {
    const organizationRoleId = await resolveRoleId(client, input.role)
    const result = await client.POST('/api/organization-invitations', {
      body: {
        inviterId: input.inviterId,
        invitee: input.email,
        organizationId: input.organizationId,
        expiresAt: input.expiresAt.getTime(),
        organizationRoleIds: [organizationRoleId],
        messagePayload: { locale: input.locale },
      },
    })
    return mapInvitation(requireData('create organization invitation', result))
  },

  async replaceMemberRole(organizationId, userId, role) {
    const result = await client.PUT(
      '/api/organizations/{id}/users/{userId}/roles',
      {
        params: { path: { id: organizationId, userId } },
        body: { organizationRoleNames: [role] },
      },
    )
    requireSuccess('replace organization member role', result)
  },

  async removeMember(organizationId, userId) {
    const result = await client.DELETE(
      '/api/organizations/{id}/users/{userId}',
      { params: { path: { id: organizationId, userId } } },
    )
    requireSuccess('remove organization member', result)
  },

  async revokeInvitation(organizationId, invitationId) {
    await requireInvitationInOrganization(client, organizationId, invitationId)
    const result = await client.PUT(
      '/api/organization-invitations/{id}/status',
      {
        params: { path: { id: invitationId } },
        body: { status: 'Revoked' },
      },
    )
    requireData('revoke organization invitation', result)
  },

  async resendInvitation(organizationId, invitationId) {
    await requireInvitationInOrganization(client, organizationId, invitationId)
    const result = await client.POST(
      '/api/organization-invitations/{id}/message',
      {
        params: { path: { id: invitationId } },
        body: { locale: 'uk' },
      },
    )
    requireSuccess('resend organization invitation', result)
  },
})

/** Creates the server-only Logto membership adapter used by the DOSVIT API. */
export const createRemoteOrganizationMembershipPort = ({
  apiIndicator,
  clientId,
  clientSecret,
  endpoint,
}: RemoteLogtoManagementOptions): OrganizationMembershipPort => {
  const normalizedEndpoint = endpoint.replace(/\/+$/, '')
  const { apiClient } = createManagementApi('default', {
    clientId,
    clientSecret,
    baseUrl: normalizedEndpoint,
    apiIndicator: apiIndicator ?? LOGTO_OSS_MANAGEMENT_API_INDICATOR,
  })

  return createOrganizationMembershipPort(apiClient)
}
