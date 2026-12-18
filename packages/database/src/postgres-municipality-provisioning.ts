import { Client, type ClientConfig, escapeIdentifier, escapeLiteral } from 'pg'

import type {
  MunicipalityPhysicalState,
  MunicipalityProvisioningPort,
  MunicipalityProvisioningTarget,
} from './municipality-provisioning'
import { runTenantMigrationFleet } from './tenant-fleet-migrator'

const provisioningLockNamespace = 1_861_947_156

type RoleRow = {
  readonly name: string
  readonly canLogin: boolean
  readonly superuser: boolean
  readonly createDatabase: boolean
  readonly createRole: boolean
  readonly replication: boolean
  readonly bypassRls: boolean
}

const configForDatabase = (
  base: ClientConfig,
  database: string,
): ClientConfig => {
  if (base.connectionString) {
    const url = new URL(base.connectionString)
    url.pathname = `/${database}`
    return { ...base, connectionString: url.toString() }
  }
  return { ...base, database }
}

const runtimeConfigForDatabase = (
  base: ClientConfig,
  database: string,
  role: string,
  password: string,
): ClientConfig => {
  if (base.connectionString) {
    const url = new URL(base.connectionString)
    url.pathname = `/${database}`
    url.username = role
    url.password = password
    return { ...base, connectionString: url.toString() }
  }
  return { ...base, database, user: role, password }
}

const roleIsConstrained = (row: RoleRow, canLogin: boolean): boolean =>
  row.canLogin === canLogin &&
  !row.superuser &&
  !row.createDatabase &&
  !row.createRole &&
  !row.replication &&
  !row.bypassRls

const connect = async (config: ClientConfig): Promise<Client> => {
  const client = new Client(config)
  await client.connect()
  return client
}

export type PostgresMunicipalityProvisioningOptions = {
  readonly platform: ClientConfig
  readonly clusterAdmin: ClientConfig
  readonly applicationName?: string
}

