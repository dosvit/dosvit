import type { LogtoApplicationRedirectPolicy } from '@dosvit/auth-logto/redirect-policy'

import type {
  ProductionDeploymentFleet,
  ProductionDeploymentMunicipality,
} from './production-deployment-fleet'

export const productionDeploymentArtifactNames = [
  'admin-ingress.patch.json',
  'admin-web-config.patch.json',
  'api-config.patch.json',
  'api-ingress.patch.json',
  'fleet-manifest.json',
  'fleet-migration-config.patch.json',
  'identity-ingress.patch.json',
  'identity-provision-config.patch.json',
  'jobs-config.patch.json',
  'kustomization.yaml',
  'logto-config.patch.json',
  'logto-redirect-policy.json',
  'oauth2-proxy-config.patch.json',
  'public-ingress.patch.json',
  'public-web-config.patch.json',
] as const

export type ProductionDeploymentArtifacts = ReadonlyMap<string, string>

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

const ingressRule = (hostname: string, serviceName: string, path: string) => ({
  host: hostname,
  http: {
    paths: [
      {
        path,
        pathType: 'Prefix',
        backend: {
          service: { name: serviceName, port: { name: 'http' } },
        },
      },
    ],
  },
})

const ingressPatch = (
  tls: readonly {
    readonly hosts: readonly string[]
    readonly secretName: string
  }[],
  rules: readonly ReturnType<typeof ingressRule>[],
): string =>
  json([
    { op: 'replace', path: '/spec/tls', value: tls },
    { op: 'replace', path: '/spec/rules', value: rules },
  ])

const configPatch = (values: Readonly<Record<string, string>>): string =>
  json(
    Object.entries(values).map(([key, value]) => ({
      op: 'replace',
      path: `/data/${key}`,
      value,
    })),
  )

const kustomization = (
  basePath: string,
): string => `apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ${basePath}
patches:
  - path: public-ingress.patch.json
    target:
      group: networking.k8s.io
      version: v1
      kind: Ingress
      name: dosvit-public-web
  - path: admin-ingress.patch.json
    target:
      group: networking.k8s.io
      version: v1
      kind: Ingress
      name: dosvit-admin-web
  - path: api-ingress.patch.json
    target:
      group: networking.k8s.io
      version: v1
      kind: Ingress
      name: dosvit-api
  - path: identity-ingress.patch.json
    target:
      group: networking.k8s.io
      version: v1
      kind: Ingress
      name: dosvit-logto
  - path: public-web-config.patch.json
    target:
      version: v1
      kind: ConfigMap
      name: dosvit-public-web-config
  - path: admin-web-config.patch.json
    target:
      version: v1
      kind: ConfigMap
      name: dosvit-admin-web-config
  - path: api-config.patch.json
    target:
      version: v1
      kind: ConfigMap
      name: dosvit-api-config
  - path: jobs-config.patch.json
    target:
      version: v1
      kind: ConfigMap
      name: dosvit-jobs-config
  - path: fleet-migration-config.patch.json
    target:
      version: v1
      kind: ConfigMap
      name: dosvit-fleet-migration-config
  - path: logto-config.patch.json
    target:
      version: v1
      kind: ConfigMap
      name: dosvit-logto-config
  - path: oauth2-proxy-config.patch.json
    target:
      version: v1
      kind: ConfigMap
      name: dosvit-oauth2-proxy-config
  - path: identity-provision-config.patch.json
    target:
      version: v1
      kind: ConfigMap
      name: dosvit-identity-provision-config
`

const publicTls = (municipality: ProductionDeploymentMunicipality) => ({
  hosts: municipality.publicHostnames,
  secretName: municipality.publicTlsSecretName,
})

const adminTls = (municipality: ProductionDeploymentMunicipality) => ({
  hosts: [municipality.adminHostname],
  secretName: municipality.adminTlsSecretName,
})

const publicRules = (
  municipality: ProductionDeploymentMunicipality,
): ReturnType<typeof ingressRule>[] =>
  municipality.publicHostnames.map((hostname) =>
    ingressRule(hostname, 'dosvit-public-web', '/'),
  )

