import { oc } from '@orpc/contract'
import { z } from 'zod'

import { documentReferenceSchema } from './documents'

const timestampSchema = z.string().datetime({ offset: true })
const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

export const enterpriseSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(120)
  .regex(
    /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/,
    'Slug may contain lowercase Latin letters, digits, hyphens, and underscores.',
  )

export const enterpriseStatusSchema = z.enum(['active', 'inactive', 'archived'])
export const enterpriseSelectableStatusSchema = z.enum(['active', 'inactive'])
export const enterprisePropertyTypeSchema = z.enum([
  'communal',
  'municipal',
  'private',
  'cooperative',
])
export const enterpriseOfferingKindSchema = z.enum(['product', 'service'])
export const enterpriseOfferingStatusSchema = z.enum(['active', 'inactive'])

export const enterpriseStoredObjectSchema = z
  .object({
    id: z.string().uuid(),
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    downloadUrl: z.string().url().nullable(),
    imageUrl: z.string().url().nullable(),
  })
  .strict()

export const enterpriseAssetWriteSchema = z
  .object({
    id: z.string().uuid().optional(),
    objectId: z.string().uuid(),
    caption: nullableText(1_000),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const enterpriseAssetSchema = z
  .object({
    id: z.string().uuid(),
    object: enterpriseStoredObjectSchema,
    caption: nullableText(1_000),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

const enterpriseAssetListWriteSchema = z
  .array(enterpriseAssetWriteSchema)
  .max(100)
  .superRefine((values, context) => {
    const relationIds = values.flatMap((value) =>
      value.id === undefined ? [] : [value.id],
    )
    if (new Set(relationIds).size !== relationIds.length) {
      context.addIssue({
        code: 'custom',
        message: 'Asset relation IDs must be unique.',
      })
    }
    if (new Set(values.map((value) => value.objectId)).size !== values.length) {
      context.addIssue({
        code: 'custom',
        message: 'The same stored object cannot be selected twice.',
      })
    }
    if (
      new Set(values.map((value) => value.sortOrder)).size !== values.length
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Asset sort order must be unique.',
      })
    }
  })

const relatedDocumentIdsSchema = z
  .array(z.string().uuid())
  .max(100)
  .refine(
    (values) => new Set(values).size === values.length,
    'Related Document IDs must be unique.',
  )

export const enterpriseDictionaryEntrySchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().trim().min(1).max(200),
    color: z
      .string()
      .trim()
      .regex(/^#[0-9a-f]{6}$/i)
      .nullable(),
    isActive: z.boolean(),
    sortOrder: z.number().int().min(0),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const enterpriseDictionaryWriteSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    color: z
      .string()
      .trim()
      .regex(/^#[0-9a-f]{6}$/i)
      .nullable(),
  })
  .strict()

export const enterpriseOwnershipTypeSchema =
  enterpriseDictionaryEntrySchema.omit({ color: true })

export const enterpriseOwnershipTypeWriteSchema =
  enterpriseDictionaryWriteSchema.omit({ color: true })

export const enterpriseScheduleEntryWriteSchema = z
  .object({
    id: z.string().uuid().optional(),
    label: z.string().trim().min(1).max(80),
    workingHours: z.string().trim().min(1).max(120),
    breakHours: nullableText(120),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const enterpriseScheduleEntrySchema =
  enterpriseScheduleEntryWriteSchema.extend({
    id: z.string().uuid(),
  })

export const enterpriseOfferingWriteSchema = z
  .object({
    id: z.string().uuid().optional(),
    kind: enterpriseOfferingKindSchema,
    status: enterpriseOfferingStatusSchema,
    title: z.string().trim().min(1).max(300),
    description: nullableText(20_000),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const enterpriseOfferingSchema = enterpriseOfferingWriteSchema.extend({
  id: z.string().uuid(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
})

export const enterpriseAddressSchema = z
  .object({
    territorialUnitId: z.string().uuid(),
    locality: z.string().trim().min(1).max(200),
    street: z.string().trim().min(1).max(300),
    building: z.string().trim().min(1).max(80),
    postcode: nullableText(20),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  })
  .strict()

export const enterpriseWriteSchema = z
  .object({
    slug: enterpriseSlugSchema,
    title: z.string().trim().min(1).max(300),
    sectorId: z.string().uuid(),
    ownershipTypeId: z.string().uuid(),
    propertyType: enterprisePropertyTypeSchema,
    edrpou: z
      .string()
      .trim()
      .regex(/^\d{8}$/)
      .nullable(),
    employeeCount: z.number().int().min(0).max(10_000_000).nullable(),
    managerName: nullableText(300),
    description: nullableText(100_000),
    phones: z.array(z.string().trim().min(1).max(40)).max(20),
    emails: z.array(z.string().trim().email().max(254)).max(20),
    website: z.string().trim().url().max(2_048).nullable(),
    address: enterpriseAddressSchema,
    schedule: z.array(enterpriseScheduleEntryWriteSchema).max(100),
    offerings: z.array(enterpriseOfferingWriteSchema).max(1_000),
    mainImage: enterpriseAssetWriteSchema.nullable(),
    gallery: enterpriseAssetListWriteSchema,
    attachments: enterpriseAssetListWriteSchema,
    relatedDocumentIds: relatedDocumentIdsSchema,
  })
  .strict()
  .superRefine((value, context) => {
    const assets = [
      ...(value.mainImage ? [value.mainImage] : []),
      ...value.gallery,
      ...value.attachments,
    ]
    if (new Set(assets.map((asset) => asset.objectId)).size !== assets.length) {
      context.addIssue({
        code: 'custom',
        message: 'A stored object can only have one role in an enterprise.',
      })
    }
    const relationIds = assets.flatMap((asset) =>
      asset.id === undefined ? [] : [asset.id],
    )
    if (new Set(relationIds).size !== relationIds.length) {
      context.addIssue({
        code: 'custom',
        message: 'Asset relation IDs must be unique across every role.',
      })
    }
  })

const enterpriseReferenceShape = {
  id: z.string().uuid(),
  slug: enterpriseSlugSchema,
  title: z.string().trim().min(1).max(300),
  status: enterpriseStatusSchema,
  publicPath: z.string().startsWith('/enterprises-registry/').max(300),
} as const

export const enterpriseReferenceSchema = z
  .object(enterpriseReferenceShape)
  .strict()

export const enterpriseSummarySchema = z
  .object({
    ...enterpriseReferenceShape,
    sector: enterpriseDictionaryEntrySchema,
    ownershipType: enterpriseOwnershipTypeSchema,
    propertyType: enterprisePropertyTypeSchema,
    edrpou: z
      .string()
      .regex(/^\d{8}$/)
      .nullable(),
    employeeCount: z.number().int().min(0).nullable(),
    managerName: z.string().nullable(),
    locality: z.string(),
    territorialUnitId: z.string().uuid(),
    latitude: z.number(),
    longitude: z.number(),
    mainImage: enterpriseAssetSchema.nullable(),
    updatedAt: timestampSchema,
  })
  .strict()

export const enterpriseDetailSchema = enterpriseSummarySchema
  .extend({
    description: z.string().nullable(),
    phones: z.array(z.string()),
    emails: z.array(z.string().email()),
    website: z.string().url().nullable(),
    address: enterpriseAddressSchema,
    schedule: z.array(enterpriseScheduleEntrySchema),
    offerings: z.array(enterpriseOfferingSchema),
    gallery: z.array(enterpriseAssetSchema),
    attachments: z.array(enterpriseAssetSchema),
    relatedDocumentIds: z.array(z.string().uuid()),
    relatedDocuments: z.array(documentReferenceSchema),
    createdAt: timestampSchema,
    publishedAt: timestampSchema.nullable(),
    archivedAt: timestampSchema.nullable(),
  })
  .strict()

export const enterpriseAdminItemSchema = enterpriseSummarySchema

export const enterpriseStatisticsSchema = z
  .object({
    active: z.number().int().min(0),
    total: z.number().int().min(0),
    employees: z.number().int().min(0),
  })
  .strict()

export const enterpriseFacetSchema = z
  .object({
    id: z.string().uuid(),
    label: z.string().trim().min(1).max(300),
    count: z.number().int().min(0),
  })
  .strict()

export const enterpriseFacetsSchema = z
  .object({
    sectors: z.array(enterpriseFacetSchema),
    ownershipTypes: z.array(enterpriseFacetSchema),
    territorialUnits: z.array(enterpriseFacetSchema),
  })
  .strict()

export type EnterpriseStatus = z.infer<typeof enterpriseStatusSchema>
export type EnterpriseSelectableStatus = z.infer<
  typeof enterpriseSelectableStatusSchema
>
export type EnterprisePropertyType = z.infer<
  typeof enterprisePropertyTypeSchema
>
export type EnterpriseOfferingKind = z.infer<
  typeof enterpriseOfferingKindSchema
>
export type EnterpriseDictionaryEntry = z.infer<
  typeof enterpriseDictionaryEntrySchema
>
export type EnterpriseDictionaryWrite = z.infer<
  typeof enterpriseDictionaryWriteSchema
>
export type EnterpriseOwnershipType = z.infer<
  typeof enterpriseOwnershipTypeSchema
>
export type EnterpriseOwnershipTypeWrite = z.infer<
  typeof enterpriseOwnershipTypeWriteSchema
>
export type EnterpriseScheduleEntry = z.infer<
  typeof enterpriseScheduleEntrySchema
>
export type EnterpriseOffering = z.infer<typeof enterpriseOfferingSchema>
export type EnterpriseStoredObject = z.infer<
  typeof enterpriseStoredObjectSchema
>
export type EnterpriseAssetWrite = z.infer<typeof enterpriseAssetWriteSchema>
export type EnterpriseAsset = z.infer<typeof enterpriseAssetSchema>
export type EnterpriseAddress = z.infer<typeof enterpriseAddressSchema>
export type EnterpriseWrite = z.infer<typeof enterpriseWriteSchema>
export type EnterpriseReference = z.infer<typeof enterpriseReferenceSchema>
export type EnterpriseSummary = z.infer<typeof enterpriseSummarySchema>
export type EnterpriseDetail = z.infer<typeof enterpriseDetailSchema>
export type EnterpriseStatistics = z.infer<typeof enterpriseStatisticsSchema>
export type EnterpriseFacets = z.infer<typeof enterpriseFacetsSchema>

const identifierInputSchema = z.object({ id: z.string().uuid() }).strict()
const slugInputSchema = z.object({ slug: enterpriseSlugSchema }).strict()
const emptyInputSchema = z.object({}).strict()
const filterIdsSchema = z.array(z.string().uuid()).max(50)

const publicListInputSchema = z
  .object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(24),
    search: z.string().trim().max(200).optional(),
    sectorIds: filterIdsSchema.default([]),
    ownershipTypeIds: filterIdsSchema.default([]),
    territorialUnitIds: filterIdsSchema.default([]),
  })
  .strict()

const publicListOutputSchema = z
  .object({
    items: z.array(enterpriseSummarySchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

const adminListInputSchema = publicListInputSchema.extend({
  statuses: z.array(enterpriseStatusSchema).max(3).default([]),
})

const adminListOutputSchema = publicListOutputSchema.extend({
  statistics: enterpriseStatisticsSchema,
})

const commonAdminErrors = {
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Enterprises Registry permission is required.' },
} as const

const writeErrors = {
  ...commonAdminErrors,
  NOT_FOUND: {
    message: 'Enterprise or related dictionary entry was not found.',
  },
  CONFLICT: {
    message: 'Enterprise data conflicts with current registry state.',
  },
} as const

const dictionaryStateInputSchema = z
  .object({
    id: z.string().uuid(),
    isActive: z.boolean(),
  })
  .strict()

const reorderInputSchema = z
  .object({
    orderedIds: z.array(z.string().uuid()).max(1_000),
  })
  .strict()

const dictionaryContract = {
  list: oc
    .errors(commonAdminErrors)
    .input(emptyInputSchema)
    .output(z.array(enterpriseDictionaryEntrySchema)),
  create: oc
    .errors(writeErrors)
    .input(enterpriseDictionaryWriteSchema)
    .output(enterpriseDictionaryEntrySchema),
  update: oc
    .errors(writeErrors)
    .input(
      z
        .object({
          id: z.string().uuid(),
          value: enterpriseDictionaryWriteSchema,
        })
        .strict(),
    )
    .output(enterpriseDictionaryEntrySchema),
  setState: oc
    .errors(writeErrors)
    .input(dictionaryStateInputSchema)
    .output(enterpriseDictionaryEntrySchema),
  reorder: oc
    .errors(writeErrors)
    .input(reorderInputSchema)
    .output(z.array(enterpriseDictionaryEntrySchema)),
}

const ownershipDictionaryContract = {
  list: oc
    .errors(commonAdminErrors)
    .input(emptyInputSchema)
    .output(z.array(enterpriseOwnershipTypeSchema)),
  create: oc
    .errors(writeErrors)
    .input(enterpriseOwnershipTypeWriteSchema)
    .output(enterpriseOwnershipTypeSchema),
  update: oc
    .errors(writeErrors)
    .input(
      z
        .object({
          id: z.string().uuid(),
          value: enterpriseOwnershipTypeWriteSchema,
        })
        .strict(),
    )
    .output(enterpriseOwnershipTypeSchema),
  setState: oc
    .errors(writeErrors)
    .input(dictionaryStateInputSchema)
    .output(enterpriseOwnershipTypeSchema),
  reorder: oc
    .errors(writeErrors)
    .input(reorderInputSchema)
    .output(z.array(enterpriseOwnershipTypeSchema)),
}

export const enterprisesRegistryContract = {
  list: oc.input(publicListInputSchema).output(publicListOutputSchema),
  get: oc
    .errors({ NOT_FOUND: { message: 'Enterprise was not found.' } })
    .input(slugInputSchema)
    .output(enterpriseDetailSchema),
  facets: oc.input(emptyInputSchema).output(enterpriseFacetsSchema),
  references: oc
    .errors(commonAdminErrors)
    .input(
      z
        .object({
          ids: z.array(z.string().uuid()).min(1).max(100),
        })
        .strict(),
    )
    .output(z.array(enterpriseReferenceSchema)),
  admin: {
    list: oc
      .errors(commonAdminErrors)
      .input(adminListInputSchema)
      .output(adminListOutputSchema),
    get: oc
      .errors({
        ...commonAdminErrors,
        NOT_FOUND: { message: 'Enterprise was not found.' },
      })
      .input(identifierInputSchema)
      .output(enterpriseDetailSchema),
    create: oc
      .errors(writeErrors)
      .input(
        z
          .object({
            status: enterpriseSelectableStatusSchema,
            enterprise: enterpriseWriteSchema,
          })
          .strict(),
      )
      .output(enterpriseDetailSchema),
    update: oc
      .errors(writeErrors)
      .input(
        z
          .object({
            id: z.string().uuid(),
            enterprise: enterpriseWriteSchema,
          })
          .strict(),
      )
      .output(enterpriseDetailSchema),
    setStatus: oc
      .errors(writeErrors)
      .input(
        z
          .object({
            id: z.string().uuid(),
            status: enterpriseSelectableStatusSchema,
          })
          .strict(),
      )
      .output(enterpriseDetailSchema),
    archive: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(enterpriseDetailSchema),
    statistics: oc
      .errors(commonAdminErrors)
      .input(emptyInputSchema)
      .output(enterpriseStatisticsSchema),
  },
  dictionaries: {
    sectors: dictionaryContract,
    ownershipTypes: ownershipDictionaryContract,
  },
}
