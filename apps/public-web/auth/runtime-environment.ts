import { loadPublicAuthConfig } from './logto-config'

/*
 * Nitro rebuilds its runtime config for every request from the values inlined
 * at build time plus `NUXT_*` environment overrides. The identity settings a
 * production image was built with are placeholders, so the real ones can only
 * reach the Logto module through that override path — yet operators configure
 * the validated `DOSVIT_*` names, and `loadPublicAuthConfig` rejects hand-set
 * `NUXT_LOGTO_*` values so nothing bypasses its validation. This derives the
 * overrides from the validated settings, once, at startup.
 *
 * Only the values that differ between a build and a deployment are listed;
 * paths, scopes and cookie name are constants the build already holds.
 */
export const publicAuthRuntimeOverrides = (
  environment: Readonly<Record<string, string | undefined>>,
): Readonly<Record<string, string>> => {
  const auth = loadPublicAuthConfig(environment)
  if (!auth.enabled) {
    return {}
  }

  const { logto } = auth
  return {
    NUXT_LOGTO_ENDPOINT: logto.endpoint,
    NUXT_LOGTO_APP_ID: logto.appId,
    NUXT_LOGTO_APP_SECRET: logto.appSecret,
    NUXT_LOGTO_COOKIE_ENCRYPTION_KEY: logto.cookieEncryptionKey,
    NUXT_LOGTO_COOKIE_SECURE: String(logto.cookieSecure),
    NUXT_LOGTO_CUSTOM_REDIRECT_BASE_URL: logto.customRedirectBaseUrl,
    NUXT_LOGTO_RESOURCES: JSON.stringify(logto.resources),
    NUXT_DOSVIT_API_RESOURCE: logto.resources[0] ?? '',
    NUXT_DOSVIT_SYSTEM_ORGANIZATION_ID: auth.systemOrganizationId,
    NUXT_PUBLIC_DOSVIT_LOGTO_ACCOUNT_CENTER_ENDPOINT: logto.endpoint,
    NUXT_PUBLIC_DOSVIT_LOGTO_ACCOUNT_CENTER_RETURN_ORIGIN:
      logto.customRedirectBaseUrl,
  }
}
