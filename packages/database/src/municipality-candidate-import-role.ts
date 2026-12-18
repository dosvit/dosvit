import { Client, type ClientConfig, escapeIdentifier, escapeLiteral } from 'pg'

import {
  type CanonicalJsonValue,
  checksumCanonicalJson,
} from './canonical-json'
import {
  assertMunicipalityCandidateImportRoleOpen,
  createMunicipalityCandidateImportRoleOpenEvidence,
  expectedMunicipalityCandidateImportRoleSeal,
  type MunicipalityCandidateImportRoleOpenEvidence,
  type MunicipalityCandidateImportRoleSealedEvidence,
  maximumImportCredentialLifetimeMilliseconds,
  municipalityCandidateImportRoleBindingComment,
  municipalityCandidateImportRoleConnectionLimit,
  municipalityCandidateImportRolePolicyVersion,
  municipalityCandidateImportRoleSettings,
} from './municipality-candidate-import-role-model'

const identifierPattern = /^[a-z][a-z0-9_]{0,62}$/u
const maximumCatalogRows = 10_000

const importRoleLockKey = (input: {
  readonly databaseName: string
  readonly importRole: string
}): string =>
  `${municipalityCandidateImportRolePolicyVersion}:${input.databaseName}:${input.importRole}`

type IdentityRow = {
  readonly databaseOid: string
  readonly databaseName: string
  readonly databaseOwner: string
  readonly currentUserIsSuperuser: boolean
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
  readonly credentialExpiresAt: string | null
  readonly bindingComment: string | null
}

type MembershipRow = {
  readonly grantedRole: string
  readonly memberRole: string
}

type ConfigurationRow = {
  readonly databaseName: string | null
  readonly setting: string
}

type DependencyRow = {
  readonly databaseOid: string
  readonly databaseName: string | null
  readonly dependentDatabaseName: string | null
  readonly classOid: string
  readonly className: string
  readonly dependencyType: string
}

type DatabasePrivilegeRow = {
  readonly databaseName: string
  readonly canConnect: boolean
  readonly canCreate: boolean
  readonly canTemporary: boolean
  readonly connectGrantable: boolean
  readonly createGrantable: boolean
  readonly temporaryGrantable: boolean
}

type SchemaPrivilegeRow = {
  readonly schemaName: string
  readonly canUse: boolean
  readonly canCreate: boolean
  readonly usageGrantable: boolean
  readonly createGrantable: boolean
}

type RelationPrivilegeRow = {
  readonly schemaName: string
  readonly relationName: string
  readonly relationKind: string
  readonly canSelect: boolean
  readonly canInsert: boolean
  readonly canUpdate: boolean
  readonly canDelete: boolean
  readonly canTruncate: boolean
  readonly canReferences: boolean
  readonly canTrigger: boolean
  readonly selectGrantable: boolean
  readonly insertGrantable: boolean
  readonly updateGrantable: boolean
  readonly deleteGrantable: boolean
  readonly truncateGrantable: boolean
  readonly referencesGrantable: boolean
  readonly triggerGrantable: boolean
}

type SequencePrivilegeRow = {
  readonly schemaName: string
  readonly sequenceName: string
  readonly canUse: boolean
  readonly canSelect: boolean
  readonly canUpdate: boolean
  readonly usageGrantable: boolean
  readonly selectGrantable: boolean
  readonly updateGrantable: boolean
}

type RoutinePrivilegeRow = {
  readonly schemaName: string
  readonly routineName: string
  readonly identityArguments: string
  readonly canExecute: boolean
  readonly executeGrantable: boolean
}

type ImportRoleCatalog = {
  readonly identity: IdentityRow
  readonly role: RoleRow
  readonly memberships: readonly MembershipRow[]
  readonly configurations: readonly ConfigurationRow[]
  readonly dependencies: readonly DependencyRow[]
  readonly databases: readonly DatabasePrivilegeRow[]
  readonly schemas: readonly SchemaPrivilegeRow[]
  readonly relations: readonly RelationPrivilegeRow[]
  readonly sequences: readonly SequencePrivilegeRow[]
  readonly routines: readonly RoutinePrivilegeRow[]
  readonly columnGrantCount: number
  readonly defaultGrantCount: number
  readonly activeSessionCount: number
}

export type MunicipalityCandidateImportRoleInspectionOptions = {
  readonly expectedDatabaseName: string
  readonly expectedDatabaseOwner: string
  readonly importRole: string
}

const asCanonical = (value: unknown): CanonicalJsonValue =>
  value as CanonicalJsonValue

const assertIdentifier = (value: string): void => {
  if (!identifierPattern.test(value)) {
    throw new Error('Candidate import-role input contains an unsafe identifier')
  }
}

const assertBound = (rows: readonly unknown[], description: string): void => {
  if (rows.length > maximumCatalogRows) {
    throw new Error(`Candidate import-role ${description} exceeded its bound`)
  }
}

const parseCount = (value: string | undefined, description: string): number => {
  const parsed = Number(value ?? '-1')
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`Candidate import-role returned an invalid ${description}`)
  }
  return parsed
}

const readIdentity = async (client: Client): Promise<IdentityRow> => {
  const result = await client.query<IdentityRow>(`
    select database.oid::text as "databaseOid",
      database.datname as "databaseName",
      owner.rolname as "databaseOwner",
      session_role.rolsuper as "currentUserIsSuperuser"
    from pg_database database
    join pg_roles owner on owner.oid = database.datdba
    join pg_roles session_role on session_role.rolname = current_user
    where database.datname = current_database()
  `)
  const identity = result.rows[0]
  if (!identity || result.rows.length !== 1) {
    throw new Error('Candidate import-role database identity is absent')
  }
  return identity
}

const readRole = async (
  client: Client,
  importRole: string,
): Promise<RoleRow> => {
  const result = await client.query<RoleRow>({
    text: `
      select role.rolname as role, role.rolcanlogin as "canLogin",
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
      where role.rolname = $1
      limit 2
    `,
    values: [importRole],
  })
  const role = result.rows[0]
  if (!role || result.rows.length !== 1) {
    throw new Error('Candidate import role is absent or ambiguous')
  }
  return role
}

