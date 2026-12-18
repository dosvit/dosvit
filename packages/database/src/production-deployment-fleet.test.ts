import { describe, expect, it } from 'vitest'

import { createProductionDeploymentArtifacts } from './production-deployment-artifacts'
import {
  createProductionDeploymentFleet,
  createProductionDeploymentFleetInputFromRegistry,
} from './production-deployment-fleet'

const configValues = (
  artifacts: ReadonlyMap<string, string>,
  name: string,
): Readonly<Record<string, string>> => {
  const patch = JSON.parse(artifacts.get(name) ?? 'null') as readonly {
    readonly path: string
    readonly value: string
  }[]
  return Object.fromEntries(
    patch.map(({ path, value }) => [path.replace('/data/', ''), value]),
  )
}

const input = {
  version: 1,
  apiHostname: 'api.dosvit.example.com',
  identityHostname: 'id.dosvit.example.com',
  logtoPublicApplicationId: 'public-web-production',
  logtoAdminApplicationId: 'admin-oauth2-proxy-production',
  logtoAdminIdTokenAudience: 'admin-oauth2-proxy-production',
  logtoSystemOrganizationId: 'dosvit-system-production',
  municipalities: [
    {
      id: '10000000-0000-4000-8000-000000000002',
      key: 'obrii',
      primaryHostname: 'obrii.dosvit.example.com',
      publicHostnames: ['obrii.dosvit.example.com'],
      adminHostname: 'obrii.admin.dosvit.example.com',
    },
    {
      id: '10000000-0000-4000-8000-000000000001',
      key: 'veselka',
      primaryHostname: 'veselka.dosvit.example.com',
      publicHostnames: [
        'www.veselka.dosvit.example.com',
        'veselka.dosvit.example.com',
      ],
      adminHostname: 'veselka.admin.dosvit.example.com',
    },
  ],
} as const

const registryIdentityOptions = {
  identityHostname: input.identityHostname,
  logtoPublicApplicationId: input.logtoPublicApplicationId,
  logtoAdminApplicationId: input.logtoAdminApplicationId,
  logtoAdminIdTokenAudience: input.logtoAdminIdTokenAudience,
  logtoSystemOrganizationId: input.logtoSystemOrganizationId,
} as const

