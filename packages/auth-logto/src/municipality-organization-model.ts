import { z } from 'zod'

import type {
  LogtoAuthorizationManagementPort,
  LogtoManagementPort,
} from './management'

export const logtoOrganizationIdSchema = z.string().trim().min(1).max(80)

export const municipalityOrganizationSchema = z
  .object({
    municipalityId: z.uuid(),
    municipalityKey: z
      .string()
      .min(1)
      .max(80)
      .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u),
    municipalityName: z.string().trim().min(1).max(500),
    boundOrganizationId: logtoOrganizationIdSchema.nullable(),
  })
  .strict()

export type DosvitMunicipalityOrganization = z.output<
  typeof municipalityOrganizationSchema
>

export type MunicipalityOrganizationManagementPort =
  LogtoAuthorizationManagementPort &
    Pick<LogtoManagementPort, 'listOrganizations' | 'createOrganization'>

export type DosvitMunicipalityOrganizationState =
  | { readonly kind: 'missing' }
  | { readonly kind: 'current'; readonly organizationId: string }

export type DosvitMunicipalityOrganizationErrorCode =
  | 'ORGANIZATION_DRIFT'
  | 'ORGANIZATION_REUSED'

export class DosvitMunicipalityOrganizationError extends Error {
  readonly code: DosvitMunicipalityOrganizationErrorCode

  constructor(code: DosvitMunicipalityOrganizationErrorCode, message: string) {
    super(message)
    this.name = 'DosvitMunicipalityOrganizationError'
    this.code = code
  }
}