export const createPostgresMunicipalityProvisioningPort = (
  options: PostgresMunicipalityProvisioningOptions,
): MunicipalityProvisioningPort => {
  const applicationName =
    options.applicationName ?? 'dosvit-municipality-provisioner'
  const platformConfig = {
    ...options.platform,
    application_name: applicationName,
    connectionTimeoutMillis: options.platform.connectionTimeoutMillis ?? 5_000,
  }
  const adminConfig = {
    ...options.clusterAdmin,
    application_name: applicationName,
    connectionTimeoutMillis:
      options.clusterAdmin.connectionTimeoutMillis ?? 5_000,
  }

  const productDatabaseNames = async (
    clusterKey: string,
  ): Promise<readonly string[]> => {
    const platform = await connect(platformConfig)
    try {
      const tenantRows = await platform.query<{
        readonly databaseName: string
      }>({
        text: `
            select database_name as "databaseName"
            from tenant_databases
            where cluster_key = $1
            order by database_name
          `,
        values: [clusterKey],
      })
      const platformDatabase = platformConfig.connectionString
        ? new URL(platformConfig.connectionString).pathname.replace(/^\//u, '')
        : platformConfig.database
      return [
        ...new Set([
          ...tenantRows.rows.map((row) => row.databaseName),
          ...(typeof platformDatabase === 'string' && platformDatabase
            ? [platformDatabase]
            : []),
        ]),
      ]
    } finally {
      await platform.end()
    }
  }

  const inspectPhysicalState = async (
    target: MunicipalityProvisioningTarget,
  ): Promise<MunicipalityPhysicalState> => {
    const admin = await connect(adminConfig)
    try {
      // node-postgres Client supports one in-flight query. Keep these reads
      // sequential so the safety inspection remains compatible with pg 9.
      const roles = await admin.query<RoleRow>({
        text: `
          select
            rolname as name,
            rolcanlogin as "canLogin",
            rolsuper as superuser,
            rolcreatedb as "createDatabase",
            rolcreaterole as "createRole",
            rolreplication as replication,
            rolbypassrls as "bypassRls"
          from pg_roles
          where rolname = any($1::text[])
        `,
        values: [[target.databaseOwner, target.databaseRole]],
      })
      const database = await admin.query<{ readonly owner: string }>({
        text: `
          select owner.rolname as owner
          from pg_database database
          join pg_roles owner on owner.oid = database.datdba
          where database.datname = $1
        `,
        values: [target.databaseName],
      })
      const memberships = await admin.query<{ readonly exists: boolean }>({
        text: `
          select exists(
            select 1
            from pg_auth_members membership
            join pg_roles granted on granted.oid = membership.roleid
            join pg_roles member on member.oid = membership.member
            where granted.rolname = any($1::text[])
               or member.rolname = any($1::text[])
          ) as exists
        `,
        values: [[target.databaseOwner, target.databaseRole]],
      })
      const rolesByName = new Map(roles.rows.map((row) => [row.name, row]))
      const owner = rolesByName.get(target.databaseOwner)
      const runtime = rolesByName.get(target.databaseRole)
      const databaseOwner = database.rows[0]?.owner
      return {
        ownerRole: owner
          ? roleIsConstrained(owner, false)
            ? 'valid'
            : 'drift'
          : 'missing',
        runtimeRole: runtime
          ? roleIsConstrained(runtime, true)
            ? 'valid'
            : 'drift'
          : 'missing',
        database: databaseOwner
          ? databaseOwner === target.databaseOwner
            ? 'valid'
            : 'drift'
          : 'missing',
        unexpectedRoleMembership: memberships.rows[0]?.exists ?? false,
      }
    } finally {
      await admin.end()
    }
  }

  return {
    async loadTarget(municipalityId) {
      const platform = await connect(platformConfig)
      try {
        const result = await platform.query<MunicipalityProvisioningTarget>({
          text: `
            select
              municipality.id as "municipalityId",
              municipality.key as "municipalityKey",
              database.cluster_key as "clusterKey",
              database.database_name as "databaseName",
              database.database_owner as "databaseOwner",
              database.database_role as "databaseRole",
              database.status,
              municipality.updated_at as "updatedAt"
            from municipalities municipality
            join tenant_databases database
              on database.municipality_id = municipality.id
            where municipality.id = $1
              and database.status in ('provisioning', 'ready')
          `,
          values: [municipalityId],
        })
        return result.rows[0] ?? null
      } finally {
        await platform.end()
      }
    },

    inspectPhysicalState,

    async ensurePhysicalState(target, runtimePassword) {
      const initial = await inspectPhysicalState(target)
      if (
        initial.ownerRole === 'drift' ||
        initial.runtimeRole === 'drift' ||
        initial.database === 'drift' ||
        initial.unexpectedRoleMembership
      ) {
        return initial
      }

      const admin = await connect(adminConfig)
      try {
        await admin.query("set statement_timeout = '30s'")
        await admin.query({
          text: 'select pg_advisory_lock($1::integer, hashtext($2))',
          values: [provisioningLockNamespace, target.databaseName],
        })
        await admin.query('set statement_timeout = 0')

        if (initial.ownerRole === 'missing') {
          await admin.query(
            `create role ${escapeIdentifier(target.databaseOwner)} with nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
          )
        }
        if (initial.runtimeRole === 'missing') {
          await admin.query(
            `create role ${escapeIdentifier(target.databaseRole)} with login password ${escapeLiteral(runtimePassword)} noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
          )
        } else {
          await admin.query(
            `alter role ${escapeIdentifier(target.databaseRole)} with login password ${escapeLiteral(runtimePassword)} noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
          )
        }
        if (initial.database === 'missing') {
          await admin.query(
            `create database ${escapeIdentifier(target.databaseName)} owner ${escapeIdentifier(target.databaseOwner)} template template0`,
          )
        }

        const productDatabases = await productDatabaseNames(target.clusterKey)
        const existingProductDatabases = await admin.query<{
          readonly databaseName: string
        }>({
          text: `
            select datname as "databaseName"
            from pg_database
            where datname = any($1::text[])
          `,
          values: [[...productDatabases]],
        })
        for (const { databaseName } of existingProductDatabases.rows) {
          await admin.query(
            `revoke connect on database ${escapeIdentifier(databaseName)} from public`,
          )
          if (databaseName !== target.databaseName) {
            await admin.query(
              `revoke connect on database ${escapeIdentifier(databaseName)} from ${escapeIdentifier(target.databaseRole)}`,
            )
          }
        }
        await admin.query(
          `revoke all on database ${escapeIdentifier(target.databaseName)} from public`,
        )
        await admin.query(
          `grant connect on database ${escapeIdentifier(target.databaseName)} to ${escapeIdentifier(target.databaseRole)}`,
        )
      } finally {
        await admin.end()
      }

      const tenantAdmin = await connect(
        configForDatabase(adminConfig, target.databaseName),
      )
      try {
        await tenantAdmin.query(
          `alter schema public owner to ${escapeIdentifier(target.databaseOwner)}`,
        )
        await tenantAdmin.query('revoke all on schema public from public')
        await tenantAdmin.query(
          `revoke create on schema public from ${escapeIdentifier(target.databaseRole)}`,
        )
        await tenantAdmin.query(
          `grant usage on schema public to ${escapeIdentifier(target.databaseRole)}`,
        )
      } finally {
        await tenantAdmin.end()
      }

      return inspectPhysicalState(target)
    },

    async migrate(target) {
      const summary = await runTenantMigrationFleet({
        platform: platformConfig,
        municipalityIds: [target.municipalityId],
        tenantAdmin: () => configForDatabase(adminConfig, target.databaseName),
        throwOnFailure: false,
        applicationName,
      })
      const result = summary.tenants[0]
      if (
        summary.tenants.length !== 1 ||
        !result ||
        result.status !== 'succeeded' ||
        !['empty', 'behind', 'current'].includes(result.before.kind) ||
        result.after.kind !== 'current'
      ) {
        throw new Error('Tenant migration did not reach current state.')
      }
      return {
        before: result.before.kind as 'empty' | 'behind' | 'current',
        after: 'current',
        appliedMigrationCount: result.appliedMigrationIds.length,
        expectedMigrationCount: summary.expectedMigrationCount,
      }
    },

    async initializeTenant(target) {
      const tenantAdmin = await connect(
        configForDatabase(adminConfig, target.databaseName),
      )
      try {
        await tenantAdmin.query('begin')
        await tenantAdmin.query({
          text: 'select pg_advisory_xact_lock($1::integer, hashtext($2))',
          values: [provisioningLockNamespace, target.databaseName],
        })
        const identities = await tenantAdmin.query<{
          readonly municipalityId: string
          readonly databaseName: string
        }>({
          text: `
            select
              municipality_id as "municipalityId",
              database_name as "databaseName"
            from dosvit_tenant_identity
            for update
          `,
        })
        if (
          identities.rows.length > 1 ||
          (identities.rows[0] &&
            (identities.rows[0].municipalityId !== target.municipalityId ||
              identities.rows[0].databaseName !== target.databaseName))
        ) {
          throw new Error(
            'Tenant identity conflicts with the registered municipality.',
          )
        }
        const tenantIdentity = identities.rows[0] ? 'unchanged' : 'created'
        if (tenantIdentity === 'created') {
          const occurredAt = new Date()
          await tenantAdmin.query({
            text: `
              insert into dosvit_tenant_identity (
                municipality_id,
                database_name,
                created_at,
                updated_at
              )
              values ($1, $2, $3, $3)
            `,
            values: [target.municipalityId, target.databaseName, occurredAt],
          })
        }

        const occurredAt = new Date()
        const settings = await tenantAdmin.query({
          text: `
            insert into landing_settings (
              singleton,
              emblem_size,
              title_size,
              emblem_alignment,
              identity_surface,
              informers_surface,
              cover_mode,
              cover_object_id,
              show_community_head,
              informer_size,
              informer_cards_have_background,
              welcome_enabled,
              welcome_text,
              shortcut_corner,
              shortcut_shape,
              shortcut_size,
              youtube_video_id,
              created_at,
              updated_at
            )
            values (
              true,
              'medium',
              'medium',
              'left',
              'cover',
              'separate',
              'single',
              null,
              true,
              'large',
              true,
              false,
              null,
              'medium',
              'square',
              'large',
              null,
              $1,
              $1
            )
            on conflict (singleton) do nothing
          `,
          values: [occurredAt],
        })
        const landingSettings =
          settings.rowCount === 1 ? 'created' : 'unchanged'
        const verification = await tenantAdmin.query<{
          readonly identityCount: number
          readonly settingsCount: number
        }>({
          text: `
            select
              (select count(*)::integer from dosvit_tenant_identity)
                as "identityCount",
              (select count(*)::integer from landing_settings)
                as "settingsCount"
          `,
        })
        if (
          verification.rows[0]?.identityCount !== 1 ||
          verification.rows[0]?.settingsCount !== 1
        ) {
          throw new Error('Tenant initialization did not reconcile exactly.')
        }
        await tenantAdmin.query('commit')
        return { tenantIdentity, landingSettings }
      } catch (error) {
        await tenantAdmin.query('rollback').catch(() => undefined)
        throw error
      } finally {
        await tenantAdmin.end()
      }
    },

    async proveIsolation(target, runtimePassword) {
      const productDatabases = await productDatabaseNames(target.clusterKey)
      const targetClient = await connect(
        runtimeConfigForDatabase(
          adminConfig,
          target.databaseName,
          target.databaseRole,
          runtimePassword,
        ),
      )
      let targetConnectionVerified = false
      try {
        const result = await targetClient.query<{
          readonly databaseName: string
          readonly roleName: string
        }>(
          'select current_database() as "databaseName", current_user as "roleName"',
        )
        targetConnectionVerified =
          result.rows[0]?.databaseName === target.databaseName &&
          result.rows[0]?.roleName === target.databaseRole
      } finally {
        await targetClient.end()
      }

      const accessibleOtherProductDatabases: string[] = []
      for (const databaseName of productDatabases) {
        if (databaseName === target.databaseName) continue
        const candidate = new Client(
          runtimeConfigForDatabase(
            adminConfig,
            databaseName,
            target.databaseRole,
            runtimePassword,
          ),
        )
        try {
          await candidate.connect()
          accessibleOtherProductDatabases.push(databaseName)
        } catch {
          // A refused connection is the required isolation result.
        } finally {
          await candidate.end().catch(() => undefined)
        }
      }
      return { targetConnectionVerified, accessibleOtherProductDatabases }
    },

    async promote(target, actor, migration) {
      const platform = await connect(platformConfig)
      try {
        await platform.query('begin')
        const current = await platform.query<
          MunicipalityProvisioningTarget & { readonly databaseUpdatedAt: Date }
        >({
          text: `
            select
              municipality.id as "municipalityId",
              municipality.key as "municipalityKey",
              database.cluster_key as "clusterKey",
              database.database_name as "databaseName",
              database.database_owner as "databaseOwner",
              database.database_role as "databaseRole",
              database.status,
              municipality.updated_at as "updatedAt",
              database.updated_at as "databaseUpdatedAt"
            from municipalities municipality
            join tenant_databases database
              on database.municipality_id = municipality.id
            where municipality.id = $1
            for update
          `,
          values: [target.municipalityId],
        })
        const row = current.rows[0]
        const routeMatches =
          row?.municipalityKey === target.municipalityKey &&
          row.clusterKey === target.clusterKey &&
          row.databaseName === target.databaseName &&
          row.databaseOwner === target.databaseOwner &&
          row.databaseRole === target.databaseRole
        if (!row || !routeMatches) {
          await platform.query('rollback')
          return 'conflict'
        }
        if (row.status === 'ready') {
          await platform.query('rollback')
          return 'already-ready'
        }
        if (
          row.status !== 'provisioning' ||
          row.updatedAt.toISOString() !== target.updatedAt.toISOString()
        ) {
          await platform.query('rollback')
          return 'conflict'
        }

        const occurredAt = new Date()
        const updated = await platform.query({
          text: `
            update tenant_databases
            set status = 'ready', updated_at = $2
            where municipality_id = $1
              and status = 'provisioning'
          `,
          values: [target.municipalityId, occurredAt],
        })
        if (updated.rowCount !== 1) {
          await platform.query('rollback')
          return 'conflict'
        }
        await platform.query({
          text: `
            update municipalities
            set updated_at = $2
            where id = $1
          `,
          values: [target.municipalityId, occurredAt],
        })
        await platform.query({
          text: `
            insert into platform_audit_events (
              id,
              municipality_id,
              actor_id,
              actor_subject,
              actor_organization_id,
              actor_display_name,
              request_id,
              action,
              target_feature_key,
              details,
              occurred_at,
              recorded_at
            )
            values (
              gen_random_uuid(), $1, $2, $3, $4, $5, $6,
              'platform.municipality.database.ready',
              'platform-registry',
              $7::jsonb,
              $8,
              $8
            )
          `,
          values: [
            target.municipalityId,
            actor.id,
            actor.subject,
            actor.organizationId,
            actor.displayName,
            actor.requestId,
            JSON.stringify({
              databaseStatus: 'ready',
              expectedMigrationCount: migration.expectedMigrationCount,
              appliedMigrationCount: migration.appliedMigrationCount,
              isolationProof: 'registered-product-databases-denied',
            }),
            occurredAt,
          ],
        })
        await platform.query('commit')
        return 'promoted'
      } catch (error) {
        await platform.query('rollback').catch(() => undefined)
        throw error
      } finally {
        await platform.end()
      }
    },
  }
}
