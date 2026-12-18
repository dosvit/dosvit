import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import {
  emptyTiptapDocument,
  type TiptapDocument,
  tiptapDocumentSchema,
} from './rich-text'

const identifierSchema = z.string().uuid()
const timestampSchema = z.string().datetime({ offset: true })
const revisionSchema = z.number().int().min(0).max(2_147_483_647)
const positionSchema = z.number().int().min(0).max(1_000_000)
const pageSchema = z.number().int().min(1)
const nullableTextSchema = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

const hasUniqueValues = (values: readonly string[]): boolean =>
  new Set(values).size === values.length

const addUniqueIssue = (
  values: readonly string[],
  path: readonly PropertyKey[],
  message: string,
  context: z.RefinementCtx,
): void => {
  if (!hasUniqueValues(values)) {
    context.addIssue({ code: 'custom', path: [...path], message })
  }
}

const isCalendarDate = (value: string): boolean => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value)
  if (!match) {
    return false
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

export const investmentProjectDateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u)
  .refine(isCalendarDate, 'Date must be a valid calendar date.')

export const investmentProjectMoneySchema = z
  .string()
  .min(1)
  .max(19)
  .regex(
    /^(?:0|[1-9]\d{0,18})$/u,
    'Amount must be a non-negative whole decimal string.',
  )
  .refine(
    (value) => BigInt(value) <= 9_223_372_036_854_775_807n,
    'Amount exceeds the PostgreSQL bigint range.',
  )

export const investmentProjectSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(160)
  .regex(
    /^[a-z0-9_-]+$/u,
    'Slug may contain lowercase Latin letters, digits, hyphens, and underscores.',
  )

export const investmentProjectColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/u, 'Color must be a six-digit hexadecimal value.')
  .nullable()

export const investmentProjectLifecycleSchema = z.enum([
  'draft',
  'published',
  'archived',
])

export const investmentProjectProgressSchema = z.enum([
  'not_started',
  'implementing',
  'completed',
])

export const investmentProjectCategorySchema = z
  .object({
    id: identifierSchema,
    slug: investmentProjectSlugSchema,
    name: z.string().trim().min(1).max(200),
    color: investmentProjectColorSchema,
    isActive: z.boolean(),
    revision: revisionSchema,
  })
  .strict()

export const investmentProjectFundingSourceSchema = z
  .object({
    id: identifierSchema,
    name: z.string().trim().min(1).max(200),
    isActive: z.boolean(),
    revision: revisionSchema,
  })
  .strict()

export const investmentProjectTagSchema = z
  .object({
    id: identifierSchema,
    name: z.string().trim().min(1).max(200),
    revision: revisionSchema,
  })
  .strict()

export const investmentProjectStoredObjectSchema = z
  .object({
    id: identifierSchema,
    originalName: z.string().trim().min(1).max(500),
    mediaType: z.string().trim().min(1).max(200),
    sizeBytes: z.number().int().min(0),
    downloadUrl: z.string().url().max(4_096).nullable(),
    imageUrl: z.string().url().max(4_096).nullable(),
  })
  .strict()

const addressFields = {
  position: positionSchema,
  postcode: nullableTextSchema(40),
  country: nullableTextSchema(200),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/u)
    .nullable(),
  city: nullableTextSchema(300),
  territorialUnitId: identifierSchema.nullable(),
  region: nullableTextSchema(300),
  district: nullableTextSchema(300),
  street: nullableTextSchema(300),
  building: nullableTextSchema(80),
  apartment: nullableTextSchema(80),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
} as const

const validateCoordinates = (
  address: {
    readonly latitude: number | null
    readonly longitude: number | null
  },
  context: z.RefinementCtx,
): void => {
  if (
    (address.latitude === null && address.longitude !== null) ||
    (address.latitude !== null && address.longitude === null)
  ) {
    context.addIssue({
      code: 'custom',
      path: ['longitude'],
      message: 'Latitude and longitude must be supplied together.',
    })
  }
}

export const investmentProjectAddressWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    ...addressFields,
  })
  .strict()
  .superRefine(validateCoordinates)

