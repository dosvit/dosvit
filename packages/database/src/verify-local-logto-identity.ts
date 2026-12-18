import {
  dosvitAdminApiScopes,
  dosvitManagerApiScopes,
  dosvitMemberApiScopes,
  dosvitPlatformOperatorApiScopes,
} from '@dosvit/auth-logto/access-policy'
import {
  createRemoteLogtoAccountCenterPort,
  verifyDosvitAccountCenter,
} from '@dosvit/auth-logto/account-center'
import {
  loadLogtoManagementConfig,
  loadLogtoSecurityPolicyConfig,
} from '@dosvit/auth-logto/config'
import { dosvitOrganizationScopeDefinitions } from '@dosvit/auth-logto/management'
import { createRemoteLogtoManagementPort } from '@dosvit/auth-logto/management-api'
import {
  createRemoteLogtoSecurityPolicyPort,
  verifyDosvitSecurityPolicy,
} from '@dosvit/auth-logto/security-policy'
import { Client } from 'pg'
import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { localLogtoAccountCenterOrigins } from './local-logto-account-center'
import { reconcileFictionalOrganizationInventory } from './local-logto-organization-inventory'
import { testMunicipalities } from './test-municipality-fleet'

const fail = (message: string): never => {
  throw new Error(`Local Logto identity verification failed: ${message}`)
}

const requireExactlyOne = <Row>(rows: readonly Row[], label: string): Row => {
  const row = rows[0]
  if (rows.length !== 1 || row === undefined) {
    return fail(`expected exactly one ${label}, found ${rows.length}`)
  }

  return row
}

const sameValues = (
  actual: readonly string[],
  expected: readonly string[],
): boolean =>
  actual.length === expected.length &&
  expected.every((value) => actual.includes(value))

const expectedRoleScopes = {
  admin: dosvitAdminApiScopes,
  manager: dosvitManagerApiScopes,
  member: dosvitMemberApiScopes,
  'platform-operator': dosvitPlatformOperatorApiScopes,
} as const

const expectedResourceScopes = dosvitPlatformOperatorApiScopes

const testUsers = [
  {
    key: 'test-hromada-admin',
    municipalityKey: 'dosvit-platform',
    username: 'dosvit_test_hromada_admin',
    primaryEmail: 'dosvit-test-hromada-admin@example.test',
    name: 'Вигаданий адміністратор тестової громади',
    role: 'platform-operator',
  },
  {
    key: 'test-hromada-citizen',
    municipalityKey: 'test-hromada',
    username: 'dosvit_test_hromada_citizen',
    primaryEmail: 'dosvit-test-hromada-citizen@example.test',
    name: 'Вигаданий мешканець тестової громади',
    role: 'member',
  },
] as const

