/*
 * First bootstrap of the Logto clients every DOSVIT deployment needs before a
 * single Management API call is possible: the Management machine-to-machine
 * client, the Public Web and Admin Web applications, and the system
 * organization.
 *
 * Logto OSS cannot create its first trusted Management client through the
 * Management API, and its Console is an interactive, operator-only surface. On
 * a self-contained deployment there is nobody to click through it, so this
 * writes exactly the rows the Console would — straight into the dedicated
 * Logto database, before Logto starts. Every row is keyed by the identifier
 * the environment names, so a rerun converges instead of duplicating, and a
 * row that exists with a different shape (another application type, another
 * organization key) is drift and fails rather than being overwritten.
 *
 * This is the only DOSVIT tool that writes Logto's own tables. The identity
 * provisioner that runs after it uses the Management API exclusively; it finds
 * the organization created here by its `dosvitSystemKey` and leaves the
 * identifier alone, which is what lets the API be told that identifier before
 * anything has been provisioned.
 */
import { randomBytes } from 'node:crypto'

import { Client } from 'pg'
import { z } from 'zod'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'

const defaultTenantId = 'default'
const managementApiRoleName = 'Logto Management API access'
const defaultSecretName = 'Default secret'
const ownership = { managedBy: 'dosvit-identity-bootstrap' } as const
const lockNamespace = 1_204_557_311
const lockName = 'dosvit:logto-client-bootstrap'

/** Logto's `id` columns are `varchar(21)` and its own generator is lowercase alphanumeric. */
const logtoId = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{1,21}$/u, 'must be 1–21 URL-safe characters')
/** Logto's secret columns are `varchar(64)`. */
const logtoSecret = z.string().min(16).max(64)
const commaSeparatedUrls = z
  .string()
  .trim()
  .min(1)
  .transform((value, context) => {
    const uris = value
      .split(',')
      .map((uri) => uri.trim())
      .filter(Boolean)
    const parsed = z.array(z.url()).min(1).safeParse(uris)
    if (!parsed.success || new Set(uris).size !== uris.length) {
      context.addIssue({
        code: 'custom',
        message: 'must be a unique comma-separated list of absolute URLs',
      })
      return z.NEVER
    }
    return parsed.data
  })

const environmentSchema = z
  .object({
    DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE: z
      .url()
      .default('https://default.logto.app/api'),
    DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID: logtoId,
    DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET: logtoSecret,
    DOSVIT_LOGTO_PUBLIC_APPLICATION_ID: logtoId,
    DOSVIT_PUBLIC_LOGTO_APP_SECRET: logtoSecret,
    DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS: commaSeparatedUrls,
    DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS: commaSeparatedUrls,
    DOSVIT_LOGTO_ADMIN_APPLICATION_ID: logtoId,
    DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET: logtoSecret,
    DOSVIT_LOGTO_ADMIN_REDIRECT_URIS: commaSeparatedUrls,
    DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS: commaSeparatedUrls,
    DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID: logtoId,
  })
  .refine(
    (environment) =>
      new Set([
        environment.DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID,
        environment.DOSVIT_LOGTO_PUBLIC_APPLICATION_ID,
        environment.DOSVIT_LOGTO_ADMIN_APPLICATION_ID,
      ]).size === 3,
    { message: 'The three Logto client identifiers must differ.' },
  )

export type LogtoClientType = 'MachineToMachine' | 'Traditional'

export type DesiredLogtoClient = {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly type: LogtoClientType
  readonly secret: string
  readonly redirectUris: readonly string[]
  readonly postLogoutRedirectUris: readonly string[]
  readonly corsAllowedOrigins: readonly string[]
}

export type DesiredSystemOrganization = {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly customData: {
    readonly dosvitOrganizationKind: 'system'
    readonly dosvitSystemKey: 'dosvit-platform'
    readonly managedBy: typeof ownership.managedBy
  }
}