const readMemberships = async (
  client: Client,
  importRole: string,
): Promise<readonly MembershipRow[]> => {
  const result = await client.query<MembershipRow>({
    text: `
      select granted.rolname as "grantedRole", member.rolname as "memberRole"
      from pg_auth_members membership
      join pg_roles granted on granted.oid = membership.roleid
      join pg_roles member on member.oid = membership.member
      where granted.rolname = $1 or member.rolname = $1
      order by granted.rolname, member.rolname
      limit $2
    `,
    values: [importRole, maximumCatalogRows + 1],
  })
  assertBound(result.rows, 'membership inventory')
  return result.rows
}

const readConfigurations = async (
  client: Client,
  importRole: string,
): Promise<readonly ConfigurationRow[]> => {
  const result = await client.query<ConfigurationRow>({
    text: `
      select database.datname as "databaseName", setting
      from pg_db_role_setting configuration
      join pg_roles role on role.oid = configuration.setrole
      left join pg_database database on database.oid = configuration.setdatabase
      cross join lateral unnest(configuration.setconfig) setting
      where role.rolname = $1
      order by database.datname nulls first, setting
      limit $2
    `,
    values: [importRole, maximumCatalogRows + 1],
  })
  assertBound(result.rows, 'configuration inventory')
  return result.rows
}

const readDependencies = async (
  client: Client,
  importRole: string,
): Promise<readonly DependencyRow[]> => {
  const result = await client.query<DependencyRow>({
    text: `
      select dependency.dbid::text as "databaseOid",
        local_database.datname as "databaseName",
        shared_database.datname as "dependentDatabaseName",
        dependency.classid::text as "classOid",
        dependency.classid::regclass::text as "className",
        dependency.deptype::text as "dependencyType"
      from pg_shdepend dependency
      join pg_roles role on role.oid = dependency.refobjid
      left join pg_database local_database on local_database.oid = dependency.dbid
      left join pg_database shared_database
        on dependency.classid = 'pg_database'::regclass
        and shared_database.oid = dependency.objid
      where dependency.refclassid = 'pg_authid'::regclass
        and role.rolname = $1
        and dependency.deptype in ('a', 'o')
      order by dependency.dbid, dependency.classid, dependency.objid,
        dependency.deptype
      limit $2
    `,
    values: [importRole, maximumCatalogRows + 1],
  })
  assertBound(result.rows, 'dependency inventory')
  return result.rows
}

const readDatabases = async (
  client: Client,
  importRole: string,
): Promise<readonly DatabasePrivilegeRow[]> => {
  const result = await client.query<DatabasePrivilegeRow>({
    text: `
      select database.datname as "databaseName",
        has_database_privilege($1, database.oid, 'CONNECT') as "canConnect",
        has_database_privilege($1, database.oid, 'CREATE') as "canCreate",
        has_database_privilege($1, database.oid, 'TEMPORARY') as "canTemporary",
        has_database_privilege($1, database.oid, 'CONNECT WITH GRANT OPTION')
          as "connectGrantable",
        has_database_privilege($1, database.oid, 'CREATE WITH GRANT OPTION')
          as "createGrantable",
        has_database_privilege($1, database.oid, 'TEMPORARY WITH GRANT OPTION')
          as "temporaryGrantable"
      from pg_database database
      where database.datallowconn and not database.datistemplate
      order by database.datname
      limit $2
    `,
    values: [importRole, maximumCatalogRows + 1],
  })
  assertBound(result.rows, 'database inventory')
  return result.rows
}

const readSchemas = async (
  client: Client,
  importRole: string,
): Promise<readonly SchemaPrivilegeRow[]> => {
  const result = await client.query<SchemaPrivilegeRow>({
    text: `
      select namespace.nspname as "schemaName",
        has_schema_privilege($1, namespace.oid, 'USAGE') as "canUse",
        has_schema_privilege($1, namespace.oid, 'CREATE') as "canCreate",
        has_schema_privilege($1, namespace.oid, 'USAGE WITH GRANT OPTION')
          as "usageGrantable",
        has_schema_privilege($1, namespace.oid, 'CREATE WITH GRANT OPTION')
          as "createGrantable"
      from pg_namespace namespace
      where namespace.nspname <> 'information_schema'
        and namespace.nspname !~ '^pg_'
      order by namespace.nspname
      limit $2
    `,
    values: [importRole, maximumCatalogRows + 1],
  })
  assertBound(result.rows, 'schema inventory')
  return result.rows
}

const readRelations = async (
  client: Client,
  importRole: string,
): Promise<readonly RelationPrivilegeRow[]> => {
  const result = await client.query<RelationPrivilegeRow>({
    text: `
      select namespace.nspname as "schemaName",
        relation.relname as "relationName", relation.relkind::text as "relationKind",
        has_table_privilege($1, relation.oid, 'SELECT') as "canSelect",
        has_table_privilege($1, relation.oid, 'INSERT') as "canInsert",
        has_table_privilege($1, relation.oid, 'UPDATE') as "canUpdate",
        has_table_privilege($1, relation.oid, 'DELETE') as "canDelete",
        has_table_privilege($1, relation.oid, 'TRUNCATE') as "canTruncate",
        has_table_privilege($1, relation.oid, 'REFERENCES') as "canReferences",
        has_table_privilege($1, relation.oid, 'TRIGGER') as "canTrigger",
        has_table_privilege($1, relation.oid, 'SELECT WITH GRANT OPTION')
          as "selectGrantable",
        has_table_privilege($1, relation.oid, 'INSERT WITH GRANT OPTION')
          as "insertGrantable",
        has_table_privilege($1, relation.oid, 'UPDATE WITH GRANT OPTION')
          as "updateGrantable",
        has_table_privilege($1, relation.oid, 'DELETE WITH GRANT OPTION')
          as "deleteGrantable",
        has_table_privilege($1, relation.oid, 'TRUNCATE WITH GRANT OPTION')
          as "truncateGrantable",
        has_table_privilege($1, relation.oid, 'REFERENCES WITH GRANT OPTION')
          as "referencesGrantable",
        has_table_privilege($1, relation.oid, 'TRIGGER WITH GRANT OPTION')
          as "triggerGrantable"
      from pg_class relation
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname <> 'information_schema'
        and namespace.nspname !~ '^pg_'
        and relation.relkind in ('r', 'p', 'v', 'm', 'f')
      order by namespace.nspname, relation.relname, relation.relkind
      limit $2
    `,
    values: [importRole, maximumCatalogRows + 1],
  })
  assertBound(result.rows, 'relation inventory')
  return result.rows
}

