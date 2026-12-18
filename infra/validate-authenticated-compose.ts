import { readFileSync } from 'node:fs'

type PublishedPort = { readonly host_ip?: string }

type Service = {
  readonly image?: string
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

const authenticatedPath = process.argv[2]
const localPath = process.argv[3]
if (!authenticatedPath || !localPath) {
  throw new Error('Pass authenticated and local rendered Compose JSON paths.')
}
const document = JSON.parse(
  readFileSync(authenticatedPath, 'utf8'),
) as ComposeDocument
const localDocument = JSON.parse(
  readFileSync(localPath, 'utf8'),
) as ComposeDocument
const services = document.services ?? {}
const localServices = localDocument.services ?? {}

const service = (name: string): Service => {
  const value = services[name]
  if (!value) throw new Error(`Authenticated Compose is missing ${name}.`)
  return value
}

const assert = (condition: unknown, message: string): asserts condition => {
  if (!condition) throw new Error(message)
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
  assert(
    value !== undefined && value !== '',
    `${serviceName} must set ${name}.`,
  )
  return value
}

for (const [name, configured] of Object.entries(localServices)) {
  for (const port of configured.ports ?? []) {
    assert(
      port.host_ip === '127.0.0.1',
      `Unauthenticated developer service ${name} must publish only on loopback.`,
    )
  }
}
assert(
  localServices['public-web']?.build?.args?.DOSVIT_PUBLIC_AUTH_ENABLED ===
    'false',
  'The local developer stack must explicitly build Public Nuxt without authentication.',
)
assert(
  localServices['admin-web']?.build?.args?.DOSVIT_ADMIN_AUTH_ENABLED ===
    'false',
  'The local developer stack must explicitly build Admin Nuxt without authentication.',
)
assert(
  localServices['oauth2-proxy'] === undefined,
  'The unauthenticated developer stack must remain separate from oauth2-proxy.',
)

const adminWeb = service('admin-web')
assert(
  !adminWeb.ports || adminWeb.ports.length === 0,
  'admin-web must not publish a host port in the authenticated stack.',
)
assert(
  !adminWeb.labels || Object.keys(adminWeb.labels).length === 0,
  'admin-web must not carry Traefik labels.',
)
assert(
  !adminWeb.networks || !('dokploy-network' in adminWeb.networks),
  'admin-web must not join the public Traefik network.',
)
assert(
  environmentValue('admin-web', 'DOSVIT_ADMIN_AUTH_ENABLED') === 'true',
  'Admin Nuxt must enforce the trusted oauth2-proxy boundary.',
)

const proxy = service('oauth2-proxy')
assert(
  proxy.image === 'quay.io/oauth2-proxy/oauth2-proxy:v7.15.4',
  'oauth2-proxy must use the reviewed pinned image.',
)
assert(
  environmentValue('oauth2-proxy', 'OAUTH2_PROXY_UPSTREAMS') ===
    'http://admin-web:3000',
  'oauth2-proxy must be the sole upstream boundary for admin-web.',
)
assert(
  environmentValue('oauth2-proxy', 'OAUTH2_PROXY_PASS_AUTHORIZATION_HEADER') ===
    'true',
  'oauth2-proxy must forward the verified OIDC ID token.',
)
assert(
  environmentValue('oauth2-proxy', 'OAUTH2_PROXY_SKIP_AUTH_STRIP_HEADERS') ===
    'false',
  'oauth2-proxy must overwrite inbound auth and identity headers.',
)
assert(
  environmentValue('oauth2-proxy', 'OAUTH2_PROXY_PASS_USER_HEADERS') === 'true',
  'oauth2-proxy must set presentation-only identity headers.',
)
assert(
  environmentValue('oauth2-proxy', 'OAUTH2_PROXY_PASS_BASIC_AUTH') === 'false',
  'oauth2-proxy must not synthesize an upstream Basic credential.',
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

const proxyLabels = proxy.labels ?? {}
assert(
  Object.values(proxyLabels).some((value) => value.includes('admin.')),
  'The admin hostname must route to oauth2-proxy.',
)
assert(
  Object.values(proxyLabels).some((value) => value === '4180'),
  'The admin Traefik service must target oauth2-proxy port 4180.',
)

for (const [name, configured] of Object.entries(services)) {
  const labels = configured.labels ?? {}
  if (name !== 'oauth2-proxy') {
    assert(
      !Object.keys(labels).some((key) => key.includes('routers.dosvit-admin')),
      `Only oauth2-proxy may define the admin Traefik router; found ${name}.`,
    )
  }
  if (configured.image) {
    assert(
      configured.image.includes(':') && !configured.image.endsWith(':latest'),
      `${name} must use a pinned image tag.`,
    )
  }
}

assert(
  service('logto').image === 'svhd/logto:1.39.0' &&
    service('logto-migration').image === 'svhd/logto:1.39.0',
  'Logto runtime and migration services must use the same pinned image.',
)
const logtoLabels = service('logto').labels ?? {}
assert(
  Object.values(logtoLabels).some((value) =>
    value.includes('id.dosvit.preview.dev.terion.pro'),
  ),
  'The preview identity hostname must route to Logto.',
)

assert(
  environmentValue('public-web', 'DOSVIT_PUBLIC_AUTH_ENABLED') === 'true',
  'Public Nuxt authentication must be enabled.',
)
for (const name of [
  'DOSVIT_LOGTO_ENDPOINT',
  'DOSVIT_LOGTO_API_RESOURCE',
  'DOSVIT_PUBLIC_PUBLIC_ORIGIN',
  'DOSVIT_PUBLIC_LOGTO_APP_ID',
  'DOSVIT_PUBLIC_LOGTO_APP_SECRET',
  'DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY',
]) {
  environmentValue('public-web', name)
}
for (const name of [
  'DOSVIT_LOGTO_ENDPOINT',
  'DOSVIT_LOGTO_API_RESOURCE',
  'DOSVIT_LOGTO_ADMIN_APPLICATION_ID',
  'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID',
]) {
  environmentValue('dosvit-api', name)
}
assert(
  environmentValue('dosvit-api', 'DOSVIT_LOGTO_API_RESOURCE') !==
    environmentValue('dosvit-api', 'DOSVIT_LOGTO_ADMIN_APPLICATION_ID'),
  'API and admin token audiences must remain distinct.',
)

// Hard release gate: platform -> Logto migration/lockdown/readiness ->
// dry-run -> apply -> unchanged -> tenant fleet -> workloads.
dependency(
  'platform-migration',
  'logto-database-bootstrap',
  'service_completed_successfully',
)
dependency(
  'logto-migration',
  'platform-migration',
  'service_completed_successfully',
)
dependency(
  'logto-database-lockdown',
  'logto-migration',
  'service_completed_successfully',
)
dependency('logto', 'logto-database-lockdown', 'service_completed_successfully')
dependency('identity-dry-run', 'logto', 'service_healthy')
dependency(
  'identity-apply',
  'identity-dry-run',
  'service_completed_successfully',
)
dependency(
  'identity-unchanged',
  'identity-apply',
  'service_completed_successfully',
)
dependency('seed', 'identity-unchanged', 'service_completed_successfully')
dependency('dosvit-api', 'seed', 'service_completed_successfully')
dependency('public-web', 'dosvit-api', 'service_healthy')
dependency('admin-web', 'dosvit-api', 'service_healthy')
dependency('oauth2-proxy', 'admin-web', 'service_healthy')

const unchangedCommand = service('identity-unchanged').command?.join(' ') ?? ''
assert(
  unchangedCommand.includes('"outcome":"unchanged"'),
  'The second identity apply must require an unchanged result.',
)

console.info('Authenticated Compose hard gates validated.')
