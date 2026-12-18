import { dosvitOrganizationRoleApiScopes } from './access-policy'
import { LogtoProvisioningError } from './management-error'
import {
  ensureMunicipalityOrganizationUsers,
  type MunicipalityOrganizationUserSeed,
  validateMunicipalityOrganizationUserSeeds,
} from './management-users'

export { LogtoProvisioningError } from './management-error'

export type LogtoResourceScope = {
  readonly id: string
  readonly name: string
  readonly description: string | null
}

export type LogtoResource = {
  readonly id: string
  readonly name: string
  readonly indicator: string
  readonly accessTokenTtl: number
  readonly scopes: readonly LogtoResourceScope[]
}

export type LogtoOrganizationScope = {
  readonly id: string
  readonly name: string
  readonly description: string | null
}

export type LogtoOrganizationRole = {
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly type: 'User' | 'MachineToMachine'
  readonly organizationScopeIds?: readonly string[]
  readonly resourceScopeIds: readonly string[]
}

export type LogtoOrganization = {
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly customData: Readonly<Record<string, unknown>>
}

export type LogtoUser = {
  readonly id: string
  readonly username: string | null
  readonly primaryEmail: string | null
  readonly name: string | null
  readonly customData: Readonly<Record<string, unknown>>
}

export type CreateLogtoResourceInput = {
  readonly name: string
  readonly indicator: string
  readonly accessTokenTtl: number
}

export type CreateLogtoResourceScopeInput = {
  readonly resourceId: string
  readonly name: string
  readonly description: string
}

export type CreateLogtoOrganizationScopeInput = {
  readonly name: string
  readonly description: string
}

export type CreateLogtoOrganizationRoleInput = {
  readonly name: string
  readonly description: string
  readonly type: 'User' | 'MachineToMachine'
  readonly resourceScopeIds: readonly string[]
}

export type CreateLogtoOrganizationInput = {
  readonly name: string
  readonly description: string
  readonly customData: Readonly<Record<string, unknown>>
}

export type CreateLogtoUserInput = {
  readonly username: string
  readonly primaryEmail: string
  readonly name: string
  readonly password: string
  readonly customData: Readonly<Record<string, unknown>>
}

export type UpdateLogtoUserInput = {
  readonly name: string
}

/**
 * Narrow Management API surface owned by the DOSVIT identity bootstrap.
 * Keeping this port small makes reconciliation testable without a live IdP.
 */
export type LogtoManagementPort = {
  listResources(): Promise<readonly LogtoResource[]>
  createResource(input: CreateLogtoResourceInput): Promise<LogtoResource>
  updateResource(
    id: string,
    input: Pick<CreateLogtoResourceInput, 'name' | 'accessTokenTtl'>,
  ): Promise<void>
  createResourceScope(
    input: CreateLogtoResourceScopeInput,
  ): Promise<LogtoResourceScope>
  updateResourceScope(
    resourceId: string,
    scopeId: string,
    input: Pick<CreateLogtoResourceScopeInput, 'name' | 'description'>,
  ): Promise<void>
  listOrganizationRoles(): Promise<readonly LogtoOrganizationRole[]>
  createOrganizationRole(
    input: CreateLogtoOrganizationRoleInput,
  ): Promise<LogtoOrganizationRole>
  updateOrganizationRole(
    id: string,
    input: Pick<CreateLogtoOrganizationRoleInput, 'name' | 'description'>,
  ): Promise<void>
  replaceOrganizationRoleResourceScopes(
    roleId: string,
    resourceScopeIds: readonly string[],
  ): Promise<void>
  listOrganizations(): Promise<readonly LogtoOrganization[]>
  createOrganization(
    input: CreateLogtoOrganizationInput,
  ): Promise<LogtoOrganization>
  updateOrganization(
    id: string,
    input: CreateLogtoOrganizationInput,
  ): Promise<void>
  listUsers(): Promise<readonly LogtoUser[]>
  createUser(input: CreateLogtoUserInput): Promise<LogtoUser>
  updateUser(id: string, input: UpdateLogtoUserInput): Promise<void>
  updateUserCustomData(
    id: string,
    customData: Readonly<Record<string, unknown>>,
  ): Promise<void>
  listOrganizationUserIds(organizationId: string): Promise<readonly string[]>
  addOrganizationUsers(
    organizationId: string,
    userIds: readonly string[],
  ): Promise<void>
  listOrganizationUserRoleIds(
    organizationId: string,
    userId: string,
  ): Promise<readonly string[]>
  replaceOrganizationUserRoles(
    organizationId: string,
    userId: string,
    organizationRoleIds: readonly string[],
  ): Promise<void>
}