const readSequences = async (
  client: Client,
  importRole: string,
): Promise<readonly SequencePrivilegeRow[]> => {
  const result = await client.query<SequencePrivilegeRow>({
    text: `
      select namespace.nspname as "schemaName",
        sequence.relname as "sequenceName",
        has_sequence_privilege($1, sequence.oid, 'USAGE') as "canUse",
        has_sequence_privilege($1, sequence.oid, 'SELECT') as "canSelect",
        has_sequence_privilege($1, sequence.oid, 'UPDATE') as "canUpdate",
        has_sequence_privilege($1, sequence.oid, 'USAGE WITH GRANT OPTION')
          as "usageGrantable",
        has_sequence_privilege($1, sequence.oid, 'SELECT WITH GRANT OPTION')
          as "selectGrantable",
        has_sequence_privilege($1, sequence.oid, 'UPDATE WITH GRANT OPTION')
          as "updateGrantable"
      from pg_class sequence
      join pg_namespace namespace on namespace.oid = sequence.relnamespace
      where namespace.nspname <> 'information_schema'
        and namespace.nspname !~ '^pg_' and sequence.relkind = 'S'
      order by namespace.nspname, sequence.relname
      limit $2
    `,
    values: [importRole, maximumCatalogRows + 1],
  })
  assertBound(result.rows, 'sequence inventory')
  return result.rows
}

const readRoutines = async (
  client: Client,
  importRole: string,
): Promise<readonly RoutinePrivilegeRow[]> => {
  const result = await client.query<RoutinePrivilegeRow>({
    text: `
      select namespace.nspname as "schemaName", routine.proname as "routineName",
        pg_get_function_identity_arguments(routine.oid) as "identityArguments",
        has_function_privilege($1, routine.oid, 'EXECUTE') as "canExecute",
        has_function_privilege($1, routine.oid, 'EXECUTE WITH GRANT OPTION')
          as "executeGrantable"
      from pg_proc routine
      join pg_namespace namespace on namespace.oid = routine.pronamespace
      where namespace.nspname <> 'information_schema'
        and namespace.nspname !~ '^pg_'
      order by namespace.nspname, routine.proname,
        pg_get_function_identity_arguments(routine.oid)
      limit $2
    `,
    values: [importRole, maximumCatalogRows + 1],
  })
  assertBound(result.rows, 'routine inventory')
  return result.rows
}

const readAclCount = async (
  client: Client,
  query: { readonly text: string; readonly values: readonly unknown[] },
  description: string,
): Promise<number> => {
  const result = await client.query<{ readonly count: string }>({
    text: query.text,
    values: [...query.values],
  })
  return parseCount(result.rows[0]?.count, description)
}

const readCatalog = async (
  client: Client,
  options: MunicipalityCandidateImportRoleInspectionOptions,
): Promise<ImportRoleCatalog> => {
  for (const value of [
    options.expectedDatabaseName,
    options.expectedDatabaseOwner,
    options.importRole,
  ]) {
    assertIdentifier(value)
  }
  const identity = await readIdentity(client)
  if (
    identity.databaseName !== options.expectedDatabaseName ||
    identity.databaseOwner !== options.expectedDatabaseOwner ||
    options.importRole === identity.databaseOwner
  ) {
    throw new Error('Candidate import-role database binding differs')
  }
  const role = await readRole(client, options.importRole)
  // node-postgres serializes queries on one connection. Keeping the catalog
  // reads explicitly sequential also keeps transaction snapshots predictable
  // and avoids accidentally buffering all result sets at once.
  const memberships = await readMemberships(client, options.importRole)
  const configurations = await readConfigurations(client, options.importRole)
  const dependencies = await readDependencies(client, options.importRole)
  const databases = await readDatabases(client, options.importRole)
  const schemas = await readSchemas(client, options.importRole)
  const relations = await readRelations(client, options.importRole)
  const sequences = await readSequences(client, options.importRole)
  const routines = await readRoutines(client, options.importRole)
  const columnGrantCount = await readAclCount(
    client,
    {
      text: `
            select count(*)::text as count
            from pg_attribute attribute
            join pg_class relation on relation.oid = attribute.attrelid
            join pg_namespace namespace on namespace.oid = relation.relnamespace
            cross join lateral aclexplode(attribute.attacl) privilege
            where namespace.nspname <> 'information_schema'
              and namespace.nspname !~ '^pg_'
              and attribute.attnum > 0 and not attribute.attisdropped
              and (
                privilege.grantee = 0
                or pg_get_userbyid(privilege.grantee) = $1
              )
          `,
      values: [options.importRole],
    },
    'column ACL count',
  )
  const defaultGrantCount = await readAclCount(
    client,
    {
      text: `
            select count(*)::text as count
            from pg_default_acl defaults
            cross join lateral aclexplode(defaults.defaclacl) privilege
            where privilege.grantee = 0
              or pg_get_userbyid(privilege.grantee) = $1
          `,
      values: [options.importRole],
    },
    'default ACL count',
  )
  const activeSessionCount = await readAclCount(
    client,
    {
      text: `select count(*)::text as count from pg_stat_activity
            where usename = $1 and pid <> pg_backend_pid()`,
      values: [options.importRole],
    },
    'active session count',
  )
  return {
    identity,
    role,
    memberships,
    configurations,
    dependencies,
    databases,
    schemas,
    relations,
    sequences,
    routines,
    columnGrantCount,
    defaultGrantCount,
    activeSessionCount,
  }
}

