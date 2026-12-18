import { createManagementApi } from '@logto/api/management'

import { LOGTO_OSS_MANAGEMENT_API_INDICATOR } from './config'
import type {
  LogtoApplication,
  LogtoIdentityControlPlanePort,
  UpdateLogtoApplicationInput,
} from './identity-control-plane'
import type {
  CreateLogtoOrganizationInput,
  CreateLogtoOrganizationRoleInput,
  CreateLogtoOrganizationScopeInput,
  CreateLogtoResourceInput,
  CreateLogtoResourceScopeInput,
  CreateLogtoUserInput,
  LogtoOrganization,
  LogtoOrganizationRole,
  LogtoOrganizationScope,
  LogtoOrganizationTemplatePort,
  LogtoResource,
  LogtoResourceScope,
  LogtoUser,
} from './management'

type ManagementApiClient = ReturnType<typeof createManagementApi>['apiClient']

export type RemoteLogtoManagementOptions = {
  readonly endpoint: string
  readonly apiIndicator?: string
  readonly clientId: string
  readonly clientSecret: string
}

export class LogtoManagementApiError extends Error {
  readonly status: number

  constructor(operation: string, status: number) {
    super(`Logto Management API ${operation} failed with status ${status}.`)
    this.name = 'LogtoManagementApiError'
    this.status = status
  }
}

const requireData = <Data>(
  operation: string,
  result: {
    readonly data?: Data
    readonly response: Response
  },
): Data => {
  if (!result.response.ok || result.data === undefined) {
    throw new LogtoManagementApiError(operation, result.response.status)
  }

  return result.data
}

const requireSuccess = (
  operation: string,
  result: { readonly response: Response },
): void => {
  if (!result.response.ok) {
    throw new LogtoManagementApiError(operation, result.response.status)
  }
}

const listEveryPage = async <Item>(
  readPage: (page: number, pageSize: number) => Promise<readonly Item[]>,
): Promise<readonly Item[]> => {
  const pageSize = 100
  const items: Item[] = []

  for (let page = 1; ; page += 1) {
    const current = await readPage(page, pageSize)
    items.push(...current)
    if (current.length < pageSize) {
      return items
    }
  }
}

const mapResource = (resource: {
  readonly id: string
  readonly name: string
  readonly indicator: string
  readonly accessTokenTtl: number
  readonly scopes?: readonly {
    readonly id: string
    readonly name: string
    readonly description: string | null
  }[]
}): LogtoResource => ({
  id: resource.id,
  name: resource.name,
  indicator: resource.indicator,
  accessTokenTtl: resource.accessTokenTtl,
  scopes: resource.scopes ?? [],
})

const mapRole = (role: {
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly type: 'User' | 'MachineToMachine'
  readonly scopes?: readonly { readonly id: string }[]
  readonly resourceScopes?: readonly { readonly id: string }[]
}): LogtoOrganizationRole => ({
  id: role.id,
  name: role.name,
  description: role.description,
  type: role.type,
  organizationScopeIds: role.scopes?.map(({ id }) => id) ?? [],
  resourceScopeIds: role.resourceScopes?.map(({ id }) => id) ?? [],
})

const mapOrganization = (organization: {
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly customData: Record<string, unknown>
}): LogtoOrganization => ({
  id: organization.id,
  name: organization.name,
  description: organization.description,
  customData: organization.customData,
})

const mapUser = (user: {
  readonly id: string
  readonly username: string | null
  readonly primaryEmail: string | null
  readonly name: string | null
  readonly customData: Record<string, unknown>
}): LogtoUser => ({
  id: user.id,
  username: user.username,
  primaryEmail: user.primaryEmail,
  name: user.name,
  customData: user.customData,
})

const stringList = (value: unknown): readonly string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []

const mapApplication = (application: {
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly type: LogtoApplication['type']
  readonly oidcClientMetadata: {
    readonly redirectUris: unknown
    readonly postLogoutRedirectUris: unknown
  }
  readonly customClientMetadata: {
    readonly corsAllowedOrigins?: string[]
    readonly alwaysIssueRefreshToken?: boolean
  }
  readonly customData: Record<string, unknown>
}): LogtoApplication => ({
  id: application.id,
  name: application.name,
  description: application.description,
  type: application.type,
  redirectUris: stringList(application.oidcClientMetadata.redirectUris),
  postLogoutRedirectUris: stringList(
    application.oidcClientMetadata.postLogoutRedirectUris,
  ),
  corsAllowedOrigins: application.customClientMetadata.corsAllowedOrigins ?? [],
  alwaysIssueRefreshToken:
    application.customClientMetadata.alwaysIssueRefreshToken === true,
  customData: application.customData,
})