/**
 * The municipality-organization operator can reconcile authorization without
 * receiving any user or credential operations in its domain boundary.
 */
export type LogtoAuthorizationManagementPort = Pick<
  LogtoManagementPort,
  | 'listResources'
  | 'createResource'
  | 'updateResource'
  | 'createResourceScope'
  | 'updateResourceScope'
  | 'listOrganizationRoles'
  | 'createOrganizationRole'
  | 'updateOrganizationRole'
  | 'replaceOrganizationRoleResourceScopes'
>

export type LogtoOrganizationTemplatePort = Pick<
  LogtoManagementPort,
  'listOrganizationRoles'
> & {
  listOrganizationScopes(): Promise<readonly LogtoOrganizationScope[]>
  createOrganizationScope(
    input: CreateLogtoOrganizationScopeInput,
  ): Promise<LogtoOrganizationScope>
  updateOrganizationScope(
    id: string,
    input: CreateLogtoOrganizationScopeInput,
  ): Promise<void>
  replaceOrganizationRoleScopes(
    roleId: string,
    organizationScopeIds: readonly string[],
  ): Promise<void>
}

export type MunicipalityOrganizationSeed = {
  readonly key: string
  readonly name: string
  readonly kind?: 'municipality' | 'system'
}

export type ScopeDefinition = {
  readonly name: string
  readonly description: string
}

export type RoleDefinition = {
  readonly name: 'member' | 'manager' | 'admin' | 'platform-operator'
  readonly description: string
  readonly resourceScopes: readonly string[]
}

