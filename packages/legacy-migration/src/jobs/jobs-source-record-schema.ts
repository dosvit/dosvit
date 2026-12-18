import { z } from 'zod'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const legacyId = z.string().min(1).max(500)
const nullableLegacyId = legacyId.nullable()
const timestamp = z.string().datetime({ offset: true })
const nullableText = (maximum: number) => z.string().max(maximum).nullable()
const timestamps = { createdAt: timestamp, updatedAt: timestamp } as const

const category = z
  .object({
    id: legacyId,
    color: z.string().min(1).max(100),
    ...timestamps,
  })
  .strict()

const categoryTranslation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(20),
    name: z.string().max(10_000),
    ...timestamps,
  })
  .strict()

const vacancy = z
  .object({
    id: legacyId,
    title: z.string().max(10_000),
    status: z.enum(['ACTIVE', 'ARCHIVE', 'INACTIVE']),
    education: nullableText(10_000),
    experience: nullableText(2_000_000),
    languageProficiency: nullableText(10_000),
    expirationType: z.enum(['URGENT', 'TERMLESS']),
    expirationNote: nullableText(10_000),
    legislationKnowledge: nullableText(2_000_000),
    employmentType: z.enum([
      'FULL_EMPLOYMENT',
      'UNDEREMPLOYMENT',
      'INTERNSHIP_PRACTICE',
      'REMOTE_WORK',
      'PROJECT_WORK',
    ]),
    jobCategory: z.enum(['A', 'B', 'C', 'OTHER']).nullable(),
    salary: z.number().int().min(-2_147_483_648).max(2_147_483_647),
    salaryNote: nullableText(10_000),
    documentsDeadline: timestamp.nullable(),
    competitionDateTime: timestamp.nullable(),
    unitId: nullableLegacyId,
    unitType: nullableText(200),
    contactId: nullableLegacyId,
    contactType: nullableText(200),
    settlementTemp: nullableLegacyId,
    resumeCount: z
      .number()
      .int()
      .min(-2_147_483_648)
      .max(2_147_483_647)
      .nullable(),
    ...timestamps,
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
    state: nullableText(300),
    district: nullableText(300),
    street: nullableText(300),
    building: nullableText(100),
    apartment: nullableText(100),
    ...timestamps,
  })
  .strict()

const resume = z
  .object({
    id: legacyId,
    userTemp: nullableLegacyId,
    source: z.enum(['CLIENT', 'ADMIN']),
    status: z.enum(['NEW', 'IN_WORK', 'REJECTED', 'PARTICIPATION', 'WINNER']),
    resumeText: z.string().max(2_000_000),
    accompanyingText: nullableText(2_000_000),
    comments: nullableText(2_000_000),
    fullName: nullableText(10_000),
    age: z.number().int().min(-2_147_483_648).max(2_147_483_647).nullable(),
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

const settings = z.object({ id: legacyId, ...timestamps }).strict()
const restrictions = z.object({ id: legacyId, ...timestamps }).strict()

const addressRequirements = z
  .object({
    id: legacyId,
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
    birth: z.boolean().nullable(),
    phone: z.boolean().nullable(),
    email: z.boolean().nullable(),
    ...timestamps,
  })
  .strict()

const territorialUnit = z
  .object({
    entityId: legacyId,
    externalId: legacyId,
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
      .nonnegative()
      .max(100 * 1024 * 1024),
    sha256: checksum,
  })
  .strict()

const file = z
  .object({
    id: legacyId,
    path: z.string().min(1).max(4_096),
    filename: z.string().max(1_024),
    mimetype: z.string().max(255),
    encoding: z.string().max(100),
    legacySize: z.number().int().nonnegative().nullable(),
    sourceObject: sourceObject.nullable(),
    ...timestamps,
  })
  .strict()

const attachment = z
  .object({
    id: legacyId,
    title: nullableText(10_000),
    ...timestamps,
  })
  .strict()

const edge = z.object({ a: legacyId, b: legacyId }).strict()
const scalarListRow = z
  .object({
    vacancyId: legacyId,
    position: z.number().int().min(0).max(10_000_000),
    value: z.string().max(100_000),
  })
  .strict()

export const jobsSourceRecordsSchema = z
  .object({
    categories: z.array(category).max(100_000),
    categoryTranslations: z.array(categoryTranslation).max(2_000_000),
    vacancies: z.array(vacancy).max(1_000_000),
    addresses: z.array(address).max(1_000_000),
    resumes: z.array(resume).max(10_000_000),
    users: z.array(user).max(1_000_000),
    settings: z.array(settings).max(100),
    restrictions: z.array(restrictions).max(100),
    addressRequirements: z.array(addressRequirements).max(100),
    userDataRestrictions: z.array(userDataRestrictions).max(100),
    territorialUnits: z.array(territorialUnit).max(1_000_000),
    attachments: z.array(attachment).max(10_000_000),
    files: z.array(file).max(10_000_000),
    scalarLists: z
      .object({
        additionalRequirements: z.array(scalarListRow).max(10_000_000),
        jobResponsibilities: z.array(scalarListRow).max(10_000_000),
        documents: z.array(scalarListRow).max(10_000_000),
      })
      .strict(),
    relations: z
      .object({
        categoryTranslations: z.array(edge).max(2_000_000),
        vacancyCategories: z.array(edge).max(1_000_000),
        attachmentFiles: z.array(edge).max(10_000_000),
        resumeUsers: z.array(edge).max(10_000_000),
        resumeVacancies: z.array(edge).max(10_000_000),
        resumeAttachments: z.array(edge).max(10_000_000),
        restrictionsSettings: z.array(edge).max(100),
        restrictionsAddressRequirements: z.array(edge).max(100),
        restrictionsUserData: z.array(edge).max(100),
        vacancyAddresses: z.array(edge).max(1_000_000),
        vacancyCompetitionResults: z.array(edge).max(1_000_000),
        vacancyTerritorialUnits: z.array(edge).max(1_000_000),
      })
      .strict(),
  })
  .strict()

export type JobsSourceRecords = z.infer<typeof jobsSourceRecordsSchema>
