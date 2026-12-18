import { type Client, escapeIdentifier } from 'pg'
import { z } from 'zod'

import {
  type CanonicalJsonValue,
  checksumCanonicalJson,
} from './canonical-json'
import {
  type DatabaseSchemaFingerprint,
  type DatabaseSchemaFingerprintPolicy,
  type DatabaseSchemaRelationKind,
  fingerprintDatabaseSchema,
} from './database-content-fingerprint'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const identifierSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z_][a-z0-9_$]*$/u)
const relationKindSchema = z.enum([
  'composite-type',
  'foreign-table',
  'materialized-view',
  'partitioned-table',
  'table',
  'view',
])
const componentSchema = z
  .object({
    count: z.number().int().nonnegative().max(100_000),
    checksum: checksumSchema,
  })
  .strict()

const schemaInventorySchema = z
  .object({ name: identifierSchema, owner: z.string().min(1).max(128) })
  .strict()
const extensionInventorySchema = z
  .object({
    name: identifierSchema,
    version: z.string().min(1).max(128),
    schema: identifierSchema,
    owner: z.string().min(1).max(128),
    relocatable: z.boolean(),
  })
  .strict()
const relationInventorySchema = z
  .object({
    schema: identifierSchema,
    name: identifierSchema,
    kind: relationKindSchema,
    persistence: z.string().length(1),
    owner: z.string().min(1).max(128),
    rowSecurity: z.boolean(),
    forceRowSecurity: z.boolean(),
    isPartition: z.boolean(),
    partitionBound: z.string().max(1_048_576),
    accessMethod: z.string().max(63),
    replicaIdentity: z.string().length(1),
  })
  .strict()

const componentNames = [
  'extensions',
  'migrations',
  'relations',
  'schemas',
  'schemaObjects',
  'sequences',
] as const

export const databaseSchemaExpectationSchema = z
  .object({
    kind: z.literal('dosvit-database-schema-expectation/v1'),
    derivation: z
      .object({ kind: z.literal('separately-migrated-clean-reference') })
      .strict(),
    migrationPlanChecksum: checksumSchema,
    fingerprintChecksum: checksumSchema,
    components: z
      .object({
        extensions: componentSchema,
        migrations: componentSchema,
        relations: componentSchema,
        schemas: componentSchema,
        schemaObjects: componentSchema,
        sequences: componentSchema,
      })
      .strict(),
    extensions: z.array(extensionInventorySchema).max(16),
    relations: z.array(relationInventorySchema).max(2_000),
    schemas: z.array(schemaInventorySchema).min(1).max(8),
  })
  .strict()
  .superRefine((expectation, context) => {
    const inventoryKeys = {
      extensions: expectation.extensions.map(({ name }) => name),
      relations: expectation.relations.map(
        ({ schema, name }) => `${schema}.${name}`,
      ),
      schemas: expectation.schemas.map(({ name }) => name),
    }
    for (const [inventory, keys] of Object.entries(inventoryKeys)) {
      const sorted = [...keys].sort()
      if (
        new Set(keys).size !== keys.length ||
        keys.some((key, index) => key !== sorted[index])
      ) {
        context.addIssue({
          code: 'custom',
          message: `Expected database ${inventory} must be unique and sorted`,
          path: [inventory],
        })
      }
    }
    for (const inventory of ['extensions', 'relations', 'schemas'] as const) {
      if (
        expectation.components[inventory].count !==
        expectation[inventory].length
      ) {
        context.addIssue({
          code: 'custom',
          message: `Expected database ${inventory} count is inconsistent`,
          path: ['components', inventory, 'count'],
        })
      }
    }
  })

export type DatabaseSchemaExpectation = z.infer<
  typeof databaseSchemaExpectationSchema
>

export type DatabaseSchemaMigration = {
  readonly id: string
  readonly timestamp: number
  readonly checksum: string
}

export type DatabaseSchemaDefinitionFingerprint = Omit<
  DatabaseSchemaFingerprint,
  'grants' | 'sequences'
