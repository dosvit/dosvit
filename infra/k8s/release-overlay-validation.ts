import { parseAllDocuments } from 'yaml'

type Manifest = Record<string, unknown>

const APPLICATION_WORKLOADS = [
  {
    kind: 'Deployment',
    name: 'dosvit-api',
    container: 'api',
    secretEnvironment: [
      'DOSVIT_PLATFORM_DATABASE_URL',
      'DOSVIT_S3_ACCESS_KEY',
      'DOSVIT_S3_SECRET_KEY',
      'DOSVIT_IMAGOR_SECRET',
      'DOSVIT_MEILISEARCH_API_KEY',
      'DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID',
      'DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET',
      'INNGEST_EVENT_KEY',
    ],
    secretVolumes: ['tenant-database-credentials'],
  },
  {
    kind: 'Deployment',
    name: 'dosvit-jobs',
    container: 'jobs',
    secretEnvironment: [
      'DOSVIT_PLATFORM_DATABASE_URL',
      'DOSVIT_S3_ACCESS_KEY',
      'DOSVIT_S3_SECRET_KEY',
      'DOSVIT_IMAGOR_SECRET',
      'DOSVIT_MEILISEARCH_API_KEY',
      'DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID',
      'DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET',
      'DOSVIT_SMTP_USERNAME',
      'DOSVIT_SMTP_PASSWORD',
      'INNGEST_EVENT_KEY',
      'INNGEST_SIGNING_KEY',
    ],
    secretVolumes: ['tenant-database-credentials'],
  },
  {
    kind: 'Deployment',
    name: 'dosvit-public-web',
    container: 'public-web',
    secretEnvironment: [
      'DOSVIT_PUBLIC_LOGTO_APP_SECRET',
      'DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY',
    ],
    secretVolumes: [],
  },
  {
    kind: 'Deployment',
    name: 'dosvit-admin-web',
    container: 'admin-web',
    secretEnvironment: [],
    secretVolumes: [],
  },
  {
    kind: 'Deployment',
    name: 'dosvit-logto',
    container: 'logto',
    secretEnvironment: ['DB_URL'],
    secretVolumes: [],
  },
  {
    kind: 'Deployment',
    name: 'dosvit-oauth2-proxy',
    container: 'oauth2-proxy',
    secretEnvironment: [
      'OAUTH2_PROXY_CLIENT_SECRET',
      'OAUTH2_PROXY_COOKIE_SECRET',
    ],
    secretVolumes: [],
  },
  {
    kind: 'Job',
    name: 'dosvit-tenant-fleet-migration',
    container: 'fleet-migration',
    secretEnvironment: [
      'DOSVIT_PLATFORM_DATABASE_URL',
      'DOSVIT_TENANT_ADMIN_DATABASE_URL',
    ],
    secretVolumes: [],
  },
  {
    kind: 'Job',
    name: 'dosvit-identity-provision',
    container: 'identity-provision',
    secretEnvironment: [
      'DOSVIT_PLATFORM_DATABASE_URL',
      'DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID',
      'DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET',
    ],
    secretVolumes: [],
  },
] as const

