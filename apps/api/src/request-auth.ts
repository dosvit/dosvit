import {
  type LogtoActor,
  type LogtoOrganizationTokenVerifier,
  LogtoTokenError,
  readBearerToken,
  readUnverifiedTokenAudiences,
} from '@dosvit/auth-logto'
import {
  type DosvitOrganizationRole,
  dosvitOrganizationRoleApiScopes,
} from '@dosvit/auth-logto/access-policy'
import type { LogtoAdminIdTokenVerifier } from '@dosvit/auth-logto/admin-id-token'

export type VerifiedRequestActor = {
  readonly tokenKind: 'organization-access-token' | 'admin-id-token'
  readonly authorizationKind: 'municipality' | 'platform'
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type RequestTokenVerifiers = {
  readonly organizationToken?: {
    readonly audience: string
    /**
     * When set, an access token issued for this organization is accepted as
     * platform authorization for whichever municipality it is presented to.
     * Only platform operators hold membership there; the identity control
     * plane refuses municipality roles inside it.
     */
    readonly systemOrganizationId?: string
    readonly verifier: LogtoOrganizationTokenVerifier
  }
  readonly adminIdToken?: {
    readonly audience: string
    readonly systemOrganizationId: string
    readonly verifier: LogtoAdminIdTokenVerifier
  }
  /** Production-forbidden test runtimes may use process-random opaque tokens. */
  readonly testOrganizationToken?: LogtoOrganizationTokenVerifier
}

const selectVerifier = (
  token: string,
  verifiers: RequestTokenVerifiers,
): 'organization' | 'admin' | 'test' => {
  const organizationAudience = verifiers.organizationToken?.audience
  const adminAudience = verifiers.adminIdToken?.audience
  if (verifiers.testOrganizationToken) {
    if (organizationAudience !== undefined || adminAudience !== undefined) {
      throw new LogtoTokenError(
        'AMBIGUOUS_TOKEN',
        'Browser-regression and signed-token verification cannot be combined.',
      )
    }
    return 'test'
  }
  if (
    organizationAudience !== undefined &&
    organizationAudience === adminAudience
  ) {
    throw new LogtoTokenError(
      'AMBIGUOUS_TOKEN',
      'Bearer token audiences are ambiguously configured.',
    )
  }

  const audiences = readUnverifiedTokenAudiences(token)
  const matchesOrganization =
    organizationAudience !== undefined &&
    audiences.includes(organizationAudience)
  const matchesAdmin =
    adminAudience !== undefined && audiences.includes(adminAudience)

  if (matchesOrganization && matchesAdmin) {
    throw new LogtoTokenError(
      'AMBIGUOUS_TOKEN',
      'The bearer token matches multiple token contracts.',
    )
  }
  if (!matchesOrganization && !matchesAdmin) {
    throw new LogtoTokenError(
      'UNRECOGNIZED_TOKEN',
      'The bearer token does not match an accepted token contract.',
    )
  }

  return matchesOrganization ? 'organization' : 'admin'
}

const scopesForRoles = (
  roles: readonly DosvitOrganizationRole[],
): readonly string[] => [
  ...new Set(roles.flatMap((role) => dosvitOrganizationRoleApiScopes[role])),
]

/**
 * The verifier checks the organization claim itself. A token for the system
 * organization fails that check for every municipality, so it is verified a
 * second time against the system organization before it is refused.
 */
const verifyMunicipalityOrSystemToken = async (
  verifier: LogtoOrganizationTokenVerifier,
  token: string,
  expectedOrganizationId: string,
  systemOrganizationId: string | undefined,
): Promise<LogtoActor> => {
  try {
    return await verifier.verify(token, expectedOrganizationId)
  } catch (error) {
    if (
      systemOrganizationId === undefined ||
      !(error instanceof LogtoTokenError) ||
      error.code !== 'WRONG_ORGANIZATION'
    ) {
      throw error
    }
    return verifier.verify(token, systemOrganizationId)
  }
}

/**
 * Resolves authentication after hostname routing selects the municipality.
 * Unverified JWT metadata selects a verifier only; every returned actor comes
 * from one fully verified, audience-specific token contract.
 */
export const resolveRequestActor = async (
  request: Request,
  expectedOrganizationId: string | null,
  verifiers: RequestTokenVerifiers,
): Promise<VerifiedRequestActor | null> => {
  const token = readBearerToken(request.headers.get('authorization'))
  if (token === null) return null

  const selection = selectVerifier(token, verifiers)
  if (expectedOrganizationId === null) {
    throw new LogtoTokenError(
      'WRONG_ORGANIZATION',
      'The municipality is not bound to an identity organization.',
    )
  }

  if (selection === 'organization' || selection === 'test') {
    const verifier =
      selection === 'organization'
        ? verifiers.organizationToken?.verifier
        : verifiers.testOrganizationToken
    if (!verifier) {
      throw new LogtoTokenError(
        'UNRECOGNIZED_TOKEN',
        'Organization token verification is not configured.',
      )
    }
    const systemOrganizationId =
      selection === 'organization'
        ? verifiers.organizationToken?.systemOrganizationId
        : undefined
    const actor = await verifyMunicipalityOrSystemToken(
      verifier,
      token,
      expectedOrganizationId,
      systemOrganizationId,
    )
    if (actor.organizationId === expectedOrganizationId) {
      return {
        tokenKind: 'organization-access-token',
        authorizationKind: 'municipality',
        subject: actor.subject,
        organizationId: actor.organizationId,
        scopes: [...actor.scopes],
      }
    }
    if (
      systemOrganizationId !== undefined &&
      actor.organizationId === systemOrganizationId
    ) {
      // The token's own scopes, not the full operator policy: the client
      // that obtained it decided how much of the role to request.
      return {
        tokenKind: 'organization-access-token',
        authorizationKind: 'platform',
        subject: actor.subject,
        organizationId: expectedOrganizationId,
        scopes: [...actor.scopes],
      }
    }
    throw new LogtoTokenError(
      'WRONG_ORGANIZATION',
      'The access token belongs to another municipality.',
    )
  }

  const contract = verifiers.adminIdToken
  if (!contract) {
    throw new LogtoTokenError(
      'UNRECOGNIZED_TOKEN',
      'Admin ID-token verification is not configured.',
    )
  }
  const actor = await contract.verifier.verify(token)
  const isPlatformOperator = actor.organizationRoles.some(
    (grant) =>
      grant.organizationId === contract.systemOrganizationId &&
      grant.role === 'platform-operator',
  )
  const municipalityRoles = actor.organizationRoles
    .filter(
      (grant) =>
        grant.organizationId === expectedOrganizationId &&
        grant.role !== 'platform-operator',
    )
    .map((grant) => grant.role)

  return {
    tokenKind: 'admin-id-token',
    authorizationKind: isPlatformOperator ? 'platform' : 'municipality',
    subject: actor.subject,
    organizationId: expectedOrganizationId,
    scopes: scopesForRoles(
      isPlatformOperator ? ['platform-operator'] : municipalityRoles,
    ),
  }
}
