import { Client, type ClientConfig, escapeIdentifier, escapeLiteral } from 'pg'

import {
  buildDatabaseUrl,
  type LocalDatabaseConfig,
} from './local-database-config'

type ProductDatabaseTarget = LocalDatabaseConfig['platform']
type LogtoDatabaseTarget = LocalDatabaseConfig['logto']

const postgresIdentifierPattern = /^[a-z][a-z0-9_]{0,62}$/
const provisioningLockNamespace = 1_861_947_155

export const localDatabaseInstallationMarker = (
  installationId: string,
): string => `dosvit-local-installation-v1:${installationId}`

const assertSafeIdentifier = (identifier: string): void => {
  if (postgresIdentifierPattern.test(identifier)) {
    return
  }

  throw new Error(`Unsafe generated PostgreSQL identifier: ${identifier}`)
}

const assertDistinctValues = (
  label: string,
  entries: readonly { readonly kind: string; readonly value: string }[],
): void => {
  const seen = new Map<string, string>()

  for (const entry of entries) {
    const previousKind = seen.get(entry.value)
    if (previousKind) {
      throw new Error(
        `Unsafe local database topology: ${label} "${entry.value}" is used by both ${previousKind} and ${entry.kind}`,
      )
    }

    seen.set(entry.value, entry.kind)
  }
}

export const assertSafeLocalDatabaseTopology = (
  config: LocalDatabaseConfig,
): void => {
  const testTenants = config.testTenants.map((target, index) => ({
    label: `test tenant ${index + 1}`,
    target,
  }))

  for (const identity of [
    config.admin,
    config.platform,
    ...config.testTenants,
  ]) {
    assertSafeIdentifier(identity.database)
    assertSafeIdentifier(identity.owner)
    assertSafeIdentifier(identity.user)
  }
  assertSafeIdentifier(config.logto.database)
  assertSafeIdentifier(config.logto.user)

  assertDistinctValues('database', [
    { kind: 'admin', value: config.admin.database },
    { kind: 'Logto', value: config.logto.database },
    { kind: 'platform', value: config.platform.database },
    ...testTenants.map(({ label, target }) => ({
      kind: label,
      value: target.database,
    })),
  ])
  assertDistinctValues('service role', [
    { kind: 'Logto login owner', value: config.logto.user },
    { kind: 'platform owner', value: config.platform.owner },
    { kind: 'platform runtime', value: config.platform.user },
    ...testTenants.flatMap(({ label, target }) => [
      { kind: `${label} owner`, value: target.owner },
      { kind: `${label} runtime`, value: target.user },
    ]),
  ])

  if (config.logto.user === config.admin.user) {
    throw new Error(
      'Unsafe local database topology: Logto login owner must not reuse the admin role',
    )
  }

  for (const [label, target] of [
    ['platform', config.platform],
    ...testTenants.map(
      ({ label: testLabel, target: testTarget }) =>
        [testLabel, testTarget] as const,
    ),
  ] as const) {
    if (target.owner === target.user) {
      throw new Error(
        `Unsafe local database topology: ${label} owner and runtime roles must differ`,
      )
    }
    if (
      target.owner === config.admin.user ||
      target.user === config.admin.user
    ) {
      throw new Error(
        `Unsafe local database topology: ${label} roles must not reuse the admin role`,
      )
    }
  }
}

const roleExists = async (admin: Client, role: string): Promise<boolean> => {
  const result = await admin.query<{ readonly exists: boolean }>({
    text: `
      select exists(
        select 1
        from pg_roles
        where rolname = $1
      ) as exists
    `,
    values: [role],
  })

  return result.rows[0]?.exists ?? false
}

const databaseExists = async (
  admin: Client,
  database: string,
): Promise<boolean> => {
  const result = await admin.query<{ readonly exists: boolean }>({
    text: `
      select exists(
        select 1
        from pg_database
        where datname = $1
      ) as exists
    `,
    values: [database],
  })

  return result.rows[0]?.exists ?? false
}

