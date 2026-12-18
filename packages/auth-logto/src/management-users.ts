import type { LogtoManagementPort, LogtoUser } from './management'
import { LogtoProvisioningError } from './management-error'

export type MunicipalityOrganizationUserSeed = {
  readonly key: string
  readonly municipalityKey: string
  readonly username: string
  readonly primaryEmail: string
  readonly name: string
  readonly organizationRole: 'admin' | 'member' | 'platform-operator'
  readonly password: string
}

const DOSVIT_TEST_USER_KEY = 'dosvitTestUserKey'
const DOSVIT_MUNICIPALITY_KEY = 'dosvitMunicipalityKey'

const normalizeUniqueValue = (value: string): string =>
  value.toLocaleLowerCase('en-US')

const findDuplicate = (values: readonly string[]): string | undefined => {
  const seen = new Set<string>()

  for (const value of values) {
    if (seen.has(value)) {
      return value
    }
    seen.add(value)
  }

  return undefined
}

/**
 * Rejects ambiguous fixture definitions before reconciliation performs writes.
 */
export const validateMunicipalityOrganizationUserSeeds = (
  seeds: readonly MunicipalityOrganizationUserSeed[],
  municipalityKeys: ReadonlySet<string>,
): void => {
  const duplicateKey = findDuplicate(seeds.map(({ key }) => key))
  if (duplicateKey) {
    throw new LogtoProvisioningError(
      `Duplicate municipality user seed "${duplicateKey}".`,
    )
  }

  const duplicateUsername = findDuplicate(
    seeds.map(({ username }) => normalizeUniqueValue(username)),
  )
  if (duplicateUsername) {
    throw new LogtoProvisioningError(
      'Municipality user seeds contain a duplicate username.',
    )
  }

  const duplicateEmail = findDuplicate(
    seeds.map(({ primaryEmail }) => normalizeUniqueValue(primaryEmail)),
  )
  if (duplicateEmail) {
    throw new LogtoProvisioningError(
      'Municipality user seeds contain a duplicate primary email.',
    )
  }

  for (const seed of seeds) {
    if (!municipalityKeys.has(seed.municipalityKey)) {
      throw new LogtoProvisioningError(
        `Municipality user seed "${seed.key}" references unknown municipality "${seed.municipalityKey}".`,
      )
    }
    if (
      !seed.key ||
      !seed.username ||
      !seed.primaryEmail ||
      !seed.name ||
      !seed.password
    ) {
      throw new LogtoProvisioningError(
        `Municipality user seed "${seed.key || '(empty key)'}" is incomplete.`,
      )
    }
  }
}

const requireOneOrNone = (
  matches: readonly LogtoUser[],
  label: string,
): LogtoUser | undefined => {
  if (matches.length > 1) {
    throw new LogtoProvisioningError(
      `Logto contains more than one ${label}; refusing an ambiguous update.`,
    )
  }

  return matches[0]
}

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

const findSeedUser = (
  users: readonly LogtoUser[],
  seed: MunicipalityOrganizationUserSeed,
): LogtoUser | undefined => {
  const ownedMatches = users.filter(
    ({ customData }) => customData[DOSVIT_TEST_USER_KEY] === seed.key,
  )
  const user = requireOneOrNone(
    ownedMatches,
    `user mapped to DOSVIT test identity "${seed.key}"`,
  )
  const usernameMatches = users.filter(
    ({ username }) =>
      username !== null &&
      normalizeUniqueValue(username) === normalizeUniqueValue(seed.username),
  )
  const emailMatches = users.filter(
    ({ primaryEmail }) =>
      primaryEmail !== null &&
      normalizeUniqueValue(primaryEmail) ===
        normalizeUniqueValue(seed.primaryEmail),
  )

  const usernameOwner = requireOneOrNone(
    usernameMatches,
    `user with the username required by "${seed.key}"`,
  )
  const emailOwner = requireOneOrNone(
    emailMatches,
    `user with the primary email required by "${seed.key}"`,
  )
  if (
    (usernameOwner && usernameOwner.id !== user?.id) ||
    (emailOwner && emailOwner.id !== user?.id)
  ) {
    throw new LogtoProvisioningError(
      `The username or primary email for DOSVIT test identity "${seed.key}" belongs to another Logto user.`,
    )
  }

  if (
    user &&
    (user.username !== seed.username || user.primaryEmail !== seed.primaryEmail)
  ) {
    throw new LogtoProvisioningError(
      `DOSVIT test identity "${seed.key}" no longer owns its expected username and primary email.`,
    )
  }

  const currentMunicipalityKey = user?.customData[DOSVIT_MUNICIPALITY_KEY]
  if (
    currentMunicipalityKey !== undefined &&
    currentMunicipalityKey !== seed.municipalityKey
  ) {
    throw new LogtoProvisioningError(
      `DOSVIT test identity "${seed.key}" is mapped to a different municipality.`,
    )
  }

  return user
}

