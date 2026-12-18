import { createHash } from 'node:crypto'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { JobsImportError } from './jobs-error'
import {
  jobsDatamodelBlobFingerprints,
  jobsDatamodelTreeFingerprint,
  jobsSchemaFingerprints,
  jobsServingSchemaInventory,
  jobsServingTableNames,
} from './jobs-schema-inventory'
import type { JobsSourceRecords } from './jobs-source-record-schema'
import {
  type JobsPhysicalTable,
  type JobsSourceExport,
  jobsSourceExportSchema,
} from './jobs-source-schema'
import { type JobsSourceVersion, selectJobsSourceAdapter } from './jobs-version'

export {
  jobsDatamodelBlobFingerprints,
  jobsDatamodelTreeFingerprint,
  jobsSchemaFingerprints,
  jobsServingSchemaFingerprint,
  jobsServingSchemaInventory,
  jobsServingTableNames,
  jobsTableFingerprints,
} from './jobs-schema-inventory'
export type { JobsSourceRecords } from './jobs-source-record-schema'
export type { JobsPhysicalTable, JobsSourceExport } from './jobs-source-schema'

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

export const checksumJobsSourceRecords = (records: JobsSourceRecords): string =>
  checksumJson(asJson(records))

export const checksumJobsSourceObjects = (records: JobsSourceRecords): string =>
  checksumJson(
    asJson(
      records.files
        .filter((file) => file.sourceObject !== null)
        .map((file) => ({ legacyFileId: file.id, ...file.sourceObject }))
        .sort((left, right) =>
          left.legacyFileId.localeCompare(right.legacyFileId),
        ),
    ),
  )

export const expectedJobsSourceCounts = (
  records: JobsSourceRecords,
): JobsSourceExport['manifest']['sourceCounts'] => ({
  Category: records.categories.length,
  CategoryTranslation: records.categoryTranslations.length,
  Vacancy: records.vacancies.length,
  GeocodingAddress: records.addresses.length,
  Resume: records.resumes.length,
  UsersUser: records.users.length,
  Settings: records.settings.length,
  JobsRestrictions: records.restrictions.length,
  JobsRestrictionsRequirements: records.addressRequirements.length,
  UserDataRestrictions: records.userDataRestrictions.length,
  MunicipalityTerritorialUnit: records.territorialUnits.length,
  Attachment: records.attachments.length,
  File: records.files.length,
  Vacancy_additionalRequirements:
    records.scalarLists.additionalRequirements.length,
  Vacancy_jobResponsibilities: records.scalarLists.jobResponsibilities.length,
  Vacancy_documents: records.scalarLists.documents.length,
  _CategoryTranslation: records.relations.categoryTranslations.length,
  _VacancyCategory: records.relations.vacancyCategories.length,
  _AttachmentFile: records.relations.attachmentFiles.length,
  _ResumeToUsersUser: records.relations.resumeUsers.length,
  _ResumeVacancy: records.relations.resumeVacancies.length,
  _AttachmentToResume: records.relations.resumeAttachments.length,
  _JobsRestrictionsToSettings: records.relations.restrictionsSettings.length,
  _JobsRestrictionsToJobsRestrictionsRequirements:
    records.relations.restrictionsAddressRequirements.length,
  _JobsRestrictionsToUserDataRestrictions:
    records.relations.restrictionsUserData.length,
  _UnitGeoPoint: records.relations.vacancyAddresses.length,
  _VacancyCompetitionResults:
    records.relations.vacancyCompetitionResults.length,
  _MunicipalityTerritorialUnitToVacancy:
    records.relations.vacancyTerritorialUnits.length,
})

const assertTimezone = (timezone: string): void => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    throw new JobsImportError(
      'JOBS_SOURCE_TIMEZONE_INVALID',
      'Jobs source timezone is not a supported IANA zone',
    )
  }
}

