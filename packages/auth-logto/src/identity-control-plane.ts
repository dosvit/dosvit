import { z } from 'zod'
import {
  type CreateLogtoOrganizationInput,
  type CreateLogtoOrganizationRoleInput,
  type CreateLogtoResourceInput,
  type CreateLogtoResourceScopeInput,
  type LogtoManagementPort,
  type LogtoOrganization,
  type LogtoOrganizationRole,
  type LogtoResource,
  type LogtoResourceScope,
  reconcileDosvitAuthorization,
} from './management'
import { LogtoProvisioningError } from './management-error'

export type LogtoApplication = {
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly type:
    | 'Native'
    | 'SPA'
    | 'Traditional'
    | 'MachineToMachine'
    | 'Protected'
    | 'SAML'
  readonly redirectUris: readonly string[]
  readonly postLogoutRedirectUris: readonly string[]
  readonly corsAllowedOrigins: readonly string[]
  /**
   * Whether Logto hands out a refresh token for `offline_access` without the
   * client also sending `prompt=consent`. oauth2-proxy never sends it, and
   * without a refresh token it can only keep forwarding the ID token it got at
   * sign-in — which the API rejects once it expires, an hour in.
   */
  readonly alwaysIssueRefreshToken: boolean
  readonly customData: Readonly<Record<string, unknown>>
}

export type UpdateLogtoApplicationInput = Omit<LogtoApplication, 'id' | 'type'>

export type LogtoIdentityControlPlanePort = LogtoManagementPort & {
  getApplication(id: string): Promise<LogtoApplication | null>
  updateApplication(
    id: string,
    input: UpdateLogtoApplicationInput,
  ): Promise<void>
  getIdTokenExtendedClaims(): Promise<readonly string[]>
  replaceIdTokenExtendedClaims(claims: readonly string[]): Promise<void>
}

export type IdentityApplicationConfig = {
  readonly id: string
  readonly name: string
  readonly redirectUris: readonly string[]
  readonly postLogoutRedirectUris: readonly string[]
}

export type DosvitIdentityControlPlaneConfig = {
  readonly apiResourceIndicator: string
  readonly publicApplication: IdentityApplicationConfig
  readonly adminApplication: IdentityApplicationConfig
  readonly systemOrganizationId: string
}

export type IdentityControlPlaneChange = {
  readonly resource:
    | 'authorization'
    | 'public-application'
    | 'admin-application'
    | 'id-token-claims'
    | 'system-organization'
  readonly action: 'create' | 'update'
}

export type IdentityControlPlaneResult = {
  readonly status: 'succeeded'
  readonly mode: 'dry-run' | 'apply'
  readonly outcome: 'changed' | 'unchanged'
  readonly changes: readonly IdentityControlPlaneChange[]
}

export class IdentityControlPlaneError extends Error {
  readonly code:
    | 'APPLICATION_MISSING'
    | 'APPLICATION_CONFLICT'
    | 'SYSTEM_ORGANIZATION_DRIFT'
    | 'ROLE_PLACEMENT_DRIFT'

  constructor(code: IdentityControlPlaneError['code'], message: string) {
    super(message)
    this.name = 'IdentityControlPlaneError'
    this.code = code
  }
}

const sortedUniqueUrls = z
  .array(z.url())
  .min(1)
  .transform((values) => [...new Set(values)].sort())
const applicationSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(100),
    redirectUris: sortedUniqueUrls,
    postLogoutRedirectUris: sortedUniqueUrls,
  })
  .strict()
const configSchema = z
  .object({
    apiResourceIndicator: z.url(),
    publicApplication: applicationSchema,
    adminApplication: applicationSchema,
    systemOrganizationId: z.string().trim().min(1).max(80),
  })
  .strict()
  .refine((value) => value.publicApplication.id !== value.adminApplication.id, {
    message: 'Public and admin applications must have different IDs.',
  })

const sameSet = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length &&
  [...left].sort().every((value, index) => value === [...right].sort()[index])

const origins = (uris: readonly string[]): readonly string[] =>
  [...new Set(uris.map((uri) => new URL(uri).origin))].sort()

const ownership = { managedBy: 'dosvit-identity-bootstrap' } as const
const systemMetadata = {
  dosvitOrganizationKind: 'system',
  dosvitSystemKey: 'dosvit-platform',
  ...ownership,
} as const

const desiredApplication = (
  config: IdentityApplicationConfig,
): UpdateLogtoApplicationInput => ({
  name: config.name,
  description: `DOSVIT ${config.name} OIDC application.`,
  redirectUris: config.redirectUris,
  postLogoutRedirectUris: config.postLogoutRedirectUris,
  corsAllowedOrigins: origins([
    ...config.redirectUris,
    ...config.postLogoutRedirectUris,
  ]),
  alwaysIssueRefreshToken: true,
  customData: ownership,
})

