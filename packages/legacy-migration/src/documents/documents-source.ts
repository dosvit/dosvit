import { createHash } from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { DocumentsLegacyImportError } from './documents-error'
import {
  documentsServingRevision,
  selectDocumentsSourceAdapter,
} from './documents-version'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObject = z.string().regex(/^[a-f0-9]{40}$/u)
const legacyId = z.string().min(1).max(300)
const nullableLegacyId = legacyId.nullable()
const timestamp = z.string().datetime({ offset: true })
const nullableText = (maximum: number) => z.string().max(maximum).nullable()
const display = z.enum(['ACTIVE', 'INACTIVE']).nullable()
const timestamps = { createdAt: timestamp, updatedAt: timestamp } as const

const translation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(20),
    title: z.string().max(100_000),
    ...timestamps,
  })
  .strict()

const typeRow = z
  .object({
    id: legacyId,
    display,
    color: nullableText(500),
    sort: z.number().int().safe().nullable(),
    translations: z.array(translation).max(50),
    ...timestamps,
  })
  .strict()

const statusRow = z
  .object({
    id: legacyId,
    display,
    color: nullableText(500),
    translations: z.array(translation).max(50),
    ...timestamps,
  })
  .strict()

const categoryRow = z
  .object({
    id: legacyId,
    display,
    sort: z.number().int().safe().nullable(),
    translations: z.array(translation).max(50),
    ...timestamps,
  })
  .strict()

const tagRow = z
  .object({
    id: legacyId,
    display,
    color: nullableText(500),
    translations: z.array(translation).max(50),
    ...timestamps,
  })
  .strict()

const keywordRow = z
  .object({
    id: legacyId,
    translations: z.array(translation).max(50),
    ...timestamps,
  })
  .strict()

const convocationRow = z
  .object({
    id: legacyId,
    title: z.string().max(100_000),
    sort: z.number().int().safe().nullable(),
    ...timestamps,
  })
  .strict()

const sessionRow = z
  .object({
    id: legacyId,
    title: z.string().max(100_000),
    sort: z.number().int().safe().nullable(),
    convocationId: nullableLegacyId,
    documentId: nullableLegacyId,
    ...timestamps,
  })
  .strict()

const documentRow = z
  .object({
    id: legacyId,
    number: z.string().max(100_000),
    scalarSession: z.number().int().safe().nullable(),
    scalarConvocation: nullableText(10_000),
    typeId: nullableLegacyId,
    statusId: nullableLegacyId,
    categoryId: nullableLegacyId,
    publishedAt: timestamp,
    acceptedAt: timestamp.nullable(),
    expiresAt: timestamp.nullable(),
    display,
    responsibleScalarId: nullableLegacyId,
    translations: z.array(translation).max(50),
    ...timestamps,
  })
  .strict()

const sourceObject = z
  .object({
    storageArea: z.string().min(1).max(200),
    objectKey: z.string().min(1).max(4_096),
    byteSize: z
      .number()
      .int()
      .nonnegative()
      .max(10 * 1024 * 1024),
    sha256: checksum,
    detectedMediaType: z.string().min(1).max(255),
  })
  .strict()

const fileRow = z
  .object({
    id: legacyId,
    path: z.string().min(1).max(4_096),
    filename: z.string().min(1).max(1_024),
    mimetype: z.string().min(1).max(255),
    encoding: z.string().min(1).max(200),
    legacySize: z.number().int().nonnegative().nullable(),
    archiveAttachmentId: nullableLegacyId,
    directoryId: nullableLegacyId,
    attachmentId: nullableLegacyId,
    documentId: nullableLegacyId,
    sourceObject: sourceObject.nullable(),
    ...timestamps,
  })
  .strict()

const attachmentRow = z
  .object({
    id: legacyId,
    documentId: nullableLegacyId,
    order: z.number().int().safe().nullable(),
    translations: z.array(translation).max(50),
    ...timestamps,
  })
  .strict()

