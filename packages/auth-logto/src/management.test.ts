import { randomUUID } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  dosvitAdminApiScopes,
  dosvitManagerApiScopes,
  dosvitMemberApiScopes,
  dosvitPlatformOperatorApiScopes,
} from './access-policy'

import {
  type CreateLogtoOrganizationInput,
  type CreateLogtoOrganizationRoleInput,
  type CreateLogtoOrganizationScopeInput,
  type CreateLogtoResourceInput,
  type CreateLogtoResourceScopeInput,
  type CreateLogtoUserInput,
  type LogtoManagementPort,
  type LogtoOrganization,
  type LogtoOrganizationRole,
  type LogtoOrganizationScope,
  LogtoProvisioningError,
  type LogtoResource,
  type LogtoResourceScope,
  type LogtoUser,
  type MunicipalityOrganizationUserSeed,
  provisionDosvitIdentity,
  reconcileDosvitOrganizationTemplateScopes,
  type UpdateLogtoUserInput,
} from './management'

const municipalities = [
  { key: 'test-hromada', name: 'Вигадана тестова громада' },
  { key: 'test-veselka', name: 'Вигадана громада Веселка' },
] as const

const createPassword = (): string => `T-${randomUUID()}`

const createUsers = (): readonly MunicipalityOrganizationUserSeed[] => [
  {
    key: 'test-hromada-admin',
    municipalityKey: 'test-hromada',
    username: 'dosvit_test_hromada_admin',
    primaryEmail: 'dosvit-test-hromada-admin@example.test',
    name: 'Вигаданий адміністратор тестової громади',
    organizationRole: 'platform-operator',
    password: createPassword(),
  },
  {
    key: 'test-hromada-citizen',
    municipalityKey: 'test-hromada',
    username: 'dosvit_test_hromada_citizen',
    primaryEmail: 'dosvit-test-hromada-citizen@example.test',
    name: 'Вигаданий мешканець тестової громади',
    organizationRole: 'member',
    password: createPassword(),
  },
]

const createInput = () =>
  ({
    apiResourceIndicator: 'https://api.dosvit.example.test',
    municipalities,
    users: createUsers(),
  }) as const

class MemoryLogtoManagement implements LogtoManagementPort {
  resources: LogtoResource[] = []
  organizationScopes: LogtoOrganizationScope[] = []
  roles: LogtoOrganizationRole[] = []
  organizations: LogtoOrganization[] = []
  users: LogtoUser[] = []
  memberships = new Map<string, Set<string>>()
  userRoles = new Map<string, Map<string, string[]>>()
  createdPasswordCount = 0
  writes = 0
  private nextId = 1

  private createId(prefix: string): string {
    const id = `${prefix}_${this.nextId}`
    this.nextId += 1
    return id
  }

  async listResources(): Promise<readonly LogtoResource[]> {
    return this.resources
  }

  async createResource(
    input: CreateLogtoResourceInput,
  ): Promise<LogtoResource> {
    const resource = {
      id: this.createId('resource'),
      ...input,
      scopes: [],
    }
    this.resources.push(resource)
    this.writes += 1
    return resource
  }

  async updateResource(
    id: string,
    input: Pick<CreateLogtoResourceInput, 'name' | 'accessTokenTtl'>,
  ): Promise<void> {
    this.resources = this.resources.map((resource) =>
      resource.id === id ? { ...resource, ...input } : resource,
    )
    this.writes += 1
  }

  async createResourceScope(
    input: CreateLogtoResourceScopeInput,
  ): Promise<LogtoResourceScope> {
    const scope = {
      id: this.createId('scope'),
      name: input.name,
      description: input.description,
    }
    this.resources = this.resources.map((resource) =>
      resource.id === input.resourceId
        ? { ...resource, scopes: [...resource.scopes, scope] }
        : resource,
    )
    this.writes += 1
    return scope
  }

