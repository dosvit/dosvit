import { createHash } from 'node:crypto'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { CommunityStructureImportError } from './community-structure-error'
import {
  communityStructureDatamodelBlobFingerprints,
  communityStructureLogicalTableNamesByFamily,
  communityStructurePhysicalTableNamesByVariant,
  communityStructureSchemaFingerprintByFamily,
  communityStructureSchemaInventoryByFamily,
  communityStructureSchemaVariantsByFamily,
} from './community-structure-schema-inventory'
import {
  type CommunityStructurePhysicalTable,
  type CommunityStructureSourceExport,
  type CommunityStructureSourceRecords,
  communityStructureSourceExportSchema,
} from './community-structure-source-schema'
import {
  type CommunityStructureSourceAdapter,
  communityStructureLegacyVersions,
  selectCommunityStructureSourceAdapter,
} from './community-structure-version'

export {
  communityStructureDatamodelBlobFingerprints,
  communityStructureLogicalTableNamesByFamily,
  communityStructureSchemaFingerprintByFamily,
} from './community-structure-schema-inventory'
export type {
  CommunityStructurePhysicalTable,
  CommunityStructureSourceExport,
  CommunityStructureSourceRecords,
} from './community-structure-source-schema'

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

export const checksumCommunityStructureSourceRecords = (
  records: CommunityStructureSourceRecords,
): string => checksumJson(asJson(records))

export const checksumCommunityStructureSourceObjects = (
  records: CommunityStructureSourceRecords,
): string =>
  checksumJson(
    records.files
      .flatMap(({ id, sourceObject }) =>
        sourceObject === null ? [] : [{ fileId: id, ...sourceObject }],
      )
      .sort((left, right) =>
        left.fileId.localeCompare(right.fileId),
      ) as JsonValue,
  )

export const expectedCommunityStructureSourceCounts = (
  records: CommunityStructureSourceRecords,
): CommunityStructureSourceExport['manifest']['sourceCounts'] => ({
  Unit: records.units.length,
  UnitTranslation: records.unitTranslations.length,
  Schedule: records.schedules.length,
  Activity: records.activities.length,
  ActivityTranslation: records.activityTranslations.length,
  Authority: records.authorities.length,
  AuthorityTranslation: records.authorityTranslations.length,
  GeocodingAddress: records.geocodingAddresses.length,
  District: records.districts.length,
  DistrictAddress: records.districtAddresses.length,
  DistrictAddressTranslation: records.districtAddressTranslations.length,
  Party: records.parties.length,
  Commission: records.commissions.length,
  DocumentsConvocation: records.documentsConvocations.length,
  DocumentsDocument: records.documentsDocuments.length,
  File: records.files.length,
  UnitAttachment: records.unitAttachments.length,
  Attachment: records.attachments.length,
  Report: records.reports.length,
  ReportItem: records.reportItems.length,
  ReportItemTranslation: records.reportItemTranslations.length,
  Unit_phones: records.scalarLists.unitPhones.length,
  Unit_emails: records.scalarLists.unitEmails.length,
  Unit_convocation: records.scalarLists.unitConvocations.length,
  Schedule_workingTime: records.scalarLists.scheduleWorkingTime.length,
  _ActivityToUnit: records.relations.unitActivities.length,
  _ActivityTranslation: records.relations.activityTranslations.length,
  _UnitReportAttachments: records.relations.unitReportAttachments.length,
  _AttachmentFile: records.relations.attachmentFiles.length,
  _AuthorityToUnit: records.relations.unitAuthorities.length,
  _AuthorityTranslation: records.relations.authorityTranslations.length,
  _District: records.relations.unitDistrict.length,
  _Dostricts: records.relations.unitDistricts.length,
  _DistrictToDistrictAddress: records.relations.districtAddresses.length,
  _DistrictAddressTranslation:
    records.relations.districtAddressTranslations.length,
  _UnitPhoto: records.relations.unitPhotos.length,
  _FileToUnitAttachment: records.relations.unitAttachmentFiles.length,
  _UnitGeoPoint: records.relations.unitAddresses.length,
  _ScheduleToUnit: records.relations.unitSchedules.length,
  _Manage: records.relations.unitManagers.length,
  _DepartmentManager: records.relations.departmentManagers.length,
  _UnitToDocumentsDocument: records.relations.unitDocuments.length,
  _UnitTranslation: records.relations.unitTranslations.length,
  _UnitAttachments: records.relations.unitAttachments.length,
  _ReportItem: records.relations.reportsItems.length,
  _UnitReport: records.relations.unitReports.length,
  _FileToReportItem: records.relations.reportItemFiles.length,
  _ReportItemTranslation: records.relations.reportItemTranslations.length,
  _UnitParty: records.relations.unitParties.length,
  _UnitCommission: records.relations.unitCommissions.length,
  _UnitToDocumentsConvocation:
    records.relations.unitDocumentsConvocations.length,
  _UnitsToDocumentsConvocation:
    records.relations.unitsDocumentsConvocations.length,
})