const archiveRow = z
  .object({
    id: legacyId,
    slug: nullableText(1_000),
    year: z.number().int().safe().nullable(),
    display,
    order: z.number().int().safe().nullable(),
    translations: z.array(translation).max(50),
    ...timestamps,
  })
  .strict()

const archiveAttachmentRow = z
  .object({
    id: legacyId,
    archiveId: nullableLegacyId,
    ...timestamps,
  })
  .strict()

const directoryRow = z
  .object({
    id: legacyId,
    parentId: nullableLegacyId,
    parentArchiveId: nullableLegacyId,
    order: z.number().int().safe().nullable(),
    ...timestamps,
  })
  .strict()

const responsibleUnitRow = z
  .object({
    entityId: legacyId,
    externalId: legacyId,
    documentId: nullableLegacyId,
    ...timestamps,
  })
  .strict()

const documentTaxonomyRelation = z.object({ a: legacyId, b: legacyId }).strict()

const relatedDocumentRelation = z.object({ a: legacyId, b: legacyId }).strict()

const responsibleUnitMapping = z
  .object({
    externalLegacyId: legacyId,
    targetId: z.string().uuid(),
    targetKind: z.literal('department'),
    title: z.string().min(1).max(300),
    slug: z.string().min(1).max(120),
  })
  .strict()

const sessionScalarMapping = z
  .object({ sessionLegacyId: legacyId, scalar: z.number().int().safe() })
  .strict()

const colorMapping = z
  .object({
    entityType: z.enum(['Type', 'Status', 'Tag']),
    legacyId,
    sourceColor: z.string().min(1).max(500),
    targetColor: z
      .string()
      .regex(/^#[0-9a-f]{6}$/u)
      .nullable(),
  })
  .strict()

const orderMapping = z
  .object({
    entityType: z.enum([
      'Type',
      'Category',
      'Convocation',
      'Session',
      'Attachment',
      'Archive',
      'Directory',
    ]),
    legacyId,
    sourceOrder: z.number().int().safe(),
    targetOrder: z.number().int().nonnegative().safe(),
  })
  .strict()

const archiveSlugMapping = z
  .object({
    archiveLegacyId: legacyId,
    sourceSlug: nullableText(1_000),
    targetSlug: z
      .string()
      .min(1)
      .max(160)
      .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u),
  })
  .strict()

const filelessDocumentDecision = z
  .object({
    documentLegacyId: legacyId,
    targetState: z.literal('draft'),
    reason: z.literal('missing-main-file'),
  })
  .strict()

const decisionsSchema = z
  .object({
    relatedDocumentsOrientation: z.literal(
      'A_IS_SOURCE_B_IS_TARGET_REVERSE_READ_VERIFIED',
    ),
    responsibleUnits: z.array(responsibleUnitMapping).max(1_000_000),
    sessionTitleToScalar: z.array(sessionScalarMapping).max(1_000_000),
    colorMappings: z.array(colorMapping).max(1_000_000),
    orderMappings: z.array(orderMapping).max(1_000_000),
    archiveSlugMappings: z.array(archiveSlugMapping).max(1_000_000),
    filelessPublishedDocuments: z
      .array(filelessDocumentDecision)
      .max(1_000_000),
  })
  .strict()

const recordsSchema = z
  .object({
    types: z.array(typeRow).max(1_000_000),
    statuses: z.array(statusRow).max(1_000_000),
    categories: z.array(categoryRow).max(1_000_000),
    tags: z.array(tagRow).max(2_000_000),
    keywords: z.array(keywordRow).max(2_000_000),
    convocations: z.array(convocationRow).max(1_000_000),
    sessions: z.array(sessionRow).max(2_000_000),
    documents: z.array(documentRow).max(10_000_000),
    files: z.array(fileRow).max(20_000_000),
    attachments: z.array(attachmentRow).max(20_000_000),
    archives: z.array(archiveRow).max(2_000_000),
    archiveAttachments: z.array(archiveAttachmentRow).max(20_000_000),
    directories: z.array(directoryRow).max(20_000_000),
    responsibleUnits: z.array(responsibleUnitRow).max(10_000_000),
    documentTags: z.array(documentTaxonomyRelation).max(50_000_000),
    documentKeywords: z.array(documentTaxonomyRelation).max(50_000_000),
    relatedDocuments: z.array(relatedDocumentRelation).max(50_000_000),
  })
  .strict()