describe('production deployment fleet', () => {
  it('sorts the registry and generates exact Logto allowlists for every alias', () => {
    const fleet = createProductionDeploymentFleet(input)

    expect(fleet.municipalities.map(({ key }) => key)).toEqual([
      'obrii',
      'veselka',
    ])
    expect(fleet.logtoRedirectPolicy.publicApplication.redirectUris).toEqual([
      'https://obrii.dosvit.example.com/auth/callback',
      'https://veselka.dosvit.example.com/auth/callback',
      'https://www.veselka.dosvit.example.com/auth/callback',
    ])
    expect(fleet.logtoRedirectPolicy.adminApplication.redirectUris).toEqual([
      'https://obrii.admin.dosvit.example.com/oauth2/callback',
      'https://veselka.admin.dosvit.example.com/oauth2/callback',
    ])
  })

  it('renders the identity and oauth2-proxy deployment contract without secrets', () => {
    const artifacts = createProductionDeploymentArtifacts(
      createProductionDeploymentFleet(input),
      { kustomizeBasePath: '../../base' },
    )
    const publicIngress = JSON.parse(
      artifacts.get('public-ingress.patch.json') ?? 'null',
    ) as readonly unknown[]
    const adminIngress = artifacts.get('admin-ingress.patch.json') ?? ''
    const identityIngress = artifacts.get('identity-ingress.patch.json') ?? ''
    const publicConfig = configValues(artifacts, 'public-web-config.patch.json')
    const adminConfig = configValues(artifacts, 'admin-web-config.patch.json')
    const apiConfig = configValues(artifacts, 'api-config.patch.json')
    const proxyConfig = configValues(
      artifacts,
      'oauth2-proxy-config.patch.json',
    )
    const provisionConfig = configValues(
      artifacts,
      'identity-provision-config.patch.json',
    )

    expect(publicIngress[0]).toMatchObject({
      op: 'replace',
      path: '/spec/tls',
      value: [
        {
          hosts: ['obrii.dosvit.example.com'],
          secretName: 'dosvit-obrii-public-tls',
        },
        {
          hosts: [
            'veselka.dosvit.example.com',
            'www.veselka.dosvit.example.com',
          ],
          secretName: 'dosvit-veselka-public-tls',
        },
      ],
    })
    expect(adminIngress).toContain('dosvit-oauth2-proxy')
    expect(adminIngress).not.toContain('dosvit-admin-web')
    expect(identityIngress).toContain('id.dosvit.example.com')
    expect(identityIngress).toContain('dosvit-identity-tls')
    expect(publicConfig).toMatchObject({
      DOSVIT_PUBLIC_AUTH_ENABLED: 'true',
      DOSVIT_LOGTO_ENDPOINT: 'https://id.dosvit.example.com',
      DOSVIT_LOGTO_API_RESOURCE: 'https://api.dosvit.example.com',
      DOSVIT_PUBLIC_PUBLIC_ORIGIN: 'https://obrii.dosvit.example.com',
      DOSVIT_PUBLIC_LOGTO_APP_ID: 'public-web-production',
    })
    expect(publicConfig).not.toHaveProperty('NUXT_LOGTO_APP_ID')
    expect(adminConfig).not.toHaveProperty('NUXT_LOGTO_APP_ID')
    expect(apiConfig).toMatchObject({
      DOSVIT_LOGTO_ENDPOINT: 'https://id.dosvit.example.com',
      DOSVIT_LOGTO_ADMIN_APPLICATION_ID: 'admin-oauth2-proxy-production',
      DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'dosvit-system-production',
    })
    expect(proxyConfig).toMatchObject({
      OAUTH2_PROXY_CLIENT_ID: 'admin-oauth2-proxy-production',
      OAUTH2_PROXY_OIDC_ISSUER_URL: 'https://id.dosvit.example.com/oidc',
      OAUTH2_PROXY_UPSTREAMS: 'http://dosvit-admin-web:3000',
    })
    expect(proxyConfig.OAUTH2_PROXY_SCOPE).toContain(
      'urn:logto:scope:organization_roles',
    )
    expect(provisionConfig).toMatchObject({
      DOSVIT_IDENTITY_MUNICIPALITY_IDS:
        '10000000-0000-4000-8000-000000000002,10000000-0000-4000-8000-000000000001',
      DOSVIT_LOGTO_PUBLIC_APPLICATION_ID: 'public-web-production',
      DOSVIT_LOGTO_ADMIN_APPLICATION_ID: 'admin-oauth2-proxy-production',
      DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: 'dosvit-system-production',
      DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID: 'dosvit-system-production',
      DOSVIT_LOGTO_ADMIN_REDIRECT_URIS:
        'https://obrii.admin.dosvit.example.com/oauth2/callback,https://veselka.admin.dosvit.example.com/oauth2/callback',
    })

    const serialized = [...artifacts.values()].join('\n')
    expect(serialized).not.toMatch(
      /CLIENT_SECRET|COOKIE_SECRET|DATABASE_URL|private-client-secret/u,
    )
  })

  it('rejects host and application identity collisions', () => {
    expect(() =>
      createProductionDeploymentFleet({
        ...input,
        identityHostname: 'veselka.admin.dosvit.example.com',
      }),
    ).toThrow(/assigned to both/u)
    expect(() =>
      createProductionDeploymentFleet({
        ...input,
        logtoAdminApplicationId: input.logtoPublicApplicationId,
        logtoAdminIdTokenAudience: input.logtoPublicApplicationId,
      }),
    ).toThrow(/application IDs must be different/u)
    expect(() =>
      createProductionDeploymentFleet({
        ...input,
        logtoAdminIdTokenAudience: 'unexpected-audience',
      }),
    ).toThrow(/must equal the oauth2-proxy/u)
  })

  it('derives reviewed admin hosts from ready platform-registry rows', () => {
    const derived = createProductionDeploymentFleetInputFromRegistry(
      [
        {
          id: '10000000-0000-4000-8000-000000000001',
          key: 'veselka',
          hostname: 'www.veselka.dosvit.example.com',
          isPrimary: false,
        },
        {
          id: '10000000-0000-4000-8000-000000000001',
          key: 'veselka',
          hostname: 'veselka.dosvit.example.com',
          isPrimary: true,
        },
      ],
      {
        adminDomainSuffix: 'admin.dosvit.example.com',
        apiHostname: 'api.dosvit.example.com',
        ...registryIdentityOptions,
      },
    )

    expect(
      createProductionDeploymentFleet(derived).municipalities[0],
    ).toMatchObject({
      key: 'veselka',
      primaryHostname: 'veselka.dosvit.example.com',
      adminHostname: 'veselka.admin.dosvit.example.com',
      publicHostnames: [
        'veselka.dosvit.example.com',
        'www.veselka.dosvit.example.com',
      ],
    })
  })

  it('fails when a ready registry municipality has no unambiguous primary domain', () => {
    expect(() =>
      createProductionDeploymentFleetInputFromRegistry(
        [
          {
            id: '10000000-0000-4000-8000-000000000001',
            key: 'veselka',
            hostname: 'veselka.dosvit.example.com',
            isPrimary: false,
          },
        ],
        {
          adminDomainSuffix: 'admin.dosvit.example.com',
          apiHostname: 'api.dosvit.example.com',
          ...registryIdentityOptions,
        },
      ),
    ).toThrow(/exactly one primary hostname/u)
  })
})
