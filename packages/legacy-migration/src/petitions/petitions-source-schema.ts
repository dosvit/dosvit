import { z } from 'zod'

const checksum = z.string().regex(/^[a-f0-9]{64}$/)
const legacyId = z.string().min(1).max(200)
const nullableLegacyId = legacyId.nullable()
const timestamp = z.string().datetime({ offset: true })
const nullableText = (maximum: number) => z.string().max(maximum).nullable()
const timestamps = { createdAt: timestamp, updatedAt: timestamp } as const

const translation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(20),
    body: z.string().max(2_000_000).optional(),
    name: z.string().max(10_000).optional(),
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
      .positive()
      .max(100 * 1024 * 1024),
    sha256: checksum,
  })
  .strict()

const actorMapping = z
  .object({
    userEntityId: legacyId,
    externalId: legacyId,
    targetActorId: z.string().uuid(),
    displayName: z.string().min(1).max(300),
    email: nullableText(320),
    phone: nullableText(100),
  })
  .strict()

const user = z
  .object({
    entityId: legacyId,
    externalId: legacyId,
    ...timestamps,
  })
  .strict()

const settings = z
  .object({
    id: legacyId,
    daysForSignature: z.number().int().nullable(),
    numbersOfSignatures: z.number().int().nullable(),
    documentsTag: nullableLegacyId,
    newsTag: nullableLegacyId,
    restrictions: z
      .object({
        appliesTo: z
          .enum([
            'ADDRESS_REGISTRATION',
            'ADDRESS_LIVING',
            'ANY',
            'BOTH',
            'NONE',
          ])
          .nullable(),
        address: z
          .object({
            lat: z.boolean().nullable(),
            lon: z.boolean().nullable(),
            postcode: z.boolean().nullable(),
            country: z.boolean().nullable(),
            countryCode: z.boolean().nullable(),
            city: z.boolean().nullable(),
            state: z.boolean().nullable(),
            district: z.boolean().nullable(),
            street: z.boolean().nullable(),
            building: z.boolean().nullable(),
            apartment: z.boolean().nullable(),
          })
          .strict(),
        userData: z
          .object({
            birth: z.boolean().nullable(),
            phone: z.boolean().nullable(),
            email: z.boolean().nullable(),
          })
          .strict(),
      })
      .strict()
      .nullable(),
    ...timestamps,
  })
  .strict()

const help = z
  .object({
    id: legacyId,
    translations: z.array(translation).max(20),
    ...timestamps,
  })
  .strict()

const category = z
  .object({
    id: legacyId,
    color: z.string().min(1).max(100),
    display: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    translations: z.array(translation).max(20),
    ...timestamps,
  })
  .strict()

const file = z
  .object({
    id: legacyId,
    path: z.string().min(1).max(4_096),
    filename: z.string().min(1).max(1_024),
    mimetype: z.string().min(1).max(255),
    encoding: z.string().min(1).max(100),
    legacySize: z.number().int().nonnegative().nullable(),
    sourceObject: sourceObject.nullable(),
    ...timestamps,
  })
  .strict()

const attachment = z
  .object({
    id: legacyId,
    title: nullableText(10_000),
    fileId: nullableLegacyId,
    ...timestamps,
  })
  .strict()

const petition = z
  .object({
    id: legacyId,
    userEntityId: nullableLegacyId,
    userTemp: nullableLegacyId,
    source: z.enum(['CLIENT', 'ADMIN']),
    no: z.number().int().nullable(),
    noBak: z.number().int().nullable(),
    title: nullableText(100_000),
    status: z
      .enum([
        'ON_MODERATION',
        'COLLECTING_SIGNATURES',
        'NOT_ENOUGH_SIGNATURES',
        'ON_APPROVAL',
        'ANSWERED',
        'REJECTED',
      ])
      .nullable(),
    categoryId: nullableLegacyId,
    publicationDate: timestamp.nullable(),
    body: nullableText(2_000_000),
    signatureRequired: z.number().int().nullable(),
    signatureDays: z.number().int().nullable(),
    responsibleType: nullableText(200),
    responsible: nullableLegacyId,
    response: nullableText(2_000_000),
    responseDate: timestamp.nullable(),
    votesCount: z.number().int().nullable(),
    photoFileId: nullableLegacyId,
    galleryAttachmentIds: z.array(legacyId).max(100_000),
    attachmentIds: z.array(legacyId).max(100_000),
    responseAttachmentIds: z.array(legacyId).max(100_000),
    ...timestamps,
  })
  .strict()

const vote = z
  .object({
    id: legacyId,
    petitionId: nullableLegacyId,
    userEntityId: nullableLegacyId,
    userTemp: nullableLegacyId,
    ...timestamps,
  })
  .strict()

