import { createHash } from 'node:crypto'

import { getTableUniqueName, isTable } from 'drizzle-orm'
import { type Client, escapeIdentifier, type QueryResult } from 'pg'

import * as tenantSchema from './tenant/schema'

export type DatabaseSchemaFingerprintLimits = {
  readonly maximumCatalogBytes: number
  readonly maximumContentBytes: number
  readonly maximumContentRowBytes: number
  readonly maximumContentRows: number
  readonly maximumDefinitionBytes: number
  readonly maximumExtensions: number
  readonly maximumGrants: number
  readonly maximumMigrations: number
  readonly maximumRelations: number
  readonly maximumSchemaObjects: number
  readonly maximumSchemas: number
  readonly maximumSequences: number
  readonly maximumPageRows: number
}

export type DatabaseSchemaRelationKind =
  | 'composite-type'
  | 'foreign-table'
  | 'materialized-view'
  | 'partitioned-table'
  | 'table'
  | 'view'

export type DatabaseSchemaFingerprintPolicy = {
  readonly allowedExtensions: readonly string[]
  readonly allowedRelations?:
    | readonly {
        readonly schema: string
        readonly name: string
        readonly kinds: readonly DatabaseSchemaRelationKind[]
      }[]
    | undefined
  readonly allowedSchemas: readonly string[]
  readonly limits: DatabaseSchemaFingerprintLimits
}

export type DatabaseSchemaFingerprint = {
  readonly extensions: readonly {
    readonly name: string
    readonly version: string
    readonly schema: string
    readonly owner: string
    readonly relocatable: boolean
  }[]
  readonly grants: readonly {
    readonly kind: string
    readonly schema: string
    readonly name: string
    readonly grant: string
  }[]
  readonly migrations: readonly {
    readonly id: string
    readonly hash: string
    readonly createdAt: string
  }[]
  readonly relations: readonly {
    readonly schema: string
    readonly name: string
    readonly kind: DatabaseSchemaRelationKind
    readonly persistence: string
    readonly owner: string
    readonly rowSecurity: boolean
    readonly forceRowSecurity: boolean
    readonly isPartition: boolean
    readonly partitionBound: string
    readonly accessMethod: string
    readonly replicaIdentity: string
  }[]
  readonly schemas: readonly {
    readonly name: string
    readonly owner: string
  }[]
  readonly schemaObjects: readonly {
    readonly kind: string
    readonly schema: string
    readonly name: string
    readonly identity: string
    readonly definition: string
    readonly owner: string
  }[]
  readonly sequences: readonly {
    readonly schema: string
    readonly name: string
    readonly dataType: string
    readonly startValue: string
    readonly minimumValue: string
    readonly maximumValue: string
    readonly incrementBy: string
    readonly cycle: boolean
    readonly cacheSize: string
    readonly lastValue: string
    readonly isCalled: boolean
    readonly owner: string
    readonly ownedBy: string
  }[]
}

export type DatabaseContentFingerprint = DatabaseSchemaFingerprint & {
  readonly tables: readonly {
    readonly schema: string
    readonly table: string
    readonly rows: string
    readonly contentHash: string
  }[]
}

export type DatabaseRelationContentFingerprint = {
  readonly rowCount: number
  readonly byteCount: number
  readonly contentHash: string
}

const defaultLimits = {
  maximumCatalogBytes: 64 * 1_024 * 1_024,
  maximumContentBytes: 8 * 1_024 * 1_024 * 1_024,
  maximumContentRowBytes: 1_024 * 1_024,
  maximumContentRows: 10_000_000,
  maximumDefinitionBytes: 1_024 * 1_024,
  maximumExtensions: 16,
  maximumGrants: 20_000,
  maximumMigrations: 1_000,
  maximumRelations: 2_000,
  maximumSchemaObjects: 40_000,
  maximumSchemas: 8,
  maximumSequences: 2_000,
  maximumPageRows: 64,
} as const satisfies DatabaseSchemaFingerprintLimits

export const databaseContentFingerprintPolicy = {
  allowedExtensions: ['plpgsql'],
  allowedSchemas: ['drizzle', 'public'],
  limits: defaultLimits,
} as const satisfies DatabaseSchemaFingerprintPolicy

const tenantRelations = Object.values(tenantSchema)
  .flatMap((value) => (isTable(value) ? [value] : []))
  .map((table) => {
    const [schema, name] = getTableUniqueName(table).split('.')
    if (!schema || !name) {
      throw new Error('Tenant Drizzle table has no canonical relation name')
    }
    return {
      schema,
      name,
      kinds: ['partitioned-table', 'table'] as const,
    }
  })
  .sort((left, right) =>
    `${left.schema}.${left.name}`.localeCompare(
      `${right.schema}.${right.name}`,
    ),
  )

