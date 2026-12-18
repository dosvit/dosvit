import {
  createHash,
  createHmac,
  pbkdf2Sync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'

import { Client, type ClientConfig, escapeIdentifier, escapeLiteral } from 'pg'

import {
  type CanonicalJsonValue,
  checksumCanonicalJson,
} from './canonical-json'
import { provisionMunicipalityCandidateImportRoleWithClient } from './municipality-candidate-import-role'
import {
  type MunicipalityCandidateImportRoleOpenEvidence,
  maximumImportCredentialLifetimeMilliseconds,
} from './municipality-candidate-import-role-model'
import {
  assertMunicipalityDatabaseRolePrivileges,
  inspectMunicipalityDatabaseRolePrivilegesWithClient,
  type MunicipalityDatabaseRolePrivilegeEvidence,
  maximumPreviewCredentialLifetimeMilliseconds,
  maximumWritableCredentialLifetimeMilliseconds,
  municipalityDatabaseRoleBindingComments,
  municipalityDatabaseRolePolicyVersion,
} from './municipality-database-role-privileges'

const minimumCredentialLifetimeMilliseconds = 5 * 60 * 1_000
const defaultPreviewCredentialLifetimeMilliseconds = 24 * 60 * 60 * 1_000
const defaultWritableCredentialLifetimeMilliseconds = 30 * 24 * 60 * 60 * 1_000
const defaultImportCredentialLifetimeMilliseconds = 24 * 60 * 60 * 1_000
const scramIterationCount = 4_096
const postgresIdentifierPattern = /^[a-z][a-z0-9_]{0,62}$/u
const credentialReceiptPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{15,255}$/u

type ExistingRoleRow = {
  readonly role: string
  readonly bindingComment: string | null
}

type DatabaseIdentityRow = {
  readonly databaseOid: string
  readonly databaseName: string
  readonly databaseOwner: string
  readonly currentUserIsSuperuser: boolean
}

type DatabaseRow = {
  readonly databaseName: string
}

type MembershipRow = {
  readonly grantedRole: string
  readonly memberRole: string
}

type RoleConfigurationDatabaseRow = {
  readonly role: string
  readonly databaseName: string | null
}

type UserSchemaRow = { readonly schemaName: string }

type RelationRow = {
  readonly schemaName: string
  readonly relationName: string
  readonly relationKind: string
}

type SequenceRow = {
  readonly schemaName: string
  readonly sequenceName: string
}

type ColumnGrantRow = {
  readonly schemaName: string
  readonly relationName: string
  readonly columnName: string
  readonly privilege: string
}

type DefaultPrivilegeContextRow = {
  readonly creatorRole: string
  readonly schemaName: string | null
  readonly objectKind: string
}

export type MunicipalityDatabaseRoleCredentialDelivery = {
  readonly kind: 'dosvit-municipality-database-role-credentials/v1'
  readonly databaseName: string
  readonly databaseOwner: string
  readonly bindingChecksum: string
  readonly preview: {
    readonly role: string
    readonly secret: string
    readonly expiresAt: string
  }
  readonly writable: {
    readonly role: string
    readonly secret: string
    readonly expiresAt: string
  }
  readonly import?: {
    readonly role: string
    readonly secret: string
    readonly expiresAt: string
  }
}

export type MunicipalityDatabaseRoleCredentialReceipt = {
  readonly receipt: string
}

export type MunicipalityDatabaseRoleCredentialSink = {
  /** Durably stage, but do not activate, the supplied credentials. */
  readonly stage: (
    delivery: MunicipalityDatabaseRoleCredentialDelivery,
  ) =>
    | MunicipalityDatabaseRoleCredentialReceipt
    | Promise<MunicipalityDatabaseRoleCredentialReceipt>
  /** Activate a staged receipt after PostgreSQL commits. */
  readonly activate: (receipt: string) => void | Promise<void>
  /** Discard a staged receipt when PostgreSQL rolls back or commit fails. */
  readonly abort: (receipt: string) => void | Promise<void>
}

export class MunicipalityDatabaseRoleCredentialRecoveryError extends Error {
  readonly code = 'MUNICIPALITY_DATABASE_CREDENTIAL_ACTIVATION_REQUIRED'

  constructor(
    readonly credentialReceipt: string,
    readonly summaryChecksum: string,
  ) {
    super(
      'PostgreSQL committed rotated credentials, but credential activation requires recovery',
    )
    this.name = 'MunicipalityDatabaseRoleCredentialRecoveryError'
  }
}

export type MunicipalityDatabaseRoleProvisioningResult = {
  readonly policyVersion: typeof municipalityDatabaseRolePolicyVersion
  readonly databaseName: string
  readonly databaseOwner: string
  readonly previewRole: string
  readonly writableRole: string
  readonly importRole: string | null
  readonly previewRoleCreated: boolean
  readonly importRoleCreated: boolean
  readonly previewCredentialExpiresAt: string
  readonly writableCredentialExpiresAt: string
  readonly importCredentialExpiresAt: string | null
  readonly credentialReceipt: string
  readonly privilegeEvidence: MunicipalityDatabaseRolePrivilegeEvidence
  readonly importRolePrivilegeEvidence: MunicipalityCandidateImportRoleOpenEvidence | null
  readonly summaryChecksum: string
}

export type MunicipalityDatabaseRoleProvisioningOptions = {
  readonly candidateAdmin: ClientConfig
  readonly expectedDatabaseName: string
  readonly expectedDatabaseOwner: string
  readonly previewRole: string
  readonly writableRole: string
  /** Temporary executor authority; required by production fresh-target imports. */
  readonly importRole?: string
  readonly credentialSink: MunicipalityDatabaseRoleCredentialSink
  readonly previewSecret?: string
  readonly writableSecret?: string
  readonly importSecret?: string
  readonly previewCredentialExpiresAt?: Date | string
  readonly writableCredentialExpiresAt?: Date | string
  readonly importCredentialExpiresAt?: Date | string
}

const assertIdentifier = (value: string): void => {
  if (!postgresIdentifierPattern.test(value)) {
    throw new Error(
      'Municipality database role input contains an unsafe identifier',
    )
  }
}

const assertStrongSecret = (secret: string): void => {
  const byteLength = Buffer.byteLength(secret, 'utf8')
  const distinctCharacters = new Set(secret).size
  const containsControlCharacter = [...secret].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint <= 31 || codePoint === 127
  })
  if (
    byteLength < 32 ||
    byteLength > 512 ||
    distinctCharacters < 12 ||
    containsControlCharacter
  ) {
    throw new Error(
      'Municipality database role credential is not strong enough',
    )
  }
}

