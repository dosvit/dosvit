import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { CalendarImportError } from './calendar-error'
import {
  calendarServingBusinessTables,
  calendarServingRelationOrientation,
  calendarServingSchemaFingerprint,
  calendarServingSchemaInventory,
  calendarServingTableEnvelopes,
} from './calendar-schema-inventory'
import {
  type CalendarMysqlDateTime,
  type CalendarPhysicalTable,
  type CalendarSourceExport,
  type CalendarSourceRecords,
  calendarSourceExportSchema,
} from './calendar-source-schema'
import {
  calendarServingCommit,
  calendarServingDatamodelBlobs,
  calendarServingDatamodelTree,
  calendarServingManifestBlob,
  calendarServingRootTree,
  selectCalendarSourceAdapter,
} from './calendar-version'

export {
  calendarServingBusinessTables,
  calendarServingSchemaFingerprint,
  calendarServingSchemaInventory,
} from './calendar-schema-inventory'
export type {
  CalendarMysqlDateTime,
  CalendarPhysicalTable,
  CalendarSourceExport,
  CalendarSourceObject,
  CalendarSourceRecords,
} from './calendar-source-schema'

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

const fail = (code: string, message: string): never => {
  throw new CalendarImportError(code, message)
}

export const calendarSourceTableRows = (
  records: CalendarSourceRecords,
): Readonly<Record<string, readonly unknown[]>> => ({
  Attachment: records.attachments,
  Event: records.events,
  File: records.files,
  Gallery: records.galleries,
  GalleryItem: records.galleryItems,
  GalleryItemTranslation: records.galleryItemTranslations,
  GeocodingAddress: records.addresses,
  Tag: records.tags,
  TagTranslation: records.tagTranslations,
  Type: records.types,
  TypeTranslation: records.typeTranslations,
  _AttachmentFile: records.attachmentFileEdges,
  _EventAttachments: records.eventAttachmentEdges,
  _EventGallery: records.eventGalleryEdges,
  _EventLocation: records.eventLocationEdges,
  _EventTag: records.eventTagEdges,
  _EventToFile: records.eventPhotoEdges,
  _EventType: records.eventTypeEdges,
  _FileToGalleryItem: records.galleryItemFileEdges,
  _GalleryItem: records.galleryItemEdges,
  _GalleryItemTranslation: records.galleryItemTranslationEdges,
  _TagTranslations: records.tagTranslationEdges,
  _TypeTranslations: records.typeTranslationEdges,
})

export const createCalendarSourceCounts = (
  records: CalendarSourceRecords,
): Readonly<Record<string, number>> => {
  const tableRows = calendarSourceTableRows(records)
  return {
    ...Object.fromEntries(
      Object.entries(tableRows).map(([table, rows]) => [table, rows.length]),
    ),
    InlineAsset: records.inlineAssets.length,
  }
}

export const checksumCalendarSourceObjects = (
  records: CalendarSourceRecords,
): string =>
  checksumJson(
    [
      ...records.files.flatMap((file) =>
        file.sourceObject
          ? [
              {
                kind: 'file' as const,
                id: file.id,
                sourceObject: file.sourceObject,
              },
            ]
          : [],
      ),
      ...records.inlineAssets.map((asset) => ({
        kind: 'inline-asset' as const,
        id: asset.id,
        sourceObject: asset.sourceObject,
      })),
    ].sort((left, right) =>
      `${left.kind}:${left.id}`.localeCompare(`${right.kind}:${right.id}`),
    ) as unknown as JsonValue,
  )

export const checksumCalendarPhysicalTables = (
  tables: readonly CalendarPhysicalTable[],
): string => checksumJson(tables as unknown as JsonValue)

const rawBase = (value: CalendarMysqlDateTime): string => value.raw.slice(0, 19)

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

export const calendarMysqlTimestampIsAmbiguous = (
  value: CalendarMysqlDateTime,
  timezone: string,
): boolean => {
  const instant = new Date(value.instant)
  for (const deltaMinutes of [-120, -60, 60, 120]) {
    const alternate = new Date(instant.valueOf() + deltaMinutes * 60_000)
    if (renderLocal(alternate, timezone) === rawBase(value)) return true
  }
  return false
}

export const canonicalCalendarInstant = (
  value: CalendarMysqlDateTime,
): string => {
  const base = value.instant.replace(/(?:\.\d{1,6})?Z$/u, '')
  return `${base}.${fraction(value.instant)}Z`
}

const assertTimestampEvidence = (
  value: CalendarMysqlDateTime,
  timezone: string,
): void => {
  const instant = new Date(value.instant)
  if (
    Number.isNaN(instant.valueOf()) ||
    renderLocal(instant, timezone) !== rawBase(value) ||
    fraction(value.raw) !== fraction(value.instant)
  ) {
    fail(
      'CALENDAR_SOURCE_TIMESTAMP_EVIDENCE_MISMATCH',
      'Calendar raw MySQL timestamp does not render to its recorded source-timezone instant',
    )
  }
}

