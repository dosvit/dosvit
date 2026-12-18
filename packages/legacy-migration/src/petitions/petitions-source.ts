import { createHash } from 'node:crypto'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { PetitionsImportError } from './petitions-error'
import {
  type PetitionsSourceExport,
  type PetitionsSourceRecords,
  petitionsSourceExportSchema,
} from './petitions-source-schema'

export type {
  PetitionsSourceExport,
  PetitionsSourceRecords,
} from './petitions-source-schema'

import {
  type PetitionsSourceVersion,
  selectPetitionsSourceAdapter,
} from './petitions-version'

const toJson = (value: unknown): JsonValue => value as JsonValue

/**
 * Reviewed collector boundary for the shared beta.9/beta.11 Prisma 1 schema.
 * A collector fingerprints physical names, relation orientation, nullability,
 * enums, scalar-list tables, and unique keys before it can emit this format.
 */
export const petitionsServingSchemaInventory = {
  tables: {
    Attachment: ['id', 'title', 'createdAt', 'updatedAt'],
    Category: ['id', 'color', 'display', 'createdAt', 'updatedAt'],
    CategoryTranslation: ['id', 'lang', 'name', 'createdAt', 'updatedAt'],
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
    GeocodingAddress: [
      'id',
      'lat',
      'lon',
      'postcode',
      'country',
      'country_code',
      'city',
      'state',
      'district',
      'street',
      'building',
      'apartment',
      'createdAt',
      'updatedAt',
    ],
    Help: ['id', 'createdAt', 'updatedAt'],
    HelpTranslation: ['id', 'lang', 'body', 'createdAt', 'updatedAt'],
    History: ['id', 'status', 'createdAt', 'updatedAt'],
    Petition: [
      'id',
      'user_temp',
      'createdAt',
      'updatedAt',
      'source',
      'no',
      'no_bak',
      'title',
      'status',
      'publicationDate',
      'body',
      'signatureRequired',
      'signatureDays',
      'responsibleType',
      'responsible',
      'response',
      'responseDate',
      'votesCount',
    ],
    PetitionsRestrictions: ['id', 'createdAt', 'updatedAt'],
    PetitionsRestrictionsRequirements: [
      'id',
      'createdAt',
      'updatedAt',
      'appliesTo',
      'lat',
      'lon',
      'postcode',
      'country',
      'country_code',
      'city',
      'state',
      'district',
      'street',
      'building',
      'apartment',
    ],
    ReceptionPoint: ['id', 'order', 'display', 'createdAt', 'updatedAt'],
    ReceptionPointTranslation: ['id', 'lang', 'name', 'createdAt', 'updatedAt'],
    Schedule: ['id', 'dayOfWeek', 'workingDays', 'createdAt', 'updatedAt'],
    Settings: [
      'id',
      'daysForSignature',
      'numbersOfSignatures',
      'documentsTag',
      'newsTag',
      'createdAt',
      'updatedAt',
    ],
    UserDataRestrictions: [
      'id',
      'createdAt',
      'updatedAt',
      'birth',
      'phone',
      'email',
    ],
    UsersUser: ['id', 'entityId', 'createdAt', 'updatedAt'],
    Vote: ['id', 'user_temp', 'createdAt', 'updatedAt'],
    _AttachmentFile: ['A', 'B'],
    _CategoryTranslation: ['A', 'B'],
    _HelpTranslation: ['A', 'B'],
    _PetitionAttachments: ['A', 'B'],
    _PetitionCategory: ['A', 'B'],
    _PetitionGallery: ['A', 'B'],
    _PetitionHistory: ['A', 'B'],
    _PetitionPhoto: ['A', 'B'],
    _PetitionToUsersUser: ['A', 'B'],
    _PetitionVotes: ['A', 'B'],
    _ReceptionPointToSchedule: ['A', 'B'],
    _ReceptionPointTranslation: ['A', 'B'],
    _ResponsePetitionAttachments: ['A', 'B'],
    _UnitGeoPoint: ['A', 'B'],
    _UsersUserToVote: ['A', 'B'],
    ReceptionPoint_emails: ['nodeId', 'position', 'value'],
    ReceptionPoint_phones: ['nodeId', 'position', 'value'],
    Schedule_workingTime: ['nodeId', 'position', 'value'],
  },
  enums: {
    APPLY_PETITION_ADDRESS_REQUIREMENTS: [
      'ADDRESS_REGISTRATION',
      'ADDRESS_LIVING',
      'ANY',
      'BOTH',
      'NONE',
    ],
    DISPLAY_STATUS: ['ACTIVE', 'INACTIVE'],
    PETITION_SOURCE: ['CLIENT', 'ADMIN'],
    PETITION_STATUS: [
      'ON_MODERATION',
      'COLLECTING_SIGNATURES',
      'NOT_ENOUGH_SIGNATURES',
      'ON_APPROVAL',
      'ANSWERED',
      'REJECTED',
    ],
  },
  relationOrientation: {
    '_AttachmentFile.A': 'Attachment.id',
    '_AttachmentFile.B': 'File.id',
    '_PetitionAttachments.A': 'Attachment.id',
    '_PetitionAttachments.B': 'Petition.id',
    '_PetitionCategory.A': 'Category.id',
    '_PetitionCategory.B': 'Petition.id',
    '_PetitionGallery.A': 'Attachment.id',
    '_PetitionGallery.B': 'Petition.id',
    '_PetitionHistory.A': 'History.id',
    '_PetitionHistory.B': 'Petition.id',
    '_PetitionPhoto.A': 'File.id',
    '_PetitionPhoto.B': 'Petition.id',
    '_PetitionToUsersUser.A': 'Petition.id',
    '_PetitionToUsersUser.B': 'UsersUser.entityId',
    '_PetitionVotes.A': 'Petition.id',
    '_PetitionVotes.B': 'Vote.id',
    '_ResponsePetitionAttachments.A': 'Attachment.id',
    '_ResponsePetitionAttachments.B': 'Petition.id',
    '_UsersUserToVote.A': 'UsersUser.entityId',
    '_UsersUserToVote.B': 'Vote.id',
  },
  uniqueIndexes: [
    ['Attachment', 'id'],
    ['Category', 'id'],
    ['CategoryTranslation', 'id'],
    ['File', 'id'],
    ['Help', 'id'],
    ['HelpTranslation', 'id'],
    ['History', 'id'],
    ['Petition', 'id'],
    ['Petition', 'no'],
    ['Petition', 'no_bak'],
    ['ReceptionPoint', 'id'],
    ['ReceptionPointTranslation', 'id'],
    ['Schedule', 'id'],
    ['Settings', 'id'],
    ['UsersUser', 'id'],
    ['UsersUser', 'entityId'],
    ['Vote', 'id'],
  ],
} as const

