import { z } from 'zod'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyId = z.string().min(1).max(200)
const nullableLegacyId = legacyId.nullable()
const timestamp = z.string().datetime({ offset: true })
const nullableText = (maximum: number) => z.string().max(maximum).nullable()
const timestamps = { createdAt: timestamp, updatedAt: timestamp } as const

const translationFields = {
  id: legacyId,
  lang: z.string().min(1).max(20),
  label: z.string().max(10_000),
  ...timestamps,
} as const

const topicTranslation = z
  .object({
    ...translationFields,
    topicId: nullableLegacyId,
  })
  .strict()

const statusTranslation = z
  .object({
    ...translationFields,
    statusId: nullableLegacyId,
  })
  .strict()

const restrictions = z
  .object({
    id: legacyId,
    settingsId: nullableLegacyId,
    addressRequirementsId: nullableLegacyId,
    userDataRestrictionsId: nullableLegacyId,
    ...timestamps,
  })
  .strict()

const addressRequirements = z
  .object({
    id: legacyId,
    appealsRestrictionsId: nullableLegacyId,
    appliesTo: z
      .enum(['ADDRESS_REGISTRATION', 'ADDRESS_LIVING', 'ANY', 'BOTH', 'NONE'])
      .nullable(),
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
    ...timestamps,
  })
  .strict()

const userDataRestrictions = z
  .object({
    id: legacyId,
    appealsRestrictionsId: nullableLegacyId,
    birth: z.boolean().nullable(),
    phone: z.boolean().nullable(),
    email: z.boolean().nullable(),
    ...timestamps,
  })
  .strict()

const settings = z
  .object({
    id: legacyId,
    documentsTag: nullableLegacyId,
    restrictionsId: nullableLegacyId,
    ...timestamps,
  })
  .strict()

const topic = z
  .object({
    id: legacyId,
    name: z.string().min(1).max(500),
    color: nullableText(100),
    ...timestamps,
  })
  .strict()

const status = z
  .object({
    id: legacyId,
    name: z.string().min(1).max(500),
    color: z.string().min(1).max(100),
    isHidden: z.boolean().nullable(),
    isDefault: z.boolean().nullable(),
    ...timestamps,
  })
  .strict()

const user = z
  .object({
    entityId: legacyId,
    externalId: legacyId,
    ...timestamps,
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

const address = z
  .object({
    id: legacyId,
    lat: z.number().finite().nullable(),
    lon: z.number().finite().nullable(),
    postcode: nullableText(100),
    country: nullableText(200),
    countryCode: nullableText(20),
    city: nullableText(300),
    cityId: nullableLegacyId,
    state: nullableText(300),
    district: nullableText(300),
    street: nullableText(300),
    building: nullableText(100),
    apartment: nullableText(100),
    ...timestamps,
  })
  .strict()

const appeal = z
  .object({
    id: legacyId,
    userEntityId: nullableLegacyId,
    userTemp: nullableLegacyId,
    source: z.enum(['CLIENT', 'ADMIN']),
    type: z.enum(['PROPOSAL', 'COMPLIANT', 'APPLICATION']).nullable(),
    public: z.boolean().nullable(),
    no: nullableText(100),
    topicId: nullableLegacyId,
    statusId: nullableLegacyId,
    responsibleType: nullableText(200),
    responsible: nullableLegacyId,
    responseBody: nullableText(2_000_000),
    body: z.string().max(2_000_000),
    addressId: nullableLegacyId,
    photoFileId: nullableLegacyId,
    galleryAttachmentIds: z.array(legacyId).max(100_000),
    attachmentIds: z.array(legacyId).max(100_000),
    videoAttachmentIds: z.array(legacyId).max(100_000),
    ...timestamps,
  })
  .strict()

const history = z
  .object({
    id: legacyId,
    appealId: nullableLegacyId,
    statusId: nullableLegacyId,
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

const relatedDocumentMapping = z
  .object({ legacyTagId: legacyId, targetId: z.string().uuid() })
  .strict()

export const appealsSourceRecordsSchema = z
  .object({
    settings: z.array(settings).max(100),
    restrictions: z.array(restrictions).max(100),
    addressRequirements: z.array(addressRequirements).max(100),
    userDataRestrictions: z.array(userDataRestrictions).max(100),
    topics: z.array(topic).max(100_000),
    topicTranslations: z.array(topicTranslation).max(2_000_000),
    statuses: z.array(status).max(100_000),
    statusTranslations: z.array(statusTranslation).max(2_000_000),
    users: z.array(user).max(1_000_000),
    actorMappings: z.array(actorMapping).max(1_000_000),
    appeals: z.array(appeal).max(1_000_000),
    addresses: z.array(address).max(1_000_000),
    histories: z.array(history).max(10_000_000),
    files: z.array(file).max(10_000_000),
    attachments: z.array(attachment).max(10_000_000),
    responsibilityMappings: z.array(responsibilityMapping).max(1_000_000),
    relatedDocumentMappings: z.array(relatedDocumentMapping).max(1_000_000),
  })
  .strict()

export type AppealsSourceRecords = z.infer<typeof appealsSourceRecordsSchema>
