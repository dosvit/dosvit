import { z } from 'zod'

export const LOGTO_OSS_MANAGEMENT_API_INDICATOR =
  'https://default.logto.app/api'

const logtoApiEnvironmentSchema = z
  .object({
    DOSVIT_LOGTO_ENDPOINT: z.url(),
    DOSVIT_LOGTO_API_RESOURCE: z.url(),
    DOSVIT_LOGTO_ADMIN_APPLICATION_ID: z.string().trim().min(1).max(80),
    DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: z.string().trim().min(1).max(80),
  })
  .refine(
    (environment) =>
      environment.DOSVIT_LOGTO_API_RESOURCE !==
      environment.DOSVIT_LOGTO_ADMIN_APPLICATION_ID,
    {
      message: 'Logto API and admin token audiences must be distinct.',
      path: ['DOSVIT_LOGTO_ADMIN_APPLICATION_ID'],
    },
  )
  .transform((environment) => {
    const endpoint = environment.DOSVIT_LOGTO_ENDPOINT.replace(/\/+$/, '')

    return {
      organizationTokenAudience: environment.DOSVIT_LOGTO_API_RESOURCE,
      adminIdTokenAudience: environment.DOSVIT_LOGTO_ADMIN_APPLICATION_ID,
      systemOrganizationId: environment.DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID,
      issuer: `${endpoint}/oidc`,
      jwksUrl: `${endpoint}/oidc/jwks`,
    }
  })

export type LogtoApiConfig = z.output<typeof logtoApiEnvironmentSchema>

const logtoManagementEnvironmentSchema = z
  .object({
    DOSVIT_LOGTO_ENDPOINT: z.url(),
    DOSVIT_LOGTO_API_RESOURCE: z.url(),
    DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE: z.url().optional(),
    DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID: z.string().min(1),
    DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET: z.string().min(1),
  })
  .transform(
    ({
      DOSVIT_LOGTO_API_RESOURCE,
      DOSVIT_LOGTO_ENDPOINT,
      DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE,
      DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID,
      DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET,
    }) => {
      const endpoint = DOSVIT_LOGTO_ENDPOINT.replace(/\/+$/, '')

      return {
        endpoint,
        apiResourceIndicator: DOSVIT_LOGTO_API_RESOURCE,
        managementApiIndicator:
          DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE ??
          LOGTO_OSS_MANAGEMENT_API_INDICATOR,
        clientId: DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID,
        clientSecret: DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET,
      }
    },
  )

export type LogtoManagementConfig = z.output<
  typeof logtoManagementEnvironmentSchema
>

const logtoTestUserPasswordEnvironmentSchema = z
  .object({
    DOSVIT_TEST_HROMADA_ADMIN_PASSWORD: z.string().min(8),
    DOSVIT_TEST_HROMADA_CITIZEN_PASSWORD: z.string().min(8),
  })
  .transform(
    ({
      DOSVIT_TEST_HROMADA_ADMIN_PASSWORD,
      DOSVIT_TEST_HROMADA_CITIZEN_PASSWORD,
    }) => ({
      testHromadaAdmin: DOSVIT_TEST_HROMADA_ADMIN_PASSWORD,
      testHromadaCitizen: DOSVIT_TEST_HROMADA_CITIZEN_PASSWORD,
    }),
  )

export type LogtoTestUserPasswords = z.output<
  typeof logtoTestUserPasswordEnvironmentSchema
>

const logtoSecurityPolicyEnvironmentSchema = z
  .object({
    DOSVIT_LOGTO_EMAIL_RECOVERY_ENABLED: z
      .enum(['true', 'false'])
      .optional()
      .default('false'),
  })
  .transform(({ DOSVIT_LOGTO_EMAIL_RECOVERY_ENABLED }) => ({
    emailRecoveryEnabled: DOSVIT_LOGTO_EMAIL_RECOVERY_ENABLED === 'true',
  }))

export type LogtoSecurityPolicyConfig = z.output<
  typeof logtoSecurityPolicyEnvironmentSchema
>

const commaSeparatedUrls = z.string().transform((value, context) => {
  const values = value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  const parsed = z.array(z.url()).min(1).safeParse(values)
  if (!parsed.success) {
    context.addIssue({
      code: 'custom',
      message: 'Expected a comma-separated list of absolute URLs.',
    })
    return z.NEVER
  }
  return [...new Set(parsed.data)].sort()
})

