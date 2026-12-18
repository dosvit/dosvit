import { describe, expect, it } from 'vitest'

import {
  parseTrustedAdminProxyAssertion,
  readTrustedAdminBearerToken,
  stripAdminApiIdentityHeaders,
  TrustedAdminProxyAuthenticationError,
} from './trusted-admin-proxy'

const validHeaders = [
  'Host',
  'admin.example.test',
  'Authorization',
  'Bearer verified.id.token',
  'X-Forwarded-User',
  'user_123',
  'X-Forwarded-Preferred-Username',
  'Олена Коваль',
  'X-Forwarded-Email',
  'olena@example.test',
] as const

describe('trusted admin oauth2-proxy assertion', () => {
  it('parses a valid bearer assertion and exposes only presentation identity', () => {
    const assertion = parseTrustedAdminProxyAssertion(validHeaders)

    expect(assertion).toEqual({
      bearerToken: 'verified.id.token',
      identity: {
        displayName: 'Олена Коваль',
        email: 'olena@example.test',
      },
    })
    expect(assertion.identity).not.toHaveProperty('bearerToken')
    expect(assertion.identity).not.toHaveProperty('organizationIds')
  })

  it('rejects a missing or malformed bearer assertion', () => {
    expect(() => readTrustedAdminBearerToken([])).toThrow(
      TrustedAdminProxyAuthenticationError,
    )
    expect(() =>
      readTrustedAdminBearerToken(['Authorization', 'Basic credentials']),
    ).toThrow('must contain one bearer token')
    expect(() =>
      readTrustedAdminBearerToken([
        'Authorization',
        'Bearer first.token',
        'Authorization',
        'Bearer second.token',
      ]),
    ).toThrow('exactly one Authorization header')
    expect(() =>
      readTrustedAdminBearerToken([
        'Authorization',
        'Bearer first.token, Bearer second.token',
      ]),
    ).toThrow('must contain one bearer token')
  })

  it('rejects duplicate, malformed, and unsupported identity headers', () => {
    expect(() =>
      parseTrustedAdminProxyAssertion([
        ...validHeaders,
        'X-Forwarded-Email',
        'spoofed@example.test',
      ]),
    ).toThrow('duplicate x-forwarded-email')
    expect(() =>
      parseTrustedAdminProxyAssertion([
        'Authorization',
        'Bearer verified.id.token',
        'X-Forwarded-Email',
        'not-an-email',
      ]),
    ).toThrow('invalid x-forwarded-email')
    expect(() =>
      parseTrustedAdminProxyAssertion([
        ...validHeaders,
        'X-Auth-Request-Access-Token',
        'browser-supplied-token',
      ]),
    ).toThrow('unsupported x-auth-request-access-token')
  })

  it('strips cookies, authorization, and every proxy identity header', () => {
    const headers: Record<string, string | string[] | undefined> = {
      authorization: 'Bearer browser-token',
      cookie: 'oauth2_proxy=session',
      'x-forwarded-user': 'spoofed-user',
      'x-forwarded-email': 'spoofed@example.test',
      'x-forwarded-preferred-username': 'Spoofed User',
      'x-forwarded-groups': 'admin',
      'x-auth-request-user': 'spoofed-user',
      'x-auth-request-email': 'spoofed@example.test',
      'x-auth-request-preferred-username': 'Spoofed User',
      'x-auth-request-groups': 'admin',
      'x-auth-request-access-token': 'access-token',
      'x-forwarded-access-token': 'access-token',
      'x-request-id': 'request-123',
    }

    stripAdminApiIdentityHeaders(headers)

    expect(headers).toEqual({ 'x-request-id': 'request-123' })
  })
})