const communityStructureSourceTableRows = (
  records: CommunityStructureSourceRecords,
): Readonly<Record<string, readonly unknown[]>> => ({
  Unit: records.units,
  UnitTranslation: records.unitTranslations,
  Schedule: records.schedules,
  Activity: records.activities,
  ActivityTranslation: records.activityTranslations,
  Authority: records.authorities,
  AuthorityTranslation: records.authorityTranslations,
  GeocodingAddress: records.geocodingAddresses,
  District: records.districts,
  DistrictAddress: records.districtAddresses,
  DistrictAddressTranslation: records.districtAddressTranslations,
  Party: records.parties,
  Commission: records.commissions,
  DocumentsConvocation: records.documentsConvocations,
  DocumentsDocument: records.documentsDocuments,
  File: records.files,
  UnitAttachment: records.unitAttachments,
  Attachment: records.attachments,
  Report: records.reports,
  ReportItem: records.reportItems,
  ReportItemTranslation: records.reportItemTranslations,
  Unit_phones: records.scalarLists.unitPhones,
  Unit_emails: records.scalarLists.unitEmails,
  Unit_convocation: records.scalarLists.unitConvocations,
  Schedule_workingTime: records.scalarLists.scheduleWorkingTime,
  _ActivityToUnit: records.relations.unitActivities,
  _ActivityTranslation: records.relations.activityTranslations,
  _UnitReportAttachments: records.relations.unitReportAttachments,
  _AttachmentFile: records.relations.attachmentFiles,
  _AuthorityToUnit: records.relations.unitAuthorities,
  _AuthorityTranslation: records.relations.authorityTranslations,
  _District: records.relations.unitDistrict,
  _Dostricts: records.relations.unitDistricts,
  _DistrictToDistrictAddress: records.relations.districtAddresses,
  _DistrictAddressTranslation: records.relations.districtAddressTranslations,
  _UnitPhoto: records.relations.unitPhotos,
  _FileToUnitAttachment: records.relations.unitAttachmentFiles,
  _UnitGeoPoint: records.relations.unitAddresses,
  _ScheduleToUnit: records.relations.unitSchedules,
  _Manage: records.relations.unitManagers,
  _DepartmentManager: records.relations.departmentManagers,
  _UnitToDocumentsDocument: records.relations.unitDocuments,
  _UnitTranslation: records.relations.unitTranslations,
  _UnitAttachments: records.relations.unitAttachments,
  _ReportItem: records.relations.reportsItems,
  _UnitReport: records.relations.unitReports,
  _FileToReportItem: records.relations.reportItemFiles,
  _ReportItemTranslation: records.relations.reportItemTranslations,
  _UnitParty: records.relations.unitParties,
  _UnitCommission: records.relations.unitCommissions,
  _UnitToDocumentsConvocation: records.relations.unitDocumentsConvocations,
  _UnitsToDocumentsConvocation: records.relations.unitsDocumentsConvocations,
})

export const checksumCommunityStructureSourceTables = (
  records: CommunityStructureSourceRecords,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(communityStructureSourceTableRows(records)).map(
      ([name, rows]) => [name, checksumJson(asJson(rows))],
    ),
  )

export const canonicalCommunityStructurePhysicalTableFingerprints = (
  physicalTables: Readonly<Record<string, CommunityStructurePhysicalTable>>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(physicalTables).map(([name, table]) => [
      name,
      checksumJson(asJson(table)),
    ]),
  )