export type DesiredLogtoClients = {
  readonly managementApiIndicator: string
  readonly management: DesiredLogtoClient
  readonly applications: readonly [DesiredLogtoClient, DesiredLogtoClient]
  readonly systemOrganization: DesiredSystemOrganization
}

const origins = (uris: readonly string[]): readonly string[] =>
  [...new Set(uris.map((uri) => new URL(uri).origin))].sort()

const webApplication = (input: {
  readonly id: string
  readonly name: string
  readonly secret: string
  readonly redirectUris: readonly string[]
  readonly postLogoutRedirectUris: readonly string[]
}): DesiredLogtoClient => ({
  id: input.id,
  name: input.name,
  description: `DOSVIT ${input.name} OIDC application.`,
  type: 'Traditional',
  secret: input.secret,
  redirectUris: input.redirectUris,
  postLogoutRedirectUris: input.postLogoutRedirectUris,
  corsAllowedOrigins: origins([
    ...input.redirectUris,
    ...input.postLogoutRedirectUris,
  ]),
})

/** The rows the environment asks for; pure, so the plan is testable without a database. */
export const desiredLogtoClients = (
  environment: Readonly<Record<string, string | undefined>>,
): DesiredLogtoClients => {
  const parsed = environmentSchema.parse(environment)
  return {
    managementApiIndicator: parsed.DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE,
    management: {
      id: parsed.DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID,
      name: 'DOSVIT Management',
      description:
        'DOSVIT identity provisioning and API membership operations.',
      type: 'MachineToMachine',
      secret: parsed.DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET,
      redirectUris: [],
      postLogoutRedirectUris: [],
      corsAllowedOrigins: [],
    },
    applications: [
      webApplication({
        id: parsed.DOSVIT_LOGTO_PUBLIC_APPLICATION_ID,
        name: 'Public Web',
        secret: parsed.DOSVIT_PUBLIC_LOGTO_APP_SECRET,
        redirectUris: parsed.DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS,
        postLogoutRedirectUris:
          parsed.DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS,
      }),
      webApplication({
        id: parsed.DOSVIT_LOGTO_ADMIN_APPLICATION_ID,
        name: 'Admin Web',
        secret: parsed.DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET,
        redirectUris: parsed.DOSVIT_LOGTO_ADMIN_REDIRECT_URIS,
        postLogoutRedirectUris:
          parsed.DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS,
      }),
    ],
    systemOrganization: {
      id: parsed.DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID,
      name: 'DOSVIT System',
      description: 'Identity organization for DOSVIT platform operators.',
      customData: {
        dosvitOrganizationKind: 'system',
        dosvitSystemKey: 'dosvit-platform',
        ...ownership,
      },
    },
  }
}

export type LogtoClientBootstrapChange =
  | 'application'
  | 'application-role'
  | 'application-secret'
  | 'organization'

export type LogtoClientBootstrapResult = {
  readonly status: 'succeeded'
  readonly outcome: 'changed' | 'unchanged'
  readonly changes: readonly {
    readonly resource: LogtoClientBootstrapChange
    readonly count: number
  }[]
}

export class LogtoClientBootstrapError extends Error {
  readonly code:
    | 'APPLICATION_DRIFT'
    | 'MANAGEMENT_ROLE_MISSING'
    | 'ORGANIZATION_DRIFT'

  constructor(code: LogtoClientBootstrapError['code'], message: string) {
    super(message)
    this.name = 'LogtoClientBootstrapError'
    this.code = code
  }
}

/** The slice of a pg client the bootstrap uses; structural so a test can stand in. */
export type LogtoQueryable = {
  query(
    input: string | { readonly text: string; readonly values?: unknown[] },
  ): Promise<{
    readonly rows: readonly Record<string, unknown>[]
    readonly rowCount: number | null
  }>
}

