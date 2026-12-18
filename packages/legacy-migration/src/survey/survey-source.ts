import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { SurveyImportError } from './survey-error'
import {
  surveyServingBusinessTables,
  surveyServingRelationOrientation,
  surveyServingSchemaFingerprint,
  surveyServingSchemaInventory,
  surveyServingTableEnvelopes,
} from './survey-schema-inventory'
import {
  type SurveyMysqlDateTime,
  type SurveyPhysicalTable,
  type SurveySourceExport,
  type SurveySourceRecords,
  surveySourceExportSchema,
} from './survey-source-schema'
import {
  selectSurveySourceAdapter,
  surveyServingApplicationTree,
  surveyServingCommit,
  surveyServingDatamodelBlobs,
  surveyServingDatamodelTree,
  surveyServingManifestBlob,
  surveyServingRootTree,
} from './survey-version'

export {
  surveyServingBusinessTables,
  surveyServingSchemaFingerprint,
  surveyServingSchemaInventory,
} from './survey-schema-inventory'
export type {
  SurveyMysqlDateTime,
  SurveyPhysicalTable,
  SurveySourceExport,
  SurveySourceObject,
  SurveySourceRecords,
} from './survey-source-schema'

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

const fail = (code: string, message: string): never => {
  throw new SurveyImportError(code, message)
}

export const surveySourceTableRows = (
  records: SurveySourceRecords,
): Readonly<Record<string, readonly unknown[]>> => ({
  About: records.about,
  AboutTranslation: records.aboutTranslations,
  Category: records.categories,
  CategoryTranslation: records.categoryTranslations,
  Comment: records.comments,
  DocumentsDocument: records.documentMirrors,
  File: records.files,
  Like: records.likes,
  Question: records.questions,
  Response: records.responses,
  Survey: records.surveys,
  SurveyAttachment: records.surveyAttachments,
  Survey_documents_temp: records.documentTempRows,
  UsersUser: records.users,
  Variant: records.variants,
  _AboutTranslation: records.relations.aboutTranslations,
  _CategoryTranslation: records.relations.categoryTranslations,
  _CommentToComment: records.relations.commentParents,
  _CommentToUsersUser: records.relations.commentUsers,
  _DocumentsDocumentToSurvey: records.relations.documentSurveys,
  _FileToSurveyAttachment: records.relations.fileAttachments,
  _LikeComments: records.relations.commentLikes,
  _LikeToUsersUser: records.relations.likeUsers,
  _QuestionResponse: records.relations.questionResponses,
  _QuestionSurvey: records.relations.questionSurveys,
  _ResponseToUsersUser: records.relations.responseUsers,
  _SurveyCategory: records.relations.surveyCategories,
  _SurveyComments: records.relations.surveyComments,
  _SurveyFiles: records.relations.surveyAttachments,
  _SurveyLikes: records.relations.surveyLikes,
  _SurveyResponse: records.relations.surveyResponses,
  _VariantQuestion: records.relations.questionVariants,
  _VariantResponse: records.relations.variantResponses,
})

export const createSurveySourceCounts = (
  records: SurveySourceRecords,
): Readonly<Record<string, number>> =>
  Object.fromEntries(
    Object.entries(surveySourceTableRows(records)).map(([table, rows]) => [
      table,
      rows.length,
    ]),
  )

export const checksumSurveySourceObjects = (
  records: SurveySourceRecords,
): string =>
  checksumJson(
    records.files
      .flatMap((file) =>
        file.sourceObject
          ? [{ legacyFileId: file.id, sourceObject: file.sourceObject }]
          : [],
      )
      .sort((left, right) =>
        left.legacyFileId.localeCompare(right.legacyFileId),
      ) as unknown as JsonValue,
  )

export const checksumSurveyPhysicalTables = (
  tables: readonly SurveyPhysicalTable[],
): string => checksumJson(tables as unknown as JsonValue)

const rawBase = (value: SurveyMysqlDateTime): string => value.raw.slice(0, 19)
const fraction = (value: string): string =>
  (value.match(/\.(\d{1,6})/u)?.[1] ?? '').padEnd(6, '0')

const renderLocal = (instant: Date, timezone: string): string => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      calendar: 'iso8601',
      numberingSystem: 'latn',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(instant)
      .map(({ type, value }) => [type, value]),
  )
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
}