const REQUIRED_CONFIG = {
  'dosvit-api-config': [
    'DOSVIT_API_APP_VERSION',
    'DOSVIT_LOGTO_ENDPOINT',
    'DOSVIT_LOGTO_API_RESOURCE',
    'DOSVIT_LOGTO_ADMIN_APPLICATION_ID',
    'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID',
    'DOSVIT_S3_ENDPOINT',
    'DOSVIT_IMAGOR_PUBLIC_URL',
    'DOSVIT_MEILISEARCH_URL',
    'DOSVIT_PHOTON_URL',
    'INNGEST_API_BASE_URL',
    'INNGEST_EVENT_API_BASE_URL',
    'OTEL_EXPORTER_OTLP_ENDPOINT',
  ],
  'dosvit-jobs-config': [
    'DOSVIT_JOBS_APP_VERSION',
    'DOSVIT_INNGEST_GATEWAY_URL',
    'INNGEST_API_BASE_URL',
    'INNGEST_EVENT_API_BASE_URL',
    'DOSVIT_S3_ENDPOINT',
    'DOSVIT_IMAGOR_PUBLIC_URL',
    'DOSVIT_MEILISEARCH_URL',
    'DOSVIT_LOGTO_ENDPOINT',
    'DOSVIT_LOGTO_API_RESOURCE',
    'DOSVIT_NOTIFICATION_MESSAGE_ID_DOMAIN',
    'DOSVIT_SMTP_HOST',
    'DOSVIT_SMTP_FROM_ADDRESS',
    'OTEL_EXPORTER_OTLP_ENDPOINT',
  ],
  'dosvit-public-web-config': [
    'DOSVIT_PUBLIC_WEB_APP_VERSION',
    'NUXT_DOSVIT_API_BASE_URL',
    'NUXT_PUBLIC_DOSVIT_API_BASE_URL',
    'DOSVIT_PUBLIC_AUTH_ENABLED',
    'DOSVIT_LOGTO_ENDPOINT',
    'DOSVIT_LOGTO_API_RESOURCE',
    'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID',
    'DOSVIT_PUBLIC_PUBLIC_ORIGIN',
    'DOSVIT_PUBLIC_LOGTO_APP_ID',
    'OTEL_EXPORTER_OTLP_ENDPOINT',
  ],
  'dosvit-admin-web-config': [
    'DOSVIT_ADMIN_WEB_APP_VERSION',
    'NUXT_DOSVIT_API_BASE_URL',
    'NUXT_PUBLIC_DOSVIT_API_BASE_URL',
    'DOSVIT_ADMIN_AUTH_ENABLED',
    'NUXT_DOSVIT_ADMIN_HOST_MAP',
    'NUXT_PUBLIC_DOSVIT_SUPPORT_URL',
    'OTEL_EXPORTER_OTLP_ENDPOINT',
  ],
  'dosvit-fleet-migration-config': [
    'DOSVIT_DATABASE_TOOL_VERSION',
    'DOSVIT_TENANT_CLUSTER_KEY',
    'DOSVIT_MIGRATION_MUNICIPALITY_IDS',
    'OTEL_EXPORTER_OTLP_ENDPOINT',
  ],
  'dosvit-logto-config': ['ENDPOINT', 'ADMIN_ENDPOINT', 'PORT', 'ADMIN_PORT'],
  'dosvit-oauth2-proxy-config': [
    'OAUTH2_PROXY_PROVIDER',
    'OAUTH2_PROXY_CLIENT_ID',
    'OAUTH2_PROXY_OIDC_ISSUER_URL',
    'OAUTH2_PROXY_SCOPE',
    'OAUTH2_PROXY_UPSTREAMS',
    'OAUTH2_PROXY_COOKIE_SECURE',
    'OAUTH2_PROXY_PASS_AUTHORIZATION_HEADER',
    'OAUTH2_PROXY_SKIP_AUTH_STRIP_HEADERS',
  ],
  'dosvit-identity-provision-config': [
    'DOSVIT_IDENTITY_MUNICIPALITY_IDS',
    'DOSVIT_LOGTO_ENDPOINT',
    'DOSVIT_LOGTO_API_RESOURCE',
    'DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE',
    'DOSVIT_LOGTO_PUBLIC_APPLICATION_ID',
    'DOSVIT_LOGTO_ADMIN_APPLICATION_ID',
    'DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS',
    'DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS',
    'DOSVIT_LOGTO_ADMIN_REDIRECT_URIS',
    'DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS',
    'DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID',
    'DOSVIT_PROVISION_OPERATOR_ID',
    'DOSVIT_PROVISION_OPERATOR_SUBJECT',
    'DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID',
  ],
} as const

const PLACEHOLDERS = [
  ['replace-me', /(?:^|[^a-z0-9])(?:sha-)?replace-me(?:$|[^a-z0-9])/iu],
  ['REPLACE_WITH_*', /REPLACE_WITH_[A-Z0-9_]+/u],
  ['unconfigured', /(?:^|[^a-z0-9])unconfigured(?:$|[^a-z0-9])/iu],
  ['build.invalid', /\.build\.invalid(?:$|[^a-z0-9-])/iu],
  [
    'reserved example domain',
    /(?:^|[^a-z0-9-])(?:[a-z0-9-]+\.)*example\.(?:invalid|com|org|net)(?:$|[^a-z0-9-])/iu,
  ],
] as const

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu
const DIGEST_IMAGE = /^\S+@sha256:[0-9a-f]{64}$/u
const URL_CONFIG_KEY = /(?:URL|URI|ENDPOINT|ORIGIN|RESOURCE)$/u

