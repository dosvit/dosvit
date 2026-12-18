import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { PublicDiscussionsImportError } from './public-discussions-error'
import {
  publicDiscussionsServingBusinessTables,
  publicDiscussionsServingRelationOrientation,
  publicDiscussionsServingSchemaFingerprint,
  publicDiscussionsServingSchemaInventory,
  publicDiscussionsServingTableEnvelopes,
} from './public-discussions-schema-inventory'
import {
  type PublicDiscussionsMysqlDateTime,
  type PublicDiscussionsPhysicalTable,
  type PublicDiscussionsSourceExport,
  type PublicDiscussionsSourceRecords,
  publicDiscussionsSourceExportSchema,
} from './public-discussions-source-schema'
import {
  publicDiscussionsServingCommit,
  publicDiscussionsServingDatamodelBlobs,
  publicDiscussionsServingDatamodelTree,
  publicDiscussionsServingManifestBlob,
  publicDiscussionsServingRootTree,
  selectPublicDiscussionsSourceAdapter,
} from './public-discussions-version'

export {
  publicDiscussionsServingBusinessTables,
  publicDiscussionsServingSchemaFingerprint,
  publicDiscussionsServingSchemaInventory,
} from './public-discussions-schema-inventory'
export type {
  PublicDiscussionsMysqlDateTime,
  PublicDiscussionsPhysicalTable,
  PublicDiscussionsSourceExport,
  PublicDiscussionsSourceObject,
  PublicDiscussionsSourceRecords,
} from './public-discussions-source-schema'

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

const fail = (code: string, message: string): never => {
  throw new PublicDiscussionsImportError(code, message)
}

export const publicDiscussionsSourceTableRows = (
  records: PublicDiscussionsSourceRecords,
): Readonly<Record<string, readonly unknown[]>> => ({
  About: records.abouts,
  AboutTranslation: records.aboutTranslations,
  Act: records.acts,
  Act_related_temp: records.actRelatedTemp,
  Category: records.categories,
  CategoryTranslation: records.categoryTranslations,
  Comment: records.comments,
  Consultation: records.consultations,
  DocumentsDocument: records.documents,
  GeocodingAddress: records.addresses,
  Like: records.likes,
  Section: records.sections,
  Tag: records.tags,
  TagTranslation: records.tagTranslations,
  Type: records.types,
  TypeTranslation: records.typeTranslations,
  UsersUser: records.users,
  _AboutTranslation: records.aboutTranslationEdges,
  _ActCategory: records.actCategoryEdges,
  _ActComments: records.actCommentEdges,
  _ActLikes: records.actLikeEdges,
  _ActTags: records.actTagEdges,
  _ActToConsultation: records.actConsultationEdges,
  _ActToDocumentsDocument: records.actDocumentEdges,
  _ActType: records.actTypeEdges,
  _CategoryTranslation: records.categoryTranslationEdges,
  _CommentToComment: records.commentParentEdges,
  _CommentToUsersUser: records.commentUserEdges,
  _LikeComments: records.commentLikeEdges,
  _LikeToUsersUser: records.likeUserEdges,
  _SectionAct: records.sectionActEdges,
  _SectionComments: records.sectionCommentEdges,
  _SectionLikes: records.sectionLikeEdges,
  _TagTranslations: records.tagTranslationEdges,
  _TypeTranslation: records.typeTranslationEdges,
  _UnitGeoPoint: records.consultationAddressEdges,
})

export const createPublicDiscussionsSourceCounts = (
  records: PublicDiscussionsSourceRecords,
): Readonly<Record<string, number>> => ({
  ...Object.fromEntries(
    Object.entries(publicDiscussionsSourceTableRows(records)).map(
      ([table, rows]) => [table, rows.length],
    ),
  ),
  InlineAsset: records.inlineAssets.length,
})

export const checksumPublicDiscussionsSourceObjects = (
  records: PublicDiscussionsSourceRecords,
): string =>
  checksumJson(
    records.inlineAssets.map((asset) => ({
      id: asset.id,
      ownerKind: asset.ownerKind,
      ownerId: asset.ownerId,
      bodyImageIndex: asset.bodyImageIndex,
      sourceObject: asset.sourceObject,
    })) as unknown as JsonValue,
  )

