import {
  MunicipalityLogtoOrganizationError,
  type MunicipalityLogtoOrganizationResult,
  type MunicipalityOrganizationOperator,
  type MunicipalityOrganizationRegistryPort,
} from './municipality-logto-organization-model'

/** Maps the atomic registry adapter outcome into the operator domain. */
export const commitMunicipalityOrganizationBinding = async (options: {
  readonly registry: MunicipalityOrganizationRegistryPort
  readonly municipalityId: string
  readonly organizationId: string
  readonly organizationCreated: boolean
  readonly operator: MunicipalityOrganizationOperator
}): Promise<MunicipalityLogtoOrganizationResult['outcome']> => {
  let binding: Awaited<
    ReturnType<MunicipalityOrganizationRegistryPort['bindOrganization']>
  >
  try {
    binding = await options.registry.bindOrganization(
      options.municipalityId,
      options.organizationId,
      options.operator,
    )
  } catch {
    throw new MunicipalityLogtoOrganizationError(
      'PLATFORM_BINDING_FAILED',
      'Platform municipality organization binding failed.',
    )
  }
  if (binding === 'not-found') {
    throw new MunicipalityLogtoOrganizationError(
      'MUNICIPALITY_NOT_FOUND',
      'The platform municipality disappeared during reconciliation.',
    )
  }
  if (binding === 'organization-reused') {
    throw new MunicipalityLogtoOrganizationError(
      'LOGTO_ORGANIZATION_REUSED',
      'The organization became bound to another municipality.',
    )
  }
  if (binding === 'conflict') {
    throw new MunicipalityLogtoOrganizationError(
      'PLATFORM_BINDING_CONFLICT',
      'The municipality organization binding changed concurrently.',
    )
  }
  if (binding === 'unchanged') return 'unchanged'
  return options.organizationCreated ? 'created-and-bound' : 'existing-bound'
}