export const generateMunicipalityDatabaseRoleSecret = (): string => {
  for (;;) {
    const secret = randomBytes(48).toString('base64url')
    try {
      assertStrongSecret(secret)
      return secret
    } catch {
      // The retry is practically unreachable but keeps generator and validator
      // under one policy if the policy is tightened later.
    }
  }
}

const secretsAreEqual = (left: string, right: string): boolean => {
  const leftBytes = Buffer.from(left, 'utf8')
  const rightBytes = Buffer.from(right, 'utf8')
  return (
    leftBytes.length === rightBytes.length &&
    timingSafeEqual(leftBytes, rightBytes)
  )
}

const createScramVerifier = (secret: string): string => {
  const salt = randomBytes(16)
  const saltedPassword = pbkdf2Sync(
    Buffer.from(secret, 'utf8'),
    salt,
    scramIterationCount,
    32,
    'sha256',
  )
  const clientKey = createHmac('sha256', saltedPassword)
    .update('Client Key')
    .digest()
  const storedKey = createHash('sha256').update(clientKey).digest()
  const serverKey = createHmac('sha256', saltedPassword)
    .update('Server Key')
    .digest()
  return `SCRAM-SHA-256$${scramIterationCount}:${salt.toString('base64')}$${storedKey.toString('base64')}:${serverKey.toString('base64')}`
}

const parseCredentialExpiry = (input: {
  readonly value: Date | string | undefined
  readonly now: number
  readonly defaultLifetimeMilliseconds: number
  readonly maximumLifetimeMilliseconds: number
}): string => {
  const date =
    input.value === undefined
      ? new Date(input.now + input.defaultLifetimeMilliseconds)
      : input.value instanceof Date
        ? input.value
        : new Date(input.value)
  const timestamp = date.getTime()
  if (
    !Number.isFinite(timestamp) ||
    timestamp - input.now < minimumCredentialLifetimeMilliseconds ||
    timestamp - input.now > input.maximumLifetimeMilliseconds
  ) {
    throw new Error('Municipality database role credential validity is unsafe')
  }
  return date.toISOString()
}

const inspectDatabaseIdentity = async (
  client: Client,
): Promise<DatabaseIdentityRow> => {
  const result = await client.query<DatabaseIdentityRow>(`
    select
      database.oid::text as "databaseOid",
      database.datname as "databaseName",
      owner.rolname as "databaseOwner",
      session_role.rolsuper as "currentUserIsSuperuser"
    from pg_database database
    join pg_roles owner on owner.oid = database.datdba
    join pg_roles session_role on session_role.rolname = current_user
    where database.datname = current_database()
  `)
  const identity = result.rows[0]
  if (!identity) throw new Error('Candidate database identity is absent')
  return identity
}