const select = async <Row>(
  database: LogtoQueryable,
  input: { readonly text: string; readonly values?: unknown[] },
): Promise<readonly Row[]> =>
  (await database.query(input)).rows as readonly Row[]

const generateLogtoId = (): string => {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = randomBytes(21)
  let id = ''
  for (const byte of bytes) {
    id += alphabet[byte % alphabet.length]
  }
  return id
}

const sameStringSet = (
  left: readonly unknown[] | undefined,
  right: readonly string[],
): boolean => {
  const current = Array.isArray(left) ? left : []
  return (
    current.length === right.length &&
    right.every((value) => current.includes(value))
  )
}

const findManagementApiRoleId = async (
  database: LogtoQueryable,
  managementApiIndicator: string,
): Promise<string> => {
  const byName = await select<{ id: string }>(database, {
    text: `
      select id from roles
      where tenant_id = $1 and type = 'MachineToMachine' and name = $2
    `,
    values: [defaultTenantId, managementApiRoleName],
  })
  const named = byName[0]
  if (byName.length === 1 && named) return named.id

  // The seeded name is a constant today; the scope graph is the contract.
  const byScope = await select<{ id: string }>(database, {
    text: `
      select distinct roles.id from roles
      join roles_scopes on roles_scopes.role_id = roles.id
      join scopes on scopes.id = roles_scopes.scope_id
      join resources on resources.id = scopes.resource_id
      where roles.tenant_id = $1
        and roles.type = 'MachineToMachine'
        and resources.indicator = $2
        and scopes.name = 'all'
    `,
    values: [defaultTenantId, managementApiIndicator],
  })
  const scoped = byScope[0]
  if (byScope.length === 1 && scoped) return scoped.id

  throw new LogtoClientBootstrapError(
    'MANAGEMENT_ROLE_MISSING',
    'Logto has not seeded exactly one Management API access role; run its database seed first.',
  )
}

type ApplicationRow = {
  readonly type: string
  readonly name: string
  readonly secret: string
  readonly description: string | null
  readonly oidc_client_metadata: Record<string, unknown>
  readonly custom_client_metadata: Record<string, unknown>
  readonly custom_data: Record<string, unknown>
}

