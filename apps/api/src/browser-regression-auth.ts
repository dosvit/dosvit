import {
  type LogtoOrganizationTokenVerifier,
  LogtoTokenError,
} from '@dosvit/auth-logto'
import {
  dosvitAdminApiScopes,
  dosvitManagerApiScopes,
  dosvitMemberApiScopes,
  dosvitPlatformOperatorApiScopes,
} from '@dosvit/auth-logto/access-policy'
import {
  type BrowserRegressionPresentationAliases,
  loadBrowserRegressionPresentationAliases,
} from './browser-regression-presentation'

type Environment = Readonly<Record<string, string | undefined>>

export type BrowserRegressionRuntime = {
  readonly fixedNow: Date
  readonly now: (request: Request) => Date
  readonly presentationAliases: BrowserRegressionPresentationAliases
  readonly verifier: LogtoOrganizationTokenVerifier
}

const requireOpaqueToken = (environment: Environment, name: string): string => {
  const value = environment[name]?.trim()
  if (!value || value.length < 32 || /\s/u.test(value)) {
    throw new Error(
      `${name} must be an opaque token of at least 32 characters.`,
    )
  }
  return value
}

const requireFixedClock = (environment: Environment): number => {
  const value = environment.DOSVIT_BROWSER_REGRESSION_NOW?.trim()
  if (!value) {
    throw new Error(
      'DOSVIT_BROWSER_REGRESSION_NOW is required in browser-regression mode.',
    )
  }
  const milliseconds = Date.parse(value)
  if (
    !Number.isFinite(milliseconds) ||
    new Date(milliseconds).toISOString() !== value
  ) {
    throw new Error(
      'DOSVIT_BROWSER_REGRESSION_NOW must be an exact ISO-8601 UTC timestamp.',
    )
  }
  return milliseconds
}

/**
 * Creates the browser-acceptance runtime behind one production-forbidden
 * switch. Identity tokens are process-random, while presentation aliases are
 * parsed once and can only route to an already registered municipality.
 */
export const loadBrowserRegressionRuntime = (
  environment: Environment,
): BrowserRegressionRuntime | null => {
  const flag = environment.DOSVIT_BROWSER_REGRESSION?.trim()
  if (flag !== undefined && flag !== 'true' && flag !== 'false') {
    throw new Error(
      'DOSVIT_BROWSER_REGRESSION must be either "true" or "false".',
    )
  }
  if (flag !== 'true') {
    return null
  }
  if (environment.NODE_ENV?.trim() === 'production') {
    throw new Error(
      'Browser-regression authentication is forbidden in production.',
    )
  }

  const managerToken = requireOpaqueToken(
    environment,
    'DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN',
  )
  const memberToken = requireOpaqueToken(
    environment,
    'DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN',
  )
  const adminToken = requireOpaqueToken(
    environment,
    'DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN',
  )
  const platformOperatorToken = requireOpaqueToken(
    environment,
    'DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN',
  )
  const roleTokens = [
    managerToken,
    memberToken,
    adminToken,
    platformOperatorToken,
  ] as const
  if (new Set(roleTokens).size !== roleTokens.length) {
    throw new Error('Browser-regression role tokens must be distinct.')
  }
  const fixedNow = requireFixedClock(environment)
  const hasConfiguredAuthorization = (request: Request): boolean => {
    const authorization = request.headers.get('authorization')
    return roleTokens.some((token) => authorization === `Bearer ${token}`)
  }

  return {
    fixedNow: new Date(fixedNow),
    now: (request) =>
      hasConfiguredAuthorization(request) ? new Date(fixedNow) : new Date(),
    presentationAliases: loadBrowserRegressionPresentationAliases(environment),
    verifier: {
      async verify(token, expectedOrganizationId) {
        if (token === managerToken) {
          return {
            subject: 'browser-regression-manager',
            organizationId: expectedOrganizationId,
            scopes: [...dosvitManagerApiScopes],
          }
        }
        if (token === memberToken) {
          return {
            subject: 'browser-regression-member',
            organizationId: expectedOrganizationId,
            scopes: [...dosvitMemberApiScopes],
          }
        }
        if (token === adminToken) {
          return {
            subject: 'browser-regression-admin',
            organizationId: expectedOrganizationId,
            scopes: [...dosvitAdminApiScopes],
          }
        }
        if (token === platformOperatorToken) {
          return {
            subject: 'browser-regression-platform-operator',
            organizationId: expectedOrganizationId,
            scopes: [...dosvitPlatformOperatorApiScopes],
          }
        }
        throw new LogtoTokenError(
          'INVALID_TOKEN',
          'The browser-regression access token is invalid.',
        )
      },
    },
  }
}