const expectedConfigurations = (
  databaseName: string,
): readonly ConfigurationRow[] =>
  municipalityCandidateImportRoleSettings
    .map((setting) => ({
      databaseName,
      setting,
    }))
    .sort((left, right) => left.setting.localeCompare(right.setting))

const checksumRows = (value: unknown): string =>
  checksumCanonicalJson(asCanonical(value))

const symmetricDifferenceCount = (
  actual: readonly unknown[],
  expected: readonly unknown[],
): number => {
  const actualRows = new Set(actual.map((row) => checksumRows(row)))
  const expectedRows = new Set(expected.map((row) => checksumRows(row)))
  let count = 0
  for (const row of actualRows) if (!expectedRows.has(row)) count += 1
  for (const row of expectedRows) if (!actualRows.has(row)) count += 1
  return count
}

const roleBindingIsValid = (catalog: ImportRoleCatalog): boolean =>
  catalog.role.bindingComment ===
  municipalityCandidateImportRoleBindingComment({
    databaseName: catalog.identity.databaseName,
    databaseOwner: catalog.identity.databaseOwner,
    importRole: catalog.role.role,
  })

const ownedObjectCount = (catalog: ImportRoleCatalog): number =>
  catalog.dependencies.filter(({ dependencyType }) => dependencyType === 'o')
    .length

const crossDatabaseDependencyCount = (catalog: ImportRoleCatalog): number =>
  catalog.dependencies.filter((dependency) => {
    if (dependency.dependencyType === 'o') return false
    if (dependency.databaseName === catalog.identity.databaseName) return false
    return !(
      dependency.databaseOid === '0' &&
      dependency.className === 'pg_database' &&
      dependency.dependentDatabaseName === catalog.identity.databaseName
    )
  }).length

const unsafeOpenRoleAttributeCount = (role: RoleRow): number =>
  [
    role.canLogin,
    !role.inheritsPrivileges,
    !role.isSuperuser,
    !role.canCreateDatabase,
    !role.canCreateRole,
    !role.canReplicate,
    !role.canBypassRls,
    role.connectionLimit === municipalityCandidateImportRoleConnectionLimit,
    !role.passwordIsNull,
    role.passwordIsScram,
    role.credentialExpiresAt !== null,
  ].filter((matches) => !matches).length

const databasePrivilegeDriftCount = (catalog: ImportRoleCatalog): number =>
  catalog.databases.filter((database) => {
    const target = database.databaseName === catalog.identity.databaseName
    return (
      database.canConnect !== target ||
      database.canCreate ||
      (target && database.canTemporary) ||
      database.connectGrantable ||
      database.createGrantable ||
      database.temporaryGrantable
    )
  }).length

const schemaPrivilegeDriftCount = (catalog: ImportRoleCatalog): number =>
  catalog.schemas.filter((schema) => {
    const expectedUsage = schema.schemaName === 'public'
    return (
      schema.canUse !== expectedUsage ||
      schema.canCreate ||
      schema.usageGrantable ||
      schema.createGrantable
    )
  }).length

const relationPrivilegeDriftCount = (catalog: ImportRoleCatalog): number =>
  catalog.relations.filter((relation) => {
    const writable =
      relation.schemaName === 'public' &&
      (relation.relationKind === 'r' || relation.relationKind === 'p')
    return (
      relation.canSelect !== writable ||
      relation.canInsert !== writable ||
      relation.canUpdate !== writable ||
      relation.canDelete !== writable ||
      relation.canTruncate ||
      relation.canReferences ||
      relation.canTrigger ||
      relation.selectGrantable ||
      relation.insertGrantable ||
      relation.updateGrantable ||
      relation.deleteGrantable ||
      relation.truncateGrantable ||
      relation.referencesGrantable ||
      relation.triggerGrantable
    )
  }).length

const sequencePrivilegeDriftCount = (catalog: ImportRoleCatalog): number =>
  catalog.sequences.filter((sequence) => {
    const writable = sequence.schemaName === 'public'
    return (
      sequence.canUse !== writable ||
      sequence.canSelect !== writable ||
      sequence.canUpdate !== writable ||
      sequence.usageGrantable ||
      sequence.selectGrantable ||
      sequence.updateGrantable
    )
  }).length

const routinePrivilegeDriftCount = (catalog: ImportRoleCatalog): number =>
  catalog.routines.filter(
    ({ canExecute, executeGrantable }) => canExecute || executeGrantable,
  ).length