export const municipalityTenantSchemaFingerprintPolicy = {
  ...databaseContentFingerprintPolicy,
  allowedRelations: [
    {
      schema: 'drizzle',
      name: '__drizzle_migrations',
      kinds: ['table'] as const,
    },
    ...tenantRelations,
  ],
} as const satisfies DatabaseSchemaFingerprintPolicy

type SequenceCatalogRow = Omit<
  DatabaseContentFingerprint['sequences'][number],
  'isCalled' | 'lastValue'
>

const identifierPattern = /^[a-z_][a-z0-9_$]*$/u
const relationKinds = new Set<DatabaseSchemaRelationKind>([
  'composite-type',
  'foreign-table',
  'materialized-view',
  'partitioned-table',
  'table',
  'view',
])

const assertUniqueSorted = (
  values: readonly string[],
  description: string,
): void => {
  const sorted = [...values].sort()
  if (
    new Set(values).size !== values.length ||
    values.some((value, index) => value !== sorted[index])
  ) {
    throw new Error(`${description} must be unique and sorted`)
  }
}

const parseSchemaFingerprintPolicy = (
  policy: DatabaseSchemaFingerprintPolicy,
): DatabaseSchemaFingerprintPolicy => {
  assertUniqueSorted(policy.allowedSchemas, 'Allowed database schemas')
  assertUniqueSorted(policy.allowedExtensions, 'Allowed database extensions')
  if (
    policy.allowedSchemas.length === 0 ||
    policy.allowedSchemas.some(
      (schema) =>
        !identifierPattern.test(schema) ||
        schema === 'information_schema' ||
        schema.startsWith('pg_'),
    ) ||
    policy.allowedExtensions.some(
      (extension) => !identifierPattern.test(extension),
    )
  ) {
    throw new Error('Database schema fingerprint allow-list is invalid')
  }
  const countLimits = [
    policy.limits.maximumExtensions,
    policy.limits.maximumGrants,
    policy.limits.maximumMigrations,
    policy.limits.maximumRelations,
    policy.limits.maximumSchemaObjects,
    policy.limits.maximumSchemas,
    policy.limits.maximumSequences,
    policy.limits.maximumPageRows,
  ]
  if (
    countLimits.some(
      (limit) => !Number.isSafeInteger(limit) || limit < 1 || limit > 100_000,
    ) ||
    !Number.isSafeInteger(policy.limits.maximumCatalogBytes) ||
    policy.limits.maximumCatalogBytes < 1 ||
    policy.limits.maximumCatalogBytes > 1_024 * 1_024 * 1_024 ||
    !Number.isSafeInteger(policy.limits.maximumDefinitionBytes) ||
    policy.limits.maximumDefinitionBytes < 1 ||
    policy.limits.maximumDefinitionBytes > policy.limits.maximumCatalogBytes ||
    !Number.isSafeInteger(policy.limits.maximumContentBytes) ||
    policy.limits.maximumContentBytes < 1 ||
    !Number.isSafeInteger(policy.limits.maximumContentRowBytes) ||
    policy.limits.maximumContentRowBytes < 1 ||
    policy.limits.maximumContentRowBytes > policy.limits.maximumContentBytes ||
    !Number.isSafeInteger(policy.limits.maximumContentRows) ||
    policy.limits.maximumContentRows < 1
  ) {
    throw new Error('Database schema fingerprint limits are invalid')
  }
  const relations = policy.allowedRelations ?? []
  const relationKeys = relations.map(({ schema, name }) => `${schema}.${name}`)
  assertUniqueSorted(relationKeys, 'Allowed database relations')
  for (const relation of relations) {
    assertUniqueSorted(relation.kinds, 'Allowed database relation kinds')
    if (
      !policy.allowedSchemas.includes(relation.schema) ||
      !identifierPattern.test(relation.name) ||
      relation.kinds.length === 0 ||
      relation.kinds.some((kind) => !relationKinds.has(kind))
    ) {
      throw new Error('Database schema relation allow-list is invalid')
    }
  }
  return policy
}

const assertBound = (
  count: number,
  maximum: number,
  description: string,
): void => {
  if (count <= maximum) return
  throw new Error(`Database ${description} exceeded its fingerprint bound`)
}

