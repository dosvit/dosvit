import { createHash } from 'node:crypto'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { AppealsImportError } from './appeals-error'
import {
  appealsSchemaFingerprints,
  appealsServingTableNames,
} from './appeals-schema-inventory'
import type { AppealsSourceRecords } from './appeals-source-record-schema'
import {
  type AppealsSourceExport,
  appealsSourceExportSchema,
} from './appeals-source-schema'
import {
  type AppealsSourceVersion,
  selectAppealsSourceAdapter,
} from './appeals-version'

export {
  appealsSchemaFingerprints,
  appealsServingSchemaFingerprint,
  appealsServingSchemaInventory,
  appealsServingTableNames,
} from './appeals-schema-inventory'
export type { AppealsSourceRecords } from './appeals-source-record-schema'
export type { AppealsSourceExport } from './appeals-source-schema'

const toJson = (value: unknown): JsonValue => value as JsonValue

export const checksumAppealsSourceRecords = (
  records: AppealsSourceRecords,
): string => checksumJson(toJson(records))

export const checksumAppealsSourceObjects = (
  records: AppealsSourceRecords,
): string =>
  checksumJson(
    toJson(
      records.files
        .filter((file) => file.sourceObject !== null)
        .map((file) => ({ legacyId: file.id, ...file.sourceObject }))
        .sort((left, right) => left.legacyId.localeCompare(right.legacyId)),
    ),
  )

const countPresent = <Value>(
  values: readonly Value[],
  present: (value: Value) => boolean,
): number => values.filter(present).length

export const expectedAppealsSourceCounts = (
  records: AppealsSourceRecords,
): AppealsSourceExport['manifest']['sourceCounts'] => ({
  Appeal: records.appeals.length,
  UsersUser: records.users.length,
  File: records.files.length,
  Attachment: records.attachments.length,
  GeocodingAddress: records.addresses.length,
  History: records.histories.length,
  Settings: records.settings.length,
  AppealsRestrictions: records.restrictions.length,
  AppealsRestrictionRequirements: records.addressRequirements.length,
  UserDataRestrictions: records.userDataRestrictions.length,
  Status: records.statuses.length,
  StatusTranslation: records.statusTranslations.length,
  Topic: records.topics.length,
  TopicTranslation: records.topicTranslations.length,
  AppealToUsersUser: countPresent(
    records.appeals,
    ({ userEntityId }) => userEntityId !== null,
  ),
  AppealPhoto: countPresent(
    records.appeals,
    ({ photoFileId }) => photoFileId !== null,
  ),
  AppealTopic: countPresent(records.appeals, ({ topicId }) => topicId !== null),
  AppealStatus: countPresent(
    records.appeals,
    ({ statusId }) => statusId !== null,
  ),
  AppealAddress: countPresent(
    records.appeals,
    ({ addressId }) => addressId !== null,
  ),
  AppealGallery: records.appeals.reduce(
    (count, appeal) => count + appeal.galleryAttachmentIds.length,
    0,
  ),
  AppealAttachments: records.appeals.reduce(
    (count, appeal) => count + appeal.attachmentIds.length,
    0,
  ),
  AppealVideos: records.appeals.reduce(
    (count, appeal) => count + appeal.videoAttachmentIds.length,
    0,
  ),
  AppealHistory: countPresent(
    records.histories,
    ({ appealId }) => appealId !== null,
  ),
  AttachmentFile: countPresent(
    records.attachments,
    ({ fileId }) => fileId !== null,
  ),
  HistoryStatus: countPresent(
    records.histories,
    ({ statusId }) => statusId !== null,
  ),
  StatusTranslations: countPresent(
    records.statusTranslations,
    ({ statusId }) => statusId !== null,
  ),
  TopicTranslations: countPresent(
    records.topicTranslations,
    ({ topicId }) => topicId !== null,
  ),
  AppealsRestrictionsToSettings: countPresent(
    records.restrictions,
    ({ settingsId }) => settingsId !== null,
  ),
  AppealsRestrictionRequirementsToAppealsRestrictions: countPresent(
    records.addressRequirements,
    ({ appealsRestrictionsId }) => appealsRestrictionsId !== null,
  ),
  AppealsRestrictionsToUserDataRestrictions: countPresent(
    records.userDataRestrictions,
    ({ appealsRestrictionsId }) => appealsRestrictionsId !== null,
  ),
})

const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(toJson(left)) === checksumJson(toJson(right))

const assertTimezone = (timezone: string): void => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    throw new AppealsImportError(
      'APPEALS_SOURCE_TIMEZONE_INVALID',
      'Appeals source timezone is not a supported IANA zone',
    )
  }
}

export type VerifiedAppealsSourceExport = {
  readonly rawChecksum: string
  readonly source: AppealsSourceExport & {
    readonly manifest: AppealsSourceExport['manifest'] & {
      readonly sourceVersion: AppealsSourceVersion
    }
  }
}

export const parseAppealsSourceExport = (
  input: unknown,
): VerifiedAppealsSourceExport['source'] => {
  const parsed = appealsSourceExportSchema.safeParse(input)
  if (!parsed.success) {
    throw new AppealsImportError(
      'APPEALS_EXPORT_SHAPE_INVALID',
      'Appeals source export does not match the strict reviewed shape',
    )
  }
  const source = parsed.data
  const selected = selectAppealsSourceAdapter(source.manifest.sourceVersion)
  const sourceVersion = source.manifest.sourceVersion as AppealsSourceVersion
  if (
    source.manifest.schemaFingerprint !==
    appealsSchemaFingerprints[sourceVersion]
  ) {
    throw new AppealsImportError(
      'APPEALS_SCHEMA_FINGERPRINT_MISMATCH',
      'Appeals source schema does not match the reviewed serving fingerprint',
    )
  }
  if (
    !sameJson([...source.manifest.tableNames].sort(), appealsServingTableNames)
  ) {
    throw new AppealsImportError(
      'APPEALS_SCHEMA_TABLE_INVENTORY_MISMATCH',
      'Appeals source table inventory has missing or unknown business tables',
    )
  }
  if (source.manifest.auditSnapshotFormat !== selected.auditSnapshotFormat) {
    throw new AppealsImportError(
      'APPEALS_AUDIT_FORMAT_MISMATCH',
      'Appeals audit snapshot format does not match the serving version',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      expectedAppealsSourceCounts(source.records),
    )
  ) {
    throw new AppealsImportError(
      'APPEALS_SOURCE_COUNT_MISMATCH',
      'Appeals source counts do not match the complete exported graph',
    )
  }
  if (
    checksumAppealsSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new AppealsImportError(
      'APPEALS_RECORDS_CHECKSUM_MISMATCH',
      'Appeals records do not match their embedded checksum',
    )
  }
  if (
    checksumAppealsSourceObjects(source.records) !==
    source.manifest.objectsChecksum
  ) {
    throw new AppealsImportError(
      'APPEALS_OBJECTS_CHECKSUM_MISMATCH',
      'Appeals object inventory does not match its embedded checksum',
    )
  }
  assertTimezone(source.manifest.sourceTimezone)
  return {
    ...source,
    manifest: { ...source.manifest, sourceVersion },
  }
}

export const parseAppealsSourceExportJson = (
  rawJson: string,
): VerifiedAppealsSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new AppealsImportError(
      'APPEALS_EXPORT_JSON_INVALID',
      'Appeals source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseAppealsSourceExport(input),
  }
}
