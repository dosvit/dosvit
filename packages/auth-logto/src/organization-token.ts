import {
  createRemoteJWKSet,
  decodeJwt,
  type JWTVerifyGetKey,
  jwtVerify,
} from 'jose'
import { z } from 'zod'

const organizationTokenClaimsSchema = z.object({
  sub: z.string().min(1),
  organization_id: z.string().min(1),
  organization_roles: z.never().optional(),
  scope: z.string().optional().default(''),
  client_id: z.string().min(1).optional(),
})

export const logtoTokenErrorCodes = [
  'MALFORMED_AUTHORIZATION',
  'INVALID_TOKEN',
  'UNRECOGNIZED_TOKEN',
  'AMBIGUOUS_TOKEN',
  'WRONG_ORGANIZATION',
] as const

export type LogtoTokenErrorCode = (typeof logtoTokenErrorCodes)[number]

export class LogtoTokenError extends Error {
  readonly code: LogtoTokenErrorCode

  constructor(
    code: LogtoTokenErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'LogtoTokenError'
    this.code = code
  }
}

export type LogtoActor = {
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
  readonly clientId?: string
}

export type LogtoOrganizationTokenVerifier = {
  verify(token: string, expectedOrganizationId: string): Promise<LogtoActor>
}

type OrganizationTokenVerifierOptions = {
  readonly issuer: string
  readonly audience: string
  readonly getKey: JWTVerifyGetKey
}

const splitScopes = (rawScopes: string): readonly string[] =>
  rawScopes.split(' ').filter((scope) => scope.length > 0)

/**
 * Builds the resource-server verifier. Signature, issuer, audience, expiry,
 * and organization are all checked before an actor reaches feature code.
 */
export const createLogtoOrganizationTokenVerifier = ({
  audience,
  getKey,
  issuer,
}: OrganizationTokenVerifierOptions): LogtoOrganizationTokenVerifier => ({
  async verify(token, expectedOrganizationId) {
    let unparsedPayload: Awaited<ReturnType<typeof jwtVerify>>['payload']

    try {
      const result = await jwtVerify(token, getKey, {
        audience,
        issuer,
        requiredClaims: ['exp'],
      })
      unparsedPayload = result.payload
    } catch {
      throw new LogtoTokenError('INVALID_TOKEN', 'The access token is invalid.')
    }

    const parsedClaims =
      organizationTokenClaimsSchema.safeParse(unparsedPayload)
    if (!parsedClaims.success) {
      throw new LogtoTokenError(
        'INVALID_TOKEN',
        'The access token is missing required organization claims.',
      )
    }

    const claims = parsedClaims.data
    if (claims.organization_id !== expectedOrganizationId) {
      throw new LogtoTokenError(
        'WRONG_ORGANIZATION',
        'The access token belongs to another municipality.',
      )
    }

    return {
      subject: claims.sub,
      organizationId: claims.organization_id,
      scopes: splitScopes(claims.scope),
      ...(claims.client_id ? { clientId: claims.client_id } : {}),
    }
  },
})

export const createRemoteLogtoOrganizationTokenVerifier = (options: {
  readonly issuer: string
  readonly audience: string
  readonly jwksUrl: string
}): LogtoOrganizationTokenVerifier =>
  createLogtoOrganizationTokenVerifier({
    issuer: options.issuer,
    audience: options.audience,
    getKey: createRemoteJWKSet(new URL(options.jwksUrl)),
  })

export const readUnverifiedTokenAudiences = (
  token: string,
): readonly string[] => {
  let audience: unknown
  try {
    audience = decodeJwt(token).aud
  } catch {
    throw new LogtoTokenError('INVALID_TOKEN', 'The bearer token is invalid.')
  }

  const values = typeof audience === 'string' ? [audience] : audience
  if (
    !Array.isArray(values) ||
    values.length === 0 ||
    values.length > 10 ||
    values.some((value) => typeof value !== 'string' || value.length === 0)
  ) {
    throw new LogtoTokenError(
      'INVALID_TOKEN',
      'The bearer token has an invalid audience claim.',
    )
  }

  return values as readonly string[]
}

/**
 * Missing authorization is a valid anonymous request. A present header must be
 * one unambiguous Bearer token; malformed credentials never degrade to guest.
 */
export const readBearerToken = (
  authorizationHeader: string | null,
): string | null => {
  if (authorizationHeader === null) {
    return null
  }

  const match = /^Bearer ([^\s]+)$/i.exec(authorizationHeader)
  if (!match?.[1]) {
    throw new LogtoTokenError(
      'MALFORMED_AUTHORIZATION',
      'Authorization must contain exactly one Bearer token.',
    )
  }

  return match[1]
}