const assertPhysicalFingerprints = (source: JobsSourceExport): void => {
  const names = [...source.manifest.tableNames].sort()
  if (!sameJson(names, jobsServingTableNames)) {
    throw new JobsImportError(
      'JOBS_SCHEMA_TABLE_INVENTORY_MISMATCH',
      'Jobs source table inventory has missing or unknown business tables',
    )
  }
  if (
    !sameJson(
      Object.keys(source.manifest.physicalTableFingerprints).sort(),
      jobsServingTableNames,
    )
  ) {
    throw new JobsImportError(
      'JOBS_PHYSICAL_TABLE_FINGERPRINTS_INCOMPLETE',
      'Jobs physical table fingerprints do not cover the exact table inventory',
    )
  }
  if (
    !sameJson(
      Object.keys(source.manifest.physicalTables).sort(),
      jobsServingTableNames,
    )
  ) {
    throw new JobsImportError(
      'JOBS_PHYSICAL_TABLE_DESCRIPTORS_INCOMPLETE',
      'Jobs physical table descriptors do not cover the exact table inventory',
    )
  }
  for (const name of names) {
    const table = source.manifest.physicalTables[name]
    if (!table) {
      throw new JobsImportError(
        'JOBS_PHYSICAL_TABLE_DESCRIPTORS_INCOMPLETE',
        'Jobs physical table descriptor is missing',
      )
    }
    assertPhysicalTableDescriptor(name, table, source.manifest.physicalTables)
    const fingerprint = checksumJson(asJson(table))
    if (source.manifest.physicalTableFingerprints[name] !== fingerprint) {
      throw new JobsImportError(
        'JOBS_PHYSICAL_TABLE_FINGERPRINT_MISMATCH',
        'Jobs physical table fingerprint does not match its normalized descriptor',
      )
    }
  }
  const physicalDatabaseFingerprint = checksumJson(
    asJson(
      names.map((name) => ({
        table: name,
        fingerprint: source.manifest.physicalTableFingerprints[name],
      })),
    ),
  )
  if (
    source.manifest.physicalDatabaseFingerprint !== physicalDatabaseFingerprint
  ) {
    throw new JobsImportError(
      'JOBS_PHYSICAL_DATABASE_FINGERPRINT_MISMATCH',
      'Jobs database fingerprint does not match its table fingerprints',
    )
  }
}

const assertUniqueNames = (
  values: readonly string[],
  code: string,
  message: string,
): void => {
  if (new Set(values).size !== values.length) {
    throw new JobsImportError(code, message)
  }
}

const assertContiguousPositions = (
  positions: readonly number[],
  code: string,
  message: string,
): void => {
  if (positions.some((position, index) => position !== index + 1)) {
    throw new JobsImportError(code, message)
  }
}

const assertSortedNames = (
  values: readonly string[],
  code: string,
  message: string,
): void => {
  const sorted = [...values].sort()
  if (!sameJson(values, sorted)) throw new JobsImportError(code, message)
}