const sourceCountsSchema = z
  .object({
    Archive: z.number().int().nonnegative(),
    ArchiveAttachment: z.number().int().nonnegative(),
    ArchiveTranslation: z.number().int().nonnegative(),
    Attachment: z.number().int().nonnegative(),
    AttachmentTranslation: z.number().int().nonnegative(),
    Category: z.number().int().nonnegative(),
    CategoryTranslation: z.number().int().nonnegative(),
    CcStructureUnit: z.number().int().nonnegative(),
    Convocation: z.number().int().nonnegative(),
    Directory: z.number().int().nonnegative(),
    Document: z.number().int().nonnegative(),
    DocumentTranslation: z.number().int().nonnegative(),
    File: z.number().int().nonnegative(),
    Keyword: z.number().int().nonnegative(),
    KeywordTranslation: z.number().int().nonnegative(),
    Session: z.number().int().nonnegative(),
    Status: z.number().int().nonnegative(),
    StatusTranslation: z.number().int().nonnegative(),
    Tag: z.number().int().nonnegative(),
    TagTranslation: z.number().int().nonnegative(),
    Type: z.number().int().nonnegative(),
    TypeTranslation: z.number().int().nonnegative(),
    _DocumentKeywords: z.number().int().nonnegative(),
    _DocumentTags: z.number().int().nonnegative(),
    _RelatedDocuments: z.number().int().nonnegative(),
  })
  .strict()

const sourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-documents-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        coreAssignment: z
          .object({
            assignmentId: z.number().int().positive(),
            applicationVersionId: z.literal(1208),
            applicationRegistrationId: z.literal(
              'abff072e-7f7d-4131-a01f-51629db64ae3',
            ),
            slug: z.literal('documents'),
            status: z.enum(['active', 'inactive']),
            favorite: z.boolean(),
            migrateFromAssignmentId: z.number().int().positive().nullable(),
            createdAt: timestamp,
            updatedAt: timestamp,
          })
          .strict(),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.string().min(1).max(120),
        sourceCommit: gitObject,
        sourceRootTree: gitObject,
        datamodelTreeFingerprint: gitObject,
        datamodelBlobFingerprints: z
          .object({
            'archive.graphql': gitObject,
            'attachment.graphql': gitObject,
            'category.graphql': gitObject,
            'convocation.graphql': gitObject,
            'document.graphql': gitObject,
            'file.graphql': gitObject,
            'keyword.graphql': gitObject,
            'session.graphql': gitObject,
            'status.graphql': gitObject,
            'tag.graphql': gitObject,
            'type.graphql': gitObject,
          })
          .strict(),
        capturedAt: timestamp,
        sourceTimezone: z.string().min(1).max(100),
        objectStorageArea: z.string().min(1).max(200),
        objectCutoff: timestamp,
        schemaFingerprint: checksum,
        tableNames: z.array(z.string().min(1).max(200)).max(100),
        abandonedPrefixedTables: z
          .array(z.string().min(1).max(200))
          .max(10_000),
        sourceCounts: sourceCountsSchema,
        recordsChecksum: checksum,
        objectsChecksum: checksum,
        decisionsChecksum: checksum,
      })
      .strict(),
    records: recordsSchema,
    decisions: decisionsSchema,
  })
  .strict()