export const petitionsServingSchemaFingerprint = checksumJson(
  toJson(petitionsServingSchemaInventory),
)

export const petitionsSchemaFingerprints = {
  '0.1.1-beta.9': petitionsServingSchemaFingerprint,
  '0.1.1-beta.11': petitionsServingSchemaFingerprint,
} as const satisfies Readonly<Record<PetitionsSourceVersion, string>>

export const petitionsServingTableNames = Object.keys(
  petitionsServingSchemaInventory.tables,
).sort()

export const checksumPetitionsSourceRecords = (
  records: PetitionsSourceRecords,
): string => checksumJson(toJson(records))

export const checksumPetitionsSourceObjects = (
  records: PetitionsSourceRecords,
): string =>
  checksumJson(
    toJson(
      records.files
        .filter((file) => file.sourceObject !== null)
        .map((file) => ({ legacyId: file.id, ...file.sourceObject }))
        .sort((left, right) => left.legacyId.localeCompare(right.legacyId)),
    ),
  )

export const expectedPetitionsSourceCounts = (
  records: PetitionsSourceRecords,
): PetitionsSourceExport['manifest']['sourceCounts'] => ({
  Settings: records.settings.length,
  Help: records.help.length,
  HelpTranslation: records.help.reduce(
    (count, row) => count + row.translations.length,
    0,
  ),
  Category: records.categories.length,
  CategoryTranslation: records.categories.reduce(
    (count, row) => count + row.translations.length,
    0,
  ),
  UsersUser: records.users.length,
  Petition: records.petitions.length,
  Vote: records.votes.length,
  History: records.histories.length,
  File: records.files.length,
  Attachment: records.attachments.length,
  ReceptionPoint: records.receptionPoints.length,
  ReceptionPointTranslation: records.receptionPoints.reduce(
    (count, row) => count + row.translations.length,
    0,
  ),
  Schedule: records.receptionPoints.reduce(
    (count, row) => count + row.schedules.length,
    0,
  ),
  ReceptionPointPhone: records.receptionPoints.reduce(
    (count, row) => count + row.phones.length,
    0,
  ),
  ReceptionPointEmail: records.receptionPoints.reduce(
    (count, row) => count + row.emails.length,
    0,
  ),
  ScheduleWorkingTime: records.receptionPoints.reduce(
    (count, row) =>
      count +
      row.schedules.reduce(
        (scheduleCount, schedule) =>
          scheduleCount + schedule.workingTime.length,
        0,
      ),
    0,
  ),
})