const readSchemas = async (
  client: Client,
  policy: DatabaseSchemaFingerprintPolicy,
): Promise<DatabaseSchemaFingerprint['schemas']> => {
  const result = await client.query<
    DatabaseSchemaFingerprint['schemas'][number]
  >({
    text: `
      with database_owner as (
        select datdba from pg_database where datname = current_database()
      )
      select namespace.nspname::text as name,
        case
          when namespace.nspowner = database_owner.datdba
            or pg_get_userbyid(namespace.nspowner) = 'pg_database_owner'
          then '@database-owner'
          else pg_get_userbyid(namespace.nspowner)
        end::text as owner
      from pg_namespace namespace
      cross join database_owner
      where namespace.nspname <> 'information_schema'
        and namespace.nspname !~ '^pg_'
      order by namespace.nspname
      limit $1
    `,
    values: [policy.limits.maximumSchemas + 1],
  })
  assertBound(
    result.rows.length,
    policy.limits.maximumSchemas,
    'schema inventory',
  )
  const unexpected = result.rows.find(
    ({ name }) => !policy.allowedSchemas.includes(name),
  )
  if (unexpected) {
    throw new Error('Database contains an unexpected non-system schema')
  }
  return result.rows
}

const readExtensions = async (
  client: Client,
  policy: DatabaseSchemaFingerprintPolicy,
): Promise<DatabaseSchemaFingerprint['extensions']> => {
  const result = await client.query<
    DatabaseSchemaFingerprint['extensions'][number]
  >({
    text: `
      with database_owner as (
        select datdba from pg_database where datname = current_database()
      )
      select extension.extname::text as name,
        extension.extversion::text as version,
        namespace.nspname::text as schema,
        case
          when extension.extowner = database_owner.datdba
            or pg_get_userbyid(extension.extowner) = 'pg_database_owner'
          then '@database-owner'
          else pg_get_userbyid(extension.extowner)
        end::text as owner,
        extension.extrelocatable as relocatable
      from pg_extension extension
      join pg_namespace namespace on namespace.oid = extension.extnamespace
      cross join database_owner
      order by extension.extname
      limit $1
    `,
    values: [policy.limits.maximumExtensions + 1],
  })
  assertBound(
    result.rows.length,
    policy.limits.maximumExtensions,
    'extension inventory',
  )
  if (
    result.rows.some(({ name }) => !policy.allowedExtensions.includes(name))
  ) {
    throw new Error('Database contains an unexpected extension')
  }
  return result.rows
}

const readRelations = async (
  client: Client,
  policy: DatabaseSchemaFingerprintPolicy,
): Promise<DatabaseSchemaFingerprint['relations']> => {
  const result = await client.query<
    DatabaseSchemaFingerprint['relations'][number] & {
      readonly partitionBoundBytes: string
    }
  >({
    text: `
      with database_owner as (
        select datdba from pg_database where datname = current_database()
      )
      select namespace.nspname::text as schema,
        relation.relname::text as name,
        case relation.relkind
          when 'r' then 'table'
          when 'p' then 'partitioned-table'
          when 'v' then 'view'
          when 'm' then 'materialized-view'
          when 'f' then 'foreign-table'
          when 'c' then 'composite-type'
        end::text as kind,
        relation.relpersistence::text as persistence,
        case
          when relation.relowner = database_owner.datdba
            or pg_get_userbyid(relation.relowner) = 'pg_database_owner'
          then '@database-owner'
          else pg_get_userbyid(relation.relowner)
        end::text as owner,
        relation.relrowsecurity as "rowSecurity",
        relation.relforcerowsecurity as "forceRowSecurity",
        relation.relispartition as "isPartition",
        case
          when octet_length(
            coalesce(pg_get_expr(relation.relpartbound, relation.oid), '')
          ) <= $2
          then coalesce(pg_get_expr(relation.relpartbound, relation.oid), '')
          else ''
        end::text as "partitionBound",
        octet_length(
          coalesce(pg_get_expr(relation.relpartbound, relation.oid), '')
        )::text as "partitionBoundBytes",
        coalesce(access_method.amname, '')::text as "accessMethod",
        relation.relreplident::text as "replicaIdentity"
      from pg_class relation
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      left join pg_am access_method on access_method.oid = relation.relam
      cross join database_owner
      where namespace.nspname <> 'information_schema'
        and namespace.nspname !~ '^pg_'
        and relation.relkind in ('r', 'p', 'v', 'm', 'f', 'c')
      order by namespace.nspname, relation.relname
      limit $1
    `,
    values: [
      policy.limits.maximumRelations + 1,
      policy.limits.maximumDefinitionBytes,
    ],
  })
  assertBound(
    result.rows.length,
    policy.limits.maximumRelations,
    'relation inventory',
  )
  const rows = result.rows.map(({ partitionBoundBytes, ...relation }) => {
    const byteCount = Number(partitionBoundBytes)
    if (
      !Number.isSafeInteger(byteCount) ||
      byteCount < 0 ||
      byteCount > policy.limits.maximumDefinitionBytes
    ) {
      throw new Error('Database relation exceeded its definition bound')
    }
    return relation
  })
  const allowed = policy.allowedRelations
  if (!allowed) return rows
  const allowedByName = new Map(
    allowed.map((relation) => [
      `${relation.schema}.${relation.name}`,
      new Set(relation.kinds),
    ]),
  )
  if (
    rows.some(
      (relation) =>
        !allowedByName
          .get(`${relation.schema}.${relation.name}`)
          ?.has(relation.kind),
    )
  ) {
    throw new Error('Database contains an unexpected non-system relation')
  }
  return rows
}