const fleetManifest = (fleet: ProductionDeploymentFleet) => ({
  version: 1,
  api: {
    hostname: fleet.apiHostname,
    tlsSecretName: fleet.apiTlsSecretName,
  },
  identity: {
    hostname: fleet.identityHostname,
    tlsSecretName: fleet.identityTlsSecretName,
    publicApplicationId: fleet.logtoPublicApplicationId,
    adminApplicationId: fleet.logtoAdminApplicationId,
    adminIdTokenAudience: fleet.logtoAdminIdTokenAudience,
    systemOrganizationId: fleet.logtoSystemOrganizationId,
  },
  municipalities: fleet.municipalities,
  dns: [
    ...fleet.municipalities.flatMap((municipality) =>
      municipality.publicHostnames.map((hostname) => ({
        hostname,
        surface: 'public',
        municipalityId: municipality.id,
        municipalityKey: municipality.key,
      })),
    ),
    ...fleet.municipalities.map((municipality) => ({
      hostname: municipality.adminHostname,
      surface: 'admin',
      municipalityId: municipality.id,
      municipalityKey: municipality.key,
    })),
    {
      hostname: fleet.identityHostname,
      surface: 'identity',
      municipalityId: null,
      municipalityKey: null,
    },
    {
      hostname: fleet.apiHostname,
      surface: 'api',
      municipalityId: null,
      municipalityKey: null,
    },
  ].sort((left, right) => {
    if (left.hostname === right.hostname) return 0
    return left.hostname < right.hostname ? -1 : 1
  }),
  logtoRedirectPolicy: fleet.logtoRedirectPolicy,
})

