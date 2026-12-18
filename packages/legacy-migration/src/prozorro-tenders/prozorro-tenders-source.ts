import { createHash } from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { ProzorroTendersImportError } from './prozorro-tenders-error'
import {
  prozorroTendersServingCommits,
  type SupportedProzorroTendersSourceVersion,
  selectProzorroTendersSourceAdapter,
} from './prozorro-tenders-version'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObjectSchema = z.string().regex(/^[a-f0-9]{40}$/u)
const legacyIdSchema = z.string().min(1).max(500)
const timestampSchema = z.string().datetime({ offset: true })
const nullableTimestampSchema = timestampSchema.nullable()
const requiredSourceString = z.string().min(1).max(100_000)
const nullableSourceString = z.string().max(100_000).nullable()
const canonicalDecimalSchema = z
  .string()
  .max(128)
  .regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u)
const nonnegativeDecimalSchema = z
  .string()
  .max(128)
  .regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/u)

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
const physicalForeignKeySchema = z
  .object({
    name: physicalIdentifierSchema,
    columns: z.array(physicalIdentifierSchema).min(1).max(1_000),
    referencedTable: physicalIdentifierSchema,
    referencedColumns: z.array(physicalIdentifierSchema).min(1).max(1_000),
    updateRule: z.string().min(1).max(100),
    deleteRule: z.string().min(1).max(100),
  })
  .strict()
export const prozorroTendersPhysicalTableSchema = z
  .object({
    engine: z.string().min(1).max(100),
    collation: z.string().min(1).max(200).nullable(),
    columns: z.array(physicalColumnSchema).min(1).max(1_000),
    indexes: z.array(physicalIndexSchema).min(1).max(1_000),
    foreignKeys: z.array(physicalForeignKeySchema).max(1_000),
  })
  .strict()

const inventoryColumnSchema = z
  .object({
    name: physicalIdentifierSchema,
    prismaType: z.string().min(1).max(200),
    nullable: z.boolean(),
    identity: z.enum(['none', 'primary-key', 'unique']),
  })
  .strict()
const inventoryTableSchema = z
  .object({
    columns: z.array(inventoryColumnSchema).min(1).max(1_000),
    relations: z.tuple([]),
  })
  .strict()
const schemaInventorySchema = z
  .object({
    tables: z
      .object({
        Settings: inventoryTableSchema,
        TenderEntry: inventoryTableSchema,
        Updater: inventoryTableSchema,
      })
      .strict(),
    enums: z.object({}).strict(),
  })
  .strict()