const normalizeConstraintDefinition = (definition: string): string =>
  definition
    // PostgreSQL may move this binary-compatible coercion from the array to
    // each element when a pg_dump definition is parsed again. Both catalog
    // forms execute identically, so compare their stable logical form.
    .replaceAll('::character varying::text', '::text')
    .replaceAll('::character varying', '::text')
    .replaceAll(']::text[]', ']')

const readSchemaObjects = async (
  client: Client,
  policy: DatabaseSchemaFingerprintPolicy,
): Promise<DatabaseContentFingerprint['schemaObjects']> => {
  const result = await client.query<
    DatabaseContentFingerprint['schemaObjects'][number] & {
      readonly definitionBytes: string
    }
  >({
    text: `
    with database_owner as (
      select datdba from pg_database where datname = current_database()
    ), schema_objects as (
      select
        'column'::text as kind,
        namespace.nspname::text as schema,
        relation.relname::text as name,
        lpad(
          row_number() over (
            partition by relation.oid
            order by attribute.attnum
          )::text,
          5,
          '0'
        ) || ':' || attribute.attname
          as identity,
        concat_ws(E'\n',
          format_type(attribute.atttypid, attribute.atttypmod),
          attribute.attnotnull::text,
          coalesce(pg_get_expr(default_value.adbin, default_value.adrelid), ''),
          attribute.attidentity::text,
          attribute.attgenerated::text,
          coalesce(collation_row.collname, '')
        ) as definition,
        relation.relowner as owner_oid
      from pg_attribute attribute
      join pg_class relation on relation.oid = attribute.attrelid
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      left join pg_attrdef default_value
        on default_value.adrelid = relation.oid
        and default_value.adnum = attribute.attnum
      left join pg_collation collation_row
        on collation_row.oid = attribute.attcollation
        and attribute.attcollation <> 0
      where namespace.nspname = any($1::text[])
        and relation.relkind in ('r', 'p', 'v', 'm', 'f')
        and attribute.attnum > 0
        and not attribute.attisdropped

      union all

      select
        'constraint', namespace.nspname, relation.relname,
        constraint_row.conname,
        constraint_row.contype::text || E'\n' ||
          pg_get_constraintdef(constraint_row.oid, true),
        relation.relowner
      from pg_constraint constraint_row
      join pg_class relation on relation.oid = constraint_row.conrelid
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = any($1::text[])

      union all

      select
        'index', namespace.nspname, relation.relname, index_relation.relname,
        concat_ws(E'\n',
          index_row.indisprimary::text,
          index_row.indisunique::text,
          index_row.indisvalid::text,
          index_row.indisready::text,
          pg_get_indexdef(index_row.indexrelid, 0, true)
        ),
        index_relation.relowner
      from pg_index index_row
      join pg_class relation on relation.oid = index_row.indrelid
      join pg_class index_relation on index_relation.oid = index_row.indexrelid
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = any($1::text[])

      union all

      select
        case relation.relkind when 'm' then 'materialized-view' else 'view' end,
        namespace.nspname, relation.relname, relation.relname,
        pg_get_viewdef(relation.oid, true),
        relation.relowner
      from pg_class relation
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = any($1::text[])
        and relation.relkind in ('v', 'm')

      union all

      select
        case routine.prokind when 'p' then 'procedure' else 'function' end,
        namespace.nspname, routine.proname,
        routine.proname || '(' || pg_get_function_identity_arguments(routine.oid) || ')',
        pg_get_functiondef(routine.oid),
        routine.proowner
      from pg_proc routine
      join pg_namespace namespace on namespace.oid = routine.pronamespace
      where namespace.nspname = any($1::text[])

      union all

      select
        'trigger', namespace.nspname, relation.relname, trigger.tgname,
        trigger.tgenabled::text || E'\n' || pg_get_triggerdef(trigger.oid, true),
        relation.relowner
      from pg_trigger trigger
      join pg_class relation on relation.oid = trigger.tgrelid
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = any($1::text[])
        and not trigger.tgisinternal

      union all

      select
        case type_row.typtype when 'e' then 'enum' else 'domain' end,
        namespace.nspname, type_row.typname, type_row.typname,
        case type_row.typtype
          when 'e' then ''
          else concat_ws(E'\n',
            format_type(type_row.typbasetype, type_row.typtypmod),
            type_row.typnotnull::text,
            coalesce(type_row.typdefault, '')
          )
        end,
        type_row.typowner
      from pg_type type_row
      join pg_namespace namespace on namespace.oid = type_row.typnamespace
      where namespace.nspname = any($1::text[])
        and type_row.typtype in ('e', 'd')

      union all

      select
        'enum-value', namespace.nspname, type_row.typname,
        lpad(
          row_number() over (
            partition by enum_row.enumtypid order by enum_row.enumsortorder
          )::text,
          5,
          '0'
        ) || ':' || enum_row.enumlabel,
        enum_row.enumlabel,
        type_row.typowner
      from pg_enum enum_row
      join pg_type type_row on type_row.oid = enum_row.enumtypid
      join pg_namespace namespace on namespace.oid = type_row.typnamespace
      where namespace.nspname = any($1::text[])

      union all

      select
        'domain-constraint', namespace.nspname, type_row.typname,
        domain_constraint.conname,
        pg_get_constraintdef(domain_constraint.oid, true),
        type_row.typowner
      from pg_constraint domain_constraint
      join pg_type type_row on type_row.oid = domain_constraint.contypid
      join pg_namespace namespace on namespace.oid = type_row.typnamespace
      where namespace.nspname = any($1::text[])
        and type_row.typtype = 'd'

      union all

      select
        'row-security-policy', namespace.nspname, relation.relname,
        policy_row.polname,
        concat_ws(E'\n',
          policy_row.polcmd::text,
          policy_row.polpermissive::text,
          coalesce(pg_get_expr(policy_row.polqual, policy_row.polrelid), ''),
          coalesce(pg_get_expr(policy_row.polwithcheck, policy_row.polrelid), '')
        ),
        relation.relowner
      from pg_policy policy_row
      join pg_class relation on relation.oid = policy_row.polrelid
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = any($1::text[])

      union all

      select
        'row-security-policy-role', namespace.nspname, relation.relname,
        policy_row.polname || ':' || lpad(
          row_number() over (
            partition by policy_row.oid order by policy_role.role_oid
          )::text,
          5,
          '0'
        ),
        case
          when policy_role.role_oid = 0 then 'PUBLIC'
          else pg_get_userbyid(policy_role.role_oid)
        end,
        relation.relowner
      from pg_policy policy_row
      join pg_class relation on relation.oid = policy_row.polrelid
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      cross join lateral unnest(policy_row.polroles) as policy_role(role_oid)
      where namespace.nspname = any($1::text[])
    )
    select kind, schema, name, identity,
      case when octet_length(definition) <= $3 then definition else '' end
        as definition,
      case
        when owner_oid = database_owner.datdba
          or pg_get_userbyid(owner_oid) = 'pg_database_owner'
        then '@database-owner'
        else pg_get_userbyid(owner_oid)
      end::text as owner,
      octet_length(definition)::text as "definitionBytes"
    from schema_objects
    cross join database_owner
    order by kind, schema, name, identity
    limit $2
  `,
    values: [
      policy.allowedSchemas,
      policy.limits.maximumSchemaObjects + 1,
      policy.limits.maximumDefinitionBytes,
    ],
  })
  assertBound(
    result.rows.length,
    policy.limits.maximumSchemaObjects,
    'schema object inventory',
  )
  return result.rows.map(({ definitionBytes, ...object }) => {
    const byteCount = Number(definitionBytes)
    if (
      !Number.isSafeInteger(byteCount) ||
      byteCount < 0 ||
      byteCount > policy.limits.maximumDefinitionBytes
    ) {
      throw new Error('Database schema object exceeded its definition bound')
    }
    return object.kind === 'constraint' || object.kind === 'domain-constraint'
      ? {
          ...object,
          definition: normalizeConstraintDefinition(object.definition),
        }
      : object
  })
}

