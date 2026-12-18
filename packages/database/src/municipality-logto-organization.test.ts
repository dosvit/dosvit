import type {
  CreateLogtoOrganizationInput,
  CreateLogtoOrganizationRoleInput,
  CreateLogtoResourceInput,
  CreateLogtoResourceScopeInput,
  LogtoOrganization,
  LogtoOrganizationRole,
  LogtoResource,
} from '@dosvit/auth-logto/management'
import type { MunicipalityOrganizationManagementPort } from '@dosvit/auth-logto/municipality-organization'
import { describe, expect, it } from 'vitest'

import {
  MunicipalityLogtoOrganizationError,
  type MunicipalityOrganizationOperator,
  type MunicipalityOrganizationRegistryPort,
  type MunicipalityOrganizationTarget,
  provisionMunicipalityLogtoOrganization,
} from './municipality-logto-organization'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const targetFixture: MunicipalityOrganizationTarget = {
  municipalityId,
  municipalityKey: 'test-hromada',
  municipalityName: 'Вигадана тестова громада',
  boundOrganizationId: null,
}
const operator: MunicipalityOrganizationOperator = {
  id: '20000000-0000-4000-8000-000000000002',
  subject: 'operator_private_subject',
  organizationId: 'operator_private_organization',
  displayName: 'Вигаданий оператор',
  requestId: 'municipality-organization-test',
  occurredAt: new Date('2026-08-01T12:00:00.000Z'),
}

const exactOrganization = (id: string): LogtoOrganization => ({
  id,
  name: targetFixture.municipalityName,
  description: `Identity organization for ${targetFixture.municipalityName}.`,
  customData: {
    dosvitMunicipalityId: targetFixture.municipalityId,
    dosvitMunicipalityKey: targetFixture.municipalityKey,
    managedBy: 'dosvit-identity-bootstrap',
  },
})

const createMemoryManagement = (
  seededOrganizations: readonly LogtoOrganization[] = [],
) => {
  let nextId = 1
  let resource: LogtoResource | null = null
  let roles: LogtoOrganizationRole[] = []
  let organizations = [...seededOrganizations]
  const writes: string[] = []
  const id = (prefix: string): string => `${prefix}_${nextId++}`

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
  return { port, writes, organizations: () => organizations }
}

class MemoryRegistry implements MunicipalityOrganizationRegistryPort {
  target: MunicipalityOrganizationTarget | null = { ...targetFixture }
  readonly bindings = new Map<string, string>()
  readonly audits: MunicipalityOrganizationOperator[] = []
  writes = 0
  nextBindingResult: 'not-found' | 'conflict' | 'organization-reused' | null =
    null

  async loadTarget(): Promise<MunicipalityOrganizationTarget | null> {
    return this.target ? { ...this.target } : null
  }

  async findMunicipalityByOrganizationId(
    organizationId: string,
  ): Promise<string | null> {
    return this.bindings.get(organizationId) ?? null
  }

  async bindOrganization(
    targetMunicipalityId: string,
    organizationId: string,
    auditOperator: MunicipalityOrganizationOperator,
  ): Promise<
    'bound' | 'unchanged' | 'not-found' | 'conflict' | 'organization-reused'
  > {
    if (this.nextBindingResult) return this.nextBindingResult
    if (!this.target) return 'not-found'
    if (this.target.boundOrganizationId) {
      return this.target.boundOrganizationId === organizationId
        ? 'unchanged'
        : 'conflict'
    }
    const owner = this.bindings.get(organizationId)
    if (owner && owner !== targetMunicipalityId) return 'organization-reused'
    this.target = { ...this.target, boundOrganizationId: organizationId }
    this.bindings.set(organizationId, targetMunicipalityId)
    this.audits.push(auditOperator)
    this.writes += 1
    return 'bound'
  }
}

