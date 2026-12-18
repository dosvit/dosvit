import { Client, type ClientConfig } from 'pg'
import { z } from 'zod'

import {
  type CanonicalJsonValue,
  checksumCanonicalJson,
} from './canonical-json'

export const municipalityDatabaseRolePolicyVersion =
  'dosvit-municipality-database-role-policy/v1' as const
export const maximumPreviewCredentialLifetimeMilliseconds =
  7 * 24 * 60 * 60 * 1_000
export const maximumWritableCredentialLifetimeMilliseconds =
  90 * 24 * 60 * 60 * 1_000

export const municipalityDatabaseRuntimeRoleSettings = [
  'idle_in_transaction_session_timeout=30s',
  'lock_timeout=5s',
  'search_path=pg_catalog, public',
  'statement_timeout=30s',
] as const

const publicGrantee = 'PUBLIC'
const supportedRelationKinds = ['r', 'p', 'v', 'm', 'f'] as const

type DatabaseIdentityRow = {
  readonly databaseName: string
  readonly databaseOwner: string
}

type RoleRow = {
  readonly role: string
  readonly canLogin: boolean
  readonly inheritsPrivileges: boolean
  readonly isSuperuser: boolean
  readonly canCreateDatabase: boolean
  readonly canCreateRole: boolean
  readonly canReplicate: boolean
  readonly canBypassRls: boolean
  readonly connectionLimit: number
  readonly passwordIsNull: boolean
  readonly passwordIsScram: boolean
  readonly credentialNotExpired: boolean
  readonly credentialExpiresAt: string | null
  readonly bindingComment: string | null
}

type RoleMembershipRow = {
  readonly grantedRole: string
  readonly memberRole: string
  readonly grantorRole: string
  readonly adminOption: boolean
  readonly inheritOption: boolean
  readonly setOption: boolean
}

type RoleConfigurationRow = {
  readonly role: string
  readonly databaseName: string | null
  readonly setting: string
}

type SharedDependencyRow = {
  readonly role: string
  readonly databaseName: string | null
  readonly dependentDatabaseName: string | null
  readonly databaseOid: string
  readonly classOid: string
  readonly objectOid: string
  readonly dependencyType: string
}

type DatabaseConnectivityRow = {
  readonly databaseName: string
  readonly databaseOwner: string
  readonly allowsConnections: boolean
  readonly isTemplate: boolean
  readonly previewCanConnect: boolean
  readonly writableCanConnect: boolean
}

type SchemaRow = {
  readonly schemaName: string
  readonly owner: string
}

type RelationRow = {
  readonly schemaName: string
  readonly relationName: string
  readonly relationKind: (typeof supportedRelationKinds)[number]
  readonly owner: string
}

type SequenceRow = {
  readonly schemaName: string
  readonly sequenceName: string
  readonly owner: string
}

type RoutineRow = {
  readonly schemaName: string
  readonly routineName: string
  readonly identityArguments: string
  readonly routineKind: string
  readonly owner: string
  readonly securityDefiner: boolean
}

type DatabaseGrantRow = {
  readonly databaseName: string
  readonly grantee: string
  readonly privilege: string
  readonly grantable: boolean
}

type ObjectGrantRow = {
  readonly schemaName: string
  readonly objectName: string
  readonly objectKind: string
  readonly grantee: string
  readonly privilege: string
  readonly grantable: boolean
}

type ColumnGrantRow = ObjectGrantRow & {
  readonly columnName: string
}

type DefaultGrantRow = {
  readonly creatorRole: string
  readonly schemaName: string | null
  readonly objectKind: string
  readonly grantee: string
  readonly privilege: string
  readonly grantable: boolean
}

type EffectiveTablePrivilegeRow = {
  readonly schemaName: string
  readonly tableName: string
  readonly previewSelect: boolean
  readonly previewInsert: boolean
  readonly previewUpdate: boolean
  readonly previewDelete: boolean
  readonly writableSelect: boolean
  readonly writableInsert: boolean
  readonly writableUpdate: boolean
  readonly writableDelete: boolean
}

export type MunicipalityDatabaseRolePrivilegeEvidence = {
  readonly policyVersion: typeof municipalityDatabaseRolePolicyVersion
  readonly databaseName: string
  readonly databaseOwner: string
  readonly previewRole: string
  readonly writableRole: string
  readonly previewCredentialExpiresAt: string
  readonly writableCredentialExpiresAt: string
  readonly tableCount: number
  readonly previewReadableTableCount: number
  readonly previewDmlTableCount: number
  readonly writableReadableTableCount: number
  readonly writableDmlTableCount: number
  readonly roleBindingValid: boolean
  readonly unsafeRoleAttributeCount: number
  readonly roleMembershipCount: number
  readonly roleConfigurationCount: number
  readonly roleConfigurationDriftCount: number
  readonly ownedRuntimeObjectCount: number
  readonly crossDatabaseDependencyCount: number
  readonly unexpectedDatabaseConnectionCount: number
  readonly securityDefinerRoutineCount: number
  readonly databasePrivilegeDriftCount: number
  readonly schemaPrivilegeDriftCount: number
  readonly relationPrivilegeDriftCount: number
  readonly columnPrivilegeDriftCount: number
  readonly sequencePrivilegeDriftCount: number
  readonly routinePrivilegeDriftCount: number
  readonly defaultPrivilegeDriftCount: number
  readonly fingerprintChecksum: string
}

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const nonnegativeCountSchema = z.number().int().nonnegative()

