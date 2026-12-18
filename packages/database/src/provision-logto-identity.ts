import { createHash, randomUUID } from 'node:crypto'

import { loadLogtoIdentityControlPlaneConfig } from '@dosvit/auth-logto/config'
import {
  IdentityControlPlaneError,
  reconcileDosvitIdentityControlPlane,
} from '@dosvit/auth-logto/identity-control-plane'
import { createRemoteLogtoManagementPort } from '@dosvit/auth-logto/management-api'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'
import { z } from 'zod'

import {
  type MunicipalityOrganizationOperator,
  provisionMunicipalityLogtoOrganization,
} from './municipality-logto-organization'
import { createPostgresMunicipalityOrganizationRegistry } from './postgres-municipality-logto-registry'
import { assertProductionPostgresUrl } from './production-runtime'

export const identityApplyConfirmation = 'RECONCILE_DOSVIT_LOGTO_IDENTITY'
const lockNamespace = 1_384_989_284
const lockName = 'dosvit:production-identity-reconciliation'

export type IdentityCliArguments = { readonly mode: 'dry-run' | 'apply' }

export const parseIdentityArguments = (
  args: readonly string[],
): IdentityCliArguments => {
  let apply = false
  let confirmation: string | undefined
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--apply') {
      if (apply) throw new Error('Apply argument is repeated.')
      apply = true
      continue
    }
    if (argument !== '--confirm')
      throw new Error('Unknown identity provisioning argument.')
    const value = args[index + 1]
    if (!value || value.startsWith('--'))
      throw new Error('Identity confirmation is missing a value.')
    if (confirmation) throw new Error('Identity confirmation is repeated.')
    confirmation = value
    index += 1
  }
  if (apply && confirmation !== identityApplyConfirmation) {
    throw new Error('Identity apply requires exact confirmation.')
  }
  if (!apply && confirmation)
    throw new Error('Dry-run does not accept confirmation.')
  return { mode: apply ? 'apply' : 'dry-run' }
}

const municipalityIdsSchema = z
  .string()
  .trim()
  .min(1)
  .transform((value, context) => {
    const ids = value
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
    const parsed = z.array(z.uuid()).min(1).safeParse(ids)
    if (!parsed.success || new Set(ids).size !== ids.length) {
      context.addIssue({
        code: 'custom',
        message:
          'DOSVIT_IDENTITY_MUNICIPALITY_IDS must be a unique comma-separated UUID list.',
      })
      return z.NEVER
    }
    return parsed.data
  })

const operatorSchema = z
  .object({
    id: z.uuid(),
    subject: z.string().trim().min(1).max(255),
    organizationId: z.string().trim().min(1).max(80),
    displayName: z.string().trim().min(1).max(500).nullable(),
    requestId: z.string().trim().min(1).max(128),
  })
  .strict()

export const loadIdentityCliConfig = (
  environment: Record<string, string | undefined>,
  mode: IdentityCliArguments['mode'],
  occurredAt = new Date(),
) => {
  const databaseUrl = assertProductionPostgresUrl(
    environment.DOSVIT_PLATFORM_DATABASE_URL ?? '',
    'DOSVIT_PLATFORM_DATABASE_URL',
  )
  const identity = loadLogtoIdentityControlPlaneConfig(environment)
  const municipalityIds = municipalityIdsSchema.parse(
    environment.DOSVIT_IDENTITY_MUNICIPALITY_IDS,
  )
  if (mode === 'dry-run') return { databaseUrl, identity, municipalityIds }
  const parsed = operatorSchema.parse({
    id: environment.DOSVIT_PROVISION_OPERATOR_ID,
    subject: environment.DOSVIT_PROVISION_OPERATOR_SUBJECT,
    organizationId: environment.DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID,
    displayName:
      environment.DOSVIT_PROVISION_OPERATOR_DISPLAY_NAME?.trim() || null,
    requestId: environment.DOSVIT_PROVISION_REQUEST_ID?.trim() || randomUUID(),
  })
  return {
    databaseUrl,
    identity,
    municipalityIds,
    operator: { ...parsed, occurredAt },
  }
}

const checksum = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')

const acquireLock = async (client: Client): Promise<void> => {
  await client.query("set statement_timeout = '30s'")
  try {
    await client.query({
      text: 'select pg_advisory_lock($1::integer, hashtext($2))',
      values: [lockNamespace, lockName],
    })
  } finally {
    await client.query('set statement_timeout = 0')
  }
}