export const canonicalCommunityStructurePhysicalDatabaseFingerprint = (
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
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_SOURCE_TIMEZONE_INVALID',
      'Community Structure source timezone is not a supported IANA zone',
    )
  }
}

type MysqlDateTimeEvidence = {
  readonly raw: string
  readonly instant: string
}

const mysqlFraction = (value: string): string =>
  (value.match(/\.(\d{1,6})/u)?.[1] ?? '').padEnd(6, '0')

const assertMysqlDateTimeEvidence = (
  value: MysqlDateTimeEvidence,
  timezone: string,
): void => {
  const instant = new Date(value.instant)
  if (Number.isNaN(instant.valueOf())) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_SOURCE_TIMESTAMP_INVALID',
      'Community Structure timestamp evidence contains an invalid instant',
    )
  }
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
      .map(({ type, value: part }) => [type, part]),
  )
  const rendered = `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
  const rawBase = value.raw.slice(0, 19)
  const instantFraction = mysqlFraction(value.instant)
  if (rendered !== rawBase || mysqlFraction(value.raw) !== instantFraction) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_SOURCE_TIMESTAMP_EVIDENCE_MISMATCH',
      'Community Structure raw MySQL timestamp does not render to its recorded instant in the reviewed source timezone',
    )
  }
}

const assertTimestampEvidence = (
  source: CommunityStructureSourceExport,
): void => {
  const timezone = source.manifest.sourceTimezone
  const entities = [
    source.records.units,
    source.records.unitTranslations,
    source.records.schedules,
    source.records.activities,
    source.records.activityTranslations,
    source.records.authorities,
    source.records.authorityTranslations,
    source.records.geocodingAddresses,
    source.records.districts,
    source.records.districtAddresses,
    source.records.districtAddressTranslations,
    source.records.parties,
    source.records.commissions,
    source.records.documentsConvocations,
    source.records.documentsDocuments,
    source.records.files,
    source.records.unitAttachments,
    source.records.attachments,
    source.records.reports,
    source.records.reportItems,
    source.records.reportItemTranslations,
  ] as const
  for (const rows of entities) {
    for (const row of rows) {
      assertMysqlDateTimeEvidence(row.createdAt, timezone)
      assertMysqlDateTimeEvidence(row.updatedAt, timezone)
    }
  }
  for (const unit of source.records.units) {
    if (unit.birthDate) assertMysqlDateTimeEvidence(unit.birthDate, timezone)
  }
}

const canonicalRowKey = (row: unknown): string => {
  const value = row as {
    readonly id?: string
    readonly entityId?: string
    readonly a?: string
    readonly b?: string
    readonly nodeId?: string
    readonly position?: number
    readonly value?: string
  }
  if (value.id !== undefined) return value.id
  if (value.entityId !== undefined) return value.entityId
  if (value.a !== undefined && value.b !== undefined)
    return `${value.a}\u001f${value.b}`
  return `${value.nodeId ?? ''}\u001f${String(value.position ?? -1).padStart(12, '0')}\u001f${value.value ?? ''}`
}

const assertCanonicalSourceRows = (
  source: CommunityStructureSourceExport,
): void => {
  const tableRows = communityStructureSourceTableRows(source.records)
  for (const tableName of source.manifest.tableNames) {
    const rows = tableRows[tableName]
    if (!rows) {
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_SOURCE_TABLE_UNMAPPED',
        `Community Structure source table ${tableName} has no raw export mapping`,
      )
    }
    const keys = rows.map(canonicalRowKey)
    if (!sameJson(keys, [...keys].sort())) {
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_SOURCE_ROW_ORDER_INVALID',
        `Community Structure source table ${tableName} is not in canonical primary-key order`,
      )
    }
  }
}

const assertUnique = (
  values: readonly string[],
  code: string,
  message: string,
): void => {
  if (new Set(values).size !== values.length) {
    throw new CommunityStructureImportError(code, message)
  }
}

const assertContiguous = (
  positions: readonly number[],
  code: string,
  message: string,
): void => {
  if (positions.some((position, index) => position !== index + 1)) {
    throw new CommunityStructureImportError(code, message)
  }
}

const assertPhysicalTable = (
  tableName: string,
  table: CommunityStructurePhysicalTable,
  physicalTables: Readonly<Record<string, CommunityStructurePhysicalTable>>,
  expectedColumns: readonly string[],
  expectedNullableColumns: ReadonlySet<string>,
): void => {
  const columnNames = table.columns.map(({ name }) => name)
  assertUnique(
    columnNames,
    'COMMUNITY_STRUCTURE_PHYSICAL_COLUMN_INVENTORY_INVALID',
    'Community Structure physical table contains duplicate columns',
  )
  assertContiguous(
    table.columns.map(({ ordinalPosition }) => ordinalPosition),
    'COMMUNITY_STRUCTURE_PHYSICAL_COLUMN_ORDER_INVALID',
    'Community Structure physical columns are not in contiguous ordinal order',
  )
  if (!sameJson([...columnNames].sort(), [...expectedColumns].sort())) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_PHYSICAL_COLUMN_INVENTORY_MISMATCH',
      `Community Structure physical columns differ for ${tableName}`,
    )
  }
  if (
    table.columns.some(
      ({ name, nullable }) => nullable !== expectedNullableColumns.has(name),
    )
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_PHYSICAL_COLUMN_NULLABILITY_MISMATCH',
      `Community Structure physical nullability differs for ${tableName}`,
    )
  }
  const localColumns = new Set(columnNames)
  const indexNames = table.indexes.map(({ name }) => name)
  assertUnique(
    indexNames,
    'COMMUNITY_STRUCTURE_PHYSICAL_INDEX_INVENTORY_INVALID',
    'Community Structure physical table contains duplicate indexes',
  )
  if (!sameJson(indexNames, [...indexNames].sort())) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_PHYSICAL_INDEX_ORDER_INVALID',
      'Community Structure physical indexes are not in canonical name order',
    )
  }
  for (const index of table.indexes) {
    const names = index.columns.map(({ name }) => name)
    assertUnique(
      names,
      'COMMUNITY_STRUCTURE_PHYSICAL_INDEX_INVENTORY_INVALID',
      'Community Structure physical index contains duplicate columns',
    )
    assertContiguous(
      index.columns.map(({ position }) => position),
      'COMMUNITY_STRUCTURE_PHYSICAL_INDEX_ORDER_INVALID',
      'Community Structure physical index columns are not contiguous',
    )
    if (names.some((name) => !localColumns.has(name))) {
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_PHYSICAL_INDEX_COLUMN_UNKNOWN',
        `Community Structure index in ${tableName} references an unknown column`,
      )
    }
  }
  const foreignKeyNames = table.foreignKeys.map(({ name }) => name)
  assertUnique(
    foreignKeyNames,
    'COMMUNITY_STRUCTURE_PHYSICAL_FOREIGN_KEY_INVENTORY_INVALID',
    'Community Structure physical table contains duplicate foreign keys',
  )
  if (!sameJson(foreignKeyNames, [...foreignKeyNames].sort())) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_PHYSICAL_FOREIGN_KEY_ORDER_INVALID',
      'Community Structure physical foreign keys are not in canonical name order',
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
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_PHYSICAL_FOREIGN_KEY_INVALID',
        'Community Structure physical foreign key has an unknown or mismatched reference',
      )
    }
  }
  const identityColumns = tableName.startsWith('_')
    ? ['A', 'B']
    : tableName.includes('_')
      ? ['nodeId', 'position']
      : tableName === 'DocumentsDocument' ||
          tableName === 'DocumentsConvocation'
        ? ['entityId']
        : ['id']
  const hasIdentity = table.indexes.some(
    ({ kind, columns }) =>
      (kind === 'primary' || kind === 'unique') &&
      sameJson(
        columns.map(({ name }) => name),
        identityColumns,
      ),
  )
  if (!hasIdentity) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_PHYSICAL_IDENTITY_MISMATCH',
      `Community Structure physical identity is missing for ${tableName}`,
    )
  }
  if (
    (tableName === 'DocumentsDocument' ||
      tableName === 'DocumentsConvocation') &&
    !table.indexes.some(
      ({ kind, columns }) =>
        (kind === 'primary' || kind === 'unique') &&
        columns.length === 1 &&
        columns[0]?.name === 'id',
    )
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_PHYSICAL_IDENTITY_MISMATCH',
      `Community Structure mirror external ID is not unique for ${tableName}`,
    )
  }
}

const assertPhysicalFingerprints = (
  source: CommunityStructureSourceExport,
): void => {
  const names = [...source.manifest.tableNames].sort()
  assertUnique(
    names,
    'COMMUNITY_STRUCTURE_PHYSICAL_TABLE_INVENTORY_INVALID',
    'Community Structure physical table inventory contains duplicates',
  )
  if (
    !sameJson(Object.keys(source.manifest.physicalTables).sort(), names) ||
    !sameJson(
      Object.keys(source.manifest.physicalTableFingerprints).sort(),
      names,
    )
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_PHYSICAL_DESCRIPTORS_INCOMPLETE',
      'Community Structure physical descriptors must cover every table',
    )
  }
  const allowedVariants = communityStructureSchemaVariantsByFamily[
    source.manifest.schemaFamily
  ] as readonly string[]
  if (!allowedVariants.includes(source.manifest.schemaVariant)) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_SCHEMA_VARIANT_MISMATCH',
      'Community Structure physical schema variant does not belong to the serving family',
    )
  }
  const expectedNames = communityStructurePhysicalTableNamesByVariant[
    source.manifest
      .schemaVariant as keyof typeof communityStructurePhysicalTableNamesByVariant
  ] as readonly string[]
  if (!sameJson(names, expectedNames)) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_PHYSICAL_TABLE_INVENTORY_MISMATCH',
      'Community Structure physical catalog differs from its reviewed serving variant',
    )
  }
  const inventory = communityStructureSchemaInventoryByFamily[
    source.manifest.schemaFamily
  ] as unknown as {
    readonly tables: Readonly<Record<string, readonly string[]>>
    readonly nullableColumns: Readonly<Record<string, readonly string[]>>
    readonly relationOrientation: Readonly<Record<string, string>>
  }
  for (const name of names) {
    const table = source.manifest.physicalTables[name]
    if (!table) {
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_PHYSICAL_DESCRIPTORS_INCOMPLETE',
        'Community Structure physical table descriptor is missing',
      )
    }
    const expectedColumns =
      inventory.tables[name] ??
      (name === '_UnitsToDocumentsConvocation' ? ['A', 'B'] : undefined)
    if (!expectedColumns) {
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_PHYSICAL_TABLE_INVENTORY_MISMATCH',
        'Community Structure physical catalog contains an unreviewed table',
      )
    }
    assertPhysicalTable(
      name,
      table,
      source.manifest.physicalTables,
      expectedColumns,
      new Set(inventory.nullableColumns[name] ?? []),
    )
    if (
      source.manifest.physicalTableFingerprints[name] !==
      checksumJson(asJson(table))
    ) {
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_PHYSICAL_TABLE_FINGERPRINT_MISMATCH',
        'Community Structure physical table fingerprint is inconsistent',
      )
    }
  }
  const observedOrientation: Record<string, string> = {}
  const orientationTables = new Set(
    Object.keys(inventory.relationOrientation).map((key) =>
      key.slice(0, key.lastIndexOf('.')),
    ),
  )
  if (names.includes('_UnitsToDocumentsConvocation')) {
    orientationTables.add('_UnitsToDocumentsConvocation')
  }
  for (const name of names.filter((candidate) =>
    orientationTables.has(candidate),
  )) {
    const table = source.manifest.physicalTables[name]
    if (!table) continue
    for (const foreignKey of table.foreignKeys) {
      if (
        foreignKey.columns.length === 1 &&
        foreignKey.referencedColumns.length === 1
      ) {
        const column = foreignKey.columns[0]
        const referencedColumn = foreignKey.referencedColumns[0]
        if (column && referencedColumn) {
          observedOrientation[`${name}.${column}`] =
            `${foreignKey.referencedTable}.${referencedColumn}`
        }
      }
    }
  }
  const expectedOrientation = Object.fromEntries(
    Object.entries(inventory.relationOrientation).filter(([key]) =>
      names.includes(key.slice(0, key.lastIndexOf('.'))),
    ),
  )
  if (
    names.includes('_UnitsToDocumentsConvocation') &&
    !('_UnitsToDocumentsConvocation.A' in expectedOrientation)
  ) {
    expectedOrientation['_UnitsToDocumentsConvocation.A'] =
      'DocumentsConvocation.entityId'
    expectedOrientation['_UnitsToDocumentsConvocation.B'] = 'Unit.id'
  }
  if (!sameJson(observedOrientation, expectedOrientation)) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_PHYSICAL_RELATION_ORIENTATION_MISMATCH',
      'Community Structure physical relation orientation differs from the reviewed graph',
    )
  }
  if (
    source.manifest.physicalDatabaseFingerprint !==
    canonicalCommunityStructurePhysicalDatabaseFingerprint(
      source.manifest.physicalTableFingerprints,
    )
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_PHYSICAL_DATABASE_FINGERPRINT_MISMATCH',
      'Community Structure physical database fingerprint is inconsistent',
    )
  }
}

const assertVersionEvidence = (
  source: CommunityStructureSourceExport,
  adapter: CommunityStructureSourceAdapter,
): void => {
  const assignment = source.manifest.coreAssignment
  if (
    source.manifest.sourceCommit !== adapter.commit ||
    source.manifest.sourceRootTree !== adapter.rootTree ||
    source.manifest.datamodelTreeFingerprint !== adapter.datamodelTree ||
    source.manifest.schemaFamily !== adapter.schemaFamily ||
    assignment.applicationVersionId !== adapter.applicationVersionId ||
    assignment.applicationRegistrationId !== adapter.applicationRegistrationId
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_VERSION_EVIDENCE_MISMATCH',
      'Community Structure release, schema family, or Core registration evidence is inconsistent',
    )
  }
  for (const history of source.manifest.rolloutHistory) {
    if (!communityStructureLegacyVersions.includes(history.version as never)) {
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_ROLLOUT_VERSION_UNKNOWN',
        'Community Structure rollout history names an unknown release',
      )
    }
  }
}

const assertFamilyRecords = (
  source: CommunityStructureSourceExport,
  adapter: CommunityStructureSourceAdapter,
): void => {
  const records = source.records
  if (
    adapter.schemaFamily === 'serving-beta15' &&
    (records.parties.length > 0 ||
      records.commissions.length > 0 ||
      records.relations.unitParties.length > 0 ||
      records.relations.unitCommissions.length > 0)
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_FAMILY_RECORD_MISMATCH',
      'beta.15/beta.16 export contains later Party or Commission data',
    )
  }
  if (
    (adapter.schemaFamily === 'serving-beta15' ||
      adapter.schemaFamily === 'serving-beta17') &&
    (records.documentsConvocations.length > 0 ||
      records.relations.unitDocumentsConvocations.length > 0 ||
      records.relations.unitsDocumentsConvocations.length > 0)
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_FAMILY_RECORD_MISMATCH',
      'Pre-beta.18 export contains Documents Convocation data',
    )
  }
  if (
    adapter.schemaFamily === 'serving-beta20' &&
    source.manifest.schemaVariant !== 'beta20-dual-convocation-relations'
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_FAMILY_RECORD_MISMATCH',
      'beta.20 export does not use the reviewed dual convocation relation catalog',
    )
  }
}

const assertSchemaResidue = (source: CommunityStructureSourceExport): void => {
  const metadata = [...source.manifest.migrationMetadataTables]
  assertUnique(
    metadata,
    'COMMUNITY_STRUCTURE_MIGRATION_METADATA_INVENTORY_INVALID',
    'Community Structure migration metadata inventory contains duplicates',
  )
  if (
    !sameJson(metadata, [...metadata].sort()) ||
    metadata.some((table) => !/^_(?:Migration|RelayId)(?:$|_)/u.test(table))
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_UNKNOWN_SCHEMA_RESIDUE',
      'Community Structure metadata classification contains an unreviewed table',
    )
  }
  if (
    source.manifest.abandonedPrefixedTables.length > 0 ||
    source.manifest.unexpectedBusinessTables.length > 0
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_UNKNOWN_SCHEMA_RESIDUE',
      'Community Structure source contains abandoned or unknown business tables',
    )
  }
}

export type VerifiedCommunityStructureSourceExport = {
  readonly rawChecksum: string
  readonly source: CommunityStructureSourceExport & {
    readonly manifest: CommunityStructureSourceExport['manifest'] & {
      readonly sourceVersion: CommunityStructureSourceAdapter['version']
    }
  }
  readonly adapter: CommunityStructureSourceAdapter
}

export const parseCommunityStructureSourceExport = (
  input: unknown,
): Omit<VerifiedCommunityStructureSourceExport, 'rawChecksum'> => {
  const parsed = communityStructureSourceExportSchema.safeParse(input)
  if (!parsed.success) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_EXPORT_SHAPE_INVALID',
      'Community Structure export does not match the strict full-snapshot shape',
    )
  }
  const source = parsed.data
  const adapter = selectCommunityStructureSourceAdapter(
    source.manifest.sourceVersion,
  )
  assertVersionEvidence(source, adapter)
  if (
    !sameJson(
      source.manifest.datamodelBlobFingerprints,
      communityStructureDatamodelBlobFingerprints[adapter.version],
    )
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_DATAMODEL_FINGERPRINT_MISMATCH',
      'Community Structure datamodel blobs differ from the exact serving tag',
    )
  }
  if (
    source.manifest.schemaFingerprint !==
      communityStructureSchemaFingerprintByFamily[adapter.schemaFamily] ||
    !sameJson(
      [...source.manifest.logicalTableNames].sort(),
      communityStructureLogicalTableNamesByFamily[adapter.schemaFamily],
    )
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_SCHEMA_FINGERPRINT_MISMATCH',
      'Community Structure normalized logical schema differs from the serving family',
    )
  }
  assertPhysicalFingerprints(source)
  assertSchemaResidue(source)
  if (
    source.manifest.featureAssignment !== source.manifest.coreAssignment.status
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_CORE_ASSIGNMENT_MISMATCH',
      'Community Structure feature state differs from authoritative Core evidence',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      expectedCommunityStructureSourceCounts(source.records),
    )
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_SOURCE_COUNT_MISMATCH',
      'Community Structure source counts do not match the complete graph',
    )
  }
  if (
    source.manifest.recordsChecksum !==
    checksumCommunityStructureSourceRecords(source.records)
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_RECORDS_CHECKSUM_MISMATCH',
      'Community Structure records do not match the embedded checksum',
    )
  }
  if (
    source.manifest.objectsChecksum !==
    checksumCommunityStructureSourceObjects(source.records)
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_OBJECTS_CHECKSUM_MISMATCH',
      'Community Structure object evidence does not match the embedded checksum',
    )
  }
  for (const file of source.records.files) {
    if (
      file.sourceObject &&
      (new Set(file.sourceObject.roles).size !==
        file.sourceObject.roles.length ||
        !sameJson(file.sourceObject.roles, [...file.sourceObject.roles].sort()))
    ) {
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_SOURCE_OBJECT_ROLES_INVALID',
        'Community Structure object roles must be unique and canonically ordered',
      )
    }
  }
  const expectedTableChecksums = checksumCommunityStructureSourceTables(
    source.records,
  )
  const actualTableChecksums = Object.fromEntries(
    source.manifest.tableNames.map((name) => [
      name,
      expectedTableChecksums[name],
    ]),
  )
  if (
    Object.values(actualTableChecksums).some((value) => value === undefined) ||
    !sameJson(source.manifest.sourceTableChecksums, actualTableChecksums)
  ) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_SOURCE_TABLE_CHECKSUM_MISMATCH',
      'Community Structure raw table rows do not match the complete per-table checksums',
    )
  }
  assertFamilyRecords(source, adapter)
  assertTimezone(source.manifest.sourceTimezone)
  assertTimestampEvidence(source)
  assertCanonicalSourceRows(source)
  return {
    adapter,
    source: {
      ...source,
      manifest: { ...source.manifest, sourceVersion: adapter.version },
    },
  }
}

export const parseCommunityStructureSourceExportJson = (
  rawJson: string,
): VerifiedCommunityStructureSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_EXPORT_JSON_INVALID',
      'Community Structure source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    ...parseCommunityStructureSourceExport(input),
  }
}