const inspectExistingRoles = async (
  client: Client,
  roles: readonly string[],
): Promise<readonly ExistingRoleRow[]> => {
  const result = await client.query<ExistingRoleRow>({
    text: `
      select role.rolname as role,
        shobj_description(role.oid, 'pg_authid') as "bindingComment"
      from pg_roles role
      where role.rolname = any($1::text[])
      order by role.rolname
    `,
    values: [[...roles]],
  })
  return result.rows
}

const assertNoRoleOwnershipOrCrossDatabaseUse = async (
  client: Client,
  input: {
    readonly databaseOid: string
    readonly databaseName: string
    readonly databaseOwner: string
    readonly runtimeRoles: readonly string[]
  },
): Promise<void> => {
  const inspectedRoles = [input.databaseOwner, ...input.runtimeRoles]
  const ownership = await client.query<{ readonly count: string }>({
    text: `
      select count(*)::text as count
      from pg_shdepend dependency
      join pg_roles role on role.oid = dependency.refobjid
      where dependency.refclassid = 'pg_authid'::regclass
        and dependency.deptype = 'o'
        and (
          (
            role.rolname = any($1::text[])
            and role.rolname <> $2
          )
          or (
            role.rolname = $2
            and not (
              dependency.dbid = $3::oid
              or (
                dependency.dbid = 0
                and dependency.classid = 'pg_database'::regclass
                and dependency.objid = $3::oid
              )
            )
          )
        )
    `,
    values: [inspectedRoles, input.databaseOwner, input.databaseOid],
  })
  const dependencies = await client.query<{ readonly count: string }>({
    text: `
      select count(*)::text as count
      from pg_shdepend dependency
      join pg_roles role on role.oid = dependency.refobjid
      left join pg_database local_database on local_database.oid = dependency.dbid
      left join pg_database shared_database
        on dependency.classid = 'pg_database'::regclass
        and shared_database.oid = dependency.objid
      where dependency.refclassid = 'pg_authid'::regclass
        and role.rolname = any($1::text[])
        and dependency.deptype in ('o', 'a')
        and (
          (
            dependency.deptype = 'o'
            and role.rolname = any($3::text[])
          )
          or not (
            local_database.datname = $2
            or (
              dependency.dbid = 0
              and shared_database.datname = $2
            )
            or (
              dependency.dbid = 0
              and dependency.classid in (
                'pg_authid'::regclass,
                'pg_auth_members'::regclass
              )
            )
          )
        )
    `,
    values: [inspectedRoles, input.databaseName, [...input.runtimeRoles]],
  })
  const otherDatabaseConfiguration = await client.query<{
    readonly count: string
  }>({
    text: `
      select count(*)::text as count
      from pg_db_role_setting configuration
      join pg_roles role on role.oid = configuration.setrole
      where role.rolname = any($1::text[])
        and configuration.setdatabase <> 0
        and configuration.setdatabase <> $2::oid
    `,
    values: [inspectedRoles, input.databaseOid],
  })
  if (
    ownership.rows[0]?.count !== '0' ||
    dependencies.rows[0]?.count !== '0' ||
    otherDatabaseConfiguration.rows[0]?.count !== '0'
  ) {
    throw new Error(
      'Municipality database role is owned by or bound to another database',
    )
  }
}

const removeMemberships = async (
  client: Client,
  roles: readonly string[],
): Promise<void> => {
  const result = await client.query<MembershipRow>({
    text: `
      select granted.rolname as "grantedRole",
        member.rolname as "memberRole"
      from pg_auth_members membership
      join pg_roles granted on granted.oid = membership.roleid
      join pg_roles member on member.oid = membership.member
      where granted.rolname = any($1::text[])
        or member.rolname = any($1::text[])
      order by granted.rolname, member.rolname
    `,
    values: [[...roles]],
  })
  for (const membership of result.rows) {
    await client.query(
      `revoke ${escapeIdentifier(membership.grantedRole)} from ${escapeIdentifier(membership.memberRole)}`,
    )
  }
}

