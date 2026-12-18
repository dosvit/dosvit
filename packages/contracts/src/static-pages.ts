import { oc } from '@orpc/contract'
import { z } from 'zod'

import {
  emptyTiptapDocument,
  type TiptapDocument,
  tiptapDocumentSchema,
} from './rich-text'

export {
  emptyTiptapDocument,
  type TiptapBlockNode,
  type TiptapDocument,
  type TiptapInlineNode,
  type TiptapMark,
  tiptapDocumentSchema,
  tiptapLinkHrefSchema,
} from './rich-text'

const titleSchema = z.string().trim().min(1).max(200)
const iconSchema = z.string().trim().min(1).max(80).nullable()
const timestampSchema = z.string().datetime({ offset: true })

export const staticPageSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(120)
  .regex(
    /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/,
    'Slug may contain lowercase Latin letters, digits, hyphens, and underscores.',
  )

export const staticPageStateSchema = z.enum(['draft', 'published', 'archived'])
export const staticPageStoredObjectStateSchema = z.enum([
  'pending',
  'ready',
  'retired',
  'deleted',
])

export const staticPageStoredObjectSchema = z
  .object({
    id: z.string().uuid(),
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    sizeBytes: z.number().int().min(0),
    state: staticPageStoredObjectStateSchema,
  })
  .strict()

export const staticPageGalleryItemSchema = z
  .object({
    id: z.string().uuid(),
    altText: z.string().trim().min(1).max(400).nullable(),
    sort: z.number().int().min(0),
    object: staticPageStoredObjectSchema,
  })
  .strict()

export const staticPageDocumentAttachmentSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().trim().min(1).max(400).nullable(),
    sort: z.number().int().min(0),
    object: staticPageStoredObjectSchema,
  })
  .strict()

const staticPageAttachmentWriteBase = {
  id: z.string().uuid().optional(),
  objectId: z.string().uuid(),
  sort: z.number().int().min(0).max(1_000_000),
} as const

export const staticPageGalleryItemWriteSchema = z
  .object({
    ...staticPageAttachmentWriteBase,
    altText: z.string().trim().min(1).max(400).nullable(),
  })
  .strict()

export const staticPageDocumentAttachmentWriteSchema = z
  .object({
    ...staticPageAttachmentWriteBase,
    title: z.string().trim().min(1).max(400).nullable(),
  })
  .strict()

export const staticPageGroupSchema = z
  .object({
    id: z.string().uuid(),
    slug: staticPageSlugSchema,
    title: titleSchema,
    menuIcon: iconSchema,
    isActive: z.boolean(),
    sort: z.number().int().min(0),
  })
  .strict()

export const staticPageSummarySchema = z
  .object({
    id: z.string().uuid(),
    slug: staticPageSlugSchema,
    title: titleSchema,
    publishedAt: timestampSchema.nullable(),
    sort: z.number().int().min(0),
  })
  .strict()

export const staticPageSlugRedirectSchema = z
  .object({
    slug: staticPageSlugSchema,
  })
  .strict()

export const staticPagePublicGroupSchema = staticPageGroupSchema
  .pick({
    id: true,
    slug: true,
    title: true,
    menuIcon: true,
    sort: true,
  })
  .extend({
    pages: z.array(staticPageSummarySchema),
  })
  .strict()

export const staticPagesPublicIndexSchema = z
  .object({
    groups: z.array(staticPagePublicGroupSchema),
    pages: z.array(staticPageSummarySchema),
  })
  .strict()

export const staticPageMenuItemSchema = z
  .object({
    id: z.string().uuid(),
    title: titleSchema,
    path: z.string().startsWith('/useful-info/').max(256),
    menuIcon: iconSchema,
    sort: z.number().int().min(0),
  })
  .strict()

export const staticPageMenuGroupSchema = z
  .object({
    id: z.string().uuid(),
    title: titleSchema,
    path: z.string().startsWith('/useful-info/group/').max(256),
    menuIcon: iconSchema,
    sort: z.number().int().min(0),
    items: z.array(staticPageMenuItemSchema),
  })
  .strict()

export const staticPagesMenuSchema = z
  .object({
    groups: z.array(staticPageMenuGroupSchema),
    items: z.array(staticPageMenuItemSchema),
  })
  .strict()

export const staticPagePublicDetailSchema = z
  .object({
    id: z.string().uuid(),
    slug: staticPageSlugSchema,
    title: titleSchema,
    bodyHtml: z.string().max(1_000_000),
    publishedAt: timestampSchema.nullable(),
    updatedAt: timestampSchema,
    group: staticPageGroupSchema
      .pick({ id: true, slug: true, title: true })
      .nullable(),
    gallery: z.array(staticPageGalleryItemSchema),
    documents: z.array(staticPageDocumentAttachmentSchema),
  })
  .strict()

