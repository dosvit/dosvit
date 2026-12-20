import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { validateRenderedReleaseOverlay } from './release-overlay-validation'

const projectRoot = resolve(
  fileURLToPath(new URL('.', import.meta.url)),
  '../..',
)
const digest = `sha256:${'a'.repeat(64)}`

const secretEnvironment = (names: readonly string[]) =>
  names.map((name) => ({
    name,
    valueFrom: {
      secretKeyRef: {
        name: 'dosvit-runtime-secrets',
        key: name,
      },
    },
  }))

const deployment = (
  name: string,
  containerName: string,
  secretNames: readonly string[],
  secretVolumes: readonly string[] = [],
) => ({
  apiVersion: 'apps/v1',
  kind: 'Deployment',
  metadata: { name },
  spec: {
    template: {
      spec: {
        containers: [
          {
            name: containerName,
            image: `registry.gov.ua/dosvit/${containerName}@${digest}`,
            env: secretEnvironment(secretNames),
          },
        ],
        volumes: secretVolumes.map((volumeName) => ({
          name: volumeName,
          secret: { secretName: 'dosvit-tenant-databases' },
        })),
      },
    },
  },
})

const releaseManifests = (): Record<string, unknown>[] => [
  deployment(
    'dosvit-api',
    'api',
    [
      'DOSVIT_PLATFORM_DATABASE_URL',
      'DOSVIT_S3_ACCESS_KEY',
      'DOSVIT_S3_SECRET_KEY',
      'DOSVIT_IMAGOR_SECRET',
      'DOSVIT_MEILISEARCH_API_KEY',
      'DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID',
      'DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET',
      'INNGEST_EVENT_KEY',
    ],
    ['tenant-database-credentials'],
  ),
  deployment(
    'dosvit-jobs',
    'jobs',
    [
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
    ['tenant-database-credentials'],
  ),
  deployment('dosvit-public-web', 'public-web', [
    'DOSVIT_PUBLIC_LOGTO_APP_SECRET',
    'DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY',
  ]),
  deployment('dosvit-admin-web', 'admin-web', []),
  deployment('dosvit-logto', 'logto', ['DB_URL']),
  deployment('dosvit-oauth2-proxy', 'oauth2-proxy', [
    'OAUTH2_PROXY_CLIENT_SECRET',
    'OAUTH2_PROXY_COOKIE_SECRET',
  ]),
  {
    apiVersion: 'batch/v1',
    kind: 'Job',
    metadata: { name: 'dosvit-tenant-fleet-migration' },
    spec: {
      template: {
        spec: {
          containers: [
            {
              name: 'fleet-migration',
              image: `registry.gov.ua/dosvit/api@${digest}`,
              env: secretEnvironment([
                'DOSVIT_PLATFORM_DATABASE_URL',
                'DOSVIT_TENANT_ADMIN_DATABASE_URL',
              ]),
            },
          ],
        },
      },
    },
  },
  {
    apiVersion: 'batch/v1',
    kind: 'Job',
    metadata: { name: 'dosvit-identity-provision' },
    spec: {
      template: {
        spec: {
          containers: [
            {
              name: 'identity-provision',
              image: `registry.gov.ua/dosvit/api@${digest}`,
              env: secretEnvironment([
                'DOSVIT_PLATFORM_DATABASE_URL',
                'DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID',
                'DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET',
              ]),
            },
          ],
        },
      },
    },
  },
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'dosvit-api-config' },
    data: {
      DOSVIT_API_APP_VERSION: '2026.08.02',
      DOSVIT_LOGTO_ENDPOINT: 'https://identity.dosvit.gov.ua',
      DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.gov.ua',
      DOSVIT_LOGTO_ADMIN_APPLICATION_ID: 'admin-oauth2-proxy-production',
      DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'dosvit-system-production',
      DOSVIT_S3_ENDPOINT: 'https://objects.dosvit.gov.ua',
      DOSVIT_IMAGOR_PUBLIC_URL: 'https://images.dosvit.gov.ua',
      DOSVIT_MEILISEARCH_URL:
        'http://meilisearch.search.svc.cluster.local:7700',
      DOSVIT_PHOTON_URL: 'http://photon.geocoding.svc.cluster.local:2322',
      INNGEST_API_BASE_URL: 'https://inngest-api.dosvit.gov.ua',
      INNGEST_EVENT_API_BASE_URL: 'https://inngest-events.dosvit.gov.ua',
      OTEL_EXPORTER_OTLP_ENDPOINT:
        'http://otel-collector.observability.svc.cluster.local:4318',
    },
  },
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'dosvit-jobs-config' },
    data: {
      DOSVIT_JOBS_APP_VERSION: '2026.08.02',
      DOSVIT_INNGEST_GATEWAY_URL:
        'wss://inngest-connect.dosvit.gov.ua/v0/connect',
      INNGEST_API_BASE_URL: 'https://inngest-api.dosvit.gov.ua',
      INNGEST_EVENT_API_BASE_URL: 'https://inngest-events.dosvit.gov.ua',
      DOSVIT_S3_ENDPOINT: 'https://objects.dosvit.gov.ua',
      DOSVIT_IMAGOR_PUBLIC_URL: 'https://images.dosvit.gov.ua',
      DOSVIT_MEILISEARCH_URL:
        'http://meilisearch.search.svc.cluster.local:7700',
      DOSVIT_LOGTO_ENDPOINT: 'https://identity.dosvit.gov.ua',
      DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.gov.ua',
      DOSVIT_NOTIFICATION_MESSAGE_ID_DOMAIN: 'notifications.dosvit.gov.ua',
      DOSVIT_SMTP_HOST: 'smtp.dosvit.gov.ua',
      DOSVIT_SMTP_FROM_ADDRESS: 'no-reply@dosvit.gov.ua',
      OTEL_EXPORTER_OTLP_ENDPOINT:
        'http://otel-collector.observability.svc.cluster.local:4318',
    },
  },
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'dosvit-public-web-config' },
    data: {
      DOSVIT_PUBLIC_WEB_APP_VERSION: '2026.08.02',
      NUXT_DOSVIT_API_BASE_URL: 'http://dosvit-api:4000',
      NUXT_PUBLIC_DOSVIT_API_BASE_URL: 'http://dosvit-api:4000',
      DOSVIT_PUBLIC_AUTH_ENABLED: 'true',
      DOSVIT_LOGTO_ENDPOINT: 'https://identity.dosvit.gov.ua',
      DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'dosvit-system-production',
      DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.gov.ua',
      DOSVIT_PUBLIC_PUBLIC_ORIGIN: 'https://hromada.gov.ua',
      DOSVIT_PUBLIC_LOGTO_APP_ID: 'public-production-application',
      OTEL_EXPORTER_OTLP_ENDPOINT:
        'http://otel-collector.observability.svc.cluster.local:4318',
    },
  },
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'dosvit-admin-web-config' },
    data: {
      DOSVIT_ADMIN_WEB_APP_VERSION: '2026.08.02',
      NUXT_DOSVIT_API_BASE_URL: 'http://dosvit-api:4000',
      NUXT_PUBLIC_DOSVIT_API_BASE_URL: 'http://dosvit-api:4000',
      DOSVIT_ADMIN_AUTH_ENABLED: 'true',
      NUXT_DOSVIT_ADMIN_HOST_MAP: '{"admin.hromada.gov.ua":"hromada.gov.ua"}',
      NUXT_PUBLIC_DOSVIT_SUPPORT_URL: 'https://support.dosvit.gov.ua',
      OTEL_EXPORTER_OTLP_ENDPOINT:
        'http://otel-collector.observability.svc.cluster.local:4318',
    },
  },
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'dosvit-fleet-migration-config' },
    data: {
      DOSVIT_DATABASE_TOOL_VERSION: '2026.08.02',
      DOSVIT_TENANT_CLUSTER_KEY: 'production-primary',
      DOSVIT_MIGRATION_MUNICIPALITY_IDS: '5a6860fd-cf94-5ce5-82b1-f2f0bc738ddb',
      OTEL_EXPORTER_OTLP_ENDPOINT:
        'http://otel-collector.observability.svc.cluster.local:4318',
    },
  },
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'dosvit-logto-config' },
    data: {
      ENDPOINT: 'https://identity.dosvit.gov.ua',
      ADMIN_ENDPOINT: 'http://dosvit-logto:3302',
      PORT: '3301',
      ADMIN_PORT: '3302',
    },
  },
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'dosvit-oauth2-proxy-config' },
    data: {
      OAUTH2_PROXY_PROVIDER: 'oidc',
      OAUTH2_PROXY_CLIENT_ID: 'admin-oauth2-proxy-production',
      OAUTH2_PROXY_OIDC_ISSUER_URL: 'https://identity.dosvit.gov.ua/oidc',
      OAUTH2_PROXY_SCOPE:
        'openid profile email urn:logto:scope:organizations urn:logto:scope:organization_roles',
      OAUTH2_PROXY_UPSTREAMS: 'http://dosvit-admin-web:3000',
      OAUTH2_PROXY_COOKIE_SECURE: 'true',
      OAUTH2_PROXY_PASS_AUTHORIZATION_HEADER: 'true',
      OAUTH2_PROXY_SKIP_AUTH_STRIP_HEADERS: 'false',
    },
  },
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'dosvit-identity-provision-config' },
    data: {
      DOSVIT_IDENTITY_MUNICIPALITY_IDS: '5a6860fd-cf94-5ce5-82b1-f2f0bc738ddb',
      DOSVIT_LOGTO_ENDPOINT: 'https://identity.dosvit.gov.ua',
      DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.gov.ua',
      DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE: 'https://default.logto.app/api',
      DOSVIT_LOGTO_PUBLIC_APPLICATION_ID: 'public-production-application',
      DOSVIT_LOGTO_ADMIN_APPLICATION_ID: 'admin-oauth2-proxy-production',
      DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS: 'https://hromada.gov.ua/auth/callback',
      DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS: 'https://hromada.gov.ua',
      DOSVIT_LOGTO_ADMIN_REDIRECT_URIS:
        'https://admin.hromada.gov.ua/oauth2/callback',
      DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS:
        'https://admin.hromada.gov.ua',
      DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'dosvit-system-production',
      DOSVIT_PROVISION_OPERATOR_ID: '00000000-0000-4000-8000-000000000001',
      DOSVIT_PROVISION_OPERATOR_SUBJECT: 'dosvit-release-identity-provisioner',
      DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID: 'dosvit-system-production',
    },
  },
  ...[
    ['dosvit-public-web', 'hromada.gov.ua', 'dosvit-public-web'],
    ['dosvit-admin-web', 'admin.hromada.gov.ua', 'dosvit-oauth2-proxy'],
    ['dosvit-logto', 'identity.dosvit.gov.ua', 'dosvit-logto'],
    ['dosvit-api', 'api.dosvit.gov.ua', 'dosvit-api'],
  ].map(([name, host, serviceName]) => ({
    apiVersion: 'networking.k8s.io/v1',
    kind: 'Ingress',
    metadata: { name },
    spec: {
      tls: [{ hosts: [host], secretName: `${name}-tls` }],
      rules: [
        {
          host,
          http: {
            paths: [
              {
                path: '/',
                backend: { service: { name: serviceName } },
              },
            ],
          },
        },
      ],
    },
  })),
]