const readGrants = async (
  client: Client,
  policy: DatabaseSchemaFingerprintPolicy,
): Promise<DatabaseContentFingerprint['grants']> => {
  const result = await client.query<
    DatabaseContentFingerprint['grants'][number]
  >({
    text: `
    with database_owner as (
      select datdba
      from pg_database
      where datname = current_database()
    ), acl_objects as (
      select
        'schema'::text as kind,
        namespace.nspname::text as schema_name,
        namespace.nspname::text as name,
        namespace.nspacl as acl
      from pg_namespace namespace
      where namespace.nspname = any($1::text[])

      union all

      select
        case relation.relkind when 'S' then 'sequence' else 'relation' end,
        namespace.nspname as schema_name, relation.relname, relation.relacl
      from pg_class relation
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = any($1::text[])
        and relation.relkind in ('r', 'p', 'v', 'm', 'f', 'S')

      union all

      select 'routine', namespace.nspname as schema_name,
        routine.proname || '(' ||
          pg_get_function_identity_arguments(routine.oid) || ')',
        routine.proacl
      from pg_proc routine
      join pg_namespace namespace on namespace.oid = routine.pronamespace
      where namespace.nspname = any($1::text[])

      union all

      select 'column', namespace.nspname as schema_name,
        relation.relname || '.' || attribute.attname,
        attribute.attacl
      from pg_attribute attribute
      join pg_class relation on relation.oid = attribute.attrelid
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = any($1::text[])
        and relation.relkind in ('r', 'p', 'v', 'm', 'f')
        and attribute.attnum > 0
        and not attribute.attisdropped
        and attribute.attacl is not null

      union all

      select 'type', namespace.nspname as schema_name, type_row.typname, type_row.typacl
      from pg_type type_row
      join pg_namespace namespace on namespace.oid = type_row.typnamespace
      where namespace.nspname = any($1::text[])
        and type_row.typtype in ('e', 'd')
    ), grant_rows as (
      select
        acl_object.kind,
        acl_object.schema_name,
        acl_object.name,
        grant_row.grantor,
        grant_row.grantee,
        grant_row.privilege_type,
        grant_row.is_grantable
      from acl_objects acl_object
      cross join lateral aclexplode(acl_object.acl) grant_row
      where acl_object.acl is not null

      union all

      select
        'default-' || default_acl.defaclobjtype::text as kind,
        coalesce(namespace.nspname, '')::text as schema_name,
        pg_get_userbyid(default_acl.defaclrole)::text as name,
        grant_row.grantor,
        grant_row.grantee,
        grant_row.privilege_type,
        grant_row.is_grantable
      from pg_default_acl default_acl
      left join pg_namespace namespace
        on namespace.oid = default_acl.defaclnamespace
      cross join lateral aclexplode(default_acl.defaclacl) grant_row
      where namespace.nspname = any($1::text[])
         or default_acl.defaclnamespace = 0
    )
    select
      kind,
      schema_name as "schema",
      name,
      concat_ws(E'\n',
        case
          when grantee = 0 then 'PUBLIC'
          when grantee = database_owner.datdba
            or pg_get_userbyid(grantee) = 'pg_database_owner'
          then '@database-owner'
          else pg_get_userbyid(grantee)
        end,
        privilege_type,
        is_grantable::text,
        case
          when grantor = database_owner.datdba
            or pg_get_userbyid(grantor) = 'pg_database_owner'
          then '@database-owner'
          else pg_get_userbyid(grantor)
        end
      ) as "grant"
    from grant_rows
    cross join database_owner
    order by kind, "schema", name, "grant"
    limit $2
  `,
    values: [policy.allowedSchemas, policy.limits.maximumGrants + 1],
  })
  assertBound(
    result.rows.length,
    policy.limits.maximumGrants,
    'grant inventory',
  )
  return result.rows
}