const run = (
  management: MunicipalityOrganizationManagementPort,
  registry: MunicipalityOrganizationRegistryPort,
  mode: 'dry-run' | 'apply',
) =>
  provisionMunicipalityLogtoOrganization({
    municipalityId,
    mode,
    apiResourceIndicator: 'https://api.dosvit.example.test',
    management,
    registry,
    ...(mode === 'apply' ? { operator } : {}),
  })

describe('municipality Logto organization workflow', () => {
  it('keeps dry-run read-only, applies once, and makes rerun an exact no-op', async () => {
    const management = createMemoryManagement()
    const registry = new MemoryRegistry()

    await expect(run(management.port, registry, 'dry-run')).resolves.toEqual({
      status: 'succeeded',
      mode: 'dry-run',
      municipalityId,
      outcome: 'would-create-and-bind',
    })
    expect(management.writes).toEqual([])
    expect(registry.writes).toBe(0)

    const first = await run(management.port, registry, 'apply')
    const logtoWrites = management.writes.length
    expect(first).toEqual({
      status: 'succeeded',
      mode: 'apply',
      municipalityId,
      outcome: 'created-and-bound',
    })
    expect(registry.writes).toBe(1)
    expect(registry.audits).toEqual([operator])
    expect('createUser' in management.port).toBe(false)

    await expect(run(management.port, registry, 'apply')).resolves.toEqual({
      status: 'succeeded',
      mode: 'apply',
      municipalityId,
      outcome: 'unchanged',
    })
    expect(management.writes).toHaveLength(logtoWrites)
    expect(registry.writes).toBe(1)
    expect(registry.audits).toHaveLength(1)

    const serialized = JSON.stringify(first)
    expect(serialized).not.toContain(operator.subject)
    expect(serialized).not.toContain(operator.organizationId)
    expect(serialized).not.toContain(
      management.organizations()[0]?.id ?? 'missing-organization',
    )
  })

  it('binds one exact existing organization without changing it', async () => {
    const organization = exactOrganization('organization_existing')
    const management = createMemoryManagement([organization])
    const registry = new MemoryRegistry()

    await expect(
      run(management.port, registry, 'dry-run'),
    ).resolves.toMatchObject({ outcome: 'would-bind-existing' })
    await expect(
      run(management.port, registry, 'apply'),
    ).resolves.toMatchObject({ outcome: 'existing-bound' })
    expect(management.writes).not.toContain('organization')
    expect(registry.target?.boundOrganizationId).toBe(organization.id)
  })

  it('fails closed on Logto drift and cross-municipality registry reuse', async () => {
    const stale = {
      ...exactOrganization('organization_existing'),
      description: 'Stale description',
    }
    const driftedManagement = createMemoryManagement([stale])
    const registry = new MemoryRegistry()
    await expect(
      run(driftedManagement.port, registry, 'apply'),
    ).rejects.toMatchObject({ code: 'LOGTO_ORGANIZATION_DRIFT' })
    expect(driftedManagement.writes).toEqual([])
    expect(registry.writes).toBe(0)

    const organization = exactOrganization('organization_reused')
    const reusedManagement = createMemoryManagement([organization])
    registry.bindings.set(
      organization.id,
      '30000000-0000-4000-8000-000000000003',
    )
    await expect(
      run(reusedManagement.port, registry, 'dry-run'),
    ).rejects.toMatchObject({ code: 'LOGTO_ORGANIZATION_REUSED' })
    expect(reusedManagement.writes).toEqual([])
  })

  it('maps missing and concurrent platform state to stable failures', async () => {
    const management = createMemoryManagement()
    const registry = new MemoryRegistry()
    registry.target = null
    await expect(run(management.port, registry, 'dry-run')).rejects.toEqual(
      expect.objectContaining({
        code: 'MUNICIPALITY_NOT_FOUND',
      }),
    )

    registry.target = { ...targetFixture }
    registry.nextBindingResult = 'conflict'
    await expect(
      run(management.port, registry, 'apply'),
    ).rejects.toBeInstanceOf(MunicipalityLogtoOrganizationError)
  })
})