/** Shared strict boundary for admission, provisioning and atomic switching. */
export const municipalityDatabaseRolePrivilegeEvidenceSchema = z
  .object({
    policyVersion: z.literal(municipalityDatabaseRolePolicyVersion),
    databaseName: z.string().min(1).max(63),
    databaseOwner: z.string().min(1).max(63),
    previewRole: z.string().min(1).max(63),
    writableRole: z.string().min(1).max(63),
    previewCredentialExpiresAt: z.string().datetime({ offset: true }),
    writableCredentialExpiresAt: z.string().datetime({ offset: true }),
    tableCount: nonnegativeCountSchema,
    previewReadableTableCount: nonnegativeCountSchema,
    previewDmlTableCount: nonnegativeCountSchema,
    writableReadableTableCount: nonnegativeCountSchema,
    writableDmlTableCount: nonnegativeCountSchema,
    roleBindingValid: z.boolean(),
    unsafeRoleAttributeCount: nonnegativeCountSchema,
    roleMembershipCount: nonnegativeCountSchema,
    roleConfigurationCount: nonnegativeCountSchema,
    roleConfigurationDriftCount: nonnegativeCountSchema,
    ownedRuntimeObjectCount: nonnegativeCountSchema,
    crossDatabaseDependencyCount: nonnegativeCountSchema,
    unexpectedDatabaseConnectionCount: nonnegativeCountSchema,
    securityDefinerRoutineCount: nonnegativeCountSchema,
    databasePrivilegeDriftCount: nonnegativeCountSchema,
    schemaPrivilegeDriftCount: nonnegativeCountSchema,
    relationPrivilegeDriftCount: nonnegativeCountSchema,
    columnPrivilegeDriftCount: nonnegativeCountSchema,
    sequencePrivilegeDriftCount: nonnegativeCountSchema,
    routinePrivilegeDriftCount: nonnegativeCountSchema,
    defaultPrivilegeDriftCount: nonnegativeCountSchema,
    fingerprintChecksum: checksumSchema,
  })
  .strict()

export type MunicipalityDatabaseRolePrivilegeInspectionOptions = {
  readonly expectedDatabaseName: string
  readonly previewRole: string
  readonly writableRole: string
}

const roleBindingComment = (input: {
  readonly roleKind: 'owner' | 'preview' | 'writable'
  readonly databaseName: string
  readonly databaseOwner: string
  readonly previewRole: string
  readonly writableRole: string
}): string =>
  `dosvit.municipality-database-role/v1:${JSON.stringify({
    databaseName: input.databaseName,
    databaseOwner: input.databaseOwner,
    previewRole: input.previewRole,
    roleKind: input.roleKind,
    writableRole: input.writableRole,
  })}`

export const municipalityDatabaseRoleBindingComments = (input: {
  readonly databaseName: string
  readonly databaseOwner: string
  readonly previewRole: string
  readonly writableRole: string
}): {
  readonly owner: string
  readonly preview: string
  readonly writable: string
} => ({
  owner: roleBindingComment({ ...input, roleKind: 'owner' }),
  preview: roleBindingComment({ ...input, roleKind: 'preview' }),
  writable: roleBindingComment({ ...input, roleKind: 'writable' }),
})

const rowKey = (value: object): string => JSON.stringify(value)

const sortRows = <Row extends object>(rows: readonly Row[]): readonly Row[] =>
  [...rows].sort((left, right) => rowKey(left).localeCompare(rowKey(right)))

const symmetricDifferenceCount = <Row extends object>(
  actual: readonly Row[],
  expected: readonly Row[],
): number => {
  const actualKeys = new Set(actual.map(rowKey))
  const expectedKeys = new Set(expected.map(rowKey))
  let count = 0
  for (const key of actualKeys) if (!expectedKeys.has(key)) count += 1
  for (const key of expectedKeys) if (!actualKeys.has(key)) count += 1
  return count
}

const userSchemaPredicate = `
  n.nspname <> 'information_schema'
  and n.nspname !~ '^pg_'
`

const inspectDatabaseIdentity = async (
  client: Client,
  expectedDatabaseName: string,
): Promise<DatabaseIdentityRow> => {
  const result = await client.query<DatabaseIdentityRow>(`
    select
      database.datname as "databaseName",
      owner.rolname as "databaseOwner"
    from pg_database database
    join pg_roles owner on owner.oid = database.datdba
    where database.datname = current_database()
  `)
  const identity = result.rows[0]
  if (!identity || identity.databaseName !== expectedDatabaseName) {
    throw new Error('Candidate role probe connected to an unexpected database')
  }
  return identity
}

const inspectRoles = async (
  client: Client,
  roles: readonly string[],
): Promise<readonly RoleRow[]> => {
  const result = await client.query<RoleRow>({
    text: `
      select
        role.rolname as role,
        role.rolcanlogin as "canLogin",
        role.rolinherit as "inheritsPrivileges",
        role.rolsuper as "isSuperuser",
        role.rolcreatedb as "canCreateDatabase",
        role.rolcreaterole as "canCreateRole",
        role.rolreplication as "canReplicate",
        role.rolbypassrls as "canBypassRls",
        role.rolconnlimit as "connectionLimit",
        auth.rolpassword is null as "passwordIsNull",
        coalesce(auth.rolpassword like 'SCRAM-SHA-256$%', false)
          as "passwordIsScram",
        role.rolvaliduntil is null or role.rolvaliduntil > statement_timestamp()
          as "credentialNotExpired",
        case
          when role.rolvaliduntil is null
            or role.rolvaliduntil = 'infinity'::timestamptz then null
          else to_char(
            role.rolvaliduntil at time zone 'UTC',
            'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
          )
        end as "credentialExpiresAt",
        shobj_description(role.oid, 'pg_authid') as "bindingComment"
      from pg_roles role
      join pg_authid auth on auth.oid = role.oid
      where role.rolname = any($1::text[])
      order by role.rolname
    `,
    values: [[...roles]],
  })
  if (result.rows.length !== roles.length) {
    throw new Error('Candidate database role inventory is incomplete')
  }
  return result.rows
}

