import type { LogtoOrganization } from '@dosvit/auth-logto/management'

export type FictionalMunicipalityIdentity = {
  readonly id: string
  readonly key: string
}

const municipalityKey = (organization: LogtoOrganization): string | null =>
  typeof organization.customData.dosvitMunicipalityKey === 'string'
    ? organization.customData.dosvitMunicipalityKey
    : null

/**
 * Selects the exact fictional organization subset while allowing unrelated
 * imported rehearsal municipalities in the same local Logto instance.
 */
export const reconcileFictionalOrganizationInventory = (input: {
  readonly organizations: readonly LogtoOrganization[]
  readonly municipalities: readonly FictionalMunicipalityIdentity[]
}): ReadonlyMap<string, LogtoOrganization> => {
  const municipalityByKey = new Map(
    input.municipalities.map((municipality) => [
      municipality.key,
      municipality,
    ]),
  )
  const municipalityById = new Map(
    input.municipalities.map((municipality) => [municipality.id, municipality]),
  )
  if (
    municipalityByKey.size !== input.municipalities.length ||
    municipalityById.size !== input.municipalities.length
  ) {
    throw new Error('Fictional municipality identities must be unique.')
  }

  const organizationsByKey = new Map<string, LogtoOrganization>()
  for (const organization of input.organizations) {
    const key = municipalityKey(organization)
    const municipalityForKey = key ? municipalityByKey.get(key) : undefined
    const hasMunicipalityId = Object.hasOwn(
      organization.customData,
      'dosvitMunicipalityId',
    )
    const claimedMunicipalityId = hasMunicipalityId
      ? organization.customData.dosvitMunicipalityId
      : undefined

    if (
      municipalityForKey &&
      hasMunicipalityId &&
      claimedMunicipalityId !== municipalityForKey.id
    ) {
      throw new Error(
        `Fictional organization "${municipalityForKey.key}" claims another municipality identity.`,
      )
    }

    if (typeof claimedMunicipalityId === 'string') {
      const municipalityForId = municipalityById.get(claimedMunicipalityId)
      if (municipalityForId && municipalityForId.key !== key) {
        throw new Error(
          `Municipality identity for "${municipalityForId.key}" is claimed by another organization.`,
        )
      }
    }

    if (!municipalityForKey) continue
    if (organizationsByKey.has(municipalityForKey.key)) {
      throw new Error(
        `Fictional organization "${municipalityForKey.key}" is duplicated.`,
      )
    }
    organizationsByKey.set(municipalityForKey.key, organization)
  }

  for (const municipality of input.municipalities) {
    if (!organizationsByKey.has(municipality.key)) {
      throw new Error(
        `Fictional organization "${municipality.key}" is missing.`,
      )
    }
  }
  return organizationsByKey
}