export const dosvitResourceScopeDefinitions = [
  {
    name: 'municipality-profile:write',
    description: 'Edit the public municipality profile.',
  },
  {
    name: 'municipality-profile:feedback:read',
    description: 'Read municipality feedback and its private attachments.',
  },
  {
    name: 'municipality-profile:feedback:manage',
    description: 'Process municipality feedback and save staff comments.',
  },
  {
    name: 'municipality-features:manage',
    description: 'Enable or disable compiled municipality features.',
  },
  {
    name: 'member-profile:self',
    description: 'Read and edit the member’s own municipality profile.',
  },
  {
    name: 'member-profile:read-admin',
    description: 'Search municipality member profiles for staff workflows.',
  },
  {
    name: 'staff-profile:self',
    description: 'Read and edit the actor’s municipality staff profile.',
  },
  {
    name: 'notifications:manage',
    description:
      'Review delivery history, retry requests, and manage recipient suppressions.',
  },
  {
    name: 'appeals:submit',
    description: 'Submit and read a member’s own municipality Appeals.',
  },
  {
    name: 'appeals:read-admin',
    description: 'Read municipality Appeals administration data.',
  },
  {
    name: 'appeals:moderate',
    description: 'Process and transition municipality Appeals.',
  },
  {
    name: 'appeals:manage-dictionaries',
    description: 'Manage municipality Appeals topics and statuses.',
  },
  {
    name: 'appeals:configure',
    description: 'Configure municipality Appeals rules and workflow.',
  },
  {
    name: 'appeals:export-sensitive',
    description: 'Export sensitive municipality Appeals data.',
  },
  {
    name: 'appeals:replay-notifications',
    description: 'Retry failed municipality Appeals notifications.',
  },
  {
    name: 'petitions:submit',
    description: 'Submit and read a member’s own municipality Petitions.',
  },
  {
    name: 'petitions:sign',
    description: 'Sign eligible municipality Petitions.',
  },
  {
    name: 'petitions:read-admin',
    description: 'Read municipality Petitions administration data.',
  },
  {
    name: 'petitions:moderate',
    description: 'Moderate and publish municipality Petitions.',
  },
  {
    name: 'petitions:answer',
    description: 'Complete collection and answer municipality Petitions.',
  },
  {
    name: 'petitions:configure',
    description: 'Configure municipality Petitions rules and help content.',
  },
  {
    name: 'petitions:manage-dictionaries',
    description: 'Manage Petition categories and reception points.',
  },
  {
    name: 'petitions:read-signers',
    description: 'Read municipality Petition signer data.',
  },
  {
    name: 'petitions:export-sensitive',
    description: 'Export sensitive municipality Petition signer data.',
  },
  {
    name: 'petitions:replay-notifications',
    description: 'Retry failed municipality Petition notifications.',
  },
  {
    name: 'jobs:read',
    description: 'Read municipality Jobs administration data.',
  },
  {
    name: 'jobs:write',
    description: 'Create and edit municipality vacancies and applications.',
  },
  {
    name: 'jobs:publish',
    description: 'Publish, archive, and restore municipality vacancies.',
  },
  {
    name: 'jobs:applications',
    description: 'Submit and read a member’s own vacancy applications.',
  },
  {
    name: 'jobs:dictionaries',
    description: 'Manage municipality vacancy categories.',
  },
  {
    name: 'jobs:settings',
    description: 'Configure municipality vacancy application requirements.',
  },
  {
    name: 'jobs:statistics',
    description: 'Read municipality Jobs statistics.',
  },
  {
    name: 'prozorro-tenders:read-admin',
    description: 'Read municipality Prozorro Tenders administration data.',
  },
  {
    name: 'prozorro-tenders:configure',
    description: 'Configure municipality Prozorro Tenders integrations.',
  },
  {
    name: 'prozorro-tenders:synchronize',
    description: 'Run municipality Prozorro Tenders synchronization.',
  },
  {
    name: 'open-budget:read-admin',
    description: 'Read municipality Open Budget administration data.',
  },
  {
    name: 'open-budget:configure',
    description: 'Configure municipality Open Budget presentation.',
  },
  {
    name: 'open-budget:manage-data',
    description: 'Replace and remove municipality local budget periods.',
  },
  {
    name: 'e-data-spending:read-admin',
    description: 'Read municipality E-data Spending administration data.',
  },
  {
    name: 'e-data-spending:configure',
    description: 'Configure municipality E-data Spending public content.',
  },
  {
    name: 'e-data-spending:synchronize',
    description: 'Run municipality E-data Spending synchronization.',
  },
  {
    name: 'gender-equality:read',
    description: 'Read municipality Gender Equality administration content.',
  },
  {
    name: 'gender-equality:write',
    description: 'Edit and publish municipality Gender Equality content.',
  },
  {
    name: 'budget-simulator:read',
    description: 'Read municipality Budget Simulator administration settings.',
  },
  {
    name: 'budget-simulator:write',
    description: 'Configure municipality Budget Simulator provider path.',
  },
  {
    name: 'participation-budget:read',
    description: 'Read municipality Participation Budget settings.',
  },
  {
    name: 'participation-budget:write',
    description: 'Configure the municipality Participation Budget provider.',
  },
  {
    name: 'broadcasts:read',
    description: 'Read municipality Broadcasts administration data.',
  },
  {
    name: 'broadcasts:write',
    description: 'Create and edit municipality Broadcasts content.',
  },
  {
    name: 'broadcasts:publish',
    description: 'Publish and unpublish municipality Broadcasts content.',
  },
  {
    name: 'calendar:read',
    description: 'Read municipality Calendar administration data.',
  },
  {
    name: 'calendar:write',
    description: 'Create and edit municipality Calendar events.',
  },
  {
    name: 'calendar:publish',
    description: 'Publish and unpublish municipality Calendar events.',
  },
  {
    name: 'calendar:dictionaries',
    description: 'Manage municipality Calendar types and tags.',
  },
  {
    name: 'community-structure:read',
    description: 'Read municipality Community Structure administration data.',
  },
  {
    name: 'community-structure:write',
    description: 'Create and edit municipality Community Structure records.',
  },
  {
    name: 'community-structure:dictionaries',
    description: 'Manage municipality Community Structure dictionaries.',
  },
  {
    name: 'enterprises-registry:read',
    description: 'Read municipality Enterprises Registry administration data.',
  },
  {
    name: 'enterprises-registry:write',
    description: 'Create and edit municipality Enterprises Registry records.',
  },
  {
    name: 'enterprises-registry:dictionaries',
    description: 'Manage municipality Enterprises Registry dictionaries.',
  },
  {
    name: 'documents:read',
    description: 'Read municipality Documents administration data.',
  },
  {
    name: 'documents:write',
    description: 'Create and edit municipality Documents records.',
  },
  {
    name: 'documents:publish',
    description: 'Publish and unpublish municipality Documents records.',
  },
  {
    name: 'documents:dictionaries',
    description: 'Manage municipality Documents dictionaries.',
  },
  {
    name: 'documents:archives',
    description: 'Manage municipality Documents archives.',
  },
  {
    name: 'economic-profile:read',
    description: 'Read municipality Economic Profile administration data.',
  },
  {
    name: 'economic-profile:write',
    description: 'Edit municipality Economic Profile sections and assets.',
  },
  {
    name: 'economic-profile:publish',
    description: 'Show or hide municipality Economic Profile sections.',
  },
  {
    name: 'invest-projects:read',
    description: 'Read municipality Investment Projects administration data.',
  },
  {
    name: 'invest-projects:write',
    description: 'Create and edit municipality Investment Projects and tags.',
  },
  {
    name: 'invest-projects:publish',
    description: 'Publish, unpublish, and archive Investment Projects.',
  },
  {
    name: 'invest-projects:dictionaries',
    description: 'Manage Investment Projects categories and funding sources.',
  },
  {
    name: 'links:read',
    description: 'Read municipality Links administration data.',
  },
  {
    name: 'links:write',
    description: 'Create, edit, activate, and remove municipality Links.',
  },
  {
    name: 'landing:read',
    description: 'Read municipality Landing administration data.',
  },
  {
    name: 'landing:write',
    description: 'Configure municipality Landing content.',
  },
  {
    name: 'news:read',
    description: 'Read municipality News administration data.',
  },
  {
    name: 'news:write',
    description: 'Create and edit municipality News content.',
  },
  {
    name: 'news:publish',
    description: 'Publish, schedule, and unpublish municipality News content.',
  },
  {
    name: 'news:dictionaries',
    description: 'Manage municipality News categories and tags.',
  },
  {
    name: 'public-discussions:read',
    description: 'Read municipality Public Discussions administration data.',
  },
  {
    name: 'public-discussions:write',
    description: 'Create and edit municipality Public Discussions content.',
  },
  {
    name: 'public-discussions:publish',
    description: 'Schedule, close, and archive Public Discussions content.',
  },
  {
    name: 'public-discussions:moderate',
    description: 'Moderate municipality Public Discussions comments.',
  },
  {
    name: 'public-discussions:dictionaries',
    description: 'Manage municipality Public Discussions dictionaries.',
  },
  {
    name: 'services:read',
    description: 'Read municipality Services administration data.',
  },
  {
    name: 'services:write',
    description: 'Create and edit municipality Services content.',
  },
  {
    name: 'services:publish',
    description: 'Publish and unpublish municipality Services content.',
  },
  {
    name: 'services:settings',
    description: 'Configure municipality Services settings.',
  },
  {
    name: 'survey:read',
    description: 'Read municipality Survey administration data.',
  },
  {
    name: 'survey:write',
    description: 'Create and edit municipality Surveys.',
  },
  {
    name: 'survey:publish',
    description: 'Schedule, finish, and archive municipality Surveys.',
  },
  {
    name: 'survey:moderate',
    description: 'Moderate municipality Survey comments and reactions.',
  },
  {
    name: 'survey:dictionaries',
    description: 'Manage municipality Survey categories.',
  },
  {
    name: 'survey:export',
    description: 'Export municipality Survey submissions and text answers.',
  },
  {
    name: 'static-pages:read',
    description: 'Read municipality Static Pages administration data.',
  },
  {
    name: 'static-pages:write',
    description: 'Create and edit municipality Static Pages content.',
  },
  {
    name: 'static-pages:groups',
    description: 'Manage municipality Static Pages groups.',
  },
  {
    name: 'static-pages:publish',
    description: 'Publish and unpublish municipality Static Pages content.',
  },
  {
    name: 'members:manage',
    description: 'Invite members and manage their municipality access.',
  },
  {
    name: 'platform:operate',
    description:
      'Administer platform registries across assigned municipalities.',
  },
] as const satisfies readonly ScopeDefinition[]