const resetAndApplyRoleConfigurations = async (
  client: Client,
  input: {
    readonly databaseName: string
    readonly roles: readonly string[]
    readonly runtimeRoles: readonly string[]
  },
): Promise<void> => {
  const configuredDatabases = await client.query<RoleConfigurationDatabaseRow>({
    text: `
      select distinct role.rolname as role,
        database.datname as "databaseName"
      from pg_db_role_setting configuration
      join pg_roles role on role.oid = configuration.setrole
      left join pg_database database on database.oid = configuration.setdatabase
      where role.rolname = any($1::text[])
      order by role.rolname, database.datname nulls first
    `,
    values: [[...input.roles]],
  })
  for (const role of input.roles) {
    await client.query(`alter role ${escapeIdentifier(role)} reset all`)
  }
  for (const configuration of configuredDatabases.rows) {
    if (configuration.databaseName === null) continue
    await client.query(
      `alter role ${escapeIdentifier(configuration.role)} in database ${escapeIdentifier(configuration.databaseName)} reset all`,
    )
  }
  for (const role of input.runtimeRoles) {
    const roleName = escapeIdentifier(role)
    const databaseName = escapeIdentifier(input.databaseName)
    await client.query(
      `alter role ${roleName} in database ${databaseName} set search_path to pg_catalog, public`,
    )
    await client.query(
      `alter role ${roleName} in database ${databaseName} set statement_timeout to '30s'`,
    )
    await client.query(
      `alter role ${roleName} in database ${databaseName} set lock_timeout to '5s'`,
    )
    await client.query(
      `alter role ${roleName} in database ${databaseName} set idle_in_transaction_session_timeout to '30s'`,
    )
  }
}

const restrictDatabaseConnections = async (
  client: Client,
  input: {
    readonly databaseName: string
    readonly previewRole: string
    readonly writableRole: string
  },
): Promise<void> => {
  const unsafePublicBaseline = await client.query<{
    readonly databaseName: string
  }>({
    text: `
      select distinct database.datname as "databaseName"
      from pg_database database
      cross join lateral aclexplode(
        coalesce(database.datacl, acldefault('d', database.datdba))
      ) privilege
      where database.datallowconn and not database.datistemplate
        and database.datname <> $1
        and privilege.grantee = 0
        and privilege.privilege_type = 'CONNECT'
      order by database.datname
    `,
    values: [input.databaseName],
  })
  if (unsafePublicBaseline.rows.length > 0) {
    throw new Error(
      'PostgreSQL cluster PUBLIC CONNECT baseline is not isolated',
    )
  }
  const databases = await client.query<DatabaseRow>(`
    select datname as "databaseName"
    from pg_database
    where datallowconn
    order by datname
  `)
  const runtimeRoles = `${escapeIdentifier(input.previewRole)}, ${escapeIdentifier(input.writableRole)}`
  for (const database of databases.rows) {
    const databaseName = escapeIdentifier(database.databaseName)
    await client.query(
      `revoke all privileges on database ${databaseName} from ${runtimeRoles}`,
    )
  }
  const databaseName = escapeIdentifier(input.databaseName)
  await client.query(
    `revoke all privileges on database ${databaseName} from public`,
  )
  await client.query(
    `grant connect on database ${databaseName} to ${runtimeRoles}`,
  )
}

const inspectUserSchemas = async (
  client: Client,
): Promise<readonly UserSchemaRow[]> => {
  const result = await client.query<UserSchemaRow>(`
    select nspname as "schemaName"
    from pg_namespace
    where nspname <> 'information_schema' and nspname !~ '^pg_'
    order by nspname
  `)
  if (!result.rows.some(({ schemaName }) => schemaName === 'public')) {
    throw new Error('Candidate public schema is absent')
  }
  return result.rows
}

const inspectRelations = async (
  client: Client,
): Promise<readonly RelationRow[]> => {
  const result = await client.query<RelationRow>(`
    select n.nspname as "schemaName", relation.relname as "relationName",
      relation.relkind::text as "relationKind"
    from pg_class relation
    join pg_namespace n on n.oid = relation.relnamespace
    where n.nspname <> 'information_schema' and n.nspname !~ '^pg_'
      and relation.relkind in ('r', 'p', 'v', 'm', 'f')
    order by n.nspname, relation.relname, relation.relkind
  `)
  return result.rows
}

const inspectSequences = async (
  client: Client,
): Promise<readonly SequenceRow[]> => {
  const result = await client.query<SequenceRow>(`
    select n.nspname as "schemaName", sequence.relname as "sequenceName"
    from pg_class sequence
    join pg_namespace n on n.oid = sequence.relnamespace
    where n.nspname <> 'information_schema' and n.nspname !~ '^pg_'
      and sequence.relkind = 'S'
    order by n.nspname, sequence.relname
  `)
  return result.rows
}