export const surveyMysqlTimestampIsAmbiguous = (
  value: SurveyMysqlDateTime,
  timezone: string,
): boolean => {
  const instant = new Date(value.instant)
  for (const deltaMinutes of [-120, -60, 60, 120]) {
    if (
      renderLocal(
        new Date(instant.valueOf() + deltaMinutes * 60_000),
        timezone,
      ) === rawBase(value)
    ) {
      return true
    }
  }
  return false
}

export const canonicalSurveyInstant = (value: SurveyMysqlDateTime): string => {
  const base = value.instant.replace(/(?:\.\d{1,6})?Z$/u, '')
  return `${base}.${fraction(value.instant)}Z`
}

const assertTimestamp = (
  value: SurveyMysqlDateTime,
  timezone: string,
): void => {
  const instant = new Date(value.instant)
  if (
    Number.isNaN(instant.valueOf()) ||
    renderLocal(instant, timezone) !== rawBase(value) ||
    fraction(value.raw) !== fraction(value.instant)
  ) {
    fail(
      'SURVEY_SOURCE_TIMESTAMP_EVIDENCE_MISMATCH',
      'Survey raw MySQL timestamp does not match its source-timezone UTC evidence',
    )
  }
}

const assertTimestamps = (source: SurveySourceExport): void => {
  const timezone = source.manifest.sourceTimezone
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    fail(
      'SURVEY_SOURCE_TIMEZONE_INVALID',
      'Survey source timezone is not a supported IANA timezone',
    )
  }
  const rows = [
    source.records.about,
    source.records.aboutTranslations,
    source.records.categories,
    source.records.categoryTranslations,
    source.records.comments,
    source.records.documentMirrors,
    source.records.files,
    source.records.likes,
    source.records.questions,
    source.records.responses,
    source.records.surveys,
    source.records.surveyAttachments,
    source.records.users,
    source.records.variants,
  ] as const
  for (const set of rows) {
    for (const row of set) {
      assertTimestamp(row.createdAt, timezone)
      assertTimestamp(row.updatedAt, timezone)
    }
  }
  for (const survey of source.records.surveys) {
    if (survey.surveyStart) assertTimestamp(survey.surveyStart, timezone)
    if (survey.surveyStop) assertTimestamp(survey.surveyStop, timezone)
  }
}

const rowKey = (row: unknown): string => {
  const value = row as {
    readonly id?: string
    readonly entityId?: string
    readonly a?: string
    readonly b?: string
    readonly surveyId?: string
    readonly position?: number
    readonly value?: string
  }
  if (value.a !== undefined && value.b !== undefined) {
    return `${value.a}\u001f${value.b}`
  }
  if (value.surveyId !== undefined && value.position !== undefined) {
    return `${value.surveyId}\u001f${String(value.position).padStart(12, '0')}`
  }
  return value.id ?? value.entityId ?? ''
}

const assertUnique = (
  values: readonly string[],
  table: string,
  column: string,
): void => {
  if (new Set(values).size !== values.length) {
    fail(
      'SURVEY_SOURCE_UNIQUE_CONSTRAINT_MISMATCH',
      `Survey ${table}.${column} contains duplicate values despite the reviewed unique constraint`,
    )
  }
}

const assertLogicalUniqueConstraints = (source: SurveySourceExport): void => {
  assertUnique(
    source.records.categories.map(({ slug }) => slug),
    'Category',
    'slug',
  )
  assertUnique(
    source.records.users.map(({ externalId }) => externalId),
    'UsersUser',
    'id',
  )
  assertUnique(
    source.records.documentMirrors.map(({ externalId }) => externalId),
    'DocumentsDocument',
    'id',
  )
}

const assertSortedUniqueRows = (source: SurveySourceExport): void => {
  for (const [table, rows] of Object.entries(
    surveySourceTableRows(source.records),
  )) {
    const keys = rows.map(rowKey)
    if (
      !sameJson(keys, [...keys].sort()) ||
      new Set(keys).size !== keys.length
    ) {
      fail(
        'SURVEY_SOURCE_ROW_ORDER_INVALID',
        `Survey ${table} rows are not unique in canonical source order`,
      )
    }
  }
}

const indexColumns = (
  index: SurveyPhysicalTable['indexes'][number],
): readonly string[] =>
  [...index.columns]
    .sort((left, right) => left.position - right.position)
    .map(({ name }) => name)