export const inspectMunicipalityCandidateImportRoleOpenWithClient = async (
  client: Client,
  options: MunicipalityCandidateImportRoleInspectionOptions,
): Promise<MunicipalityCandidateImportRoleOpenEvidence> => {
  const catalog = await readCatalog(client, options)
  const credentialExpiresAt = catalog.role.credentialExpiresAt
  if (!credentialExpiresAt) {
    throw new Error('Candidate import-role credential is not time-bounded')
  }
  const tableCount = catalog.relations.filter(
    ({ schemaName, relationKind }) =>
      schemaName === 'public' && (relationKind === 'r' || relationKind === 'p'),
  ).length
  const sequenceCount = catalog.sequences.filter(
    ({ schemaName }) => schemaName === 'public',
  ).length
  const catalogFingerprint = {
    policyVersion: municipalityCandidateImportRolePolicyVersion,
    identity: catalog.identity,
    importRole: options.importRole,
    role: catalog.role,
    memberships: catalog.memberships,
    configurations: catalog.configurations,
    dependencies: catalog.dependencies,
    databases: catalog.databases,
    schemas: catalog.schemas,
    relations: catalog.relations,
    sequences: catalog.sequences,
    routines: catalog.routines,
    columnGrantCount: catalog.columnGrantCount,
    defaultGrantCount: catalog.defaultGrantCount,
  }
  const evidencePayload = {
    kind: 'dosvit-municipality-candidate-import-role-open/v1' as const,
    policyVersion: municipalityCandidateImportRolePolicyVersion,
    databaseName: catalog.identity.databaseName,
    databaseOwner: catalog.identity.databaseOwner,
    importRole: options.importRole,
    credentialExpiresAt,
    tableCount,
    writableTableCount: catalog.relations.filter(
      ({
        schemaName,
        relationKind,
        canSelect,
        canInsert,
        canUpdate,
        canDelete,
      }) =>
        schemaName === 'public' &&
        (relationKind === 'r' || relationKind === 'p') &&
        canSelect &&
        canInsert &&
        canUpdate &&
        canDelete,
    ).length,
    sequenceCount,
    writableSequenceCount: catalog.sequences.filter(
      ({ schemaName, canUse, canSelect, canUpdate }) =>
        schemaName === 'public' && canUse && canSelect && canUpdate,
    ).length,
    roleBindingValid: roleBindingIsValid(catalog),
    unsafeRoleAttributeCount: unsafeOpenRoleAttributeCount(catalog.role),
    roleMembershipCount: catalog.memberships.length,
    roleConfigurationDriftCount: symmetricDifferenceCount(
      catalog.configurations,
      expectedConfigurations(catalog.identity.databaseName),
    ),
    ownedObjectCount: ownedObjectCount(catalog),
    crossDatabaseDependencyCount: crossDatabaseDependencyCount(catalog),
    unexpectedDatabaseConnectionCount: catalog.databases.filter(
      ({ databaseName, canConnect }) =>
        databaseName !== catalog.identity.databaseName && canConnect,
    ).length,
    databasePrivilegeDriftCount: databasePrivilegeDriftCount(catalog),
    schemaPrivilegeDriftCount: schemaPrivilegeDriftCount(catalog),
    relationPrivilegeDriftCount: relationPrivilegeDriftCount(catalog),
    columnPrivilegeDriftCount: catalog.columnGrantCount,
    sequencePrivilegeDriftCount: sequencePrivilegeDriftCount(catalog),
    routinePrivilegeDriftCount: routinePrivilegeDriftCount(catalog),
    defaultPrivilegeDriftCount: catalog.defaultGrantCount,
    catalogChecksum: checksumCanonicalJson(asCanonical(catalogFingerprint)),
  }
  return createMunicipalityCandidateImportRoleOpenEvidence(evidencePayload)
}

export const inspectMunicipalityCandidateImportRoleOpen = async (
  options: {
    readonly candidateAdmin: ClientConfig
  } & MunicipalityCandidateImportRoleInspectionOptions,
): Promise<MunicipalityCandidateImportRoleOpenEvidence> => {
  const client = new Client({
    ...options.candidateAdmin,
    application_name: 'dosvit-candidate-import-role-open-inspection',
    connectionTimeoutMillis:
      options.candidateAdmin.connectionTimeoutMillis ?? 5_000,
  })
  await client.connect()
  try {
    return await inspectMunicipalityCandidateImportRoleOpenWithClient(
      client,
      options,
    )
  } finally {
    await client.end()
  }
}

const anyDatabasePrivilege = (row: DatabasePrivilegeRow): boolean =>
  row.canConnect ||
  row.canCreate ||
  (row.canConnect && row.canTemporary) ||
  row.connectGrantable ||
  row.createGrantable ||
  row.temporaryGrantable

const anySchemaPrivilege = (row: SchemaPrivilegeRow): boolean =>
  row.canUse || row.canCreate || row.usageGrantable || row.createGrantable

const anyRelationPrivilege = (row: RelationPrivilegeRow): boolean =>
  row.canSelect ||
  row.canInsert ||
  row.canUpdate ||
  row.canDelete ||
  row.canTruncate ||
  row.canReferences ||
  row.canTrigger ||
  row.selectGrantable ||
  row.insertGrantable ||
  row.updateGrantable ||
  row.deleteGrantable ||
  row.truncateGrantable ||
  row.referencesGrantable ||
  row.triggerGrantable

const anySequencePrivilege = (row: SequencePrivilegeRow): boolean =>
  row.canUse ||
  row.canSelect ||
  row.canUpdate ||
  row.usageGrantable ||
  row.selectGrantable ||
  row.updateGrantable

const unsafeSealedRoleAttributeCount = (role: RoleRow): number =>
  [
    !role.canLogin,
    !role.inheritsPrivileges,
    !role.isSuperuser,
    !role.canCreateDatabase,
    !role.canCreateRole,
    !role.canReplicate,
    !role.canBypassRls,
    role.connectionLimit === 0,
    role.passwordIsNull,
    role.credentialExpiresAt === null,
  ].filter((matches) => !matches).length

export const inspectMunicipalityCandidateImportRoleSealedWithClient = async (
  client: Client,
  options: MunicipalityCandidateImportRoleInspectionOptions,
): Promise<MunicipalityCandidateImportRoleSealedEvidence> => {
  const catalog = await readCatalog(client, options)
  const actual = {
    roleBindingValid: roleBindingIsValid(catalog),
    unsafeRoleAttributeCount: unsafeSealedRoleAttributeCount(catalog.role),
    activeSessionCount: catalog.activeSessionCount,
    roleMembershipCount: catalog.memberships.length,
    roleConfigurationCount: catalog.configurations.length,
    ownedObjectCount: ownedObjectCount(catalog),
    crossDatabaseDependencyCount: crossDatabaseDependencyCount(catalog),
    databasePrivilegeCount:
      catalog.databases.filter(anyDatabasePrivilege).length,
    schemaPrivilegeCount: catalog.schemas.filter(anySchemaPrivilege).length,
    relationPrivilegeCount:
      catalog.relations.filter(anyRelationPrivilege).length,
    columnPrivilegeCount: catalog.columnGrantCount,
    sequencePrivilegeCount:
      catalog.sequences.filter(anySequencePrivilege).length,
    routinePrivilegeCount: catalog.routines.filter(
      ({ canExecute, executeGrantable }) => canExecute || executeGrantable,
    ).length,
    defaultPrivilegeCount: catalog.defaultGrantCount,
  }
  if (
    !actual.roleBindingValid ||
    Object.entries(actual).some(
      ([key, value]) => key !== 'roleBindingValid' && value !== 0,
    )
  ) {
    throw new Error('Candidate import role retains executable authority')
  }
  return expectedMunicipalityCandidateImportRoleSeal({
    databaseName: catalog.identity.databaseName,
    databaseOwner: catalog.identity.databaseOwner,
    importRole: options.importRole,
  })
}

