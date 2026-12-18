import { createHash } from 'node:crypto'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { BroadcastsImportError } from './broadcasts-error'
import {
  broadcastsDatamodelBlobFingerprints,
  broadcastsDatamodelTreeFingerprint,
  broadcastsServingSchemaFingerprint,
  broadcastsServingSchemaInventory,
  broadcastsServingTableNames,
} from './broadcasts-schema-inventory'
import {
  type BroadcastsPhysicalTable,
  type BroadcastsSourceExport,
  type BroadcastsSourceRecords,
  broadcastsSourceExportSchema,
} from './broadcasts-source-schema'
import {
  type BroadcastsSourceAdapter,
  broadcastsLegacyVersions,
  selectBroadcastsSourceAdapter,
} from './broadcasts-version'

export {
  broadcastsDatamodelBlobFingerprints,
  broadcastsDatamodelTreeFingerprint,
  broadcastsServingSchemaFingerprint,
  broadcastsServingSchemaInventory,
  broadcastsServingTableNames,
} from './broadcasts-schema-inventory'
export type {
  BroadcastsPhysicalTable,
  BroadcastsSourceExport,
  BroadcastsSourceRecords,
} from './broadcasts-source-schema'

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

export const checksumBroadcastsSourceRecords = (
  records: BroadcastsSourceRecords,
): string => checksumJson(asJson(records))

export const checksumBroadcastsSourceObjects = (
  records: BroadcastsSourceRecords,
): string =>
  checksumJson(
    records.files
      .filter(
        (
          file,
        ): file is typeof file & {
          readonly sourceObject: NonNullable<typeof file.sourceObject>
        } => file.sourceObject !== null,
      )
      .map(({ id, sourceObject }) => ({ legacyFileId: id, ...sourceObject }))
      .sort((left, right) =>
        left.legacyFileId.localeCompare(right.legacyFileId),
      ),
  )

export const expectedBroadcastsSourceCounts = (
  records: BroadcastsSourceRecords,
): BroadcastsSourceExport['manifest']['sourceCounts'] => ({
  About: records.abouts.length,
  AboutTranslation: records.translations.length,
  File: records.files.length,
  Video: records.videos.length,
  _AboutTranslation: records.aboutTranslations.length,
  _VideoCover: records.videoCovers.length,
})

export const canonicalBroadcastsPhysicalTableFingerprints = (
  physicalTables: Readonly<Record<string, BroadcastsPhysicalTable>>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(physicalTables).map(([name, table]) => [
      name,
      checksumJson(asJson(table)),
    ]),
  )

export const canonicalBroadcastsPhysicalDatabaseFingerprint = (
  tableFingerprints: Readonly<Record<string, string>>,
): string =>
  checksumJson(
    Object.entries(tableFingerprints)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([table, fingerprint]) => ({ table, fingerprint })),
  )

const assertTimezone = (timezone: string): void => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    throw new BroadcastsImportError(
      'BROADCASTS_SOURCE_TIMEZONE_INVALID',
      'Broadcasts source timezone is not a supported IANA zone',
    )
  }
}

const assertUnique = (
  values: readonly string[],
  code: string,
  message: string,
): void => {
  if (new Set(values).size !== values.length) {
    throw new BroadcastsImportError(code, message)
  }
}

const assertContiguous = (
  positions: readonly number[],
  code: string,
  message: string,
): void => {
  if (positions.some((position, index) => position !== index + 1)) {
    throw new BroadcastsImportError(code, message)
  }
}

const expectedColumns = (tableName: string): readonly string[] | undefined =>
  broadcastsServingSchemaInventory.tables[
    tableName as keyof typeof broadcastsServingSchemaInventory.tables
  ]

const expectedNullableColumns = (tableName: string): ReadonlySet<string> =>
  new Set(
    broadcastsServingSchemaInventory.nullableColumns[
      tableName as keyof typeof broadcastsServingSchemaInventory.nullableColumns
    ] ?? [],
  )

