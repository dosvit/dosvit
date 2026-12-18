import { oc } from '@orpc/contract'
import { z } from 'zod'

import { documentReferenceSchema } from './documents'
import {
  emptyTiptapDocument,
  type TiptapInlineNode,
  type TiptapManagedBlockNode,
  type TiptapManagedDocument,
  type TiptapMark,
  tiptapManagedDocumentSchema,
} from './rich-text'

const newsTitleSchema = z.string().trim().min(1).max(300)
const newsTeaserSchema = z.string().trim().min(1).max(600)
const newsTimestampSchema = z.string().datetime({ offset: true })
const newsIdentifierSchema = z.string().uuid()

export const newsSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(160)
  .regex(
    /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/,
    'Slug may contain lowercase Latin letters, digits, hyphens, and underscores.',
  )

export const newsColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/, 'Color must be a six-digit hexadecimal value.')
  .nullable()

export const newsArticleStateSchema = z.enum(['draft', 'published', 'archived'])

export type NewsTiptapMark = TiptapMark
export type NewsTiptapInlineNode = TiptapInlineNode
export type NewsTiptapBlockNode = TiptapManagedBlockNode
export type NewsTiptapDocument = TiptapManagedDocument

export const newsTiptapDocumentSchema = tiptapManagedDocumentSchema
export const emptyNewsTiptapDocument: NewsTiptapDocument = emptyTiptapDocument

export const newsCategorySchema = z
  .object({
    id: newsIdentifierSchema,
    slug: newsSlugSchema,
    label: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2_000).nullable(),
    color: newsColorSchema,
    isActive: z.boolean(),
  })
  .strict()

export const newsTagSchema = z
  .object({
    id: newsIdentifierSchema,
    slug: newsSlugSchema,
    label: z.string().trim().min(1).max(200),
    color: newsColorSchema,
  })
  .strict()

export const newsReferencesSchema = z
  .object({
    categories: z.array(newsCategorySchema),
    tags: z.array(newsTagSchema),
  })
  .strict()

export const newsStoredObjectSchema = z
  .object({
    id: newsIdentifierSchema,
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(3).max(255),
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    imageUrl: z.string().url().max(4_096).nullable(),
  })
  .strict()