const revokeRoleMemberships = async (
  admin: Client,
  role: string,
): Promise<void> => {
  const grantedRoles = await admin.query<{ readonly role: string }>({
    text: `
      select granted_role.rolname as role
      from pg_auth_members membership
      join pg_roles granted_role on granted_role.oid = membership.roleid
      join pg_roles member_role on member_role.oid = membership.member
      where member_role.rolname = $1
    `,
    values: [role],
  })
  const memberRoles = await admin.query<{ readonly role: string }>({
    text: `
      select member_role.rolname as role
      from pg_auth_members membership
      join pg_roles granted_role on granted_role.oid = membership.roleid
      join pg_roles member_role on member_role.oid = membership.member
      where granted_role.rolname = $1
    `,
    values: [role],
  })

  for (const grantedRole of grantedRoles.rows) {
    await admin.query(
      `revoke ${escapeIdentifier(grantedRole.role)} from ${escapeIdentifier(role)}`,
    )
  }
  for (const memberRole of memberRoles.rows) {
    await admin.query(
      `revoke ${escapeIdentifier(role)} from ${escapeIdentifier(memberRole.role)}`,
    )
  }
}

const revokeUnexpectedLogtoRoleMemberships = async (
  admin: Client,
  config: LocalDatabaseConfig,
): Promise<void> => {
  const allowedRolePrefix = `logto_tenant_${config.logto.database}`
  const grantedRoles = await admin.query<{ readonly role: string }>({
    text: `
      select granted_role.rolname as role
      from pg_auth_members membership
      join pg_roles granted_role on granted_role.oid = membership.roleid
      join pg_roles member_role on member_role.oid = membership.member
      where member_role.rolname = $1
    `,
    values: [config.logto.user],
  })
  const memberRoles = await admin.query<{ readonly role: string }>({
    text: `
      select member_role.rolname as role
      from pg_auth_members membership
      join pg_roles granted_role on granted_role.oid = membership.roleid
      join pg_roles member_role on member_role.oid = membership.member
      where granted_role.rolname = $1
    `,
    values: [config.logto.user],
  })

  for (const grantedRole of grantedRoles.rows) {
    if (!grantedRole.role.startsWith(allowedRolePrefix)) {
      await admin.query(
        `revoke ${escapeIdentifier(grantedRole.role)} from ${escapeIdentifier(config.logto.user)}`,
      )
    }
  }
  for (const memberRole of memberRoles.rows) {
    await admin.query(
      `revoke ${escapeIdentifier(config.logto.user)} from ${escapeIdentifier(memberRole.role)}`,
    )
  }
}

const isSuperuserAdmin = async (admin: Client): Promise<boolean> => {
  const result = await admin.query<{ readonly superuser: boolean }>(
    'select rolsuper as superuser from pg_roles where rolname = current_user',
  )

  return result.rows[0]?.superuser ?? false
}

/*
 * `SUPERUSER`, `REPLICATION` and `BYPASSRLS` may only be written by a
 * superuser — PostgreSQL rejects even `ALTER ROLE … NOSUPERUSER` from a
 * CREATEROLE administrator. A managed cluster never hands out superuser, so
 * spelling the three out unconditionally would make the fleet unprovisionable
 * anywhere but a cluster we own. They are omitted there and asserted instead:
 * an administrator that cannot grant an attribute cannot have granted it, and
 * `assertUnprivilegedRole` proves that rather than assuming it.
 */
const privilegedRoleAttributes = ' nosuperuser noreplication nobypassrls'

const assertUnprivilegedRole = async (
  admin: Client,
  role: string,
): Promise<void> => {
  const result = await admin.query<{ readonly attribute: string }>({
    text: `
      select unnest(array_remove(array[
        case when rolsuper then 'SUPERUSER' end,
        case when rolreplication then 'REPLICATION' end,
        case when rolbypassrls then 'BYPASSRLS' end,
        case when rolcreatedb then 'CREATEDB' end,
        case when rolcreaterole then 'CREATEROLE' end
      ], null)) as attribute
      from pg_roles
      where rolname = $1
    `,
    values: [role],
  })

  if (result.rows.length > 0) {
    throw new Error(
      `Unsafe database topology: role "${role}" holds ${result.rows
        .map((row) => row.attribute)
        .join(', ')}`,
    )
  }
}

