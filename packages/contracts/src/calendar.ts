import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import { communityStructureUnitReferenceSchema } from './community-structure'
import { documentReferenceSchema, documentTagSchema } from './documents'
import { enterpriseReferenceSchema } from './enterprises-registry'
import { newsArticleCardSchema, newsTagSchema } from './news'
import {
  emptyTiptapDocument,
  type TiptapInlineNode,
  type TiptapManagedBlockNode,
  type TiptapManagedDocument,
  type TiptapMark,
  tiptapManagedDocumentSchema,
} from './rich-text'

export type CalendarTiptapMark = TiptapMark
export type CalendarTiptapInlineNode = TiptapInlineNode
export type CalendarTiptapBlockNode = TiptapManagedBlockNode
export type CalendarTiptapDocument = TiptapManagedDocument

export const calendarTiptapDocumentSchema = tiptapManagedDocumentSchema
export const emptyCalendarDocument: CalendarTiptapDocument = emptyTiptapDocument

const identifierSchema = z.string().uuid()
const timestampSchema = z.string().datetime({ offset: true })
const identifierListSchema = z.array(identifierSchema).max(100)
const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

const isSafeExternalUrl = (value: string): boolean => {
  if (!/^https?:\/\/[^/\\]/iu.test(value)) {
    return false
  }
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return false
  }
  return (
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    parsed.hostname.length > 0 &&
    parsed.username.length === 0 &&
    parsed.password.length === 0
  )
}

export const calendarExternalUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2_048)
  .refine(isSafeExternalUrl, {
    message:
      'URL must be an absolute HTTP(S) address without embedded credentials.',
  })

export const calendarSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(300)
  .regex(
    /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/,
    'Slug may contain lowercase Latin letters, digits, hyphens, and underscores.',
  )

export const calendarColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/, 'Color must be a six-digit hexadecimal value.')

export const calendarEventStateSchema = z.enum([
  'draft',
  'published',
  'archived',
])

export const calendarDictionarySchema = z
  .object({
    id: identifierSchema,
    slug: calendarSlugSchema,
    label: z.string().trim().min(1).max(100),
    color: calendarColorSchema,
    isActive: z.boolean(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const calendarDictionaryWriteSchema = z
  .object({
    slug: calendarSlugSchema,
    label: z.string().trim().min(1).max(100),
    color: calendarColorSchema,
  })
  .strict()

export const calendarDictionaryUpdateSchema =
  calendarDictionaryWriteSchema.extend({
    id: identifierSchema,
  })

export const calendarDictionaryActiveSchema = z
  .object({
    id: identifierSchema,
    isActive: z.boolean(),
  })
  .strict()

export const calendarOrganizerWriteSchema = z
  .discriminatedUnion('kind', [
    z
      .object({
        kind: z.literal('community-structure-unit'),
        id: identifierSchema,
      })
      .strict(),
    z
      .object({
        kind: z.literal('enterprise'),
        id: identifierSchema,
      })
      .strict(),
  ])
  .nullable()

export const calendarOrganizerSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('community-structure-unit'),
      unit: communityStructureUnitReferenceSchema,
      publicPath: z.string().startsWith('/cc-structure/unit/').max(500),
    })
    .strict(),
  z
    .object({
      kind: z.literal('enterprise'),
      enterprise: enterpriseReferenceSchema,
    })
    .strict(),
])

export const calendarTerritorialUnitSchema = z
  .object({
    id: identifierSchema,
    label: z.string().trim().min(1).max(300),
  })
  .strict()

const coordinateShape = {
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
} as const

const hasCoordinatePair = (address: {
  readonly latitude: number | null
  readonly longitude: number | null
}): boolean =>
  (address.latitude === null && address.longitude === null) ||
  (address.latitude !== null && address.longitude !== null)