  async updateResourceScope(
    resourceId: string,
    scopeId: string,
    input: Pick<CreateLogtoResourceScopeInput, 'name' | 'description'>,
  ): Promise<void> {
    this.resources = this.resources.map((resource) =>
      resource.id === resourceId
        ? {
            ...resource,
            scopes: resource.scopes.map((scope) =>
              scope.id === scopeId ? { ...scope, ...input } : scope,
            ),
          }
        : resource,
    )
    this.writes += 1
  }

  async listOrganizationScopes(): Promise<readonly LogtoOrganizationScope[]> {
    return this.organizationScopes
  }

  async createOrganizationScope(
    input: CreateLogtoOrganizationScopeInput,
  ): Promise<LogtoOrganizationScope> {
    const scope = { id: this.createId('organization_scope'), ...input }
    this.organizationScopes.push(scope)
    this.writes += 1
    return scope
  }

  async updateOrganizationScope(
    id: string,
    input: CreateLogtoOrganizationScopeInput,
  ): Promise<void> {
    this.organizationScopes = this.organizationScopes.map((scope) =>
      scope.id === id ? { ...scope, ...input } : scope,
    )
    this.writes += 1
  }

  async listOrganizationRoles(): Promise<readonly LogtoOrganizationRole[]> {
    return this.roles
  }

  async createOrganizationRole(
    input: CreateLogtoOrganizationRoleInput,
  ): Promise<LogtoOrganizationRole> {
    const role = {
      id: this.createId('role'),
      ...input,
      organizationScopeIds: [],
      resourceScopeIds: [...input.resourceScopeIds],
    }
    this.roles.push(role)
    this.writes += 1
    return role
  }

  async updateOrganizationRole(
    id: string,
    input: Pick<CreateLogtoOrganizationRoleInput, 'name' | 'description'>,
  ): Promise<void> {
    this.roles = this.roles.map((role) =>
      role.id === id ? { ...role, ...input } : role,
    )
    this.writes += 1
  }

  async replaceOrganizationRoleScopes(
    roleId: string,
    organizationScopeIds: readonly string[],
  ): Promise<void> {
    this.roles = this.roles.map((role) =>
      role.id === roleId
        ? { ...role, organizationScopeIds: [...organizationScopeIds] }
        : role,
    )
    this.writes += 1
  }

  async replaceOrganizationRoleResourceScopes(
    roleId: string,
    resourceScopeIds: readonly string[],
  ): Promise<void> {
    this.roles = this.roles.map((role) =>
      role.id === roleId
        ? { ...role, resourceScopeIds: [...resourceScopeIds] }
        : role,
    )
    this.writes += 1
  }

  async listOrganizations(): Promise<readonly LogtoOrganization[]> {
    return this.organizations
  }

  async createOrganization(
    input: CreateLogtoOrganizationInput,
  ): Promise<LogtoOrganization> {
    const organization = {
      id: this.createId('organization'),
      ...input,
      customData: { ...input.customData },
    }
    this.organizations.push(organization)
    this.writes += 1
    return organization
  }

  async updateOrganization(
    id: string,
    input: CreateLogtoOrganizationInput,
  ): Promise<void> {
    this.organizations = this.organizations.map((organization) =>
      organization.id === id
        ? {
            ...organization,
            ...input,
            customData: { ...input.customData },
          }
        : organization,
    )
    this.writes += 1
  }

  async listUsers(): Promise<readonly LogtoUser[]> {
    return this.users
  }

  async createUser(input: CreateLogtoUserInput): Promise<LogtoUser> {
    const user = {
      id: this.createId('user'),
      username: input.username,
      primaryEmail: input.primaryEmail,
      name: input.name,
      customData: { ...input.customData },
    }
    this.users.push(user)
    this.createdPasswordCount += 1
    this.writes += 1
    return user
  }

  async updateUser(id: string, input: UpdateLogtoUserInput): Promise<void> {
    this.users = this.users.map((user) =>
      user.id === id ? { ...user, ...input } : user,
    )
    this.writes += 1
  }