const revokeColumnPrivileges = async (
  client: Client,
  runtimeRoles: readonly string[],
): Promise<void> => {
  const grants = await client.query<ColumnGrantRow>({
    text: `
      select distinct n.nspname as "schemaName",
        relation.relname as "relationName",
        attribute.attname as "columnName",
        privilege.privilege_type as privilege
      from pg_attribute attribute
      join pg_class relation on relation.oid = attribute.attrelid
      join pg_namespace n on n.oid = relation.relnamespace
      cross join lateral aclexplode(attribute.attacl) privilege
      where n.nspname <> 'information_schema' and n.nspname !~ '^pg_'
        and relation.relkind in ('r', 'p', 'v', 'm', 'f')
        and attribute.attnum > 0 and not attribute.attisdropped
        and (
          privilege.grantee = 0
          or pg_get_userbyid(privilege.grantee) = any($1::text[])
        )
      order by n.nspname, relation.relname, attribute.attname,
        privilege.privilege_type
    `,
    values: [[...runtimeRoles]],
  })
  const grantees = `public, ${runtimeRoles.map(escapeIdentifier).join(', ')}`
  for (const grant of grants.rows) {
    await client.query(
      `revoke ${grant.privilege} (${escapeIdentifier(grant.columnName)}) on table ${escapeIdentifier(grant.schemaName)}.${escapeIdentifier(grant.relationName)} from ${grantees}`,
    )
  }
}

const reconcileObjectPrivileges = async (
  client: Client,
  input: {
    readonly previewRole: string
    readonly writableRole: string
  },
): Promise<void> => {
  const runtimeRoles = [input.previewRole, input.writableRole] as const
  const schemas = await inspectUserSchemas(client)
  const relations = await inspectRelations(client)
  const sequences = await inspectSequences(client)
  const grantees = `public, ${runtimeRoles.map(escapeIdentifier).join(', ')}`
  for (const { schemaName } of schemas) {
    const schema = escapeIdentifier(schemaName)
    await client.query(
      `revoke all privileges on schema ${schema} from ${grantees}`,
    )
    await client.query(
      `revoke all privileges on all tables in schema ${schema} from ${grantees}`,
    )
    await client.query(
      `revoke all privileges on all sequences in schema ${schema} from ${grantees}`,
    )
    await client.query(
      `revoke all privileges on all routines in schema ${schema} from ${grantees}`,
    )
  }
  await revokeColumnPrivileges(client, runtimeRoles)
  await client.query(
    `grant usage on schema public to ${escapeIdentifier(input.previewRole)}, ${escapeIdentifier(input.writableRole)}`,
  )
  for (const relation of relations) {
    if (relation.schemaName !== 'public') continue
    const qualifiedName = `${escapeIdentifier(relation.schemaName)}.${escapeIdentifier(relation.relationName)}`
    await client.query(
      `grant select on table ${qualifiedName} to ${escapeIdentifier(input.previewRole)}, ${escapeIdentifier(input.writableRole)}`,
    )
    if (relation.relationKind === 'r' || relation.relationKind === 'p') {
      await client.query(
        `grant insert, update, delete on table ${qualifiedName} to ${escapeIdentifier(input.writableRole)}`,
      )
    }
  }
  for (const sequence of sequences) {
    if (sequence.schemaName !== 'public') continue
    await client.query(
      `grant usage on sequence ${escapeIdentifier(sequence.schemaName)}.${escapeIdentifier(sequence.sequenceName)} to ${escapeIdentifier(input.writableRole)}`,
    )
  }
}

const defaultPrivilegeObjectType = (objectKind: string): string => {
  switch (objectKind) {
    case 'r':
      return 'tables'
    case 'S':
      return 'sequences'
    case 'f':
      return 'functions'
    case 'T':
      return 'types'
    case 'n':
      return 'schemas'
    default:
      throw new Error('Candidate default privilege object kind is unsupported')
  }
}