const tenderEntrySchema = z
  .object({
    id: legacyIdSchema,
    owner_id: legacyIdSchema.nullable(),
    owner_type: z.string().min(1).max(200).nullable(),
    procuringEntityEDR: z.string().min(1).max(32),
    prozorroId: z.string().min(1).max(200),
    tenderID: z.string().min(1).max(200),
    procurementMethod: requiredSourceString,
    procurementMethodType: requiredSourceString,
    status: requiredSourceString,
    tenderPeriodStartDate: nullableTimestampSchema,
    tenderPeriodEndDate: nullableTimestampSchema,
    numberOfBids: z.number().int().nonnegative().nullable(),
    description: nullableSourceString,
    title: requiredSourceString,
    minimalStepCurrency: nullableSourceString,
    minimalStepAmount: nonnegativeDecimalSchema.nullable(),
    minimalStepValueAddedTaxIncluded: z.boolean().nullable(),
    valueCurrency: nullableSourceString,
    valueAmount: nonnegativeDecimalSchema.nullable(),
    valueValueAddedTaxIncluded: z.boolean().nullable(),
    submissionMethod: nullableSourceString,
    enquiryPeriodStartDate: nullableTimestampSchema,
    enquiryPeriodEndDate: nullableTimestampSchema,
    owner: requiredSourceString,
    dateModified: timestampSchema,
    awardCriteria: nullableSourceString,
    complaintPeriodStartDate: nullableTimestampSchema,
    complaintPeriodEndDate: nullableTimestampSchema,
    next_check: nullableTimestampSchema,
    maxAwardsCount: z.number().int().nonnegative().nullable(),
    title_en: nullableSourceString,
    agreementDuration: nullableSourceString,
    description_en: nullableSourceString,
    date: nullableTimestampSchema,
    minimalStepPercentage: nullableSourceString,
    cause: nullableSourceString,
    causeDescription: nullableSourceString,
    mainProcurementCategory: nullableSourceString,
    guaranteeCurrency: nullableSourceString,
    guaranteeAmount: nonnegativeDecimalSchema.nullable(),
    awardPeriodStartDate: nullableTimestampSchema,
    awardPeriodEndDate: nullableTimestampSchema,
    auctionUrl: nullableSourceString,
    auctionPeriodStartDate: nullableTimestampSchema,
    auctionPeriodEndDate: nullableTimestampSchema,
    dialogueID: nullableSourceString,
    NBUdiscountRate: canonicalDecimalSchema.nullable(),
    yearlyPaymentsPercentageRange: canonicalDecimalSchema.nullable(),
    minValueCurrency: nullableSourceString,
    minValueAmount: nonnegativeDecimalSchema.nullable(),
    minValueValueAddedTaxIncluded: z.boolean().nullable(),
    fundingKind: nullableSourceString,
    noticePublicationDate: nullableTimestampSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

const settingsSchema = z
  .object({
    id: legacyIdSchema,
    documentsTag: legacyIdSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()
const updaterSchema = z
  .object({
    id: legacyIdSchema,
    lastUpdate: nullableTimestampSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

const sourceCountsSchema = z
  .object({
    Settings: z.number().int().nonnegative(),
    TenderEntry: z.number().int().nonnegative(),
    Updater: z.number().int().nonnegative(),
  })
  .strict()

const sourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-prozorro-tenders-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        coreAssignment: z
          .object({
            assignmentId: z.number().int().positive(),
            applicationVersionId: z.union([z.literal(1159), z.literal(1209)]),
            applicationRegistrationId: z.enum([
              '533e180e-e552-45cd-8123-060d63aa6407',
              '15c0db04-39ff-47ad-bc47-74b425a39fa6',
            ]),
            slug: z.literal('prozorro-tenders'),
            status: z.enum(['active', 'inactive']),
            favorite: z.boolean(),
            migrateFromAssignmentId: z.number().int().positive().nullable(),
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
            'settings.graphql': gitObjectSchema,
            'tender.graphql': gitObjectSchema,
            'updater.graphql': gitObjectSchema,
          })
          .strict(),
        schemaFingerprint: checksumSchema,
        physicalDatabaseFingerprint: checksumSchema,
        physicalTableFingerprints: z
          .object({
            Settings: checksumSchema,
            TenderEntry: checksumSchema,
            Updater: checksumSchema,
          })
          .strict(),
        physicalTables: z
          .object({
            Settings: prozorroTendersPhysicalTableSchema,
            TenderEntry: prozorroTendersPhysicalTableSchema,
            Updater: prozorroTendersPhysicalTableSchema,
          })
          .strict(),
        businessTableNames: z.array(physicalIdentifierSchema).max(20),
        unexpectedBusinessTables: z.array(physicalIdentifierSchema).max(100),
        abandonedPrefixedTables: z.array(physicalIdentifierSchema).max(1_000),
        sourceCounts: sourceCountsSchema,
        recordsChecksum: checksumSchema,
      })
      .strict(),
    schemaInventory: schemaInventorySchema,
    records: z
      .object({
        settings: z.array(settingsSchema).max(10_000),
        tenders: z.array(tenderEntrySchema).max(1_000_000),
        updaters: z.array(updaterSchema).max(10_000),
      })
      .strict(),
  })
  .strict()

export type ProzorroTendersSourceExport = z.infer<typeof sourceExportSchema>
export type ProzorroTendersSourceRecords =
  ProzorroTendersSourceExport['records']
export type ProzorroTendersPhysicalTable = z.infer<
  typeof prozorroTendersPhysicalTableSchema
>
export type VerifiedProzorroTendersSourceExport = {
  readonly rawChecksum: string
  readonly source: ProzorroTendersSourceExport & {
    readonly manifest: ProzorroTendersSourceExport['manifest'] & {
      readonly sourceVersion: SupportedProzorroTendersSourceVersion
    }
  }
}

const column = (
  name: string,
  prismaType: string,
  nullable: boolean,
  identity: 'none' | 'primary-key' | 'unique' = 'none',
) => ({ name, prismaType, nullable, identity })

export const prozorroTendersSchemaInventory = {
  tables: {
    Settings: {
      columns: [
        column('id', 'ID', false, 'primary-key'),
        column('documentsTag', 'ID', true),
        column('createdAt', 'DateTime', false),
        column('updatedAt', 'DateTime', false),
      ],
      relations: [],
    },
    TenderEntry: {
      columns: [
        column('id', 'ID', false, 'primary-key'),
        column('owner_id', 'ID', true),
        column('owner_type', 'String', true),
        column('procuringEntityEDR', 'String', false),
        column('prozorroId', 'String', false, 'unique'),
        column('tenderID', 'String', false, 'unique'),
        column('procurementMethod', 'String', false),
        column('procurementMethodType', 'String', false),
        column('status', 'String', false),
        column('tenderPeriodStartDate', 'DateTime', true),
        column('tenderPeriodEndDate', 'DateTime', true),
        column('numberOfBids', 'Int', true),
        column('description', 'String', true),
        column('title', 'String', false),
        column('minimalStepCurrency', 'String', true),
        column('minimalStepAmount', 'Float', true),
        column('minimalStepValueAddedTaxIncluded', 'Boolean', true),
        column('valueCurrency', 'String', true),
        column('valueAmount', 'Float', true),
        column('valueValueAddedTaxIncluded', 'Boolean', true),
        column('submissionMethod', 'String', true),
        column('enquiryPeriodStartDate', 'DateTime', true),
        column('enquiryPeriodEndDate', 'DateTime', true),
        column('owner', 'String', false),
        column('dateModified', 'DateTime', false),
        column('awardCriteria', 'String', true),
        column('complaintPeriodStartDate', 'DateTime', true),
        column('complaintPeriodEndDate', 'DateTime', true),
        column('next_check', 'DateTime', true),
        column('maxAwardsCount', 'Int', true),
        column('title_en', 'String', true),
        column('agreementDuration', 'String', true),
        column('description_en', 'String', true),
        column('date', 'String', true),
        column('minimalStepPercentage', 'String', true),
        column('cause', 'String', true),
        column('causeDescription', 'String', true),
        column('mainProcurementCategory', 'String', true),
        column('guaranteeCurrency', 'String', true),
        column('guaranteeAmount', 'Float', true),
        column('awardPeriodStartDate', 'DateTime', true),
        column('awardPeriodEndDate', 'DateTime', true),
        column('auctionUrl', 'String', true),
        column('auctionPeriodStartDate', 'DateTime', true),
        column('auctionPeriodEndDate', 'DateTime', true),
        column('dialogueID', 'String', true),
        column('NBUdiscountRate', 'Float', true),
        column('yearlyPaymentsPercentageRange', 'Float', true),
        column('minValueCurrency', 'String', true),
        column('minValueAmount', 'Float', true),
        column('minValueValueAddedTaxIncluded', 'Boolean', true),
        column('fundingKind', 'String', true),
        column('noticePublicationDate', 'DateTime', true),
        column('createdAt', 'DateTime', false),
        column('updatedAt', 'DateTime', false),
      ],
      relations: [],
    },
    Updater: {
      columns: [
        column('id', 'ID', false, 'primary-key'),
        column('lastUpdate', 'DateTime', true),
        column('createdAt', 'DateTime', false),
        column('updatedAt', 'DateTime', false),
      ],
      relations: [],
    },
  },
  enums: {},
} as const

export const prozorroTendersDatamodelTreeFingerprint =
  'da2fe96ab35437664b5f2e8375fcceae4dd01db9'
export const prozorroTendersDatamodelBlobFingerprints = {
  'settings.graphql': '4eab512c7d7028d9d47dd831bfd9d10d73a9c8ea',
  'tender.graphql': 'c82bd65c3aa0e6ffb841f15e6d2c51576efca838',
  'updater.graphql': '58106c321d04aa03bf52b3fe2803a9c31dd34521',
} as const

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

export const prozorroTendersSchemaFingerprint = checksumJson(
  asJson(prozorroTendersSchemaInventory),
)
export const prozorroTendersServingTableNames = Object.keys(
  prozorroTendersSchemaInventory.tables,
).sort() as readonly (keyof typeof prozorroTendersSchemaInventory.tables)[]

export const checksumProzorroTendersSourceRecords = (
  records: ProzorroTendersSourceRecords,
): string => checksumJson(asJson(records))

export const expectedProzorroTendersSourceCounts = (
  records: ProzorroTendersSourceRecords,
): ProzorroTendersSourceExport['manifest']['sourceCounts'] => ({
  Settings: records.settings.length,
  TenderEntry: records.tenders.length,
  Updater: records.updaters.length,
})

export const canonicalProzorroTendersPhysicalTableFingerprints = (
  tables: Readonly<Record<string, ProzorroTendersPhysicalTable>>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(tables).map(([name, table]) => [
      name,
      checksumJson(asJson(table)),
    ]),
  )

const assertUnique = (
  values: readonly string[],
  code: string,
  message: string,
): void => {
  if (new Set(values).size !== values.length) {
    throw new ProzorroTendersImportError(code, message)
  }
}

const assertPhysicalTable = (
  name: keyof typeof prozorroTendersSchemaInventory.tables,
  table: ProzorroTendersPhysicalTable,
): void => {
  const expected = prozorroTendersSchemaInventory.tables[name].columns
  const expectedNames = expected.map(({ name: columnName }) => columnName)
  const names = table.columns.map(({ name: columnName }) => columnName)
  assertUnique(
    names,
    'PROZORRO_TENDERS_PHYSICAL_COLUMN_INVENTORY_INVALID',
    'Prozorro Tenders physical table contains duplicate columns',
  )
  if (
    table.columns.some(
      ({ ordinalPosition }, index) => ordinalPosition !== index + 1,
    )
  ) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_PHYSICAL_COLUMN_ORDER_INVALID',
      'Prozorro Tenders physical columns are not in contiguous ordinal order',
    )
  }
  if (!sameJson([...names].sort(), [...expectedNames].sort())) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_PHYSICAL_COLUMN_INVENTORY_MISMATCH',
      'Prozorro Tenders physical columns differ from the reviewed serving model',
    )
  }
  for (const physical of table.columns) {
    const logical = expected.find(
      ({ name: columnName }) => columnName === physical.name,
    )
    if (!logical || logical.nullable !== physical.nullable) {
      throw new ProzorroTendersImportError(
        'PROZORRO_TENDERS_PHYSICAL_NULLABILITY_MISMATCH',
        'Prozorro Tenders physical nullability differs from the reviewed serving model',
      )
    }
  }
  const indexNames = table.indexes.map(({ name: indexName }) => indexName)
  assertUnique(
    indexNames,
    'PROZORRO_TENDERS_PHYSICAL_INDEX_INVENTORY_INVALID',
    'Prozorro Tenders physical table contains duplicate index names',
  )
  if (!sameJson(indexNames, [...indexNames].sort())) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_PHYSICAL_INDEX_ORDER_INVALID',
      'Prozorro Tenders physical indexes are not in canonical name order',
    )
  }
  const localColumns = new Set(names)
  for (const index of table.indexes) {
    const indexedNames = index.columns.map(({ name: columnName }) => columnName)
    assertUnique(
      indexedNames,
      'PROZORRO_TENDERS_PHYSICAL_INDEX_INVENTORY_INVALID',
      'Prozorro Tenders physical index contains duplicate columns',
    )
    if (
      index.columns.some(
        ({ position }, columnIndex) => position !== columnIndex + 1,
      )
    ) {
      throw new ProzorroTendersImportError(
        'PROZORRO_TENDERS_PHYSICAL_INDEX_ORDER_INVALID',
        'Prozorro Tenders physical index columns are not contiguous',
      )
    }
    if (indexedNames.some((columnName) => !localColumns.has(columnName))) {
      throw new ProzorroTendersImportError(
        'PROZORRO_TENDERS_PHYSICAL_INDEX_COLUMN_UNKNOWN',
        'Prozorro Tenders physical index references an unknown column',
      )
    }
  }
  const requiredIdentities = expected.filter(
    ({ identity }) => identity !== 'none',
  )
  for (const identity of requiredIdentities) {
    const expectedKind =
      identity.identity === 'primary-key' ? 'primary' : 'unique'
    const matched = table.indexes.some(
      (index) =>
        index.kind === expectedKind &&
        index.columns.length === 1 &&
        index.columns[0]?.name === identity.name,
    )
    if (!matched) {
      throw new ProzorroTendersImportError(
        'PROZORRO_TENDERS_PHYSICAL_IDENTITY_MISMATCH',
        'Prozorro Tenders physical table lacks a reviewed identity index',
      )
    }
  }
  if (table.foreignKeys.length !== 0) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_PHYSICAL_FOREIGN_KEY_UNEXPECTED',
      'Prozorro Tenders serving model has no business-table foreign keys',
    )
  }
}

