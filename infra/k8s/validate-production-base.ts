import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

type ValidationInput = {
  readonly projectRoot: string
  readonly renderedYaml?: string
  readonly dockerfile?: string
}

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const valueAt = (value: unknown, path: readonly string[]): unknown => {
  let current = value
  for (const segment of path) {
    const record = asRecord(current)
    if (!record) return undefined
    current = record[segment]
  }
  return current
}

const arrayAt = (value: unknown, path: readonly string[]): unknown[] => {
  const candidate = valueAt(value, path)
  return Array.isArray(candidate) ? candidate : []
}

const stringAt = (
  value: unknown,
  path: readonly string[],
): string | undefined => {
  const candidate = valueAt(value, path)
  return typeof candidate === 'string' ? candidate : undefined
}

const renderKustomizeBase = (projectRoot: string): string => {
  const result = Bun.spawnSync({
    cmd: ['kubectl', 'kustomize', 'infra/k8s/base'],
    cwd: projectRoot,
    stdout: 'pipe',
    stderr: 'pipe',
  })
  if (result.exitCode !== 0) {
    const stderr = new TextDecoder().decode(result.stderr).trim()
    throw new Error(`kubectl kustomize failed: ${stderr || 'unknown error'}`)
  }
  return new TextDecoder().decode(result.stdout)
}

const parseManifests = (renderedYaml: string): unknown[] =>
  renderedYaml
    .split(/^---\s*$/mu)
    .map((document) => document.trim())
    .filter(Boolean)
    .map((document) => Bun.YAML.parse(document))

const namedManifests = (
  manifests: readonly unknown[],
  kind: string,
): Map<string, unknown> =>
  new Map(
    manifests
      .filter((manifest) => valueAt(manifest, ['kind']) === kind)
      .map((manifest) => [
        stringAt(manifest, ['metadata', 'name']) ?? '',
        manifest,
      ]),
  )

const validateDockerfile = (dockerfile: string, errors: string[]): void => {
  for (const target of ['api', 'jobs', 'public-web', 'admin-web']) {
    const targetHeader = new RegExp(`^FROM\\s+.+\\s+AS\\s+${target}$`, 'imu')
    if (!targetHeader.test(dockerfile)) {
      errors.push(`Dockerfile is missing the ${target} target.`)
      continue
    }
    const targetStart = dockerfile.search(targetHeader)
    const remaining = dockerfile.slice(targetStart)
    const nextTarget = remaining.slice(1).search(/^FROM\s+/imu)
    const targetBody =
      nextTarget === -1 ? remaining : remaining.slice(0, nextTarget + 1)
    if (!/^USER\s+bun$/imu.test(targetBody)) {
      errors.push(`Dockerfile target ${target} must run as the bun user.`)
    }
  }
  if (/:(?:latest)\b/iu.test(dockerfile)) {
    errors.push('Dockerfile must not use a latest image tag.')
  }
}

type DeploymentExpectation = {
  readonly image: string
  readonly secretNames: readonly string[]
  readonly secretKeys?: readonly string[]
}