const ensureApplication = async (
  database: LogtoQueryable,
  desired: DesiredLogtoClient,
  changes: LogtoClientBootstrapChange[],
): Promise<void> => {
  const oidcClientMetadata = {
    redirectUris: [...desired.redirectUris],
    postLogoutRedirectUris: [...desired.postLogoutRedirectUris],
  }
  /*
   * `alwaysIssueRefreshToken` because the admin client sits behind
   * oauth2-proxy, which requests `offline_access` but never `prompt=consent`;
   * without it Logto withholds the refresh token and the proxy is left
   * forwarding an ID token that expires an hour after sign-in.
   */
  const customClientMetadata =
    desired.type === 'Traditional'
      ? {
          corsAllowedOrigins: [...desired.corsAllowedOrigins],
          alwaysIssueRefreshToken: true,
        }
      : {}

  const existing = await select<ApplicationRow>(database, {
    text: `
      select type, name, secret, description, oidc_client_metadata,
             custom_client_metadata, custom_data
      from applications where tenant_id = $1 and id = $2
    `,
    values: [defaultTenantId, desired.id],
  })
  const current = existing[0]

  if (!current) {
    await database.query({
      text: `
        insert into applications (
          tenant_id, id, name, secret, description, type,
          oidc_client_metadata, custom_client_metadata, custom_data
        ) values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb)
      `,
      values: [
        defaultTenantId,
        desired.id,
        desired.name,
        desired.secret,
        desired.description,
        desired.type,
        JSON.stringify(oidcClientMetadata),
        JSON.stringify(customClientMetadata),
        JSON.stringify(ownership),
      ],
    })
    changes.push('application')
  } else {
    if (current.type !== desired.type) {
      throw new LogtoClientBootstrapError(
        'APPLICATION_DRIFT',
        `Logto application "${desired.id}" exists as ${current.type}, not ${desired.type}.`,
      )
    }
    const marker = current.custom_data.managedBy
    if (marker !== undefined && marker !== ownership.managedBy) {
      throw new LogtoClientBootstrapError(
        'APPLICATION_DRIFT',
        `Logto application "${desired.id}" is managed by something else.`,
      )
    }
    const unchanged =
      current.name === desired.name &&
      current.description === desired.description &&
      current.secret === desired.secret &&
      marker === ownership.managedBy &&
      sameStringSet(
        current.oidc_client_metadata.redirectUris as unknown[] | undefined,
        desired.redirectUris,
      ) &&
      sameStringSet(
        current.oidc_client_metadata.postLogoutRedirectUris as
          | unknown[]
          | undefined,
        desired.postLogoutRedirectUris,
      ) &&
      (desired.type !== 'Traditional' ||
        (sameStringSet(
          current.custom_client_metadata.corsAllowedOrigins as
            | unknown[]
            | undefined,
          desired.corsAllowedOrigins,
        ) &&
          current.custom_client_metadata.alwaysIssueRefreshToken === true))
    if (!unchanged) {
      await database.query({
        text: `
          update applications
          set name = $3, secret = $4, description = $5,
              oidc_client_metadata = $6::jsonb,
              custom_client_metadata = custom_client_metadata || $7::jsonb,
              custom_data = custom_data || $8::jsonb
          where tenant_id = $1 and id = $2
        `,
        values: [
          defaultTenantId,
          desired.id,
          desired.name,
          desired.secret,
          desired.description,
          JSON.stringify(oidcClientMetadata),
          JSON.stringify(customClientMetadata),
          JSON.stringify(ownership),
        ],
      })
      changes.push('application')
    }
  }

  /*
   * Logto authenticates confidential clients against `application_secrets`
   * and only then substitutes the internal `applications.secret` for its OIDC
   * provider; both must therefore hold the value the environment names.
   */
  const secret = await select<{ value: string }>(database, {
    text: `
      select value from application_secrets
      where tenant_id = $1 and application_id = $2 and name = $3
    `,
    values: [defaultTenantId, desired.id, defaultSecretName],
  })
  if (secret[0]?.value !== desired.secret) {
    await database.query({
      text: `
        insert into application_secrets (tenant_id, application_id, name, value)
        values ($1, $2, $3, $4)
        on conflict (tenant_id, application_id, name)
        do update set value = excluded.value, expires_at = null
      `,
      values: [defaultTenantId, desired.id, defaultSecretName, desired.secret],
    })
    changes.push('application-secret')
  }
}

const ensureManagementRole = async (
  database: LogtoQueryable,
  applicationId: string,
  roleId: string,
  changes: LogtoClientBootstrapChange[],
): Promise<void> => {
  const inserted = await database.query({
    text: `
      insert into applications_roles (tenant_id, id, application_id, role_id)
      values ($1, $2, $3, $4)
      on conflict (tenant_id, application_id, role_id) do nothing
    `,
    values: [defaultTenantId, generateLogtoId(), applicationId, roleId],
  })
  if (inserted.rowCount === 1) changes.push('application-role')
}

type OrganizationRow = {
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly custom_data: Record<string, unknown>
}