const inspectMemberships = async (
  client: Client,
  roles: readonly string[],
): Promise<readonly RoleMembershipRow[]> => {
  const result = await client.query<RoleMembershipRow>({
    text: `
      select
        granted.rolname as "grantedRole",
        member.rolname as "memberRole",
        grantor.rolname as "grantorRole",
        membership.admin_option as "adminOption",
        membership.inherit_option as "inheritOption",
        membership.set_option as "setOption"
      from pg_auth_members membership
      join pg_roles granted on granted.oid = membership.roleid
      join pg_roles member on member.oid = membership.member
      join pg_roles grantor on grantor.oid = membership.grantor
      where granted.rolname = any($1::text[])
         or member.rolname = any($1::text[])
      order by granted.rolname, member.rolname, grantor.rolname
    `,
    values: [[...roles]],
  })
  return result.rows
}

const inspectRoleConfigurations = async (
  client: Client,
  roles: readonly string[],
): Promise<readonly RoleConfigurationRow[]> => {
  const result = await client.query<RoleConfigurationRow>({
    text: `
      select
        role.rolname as role,
        database.datname as "databaseName",
        setting
      from pg_db_role_setting configuration
      join pg_roles role on role.oid = configuration.setrole
      left join pg_database database on database.oid = configuration.setdatabase
      cross join lateral unnest(configuration.setconfig) setting
      where role.rolname = any($1::text[])
      order by role.rolname, database.datname nulls first, setting
    `,
    values: [[...roles]],
  })
  return result.rows
}

const inspectSharedDependencies = async (
  client: Client,
  runtimeRoles: readonly string[],
): Promise<readonly SharedDependencyRow[]> => {
  const result = await client.query<SharedDependencyRow>({
    text: `
      select
        role.rolname as role,
        database.datname as "databaseName",
        dependent_database.datname as "dependentDatabaseName",
        dependency.dbid::text as "databaseOid",
        dependency.classid::text as "classOid",
        dependency.objid::text as "objectOid",
        dependency.deptype as "dependencyType"
      from pg_shdepend dependency
      join pg_roles role on role.oid = dependency.refobjid
      left join pg_database database on database.oid = dependency.dbid
      left join pg_database dependent_database
        on dependency.classid = 'pg_database'::regclass
        and dependent_database.oid = dependency.objid
      where dependency.refclassid = 'pg_authid'::regclass
        and role.rolname = any($1::text[])
        and dependency.deptype in ('o', 'a')
      order by role.rolname, dependency.dbid, dependency.classid,
        dependency.objid, dependency.deptype
    `,
    values: [[...runtimeRoles]],
  })
  return result.rows
}

const inspectDatabaseConnectivity = async (
  client: Client,
  previewRole: string,
  writableRole: string,
): Promise<readonly DatabaseConnectivityRow[]> => {
  const result = await client.query<DatabaseConnectivityRow>({
    text: `
      select
        database.datname as "databaseName",
        owner.rolname as "databaseOwner",
        database.datallowconn as "allowsConnections",
        database.datistemplate as "isTemplate",
        has_database_privilege($1, database.oid, 'CONNECT')
          as "previewCanConnect",
        has_database_privilege($2, database.oid, 'CONNECT')
          as "writableCanConnect"
      from pg_database database
      join pg_roles owner on owner.oid = database.datdba
      order by database.datname
    `,
    values: [previewRole, writableRole],
  })
  return result.rows
}

const inspectSchemas = async (
  client: Client,
): Promise<readonly SchemaRow[]> => {
  const result = await client.query<SchemaRow>(`
    select n.nspname as "schemaName", owner.rolname as owner
    from pg_namespace n
    join pg_roles owner on owner.oid = n.nspowner
    where ${userSchemaPredicate}
    order by n.nspname
  `)
  return result.rows
}

const inspectRelations = async (
  client: Client,
): Promise<readonly RelationRow[]> => {
  const result = await client.query<RelationRow>(`
    select
      n.nspname as "schemaName",
      relation.relname as "relationName",
      relation.relkind as "relationKind",
      owner.rolname as owner
    from pg_class relation
    join pg_namespace n on n.oid = relation.relnamespace
    join pg_roles owner on owner.oid = relation.relowner
    where ${userSchemaPredicate}
      and relation.relkind in ('r', 'p', 'v', 'm', 'f')
    order by n.nspname, relation.relname, relation.relkind
  `)
  return result.rows
}

const inspectSequences = async (
  client: Client,
): Promise<readonly SequenceRow[]> => {
  const result = await client.query<SequenceRow>(`
    select
      n.nspname as "schemaName",
      sequence.relname as "sequenceName",
      owner.rolname as owner
    from pg_class sequence
    join pg_namespace n on n.oid = sequence.relnamespace
    join pg_roles owner on owner.oid = sequence.relowner
    where ${userSchemaPredicate} and sequence.relkind = 'S'
    order by n.nspname, sequence.relname
  `)
  return result.rows
}

