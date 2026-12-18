import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from 'jose'
import { z } from 'zod'

import {
  type DosvitOrganizationRole,
  dosvitOrganizationRoleApiScopes,
} from './access-policy'
import { LogtoTokenError } from './organization-token'

const logtoOrganizationIdPattern = /^[A-Za-z0-9_-]{1,80}$/u

export const maxLogtoOrganizationRoles = 100
export const maxLogtoOrganizationRoleLength = 256

const adminIdTokenClaimsSchema = z
  .object({
    sub: z.string().min(1),
    organization_roles: z
      .array(z.string().min(1).max(maxLogtoOrganizationRoleLength))
      .max(maxLogtoOrganizationRoles),
    organization_id: z.never().optional(),
  })
  .passthrough()

const canonicalRoles = new Set<string>(
  Object.keys(dosvitOrganizationRoleApiScopes),
)

export type LogtoOrganizationRoleGrant = {
  readonly organizationId: string
  readonly role: DosvitOrganizationRole
}

export type LogtoAdminActor = {
  readonly subject: string
  readonly organizationRoles: readonly LogtoOrganizationRoleGrant[]
}

export type LogtoAdminIdTokenVerifier = {
  verify(token: string): Promise<LogtoAdminActor>
}

type AdminIdTokenVerifierOptions = {
  readonly issuer: string
  readonly audience: string
  readonly getKey: JWTVerifyGetKey
}

const parseOrganizationRoles = (
  values: readonly string[],
): readonly LogtoOrganizationRoleGrant[] => {
  const grants = new Map<string, LogtoOrganizationRoleGrant>()

  for (const value of values) {
    const separator = value.indexOf(':')
    if (
      separator <= 0 ||
      separator !== value.lastIndexOf(':') ||
      separator === value.length - 1
    ) {
      throw new LogtoTokenError(
        'INVALID_TOKEN',
        'The ID token contains malformed organization roles.',
      )
    }

    const organizationId = value.slice(0, separator)
    const role = value.slice(separator + 1)
    if (!logtoOrganizationIdPattern.test(organizationId)) {
      throw new LogtoTokenError(
        'INVALID_TOKEN',
        'The ID token contains malformed organization roles.',
      )
    }
    if (!canonicalRoles.has(role)) continue

    const grant = {
      organizationId,
      role: role as DosvitOrganizationRole,
    }
    grants.set(`${organizationId}:${role}`, grant)
  }

  return [...grants.values()]
}

/**
 * Builds the verifier for the dedicated oauth2-proxy Logto ID-token contract.
 * The exact admin client audience and organization-qualified roles are verified
 * before authorization code receives a typed actor.
 */
export const createLogtoAdminIdTokenVerifier = ({
  audience,
  getKey,
  issuer,
}: AdminIdTokenVerifierOptions): LogtoAdminIdTokenVerifier => ({
  async verify(token) {
    let unparsedPayload: Awaited<ReturnType<typeof jwtVerify>>['payload']

    try {
      const result = await jwtVerify(token, getKey, {
        audience,
        issuer,
        requiredClaims: ['exp'],
      })
      unparsedPayload = result.payload
    } catch {
      throw new LogtoTokenError('INVALID_TOKEN', 'The ID token is invalid.')
    }

    if (unparsedPayload.aud !== audience) {
      throw new LogtoTokenError(
        'INVALID_TOKEN',
        'The ID token has an invalid audience.',
      )
    }

    const parsedClaims = adminIdTokenClaimsSchema.safeParse(unparsedPayload)
    if (!parsedClaims.success) {
      throw new LogtoTokenError(
        'INVALID_TOKEN',
        'The ID token is missing required organization role claims.',
      )
    }

    return {
      subject: parsedClaims.data.sub,
      organizationRoles: parseOrganizationRoles(
        parsedClaims.data.organization_roles,
      ),
    }
  },
})

export const createRemoteLogtoAdminIdTokenVerifier = (options: {
  readonly issuer: string
  readonly audience: string
  readonly jwksUrl: string
}): LogtoAdminIdTokenVerifier =>
  createLogtoAdminIdTokenVerifier({
    issuer: options.issuer,
    audience: options.audience,
    getKey: createRemoteJWKSet(new URL(options.jwksUrl)),
  })