const ensureSystemOrganization = async (
  database: LogtoQueryable,
  desired: DesiredSystemOrganization,
  changes: LogtoClientBootstrapChange[],
): Promise<void> => {
  const candidates = await select<OrganizationRow>(database, {
    text: `
      select id, name, description, custom_data from organizations
      where tenant_id = $1
        and (id = $2 or custom_data->>'dosvitSystemKey' = $3)
    `,
    values: [defaultTenantId, desired.id, desired.customData.dosvitSystemKey],
  })
  const other = candidates.find((row) => row.id !== desired.id)
  if (other) {
    throw new LogtoClientBootstrapError(
      'ORGANIZATION_DRIFT',
      `Another Logto organization ("${other.id}") already carries the DOSVIT system key.`,
    )
  }
  const current = candidates[0]

  if (!current) {
    await database.query({
      text: `
        insert into organizations (tenant_id, id, name, description, custom_data)
        values ($1, $2, $3, $4, $5::jsonb)
      `,
      values: [
        defaultTenantId,
        desired.id,
        desired.name,
        desired.description,
        JSON.stringify(desired.customData),
      ],
    })
    changes.push('organization')
    return
  }

  const claimedKey = current.custom_data.dosvitSystemKey
  const claimedMunicipality = current.custom_data.dosvitMunicipalityKey
  if (
    (claimedKey !== undefined &&
      claimedKey !== desired.customData.dosvitSystemKey) ||
    claimedMunicipality !== undefined
  ) {
    throw new LogtoClientBootstrapError(
      'ORGANIZATION_DRIFT',
      `Logto organization "${desired.id}" is bound to a different DOSVIT identity.`,
    )
  }
  const unchanged =
    current.name === desired.name &&
    current.description === desired.description &&
    Object.entries(desired.customData).every(
      ([key, value]) => current.custom_data[key] === value,
    )
  if (unchanged) return

  await database.query({
    text: `
      update organizations
      set name = $3, description = $4, custom_data = custom_data || $5::jsonb
      where tenant_id = $1 and id = $2
    `,
    values: [
      defaultTenantId,
      desired.id,
      desired.name,
      desired.description,
      JSON.stringify(desired.customData),
    ],
  })
  changes.push('organization')
}

export const applyLogtoClientBootstrap = async (
  database: LogtoQueryable,
  desired: DesiredLogtoClients,
): Promise<LogtoClientBootstrapResult> => {
  const changes: LogtoClientBootstrapChange[] = []
  await database.query('begin')
  try {
    await database.query({
      text: 'select pg_advisory_xact_lock($1::integer, hashtext($2))',
      values: [lockNamespace, lockName],
    })
    const roleId = await findManagementApiRoleId(
      database,
      desired.managementApiIndicator,
    )
    await ensureApplication(database, desired.management, changes)
    await ensureManagementRole(database, desired.management.id, roleId, changes)
    for (const application of desired.applications) {
      await ensureApplication(database, application, changes)
    }
    await ensureSystemOrganization(
      database,
      desired.systemOrganization,
      changes,
    )
    await database.query('commit')
  } catch (error) {
    await database.query('rollback')
    throw error
  }

  const counts = new Map<LogtoClientBootstrapChange, number>()
  for (const change of changes) {
    counts.set(change, (counts.get(change) ?? 0) + 1)
  }
  return {
    status: 'succeeded',
    outcome: changes.length === 0 ? 'unchanged' : 'changed',
    changes: [...counts.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([resource, count]) => ({ resource, count })),
  }
}

export const bootstrapLogtoClients =
  async (): Promise<LogtoClientBootstrapResult> => {
    const desired = desiredLogtoClients(process.env)
    const config = loadLocalDatabaseConfig()
    const client = new Client({
      connectionString: buildDatabaseUrl(config, config.logto),
      application_name: 'dosvit-logto-client-bootstrap',
      connectionTimeoutMillis: 5_000,
    })
    await client.connect()
    try {
      return await applyLogtoClientBootstrap(client, desired)
    } finally {
      await client.end()
    }
  }

if (import.meta.main) {
  try {
    console.info(JSON.stringify(await bootstrapLogtoClients()))
  } catch (error) {
    // Never echo the environment: it holds every client secret.
    console.error(
      JSON.stringify({
        status: 'failed',
        code:
          error instanceof LogtoClientBootstrapError
            ? error.code
            : 'LOGTO_CLIENT_BOOTSTRAP_FAILED',
        message: error instanceof Error ? error.message : String(error),
      }),
    )
    process.exitCode = 1
  }
}
