import type { H3Event } from 'h3'

import type { AdminIdentity } from '../../app/auth/admin-session'

const bearerAuthorizationPattern = /^Bearer ([A-Za-z0-9\-._~+/]+={0,2})$/iu
const containsControlCharacter = (value: string): boolean =>
  [...value].some((character) => {
    const codePoint = character.codePointAt(0)
    return codePoint !== undefined && (codePoint <= 31 || codePoint === 127)
  })
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u
const maximumProfileHeaderLength = 512

export const trustedAdminProfileHeaderNames = [
  'x-forwarded-user',
  'x-forwarded-email',
  'x-forwarded-preferred-username',
  'x-forwarded-groups',
] as const

const untrustedProxyIdentityHeaderNames = [
  'x-auth-request-user',
  'x-auth-request-email',
  'x-auth-request-preferred-username',
  'x-auth-request-groups',
  'x-auth-request-access-token',
  'x-forwarded-access-token',
] as const

export const adminApiHeadersToStrip = [
  'authorization',
  'cookie',
  ...trustedAdminProfileHeaderNames,
  ...untrustedProxyIdentityHeaderNames,
] as const

export type TrustedAdminProxyAssertion = {
  readonly bearerToken: string
  readonly identity: AdminIdentity
}

export class TrustedAdminProxyAuthenticationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TrustedAdminProxyAuthenticationError'
  }
}

const assertions = new WeakMap<H3Event, TrustedAdminProxyAssertion>()

const readRawHeaderValues = (
  rawHeaders: readonly string[],
  headerName: string,
): readonly string[] => {
  if (rawHeaders.length % 2 !== 0) {
    throw new TrustedAdminProxyAuthenticationError(
      'The upstream request contains malformed raw headers.',
    )
  }

  const values: string[] = []
  for (let index = 0; index < rawHeaders.length; index += 2) {
    if (rawHeaders[index]?.toLocaleLowerCase('en-US') === headerName) {
      const value = rawHeaders[index + 1]
      if (value !== undefined) {
        values.push(value)
      }
    }
  }

  return values
}

const readOptionalProfileHeader = (
  rawHeaders: readonly string[],
  headerName: (typeof trustedAdminProfileHeaderNames)[number],
): string | undefined => {
  const values = readRawHeaderValues(rawHeaders, headerName)
  if (values.length > 1) {
    throw new TrustedAdminProxyAuthenticationError(
      `The upstream request contains duplicate ${headerName} headers.`,
    )
  }

  const value = values[0]?.trim()
  if (value === undefined) {
    return undefined
  }

  if (
    value.length === 0 ||
    value.length > maximumProfileHeaderLength ||
    containsControlCharacter(value)
  ) {
    throw new TrustedAdminProxyAuthenticationError(
      `The upstream request contains an invalid ${headerName} header.`,
    )
  }

  return value
}

export const readTrustedAdminBearerToken = (
  rawHeaders: readonly string[],
): string => {
  const authorizationValues = readRawHeaderValues(rawHeaders, 'authorization')
  if (authorizationValues.length !== 1) {
    throw new TrustedAdminProxyAuthenticationError(
      'The upstream request must contain exactly one Authorization header.',
    )
  }

  const match = bearerAuthorizationPattern.exec(authorizationValues[0] ?? '')
  if (!match?.[1]) {
    throw new TrustedAdminProxyAuthenticationError(
      'The upstream Authorization header must contain one bearer token.',
    )
  }

  return match[1]
}

export const parseTrustedAdminProxyAssertion = (
  rawHeaders: readonly string[],
): TrustedAdminProxyAssertion => {
  for (const headerName of untrustedProxyIdentityHeaderNames) {
    if (readRawHeaderValues(rawHeaders, headerName).length > 0) {
      throw new TrustedAdminProxyAuthenticationError(
        `The upstream request contains unsupported ${headerName} identity headers.`,
      )
    }
  }

  const bearerToken = readTrustedAdminBearerToken(rawHeaders)
  const user = readOptionalProfileHeader(rawHeaders, 'x-forwarded-user')
  const email = readOptionalProfileHeader(rawHeaders, 'x-forwarded-email')
  const preferredUsername = readOptionalProfileHeader(
    rawHeaders,
    'x-forwarded-preferred-username',
  )
  readOptionalProfileHeader(rawHeaders, 'x-forwarded-groups')

  if (email && (!emailPattern.test(email) || email.length > 320)) {
    throw new TrustedAdminProxyAuthenticationError(
      'The upstream request contains an invalid x-forwarded-email header.',
    )
  }

  return {
    bearerToken,
    identity: {
      displayName:
        preferredUsername ?? user ?? email ?? 'Обліковий запис Logto',
      ...(email ? { email } : {}),
    },
  }
}

export const requireTrustedAdminProxyAssertion = (
  event: H3Event,
): TrustedAdminProxyAssertion => {
  const cached = assertions.get(event)
  if (cached) {
    return cached
  }

  const assertion = parseTrustedAdminProxyAssertion(event.node.req.rawHeaders)
  assertions.set(event, assertion)
  event.context.dosvitAdminIdentity = assertion.identity
  return assertion
}

export const stripAdminApiIdentityHeaders = (
  headers: Record<string, string | string[] | undefined>,
): void => {
  for (const headerName of adminApiHeadersToStrip) {
    delete headers[headerName]
  }
}
