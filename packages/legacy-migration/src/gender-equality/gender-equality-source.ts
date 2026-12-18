import { createHash } from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { GenderEqualityImportError } from './gender-equality-error'
import {
  genderEqualityServingCommits,
  type SupportedGenderEqualitySourceVersion,
  selectGenderEqualitySourceAdapter,
} from './gender-equality-version'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObjectSchema = z.string().regex(/^[a-f0-9]{40}$/u)
const legacyIdSchema = z.string().min(1).max(500)
const timestampSchema = z.string().datetime({ offset: true })
const physicalIdentifierSchema = z.string().min(1).max(200)

const physicalColumnSchema = z
  .object({
    name: physicalIdentifierSchema,
    ordinalPosition: z.number().int().positive().max(1_000),
    databaseType: z.string().min(1).max(500),
    nullable: z.boolean(),
    defaultExpression: z.string().max(2_000).nullable(),
    extra: z.string().max(500).nullable(),
    collation: z.string().min(1).max(200).nullable(),
  })
  .strict()

const physicalIndexColumnSchema = z
  .object({
    name: physicalIdentifierSchema,
    position: z.number().int().positive().max(1_000),
    prefixLength: z.number().int().nonnegative().max(65_535).nullable(),
    descending: z.boolean(),
  })
  .strict()

const physicalIndexSchema = z
  .object({
    name: physicalIdentifierSchema,
    kind: z.enum(['primary', 'unique', 'ordinary']),
    columns: z.array(physicalIndexColumnSchema).min(1).max(1_000),
  })
  .strict()

export const genderEqualityPhysicalTableSchema = z
  .object({
    engine: z.string().min(1).max(100),
    collation: z.string().min(1).max(200).nullable(),
    columns: z.array(physicalColumnSchema).min(1).max(1_000),
    indexes: z.array(physicalIndexSchema).max(1_000),
    foreignKeys: z.tuple([]),
  })
  .strict()

const columnSchema = z
  .object({
    name: z.string().min(1).max(200),
    prismaType: z.string().min(1).max(200),
    nullable: z.boolean(),
    identity: z.enum(['none', 'primary-key', 'unique']),
  })
  .strict()

const schemaInventorySchema = z
  .object({
    tables: z
      .object({
        Article: z
          .object({
            columns: z.array(columnSchema).length(6),
            relations: z.tuple([]),
          })
          .strict(),
        Settings: z
          .object({
            columns: z.array(columnSchema).length(5),
            relations: z.tuple([]),
          })
          .strict(),
      })
      .strict(),
    enums: z
      .object({
        STATUS: z.tuple([z.literal('ACTIVE'), z.literal('INACTIVE')]),
      })
      .strict(),
  })
  .strict()

const articleSchema = z
  .object({
    id: legacyIdSchema,
    type: z.string().min(1).max(500),
    body: z.string().max(2_000_000).nullable(),
    status: z.enum(['ACTIVE', 'INACTIVE']),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

const settingsSchema = z
  .object({
    id: legacyIdSchema,
    newsTagId: legacyIdSchema.nullable(),
    documentsTagId: legacyIdSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

const sourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-gender-equality-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        coreAssignment: z
          .object({
            assignmentId: z.number().int().positive(),
            applicationVersionId: z.literal(1142),
            applicationRegistrationId: z.literal(
              '5e85476c-61cc-4eec-b41d-f1ab48aab8d6',
            ),
            slug: z.literal('gender-equality'),
            status: z.enum(['active', 'inactive']),
            favorite: z.boolean(),
            createdAt: timestampSchema,
            updatedAt: timestampSchema,
          })
          .strict(),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.string().min(1).max(120),
        sourceCommit: gitObjectSchema,
        capturedAt: timestampSchema,
        sourceTimezone: z.string().min(1).max(100),
        datamodelTreeFingerprint: gitObjectSchema,
        datamodelBlobFingerprints: z
          .object({
            'articles.graphql': gitObjectSchema,
            'settings.graphql': gitObjectSchema,
          })
          .strict(),
        schemaFingerprint: checksumSchema,
        physicalDatabaseFingerprint: checksumSchema,
        physicalTableFingerprints: z
          .object({ Article: checksumSchema, Settings: checksumSchema })
          .strict(),
        physicalTables: z
          .object({
            Article: genderEqualityPhysicalTableSchema,
            Settings: genderEqualityPhysicalTableSchema,
          })
          .strict(),
        businessTableNames: z.array(z.string().min(1).max(200)).max(20),
        unexpectedBusinessTables: z.array(z.string().min(1).max(200)).max(100),
        abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(100),
        abandonedV1Artifacts: z.array(z.string().min(1).max(500)).max(100),
        sourceCounts: z
          .object({
            Article: z.number().int().nonnegative(),
            Settings: z.number().int().nonnegative(),
          })
          .strict(),
        recordsChecksum: checksumSchema,
      })
      .strict(),
    schemaInventory: schemaInventorySchema,
    records: z
      .object({
        articles: z.array(articleSchema).max(100_000),
        settings: z.array(settingsSchema).max(10_000),
      })
      .strict(),
  })
  .strict()