const inspectRoutines = async (
  client: Client,
): Promise<readonly RoutineRow[]> => {
  const result = await client.query<RoutineRow>(`
    select
      n.nspname as "schemaName",
      routine.proname as "routineName",
      pg_get_function_identity_arguments(routine.oid) as "identityArguments",
      routine.prokind as "routineKind",
      owner.rolname as owner,
      routine.prosecdef as "securityDefiner"
    from pg_proc routine
    join pg_namespace n on n.oid = routine.pronamespace
    join pg_roles owner on owner.oid = routine.proowner
    where ${userSchemaPredicate}
    order by n.nspname, routine.proname,
      pg_get_function_identity_arguments(routine.oid), routine.prokind
  `)
  return result.rows
}

const inspectDatabaseGrants = async (
  client: Client,
  databaseName: string,
  runtimeRoles: readonly string[],
): Promise<readonly DatabaseGrantRow[]> => {
  const result = await client.query<DatabaseGrantRow>({
    text: `
      select
        database.datname as "databaseName",
        case when privilege.grantee = 0 then '${publicGrantee}'
          else pg_get_userbyid(privilege.grantee) end as grantee,
        privilege.privilege_type as privilege,
        privilege.is_grantable as grantable
      from pg_database database
      cross join lateral aclexplode(
        coalesce(database.datacl, acldefault('d', database.datdba))
      ) privilege
      where database.datname = $1
        and (
          privilege.grantee = 0
          or pg_get_userbyid(privilege.grantee) = any($2::text[])
        )
      order by grantee, privilege, grantable
    `,
    values: [databaseName, [...runtimeRoles]],
  })
  return result.rows
}

const inspectSchemaGrants = async (
  client: Client,
  runtimeRoles: readonly string[],
): Promise<readonly ObjectGrantRow[]> => {
  const result = await client.query<ObjectGrantRow>({
    text: `
      select
        n.nspname as "schemaName",
        n.nspname as "objectName",
        'schema'::text as "objectKind",
        case when privilege.grantee = 0 then '${publicGrantee}'
          else pg_get_userbyid(privilege.grantee) end as grantee,
        privilege.privilege_type as privilege,
        privilege.is_grantable as grantable
      from pg_namespace n
      cross join lateral aclexplode(
        coalesce(n.nspacl, acldefault('n', n.nspowner))
      ) privilege
      where ${userSchemaPredicate}
        and (
          privilege.grantee = 0
          or pg_get_userbyid(privilege.grantee) = any($1::text[])
        )
      order by n.nspname, grantee, privilege, grantable
    `,
    values: [[...runtimeRoles]],
  })
  return result.rows
}

const inspectRelationGrants = async (
  client: Client,
  runtimeRoles: readonly string[],
): Promise<readonly ObjectGrantRow[]> => {
  const result = await client.query<ObjectGrantRow>({
    text: `
      select
        n.nspname as "schemaName",
        relation.relname as "objectName",
        relation.relkind::text as "objectKind",
        case when privilege.grantee = 0 then '${publicGrantee}'
          else pg_get_userbyid(privilege.grantee) end as grantee,
        privilege.privilege_type as privilege,
        privilege.is_grantable as grantable
      from pg_class relation
      join pg_namespace n on n.oid = relation.relnamespace
      cross join lateral aclexplode(
        coalesce(relation.relacl, acldefault('r', relation.relowner))
      ) privilege
      where ${userSchemaPredicate}
        and relation.relkind in ('r', 'p', 'v', 'm', 'f')
        and (
          privilege.grantee = 0
          or pg_get_userbyid(privilege.grantee) = any($1::text[])
        )
      order by n.nspname, relation.relname, relation.relkind,
        grantee, privilege, grantable
    `,
    values: [[...runtimeRoles]],
  })
  return result.rows
}

const inspectColumnGrants = async (
  client: Client,
  runtimeRoles: readonly string[],
): Promise<readonly ColumnGrantRow[]> => {
  const result = await client.query<ColumnGrantRow>({
    text: `
      select
        n.nspname as "schemaName",
        relation.relname as "objectName",
        relation.relkind::text as "objectKind",
        attribute.attname as "columnName",
        case when privilege.grantee = 0 then '${publicGrantee}'
          else pg_get_userbyid(privilege.grantee) end as grantee,
        privilege.privilege_type as privilege,
        privilege.is_grantable as grantable
      from pg_attribute attribute
      join pg_class relation on relation.oid = attribute.attrelid
      join pg_namespace n on n.oid = relation.relnamespace
      cross join lateral aclexplode(attribute.attacl) privilege
      where ${userSchemaPredicate}
        and relation.relkind in ('r', 'p', 'v', 'm', 'f')
        and attribute.attnum > 0 and not attribute.attisdropped
        and (
          privilege.grantee = 0
          or pg_get_userbyid(privilege.grantee) = any($1::text[])
        )
      order by n.nspname, relation.relname, attribute.attnum,
        grantee, privilege, grantable
    `,
    values: [[...runtimeRoles]],
  })
  return result.rows
}