const assertPhysicalTableDescriptor = (
  name: string,
  table: JobsPhysicalTable,
  physicalTables: Readonly<Record<string, JobsPhysicalTable>>,
): void => {
  const reviewedColumns =
    jobsServingSchemaInventory.tables[
      name as keyof typeof jobsServingSchemaInventory.tables
    ]
  const columnNames = table.columns.map(({ name: columnName }) => columnName)
  assertUniqueNames(
    columnNames,
    'JOBS_PHYSICAL_COLUMN_INVENTORY_INVALID',
    'Jobs physical table descriptor contains duplicate columns',
  )
  assertContiguousPositions(
    table.columns.map(({ ordinalPosition }) => ordinalPosition),
    'JOBS_PHYSICAL_COLUMN_ORDER_INVALID',
    'Jobs physical table columns are not in contiguous ordinal order',
  )
  if (
    !reviewedColumns ||
    !sameJson([...columnNames].sort(), [...reviewedColumns].sort())
  ) {
    throw new JobsImportError(
      'JOBS_PHYSICAL_COLUMN_INVENTORY_MISMATCH',
      'Jobs physical table columns differ from the reviewed serving schema',
    )
  }

  const localColumns = new Set(columnNames)
  const indexNames = table.indexes.map(({ name: indexName }) => indexName)
  assertUniqueNames(
    indexNames,
    'JOBS_PHYSICAL_INDEX_INVENTORY_INVALID',
    'Jobs physical table descriptor contains duplicate indexes',
  )
  assertSortedNames(
    indexNames,
    'JOBS_PHYSICAL_INDEX_ORDER_INVALID',
    'Jobs physical indexes are not in canonical name order',
  )
  if (table.indexes.filter(({ kind }) => kind === 'primary').length > 1) {
    throw new JobsImportError(
      'JOBS_PHYSICAL_INDEX_INVENTORY_INVALID',
      'Jobs physical table descriptor contains multiple primary indexes',
    )
  }
  for (const index of table.indexes) {
    const indexColumnNames = index.columns.map(
      ({ name: columnName }) => columnName,
    )
    assertUniqueNames(
      indexColumnNames,
      'JOBS_PHYSICAL_INDEX_INVENTORY_INVALID',
      'Jobs physical index contains duplicate columns',
    )
    assertContiguousPositions(
      index.columns.map(({ position }) => position),
      'JOBS_PHYSICAL_INDEX_ORDER_INVALID',
      'Jobs physical index columns are not in contiguous position order',
    )
    if (indexColumnNames.some((columnName) => !localColumns.has(columnName))) {
      throw new JobsImportError(
        'JOBS_PHYSICAL_INDEX_COLUMN_UNKNOWN',
        'Jobs physical index references an unknown local column',
      )
    }
  }

  const foreignKeyNames = table.foreignKeys.map(
    ({ name: foreignKeyName }) => foreignKeyName,
  )
  assertUniqueNames(
    foreignKeyNames,
    'JOBS_PHYSICAL_FOREIGN_KEY_INVENTORY_INVALID',
    'Jobs physical table descriptor contains duplicate foreign keys',
  )
  assertSortedNames(
    foreignKeyNames,
    'JOBS_PHYSICAL_FOREIGN_KEY_ORDER_INVALID',
    'Jobs physical foreign keys are not in canonical name order',
  )
  for (const foreignKey of table.foreignKeys) {
    if (foreignKey.columns.length !== foreignKey.referencedColumns.length) {
      throw new JobsImportError(
        'JOBS_PHYSICAL_FOREIGN_KEY_ARITY_INVALID',
        'Jobs physical foreign key local and referenced column counts differ',
      )
    }
    assertUniqueNames(
      foreignKey.columns,
      'JOBS_PHYSICAL_FOREIGN_KEY_INVENTORY_INVALID',
      'Jobs physical foreign key contains duplicate local columns',
    )
    if (
      foreignKey.columns.some((columnName) => !localColumns.has(columnName))
    ) {
      throw new JobsImportError(
        'JOBS_PHYSICAL_FOREIGN_KEY_COLUMN_UNKNOWN',
        'Jobs physical foreign key references an unknown local column',
      )
    }
    const referenced = physicalTables[foreignKey.referencedTable]
    if (!referenced) {
      throw new JobsImportError(
        'JOBS_PHYSICAL_FOREIGN_KEY_TABLE_UNKNOWN',
        'Jobs physical foreign key references an unknown table',
      )
    }
    const referencedColumns = new Set(
      referenced.columns.map(({ name: columnName }) => columnName),
    )
    if (
      foreignKey.referencedColumns.some(
        (columnName) => !referencedColumns.has(columnName),
      )
    ) {
      throw new JobsImportError(
        'JOBS_PHYSICAL_FOREIGN_KEY_COLUMN_UNKNOWN',
        'Jobs physical foreign key references an unknown target column',
      )
    }
  }
}