const asRecord = (value: unknown): Manifest | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Manifest)
    : undefined

const stringAt = (
  value: unknown,
  path: readonly string[],
): string | undefined => {
  let current = value
  for (const segment of path) {
    const record = asRecord(current)
    if (!record) return undefined
    current = record[segment]
  }
  return typeof current === 'string' ? current : undefined
}

const arrayAt = (value: unknown, path: readonly string[]): unknown[] => {
  let current = value
  for (const segment of path) {
    const record = asRecord(current)
    if (!record) return []
    current = record[segment]
  }
  return Array.isArray(current) ? current : []
}

const parseRenderedManifests = (renderedYaml: string): Manifest[] =>
  parseAllDocuments(renderedYaml)
    .map((document) => {
      if (document.errors.length > 0) throw document.errors[0]
      return document.toJS() as unknown
    })
    .map(asRecord)
    .filter((manifest): manifest is Manifest => Boolean(manifest))

const manifestName = (manifest: Manifest): string =>
  `${stringAt(manifest, ['kind']) ?? 'Unknown'}/${stringAt(manifest, ['metadata', 'name']) ?? 'unnamed'}`

const findManifest = (
  manifests: readonly Manifest[],
  kind: string,
  name: string,
): Manifest | undefined =>
  manifests.find(
    (manifest) =>
      stringAt(manifest, ['kind']) === kind &&
      stringAt(manifest, ['metadata', 'name']) === name,
  )

const findApplicationContainer = (
  manifest: Manifest,
  containerName: string,
): Manifest | undefined => {
  const prefix =
    stringAt(manifest, ['kind']) === 'CronJob'
      ? ['spec', 'jobTemplate', 'spec', 'template', 'spec', 'containers']
      : ['spec', 'template', 'spec', 'containers']
  return arrayAt(manifest, prefix)
    .map(asRecord)
    .find((container) => stringAt(container, ['name']) === containerName)
}

const workloadPodSpec = (manifest: Manifest): Manifest | undefined => {
  const path =
    stringAt(manifest, ['kind']) === 'CronJob'
      ? ['spec', 'jobTemplate', 'spec', 'template', 'spec']
      : ['spec', 'template', 'spec']
  let current: unknown = manifest
  for (const segment of path) {
    current = asRecord(current)?.[segment]
  }
  return asRecord(current)
}

const placeholderName = (value: string): string | undefined =>
  PLACEHOLDERS.find(([, pattern]) => pattern.test(value))?.[0]

const visitStrings = (
  value: unknown,
  path: string,
  visit: (value: string, path: string) => void,
): void => {
  if (typeof value === 'string') {
    visit(value, path)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      visitStrings(item, `${path}[${index}]`, visit)
    })
    return
  }
  const record = asRecord(value)
  if (!record) return
  for (const [key, child] of Object.entries(record)) {
    visitStrings(child, `${path}.${key}`, visit)
  }
}

const validateEndpoint = (
  key: string,
  value: string,
  location: string,
): string[] => {
  if (!URL_CONFIG_KEY.test(key)) return []
  try {
    const endpoint = new URL(value)
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(endpoint.protocol)) {
      return [`${location} must use an HTTP(S) or WebSocket endpoint.`]
    }
    if (endpoint.username || endpoint.password) {
      return [`${location} must not embed credentials.`]
    }
    return []
  } catch {
    return [`${location} must be an absolute endpoint URL.`]
  }
}