export type GenderEqualitySourceExport = z.infer<typeof sourceExportSchema>
export type GenderEqualitySourceRecords = GenderEqualitySourceExport['records']
export type GenderEqualityPhysicalTable = z.infer<
  typeof genderEqualityPhysicalTableSchema
>
export type VerifiedGenderEqualitySourceExport = {
  readonly rawChecksum: string
  readonly source: GenderEqualitySourceExport & {
    readonly manifest: GenderEqualitySourceExport['manifest'] & {
      readonly sourceVersion: SupportedGenderEqualitySourceVersion
    }
  }
}

export const genderEqualityDatamodelTreeFingerprint =
  '9c001224b3b397df3ee7bd9c8d12c1881dc167bb'

export const genderEqualityDatamodelBlobFingerprints = {
  'articles.graphql': '687f4d9258741b2a5702b37089895e063062fdf2',
  'settings.graphql': '38cb922d96ab57a49fce0ce8352fd3ef1e70bc4a',
} as const

export const genderEqualitySchemaInventory = {
  tables: {
    Article: {
      columns: [
        {
          name: 'id',
          prismaType: 'ID',
          nullable: false,
          identity: 'primary-key',
        },
        {
          name: 'body',
          prismaType: 'String',
          nullable: true,
          identity: 'none',
        },
        {
          name: 'status',
          prismaType: 'STATUS',
          nullable: false,
          identity: 'none',
        },
        {
          name: 'type',
          prismaType: 'String',
          nullable: false,
          identity: 'unique',
        },
        {
          name: 'createdAt',
          prismaType: 'DateTime',
          nullable: false,
          identity: 'none',
        },
        {
          name: 'updatedAt',
          prismaType: 'DateTime',
          nullable: false,
          identity: 'none',
        },
      ],
      relations: [],
    },
    Settings: {
      columns: [
        {
          name: 'id',
          prismaType: 'ID',
          nullable: false,
          identity: 'primary-key',
        },
        {
          name: 'newsTagId',
          prismaType: 'ID',
          nullable: true,
          identity: 'none',
        },
        {
          name: 'documentsTagId',
          prismaType: 'ID',
          nullable: true,
          identity: 'none',
        },
        {
          name: 'createdAt',
          prismaType: 'DateTime',
          nullable: false,
          identity: 'none',
        },
        {
          name: 'updatedAt',
          prismaType: 'DateTime',
          nullable: false,
          identity: 'none',
        },
      ],
      relations: [],
    },
  },
  enums: { STATUS: ['ACTIVE', 'INACTIVE'] },
} as const

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

const assertUnique = (
  values: readonly string[],
  code: string,
  message: string,
): void => {
  if (new Set(values).size !== values.length) {
    throw new GenderEqualityImportError(code, message)
  }
}