const reconcileDefaultPrivileges = async (
  client: Client,
  input: {
    readonly databaseOwner: string
    readonly previewRole: string
    readonly writableRole: string
  },
): Promise<void> => {
  const contexts = await client.query<DefaultPrivilegeContextRow>({
    text: `
      select distinct creator.rolname as "creatorRole",
        namespace.nspname as "schemaName",
        defaults.defaclobjtype::text as "objectKind"
      from pg_default_acl defaults
      join pg_roles creator on creator.oid = defaults.defaclrole
      left join pg_namespace namespace on namespace.oid = defaults.defaclnamespace
      cross join lateral aclexplode(defaults.defaclacl) privilege
      where creator.rolname = $1
        or privilege.grantee = 0
        or pg_get_userbyid(privilege.grantee) = any($2::text[])
      order by "creatorRole", "schemaName" nulls first, "objectKind"
    `,
    values: [input.databaseOwner, [input.previewRole, input.writableRole]],
  })
  const grantees = `public, ${escapeIdentifier(input.previewRole)}, ${escapeIdentifier(input.writableRole)}`
  for (const context of contexts.rows) {
    const schemaClause = context.schemaName
      ? ` in schema ${escapeIdentifier(context.schemaName)}`
      : ''
    await client.query(
      `alter default privileges for role ${escapeIdentifier(context.creatorRole)}${schemaClause} revoke all privileges on ${defaultPrivilegeObjectType(context.objectKind)} from ${grantees}`,
    )
  }

  const owner = escapeIdentifier(input.databaseOwner)
  const preview = escapeIdentifier(input.previewRole)
  const writable = escapeIdentifier(input.writableRole)
  await client.query(
    `alter default privileges for role ${owner} in schema public revoke all privileges on tables from ${grantees}`,
  )
  await client.query(
    `alter default privileges for role ${owner} in schema public grant select on tables to ${preview}`,
  )
  await client.query(
    `alter default privileges for role ${owner} in schema public grant select, insert, update, delete on tables to ${writable}`,
  )
  await client.query(
    `alter default privileges for role ${owner} in schema public revoke all privileges on sequences from ${grantees}`,
  )
  await client.query(
    `alter default privileges for role ${owner} in schema public grant usage on sequences to ${writable}`,
  )
  await client.query(
    `alter default privileges for role ${owner} revoke all privileges on functions from ${grantees}`,
  )
  await client.query(
    `alter default privileges for role ${owner} revoke all privileges on schemas from ${grantees}`,
  )
}

const assertNoSecurityDefinerRoutines = async (
  client: Client,
): Promise<void> => {
  const result = await client.query<{ readonly count: string }>(`
    select count(*)::text as count
    from pg_proc routine
    join pg_namespace namespace on namespace.oid = routine.pronamespace
    where namespace.nspname <> 'information_schema'
      and namespace.nspname !~ '^pg_'
      and routine.prosecdef
  `)
  if (result.rows[0]?.count !== '0') {
    throw new Error('Candidate database contains a SECURITY DEFINER routine')
  }
}

const alterRoleCredential = async (
  client: Client,
  input: {
    readonly role: string
    readonly verifier: string
    readonly expiresAt: string
    readonly create: boolean
  },
): Promise<void> => {
  const action = input.create ? 'create role' : 'alter role'
  try {
    await client.query(
      `${action} ${escapeIdentifier(input.role)} with login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 20 password ${escapeLiteral(input.verifier)} valid until ${escapeLiteral(input.expiresAt)}`,
    )
  } catch {
    // PostgreSQL's verifier is an authentication equivalent and must not be
    // retained in a propagated driver's query/error object.
    throw new Error('Municipality database role credential rotation failed')
  }
}

/**
 * Creates or rotates the isolated preview role, rotates the existing writable
 * role, and reconciles the complete candidate-database privilege boundary.
 * Plaintext credentials are delivered only to `credentialSink`; the returned
 * evidence and checksums contain role names, expiry instants, and ACL state.
 */