export type DocumentsSourceExport = z.infer<typeof sourceExportSchema>
export type DocumentsSourceRecords = DocumentsSourceExport['records']
export type DocumentsSourceDecisions = DocumentsSourceExport['decisions']
export type VerifiedDocumentsSourceExport = {
  readonly rawChecksum: string
  readonly source: DocumentsSourceExport & {
    readonly manifest: DocumentsSourceExport['manifest'] & {
      readonly sourceVersion: '0.1.1-beta.26'
    }
  }
}

const toJson = (value: unknown): JsonValue => value as JsonValue

/**
 * Canonical beta.26 extraction catalog. It is based on the authoritative SDL
 * tree and the abandoned new-fw branch's explicit legacy-column copy map.
 * A production collector must still verify the actual MySQL catalog and
 * relation orientations before it may emit this fingerprint.
 */
export const documentsBeta26SchemaInventory = {
  servingRevision: {
    tag: documentsServingRevision.version,
    commit: documentsServingRevision.commit,
    databaseTree: documentsServingRevision.databaseTree,
  },
  tables: {
    Archive: [
      'id',
      'slug',
      'year',
      'display',
      'order',
      'createdAt',
      'updatedAt',
    ],
    ArchiveAttachment: ['id', 'archiveId', 'createdAt', 'updatedAt'],
    ArchiveTranslation: [
      'id',
      'archiveId',
      'lang',
      'title',
      'createdAt',
      'updatedAt',
    ],
    Attachment: ['id', 'documentId', 'order', 'createdAt', 'updatedAt'],
    AttachmentTranslation: [
      'id',
      'attachmentId',
      'lang',
      'title',
      'createdAt',
      'updatedAt',
    ],
    Category: ['id', 'sort', 'display', 'createdAt', 'updatedAt'],
    CategoryTranslation: [
      'id',
      'categoryId',
      'lang',
      'title',
      'createdAt',
      'updatedAt',
    ],
    CcStructureUnit: ['entityId', 'id', 'documentId', 'createdAt', 'updatedAt'],
    Convocation: ['id', 'title', 'sort', 'createdAt', 'updatedAt'],
    Directory: [
      'id',
      'parentId',
      'parentArchiveId',
      'order',
      'createdAt',
      'updatedAt',
    ],
    Document: [
      'id',
      'no',
      'session',
      'convocation',
      'typeId',
      'statusId',
      'categoryId',
      'publishedAt',
      'acceptedAt',
      'expiresAt',
      'display',
      'responsableId',
      'createdAt',
      'updatedAt',
    ],
    DocumentTranslation: [
      'id',
      'documentId',
      'lang',
      'title',
      'createdAt',
      'updatedAt',
    ],
    File: [
      'id',
      'path',
      'filename',
      'mimetype',
      'encoding',
      'size',
      'archiveAttachmentId',
      'directoryId',
      'attachmentId',
      'documentId',
      'createdAt',
      'updatedAt',
    ],
    Keyword: ['id', 'createdAt', 'updatedAt'],
    KeywordTranslation: [
      'id',
      'keywordId',
      'lang',
      'title',
      'createdAt',
      'updatedAt',
    ],
    Session: [
      'id',
      'title',
      'sort',
      'convocationId',
      'documentId',
      'createdAt',
      'updatedAt',
    ],
    Status: ['id', 'display', 'color', 'createdAt', 'updatedAt'],
    StatusTranslation: [
      'id',
      'statusId',
      'lang',
      'title',
      'createdAt',
      'updatedAt',
    ],
    Tag: ['id', 'display', 'color', 'createdAt', 'updatedAt'],
    TagTranslation: ['id', 'tagId', 'lang', 'title', 'createdAt', 'updatedAt'],
    Type: ['id', 'display', 'color', 'sort', 'createdAt', 'updatedAt'],
    TypeTranslation: [
      'id',
      'typeId',
      'lang',
      'title',
      'createdAt',
      'updatedAt',
    ],
    _DocumentKeywords: ['A', 'B'],
    _DocumentTags: ['A', 'B'],
    _RelatedDocuments: ['A', 'B'],
  },
  enums: { DISPLAY_STATUS: ['ACTIVE', 'INACTIVE'] },
  uniqueColumns: [
    ['Archive', 'id'],
    ['Archive', 'slug'],
    ['ArchiveAttachment', 'id'],
    ['Attachment', 'id'],
    ['Category', 'id'],
    ['CcStructureUnit', 'entityId'],
    ['CcStructureUnit', 'id'],
    ['Convocation', 'id'],
    ['Directory', 'id'],
    ['Document', 'id'],
    ['File', 'id'],
    ['File', 'archiveAttachmentId'],
    ['File', 'attachmentId'],
    ['File', 'documentId'],
    ['Keyword', 'id'],
    ['Session', 'id'],
    ['Status', 'id'],
    ['Tag', 'id'],
    ['Type', 'id'],
  ],
  relationOrientation: {
    '_DocumentKeywords.A': 'Document.id',
    '_DocumentKeywords.B': 'Keyword.id',
    '_DocumentTags.A': 'Document.id',
    '_DocumentTags.B': 'Tag.id',
    '_RelatedDocuments.A': 'source Document.id after reverse-read sample',
    '_RelatedDocuments.B': 'target Document.id after reverse-read sample',
    'CcStructureUnit.documentId': 'Document.responsable',
    'File.archiveAttachmentId': 'ArchiveAttachment.file',
    'File.attachmentId': 'Attachment.file',
    'File.directoryId': 'Directory.files',
    'File.documentId': 'Document.file',
    'Session.documentId': 'Document.sessionRel',
  },
} as const