const assertPhysicalTable = (
  tableName: string,
  table: BroadcastsPhysicalTable,
  physicalTables: Readonly<Record<string, BroadcastsPhysicalTable>>,
): void => {
  const reviewedColumns = expectedColumns(tableName)
  const columnNames = table.columns.map(({ name }) => name)
  assertUnique(
    columnNames,
    'BROADCASTS_PHYSICAL_COLUMN_INVENTORY_INVALID',
    'Broadcasts physical table contains duplicate columns',
  )
  assertContiguous(
    table.columns.map(({ ordinalPosition }) => ordinalPosition),
    'BROADCASTS_PHYSICAL_COLUMN_ORDER_INVALID',
    'Broadcasts physical columns are not in contiguous ordinal order',
  )
  if (
    !reviewedColumns ||
    !sameJson([...columnNames].sort(), [...reviewedColumns].sort())
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_PHYSICAL_COLUMN_INVENTORY_MISMATCH',
      'Broadcasts physical columns differ from the serving family',
    )
  }
  const nullableColumns = expectedNullableColumns(tableName)
  if (
    table.columns.some(
      ({ name, nullable }) => nullable !== nullableColumns.has(name),
    )
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_PHYSICAL_COLUMN_NULLABILITY_MISMATCH',
      'Broadcasts physical nullability differs from the serving family',
    )
  }

  const localColumns = new Set(columnNames)
  const indexNames = table.indexes.map(({ name }) => name)
  assertUnique(
    indexNames,
    'BROADCASTS_PHYSICAL_INDEX_INVENTORY_INVALID',
    'Broadcasts physical table contains duplicate indexes',
  )
  if (!sameJson(indexNames, [...indexNames].sort())) {
    throw new BroadcastsImportError(
      'BROADCASTS_PHYSICAL_INDEX_ORDER_INVALID',
      'Broadcasts physical indexes are not in canonical name order',
    )
  }
  for (const index of table.indexes) {
    const names = index.columns.map(({ name }) => name)
    assertUnique(
      names,
      'BROADCASTS_PHYSICAL_INDEX_INVENTORY_INVALID',
      'Broadcasts physical index contains duplicate columns',
    )
    assertContiguous(
      index.columns.map(({ position }) => position),
      'BROADCASTS_PHYSICAL_INDEX_ORDER_INVALID',
      'Broadcasts physical index columns are not contiguous',
    )
    if (names.some((name) => !localColumns.has(name))) {
      throw new BroadcastsImportError(
        'BROADCASTS_PHYSICAL_INDEX_COLUMN_UNKNOWN',
        'Broadcasts physical index references an unknown column',
      )
    }
  }

  const foreignKeyNames = table.foreignKeys.map(({ name }) => name)
  assertUnique(
    foreignKeyNames,
    'BROADCASTS_PHYSICAL_FOREIGN_KEY_INVENTORY_INVALID',
    'Broadcasts physical table contains duplicate foreign keys',
  )
  if (!sameJson(foreignKeyNames, [...foreignKeyNames].sort())) {
    throw new BroadcastsImportError(
      'BROADCASTS_PHYSICAL_FOREIGN_KEY_ORDER_INVALID',
      'Broadcasts physical foreign keys are not in canonical name order',
    )
  }
  for (const foreignKey of table.foreignKeys) {
    const referenced = physicalTables[foreignKey.referencedTable]
    const referencedColumns = new Set(
      referenced?.columns.map(({ name }) => name) ?? [],
    )
    if (
      foreignKey.columns.length !== foreignKey.referencedColumns.length ||
      foreignKey.columns.some((name) => !localColumns.has(name)) ||
      foreignKey.referencedColumns.some((name) => !referencedColumns.has(name))
    ) {
      throw new BroadcastsImportError(
        'BROADCASTS_PHYSICAL_FOREIGN_KEY_INVALID',
        'Broadcasts physical foreign key has an unknown or mismatched reference',
      )
    }
  }

  const entityTable = !tableName.startsWith('_')
  const hasExpectedIdentity = entityTable
    ? table.indexes.some(
        (index) =>
          index.kind === 'primary' &&
          index.columns.length === 1 &&
          index.columns[0]?.name === 'id',
      )
    : table.indexes.some(
        (index) =>
          index.kind === 'unique' &&
          sameJson(
            index.columns.map(({ name }) => name),
            ['A', 'B'],
          ),
      )
  if (!hasExpectedIdentity) {
    throw new BroadcastsImportError(
      'BROADCASTS_PHYSICAL_IDENTITY_MISMATCH',
      'Broadcasts physical identity constraints differ from the serving family',
    )
  }
}