const validateJsonConfiguration = (
  configMapName: string,
  data: Manifest,
): string[] => {
  const errors: string[] = []
  if ('NUXT_LOGTO_RESOURCES' in data) {
    try {
      const resources = JSON.parse(String(data.NUXT_LOGTO_RESOURCES)) as unknown
      if (
        !Array.isArray(resources) ||
        resources.length === 0 ||
        resources.some((resource) => {
          if (typeof resource !== 'string') return true
          try {
            return new URL(resource).protocol !== 'https:'
          } catch {
            return true
          }
        })
      ) {
        errors.push(
          `${configMapName}.NUXT_LOGTO_RESOURCES must be a non-empty JSON array of HTTPS URLs.`,
        )
      }
    } catch {
      errors.push(`${configMapName}.NUXT_LOGTO_RESOURCES must be valid JSON.`)
    }
  }
  if ('NUXT_DOSVIT_ADMIN_HOST_MAP' in data) {
    try {
      const hostMap = asRecord(
        JSON.parse(String(data.NUXT_DOSVIT_ADMIN_HOST_MAP)),
      )
      if (!hostMap || Object.keys(hostMap).length === 0) {
        errors.push(
          `${configMapName}.NUXT_DOSVIT_ADMIN_HOST_MAP must contain at least one admin-to-public host mapping.`,
        )
      }
    } catch {
      errors.push(
        `${configMapName}.NUXT_DOSVIT_ADMIN_HOST_MAP must be valid JSON.`,
      )
    }
  }
  return errors
}

const validateConfigMaps = (manifests: readonly Manifest[]): string[] => {
  const errors: string[] = []
  for (const [name, requiredKeys] of Object.entries(REQUIRED_CONFIG)) {
    const configMap = findManifest(manifests, 'ConfigMap', name)
    const data = asRecord(configMap?.data)
    if (!data) {
      errors.push(`Missing ConfigMap ${name}.`)
      continue
    }
    for (const key of requiredKeys) {
      const value = data[key]
      if (typeof value !== 'string' || value.trim() === '') {
        errors.push(`${name}.${key} must be set in the release overlay.`)
        continue
      }
      errors.push(...validateEndpoint(key, value, `${name}.${key}`))
    }
    errors.push(...validateJsonConfiguration(name, data))
  }

  const cohort = stringAt(
    findManifest(manifests, 'ConfigMap', 'dosvit-fleet-migration-config'),
    ['data', 'DOSVIT_MIGRATION_MUNICIPALITY_IDS'],
  )
  if (
    cohort &&
    !cohort
      .split(',')
      .map((id) => id.trim())
      .every((id) => UUID.test(id))
  ) {
    errors.push(
      'dosvit-fleet-migration-config.DOSVIT_MIGRATION_MUNICIPALITY_IDS must be a comma-separated explicit UUID cohort.',
    )
  }
  const identityCohort = stringAt(
    findManifest(manifests, 'ConfigMap', 'dosvit-identity-provision-config'),
    ['data', 'DOSVIT_IDENTITY_MUNICIPALITY_IDS'],
  )
  if (
    identityCohort &&
    !identityCohort
      .split(',')
      .map((id) => id.trim())
      .every((id) => UUID.test(id))
  ) {
    errors.push(
      'dosvit-identity-provision-config.DOSVIT_IDENTITY_MUNICIPALITY_IDS must be a comma-separated explicit UUID cohort.',
    )
  }
  return errors
}

const validateWorkloads = (manifests: readonly Manifest[]): string[] => {
  const errors: string[] = []
  for (const workload of APPLICATION_WORKLOADS) {
    const manifest = findManifest(manifests, workload.kind, workload.name)
    if (!manifest) {
      errors.push(`Missing ${workload.kind} ${workload.name}.`)
      continue
    }
    const container = findApplicationContainer(manifest, workload.container)
    if (!container) {
      errors.push(
        `${workload.kind}/${workload.name} is missing application container ${workload.container}.`,
      )
      continue
    }
    const image = stringAt(container, ['image']) ?? ''
    if (!DIGEST_IMAGE.test(image)) {
      errors.push(
        `${workload.kind}/${workload.name} application image must be pinned by sha256 digest.`,
      )
    }
    const environment = new Map(
      arrayAt(container, ['env'])
        .map(asRecord)
        .map((entry) => [stringAt(entry, ['name']) ?? '', entry] as const),
    )
    for (const name of workload.secretEnvironment) {
      const reference = environment.get(name)
      if (
        !stringAt(reference, ['valueFrom', 'secretKeyRef', 'name']) ||
        !stringAt(reference, ['valueFrom', 'secretKeyRef', 'key'])
      ) {
        errors.push(
          `${workload.kind}/${workload.name} must resolve ${name} through a named Secret key.`,
        )
      }
    }
    const volumes = new Map(
      arrayAt(workloadPodSpec(manifest), ['volumes'])
        .map(asRecord)
        .map((volume) => [stringAt(volume, ['name']) ?? '', volume] as const),
    )
    for (const name of workload.secretVolumes) {
      if (!stringAt(volumes.get(name), ['secret', 'secretName'])) {
        errors.push(
          `${workload.kind}/${workload.name} must resolve volume ${name} through a named Secret.`,
        )
      }
    }
  }
  return errors
}

