import { randomUUID } from 'node:crypto'

import {
  type PlatformMunicipalityDatabaseRegistrationInput,
  platformMunicipalityDatabaseRegistrationInputSchema,
} from '@dosvit/contracts/platform'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'
import { z } from 'zod'

import { loadOperatorPlatformClientConfig } from './operator-platform-connection'
import {
  createPlatformAdministrationRepository,
  type PlatformAdministrationMutation,
  type PlatformDatabaseRegistrationResult,
} from './platform/administration'

const registrationConfirmation = 'REGISTER_TENANT_DATABASE_TARGET'

const registrationArgumentNames = {
  '--municipality-id': 'municipalityId',
  '--cluster-key': 'clusterKey',
  '--database-name': 'databaseName',
  '--database-owner': 'databaseOwner',
  '--database-role': 'databaseRole',
  '--confirm': 'confirmation',
} as const

type RegistrationArgumentName = keyof typeof registrationArgumentNames

export type MunicipalityDatabaseRegistrationCliArguments =
  PlatformMunicipalityDatabaseRegistrationInput

export const parseMunicipalityDatabaseRegistrationArguments = (
  args: readonly string[],
): MunicipalityDatabaseRegistrationCliArguments => {
  const values: Partial<
    Record<(typeof registrationArgumentNames)[RegistrationArgumentName], string>
  > = {}
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index]
    const value = args[index + 1]
    if (!name || !(name in registrationArgumentNames)) {
      throw new Error('Unknown municipality database registration argument.')
    }
    if (!value || value.startsWith('--')) {
      throw new Error(
        'Municipality database registration argument is missing a value.',
      )
    }
    const field = registrationArgumentNames[name as RegistrationArgumentName]
    if (values[field] !== undefined) {
      throw new Error(
        'Municipality database registration argument is repeated.',
      )
    }
    values[field] = value
  }
  if (values.confirmation !== registrationConfirmation) {
    throw new Error('Municipality database registration requires confirmation.')
  }
  return platformMunicipalityDatabaseRegistrationInputSchema.parse({
    municipalityId: values.municipalityId,
    database: {
      clusterKey: values.clusterKey,
      databaseName: values.databaseName,
      databaseOwner: values.databaseOwner,
      databaseRole: values.databaseRole,
    },
  })
}

const operatorSchema = z
  .object({
    id: z.uuid(),
    subject: z.string().trim().min(1).max(255),
    organizationId: z.string().trim().min(1).max(80),
    displayName: z.string().trim().min(1).max(500).nullable(),
    requestId: z.string().trim().min(1).max(128),
  })
  .strict()

export type MunicipalityDatabaseRegistrationCliConfig = {
  readonly platformDatabaseUrl: string
  readonly mutation: PlatformAdministrationMutation
}

export const loadMunicipalityDatabaseRegistrationCliConfig = (
  environment: Record<string, string | undefined>,
  occurredAt: Date = new Date(),
): MunicipalityDatabaseRegistrationCliConfig => {
  const platformConfig = loadOperatorPlatformClientConfig(
    environment,
    'dosvit-municipality-database-registration',
  )
  if (!platformConfig.connectionString) {
    throw new Error(
      'Municipality database registration requires a platform URL.',
    )
  }
  const platformUrl = new URL(platformConfig.connectionString)
  if (
    platformUrl.protocol !== 'postgres:' &&
    platformUrl.protocol !== 'postgresql:'
  ) {
    throw new Error('Municipality database registration requires PostgreSQL.')
  }
  const operator = operatorSchema.parse({
    id: environment.DOSVIT_PROVISION_OPERATOR_ID,
    subject: environment.DOSVIT_PROVISION_OPERATOR_SUBJECT,
    organizationId: environment.DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID,
    displayName:
      environment.DOSVIT_PROVISION_OPERATOR_DISPLAY_NAME?.trim() || null,
    requestId: environment.DOSVIT_PROVISION_REQUEST_ID?.trim() ?? randomUUID(),
  })
  return {
    platformDatabaseUrl: platformUrl.toString(),
    mutation: {
      actor: {
        id: operator.id,
        subject: operator.subject,
        organizationId: operator.organizationId,
        displayName: operator.displayName,
      },
      requestId: operator.requestId,
      occurredAt,
    },
  }
}

export type MunicipalityDatabaseRegistrationFailureCode =
  | 'MUNICIPALITY_NOT_FOUND'
  | 'DATABASE_TARGET_CONFLICT'
  | 'DATABASE_TARGET_UNSAFE'
  | 'MUNICIPALITY_DATABASE_REGISTRATION_FAILED'

const failureCode = (
  result: Exclude<
    PlatformDatabaseRegistrationResult,
    { readonly kind: 'registered' | 'unchanged' }
  >,
): MunicipalityDatabaseRegistrationFailureCode => {
  if (result.kind === 'not-found') return 'MUNICIPALITY_NOT_FOUND'
  if (result.kind === 'conflict') return 'DATABASE_TARGET_CONFLICT'
  return 'DATABASE_TARGET_UNSAFE'
}

export const municipalityDatabaseRegistrationFailure = (
  code: MunicipalityDatabaseRegistrationFailureCode,
  municipalityId: string | null,
) => ({ status: 'failed' as const, code, municipalityId })

const main = async (): Promise<void> => {
  let municipalityId: string | null = null
  let platform: Client | null = null
  try {
    const input = parseMunicipalityDatabaseRegistrationArguments(
      process.argv.slice(2),
    )
    municipalityId = input.municipalityId
    const config = loadMunicipalityDatabaseRegistrationCliConfig(process.env)
    platform = new Client({
      connectionString: config.platformDatabaseUrl,
      application_name: 'dosvit-municipality-database-registration',
      connectionTimeoutMillis: 5_000,
    })
    await platform.connect()
    const repository = createPlatformAdministrationRepository(
      drizzle({ client: platform, casing: 'snake_case' }),
    )
    const result = await repository.registerDatabase(input, config.mutation)
    if (result.kind !== 'registered' && result.kind !== 'unchanged') {
      console.error(
        JSON.stringify(
          municipalityDatabaseRegistrationFailure(
            failureCode(result),
            municipalityId,
          ),
        ),
      )
      process.exitCode = 1
      return
    }
    console.info(
      JSON.stringify({
        status: 'succeeded',
        outcome: result.kind,
        municipalityId,
        database: result.value.database,
      }),
    )
  } catch {
    console.error(
      JSON.stringify(
        municipalityDatabaseRegistrationFailure(
          'MUNICIPALITY_DATABASE_REGISTRATION_FAILED',
          municipalityId,
        ),
      ),
    )
    process.exitCode = 1
  } finally {
    await platform?.end().catch(() => undefined)
  }
}

if (import.meta.main) await main()