const readSequences = async (
  client: Client,
  policy: DatabaseSchemaFingerprintPolicy,
): Promise<DatabaseContentFingerprint['sequences']> => {
  const catalog = await client.query<SequenceCatalogRow>({
    text: `
    with database_owner as (
      select datdba from pg_database where datname = current_database()
    )
    select
      namespace.nspname::text as schema,
      sequence_relation.relname::text as name,
      format_type(sequence_row.seqtypid, null)::text as "dataType",
      sequence_row.seqstart::text as "startValue",
      sequence_row.seqmin::text as "minimumValue",
      sequence_row.seqmax::text as "maximumValue",
      sequence_row.seqincrement::text as "incrementBy",
      sequence_row.seqcycle as cycle,
      sequence_row.seqcache::text as "cacheSize",
      case
        when sequence_relation.relowner = database_owner.datdba
          or pg_get_userbyid(sequence_relation.relowner) = 'pg_database_owner'
        then '@database-owner'
        else pg_get_userbyid(sequence_relation.relowner)
      end::text as owner,
      case
        when owned_relation.oid is null then ''
        else owned_namespace.nspname || '.' || owned_relation.relname || '.' ||
          owned_attribute.attname
      end::text as "ownedBy"
    from pg_sequence sequence_row
    join pg_class sequence_relation on sequence_relation.oid = sequence_row.seqrelid
    join pg_namespace namespace on namespace.oid = sequence_relation.relnamespace
    left join pg_depend dependency
      on dependency.classid = 'pg_class'::regclass
      and dependency.objid = sequence_relation.oid
      and dependency.objsubid = 0
      and dependency.deptype in ('a', 'i')
    left join pg_class owned_relation on owned_relation.oid = dependency.refobjid
    left join pg_namespace owned_namespace on owned_namespace.oid = owned_relation.relnamespace
    left join pg_attribute owned_attribute
      on owned_attribute.attrelid = dependency.refobjid
      and owned_attribute.attnum = dependency.refobjsubid
    cross join database_owner
    where namespace.nspname = any($1::text[])
    order by namespace.nspname, sequence_relation.relname
    limit $2
  `,
    values: [policy.allowedSchemas, policy.limits.maximumSequences + 1],
  })
  assertBound(
    catalog.rows.length,
    policy.limits.maximumSequences,
    'sequence inventory',
  )
  const sequences: DatabaseContentFingerprint['sequences'][number][] = []
  for (const sequence of catalog.rows) {
    const state = await client.query<{
      readonly lastValue: string
      readonly isCalled: boolean
    }>(
      `select last_value::text as "lastValue", is_called as "isCalled"
       from ${escapeIdentifier(sequence.schema)}.${escapeIdentifier(sequence.name)}`,
    )
    const current = state.rows[0]
    if (!current) {
      throw new Error(
        `Sequence ${sequence.schema}.${sequence.name} did not expose state.`,
      )
    }
    sequences.push({ ...sequence, ...current })
  }
  return sequences
}