const renderedRelease = (manifests = releaseManifests()): string =>
  manifests.map((manifest) => JSON.stringify(manifest)).join('\n---\n')

describe('release overlay validation', () => {
  it('accepts a complete rendered release with digest-pinned application images', () => {
    expect(validateRenderedReleaseOverlay(renderedRelease())).toEqual([])
  })

  it('rejects mutable images and unresolved configuration placeholders', () => {
    const manifests = releaseManifests()
    const api = manifests.find(
      (manifest) =>
        manifest.kind === 'Deployment' &&
        (manifest.metadata as { name?: string }).name === 'dosvit-api',
    ) as { spec: { template: { spec: { containers: { image: string }[] } } } }
    const apiContainer = api.spec.template.spec.containers[0]
    if (!apiContainer) throw new Error('API test fixture container is missing.')
    apiContainer.image = 'registry.gov.ua/dosvit/api:2026.08.02'
    const apiConfig = manifests.find(
      (manifest) =>
        manifest.kind === 'ConfigMap' &&
        (manifest.metadata as { name?: string }).name === 'dosvit-api-config',
    ) as { data: Record<string, string> }
    apiConfig.data.DOSVIT_LOGTO_ENDPOINT = 'https://identity.example.invalid'

    const errors = validateRenderedReleaseOverlay(renderedRelease(manifests))
    expect(errors).toContain(
      'Deployment/dosvit-api application image must be pinned by sha256 digest.',
    )
    expect(
      errors.some((error) => error.includes('reserved example domain')),
    ).toBe(true)
  })

  it('rejects missing Secret keys and does not expose encoded placeholder values', () => {
    const manifests = releaseManifests()
    const publicDeployment = manifests.find(
      (manifest) =>
        manifest.kind === 'Deployment' &&
        (manifest.metadata as { name?: string }).name === 'dosvit-public-web',
    ) as {
      spec: {
        template: { spec: { containers: { env: Record<string, unknown>[] }[] } }
      }
    }
    const publicContainer = publicDeployment.spec.template.spec.containers[0]
    if (!publicContainer)
      throw new Error('Public test fixture container is missing.')
    publicContainer.env = []
    manifests.push({
      apiVersion: 'v1',
      kind: 'Secret',
      metadata: { name: 'rendered-provider-secret' },
      data: {
        token: Buffer.from('replace-me-provider-token').toString('base64'),
      },
    })

    const errors = validateRenderedReleaseOverlay(renderedRelease(manifests))
    expect(errors).toContain(
      'Deployment/dosvit-public-web must resolve DOSVIT_PUBLIC_LOGTO_APP_SECRET through a named Secret key.',
    )
    expect(
      errors.some((error) =>
        error.includes(
          'Secret/rendered-provider-secret.data.token contains the replace-me placeholder.',
        ),
      ),
    ).toBe(true)
    expect(errors.join('\n')).not.toContain('replace-me-provider-token')
  })

  it('renders and validates an operator-supplied Kustomize overlay directory', () => {
    const temporaryDirectory = mkdtempSync(
      join(tmpdir(), 'dosvit-release-overlay-'),
    )
    try {
      writeFileSync(
        join(temporaryDirectory, 'kustomization.yaml'),
        'apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\nresources:\n  - release.yaml\n',
      )
      writeFileSync(join(temporaryDirectory, 'release.yaml'), renderedRelease())

      const result = spawnSync(
        'bun',
        ['infra/k8s/validate-release-overlay.ts', temporaryDirectory],
        { cwd: projectRoot, encoding: 'utf8' },
      )

      expect(result.stderr).toBe('')
      expect(result.stdout).toContain('is structurally valid.')
      expect(result.status).toBe(0)
    } finally {
      rmSync(temporaryDirectory, { recursive: true, force: true })
    }
  })
})
