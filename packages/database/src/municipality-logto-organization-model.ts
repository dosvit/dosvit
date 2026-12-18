import { z } from 'zod'

export const municipalityOrganizationTargetSchema = z
  .object({
    municipalityId: z.uuid(),
    municipalityKey: z
      .string()
      .min(1)
      .max(80)
      .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u),
    municipalityName: z.string().trim().min(1).max(500),
    boundOrganizationId: z.string().trim().min(1).max(80).nullable(),
  })
  .strict()

export const municipalityOrganizationOperatorSchema = z
  .object({
    id: z.uuid(),
    subject: z.string().trim().min(1).max(255),
    organizationId: z.string().trim().min(1).max(80),
    displayName: z.string().trim().min(1).max(500).nullable(),
    requestId: z.string().trim().min(1).max(128),
    occurredAt: z.date(),
  })
  .strict()

export type MunicipalityOrganizationTarget = z.output<
  typeof municipalityOrganizationTargetSchema
>
export type MunicipalityOrganizationOperator = z.output<
  typeof municipalityOrganizationOperatorSchema
>

export type MunicipalityOrganizationRegistryPort = {
  readonly loadTarget: (
    municipalityId: string,
  ) => Promise<MunicipalityOrganizationTarget | null>
  readonly findMunicipalityByOrganizationId: (
    organizationId: string,
  ) => Promise<string | null>
  readonly bindOrganization: (
    municipalityId: string,
    organizationId: string,
    operator: MunicipalityOrganizationOperator,
  ) => Promise<
    'bound' | 'unchanged' | 'not-found' | 'conflict' | 'organization-reused'
  >
}

export type MunicipalityLogtoOrganizationResult = {
  readonly status: 'succeeded'
  readonly mode: 'dry-run' | 'apply'
  readonly municipalityId: string
  readonly outcome:
    | 'would-create-and-bind'
    | 'would-bind-existing'
    | 'created-and-bound'
    | 'existing-bound'
    | 'unchanged'
}

export type MunicipalityLogtoOrganizationErrorCode =
  | 'MUNICIPALITY_NOT_FOUND'
  | 'PLATFORM_INSPECTION_FAILED'
  | 'LOGTO_INSPECTION_FAILED'
  | 'LOGTO_ORGANIZATION_DRIFT'
  | 'LOGTO_ORGANIZATION_REUSED'
  | 'LOGTO_RECONCILIATION_FAILED'
  | 'PLATFORM_BINDING_CONFLICT'
  | 'PLATFORM_BINDING_FAILED'

export class MunicipalityLogtoOrganizationError extends Error {
  readonly code: MunicipalityLogtoOrganizationErrorCode

  constructor(code: MunicipalityLogtoOrganizationErrorCode, message: string) {
    super(message)
    this.name = 'MunicipalityLogtoOrganizationError'
    this.code = code
  }
}
