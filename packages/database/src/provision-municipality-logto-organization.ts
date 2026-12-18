import { randomUUID } from 'node:crypto'

import { loadLogtoManagementConfig } from '@dosvit/auth-logto/config'
import { createRemoteLogtoManagementPort } from '@dosvit/auth-logto/management-api'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'
import { z } from 'zod'

import {
  MunicipalityLogtoOrganizationError,
  type MunicipalityLogtoOrganizationErrorCode,
  type MunicipalityOrganizationOperator,
  provisionMunicipalityLogtoOrganization,
} from './municipality-logto-organization'
import { loadOperatorPlatformClientConfig } from './operator-platform-connection'
import { createPostgresMunicipalityOrganizationRegistry } from './postgres-municipality-logto-registry'

export const municipalityOrganizationApplyConfirmation =
  'BIND_ONE_MUNICIPALITY_LOGTO_ORGANIZATION'

export type MunicipalityOrganizationCliArguments = {
  readonly municipalityId: string
  readonly mode: 'dry-run' | 'apply'
}

export const parseMunicipalityOrganizationArguments = (
  args: readonly string[],
): MunicipalityOrganizationCliArguments => {
  let municipalityId: string | undefined
  let apply = false
  let confirmation: string | undefined

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--apply') {
      if (apply) throw new Error('Apply argument is repeated.')
      apply = true
      continue
    }
    if (argument !== '--municipality-id' && argument !== '--confirm') {
      throw new Error('Unknown municipality organization argument.')
    }
    const value = args[index + 1]
    if (!value || value.startsWith('--')) {
      throw new Error('Municipality organization argument is missing a value.')
    }
    index += 1
    if (argument === '--municipality-id') {
      if (municipalityId) {
        throw new Error('Municipality ID argument is repeated.')
      }
      municipalityId = value
    } else {
      if (confirmation) throw new Error('Confirmation argument is repeated.')
      confirmation = value
    }
  }

  if (apply && confirmation !== municipalityOrganizationApplyConfirmation) {
    throw new Error('Municipality organization apply requires confirmation.')
  }
  if (!apply && confirmation) {
    throw new Error('Dry-run does not accept apply confirmation.')
  }
  return {
    municipalityId: z.uuid().parse(municipalityId),
    mode: apply ? 'apply' : 'dry-run',
  }
}

const operatorEnvironmentSchema = z
  .object({
    id: z.uuid(),
    subject: z.string().trim().min(1).max(255),
    organizationId: z.string().trim().min(1).max(80),
    displayName: z.string().trim().min(1).max(500).nullable(),
    requestId: z.string().trim().min(1).max(128),
  })
  .strict()

export type MunicipalityOrganizationCliConfig = {
  readonly platformDatabaseUrl: string
  readonly logto: ReturnType<typeof loadLogtoManagementConfig>
  readonly operator?: MunicipalityOrganizationOperator
}

export const loadMunicipalityOrganizationCliConfig = (
  environment: Record<string, string | undefined>,
  mode: MunicipalityOrganizationCliArguments['mode'],
  occurredAt: Date = new Date(),
): MunicipalityOrganizationCliConfig => {
  if (!environment.DOSVIT_PLATFORM_DATABASE_URL?.trim()) {
    throw new Error(
      'Municipality organization requires an explicit platform URL.',
    )
  }
  const platformConfig = loadOperatorPlatformClientConfig(
    environment,
    'dosvit-municipality-logto-organization',
  )
  if (!platformConfig.connectionString) {
    throw new Error('Municipality organization requires a platform URL.')
  }
  const platformUrl = new URL(platformConfig.connectionString)
  if (!['postgres:', 'postgresql:'].includes(platformUrl.protocol)) {
    throw new Error('Municipality organization requires PostgreSQL.')
  }
  const base = {
    platformDatabaseUrl: platformUrl.toString(),
    logto: loadLogtoManagementConfig(environment),
  }
  if (mode === 'dry-run') return base

  const operator = operatorEnvironmentSchema.parse({
    id: environment.DOSVIT_PROVISION_OPERATOR_ID,
    subject: environment.DOSVIT_PROVISION_OPERATOR_SUBJECT,
    organizationId: environment.DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID,
    displayName:
      environment.DOSVIT_PROVISION_OPERATOR_DISPLAY_NAME?.trim() || null,
    requestId: environment.DOSVIT_PROVISION_REQUEST_ID?.trim() ?? randomUUID(),
  })
  return { ...base, operator: { ...operator, occurredAt } }
}

export const municipalityOrganizationFailure = (
  error: unknown,
  municipalityId: string | null,
  mode: MunicipalityOrganizationCliArguments['mode'] | null,
) => {
  const code:
    | MunicipalityLogtoOrganizationErrorCode
    | 'MUNICIPALITY_LOGTO_ORGANIZATION_FAILED' =
    error instanceof MunicipalityLogtoOrganizationError
      ? error.code
      : 'MUNICIPALITY_LOGTO_ORGANIZATION_FAILED'
  return { status: 'failed' as const, code, municipalityId, mode }
}

const main = async (): Promise<void> => {
  let municipalityId: string | null = null
  let mode: MunicipalityOrganizationCliArguments['mode'] | null = null
  let platform: Client | null = null
  try {
    const args = parseMunicipalityOrganizationArguments(process.argv.slice(2))
    municipalityId = args.municipalityId
    mode = args.mode
    const config = loadMunicipalityOrganizationCliConfig(process.env, mode)
    const management = createRemoteLogtoManagementPort({
      endpoint: config.logto.endpoint,
      apiIndicator: config.logto.managementApiIndicator,
      clientId: config.logto.clientId,
      clientSecret: config.logto.clientSecret,
    })
    platform = new Client({
      connectionString: config.platformDatabaseUrl,
      application_name: 'dosvit-municipality-logto-organization',
      connectionTimeoutMillis: 5_000,
    })
    await platform.connect()
    const result = await provisionMunicipalityLogtoOrganization({
      municipalityId,
      mode,
      apiResourceIndicator: config.logto.apiResourceIndicator,
      management,
      registry: createPostgresMunicipalityOrganizationRegistry(
        drizzle({ client: platform, casing: 'snake_case' }),
      ),
      ...(config.operator ? { operator: config.operator } : {}),
    })
    console.info(JSON.stringify(result))
  } catch (error) {
    console.error(
      JSON.stringify(
        municipalityOrganizationFailure(error, municipalityId, mode),
      ),
    )
    process.exitCode = 1
  } finally {
    await platform?.end().catch(() => undefined)
  }
}

if (import.meta.main) await main()