const assertRelationOrientation = (
  physicalTables: Readonly<Record<string, BroadcastsPhysicalTable>>,
): void => {
  const expected = broadcastsServingSchemaInventory.relationOrientation
  const observed: Record<string, string> = {}
  for (const relationTable of ['_AboutTranslation', '_VideoCover'] as const) {
    const table = physicalTables[relationTable]
    if (!table) continue
    for (const foreignKey of table.foreignKeys) {
      if (
        foreignKey.columns.length === 1 &&
        foreignKey.referencedColumns.length === 1
      ) {
        const column = foreignKey.columns[0]
        const referencedColumn = foreignKey.referencedColumns[0]
        if (column && referencedColumn) {
          observed[`${relationTable}.${column}`] =
            `${foreignKey.referencedTable}.${referencedColumn}`
        }
      }
    }
  }
  if (!sameJson(observed, expected)) {
    throw new BroadcastsImportError(
      'BROADCASTS_PHYSICAL_RELATION_ORIENTATION_MISMATCH',
      'Broadcasts physical relation orientation is not the reviewed Prisma graph',
    )
  }
}

const assertPhysicalFingerprints = (source: BroadcastsSourceExport): void => {
  const names = [...source.manifest.tableNames].sort()
  if (!sameJson(names, broadcastsServingTableNames)) {
    throw new BroadcastsImportError(
      'BROADCASTS_PHYSICAL_TABLE_INVENTORY_MISMATCH',
      'Broadcasts source does not contain the exact serving table inventory',
    )
  }
  if (
    !sameJson(
      Object.keys(source.manifest.physicalTables).sort(),
      broadcastsServingTableNames,
    ) ||
    !sameJson(
      Object.keys(source.manifest.physicalTableFingerprints).sort(),
      broadcastsServingTableNames,
    )
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_PHYSICAL_DESCRIPTORS_INCOMPLETE',
      'Broadcasts physical descriptors and fingerprints must cover every serving table',
    )
  }
  for (const name of names) {
    const table = source.manifest.physicalTables[name]
    if (!table) {
      throw new BroadcastsImportError(
        'BROADCASTS_PHYSICAL_DESCRIPTORS_INCOMPLETE',
        'Broadcasts physical table descriptor is missing',
      )
    }
    assertPhysicalTable(name, table, source.manifest.physicalTables)
    if (
      source.manifest.physicalTableFingerprints[name] !==
      checksumJson(asJson(table))
    ) {
      throw new BroadcastsImportError(
        'BROADCASTS_PHYSICAL_TABLE_FINGERPRINT_MISMATCH',
        'Broadcasts physical table fingerprint disagrees with its descriptor',
      )
    }
  }
  assertRelationOrientation(source.manifest.physicalTables)
  if (
    source.manifest.physicalDatabaseFingerprint !==
    canonicalBroadcastsPhysicalDatabaseFingerprint(
      source.manifest.physicalTableFingerprints,
    )
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_PHYSICAL_DATABASE_FINGERPRINT_MISMATCH',
      'Broadcasts physical database fingerprint is inconsistent',
    )
  }
}