// Logto's organization template and organization-level API resource carry the
// same business permission vocabulary. Keeping the names aligned prevents a
// role from granting a template permission that the API resource cannot enforce.
export const dosvitOrganizationScopeDefinitions = dosvitResourceScopeDefinitions

export const dosvitOrganizationRoleDefinitions = [
  {
    name: 'member',
    description: 'A general municipality member.',
    resourceScopes: dosvitOrganizationRoleApiScopes.member,
  },
  {
    name: 'manager',
    description: 'A staff member who manages municipality content.',
    resourceScopes: dosvitOrganizationRoleApiScopes.manager,
  },
  {
    name: 'admin',
    description: 'A municipality administrator with membership management.',
    resourceScopes: dosvitOrganizationRoleApiScopes.admin,
  },
  {
    name: 'platform-operator',
    description: 'A trusted DOSVIT operator assigned across municipalities.',
    resourceScopes: dosvitOrganizationRoleApiScopes['platform-operator'],
  },
] as const satisfies readonly RoleDefinition[]

export type ProvisionDosvitIdentityInput = {
  readonly apiResourceIndicator: string
  readonly municipalities: readonly MunicipalityOrganizationSeed[]
  readonly users: readonly MunicipalityOrganizationUserSeed[]
}

export type ProvisionDosvitIdentityResult = {
  readonly resourceId: string
  readonly resourceScopes: Readonly<Record<string, string>>
  readonly organizationRoles: Readonly<Record<string, string>>
  readonly organizations: Readonly<Record<string, string>>
  readonly users: Readonly<Record<string, string>>
}