const assertPhysicalTable = (
  name: 'Article' | 'Settings',
  table: GenderEqualityPhysicalTable,
): void => {
  const expectedColumns = genderEqualitySchemaInventory.tables[name].columns
    .map(({ name: columnName }) => columnName)
    .sort()
  const columnNames = table.columns.map(({ name: columnName }) => columnName)
  assertUnique(
    columnNames,
    'GENDER_EQUALITY_PHYSICAL_COLUMN_INVENTORY_INVALID',
    'Gender Equality physical schema contains duplicate columns',
  )
  if (
    table.columns.some(
      ({ ordinalPosition }, index) => ordinalPosition !== index + 1,
    )
  ) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_PHYSICAL_COLUMN_ORDER_INVALID',
      'Gender Equality physical columns are not in contiguous ordinal order',
    )
  }
  if (!sameJson([...columnNames].sort(), expectedColumns)) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_PHYSICAL_COLUMN_INVENTORY_MISMATCH',
      'Gender Equality physical columns differ from the reviewed model',
    )
  }
  const localColumns = new Set(columnNames)
  const indexNames = table.indexes.map(({ name: indexName }) => indexName)
  assertUnique(
    indexNames,
    'GENDER_EQUALITY_PHYSICAL_INDEX_INVENTORY_INVALID',
    'Gender Equality physical schema contains duplicate indexes',
  )
  if (!sameJson(indexNames, [...indexNames].sort())) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_PHYSICAL_INDEX_ORDER_INVALID',
      'Gender Equality physical indexes are not in canonical name order',
    )
  }
  if (table.indexes.filter(({ kind }) => kind === 'primary').length !== 1) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_PHYSICAL_PRIMARY_KEY_INVALID',
      'Gender Equality physical table must contain one primary index',
    )
  }
  for (const index of table.indexes) {
    const names = index.columns.map(({ name: columnName }) => columnName)
    assertUnique(
      names,
      'GENDER_EQUALITY_PHYSICAL_INDEX_INVENTORY_INVALID',
      'Gender Equality physical index contains duplicate columns',
    )
    if (
      index.columns.some(
        ({ position }, columnIndex) => position !== columnIndex + 1,
      ) ||
      names.some((columnName) => !localColumns.has(columnName))
    ) {
      throw new GenderEqualityImportError(
        'GENDER_EQUALITY_PHYSICAL_INDEX_INVALID',
        'Gender Equality physical index order or column reference is invalid',
      )
    }
  }
  const idPrimary = table.indexes.some(
    (index) =>
      index.kind === 'primary' &&
      index.columns.length === 1 &&
      index.columns[0]?.name === 'id',
  )
  const typeUnique =
    name === 'Settings' ||
    table.indexes.some(
      (index) =>
        index.kind === 'unique' &&
        index.columns.length === 1 &&
        index.columns[0]?.name === 'type',
    )
  if (!idPrimary || !typeUnique) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_PHYSICAL_IDENTITY_MISMATCH',
      'Gender Equality physical keys differ from the reviewed model',
    )
  }
}

const assertPhysicalFingerprints = (
  source: GenderEqualitySourceExport,
): void => {
  const tableNames = ['Article', 'Settings'] as const
  for (const tableName of tableNames) {
    const table = source.manifest.physicalTables[tableName]
    assertPhysicalTable(tableName, table)
    if (
      source.manifest.physicalTableFingerprints[tableName] !==
      checksumJson(asJson(table))
    ) {
      throw new GenderEqualityImportError(
        'GENDER_EQUALITY_PHYSICAL_TABLE_FINGERPRINT_MISMATCH',
        'Gender Equality physical table fingerprint does not match its descriptor',
      )
    }
  }
  const expectedDatabaseFingerprint = checksumJson(
    tableNames.map((table) => ({
      table,
      fingerprint: source.manifest.physicalTableFingerprints[table],
    })),
  )
  if (
    source.manifest.physicalDatabaseFingerprint !== expectedDatabaseFingerprint
  ) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_PHYSICAL_DATABASE_FINGERPRINT_MISMATCH',
      'Gender Equality physical database fingerprint is inconsistent',
    )
  }
}