export const staticPageAdminItemSchema = z
  .object({
    id: z.string().uuid(),
    slug: staticPageSlugSchema,
    title: titleSchema,
    state: staticPageStateSchema,
    publishedAt: timestampSchema.nullable(),
    inMenu: z.boolean(),
    menuIcon: iconSchema,
    sort: z.number().int().min(0),
    group: staticPageGroupSchema
      .pick({ id: true, slug: true, title: true, isActive: true })
      .nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const staticPageAdminDetailSchema = staticPageAdminItemSchema
  .extend({
    body: tiptapDocumentSchema,
    bodyHtml: z.string().max(1_000_000),
    gallery: z.array(staticPageGalleryItemSchema),
    documents: z.array(staticPageDocumentAttachmentSchema),
  })
  .strict()

export const staticPageWriteSchema = z
  .object({
    slug: staticPageSlugSchema,
    title: titleSchema,
    groupId: z.string().uuid().nullable(),
    body: tiptapDocumentSchema,
    inMenu: z.boolean(),
    menuIcon: iconSchema,
    sort: z.number().int().min(0).max(1_000_000),
    gallery: z.array(staticPageGalleryItemWriteSchema).max(24).default([]),
    documents: z
      .array(staticPageDocumentAttachmentWriteSchema)
      .max(24)
      .default([]),
  })
  .strict()
  .superRefine((page, context) => {
    const relations = [...page.gallery, ...page.documents]
    const relationIds = relations.flatMap((relation) =>
      relation.id ? [relation.id] : [],
    )
    const objectIds = relations.map((relation) => relation.objectId)
    if (new Set(relationIds).size !== relationIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['gallery'],
        message: 'Attachment relation IDs must be unique.',
      })
    }
    if (new Set(objectIds).size !== objectIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['gallery'],
        message: 'A stored object can be attached only once per page.',
      })
    }
  })

export const staticPageAttachmentDownloadInputSchema = z
  .object({
    kind: z.enum(['gallery', 'document']),
    relationId: z.string().uuid(),
  })
  .strict()

export const staticPageAttachmentDownloadSchema = z
  .object({
    url: z.url().max(4_096),
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    sizeBytes: z.number().int().min(0),
    expiresAt: timestampSchema,
  })
  .strict()

export const staticPageGalleryImageInputSchema = z
  .object({
    relationId: z.string().uuid(),
    variant: z.enum(['grid', 'detail']),
  })
  .strict()

export const staticPageGalleryImageSchema = z
  .object({
    url: z.url().max(4_096),
  })
  .strict()

export const staticPageGroupWriteSchema = z
  .object({
    slug: staticPageSlugSchema,
    title: titleSchema,
    menuIcon: iconSchema,
    isActive: z.boolean(),
  })
  .strict()

export const staticPagePublicationSchema = z.discriminatedUnion('state', [
  z
    .object({
      id: z.string().uuid(),
      state: z.literal('draft'),
    })
    .strict(),
  z
    .object({
      id: z.string().uuid(),
      state: z.literal('published'),
      publishedAt: timestampSchema.nullable(),
    })
    .strict(),
])

export type StaticPageState = z.infer<typeof staticPageStateSchema>
export type StaticPageStoredObject = z.infer<
  typeof staticPageStoredObjectSchema
>
export type StaticPageGalleryItem = z.infer<typeof staticPageGalleryItemSchema>
export type StaticPageDocumentAttachment = z.infer<
  typeof staticPageDocumentAttachmentSchema
>
export type StaticPageGalleryItemWrite = z.infer<
  typeof staticPageGalleryItemWriteSchema
>
export type StaticPageDocumentAttachmentWrite = z.infer<
  typeof staticPageDocumentAttachmentWriteSchema
>
export type StaticPageAttachmentDownloadInput = z.infer<
  typeof staticPageAttachmentDownloadInputSchema
>
export type StaticPageAttachmentDownload = z.infer<
  typeof staticPageAttachmentDownloadSchema
>
export type StaticPageGroup = z.infer<typeof staticPageGroupSchema>
export type StaticPageGroupWrite = z.infer<typeof staticPageGroupWriteSchema>
export type StaticPageSummary = z.infer<typeof staticPageSummarySchema>
export type StaticPageSlugRedirect = z.infer<
  typeof staticPageSlugRedirectSchema
>
export type StaticPagesPublicIndex = z.infer<
  typeof staticPagesPublicIndexSchema
>
export type StaticPagesMenu = z.infer<typeof staticPagesMenuSchema>
export type StaticPagePublicDetail = z.infer<
  typeof staticPagePublicDetailSchema
>
export type StaticPageAdminItem = z.infer<typeof staticPageAdminItemSchema>
export type StaticPageAdminDetail = z.infer<typeof staticPageAdminDetailSchema>
export type StaticPageWrite = z.infer<typeof staticPageWriteSchema>
export type StaticPagePublication = z.infer<typeof staticPagePublicationSchema>

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: z.string().uuid() }).strict()
const slugInputSchema = z.object({ slug: staticPageSlugSchema }).strict()