const applicationNeedsUpdate = (
  current: LogtoApplication,
  desired: UpdateLogtoApplicationInput,
): boolean =>
  current.name !== desired.name ||
  current.description !== desired.description ||
  !sameSet(current.redirectUris, desired.redirectUris) ||
  !sameSet(current.postLogoutRedirectUris, desired.postLogoutRedirectUris) ||
  !sameSet(current.corsAllowedOrigins, desired.corsAllowedOrigins) ||
  current.alwaysIssueRefreshToken !== desired.alwaysIssueRefreshToken ||
  current.customData.managedBy !== ownership.managedBy

const inspectApplication = async (
  management: LogtoIdentityControlPlanePort,
  config: IdentityApplicationConfig,
  resource: 'public-application' | 'admin-application',
  mode: 'dry-run' | 'apply',
  changes: IdentityControlPlaneChange[],
): Promise<void> => {
  const current = await management.getApplication(config.id)
  if (!current) {
    throw new IdentityControlPlaneError(
      'APPLICATION_MISSING',
      `Configured ${resource} does not exist.`,
    )
  }
  if (current.type !== 'Traditional') {
    throw new IdentityControlPlaneError(
      'APPLICATION_CONFLICT',
      `Configured ${resource} has the wrong application type.`,
    )
  }
  const marker = current.customData.managedBy
  if (marker !== undefined && marker !== ownership.managedBy) {
    throw new IdentityControlPlaneError(
      'APPLICATION_CONFLICT',
      `Configured ${resource} has conflicting ownership metadata.`,
    )
  }
  const desired = desiredApplication(config)
  if (!applicationNeedsUpdate(current, desired)) return
  changes.push({ resource, action: 'update' })
  if (mode === 'apply') {
    await management.updateApplication(current.id, {
      ...desired,
      customData: { ...current.customData, ...desired.customData },
    })
  }
}

const reconcileSystemOrganization = async (
  management: LogtoIdentityControlPlanePort,
  organizationId: string,
  mode: 'dry-run' | 'apply',
  changes: IdentityControlPlaneChange[],
): Promise<void> => {
  const organizations = await management.listOrganizations()
  const claims = organizations.filter(
    (organization) =>
      organization.id === organizationId ||
      organization.customData.dosvitSystemKey ===
        systemMetadata.dosvitSystemKey ||
      organization.customData.dosvitOrganizationKind === 'system',
  )
  if (claims.length !== 1 || claims[0]?.id !== organizationId) {
    throw new IdentityControlPlaneError(
      'SYSTEM_ORGANIZATION_DRIFT',
      'The configured system organization is missing, duplicated, or reused.',
    )
  }
  const current = claims[0]
  const marker = current.customData.managedBy
  if (marker !== undefined && marker !== ownership.managedBy) {
    throw new IdentityControlPlaneError(
      'SYSTEM_ORGANIZATION_DRIFT',
      'The system organization has conflicting ownership metadata.',
    )
  }
  const desired: CreateLogtoOrganizationInput = {
    name: 'DOSVIT System',
    description: 'Identity organization for DOSVIT platform operators.',
    customData: { ...current.customData, ...systemMetadata },
  }
  const metadataCurrent = Object.entries(systemMetadata).every(
    ([key, value]) => current.customData[key] === value,
  )
  if (
    current.name !== desired.name ||
    current.description !== desired.description ||
    !metadataCurrent
  ) {
    changes.push({ resource: 'system-organization', action: 'update' })
    if (mode === 'apply')
      await management.updateOrganization(current.id, desired)
  }
}

const assertRolePlacement = async (
  management: LogtoIdentityControlPlanePort,
  systemOrganizationId: string,
): Promise<void> => {
  const roles = await management.listOrganizationRoles()
  const roleNameById = new Map(roles.map((role) => [role.id, role.name]))
  const organizations = await management.listOrganizations()
  for (const organization of organizations) {
    const userIds = await management.listOrganizationUserIds(organization.id)
    for (const userId of userIds) {
      const roleNames = (
        await management.listOrganizationUserRoleIds(organization.id, userId)
      )
        .map((roleId) => roleNameById.get(roleId))
        .filter((name): name is string => Boolean(name))
      const invalid =
        organization.id === systemOrganizationId
          ? roleNames.some(
              (name) =>
                name === 'member' || name === 'manager' || name === 'admin',
            )
          : roleNames.includes('platform-operator')
      if (invalid) {
        throw new IdentityControlPlaneError(
          'ROLE_PLACEMENT_DRIFT',
          'Organization role placement violates the system organization boundary.',
        )
      }
    }
  }
}