export type { MunicipalityOrganizationUserSeed } from './management-users'

const sameSet = (
  left: readonly string[],
  right: readonly string[],
): boolean => {
  if (left.length !== right.length) {
    return false
  }

  const rightValues = new Set(right)
  return left.every((value) => rightValues.has(value))
}

const customDataMatches = (
  customData: Readonly<Record<string, unknown>>,
  expected: Readonly<Record<string, unknown>>,
): boolean =>
  Object.entries(expected).every(([key, value]) => customData[key] === value)

const requireOneOrNone = <Item>(
  matches: readonly Item[],
  label: string,
): Item | undefined => {
  if (matches.length > 1) {
    throw new LogtoProvisioningError(
      `Logto contains more than one ${label}; refusing an ambiguous update.`,
    )
  }

  return matches[0]
}

const ensureResource = async (
  management: LogtoAuthorizationManagementPort,
  indicator: string,
): Promise<LogtoResource> => {
  const existing = requireOneOrNone(
    (await management.listResources()).filter(
      (resource) => resource.indicator === indicator,
    ),
    `API resource for indicator "${indicator}"`,
  )
  const desired = {
    name: 'DOSVIT municipality API',
    indicator,
    accessTokenTtl: 900,
  } as const

  if (!existing) {
    return management.createResource(desired)
  }

  if (
    existing.name !== desired.name ||
    existing.accessTokenTtl !== desired.accessTokenTtl
  ) {
    await management.updateResource(existing.id, desired)
  }

  return { ...existing, ...desired }
}

