/*
 * Checks the rendered preview composition (`compose.yaml` +
 * `compose.identity.local.yaml` + `compose.preview.yaml` +
 * `compose.traefik.yaml`) for the boundaries that make it safe to publish:
 * Admin Web is reachable only through oauth2-proxy, the API is never routed,
 * Logto speaks for its public origin while in-stack callers stay internal,
 * and the identity graph runs in an order that lets it start from nothing.
 */
import { readFileSync } from 'node:fs'

type PublishedPort = { readonly host_ip?: string }

type Service = {
  readonly ports?: readonly PublishedPort[]
  readonly build?: { readonly args?: Readonly<Record<string, string>> }
  readonly labels?: Readonly<Record<string, string>>
  readonly environment?: Readonly<Record<string, string>>
  readonly depends_on?: Readonly<
    Record<string, { readonly condition?: string } | string>
  >
  readonly networks?: Readonly<Record<string, unknown>>
  readonly command?: readonly string[]
}

type ComposeDocument = {
  readonly services?: Readonly<Record<string, Service>>
}

const renderedPath = process.argv[2]
if (!renderedPath) {
  throw new Error('Pass the rendered preview Compose JSON path.')
}
const document = JSON.parse(
  readFileSync(renderedPath, 'utf8'),
) as ComposeDocument
const services = document.services ?? {}

const assert = (condition: unknown, message: string): asserts condition => {
  if (!condition) throw new Error(message)
}

const service = (name: string): Service => {
  const value = services[name]
  assert(value, `Preview Compose is missing ${name}.`)
  return value
}

const dependency = (
  dependent: string,
  prerequisite: string,
  expectedCondition: string,
): void => {
  const configured = service(dependent).depends_on?.[prerequisite]
  const actual =
    typeof configured === 'string' ? configured : configured?.condition
  assert(
    actual === expectedCondition,
    `${dependent} must wait for ${prerequisite} with ${expectedCondition}.`,
  )
}

const environmentValue = (serviceName: string, name: string): string => {
  const value = service(serviceName).environment?.[name]
  assert(value !== undefined, `${serviceName} must set ${name}.`)
  return value
}

const routed = (name: string): boolean =>
  service(name).labels?.['traefik.enable'] === 'true'

const routedServices = [
  'public-web',
  'oauth2-proxy',
  'logto',
  'imagor',
  'versity',
]
for (const [name, definition] of Object.entries(services)) {
  const isRouted = definition.labels?.['traefik.enable'] === 'true'
  assert(
    isRouted === routedServices.includes(name),
    `${name} must ${routedServices.includes(name) ? '' : 'not '}be routed by Traefik.`,
  )
  if (isRouted) {
    assert(
      definition.networks?.['dokploy-network'] !== undefined,
      `${name} is routed and must join the Traefik network.`,
    )
  }
}

// Admin Web terminates only at oauth2-proxy.
const adminWeb = service('admin-web')
assert(
  (adminWeb.ports ?? []).length === 0,
  'admin-web must not publish a host port in the preview stack.',
)
assert(
  adminWeb.build?.args?.DOSVIT_ADMIN_AUTH_ENABLED === 'true' &&
    environmentValue('admin-web', 'DOSVIT_ADMIN_AUTH_ENABLED') === 'true',
  'admin-web must build and run in the authenticated upstream mode.',
)
assert(
  environmentValue('oauth2-proxy', 'OAUTH2_PROXY_UPSTREAMS') ===
    'http://admin-web:3000',
  'oauth2-proxy must forward to the private admin-web service.',
)
// An admin session outlives the ID token it started with only if the proxy
// refreshes it: the API rejects an expired token, and Logto's expire in an
// hour. Refreshing needs a refresh token, which needs `offline_access`.
assert(
  environmentValue('oauth2-proxy', 'OAUTH2_PROXY_SCOPE')
    .split(' ')
    .includes('offline_access') &&
    environmentValue('oauth2-proxy', 'OAUTH2_PROXY_COOKIE_REFRESH') !== '',
  'oauth2-proxy must request offline_access and refresh the session before the ID token expires.',
)
assert(
  environmentValue('oauth2-proxy', 'OAUTH2_PROXY_COOKIE_CSRF_PER_REQUEST') ===
    'true' &&
    environmentValue('oauth2-proxy', 'OAUTH2_PROXY_API_ROUTES') === '^/rpc/',
  'oauth2-proxy must isolate concurrent sign-in attempts and answer RPC calls without redirecting them.',
)