const verifyLocalLogtoIdentity = async (): Promise<void> => {
  const databaseConfig = loadLocalDatabaseConfig()
  const managementConfig = loadLogtoManagementConfig(process.env)
  const securityPolicyConfig = loadLogtoSecurityPolicyConfig(process.env)
  const remoteOptions = {
    endpoint: managementConfig.endpoint,
    apiIndicator: managementConfig.managementApiIndicator,
    clientId: managementConfig.clientId,
    clientSecret: managementConfig.clientSecret,
  } as const
  const management = createRemoteLogtoManagementPort(remoteOptions)
  const accountCenter = createRemoteLogtoAccountCenterPort(remoteOptions)
  const securityPolicy = createRemoteLogtoSecurityPolicyPort(remoteOptions)
  await verifyDosvitSecurityPolicy(securityPolicy, securityPolicyConfig)
  await verifyDosvitAccountCenter(
    accountCenter,
    localLogtoAccountCenterOrigins(process.env),
  )
  const platform = new Client({
    connectionString: buildDatabaseUrl(databaseConfig, databaseConfig.platform),
    application_name: 'dosvit-local-platform-identity-verifier',
    connectionTimeoutMillis: 5_000,
  })

  await platform.connect()

  try {
    const resource = requireExactlyOne(
      (await management.listResources()).filter(
        ({ indicator }) => indicator === managementConfig.apiResourceIndicator,
      ),
      `DOSVIT API resource for "${managementConfig.apiResourceIndicator}"`,
    )
    if (
      resource.name !== 'DOSVIT municipality API' ||
      resource.accessTokenTtl !== 900
    ) {
      fail('the DOSVIT API resource does not match its desired settings')
    }

    const scopesByName = new Map(
      resource.scopes.map((scope) => [scope.name, scope]),
    )
    if (!sameValues([...scopesByName.keys()], expectedResourceScopes)) {
      fail(
        `unexpected DOSVIT API scopes: ${[...scopesByName.keys()].join(', ')}`,
      )
    }

    const organizationScopes = await management.listOrganizationScopes()
    const organizationScopesByName = new Map(
      organizationScopes.map((scope) => [scope.name, scope]),
    )
    const expectedOrganizationScopeNames =
      dosvitOrganizationScopeDefinitions.map(({ name }) => name)
    if (
      !sameValues(
        [...organizationScopesByName.keys()].filter((name) =>
          expectedOrganizationScopeNames.includes(
            name as (typeof expectedOrganizationScopeNames)[number],
          ),
        ),
        expectedOrganizationScopeNames,
      )
    ) {
      fail('the DOSVIT organization template scopes are incomplete')
    }

    const rolesByName = new Map(
      (await management.listOrganizationRoles())
        .filter(({ name }) => name in expectedRoleScopes)
        .map((role) => [role.name, role]),
    )
    if (rolesByName.size !== Object.keys(expectedRoleScopes).length) {
      fail(
        `expected four municipality organization roles, found ${rolesByName.size}`,
      )
    }
    for (const [name, expectedScopes] of Object.entries(expectedRoleScopes)) {
      const role = rolesByName.get(name)
      const expectedScopeIds = expectedScopes.map((scopeName) => {
        const scope = scopesByName.get(scopeName)
        if (!scope) {
          return fail(`required resource scope "${scopeName}" is missing`)
        }
        return scope.id
      })
      const expectedOrganizationScopeIds = expectedScopes.map((scopeName) => {
        const scope = organizationScopesByName.get(scopeName)
        if (!scope) {
          return fail(`required organization scope "${scopeName}" is missing`)
        }
        return scope.id
      })
      if (
        role?.type !== 'User' ||
        !sameValues(
          role.organizationScopeIds ?? [],
          expectedOrganizationScopeIds,
        ) ||
        !sameValues(role.resourceScopeIds, expectedScopeIds)
      ) {
        fail(`organization role "${name}" has unexpected settings`)
      }
    }

    const organizationsByKey = reconcileFictionalOrganizationInventory({
      organizations: await management.listOrganizations(),
      municipalities: testMunicipalities,
    })

    const platformMunicipalities = await platform.query<{
      readonly isTest: boolean
      readonly key: string
      readonly logtoOrganizationId: string | null
      readonly name: string
    }>({
      text: `
        select
          key,
          name,
          logto_organization_id as "logtoOrganizationId",
          is_test as "isTest"
        from municipalities
        where key = any($1::text[])
        order by key
      `,
      values: [testMunicipalities.map(({ key }) => key)],
    })
    if (platformMunicipalities.rows.length !== testMunicipalities.length) {
      fail('the platform registry is missing fictional municipalities')
    }

    for (const fixture of testMunicipalities) {
      const organization = organizationsByKey.get(fixture.key)
      const municipality = platformMunicipalities.rows.find(
        ({ key }) => key === fixture.key,
      )
      if (!organization) {
        return fail(
          `Logto organization for fictional municipality "${fixture.key}" is missing`,
        )
      }
      if (
        organization.name !== fixture.name ||
        organization.customData.managedBy !== 'dosvit-identity-bootstrap'
      ) {
        fail(
          `Logto organization for fictional municipality "${fixture.key}" is stale`,
        )
      }
      if (
        !municipality?.isTest ||
        municipality.name !== fixture.name ||
        municipality.logtoOrganizationId !== organization.id
      ) {
        fail(
          `platform mapping for fictional municipality "${fixture.key}" is missing or stale`,
        )
      }
    }

    const allUsers = await management.listUsers()
    const userIdsByKey = new Map<string, string>()
    for (const fixture of testUsers) {
      const user = requireExactlyOne(
        allUsers.filter(
          ({ customData }) => customData.dosvitTestUserKey === fixture.key,
        ),
        `fictional user "${fixture.key}"`,
      )
      if (
        user.username !== fixture.username ||
        user.primaryEmail !== fixture.primaryEmail ||
        user.name !== fixture.name ||
        user.customData.dosvitMunicipalityKey !== fixture.municipalityKey ||
        user.customData.dosvitManagedBy !== 'identity-bootstrap'
      ) {
        fail(`fictional user "${fixture.key}" is stale`)
      }
      userIdsByKey.set(fixture.key, user.id)
    }

    for (const municipality of testMunicipalities) {
      const organization = organizationsByKey.get(municipality.key)
      if (!organization) {
        return fail(
          `organization for municipality "${municipality.key}" is missing`,
        )
      }
      const memberIds = new Set(
        await management.listOrganizationUserIds(organization.id),
      )

      for (const fixture of testUsers) {
        const userId = userIdsByKey.get(fixture.key)
        if (!userId) {
          return fail(`fictional user "${fixture.key}" has no stable ID`)
        }
        const shouldBelong = fixture.municipalityKey === municipality.key
        if (memberIds.has(userId) !== shouldBelong) {
          fail(
            `fictional user "${fixture.key}" has unexpected membership in "${municipality.key}"`,
          )
        }
        if (!shouldBelong) {
          continue
        }

        const role = rolesByName.get(fixture.role)
        if (!role) {
          return fail(`required organization role "${fixture.role}" is missing`)
        }
        const assignedRoleIds = await management.listOrganizationUserRoleIds(
          organization.id,
          userId,
        )
        if (!sameValues(assignedRoleIds, [role.id])) {
          fail(
            `fictional user "${fixture.key}" has unexpected organization roles`,
          )
        }
      }
    }
  } finally {
    await platform.end()
  }

  console.info(
    `Verified ${testMunicipalities.length} fictional Logto organizations, ${testUsers.length} fictional users, four roles, ${expectedResourceScopes.length} scopes, and platform mappings through supported APIs`,
  )
}

if (import.meta.main) {
  await verifyLocalLogtoIdentity()
}