export const calendarAddressSchema = z
  .object({
    displayLabel: z.string().trim().min(1).max(1_000),
    country: nullableText(200),
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/)
      .nullable(),
    region: nullableText(300),
    district: nullableText(300),
    locality: nullableText(300),
    street: nullableText(300),
    building: nullableText(80),
    apartment: nullableText(80),
    postcode: nullableText(20),
    ...coordinateShape,
  })
  .strict()
  .refine(hasCoordinatePair, {
    message: 'Latitude and longitude must be supplied together.',
    path: ['longitude'],
  })

export const calendarStoredObjectSchema = z
  .object({
    id: identifierSchema,
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(3).max(255),
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    downloadUrl: z.string().url().max(4_096).nullable(),
  })
  .strict()

export const calendarGalleryItemSchema = z
  .object({
    id: identifierSchema,
    object: calendarStoredObjectSchema,
    caption: nullableText(300),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const calendarAttachmentSchema = z
  .object({
    id: identifierSchema,
    object: calendarStoredObjectSchema,
    title: nullableText(300),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

const nestedObjectWriteShape = {
  id: identifierSchema.optional(),
  objectId: identifierSchema,
  sortOrder: z.number().int().min(0).max(1_000_000),
} as const

export const calendarGalleryItemWriteSchema = z
  .object({
    ...nestedObjectWriteShape,
    caption: nullableText(300),
  })
  .strict()

export const calendarAttachmentWriteSchema = z
  .object({
    ...nestedObjectWriteShape,
    title: nullableText(300),
  })
  .strict()

const calendarEventWriteShape = {
  slug: calendarSlugSchema,
  title: z.string().trim().min(1).max(100),
  typeId: identifierSchema,
  tagIds: identifierListSchema,
  sortOrder: z.number().int().nullable(),
  startAt: timestampSchema,
  endAt: timestampSchema,
  organizer: calendarOrganizerWriteSchema,
  territorialUnitId: identifierSchema.nullable(),
  address: calendarAddressSchema.nullable(),
  registrationUrl: calendarExternalUrlSchema.nullable(),
  body: calendarTiptapDocumentSchema,
  coverObjectId: identifierSchema.nullable(),
  gallery: z.array(calendarGalleryItemWriteSchema).max(100),
  attachments: z.array(calendarAttachmentWriteSchema).max(100),
  newsTagId: identifierSchema.nullable(),
  documentTagId: identifierSchema.nullable(),
} as const

const hasUniqueValues = (values: readonly string[]): boolean =>
  new Set(values).size === values.length

const validateNestedRows = (
  values: readonly {
    readonly id?: string | undefined
    readonly sortOrder: number
  }[],
  path: 'gallery' | 'attachments',
  context: z.RefinementCtx,
): void => {
  const ids = values.flatMap((value) => (value.id ? [value.id] : []))
  if (!hasUniqueValues(ids)) {
    context.addIssue({
      code: 'custom',
      path: [path],
      message: 'Nested row IDs must be unique.',
    })
  }
  const sortOrders = values.map((value) => String(value.sortOrder))
  if (!hasUniqueValues(sortOrders)) {
    context.addIssue({
      code: 'custom',
      path: [path],
      message: 'Nested row sort orders must be unique.',
    })
  }
}

const validateEventWrite = (
  event: {
    readonly tagIds: readonly string[]
    readonly startAt: string
    readonly endAt: string
    readonly gallery: readonly {
      readonly id?: string | undefined
      readonly sortOrder: number
    }[]
    readonly attachments: readonly {
      readonly id?: string | undefined
      readonly sortOrder: number
    }[]
  },
  context: z.RefinementCtx,
): void => {
  if (new Date(event.endAt).getTime() < new Date(event.startAt).getTime()) {
    context.addIssue({
      code: 'custom',
      path: ['endAt'],
      message: 'Event end must not be before its start.',
    })
  }
  if (!hasUniqueValues(event.tagIds)) {
    context.addIssue({
      code: 'custom',
      path: ['tagIds'],
      message: 'Tag IDs must be unique.',
    })
  }
  validateNestedRows(event.gallery, 'gallery', context)
  validateNestedRows(event.attachments, 'attachments', context)
}

export const calendarEventWriteSchema = z
  .object(calendarEventWriteShape)
  .strict()
  .superRefine(validateEventWrite)

export const calendarEventUpdateSchema = z
  .object({
    id: identifierSchema,
    ...calendarEventWriteShape,
  })
  .strict()
  .superRefine(validateEventWrite)

const calendarEventSummaryShape = {
  id: identifierSchema,
  slug: calendarSlugSchema,
  title: z.string().trim().min(1).max(100),
  type: calendarDictionarySchema,
  tags: z.array(calendarDictionarySchema),
  sortOrder: z.number().int().nullable(),
  startAt: timestampSchema,
  endAt: timestampSchema,
  organizer: calendarOrganizerSchema.nullable(),
  territorialUnit: calendarTerritorialUnitSchema.nullable(),
  address: calendarAddressSchema.nullable(),
  cover: calendarStoredObjectSchema.nullable(),
  updatedAt: timestampSchema,
} as const

export const calendarEventCardSchema = z
  .object(calendarEventSummaryShape)
  .strict()

export const calendarPublicEventSchema = z
  .object({
    ...calendarEventSummaryShape,
    registrationUrl: calendarExternalUrlSchema.nullable(),
    bodyHtml: z.string().max(1_000_000),
    gallery: z.array(calendarGalleryItemSchema),
    attachments: z.array(calendarAttachmentSchema),
    relatedNews: z.array(newsArticleCardSchema),
    relatedDocuments: z.array(documentReferenceSchema),
    createdAt: timestampSchema,
  })
  .strict()

export const calendarAdminEventItemSchema = z
  .object({
    ...calendarEventSummaryShape,
    state: calendarEventStateSchema,
    archivedAt: timestampSchema.nullable(),
  })
  .strict()

export const calendarAdminEventSchema = z
  .object({
    ...calendarEventSummaryShape,
    state: calendarEventStateSchema,
    registrationUrl: calendarExternalUrlSchema.nullable(),
    body: calendarTiptapDocumentSchema,
    bodyHtml: z.string().max(1_000_000),
    gallery: z.array(calendarGalleryItemSchema),
    attachments: z.array(calendarAttachmentSchema),
    newsTagId: identifierSchema.nullable(),
    documentTagId: identifierSchema.nullable(),
    createdAt: timestampSchema,
    archivedAt: timestampSchema.nullable(),
  })
  .strict()

const rangeShape = {
  from: timestampSchema.optional(),
  to: timestampSchema.optional(),
} as const

const maximumRangeMilliseconds = 380 * 24 * 60 * 60 * 1_000

const validateRange = (
  range: {
    readonly from?: string | undefined
    readonly to?: string | undefined
  },
  context: z.RefinementCtx,
): void => {
  if ((range.from && !range.to) || (!range.from && range.to)) {
    context.addIssue({
      code: 'custom',
      path: [range.from ? 'to' : 'from'],
      message: 'Calendar ranges require both boundaries.',
    })
    return
  }
  if (!range.from || !range.to) {
    return
  }
  const duration = new Date(range.to).getTime() - new Date(range.from).getTime()
  if (duration <= 0 || duration > maximumRangeMilliseconds) {
    context.addIssue({
      code: 'custom',
      path: ['to'],
      message: 'Calendar range must be positive and no longer than 380 days.',
    })
  }
}

export const calendarPublicListInputSchema = z
  .object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(50),
    search: z.string().trim().min(1).max(200).optional(),
    typeIds: identifierListSchema.default([]),
    tagIds: identifierListSchema.default([]),
    organizers: z
      .array(calendarOrganizerWriteSchema.unwrap())
      .max(100)
      .default([]),
    territorialUnitIds: identifierListSchema.default([]),
    ...rangeShape,
  })
  .strict()
  .superRefine(validateRange)

export const calendarAdminListInputSchema = z
  .object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).max(200).optional(),
    state: calendarEventStateSchema.optional(),
    typeId: identifierSchema.optional(),
    tagId: identifierSchema.optional(),
    organizer: calendarOrganizerWriteSchema.optional(),
    territorialUnitId: identifierSchema.optional(),
    ...rangeShape,
  })
  .strict()
  .superRefine(validateRange)

