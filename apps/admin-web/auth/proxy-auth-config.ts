const enabledValue = 'true'
const disabledValue = 'false'

export type AdminProxyAuthConfig = {
  readonly enabled: boolean
}

export class AdminProxyAuthConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdminProxyAuthConfigurationError'
  }
}

/**
 * Admin authentication is an upstream contract: oauth2-proxy owns the OIDC
 * session and Admin Nuxt accepts only the bearer assertion it supplies.
 * Isolated local development may disable the boundary explicitly, but a
 * production process must always opt in to the trusted proxy contract.
 */
export const loadAdminProxyAuthConfig = (
  environment: Readonly<Record<string, string | undefined>>,
): AdminProxyAuthConfig => {
  const rawEnabled =
    environment.DOSVIT_ADMIN_AUTH_ENABLED?.trim().toLocaleLowerCase('en-US')

  if (rawEnabled === enabledValue) {
    return { enabled: true }
  }

  if (
    rawEnabled === disabledValue ||
    rawEnabled === undefined ||
    rawEnabled === ''
  ) {
    return { enabled: false }
  }

  throw new AdminProxyAuthConfigurationError(
    'DOSVIT_ADMIN_AUTH_ENABLED must be either "true" or "false".',
  )
}