export const newsGalleryItemSchema = z
  .object({
    id: newsIdentifierSchema,
    object: newsStoredObjectSchema,
    caption: z.string().trim().min(1).max(300).nullable(),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const newsGalleryItemWriteSchema = z
  .object({
    id: newsIdentifierSchema.optional(),
    objectId: newsIdentifierSchema,
    caption: z.string().trim().min(1).max(300).nullable(),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const newsAdminReferencesSchema = newsReferencesSchema
  .extend({
    documents: z.array(documentReferenceSchema),
  })
  .strict()

export const newsCategoryWriteSchema = z
  .object({
    slug: newsSlugSchema,
    label: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(2_000).nullable(),
    color: newsColorSchema,
  })
  .strict()

export const newsCategoryUpdateSchema = newsCategoryWriteSchema.extend({
  id: newsIdentifierSchema,
})

export const newsCategoryActiveSchema = z
  .object({
    id: newsIdentifierSchema,
    isActive: z.boolean(),
  })
  .strict()

export const newsTagWriteSchema = z
  .object({
    slug: newsSlugSchema,
    label: z.string().trim().min(1).max(200),
    color: newsColorSchema,
  })
  .strict()

export const newsTagUpdateSchema = newsTagWriteSchema.extend({
  id: newsIdentifierSchema,
})

export const newsTagMergeSchema = z
  .object({
    sourceId: newsIdentifierSchema,
    targetId: newsIdentifierSchema,
  })
  .strict()
  .refine((value) => value.sourceId !== value.targetId, {
    message: 'Source and target tags must be different.',
    path: ['targetId'],
  })

export const newsArticleCardSchema = z
  .object({
    id: newsIdentifierSchema,
    slug: newsSlugSchema,
    title: newsTitleSchema,
    teaser: newsTeaserSchema,
    publishedAt: newsTimestampSchema,
    category: newsCategorySchema,
    tags: z.array(newsTagSchema),
    cover: newsStoredObjectSchema.nullable(),
    isPinned: z.boolean(),
    isHighlighted: z.boolean(),
    updatedAt: newsTimestampSchema,
  })
  .strict()

export const newsPublicArticleSchema = newsArticleCardSchema
  .extend({
    bodyHtml: z.string().max(1_000_000),
    gallery: z.array(newsGalleryItemSchema),
    documents: z.array(documentReferenceSchema),
    createdAt: newsTimestampSchema,
  })
  .strict()

export const newsAdminArticleItemSchema = z
  .object({
    id: newsIdentifierSchema,
    slug: newsSlugSchema,
    title: newsTitleSchema,
    teaser: newsTeaserSchema,
    state: newsArticleStateSchema,
    publishedAt: newsTimestampSchema.nullable(),
    category: newsCategorySchema,
    tags: z.array(newsTagSchema),
    cover: newsStoredObjectSchema.nullable(),
    isPinned: z.boolean(),
    isHighlighted: z.boolean(),
    createdAt: newsTimestampSchema,
    updatedAt: newsTimestampSchema,
  })
  .strict()

export const newsAdminArticleSchema = newsAdminArticleItemSchema
  .extend({
    body: newsTiptapDocumentSchema,
    bodyHtml: z.string().max(1_000_000),
    gallery: z.array(newsGalleryItemSchema),
    documents: z.array(documentReferenceSchema),
  })
  .strict()

const newsArticleWriteShape = {
  slug: newsSlugSchema,
  title: newsTitleSchema,
  teaser: newsTeaserSchema,
  categoryId: newsIdentifierSchema,
  tagIds: z.array(newsIdentifierSchema).max(100),
  body: newsTiptapDocumentSchema,
  coverObjectId: newsIdentifierSchema.nullable().default(null),
  gallery: z.array(newsGalleryItemWriteSchema).max(100).default([]),
  documentIds: z.array(newsIdentifierSchema).max(100).default([]),
  isPinned: z.boolean(),
  isHighlighted: z.boolean(),
} as const

const validateNewsArticleWrite = (
  article: {
    readonly tagIds: readonly string[]
    readonly gallery: readonly {
      readonly id?: string | undefined
      readonly objectId: string
      readonly sortOrder: number
    }[]
    readonly documentIds: readonly string[]
    readonly isPinned: boolean
    readonly isHighlighted: boolean
  },
  context: z.RefinementCtx,
): void => {
  if (new Set(article.tagIds).size !== article.tagIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['tagIds'],
      message: 'Tag IDs must be unique.',
    })
  }
  if (new Set(article.documentIds).size !== article.documentIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['documentIds'],
      message: 'Document IDs must be unique.',
    })
  }
  const galleryIds = article.gallery.flatMap((item) =>
    item.id ? [item.id] : [],
  )
  if (new Set(galleryIds).size !== galleryIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['gallery'],
      message: 'Gallery row IDs must be unique.',
    })
  }
  const galleryObjectIds = article.gallery.map((item) => item.objectId)
  if (new Set(galleryObjectIds).size !== galleryObjectIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['gallery'],
      message: 'Gallery objects must be unique.',
    })
  }
  const gallerySortOrders = article.gallery.map((item) => item.sortOrder)
  if (new Set(gallerySortOrders).size !== gallerySortOrders.length) {
    context.addIssue({
      code: 'custom',
      path: ['gallery'],
      message: 'Gallery sort orders must be unique.',
    })
  }
  if (article.isPinned && article.isHighlighted) {
    context.addIssue({
      code: 'custom',
      path: ['isHighlighted'],
      message: 'An article cannot be pinned and highlighted at the same time.',
    })
  }
}

export const newsArticleWriteSchema = z
  .object(newsArticleWriteShape)
  .strict()
  .superRefine(validateNewsArticleWrite)