const timestampRows = (
  records: CalendarSourceRecords,
): readonly {
  readonly createdAt: CalendarMysqlDateTime
  readonly updatedAt: CalendarMysqlDateTime
}[][] => [
  records.events,
  records.types,
  records.typeTranslations,
  records.tags,
  records.tagTranslations,
  records.files,
  records.addresses,
  records.galleries,
  records.galleryItems,
  records.galleryItemTranslations,
  records.attachments,
]

const assertAllTimestampEvidence = (source: CalendarSourceExport): void => {
  const timezone = source.manifest.sourceTimezone
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    fail(
      'CALENDAR_SOURCE_TIMEZONE_INVALID',
      'Calendar source timezone is not a supported IANA zone',
    )
  }
  for (const rows of timestampRows(source.records)) {
    for (const row of rows) {
      assertTimestampEvidence(row.createdAt, timezone)
      assertTimestampEvidence(row.updatedAt, timezone)
    }
  }
  for (const event of source.records.events) {
    assertTimestampEvidence(event.startDate, timezone)
    assertTimestampEvidence(event.endDate, timezone)
  }
}

const rowKey = (row: unknown): string => {
  const value = row as {
    readonly id?: string
    readonly a?: string
    readonly b?: string
    readonly eventId?: string
    readonly bodyImageIndex?: number
  }
  if (value.a !== undefined && value.b !== undefined) {
    return `${value.a}\u001f${value.b}`
  }
  if (value.eventId !== undefined && value.bodyImageIndex !== undefined) {
    return `${value.eventId}\u001f${String(value.bodyImageIndex).padStart(12, '0')}\u001f${value.id ?? ''}`
  }
  return value.id ?? ''
}

const assertSortedUniqueRows = (source: CalendarSourceExport): void => {
  const sets = [
    ...Object.entries(calendarSourceTableRows(source.records)),
    ['InlineAsset', source.records.inlineAssets] as const,
  ]
  for (const [table, rows] of sets) {
    const keys = rows.map(rowKey)
    const sorted = [...keys].sort()
    if (!sameJson(keys, sorted) || new Set(keys).size !== keys.length) {
      fail(
        'CALENDAR_SOURCE_ROW_ORDER_INVALID',
        `Calendar ${table} rows are not unique in canonical source order`,
      )
    }
  }
}

const indexColumns = (
  index: CalendarPhysicalTable['indexes'][number],
): readonly string[] =>
  [...index.columns]
    .sort((left, right) => left.position - right.position)
    .map(({ name }) => name)

const assertPhysicalTableEnvelope = (table: CalendarPhysicalTable): void => {
  const expected =
    calendarServingTableEnvelopes[
      table.name as keyof typeof calendarServingTableEnvelopes
    ]
  if (!expected) {
    fail(
      'CALENDAR_PHYSICAL_TABLE_UNEXPECTED',
      'Calendar physical descriptor contains an unexpected business table',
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
      'CALENDAR_PHYSICAL_TABLE_ENVELOPE_MISMATCH',
      `Calendar table ${table.name} differs from the beta.20 column/nullability/identity envelope`,
    )
  }

  const expectedForeignKeys = Object.entries(calendarServingRelationOrientation)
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
      'CALENDAR_PHYSICAL_RELATION_ORIENTATION_MISMATCH',
      `Calendar table ${table.name} foreign-key orientation differs from beta.20`,
    )
  }
}

const assertPhysicalTables = (source: CalendarSourceExport): void => {
  const names = source.physicalTables.map(({ name }) => name)
  if (
    !sameJson(names, [...calendarServingBusinessTables].sort()) ||
    new Set(names).size !== names.length
  ) {
    fail(
      'CALENDAR_PHYSICAL_TABLE_SET_MISMATCH',
      'Calendar physical descriptors do not cover exactly the beta.20 business tables',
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
        'CALENDAR_PHYSICAL_DESCRIPTOR_ORDER_INVALID',
        'Calendar physical descriptors are not in canonical order',
      )
    }
    assertPhysicalTableEnvelope(table)
  }
  if (
    source.manifest.physicalDatabaseFingerprint !==
    checksumCalendarPhysicalTables(source.physicalTables)
  ) {
    fail(
      'CALENDAR_PHYSICAL_DATABASE_FINGERPRINT_MISMATCH',
      'Calendar physical database fingerprint disagrees with supplied descriptors',
    )
  }
}

