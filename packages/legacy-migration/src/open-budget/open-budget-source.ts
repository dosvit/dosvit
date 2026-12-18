import { createHash } from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { OpenBudgetImportError } from './open-budget-error'
import { selectOpenBudgetSourceAdapter } from './open-budget-version'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyIdSchema = z.string().min(1).max(200)
const timestampSchema = z.string().datetime({ offset: true })
const nullableLegacyIdSchema = legacyIdSchema.nullable()
const nullableText = (maximum: number) => z.string().max(maximum).nullable()
const sourceMoneySchema = z.string().min(1).max(128)

const timestamps = {
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

const nameTranslationSchema = z
  .object({
    id: legacyIdSchema,
    lang: z.string().min(1).max(20),
    name: z.string().min(1).max(10_000),
    ...timestamps,
  })
  .strict()

const classifierTranslationSchema = nameTranslationSchema
  .extend({ alias: nullableText(10_000) })
  .strict()

const attachmentTranslationSchema = z
  .object({
    id: legacyIdSchema,
    lang: z.string().min(1).max(20),
    title: z.string().min(1).max(10_000),
    ...timestamps,
  })
  .strict()

const settingsSchema = z
  .object({
    id: legacyIdSchema,
    type: z.enum(['OLD', 'NEW']).nullable(),
    budgetId: nullableText(10_000),
    titleText: nullableText(10_000),
    documentsTagId: nullableLegacyIdSchema,
    responsibleId: nullableLegacyIdSchema,
    showPB: z.boolean().nullable(),
    attachmentIds: z.array(legacyIdSchema).max(100_000),
    ...timestamps,
  })
  .strict()

const classifierSchema = z
  .object({
    id: legacyIdSchema,
    type: z.enum(['INCOME', 'OUTCOME']),
    isDefault: z.boolean().nullable(),
    isTotalClassifier: z.boolean().nullable(),
    isProfitable: z.boolean().nullable(),
    translations: z.array(classifierTranslationSchema).max(20),
    ...timestamps,
  })
  .strict()

const entryGroupSchema = z
  .object({
    id: legacyIdSchema,
    code: z.string().min(1).max(10_000),
    isTransfer: z.boolean().nullable(),
    translations: z.array(nameTranslationSchema).max(20),
    ...timestamps,
  })
  .strict()

const entrySchema = z
  .object({
    id: legacyIdSchema,
    code: nullableText(10_000),
    classifierId: legacyIdSchema,
    groupId: nullableLegacyIdSchema,
    translations: z.array(nameTranslationSchema).max(20),
    ...timestamps,
  })
  .strict()

const reportSchema = z
  .object({
    id: legacyIdSchema,
    quarterId: z.number().int(),
    ...timestamps,
  })
  .strict()

const documentSchema = z
  .object({
    id: legacyIdSchema,
    reportId: legacyIdSchema,
    classifierId: legacyIdSchema,
    ...timestamps,
  })
  .strict()

const documentEntrySchema = z
  .object({
    id: legacyIdSchema,
    documentId: legacyIdSchema,
    entryId: legacyIdSchema,
    plan: sourceMoneySchema,
    fact: sourceMoneySchema,
    ...timestamps,
  })
  .strict()

const attachmentSchema = z
  .object({
    id: legacyIdSchema,
    fileId: nullableLegacyIdSchema,
    translations: z.array(attachmentTranslationSchema).max(20),
    ...timestamps,
  })
  .strict()

const fileSchema = z
  .object({
    id: legacyIdSchema,
    path: z.string().min(1).max(4_096),
    filename: z.string().min(1).max(1_024),
    mimetype: z.string().min(1).max(255),
    encoding: z.string().min(1).max(100),
    legacySize: z.number().int().nonnegative().nullable(),
    attachmentId: nullableLegacyIdSchema,
    sourceObject: z
      .object({
        storageArea: z.string().min(1).max(200),
        objectKey: z.string().min(1).max(4_096),
        byteSize: z
          .number()
          .int()
          .positive()
          .max(100 * 1024 * 1024),
        sha256: checksumSchema,
      })
      .strict(),
    ...timestamps,
  })
  .strict()

const resolvedReferenceSchema = z
  .object({
    legacyId: legacyIdSchema,
    targetId: z.string().uuid(),
  })
  .strict()

const recordsSchema = z
  .object({
    settings: z.array(settingsSchema).max(10),
    classifiers: z.array(classifierSchema).max(100_000),
    entryGroups: z.array(entryGroupSchema).max(100_000),
    entries: z.array(entrySchema).max(1_000_000),
    reports: z.array(reportSchema).max(100_000),
    documents: z.array(documentSchema).max(1_000_000),
    documentEntries: z.array(documentEntrySchema).max(5_000_000),
    attachments: z.array(attachmentSchema).max(100_000),
    files: z.array(fileSchema).max(100_000),
    resolvedReferences: z
      .object({
        documentTags: z.array(resolvedReferenceSchema).max(100_000),
        communityStructureUnits: z.array(resolvedReferenceSchema).max(100_000),
      })
      .strict(),
  })
  .strict()

const sourceCountsSchema = z
  .object({
    Settings: z.number().int().nonnegative(),
    Classifier: z.number().int().nonnegative(),
    ClassifierTranslation: z.number().int().nonnegative(),
    EntryGroup: z.number().int().nonnegative(),
    EntryGroupTranslation: z.number().int().nonnegative(),
    Entry: z.number().int().nonnegative(),
    EntryTranslation: z.number().int().nonnegative(),
    Report: z.number().int().nonnegative(),
    Document: z.number().int().nonnegative(),
    DocumentEntry: z.number().int().nonnegative(),
    Attachment: z.number().int().nonnegative(),
    AttachmentTranslation: z.number().int().nonnegative(),
    File: z.number().int().nonnegative(),
  })
  .strict()

const manifestSchema = z
  .object({
    format: z.literal('dosvit-open-budget-export/v1'),
    snapshotKind: z.literal('full'),
    municipalityId: z.string().uuid(),
    featureAssignment: z.enum(['active', 'inactive']),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.string().min(1).max(120),
    capturedAt: timestampSchema,
    sourceTimezone: z.string().min(1).max(100),
    schemaFingerprint: checksumSchema,
    tableNames: z.array(z.string().min(1).max(200)).max(100),
    abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(100),
    sourceCounts: sourceCountsSchema,
    recordsChecksum: checksumSchema,
    objectsChecksum: checksumSchema,
  })
  .strict()

const sourceExportSchema = z
  .object({ manifest: manifestSchema, records: recordsSchema })
  .strict()

export type OpenBudgetSourceExport = z.infer<typeof sourceExportSchema>
export type OpenBudgetSourceRecords = OpenBudgetSourceExport['records']
export type VerifiedOpenBudgetSourceExport = {
  readonly rawChecksum: string
  readonly source: OpenBudgetSourceExport & {
    readonly manifest: OpenBudgetSourceExport['manifest'] & {
      readonly sourceVersion: '1.1.0-beta.6'
    }
  }
}

const toJsonValue = (value: unknown): JsonValue => value as JsonValue

/**
 * Reviewed from the beta.6 Prisma-1 datamodel. Relation tables are named
 * explicitly because the abandoned v2 branch proves the serving layout used
 * Prisma relation storage rather than the branch's replacement foreign keys.
 */
export const openBudgetBeta6SchemaInventory = {
  servingRevision: {
    tag: '1.1.0-beta.6',
    commit: '6e5bf61e38d3bcadc281b6e5d760aa13be58d81b',
    databaseTree: '8a5a93e1892c8f18f045bda1dbaa3be24e0cb65e',
  },
  tables: {
    Attachment: ['id', 'createdAt', 'updatedAt'],
    AttachmentTranslation: ['id', 'lang', 'title', 'createdAt', 'updatedAt'],
    Classifier: [
      'id',
      'type',
      'isDefault',
      'isTotalClassifier',
      'isProfitable',
      'createdAt',
      'updatedAt',
    ],
    ClassifierTranslation: [
      'id',
      'lang',
      'name',
      'alias',
      'createdAt',
      'updatedAt',
    ],
    Document: ['id', 'createdAt', 'updatedAt'],
    DocumentEntry: ['id', 'plan', 'fact', 'createdAt', 'updatedAt'],
    Entry: ['id', 'code', 'createdAt', 'updatedAt'],
    EntryGroup: ['id', 'code', 'isTransfer', 'createdAt', 'updatedAt'],
    EntryGroupTranslation: ['id', 'lang', 'name', 'createdAt', 'updatedAt'],
    EntryTranslation: ['id', 'lang', 'name', 'createdAt', 'updatedAt'],
    File: [
      'id',
      'path',
      'filename',
      'mimetype',
      'encoding',
      'size',
      'createdAt',
      'updatedAt',
    ],
    Report: ['id', 'quarterId', 'createdAt', 'updatedAt'],
    Settings: [
      'id',
      'documentsTag',
      'responsible',
      'showPB',
      'type',
      'budgetId',
      'titleText',
      'createdAt',
      'updatedAt',
    ],
    _AttachmentToFile: ['A', 'B'],
    _AttachmentTranslations: ['A', 'B'],
    _Classifier2Documents: ['A', 'B'],
    _Classifier2Entries: ['A', 'B'],
    _ClassifierTranslation: ['A', 'B'],
    _Document2DocumentEntries: ['A', 'B'],
    _DocumentEntry2Entry: ['A', 'B'],
    _Entry2Group: ['A', 'B'],
    _EntryGroupTranslation: ['A', 'B'],
    _EntryTranslation: ['A', 'B'],
    _Report2Documents: ['A', 'B'],
    _SettingsAttachments: ['A', 'B'],
  },
  enums: {
    ClassifierType: ['INCOME', 'OUTCOME'],
    GraphType: ['OLD', 'NEW'],
  },
  requiredUniqueValues: [['Report', 'quarterId']],
} as const

export const openBudgetBeta6SchemaFingerprint = checksumJson(
  toJsonValue(openBudgetBeta6SchemaInventory),
)

export const openBudgetBeta6TableNames = Object.keys(
  openBudgetBeta6SchemaInventory.tables,
).sort()

export const checksumOpenBudgetSourceRecords = (
  records: OpenBudgetSourceRecords,
): string => checksumJson(toJsonValue(records))

export const checksumOpenBudgetSourceObjects = (
  records: OpenBudgetSourceRecords,
): string =>
  checksumJson(
    toJsonValue(
      records.files
        .map((file) => ({
          legacyId: file.id,
          attachmentId: file.attachmentId,
          storageArea: file.sourceObject.storageArea,
          objectKey: file.sourceObject.objectKey,
          byteSize: file.sourceObject.byteSize,
          sha256: file.sourceObject.sha256,
        }))
        .sort((left, right) => left.legacyId.localeCompare(right.legacyId)),
    ),
  )

const expectedSourceCounts = (
  records: OpenBudgetSourceRecords,
): OpenBudgetSourceExport['manifest']['sourceCounts'] => ({
  Settings: records.settings.length,
  Classifier: records.classifiers.length,
  ClassifierTranslation: records.classifiers.reduce(
    (count, record) => count + record.translations.length,
    0,
  ),
  EntryGroup: records.entryGroups.length,
  EntryGroupTranslation: records.entryGroups.reduce(
    (count, record) => count + record.translations.length,
    0,
  ),
  Entry: records.entries.length,
  EntryTranslation: records.entries.reduce(
    (count, record) => count + record.translations.length,
    0,
  ),
  Report: records.reports.length,
  Document: records.documents.length,
  DocumentEntry: records.documentEntries.length,
  Attachment: records.attachments.length,
  AttachmentTranslation: records.attachments.reduce(
    (count, record) => count + record.translations.length,
    0,
  ),
  File: records.files.length,
})

const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(toJsonValue(left)) === checksumJson(toJsonValue(right))

export const parseOpenBudgetSourceExport = (
  input: unknown,
): VerifiedOpenBudgetSourceExport['source'] => {
  const parsed = sourceExportSchema.safeParse(input)
  if (!parsed.success) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_EXPORT_SHAPE_INVALID',
      'Open Budget source export does not match the strict export contract',
    )
  }
  const source = parsed.data
  const sourceVersion = selectOpenBudgetSourceAdapter(
    source.manifest.sourceVersion,
  )
  if (source.manifest.schemaFingerprint !== openBudgetBeta6SchemaFingerprint) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_SCHEMA_FINGERPRINT_MISMATCH',
      'Open Budget source schema does not match the reviewed beta.6 fingerprint',
    )
  }
  if (
    !sameJson([...source.manifest.tableNames].sort(), openBudgetBeta6TableNames)
  ) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_SCHEMA_TABLE_INVENTORY_MISMATCH',
      'Open Budget source table inventory does not match the reviewed beta.6 tables',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      expectedSourceCounts(source.records),
    )
  ) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_SOURCE_COUNT_MISMATCH',
      'Open Budget source counts do not match the complete exported record graph',
    )
  }
  if (
    checksumOpenBudgetSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_RECORDS_CHECKSUM_MISMATCH',
      'Open Budget source records do not match their embedded checksum',
    )
  }
  if (
    checksumOpenBudgetSourceObjects(source.records) !==
    source.manifest.objectsChecksum
  ) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_OBJECTS_CHECKSUM_MISMATCH',
      'Open Budget source object inventory does not match its embedded checksum',
    )
  }
  return {
    ...source,
    manifest: { ...source.manifest, sourceVersion },
  }
}

export const parseOpenBudgetSourceExportJson = (
  rawJson: string,
): VerifiedOpenBudgetSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_EXPORT_JSON_INVALID',
      'Open Budget source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseOpenBudgetSourceExport(input),
  }
}