const removeMemberships = async (
  client: Client,
  importRole: string,
): Promise<void> => {
  for (const membership of await readMemberships(client, importRole)) {
    await client.query(
      `revoke ${escapeIdentifier(membership.grantedRole)} from ${escapeIdentifier(membership.memberRole)}`,
    )
  }
}

const resetRoleConfigurations = async (
  client: Client,
  input: { readonly databaseName: string; readonly importRole: string },
): Promise<void> => {
  const configurations = await readConfigurations(client, input.importRole)
  const databases = new Set(
    configurations.flatMap(({ databaseName }) =>
      databaseName ? [databaseName] : [],
    ),
  )
  await client.query(
    `alter role ${escapeIdentifier(input.importRole)} reset all`,
  )
  for (const databaseName of databases) {
    await client.query(
      `alter role ${escapeIdentifier(input.importRole)} in database ${escapeIdentifier(databaseName)} reset all`,
    )
  }
}

const applyOpenRoleConfigurations = async (
  client: Client,
  input: { readonly databaseName: string; readonly importRole: string },
): Promise<void> => {
  const role = escapeIdentifier(input.importRole)
  const database = escapeIdentifier(input.databaseName)
  await client.query(
    `alter role ${role} in database ${database} set search_path to pg_catalog, public`,
  )
  await client.query(
    `alter role ${role} in database ${database} set statement_timeout to '5min'`,
  )
  await client.query(
    `alter role ${role} in database ${database} set lock_timeout to '5s'`,
  )
  await client.query(
    `alter role ${role} in database ${database} set idle_in_transaction_session_timeout to '30s'`,
  )
}

const revokeColumnPrivileges = async (
  client: Client,
  importRole: string,
): Promise<void> => {
  const grants = await client.query<{
    readonly schemaName: string
    readonly relationName: string
    readonly columnName: string
    readonly privilege: string
  }>({
    text: `
      select distinct namespace.nspname as "schemaName",
        relation.relname as "relationName", attribute.attname as "columnName",
        privilege.privilege_type as privilege
      from pg_attribute attribute
      join pg_class relation on relation.oid = attribute.attrelid
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      cross join lateral aclexplode(attribute.attacl) privilege
      where namespace.nspname <> 'information_schema'
        and namespace.nspname !~ '^pg_'
        and attribute.attnum > 0 and not attribute.attisdropped
        and pg_get_userbyid(privilege.grantee) = $1
      order by namespace.nspname, relation.relname, attribute.attname,
        privilege.privilege_type
      limit $2
    `,
    values: [importRole, maximumCatalogRows + 1],
  })
  assertBound(grants.rows, 'column revocation inventory')
  for (const grant of grants.rows) {
    await client.query(
      `revoke ${grant.privilege} (${escapeIdentifier(grant.columnName)}) on table ${escapeIdentifier(grant.schemaName)}.${escapeIdentifier(grant.relationName)} from ${escapeIdentifier(importRole)}`,
    )
  }
}

const defaultPrivilegeObjectType = (kind: string): string => {
  switch (kind) {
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
      throw new Error('Candidate import-role default ACL kind is unsupported')
  }
}

const revokeDefaultPrivileges = async (
  client: Client,
  importRole: string,
): Promise<void> => {
  const contexts = await client.query<{
    readonly creatorRole: string
    readonly schemaName: string | null
    readonly objectKind: string
  }>({
    text: `
      select distinct creator.rolname as "creatorRole",
        namespace.nspname as "schemaName",
        defaults.defaclobjtype::text as "objectKind"
      from pg_default_acl defaults
      join pg_roles creator on creator.oid = defaults.defaclrole
      left join pg_namespace namespace on namespace.oid = defaults.defaclnamespace
      cross join lateral aclexplode(defaults.defaclacl) privilege
      where pg_get_userbyid(privilege.grantee) = $1
      order by creator.rolname, namespace.nspname nulls first,
        defaults.defaclobjtype::text
      limit $2
    `,
    values: [importRole, maximumCatalogRows + 1],
  })
  assertBound(contexts.rows, 'default ACL revocation inventory')
  for (const context of contexts.rows) {
    const schema = context.schemaName
      ? ` in schema ${escapeIdentifier(context.schemaName)}`
      : ''
    await client.query(
      `alter default privileges for role ${escapeIdentifier(context.creatorRole)}${schema} revoke all privileges on ${defaultPrivilegeObjectType(context.objectKind)} from ${escapeIdentifier(importRole)}`,
    )
  }
}

const revokeDatabasePrivileges = async (
  client: Client,
  input: { readonly databaseName: string; readonly importRole: string },
): Promise<void> => {
  const databases = await client.query<{ readonly databaseName: string }>(`
    select datname as "databaseName" from pg_database
    where datallowconn order by datname limit ${maximumCatalogRows + 1}
  `)
  assertBound(databases.rows, 'database revocation inventory')
  for (const database of databases.rows) {
    await client.query(
      `revoke all privileges on database ${escapeIdentifier(database.databaseName)} from ${escapeIdentifier(input.importRole)}`,
    )
  }
}

