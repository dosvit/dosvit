import { z } from 'zod'

import {
  type LogtoManagementPort,
  type LogtoOrganization,
  reconcileDosvitAuthorization,
} from './management'
import {
  type DosvitMunicipalityOrganization,
  DosvitMunicipalityOrganizationError,
  type DosvitMunicipalityOrganizationState,
  logtoOrganizationIdSchema,
  type MunicipalityOrganizationManagementPort,
  municipalityOrganizationSchema,
} from './municipality-organization-model'

export {
  type DosvitMunicipalityOrganization,
  DosvitMunicipalityOrganizationError,
  type DosvitMunicipalityOrganizationErrorCode,
  type DosvitMunicipalityOrganizationState,
  type MunicipalityOrganizationManagementPort,
} from './municipality-organization-model'

const desiredOrganization = (input: DosvitMunicipalityOrganization) => ({
  name: input.municipalityName,
  description: `Identity organization for ${input.municipalityName}.`,
  customData: {
    dosvitMunicipalityId: input.municipalityId,
    dosvitMunicipalityKey: input.municipalityKey,
    managedBy: 'dosvit-identity-bootstrap',
  },
})

const relevantOrganizations = (
  organizations: readonly LogtoOrganization[],
  input: DosvitMunicipalityOrganization,
): readonly LogtoOrganization[] =>
  organizations.filter(
    (organization) =>
      organization.id === input.boundOrganizationId ||
      organization.customData.dosvitMunicipalityId === input.municipalityId ||
      organization.customData.dosvitMunicipalityKey === input.municipalityKey,
  )

const assertCurrentOrganization = (
  organization: LogtoOrganization,
  input: DosvitMunicipalityOrganization,
): void => {
  const municipalityId = organization.customData.dosvitMunicipalityId
  const municipalityKey = organization.customData.dosvitMunicipalityKey
  if (
    (municipalityId !== undefined && municipalityId !== input.municipalityId) ||
    (municipalityKey !== undefined && municipalityKey !== input.municipalityKey)
  ) {
    throw new DosvitMunicipalityOrganizationError(
      'ORGANIZATION_REUSED',
      'The Logto organization is mapped to another municipality.',
    )
  }

  const desired = desiredOrganization(input)
  const ownedMetadataIsCurrent = Object.entries(desired.customData).every(
    ([key, value]) => organization.customData[key] === value,
  )
  if (
    organization.name !== desired.name ||
    organization.description !== desired.description ||
    !ownedMetadataIsCurrent
  ) {
    throw new DosvitMunicipalityOrganizationError(
      'ORGANIZATION_DRIFT',
      'The existing Logto organization differs from its reviewed municipality metadata.',
    )
  }
}

/**
 * Reads only organization metadata. Existing DOSVIT-owned organizations are
 * accepted exactly or rejected; this production boundary never repairs drift.
 */
export const inspectDosvitMunicipalityOrganization = async (
  management: Pick<LogtoManagementPort, 'listOrganizations'>,
  rawInput: DosvitMunicipalityOrganization,
): Promise<DosvitMunicipalityOrganizationState> => {
  const input = municipalityOrganizationSchema.parse(rawInput)
  const matches = relevantOrganizations(
    await management.listOrganizations(),
    input,
  )
  if (matches.length > 1) {
    throw new DosvitMunicipalityOrganizationError(
      'ORGANIZATION_REUSED',
      'More than one Logto organization claims the municipality.',
    )
  }

  const organization = matches[0]
  if (!organization) {
    if (input.boundOrganizationId) {
      throw new DosvitMunicipalityOrganizationError(
        'ORGANIZATION_DRIFT',
        'The platform registry points to a missing Logto organization.',
      )
    }
    return { kind: 'missing' }
  }
  if (
    input.boundOrganizationId &&
    organization.id !== input.boundOrganizationId
  ) {
    throw new DosvitMunicipalityOrganizationError(
      'ORGANIZATION_REUSED',
      'The platform registry and Logto municipality mapping disagree.',
    )
  }

  assertCurrentOrganization(organization, input)
  return {
    kind: 'current',
    organizationId: logtoOrganizationIdSchema.parse(organization.id),
  }
}

/** Reconciles canonical authorization and creates at most one organization. */
export const reconcileDosvitMunicipalityOrganization = async (
  management: MunicipalityOrganizationManagementPort,
  options: {
    readonly apiResourceIndicator: string
    readonly organization: DosvitMunicipalityOrganization
  },
): Promise<{
  readonly organizationId: string
  readonly outcome: 'created' | 'existing'
}> => {
  const organization = municipalityOrganizationSchema.parse(
    options.organization,
  )
  const before = await inspectDosvitMunicipalityOrganization(
    management,
    organization,
  )
  await reconcileDosvitAuthorization(
    management,
    z.url().parse(options.apiResourceIndicator),
  )
  if (before.kind === 'current') {
    const after = await inspectDosvitMunicipalityOrganization(
      management,
      organization,
    )
    if (
      after.kind !== 'current' ||
      after.organizationId !== before.organizationId
    ) {
      throw new DosvitMunicipalityOrganizationError(
        'ORGANIZATION_REUSED',
        'Logto organization ownership changed during reconciliation.',
      )
    }
    return { organizationId: after.organizationId, outcome: 'existing' }
  }

  const created = await management.createOrganization(
    desiredOrganization(organization),
  )
  const after = await inspectDosvitMunicipalityOrganization(
    management,
    organization,
  )
  if (after.kind !== 'current' || after.organizationId !== created.id) {
    throw new DosvitMunicipalityOrganizationError(
      'ORGANIZATION_REUSED',
      'Logto did not converge on one municipality organization.',
    )
  }
  return { organizationId: created.id, outcome: 'created' }
}