const assertVersionEvidence = (
  source: BroadcastsSourceExport,
  adapter: BroadcastsSourceAdapter,
): void => {
  const assignment = source.manifest.coreAssignment
  if (
    source.manifest.sourceCommit !== adapter.sourceCommit ||
    source.manifest.sourceRootTree !== adapter.sourceRootTree ||
    assignment.applicationVersionId !== adapter.applicationVersionId ||
    assignment.applicationRegistrationId !==
      adapter.applicationRegistrationId ||
    source.manifest.legacyVideoAuditAvailable !==
      adapter.legacyVideoAuditAvailable
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_VERSION_EVIDENCE_MISMATCH',
      'Broadcasts release, Core registration, or behavior evidence is inconsistent',
    )
  }
  for (const history of source.manifest.rolloutHistory) {
    if (!broadcastsLegacyVersions.includes(history.version as never)) {
      throw new BroadcastsImportError(
        'BROADCASTS_ROLLOUT_VERSION_UNKNOWN',
        'Broadcasts rollout history names an unknown release',
      )
    }
  }
}

export type VerifiedBroadcastsSourceExport = {
  readonly rawChecksum: string
  readonly source: BroadcastsSourceExport & {
    readonly manifest: BroadcastsSourceExport['manifest'] & {
      readonly sourceVersion: BroadcastsSourceAdapter['version']
    }
  }
  readonly adapter: BroadcastsSourceAdapter
}

export const parseBroadcastsSourceExport = (
  input: unknown,
): Omit<VerifiedBroadcastsSourceExport, 'rawChecksum'> => {
  const parsed = broadcastsSourceExportSchema.safeParse(input)
  if (!parsed.success) {
    throw new BroadcastsImportError(
      'BROADCASTS_EXPORT_SHAPE_INVALID',
      'Broadcasts source export does not match the strict reviewed shape',
    )
  }
  const source = parsed.data
  const adapter = selectBroadcastsSourceAdapter(source.manifest.sourceVersion)
  assertVersionEvidence(source, adapter)
  if (
    source.manifest.datamodelTreeFingerprint !==
      broadcastsDatamodelTreeFingerprint ||
    !sameJson(
      source.manifest.datamodelBlobFingerprints,
      broadcastsDatamodelBlobFingerprints,
    )
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_DATAMODEL_FINGERPRINT_MISMATCH',
      'Broadcasts checked-in datamodel fingerprints do not match the serving family',
    )
  }
  if (
    source.manifest.schemaFingerprint !== broadcastsServingSchemaFingerprint
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_SCHEMA_FINGERPRINT_MISMATCH',
      'Broadcasts logical schema fingerprint is not the serving family',
    )
  }
  assertPhysicalFingerprints(source)
  if (
    source.manifest.abandonedPrefixedTables.length > 0 ||
    source.manifest.migrationMetadataTables.length > 0 ||
    source.manifest.unexpectedBusinessTables.length > 0
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_V1_OR_UNKNOWN_RESIDUE',
      'Broadcasts source contains v1, migration metadata, or unknown business tables',
    )
  }
  if (
    source.manifest.featureAssignment !== source.manifest.coreAssignment.status
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_CORE_ASSIGNMENT_MISMATCH',
      'Broadcasts feature state differs from its authoritative Core assignment',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      expectedBroadcastsSourceCounts(source.records),
    )
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_SOURCE_COUNT_MISMATCH',
      'Broadcasts source counts do not match the complete graph',
    )
  }
  if (
    source.manifest.recordsChecksum !==
    checksumBroadcastsSourceRecords(source.records)
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_RECORDS_CHECKSUM_MISMATCH',
      'Broadcasts records do not match their embedded checksum',
    )
  }
  if (
    source.manifest.objectsChecksum !==
    checksumBroadcastsSourceObjects(source.records)
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_OBJECTS_CHECKSUM_MISMATCH',
      'Broadcasts cover-object evidence does not match its checksum',
    )
  }
  assertTimezone(source.manifest.sourceTimezone)
  return {
    adapter,
    source: {
      ...source,
      manifest: { ...source.manifest, sourceVersion: adapter.version },
    },
  }
}

export const parseBroadcastsSourceExportJson = (
  rawJson: string,
): VerifiedBroadcastsSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new BroadcastsImportError(
      'BROADCASTS_EXPORT_JSON_INVALID',
      'Broadcasts source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    ...parseBroadcastsSourceExport(input),
  }
}