export const canonicalGenderEqualityPhysicalTableFingerprints = (
  tables: GenderEqualitySourceExport['manifest']['physicalTables'],
): GenderEqualitySourceExport['manifest']['physicalTableFingerprints'] => ({
  Article: checksumJson(asJson(tables.Article)),
  Settings: checksumJson(asJson(tables.Settings)),
})

export const canonicalGenderEqualityPhysicalDatabaseFingerprint = (
  fingerprints: GenderEqualitySourceExport['manifest']['physicalTableFingerprints'],
): string =>
  checksumJson([
    { table: 'Article', fingerprint: fingerprints.Article },
    { table: 'Settings', fingerprint: fingerprints.Settings },
  ])

export const genderEqualitySchemaFingerprint = checksumJson(
  asJson(genderEqualitySchemaInventory),
)

export const checksumGenderEqualitySourceRecords = (
  records: GenderEqualitySourceRecords,
): string => checksumJson(asJson(records))

const assertTimezone = (timezone: string): void => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_SOURCE_TIMEZONE_INVALID',
      'Gender Equality source timezone is not a supported IANA zone',
    )
  }
}

export const parseGenderEqualitySourceExport = (
  input: unknown,
): VerifiedGenderEqualitySourceExport['source'] => {
  const parsed = sourceExportSchema.safeParse(input)
  if (!parsed.success) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_EXPORT_SHAPE_INVALID',
      'Gender Equality source export does not match the strict reviewed shape',
    )
  }
  const source = parsed.data
  const sourceVersion = selectGenderEqualitySourceAdapter(
    source.manifest.sourceVersion,
  )
  if (
    source.manifest.sourceCommit !== genderEqualityServingCommits[sourceVersion]
  ) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_SOURCE_COMMIT_MISMATCH',
      'Gender Equality source commit does not match beta.2',
    )
  }
  if (
    source.manifest.datamodelTreeFingerprint !==
      genderEqualityDatamodelTreeFingerprint ||
    !sameJson(
      source.manifest.datamodelBlobFingerprints,
      genderEqualityDatamodelBlobFingerprints,
    )
  ) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_DATAMODEL_FINGERPRINT_MISMATCH',
      'Gender Equality datamodel fingerprints do not match the reviewed tree',
    )
  }
  if (
    source.manifest.schemaFingerprint !== genderEqualitySchemaFingerprint ||
    !sameJson(source.schemaInventory, genderEqualitySchemaInventory)
  ) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_SCHEMA_FINGERPRINT_MISMATCH',
      'Gender Equality normalized schema does not match beta.2',
    )
  }
  if (!sameJson(source.manifest.businessTableNames, ['Article', 'Settings'])) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_TABLE_INVENTORY_MISMATCH',
      'Gender Equality business table inventory must contain Article and Settings only',
    )
  }
  assertPhysicalFingerprints(source)
  if (
    source.manifest.featureAssignment !== source.manifest.coreAssignment.status
  ) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_CORE_ASSIGNMENT_MISMATCH',
      'Gender Equality feature state differs from its authoritative Core row',
    )
  }
  if (
    source.manifest.sourceCounts.Article !== source.records.articles.length ||
    source.manifest.sourceCounts.Settings !== source.records.settings.length
  ) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_SOURCE_COUNT_MISMATCH',
      'Gender Equality source counts do not match the complete export',
    )
  }
  if (
    checksumGenderEqualitySourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_RECORDS_CHECKSUM_MISMATCH',
      'Gender Equality records do not match their embedded checksum',
    )
  }
  assertTimezone(source.manifest.sourceTimezone)
  return {
    ...source,
    manifest: { ...source.manifest, sourceVersion },
  }
}

export const parseGenderEqualitySourceExportJson = (
  rawJson: string,
): VerifiedGenderEqualitySourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_EXPORT_JSON_INVALID',
      'Gender Equality source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseGenderEqualitySourceExport(input),
  }
}