export const documentsBeta26SchemaFingerprint = checksumJson(
  toJson(documentsBeta26SchemaInventory),
)

export const documentsBeta26TableNames = Object.keys(
  documentsBeta26SchemaInventory.tables,
).sort()

export const checksumDocumentsSourceRecords = (
  records: DocumentsSourceRecords,
): string => checksumJson(toJson(records))

export const checksumDocumentsSourceDecisions = (
  decisions: DocumentsSourceDecisions,
): string => checksumJson(toJson(decisions))

export const checksumDocumentsSourceObjects = (
  records: DocumentsSourceRecords,
): string =>
  checksumJson(
    toJson(
      records.files
        .filter((file) => file.sourceObject !== null)
        .map((file) => ({ legacyId: file.id, ...file.sourceObject }))
        .sort((left, right) => left.legacyId.localeCompare(right.legacyId)),
    ),
  )

const translationCount = (
  rows: readonly { readonly translations: readonly unknown[] }[],
): number => rows.reduce((count, row) => count + row.translations.length, 0)

export const documentsExpectedSourceCounts = (
  records: DocumentsSourceRecords,
): DocumentsSourceExport['manifest']['sourceCounts'] => ({
  Archive: records.archives.length,
  ArchiveAttachment: records.archiveAttachments.length,
  ArchiveTranslation: translationCount(records.archives),
  Attachment: records.attachments.length,
  AttachmentTranslation: translationCount(records.attachments),
  Category: records.categories.length,
  CategoryTranslation: translationCount(records.categories),
  CcStructureUnit: records.responsibleUnits.length,
  Convocation: records.convocations.length,
  Directory: records.directories.length,
  Document: records.documents.length,
  DocumentTranslation: translationCount(records.documents),
  File: records.files.length,
  Keyword: records.keywords.length,
  KeywordTranslation: translationCount(records.keywords),
  Session: records.sessions.length,
  Status: records.statuses.length,
  StatusTranslation: translationCount(records.statuses),
  Tag: records.tags.length,
  TagTranslation: translationCount(records.tags),
  Type: records.types.length,
  TypeTranslation: translationCount(records.types),
  _DocumentKeywords: records.documentKeywords.length,
  _DocumentTags: records.documentTags.length,
  _RelatedDocuments: records.relatedDocuments.length,
})