const createPort = (
  client: ManagementApiClient,
): LogtoIdentityControlPlanePort & LogtoOrganizationTemplatePort => ({
  listResources: () =>
    listEveryPage(async (page, pageSize) => {
      const result = await client.GET('/api/resources', {
        params: {
          query: {
            includeScopes: 'true',
            page,
            page_size: pageSize,
          },
        },
      })
      return requireData('list resources', result).map(mapResource)
    }),

  async createResource(input: CreateLogtoResourceInput) {
    const result = await client.POST('/api/resources', {
      body: input,
    })
    return mapResource(requireData('create resource', result))
  },

  async updateResource(id, input) {
    const result = await client.PATCH('/api/resources/{id}', {
      params: { path: { id } },
      body: input,
    })
    requireData('update resource', result)
  },

  async createResourceScope(
    input: CreateLogtoResourceScopeInput,
  ): Promise<LogtoResourceScope> {
    const result = await client.POST('/api/resources/{resourceId}/scopes', {
      params: { path: { resourceId: input.resourceId } },
      body: {
        name: input.name,
        description: input.description,
      },
    })
    return requireData('create resource scope', result)
  },

  async updateResourceScope(resourceId, scopeId, input) {
    const result = await client.PATCH(
      '/api/resources/{resourceId}/scopes/{scopeId}',
      {
        params: { path: { resourceId, scopeId } },
        body: input,
      },
    )
    requireData('update resource scope', result)
  },

  listOrganizationScopes: () =>
    listEveryPage(async (page, pageSize) => {
      const result = await client.GET('/api/organization-scopes', {
        params: { query: { page, page_size: pageSize } },
      })
      return requireData('list organization scopes', result).map(
        ({ id, name, description }): LogtoOrganizationScope => ({
          id,
          name,
          description,
        }),
      )
    }),

  async createOrganizationScope(input: CreateLogtoOrganizationScopeInput) {
    const result = await client.POST('/api/organization-scopes', {
      body: input,
    })
    return requireData('create organization scope', result)
  },

  async updateOrganizationScope(id, input) {
    const result = await client.PATCH('/api/organization-scopes/{id}', {
      params: { path: { id } },
      body: input,
    })
    requireData('update organization scope', result)
  },

  listOrganizationRoles: () =>
    listEveryPage(async (page, pageSize) => {
      const result = await client.GET('/api/organization-roles', {
        params: { query: { page, page_size: pageSize } },
      })
      return requireData('list organization roles', result).map(mapRole)
    }),

  async createOrganizationRole(input: CreateLogtoOrganizationRoleInput) {
    const result = await client.POST('/api/organization-roles', {
      body: {
        name: input.name,
        description: input.description,
        type: input.type,
        organizationScopeIds: [],
        resourceScopeIds: [...input.resourceScopeIds],
      },
    })
    return mapRole(requireData('create organization role', result))
  },

  async updateOrganizationRole(id, input) {
    const result = await client.PATCH('/api/organization-roles/{id}', {
      params: { path: { id } },
      body: input,
    })
    requireData('update organization role', result)
  },

  async replaceOrganizationRoleScopes(roleId, organizationScopeIds) {
    const result = await client.PUT('/api/organization-roles/{id}/scopes', {
      params: { path: { id: roleId } },
      body: { organizationScopeIds: [...organizationScopeIds] },
    })
    requireSuccess('replace organization role scopes', result)
  },

  async replaceOrganizationRoleResourceScopes(roleId, resourceScopeIds) {
    const result = await client.PUT(
      '/api/organization-roles/{id}/resource-scopes',
      {
        params: { path: { id: roleId } },
        body: { scopeIds: [...resourceScopeIds] },
      },
    )
    requireSuccess('replace organization role resource scopes', result)
  },

  listOrganizations: () =>
    listEveryPage(async (page, pageSize) => {
      const result = await client.GET('/api/organizations', {
        params: { query: { page, page_size: pageSize } },
      })
      return requireData('list organizations', result).map(mapOrganization)
    }),

  async createOrganization(input: CreateLogtoOrganizationInput) {
    const result = await client.POST('/api/organizations', {
      body: {
        name: input.name,
        description: input.description,
        customData: { ...input.customData },
      },
    })
    return mapOrganization(requireData('create organization', result))
  },

  async updateOrganization(id, input) {
    const result = await client.PATCH('/api/organizations/{id}', {
      params: { path: { id } },
      body: {
        name: input.name,
        description: input.description,
        customData: { ...input.customData },
      },
    })
    requireData('update organization', result)
  },

  listUsers: () =>
    listEveryPage(async (page, pageSize) => {
      const result = await client.GET('/api/users', {
        params: { query: { page, page_size: pageSize } },
      })
      return requireData('list users', result).map(mapUser)
    }),

  async createUser(input: CreateLogtoUserInput) {
    const result = await client.POST('/api/users', {
      body: {
        username: input.username,
        primaryEmail: input.primaryEmail,
        name: input.name,
        password: input.password,
        customData: { ...input.customData },
      },
    })
    return mapUser(requireData('create user', result))
  },

  async updateUser(id, input) {
    const result = await client.PATCH('/api/users/{userId}', {
      params: { path: { userId: id } },
      body: input,
    })
    requireData('update user', result)
  },

  async updateUserCustomData(id, customData) {
    const result = await client.PATCH('/api/users/{userId}/custom-data', {
      params: { path: { userId: id } },
      body: { customData: { ...customData } },
    })
    requireData('update user custom data', result)
  },

  listOrganizationUserIds: (organizationId) =>
    listEveryPage(async (page, pageSize) => {
      const result = await client.GET('/api/organizations/{id}/users', {
        params: {
          path: { id: organizationId },
          query: { page, page_size: pageSize },
        },
      })
      return requireData('list organization users', result).map(({ id }) => id)
    }),

  async addOrganizationUsers(organizationId, userIds) {
    const result = await client.POST('/api/organizations/{id}/users', {
      params: { path: { id: organizationId } },
      body: { userIds: [...userIds] },
    })
    requireData('add organization users', result)
  },

  listOrganizationUserRoleIds: (organizationId, userId) =>
    listEveryPage(async (page, pageSize) => {
      const result = await client.GET(
        '/api/organizations/{id}/users/{userId}/roles',
        {
          params: {
            path: { id: organizationId, userId },
            query: { page, page_size: pageSize },
          },
        },
      )
      return requireData('list organization user roles', result).map(
        ({ id }) => id,
      )
    }),

  async getApplication(id) {
    const result = await client.GET('/api/applications/{id}', {
      params: { path: { id } },
    })
    if (result.response.status === 404) return null
    return mapApplication(requireData('get application', result))
  },

  async updateApplication(id, input: UpdateLogtoApplicationInput) {
    const result = await client.PATCH('/api/applications/{id}', {
      params: { path: { id } },
      body: {
        name: input.name,
        description: input.description,
        oidcClientMetadata: {
          redirectUris: [...input.redirectUris] as never,
          postLogoutRedirectUris: [...input.postLogoutRedirectUris] as never,
        },
        customClientMetadata: {
          corsAllowedOrigins: [...input.corsAllowedOrigins],
          alwaysIssueRefreshToken: input.alwaysIssueRefreshToken,
        },
        customData: { ...input.customData },
      },
    })
    requireData('update application', result)
  },

  async getIdTokenExtendedClaims() {
    const result = await client.GET('/api/configs/id-token')
    if (result.response.status === 404) return []
    return (
      requireData('get ID token claims configuration', result)
        .enabledExtendedClaims ?? []
    )
  },

  async replaceIdTokenExtendedClaims(claims) {
    const result = await client.PUT('/api/configs/id-token', {
      body: { enabledExtendedClaims: [...claims] as never },
    })
    requireData('update ID token claims configuration', result)
  },

  async replaceOrganizationUserRoles(
    organizationId,
    userId,
    organizationRoleIds,
  ) {
    const result = await client.PUT(
      '/api/organizations/{id}/users/{userId}/roles',
      {
        params: { path: { id: organizationId, userId } },
        body: {
          organizationRoleIds: [...organizationRoleIds],
        },
      },
    )
    requireSuccess('replace organization user roles', result)
  },
})

/**
 * Uses Logto's official typed Management API client and client-credentials
 * cache. The M2M credentials are server-side bootstrap credentials only.
 */
export const createRemoteLogtoManagementPort = ({
  apiIndicator,
  clientId,
  clientSecret,
  endpoint,
}: RemoteLogtoManagementOptions): LogtoIdentityControlPlanePort &
  LogtoOrganizationTemplatePort => {
  const normalizedEndpoint = endpoint.replace(/\/+$/, '')
  const { apiClient } = createManagementApi('default', {
    clientId,
    clientSecret,
    baseUrl: normalizedEndpoint,
    apiIndicator: apiIndicator ?? LOGTO_OSS_MANAGEMENT_API_INDICATOR,
  })

  return createPort(apiClient)
}