const readMigrations = async (
  client: Client,
  policy: DatabaseSchemaFingerprintPolicy,
): Promise<DatabaseSchemaFingerprint['migrations']> => {
  const result = await client.query<
    DatabaseSchemaFingerprint['migrations'][number] & {
      readonly hashBytes: string
    }
  >({
    text: `
      select id::text,
        case when octet_length(hash) <= $2 then hash::text else '' end as hash,
        octet_length(hash)::text as "hashBytes",
        created_at::text as "createdAt"
      from drizzle.__drizzle_migrations
      order by id
      limit $1
    `,
    values: [
      policy.limits.maximumMigrations + 1,
      policy.limits.maximumDefinitionBytes,
    ],
  })
  assertBound(
    result.rows.length,
    policy.limits.maximumMigrations,
    'migration inventory',
  )
  return result.rows.map(({ hashBytes, ...migration }) => {
    const byteCount = Number(hashBytes)
    if (
      !Number.isSafeInteger(byteCount) ||
      byteCount < 0 ||
      byteCount > policy.limits.maximumDefinitionBytes
    ) {
      throw new Error('Database migration metadata exceeded its byte bound')
    }
    return migration
  })
}

/**
 * Reads bounded, deterministic application DDL and rejects catalog surfaces
 * outside the caller's explicit schema, extension, and relation allow-lists.
 */
export const fingerprintDatabaseSchema = async (
  client: Client,
  rawPolicy: DatabaseSchemaFingerprintPolicy = databaseContentFingerprintPolicy,
): Promise<DatabaseSchemaFingerprint> => {
  const policy = parseSchemaFingerprintPolicy(rawPolicy)
  const schemas = await readSchemas(client, policy)
  const extensions = await readExtensions(client, policy)
  const relations = await readRelations(client, policy)
  // node-postgres clients serialize work; keeping the catalog reads explicit
  // also avoids relying on deprecated overlapping query calls.
  const schemaObjects = await readSchemaObjects(client, policy)
  const grants = await readGrants(client, policy)
  const sequences = await readSequences(client, policy)
  const migrations = await readMigrations(client, policy)
  const fingerprint = {
    extensions,
    grants,
    migrations,
    relations,
    schemas,
    schemaObjects,
    sequences,
  }
  if (
    Buffer.byteLength(JSON.stringify(fingerprint)) >
    policy.limits.maximumCatalogBytes
  ) {
    throw new Error('Database catalog exceeded its fingerprint byte bound')
  }
  return fingerprint
}

const parseNonnegativeSafeInteger = (
  value: string | undefined,
  description: string,
): number => {
  const parsed = Number(value ?? '-1')
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`Database returned an invalid ${description}`)
  }
  return parsed
}

/**
 * Hashes one relation in deterministic keyset pages. The physical tuple
 * locator is used only to preserve duplicate logical rows between pages and is
 * deliberately excluded from the digest.
 */