const assertPhysicalTableEnvelope = (table: SurveyPhysicalTable): void => {
  const expected =
    surveyServingTableEnvelopes[
      table.name as keyof typeof surveyServingTableEnvelopes
    ]
  if (!expected) {
    fail(
      'SURVEY_PHYSICAL_TABLE_UNEXPECTED',
      'Survey physical descriptor contains an unexpected business table',
    )
  }
  const columns = [...table.columns]
    .sort((left, right) => left.ordinalPosition - right.ordinalPosition)
    .map(({ name }) => name)
  const nullable = table.columns
    .filter(({ nullable: value }) => value)
    .map(({ name }) => name)
  const unique = table.indexes
    .filter(({ kind }) => kind === 'primary' || kind === 'unique')
    .map(indexColumns)
    .sort((left, right) =>
      left.join('\u001f').localeCompare(right.join('\u001f')),
    )
  const expectedUnique = [...expected.unique].sort((left, right) =>
    left.join('\u001f').localeCompare(right.join('\u001f')),
  )
  if (
    !sameJson(columns, expected.columns) ||
    !sameJson(nullable, expected.nullable) ||
    !sameJson(unique, expectedUnique)
  ) {
    fail(
      'SURVEY_PHYSICAL_TABLE_ENVELOPE_MISMATCH',
      `Survey table ${table.name} differs from the reviewed beta.18 envelope`,
    )
  }
  const expectedForeignKeys = Object.entries(surveyServingRelationOrientation)
    .filter(([key]) => key.startsWith(`${table.name}.`))
    .map(([key, target]) => ({
      column: key.slice(table.name.length + 1),
      target,
    }))
    .sort((left, right) => left.column.localeCompare(right.column))
  const actualForeignKeys = table.foreignKeys
    .flatMap((foreignKey) =>
      foreignKey.columns.map((column, index) => ({
        column,
        target: `${foreignKey.referencedTable}.${foreignKey.referencedColumns[index] ?? ''}`,
      })),
    )
    .sort((left, right) => left.column.localeCompare(right.column))
  if (!sameJson(actualForeignKeys, expectedForeignKeys)) {
    fail(
      'SURVEY_PHYSICAL_RELATION_ORIENTATION_MISMATCH',
      `Survey table ${table.name} relation orientation differs from beta.18`,
    )
  }
}

const assertPhysicalTables = (source: SurveySourceExport): void => {
  const names = source.physicalTables.map(({ name }) => name)
  if (
    !sameJson(names, [...surveyServingBusinessTables].sort()) ||
    new Set(names).size !== names.length
  ) {
    fail(
      'SURVEY_PHYSICAL_TABLE_SET_MISMATCH',
      'Survey physical descriptors do not cover exactly the beta.18 tables',
    )
  }
  for (const table of source.physicalTables) {
    if (
      !sameJson(
        table.columns.map(({ ordinalPosition }) => ordinalPosition),
        table.columns.map((_, index) => index + 1),
      ) ||
      !sameJson(
        table.indexes.map(({ name }) => name),
        table.indexes.map(({ name }) => name).sort(),
      ) ||
      !sameJson(
        table.foreignKeys.map(({ name }) => name),
        table.foreignKeys.map(({ name }) => name).sort(),
      )
    ) {
      fail(
        'SURVEY_PHYSICAL_DESCRIPTOR_ORDER_INVALID',
        'Survey physical descriptors are not in canonical order',
      )
    }
    assertPhysicalTableEnvelope(table)
  }
  if (
    source.manifest.physicalDatabaseFingerprint !==
    checksumSurveyPhysicalTables(source.physicalTables)
  ) {
    fail(
      'SURVEY_PHYSICAL_DATABASE_FINGERPRINT_MISMATCH',
      'Survey physical database fingerprint disagrees with descriptors',
    )
  }
}

const deepFreeze = <Value>(value: Value): Value => {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) {
    return value
  }
  for (const child of Object.values(value)) deepFreeze(child)
  return Object.freeze(value)
}

export type VerifiedSurveySourceExport = {
  readonly rawChecksum: string
  readonly source: SurveySourceExport
}