const inspectSequenceGrants = async (
  client: Client,
  runtimeRoles: readonly string[],
): Promise<readonly ObjectGrantRow[]> => {
  const result = await client.query<ObjectGrantRow>({
    text: `
      select
        n.nspname as "schemaName",
        sequence.relname as "objectName",
        'sequence'::text as "objectKind",
        case when privilege.grantee = 0 then '${publicGrantee}'
          else pg_get_userbyid(privilege.grantee) end as grantee,
        privilege.privilege_type as privilege,
        privilege.is_grantable as grantable
      from pg_class sequence
      join pg_namespace n on n.oid = sequence.relnamespace
      cross join lateral aclexplode(
        coalesce(sequence.relacl, acldefault('S', sequence.relowner))
      ) privilege
      where ${userSchemaPredicate} and sequence.relkind = 'S'
        and (
          privilege.grantee = 0
          or pg_get_userbyid(privilege.grantee) = any($1::text[])
        )
      order by n.nspname, sequence.relname, grantee, privilege, grantable
    `,
    values: [[...runtimeRoles]],
  })
  return result.rows
}

const inspectRoutineGrants = async (
  client: Client,
  runtimeRoles: readonly string[],
): Promise<readonly ObjectGrantRow[]> => {
  const result = await client.query<ObjectGrantRow>({
    text: `
      select
        n.nspname as "schemaName",
        routine.proname || '(' || pg_get_function_identity_arguments(routine.oid) || ')'
          as "objectName",
        routine.prokind::text as "objectKind",
        case when privilege.grantee = 0 then '${publicGrantee}'
          else pg_get_userbyid(privilege.grantee) end as grantee,
        privilege.privilege_type as privilege,
        privilege.is_grantable as grantable
      from pg_proc routine
      join pg_namespace n on n.oid = routine.pronamespace
      cross join lateral aclexplode(
        coalesce(routine.proacl, acldefault('f', routine.proowner))
      ) privilege
      where ${userSchemaPredicate}
        and (
          privilege.grantee = 0
          or pg_get_userbyid(privilege.grantee) = any($1::text[])
        )
      order by n.nspname, routine.proname,
        pg_get_function_identity_arguments(routine.oid), routine.prokind,
        grantee, privilege, grantable
    `,
    values: [[...runtimeRoles]],
  })
  return result.rows
}

const inspectDefaultGrants = async (
  client: Client,
  databaseOwner: string,
  runtimeRoles: readonly string[],
): Promise<readonly DefaultGrantRow[]> => {
  const result = await client.query<DefaultGrantRow>({
    text: `
      with owner_contexts as (
        select owner.oid as creator_oid, namespace.oid as namespace_oid,
          object_kind
        from pg_roles owner
        cross join pg_namespace namespace
        cross join (values ('r'::"char"), ('S'::"char")) kinds(object_kind)
        where owner.rolname = $1 and namespace.nspname = 'public'
        union all
        select owner.oid, 0::oid, object_kind
        from pg_roles owner
        cross join (values ('f'::"char"), ('n'::"char")) kinds(object_kind)
        where owner.rolname = $1
      ), relevant_existing_contexts as (
        select distinct defaults.defaclrole, defaults.defaclnamespace,
          defaults.defaclobjtype
        from pg_default_acl defaults
        cross join lateral aclexplode(defaults.defaclacl) privilege
        where defaults.defaclrole = (select oid from pg_roles where rolname = $1)
          or privilege.grantee = 0
          or pg_get_userbyid(privilege.grantee) = any($2::text[])
      ), contexts as (
        select creator_oid, namespace_oid, object_kind from owner_contexts
        union
        select defaclrole, defaclnamespace, defaclobjtype
        from relevant_existing_contexts
      )
      select
        creator.rolname as "creatorRole",
        namespace.nspname as "schemaName",
        contexts.object_kind::text as "objectKind",
        case when privilege.grantee = 0 then '${publicGrantee}'
          else pg_get_userbyid(privilege.grantee) end as grantee,
        privilege.privilege_type as privilege,
        privilege.is_grantable as grantable
      from contexts
      join pg_roles creator on creator.oid = contexts.creator_oid
      left join pg_namespace namespace on namespace.oid = contexts.namespace_oid
      left join pg_default_acl defaults
        on defaults.defaclrole = contexts.creator_oid
        and defaults.defaclnamespace = contexts.namespace_oid
        and defaults.defaclobjtype = contexts.object_kind
      cross join lateral aclexplode(
        coalesce(
          defaults.defaclacl,
          acldefault(contexts.object_kind, contexts.creator_oid)
        )
      ) privilege
      where privilege.grantee = 0
        or pg_get_userbyid(privilege.grantee) = any($2::text[])
      order by creator.rolname, namespace.nspname nulls first,
        contexts.object_kind, grantee, privilege, grantable
    `,
    values: [databaseOwner, [...runtimeRoles]],
  })
  return result.rows
}

const inspectEffectiveTablePrivileges = async (
  client: Client,
  previewRole: string,
  writableRole: string,
): Promise<readonly EffectiveTablePrivilegeRow[]> => {
  const result = await client.query<EffectiveTablePrivilegeRow>({
    text: `
      select
        n.nspname as "schemaName",
        relation.relname as "tableName",
        has_schema_privilege($1, n.oid, 'USAGE')
          and has_table_privilege($1, relation.oid, 'SELECT') as "previewSelect",
        has_table_privilege($1, relation.oid, 'INSERT') as "previewInsert",
        has_table_privilege($1, relation.oid, 'UPDATE') as "previewUpdate",
        has_table_privilege($1, relation.oid, 'DELETE') as "previewDelete",
        has_schema_privilege($2, n.oid, 'USAGE')
          and has_table_privilege($2, relation.oid, 'SELECT') as "writableSelect",
        has_table_privilege($2, relation.oid, 'INSERT') as "writableInsert",
        has_table_privilege($2, relation.oid, 'UPDATE') as "writableUpdate",
        has_table_privilege($2, relation.oid, 'DELETE') as "writableDelete"
      from pg_class relation
      join pg_namespace n on n.oid = relation.relnamespace
      where n.nspname = 'public' and relation.relkind in ('r', 'p')
      order by n.nspname, relation.relname
    `,
    values: [previewRole, writableRole],
  })
  return result.rows
}

