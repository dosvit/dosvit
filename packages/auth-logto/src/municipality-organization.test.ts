import { describe, expect, it } from 'vitest'

import type {
  CreateLogtoOrganizationInput,
  CreateLogtoOrganizationRoleInput,
  CreateLogtoResourceInput,
  CreateLogtoResourceScopeInput,
  LogtoOrganization,
  LogtoOrganizationRole,
  LogtoResource,
} from './management'
import {
  DosvitMunicipalityOrganizationError,
  inspectDosvitMunicipalityOrganization,
  type MunicipalityOrganizationManagementPort,
  reconcileDosvitMunicipalityOrganization,
} from './municipality-organization'

const organizationInput = {
  municipalityId: '10000000-0000-4000-8000-000000000001',
  municipalityKey: 'test-hromada',
  municipalityName: 'Вигадана тестова громада',
  boundOrganizationId: null,
} as const

const createMemoryManagement = () => {
  let nextId = 1
  let resource: LogtoResource | null = null
  let roles: LogtoOrganizationRole[] = []
  let organizations: LogtoOrganization[] = []
  const writes: string[] = []
  const id = (prefix: string): string => {
    const value = `${prefix}_${nextId}`
    nextId += 1
    return value
  }

  const port: MunicipalityOrganizationManagementPort = {
    async listResources() {
      return resource ? [resource] : []
    },
    async createResource(input: CreateLogtoResourceInput) {
      resource = { id: id('resource'), ...input, scopes: [] }
      writes.push('resource')
      return resource
    },
    async updateResource(resourceId, input) {
      if (resource?.id === resourceId) resource = { ...resource, ...input }
      writes.push('resource-update')
    },
    async createResourceScope(input: CreateLogtoResourceScopeInput) {
      const scope = {
        id: id('scope'),
        name: input.name,
        description: input.description,
      }
      if (resource?.id === input.resourceId) {
        resource = { ...resource, scopes: [...resource.scopes, scope] }
      }
      writes.push('scope')
      return scope
    },
    async updateResourceScope(resourceId, scopeId, input) {
      if (resource?.id === resourceId) {
        resource = {
          ...resource,
          scopes: resource.scopes.map((scope) =>
            scope.id === scopeId ? { ...scope, ...input } : scope,
          ),
        }
      }
      writes.push('scope-update')
    },
    async listOrganizationRoles() {
      return roles
    },
    async createOrganizationRole(input: CreateLogtoOrganizationRoleInput) {
      const role = {
        id: id('role'),
        ...input,
        organizationScopeIds: [],
      }
      roles = [...roles, role]
      writes.push('role')
      return role
    },
    async updateOrganizationRole(roleId, input) {
      roles = roles.map((role) =>
        role.id === roleId ? { ...role, ...input } : role,
      )
      writes.push('role-update')
    },
    async replaceOrganizationRoleResourceScopes(roleId, resourceScopeIds) {
      roles = roles.map((role) =>
        role.id === roleId ? { ...role, resourceScopeIds } : role,
      )
      writes.push('role-scopes')
    },
    async listOrganizations() {
      return organizations
    },
    async createOrganization(input: CreateLogtoOrganizationInput) {
      const organization = { id: id('organization'), ...input }
      organizations = [...organizations, organization]
      writes.push('organization')
      return organization
    },
  }

  return {
    port,
    writes,
    organizations: () => organizations,
    replaceOrganizations: (next: readonly LogtoOrganization[]) => {
      organizations = [...next]
    },
  }
}

describe('single municipality Logto organization', () => {
  it('creates canonical authorization and one organization without a user API', async () => {
    const memory = createMemoryManagement()
    const first = await reconcileDosvitMunicipalityOrganization(memory.port, {
      apiResourceIndicator: 'https://api.dosvit.example.test',
      organization: organizationInput,
    })
    const writesAfterFirst = memory.writes.length

    expect(first.outcome).toBe('created')
    expect(memory.writes).toContain('resource')
    expect(memory.writes).toContain('scope')
    expect(memory.writes.filter((write) => write === 'role')).toHaveLength(4)
    expect(memory.writes).toContain('organization')
    expect('createUser' in memory.port).toBe(false)
    expect(memory.organizations()[0]?.customData).toMatchObject({
      dosvitMunicipalityId: organizationInput.municipalityId,
      dosvitMunicipalityKey: organizationInput.municipalityKey,
      managedBy: 'dosvit-identity-bootstrap',
    })

    await expect(
      reconcileDosvitMunicipalityOrganization(memory.port, {
        apiResourceIndicator: 'https://api.dosvit.example.test',
        organization: {
          ...organizationInput,
          boundOrganizationId: first.organizationId,
        },
      }),
    ).resolves.toEqual({
      organizationId: first.organizationId,
      outcome: 'existing',
    })
    expect(memory.writes).toHaveLength(writesAfterFirst)
  })

  it('fails before reconciliation when an existing organization has drifted', async () => {
    const memory = createMemoryManagement()
    memory.replaceOrganizations([
      {
        id: 'organization_existing',
        name: 'Stale municipality name',
        description: 'Stale description',
        customData: {
          dosvitMunicipalityId: organizationInput.municipalityId,
          dosvitMunicipalityKey: organizationInput.municipalityKey,
          managedBy: 'dosvit-identity-bootstrap',
        },
      },
    ])

    await expect(
      reconcileDosvitMunicipalityOrganization(memory.port, {
        apiResourceIndicator: 'https://api.dosvit.example.test',
        organization: organizationInput,
      }),
    ).rejects.toMatchObject({ code: 'ORGANIZATION_DRIFT' })
    expect(memory.writes).toEqual([])
  })

  it('rejects ambiguous and cross-municipality ownership', async () => {
    const memory = createMemoryManagement()
    const exact: LogtoOrganization = {
      id: 'organization_exact',
      name: organizationInput.municipalityName,
      description: `Identity organization for ${organizationInput.municipalityName}.`,
      customData: {
        dosvitMunicipalityId: organizationInput.municipalityId,
        dosvitMunicipalityKey: organizationInput.municipalityKey,
        managedBy: 'dosvit-identity-bootstrap',
      },
    }
    memory.replaceOrganizations([
      exact,
      { ...exact, id: 'organization_duplicate' },
    ])
    await expect(
      inspectDosvitMunicipalityOrganization(memory.port, organizationInput),
    ).rejects.toMatchObject({ code: 'ORGANIZATION_REUSED' })

    memory.replaceOrganizations([
      {
        ...exact,
        customData: {
          ...exact.customData,
          dosvitMunicipalityId: '20000000-0000-4000-8000-000000000002',
        },
      },
    ])
    await expect(
      inspectDosvitMunicipalityOrganization(memory.port, organizationInput),
    ).rejects.toBeInstanceOf(DosvitMunicipalityOrganizationError)

    memory.replaceOrganizations([])
    await expect(
      inspectDosvitMunicipalityOrganization(memory.port, {
        ...organizationInput,
        boundOrganizationId: 'organization_missing',
      }),
    ).rejects.toMatchObject({ code: 'ORGANIZATION_DRIFT' })
  })
})