const ingressBackendNames = (ingress: Manifest): string[] =>
  arrayAt(ingress, ['spec', 'rules']).flatMap((rule) =>
    arrayAt(rule, ['http', 'paths'])
      .map((path) => stringAt(path, ['backend', 'service', 'name']))
      .filter((name): name is string => Boolean(name)),
  )

const validateIngresses = (manifests: readonly Manifest[]): string[] => {
  const errors: string[] = []
  const ingresses: Manifest[] = []
  for (const name of [
    'dosvit-public-web',
    'dosvit-admin-web',
    'dosvit-logto',
    'dosvit-api',
  ]) {
    const ingress = findManifest(manifests, 'Ingress', name)
    if (!ingress) {
      errors.push(`Missing Ingress ${name}.`)
      continue
    }
    ingresses.push(ingress)
    const hosts = arrayAt(ingress, ['spec', 'rules']).map((rule) =>
      stringAt(rule, ['host']),
    )
    if (hosts.length === 0 || hosts.some((host) => !host)) {
      errors.push(`Ingress/${name} must contain explicit rule hostnames.`)
    }
    const tls = arrayAt(ingress, ['spec', 'tls'])
    if (
      tls.length === 0 ||
      tls.some((entry) => !stringAt(entry, ['secretName']))
    ) {
      errors.push(`Ingress/${name} must reference explicit TLS Secret names.`)
    }
  }

  const adminIngress = findManifest(manifests, 'Ingress', 'dosvit-admin-web')
  if (
    adminIngress &&
    (ingressBackendNames(adminIngress).length === 0 ||
      ingressBackendNames(adminIngress).some(
        (name) => name !== 'dosvit-oauth2-proxy',
      ))
  ) {
    errors.push(
      'Ingress/dosvit-admin-web must target only dosvit-oauth2-proxy.',
    )
  }
  if (
    ingresses.some((ingress) =>
      ingressBackendNames(ingress).includes('dosvit-admin-web'),
    )
  ) {
    errors.push('No release Ingress may target private dosvit-admin-web.')
  }
  return errors
}

const validateRenderedSecrets = (manifests: readonly Manifest[]): string[] => {
  const errors: string[] = []
  for (const secret of manifests.filter(
    (manifest) => stringAt(manifest, ['kind']) === 'Secret',
  )) {
    for (const field of ['data', 'stringData']) {
      const values = asRecord(secret[field])
      if (!values) continue
      for (const [key, rawValue] of Object.entries(values)) {
        if (typeof rawValue !== 'string' || rawValue.length === 0) {
          errors.push(
            `${manifestName(secret)}.${field}.${key} must not be empty.`,
          )
          continue
        }
        const value =
          field === 'data'
            ? Buffer.from(rawValue, 'base64').toString('utf8')
            : rawValue
        const placeholder = placeholderName(value)
        if (placeholder) {
          errors.push(
            `${manifestName(secret)}.${field}.${key} contains the ${placeholder} placeholder.`,
          )
        }
      }
    }
  }
  return errors
}

export const validateRenderedReleaseOverlay = (
  renderedYaml: string,
): string[] => {
  let manifests: Manifest[]
  try {
    manifests = parseRenderedManifests(renderedYaml)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    return [`Rendered release YAML could not be parsed: ${message}`]
  }
  const errors = [
    ...validateWorkloads(manifests),
    ...validateConfigMaps(manifests),
    ...validateIngresses(manifests),
    ...validateRenderedSecrets(manifests),
  ]
  for (const manifest of manifests) {
    visitStrings(manifest, manifestName(manifest), (value, path) => {
      const placeholder = placeholderName(value)
      if (placeholder)
        errors.push(`${path} contains the ${placeholder} placeholder.`)
    })
  }
  return [...new Set(errors)]
}