  async updateUserCustomData(
    id: string,
    customData: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    this.users = this.users.map((user) =>
      user.id === id
        ? {
            ...user,
            customData: { ...user.customData, ...customData },
          }
        : user,
    )
    this.writes += 1
  }

  async listOrganizationUserIds(
    organizationId: string,
  ): Promise<readonly string[]> {
    return [...(this.memberships.get(organizationId) ?? [])]
  }

  async addOrganizationUsers(
    organizationId: string,
    userIds: readonly string[],
  ): Promise<void> {
    const members = this.memberships.get(organizationId) ?? new Set()
    for (const userId of userIds) {
      members.add(userId)
    }
    this.memberships.set(organizationId, members)
    this.writes += 1
  }

  async listOrganizationUserRoleIds(
    organizationId: string,
    userId: string,
  ): Promise<readonly string[]> {
    return this.userRoles.get(organizationId)?.get(userId) ?? []
  }

  async replaceOrganizationUserRoles(
    organizationId: string,
    userId: string,
    organizationRoleIds: readonly string[],
  ): Promise<void> {
    const rolesByUser =
      this.userRoles.get(organizationId) ?? new Map<string, string[]>()
    rolesByUser.set(userId, [...organizationRoleIds])
    this.userRoles.set(organizationId, rolesByUser)
    this.writes += 1
  }
}