const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(toJson(left)) === checksumJson(toJson(right))

const assertTimezone = (timezone: string): void => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    throw new PetitionsImportError(
      'PETITIONS_SOURCE_TIMEZONE_INVALID',
      'Petitions source timezone is not a supported IANA zone',
    )
  }
}

export type VerifiedPetitionsSourceExport = {
  readonly rawChecksum: string
  readonly source: PetitionsSourceExport & {
    readonly manifest: PetitionsSourceExport['manifest'] & {
      readonly sourceVersion: PetitionsSourceVersion
    }
  }
}

export const parsePetitionsSourceExport = (
  input: unknown,
): VerifiedPetitionsSourceExport['source'] => {
  const parsed = petitionsSourceExportSchema.safeParse(input)
  if (!parsed.success) {
    throw new PetitionsImportError(
      'PETITIONS_EXPORT_SHAPE_INVALID',
      'Petitions source export does not match the strict reviewed shape',
    )
  }
  const source = parsed.data
  const selected = selectPetitionsSourceAdapter(source.manifest.sourceVersion)
  const sourceVersion = source.manifest.sourceVersion as PetitionsSourceVersion
  if (
    source.manifest.schemaFingerprint !==
    petitionsSchemaFingerprints[sourceVersion]
  ) {
    throw new PetitionsImportError(
      'PETITIONS_SCHEMA_FINGERPRINT_MISMATCH',
      'Petitions source schema does not match the reviewed serving fingerprint',
    )
  }
  if (
    !sameJson(
      [...source.manifest.tableNames].sort(),
      petitionsServingTableNames,
    )
  ) {
    throw new PetitionsImportError(
      'PETITIONS_SCHEMA_TABLE_INVENTORY_MISMATCH',
      'Petitions source table inventory has missing or unknown business tables',
    )
  }
  if (source.manifest.auditSnapshotFormat !== selected.auditSnapshotFormat) {
    throw new PetitionsImportError(
      'PETITIONS_AUDIT_FORMAT_MISMATCH',
      'Petitions audit snapshot format does not match the serving version',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      expectedPetitionsSourceCounts(source.records),
    )
  ) {
    throw new PetitionsImportError(
      'PETITIONS_SOURCE_COUNT_MISMATCH',
      'Petitions source counts do not match the complete exported graph',
    )
  }
  if (
    checksumPetitionsSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new PetitionsImportError(
      'PETITIONS_RECORDS_CHECKSUM_MISMATCH',
      'Petitions records do not match their embedded checksum',
    )
  }
  if (
    checksumPetitionsSourceObjects(source.records) !==
    source.manifest.objectsChecksum
  ) {
    throw new PetitionsImportError(
      'PETITIONS_OBJECTS_CHECKSUM_MISMATCH',
      'Petitions object inventory does not match its embedded checksum',
    )
  }
  assertTimezone(source.manifest.sourceTimezone)
  return {
    ...source,
    manifest: { ...source.manifest, sourceVersion },
  }
}

export const parsePetitionsSourceExportJson = (
  rawJson: string,
): VerifiedPetitionsSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new PetitionsImportError(
      'PETITIONS_EXPORT_JSON_INVALID',
      'Petitions source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parsePetitionsSourceExport(input),
  }
}