export const checksumPublicDiscussionsPhysicalTables = (
  tables: readonly PublicDiscussionsPhysicalTable[],
): string => checksumJson(tables as unknown as JsonValue)

const rawBase = (value: PublicDiscussionsMysqlDateTime): string =>
  value.raw.slice(0, 19)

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

export const publicDiscussionsMysqlTimestampIsAmbiguous = (
  value: PublicDiscussionsMysqlDateTime,
  timezone: string,
): boolean => {
  const instant = new Date(value.instant)
  for (const deltaMinutes of [-120, -60, 60, 120]) {
    const alternate = new Date(instant.valueOf() + deltaMinutes * 60_000)
    if (renderLocal(alternate, timezone) === rawBase(value)) return true
  }
  return false
}

export const canonicalPublicDiscussionsInstant = (
  value: PublicDiscussionsMysqlDateTime,
): string => {
  const base = value.instant.replace(/(?:\.\d{1,6})?Z$/u, '')
  return `${base}.${fraction(value.instant)}Z`
}

const assertTimestampEvidence = (
  value: PublicDiscussionsMysqlDateTime,
  timezone: string,
): void => {
  const instant = new Date(value.instant)
  if (
    Number.isNaN(instant.valueOf()) ||
    renderLocal(instant, timezone) !== rawBase(value) ||
    fraction(value.raw) !== fraction(value.instant)
  ) {
    fail(
      'PUBLIC_DISCUSSIONS_SOURCE_TIMESTAMP_EVIDENCE_MISMATCH',
      'Public Discussions raw MySQL timestamp does not render to its recorded source-timezone instant',
    )
  }
}

const timestampRows = (
  records: PublicDiscussionsSourceRecords,
): readonly {
  readonly createdAt: PublicDiscussionsMysqlDateTime
  readonly updatedAt: PublicDiscussionsMysqlDateTime
}[][] => [
  records.abouts,
  records.aboutTranslations,
  records.acts,
  records.categories,
  records.categoryTranslations,
  records.comments,
  records.consultations,
  records.documents,
  records.addresses,
  records.likes,
  records.sections,
  records.tags,
  records.tagTranslations,
  records.types,
  records.typeTranslations,
  records.users,
]

const assertAllTimestampEvidence = (
  source: PublicDiscussionsSourceExport,
): void => {
  const timezone = source.manifest.sourceTimezone
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    fail(
      'PUBLIC_DISCUSSIONS_SOURCE_TIMEZONE_INVALID',
      'Public Discussions source timezone is not a supported IANA zone',
    )
  }
  for (const rows of timestampRows(source.records)) {
    for (const row of rows) {
      assertTimestampEvidence(row.createdAt, timezone)
      assertTimestampEvidence(row.updatedAt, timezone)
    }
  }
  for (const act of source.records.acts) {
    if (act.publicationDate) {
      assertTimestampEvidence(act.publicationDate, timezone)
    }
    if (act.discussionEndDate) {
      assertTimestampEvidence(act.discussionEndDate, timezone)
    }
  }
  for (const consultation of source.records.consultations) {
    if (consultation.dateTime) {
      assertTimestampEvidence(consultation.dateTime, timezone)
    }
  }
}

const rowKey = (row: unknown): string => {
  const value = row as {
    readonly id?: string
    readonly a?: string
    readonly b?: string
    readonly nodeId?: string
    readonly position?: number
    readonly ownerKind?: string
    readonly ownerId?: string
    readonly bodyImageIndex?: number
  }
  if (value.a !== undefined && value.b !== undefined) {
    return `${value.a}\u001f${value.b}`
  }
  if (value.nodeId !== undefined && value.position !== undefined) {
    return `${value.nodeId}\u001f${String(value.position).padStart(12, '0')}`
  }
  if (
    value.ownerKind !== undefined &&
    value.ownerId !== undefined &&
    value.bodyImageIndex !== undefined
  ) {
    return `${value.ownerKind}\u001f${value.ownerId}\u001f${String(value.bodyImageIndex).padStart(12, '0')}\u001f${value.id ?? ''}`
  }
  return value.id ?? ''
}