export const fingerprintDatabaseRelationContent = async (options: {
  readonly algorithm: 'md5' | 'sha256'
  readonly client: Client
  readonly maximumBytes: number
  readonly maximumPageRows: number
  readonly maximumRowBytes: number
  readonly maximumRows: number
  readonly relation: string
  readonly schema: string
}): Promise<DatabaseRelationContentFingerprint> => {
  const numericBounds = [
    options.maximumBytes,
    options.maximumPageRows,
    options.maximumRowBytes,
    options.maximumRows,
  ]
  if (
    numericBounds.some((value) => !Number.isSafeInteger(value) || value < 1) ||
    options.maximumRowBytes > options.maximumBytes ||
    options.maximumPageRows > 100_000
  ) {
    throw new Error('Database relation fingerprint bounds are invalid')
  }
  const relation = `${escapeIdentifier(options.schema)}.${escapeIdentifier(options.relation)}`
  const size = await options.client.query<{
    readonly rowCount: string
    readonly byteCount: string
    readonly maximumRowBytes: string
  }>(`
    select count(*)::text as "rowCount",
      coalesce(sum(octet_length(value)), 0)::text as "byteCount",
      coalesce(max(octet_length(value)), 0)::text as "maximumRowBytes"
    from (
      select row_to_json(source_row)::text as value
      from ${relation} source_row
    ) content
  `)
  const rowCount = parseNonnegativeSafeInteger(
    size.rows[0]?.rowCount,
    'relation row count',
  )
  const byteCount = parseNonnegativeSafeInteger(
    size.rows[0]?.byteCount,
    'relation byte count',
  )
  const maximumRowBytes = parseNonnegativeSafeInteger(
    size.rows[0]?.maximumRowBytes,
    'maximum serialized row size',
  )
  if (
    rowCount > options.maximumRows ||
    byteCount > options.maximumBytes ||
    maximumRowBytes > options.maximumRowBytes
  ) {
    throw new Error('Database relation exceeded its reviewed fingerprint bound')
  }

  const hash = createHash(options.algorithm)
  let cursorValue: string | null = null
  let cursorRelationOid: string | null = null
  let cursorTupleId: string | null = null
  let observedRows = 0
  let observedBytes = 0
  while (observedRows < rowCount) {
    const page: QueryResult<{
      readonly value: string
      readonly relationOid: string
      readonly tupleId: string
    }> = await options.client.query({
      text: `
        select value, relation_oid::text as "relationOid",
          tuple_id::text as "tupleId"
        from (
          select row_to_json(source_row)::text as value,
            tableoid as relation_oid, ctid as tuple_id
          from ${relation} source_row
        ) content
        where $1::text is null
          or (value, relation_oid, tuple_id) > ($1::text, $2::oid, $3::tid)
        order by value, relation_oid, tuple_id
        limit $4
      `,
      values: [
        cursorValue,
        cursorRelationOid,
        cursorTupleId,
        options.maximumPageRows,
      ],
    })
    if (page.rows.length === 0) {
      throw new Error('Database relation changed during its fingerprint')
    }
    for (const row of page.rows) {
      const bytes = Buffer.byteLength(row.value)
      observedRows += 1
      observedBytes += bytes
      if (
        bytes > options.maximumRowBytes ||
        observedRows > rowCount ||
        observedBytes > byteCount
      ) {
        throw new Error('Database relation changed during its fingerprint')
      }
      hash.update(String(bytes))
      hash.update(':')
      hash.update(row.value)
    }
    const cursor:
      | {
          readonly value: string
          readonly relationOid: string
          readonly tupleId: string
        }
      | undefined = page.rows.at(-1)
    if (!cursor) {
      throw new Error('Database relation pagination cursor is absent')
    }
    cursorValue = cursor.value
    cursorRelationOid = cursor.relationOid
    cursorTupleId = cursor.tupleId
  }
  if (observedRows !== rowCount || observedBytes !== byteCount) {
    throw new Error('Database relation changed during its fingerprint')
  }
  return { rowCount, byteCount, contentHash: hash.digest('hex') }
}

/**
 * Fingerprints logical data plus executable database semantics. Physical pages,
 * statistics, OIDs, and timestamps outside application rows are intentionally
 * excluded; schema objects, ACLs/default privileges, and sequence state are not.
 */
export const fingerprintDatabaseContent = async (
  client: Client,
  policy: DatabaseSchemaFingerprintPolicy = databaseContentFingerprintPolicy,
): Promise<DatabaseContentFingerprint> => {
  const schemaFingerprint = await fingerprintDatabaseSchema(client, policy)
  const tableRelations = schemaFingerprint.relations.filter(({ kind }) =>
    ['table', 'partitioned-table', 'materialized-view'].includes(kind),
  )
  const tables: DatabaseContentFingerprint['tables'][number][] = []
  let remainingRows = policy.limits.maximumContentRows
  let remainingBytes = policy.limits.maximumContentBytes
  for (const { schema, name: table } of tableRelations) {
    const fingerprint = await fingerprintDatabaseRelationContent({
      algorithm: 'md5',
      client,
      maximumBytes: Math.max(remainingBytes, 1),
      maximumPageRows: policy.limits.maximumPageRows,
      maximumRowBytes: Math.min(
        policy.limits.maximumContentRowBytes,
        Math.max(remainingBytes, 1),
      ),
      maximumRows: Math.max(remainingRows, 1),
      relation: table,
      schema,
    })
    remainingRows -= fingerprint.rowCount
    remainingBytes -= fingerprint.byteCount
    if (remainingRows < 0 || remainingBytes < 0) {
      throw new Error('Database content exceeded its fingerprint bound')
    }
    tables.push({
      schema,
      table,
      rows: String(fingerprint.rowCount),
      contentHash: fingerprint.contentHash,
    })
  }
  return {
    ...schemaFingerprint,
    tables,
  }
}