export const newsArticleUpdateSchema = z
  .object({
    id: newsIdentifierSchema,
    ...newsArticleWriteShape,
  })
  .strict()
  .superRefine(validateNewsArticleWrite)

export const newsPublishSchema = z
  .object({
    id: newsIdentifierSchema,
    publishedAt: newsTimestampSchema.nullable(),
  })
  .strict()

const dateRangeShape = {
  publishedFrom: newsTimestampSchema.optional(),
  publishedTo: newsTimestampSchema.optional(),
} as const

const validateDateRange = (
  input: {
    readonly publishedFrom?: string | undefined
    readonly publishedTo?: string | undefined
  },
  context: z.RefinementCtx,
): void => {
  if (
    input.publishedFrom &&
    input.publishedTo &&
    new Date(input.publishedFrom).getTime() >
      new Date(input.publishedTo).getTime()
  ) {
    context.addIssue({
      code: 'custom',
      path: ['publishedTo'],
      message: 'Publication end must not be before publication start.',
    })
  }
}

export const newsPublicListInputSchema = z
  .object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
    search: z.string().trim().min(1).max(200).optional(),
    categoryIds: z.array(newsIdentifierSchema).max(100).default([]),
    tagIds: z.array(newsIdentifierSchema).max(100).default([]),
    ...dateRangeShape,
  })
  .strict()
  .superRefine(validateDateRange)

export const newsPublicListSchema = z
  .object({
    pinned: newsArticleCardSchema.nullable(),
    items: z.array(newsArticleCardSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

export const newsRelatedInputSchema = z
  .object({
    tagId: newsIdentifierSchema,
    excludeArticleId: newsIdentifierSchema.optional(),
    limit: z.number().int().min(1).max(50).default(10),
  })
  .strict()

export const newsAdminListInputSchema = z
  .object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).max(200).optional(),
    state: newsArticleStateSchema.optional(),
    categoryId: newsIdentifierSchema.optional(),
    tagId: newsIdentifierSchema.optional(),
    ...dateRangeShape,
  })
  .strict()
  .superRefine(validateDateRange)

export const newsAdminListSchema = z
  .object({
    items: z.array(newsAdminArticleItemSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

export type NewsArticleState = z.infer<typeof newsArticleStateSchema>
export type NewsCategory = z.infer<typeof newsCategorySchema>
export type NewsTag = z.infer<typeof newsTagSchema>
export type NewsCategoryWrite = z.infer<typeof newsCategoryWriteSchema>
export type NewsTagWrite = z.infer<typeof newsTagWriteSchema>
export type NewsTagMerge = z.infer<typeof newsTagMergeSchema>
export type NewsReferences = z.infer<typeof newsReferencesSchema>
export type NewsAdminReferences = z.infer<typeof newsAdminReferencesSchema>
export type NewsStoredObject = z.infer<typeof newsStoredObjectSchema>
export type NewsGalleryItem = z.infer<typeof newsGalleryItemSchema>
export type NewsArticleCard = z.infer<typeof newsArticleCardSchema>
export type NewsPublicArticle = z.infer<typeof newsPublicArticleSchema>
export type NewsAdminArticleItem = z.infer<typeof newsAdminArticleItemSchema>
export type NewsAdminArticle = z.infer<typeof newsAdminArticleSchema>
export type NewsArticleWrite = z.infer<typeof newsArticleWriteSchema>
export type NewsPublish = z.infer<typeof newsPublishSchema>
export type NewsPublicListInput = z.infer<typeof newsPublicListInputSchema>
export type NewsPublicList = z.infer<typeof newsPublicListSchema>
export type NewsRelatedInput = z.infer<typeof newsRelatedInputSchema>
export type NewsAdminListInput = z.infer<typeof newsAdminListInputSchema>
export type NewsAdminList = z.infer<typeof newsAdminListSchema>

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: newsIdentifierSchema }).strict()
const slugInputSchema = z.object({ slug: newsSlugSchema }).strict()

const commonAdminErrors = {
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'News permission is required.' },
} as const