const expectedDatabaseGrants = (input: {
  readonly databaseName: string
  readonly previewRole: string
  readonly writableRole: string
}): readonly DatabaseGrantRow[] =>
  sortRows(
    [input.previewRole, input.writableRole].map((grantee) => ({
      databaseName: input.databaseName,
      grantee,
      privilege: 'CONNECT',
      grantable: false,
    })),
  )

const expectedSchemaGrants = (input: {
  readonly previewRole: string
  readonly writableRole: string
}): readonly ObjectGrantRow[] =>
  sortRows(
    [input.previewRole, input.writableRole].map((grantee) => ({
      schemaName: 'public',
      objectName: 'public',
      objectKind: 'schema',
      grantee,
      privilege: 'USAGE',
      grantable: false,
    })),
  )

const expectedRelationGrants = (
  relations: readonly RelationRow[],
  previewRole: string,
  writableRole: string,
): readonly ObjectGrantRow[] => {
  const grants: ObjectGrantRow[] = []
  for (const relation of relations) {
    if (relation.schemaName !== 'public') continue
    for (const grantee of [previewRole, writableRole]) {
      grants.push({
        schemaName: relation.schemaName,
        objectName: relation.relationName,
        objectKind: relation.relationKind,
        grantee,
        privilege: 'SELECT',
        grantable: false,
      })
    }
    if (relation.relationKind === 'r' || relation.relationKind === 'p') {
      for (const privilege of ['INSERT', 'UPDATE', 'DELETE']) {
        grants.push({
          schemaName: relation.schemaName,
          objectName: relation.relationName,
          objectKind: relation.relationKind,
          grantee: writableRole,
          privilege,
          grantable: false,
        })
      }
    }
  }
  return sortRows(grants)
}

const expectedSequenceGrants = (
  sequences: readonly SequenceRow[],
  writableRole: string,
): readonly ObjectGrantRow[] =>
  sortRows(
    sequences
      .filter(({ schemaName }) => schemaName === 'public')
      .map(({ schemaName, sequenceName }) => ({
        schemaName,
        objectName: sequenceName,
        objectKind: 'sequence',
        grantee: writableRole,
        privilege: 'USAGE',
        grantable: false,
      })),
  )

const expectedDefaultGrants = (input: {
  readonly databaseOwner: string
  readonly previewRole: string
  readonly writableRole: string
}): readonly DefaultGrantRow[] => {
  const grants: DefaultGrantRow[] = [
    {
      creatorRole: input.databaseOwner,
      schemaName: 'public',
      objectKind: 'r',
      grantee: input.previewRole,
      privilege: 'SELECT',
      grantable: false,
    },
  ]
  for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
    grants.push({
      creatorRole: input.databaseOwner,
      schemaName: 'public',
      objectKind: 'r',
      grantee: input.writableRole,
      privilege,
      grantable: false,
    })
  }
  grants.push({
    creatorRole: input.databaseOwner,
    schemaName: 'public',
    objectKind: 'S',
    grantee: input.writableRole,
    privilege: 'USAGE',
    grantable: false,
  })
  return sortRows(grants)
}

const expectedRoleConfigurations = (input: {
  readonly databaseName: string
  readonly previewRole: string
  readonly writableRole: string
}): readonly RoleConfigurationRow[] =>
  sortRows(
    [input.previewRole, input.writableRole].flatMap((role) =>
      municipalityDatabaseRuntimeRoleSettings.map((setting) => ({
        role,
        databaseName: input.databaseName,
        setting,
      })),
    ),
  )

const unsafeRoleAttributeCount = (input: {
  readonly roles: readonly RoleRow[]
  readonly databaseOwner: string
  readonly previewRole: string
  readonly writableRole: string
}): number => {
  let count = 0
  for (const role of input.roles) {
    const runtime =
      role.role === input.previewRole || role.role === input.writableRole
    const expectedLogin = runtime
    const expectedConnectionLimit = runtime ? 20 : -1
    const expectedPasswordNull = !runtime
    const comparisons = [
      role.canLogin === expectedLogin,
      role.inheritsPrivileges === false,
      role.isSuperuser === false,
      role.canCreateDatabase === false,
      role.canCreateRole === false,
      role.canReplicate === false,
      role.canBypassRls === false,
      role.connectionLimit === expectedConnectionLimit,
      role.passwordIsNull === expectedPasswordNull,
      runtime ? role.passwordIsScram : true,
      runtime ? role.credentialNotExpired : true,
      runtime
        ? role.credentialExpiresAt !== null
        : role.credentialExpiresAt === null,
    ]
    count += comparisons.filter((matches) => !matches).length
  }
  return count
}