const assertSortedUniqueRows = (
  source: PublicDiscussionsSourceExport,
): void => {
  const sets = [
    ...Object.entries(publicDiscussionsSourceTableRows(source.records)),
    ['InlineAsset', source.records.inlineAssets] as const,
  ]
  for (const [table, rows] of sets) {
    const keys = rows.map(rowKey)
    const sorted = [...keys].sort()
    if (!sameJson(keys, sorted) || new Set(keys).size !== keys.length) {
      fail(
        'PUBLIC_DISCUSSIONS_SOURCE_ROW_ORDER_INVALID',
        `Public Discussions ${table} rows are not unique in canonical source order`,
      )
    }
  }
}

const indexColumns = (
  index: PublicDiscussionsPhysicalTable['indexes'][number],
): readonly string[] =>
  [...index.columns]
    .sort((left, right) => left.position - right.position)
    .map(({ name }) => name)

const assertPhysicalTableEnvelope = (
  table: PublicDiscussionsPhysicalTable,
): void => {
  const expected =
    publicDiscussionsServingTableEnvelopes[
      table.name as keyof typeof publicDiscussionsServingTableEnvelopes
    ]
  if (!expected) {
    fail(
      'PUBLIC_DISCUSSIONS_PHYSICAL_TABLE_UNEXPECTED',
      'Public Discussions physical descriptor contains an unexpected business table',
    )
  }
  const columns = [...table.columns]
    .sort((left, right) => left.ordinalPosition - right.ordinalPosition)
    .map(({ name }) => name)
  const nullable = table.columns
    .filter(({ nullable }) => nullable)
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
      'PUBLIC_DISCUSSIONS_PHYSICAL_TABLE_ENVELOPE_MISMATCH',
      `Public Discussions table ${table.name} differs from the beta.15 column/nullability/identity envelope`,
    )
  }

  const expectedForeignKeys = Object.entries(
    publicDiscussionsServingRelationOrientation,
  )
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
      'PUBLIC_DISCUSSIONS_PHYSICAL_RELATION_ORIENTATION_MISMATCH',
      `Public Discussions table ${table.name} foreign-key orientation differs from beta.15`,
    )
  }
}

const assertPhysicalTables = (source: PublicDiscussionsSourceExport): void => {
  const names = source.physicalTables.map(({ name }) => name)
  if (
    !sameJson(names, [...publicDiscussionsServingBusinessTables].sort()) ||
    new Set(names).size !== names.length
  ) {
    fail(
      'PUBLIC_DISCUSSIONS_PHYSICAL_TABLE_SET_MISMATCH',
      'Public Discussions physical descriptors do not cover exactly the beta.15 business tables',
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
        'PUBLIC_DISCUSSIONS_PHYSICAL_DESCRIPTOR_ORDER_INVALID',
        'Public Discussions physical descriptors are not in canonical order',
      )
    }
    assertPhysicalTableEnvelope(table)
  }
  if (
    source.manifest.physicalDatabaseFingerprint !==
    checksumPublicDiscussionsPhysicalTables(source.physicalTables)
  ) {
    fail(
      'PUBLIC_DISCUSSIONS_PHYSICAL_DATABASE_FINGERPRINT_MISMATCH',
      'Public Discussions physical database fingerprint disagrees with supplied descriptors',
    )
  }
}

