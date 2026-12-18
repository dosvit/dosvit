import { oc } from '@orpc/contract'
import { z } from 'zod'

import { documentReferenceSchema } from './documents'

const timestampSchema = z.string().datetime({ offset: true })
const dateSchema = z.iso.date()
const nullableTrimmedText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()
const httpUrlSchema = z
  .string()
  .trim()
  .url()
  .max(2_048)
  .refine((value) => /^https?:\/\//iu.test(value), {
    message: 'Website URL must use HTTP or HTTPS.',
  })

export const communityStructureSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(120)
  .regex(
    /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/,
    'Slug may contain lowercase Latin letters, digits, hyphens, and underscores.',
  )

export const communityStructureUnitKindSchema = z.enum(['person', 'department'])
export const communityStructureUnitStatusSchema = z.enum(['active', 'inactive'])
export const communityStructureOfficeStatusSchema = z.enum([
  'current',
  'former',
])
export const communityStructureElectedRoleSchema = z.enum([
  'community-head',
  'deputy',
])
export const communityStructureDictionaryKindSchema = z.enum([
  'party',
  'commission',
])

export const communityStructureDictionaryWriteSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
  })
  .strict()

export const communityStructureDictionarySchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().trim().min(1).max(300),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const communityStructureStoredObjectSchema = z
  .object({
    id: z.string().uuid(),
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    downloadUrl: z.string().url().nullable(),
    imageUrl: z.string().url().nullable(),
  })
  .strict()