export const inspectMunicipalityDatabaseRolePrivilegesWithClient = async (
  client: Client,
  options: MunicipalityDatabaseRolePrivilegeInspectionOptions,
): Promise<MunicipalityDatabaseRolePrivilegeEvidence> => {
  if (options.previewRole === options.writableRole) {
    throw new Error('Candidate preview and writable roles must be distinct')
  }
  const identity = await inspectDatabaseIdentity(
    client,
    options.expectedDatabaseName,
  )
  if (
    identity.databaseOwner === options.previewRole ||
    identity.databaseOwner === options.writableRole
  ) {
    throw new Error('Candidate database owner must be a distinct NOLOGIN role')
  }

  const inspectedRoles = [
    identity.databaseOwner,
    options.previewRole,
    options.writableRole,
  ] as const
  const runtimeRoles = [options.previewRole, options.writableRole] as const
  const roles = await inspectRoles(client, inspectedRoles)
  const memberships = await inspectMemberships(client, inspectedRoles)
  const configurations = await inspectRoleConfigurations(client, inspectedRoles)
  const sharedDependencies = await inspectSharedDependencies(
    client,
    inspectedRoles,
  )
  const databaseConnectivity = await inspectDatabaseConnectivity(
    client,
    options.previewRole,
    options.writableRole,
  )
  const schemas = await inspectSchemas(client)
  const relations = await inspectRelations(client)
  const sequences = await inspectSequences(client)
  const routines = await inspectRoutines(client)
  const databaseGrants = await inspectDatabaseGrants(
    client,
    identity.databaseName,
    runtimeRoles,
  )
  const schemaGrants = await inspectSchemaGrants(client, runtimeRoles)
  const relationGrants = await inspectRelationGrants(client, runtimeRoles)
  const columnGrants = await inspectColumnGrants(client, runtimeRoles)
  const sequenceGrants = await inspectSequenceGrants(client, runtimeRoles)
  const routineGrants = await inspectRoutineGrants(client, runtimeRoles)
  const defaultGrants = await inspectDefaultGrants(
    client,
    identity.databaseOwner,
    runtimeRoles,
  )
  const effectiveTables = await inspectEffectiveTablePrivileges(
    client,
    options.previewRole,
    options.writableRole,
  )

  const comments = municipalityDatabaseRoleBindingComments({
    databaseName: identity.databaseName,
    databaseOwner: identity.databaseOwner,
    previewRole: options.previewRole,
    writableRole: options.writableRole,
  })
  const preview = roles.find(({ role }) => role === options.previewRole)
  const writable = roles.find(({ role }) => role === options.writableRole)
  if (!preview?.credentialExpiresAt || !writable?.credentialExpiresAt) {
    throw new Error('Candidate runtime credential validity is not bounded')
  }
  const roleBindingValid =
    roles.find(({ role }) => role === identity.databaseOwner)
      ?.bindingComment === comments.owner &&
    preview?.bindingComment === comments.preview &&
    writable?.bindingComment === comments.writable

  const expectedDatabase = expectedDatabaseGrants({
    databaseName: identity.databaseName,
    previewRole: options.previewRole,
    writableRole: options.writableRole,
  })
  const expectedSchemas = expectedSchemaGrants(options)
  const expectedRelations = expectedRelationGrants(
    relations,
    options.previewRole,
    options.writableRole,
  )
  const expectedSequences = expectedSequenceGrants(
    sequences,
    options.writableRole,
  )
  const expectedDefaults = expectedDefaultGrants({
    databaseOwner: identity.databaseOwner,
    previewRole: options.previewRole,
    writableRole: options.writableRole,
  })

  const ownedRuntimeObjects = sharedDependencies.filter(
    ({ role, dependencyType }) =>
      role !== identity.databaseOwner && dependencyType === 'o',
  )
  const crossDatabaseDependencies = sharedDependencies.filter(
    ({
      role,
      databaseOid,
      databaseName,
      dependentDatabaseName,
      dependencyType,
    }) => {
      if (dependencyType === 'o' && role !== identity.databaseOwner) {
        return false
      }
      if (databaseName === identity.databaseName) return false
      return !(
        databaseOid === '0' && dependentDatabaseName === identity.databaseName
      )
    },
  )
  const unexpectedDatabaseConnections = databaseConnectivity.filter(
    ({
      databaseName,
      allowsConnections,
      isTemplate,
      previewCanConnect,
      writableCanConnect,
    }) =>
      databaseName !== identity.databaseName &&
      allowsConnections &&
      !isTemplate &&
      (previewCanConnect || writableCanConnect),
  )
  const previewReadableTableCount = effectiveTables.filter(
    ({ previewSelect }) => previewSelect,
  ).length
  const previewDmlTableCount = effectiveTables.filter(
    ({ previewInsert, previewUpdate, previewDelete }) =>
      previewInsert || previewUpdate || previewDelete,
  ).length
  const writableReadableTableCount = effectiveTables.filter(
    ({ writableSelect }) => writableSelect,
  ).length
  const writableDmlTableCount = effectiveTables.filter(
    ({ writableInsert, writableUpdate, writableDelete }) =>
      writableInsert && writableUpdate && writableDelete,
  ).length

  const fingerprint = {
    policyVersion: municipalityDatabaseRolePolicyVersion,
    identity,
    previewRole: options.previewRole,
    writableRole: options.writableRole,
    roles: sortRows(roles),
    memberships: sortRows(memberships),
    configurations: sortRows(configurations),
    sharedDependencies: sortRows(sharedDependencies),
    unexpectedDatabaseConnections: sortRows(unexpectedDatabaseConnections),
    schemas: sortRows(schemas),
    relations: sortRows(relations),
    sequences: sortRows(sequences),
    routines: sortRows(routines),
    grants: {
      database: sortRows(databaseGrants),
      schemas: sortRows(schemaGrants),
      relations: sortRows(relationGrants),
      columns: sortRows(columnGrants),
      sequences: sortRows(sequenceGrants),
      routines: sortRows(routineGrants),
      defaults: sortRows(defaultGrants),
    },
    effectiveTables: sortRows(effectiveTables),
  }

  return {
    policyVersion: municipalityDatabaseRolePolicyVersion,
    databaseName: identity.databaseName,
    databaseOwner: identity.databaseOwner,
    previewRole: options.previewRole,
    writableRole: options.writableRole,
    previewCredentialExpiresAt: preview.credentialExpiresAt,
    writableCredentialExpiresAt: writable.credentialExpiresAt,
    tableCount: effectiveTables.length,
    previewReadableTableCount,
    previewDmlTableCount,
    writableReadableTableCount,
    writableDmlTableCount,
    roleBindingValid,
    unsafeRoleAttributeCount: unsafeRoleAttributeCount({
      roles,
      databaseOwner: identity.databaseOwner,
      previewRole: options.previewRole,
      writableRole: options.writableRole,
    }),
    roleMembershipCount: memberships.length,
    roleConfigurationCount: configurations.length,
    roleConfigurationDriftCount: symmetricDifferenceCount(
      configurations,
      expectedRoleConfigurations({
        databaseName: identity.databaseName,
        previewRole: options.previewRole,
        writableRole: options.writableRole,
      }),
    ),
    ownedRuntimeObjectCount: ownedRuntimeObjects.length,
    crossDatabaseDependencyCount: crossDatabaseDependencies.length,
    unexpectedDatabaseConnectionCount: unexpectedDatabaseConnections.length,
    securityDefinerRoutineCount: routines.filter(
      ({ securityDefiner }) => securityDefiner,
    ).length,
    databasePrivilegeDriftCount: symmetricDifferenceCount(
      databaseGrants,
      expectedDatabase,
    ),
    schemaPrivilegeDriftCount: symmetricDifferenceCount(
      schemaGrants,
      expectedSchemas,
    ),
    relationPrivilegeDriftCount: symmetricDifferenceCount(
      relationGrants,
      expectedRelations,
    ),
    columnPrivilegeDriftCount: columnGrants.length,
    sequencePrivilegeDriftCount: symmetricDifferenceCount(
      sequenceGrants,
      expectedSequences,
    ),
    routinePrivilegeDriftCount: routineGrants.length,
    defaultPrivilegeDriftCount: symmetricDifferenceCount(
      defaultGrants,
      expectedDefaults,
    ),
    fingerprintChecksum: checksumCanonicalJson(
      fingerprint as CanonicalJsonValue,
    ),
  }
}