const assertTableChecksums = (source: PublicDiscussionsSourceExport): void => {
  const expected = Object.fromEntries(
    Object.entries(publicDiscussionsSourceTableRows(source.records)).map(
      ([table, rows]) => [table, checksumJson(rows as unknown as JsonValue)],
    ),
  )
  if (!sameJson(source.manifest.tableChecksums, expected)) {
    fail(
      'PUBLIC_DISCUSSIONS_TABLE_CHECKSUM_MISMATCH',
      'Public Discussions per-table checksums disagree with immutable source rows',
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

export type VerifiedPublicDiscussionsSourceExport = {
  readonly rawChecksum: string
  readonly source: PublicDiscussionsSourceExport
}

export const parsePublicDiscussionsSourceExport = (
  input: unknown,
): VerifiedPublicDiscussionsSourceExport => {
  let decoded: unknown = input
  if (typeof input === 'string') {
    try {
      decoded = JSON.parse(input) as unknown
    } catch {
      return fail(
        'PUBLIC_DISCUSSIONS_SOURCE_JSON_INVALID',
        'Public Discussions source export is not valid JSON',
      )
    }
  }
  const parsed = publicDiscussionsSourceExportSchema.safeParse(decoded)
  if (!parsed.success) {
    return fail(
      'PUBLIC_DISCUSSIONS_SOURCE_SHAPE_INVALID',
      'Public Discussions source export does not match the strict contract',
    )
  }
  const source = parsed.data
  selectPublicDiscussionsSourceAdapter(source.manifest.sourceVersion)
  if (
    source.manifest.featureAssignment !== source.manifest.coreAssignment.status
  ) {
    return fail(
      'PUBLIC_DISCUSSIONS_CORE_ASSIGNMENT_MISMATCH',
      'Public Discussions source state disagrees with authoritative Core evidence',
    )
  }
  if (
    source.manifest.sourceCommit !== publicDiscussionsServingCommit ||
    source.manifest.sourceRootTree !== publicDiscussionsServingRootTree ||
    source.manifest.datamodelTreeFingerprint !==
      publicDiscussionsServingDatamodelTree ||
    source.manifest.manifestBlobFingerprint !==
      publicDiscussionsServingManifestBlob ||
    !sameJson(
      source.manifest.datamodelBlobFingerprints,
      publicDiscussionsServingDatamodelBlobs,
    )
  ) {
    return fail(
      'PUBLIC_DISCUSSIONS_SOURCE_GIT_FINGERPRINT_MISMATCH',
      'Public Discussions source Git identity differs from the reviewed beta.15 tag',
    )
  }
  if (
    source.manifest.schemaFingerprint !==
      publicDiscussionsServingSchemaFingerprint ||
    !sameJson(source.schemaInventory, publicDiscussionsServingSchemaInventory)
  ) {
    return fail(
      'PUBLIC_DISCUSSIONS_SCHEMA_FINGERPRINT_MISMATCH',
      'Public Discussions logical schema inventory differs from beta.15',
    )
  }
  const metadataAllowed = source.manifest.metadataTableNames.every((name) =>
    /^_(?:Migration|RelayId)(?:$|_)/u.test(name),
  )
  if (
    !sameJson(
      source.manifest.businessTableNames,
      [...publicDiscussionsServingBusinessTables].sort(),
    ) ||
    !sameJson(
      source.manifest.metadataTableNames,
      [...source.manifest.metadataTableNames].sort(),
    ) ||
    !metadataAllowed ||
    source.manifest.unexpectedBusinessTables.length > 0 ||
    source.manifest.abandonedPrefixedTables.length > 0 ||
    source.manifest.relationAnomalies.length > 0
  ) {
    return fail(
      'PUBLIC_DISCUSSIONS_TABLE_INVENTORY_MISMATCH',
      'Public Discussions source contains missing, unexpected, abandoned-migration, or relation residue',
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
      'PUBLIC_DISCUSSIONS_INLINE_IMAGE_INVENTORY_MISMATCH',
      'Public Discussions inline-image scan is incomplete or disagrees with evidence',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      createPublicDiscussionsSourceCounts(source.records),
    )
  ) {
    return fail(
      'PUBLIC_DISCUSSIONS_SOURCE_COUNT_MISMATCH',
      'Public Discussions source counts disagree with the record graph',
    )
  }
  if (
    source.manifest.recordsChecksum !==
    checksumJson(source.records as unknown as JsonValue)
  ) {
    return fail(
      'PUBLIC_DISCUSSIONS_RECORDS_CHECKSUM_MISMATCH',
      'Public Discussions records disagree with the immutable snapshot checksum',
    )
  }
  if (
    source.manifest.objectsChecksum !==
    checksumPublicDiscussionsSourceObjects(source.records)
  ) {
    return fail(
      'PUBLIC_DISCUSSIONS_OBJECTS_CHECKSUM_MISMATCH',
      'Public Discussions object evidence disagrees with the immutable inventory checksum',
    )
  }
  const immutable = deepFreeze(source)
  return deepFreeze({
    rawChecksum: checksumJson(immutable as unknown as JsonValue),
    source: immutable,
  })
}

export const parsePublicDiscussionsSourceExportJson = (
  json: string,
): VerifiedPublicDiscussionsSourceExport =>
  parsePublicDiscussionsSourceExport(json)