const ensureUser = async (
  management: LogtoManagementPort,
  users: LogtoUser[],
  seed: MunicipalityOrganizationUserSeed,
  existing: LogtoUser | undefined,
): Promise<LogtoUser> => {
  const desiredCustomData = {
    dosvitTestUserKey: seed.key,
    dosvitMunicipalityKey: seed.municipalityKey,
    dosvitManagedBy: 'identity-bootstrap',
  } as const
  if (!existing) {
    const created = await management.createUser({
      username: seed.username,
      primaryEmail: seed.primaryEmail,
      name: seed.name,
      password: seed.password,
      customData: desiredCustomData,
    })
    users.push(created)
    return created
  }

  if (existing.name !== seed.name) {
    await management.updateUser(existing.id, { name: seed.name })
  }

  const customDataIsCurrent = Object.entries(desiredCustomData).every(
    ([key, value]) => existing.customData[key] === value,
  )
  if (!customDataIsCurrent) {
    await management.updateUserCustomData(existing.id, desiredCustomData)
  }

  return {
    ...existing,
    name: seed.name,
    customData: {
      ...existing.customData,
      ...desiredCustomData,
    },
  }
}

const requireMapValue = (
  values: ReadonlyMap<string, string>,
  key: string,
  label: string,
): string => {
  const value = values.get(key)
  if (!value) {
    throw new LogtoProvisioningError(
      `The required Logto ${label} "${key}" is missing.`,
    )
  }

  return value
}

/**
 * Reconciles only DOSVIT-owned fictional user fields. Passwords cross the
 * Management API boundary exclusively when a user is first created.
 */
export const ensureMunicipalityOrganizationUsers = async (
  management: LogtoManagementPort,
  seeds: readonly MunicipalityOrganizationUserSeed[],
  organizationIds: ReadonlyMap<string, string>,
  organizationRoleIds: ReadonlyMap<string, string>,
): Promise<Map<string, string>> => {
  const users = [...(await management.listUsers())]
  const existingUsers = new Map(
    seeds.map((seed) => [seed.key, findSeedUser(users, seed)] as const),
  )
  const memberIdsByOrganization = new Map<string, Set<string>>()
  const userIds = new Map<string, string>()

  for (const seed of seeds) {
    const organizationId = requireMapValue(
      organizationIds,
      seed.municipalityKey,
      'organization for municipality',
    )
    const roleId = requireMapValue(
      organizationRoleIds,
      seed.organizationRole,
      'organization role',
    )
    const user = await ensureUser(
      management,
      users,
      seed,
      existingUsers.get(seed.key),
    )

    let memberIds = memberIdsByOrganization.get(organizationId)
    if (!memberIds) {
      memberIds = new Set(
        await management.listOrganizationUserIds(organizationId),
      )
      memberIdsByOrganization.set(organizationId, memberIds)
    }
    if (!memberIds.has(user.id)) {
      await management.addOrganizationUsers(organizationId, [user.id])
      memberIds.add(user.id)
    }

    const currentRoleIds = await management.listOrganizationUserRoleIds(
      organizationId,
      user.id,
    )
    if (!sameSet(currentRoleIds, [roleId])) {
      await management.replaceOrganizationUserRoles(organizationId, user.id, [
        roleId,
      ])
    }

    userIds.set(seed.key, user.id)
  }

  return userIds
}