dependency('oauth2-proxy', 'admin-web', 'service_healthy')
dependency(
  'oauth2-proxy',
  'identity-unchanged-local',
  'service_completed_successfully',
)

// Server-side identity traffic stays inside the network.
const logtoEndpoint = environmentValue('logto', 'ENDPOINT')
assert(
  logtoEndpoint.startsWith('https://') &&
    environmentValue('logto', 'TRUST_PROXY_HEADER') === '1',
  'logto must issue for its HTTPS public origin and trust the forwarded scheme.',
)
assert(
  environmentValue('oauth2-proxy', 'OAUTH2_PROXY_OIDC_ISSUER_URL') ===
    `${logtoEndpoint}/oidc` &&
    environmentValue('oauth2-proxy', 'OAUTH2_PROXY_SKIP_OIDC_DISCOVERY') ===
      'true' &&
    environmentValue('oauth2-proxy', 'OAUTH2_PROXY_REDEEM_URL') ===
      'http://logto:3301/oidc/token' &&
    environmentValue('oauth2-proxy', 'OAUTH2_PROXY_OIDC_JWKS_URL') ===
      'http://logto:3301/oidc/jwks' &&
    environmentValue('oauth2-proxy', 'OAUTH2_PROXY_OIDC_ENABLED_SIGNING_ALGS')
      .split(',')
      .includes('ES384'),
  'oauth2-proxy must validate the public issuer while redeeming and fetching keys internally, and accept Logto’s ES384 signatures.',
)
for (const name of [
  'identity-apply-local',
  'identity-verify-local',
  'identity-unchanged-local',
]) {
  assert(
    environmentValue(name, 'DOSVIT_LOGTO_ENDPOINT') === 'http://logto:3301',
    `${name} must reach Logto by its service name.`,
  )
  assert(
    environmentValue(name, 'DOSVIT_PUBLIC_PUBLIC_ORIGIN').startsWith(
      'https://',
    ) &&
      environmentValue(name, 'DOSVIT_ADMIN_PUBLIC_ORIGIN').startsWith(
        'https://',
      ),
    `${name} must provision Account Center origins for the public hostnames.`,
  )
}

// Public Web and the API consume the public origin.
assert(
  service('public-web').build?.args?.DOSVIT_PUBLIC_AUTH_ENABLED === 'true' &&
    environmentValue('public-web', 'DOSVIT_LOGTO_ENDPOINT') === logtoEndpoint,
  'public-web must be built with Logto against the same public origin.',
)
assert(
  environmentValue('public-web', 'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID') ===
    environmentValue('dosvit-api', 'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID'),
  'public-web and the API must agree on the system organization that admits platform operators.',
)
assert(
  environmentValue('dosvit-api', 'DOSVIT_LOGTO_ENDPOINT') === logtoEndpoint &&
    environmentValue('dosvit-api', 'DOSVIT_LOGTO_ADMIN_APPLICATION_ID') ===
      environmentValue('oauth2-proxy', 'OAUTH2_PROXY_CLIENT_ID'),
  'dosvit-api must verify tokens from the public issuer for the admin application oauth2-proxy uses.',
)

// The identity graph starts from an empty volume, in this order.
dependency(
  'identity-platform-bootstrap',
  'seed',
  'service_completed_successfully',
)
dependency(
  'identity-logto-clients-local',
  'identity-logto-database-lockdown',
  'service_completed_successfully',
)
assert(
  service('identity-logto-clients-local').command?.includes(
    'packages/database/src/bootstrap-logto-clients.ts',
  ),
  'identity-logto-clients-local must run the Logto client bootstrap.',
)
dependency(
  'logto',
  'identity-logto-clients-local',
  'service_completed_successfully',
)
dependency(
  'dosvit-api',
  'identity-unchanged-local',
  'service_completed_successfully',
)
for (const name of [
  'identity-logto-clients-local',
  'public-web',
  'dosvit-api',
]) {
  assert(
    environmentValue(
      'identity-logto-clients-local',
      'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID',
    ) ===
      environmentValue('dosvit-api', 'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID') &&
      environmentValue(
        'identity-logto-clients-local',
        'DOSVIT_LOGTO_PUBLIC_APPLICATION_ID',
      ) === environmentValue('public-web', 'DOSVIT_PUBLIC_LOGTO_APP_ID'),
    `${name} must agree with the bootstrapped Logto identifiers.`,
  )
}

assert(
  routed('public-web') && routed('oauth2-proxy') && routed('logto'),
  'unreachable',
)
console.info('Preview Compose boundaries are valid.')