const ensureOwnerRole = async (
  admin: Client,
  owner: string,
  superuserAdmin: boolean,
): Promise<void> => {
  assertSafeIdentifier(owner)

  const attributes = `nologin noinherit nocreatedb nocreaterole${
    superuserAdmin ? privilegedRoleAttributes : ''
  }`
  const verb = (await roleExists(admin, owner)) ? 'alter' : 'create'

  await admin.query(
    `${verb} role ${escapeIdentifier(owner)} with ${attributes}`,
  )
  await assertUnprivilegedRole(admin, owner)
}

const ensureConstrainedLoginRole = async (
  admin: Client,
  role: string,
  password: string,
  superuserAdmin: boolean,
): Promise<void> => {
  assertSafeIdentifier(role)

  const attributes = `login password ${escapeLiteral(password)} noinherit nocreatedb nocreaterole${
    superuserAdmin ? privilegedRoleAttributes : ''
  } connection limit 20`
  const verb = (await roleExists(admin, role)) ? 'alter' : 'create'

  await admin.query(`${verb} role ${escapeIdentifier(role)} with ${attributes}`)
  await assertUnprivilegedRole(admin, role)
}

/*
 * Since PostgreSQL 16 a CREATEROLE administrator is granted the roles it
 * creates with `SET FALSE` and `INHERIT FALSE`, so it may administer them but
 * neither become them nor act with their rights. Provisioning needs both:
 * `CREATE DATABASE … OWNER role` checks that the creator can become the role,
 * and `ALTER DATABASE … OWNER TO` checks ownership, which follows inherited
 * privileges only. Superusers bypass both checks, so this membership is added
 * only where it is the difference between a provisioned fleet and a failure —
 * and it grants the administrator nothing that CREATEROLE did not already let
 * it take for itself.
 */
const ensureOwnershipReach = async (
  admin: Client,
  role: string,
): Promise<void> => {
  assertSafeIdentifier(role)
  await admin.query(
    `grant ${escapeIdentifier(role)} to current_user with inherit true, set true`,
  )
}

const ensureDatabase = async (
  admin: Client,
  target: ProductDatabaseTarget,
  deniedLoginRoles: readonly string[],
): Promise<void> => {
  assertSafeIdentifier(target.database)
  assertSafeIdentifier(target.owner)
  assertSafeIdentifier(target.user)

  if (!(await databaseExists(admin, target.database))) {
    await admin.query(
      `create database ${escapeIdentifier(target.database)} owner ${escapeIdentifier(target.owner)} template template0`,
    )
  }

  await admin.query(
    `alter database ${escapeIdentifier(target.database)} owner to ${escapeIdentifier(target.owner)}`,
  )
  await admin.query(
    `revoke all on database ${escapeIdentifier(target.database)} from public`,
  )
  for (const deniedRole of deniedLoginRoles) {
    await admin.query(
      `revoke all on database ${escapeIdentifier(target.database)} from ${escapeIdentifier(deniedRole)}`,
    )
  }
  await admin.query(
    `grant connect on database ${escapeIdentifier(target.database)} to ${escapeIdentifier(target.user)}`,
  )
}

const ensureLogtoDatabase = async (
  admin: Client,
  target: LogtoDatabaseTarget,
  productRuntimeRoles: readonly string[],
): Promise<void> => {
  assertSafeIdentifier(target.database)
  assertSafeIdentifier(target.user)

  if (!(await databaseExists(admin, target.database))) {
    await admin.query(
      `create database ${escapeIdentifier(target.database)} owner ${escapeIdentifier(target.user)} template template0`,
    )
  }

  await admin.query(
    `alter database ${escapeIdentifier(target.database)} owner to ${escapeIdentifier(target.user)}`,
  )
  await admin.query(
    `revoke all on database ${escapeIdentifier(target.database)} from public`,
  )
  for (const runtimeRole of productRuntimeRoles) {
    await admin.query(
      `revoke all on database ${escapeIdentifier(target.database)} from ${escapeIdentifier(runtimeRole)}`,
    )
  }
  await admin.query(
    `grant connect, create, temporary on database ${escapeIdentifier(target.database)} to ${escapeIdentifier(target.user)}`,
  )
}

const connectDatabaseAdmin = async (
  config: LocalDatabaseConfig,
  database: string,
): Promise<Client> => {
  const databaseAdmin = new Client({
    connectionString: buildDatabaseUrl(config, {
      ...config.admin,
      database,
    }),
    application_name: 'dosvit-local-provisioner',
    connectionTimeoutMillis: 5_000,
  })
  await databaseAdmin.connect()
  return databaseAdmin
}