export const investmentProjectAddressSchema = z
  .object({
    id: identifierSchema,
    ...addressFields,
    revision: revisionSchema,
  })
  .strict()
  .superRefine(validateCoordinates)

export const investmentProjectMarkerSchema = z
  .object({
    addressId: identifierSchema,
    position: positionSchema,
    city: z.string().nullable(),
    territorialUnitId: identifierSchema.nullable(),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  })
  .strict()

export const investmentProjectGalleryItemWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    objectId: identifierSchema,
    caption: nullableTextSchema(500),
    position: positionSchema,
  })
  .strict()

export const investmentProjectGalleryItemSchema = z
  .object({
    id: identifierSchema,
    object: investmentProjectStoredObjectSchema,
    caption: z.string().nullable(),
    position: positionSchema,
  })
  .strict()

export const investmentProjectDocumentWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    objectId: identifierSchema,
    title: z.string().trim().min(1).max(300),
    position: positionSchema,
  })
  .strict()

export const investmentProjectDocumentSchema = z
  .object({
    id: identifierSchema,
    object: investmentProjectStoredObjectSchema,
    title: z.string().trim().min(1).max(300),
    position: positionSchema,
  })
  .strict()

const projectWriteShape = {
  slug: investmentProjectSlugSchema,
  projectNumber: nullableTextSchema(20),
  title: z.string().trim().min(1).max(100),
  introduction: nullableTextSchema(100),
  description: tiptapDocumentSchema,
  keySteps: tiptapDocumentSchema.nullable(),
  categoryId: identifierSchema,
  fundingSourceId: identifierSchema.nullable(),
  budgetAmount: investmentProjectMoneySchema,
  profitabilityPercent: z.number().int().min(0).max(2_147_483_647),
  paybackMonths: z.number().int().min(0).max(2_147_483_647),
  author: nullableTextSchema(300),
  creationOn: investmentProjectDateOnlySchema,
  implementationOn: investmentProjectDateOnlySchema.nullable(),
  completionOn: investmentProjectDateOnlySchema.nullable(),
  coverObjectId: identifierSchema.nullable(),
  tagIds: z.array(identifierSchema).max(100),
  addresses: z.array(investmentProjectAddressWriteSchema).max(100),
  galleryItems: z.array(investmentProjectGalleryItemWriteSchema).max(200),
  documents: z.array(investmentProjectDocumentWriteSchema).max(200),
} as const

type ProjectWriteForValidation = {
  readonly creationOn: string
  readonly implementationOn: string | null
  readonly completionOn: string | null
  readonly coverObjectId: string | null
  readonly tagIds: readonly string[]
  readonly addresses: readonly {
    readonly id?: string | undefined
    readonly position: number
  }[]
  readonly galleryItems: readonly {
    readonly id?: string | undefined
    readonly objectId: string
    readonly position: number
  }[]
  readonly documents: readonly {
    readonly id?: string | undefined
    readonly objectId: string
    readonly position: number
  }[]
}

const validateProjectWrite = (
  project: ProjectWriteForValidation,
  context: z.RefinementCtx,
): void => {
  if (
    project.implementationOn !== null &&
    project.creationOn > project.implementationOn
  ) {
    context.addIssue({
      code: 'custom',
      path: ['implementationOn'],
      message: 'Implementation date cannot be before creation date.',
    })
  }
  if (
    project.implementationOn !== null &&
    project.completionOn !== null &&
    project.implementationOn > project.completionOn
  ) {
    context.addIssue({
      code: 'custom',
      path: ['completionOn'],
      message: 'Completion date cannot be before implementation date.',
    })
  }
  if (
    project.implementationOn === null &&
    project.completionOn !== null &&
    project.creationOn > project.completionOn
  ) {
    context.addIssue({
      code: 'custom',
      path: ['completionOn'],
      message: 'Completion date cannot be before creation date.',
    })
  }

  addUniqueIssue(project.tagIds, ['tagIds'], 'Tag IDs must be unique.', context)
  addUniqueIssue(
    project.addresses
      .map((item) => item.id)
      .filter((id): id is string => id !== undefined),
    ['addresses'],
    'Address IDs must be unique.',
    context,
  )
  addUniqueIssue(
    project.addresses.map((item) => String(item.position)),
    ['addresses'],
    'Address positions must be unique.',
    context,
  )
  addUniqueIssue(
    project.galleryItems
      .map((item) => item.id)
      .filter((id): id is string => id !== undefined),
    ['galleryItems'],
    'Gallery item IDs must be unique.',
    context,
  )
  addUniqueIssue(
    project.galleryItems.map((item) => String(item.position)),
    ['galleryItems'],
    'Gallery positions must be unique.',
    context,
  )
  addUniqueIssue(
    project.documents
      .map((item) => item.id)
      .filter((id): id is string => id !== undefined),
    ['documents'],
    'Document relation IDs must be unique.',
    context,
  )
  addUniqueIssue(
    project.documents.map((item) => String(item.position)),
    ['documents'],
    'Document positions must be unique.',
    context,
  )
}