const history = z
  .object({
    id: legacyId,
    petitionId: nullableLegacyId,
    status: petition.shape.status,
    ...timestamps,
  })
  .strict()

const geocodingAddress = z
  .object({
    lat: z.number().finite().nullable(),
    lon: z.number().finite().nullable(),
    postcode: nullableText(100),
    country: nullableText(200),
    countryCode: nullableText(10),
    city: nullableText(300),
    state: nullableText(300),
    district: nullableText(300),
    street: nullableText(300),
    building: nullableText(100),
    apartment: nullableText(100),
  })
  .strict()

const schedule = z
  .object({
    id: legacyId,
    dayOfWeek: z
      .enum([
        'MONDAY',
        'TUESDAY',
        'WEDNESDAY',
        'THURSDAY',
        'FRIDAY',
        'SATURDAY',
        'SUNDAY',
      ])
      .nullable(),
    workingDays: nullableText(300),
    workingTime: z.array(z.string().min(1).max(100)).max(10),
    ...timestamps,
  })
  .strict()

const receptionPoint = z
  .object({
    id: legacyId,
    order: z.number().int(),
    display: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    geoAddress: geocodingAddress.nullable(),
    schedules: z.array(schedule).max(10_000),
    phones: z.array(z.string().min(1).max(320)).max(10_000),
    emails: z.array(z.string().min(1).max(320)).max(10_000),
    translations: z.array(translation).max(20),
    ...timestamps,
  })
  .strict()

const responsibilityMapping = z
  .object({
    legacyId,
    legacyType: z.string().min(1).max(200),
    kind: z.enum(['community-structure-unit', 'enterprise']),
    targetId: z.string().uuid(),
    title: z.string().min(1).max(500),
    publicPath: z.string().startsWith('/').max(500).nullable(),
    isHistorical: z.boolean(),
  })
  .strict()

const relatedMapping = z
  .object({ legacyTagId: legacyId, targetId: z.string().uuid() })
  .strict()

const sourceRecords = z
  .object({
    settings: z.array(settings).max(100),
    help: z.array(help).max(100),
    categories: z.array(category).max(100_000),
    users: z.array(user).max(1_000_000),
    actorMappings: z.array(actorMapping).max(1_000_000),
    petitions: z.array(petition).max(1_000_000),
    votes: z.array(vote).max(10_000_000),
    histories: z.array(history).max(10_000_000),
    files: z.array(file).max(10_000_000),
    attachments: z.array(attachment).max(10_000_000),
    receptionPoints: z.array(receptionPoint).max(1_000_000),
    responsibilityMappings: z.array(responsibilityMapping).max(1_000_000),
    relatedNewsMappings: z.array(relatedMapping).max(1_000_000),
    relatedDocumentMappings: z.array(relatedMapping).max(1_000_000),
  })
  .strict()

const sourceCounts = z
  .object({
    Settings: z.number().int().nonnegative(),
    Help: z.number().int().nonnegative(),
    HelpTranslation: z.number().int().nonnegative(),
    Category: z.number().int().nonnegative(),
    CategoryTranslation: z.number().int().nonnegative(),
    UsersUser: z.number().int().nonnegative(),
    Petition: z.number().int().nonnegative(),
    Vote: z.number().int().nonnegative(),
    History: z.number().int().nonnegative(),
    File: z.number().int().nonnegative(),
    Attachment: z.number().int().nonnegative(),
    ReceptionPoint: z.number().int().nonnegative(),
    ReceptionPointTranslation: z.number().int().nonnegative(),
    Schedule: z.number().int().nonnegative(),
    ReceptionPointPhone: z.number().int().nonnegative(),
    ReceptionPointEmail: z.number().int().nonnegative(),
    ScheduleWorkingTime: z.number().int().nonnegative(),
  })
  .strict()

export const petitionsSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-petitions-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.string().min(1).max(120),
        capturedAt: timestamp,
        sourceTimezone: z.string().min(1).max(100),
        schemaFingerprint: checksum,
        tableNames: z.array(z.string().min(1).max(200)).max(200),
        abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(1_000),
        auditSnapshotFormat: z.enum(['basic', 'file-snapshot']),
        rolloutHistory: z
          .array(
            z
              .object({
                version: z.string().min(1).max(120),
                status: z.enum(['fallback', 'suspended']),
              })
              .strict(),
          )
          .max(1_000),
        sourceCounts,
        recordsChecksum: checksum,
        objectsChecksum: checksum,
      })
      .strict(),
    records: sourceRecords,
  })
  .strict()

export type PetitionsSourceExport = z.infer<typeof petitionsSourceExportSchema>
export type PetitionsSourceRecords = PetitionsSourceExport['records']