const revokeObjectPrivileges = async (
  client: Client,
  importRole: string,
): Promise<void> => {
  const schemas = await client.query<{ readonly schemaName: string }>(`
    select nspname as "schemaName" from pg_namespace
    where nspname <> 'information_schema' and nspname !~ '^pg_'
    order by nspname limit ${maximumCatalogRows + 1}
  `)
  assertBound(schemas.rows, 'schema revocation inventory')
  const grantee = escapeIdentifier(importRole)
  for (const schema of schemas.rows) {
    const name = escapeIdentifier(schema.schemaName)
    await client.query(
      `revoke all privileges on schema ${name} from ${grantee}`,
    )
    await client.query(
      `revoke all privileges on all tables in schema ${name} from ${grantee}`,
    )
    await client.query(
      `revoke all privileges on all sequences in schema ${name} from ${grantee}`,
    )
    await client.query(
      `revoke all privileges on all routines in schema ${name} from ${grantee}`,
    )
  }
  await revokeColumnPrivileges(client, importRole)
  await revokeDefaultPrivileges(client, importRole)
}

const grantOpenPrivileges = async (
  client: Client,
  importRole: string,
): Promise<void> => {
  const role = escapeIdentifier(importRole)
  await client.query(`grant usage on schema public to ${role}`)
  const relations = await client.query<{
    readonly relationName: string
  }>(`
    select relation.relname as "relationName"
    from pg_class relation
    join pg_namespace namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public' and relation.relkind in ('r', 'p')
    order by relation.relname limit ${maximumCatalogRows + 1}
  `)
  assertBound(relations.rows, 'grant relation inventory')
  for (const relation of relations.rows) {
    await client.query(
      `grant select, insert, update, delete on table public.${escapeIdentifier(relation.relationName)} to ${role}`,
    )
  }
  const sequences = await client.query<{
    readonly sequenceName: string
  }>(`
    select sequence.relname as "sequenceName"
    from pg_class sequence
    join pg_namespace namespace on namespace.oid = sequence.relnamespace
    where namespace.nspname = 'public' and sequence.relkind = 'S'
    order by sequence.relname limit ${maximumCatalogRows + 1}
  `)
  assertBound(sequences.rows, 'grant sequence inventory')
  for (const sequence of sequences.rows) {
    await client.query(
      `grant usage, select, update on sequence public.${escapeIdentifier(sequence.sequenceName)} to ${role}`,
    )
  }
}

const assertNoUnsafePublicPrivileges = async (
  client: Client,
  databaseName: string,
): Promise<void> => {
  const unsafe = await client.query<{ readonly count: string }>({
    text: `
      select count(*)::text as count
      from pg_database database
      cross join lateral aclexplode(
        coalesce(database.datacl, acldefault('d', database.datdba))
      ) privilege
      where database.datallowconn and not database.datistemplate
        and database.datname <> $1
        and privilege.grantee = 0
        and privilege.privilege_type = 'CONNECT'
    `,
    values: [databaseName],
  })
  if (unsafe.rows[0]?.count !== '0') {
    throw new Error(
      'PostgreSQL cluster PUBLIC CONNECT baseline is not isolated',
    )
  }
}

export const provisionMunicipalityCandidateImportRoleWithClient = async (
  client: Client,
  options: MunicipalityCandidateImportRoleInspectionOptions & {
    readonly credentialExpiresAt: string
    readonly credentialVerifier: string
  },
): Promise<MunicipalityCandidateImportRoleOpenEvidence> => {
  for (const value of [
    options.expectedDatabaseName,
    options.expectedDatabaseOwner,
    options.importRole,
  ]) {
    assertIdentifier(value)
  }
  const identity = await readIdentity(client)
  if (
    identity.databaseName !== options.expectedDatabaseName ||
    identity.databaseOwner !== options.expectedDatabaseOwner ||
    !identity.currentUserIsSuperuser
  ) {
    throw new Error('Candidate import-role provisioning requires bound admin')
  }
  const lockKey = importRoleLockKey({
    databaseName: identity.databaseName,
    importRole: options.importRole,
  })
  const transactionGuard = await client.query<{ readonly active: string }>({
    text: `select set_config(
      'dosvit.candidate_import_role_provisioning_transaction', $1, true
    ) as active`,
    values: [lockKey],
  })
  const retainedGuard = await client.query<{ readonly active: string | null }>(`
    select current_setting(
      'dosvit.candidate_import_role_provisioning_transaction', true
    ) as active
  `)
  if (
    transactionGuard.rows[0]?.active !== lockKey ||
    retainedGuard.rows[0]?.active !== lockKey
  ) {
    throw new Error(
      'Candidate import-role provisioning requires an explicit transaction',
    )
  }
  await client.query({
    text: 'select pg_advisory_xact_lock(hashtextextended($1, 0))',
    values: [lockKey],
  })
  const existing = await client.query<{
    readonly bindingComment: string | null
  }>({
    text: `select shobj_description(role.oid, 'pg_authid') as "bindingComment"
        from pg_roles role where role.rolname = $1`,
    values: [options.importRole],
  })
  const bindingComment = municipalityCandidateImportRoleBindingComment({
    databaseName: identity.databaseName,
    databaseOwner: identity.databaseOwner,
    importRole: options.importRole,
  })
  if (existing.rows[0]) {
    if (existing.rows[0].bindingComment !== bindingComment) {
      throw new Error('Candidate import role collides with another binding')
    }
    // A sealed role is monotonic: it can never be reopened. Rotation is
    // permitted only while the complete current executor boundary is valid.
    const current = await inspectMunicipalityCandidateImportRoleOpenWithClient(
      client,
      options,
    )
    assertMunicipalityCandidateImportRoleOpen(
      current,
      current.fingerprintChecksum,
    )
  }
  const now = Date.now()
  const expiry = Date.parse(options.credentialExpiresAt)
  if (
    !Number.isFinite(expiry) ||
    expiry <= now ||
    expiry - now > maximumImportCredentialLifetimeMilliseconds
  ) {
    throw new Error('Candidate import-role credential validity is unsafe')
  }
  const action = existing.rows[0] ? 'alter role' : 'create role'
  try {
    await client.query(
      `${action} ${escapeIdentifier(options.importRole)} with login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit ${municipalityCandidateImportRoleConnectionLimit} password ${escapeLiteral(options.credentialVerifier)} valid until ${escapeLiteral(options.credentialExpiresAt)}`,
    )
  } catch {
    throw new Error('Candidate import-role credential rotation failed')
  }
  await client.query(
    `comment on role ${escapeIdentifier(options.importRole)} is ${escapeLiteral(bindingComment)}`,
  )
  await removeMemberships(client, options.importRole)
  await resetRoleConfigurations(client, {
    databaseName: identity.databaseName,
    importRole: options.importRole,
  })
  await applyOpenRoleConfigurations(client, {
    databaseName: identity.databaseName,
    importRole: options.importRole,
  })
  await assertNoUnsafePublicPrivileges(client, identity.databaseName)
  await revokeDatabasePrivileges(client, {
    databaseName: identity.databaseName,
    importRole: options.importRole,
  })
  await client.query(
    `revoke all privileges on database ${escapeIdentifier(identity.databaseName)} from public`,
  )
  await client.query(
    `grant connect on database ${escapeIdentifier(identity.databaseName)} to ${escapeIdentifier(options.importRole)}`,
  )
  await revokeObjectPrivileges(client, options.importRole)
  await grantOpenPrivileges(client, options.importRole)
  const evidence = await inspectMunicipalityCandidateImportRoleOpenWithClient(
    client,
    options,
  )
  return assertMunicipalityCandidateImportRoleOpen(
    evidence,
    evidence.fingerprintChecksum,
  )
}