const writeErrors = {
  ...commonAdminErrors,
  NOT_FOUND: { message: 'News article or reference was not found.' },
  CONFLICT: { message: 'News article conflicts with existing content.' },
} as const

const lifecycleErrors = {
  ...commonAdminErrors,
  NOT_FOUND: { message: 'News article was not found.' },
  CONFLICT: { message: 'News article lifecycle transition is not allowed.' },
} as const

const dictionaryWriteErrors = {
  ...commonAdminErrors,
  NOT_FOUND: { message: 'News dictionary value was not found.' },
  CONFLICT: { message: 'News dictionary value conflicts with current state.' },
} as const

export const newsContract = {
  list: oc.input(newsPublicListInputSchema).output(newsPublicListSchema),
  related: oc
    .input(newsRelatedInputSchema)
    .output(z.array(newsArticleCardSchema)),
  get: oc
    .errors({
      NOT_FOUND: { message: 'News article was not found.' },
    })
    .input(slugInputSchema)
    .output(newsPublicArticleSchema),
  references: oc.input(emptyInputSchema).output(newsReferencesSchema),
  admin: {
    references: oc
      .errors(commonAdminErrors)
      .input(emptyInputSchema)
      .output(newsAdminReferencesSchema),
    list: oc
      .errors(commonAdminErrors)
      .input(newsAdminListInputSchema)
      .output(newsAdminListSchema),
    get: oc
      .errors({
        ...commonAdminErrors,
        NOT_FOUND: { message: 'News article was not found.' },
      })
      .input(identifierInputSchema)
      .output(newsAdminArticleSchema),
    create: oc
      .errors(writeErrors)
      .input(newsArticleWriteSchema)
      .output(newsAdminArticleSchema),
    update: oc
      .errors(writeErrors)
      .input(newsArticleUpdateSchema)
      .output(newsAdminArticleSchema),
    publish: oc
      .errors(lifecycleErrors)
      .input(newsPublishSchema)
      .output(newsAdminArticleSchema),
    unpublish: oc
      .errors(lifecycleErrors)
      .input(identifierInputSchema)
      .output(newsAdminArticleSchema),
    archive: oc
      .errors(lifecycleErrors)
      .input(identifierInputSchema)
      .output(newsAdminArticleSchema),
    restore: oc
      .errors(lifecycleErrors)
      .input(identifierInputSchema)
      .output(newsAdminArticleSchema),
    remove: oc
      .errors(lifecycleErrors)
      .input(identifierInputSchema)
      .output(identifierInputSchema),
    categories: {
      list: oc
        .errors(commonAdminErrors)
        .input(emptyInputSchema)
        .output(z.array(newsCategorySchema)),
      create: oc
        .errors(dictionaryWriteErrors)
        .input(newsCategoryWriteSchema)
        .output(newsCategorySchema),
      update: oc
        .errors(dictionaryWriteErrors)
        .input(newsCategoryUpdateSchema)
        .output(newsCategorySchema),
      setActive: oc
        .errors(dictionaryWriteErrors)
        .input(newsCategoryActiveSchema)
        .output(newsCategorySchema),
      remove: oc
        .errors(dictionaryWriteErrors)
        .input(identifierInputSchema)
        .output(identifierInputSchema),
    },
    tags: {
      list: oc
        .errors(commonAdminErrors)
        .input(emptyInputSchema)
        .output(z.array(newsTagSchema)),
      create: oc
        .errors(dictionaryWriteErrors)
        .input(newsTagWriteSchema)
        .output(newsTagSchema),
      update: oc
        .errors(dictionaryWriteErrors)
        .input(newsTagUpdateSchema)
        .output(newsTagSchema),
      merge: oc
        .errors(dictionaryWriteErrors)
        .input(newsTagMergeSchema)
        .output(newsTagSchema),
      remove: oc
        .errors(dictionaryWriteErrors)
        .input(identifierInputSchema)
        .output(identifierInputSchema),
    },
  },
}
