import { describe, expect, it } from 'vitest'

import {
  IdentityControlPlaneError,
  type LogtoApplication,
  type LogtoIdentityControlPlanePort,
  reconcileDosvitIdentityControlPlane,
} from './identity-control-plane'
import type {
  CreateLogtoOrganizationInput,
  CreateLogtoOrganizationRoleInput,
  CreateLogtoOrganizationScopeInput,
  CreateLogtoResourceInput,
  CreateLogtoResourceScopeInput,
  LogtoOrganization,
  LogtoOrganizationRole,
  LogtoOrganizationScope,
  LogtoResource,
} from './management'

const config = {
  apiResourceIndicator: 'https://api.example.test',
  publicApplication: {
    id: 'public-app',
    name: 'Public Web',
    redirectUris: ['https://city.example.test/auth/callback'],
    postLogoutRedirectUris: ['https://city.example.test/'],
  },
  adminApplication: {
    id: 'admin-app',
    name: 'Admin Web',
    redirectUris: ['https://admin.example.test/oauth2/callback'],
    postLogoutRedirectUris: ['https://admin.example.test/oauth2/sign_in'],
  },
  systemOrganizationId: 'system-org',
} as const

class MemoryControlPlane implements LogtoIdentityControlPlanePort {
  resources: LogtoResource[] = []
  organizationScopes: LogtoOrganizationScope[] = []
  roles: LogtoOrganizationRole[] = []
  organizations: LogtoOrganization[] = [
    {
      id: 'system-org',
      name: 'DOSVIT System',
      description: 'Identity organization for DOSVIT platform operators.',
      customData: {
        dosvitOrganizationKind: 'system',
        dosvitSystemKey: 'dosvit-platform',
        managedBy: 'dosvit-identity-bootstrap',
      },
    },
  ]
  applications = new Map<string, LogtoApplication>([
    [
      'public-app',
      {
        id: 'public-app',
        name: 'stale',
        description: null,
        type: 'Traditional',
        redirectUris: [],
        postLogoutRedirectUris: [],
        corsAllowedOrigins: [],
        alwaysIssueRefreshToken: false,
        customData: {},
      },
    ],
    [
      'admin-app',
      {
        id: 'admin-app',
        name: 'stale',
        description: null,
        type: 'Traditional',
        redirectUris: [],
        postLogoutRedirectUris: [],
        corsAllowedOrigins: [],
        alwaysIssueRefreshToken: false,
        customData: {},
      },
    ],
  ])
  claims: string[] = ['custom_data']
  memberships = new Map<string, string[]>()
  memberRoles = new Map<string, string[]>()
  writes = 0
  next = 1
  listResources = async () => this.resources
  createResource = async (input: CreateLogtoResourceInput) => {
    const value = { id: `resource-${this.next++}`, ...input, scopes: [] }
    this.resources.push(value)
    this.writes += 1
    return value
  }
  updateResource = async (
    id: string,
    input: Pick<CreateLogtoResourceInput, 'name' | 'accessTokenTtl'>,
  ) => {
    this.resources = this.resources.map((item) =>
      item.id === id ? { ...item, ...input } : item,
    )
    this.writes += 1
  }
  createResourceScope = async (input: CreateLogtoResourceScopeInput) => {
    const scope = {
      id: `scope-${this.next++}`,
      name: input.name,
      description: input.description,
    }
    this.resources = this.resources.map((item) =>
      item.id === input.resourceId
        ? { ...item, scopes: [...item.scopes, scope] }
        : item,
    )
    this.writes += 1
    return scope
  }
  updateResourceScope = async (
    resourceId: string,
    scopeId: string,
    input: Pick<CreateLogtoResourceScopeInput, 'name' | 'description'>,
  ) => {
    this.resources = this.resources.map((item) =>
      item.id === resourceId
        ? {
            ...item,
            scopes: item.scopes.map((scope) =>
              scope.id === scopeId ? { ...scope, ...input } : scope,
            ),
          }
        : item,
    )
    this.writes += 1
  }
  listOrganizationScopes = async () => this.organizationScopes
  createOrganizationScope = async (
    input: CreateLogtoOrganizationScopeInput,
  ) => {
    const value = { id: `organization-scope-${this.next++}`, ...input }
    this.organizationScopes.push(value)
    this.writes += 1
    return value
  }
  updateOrganizationScope = async (
    id: string,
    input: CreateLogtoOrganizationScopeInput,
  ) => {
    this.organizationScopes = this.organizationScopes.map((item) =>
      item.id === id ? { ...item, ...input } : item,
    )
    this.writes += 1
  }
  listOrganizationRoles = async () => this.roles
  createOrganizationRole = async (input: CreateLogtoOrganizationRoleInput) => {
    const value = {
      id: `role-${this.next++}`,
      ...input,
      organizationScopeIds: [],
    }
    this.roles.push(value)
    this.writes += 1
    return value
  }
  updateOrganizationRole = async (
    id: string,
    input: Pick<CreateLogtoOrganizationRoleInput, 'name' | 'description'>,
  ) => {
    this.roles = this.roles.map((item) =>
      item.id === id ? { ...item, ...input } : item,
    )
    this.writes += 1
  }
  replaceOrganizationRoleScopes = async (
    id: string,
    organizationScopeIds: readonly string[],
  ) => {
    this.roles = this.roles.map((item) =>
      item.id === id
        ? { ...item, organizationScopeIds: [...organizationScopeIds] }
        : item,
    )
    this.writes += 1
  }
  replaceOrganizationRoleResourceScopes = async (
    id: string,
    resourceScopeIds: readonly string[],
  ) => {
    this.roles = this.roles.map((item) =>
      item.id === id
        ? { ...item, resourceScopeIds: [...resourceScopeIds] }
        : item,
    )
    this.writes += 1
  }
  listOrganizations = async () => this.organizations
  createOrganization = async (input: CreateLogtoOrganizationInput) => {
    const value = { id: `org-${this.next++}`, ...input }
    this.organizations.push(value)
    this.writes += 1
    return value
  }
  updateOrganization = async (
    id: string,
    input: CreateLogtoOrganizationInput,
  ) => {
    this.organizations = this.organizations.map((item) =>
      item.id === id ? { id, ...input } : item,
    )
    this.writes += 1
  }
  listUsers = async () => []
  createUser = async () => {
    throw new Error('unexpected user mutation')
  }
  updateUser = async () => {
    throw new Error('unexpected user mutation')
  }
  updateUserCustomData = async () => {
    throw new Error('unexpected user mutation')
  }
  listOrganizationUserIds = async (id: string) => this.memberships.get(id) ?? []
  addOrganizationUsers = async () => {
    throw new Error('unexpected membership mutation')
  }
  listOrganizationUserRoleIds = async (
    organizationId: string,
    userId: string,
  ) => this.memberRoles.get(`${organizationId}:${userId}`) ?? []
  replaceOrganizationUserRoles = async () => {
    throw new Error('unexpected membership mutation')
  }
  getApplication = async (id: string) => this.applications.get(id) ?? null
  updateApplication = async (
    id: string,
    input: Omit<LogtoApplication, 'id' | 'type'>,
  ) => {
    const current = this.applications.get(id)
    if (!current) throw new Error('missing')
    this.applications.set(id, { ...current, ...input })
    this.writes += 1
  }
  getIdTokenExtendedClaims = async () => this.claims
  replaceIdTokenExtendedClaims = async (claims: readonly string[]) => {
    this.claims = [...claims]
    this.writes += 1
  }
}