/**
 * Reads catalog ACLs and effective privileges. The secret-free fingerprint can
 * be reviewed once and checked again immediately before preview activation,
 * write opening, or rollback.
 */
export const inspectMunicipalityDatabaseRolePrivileges = async (options: {
  readonly candidateAdmin: ClientConfig
  readonly expectedDatabaseName: string
  readonly previewRole: string
  readonly writableRole: string
}): Promise<MunicipalityDatabaseRolePrivilegeEvidence> => {
  const client = new Client({
    ...options.candidateAdmin,
    application_name: 'dosvit-fresh-target-role-privilege-inspection',
    connectionTimeoutMillis:
      options.candidateAdmin.connectionTimeoutMillis ?? 5_000,
  })
  await client.connect()
  try {
    return await inspectMunicipalityDatabaseRolePrivilegesWithClient(
      client,
      options,
    )
  } finally {
    await client.end()
  }
}

export const assertMunicipalityDatabaseRolePrivileges = (
  evidence: MunicipalityDatabaseRolePrivilegeEvidence,
  expectedChecksum: string,
): void => {
  const now = Date.now()
  const previewExpiresAt = Date.parse(evidence.previewCredentialExpiresAt)
  const writableExpiresAt = Date.parse(evidence.writableCredentialExpiresAt)
  if (
    evidence.policyVersion !== municipalityDatabaseRolePolicyVersion ||
    evidence.fingerprintChecksum !== expectedChecksum ||
    evidence.tableCount <= 0 ||
    evidence.previewReadableTableCount !== evidence.tableCount ||
    evidence.previewDmlTableCount !== 0 ||
    evidence.writableReadableTableCount !== evidence.tableCount ||
    evidence.writableDmlTableCount !== evidence.tableCount ||
    !evidence.roleBindingValid ||
    evidence.unsafeRoleAttributeCount !== 0 ||
    evidence.roleMembershipCount !== 0 ||
    evidence.roleConfigurationDriftCount !== 0 ||
    evidence.ownedRuntimeObjectCount !== 0 ||
    evidence.crossDatabaseDependencyCount !== 0 ||
    evidence.unexpectedDatabaseConnectionCount !== 0 ||
    !Number.isFinite(previewExpiresAt) ||
    previewExpiresAt <= now ||
    previewExpiresAt - now > maximumPreviewCredentialLifetimeMilliseconds ||
    !Number.isFinite(writableExpiresAt) ||
    writableExpiresAt <= now ||
    writableExpiresAt - now > maximumWritableCredentialLifetimeMilliseconds ||
    evidence.securityDefinerRoutineCount !== 0 ||
    evidence.databasePrivilegeDriftCount !== 0 ||
    evidence.schemaPrivilegeDriftCount !== 0 ||
    evidence.relationPrivilegeDriftCount !== 0 ||
    evidence.columnPrivilegeDriftCount !== 0 ||
    evidence.sequencePrivilegeDriftCount !== 0 ||
    evidence.routinePrivilegeDriftCount !== 0 ||
    evidence.defaultPrivilegeDriftCount !== 0
  ) {
    throw new Error(
      'Candidate runtime roles do not preserve the reviewed read/write boundary',
    )
  }
}