const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(toJson(left)) === checksumJson(toJson(right))

const assertTimezone = (timezone: string): void => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_SOURCE_TIMEZONE_INVALID',
      'Documents source timezone is not a supported IANA time zone',
    )
  }
}

export const parseDocumentsSourceExport = (
  input: unknown,
): VerifiedDocumentsSourceExport['source'] => {
  const parsed = sourceExportSchema.safeParse(input)
  if (!parsed.success) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_EXPORT_SHAPE_INVALID',
      'Documents source export does not match the strict export contract',
    )
  }
  const source = parsed.data
  const sourceVersion = selectDocumentsSourceAdapter(
    source.manifest.sourceVersion,
  )
  if (
    source.manifest.sourceCommit !== documentsServingRevision.commit ||
    source.manifest.sourceRootTree !== documentsServingRevision.rootTree ||
    source.manifest.datamodelTreeFingerprint !==
      documentsServingRevision.databaseTree ||
    !sameJson(
      source.manifest.datamodelBlobFingerprints,
      documentsServingRevision.datamodelBlobs,
    )
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_SOURCE_GIT_FINGERPRINT_MISMATCH',
      'Documents source Git identity differs from the reviewed beta.26 release',
    )
  }
  if (
    source.manifest.coreAssignment.applicationVersionId !==
      documentsServingRevision.applicationVersionId ||
    source.manifest.coreAssignment.applicationRegistrationId !==
      documentsServingRevision.applicationRegistrationId ||
    source.manifest.coreAssignment.status !== source.manifest.featureAssignment
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_CORE_ASSIGNMENT_MISMATCH',
      'Documents Core assignment does not identify beta.26 and the exported feature state',
    )
  }
  if (source.manifest.schemaFingerprint !== documentsBeta26SchemaFingerprint) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_SCHEMA_FINGERPRINT_MISMATCH',
      'Documents source schema does not match the reviewed beta.26 fingerprint',
    )
  }
  if (
    !sameJson([...source.manifest.tableNames].sort(), documentsBeta26TableNames)
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_SCHEMA_TABLE_INVENTORY_MISMATCH',
      'Documents source table inventory is missing or contains unknown tables',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      documentsExpectedSourceCounts(source.records),
    )
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_SOURCE_COUNT_MISMATCH',
      'Documents source counts do not match the complete exported graph',
    )
  }
  if (
    checksumDocumentsSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_RECORDS_CHECKSUM_MISMATCH',
      'Documents records do not match their embedded checksum',
    )
  }
  if (
    checksumDocumentsSourceObjects(source.records) !==
    source.manifest.objectsChecksum
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_OBJECTS_CHECKSUM_MISMATCH',
      'Documents object inventory does not match its embedded checksum',
    )
  }
  if (
    checksumDocumentsSourceDecisions(source.decisions) !==
    source.manifest.decisionsChecksum
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_DECISIONS_CHECKSUM_MISMATCH',
      'Documents reviewed decisions do not match their checksum',
    )
  }
  assertTimezone(source.manifest.sourceTimezone)
  if (
    new Date(source.manifest.objectCutoff).valueOf() >
    new Date(source.manifest.capturedAt).valueOf()
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_OBJECT_CUTOFF_INVALID',
      'Documents object cutoff is later than the database snapshot',
    )
  }
  if (
    source.records.files.some(
      (file) =>
        file.sourceObject !== null &&
        file.sourceObject.storageArea !== source.manifest.objectStorageArea,
    )
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_OBJECT_STORAGE_SCOPE_MISMATCH',
      'Documents source object belongs to another reviewed storage export',
    )
  }
  return {
    ...source,
    manifest: { ...source.manifest, sourceVersion },
  }
}

export const parseDocumentsSourceExportJson = (
  rawJson: string,
): VerifiedDocumentsSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_EXPORT_JSON_INVALID',
      'Documents source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseDocumentsSourceExport(input),
  }
}