export const investmentProjectCreateSchema = z
  .object(projectWriteShape)
  .strict()
  .superRefine(validateProjectWrite)

export const investmentProjectUpdateSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    ...projectWriteShape,
  })
  .strict()
  .superRefine(validateProjectWrite)

const categoryWriteShape = {
  slug: investmentProjectSlugSchema,
  name: z.string().trim().min(1).max(200),
  color: investmentProjectColorSchema,
} as const

export const investmentProjectCategoryCreateSchema = z
  .object(categoryWriteShape)
  .strict()

export const investmentProjectCategoryUpdateSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    ...categoryWriteShape,
  })
  .strict()

const fundingSourceWriteShape = {
  name: z.string().trim().min(1).max(200),
} as const

export const investmentProjectFundingSourceCreateSchema = z
  .object(fundingSourceWriteShape)
  .strict()

export const investmentProjectFundingSourceUpdateSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    ...fundingSourceWriteShape,
  })
  .strict()

export const investmentProjectTagCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
  })
  .strict()

export const investmentProjectTagUpdateSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    name: z.string().trim().min(1).max(200),
  })
  .strict()

const projectReferenceShape = {
  category: investmentProjectCategorySchema,
  fundingSource: investmentProjectFundingSourceSchema.nullable(),
  tags: z.array(investmentProjectTagSchema),
} as const

