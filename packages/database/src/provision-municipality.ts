import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { z } from 'zod'

import {
  MunicipalityProvisioningError,
  provisionMunicipality,
} from './municipality-provisioning'
import { createPostgresMunicipalityProvisioningPort } from './postgres-municipality-provisioning'

const uuidSchema = z.uuid()

export type MunicipalityProvisioningCliArguments = {
  readonly municipalityId: string
  readonly dryRun: boolean
}

export const parseMunicipalityProvisioningArguments = (
  args: readonly string[],
): MunicipalityProvisioningCliArguments => {
  let municipalityId: string | undefined
  let dryRun = false
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--dry-run') {
      dryRun = true
      continue
    }
    if (argument === '--municipality-id') {
      municipalityId = args[index + 1]
      index += 1
      continue
    }
    throw new Error('Unknown municipality provisioning argument.')
  }
  return { municipalityId: uuidSchema.parse(municipalityId), dryRun }
}

const explicitEnvironmentSchema = z
  .object({
    DOSVIT_PLATFORM_DATABASE_URL: z.string().trim().url(),
    DOSVIT_PROVISION_ADMIN_DATABASE_URL: z.string().trim().url(),
    DOSVIT_PROVISION_CLUSTER_KEY: z.string().trim().min(1).max(80),
  })
  .passthrough()

const assertPostgresUrl = (value: string, name: string): string => {
  const protocol = new URL(value).protocol
  if (protocol !== 'postgres:' && protocol !== 'postgresql:') {
    throw new Error(`${name} must use the PostgreSQL protocol.`)
  }
  return value
}

export type MunicipalityProvisioningCliConfig = {
  readonly platformDatabaseUrl: string
  readonly adminDatabaseUrl: string
  readonly expectedClusterKey: string
  readonly runtimePassword?: string
  readonly actor?: {
    readonly id: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
    readonly requestId: string
  }
}

export const loadMunicipalityProvisioningCliConfig = (
  environment: Record<string, string | undefined>,
  dryRun: boolean,
  readSecretFile: (path: string) => string = (path) =>
    readFileSync(path, 'utf8'),
): MunicipalityProvisioningCliConfig => {
  const parsed = explicitEnvironmentSchema.parse(environment)
  const base = {
    platformDatabaseUrl: assertPostgresUrl(
      parsed.DOSVIT_PLATFORM_DATABASE_URL,
      'DOSVIT_PLATFORM_DATABASE_URL',
    ),
    adminDatabaseUrl: assertPostgresUrl(
      parsed.DOSVIT_PROVISION_ADMIN_DATABASE_URL,
      'DOSVIT_PROVISION_ADMIN_DATABASE_URL',
    ),
    expectedClusterKey: parsed.DOSVIT_PROVISION_CLUSTER_KEY,
  }
  if (dryRun) return base

  const inlineSecret = environment.DOSVIT_PROVISION_TENANT_PASSWORD?.trim()
  const secretFile = environment.DOSVIT_PROVISION_TENANT_PASSWORD_FILE?.trim()
  if (inlineSecret && secretFile) {
    throw new Error(
      'Configure one municipality runtime password source, not two.',
    )
  }
  const runtimePassword = z
    .string()
    .min(16)
    .max(1_024)
    .parse(
      inlineSecret ??
        (secretFile ? readSecretFile(secretFile).trim() : undefined),
    )
  const actor = z
    .object({
      id: z.uuid(),
      subject: z.string().trim().min(1).max(255),
      organizationId: z.string().trim().min(1).max(80),
      displayName: z.string().trim().min(1).max(500).nullable(),
      requestId: z.string().trim().min(1).max(128),
    })
    .strict()
    .parse({
      id: environment.DOSVIT_PROVISION_OPERATOR_ID,
      subject: environment.DOSVIT_PROVISION_OPERATOR_SUBJECT,
      organizationId: environment.DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID,
      displayName:
        environment.DOSVIT_PROVISION_OPERATOR_DISPLAY_NAME?.trim() || null,
      requestId:
        environment.DOSVIT_PROVISION_REQUEST_ID?.trim() ?? randomUUID(),
    })
  return { ...base, runtimePassword, actor }
}

export const municipalityProvisioningFailure = (
  error: unknown,
  municipalityId: string | null,
) => ({
  status: 'failed' as const,
  code:
    error instanceof MunicipalityProvisioningError
      ? error.code
      : 'MUNICIPALITY_PROVISIONING_FAILED',
  municipalityId,
})

const main = async (): Promise<void> => {
  let municipalityId: string | null = null
  try {
    const args = parseMunicipalityProvisioningArguments(process.argv.slice(2))
    municipalityId = args.municipalityId
    const config = loadMunicipalityProvisioningCliConfig(
      process.env,
      args.dryRun,
    )
    const result = await provisionMunicipality({
      municipalityId,
      expectedClusterKey: config.expectedClusterKey,
      dryRun: args.dryRun,
      ...(config.runtimePassword
        ? { runtimePassword: config.runtimePassword }
        : {}),
      ...(config.actor ? { actor: config.actor } : {}),
      port: createPostgresMunicipalityProvisioningPort({
        platform: { connectionString: config.platformDatabaseUrl },
        clusterAdmin: { connectionString: config.adminDatabaseUrl },
      }),
    })
    console.info(JSON.stringify(result, null, 2))
  } catch (error) {
    console.error(
      JSON.stringify(municipalityProvisioningFailure(error, municipalityId)),
    )
    process.exitCode = 1
  }
}

if (import.meta.main) await main()