> & {
  readonly sequences: readonly Omit<
    DatabaseSchemaFingerprint['sequences'][number],
    'isCalled' | 'lastValue'
  >[]
}

const asCanonical = (value: unknown): CanonicalJsonValue =>
  value as CanonicalJsonValue

export const checksumDatabaseSchemaMigrationPlan = (
  migrations: readonly DatabaseSchemaMigration[],
): string =>
  checksumCanonicalJson(
    asCanonical(
      migrations.map(({ id, timestamp, checksum }) => ({
        id,
        timestamp,
        checksum,
      })),
    ),
  )

/**
 * Removes sequence runtime state and per-municipality ACLs from the reusable
 * migration-derived definition. Both remain in the live evidence fingerprint;
 * runtime grants are admitted through the separately bound role-privilege
 * checksum because preview/writable role names are municipality-specific.
 */
export const databaseSchemaDefinitionFingerprint = (
  fingerprint: DatabaseSchemaFingerprint,
): DatabaseSchemaDefinitionFingerprint => {
  const { grants: _runtimeGrants, sequences, ...definition } = fingerprint
  return {
    ...definition,
    sequences: sequences.map(
      ({ isCalled: _isCalled, lastValue: _lastValue, ...sequence }) => sequence,
    ),
  }
}

const componentEvidence = (
  values: readonly unknown[],
): { readonly count: number; readonly checksum: string } => ({
  count: values.length,
  checksum: checksumCanonicalJson(asCanonical(values)),
})

export const createDatabaseSchemaExpectation = (input: {
  readonly fingerprint: DatabaseSchemaFingerprint
  readonly migrationPlanChecksum: string
}): DatabaseSchemaExpectation => {
  const definition = databaseSchemaDefinitionFingerprint(input.fingerprint)
  const expectation = {
    kind: 'dosvit-database-schema-expectation/v1',
    derivation: { kind: 'separately-migrated-clean-reference' },
    migrationPlanChecksum: input.migrationPlanChecksum,
    fingerprintChecksum: checksumCanonicalJson(asCanonical(definition)),
    components: {
      extensions: componentEvidence(definition.extensions),
      migrations: componentEvidence(definition.migrations),
      relations: componentEvidence(definition.relations),
      schemas: componentEvidence(definition.schemas),
      schemaObjects: componentEvidence(definition.schemaObjects),
      sequences: componentEvidence(definition.sequences),
    },
    extensions: definition.extensions,
    relations: definition.relations,
    schemas: definition.schemas,
  }
  return databaseSchemaExpectationSchema.parse(expectation)
}

/**
 * Produces an expectation from a separately migrated reference database and
 * refuses to bless a catalog whose migration history differs from the plan.
 */