const validateDeployment = (
  name: string,
  deployment: unknown,
  expectation: DeploymentExpectation,
  errors: string[],
): void => {
  if (valueAt(deployment, ['spec', 'replicas']) !== 1) {
    errors.push(`${name} must keep the base replica count explicit at one.`)
  }
  if (
    valueAt(deployment, [
      'spec',
      'template',
      'spec',
      'automountServiceAccountToken',
    ]) !== false
  ) {
    errors.push(`${name} must not mount a Kubernetes service-account token.`)
  }
  if (
    valueAt(deployment, [
      'spec',
      'template',
      'spec',
      'securityContext',
      'runAsNonRoot',
    ]) !== true ||
    valueAt(deployment, [
      'spec',
      'template',
      'spec',
      'securityContext',
      'seccompProfile',
      'type',
    ]) !== 'RuntimeDefault'
  ) {
    errors.push(`${name} must use the restricted pod security baseline.`)
  }

  const containers = arrayAt(deployment, [
    'spec',
    'template',
    'spec',
    'containers',
  ])
  const container = containers[0]
  if (containers.length !== 1 || !container) {
    errors.push(`${name} must contain exactly one application container.`)
    return
  }
  const image = stringAt(container, ['image']) ?? ''
  if (image !== expectation.image || image.includes(':latest')) {
    errors.push(`${name} must use its pinned production image contract.`)
  }
  for (const probe of ['startupProbe', 'livenessProbe', 'readinessProbe']) {
    if (!asRecord(valueAt(container, [probe]))) {
      errors.push(`${name} is missing ${probe}.`)
    }
  }
  if (
    valueAt(container, ['securityContext', 'allowPrivilegeEscalation']) !==
      false ||
    valueAt(container, ['securityContext', 'readOnlyRootFilesystem']) !==
      true ||
    !arrayAt(container, ['securityContext', 'capabilities', 'drop']).includes(
      'ALL',
    )
  ) {
    errors.push(`${name} must use the restricted container security baseline.`)
  }
  if (
    !asRecord(valueAt(container, ['resources', 'requests'])) ||
    !asRecord(valueAt(container, ['resources', 'limits']))
  ) {
    errors.push(`${name} must declare resource requests and limits.`)
  }

  const environment = arrayAt(container, ['env'])
  const secretNames = new Set(
    environment
      .map((source) => stringAt(source, ['valueFrom', 'secretKeyRef', 'name']))
      .filter((secret): secret is string => Boolean(secret)),
  )
  if (
    [...secretNames].sort().join('\n') !==
    [...expectation.secretNames].sort().join('\n')
  ) {
    errors.push(
      `${name} must use only its declared externally managed Secrets.`,
    )
  }

  const secretKeys = new Set(
    environment
      .map((source) => stringAt(source, ['valueFrom', 'secretKeyRef', 'key']))
      .filter((key): key is string => Boolean(key)),
  )
  for (const key of expectation.secretKeys ?? []) {
    if (!secretKeys.has(key)) {
      errors.push(`${name} must receive ${key} from its runtime Secret.`)
    }
  }
}