describe('provisionDosvitIdentity', () => {
  it('creates permissions, organizations, and two fictional test-hromada users', async () => {
    const management = new MemoryLogtoManagement()
    const result = await provisionDosvitIdentity(management, createInput())
    const organizationId = result.organizations['test-hromada']

    expect(
      management.resources[0]?.scopes.map(({ name }) => name).sort(),
    ).toEqual([...dosvitPlatformOperatorApiScopes].sort())
    expect(management.roles.map(({ name }) => name)).toEqual([
      'member',
      'manager',
      'admin',
      'platform-operator',
    ])
    const scopeNameById = new Map(
      management.resources[0]?.scopes.map(({ id, name }) => [id, name]),
    )
    const organizationRoleScopes = Object.fromEntries(
      management.roles.map((role) => [
        role.name,
        role.resourceScopeIds.map((scopeId) => scopeNameById.get(scopeId)),
      ]),
    )
    expect(organizationRoleScopes.member).toEqual(dosvitMemberApiScopes)
    expect(organizationRoleScopes.manager).toEqual(dosvitManagerApiScopes)
    expect(organizationRoleScopes.admin).toEqual(dosvitAdminApiScopes)
    expect(organizationRoleScopes['platform-operator']).toEqual(
      dosvitPlatformOperatorApiScopes,
    )
    expect(management.organizations).toHaveLength(2)
    expect(management.users).toHaveLength(2)
    expect(management.createdPasswordCount).toBe(2)
    expect(result.users).toEqual({
      'test-hromada-admin': management.users[0]?.id,
      'test-hromada-citizen': management.users[1]?.id,
    })
    expect(management.users[0]?.customData).toEqual({
      dosvitTestUserKey: 'test-hromada-admin',
      dosvitMunicipalityKey: 'test-hromada',
      dosvitManagedBy: 'identity-bootstrap',
    })
    expect(management.memberships.get(organizationId ?? '')).toEqual(
      new Set(Object.values(result.users)),
    )
    expect(
      management.userRoles
        .get(organizationId ?? '')
        ?.get(result.users['test-hromada-admin'] ?? ''),
    ).toEqual([result.organizationRoles['platform-operator']])
    expect(
      management.userRoles
        .get(organizationId ?? '')
        ?.get(result.users['test-hromada-citizen'] ?? ''),
    ).toEqual([result.organizationRoles.member])
  })

  it('reconciles organization template scopes without changing production authorization reconciliation', async () => {
    const management = new MemoryLogtoManagement()
    await provisionDosvitIdentity(management, createInput())
    const beforeTemplateWrites = management.writes

    const scopes = await reconcileDosvitOrganizationTemplateScopes(management)
    expect(Object.keys(scopes).sort()).toEqual(
      [...dosvitPlatformOperatorApiScopes].sort(),
    )
    expect(management.writes).toBeGreaterThan(beforeTemplateWrites)

    const scopeNameById = new Map(
      management.organizationScopes.map(({ id, name }) => [id, name]),
    )
    for (const role of management.roles) {
      expect(
        (role.organizationScopeIds ?? []).map((id) => scopeNameById.get(id)),
      ).toEqual(
        role.resourceScopeIds.map(
          (id) =>
            management.resources[0]?.scopes.find((scope) => scope.id === id)
              ?.name,
        ),
      )
    }

    const convergedWrites = management.writes
    await reconcileDosvitOrganizationTemplateScopes(management)
    expect(management.writes).toBe(convergedWrites)
  })

  it('is a no-op on rerun and never sends replacement passwords', async () => {
    const management = new MemoryLogtoManagement()
    const first = await provisionDosvitIdentity(management, createInput())
    const writeCount = management.writes
    const second = await provisionDosvitIdentity(management, createInput())

    expect(second).toEqual(first)
    expect(management.writes).toBe(writeCount)
    expect(management.createdPasswordCount).toBe(2)
  })

  it('repairs owned user metadata, membership, and exact organization roles while preserving unrelated custom data', async () => {
    const management = new MemoryLogtoManagement()
    const input = createInput()
    const first = await provisionDosvitIdentity(management, input)
    const adminId = first.users['test-hromada-admin']
    const organizationId = first.organizations['test-hromada']
    if (!adminId || !organizationId) {
      throw new Error('Expected fictional identity fixtures to exist.')
    }

    management.users = management.users.map((user) =>
      user.id === adminId
        ? {
            ...user,
            name: 'Stale name',
            customData: {
              dosvitTestUserKey: 'test-hromada-admin',
              dosvitMunicipalityKey: 'test-hromada',
              keepMe: true,
            },
          }
        : user,
    )
    management.memberships.set(organizationId, new Set())
    management.userRoles
      .get(organizationId)
      ?.set(adminId, [
        first.organizationRoles.manager ?? 'missing-manager',
        first.organizationRoles.member ?? 'missing-member',
      ])

    await provisionDosvitIdentity(management, input)

    expect(management.users.find(({ id }) => id === adminId)).toMatchObject({
      name: 'Вигаданий адміністратор тестової громади',
      customData: {
        dosvitTestUserKey: 'test-hromada-admin',
        dosvitMunicipalityKey: 'test-hromada',
        dosvitManagedBy: 'identity-bootstrap',
        keepMe: true,
      },
    })
    expect(management.memberships.get(organizationId)?.has(adminId)).toBe(true)
    expect(management.userRoles.get(organizationId)?.get(adminId)).toEqual([
      first.organizationRoles['platform-operator'],
    ])
    expect(management.createdPasswordCount).toBe(2)
  })

  it('refuses duplicate owned identities and username or email collisions', async () => {
    const duplicateIdentity = new MemoryLogtoManagement()
    const seed = createUsers()[0]
    if (!seed) {
      throw new Error('Expected an admin seed.')
    }
    duplicateIdentity.users = [
      {
        id: 'user_1',
        username: seed.username,
        primaryEmail: seed.primaryEmail,
        name: seed.name,
        customData: { dosvitTestUserKey: seed.key },
      },
      {
        id: 'user_2',
        username: 'another_username',
        primaryEmail: 'another-user@example.test',
        name: 'Another fictional user',
        customData: { dosvitTestUserKey: seed.key },
      },
    ]

    await expect(
      provisionDosvitIdentity(duplicateIdentity, createInput()),
    ).rejects.toThrow(/more than one user mapped/)

    const conflictingUsername = new MemoryLogtoManagement()
    conflictingUsername.users = [
      {
        id: 'unrelated_user',
        username: seed.username.toUpperCase(),
        primaryEmail: 'unrelated-user@example.test',
        name: 'Unrelated fictional user',
        customData: {},
      },
    ]

    await expect(
      provisionDosvitIdentity(conflictingUsername, createInput()),
    ).rejects.toThrow(/belongs to another Logto user/)

    const conflictingEmail = new MemoryLogtoManagement()
    conflictingEmail.users = [
      {
        id: 'unrelated_user',
        username: 'unrelated_username',
        primaryEmail: seed.primaryEmail.toUpperCase(),
        name: 'Unrelated fictional user',
        customData: {},
      },
    ]

    await expect(
      provisionDosvitIdentity(conflictingEmail, createInput()),
    ).rejects.toThrow(/belongs to another Logto user/)
  })

  it('refuses credential drift and cross-municipality identity remapping', async () => {
    const credentialDrift = new MemoryLogtoManagement()
    const input = createInput()
    await provisionDosvitIdentity(credentialDrift, input)
    credentialDrift.users[0] = {
      ...credentialDrift.users[0],
      username: 'changed_username',
    } as LogtoUser

    await expect(
      provisionDosvitIdentity(credentialDrift, input),
    ).rejects.toThrow(/no longer owns its expected username/)

    const municipalityDrift = new MemoryLogtoManagement()
    await provisionDosvitIdentity(municipalityDrift, input)
    const firstUser = municipalityDrift.users[0]
    if (!firstUser) {
      throw new Error('Expected a fictional user.')
    }
    municipalityDrift.users[0] = {
      ...firstUser,
      customData: {
        ...firstUser.customData,
        dosvitMunicipalityKey: 'test-veselka',
      },
    }

    await expect(
      provisionDosvitIdentity(municipalityDrift, input),
    ).rejects.toThrow(/mapped to a different municipality/)
  })

  it('rejects invalid user fixtures before performing any writes', async () => {
    const management = new MemoryLogtoManagement()
    const users = createUsers()
    const admin = users[0]
    const citizen = users[1]
    if (!admin || !citizen) {
      throw new Error('Expected fictional user seeds.')
    }

    await expect(
      provisionDosvitIdentity(management, {
        ...createInput(),
        users: [
          admin,
          {
            ...citizen,
            username: admin.username.toUpperCase(),
          },
        ],
      }),
    ).rejects.toThrow(/duplicate username/)
    expect(management.writes).toBe(0)

    await expect(
      provisionDosvitIdentity(management, {
        ...createInput(),
        users: [
          admin,
          {
            ...citizen,
            primaryEmail: admin.primaryEmail.toUpperCase(),
          },
        ],
      }),
    ).rejects.toThrow(/duplicate primary email/)
    expect(management.writes).toBe(0)

    await expect(
      provisionDosvitIdentity(management, {
        ...createInput(),
        users: [
          {
            ...admin,
            municipalityKey: 'unknown-municipality',
          },
        ],
      }),
    ).rejects.toThrow(/references unknown municipality/)
    expect(management.writes).toBe(0)
  })

  it('refuses ambiguous organizations and incompatible role types', async () => {
    const duplicateOrganizations = new MemoryLogtoManagement()
    duplicateOrganizations.organizations = [
      {
        id: 'organization_1',
        name: 'First',
        description: null,
        customData: { dosvitMunicipalityKey: municipalities[0].key },
      },
      {
        id: 'organization_2',
        name: 'Second',
        description: null,
        customData: { dosvitMunicipalityKey: municipalities[0].key },
      },
    ]

    await expect(
      provisionDosvitIdentity(duplicateOrganizations, createInput()),
    ).rejects.toThrow(LogtoProvisioningError)

    const wrongRoleType = new MemoryLogtoManagement()
    wrongRoleType.roles.push({
      id: 'role_1',
      name: 'member',
      description: null,
      type: 'MachineToMachine',
      organizationScopeIds: [],
      resourceScopeIds: [],
    })

    await expect(
      provisionDosvitIdentity(wrongRoleType, createInput()),
    ).rejects.toThrow('Organization role "member" is not a user role.')
  })
})