export const provisionMunicipalityDatabaseRoles = async (
  options: MunicipalityDatabaseRoleProvisioningOptions,
): Promise<MunicipalityDatabaseRoleProvisioningResult> => {
  if (
    !options.importRole &&
    (options.importSecret !== undefined ||
      options.importCredentialExpiresAt !== undefined)
  ) {
    throw new Error('Municipality import credential requires an import role')
  }
  for (const value of [
    options.expectedDatabaseName,
    options.expectedDatabaseOwner,
    options.previewRole,
    options.writableRole,
    ...(options.importRole ? [options.importRole] : []),
  ]) {
    assertIdentifier(value)
  }
  if (
    new Set([
      options.expectedDatabaseOwner,
      options.previewRole,
      options.writableRole,
      ...(options.importRole ? [options.importRole] : []),
    ]).size !== (options.importRole ? 4 : 3)
  ) {
    throw new Error('Municipality database roles must be distinct')
  }

  const previewSecret =
    options.previewSecret ?? generateMunicipalityDatabaseRoleSecret()
  const writableSecret =
    options.writableSecret ?? generateMunicipalityDatabaseRoleSecret()
  const importSecret = options.importRole
    ? (options.importSecret ?? generateMunicipalityDatabaseRoleSecret())
    : null
  assertStrongSecret(previewSecret)
  assertStrongSecret(writableSecret)
  if (importSecret) assertStrongSecret(importSecret)
  if (
    secretsAreEqual(previewSecret, writableSecret) ||
    (importSecret !== null &&
      (secretsAreEqual(previewSecret, importSecret) ||
        secretsAreEqual(writableSecret, importSecret)))
  ) {
    throw new Error('Municipality database role credentials must be distinct')
  }

  const now = Date.now()
  const previewCredentialExpiresAt = parseCredentialExpiry({
    value: options.previewCredentialExpiresAt,
    now,
    defaultLifetimeMilliseconds: defaultPreviewCredentialLifetimeMilliseconds,
    maximumLifetimeMilliseconds: maximumPreviewCredentialLifetimeMilliseconds,
  })
  const writableCredentialExpiresAt = parseCredentialExpiry({
    value: options.writableCredentialExpiresAt,
    now,
    defaultLifetimeMilliseconds: defaultWritableCredentialLifetimeMilliseconds,
    maximumLifetimeMilliseconds: maximumWritableCredentialLifetimeMilliseconds,
  })
  const importCredentialExpiresAt = options.importRole
    ? parseCredentialExpiry({
        value: options.importCredentialExpiresAt,
        now,
        defaultLifetimeMilliseconds:
          defaultImportCredentialLifetimeMilliseconds,
        maximumLifetimeMilliseconds:
          maximumImportCredentialLifetimeMilliseconds,
      })
    : null
  const previewVerifier = createScramVerifier(previewSecret)
  const writableVerifier = createScramVerifier(writableSecret)
  const importVerifier = importSecret ? createScramVerifier(importSecret) : null
  const client = new Client({
    ...options.candidateAdmin,
    application_name: 'dosvit-municipality-database-role-provisioning',
    connectionTimeoutMillis:
      options.candidateAdmin.connectionTimeoutMillis ?? 5_000,
  })
  client.on('error', () => undefined)
  await client.connect()
  try {
    await client.query('begin')
    let credentialReceipt: string | null = null
    let postgresCommitted = false
    try {
      const identity = await inspectDatabaseIdentity(client)
      if (
        identity.databaseName !== options.expectedDatabaseName ||
        identity.databaseOwner !== options.expectedDatabaseOwner
      ) {
        throw new Error('Candidate database identity or owner does not match')
      }
      if (!identity.currentUserIsSuperuser) {
        throw new Error(
          'Candidate database role provisioning requires cluster admin',
        )
      }
      await client.query({
        text: `select pg_advisory_xact_lock(hashtextextended($1, 0))`,
        values: [
          `${municipalityDatabaseRolePolicyVersion}:${identity.databaseName}`,
        ],
      })
      await assertNoSecurityDefinerRoutines(client)

      const comments = municipalityDatabaseRoleBindingComments({
        databaseName: identity.databaseName,
        databaseOwner: identity.databaseOwner,
        previewRole: options.previewRole,
        writableRole: options.writableRole,
      })
      const existingRoles = await inspectExistingRoles(client, [
        identity.databaseOwner,
        options.previewRole,
        options.writableRole,
        ...(options.importRole ? [options.importRole] : []),
      ])
      const owner = existingRoles.find(
        ({ role }) => role === identity.databaseOwner,
      )
      if (!owner) {
        throw new Error('Candidate database owner role is absent')
      }
      if (
        owner.bindingComment !== null &&
        owner.bindingComment !== comments.owner
      ) {
        throw new Error(
          'Candidate database owner collides with another binding',
        )
      }
      const writable = existingRoles.find(
        ({ role }) => role === options.writableRole,
      )
      if (!writable) {
        throw new Error('Candidate writable role must already exist')
      }
      if (
        writable.bindingComment !== null &&
        writable.bindingComment !== comments.writable
      ) {
        throw new Error('Candidate writable role collides with another binding')
      }
      const preview = existingRoles.find(
        ({ role }) => role === options.previewRole,
      )
      if (preview && preview.bindingComment !== comments.preview) {
        throw new Error('Candidate preview role collides with another binding')
      }
      const importRole = options.importRole
        ? existingRoles.find(({ role }) => role === options.importRole)
        : undefined
      await assertNoRoleOwnershipOrCrossDatabaseUse(client, {
        databaseOid: identity.databaseOid,
        databaseName: identity.databaseName,
        databaseOwner: identity.databaseOwner,
        runtimeRoles: [
          options.previewRole,
          options.writableRole,
          ...(options.importRole ? [options.importRole] : []),
        ],
      })

      await client.query(
        `alter role ${escapeIdentifier(identity.databaseOwner)} with nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit -1 password null valid until 'infinity'`,
      )
      await alterRoleCredential(client, {
        role: options.previewRole,
        verifier: previewVerifier,
        expiresAt: previewCredentialExpiresAt,
        create: !preview,
      })
      await alterRoleCredential(client, {
        role: options.writableRole,
        verifier: writableVerifier,
        expiresAt: writableCredentialExpiresAt,
        create: false,
      })
      await client.query(
        `comment on role ${escapeIdentifier(identity.databaseOwner)} is ${escapeLiteral(comments.owner)}`,
      )
      await client.query(
        `comment on role ${escapeIdentifier(options.previewRole)} is ${escapeLiteral(comments.preview)}`,
      )
      await client.query(
        `comment on role ${escapeIdentifier(options.writableRole)} is ${escapeLiteral(comments.writable)}`,
      )

      const allRoles = [
        identity.databaseOwner,
        options.previewRole,
        options.writableRole,
      ] as const
      await removeMemberships(client, allRoles)
      await resetAndApplyRoleConfigurations(client, {
        databaseName: identity.databaseName,
        roles: allRoles,
        runtimeRoles: [options.previewRole, options.writableRole],
      })
      await restrictDatabaseConnections(client, {
        databaseName: identity.databaseName,
        previewRole: options.previewRole,
        writableRole: options.writableRole,
      })
      await reconcileObjectPrivileges(client, {
        previewRole: options.previewRole,
        writableRole: options.writableRole,
      })
      await reconcileDefaultPrivileges(client, {
        databaseOwner: identity.databaseOwner,
        previewRole: options.previewRole,
        writableRole: options.writableRole,
      })

      const importRolePrivilegeEvidence =
        options.importRole && importVerifier && importCredentialExpiresAt
          ? await provisionMunicipalityCandidateImportRoleWithClient(client, {
              expectedDatabaseName: identity.databaseName,
              expectedDatabaseOwner: identity.databaseOwner,
              importRole: options.importRole,
              credentialExpiresAt: importCredentialExpiresAt,
              credentialVerifier: importVerifier,
            })
          : null

      const privilegeEvidence =
        await inspectMunicipalityDatabaseRolePrivilegesWithClient(client, {
          expectedDatabaseName: identity.databaseName,
          previewRole: options.previewRole,
          writableRole: options.writableRole,
        })
      assertMunicipalityDatabaseRolePrivileges(
        privilegeEvidence,
        privilegeEvidence.fingerprintChecksum,
      )
      const summary = {
        policyVersion: municipalityDatabaseRolePolicyVersion,
        databaseName: identity.databaseName,
        databaseOwner: identity.databaseOwner,
        previewRole: options.previewRole,
        writableRole: options.writableRole,
        importRole: options.importRole ?? null,
        previewCredentialExpiresAt,
        writableCredentialExpiresAt,
        importCredentialExpiresAt,
        privilegeFingerprintChecksum: privilegeEvidence.fingerprintChecksum,
        importRolePrivilegeFingerprintChecksum:
          importRolePrivilegeEvidence?.fingerprintChecksum ?? null,
      }
      const summaryChecksum = checksumCanonicalJson(
        summary as CanonicalJsonValue,
      )
      try {
        const staged = await options.credentialSink.stage({
          kind: 'dosvit-municipality-database-role-credentials/v1',
          databaseName: identity.databaseName,
          databaseOwner: identity.databaseOwner,
          bindingChecksum: summaryChecksum,
          preview: {
            role: options.previewRole,
            secret: previewSecret,
            expiresAt: previewCredentialExpiresAt,
          },
          writable: {
            role: options.writableRole,
            secret: writableSecret,
            expiresAt: writableCredentialExpiresAt,
          },
          ...(options.importRole && importSecret && importCredentialExpiresAt
            ? {
                import: {
                  role: options.importRole,
                  secret: importSecret,
                  expiresAt: importCredentialExpiresAt,
                },
              }
            : {}),
        })
        credentialReceipt = staged.receipt
        if (!credentialReceiptPattern.test(credentialReceipt)) {
          throw new Error('invalid receipt')
        }
      } catch {
        throw new Error('Municipality database role credential staging failed')
      }
      try {
        await client.query('commit')
        postgresCommitted = true
      } catch {
        if (credentialReceipt !== null) {
          await Promise.resolve(
            options.credentialSink.abort(credentialReceipt),
          ).catch(() => undefined)
          credentialReceipt = null
        }
        throw new Error('Municipality database role transaction commit failed')
      }
      try {
        await options.credentialSink.activate(credentialReceipt)
      } catch {
        throw new MunicipalityDatabaseRoleCredentialRecoveryError(
          credentialReceipt,
          summaryChecksum,
        )
      }
      return {
        ...summary,
        previewRoleCreated: !preview,
        importRoleCreated: options.importRole ? !importRole : false,
        credentialReceipt,
        privilegeEvidence,
        importRolePrivilegeEvidence,
        summaryChecksum,
      }
    } catch (error) {
      if (!postgresCommitted) {
        await client.query('rollback').catch(() => undefined)
        if (credentialReceipt !== null) {
          await Promise.resolve(
            options.credentialSink.abort(credentialReceipt),
          ).catch(() => undefined)
        }
      }
      throw error
    }
  } finally {
    await client.end()
  }
}