const ensureResourceScopes = async (
  management: LogtoAuthorizationManagementPort,
  resource: LogtoResource,
): Promise<Map<string, string>> => {
  const scopeIds = new Map<string, string>()

  for (const definition of dosvitResourceScopeDefinitions) {
    const existing = requireOneOrNone(
      resource.scopes.filter((scope) => scope.name === definition.name),
      `scope named "${definition.name}" on resource "${resource.indicator}"`,
    )

    if (!existing) {
      const created = await management.createResourceScope({
        resourceId: resource.id,
        ...definition,
      })
      scopeIds.set(definition.name, created.id)
      continue
    }

    if (existing.description !== definition.description) {
      await management.updateResourceScope(resource.id, existing.id, definition)
    }
    scopeIds.set(definition.name, existing.id)
  }

  return scopeIds
}

const ensureOrganizationScopes = async (
  management: LogtoOrganizationTemplatePort,
): Promise<Map<string, string>> => {
  const currentScopes = await management.listOrganizationScopes()
  const scopeIds = new Map<string, string>()

  for (const definition of dosvitOrganizationScopeDefinitions) {
    const existing = requireOneOrNone(
      currentScopes.filter((scope) => scope.name === definition.name),
      `organization scope named "${definition.name}"`,
    )
    if (!existing) {
      const created = await management.createOrganizationScope(definition)
      scopeIds.set(definition.name, created.id)
      continue
    }
    if (existing.description !== definition.description) {
      await management.updateOrganizationScope(existing.id, definition)
    }
    scopeIds.set(definition.name, existing.id)
  }

  return scopeIds
}

export const reconcileDosvitOrganizationTemplateScopes = async (
  management: LogtoOrganizationTemplatePort,
): Promise<Readonly<Record<string, string>>> => {
  const scopeIds = await ensureOrganizationScopes(management)
  const roles = await management.listOrganizationRoles()

  for (const definition of dosvitOrganizationRoleDefinitions) {
    const role = requireOneOrNone(
      roles.filter((candidate) => candidate.name === definition.name),
      `organization role named "${definition.name}"`,
    )
    if (!role) {
      throw new LogtoProvisioningError(
        `The required Logto organization role "${definition.name}" is missing.`,
      )
    }
    const desiredScopeIds = definition.resourceScopes.map((scopeName) => {
      const scopeId = scopeIds.get(scopeName)
      if (!scopeId) {
        throw new LogtoProvisioningError(
          `The required Logto organization scope "${scopeName}" is missing.`,
        )
      }
      return scopeId
    })
    if (!sameSet(role.organizationScopeIds ?? [], desiredScopeIds)) {
      await management.replaceOrganizationRoleScopes(role.id, desiredScopeIds)
    }
  }

  return mapToRecord(scopeIds)
}

const ensureOrganizationRoles = async (
  management: LogtoAuthorizationManagementPort,
  resourceScopeIds: ReadonlyMap<string, string>,
): Promise<Map<string, string>> => {
  const currentRoles = await management.listOrganizationRoles()
  const roleIds = new Map<string, string>()

  for (const definition of dosvitOrganizationRoleDefinitions) {
    const desiredResourceScopeIds = definition.resourceScopes.map(
      (scopeName) => {
        const scopeId = resourceScopeIds.get(scopeName)
        if (!scopeId) {
          throw new LogtoProvisioningError(
            `The required Logto resource scope "${scopeName}" is missing.`,
          )
        }
        return scopeId
      },
    )
    let role = requireOneOrNone(
      currentRoles.filter((candidate) => candidate.name === definition.name),
      `organization role named "${definition.name}"`,
    )

    if (!role) {
      role = await management.createOrganizationRole({
        name: definition.name,
        description: definition.description,
        type: 'User',
        resourceScopeIds: desiredResourceScopeIds,
      })
    } else {
      if (role.type !== 'User') {
        throw new LogtoProvisioningError(
          `Organization role "${role.name}" is not a user role.`,
        )
      }
      if (role.description !== definition.description) {
        await management.updateOrganizationRole(role.id, definition)
      }
      if (!sameSet(role.resourceScopeIds, desiredResourceScopeIds)) {
        await management.replaceOrganizationRoleResourceScopes(
          role.id,
          desiredResourceScopeIds,
        )
      }
    }

    roleIds.set(definition.name, role.id)
  }

  return roleIds
}