const assertTableChecksums = (source: CalendarSourceExport): void => {
  const payloads = calendarSourceTableRows(source.records)
  const expected = Object.fromEntries(
    Object.entries(payloads).map(([table, rows]) => [
      table,
      checksumJson(rows as unknown as JsonValue),
    ]),
  )
  if (!sameJson(source.manifest.tableChecksums, expected)) {
    fail(
      'CALENDAR_TABLE_CHECKSUM_MISMATCH',
      'Calendar per-table checksums disagree with immutable source rows',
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

export type VerifiedCalendarSourceExport = {
  readonly rawChecksum: string
  readonly source: CalendarSourceExport
}

export const parseCalendarSourceExport = (
  input: unknown,
): VerifiedCalendarSourceExport => {
  let decoded: unknown = input
  if (typeof input === 'string') {
    try {
      decoded = JSON.parse(input) as unknown
    } catch {
      return fail(
        'CALENDAR_SOURCE_JSON_INVALID',
        'Calendar source export is not valid JSON',
      )
    }
  }
  const parsed = calendarSourceExportSchema.safeParse(decoded)
  if (!parsed.success) {
    return fail(
      'CALENDAR_SOURCE_SHAPE_INVALID',
      'Calendar source export does not match the strict contract',
    )
  }
  const source = parsed.data
  selectCalendarSourceAdapter(source.manifest.sourceVersion)
  if (
    source.manifest.featureAssignment !== source.manifest.coreAssignment.status
  ) {
    return fail(
      'CALENDAR_CORE_ASSIGNMENT_MISMATCH',
      'Calendar source state disagrees with authoritative Core evidence',
    )
  }
  if (
    source.manifest.sourceCommit !== calendarServingCommit ||
    source.manifest.sourceRootTree !== calendarServingRootTree ||
    source.manifest.datamodelTreeFingerprint !== calendarServingDatamodelTree ||
    source.manifest.manifestBlobFingerprint !== calendarServingManifestBlob ||
    !sameJson(
      source.manifest.datamodelBlobFingerprints,
      calendarServingDatamodelBlobs,
    )
  ) {
    return fail(
      'CALENDAR_SOURCE_GIT_FINGERPRINT_MISMATCH',
      'Calendar source Git identity differs from the reviewed beta.20 tag',
    )
  }
  if (
    source.manifest.schemaFingerprint !== calendarServingSchemaFingerprint ||
    !sameJson(source.schemaInventory, calendarServingSchemaInventory)
  ) {
    return fail(
      'CALENDAR_SCHEMA_FINGERPRINT_MISMATCH',
      'Calendar logical schema inventory differs from beta.20',
    )
  }
  const metadataAllowed = source.manifest.metadataTableNames.every((name) =>
    /^_(?:Migration|RelayId)(?:$|_)/u.test(name),
  )
  if (
    !sameJson(
      source.manifest.businessTableNames,
      [...calendarServingBusinessTables].sort(),
    ) ||
    !sameJson(
      source.manifest.metadataTableNames,
      [...source.manifest.metadataTableNames].sort(),
    ) ||
    !metadataAllowed ||
    source.manifest.unexpectedBusinessTables.length > 0 ||
    source.manifest.abandonedPrefixedTables.length > 0 ||
    source.manifest.beta9UnitIdResidueColumns.length > 0 ||
    source.manifest.beta21AuditEvidenceDetected ||
    source.manifest.relationAnomalies.length > 0
  ) {
    return fail(
      'CALENDAR_TABLE_INVENTORY_MISMATCH',
      'Calendar source contains missing, unexpected, draft, beta.9, or beta.21 residue',
    )
  }
  assertPhysicalTables(source)
  assertSortedUniqueRows(source)
  assertAllTimestampEvidence(source)
  assertTableChecksums(source)
  const scan = source.manifest.inlineImageScan
  if (
    scan.unresolvedSourceUrls.length > 0 ||
    scan.bodyImageSourceCount !== scan.matchedAssetCount ||
    scan.matchedAssetCount !== source.records.inlineAssets.length
  ) {
    return fail(
      'CALENDAR_INLINE_IMAGE_INVENTORY_MISMATCH',
      'Calendar inline-image scan is incomplete or disagrees with evidence',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      createCalendarSourceCounts(source.records),
    )
  ) {
    return fail(
      'CALENDAR_SOURCE_COUNT_MISMATCH',
      'Calendar source counts disagree with the record graph',
    )
  }
  if (
    source.manifest.recordsChecksum !==
    checksumJson(source.records as unknown as JsonValue)
  ) {
    return fail(
      'CALENDAR_RECORDS_CHECKSUM_MISMATCH',
      'Calendar records disagree with the immutable snapshot checksum',
    )
  }
  if (
    source.manifest.objectsChecksum !==
    checksumCalendarSourceObjects(source.records)
  ) {
    return fail(
      'CALENDAR_OBJECTS_CHECKSUM_MISMATCH',
      'Calendar object evidence disagrees with the immutable inventory checksum',
    )
  }
  const immutable = deepFreeze(source)
  return deepFreeze({
    rawChecksum: checksumJson(immutable as unknown as JsonValue),
    source: immutable,
  })
}

export const parseCalendarSourceExportJson = (
  json: string,
): VerifiedCalendarSourceExport => parseCalendarSourceExport(json)