export const deriveDatabaseSchemaExpectationFromAppliedMigrations = async (
  client: Client,
  migrations: readonly DatabaseSchemaMigration[],
  policy: DatabaseSchemaFingerprintPolicy,
  options: {
    readonly candidateDatabaseName: string
    readonly requiredEmptyRelations: readonly {
      readonly schema: string
      readonly name: string
    }[]
  },
): Promise<DatabaseSchemaExpectation> => {
  const identity = await client.query<{ readonly databaseName: string }>(
    'select current_database()::text as "databaseName"',
  )
  if (
    identity.rows.length !== 1 ||
    !identity.rows[0]?.databaseName ||
    identity.rows[0].databaseName === options.candidateDatabaseName
  ) {
    throw new Error(
      'Schema expectation requires a separately migrated reference database',
    )
  }
  const emptyRelationKeys = options.requiredEmptyRelations.map(
    ({ schema, name }) => `${schema}.${name}`,
  )
  if (
    emptyRelationKeys.length === 0 ||
    new Set(emptyRelationKeys).size !== emptyRelationKeys.length ||
    emptyRelationKeys.some(
      (key, index) => key !== [...emptyRelationKeys].sort()[index],
    ) ||
    options.requiredEmptyRelations.some(
      ({ schema, name }) =>
        !/^[a-z_][a-z0-9_$]*$/u.test(schema) ||
        !/^[a-z_][a-z0-9_$]*$/u.test(name),
    )
  ) {
    throw new Error('Schema reference clean-state inventory is invalid')
  }
  for (const relation of options.requiredEmptyRelations) {
    const occupied = await client.query<{ readonly occupied: boolean }>(
      `select exists(
        select 1 from ${escapeIdentifier(relation.schema)}.${escapeIdentifier(relation.name)} limit 1
      ) as occupied`,
    )
    if (occupied.rows[0]?.occupied !== false) {
      throw new Error(
        'Schema expectation reference contains post-migration runtime state',
      )
    }
  }
  const fingerprint = await fingerprintDatabaseSchema(client, policy)
  if (
    fingerprint.migrations.length !== migrations.length ||
    fingerprint.migrations.some((migration, index) => {
      const expected = migrations[index]
      return (
        !expected ||
        migration.hash !== expected.checksum ||
        Number(migration.createdAt) !== expected.timestamp
      )
    })
  ) {
    throw new Error(
      'Reference database migration history differs from the expected plan',
    )
  }
  return createDatabaseSchemaExpectation({
    fingerprint,
    migrationPlanChecksum: checksumDatabaseSchemaMigrationPlan(migrations),
  })
}

export const databaseSchemaPolicyFromExpectation = (
  rawExpectation: unknown,
  basePolicy: DatabaseSchemaFingerprintPolicy,
): DatabaseSchemaFingerprintPolicy => {
  const expectation = databaseSchemaExpectationSchema.parse(rawExpectation)
  const allowedRelations = basePolicy.allowedRelations
    ? new Map(
        basePolicy.allowedRelations.map((relation) => [
          `${relation.schema}.${relation.name}`,
          new Set(relation.kinds),
        ]),
      )
    : null
  if (
    expectation.schemas.some(
      ({ name }) => !basePolicy.allowedSchemas.includes(name),
    ) ||
    expectation.extensions.some(
      ({ name }) => !basePolicy.allowedExtensions.includes(name),
    ) ||
    expectation.relations.some(
      ({ schema, name, kind }) =>
        !allowedRelations?.get(`${schema}.${name}`)?.has(kind),
    )
  ) {
    throw new Error(
      'Expected database inventory exceeds the application schema allow-list',
    )
  }
  return {
    allowedExtensions: expectation.extensions.map(({ name }) => name),
    allowedRelations: expectation.relations.map(({ schema, name, kind }) => ({
      schema,
      name,
      kinds: [kind] as readonly DatabaseSchemaRelationKind[],
    })),
    allowedSchemas: expectation.schemas.map(({ name }) => name),
    limits: basePolicy.limits,
  }
}

export const assertDatabaseSchemaMatchesExpectation = (
  fingerprint: DatabaseSchemaFingerprint,
  rawExpectation: unknown,
): DatabaseSchemaExpectation => {
  const expected = databaseSchemaExpectationSchema.parse(rawExpectation)
  const actual = createDatabaseSchemaExpectation({
    fingerprint,
    migrationPlanChecksum: expected.migrationPlanChecksum,
  })
  for (const inventory of ['schemas', 'extensions', 'relations'] as const) {
    if (
      checksumCanonicalJson(asCanonical(actual[inventory])) !==
      checksumCanonicalJson(asCanonical(expected[inventory]))
    ) {
      throw new Error(
        `Database ${inventory} inventory differs from the migration-derived expectation`,
      )
    }
  }
  for (const component of componentNames) {
    if (
      actual.components[component].count !==
        expected.components[component].count ||
      actual.components[component].checksum !==
        expected.components[component].checksum
    ) {
      throw new Error(
        `Database ${component} component differs from the migration-derived expectation`,
      )
    }
  }
  if (actual.fingerprintChecksum !== expected.fingerprintChecksum) {
    throw new Error(
      'Database schema differs from the migration-derived expectation',
    )
  }
  return expected
}