export const calendarPublicListSchema = z
  .object({
    items: z.array(calendarEventCardSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

export const calendarAdminListSchema = z
  .object({
    items: z.array(calendarAdminEventItemSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

export const calendarFacetsInputSchema = z
  .object(rangeShape)
  .strict()
  .superRefine(validateRange)

export const calendarFacetsSchema = z
  .object({
    types: z.array(calendarDictionarySchema),
    tags: z.array(calendarDictionarySchema),
    organizers: z.array(calendarOrganizerSchema),
    territorialUnits: z.array(calendarTerritorialUnitSchema),
  })
  .strict()

export const calendarUpcomingInputSchema = z
  .object({
    limit: z.number().int().min(1).max(20).default(6),
  })
  .strict()

export const calendarAdminReferencesSchema = z
  .object({
    types: z.array(calendarDictionarySchema),
    tags: z.array(calendarDictionarySchema),
    communityStructureUnits: z.array(communityStructureUnitReferenceSchema),
    enterprises: z.array(enterpriseReferenceSchema),
    territorialUnits: z.array(calendarTerritorialUnitSchema),
    newsTags: z.array(newsTagSchema),
    documentTags: z.array(documentTagSchema),
  })
  .strict()

export type CalendarEventState = z.infer<typeof calendarEventStateSchema>
export type CalendarDictionary = z.infer<typeof calendarDictionarySchema>
export type CalendarDictionaryWrite = z.infer<
  typeof calendarDictionaryWriteSchema
>
export type CalendarOrganizerWrite = z.infer<
  typeof calendarOrganizerWriteSchema
>
export type CalendarOrganizer = z.infer<typeof calendarOrganizerSchema>
export type CalendarTerritorialUnit = z.infer<
  typeof calendarTerritorialUnitSchema
>
export type CalendarAddress = z.infer<typeof calendarAddressSchema>
export type CalendarStoredObject = z.infer<typeof calendarStoredObjectSchema>
export type CalendarGalleryItem = z.infer<typeof calendarGalleryItemSchema>
export type CalendarAttachment = z.infer<typeof calendarAttachmentSchema>
export type CalendarEventWrite = z.infer<typeof calendarEventWriteSchema>
export type CalendarEventCard = z.infer<typeof calendarEventCardSchema>
export type CalendarPublicEvent = z.infer<typeof calendarPublicEventSchema>
export type CalendarAdminEventItem = z.infer<
  typeof calendarAdminEventItemSchema
>
export type CalendarAdminEvent = z.infer<typeof calendarAdminEventSchema>
export type CalendarPublicListInput = z.infer<
  typeof calendarPublicListInputSchema
>
export type CalendarAdminListInput = z.infer<
  typeof calendarAdminListInputSchema
>
export type CalendarPublicList = z.infer<typeof calendarPublicListSchema>
export type CalendarAdminList = z.infer<typeof calendarAdminListSchema>
export type CalendarFacets = z.infer<typeof calendarFacetsSchema>
export type CalendarAdminReferences = z.infer<
  typeof calendarAdminReferencesSchema
>

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: identifierSchema }).strict()
const slugInputSchema = z.object({ slug: calendarSlugSchema }).strict()
const publicReadErrors = {
  NOT_FOUND: { message: 'Calendar is disabled or unavailable.' },
} as const
const publicItemErrors = {
  NOT_FOUND: { message: 'Calendar event was not found.' },
} as const
const adminReadErrors = {
  NOT_FOUND: { message: 'Calendar is disabled or unavailable.' },
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Calendar permission is required.' },
} as const
const eventWriteErrors = {
  ...adminReadErrors,
  NOT_FOUND: { message: 'Calendar event or reference was not found.' },
  CONFLICT: { message: 'Calendar event conflicts with current state.' },
} as const
const dictionaryWriteErrors = {
  ...adminReadErrors,
  NOT_FOUND: { message: 'Calendar dictionary value was not found.' },
  CONFLICT: {
    message: 'Calendar dictionary value conflicts with current state.',
  },
} as const

export const calendarContract = {
  list: oc
    .errors(publicReadErrors)
    .input(calendarPublicListInputSchema)
    .output(calendarPublicListSchema),
  get: oc
    .errors(publicItemErrors)
    .input(slugInputSchema)
    .output(calendarPublicEventSchema),
  facets: oc
    .errors(publicReadErrors)
    .input(calendarFacetsInputSchema)
    .output(calendarFacetsSchema),
  upcoming: oc
    .errors(publicReadErrors)
    .input(calendarUpcomingInputSchema)
    .output(z.array(calendarEventCardSchema)),
  admin: {
    list: oc
      .errors(adminReadErrors)
      .input(calendarAdminListInputSchema)
      .output(calendarAdminListSchema),
    get: oc
      .errors({
        ...adminReadErrors,
        NOT_FOUND: { message: 'Calendar event was not found.' },
      })
      .input(identifierInputSchema)
      .output(calendarAdminEventSchema),
    references: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(calendarAdminReferencesSchema),
    create: oc
      .errors(eventWriteErrors)
      .input(calendarEventWriteSchema)
      .output(calendarAdminEventSchema),
    update: oc
      .errors(eventWriteErrors)
      .input(calendarEventUpdateSchema)
      .output(calendarAdminEventSchema),
    publish: oc
      .errors(eventWriteErrors)
      .input(identifierInputSchema)
      .output(calendarAdminEventSchema),
    unpublish: oc
      .errors(eventWriteErrors)
      .input(identifierInputSchema)
      .output(calendarAdminEventSchema),
    archive: oc
      .errors(eventWriteErrors)
      .input(identifierInputSchema)
      .output(calendarAdminEventSchema),
    restore: oc
      .errors(eventWriteErrors)
      .input(identifierInputSchema)
      .output(calendarAdminEventSchema),
    remove: oc
      .errors(eventWriteErrors)
      .input(identifierInputSchema)
      .output(identifierInputSchema),
    types: {
      list: oc
        .errors(adminReadErrors)
        .input(emptyInputSchema)
        .output(z.array(calendarDictionarySchema)),
      create: oc
        .errors(dictionaryWriteErrors)
        .input(calendarDictionaryWriteSchema)
        .output(calendarDictionarySchema),
      update: oc
        .errors(dictionaryWriteErrors)
        .input(calendarDictionaryUpdateSchema)
        .output(calendarDictionarySchema),
      setActive: oc
        .errors(dictionaryWriteErrors)
        .input(calendarDictionaryActiveSchema)
        .output(calendarDictionarySchema),
      remove: oc
        .errors(dictionaryWriteErrors)
        .input(identifierInputSchema)
        .output(identifierInputSchema),
    },
    tags: {
      list: oc
        .errors(adminReadErrors)
        .input(emptyInputSchema)
        .output(z.array(calendarDictionarySchema)),
      create: oc
        .errors(dictionaryWriteErrors)
        .input(calendarDictionaryWriteSchema)
        .output(calendarDictionarySchema),
      update: oc
        .errors(dictionaryWriteErrors)
        .input(calendarDictionaryUpdateSchema)
        .output(calendarDictionarySchema),
      setActive: oc
        .errors(dictionaryWriteErrors)
        .input(calendarDictionaryActiveSchema)
        .output(calendarDictionarySchema),
      remove: oc
        .errors(dictionaryWriteErrors)
        .input(identifierInputSchema)
        .output(identifierInputSchema),
    },
  },
}

export type CalendarContractClient = ContractRouterClient<
  typeof calendarContract
>