const identityControlPlaneEnvironmentSchema = z
  .object({
    DOSVIT_LOGTO_ENDPOINT: z.url(),
    DOSVIT_LOGTO_API_RESOURCE: z.url(),
    DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE: z.url().optional(),
    DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID: z.string().trim().min(1),
    DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET: z.string().min(1),
    DOSVIT_LOGTO_PUBLIC_APPLICATION_ID: z.string().trim().min(1).max(80),
    DOSVIT_LOGTO_ADMIN_APPLICATION_ID: z.string().trim().min(1).max(80),
    DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS: commaSeparatedUrls,
    DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS: commaSeparatedUrls,
    DOSVIT_LOGTO_ADMIN_REDIRECT_URIS: commaSeparatedUrls,
    DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS: commaSeparatedUrls,
    DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: z.string().trim().min(1).max(80),
  })
  .transform((environment) => ({
    management: {
      endpoint: environment.DOSVIT_LOGTO_ENDPOINT.replace(/\/+$/, ''),
      apiResourceIndicator: environment.DOSVIT_LOGTO_API_RESOURCE,
      managementApiIndicator:
        environment.DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE ??
        LOGTO_OSS_MANAGEMENT_API_INDICATOR,
      clientId: environment.DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID,
      clientSecret: environment.DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET,
    },
    controlPlane: {
      apiResourceIndicator: environment.DOSVIT_LOGTO_API_RESOURCE,
      publicApplication: {
        id: environment.DOSVIT_LOGTO_PUBLIC_APPLICATION_ID,
        name: 'Public Web',
        redirectUris: environment.DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS,
        postLogoutRedirectUris:
          environment.DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS,
      },
      adminApplication: {
        id: environment.DOSVIT_LOGTO_ADMIN_APPLICATION_ID,
        name: 'Admin Web',
        redirectUris: environment.DOSVIT_LOGTO_ADMIN_REDIRECT_URIS,
        postLogoutRedirectUris:
          environment.DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS,
      },
      systemOrganizationId: environment.DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID,
    },
  }))

export type LogtoIdentityControlPlaneConfig = z.output<
  typeof identityControlPlaneEnvironmentSchema
>

export const loadLogtoIdentityControlPlaneConfig = (
  environment: Record<string, string | undefined>,
): LogtoIdentityControlPlaneConfig =>
  identityControlPlaneEnvironmentSchema.parse(environment)

/**
 * Parses the API-facing Logto settings once at process startup.
 *
 * The dedicated admin application ID is an ID-token audience. Client secrets
 * and cookie keys remain confined to the login clients and oauth2-proxy.
 */
export const loadLogtoApiConfig = (
  environment: Record<string, string | undefined>,
): LogtoApiConfig => logtoApiEnvironmentSchema.parse(environment)

/**
 * Local public-only development can omit Logto entirely. Supplying any API
 * identity setting opts into both token contracts and requires complete config.
 */
export const loadOptionalLogtoApiConfig = (
  environment: Record<string, string | undefined>,
): LogtoApiConfig | null => {
  const configuredValues = [
    environment.DOSVIT_LOGTO_ENDPOINT,
    environment.DOSVIT_LOGTO_API_RESOURCE,
    environment.DOSVIT_LOGTO_ADMIN_APPLICATION_ID,
    environment.DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID,
  ]

  if (configuredValues.every((value) => value === undefined)) {
    return null
  }

  return loadLogtoApiConfig(environment)
}

/**
 * Loads server-only bootstrap credentials for Logto's Management API.
 * Never expose this object through Nuxt runtimeConfig.public or API output.
 */
export const loadLogtoManagementConfig = (
  environment: Record<string, string | undefined>,
): LogtoManagementConfig => logtoManagementEnvironmentSchema.parse(environment)

/**
 * Keeps public-only API development independent from Management API secrets.
 * Supplying either credential opts into the adapter and requires both.
 */
export const loadOptionalLogtoManagementConfig = (
  environment: Record<string, string | undefined>,
): LogtoManagementConfig | null => {
  const hasClientId = Boolean(
    environment.DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID?.trim(),
  )
  const hasClientSecret = Boolean(
    environment.DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET?.trim(),
  )

  if (!hasClientId && !hasClientSecret) {
    return null
  }

  return loadLogtoManagementConfig(environment)
}

/**
 * Loads local-only initial passwords for the two fictional test accounts.
 * Reconciliation forwards them only when it creates a missing Logto user.
 */
export const loadLogtoTestUserPasswords = (
  environment: Record<string, string | undefined>,
): LogtoTestUserPasswords =>
  logtoTestUserPasswordEnvironmentSchema.parse(environment)

/** Email recovery is enabled only after a delivery connector is configured. */
export const loadLogtoSecurityPolicyConfig = (
  environment: Record<string, string | undefined>,
): LogtoSecurityPolicyConfig =>
  logtoSecurityPolicyEnvironmentSchema.parse(environment)