const createDryRunAuthorizationPort = (
  management: LogtoIdentityControlPlanePort,
  changes: IdentityControlPlaneChange[],
): LogtoManagementPort => {
  let sequence = 0
  const changed = (): void => {
    if (!changes.some(({ resource }) => resource === 'authorization')) {
      changes.push({ resource: 'authorization', action: 'update' })
    }
  }
  return {
    ...management,
    async createResource(
      input: CreateLogtoResourceInput,
    ): Promise<LogtoResource> {
      changed()
      sequence += 1
      return { id: `dry-resource-${sequence}`, ...input, scopes: [] }
    },
    async updateResource() {
      changed()
    },
    async createResourceScope(
      input: CreateLogtoResourceScopeInput,
    ): Promise<LogtoResourceScope> {
      changed()
      sequence += 1
      return {
        id: `dry-scope-${sequence}`,
        name: input.name,
        description: input.description,
      }
    },
    async updateResourceScope() {
      changed()
    },
    async createOrganizationRole(
      input: CreateLogtoOrganizationRoleInput,
    ): Promise<LogtoOrganizationRole> {
      changed()
      sequence += 1
      return {
        id: `dry-role-${sequence}`,
        ...input,
        organizationScopeIds: [],
      }
    },
    async updateOrganizationRole() {
      changed()
    },
    async replaceOrganizationRoleResourceScopes() {
      changed()
    },
    async createOrganization(
      input: CreateLogtoOrganizationInput,
    ): Promise<LogtoOrganization> {
      sequence += 1
      return { id: `dry-organization-${sequence}`, ...input }
    },
    async updateOrganization() {},
    async createUser() {
      throw new LogtoProvisioningError('Dry-run cannot create users.')
    },
    async updateUser() {
      throw new LogtoProvisioningError('Dry-run cannot update users.')
    },
    async updateUserCustomData() {
      throw new LogtoProvisioningError('Dry-run cannot update users.')
    },
    async addOrganizationUsers() {
      throw new LogtoProvisioningError('Dry-run cannot mutate memberships.')
    },
    async replaceOrganizationUserRoles() {
      throw new LogtoProvisioningError('Dry-run cannot mutate memberships.')
    },
  }
}

const createApplyAuthorizationPort = (
  management: LogtoIdentityControlPlanePort,
  changes: IdentityControlPlaneChange[],
): LogtoManagementPort => {
  const changed = (): void => {
    if (!changes.some(({ resource }) => resource === 'authorization')) {
      changes.push({ resource: 'authorization', action: 'update' })
    }
  }
  return {
    ...management,
    async createResource(input) {
      changed()
      return management.createResource(input)
    },
    async updateResource(id, input) {
      changed()
      await management.updateResource(id, input)
    },
    async createResourceScope(input) {
      changed()
      return management.createResourceScope(input)
    },
    async updateResourceScope(resourceId, scopeId, input) {
      changed()
      await management.updateResourceScope(resourceId, scopeId, input)
    },
    async createOrganizationRole(input) {
      changed()
      return management.createOrganizationRole(input)
    },
    async updateOrganizationRole(id, input) {
      changed()
      await management.updateOrganizationRole(id, input)
    },
    async replaceOrganizationRoleResourceScopes(roleId, scopeIds) {
      changed()
      await management.replaceOrganizationRoleResourceScopes(roleId, scopeIds)
    },
  }
}

export const reconcileDosvitIdentityControlPlane = async (
  management: LogtoIdentityControlPlanePort,
  rawConfig: DosvitIdentityControlPlaneConfig,
  mode: 'dry-run' | 'apply',
): Promise<IdentityControlPlaneResult> => {
  const config = configSchema.parse(rawConfig)
  if (mode === 'apply') {
    await reconcileDosvitIdentityControlPlane(management, config, 'dry-run')
  }
  const changes: IdentityControlPlaneChange[] = []
  const authorization =
    mode === 'dry-run'
      ? createDryRunAuthorizationPort(management, changes)
      : createApplyAuthorizationPort(management, changes)
  await reconcileDosvitAuthorization(authorization, config.apiResourceIndicator)

  await inspectApplication(
    management,
    config.publicApplication,
    'public-application',
    mode,
    changes,
  )
  await inspectApplication(
    management,
    config.adminApplication,
    'admin-application',
    mode,
    changes,
  )

  const claims = await management.getIdTokenExtendedClaims()
  const desiredClaims = [
    ...new Set([...claims, 'organizations', 'organization_roles']),
  ].sort()
  if (!sameSet(claims, desiredClaims)) {
    changes.push({ resource: 'id-token-claims', action: 'update' })
    if (mode === 'apply')
      await management.replaceIdTokenExtendedClaims(desiredClaims)
  }

  await reconcileSystemOrganization(
    management,
    config.systemOrganizationId,
    mode,
    changes,
  )
  await assertRolePlacement(management, config.systemOrganizationId)

  return {
    status: 'succeeded',
    mode,
    outcome: changes.length > 0 ? 'changed' : 'unchanged',
    changes,
  }
}