export const communityStructureUnitFileWriteSchema = z
  .object({
    id: z.string().uuid().optional(),
    objectId: z.string().uuid(),
    title: nullableTrimmedText(300),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const communityStructureUnitFileSchema = z
  .object({
    id: z.string().uuid(),
    object: communityStructureStoredObjectSchema,
    title: nullableTrimmedText(300),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

const communityStructureUnitFileListWriteSchema = z
  .array(communityStructureUnitFileWriteSchema)
  .max(100)
  .refine(
    (values) =>
      new Set(values.map((value) => value.objectId)).size === values.length,
    'The same stored object cannot be attached twice.',
  )
  .refine(
    (values) =>
      new Set(values.map((value) => value.sortOrder)).size === values.length,
    'File sort order must be unique.',
  )
  .refine((values) => {
    const ids = values.flatMap((value) => (value.id ? [value.id] : []))
    return new Set(ids).size === ids.length
  }, 'File relation IDs must be unique.')

const relatedDocumentIdsSchema = z
  .array(z.string().uuid())
  .max(100)
  .refine(
    (values) => new Set(values).size === values.length,
    'Related Document IDs must be unique.',
  )

export const communityStructureScheduleEntrySchema = z
  .object({
    label: z.string().trim().min(1).max(80),
    hours: z.string().trim().min(1).max(120),
  })
  .strict()

export const communityStructureActivitySchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(10_000),
  })
  .strict()

export const communityStructureAddressDataSchema = z
  .object({
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
    postcode: nullableTrimmedText(20),
    country: nullableTrimmedText(120),
    countryCode: nullableTrimmedText(8),
    region: nullableTrimmedText(200),
    district: nullableTrimmedText(200),
    city: nullableTrimmedText(200),
    street: nullableTrimmedText(300),
    building: nullableTrimmedText(80),
    apartment: nullableTrimmedText(80),
  })
  .strict()

const electedTermWriteShape = {
  id: z.string().uuid().optional(),
  role: communityStructureElectedRoleSchema,
  title: z.string().trim().min(1).max(300),
  officeStatus: communityStructureOfficeStatusSchema,
  startsOn: dateSchema.nullable(),
  endsOn: dateSchema.nullable(),
  displayAfterEnd: z.boolean(),
  convocation: nullableTrimmedText(120),
  districtNumber: z.number().int().min(0).max(100_000).nullable(),
  districtAddresses: z.array(z.string().trim().min(1).max(500)).max(1_000),
  partyId: z.string().uuid().nullable(),
  commissionId: z.string().uuid().nullable(),
} as const

const electedTermDatesAreOrdered = (term: {
  readonly startsOn: string | null
  readonly endsOn: string | null
}): boolean =>
  !term.startsOn ||
  !term.endsOn ||
  term.endsOn.localeCompare(term.startsOn) >= 0

export const communityStructureElectedTermWriteSchema = z
  .object(electedTermWriteShape)
  .strict()
  .refine(electedTermDatesAreOrdered, {
    message: 'An elected term cannot end before it starts.',
    path: ['endsOn'],
  })

export const communityStructureElectedTermSchema = z
  .object({
    ...electedTermWriteShape,
    id: z.string().uuid(),
    party: communityStructureDictionarySchema.nullable(),
    commission: communityStructureDictionarySchema.nullable(),
    isCurrent: z.boolean(),
  })
  .strict()
  .refine(electedTermDatesAreOrdered, {
    message: 'An elected term cannot end before it starts.',
    path: ['endsOn'],
  })

export const communityStructureUnitReferenceSchema = z
  .object({
    id: z.string().uuid(),
    slug: communityStructureSlugSchema,
    kind: communityStructureUnitKindSchema,
    label: z.string().trim().min(1).max(300),
    position: nullableTrimmedText(300),
  })
  .strict()

const contactsSchema = z
  .object({
    phones: z.array(z.string().trim().min(1).max(40)).max(20),
    emails: z.array(z.string().trim().email().max(254)).max(20),
    websites: z.array(httpUrlSchema).max(20),
    address: nullableTrimmedText(500),
    addressData: communityStructureAddressDataSchema.nullable(),
    schedule: z.array(communityStructureScheduleEntrySchema).max(50),
  })
  .strict()

const commonUnitWriteShape = {
  slug: communityStructureSlugSchema,
  status: communityStructureUnitStatusSchema,
  displayInStructure: z.boolean(),
  sortOrder: z.number().int().min(0).max(1_000_000),
  parentId: z.string().uuid().nullable(),
  phones: contactsSchema.shape.phones,
  emails: contactsSchema.shape.emails,
  websites: contactsSchema.shape.websites,
  address: contactsSchema.shape.address,
  addressData: contactsSchema.shape.addressData,
  schedule: contactsSchema.shape.schedule,
  photoObjectId: z.string().uuid().nullable(),
  files: communityStructureUnitFileListWriteSchema,
  reports: communityStructureUnitFileListWriteSchema,
  relatedDocumentIds: relatedDocumentIdsSchema,
} as const

export const communityStructureDepartmentWriteSchema = z
  .object({
    ...commonUnitWriteShape,
    kind: z.literal('department'),
    title: z.string().trim().min(1).max(300),
    description: nullableTrimmedText(100_000),
    staffLabel: nullableTrimmedText(200),
    edrpou: z
      .string()
      .trim()
      .regex(/^\d{8}$/)
      .nullable(),
    managerId: z.string().uuid().nullable(),
  })
  .strict()

export const communityStructurePersonWriteSchema = z
  .object({
    ...commonUnitWriteShape,
    kind: z.literal('person'),
    familyName: z.string().trim().min(1).max(100),
    givenName: z.string().trim().min(1).max(100),
    patronymic: nullableTrimmedText(100),
    position: z.string().trim().min(1).max(300),
    officeStatus: communityStructureOfficeStatusSchema,
    departedOn: dateSchema.nullable(),
    displayAfterDeparture: z.boolean(),
    education: nullableTrimmedText(10_000),
    birthDate: dateSchema.nullable(),
    showBirthDate: z.boolean(),
    activities: z.array(communityStructureActivitySchema).max(100),
    authorities: z.array(z.string().trim().min(1).max(10_000)).max(100),
    electedTerms: z.array(communityStructureElectedTermWriteSchema).max(100),
  })
  .strict()

export const communityStructureUnitWriteSchema = z.discriminatedUnion('kind', [
  communityStructurePersonWriteSchema,
  communityStructureDepartmentWriteSchema,
])

const commonAdminUnitShape = {
  id: z.string().uuid(),
  slug: communityStructureSlugSchema,
  status: communityStructureUnitStatusSchema,
  displayInStructure: z.boolean(),
  sortOrder: z.number().int().min(0),
  parent: communityStructureUnitReferenceSchema.nullable(),
  phones: contactsSchema.shape.phones,
  emails: contactsSchema.shape.emails,
  websites: contactsSchema.shape.websites,
  address: contactsSchema.shape.address,
  addressData: contactsSchema.shape.addressData,
  schedule: contactsSchema.shape.schedule,
  photo: communityStructureStoredObjectSchema.nullable(),
  files: z.array(communityStructureUnitFileSchema),
  reports: z.array(communityStructureUnitFileSchema),
  relatedDocumentIds: z.array(z.string().uuid()),
  relatedDocuments: z.array(documentReferenceSchema),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

export const communityStructureAdminPersonSchema = z
  .object({
    ...commonAdminUnitShape,
    kind: z.literal('person'),
    label: z.string().trim().min(1).max(300),
    familyName: z.string().trim().min(1).max(100),
    givenName: z.string().trim().min(1).max(100),
    patronymic: nullableTrimmedText(100),
    position: z.string().trim().min(1).max(300),
    officeStatus: communityStructureOfficeStatusSchema,
    departedOn: dateSchema.nullable(),
    displayAfterDeparture: z.boolean(),
    education: nullableTrimmedText(10_000),
    birthDate: dateSchema.nullable(),
    showBirthDate: z.boolean(),
    activities: z.array(communityStructureActivitySchema),
    authorities: z.array(z.string()),
    electedTerms: z.array(communityStructureElectedTermSchema),
  })
  .strict()

export const communityStructureAdminDepartmentSchema = z
  .object({
    ...commonAdminUnitShape,
    kind: z.literal('department'),
    label: z.string().trim().min(1).max(300),
    title: z.string().trim().min(1).max(300),
    description: nullableTrimmedText(100_000),
    staffLabel: nullableTrimmedText(200),
    edrpou: z
      .string()
      .regex(/^\d{8}$/)
      .nullable(),
    manager: communityStructureUnitReferenceSchema.nullable(),
  })
  .strict()

export const communityStructureAdminDetailSchema = z.discriminatedUnion(
  'kind',
  [
    communityStructureAdminPersonSchema,
    communityStructureAdminDepartmentSchema,
  ],
)

export const communityStructureAdminItemSchema = z
  .object({
    id: z.string().uuid(),
    slug: communityStructureSlugSchema,
    kind: communityStructureUnitKindSchema,
    status: communityStructureUnitStatusSchema,
    displayInStructure: z.boolean(),
    sortOrder: z.number().int().min(0),
    label: z.string().trim().min(1).max(300),
    position: nullableTrimmedText(300),
    parent: communityStructureUnitReferenceSchema.nullable(),
    updatedAt: timestampSchema,
  })
  .strict()

export const communityStructureStatisticsSchema = z
  .object({
    person: z.object({
      active: z.number().int().min(0),
      total: z.number().int().min(0),
    }),
    department: z.object({
      active: z.number().int().min(0),
      total: z.number().int().min(0),
    }),
  })
  .strict()

export const communityStructurePublicUnitSchema = z
  .object({
    id: z.string().uuid(),
    slug: communityStructureSlugSchema,
    kind: communityStructureUnitKindSchema,
    label: z.string().trim().min(1).max(300),
    position: nullableTrimmedText(300),
    sortOrder: z.number().int().min(0),
    departureLabel: nullableTrimmedText(160),
  })
  .strict()

export type CommunityStructureTreeNode = {
  readonly unit: z.infer<typeof communityStructurePublicUnitSchema>
  readonly children: readonly CommunityStructureTreeNode[]
}

export const communityStructureTreeNodeSchema: z.ZodType<CommunityStructureTreeNode> =
  z.lazy(() =>
    z
      .object({
        unit: communityStructurePublicUnitSchema,
        children: z.array(communityStructureTreeNodeSchema),
      })
      .strict(),
  )

const commonPublicDetailShape = {
  id: z.string().uuid(),
  slug: communityStructureSlugSchema,
  label: z.string().trim().min(1).max(300),
  position: nullableTrimmedText(300),
  parent: communityStructureUnitReferenceSchema.nullable(),
  phones: contactsSchema.shape.phones,
  emails: contactsSchema.shape.emails,
  websites: contactsSchema.shape.websites,
  address: contactsSchema.shape.address,
  addressData: contactsSchema.shape.addressData,
  schedule: contactsSchema.shape.schedule,
  photo: communityStructureStoredObjectSchema.nullable(),
  files: z.array(communityStructureUnitFileSchema),
  reports: z.array(communityStructureUnitFileSchema),
  relatedDocuments: z.array(documentReferenceSchema),
} as const

export const communityStructurePublicPersonSchema = z
  .object({
    ...commonPublicDetailShape,
    kind: z.literal('person'),
    familyName: z.string(),
    givenName: z.string(),
    patronymic: z.string().nullable(),
    officeStatus: communityStructureOfficeStatusSchema,
    departedOn: dateSchema.nullable(),
    education: z.string().nullable(),
    birthDate: dateSchema.nullable(),
    activities: z.array(communityStructureActivitySchema),
    authorities: z.array(z.string()),
    electedTerms: z.array(communityStructureElectedTermSchema),
  })
  .strict()

export const communityStructurePublicDepartmentSchema = z
  .object({
    ...commonPublicDetailShape,
    kind: z.literal('department'),
    title: z.string(),
    description: z.string().nullable(),
    staffLabel: z.string().nullable(),
    edrpou: z
      .string()
      .regex(/^\d{8}$/)
      .nullable(),
    manager: communityStructureUnitReferenceSchema.nullable(),
    children: z.array(communityStructureUnitReferenceSchema),
  })
  .strict()

export const communityStructurePublicDetailSchema = z.discriminatedUnion(
  'kind',
  [
    communityStructurePublicPersonSchema,
    communityStructurePublicDepartmentSchema,
  ],
)

export type CommunityStructureUnitKind = z.infer<
  typeof communityStructureUnitKindSchema
>
export type CommunityStructureUnitStatus = z.infer<
  typeof communityStructureUnitStatusSchema
>
export type CommunityStructureOfficeStatus = z.infer<
  typeof communityStructureOfficeStatusSchema
>
export type CommunityStructureElectedRole = z.infer<
  typeof communityStructureElectedRoleSchema
>
export type CommunityStructureDictionaryKind = z.infer<
  typeof communityStructureDictionaryKindSchema
>
export type CommunityStructureDictionaryWrite = z.infer<
  typeof communityStructureDictionaryWriteSchema
>
export type CommunityStructureDictionary = z.infer<
  typeof communityStructureDictionarySchema
>
export type CommunityStructureStoredObject = z.infer<
  typeof communityStructureStoredObjectSchema
>
export type CommunityStructureUnitFileWrite = z.infer<
  typeof communityStructureUnitFileWriteSchema
>
export type CommunityStructureUnitFile = z.infer<
  typeof communityStructureUnitFileSchema
>
export type CommunityStructureScheduleEntry = z.infer<
  typeof communityStructureScheduleEntrySchema
>
export type CommunityStructureActivity = z.infer<
  typeof communityStructureActivitySchema
>
export type CommunityStructureAddressData = z.infer<
  typeof communityStructureAddressDataSchema
>
export type CommunityStructureElectedTermWrite = z.infer<
  typeof communityStructureElectedTermWriteSchema
>
export type CommunityStructureElectedTerm = z.infer<
  typeof communityStructureElectedTermSchema
>
export type CommunityStructureUnitReference = z.infer<
  typeof communityStructureUnitReferenceSchema
>
export type CommunityStructureUnitWrite = z.infer<
  typeof communityStructureUnitWriteSchema
>
export type CommunityStructureAdminDetail = z.infer<
  typeof communityStructureAdminDetailSchema
>
export type CommunityStructureAdminItem = z.infer<
  typeof communityStructureAdminItemSchema
>
export type CommunityStructureStatistics = z.infer<
  typeof communityStructureStatisticsSchema
>
export type CommunityStructurePublicUnit = z.infer<
  typeof communityStructurePublicUnitSchema
>
export type CommunityStructurePublicDetail = z.infer<
  typeof communityStructurePublicDetailSchema
>

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: z.string().uuid() }).strict()
const slugInputSchema = z
  .object({ slug: communityStructureSlugSchema })
  .strict()

const publicTreeInputSchema = z
  .object({
    search: z.string().trim().max(200).optional(),
  })
  .strict()

const publicTreeOutputSchema = z
  .object({
    roots: z.array(communityStructureTreeNodeSchema),
    total: z.number().int().min(0),
  })
  .strict()

const adminListInputSchema = z
  .object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(200).optional(),
    kind: communityStructureUnitKindSchema.optional(),
    status: communityStructureUnitStatusSchema.optional(),
  })
  .strict()

