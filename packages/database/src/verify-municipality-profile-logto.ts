import { loadLogtoManagementConfig } from '@dosvit/auth-logto/config'
import { createRemoteLogtoManagementPort } from '@dosvit/auth-logto/management-api'

const requiredScopes = [
  'municipality-profile:feedback:read',
  'municipality-profile:feedback:manage',
] as const

export const verifyMunicipalityProfileLogtoScopes = async (): Promise<void> => {
  const config = loadLogtoManagementConfig(process.env)
  const management = createRemoteLogtoManagementPort({
    endpoint: config.endpoint,
    apiIndicator: config.managementApiIndicator,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
  })
  const resources = (await management.listResources()).filter(
    ({ indicator }) => indicator === config.apiResourceIndicator,
  )
  const resource = resources[0]
  if (resources.length !== 1 || !resource) {
    throw new Error('The DOSVIT API resource is missing or duplicated.')
  }
  const scopeIdByName = new Map(
    resource.scopes.map((scope) => [scope.name, scope.id]),
  )
  const requiredScopeIds = requiredScopes.map((name) => {
    const id = scopeIdByName.get(name)
    if (!id) throw new Error(`The required Logto scope ${name} is missing.`)
    return id
  })
  const roles = await management.listOrganizationRoles()
  for (const roleName of ['manager', 'admin'] as const) {
    const matches = roles.filter(({ name }) => name === roleName)
    const role = matches[0]
    if (
      matches.length !== 1 ||
      !role ||
      !requiredScopeIds.every((id) => role.resourceScopeIds.includes(id))
    ) {
      throw new Error(
        `The ${roleName} organization role lacks Municipality Profile feedback scopes.`,
      )
    }
  }
}

if (import.meta.main) {
  await verifyMunicipalityProfileLogtoScopes()
  console.info(
    'Verified Municipality Profile feedback scopes for manager and admin roles',
  )
}