const adminListInputSchema = z
  .object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(200).optional(),
    groupId: z.string().uuid().nullable().optional(),
    state: staticPageStateSchema.optional(),
  })
  .strict()

const adminListOutputSchema = z
  .object({
    items: z.array(staticPageAdminItemSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

const removedPageSchema = identifierInputSchema
const removedGroupSchema = identifierInputSchema
  .extend({
    ungroupedPageCount: z.number().int().min(0),
  })
  .strict()

const reorderGroupsInputSchema = z
  .object({
    orderedIds: z.array(z.string().uuid()).min(1).max(500),
  })
  .strict()
  .refine(
    ({ orderedIds }) => new Set(orderedIds).size === orderedIds.length,
    'Group order may not contain duplicate IDs.',
  )

const commonAdminErrors = {
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Static Pages permission is required.' },
} as const

const writeErrors = {
  ...commonAdminErrors,
  NOT_FOUND: { message: 'Static page or group was not found.' },
  CONFLICT: { message: 'Static page conflicts with existing content.' },
} as const

const lifecycleErrors = {
  ...commonAdminErrors,
  NOT_FOUND: { message: 'Static page was not found.' },
  CONFLICT: { message: 'Static page lifecycle transition is not allowed.' },
} as const

const groupWriteErrors = {
  ...commonAdminErrors,
  NOT_FOUND: { message: 'Static page group was not found.' },
  CONFLICT: { message: 'Static page group conflicts with existing content.' },
} as const
const attachmentDownloadErrors = {
  NOT_FOUND: { message: 'A public Static Pages attachment was not found.' },
  SERVICE_UNAVAILABLE: {
    message: 'The Static Pages attachment is temporarily unavailable.',
  },
} as const

export const staticPagesContract = {
  list: oc.input(emptyInputSchema).output(staticPagesPublicIndexSchema),
  menu: oc.input(emptyInputSchema).output(staticPagesMenuSchema),
  get: oc
    .errors({
      NOT_FOUND: { message: 'Static page was not found.' },
    })
    .input(slugInputSchema)
    .output(staticPagePublicDetailSchema),
  resolveRedirect: oc
    .errors({
      NOT_FOUND: { message: 'Static page redirect was not found.' },
    })
    .input(slugInputSchema)
    .output(staticPageSlugRedirectSchema),
  listGroup: oc
    .errors({
      NOT_FOUND: { message: 'Static page group was not found.' },
    })
    .input(slugInputSchema)
    .output(staticPagePublicGroupSchema),
  media: {
    download: oc
      .errors(attachmentDownloadErrors)
      .input(staticPageAttachmentDownloadInputSchema)
      .output(staticPageAttachmentDownloadSchema),
    image: oc
      .errors(attachmentDownloadErrors)
      .input(staticPageGalleryImageInputSchema)
      .output(staticPageGalleryImageSchema),
  },
  admin: {
    list: oc
      .errors(commonAdminErrors)
      .input(adminListInputSchema)
      .output(adminListOutputSchema),
    get: oc
      .errors({
        ...commonAdminErrors,
        NOT_FOUND: { message: 'Static page was not found.' },
      })
      .input(identifierInputSchema)
      .output(staticPageAdminDetailSchema),
    create: oc
      .errors(writeErrors)
      .input(staticPageWriteSchema)
      .output(staticPageAdminDetailSchema),
    update: oc
      .errors(writeErrors)
      .input(staticPageWriteSchema.extend({ id: z.string().uuid() }).strict())
      .output(staticPageAdminDetailSchema),
    setPublication: oc
      .errors(lifecycleErrors)
      .input(staticPagePublicationSchema)
      .output(staticPageAdminDetailSchema),
    archive: oc
      .errors(lifecycleErrors)
      .input(identifierInputSchema)
      .output(staticPageAdminDetailSchema),
    remove: oc
      .errors(lifecycleErrors)
      .input(identifierInputSchema)
      .output(removedPageSchema),
  },
  groups: {
    list: oc
      .errors(commonAdminErrors)
      .input(emptyInputSchema)
      .output(z.array(staticPageGroupSchema)),
    create: oc
      .errors(groupWriteErrors)
      .input(staticPageGroupWriteSchema)
      .output(staticPageGroupSchema),
    update: oc
      .errors(groupWriteErrors)
      .input(
        staticPageGroupWriteSchema.extend({ id: z.string().uuid() }).strict(),
      )
      .output(staticPageGroupSchema),
    reorder: oc
      .errors(groupWriteErrors)
      .input(reorderGroupsInputSchema)
      .output(z.array(staticPageGroupSchema)),
    remove: oc
      .errors(groupWriteErrors)
      .input(identifierInputSchema)
      .output(removedGroupSchema),
  },
}