export const validateProductionDeploymentBaseline = (
  input: ValidationInput,
): string[] => {
  const errors: string[] = []
  const dockerfile =
    input.dockerfile ??
    readFileSync(resolve(input.projectRoot, 'Dockerfile'), 'utf8')
  validateDockerfile(dockerfile, errors)

  const healthRoutes = [
    'apps/public-web/server/routes/health/live.get.ts',
    'apps/public-web/server/routes/health/ready.get.ts',
    'apps/admin-web/server/routes/health/live.get.ts',
    'apps/admin-web/server/routes/health/ready.get.ts',
  ]
  for (const route of healthRoutes) {
    if (!existsSync(resolve(input.projectRoot, route))) {
      errors.push(`Missing Nuxt health route ${route}.`)
    }
  }

  const manifests = parseManifests(
    input.renderedYaml ?? renderKustomizeBase(input.projectRoot),
  )
  if (manifests.some((manifest) => valueAt(manifest, ['kind']) === 'Secret')) {
    errors.push(
      'The production base must not contain Secret values or templates.',
    )
  }

  const deployments = namedManifests(manifests, 'Deployment')
  const services = namedManifests(manifests, 'Service')
  const expectedWorkloads = new Map<string, DeploymentExpectation>([
    [
      'dosvit-api',
      {
        image: 'registry.example.invalid/dosvit/api:sha-replace-me',
        secretNames: ['dosvit-api-secrets'],
      },
    ],
    [
      'dosvit-jobs',
      {
        image: 'registry.example.invalid/dosvit/jobs:sha-replace-me',
        secretNames: ['dosvit-jobs-secrets'],
        secretKeys: [
          'DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID',
          'DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET',
        ],
      },
    ],
    [
      'dosvit-public-web',
      {
        image: 'registry.example.invalid/dosvit/public-web:sha-replace-me',
        secretNames: ['dosvit-public-web-secrets'],
        secretKeys: [
          'DOSVIT_PUBLIC_LOGTO_APP_SECRET',
          'DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY',
        ],
      },
    ],
    [
      'dosvit-admin-web',
      {
        image: 'registry.example.invalid/dosvit/admin-web:sha-replace-me',
        secretNames: [],
      },
    ],
    [
      'dosvit-logto',
      {
        image:
          'svhd/logto:1.39.0@sha256:9dc15595766961d0d81d1026fc38294eacf3ce32d6dab2e9dbeb6d9b10e7a031',
        secretNames: ['dosvit-logto-secrets'],
        secretKeys: ['DB_URL'],
      },
    ],
    [
      'dosvit-oauth2-proxy',
      {
        image:
          'quay.io/oauth2-proxy/oauth2-proxy:v7.15.3@sha256:10a1165743a192e1940b4708fb9647027185ce11a681a1c5519b442ff7f1f561',
        secretNames: ['dosvit-oauth2-proxy-secrets'],
        secretKeys: [
          'OAUTH2_PROXY_CLIENT_SECRET',
          'OAUTH2_PROXY_COOKIE_SECRET',
        ],
      },
    ],
  ])
  if (deployments.size !== expectedWorkloads.size) {
    errors.push('The production base must render exactly six Deployments.')
  }
  if (services.size !== expectedWorkloads.size) {
    errors.push('The production base must render exactly six Services.')
  }
  for (const [name, expectation] of expectedWorkloads) {
    const deployment = deployments.get(name)
    if (!deployment) {
      errors.push(`Missing Deployment ${name}.`)
    } else {
      validateDeployment(name, deployment, expectation, errors)
    }
    if (!services.has(name)) errors.push(`Missing Service ${name}.`)
  }

  const ingresses = namedManifests(manifests, 'Ingress')
  const expectedBoundaries = new Map([
    ['dosvit-public-web', 'public-browser'],
    ['dosvit-admin-web', 'authenticated-browser'],
    ['dosvit-logto', 'public-identity'],
    ['dosvit-api', 'restricted-integration-api'],
  ])
  if (ingresses.size !== expectedBoundaries.size) {
    errors.push('The production base must render exactly four Ingresses.')
  }
  for (const [name, boundary] of expectedBoundaries) {
    const ingress = ingresses.get(name)
    if (!ingress) {
      errors.push(`Missing Ingress ${name}.`)
    } else if (
      stringAt(ingress, ['metadata', 'labels', 'dosvit.ua/trust-boundary']) !==
      boundary
    ) {
      errors.push(
        `Ingress ${name} must declare the ${boundary} trust boundary.`,
      )
    }
  }
  const ingressBackends = (ingress: unknown): string[] =>
    arrayAt(ingress, ['spec', 'rules']).flatMap((rule) =>
      arrayAt(rule, ['http', 'paths'])
        .map((path) => stringAt(path, ['backend', 'service', 'name']))
        .filter((name): name is string => Boolean(name)),
    )
  const adminBackends = ingressBackends(ingresses.get('dosvit-admin-web'))
  if (
    adminBackends.length === 0 ||
    adminBackends.some((name) => name !== 'dosvit-oauth2-proxy')
  ) {
    errors.push('The admin Ingress must target only dosvit-oauth2-proxy.')
  }
  if (
    [...ingresses.values()].some((ingress) =>
      ingressBackends(ingress).includes('dosvit-admin-web'),
    )
  ) {
    errors.push('No Ingress may target the private dosvit-admin-web Service.')
  }

  const apiIngress = ingresses.get('dosvit-api')
  const apiRules = apiIngress ? arrayAt(apiIngress, ['spec', 'rules']) : []
  const apiPaths = apiRules.flatMap((rule) =>
    arrayAt(rule, ['http', 'paths']).map((path) => stringAt(path, ['path'])),
  )
  if (apiPaths.length !== 1 || apiPaths[0] !== '/rpc') {
    errors.push('The API Ingress must expose only the /rpc prefix.')
  }

  const jobs = namedManifests(manifests, 'Job')
  const migration = jobs.get('dosvit-tenant-fleet-migration')
  const identityProvision = jobs.get('dosvit-identity-provision')
  if (jobs.size !== 2 || !migration || !identityProvision) {
    errors.push(
      'The production base must contain the fleet migration and identity provisioning Jobs.',
    )
  } else {
    if (
      valueAt(migration, ['spec', 'suspend']) !== true ||
      valueAt(migration, ['spec', 'backoffLimit']) !== 0
    ) {
      errors.push('The fleet migration Job must be suspended and non-retrying.')
    }
    const migrationContainer = arrayAt(migration, [
      'spec',
      'template',
      'spec',
      'containers',
    ])[0]
    if (
      !arrayAt(migrationContainer, ['command']).includes(
        'packages/database/src/run-production-tenant-fleet.ts',
      )
    ) {
      errors.push('The fleet migration Job must run the production fleet tool.')
    }
    if (
      stringAt(migration, [
        'metadata',
        'annotations',
        'dosvit.ua/release-order',
      ]) !== 'after-platform-migrations-before-identity-provision'
    ) {
      errors.push(
        'The fleet migration Job must run before identity provisioning.',
      )
    }

    if (
      valueAt(identityProvision, ['spec', 'suspend']) !== true ||
      valueAt(identityProvision, ['spec', 'backoffLimit']) !== 0 ||
      typeof valueAt(identityProvision, ['spec', 'activeDeadlineSeconds']) !==
        'number'
    ) {
      errors.push(
        'The identity provisioning Job must be suspended, bounded, and non-retrying.',
      )
    }
    if (
      stringAt(identityProvision, [
        'metadata',
        'annotations',
        'dosvit.ua/release-order',
      ]) !== 'after-platform-and-tenant-migrations-before-application-rollout'
    ) {
      errors.push(
        'The identity provisioning Job must gate application rollout after migrations.',
      )
    }
    const identityContainer = arrayAt(identityProvision, [
      'spec',
      'template',
      'spec',
      'containers',
    ])[0]
    const identityCommand = arrayAt(identityContainer, ['command']).join('\n')
    for (const required of [
      'packages/database/src/provision-logto-identity.ts',
      '--apply',
      'RECONCILE_DOSVIT_LOGTO_IDENTITY',
      '"outcome":"unchanged"',
    ]) {
      if (!identityCommand.includes(required)) {
        errors.push(
          `The identity provisioning Job command must include ${required}.`,
        )
      }
    }
  }

  const migrationConfig = namedManifests(manifests, 'ConfigMap').get(
    'dosvit-fleet-migration-config',
  )

  const jobsConfig = namedManifests(manifests, 'ConfigMap').get(
    'dosvit-jobs-config',
  )
  for (const setting of [
    'DOSVIT_LOGTO_ENDPOINT',
    'DOSVIT_LOGTO_API_RESOURCE',
  ]) {
    if (!stringAt(jobsConfig, ['data', setting])) {
      errors.push(`dosvit-jobs-config must provide ${setting}.`)
    }
  }
  if (
    stringAt(migrationConfig, ['data', 'DOSVIT_MIGRATION_MUNICIPALITY_IDS']) !==
    'REPLACE_WITH_EXPLICIT_MUNICIPALITY_UUIDS'
  ) {
    errors.push(
      'The base migration cohort must remain an explicit fail-closed placeholder.',
    )
  }

  const configMaps = namedManifests(manifests, 'ConfigMap')
  const requiredConfig = new Map<string, readonly string[]>([
    [
      'dosvit-api-config',
      [
        'DOSVIT_LOGTO_ENDPOINT',
        'DOSVIT_LOGTO_API_RESOURCE',
        'DOSVIT_LOGTO_ADMIN_APPLICATION_ID',
        'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID',
      ],
    ],
    [
      'dosvit-public-web-config',
      [
        'DOSVIT_PUBLIC_AUTH_ENABLED',
        'DOSVIT_LOGTO_ENDPOINT',
        'DOSVIT_LOGTO_API_RESOURCE',
        'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID',
        'DOSVIT_PUBLIC_PUBLIC_ORIGIN',
        'DOSVIT_PUBLIC_LOGTO_APP_ID',
      ],
    ],
    ['dosvit-admin-web-config', ['DOSVIT_ADMIN_AUTH_ENABLED']],
    [
      'dosvit-oauth2-proxy-config',
      [
        'OAUTH2_PROXY_CLIENT_ID',
        'OAUTH2_PROXY_OIDC_ISSUER_URL',
        'OAUTH2_PROXY_SCOPE',
        'OAUTH2_PROXY_UPSTREAMS',
        'OAUTH2_PROXY_COOKIE_SECURE',
        'OAUTH2_PROXY_PASS_AUTHORIZATION_HEADER',
        'OAUTH2_PROXY_SKIP_AUTH_STRIP_HEADERS',
      ],
    ],
    [
      'dosvit-identity-provision-config',
      [
        'DOSVIT_IDENTITY_MUNICIPALITY_IDS',
        'DOSVIT_LOGTO_ENDPOINT',
        'DOSVIT_LOGTO_API_RESOURCE',
        'DOSVIT_LOGTO_PUBLIC_APPLICATION_ID',
        'DOSVIT_LOGTO_ADMIN_APPLICATION_ID',
        'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID',
        'DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID',
      ],
    ],
  ])
  for (const [name, settings] of requiredConfig) {
    const configMap = configMaps.get(name)
    if (!configMap) {
      errors.push(`Missing ConfigMap ${name}.`)
      continue
    }
    for (const setting of settings) {
      if (!stringAt(configMap, ['data', setting])) {
        errors.push(`${name} must provide ${setting}.`)
      }
    }
  }
  if (
    stringAt(configMaps.get('dosvit-admin-web-config'), [
      'data',
      'DOSVIT_ADMIN_AUTH_ENABLED',
    ]) !== 'true'
  ) {
    errors.push('Admin Nuxt must enable its trusted oauth2-proxy boundary.')
  }
  const oauthScope =
    stringAt(configMaps.get('dosvit-oauth2-proxy-config'), [
      'data',
      'OAUTH2_PROXY_SCOPE',
    ]) ?? ''
  if (!oauthScope.includes('urn:logto:scope:organization_roles')) {
    errors.push('oauth2-proxy must request signed Logto organization roles.')
  }
  const oauthProxyConfig = configMaps.get('dosvit-oauth2-proxy-config')
  // COOKIE_REFRESH is inert without a refresh token to refresh with, and the
  // API rejects the forwarded ID token once it expires.
  if (
    !oauthScope.split(' ').includes('offline_access') ||
    !stringAt(oauthProxyConfig, ['data', 'OAUTH2_PROXY_COOKIE_REFRESH'])
  ) {
    errors.push(
      'oauth2-proxy must request offline_access and refresh sessions before the ID token expires.',
    )
  }
  if (
    stringAt(oauthProxyConfig, [
      'data',
      'OAUTH2_PROXY_COOKIE_CSRF_PER_REQUEST',
    ]) !== 'true' ||
    stringAt(oauthProxyConfig, ['data', 'OAUTH2_PROXY_API_ROUTES']) !==
      '^/rpc/'
  ) {
    errors.push(
      'oauth2-proxy must isolate concurrent sign-in attempts and answer RPC calls without redirecting them.',
    )
  }
  if (
    stringAt(configMaps.get('dosvit-identity-provision-config'), [
      'data',
      'DOSVIT_IDENTITY_MUNICIPALITY_IDS',
    ]) !== 'REPLACE_WITH_EXPLICIT_MUNICIPALITY_UUIDS'
  ) {
    errors.push(
      'The base identity cohort must remain an explicit fail-closed placeholder.',
    )
  }

  const networkPolicies = namedManifests(manifests, 'NetworkPolicy')
  for (const name of [
    'dosvit-default-deny',
    'dosvit-allow-dns',
    'dosvit-admin-web-from-oauth2-proxy',
    'dosvit-web-to-api',
    'dosvit-oauth2-proxy-upstreams',
    'dosvit-identity-provision-to-logto',
    'dosvit-allow-observability-egress',
  ]) {
    if (!networkPolicies.has(name)) {
      errors.push(`Missing NetworkPolicy ${name}.`)
    }
  }
  const adminPolicy = JSON.stringify(
    networkPolicies.get('dosvit-admin-web-from-oauth2-proxy'),
  )
  if (
    !adminPolicy.includes('dosvit-admin-web') ||
    !adminPolicy.includes('dosvit-oauth2-proxy') ||
    !adminPolicy.includes('3000')
  ) {
    errors.push(
      'The admin-web NetworkPolicy must allow ingress only from oauth2-proxy.',
    )
  }
  const proxyPolicy = JSON.stringify(
    networkPolicies.get('dosvit-oauth2-proxy-upstreams'),
  )
  if (
    !proxyPolicy.includes('dosvit-admin-web') ||
    !proxyPolicy.includes('dosvit-logto')
  ) {
    errors.push('oauth2-proxy must be allowed to reach admin-web and Logto.')
  }

  return errors
}

if (import.meta.main) {
  const projectRoot = resolve(import.meta.dir, '../..')
  const errors = validateProductionDeploymentBaseline({ projectRoot })
  if (errors.length > 0) {
    for (const error of errors) console.error(`- ${error}`)
    process.exitCode = 1
  } else {
    console.info('Production deployment baseline is structurally valid.')
  }
}