export const createProductionDeploymentArtifacts = (
  fleet: ProductionDeploymentFleet,
  options: { readonly kustomizeBasePath: string },
): ProductionDeploymentArtifacts => {
  if (!options.kustomizeBasePath.trim()) {
    throw new Error('The Kustomize base path must not be empty.')
  }
  const apiResource = `https://${fleet.apiHostname}`
  const identityEndpoint = `https://${fleet.identityHostname}`
  const identityIssuer = `${identityEndpoint}/oidc`
  const publicOrigin = `https://${fleet.municipalities[0]?.primaryHostname ?? ''}`
  const municipalityIds = fleet.municipalities.map(({ id }) => id).join(',')
  const publicRedirectUris =
    fleet.logtoRedirectPolicy.publicApplication.redirectUris.join(',')
  const publicPostLogoutRedirectUris =
    fleet.logtoRedirectPolicy.publicApplication.postLogoutRedirectUris.join(',')
  const adminRedirectUris =
    fleet.logtoRedirectPolicy.adminApplication.redirectUris.join(',')
  const adminPostLogoutRedirectUris =
    fleet.logtoRedirectPolicy.adminApplication.postLogoutRedirectUris.join(',')
  const adminHostMap = JSON.stringify(
    Object.fromEntries(
      fleet.municipalities.map((municipality) => [
        municipality.adminHostname,
        municipality.primaryHostname,
      ]),
    ),
  )
  const artifacts = new Map<string, string>([
    ['kustomization.yaml', kustomization(options.kustomizeBasePath)],
    [
      'public-ingress.patch.json',
      ingressPatch(
        fleet.municipalities.map(publicTls),
        fleet.municipalities.flatMap(publicRules),
      ),
    ],
    [
      'admin-ingress.patch.json',
      ingressPatch(
        fleet.municipalities.map(adminTls),
        fleet.municipalities.map((municipality) =>
          ingressRule(municipality.adminHostname, 'dosvit-oauth2-proxy', '/'),
        ),
      ),
    ],
    [
      'api-ingress.patch.json',
      ingressPatch(
        [{ hosts: [fleet.apiHostname], secretName: fleet.apiTlsSecretName }],
        [ingressRule(fleet.apiHostname, 'dosvit-api', '/rpc')],
      ),
    ],
    [
      'identity-ingress.patch.json',
      ingressPatch(
        [
          {
            hosts: [fleet.identityHostname],
            secretName: fleet.identityTlsSecretName,
          },
        ],
        [ingressRule(fleet.identityHostname, 'dosvit-logto', '/')],
      ),
    ],
    [
      'public-web-config.patch.json',
      configPatch({
        DOSVIT_PUBLIC_AUTH_ENABLED: 'true',
        DOSVIT_LOGTO_ENDPOINT: identityEndpoint,
        DOSVIT_LOGTO_API_RESOURCE: apiResource,
        DOSVIT_PUBLIC_PUBLIC_ORIGIN: publicOrigin,
        DOSVIT_PUBLIC_LOGTO_APP_ID: fleet.logtoPublicApplicationId,
      }),
    ],
    [
      'admin-web-config.patch.json',
      configPatch({ NUXT_DOSVIT_ADMIN_HOST_MAP: adminHostMap }),
    ],
    [
      'api-config.patch.json',
      configPatch({
        DOSVIT_LOGTO_ENDPOINT: identityEndpoint,
        DOSVIT_LOGTO_API_RESOURCE: apiResource,
        DOSVIT_LOGTO_ADMIN_APPLICATION_ID: fleet.logtoAdminIdTokenAudience,
        DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: fleet.logtoSystemOrganizationId,
      }),
    ],
    [
      'jobs-config.patch.json',
      configPatch({
        DOSVIT_LOGTO_ENDPOINT: identityEndpoint,
        DOSVIT_LOGTO_API_RESOURCE: apiResource,
      }),
    ],
    [
      'fleet-migration-config.patch.json',
      configPatch({ DOSVIT_MIGRATION_MUNICIPALITY_IDS: municipalityIds }),
    ],
    ['logto-config.patch.json', configPatch({ ENDPOINT: identityEndpoint })],
    [
      'oauth2-proxy-config.patch.json',
      configPatch({
        OAUTH2_PROXY_CLIENT_ID: fleet.logtoAdminApplicationId,
        OAUTH2_PROXY_COOKIE_SECURE: 'true',
        OAUTH2_PROXY_OIDC_ISSUER_URL: identityIssuer,
        OAUTH2_PROXY_PASS_AUTHORIZATION_HEADER: 'true',
        OAUTH2_PROXY_PROVIDER: 'oidc',
        OAUTH2_PROXY_SCOPE:
          'openid profile email urn:logto:scope:organizations urn:logto:scope:organization_roles',
        OAUTH2_PROXY_SKIP_AUTH_STRIP_HEADERS: 'false',
        OAUTH2_PROXY_UPSTREAMS: 'http://dosvit-admin-web:3000',
      }),
    ],
    [
      'identity-provision-config.patch.json',
      configPatch({
        DOSVIT_IDENTITY_MUNICIPALITY_IDS: municipalityIds,
        DOSVIT_LOGTO_ENDPOINT: identityEndpoint,
        DOSVIT_LOGTO_API_RESOURCE: apiResource,
        DOSVIT_LOGTO_PUBLIC_APPLICATION_ID: fleet.logtoPublicApplicationId,
        DOSVIT_LOGTO_ADMIN_APPLICATION_ID: fleet.logtoAdminApplicationId,
        DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS: publicRedirectUris,
        DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS:
          publicPostLogoutRedirectUris,
        DOSVIT_LOGTO_ADMIN_REDIRECT_URIS: adminRedirectUris,
        DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS:
          adminPostLogoutRedirectUris,
        DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: fleet.logtoSystemOrganizationId,
        DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID:
          fleet.logtoSystemOrganizationId,
      }),
    ],
    ['fleet-manifest.json', json(fleetManifest(fleet))],
    ['logto-redirect-policy.json', json(fleet.logtoRedirectPolicy)],
  ])

  const actualNames = [...artifacts.keys()].sort()
  if (
    actualNames.join('\n') !==
    [...productionDeploymentArtifactNames].sort().join('\n')
  ) {
    throw new Error('Production deployment artifact set is incomplete.')
  }
  return artifacts
}

export const parseLogtoRedirectPolicyArtifact = (
  artifacts: ProductionDeploymentArtifacts,
): LogtoApplicationRedirectPolicy => {
  const serialized = artifacts.get('logto-redirect-policy.json')
  if (!serialized) throw new Error('Logto redirect policy artifact is missing.')
  return JSON.parse(serialized) as LogtoApplicationRedirectPolicy
}