const assertCoreAssignment = (
  source: ProzorroTendersSourceExport,
  version: SupportedProzorroTendersSourceVersion,
): void => {
  const expected =
    version === '1.0.3-beta.2'
      ? {
          applicationVersionId: 1159,
          applicationRegistrationId: '533e180e-e552-45cd-8123-060d63aa6407',
        }
      : {
          applicationVersionId: 1209,
          applicationRegistrationId: '15c0db04-39ff-47ad-bc47-74b425a39fa6',
        }
  if (
    source.manifest.coreAssignment.applicationVersionId !==
      expected.applicationVersionId ||
    source.manifest.coreAssignment.applicationRegistrationId !==
      expected.applicationRegistrationId ||
    source.manifest.coreAssignment.status !== source.manifest.featureAssignment
  ) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_CORE_ASSIGNMENT_MISMATCH',
      'Prozorro Tenders Core assignment does not identify the selected serving version and state',
    )
  }
}

export const parseProzorroTendersSourceExport = (
  input: unknown,
): VerifiedProzorroTendersSourceExport['source'] => {
  const parsed = sourceExportSchema.safeParse(input)
  if (!parsed.success) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_SOURCE_SHAPE_INVALID',
      'Prozorro Tenders export does not match the strict full-snapshot shape',
    )
  }
  const source = parsed.data
  const sourceVersion = selectProzorroTendersSourceAdapter(
    source.manifest.sourceVersion,
  )
  if (
    source.manifest.sourceCommit !==
    prozorroTendersServingCommits[sourceVersion]
  ) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_SOURCE_COMMIT_MISMATCH',
      'Prozorro Tenders source commit does not match the selected serving tag',
    )
  }
  assertCoreAssignment(source, sourceVersion)
  if (
    source.manifest.datamodelTreeFingerprint !==
      prozorroTendersDatamodelTreeFingerprint ||
    !sameJson(
      source.manifest.datamodelBlobFingerprints,
      prozorroTendersDatamodelBlobFingerprints,
    )
  ) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_DATAMODEL_FINGERPRINT_MISMATCH',
      'Prozorro Tenders checked-in serving datamodel identity does not match',
    )
  }
  if (
    !sameJson(source.schemaInventory, prozorroTendersSchemaInventory) ||
    source.manifest.schemaFingerprint !== prozorroTendersSchemaFingerprint
  ) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_SCHEMA_FINGERPRINT_MISMATCH',
      'Prozorro Tenders logical schema differs from the reviewed serving model',
    )
  }
  if (
    !sameJson(
      [...source.manifest.businessTableNames].sort(),
      prozorroTendersServingTableNames,
    ) ||
    source.manifest.unexpectedBusinessTables.length !== 0 ||
    source.manifest.abandonedPrefixedTables.length !== 0
  ) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_TABLE_INVENTORY_MISMATCH',
      'Prozorro Tenders export has missing, unknown, or abandoned business tables',
    )
  }
  const tableNames = Object.keys(source.manifest.physicalTables).sort()
  if (!sameJson(tableNames, prozorroTendersServingTableNames)) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_PHYSICAL_TABLE_INVENTORY_MISMATCH',
      'Prozorro Tenders physical descriptors do not cover the exact serving tables',
    )
  }
  for (const name of tableNames) {
    const typedName = name as keyof typeof prozorroTendersSchemaInventory.tables
    assertPhysicalTable(typedName, source.manifest.physicalTables[typedName])
  }
  const fingerprints = canonicalProzorroTendersPhysicalTableFingerprints(
    source.manifest.physicalTables,
  )
  if (!sameJson(fingerprints, source.manifest.physicalTableFingerprints)) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_PHYSICAL_TABLE_FINGERPRINT_MISMATCH',
      'Prozorro Tenders physical descriptors do not match their checksums',
    )
  }
  const databaseFingerprint = checksumJson(
    asJson(
      prozorroTendersServingTableNames.map((table) => ({
        table,
        fingerprint: source.manifest.physicalTableFingerprints[table],
      })),
    ),
  )
  if (databaseFingerprint !== source.manifest.physicalDatabaseFingerprint) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_PHYSICAL_DATABASE_FINGERPRINT_MISMATCH',
      'Prozorro Tenders database fingerprint does not match its table descriptors',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      expectedProzorroTendersSourceCounts(source.records),
    )
  ) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_SOURCE_COUNT_MISMATCH',
      'Prozorro Tenders source counts do not match the exported rows',
    )
  }
  if (
    source.manifest.recordsChecksum !==
    checksumProzorroTendersSourceRecords(source.records)
  ) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_RECORDS_CHECKSUM_MISMATCH',
      'Prozorro Tenders source rows do not match their embedded checksum',
    )
  }
  try {
    new Intl.DateTimeFormat('en', {
      timeZone: source.manifest.sourceTimezone,
    }).format(new Date(0))
  } catch {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_SOURCE_TIMEZONE_INVALID',
      'Prozorro Tenders source timezone is not a supported IANA zone',
    )
  }
  return {
    ...source,
    manifest: { ...source.manifest, sourceVersion },
  }
}

export const parseProzorroTendersSourceExportJson = (
  rawJson: string,
): VerifiedProzorroTendersSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_EXPORT_JSON_INVALID',
      'Prozorro Tenders export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseProzorroTendersSourceExport(input),
  }
}