export const investmentProjectAdminListItemSchema = z
  .object({
    id: identifierSchema,
    slug: investmentProjectSlugSchema,
    projectNumber: z.string().nullable(),
    title: z.string(),
    lifecycle: investmentProjectLifecycleSchema,
    progress: investmentProjectProgressSchema,
    budgetAmount: investmentProjectMoneySchema,
    creationOn: investmentProjectDateOnlySchema.nullable(),
    implementationOn: investmentProjectDateOnlySchema.nullable(),
    completionOn: investmentProjectDateOnlySchema.nullable(),
    cover: investmentProjectStoredObjectSchema.nullable(),
    ...projectReferenceShape,
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const investmentProjectAdminDetailSchema =
  investmentProjectAdminListItemSchema
    .extend({
      introduction: z.string().nullable(),
      description: tiptapDocumentSchema,
      descriptionHtml: z.string().max(1_000_000),
      keySteps: tiptapDocumentSchema.nullable(),
      keyStepsHtml: z.string().max(1_000_000).nullable(),
      profitabilityPercent: z.number().int().min(0),
      paybackMonths: z.number().int().min(0),
      author: z.string().nullable(),
      addresses: z.array(investmentProjectAddressSchema),
      galleryItems: z.array(investmentProjectGalleryItemSchema),
      documents: z.array(investmentProjectDocumentSchema),
    })
    .strict()

export const investmentProjectPublicCardSchema = z
  .object({
    id: identifierSchema,
    slug: investmentProjectSlugSchema,
    projectNumber: z.string().nullable(),
    title: z.string(),
    introduction: z.string().nullable(),
    budgetAmount: investmentProjectMoneySchema,
    progress: investmentProjectProgressSchema,
    creationOn: investmentProjectDateOnlySchema.nullable(),
    category: investmentProjectCategorySchema,
    fundingSource: investmentProjectFundingSourceSchema.nullable(),
    tags: z.array(investmentProjectTagSchema),
    cover: investmentProjectStoredObjectSchema.nullable(),
    markers: z.array(investmentProjectMarkerSchema),
  })
  .strict()

export const investmentProjectPublicDetailSchema =
  investmentProjectPublicCardSchema
    .extend({
      implementationOn: investmentProjectDateOnlySchema.nullable(),
      completionOn: investmentProjectDateOnlySchema.nullable(),
      profitabilityPercent: z.number().int().min(0),
      paybackMonths: z.number().int().min(0),
      author: z.string().nullable(),
      descriptionHtml: z.string().max(1_000_000),
      keyStepsHtml: z.string().max(1_000_000).nullable(),
      addresses: z.array(investmentProjectAddressSchema),
      galleryItems: z.array(investmentProjectGalleryItemSchema),
      documents: z.array(investmentProjectDocumentSchema),
    })
    .strict()

export const investmentProjectDateRangeSchema = z
  .object({
    from: investmentProjectDateOnlySchema.optional(),
    to: investmentProjectDateOnlySchema.optional(),
  })
  .strict()
  .refine((range) => !range.from || !range.to || range.from <= range.to, {
    path: ['to'],
    message: 'Range end cannot be before range start.',
  })

export const investmentProjectBudgetRangeSchema = z
  .object({
    min: investmentProjectMoneySchema.optional(),
    max: investmentProjectMoneySchema.optional(),
  })
  .strict()
  .refine(
    (range) =>
      range.min === undefined ||
      range.max === undefined ||
      BigInt(range.min) <= BigInt(range.max),
    {
      path: ['max'],
      message: 'Maximum budget cannot be below minimum budget.',
    },
  )

const projectFilterShape = {
  q: z.string().trim().min(1).max(200).optional(),
  budget: investmentProjectBudgetRangeSchema.optional(),
  categoryIds: z.array(identifierSchema).max(100).default([]),
  territorialUnitIds: z.array(identifierSchema).max(100).default([]),
  fundingSourceIds: z.array(identifierSchema).max(100).default([]),
  progress: z.array(investmentProjectProgressSchema).max(3).default([]),
  tagIds: z.array(identifierSchema).max(100).default([]),
  creation: investmentProjectDateRangeSchema.optional(),
  implementation: investmentProjectDateRangeSchema.optional(),
  completion: investmentProjectDateRangeSchema.optional(),
} as const

const validateProjectFilters = (
  filters: {
    readonly categoryIds: readonly string[]
    readonly territorialUnitIds: readonly string[]
    readonly fundingSourceIds: readonly string[]
    readonly progress: readonly string[]
    readonly tagIds: readonly string[]
  },
  context: z.RefinementCtx,
): void => {
  for (const [path, values] of [
    ['categoryIds', filters.categoryIds],
    ['territorialUnitIds', filters.territorialUnitIds],
    ['fundingSourceIds', filters.fundingSourceIds],
    ['progress', filters.progress],
    ['tagIds', filters.tagIds],
  ] as const) {
    addUniqueIssue(values, [path], `${path} values must be unique.`, context)
  }
}

export const investmentProjectPublicListInputSchema = z
  .object({
    page: pageSchema.default(1),
    perPage: z.number().int().min(1).max(50).default(50),
    ...projectFilterShape,
  })
  .strict()
  .superRefine(validateProjectFilters)

export const investmentProjectFacetInputSchema = z
  .object(projectFilterShape)
  .strict()
  .superRefine(validateProjectFilters)

export const investmentProjectPublicListSchema = z
  .object({
    items: z.array(investmentProjectPublicCardSchema),
    page: pageSchema,
    perPage: z.number().int().min(1).max(50),
    pageCount: z.number().int().min(0),
    total: z.number().int().min(0),
  })
  .strict()

export const investmentProjectFacetOptionSchema = z
  .object({
    id: identifierSchema,
    label: z.string().trim().min(1),
    count: z.number().int().min(0),
  })
  .strict()

export const investmentProjectCategoryFacetSchema =
  investmentProjectFacetOptionSchema
    .extend({
      slug: investmentProjectSlugSchema,
      color: investmentProjectColorSchema,
    })
    .strict()

export const investmentProjectTerritorialUnitFacetSchema =
  investmentProjectFacetOptionSchema
    .extend({
      sourceCityFallback: z.string().nullable(),
    })
    .strict()

export const investmentProjectFacetsSchema = z
  .object({
    budget: z
      .object({
        min: investmentProjectMoneySchema.nullable(),
        max: investmentProjectMoneySchema.nullable(),
      })
      .strict(),
    categories: z.array(investmentProjectCategoryFacetSchema),
    fundingSources: z.array(investmentProjectFacetOptionSchema),
    tags: z.array(investmentProjectFacetOptionSchema),
    territorialUnits: z.array(investmentProjectTerritorialUnitFacetSchema),
  })
  .strict()

export const investmentProjectAdminSortSchema = z.enum([
  'creation_desc',
  'created_desc',
  'title_asc',
  'budget_asc',
  'budget_desc',
])

export const investmentProjectAdminListInputSchema = z
  .object({
    page: pageSchema.default(1),
    perPage: z.number().int().min(1).max(100).default(20),
    lifecycle: investmentProjectLifecycleSchema.optional(),
    sort: investmentProjectAdminSortSchema.default('creation_desc'),
    ...projectFilterShape,
  })
  .strict()
  .superRefine(validateProjectFilters)

export const investmentProjectAdminListSchema = z
  .object({
    items: z.array(investmentProjectAdminListItemSchema),
    page: pageSchema,
    perPage: z.number().int().min(1).max(100),
    pageCount: z.number().int().min(0),
    total: z.number().int().min(0),
  })
  .strict()

export const investmentProjectDictionaryListInputSchema = z
  .object({
    includeInactive: z.boolean().default(true),
  })
  .strict()

export const investmentProjectTagSearchInputSchema = z
  .object({
    q: z.string().trim().max(200).default(''),
    limit: z.number().int().min(1).max(100).default(20),
  })
  .strict()

export const investmentProjectLifecycleInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const investmentProjectDictionaryLifecycleInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const investmentProjectCategoryMutationSchema = z
  .object({
    affectedPublishedProjects: z.number().int().min(0),
    item: investmentProjectCategorySchema,
  })
  .strict()

export const investmentProjectFundingSourceMutationSchema = z
  .object({
    affectedPublishedProjects: z.number().int().min(0),
    item: investmentProjectFundingSourceSchema,
  })
  .strict()

const statisticsCountSchema = z
  .object({
    id: identifierSchema,
    label: z.string().trim().min(1),
    count: z.number().int().min(0),
  })
  .strict()

const statisticsGeographyCountSchema = z
  .object({
    key: z.string().trim().min(1).max(500),
    territorialUnitId: identifierSchema.nullable(),
    label: z.string().trim().min(1),
    count: z.number().int().min(0),
  })
  .strict()

export const investmentProjectStatisticsInputSchema = z
  .object({
    includeZeroCountActiveDictionaries: z.boolean().default(false),
  })
  .strict()

export const investmentProjectStatisticsSchema = z
  .object({
    population: z.literal('non_archived'),
    total: z.number().int().min(0),
    published: z.number().int().min(0),
    draft: z.number().int().min(0),
    totalBudgetAmount: investmentProjectMoneySchema,
    progress: z
      .object({
        notStarted: z.number().int().min(0),
        implementing: z.number().int().min(0),
        completed: z.number().int().min(0),
      })
      .strict(),
    categories: z.array(statisticsCountSchema),
    fundingSources: z.array(statisticsCountSchema),
    territorialUnits: z.array(statisticsGeographyCountSchema),
    geographyRule: z.literal('distinct-projects-per-territorial-unit-or-city'),
  })
  .strict()

export type InvestmentProjectDateOnly = z.infer<
  typeof investmentProjectDateOnlySchema
>
export type InvestmentProjectLifecycle = z.infer<
  typeof investmentProjectLifecycleSchema
>
export type InvestmentProjectProgress = z.infer<
  typeof investmentProjectProgressSchema
>
export type InvestmentProjectCategory = z.infer<
  typeof investmentProjectCategorySchema
>
export type InvestmentProjectFundingSource = z.infer<
  typeof investmentProjectFundingSourceSchema
>
export type InvestmentProjectTag = z.infer<typeof investmentProjectTagSchema>
export type InvestmentProjectStoredObject = z.infer<
  typeof investmentProjectStoredObjectSchema
>
export type InvestmentProjectAddressWrite = z.infer<
  typeof investmentProjectAddressWriteSchema
>
export type InvestmentProjectAddress = z.infer<
  typeof investmentProjectAddressSchema
>
export type InvestmentProjectMarker = z.infer<
  typeof investmentProjectMarkerSchema
>
export type InvestmentProjectGalleryItemWrite = z.infer<
  typeof investmentProjectGalleryItemWriteSchema
>
export type InvestmentProjectGalleryItem = z.infer<
  typeof investmentProjectGalleryItemSchema
>
export type InvestmentProjectDocumentWrite = z.infer<
  typeof investmentProjectDocumentWriteSchema
>
export type InvestmentProjectDocument = z.infer<
  typeof investmentProjectDocumentSchema
>
export type InvestmentProjectCreate = z.infer<
  typeof investmentProjectCreateSchema
>
export type InvestmentProjectUpdate = z.infer<
  typeof investmentProjectUpdateSchema
>
export type InvestmentProjectAdminListItem = z.infer<
  typeof investmentProjectAdminListItemSchema
>
export type InvestmentProjectAdminDetail = z.infer<
  typeof investmentProjectAdminDetailSchema
>
export type InvestmentProjectPublicCard = z.infer<
  typeof investmentProjectPublicCardSchema
>
export type InvestmentProjectPublicDetail = z.infer<
  typeof investmentProjectPublicDetailSchema
>
export type InvestmentProjectPublicListInput = z.infer<
  typeof investmentProjectPublicListInputSchema
>
export type InvestmentProjectFacetInput = z.infer<
  typeof investmentProjectFacetInputSchema
>
export type InvestmentProjectPublicList = z.infer<
  typeof investmentProjectPublicListSchema
>
export type InvestmentProjectFacets = z.infer<
  typeof investmentProjectFacetsSchema
>
export type InvestmentProjectAdminListInput = z.infer<
  typeof investmentProjectAdminListInputSchema
>
export type InvestmentProjectAdminList = z.infer<
  typeof investmentProjectAdminListSchema
>
export type InvestmentProjectCategoryCreate = z.infer<
  typeof investmentProjectCategoryCreateSchema
>
export type InvestmentProjectCategoryUpdate = z.infer<
  typeof investmentProjectCategoryUpdateSchema
>
export type InvestmentProjectFundingSourceCreate = z.infer<
  typeof investmentProjectFundingSourceCreateSchema
>
export type InvestmentProjectFundingSourceUpdate = z.infer<
  typeof investmentProjectFundingSourceUpdateSchema
>
export type InvestmentProjectCategoryMutation = z.infer<
  typeof investmentProjectCategoryMutationSchema
>
export type InvestmentProjectFundingSourceMutation = z.infer<
  typeof investmentProjectFundingSourceMutationSchema
>
export type InvestmentProjectTagCreate = z.infer<
  typeof investmentProjectTagCreateSchema
>
export type InvestmentProjectTagUpdate = z.infer<
  typeof investmentProjectTagUpdateSchema
>
export type InvestmentProjectStatistics = z.infer<
  typeof investmentProjectStatisticsSchema
>
export type InvestmentProjectWriteDocument = TiptapDocument

export { emptyTiptapDocument as emptyInvestmentProjectDocument }

const identifierInputSchema = z.object({ id: identifierSchema }).strict()
const slugInputSchema = z.object({ slug: investmentProjectSlugSchema }).strict()

const publicReadErrors = {
  NOT_FOUND: {
    message: 'Investment Projects is disabled or the project was not found.',
  },
} as const

const adminReadErrors = {
  FEATURE_DISABLED: {
    message: 'Investment Projects is disabled for this municipality.',
  },
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Investment Projects read permission is required.' },
} as const

const writeErrors = {
  ...adminReadErrors,
  NOT_FOUND: { message: 'Investment Project or reference was not found.' },
  CONFLICT: {
    message: 'Investment Project revision, slug, state, or reference conflict.',
  },
} as const

export const investmentProjectsContract = {
  list: oc
    .errors(publicReadErrors)
    .input(investmentProjectPublicListInputSchema)
    .output(investmentProjectPublicListSchema),
  getBySlug: oc
    .errors(publicReadErrors)
    .input(slugInputSchema)
    .output(investmentProjectPublicDetailSchema),
  facets: oc
    .errors(publicReadErrors)
    .input(investmentProjectFacetInputSchema)
    .output(investmentProjectFacetsSchema),
  admin: {
    list: oc
      .errors(adminReadErrors)
      .input(investmentProjectAdminListInputSchema)
      .output(investmentProjectAdminListSchema),
    get: oc
      .errors({
        ...adminReadErrors,
        NOT_FOUND: { message: 'Investment Project was not found.' },
      })
      .input(identifierInputSchema)
      .output(investmentProjectAdminDetailSchema),
    create: oc
      .errors(writeErrors)
      .input(investmentProjectCreateSchema)
      .output(investmentProjectAdminDetailSchema),
    update: oc
      .errors(writeErrors)
      .input(investmentProjectUpdateSchema)
      .output(investmentProjectAdminDetailSchema),
    publish: oc
      .errors(writeErrors)
      .input(investmentProjectLifecycleInputSchema)
      .output(investmentProjectAdminDetailSchema),
    unpublish: oc
      .errors(writeErrors)
      .input(investmentProjectLifecycleInputSchema)
      .output(investmentProjectAdminDetailSchema),
    archive: oc
      .errors(writeErrors)
      .input(investmentProjectLifecycleInputSchema)
      .output(investmentProjectAdminDetailSchema),
    restore: oc
      .errors(writeErrors)
      .input(investmentProjectLifecycleInputSchema)
      .output(investmentProjectAdminDetailSchema),
    categories: {
      list: oc
        .errors(adminReadErrors)
        .input(investmentProjectDictionaryListInputSchema)
        .output(z.array(investmentProjectCategorySchema)),
      create: oc
        .errors(writeErrors)
        .input(investmentProjectCategoryCreateSchema)
        .output(investmentProjectCategorySchema),
      update: oc
        .errors(writeErrors)
        .input(investmentProjectCategoryUpdateSchema)
        .output(investmentProjectCategorySchema),
      deactivate: oc
        .errors(writeErrors)
        .input(investmentProjectDictionaryLifecycleInputSchema)
        .output(investmentProjectCategoryMutationSchema),
      reactivate: oc
        .errors(writeErrors)
        .input(investmentProjectDictionaryLifecycleInputSchema)
        .output(investmentProjectCategoryMutationSchema),
    },
    fundingSources: {
      list: oc
        .errors(adminReadErrors)
        .input(investmentProjectDictionaryListInputSchema)
        .output(z.array(investmentProjectFundingSourceSchema)),
      create: oc
        .errors(writeErrors)
        .input(investmentProjectFundingSourceCreateSchema)
        .output(investmentProjectFundingSourceSchema),
      update: oc
        .errors(writeErrors)
        .input(investmentProjectFundingSourceUpdateSchema)
        .output(investmentProjectFundingSourceSchema),
      deactivate: oc
        .errors(writeErrors)
        .input(investmentProjectDictionaryLifecycleInputSchema)
        .output(investmentProjectFundingSourceMutationSchema),
      reactivate: oc
        .errors(writeErrors)
        .input(investmentProjectDictionaryLifecycleInputSchema)
        .output(investmentProjectFundingSourceMutationSchema),
    },
    tags: {
      search: oc
        .errors(adminReadErrors)
        .input(investmentProjectTagSearchInputSchema)
        .output(z.array(investmentProjectTagSchema)),
      create: oc
        .errors(writeErrors)
        .input(investmentProjectTagCreateSchema)
        .output(investmentProjectTagSchema),
      update: oc
        .errors(writeErrors)
        .input(investmentProjectTagUpdateSchema)
        .output(investmentProjectTagSchema),
    },
    statistics: oc
      .errors(adminReadErrors)
      .input(investmentProjectStatisticsInputSchema)
      .output(investmentProjectStatisticsSchema),
  },
}

export type InvestmentProjectsContractClient = ContractRouterClient<
  typeof investmentProjectsContract
>
