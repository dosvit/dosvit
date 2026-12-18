import { LogtoManagementApiError } from '@dosvit/auth-logto/management-api'
import type {
  MunicipalityOrganizationRole,
  OrganizationInvitation,
  OrganizationMembershipPort,
} from '@dosvit/auth-logto/organization-membership'
import type {
  LogtoMembershipOperation,
  LogtoMembershipOperationFailureCode,
  LogtoMembershipOperationKind,
  LogtoMembershipOperationRepository,
} from '@dosvit/database/logto-membership-operations'

export const organizationMembershipMutationErrorCodes = [
  'IDEMPOTENCY_CONFLICT',
  'RECONCILIATION_REQUIRED',
  'REMOTE_NOT_FOUND',
  'REMOTE_CONFLICT',
  'REMOTE_UNAVAILABLE',
] as const

export type OrganizationMembershipMutationErrorCode =
  (typeof organizationMembershipMutationErrorCodes)[number]

export class OrganizationMembershipMutationError extends Error {
  readonly code: OrganizationMembershipMutationErrorCode
  override readonly cause: unknown

  constructor(
    code: OrganizationMembershipMutationErrorCode,
    message: string,
    cause?: unknown,
  ) {
    super(message)
    this.name = 'OrganizationMembershipMutationError'
    this.code = code
    this.cause = cause
  }
}

