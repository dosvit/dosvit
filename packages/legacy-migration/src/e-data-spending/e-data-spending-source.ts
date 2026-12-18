import { createHash } from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { EDataSpendingLegacyImportError } from './e-data-spending-error'
import { selectEDataSpendingSourceAdapter } from './e-data-spending-version'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyIdSchema = z.string().min(1).max(300)
const timestampSchema = z.string().datetime({ offset: true })
const nullableText = (maximum: number) => z.string().max(maximum).nullable()
const nullableLegacyId = legacyIdSchema.nullable()

const timestamps = {
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

const aboutSchema = z.object({ id: legacyIdSchema, ...timestamps }).strict()

const aboutTranslationSchema = z
  .object({
    id: legacyIdSchema,
    lang: z.string().min(1).max(20),
    body: z.string().max(2_000_000),
    ...timestamps,
  })
  .strict()

const aboutRelationSchema = z
  .object({ aboutId: legacyIdSchema, translationId: legacyIdSchema })
  .strict()

const transactionSchema = z
  .object({
    id: legacyIdSchema,
    ownerId: nullableLegacyId,
    ownerType: nullableText(100),
    transactionId: nullableLegacyId,
    documentKind: nullableText(1_000),
    documentNumber: nullableText(10_000),
    documentDate: timestampSchema.nullable(),
    documentVerificationDate: timestampSchema.nullable(),
    transactionDate: timestampSchema.nullable(),
    sourceName: nullableText(10_000),
    paymentType: nullableText(10_000),
    amount: nullableText(128),
    amountMinorUnits: nullableText(128),
    currency: nullableText(100),
    payerEdrpou: nullableText(100),
    payerName: nullableText(20_000),
    recipientEdrpou: nullableText(100),
    recipientName: nullableText(20_000),
    paymentDetails: nullableText(100_000),
    additionalDetails: nullableText(100_000),
    ...timestamps,
  })
  .strict()

const documentSchema = z
  .object({
    id: legacyIdSchema,
    ownerId: nullableLegacyId,
    ownerType: nullableText(100),
    edrpou: nullableText(100),
    documentId: nullableLegacyId,
    documentNumber: nullableText(10_000),
    documentDate: nullableText(1_000),
    subject: nullableText(100_000),
    reason: nullableText(100_000),
    signDate: timestampSchema.nullable(),
    amount: nullableText(128),
    currency: nullableText(100),
    ...timestamps,
  })
  .strict()

const contractorSchema = z
  .object({
    id: legacyIdSchema,
    name: nullableText(20_000),
    identifier: nullableText(1_000),
    ...timestamps,
  })
  .strict()

const documentContractorRelationSchema = z
  .object({ documentId: legacyIdSchema, contractorId: legacyIdSchema })
  .strict()

const ownerMappingSchema = z
  .object({
    legacyOwnerType: z.enum([
      'CcStructureUnit',
      'EnterprisesRegistryEnterprise',
    ]),
    legacyOwnerId: legacyIdSchema,
    targetKind: z.enum(['community-structure', 'enterprise']),
    targetId: z.string().uuid(),
    edrpou: z.string().regex(/^\d{8}$/u),
    title: z.string().min(1).max(500),
    publicPath: z
      .string()
      .regex(/^\/(?!\/)/u)
      .max(2_048)
      .nullable(),
  })
  .strict()

const contractorDispositionSchema = z
  .object({
    contractorId: legacyIdSchema,
    disposition: z.enum(['published', 'beta7-hidden-md5', 'absent']),
  })
  .strict()

const decisionsSchema = z
  .object({
    ownerMappings: z.array(ownerMappingSchema).max(500_000),
    contractorIdentifiers: z.array(contractorDispositionSchema).max(2_000_000),
  })
  .strict()

const recordsSchema = z
  .object({
    abouts: z.array(aboutSchema).max(100),
    aboutTranslations: z.array(aboutTranslationSchema).max(1_000),
    aboutRelations: z.array(aboutRelationSchema).max(10_000),
    transactions: z.array(transactionSchema).max(5_000_000),
    documents: z.array(documentSchema).max(2_000_000),
    contractors: z.array(contractorSchema).max(2_000_000),
    documentContractorRelations: z
      .array(documentContractorRelationSchema)
      .max(10_000_000),
  })
  .strict()

const sourceCountsSchema = z
  .object({
    About: z.number().int().nonnegative(),
    AboutTranslation: z.number().int().nonnegative(),
    AboutTranslationRelations: z.number().int().nonnegative(),
    Transaction: z.number().int().nonnegative(),
    Document: z.number().int().nonnegative(),
    Contractor: z.number().int().nonnegative(),
    DocumentContractorRelations: z.number().int().nonnegative(),
  })
  .strict()

const manifestSchema = z
  .object({
    format: z.literal('dosvit-e-data-spending-export/v1'),
    snapshotKind: z.literal('full'),
    municipalityId: z.string().uuid(),
    featureAssignment: z.enum(['active', 'inactive']),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.string().min(1).max(120),
    capturedAt: timestampSchema,
    sourceTimezone: z.string().min(1).max(100),
    schemaFingerprint: checksumSchema,
    tableNames: z.array(z.string().min(1).max(200)).max(100),
    abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(1_000),
    sourceCounts: sourceCountsSchema,
    recordsChecksum: checksumSchema,
    decisionsChecksum: checksumSchema,
  })
  .strict()

const sourceExportSchema = z
  .object({
    manifest: manifestSchema,
    records: recordsSchema,
    decisions: decisionsSchema,
  })
  .strict()

export type EDataSpendingSourceExport = z.infer<typeof sourceExportSchema>
export type EDataSpendingSourceRecords = EDataSpendingSourceExport['records']
export type EDataSpendingSourceDecisions =
  EDataSpendingSourceExport['decisions']
export type VerifiedEDataSpendingSourceExport = {
  readonly rawChecksum: string
  readonly source: EDataSpendingSourceExport & {
    readonly manifest: EDataSpendingSourceExport['manifest'] & {
      readonly sourceVersion: '0.0.3-beta.7'
    }
  }
}

const toJsonValue = (value: unknown): JsonValue => value as JsonValue

/**
 * Logical beta.7 catalog reviewed from the serving Prisma-1 SDL. The first
 * real collector must independently confirm its physical MySQL realization.
 */
export const eDataSpendingBeta7SchemaInventory = {
  servingRevision: {
    tag: '0.0.3-beta.7',
    commit: 'b612e9f4f068145fa4147f8d85067db052d546c6',
    databaseTree: 'a81bc6bca76dd78b570897f0d2a261476410ab78',
  },
  tables: {
    About: ['id', 'createdAt', 'updatedAt'],
    AboutTranslation: ['id', 'lang', 'body', 'createdAt', 'updatedAt'],
    Contractor: ['id', 'name', 'identifier', 'createdAt', 'updatedAt'],
    Document: [
      'id',
      'ownerId',
      'ownerType',
      'edrpou',
      'documentId',
      'documentNumber',
      'documentDate',
      'subject',
      'reason',
      'signDate',
      'amount',
      'currency',
      'createdAt',
      'updatedAt',
    ],
    Transaction: [
      'id',
      'owner_id',
      'owner_type',
      'transaction_id',
      'doc_vob',
      'doc_number',
      'doc_date',
      'doc_v_date',
      'trans_date',
      'source_name',
      'payment_type',
      'amount',
      'amount_cop',
      'currency',
      'payer_edrpou',
      'payer_name',
      'payer_account',
      'payer_mfo',
      'payer_bank',
      'recipt_edrpou',
      'recipt_name',
      'recipt_account',
      'recipt_bank',
      'recipt_mfo',
      'payment_details',
      'doc_add_attr',
      'createdAt',
      'updatedAt',
    ],
    _AboutTranslation: ['A', 'B'],
    _DocumentContractor: ['A', 'B'],
  },
  identity: {
    About: 'primary-key',
    AboutTranslation: 'primary-key',
    Contractor: 'primary-key',
    Document: 'primary-key',
    Transaction: 'primary-key',
  },
  nullableUniqueValues: [
    ['Contractor', 'identifier'],
    ['Document', 'documentId'],
    ['Transaction', 'transaction_id'],
  ],
  relationOrientation: {
    _AboutTranslation: { A: 'About.id', B: 'AboutTranslation.id' },
    _DocumentContractor: { A: 'Document.id', B: 'Contractor.id' },
  },
  extractionPolicy: {
    money: 'database-text-never-javascript-number',
    dates: 'offset-qualified-source-instants',
    excludedSensitiveTransactionColumns: [
      'payer_account',
      'payer_mfo',
      'payer_bank',
      'recipt_account',
      'recipt_bank',
      'recipt_mfo',
    ],
  },
} as const

export const eDataSpendingBeta7SchemaFingerprint = checksumJson(
  toJsonValue(eDataSpendingBeta7SchemaInventory),
)

export const eDataSpendingBeta7TableNames = Object.keys(
  eDataSpendingBeta7SchemaInventory.tables,
).sort()

export const checksumEDataSpendingSourceRecords = (
  records: EDataSpendingSourceRecords,
): string => checksumJson(toJsonValue(records))

export const checksumEDataSpendingSourceDecisions = (
  decisions: EDataSpendingSourceDecisions,
): string => checksumJson(toJsonValue(decisions))

const expectedSourceCounts = (
  records: EDataSpendingSourceRecords,
): EDataSpendingSourceExport['manifest']['sourceCounts'] => ({
  About: records.abouts.length,
  AboutTranslation: records.aboutTranslations.length,
  AboutTranslationRelations: records.aboutRelations.length,
  Transaction: records.transactions.length,
  Document: records.documents.length,
  Contractor: records.contractors.length,
  DocumentContractorRelations: records.documentContractorRelations.length,
})

const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(toJsonValue(left)) === checksumJson(toJsonValue(right))

export const parseEDataSpendingSourceExport = (
  input: unknown,
): VerifiedEDataSpendingSourceExport['source'] => {
  const parsed = sourceExportSchema.safeParse(input)
  if (!parsed.success) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_EXPORT_SHAPE_INVALID',
      'E-data Spending source export does not match the strict export contract',
    )
  }
  const source = parsed.data
  const sourceVersion = selectEDataSpendingSourceAdapter(
    source.manifest.sourceVersion,
  )
  if (
    source.manifest.schemaFingerprint !== eDataSpendingBeta7SchemaFingerprint
  ) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_SCHEMA_FINGERPRINT_MISMATCH',
      'E-data Spending source schema does not match the reviewed beta.7 fingerprint',
    )
  }
  if (
    !sameJson(
      [...source.manifest.tableNames].sort(),
      eDataSpendingBeta7TableNames,
    )
  ) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_SCHEMA_TABLE_INVENTORY_MISMATCH',
      'E-data Spending source table inventory does not match beta.7',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      expectedSourceCounts(source.records),
    )
  ) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_SOURCE_COUNT_MISMATCH',
      'E-data Spending source counts do not match the complete exported graph',
    )
  }
  if (
    checksumEDataSpendingSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_RECORDS_CHECKSUM_MISMATCH',
      'E-data Spending records do not match their embedded checksum',
    )
  }
  if (
    checksumEDataSpendingSourceDecisions(source.decisions) !==
    source.manifest.decisionsChecksum
  ) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_DECISIONS_CHECKSUM_MISMATCH',
      'E-data Spending reviewed decisions do not match their checksum',
    )
  }
  return {
    ...source,
    manifest: { ...source.manifest, sourceVersion },
  }
}

export const parseEDataSpendingSourceExportJson = (
  rawJson: string,
): VerifiedEDataSpendingSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_EXPORT_JSON_INVALID',
      'E-data Spending source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseEDataSpendingSourceExport(input),
  }
}