const ensureOrganizations = async (
  management: LogtoManagementPort,
  seeds: readonly MunicipalityOrganizationSeed[],
): Promise<Map<string, string>> => {
  const duplicateKeys = seeds.filter(
    (seed, index) =>
      seeds.findIndex((candidate) => candidate.key === seed.key) !== index,
  )
  if (duplicateKeys[0]) {
    throw new LogtoProvisioningError(
      `Duplicate municipality organization seed "${duplicateKeys[0].key}".`,
    )
  }

  const currentOrganizations = await management.listOrganizations()
  const organizationIds = new Map<string, string>()

  for (const seed of seeds) {
    const systemOrganization = seed.kind === 'system'
    const desiredCustomData = systemOrganization
      ? {
          dosvitOrganizationKind: 'system',
          dosvitSystemKey: seed.key,
          managedBy: 'dosvit-identity-bootstrap',
        }
      : {
          dosvitMunicipalityKey: seed.key,
          managedBy: 'dosvit-identity-bootstrap',
        }
    const desired = {
      name: seed.name,
      description: systemOrganization
        ? 'Identity organization for DOSVIT platform operators.'
        : `Identity organization for ${seed.name}.`,
      customData: desiredCustomData,
    } as const
    let organization = requireOneOrNone(
      currentOrganizations.filter((candidate) =>
        systemOrganization
          ? candidate.customData.dosvitSystemKey === seed.key
          : candidate.customData.dosvitMunicipalityKey === seed.key,
      ),
      systemOrganization
        ? `system organization "${seed.key}"`
        : `organization mapped to municipality "${seed.key}"`,
    )

    if (!organization) {
      organization = await management.createOrganization(desired)
    } else if (
      organization.name !== desired.name ||
      organization.description !== desired.description ||
      !customDataMatches(organization.customData, desiredCustomData)
    ) {
      await management.updateOrganization(organization.id, {
        ...desired,
        customData: {
          ...organization.customData,
          ...desiredCustomData,
        },
      })
    }

    organizationIds.set(seed.key, organization.id)
  }

  return organizationIds
}

const mapToRecord = (
  values: ReadonlyMap<string, string>,
): Readonly<Record<string, string>> => Object.fromEntries(values)

export type ReconcileDosvitAuthorizationResult = {
  readonly resourceId: string
  readonly resourceScopes: Readonly<Record<string, string>>
  readonly organizationRoles: Readonly<Record<string, string>>
}

/** Reconciles only the canonical DOSVIT resource, scopes, and roles. */
export const reconcileDosvitAuthorization = async (
  management: LogtoAuthorizationManagementPort,
  apiResourceIndicator: string,
): Promise<ReconcileDosvitAuthorizationResult> => {
  const resource = await ensureResource(management, apiResourceIndicator)
  const resourceScopeIds = await ensureResourceScopes(management, resource)
  const roleIds = await ensureOrganizationRoles(management, resourceScopeIds)

  return {
    resourceId: resource.id,
    resourceScopes: mapToRecord(resourceScopeIds),
    organizationRoles: mapToRecord(roleIds),
  }
}

/**
 * Reconciles DOSVIT-owned identity definitions without deleting unrelated
 * Logto configuration. Calling it repeatedly converges on the same state.
 */
export const provisionDosvitIdentity = async (
  management: LogtoManagementPort,
  input: ProvisionDosvitIdentityInput,
): Promise<ProvisionDosvitIdentityResult> => {
  validateMunicipalityOrganizationUserSeeds(
    input.users,
    new Set(input.municipalities.map(({ key }) => key)),
  )
  const authorization = await reconcileDosvitAuthorization(
    management,
    input.apiResourceIndicator,
  )
  const organizationIds = await ensureOrganizations(
    management,
    input.municipalities,
  )
  const userIds = await ensureMunicipalityOrganizationUsers(
    management,
    input.users,
    organizationIds,
    new Map(Object.entries(authorization.organizationRoles)),
  )

  return {
    ...authorization,
    organizations: mapToRecord(organizationIds),
    users: mapToRecord(userIds),
  }
}