export type OrganizationMembershipMutationContext = {
  readonly municipalityId: string
  readonly organizationId: string
  readonly actor: {
    readonly id: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
  readonly membership: OrganizationMembershipPort
  readonly journal: LogtoMembershipOperationRepository
}

type AcquiredOperation = {
  readonly acquired: boolean
  readonly operation: LogtoMembershipOperation
}

type AcquireOperationInput = {
  readonly id: string
  readonly idempotencyInput: string
} & (
  | {
      readonly kind: 'invite'
      readonly desiredRole: MunicipalityOrganizationRole
      readonly invitationExpiresAt: Date
    }
  | {
      readonly kind: 'update-role'
      readonly desiredRole: MunicipalityOrganizationRole
    }
  | {
      readonly kind: 'remove-member' | 'revoke-invitation' | 'resend-invitation'
    }
)

type RemoteFailure = {
  readonly journalCode: LogtoMembershipOperationFailureCode
  readonly outcome: 'rejected' | 'ambiguous'
  readonly error: OrganizationMembershipMutationError
}

const hasExactlyRole = (
  roles: readonly MunicipalityOrganizationRole[],
  expected: MunicipalityOrganizationRole,
): boolean => roles.length === 1 && roles[0] === expected

const normalizedEmail = (value: string): string =>
  value.trim().toLocaleLowerCase('en-US')

const operationIdentity = (
  kind: LogtoMembershipOperationKind,
  input: Readonly<Record<string, string | number>>,
): string => JSON.stringify({ kind, ...input })

const acquire = async (
  context: OrganizationMembershipMutationContext,
  input: AcquireOperationInput,
): Promise<AcquiredOperation> => {
  let result: Awaited<ReturnType<LogtoMembershipOperationRepository['acquire']>>
  try {
    result = await context.journal.acquire({
      id: input.id,
      municipalityId: context.municipalityId,
      organizationId: context.organizationId,
      actor: context.actor,
      requestId: context.requestId,
      idempotencyInput: input.idempotencyInput,
      occurredAt: context.occurredAt,
      ...(input.kind === 'invite'
        ? {
            kind: input.kind,
            desiredRole: input.desiredRole,
            invitationExpiresAt: input.invitationExpiresAt,
          }
        : input.kind === 'update-role'
          ? {
              kind: input.kind,
              desiredRole: input.desiredRole,
            }
          : { kind: input.kind }),
    })
  } catch (error) {
    throw new OrganizationMembershipMutationError(
      'REMOTE_UNAVAILABLE',
      'The membership operation journal is unavailable.',
      error,
    )
  }

  if (result.kind === 'conflict') {
    throw new OrganizationMembershipMutationError(
      'IDEMPOTENCY_CONFLICT',
      'The operation ID was already used for another membership mutation.',
    )
  }
  return {
    acquired: result.kind === 'acquired',
    operation: result.operation,
  }
}

const settle = async (
  context: OrganizationMembershipMutationContext,
  operation: LogtoMembershipOperation,
  input:
    | {
        readonly outcome: 'applied'
        readonly remoteTargetId?: string
      }
    | {
        readonly outcome: 'rejected' | 'ambiguous'
        readonly failureCode: LogtoMembershipOperationFailureCode
      },
): Promise<LogtoMembershipOperation> => {
  try {
    const result = await context.journal.settle({
      operationId: operation.id,
      municipalityId: context.municipalityId,
      settledAt: new Date(),
      ...input,
    })
    if (result.kind !== 'settled') {
      throw new Error(`Membership journal settlement failed: ${result.kind}`)
    }
    return result.operation
  } catch (error) {
    throw new OrganizationMembershipMutationError(
      'RECONCILIATION_REQUIRED',
      'The remote outcome could not be committed to the operation journal.',
      error,
    )
  }
}

const classifyRemoteFailure = (error: unknown): RemoteFailure => {
  if (error instanceof LogtoManagementApiError) {
    if (error.status === 404) {
      return {
        outcome: 'rejected',
        journalCode: 'remote-not-found',
        error: new OrganizationMembershipMutationError(
          'REMOTE_NOT_FOUND',
          'The Logto membership target was not found.',
          error,
        ),
      }
    }
    if ([400, 409, 422].includes(error.status)) {
      return {
        outcome: 'rejected',
        journalCode: 'remote-conflict',
        error: new OrganizationMembershipMutationError(
          'REMOTE_CONFLICT',
          'Logto rejected the membership mutation.',
          error,
        ),
      }
    }
    if (error.status === 401 || error.status === 403) {
      return {
        outcome: 'rejected',
        journalCode: 'remote-authorization',
        error: new OrganizationMembershipMutationError(
          'REMOTE_UNAVAILABLE',
          'Logto rejected the server membership credentials.',
          error,
        ),
      }
    }
  }

  return {
    outcome: 'ambiguous',
    journalCode: 'remote-outcome-unknown',
    error: new OrganizationMembershipMutationError(
      'REMOTE_UNAVAILABLE',
      'Logto did not return a definitive membership mutation outcome.',
      error,
    ),
  }
}

const failureFromJournal = (
  operation: LogtoMembershipOperation,
): OrganizationMembershipMutationError => {
  switch (operation.failureCode) {
    case 'remote-not-found':
      return new OrganizationMembershipMutationError(
        'REMOTE_NOT_FOUND',
        'The recorded Logto mutation target was not found.',
      )
    case 'remote-conflict':
      return new OrganizationMembershipMutationError(
        'REMOTE_CONFLICT',
        'The recorded Logto mutation was rejected.',
      )
    case 'remote-authorization':
      return new OrganizationMembershipMutationError(
        'REMOTE_UNAVAILABLE',
        'The recorded Logto mutation was not authorized.',
      )
    default:
      return new OrganizationMembershipMutationError(
        'RECONCILIATION_REQUIRED',
        'The membership operation has an ambiguous external outcome.',
      )
  }
}

const executeFirstDispatch = async <Result>(
  context: OrganizationMembershipMutationContext,
  operation: LogtoMembershipOperation,
  remoteMutation: () => Promise<Result>,
  remoteTargetId: (result: Result) => string | undefined = () => undefined,
): Promise<Result> => {
  let result: Result
  try {
    result = await remoteMutation()
  } catch (error) {
    const failure = classifyRemoteFailure(error)
    await settle(context, operation, {
      outcome: failure.outcome,
      failureCode: failure.journalCode,
    })
    throw failure.error
  }

  const targetId = remoteTargetId(result)
  await settle(context, operation, {
    outcome: 'applied',
    ...(targetId ? { remoteTargetId: targetId } : {}),
  })
  return result
}

const markReconciliationRequired = async (
  context: OrganizationMembershipMutationContext,
  operation: LogtoMembershipOperation,
): Promise<never> => {
  if (operation.status === 'pending') {
    await settle(context, operation, {
      outcome: 'ambiguous',
      failureCode: 'reconciliation-inconclusive',
    })
  }
  throw new OrganizationMembershipMutationError(
    'RECONCILIATION_REQUIRED',
    'The membership operation needs explicit reconciliation before any retry.',
  )
}

const requireExistingMayReconcile = (
  operation: LogtoMembershipOperation,
): void => {
  if (operation.status === 'rejected') throw failureFromJournal(operation)
}

export const executeOrganizationInvitation = async (
  context: OrganizationMembershipMutationContext,
  input: {
    readonly operationId: string
    readonly email: string
    readonly role: MunicipalityOrganizationRole
    readonly expiresInDays: number
  },
): Promise<OrganizationInvitation> => {
  const expiresAt = new Date(
    context.occurredAt.getTime() + input.expiresInDays * 24 * 60 * 60 * 1_000,
  )
  const acquired = await acquire(context, {
    id: input.operationId,
    kind: 'invite',
    desiredRole: input.role,
    invitationExpiresAt: expiresAt,
    idempotencyInput: operationIdentity('invite', {
      email: input.email,
      role: input.role,
      expiresInDays: input.expiresInDays,
    }),
  })

  if (acquired.acquired) {
    return executeFirstDispatch(
      context,
      acquired.operation,
      () =>
        context.membership.createInvitation({
          organizationId: context.organizationId,
          inviterId: context.actor.subject,
          email: input.email,
          role: input.role,
          expiresAt: acquired.operation.invitationExpiresAt ?? expiresAt,
          locale: 'uk',
        }),
      (invitation) => invitation.id,
    )
  }

  requireExistingMayReconcile(acquired.operation)
  const invitations = await context.membership.listInvitations(
    context.organizationId,
  )
  if (acquired.operation.status === 'applied') {
    const invitation = invitations.find(
      ({ id }) => id === acquired.operation.remoteTargetId,
    )
    if (invitation) return invitation
    return markReconciliationRequired(context, acquired.operation)
  }

  const matches = invitations.filter(
    (invitation) =>
      normalizedEmail(invitation.email) === normalizedEmail(input.email) &&
      invitation.inviterId === context.actor.subject &&
      hasExactlyRole(invitation.roles, input.role) &&
      invitation.expiresAt.getTime() ===
        acquired.operation.invitationExpiresAt?.getTime(),
  )
  const invitation = matches.length === 1 ? matches[0] : undefined
  if (!invitation) {
    return markReconciliationRequired(context, acquired.operation)
  }
  await settle(context, acquired.operation, {
    outcome: 'applied',
    remoteTargetId: invitation.id,
  })
  return invitation
}

const executeVoidMutation = async (
  context: OrganizationMembershipMutationContext,
  input: {
    readonly operationId: string
    readonly idempotencyInput: string
    readonly remoteMutation: () => Promise<void>
    readonly reconcile: () => Promise<boolean>
  } & (
    | {
        readonly kind: 'update-role'
        readonly desiredRole: MunicipalityOrganizationRole
      }
    | {
        readonly kind:
          | 'remove-member'
          | 'revoke-invitation'
          | 'resend-invitation'
      }
  ),
): Promise<void> => {
  const acquired = await acquire(
    context,
    input.kind === 'update-role'
      ? {
          id: input.operationId,
          kind: input.kind,
          idempotencyInput: input.idempotencyInput,
          desiredRole: input.desiredRole,
        }
      : {
          id: input.operationId,
          kind: input.kind,
          idempotencyInput: input.idempotencyInput,
        },
  )
  if (acquired.acquired) {
    await executeFirstDispatch(
      context,
      acquired.operation,
      input.remoteMutation,
    )
    return
  }

  requireExistingMayReconcile(acquired.operation)
  if (acquired.operation.status === 'applied') return
  if (input.kind === 'resend-invitation') {
    return markReconciliationRequired(context, acquired.operation)
  }

  let applied: boolean
  try {
    applied = await input.reconcile()
  } catch (error) {
    throw new OrganizationMembershipMutationError(
      'REMOTE_UNAVAILABLE',
      'Logto reconciliation is temporarily unavailable.',
      error,
    )
  }
  if (!applied) return markReconciliationRequired(context, acquired.operation)
  await settle(context, acquired.operation, { outcome: 'applied' })
}

export const executeOrganizationMemberRoleUpdate = (
  context: OrganizationMembershipMutationContext,
  input: {
    readonly operationId: string
    readonly userId: string
    readonly role: MunicipalityOrganizationRole
  },
): Promise<void> =>
  executeVoidMutation(context, {
    operationId: input.operationId,
    kind: 'update-role',
    desiredRole: input.role,
    idempotencyInput: operationIdentity('update-role', {
      userId: input.userId,
      role: input.role,
    }),
    remoteMutation: () =>
      context.membership.replaceMemberRole(
        context.organizationId,
        input.userId,
        input.role,
      ),
    reconcile: async () => {
      const members = await context.membership.listMembers(
        context.organizationId,
      )
      const member = members.find(({ id }) => id === input.userId)
      return member ? hasExactlyRole(member.roles, input.role) : false
    },
  })

export const executeOrganizationMemberRemoval = (
  context: OrganizationMembershipMutationContext,
  input: { readonly operationId: string; readonly userId: string },
): Promise<void> =>
  executeVoidMutation(context, {
    operationId: input.operationId,
    kind: 'remove-member',
    idempotencyInput: operationIdentity('remove-member', {
      userId: input.userId,
    }),
    remoteMutation: () =>
      context.membership.removeMember(context.organizationId, input.userId),
    reconcile: async () => {
      const members = await context.membership.listMembers(
        context.organizationId,
      )
      return !members.some(({ id }) => id === input.userId)
    },
  })

export const executeOrganizationInvitationRevocation = (
  context: OrganizationMembershipMutationContext,
  input: { readonly operationId: string; readonly invitationId: string },
): Promise<void> =>
  executeVoidMutation(context, {
    operationId: input.operationId,
    kind: 'revoke-invitation',
    idempotencyInput: operationIdentity('revoke-invitation', {
      invitationId: input.invitationId,
    }),
    remoteMutation: () =>
      context.membership.revokeInvitation(
        context.organizationId,
        input.invitationId,
      ),
    reconcile: async () => {
      const invitations = await context.membership.listInvitations(
        context.organizationId,
      )
      return invitations.some(
        ({ id, status }) => id === input.invitationId && status === 'revoked',
      )
    },
  })

export const executeOrganizationInvitationResend = (
  context: OrganizationMembershipMutationContext,
  input: { readonly operationId: string; readonly invitationId: string },
): Promise<void> =>
  executeVoidMutation(context, {
    operationId: input.operationId,
    kind: 'resend-invitation',
    idempotencyInput: operationIdentity('resend-invitation', {
      invitationId: input.invitationId,
    }),
    remoteMutation: () =>
      context.membership.resendInvitation(
        context.organizationId,
        input.invitationId,
      ),
    // Logto exposes no delivery event or idempotency key for this endpoint.
    // A retry must therefore remain ambiguous instead of sending twice.
    reconcile: async () => false,
  })
