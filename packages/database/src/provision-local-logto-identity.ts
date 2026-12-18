import {
  createRemoteLogtoAccountCenterPort,
  type LogtoAccountCenterPort,
  reconcileDosvitAccountCenter,
} from '@dosvit/auth-logto/account-center'
import {
  loadLogtoManagementConfig,
  loadLogtoSecurityPolicyConfig,
  loadLogtoTestUserPasswords,
} from '@dosvit/auth-logto/config'
import {
  type LogtoManagementPort,
  type LogtoOrganizationTemplatePort,
  provisionDosvitIdentity,
  reconcileDosvitOrganizationTemplateScopes,
} from '@dosvit/auth-logto/management'
import { createRemoteLogtoManagementPort } from '@dosvit/auth-logto/management-api'
import {
  createRemoteLogtoSecurityPolicyPort,
  type LogtoSecurityPolicyPort,
  reconcileDosvitSecurityPolicy,
} from '@dosvit/auth-logto/security-policy'
import { and, eq, inArray } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { localLogtoAccountCenterOrigins } from './local-logto-account-center'
import { municipalities } from './platform/schema'
import { testMunicipalities } from './test-municipality-fleet'

export type LocalIdentityChange =
  | 'account-center'
  | 'municipality-binding'
  | 'organization'
  | 'organization-membership'
  | 'organization-role'
  | 'organization-scope'
  | 'resource'
  | 'resource-scope'
  | 'security-policy'
  | 'user'

export type LocalIdentityResult = {
  readonly status: 'succeeded'
  readonly mode: 'apply'
  readonly outcome: 'changed' | 'unchanged'
  readonly changes: readonly {
    readonly resource: LocalIdentityChange
    readonly count: number
  }[]
}

type LocalManagementPort = LogtoManagementPort & LogtoOrganizationTemplatePort

type MunicipalityBinding = {
  readonly key: string
  readonly isTest: boolean
  readonly logtoOrganizationId: string | null
}

export const municipalityBindingsToUpdate = (
  bindings: readonly MunicipalityBinding[],
  organizationIds: Readonly<Record<string, string>>,
): readonly string[] => {
  const bindingsByKey = new Map(
    bindings.map((binding) => [binding.key, binding]),
  )

  const keysToUpdate: string[] = []
  for (const { key } of testMunicipalities) {
    const binding = bindingsByKey.get(key)
    const organizationId = organizationIds[key]
    if (!binding?.isTest) {
      throw new Error(
        `Expected exactly one fictional municipality named ${key}.`,
      )
    }
    if (!organizationId) {
      throw new Error(`Logto did not return an organization for ${key}.`)
    }
    if (binding.logtoOrganizationId !== organizationId) {
      keysToUpdate.push(key)
    }
  }
  return keysToUpdate
}

const recordManagementChanges = (
  management: LocalManagementPort,
  changes: LocalIdentityChange[],
): LocalManagementPort => ({
  ...management,
  async createResource(input) {
    changes.push('resource')
    return management.createResource(input)
  },
  async updateResource(id, input) {
    changes.push('resource')
    return management.updateResource(id, input)
  },
  async createResourceScope(input) {
    changes.push('resource-scope')
    return management.createResourceScope(input)
  },
  async updateResourceScope(resourceId, scopeId, input) {
    changes.push('resource-scope')
    return management.updateResourceScope(resourceId, scopeId, input)
  },
  async createOrganizationScope(input) {
    changes.push('organization-scope')
    return management.createOrganizationScope(input)
  },
  async updateOrganizationScope(id, input) {
    changes.push('organization-scope')
    return management.updateOrganizationScope(id, input)
  },
  async createOrganizationRole(input) {
    changes.push('organization-role')
    return management.createOrganizationRole(input)
  },
  async updateOrganizationRole(id, input) {
    changes.push('organization-role')
    return management.updateOrganizationRole(id, input)
  },
  async replaceOrganizationRoleScopes(roleId, organizationScopeIds) {
    changes.push('organization-role')
    return management.replaceOrganizationRoleScopes(
      roleId,
      organizationScopeIds,
    )
  },
  async replaceOrganizationRoleResourceScopes(roleId, resourceScopeIds) {
    changes.push('organization-role')
    return management.replaceOrganizationRoleResourceScopes(
      roleId,
      resourceScopeIds,
    )
  },
  async createOrganization(input) {
    changes.push('organization')
    return management.createOrganization(input)
  },
  async updateOrganization(id, input) {
    changes.push('organization')
    return management.updateOrganization(id, input)
  },
  async createUser(input) {
    changes.push('user')
    return management.createUser(input)
  },
  async updateUser(id, input) {
    changes.push('user')
    return management.updateUser(id, input)
  },
  async updateUserCustomData(id, customData) {
    changes.push('user')
    return management.updateUserCustomData(id, customData)
  },
  async addOrganizationUsers(organizationId, userIds) {
    changes.push('organization-membership')
    return management.addOrganizationUsers(organizationId, userIds)
  },
  async replaceOrganizationUserRoles(
    organizationId,
    userId,
    organizationRoleIds,
  ) {
    changes.push('organization-membership')
    return management.replaceOrganizationUserRoles(
      organizationId,
      userId,
      organizationRoleIds,
    )
  },
})

const recordAccountCenterChanges = (
  accountCenter: LogtoAccountCenterPort,
  changes: LocalIdentityChange[],
): LogtoAccountCenterPort => ({
  ...accountCenter,
  async updateSettings(settings) {
    changes.push('account-center')
    return accountCenter.updateSettings(settings)
  },
})