const restrictProductPublicSchema = async (
  config: LocalDatabaseConfig,
  target: ProductDatabaseTarget,
  deniedLoginRoles: readonly string[],
): Promise<void> => {
  const databaseAdmin = await connectDatabaseAdmin(config, target.database)

  try {
    await databaseAdmin.query(
      `alter schema public owner to ${escapeIdentifier(target.owner)}`,
    )
    await databaseAdmin.query('revoke all on schema public from public')
    await databaseAdmin.query(
      `revoke all on schema public from ${escapeIdentifier(target.user)}`,
    )
    await databaseAdmin.query(
      `grant usage on schema public to ${escapeIdentifier(target.user)}`,
    )
    for (const deniedRole of deniedLoginRoles) {
      if (deniedRole !== target.user) {
        await databaseAdmin.query(
          `revoke all on schema public from ${escapeIdentifier(deniedRole)}`,
        )
      }
    }
  } finally {
    await databaseAdmin.end()
  }
}

const restrictLogtoPublicSchema = async (
  config: LocalDatabaseConfig,
  target: LogtoDatabaseTarget,
  productRuntimeRoles: readonly string[],
): Promise<void> => {
  const databaseAdmin = await connectDatabaseAdmin(config, target.database)

  try {
    await databaseAdmin.query(
      `alter schema public owner to ${escapeIdentifier(target.user)}`,
    )
    await databaseAdmin.query('revoke all on schema public from public')
    for (const runtimeRole of productRuntimeRoles) {
      await databaseAdmin.query(
        `revoke all on schema public from ${escapeIdentifier(runtimeRole)}`,
      )
    }
  } finally {
    await databaseAdmin.end()
  }
}

export const provisionLocalDatabases = async (
  config: LocalDatabaseConfig,
): Promise<void> => {
  assertSafeLocalDatabaseTopology(config)

  const adminConfig = {
    connectionString: buildDatabaseUrl(config, config.admin),
    application_name: 'dosvit-local-provisioner',
    connectionTimeoutMillis: 5_000,
  } satisfies ClientConfig
  const admin = new Client(adminConfig)
  await admin.connect()

  try {
    await admin.query("set statement_timeout = '30s'")
    await admin.query({
      text: 'select pg_advisory_lock($1::integer, hashtext($2))',
      values: [provisioningLockNamespace, 'dosvit:local-database-provisioning'],
    })
    await admin.query('set statement_timeout = 0')

    const productTargets = [config.platform, ...config.testTenants] as const
    const productRuntimeRoles = productTargets.map((target) => target.user)
    const allLoginRoles = [...productRuntimeRoles, config.logto.user]
    const superuserAdmin = await isSuperuserAdmin(admin)

    for (const target of productTargets) {
      await ensureOwnerRole(admin, target.owner, superuserAdmin)
      await ensureConstrainedLoginRole(
        admin,
        target.user,
        target.password,
        superuserAdmin,
      )
      await revokeRoleMemberships(admin, target.owner)
      await revokeRoleMemberships(admin, target.user)
    }
    await ensureConstrainedLoginRole(
      admin,
      config.logto.user,
      config.logto.password,
      superuserAdmin,
    )
    await revokeUnexpectedLogtoRoleMemberships(admin, config)

    /*
     * After the revocations above, not before: `revokeRoleMemberships` strips
     * every membership these roles hold in either direction, which would
     * otherwise take this grant with it.
     */
    if (!superuserAdmin) {
      for (const target of productTargets) {
        await ensureOwnershipReach(admin, target.owner)
      }
      await ensureOwnershipReach(admin, config.logto.user)
    }

    for (const target of productTargets) {
      await ensureDatabase(admin, target, allLoginRoles)
      if (config.installationId) {
        await admin.query(
          `comment on database ${escapeIdentifier(target.database)} is ${escapeLiteral(localDatabaseInstallationMarker(config.installationId))}`,
        )
      }
      await restrictProductPublicSchema(config, target, allLoginRoles)
    }
    await ensureLogtoDatabase(admin, config.logto, productRuntimeRoles)
    await restrictLogtoPublicSchema(config, config.logto, productRuntimeRoles)
  } finally {
    await admin.end()
  }
}
