import {
  DosvitMunicipalityOrganizationError,
  type DosvitMunicipalityOrganizationState,
  inspectDosvitMunicipalityOrganization,
  type MunicipalityOrganizationManagementPort,
  reconcileDosvitMunicipalityOrganization,
} from '@dosvit/auth-logto/municipality-organization'
import { z } from 'zod'

import { commitMunicipalityOrganizationBinding } from './municipality-logto-organization-binding'
import {
  MunicipalityLogtoOrganizationError,
  type MunicipalityLogtoOrganizationErrorCode,
  type MunicipalityLogtoOrganizationResult,
  type MunicipalityOrganizationOperator,
  type MunicipalityOrganizationRegistryPort,
  type MunicipalityOrganizationTarget,
  municipalityOrganizationOperatorSchema,
  municipalityOrganizationTargetSchema,
} from './municipality-logto-organization-model'

export {
  MunicipalityLogtoOrganizationError,
  type MunicipalityLogtoOrganizationErrorCode,
  type MunicipalityLogtoOrganizationResult,
  type MunicipalityOrganizationOperator,
  type MunicipalityOrganizationRegistryPort,
  type MunicipalityOrganizationTarget,
} from './municipality-logto-organization-model'

const mapLogtoError = (
  error: unknown,
  fallback: MunicipalityLogtoOrganizationErrorCode,
): MunicipalityLogtoOrganizationError => {
  if (error instanceof DosvitMunicipalityOrganizationError) {
    return new MunicipalityLogtoOrganizationError(
      error.code === 'ORGANIZATION_DRIFT'
        ? 'LOGTO_ORGANIZATION_DRIFT'
        : 'LOGTO_ORGANIZATION_REUSED',
      'Logto municipality organization validation failed.',
    )
  }
  return new MunicipalityLogtoOrganizationError(
    fallback,
    'Logto municipality organization operation failed.',
  )
}

const assertOrganizationNotReused = async (
  registry: MunicipalityOrganizationRegistryPort,
  municipalityId: string,
  organizationId: string,
): Promise<void> => {
  let ownerMunicipalityId: string | null
  try {
    ownerMunicipalityId =
      await registry.findMunicipalityByOrganizationId(organizationId)
  } catch {
    throw new MunicipalityLogtoOrganizationError(
      'PLATFORM_INSPECTION_FAILED',
      'Platform organization binding inspection failed.',
    )
  }
  if (ownerMunicipalityId && ownerMunicipalityId !== municipalityId) {
    throw new MunicipalityLogtoOrganizationError(
      'LOGTO_ORGANIZATION_REUSED',
      'The Logto organization is already bound to another municipality.',
    )
  }
}

const loadMunicipalityOrganizationTarget = async (
  registry: MunicipalityOrganizationRegistryPort,
  municipalityId: string,
): Promise<MunicipalityOrganizationTarget> => {
  let rawTarget: MunicipalityOrganizationTarget | null
  try {
    rawTarget = await registry.loadTarget(municipalityId)
  } catch {
    throw new MunicipalityLogtoOrganizationError(
      'PLATFORM_INSPECTION_FAILED',
      'Platform municipality inspection failed.',
    )
  }
  if (!rawTarget) {
    throw new MunicipalityLogtoOrganizationError(
      'MUNICIPALITY_NOT_FOUND',
      'The platform municipality does not exist.',
    )
  }
  return municipalityOrganizationTargetSchema.parse(rawTarget)
}

const inspectCurrentOrganization = async (
  management: MunicipalityOrganizationManagementPort,
  target: MunicipalityOrganizationTarget,
): Promise<DosvitMunicipalityOrganizationState> => {
  try {
    return await inspectDosvitMunicipalityOrganization(management, target)
  } catch (error) {
    throw mapLogtoError(error, 'LOGTO_INSPECTION_FAILED')
  }
}

const reconcileOrganization = async (
  management: MunicipalityOrganizationManagementPort,
  apiResourceIndicator: string,
  target: MunicipalityOrganizationTarget,
): Promise<
  Awaited<ReturnType<typeof reconcileDosvitMunicipalityOrganization>>
> => {
  try {
    return await reconcileDosvitMunicipalityOrganization(management, {
      apiResourceIndicator,
      organization: target,
    })
  } catch (error) {
    throw mapLogtoError(error, 'LOGTO_RECONCILIATION_FAILED')
  }
}

/**
 * Reconciles one external organization, then commits its platform binding and
 * audit together. The public result deliberately omits Logto and actor IDs.
 */
export const provisionMunicipalityLogtoOrganization = async (options: {
  readonly municipalityId: string
  readonly mode: 'dry-run' | 'apply'
  readonly apiResourceIndicator: string
  readonly management: MunicipalityOrganizationManagementPort
  readonly registry: MunicipalityOrganizationRegistryPort
  readonly operator?: MunicipalityOrganizationOperator
}): Promise<MunicipalityLogtoOrganizationResult> => {
  const municipalityId = z.uuid().parse(options.municipalityId)
  const apiResourceIndicator = z.url().parse(options.apiResourceIndicator)
  const target = await loadMunicipalityOrganizationTarget(
    options.registry,
    municipalityId,
  )
  const currentOrganization = await inspectCurrentOrganization(
    options.management,
    target,
  )
  if (currentOrganization.kind === 'current') {
    await assertOrganizationNotReused(
      options.registry,
      municipalityId,
      currentOrganization.organizationId,
    )
  }

  if (options.mode === 'dry-run') {
    const outcome = target.boundOrganizationId
      ? 'unchanged'
      : currentOrganization.kind === 'current'
        ? 'would-bind-existing'
        : 'would-create-and-bind'
    return { status: 'succeeded', mode: 'dry-run', municipalityId, outcome }
  }

  const operator = municipalityOrganizationOperatorSchema.parse(
    options.operator,
  )
  const reconciled = await reconcileOrganization(
    options.management,
    apiResourceIndicator,
    target,
  )
  await assertOrganizationNotReused(
    options.registry,
    municipalityId,
    reconciled.organizationId,
  )

  const outcome = await commitMunicipalityOrganizationBinding({
    registry: options.registry,
    municipalityId,
    organizationId: reconciled.organizationId,
    organizationCreated: reconciled.outcome === 'created',
    operator,
  })
  return { status: 'succeeded', mode: 'apply', municipalityId, outcome }
}