const recordSecurityPolicyChanges = (
  securityPolicy: LogtoSecurityPolicyPort,
  changes: LocalIdentityChange[],
): LogtoSecurityPolicyPort => ({
  ...securityPolicy,
  async updatePolicy(policy) {
    changes.push('security-policy')
    return securityPolicy.updatePolicy(policy)
  },
})

export const localIdentityResult = (
  changes: readonly LocalIdentityChange[],
): LocalIdentityResult => {
  const counts = new Map<LocalIdentityChange, number>()
  for (const change of changes) {
    counts.set(change, (counts.get(change) ?? 0) + 1)
  }

  return {
    status: 'succeeded',
    mode: 'apply',
    outcome: changes.length === 0 ? 'unchanged' : 'changed',
    changes: [...counts.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([resource, count]) => ({ resource, count })),
  }
}

export const provisionLocalLogtoIdentity =
  async (): Promise<LocalIdentityResult> => {
    const changes: LocalIdentityChange[] = []
    const databaseConfig = loadLocalDatabaseConfig()
    const managementConfig = loadLogtoManagementConfig(process.env)
    const securityPolicyConfig = loadLogtoSecurityPolicyConfig(process.env)
    const testUserPasswords = loadLogtoTestUserPasswords(process.env)
    const remoteOptions = {
      endpoint: managementConfig.endpoint,
      apiIndicator: managementConfig.managementApiIndicator,
      clientId: managementConfig.clientId,
      clientSecret: managementConfig.clientSecret,
    } as const
    const management = recordManagementChanges(
      createRemoteLogtoManagementPort(remoteOptions),
      changes,
    )
    const accountCenter = recordAccountCenterChanges(
      createRemoteLogtoAccountCenterPort(remoteOptions),
      changes,
    )
    const securityPolicy = recordSecurityPolicyChanges(
      createRemoteLogtoSecurityPolicyPort(remoteOptions),
      changes,
    )
    await reconcileDosvitSecurityPolicy(securityPolicy, securityPolicyConfig)
    await reconcileDosvitAccountCenter(
      accountCenter,
      localLogtoAccountCenterOrigins(process.env),
    )
    const result = await provisionDosvitIdentity(management, {
      apiResourceIndicator: managementConfig.apiResourceIndicator,
      municipalities: [
        ...testMunicipalities.map(({ key, name }) => ({ key, name })),
        {
          key: 'dosvit-platform',
          name: 'DOSVIT System',
          kind: 'system' as const,
        },
      ],
      users: [
        {
          key: 'test-hromada-admin',
          municipalityKey: 'dosvit-platform',
          username: 'dosvit_test_hromada_admin',
          primaryEmail: 'dosvit-test-hromada-admin@example.test',
          name: 'Вигаданий адміністратор тестової громади',
          organizationRole: 'platform-operator',
          password: testUserPasswords.testHromadaAdmin,
        },
        {
          key: 'test-hromada-citizen',
          municipalityKey: 'test-hromada',
          username: 'dosvit_test_hromada_citizen',
          primaryEmail: 'dosvit-test-hromada-citizen@example.test',
          name: 'Вигаданий мешканець тестової громади',
          organizationRole: 'member',
          password: testUserPasswords.testHromadaCitizen,
        },
      ],
    })

    await reconcileDosvitOrganizationTemplateScopes(management)

    const platformClient = new Client({
      connectionString: buildDatabaseUrl(
        databaseConfig,
        databaseConfig.platform,
      ),
      application_name: 'dosvit-local-logto-identity-provisioner',
      connectionTimeoutMillis: 5_000,
    })
    await platformClient.connect()

    try {
      const platform = drizzle({
        client: platformClient,
        casing: 'snake_case',
      })

      await platform.transaction(async (transaction) => {
        const bindings = await transaction
          .select({
            key: municipalities.key,
            isTest: municipalities.isTest,
            logtoOrganizationId: municipalities.logtoOrganizationId,
          })
          .from(municipalities)
          .where(
            inArray(
              municipalities.key,
              testMunicipalities.map(({ key }) => key),
            ),
          )
        const keysToUpdate = municipalityBindingsToUpdate(
          bindings,
          result.organizations,
        )
        if (keysToUpdate.length === 0) return

        const updatedAt = new Date()
        for (const key of keysToUpdate) {
          const organizationId = result.organizations[key]
          if (!organizationId) {
            throw new Error(`Logto did not return an organization for ${key}.`)
          }
          const updated = await transaction
            .update(municipalities)
            .set({ logtoOrganizationId: organizationId, updatedAt })
            .where(
              and(eq(municipalities.key, key), eq(municipalities.isTest, true)),
            )
            .returning({ id: municipalities.id })
          if (updated.length !== 1) {
            throw new Error(
              `Expected exactly one fictional municipality named ${key}.`,
            )
          }
          changes.push('municipality-binding')
        }
      })
    } finally {
      await platformClient.end()
    }

    return localIdentityResult(changes)
  }

if (import.meta.main) {
  try {
    console.info(JSON.stringify(await provisionLocalLogtoIdentity()))
  } catch {
    console.error(
      JSON.stringify({
        status: 'failed',
        mode: 'apply',
        code: 'LOCAL_IDENTITY_PROVISION_FAILED',
      }),
    )
    process.exitCode = 1
  }
}