const assertMunicipalitiesReady = async (
  client: Client,
  municipalityIds: readonly string[],
): Promise<void> => {
  const result = await client.query<{ id: string }>({
    text: `
      select municipality.id
      from municipalities municipality
      join tenant_databases database on database.municipality_id = municipality.id
      where municipality.is_test = false
        and database.status = 'ready'
        and municipality.id = any($1::uuid[])
    `,
    values: [municipalityIds],
  })
  const readyIds = new Set(result.rows.map(({ id }) => id))
  if (municipalityIds.some((id) => !readyIds.has(id))) {
    throw new Error(
      'DOSVIT_IDENTITY_MUNICIPALITY_IDS contains a municipality that is missing, test-only, or not ready.',
    )
  }
}

export const identityProvisioningFailure = (
  error: unknown,
  mode: IdentityCliArguments['mode'] | null,
) => ({
  status: 'failed' as const,
  mode,
  code:
    error instanceof IdentityControlPlaneError
      ? error.code
      : 'IDENTITY_RECONCILIATION_FAILED',
})

const main = async (): Promise<void> => {
  let mode: IdentityCliArguments['mode'] | null = null
  let client: Client | null = null
  try {
    const args = parseIdentityArguments(process.argv.slice(2))
    mode = args.mode
    const config = loadIdentityCliConfig(process.env, mode)
    client = new Client({
      connectionString: config.databaseUrl,
      application_name: 'dosvit-logto-identity-reconciliation',
      connectionTimeoutMillis: 5_000,
    })
    await client.connect()
    await acquireLock(client)

    const management = createRemoteLogtoManagementPort({
      endpoint: config.identity.management.endpoint,
      apiIndicator: config.identity.management.managementApiIndicator,
      clientId: config.identity.management.clientId,
      clientSecret: config.identity.management.clientSecret,
    })
    const registry = createPostgresMunicipalityOrganizationRegistry(
      drizzle({ client, casing: 'snake_case' }),
    )
    const municipalityIds = config.municipalityIds
    await assertMunicipalitiesReady(client, municipalityIds)
    if (mode === 'apply') {
      for (const municipalityId of municipalityIds) {
        await provisionMunicipalityLogtoOrganization({
          municipalityId,
          mode: 'dry-run',
          apiResourceIndicator:
            config.identity.controlPlane.apiResourceIndicator,
          management,
          registry,
        })
      }
    }

    const startedAt = new Date()
    const controlPlane = await reconcileDosvitIdentityControlPlane(
      management,
      config.identity.controlPlane,
      mode,
    )
    const municipalityOutcomes: string[] = []
    for (const municipalityId of municipalityIds) {
      const result = await provisionMunicipalityLogtoOrganization({
        municipalityId,
        mode,
        apiResourceIndicator: config.identity.controlPlane.apiResourceIndicator,
        management,
        registry,
        ...('operator' in config
          ? { operator: config.operator as MunicipalityOrganizationOperator }
          : {}),
      })
      municipalityOutcomes.push(result.outcome)
    }
    const municipalitiesChanged = municipalityOutcomes.some(
      (outcome) => outcome !== 'unchanged',
    )
    const outcome =
      controlPlane.outcome === 'changed' || municipalitiesChanged
        ? 'changed'
        : 'unchanged'

    if (mode === 'apply') {
      const desiredChecksum = checksum({
        controlPlane: config.identity.controlPlane,
        municipalityIds,
      })
      await client.query({
        text: `
          insert into identity_reconciliation_journal
            (checksum, status, outcome, change_count, started_at, finished_at)
          values ($1, 'applied', $2, $3, $4, $5)
          on conflict (checksum) do nothing
        `,
        values: [
          desiredChecksum,
          outcome,
          controlPlane.changes.length +
            municipalityOutcomes.filter((value) => value !== 'unchanged')
              .length,
          startedAt,
          new Date(),
        ],
      })
    }

    console.info(
      JSON.stringify({
        status: 'succeeded',
        mode,
        outcome,
        changes: controlPlane.changes,
        municipalityCount: municipalityIds.length,
      }),
    )
  } catch (error) {
    console.error(JSON.stringify(identityProvisioningFailure(error, mode)))
    process.exitCode = 1
  } finally {
    await client?.end().catch(() => undefined)
  }
}

if (import.meta.main) await main()