export const parseSurveySourceExport = (
  input: unknown,
): VerifiedSurveySourceExport => {
  let decoded = input
  if (typeof input === 'string') {
    try {
      decoded = JSON.parse(input) as unknown
    } catch {
      return fail(
        'SURVEY_SOURCE_JSON_INVALID',
        'Survey source is not valid JSON',
      )
    }
  }
  const parsed = surveySourceExportSchema.safeParse(decoded)
  if (!parsed.success) {
    return fail(
      'SURVEY_SOURCE_SHAPE_INVALID',
      'Survey source does not match the strict export contract',
    )
  }
  const source = parsed.data
  selectSurveySourceAdapter(source.manifest.sourceVersion)
  if (
    source.manifest.featureAssignment !== source.manifest.coreAssignment.status
  ) {
    return fail(
      'SURVEY_CORE_ASSIGNMENT_MISMATCH',
      'Survey source enablement disagrees with authoritative Core evidence',
    )
  }
  if (
    source.manifest.sourceCommit !== surveyServingCommit ||
    source.manifest.sourceRootTree !== surveyServingRootTree ||
    source.manifest.applicationTreeFingerprint !==
      surveyServingApplicationTree ||
    source.manifest.datamodelTreeFingerprint !== surveyServingDatamodelTree ||
    source.manifest.manifestBlobFingerprint !== surveyServingManifestBlob ||
    !sameJson(
      source.manifest.datamodelBlobFingerprints,
      surveyServingDatamodelBlobs,
    )
  ) {
    return fail(
      'SURVEY_SOURCE_GIT_FINGERPRINT_MISMATCH',
      'Survey source Git identity differs from reviewed beta.18',
    )
  }
  if (
    source.manifest.schemaFingerprint !== surveyServingSchemaFingerprint ||
    !sameJson(source.schemaInventory, surveyServingSchemaInventory)
  ) {
    return fail(
      'SURVEY_SCHEMA_FINGERPRINT_MISMATCH',
      'Survey logical schema differs from reviewed beta.18',
    )
  }
  const metadataAllowed = source.manifest.metadataTableNames.every((name) =>
    /^_(?:Migration|RelayId)(?:$|_)/u.test(name),
  )
  if (
    !sameJson(
      source.manifest.businessTableNames,
      [...surveyServingBusinessTables].sort(),
    ) ||
    !sameJson(
      source.manifest.metadataTableNames,
      [...source.manifest.metadataTableNames].sort(),
    ) ||
    !metadataAllowed ||
    source.manifest.unexpectedBusinessTables.length > 0 ||
    source.manifest.abandonedPrefixedTables.length > 0 ||
    source.manifest.scalarListAnomalies.length > 0 ||
    source.manifest.relationAnomalies.length > 0
  ) {
    return fail(
      'SURVEY_TABLE_INVENTORY_MISMATCH',
      'Survey source contains missing, unexpected, abandoned, or anomalous tables',
    )
  }
  assertPhysicalTables(source)
  assertSortedUniqueRows(source)
  assertLogicalUniqueConstraints(source)
  assertTimestamps(source)
  const tableChecksums = Object.fromEntries(
    Object.entries(surveySourceTableRows(source.records)).map(
      ([table, rows]) => [table, checksumJson(rows as unknown as JsonValue)],
    ),
  )
  if (!sameJson(source.manifest.tableChecksums, tableChecksums)) {
    return fail(
      'SURVEY_TABLE_CHECKSUM_MISMATCH',
      'Survey per-table checksums disagree with immutable source rows',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      createSurveySourceCounts(source.records),
    )
  ) {
    return fail(
      'SURVEY_SOURCE_COUNT_MISMATCH',
      'Survey source counts disagree with the record graph',
    )
  }
  if (
    source.manifest.recordsChecksum !==
    checksumJson(source.records as unknown as JsonValue)
  ) {
    return fail(
      'SURVEY_RECORDS_CHECKSUM_MISMATCH',
      'Survey rows disagree with the immutable snapshot checksum',
    )
  }
  if (
    source.manifest.objectsChecksum !==
    checksumSurveySourceObjects(source.records)
  ) {
    return fail(
      'SURVEY_OBJECTS_CHECKSUM_MISMATCH',
      'Survey object evidence disagrees with immutable inventory',
    )
  }
  const immutable = deepFreeze(source)
  return deepFreeze({
    rawChecksum: checksumJson(immutable as unknown as JsonValue),
    source: immutable,
  })
}

export const parseSurveySourceExportJson = (
  json: string,
): VerifiedSurveySourceExport => parseSurveySourceExport(json)