describe('reconcileDosvitIdentityControlPlane', () => {
  it('reports dry-run without writes, applies once, then reports unchanged', async () => {
    const management = new MemoryControlPlane()
    const dryRun = await reconcileDosvitIdentityControlPlane(
      management,
      config,
      'dry-run',
    )
    expect(dryRun.outcome).toBe('changed')
    expect(management.writes).toBe(0)

    const applied = await reconcileDosvitIdentityControlPlane(
      management,
      config,
      'apply',
    )
    expect(applied.outcome).toBe('changed')
    expect(management.claims).toEqual([
      'custom_data',
      'organization_roles',
      'organizations',
    ])
    expect(management.applications.get('public-app')?.customData).toEqual({
      managedBy: 'dosvit-identity-bootstrap',
    })
    // oauth2-proxy can only keep an admin signed in past the ID token's
    // lifetime if Logto gives it a refresh token without `prompt=consent`.
    expect(
      management.applications.get('admin-app')?.alwaysIssueRefreshToken,
    ).toBe(true)
    const writes = management.writes
    const second = await reconcileDosvitIdentityControlPlane(
      management,
      config,
      'apply',
    )
    expect(second).toMatchObject({ outcome: 'unchanged', changes: [] })
    expect(management.writes).toBe(writes)
  })

  it('fails closed on conflicting application ownership', async () => {
    const management = new MemoryControlPlane()
    const application = management.applications.get('public-app')
    if (!application) throw new Error('missing fixture')
    management.applications.set('public-app', {
      ...application,
      customData: { managedBy: 'other-system' },
    })
    await expect(
      reconcileDosvitIdentityControlPlane(management, config, 'apply'),
    ).rejects.toMatchObject({ code: 'APPLICATION_CONFLICT' })
    expect(management.writes).toBe(0)
  })

  it('detects platform-operator outside the system organization without mutating people', async () => {
    const management = new MemoryControlPlane()
    await reconcileDosvitIdentityControlPlane(management, config, 'apply')
    const role = management.roles.find(
      ({ name }) => name === 'platform-operator',
    )
    if (!role) throw new Error('missing role')
    management.organizations.push({
      id: 'municipality-org',
      name: 'City',
      description: null,
      customData: {},
    })
    management.memberships.set('municipality-org', ['user-1'])
    management.memberRoles.set('municipality-org:user-1', [role.id])
    const writes = management.writes
    await expect(
      reconcileDosvitIdentityControlPlane(management, config, 'apply'),
    ).rejects.toBeInstanceOf(IdentityControlPlaneError)
    expect(management.writes).toBe(writes)
  })
})