export type VerifiedJobsSourceExport = {
  readonly rawChecksum: string
  readonly source: JobsSourceExport & {
    readonly manifest: JobsSourceExport['manifest'] & {
      readonly sourceVersion: JobsSourceVersion
    }
  }
}

export const parseJobsSourceExport = (
  input: unknown,
): VerifiedJobsSourceExport['source'] => {
  const parsed = jobsSourceExportSchema.safeParse(input)
  if (!parsed.success) {
    throw new JobsImportError(
      'JOBS_EXPORT_SHAPE_INVALID',
      'Jobs source export does not match the strict reviewed shape',
    )
  }
  const source = parsed.data
  const selected = selectJobsSourceAdapter(source.manifest.sourceVersion)
  const sourceVersion = source.manifest.sourceVersion as JobsSourceVersion
  if (source.manifest.sourceCommit !== selected.sourceCommit) {
    throw new JobsImportError(
      'JOBS_SOURCE_COMMIT_MISMATCH',
      'Jobs source commit does not match the reviewed serving version',
    )
  }
  if (
    source.manifest.datamodelTreeFingerprint !== jobsDatamodelTreeFingerprint ||
    !sameJson(
      source.manifest.datamodelBlobFingerprints,
      jobsDatamodelBlobFingerprints,
    )
  ) {
    throw new JobsImportError(
      'JOBS_DATAMODEL_FINGERPRINT_MISMATCH',
      'Jobs checked-in datamodel fingerprints do not match the reviewed tree',
    )
  }
  if (
    source.manifest.schemaFingerprint !== jobsSchemaFingerprints[sourceVersion]
  ) {
    throw new JobsImportError(
      'JOBS_SCHEMA_FINGERPRINT_MISMATCH',
      'Jobs source schema does not match the reviewed logical fingerprint',
    )
  }
  assertPhysicalFingerprints(source)
  if (
    source.manifest.abandonedPrefixedTables.length > 0 ||
    source.manifest.abandonedV1Artifacts.length > 0
  ) {
    throw new JobsImportError(
      'JOBS_ABANDONED_V1_RESIDUE',
      'Jobs source contains abandoned v1 migration residue',
    )
  }
  if (
    source.manifest.auditSnapshotFormat !== selected.auditSnapshotFormat ||
    source.manifest.resumeSearchCountAvailable !==
      selected.resumeSearchCountAvailable
  ) {
    throw new JobsImportError(
      'JOBS_VERSION_BEHAVIOR_FINGERPRINT_MISMATCH',
      'Jobs runtime behavior fingerprint does not match the serving version',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      expectedJobsSourceCounts(source.records),
    )
  ) {
    throw new JobsImportError(
      'JOBS_SOURCE_COUNT_MISMATCH',
      'Jobs source counts do not match the complete exported graph',
    )
  }
  if (
    checksumJobsSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new JobsImportError(
      'JOBS_RECORDS_CHECKSUM_MISMATCH',
      'Jobs records do not match their embedded checksum',
    )
  }
  if (
    checksumJobsSourceObjects(source.records) !==
    source.manifest.objectsChecksum
  ) {
    throw new JobsImportError(
      'JOBS_OBJECTS_CHECKSUM_MISMATCH',
      'Jobs object inventory does not match its embedded checksum',
    )
  }
  assertTimezone(source.manifest.sourceTimezone)
  return {
    ...source,
    manifest: { ...source.manifest, sourceVersion },
  }
}

export const parseJobsSourceExportJson = (
  rawJson: string,
): VerifiedJobsSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new JobsImportError(
      'JOBS_EXPORT_JSON_INVALID',
      'Jobs source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseJobsSourceExport(input),
  }
}

/** Deterministic fingerprints for normalized collector/fixture descriptors. */
export const canonicalJobsPhysicalTableFingerprints = (
  physicalTables: Readonly<Record<string, JobsPhysicalTable>>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(physicalTables).map(([name, table]) => [
      name,
      checksumJson(asJson(table)),
    ]),
  )