export const inspectMunicipalityCandidateImportRoleSealed = async (
  options: {
    readonly candidateAdmin: ClientConfig
  } & MunicipalityCandidateImportRoleInspectionOptions,
): Promise<MunicipalityCandidateImportRoleSealedEvidence> => {
  const client = new Client({
    ...options.candidateAdmin,
    application_name: 'dosvit-candidate-import-role-sealed-inspection',
    connectionTimeoutMillis:
      options.candidateAdmin.connectionTimeoutMillis ?? 5_000,
  })
  await client.connect()
  try {
    return await inspectMunicipalityCandidateImportRoleSealedWithClient(
      client,
      options,
    )
  } finally {
    await client.end()
  }
}

/**
 * Permanently removes candidate-import authority under one session advisory
 * lock and two transactions. The first transaction commits NOLOGIN and erases
 * the verifier before any session is terminated. The second terminates old
 * sessions, removes every remaining grant, and verifies the deterministic seal.
 * A crash between phases leaves a monotonic, replayable NOLOGIN state.
 */
export const sealMunicipalityCandidateImportRole = async (
  options: {
    readonly candidateAdmin: ClientConfig
  } & MunicipalityCandidateImportRoleInspectionOptions,
): Promise<MunicipalityCandidateImportRoleSealedEvidence> => {
  const client = new Client({
    ...options.candidateAdmin,
    application_name: 'dosvit-candidate-import-role-sealer',
    connectionTimeoutMillis:
      options.candidateAdmin.connectionTimeoutMillis ?? 5_000,
  })
  client.on('error', () => undefined)
  await client.connect()
  let advisoryLockHeld = false
  try {
    const identity = await readIdentity(client)
    if (
      identity.databaseName !== options.expectedDatabaseName ||
      identity.databaseOwner !== options.expectedDatabaseOwner ||
      !identity.currentUserIsSuperuser
    ) {
      throw new Error('Candidate import-role sealing requires bound admin')
    }
    const lockKey = importRoleLockKey({
      databaseName: identity.databaseName,
      importRole: options.importRole,
    })
    await client.query({
      text: 'select pg_advisory_lock(hashtextextended($1, 0))',
      values: [lockKey],
    })
    advisoryLockHeld = true

    // Phase one closes authentication durably. Do not terminate existing
    // sessions until this commit succeeds: otherwise a replacement session
    // could authenticate against the still-visible LOGIN role.
    await client.query('begin')
    try {
      const role = await readRole(client, options.importRole)
      if (
        role.bindingComment !==
        municipalityCandidateImportRoleBindingComment({
          databaseName: identity.databaseName,
          databaseOwner: identity.databaseOwner,
          importRole: options.importRole,
        })
      ) {
        throw new Error('Candidate import-role binding changed before seal')
      }
      await client.query(
        `alter role ${escapeIdentifier(options.importRole)} with nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 0 password null valid until 'infinity'`,
      )
      await client.query('commit')
    } catch (error) {
      await client.query('rollback').catch(() => undefined)
      throw error
    }

    // Phase two is replayable after a partial failure. The session-level lock
    // remains held across the phase boundary, so provisioning cannot reopen the
    // role between the NOLOGIN commit and privilege removal.
    await client.query('begin')
    try {
      await client.query({
        text: `select pg_terminate_backend(pid) from pg_stat_activity
          where usename = $1 and pid <> pg_backend_pid()`,
        values: [options.importRole],
      })
      await removeMemberships(client, options.importRole)
      await resetRoleConfigurations(client, {
        databaseName: identity.databaseName,
        importRole: options.importRole,
      })
      await revokeDatabasePrivileges(client, {
        databaseName: identity.databaseName,
        importRole: options.importRole,
      })
      await revokeObjectPrivileges(client, options.importRole)
      const evidence =
        await inspectMunicipalityCandidateImportRoleSealedWithClient(
          client,
          options,
        )
      await client.query('commit')
      return evidence
    } catch (error) {
      await client.query('rollback').catch(() => undefined)
      throw error
    }
  } finally {
    if (advisoryLockHeld) {
      await client
        .query({
          text: 'select pg_advisory_unlock(hashtextextended($1, 0))',
          values: [
            importRoleLockKey({
              databaseName: options.expectedDatabaseName,
              importRole: options.importRole,
            }),
          ],
        })
        .catch(() => undefined)
    }
    await client.end()
  }
}