const adminListOutputSchema = z
  .object({
    items: z.array(communityStructureAdminItemSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
    statistics: communityStructureStatisticsSchema,
  })
  .strict()

const featureNotFoundError = {
  NOT_FOUND: { message: 'Community Structure is not enabled.' },
} as const

const commonAdminErrors = {
  ...featureNotFoundError,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Community Structure permission is required.' },
} as const

const writeErrors = {
  ...commonAdminErrors,
  NOT_FOUND: {
    message: 'Community Structure unit or relation was not found.',
  },
  CONFLICT: {
    message: 'Community Structure unit conflicts with existing data.',
  },
} as const

const dictionaryWriteErrors = {
  ...commonAdminErrors,
  NOT_FOUND: { message: 'Community Structure dictionary entry was not found.' },
  CONFLICT: {
    message:
      'Community Structure dictionary entry conflicts with existing data.',
  },
} as const

export const communityStructureContract = {
  tree: oc
    .errors(featureNotFoundError)
    .input(publicTreeInputSchema)
    .output(publicTreeOutputSchema),
  get: oc
    .errors({ NOT_FOUND: { message: 'Structure unit was not found.' } })
    .input(slugInputSchema)
    .output(communityStructurePublicDetailSchema),
  admin: {
    list: oc
      .errors(commonAdminErrors)
      .input(adminListInputSchema)
      .output(adminListOutputSchema),
    get: oc
      .errors({
        ...commonAdminErrors,
        NOT_FOUND: { message: 'Structure unit was not found.' },
      })
      .input(identifierInputSchema)
      .output(communityStructureAdminDetailSchema),
    create: oc
      .errors(writeErrors)
      .input(communityStructureUnitWriteSchema)
      .output(communityStructureAdminDetailSchema),
    update: oc
      .errors(writeErrors)
      .input(
        z
          .object({
            id: z.string().uuid(),
            unit: communityStructureUnitWriteSchema,
          })
          .strict(),
      )
      .output(communityStructureAdminDetailSchema),
    dictionaries: {
      list: oc
        .errors(commonAdminErrors)
        .input(
          z.object({ kind: communityStructureDictionaryKindSchema }).strict(),
        )
        .output(z.array(communityStructureDictionarySchema)),
      create: oc
        .errors(dictionaryWriteErrors)
        .input(
          z
            .object({
              kind: communityStructureDictionaryKindSchema,
              value: communityStructureDictionaryWriteSchema,
            })
            .strict(),
        )
        .output(communityStructureDictionarySchema),
      update: oc
        .errors(dictionaryWriteErrors)
        .input(
          z
            .object({
              kind: communityStructureDictionaryKindSchema,
              id: z.string().uuid(),
              value: communityStructureDictionaryWriteSchema,
            })
            .strict(),
        )
        .output(communityStructureDictionarySchema),
      remove: oc
        .errors(dictionaryWriteErrors)
        .input(
          z
            .object({
              kind: communityStructureDictionaryKindSchema,
              id: z.string().uuid(),
            })
            .strict(),
        )
        .output(identifierInputSchema),
    },
  },
  references: oc
    .errors(commonAdminErrors)
    .input(emptyInputSchema)
    .output(z.array(communityStructureUnitReferenceSchema)),
}
